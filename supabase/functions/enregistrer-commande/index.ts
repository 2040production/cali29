
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SHOP_ID = "5a2d6373-8f06-4fb9-ac90-a87d237a8cbc";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-checkout-idempotency-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function normaliserVille(ville: string) {
  return String(ville || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

function arrondir(montant: number) {
  return Math.round((montant + Number.EPSILON) * 100) / 100;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return response({ success: false, error: "Méthode non autorisée." }, 405);
  }

  try {
    const authorization = req.headers.get("Authorization");

    const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : "";

    const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
    let serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!serviceRoleKey && secretKeysRaw) {
      try {
        const secretKeys = JSON.parse(secretKeysRaw);
        serviceRoleKey = secretKeys.default || secretKeys.service_role || "";
      } catch {
        console.error("SUPABASE_SECRET_KEYS n'est pas un JSON valide.");
      }
    }

    if (!serviceRoleKey) {
      throw new Error("Clé secrète Supabase par défaut introuvable.");
    }

    const supabase = createClient(SUPABASE_URL, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    // Authenticated customers are linked to their account; guests are accepted too.
    let user: { id: string; email?: string | null } | null = null;
    let sessionToken = token;
    try {
      const jwtParts = token.split(".");
      const payload = jwtParts.length === 3 ? JSON.parse(atob(jwtParts[1].replace(/-/g, "+").replace(/_/g, "/"))) : null;
      if (!payload?.sub || payload.role === "anon") sessionToken = "";
    } catch (_) { sessionToken = ""; }
    if (sessionToken) {
      const { data: authData, error: authError } = await supabase.auth.getUser(sessionToken);
      if (authError || !authData.user) {
        return response({ success: false, error: "Session invalide ou expirée." }, 401);
      }
      user = authData.user;
    }
    const body = await req.json();
    const guestToken = typeof body.guestToken === 'string' ? body.guestToken : '';
    if (!user && !/^[a-f0-9-]{72}$/.test(guestToken)) {
      return response({success:false,error:'Confirme le mode invité pour continuer.'},401);
    }
    if (user && guestToken) return response({success:false,error:'Session modifiée. Rouvre le panier.'},409);

    let profil: any = null;
    if (user) {
      const { data, error } = await supabase.from("profiles")
        .select("id, pseudo, first_name, last_name, phone")
        .eq("id", user.id).maybeSingle();
      if (error) throw new Error(`Impossible de vérifier le profil client : ${error.message}`);
      profil = data;
    }

    // 3. Vérifier les données du panier

    const items = body.items;
    const livraison = body.livraison;
    const codePromo = String(body.codePromo || "").trim().toUpperCase();
    const idempotencyKey = String(body.idempotencyKey || req.headers.get("x-checkout-idempotency-key") || "");

    if (!Array.isArray(items) || items.length === 0) {
      return response({
        success: false,
        error: "Le panier est vide.",
      }, 400);
    }

    if (
      !livraison ||
      !String(livraison.adresse || "").trim() ||
      !String(livraison.codePostal || "").trim() ||
      !String(livraison.ville || "").trim()
    ) {
      return response({
        success: false,
        error: "Adresse de livraison incomplète.",
      }, 400);
    }

    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(livraison.heureSouhaitee || ""))) {
      return response({ success: false, error: "Indique une heure de livraison souhaitée valide." }, 400);
    }

    if (items.length > 50) {
      return response({
        success: false,
        error: "Panier trop volumineux.",
      }, 400);
    }

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
      return response({ success: false, error: "Identifiant de commande invalide. Recharge le panier et réessaie." }, 400);
    }

    // A retry after a timeout must return the already saved order, even if a
    // product or delivery rule changed between the first request and retry.
    const { data: existingOrder, error: existingOrderError } = await supabase
      .from("orders")
      .select("id, order_number, customer_id, subtotal, discount, delivery_fee, total")
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();
    if (existingOrderError) throw new Error(`Impossible de vérifier une commande déjà enregistrée : ${existingOrderError.message}`);
    if (existingOrder) {
      if (existingOrder.customer_id !== (user?.id || null)) {
        return response({ success: false, error: "Cette commande appartient à un autre compte." }, 403);
      }
      if (!user) {
        const {data:session,error:sessionError}=await supabase.rpc('cali29_guest_chat',{p_token:guestToken,p_body:null});
        if(sessionError||!session?.active||session.reference!==existingOrder.order_number)
          return response({success:false,error:'Accès invité terminé.'},403);
      }
      const { data: existingItems, error: existingItemsError } = await supabase
        .from("order_items")
        .select("product_id, product_name, product_description, quantity, unit_price, total_price")
        .eq("order_id", existingOrder.id);
      if (existingItemsError) throw new Error(`Impossible de relire la commande enregistrée : ${existingItemsError.message}`);
      return response({
        success: true,
        order: { id: existingOrder.id, order_number: existingOrder.order_number, duplicate: true },
        items: existingItems || [],
        totals: {
          subtotal: Number(existingOrder.subtotal),
          discount: Number(existingOrder.discount),
          delivery_fee: Number(existingOrder.delivery_fee),
          total: Number(existingOrder.total),
        },
      });
    }

    const nomClient = [profil?.first_name, profil?.last_name].filter(Boolean).join(" ").trim()
      || profil?.pseudo
      || user?.email?.split("@")[0]
      || (user ? "Client" : "Invité");
    const telephoneClient = String(profil?.phone || "").trim() || null;
    if (nomClient.length > 160 || (telephoneClient && telephoneClient.length > 40)) {
      return response({ success: false, error: "Les informations du profil client sont invalides." }, 400);
    }

    // 4. Récupérer les produits publiés de CALI29
    const { data: produits, error: produitsError } = await supabase
      .from("products")
      .select(`
        id,
        legacy_id,
        name,
        description,
        price,
        status,
        track_stock,
        product_prices (
          quantity_min,
          quantity_max,
          total_price,
          promo_price,
          promo_cities,
          city
        )
      `)
      .eq("shop_id", SHOP_ID)
      .eq("status", "published");

    if (produitsError) {
      console.error("ERREUR CATALOGUE SUPABASE :", produitsError);

      throw new Error(
        `Impossible de vérifier le catalogue : ${produitsError.message}`
      );
    }

    const lignesCommande = [];
    let sousTotal = 0;
    let promoProduitAppliquee = false;

    // 5. Vérifier chaque ligne du panier
    for (const item of items) {
      const idPanier = String(item.id || "");
      const quantite = Number(item.quantite);

      const grammage =
        item.grammage === null || item.grammage === undefined
          ? null
          : Number(item.grammage);

      if (
        !idPanier ||
        !Number.isInteger(quantite) ||
        quantite < 1 ||
        quantite > 100 ||
        (grammage !== null &&
          (!Number.isFinite(grammage) || grammage <= 0))
      ) {
        return response({
          success: false,
          error: "Article ou quantité invalide.",
        }, 400);
      }

      const produit = produits?.find(
        (p) => String(p.legacy_id || p.id) === idPanier
      );

      if (!produit) {
        return response({
          success: false,
          error: `Le produit "${idPanier}" n'est plus disponible.`,
        }, 400);
      }

      let prixUnitaire = Number(produit.price) || 0;
      let description = "";

      if (grammage !== null) {
        const tarifs = (produit.product_prices || []).filter(
          (tarif: any) => tarif.city === null
        );

        const tarif = tarifs.find(
          (t: any) => Number(t.quantity_min) === grammage
        );

        if (!tarif) {
          return response({
            success: false,
            error: `Tarif introuvable pour ${produit.name}, ${grammage} g.`,
          }, 400);
        }

        const prixPromo = tarif.promo_price == null ? null : Number(tarif.promo_price);
        const villesPromo = Array.isArray(tarif.promo_cities) ? tarif.promo_cities : [];
        const promoAutorisee = villesPromo.length === 0 || villesPromo.some(
          (ville: string) => normaliserVille(ville) === normaliserVille(livraison.ville)
        );
        prixUnitaire = prixPromo !== null && Number.isFinite(prixPromo) && promoAutorisee
          ? prixPromo : Number(tarif.total_price);
        if (prixPromo !== null && promoAutorisee && prixPromo < Number(tarif.total_price)) promoProduitAppliquee = true;
        description = `${grammage} g`;
      }

      if (!Number.isFinite(prixUnitaire) || prixUnitaire < 0) {
        throw new Error(`Tarif invalide pour ${produit.name}.`);
      }

      const totalLigne = arrondir(prixUnitaire * quantite);

      lignesCommande.push({
        product_id: produit.id,
        product_name: produit.name,
        product_description: description,
        quantity: quantite,
        unit_price: prixUnitaire,
        total_price: totalLigne,
        // TOURNEO tracks these variants by gram even when CALI29 itself does
        // not manage stock for the product. Preserve the selected grammage in
        // the synchronization payload independently from CALI29 stock policy.
        stock_quantity: grammage !== null
          ? grammage * quantite
          : produit.track_stock ? quantite : null,
      });

      sousTotal += totalLigne;
    }

    sousTotal = arrondir(sousTotal);

    // 6. Delivery prices and minimums are read from live CALI29 settings.
    const { data: settingsRow, error: settingsError } = await supabase.from("shop_settings")
      .select("settings").eq("shop_id", SHOP_ID).maybeSingle();
    if (settingsError) throw new Error(`Impossible de lire les paramètres de livraison : ${settingsError.message}`);
    const settings = settingsRow?.settings || {};
    const villeNormalisee = normaliserVille(livraison.ville);
    const minimumMap = settings.minimum_order_by_city || {};
    const minimum = Number(minimumMap[villeNormalisee] ?? minimumMap.default ?? 0);
    if (Number.isFinite(minimum) && sousTotal < minimum) {
      return response({ success: false, error: `Minimum de commande requis à ${livraison.ville} : ${minimum} €.` }, 400);
    }

    const { data: methods, error: methodsError } = await supabase.from("delivery_methods")
      .select("id,name,fee,free_from").eq("shop_id", SHOP_ID).eq("active", true);
    if (methodsError) throw new Error(`Impossible de lire les modes de livraison : ${methodsError.message}`);
    const deliveryMethod = (methods || []).find((m: any) => /domicile|livraison/i.test(m.name || ""))
      || (methods || []).find((m: any) => !/retrait|collect/i.test(m.name || ""));
    if (!deliveryMethod) return response({ success: false, error: "Aucun mode de livraison n’est disponible actuellement." }, 409);

    const { data: zones, error: zoneError } = await supabase.from("delivery_zones")
      .select("city,surcharge").eq("shop_id", SHOP_ID).eq("active", true);
    if (zoneError) throw new Error(`Impossible de vérifier la zone de livraison : ${zoneError.message}`);
    const exactZone = (zones || []).find((zone: any) => zone.city && normaliserVille(zone.city) === villeNormalisee);
    const defaultZone = (zones || []).find((zone: any) => zone.city === null);
    if (!exactZone && !defaultZone) return response({ success: false, error: `La livraison n’est pas encore configurée à ${livraison.ville}.` }, 400);
    const surcharge = Number(exactZone?.surcharge ?? defaultZone?.surcharge ?? 0);
    const gratuiteDepuis = deliveryMethod.free_from == null ? null : Number(deliveryMethod.free_from);
    const fraisLivraison = gratuiteDepuis !== null && sousTotal >= gratuiteDepuis
      ? 0 : arrondir(Number(deliveryMethod.fee || 0) + surcharge);

    // 7. Validate promotions against database rules, never client-supplied prices.
    let reduction = 0;

    if (codePromo) {
      const now = new Date().toISOString();
      const { data: promo, error: promoError } = await supabase.from("cali29_discount_codes")
        .select("id,code,discount_type,discount_value,minimum_subtotal,starts_at,ends_at,is_active,restricted_to_accounts")
        .eq("shop_id", SHOP_ID).eq("code", codePromo).maybeSingle();
      if (promoError) throw new Error(`Impossible de vérifier le code promo : ${promoError.message}`);
      if (!promo || !promo.is_active || (promo.starts_at && promo.starts_at > now) || (promo.ends_at && promo.ends_at < now)) {
        return response({ success: false, error: "Code promo invalide ou expiré." }, 400);
      }
      if (promo.restricted_to_accounts) {
        if(!user)return response({success:false,error:'Ce code nécessite un compte.'},403);
        const { data: assignment, error: assignmentError } = await supabase.from("cali29_discount_accounts")
          .select("user_id").eq("code_id", promo.id).eq("user_id", user.id).maybeSingle();
        if (assignmentError || !assignment) return response({ success: false, error: "Ce code n’est pas attribué à ton compte." }, 403);
      }
      if (sousTotal < Number(promo.minimum_subtotal || 0)) {
        return response({ success: false, error: `Montant minimum requis pour ce code : ${Number(promo.minimum_subtotal).toFixed(2)} €.` }, 400);
      }
      reduction = promo.discount_type === "percentage"
        ? arrondir(sousTotal * Math.min(Number(promo.discount_value), 100) / 100)
        : arrondir(Math.min(sousTotal, Number(promo.discount_value)));
    }

    let snakeCredit = 0;
    if (user && Date.now() >= Date.parse("2026-12-31T23:00:00Z")) {
      const quote = await supabase.rpc("snake_dec26_check", {
        p_uid: user.id, p_subtotal: arrondir(sousTotal - reduction)
      });
      if (quote.error) throw new Error("Vérification du crédit Neon Snake indisponible.");
      snakeCredit = Number(quote.data);
      if (body.snakeCredit != null && Number(body.snakeCredit) !== snakeCredit)
        return response({success:false,error:"Crédit Neon Snake modifié. Rouvre le récapitulatif."},409);
    }
    // A loyalty reward is automatic on every tenth validated order, but never
    // stacks with a code or a product promotion. The SQL wrapper reserves it
    // in the same transaction as the order.
    let loyaltyMilestone: number | null = null;
    if (!snakeCredit && !codePromo && !promoProduitAppliquee && user) {
      const { data: loyalty, error: loyaltyError } = await supabase.rpc("_cali29_loyalty_quote", { p_user_id: user.id, p_subtotal: sousTotal });
      if (loyaltyError) throw new Error(`Impossible de vérifier la fidélité : ${loyaltyError.message}`);
      if (loyalty?.eligible_next_order && loyalty.available_reward_milestone) {
        loyaltyMilestone = Number(loyalty.available_reward_milestone);
        reduction = arrondir(reduction + Number(loyalty.reward_amount_cents) / 100);
      }
    }
    if (sousTotal - reduction < minimum) {
      return response({ success: false, error: `Après remise, le minimum de commande à ${livraison.ville} n’est plus atteint (${minimum} €).` }, 400);
    }

    reduction = arrondir(reduction + snakeCredit);
    const total = Math.max(
      0,
      arrondir(sousTotal - reduction + fraisLivraison)
    );

    // 8. Prepare validated customer and address fields.
    const adresseLivraison = {
      adresse: String(livraison.adresse).trim().slice(0, 240),
      codePostal: String(livraison.codePostal).trim().slice(0, 20),
      ville: String(livraison.ville).trim().slice(0, 100),
      heureSouhaitee: String(livraison.heureSouhaitee),
      instructions: String(livraison.instructions || "").trim().slice(0, 500),
    };

    // 9. Enregistrer la commande et ses lignes en une transaction SQL
    const params = {
        p_idempotency_key: idempotencyKey,
        p_customer_id: user?.id || null,
        p_customer_name: nomClient,
        p_customer_email: user?.email || null,
        p_customer_phone: telephoneClient,
        p_delivery_method_id: deliveryMethod.id,
        p_delivery_method_name: deliveryMethod.name,
        p_delivery_address: adresseLivraison,
        p_subtotal: sousTotal,
        p_delivery_fee: fraisLivraison,
        p_discount: reduction,
        p_total: total,
        p_items: lignesCommande,
        p_loyalty_milestone: loyaltyMilestone,
    };
    const {data:resultat,error:insertionError}=snakeCredit
      ? await supabase.rpc("snake_dec26_checkout",{p_args:params,p_credit:snakeCredit})
      : user
      ? await supabase.rpc("enregistrer_commande_cali29_v2",params)
      : await supabase.rpc("cali_guest_create",{p_token:guestToken,p_args:params});

    if (insertionError) {
      console.error("ERREUR ENREGISTREMENT COMMANDE :", insertionError);

      throw new Error(
        `L'enregistrement de la commande a échoué : ${insertionError.message}`
      );
    }

    let tourneoSync: { success: boolean; error?: string } = { success: false, error: "Synchronisation non configurée." };
    const tourneoUrl = Deno.env.get("TOURNEO_ORDER_WEBHOOK_URL");
    const tourneoToken = Deno.env.get("TOURNEO_WEBHOOK_TOKEN");
    if (tourneoUrl && tourneoToken) {
      try {
        const syncResponse = await fetch(tourneoUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-cali29-token": tourneoToken },
          body: JSON.stringify({
            reference: String(resultat?.order_number || resultat?.id || resultat?.order_id || resultat),
            cali29_order_id: resultat?.id || resultat?.order_id || null,
            customer_id: user?.id || null,
            source_system: "cali29",
            customer_name: nomClient,
            customer_phone: telephoneClient,
            delivery: { ...adresseLivraison, instructions: String(livraison.instructions || "") },
            items: lignesCommande.map((item: any) => ({
              name: item.product_name,
              // TOURNEO reçoit une unité exploitable pour le stock, jamais la description CALI29.
              unit: item.stock_quantity != null ? "G" : "unité",
              quantity: item.quantity,
              stock_quantity: item.stock_quantity,
              unit_price: item.unit_price,
            })),
            total,
            totals: {
              subtotal: sousTotal,
              discount: reduction,
              delivery_fee: fraisLivraison,
              total,
            },
          }),
        });
        if (!syncResponse.ok) throw new Error(`TOURNEO HTTP ${syncResponse.status}`);
        tourneoSync = { success: true };
      } catch (syncError) {
        console.error("Synchronisation TOURNEO échouée :", syncError);
        tourneoSync = { success: false, error: "Commande CALI29 enregistrée, synchronisation TOURNEO à vérifier." };
      }
    }

    const syncedOrderId = resultat?.id || resultat?.order_id;
    if (syncedOrderId) {
      const { error: outboxError } = await supabase.from("tourneo_order_sync_outbox").update({
        attempts: 1,
        delivered_at: tourneoSync.success ? new Date().toISOString() : null,
        last_error: tourneoSync.success ? null : (tourneoSync.error || "Synchronisation à reprendre."),
      }).eq("order_id", syncedOrderId);
      if (outboxError) console.warn("Impossible de mettre à jour le reçu de synchronisation TOURNEO :", outboxError.message);
    }

    return response({
      success: true,
      order: resultat,
      items: lignesCommande,
      tourneo_sync: tourneoSync,
      totals: { subtotal: sousTotal, discount: reduction, delivery_fee: fraisLivraison, total },
    });

  } catch (error) {
    console.error("Edge Function enregistrer-commande :", error);

    return response({
      success: false,
      error: error instanceof Error
        ? error.message
        : "Erreur serveur lors de la commande.",
    }, 500);
  }
});
