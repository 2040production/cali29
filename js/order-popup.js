/* ==========================================
   ORDER POPUP - CALI29 V2
   LIVRAISON > RÉCAPITULATIF > CONTACT
   ENREGISTREMENT SUPABASE
========================================== */

const ORDER_FUNCTION = "enregistrer-commande";

/* ==========================================
   ÉLÉMENTS HTML
========================================== */

const orderPopup = document.getElementById("order-popup");
const orderItems = document.getElementById("order-popup-items");
const orderTotal = document.getElementById("order-popup-total");

const orderButton = document.getElementById("commander-panier");
const deliveryForm = document.getElementById("delivery-form");
const deliveryBack = document.getElementById("delivery-back");

const orderSummary = document.getElementById("order-popup-summary");
const orderOptions = document.getElementById("order-popup-options");
const orderDescription = document.getElementById("order-popup-description");
const copyOrderRecapButton = document.getElementById("copy-order-recap");
const submitOrderButton = document.getElementById("submit-cali-order");
const orderCopyFeedback = document.getElementById("order-copy-feedback");
const orderSuccessCopyFeedback = document.getElementById("order-success-copy-feedback");
const orderRecapFallback = document.getElementById("order-recap-fallback");

const orderSuccess = document.getElementById("order-popup-success");
const orderSuccessReference = document.getElementById("order-success-reference");
const orderSuccessMessage = document.getElementById("order-success-message");
const orderSuccessClose = document.getElementById("order-success-close");
const orderFooter = document.getElementById("order-popup-footer");

let coordonneesLivraison = null;
let commandeEnCours = false;
let commandeEnregistree = null;
let cleIdempotenceCheckout = sessionStorage.getItem("cali29CheckoutKey") || "";
let recapitulatifEnregistre = "";
let snakeCredit = 0;
let remiseFideliteCheckout = 0;
let palierFideliteCheckout = null;


/* ==========================================
   FORMATAGE
========================================== */

function formatOrderPrice(price) {
    const montant = Number(price);

    if (!Number.isFinite(montant)) {
        return "0,00 €";
    }

    return montant.toFixed(2).replace(".", ",") + " €";
}


/* ==========================================
   RÉCAPITULATIF VISUEL
========================================== */

function ajouterLigneRecapitulatif(label, valeur, classe = "") {
    if (!orderItems) return;

    const ligne = document.createElement("div");
    ligne.className = "order-popup-item";

    if (classe) {
        ligne.classList.add(classe);
    }

    const nom = document.createElement("span");
    nom.className = "order-popup-item-name";
    nom.textContent = label;

    const prix = document.createElement("strong");
    prix.className = "order-popup-item-price";
    prix.textContent = valeur;

    ligne.append(nom, prix);
    orderItems.appendChild(ligne);
}


function ajouterTitreRecapitulatif(texte) {
    if (!orderItems) return;

    const titre = document.createElement("div");
    titre.className = "order-popup-delivery";
    titre.textContent = texte;

    orderItems.appendChild(titre);
}


/* ==========================================
   AFFICHER LES ÉTAPES
========================================== */

function afficherEtapeLivraison() {
    if (!deliveryForm || !orderSummary || !orderOptions || !orderSuccess) {
        return;
    }

    deliveryForm.hidden = false;
    orderSummary.hidden = true;
    orderOptions.hidden = true;
    orderSuccess.hidden = true;

    if (orderFooter) {
        orderFooter.hidden = false;
    }

    if (orderDescription) {
        orderDescription.textContent =
            "Renseignez votre adresse pour préparer votre commande.";
    }

    document.getElementById("delivery-address")?.focus();
}


function afficherEtapeFinale() {
    if (!deliveryForm || !orderSummary || !orderOptions || !orderSuccess) {
        return;
    }

    deliveryForm.hidden = true;
    orderSummary.hidden = false;
    orderOptions.hidden = false;
    orderSuccess.hidden = true;

    if (orderDescription) {
        orderDescription.textContent =
            "Vérifiez votre commande et choisissez votre moyen de communication.";
    }

    orderPopup?.querySelector("[data-contact]")?.focus();
}


/* ==========================================
   RÉCAPITULATIF DU PANIER
========================================== */

function afficherRecapitulatifPopup() {
    if (!Array.isArray(panier) || panier.length === 0) {
        return false;
    }

    if (!orderItems || !orderTotal) {
        console.error("Éléments du récapitulatif introuvables.");
        return false;
    }

    if (typeof calculerDetailsCommande !== "function") {
        console.error("Fonction calculerDetailsCommande introuvable.");
        return false;
    }

    const details = calculerDetailsCommande(coordonneesLivraison);

    if (!details) {
        return false;
    }

    orderItems.innerHTML = "";

    details.articles.forEach(article => {
        const ligne = document.createElement("div");
        ligne.className = "order-popup-item";

        const nom = document.createElement("span");
        nom.className = "order-popup-item-name";

        let texteNom = article.nom;

        if (article.grammage !== null && article.grammage !== undefined) {
            texteNom += " — " + article.grammage + " g";
        }

        texteNom += " × " + article.quantite;
        nom.textContent = texteNom;

        const prix = document.createElement("strong");
        prix.className = "order-popup-item-price";
        prix.textContent = formatOrderPrice(article.sousTotal);

        ligne.append(nom, prix);
        orderItems.appendChild(ligne);
    });

    ajouterTitreRecapitulatif("RÉCAPITULATIF");

    ajouterLigneRecapitulatif(
        "Sous-total produits",
        formatOrderPrice(details.sousTotal)
    );

    if (Number(details.montantReductionOffres) > 0) {
        ajouterLigneRecapitulatif(
            "Offres spéciales",
            "-" + formatOrderPrice(details.montantReductionOffres),
            "order-popup-promo"
        );
    }

    if (details.codePromo) {
        if (details.promoValide) {
            ajouterLigneRecapitulatif(
                "Code promo (" + details.codePromo + ")",
                "-" + formatOrderPrice(details.montantReduction),
                "order-popup-promo"
            );
        } else {
            ajouterLigneRecapitulatif(
                "Code promo non applicable",
                details.codePromo,
                "order-popup-promo"
            );

            const messagePromo = document.createElement("p");
            messagePromo.className = "order-popup-promo-message";
            messagePromo.textContent = details.messagePromo || "";

            orderItems.appendChild(messagePromo);
        }
    }

    if (snakeCredit) ajouterLigneRecapitulatif("Crédit Neon Snake", "-" + formatOrderPrice(snakeCredit), "order-popup-promo");
    if (remiseFideliteCheckout > 0) ajouterLigneRecapitulatif("Récompense fidélité", "-" + formatOrderPrice(remiseFideliteCheckout), "order-popup-promo");

    const texteLivraison =
        details.fraisLivraison === 0
            ? "Gratuite"
            : formatOrderPrice(details.fraisLivraison);

    ajouterLigneRecapitulatif("Livraison", texteLivraison);

    orderTotal.textContent = formatOrderPrice(Math.max(0, details.total - remiseFideliteCheckout - snakeCredit));

    if (coordonneesLivraison) {
        ajouterTitreRecapitulatif("COORDONNÉES DE LIVRAISON");

        const informations = [
            ["Adresse", coordonneesLivraison.adresse],
            ["Code postal", coordonneesLivraison.codePostal],
            ["Ville", coordonneesLivraison.ville],
            ["Heure souhaitée", coordonneesLivraison.heureSouhaitee]
        ];

        informations.forEach(([label, valeur]) => {
            ajouterLigneRecapitulatif(label, valeur);
        });
    }

    return true;
}

/* ==========================================
   CHARGER L'ADRESSE DU CLIENT CONNECTÉ
========================================== */

async function chargerAdresseClientConnecte() {
    const champAdresse = document.getElementById("delivery-address");
    const champCodePostal = document.getElementById("delivery-postcode");
    const champVille = document.getElementById("delivery-city");

    if (!champAdresse || !champCodePostal || !champVille) {
        return;
    }

    if (typeof supabaseClient === "undefined" || !supabaseClient?.auth) {
        return;
    }

    try {
        const { data: sessionData, error: sessionError } =
            await supabaseClient.auth.getSession();

        if (sessionError) {
            console.warn("CALI29 - Lecture de session impossible :", sessionError);
            return;
        }

        const user = sessionData?.session?.user;

        if (!user) return;

        const { data: profil, error } = await supabaseClient
            .from("profiles")
            .select("delivery_address, postal_code, city")
            .eq("id", user.id)
            .maybeSingle();

        if (error) {
            console.warn("CALI29 - Lecture de l'adresse impossible :", error);
            return;
        }

        if (!profil) return;

        champAdresse.value = profil.delivery_address || "";
        champCodePostal.value = profil.postal_code || "";
        champVille.value = profil.city || "";
    } catch (error) {
        console.warn("CALI29 - Préremplissage adresse :", error);
    }
}


/* ==========================================
   OUVRIR LA POPUP
========================================== */

async function ouvrirOrderPopup() {
    if (!orderPopup) return;

    if (!Array.isArray(panier) || panier.length === 0) {
        window.caliToast("Ton panier est vide.");
        return;
    }

    const session = await recupererSessionClient();
    caliGuest.reset();
    if (!session?.user && !(await caliGuest.choose())) return;
    if (session?.user) sessionStorage.removeItem("cali29.pendingGuest");

    coordonneesLivraison = null;
    commandeEnregistree = null;
    commandeEnCours = false;

    const champAdresse = document.getElementById("delivery-address");
    const champCodePostal = document.getElementById("delivery-postcode");
    const champVille = document.getElementById("delivery-city");
    const champHeure = document.getElementById("delivery-time");

    if (champAdresse) champAdresse.value = "";
    if (champCodePostal) champCodePostal.value = "";
    if (champVille) champVille.value = "";
    if (champHeure) champHeure.value = "";

    effacerErreurMinimum();
    afficherEtapeLivraison();

    orderPopup.hidden = false;
    orderPopup.style.display = "";
    orderPopup.classList.add("active");
    orderPopup.setAttribute("aria-hidden", "false");

    document.body.style.overflow = "hidden";

    if(session?.user) await chargerAdresseClientConnecte();
}


/* ==========================================
   FERMER LA POPUP
========================================== */

function fermerOrderPopup() {
    if (!orderPopup) return;

    orderPopup.classList.remove("active");
    orderPopup.setAttribute("aria-hidden", "true");
    orderPopup.hidden = true;
    orderPopup.style.display = "none";

    document.body.style.overflow = "";

    if (orderButton) {
        orderButton.focus();
    }
}


/* ==========================================
   RÉCUPÉRER L'ADRESSE
========================================== */

function recupererCoordonneesLivraison() {
    const adresse = document.getElementById("delivery-address");
    const codePostal = document.getElementById("delivery-postcode");
    const ville = document.getElementById("delivery-city");

    return {
        adresse: adresse?.value.trim() || "",
        codePostal: codePostal?.value.trim() || "",
        ville: ville?.value.trim() || "",
        heureSouhaitee: document.getElementById("delivery-time")?.value || ""
    };
}


/* ==========================================
   GESTION DES ERREURS
========================================== */

function afficherErreurMinimum(message) {
    if (!deliveryForm) return;

    let erreur = document.getElementById("order-minimum-error");

    if (!erreur) {
        erreur = document.createElement("div");
        erreur.id = "order-minimum-error";
        erreur.className = "order-minimum-error";
        erreur.setAttribute("role", "alert");

        const bouton = deliveryForm.querySelector(".delivery-continue");

        if (bouton) {
            deliveryForm.insertBefore(erreur, bouton);
        } else {
            deliveryForm.appendChild(erreur);
        }
    }

    erreur.textContent = message;
    erreur.hidden = false;
}


function effacerErreurMinimum() {
    document.getElementById("order-minimum-error")?.remove();
}

/* ==========================================
   VÉRIFIER LE MINIMUM DE COMMANDE
========================================== */

function verifierMinimumAvantCommande() {
    if (!coordonneesLivraison || !coordonneesLivraison.ville || !coordonneesLivraison.heureSouhaitee) {
        afficherErreurMinimum("Renseigne ton adresse et l’heure de livraison souhaitée.");
        return false;
    }

    if (typeof calculerDetailsCommande !== "function") {
        console.error("Fonction calculerDetailsCommande introuvable.");
        return false;
    }

    const details = calculerDetailsCommande(coordonneesLivraison);

    if (!details) {
        afficherErreurMinimum("Impossible de récupérer le panier.");
        return false;
    }

    if (details.commandeMinimumAtteint === false) {
        afficherErreurMinimum(
            "Minimum de commande non atteint.\n\n" +
            "Minimum requis : " +
            formatOrderPrice(details.minimumCommande) +
            "\nSous-total actuel : " +
            formatOrderPrice(details.sousTotal) +
            "\nMontant manquant : " +
            formatOrderPrice(details.montantManquant)
        );

        return false;
    }

    effacerErreurMinimum();
    return true;
}


/* ==========================================
   VALIDER LA LIVRAISON
========================================== */

async function validerLivraison(event) {
    event.preventDefault();

    if (!deliveryForm || !deliveryForm.reportValidity()) {
        return;
    }

    coordonneesLivraison = recupererCoordonneesLivraison();

    if (!(await chargerConfigurationCommande())) {
        window.caliToast("Impossible de vérifier les frais de livraison. Réessaie dans un instant.", "error");
        return;
    }

    if (!verifierMinimumAvantCommande()) {
        return;
    }

    remiseFideliteCheckout = 0; palierFideliteCheckout = null;
    const detailsFidelite = calculerDetailsCommande(coordonneesLivraison);
    const promoVariante = (panier || []).some(article => {
        const produit = (window.produits || []).find(p => String(p.id) === String(article.id));
        const tarif = produit?.tarifs?.find(t => Number(t.grammage) === Number(article.grammage));
        if (!tarif?.enPromo) return false;
        const villes = tarif.villesPromo || [];
        const ville = String(coordonneesLivraison.ville || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
        return !villes.length || villes.some(v => String(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim() === ville);
    });
    const sessionFidelite = await recupererSessionClient().catch(() => null);
    snakeCredit = 0;
    if (sessionFidelite?.user && detailsFidelite) {
        const {data,error} = await supabaseClient.rpc('snake_dec26_credit', {
            p_subtotal: Number((detailsFidelite.total-detailsFidelite.fraisLivraison).toFixed(2))
        });
        if (error && Date.now() >= Date.parse('2026-12-31T23:00:00Z')) {
            window.caliToast('Crédit Neon Snake indisponible. Réessaie dans un instant.', 'error');
            return;
        }
        snakeCredit = Number(data || 0);
    }
    if (!snakeCredit && sessionFidelite?.user && !promoVariante && !detailsFidelite?.codePromo && !(Number(detailsFidelite?.montantReductionOffres) > 0)) {
        const {data:fid,error:fidError}=await supabaseClient.rpc("customer_loyalty_quote", {p_subtotal: detailsFidelite.sousTotal});
        if (!fidError && fid?.eligible_next_order && fid.available_reward_milestone) {
            const montantFidelite = Number(fid.reward_amount_cents) / 100;
            if (detailsFidelite.sousTotal - montantFidelite < detailsFidelite.minimumCommande) {
                window.caliToast(`Après la remise fidélité, le minimum de commande à ${coordonneesLivraison.ville} ne serait plus atteint.`,"error"); return;
            }
            remiseFideliteCheckout=montantFidelite; palierFideliteCheckout=Number(fid.available_reward_milestone);
        }
    }

    if (!afficherRecapitulatifPopup()) {
        window.caliToast("Impossible de récupérer le panier. Vérifie son contenu.");
        return;
    }

    afficherEtapeFinale();
}


/* ==========================================
   RETOUR AUX COORDONNÉES
========================================== */

function retournerLivraison() {
    afficherEtapeLivraison();
}


/* ==========================================
   COPIER LE MESSAGE POUR SIGNAL
========================================== */

async function copierMessageCommande(message) {
    if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(message);
        return true;
    }

    const textarea = document.createElement("textarea");

    textarea.value = message;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";

    document.body.appendChild(textarea);
    textarea.select();

    const resultat = document.execCommand("copy");

    textarea.remove();

    if (!resultat) {
        throw new Error("Copie impossible");
    }

    return true;
}

/* ==========================================
   COPIER LE RÉCAPITULATIF EN SECOURS
========================================== */


/* ==========================================
   ANIMATION APRÈS COPIE DU RÉCAPITULATIF
========================================== */

/* ==========================================
   RÉCUPÉRER LA SESSION CLIENT
========================================== */

async function recupererSessionClient() {
    if (typeof supabaseClient === "undefined") {
        return null;
    }

    const { data, error } = await supabaseClient.auth.getSession();

    if (error) {
        throw new Error("Impossible de vérifier la connexion client.");
    }

    return data?.session || null;
}


/* ==========================================
   ENREGISTRER LA COMMANDE CÔTÉ SERVEUR
========================================== */

/* ==========================================
   CHOIX DU MOYEN DE CONTACT
========================================== */

/* ==========================================
   INITIALISATION
========================================== */

// CALI29 records the order before showing success. The idempotency key persists
// across retries in this tab, so a network retry cannot create a second order.
function obtenirCleIdempotenceCheckout() {
    if (!cleIdempotenceCheckout) {
        cleIdempotenceCheckout = crypto.randomUUID();
        sessionStorage.setItem("cali29CheckoutKey", cleIdempotenceCheckout);
    }
    return cleIdempotenceCheckout;
}

function construireRecapitulatifEnregistre(resultat) {
    const ref = resultat?.order?.order_number || "Référence en attente";
    const lignes = Array.isArray(resultat?.items) ? resultat.items : [];
    const totals = resultat?.totals || {};
    const produits = lignes.map(item => {
        const poids = Number(item.stock_quantity) > 0 && Number(item.quantity) > 0
            ? ` — ${Number(item.stock_quantity) / Number(item.quantity)} g`
            : "";
        return `• ${item.quantity} × ${item.product_name}${poids} · ${formatOrderPrice(item.unit_price)} / unité · ${formatOrderPrice(item.total_price)}`;
    });
    return [
        `CALI29 — COMMANDE ${ref}`,
        "",
        "DÉTAIL DE LA COMMANDE",
        ...produits,
        "",
        `ADRESSE : ${coordonneesLivraison.adresse}, ${coordonneesLivraison.codePostal} ${coordonneesLivraison.ville}`,
        `HEURE SOUHAITÉE : ${coordonneesLivraison.heureSouhaitee}`,
        "",
        `Sous-total : ${formatOrderPrice(totals.subtotal)}`,
        `Réduction : -${formatOrderPrice(totals.discount)}`,
        `Livraison : ${formatOrderPrice(totals.delivery_fee)}`,
        `MONTANT TOTAL : ${formatOrderPrice(totals.total)}`
    ].join("\n");
}

async function enregistrerEtConfirmerCommande() {
    if (commandeEnCours || !coordonneesLivraison) return;
    commandeEnCours = true;
    if (submitOrderButton) {
        submitOrderButton.disabled = true;
        submitOrderButton.textContent = "ENREGISTREMENT…";
    }
    try {
        const session = await recupererSessionClient();
        const resultat = await enregistrerCommandeServeur(session);
        recapitulatifEnregistre = construireRecapitulatifEnregistre(resultat);
        const reference = resultat.order?.order_number || "Commande enregistrée";
        if (orderSuccessReference) orderSuccessReference.textContent = `Référence : ${reference}`;
        if (orderSuccessMessage) orderSuccessMessage.textContent =
            "Votre commande a été enregistrée et transmise à notre équipe.";
        const chatInfo = document.getElementById("order-chat-followup");
        if (session?.user && chatInfo) {
            chatInfo.hidden=false;
            chatInfo.textContent="Après validation par l’équipe, une discussion sera disponible dans votre espace client.";
        }
        if (!session?.user) caliGuest.saved();
        if (orderSuccessCopyFeedback) orderSuccessCopyFeedback.textContent = "";
        if (deliveryForm) deliveryForm.hidden = true;
        if (orderSummary) orderSummary.hidden = true;
        if (orderOptions) orderOptions.hidden = true;
        if (orderSuccess) orderSuccess.hidden = false;
        if (orderFooter) orderFooter.hidden = true;
        sessionStorage.removeItem("cali29CheckoutKey");
        cleIdempotenceCheckout = "";
        if (typeof viderPanier === "function") viderPanier();
        orderSuccessClose?.focus();
    } catch (error) {
        console.error("CALI29 — Enregistrement de commande :", error);
        if (orderCopyFeedback) orderCopyFeedback.textContent = error.message || "Impossible d’enregistrer la commande.";
        else window.caliToast?.(error.message || "Impossible d’enregistrer la commande.", "error");
    } finally {
        commandeEnCours = false;
        if (submitOrderButton) {
            submitOrderButton.disabled = false;
            submitOrderButton.textContent = "CONFIRMER ET ENREGISTRER";
        }
    }
}

async function copierRecapitulatifPourTelegram() {
    if (!commandeEnregistree || !recapitulatifEnregistre) return;
    try {
        await copierMessageCommande(recapitulatifEnregistre);
        if (orderSuccessCopyFeedback) orderSuccessCopyFeedback.textContent =
            "Récapitulatif copié. Vous pouvez l’envoyer à l’équipe sur Telegram.";
        if (copyOrderRecapButton) {
            copyOrderRecapButton.textContent = "RÉCAPITULATIF COPIÉ ✓";
            copyOrderRecapButton.classList.add("is-copied");
            window.setTimeout(() => {
                copyOrderRecapButton.textContent = "COPIER MON RÉCAPITULATIF";
                copyOrderRecapButton.classList.remove("is-copied");
            }, 2400);
        }
    } catch (error) {
        if (orderRecapFallback) {
            orderRecapFallback.hidden = false;
            orderRecapFallback.value = recapitulatifEnregistre;
            orderRecapFallback.focus();
            orderRecapFallback.select();
        }
        if (orderSuccessCopyFeedback) orderSuccessCopyFeedback.textContent =
            "La copie automatique n’est pas disponible. Le texte est sélectionné : copiez-le manuellement.";
    }
}

async function enregistrerCommandeServeur(session) {
    if (commandeEnregistree) return commandeEnregistree;
    if (typeof supabaseClient === "undefined") throw new Error("La boutique ne peut pas contacter le serveur.");
    const articles = panier.map(article => ({
        id: article.id,
        grammage: article.grammage ?? null,
        quantite: Number(article.quantite)
    }));
    const body = {
        items: articles,
        livraison: coordonneesLivraison,
        idempotencyKey: obtenirCleIdempotenceCheckout(),
        codePromo: typeof codePromoActif !== "undefined" ? codePromoActif : ""
        ,loyaltyMilestone: palierFideliteCheckout, snakeCredit
    };
    if (caliGuest.confirmed === Boolean(session?.user)) throw new Error("Ta session a changé. Rouvre le panier pour continuer.");
    if (!session?.user) {
        body.guestToken=caliGuest.key();
        body.loyaltyMilestone=null;
    }
    const access=await supabaseClient.rpc('cali_checkout_access',{
        p_street:body.livraison.adresse,p_zip:body.livraison.codePostal
    });
    if(access.error?.message==='cali_account_disabled'||access.data===false)
        throw new Error('Commande indisponible pour non-respect des règles du service. Contactez l’équipe si vous pensez qu’il s’agit d’une erreur.');
    if(access.error)throw new Error('Vérification de la livraison indisponible. Réessayez dans un instant.');
    const options = { body };
    if (session?.access_token) options.headers = { Authorization: `Bearer ${session.access_token}` };
    const { data, error } = await supabaseClient.functions.invoke(ORDER_FUNCTION, options);
    if (error) {
        let message = error.message || "Erreur lors de l’enregistrement.";
        if (error.context?.json) {
            try { message = (await error.context.json())?.error || message; } catch (_) {}
        }
        throw new Error(message);
    }
    if (!data?.success) throw new Error(data?.error || "L’enregistrement de la commande a échoué.");
    commandeEnregistree = data;
    return data;
}

document.addEventListener("DOMContentLoaded", () => {
    if (!orderPopup) {
        console.error("Popup de commande introuvable dans panier.html.");
        return;
    }

    if (orderButton) {
        orderButton.addEventListener("click", ouvrirOrderPopup);
    }

    if (deliveryForm) {
        deliveryForm.addEventListener("submit", validerLivraison);
    }

    if (deliveryBack) {
        deliveryBack.addEventListener("click", retournerLivraison);
    }

    if (orderSuccessClose) {
        orderSuccessClose.addEventListener("click", fermerOrderPopup);
    }

    if (copyOrderRecapButton) {
        copyOrderRecapButton.addEventListener(
            "click",
            copierRecapitulatifPourTelegram
        );
    }

    submitOrderButton?.addEventListener("click", enregistrerEtConfirmerCommande);

    orderPopup.querySelectorAll("[data-close-popup]").forEach(element => {
        element.addEventListener("click", fermerOrderPopup);
    });

    document.addEventListener("keydown", event => {
        if (
            event.key === "Escape" &&
            orderPopup.classList.contains("active") &&
            orderSuccess?.hidden
        ) {
            fermerOrderPopup();
        }
    });

});

// Le suivi invité reste indépendant de la session Supabase du compte.
const caliGuest=(()=>{
 const prefix='cali29.guest.v1.',pending='cali29.pendingGuest';
 let confirmed=false;
 function dialog(title){
  const d=document.createElement('dialog');
  d.className='cg-sheet';d.setAttribute('aria-labelledby',title);
  d.innerHTML='<button class="cg-x" type="button" aria-label="Fermer">×</button><div class="cg-inner"></div>';
  d.querySelector('button').onclick=()=>d.close();
  d.onclick=ev=>{if(ev.target===d)d.close();};
  document.body.append(d);
  d.addEventListener('close',()=>d.remove(),{once:true});
  return d;
 }
 function choose(){
  confirmed=false;
  return new Promise(resolve=>{
   const d=dialog('cg-title'),box=d.querySelector('.cg-inner');
   d.classList.add('cg-choice');
   const account=view=>{
    d.close();
    (document.getElementById('ouvrir-compte')||document.getElementById('ouvrir-compte-mobile'))?.click();
    setTimeout(()=>document.querySelector('.compte-onglet[data-vue="'+view+'"]')?.click(),0);
   };
   d.addEventListener('close',()=>resolve(confirmed),{once:true});
   const start=()=>{
    box.innerHTML=`<span class="cg-kicker">CALI29 · MON PANIER</span>
    <h2 id="cg-title">Comment continuer ?</h2>
    <p>Connecte-toi pour profiter de tes avantages ou passe commande en invité.</p>
    <button class="cg-main" data-login>Me connecter</button>
    <button class="cg-alt" data-join>Créer mon compte</button>
    <button class="cg-link" data-next>Continuer en tant qu’invité →</button>`;
    box.querySelector('[data-login]').onclick=()=>account('connexion');
    box.querySelector('[data-join]').onclick=()=>account('inscription');
    box.querySelector('[data-next]').onclick=warning;
   };
   function warning(){
    box.innerHTML=`<span class="cg-kicker">MODE INVITÉ</span>
    <h2 id="cg-title" tabindex="-1">Continuer sans compte ?</h2>
    <div class="cg-perks" id="cg-benefits"><strong>Avantages réservés aux membres</strong>
    <ul><li>Points et récompenses fidélité</li><li>Concours et parrainage</li><li>Historique des commandes</li></ul></div>
    <p id="cg-info">Aucun point ne pourra être ajouté plus tard. La discussion reste dans <b>Mon panier</b> sur ce navigateur jusqu’à la livraison, au refus ou à l’annulation.</p>
    <button class="cg-main" data-join>Créer mon compte</button>
    <button class="cg-alt" data-confirm aria-describedby="cg-benefits cg-info">Je confirme le mode invité</button>
    <button class="cg-link" data-back>Retour</button>`;
    box.scrollTop=0;box.querySelector('h2').focus({preventScroll:true});
    box.querySelector('[data-join]').onclick=()=>account('inscription');
    box.querySelector('[data-confirm]').onclick=()=>{
     try{localStorage.setItem(prefix+'test','1');localStorage.removeItem(prefix+'test');}
     catch{window.caliToast('Autorise le stockage sur cet appareil pour retrouver ta discussion.');return;}
     confirmed=true;d.close();
    };
    box.querySelector('[data-back]').onclick=()=>{start();box.querySelector('[data-next]').focus();};
   }
   start();d.showModal();
  });
 }
 function key(){
  if(!confirmed)throw Error('Confirme le mode invité pour continuer.');
  let value=sessionStorage.getItem(pending);
  if(!value){value=crypto.randomUUID()+crypto.randomUUID();sessionStorage.setItem(pending,value);}
  return value;
 }
 const status={pending:'En attente',confirmed:'Confirmée',preparing:'En préparation',shipped:'En livraison',not_delivered:'Livraison à reprendre'};
 const tracked=new Map();
 function track(token){
  if(tracked.has(token))return tracked.get(token);
  const btn=document.createElement('button');
  btn.className='cg-track';btn.type='button';btn.hidden=true;
  const root=document.getElementById('panier-vide')||document.querySelector('main');
  root.before(btn);
  let popup=null,last='',busy=false,reading=false,expired=false;
  const query=async(body=null)=>{
   const {data,error}=await supabaseClient.rpc('cali29_guest_chat',{p_token:token,p_body:body});
   if(error)throw error;
   return data;
  };
  function expire(){
   expired=true;clearInterval(timer);tracked.delete(token);localStorage.removeItem(prefix+token);
   btn.remove();
   if(popup?.open)popup.querySelector('.cg-inner').innerHTML='<h2 id="cg-chat-title">Suivi terminé</h2><p>La session invitée a expiré.</p>';
  }
  async function check(){
   if(reading||expired||busy)return;
   reading=true;
   try{
    const data=await query();
    if(!data?.active){expire();return;}
    btn.hidden=false;btn.textContent=data.reference+' · '+(status[data.status]||'En cours')+' · Discussion';
    if(!popup?.open)return;
    const box=popup.querySelector('.cg-inner'),log=box.querySelector('[role=log]');
    box.querySelector('h2').textContent=data.reference;
    box.querySelector('small').textContent=(status[data.status]||'En cours')+(data.open?'':' · Discussion fermée');
    box.querySelector('form').hidden=!data.open;
    const messages=data.messages||[],marker=messages.at(-1)?.id||'empty';
    if(last===marker)return;
    const follow=!last||log.scrollHeight-log.scrollTop-log.clientHeight<60;
    last=marker;log.replaceChildren();
    if(!messages.length)log.textContent='Écris ici pour contacter l’équipe.';
    for(const m of messages){
     const p=document.createElement('p'),label=document.createElement('strong');
     label.textContent=({customer:'Moi',driver:'Livreur',admin:'Équipe',system:'CALI29'})[m.role]||'Équipe';
     p.append(label,document.createElement('br'),document.createTextNode(m.body||'Pièce jointe'));
     if(m.role==='customer')p.className='cg-mine';
     log.append(p);
    }
    if(follow)log.scrollTop=log.scrollHeight;
   }catch{
    if(popup?.open)popup.querySelector('small').textContent='Connexion interrompue · nouvelle tentative automatique';
   }finally{reading=false;}
  }
  btn.onclick=()=>{
   if(expired||popup?.open)return;
   popup=dialog('cg-chat-title');last='';
   popup.querySelector('.cg-inner').innerHTML=`<span class="cg-kicker">SUIVI INVITÉ</span><h2 id="cg-chat-title">Ma commande</h2>
   <small>Actualisation…</small><div class="cg-log" role="log"></div><form hidden><label>Ton message<textarea maxlength="1000" required rows="2"></textarea></label>
   <button class="cg-main">Envoyer</button><span role="alert"></span></form>`;
   const form=popup.querySelector('form'),input=form.querySelector('textarea');
   form.onsubmit=async ev=>{
    ev.preventDefault();const body=input.value.trim();if(!body||busy||expired)return;
    busy=true;input.disabled=true;form.querySelector('button').disabled=true;form.querySelector('span').textContent='';
    try{const data=await query(body);if(!data?.active)return expire();if(data.sent)input.value='';else form.querySelector('span').textContent='Message non envoyé.';}
    catch{form.querySelector('span').textContent='Envoi non confirmé. Vérifie la discussion avant de réessayer.';}
    finally{busy=false;input.disabled=false;form.querySelector('button').disabled=false;void check();}
   };
   popup.showModal();void check();
  };
  const timer=setInterval(()=>{if(!document.hidden)void check();},7000);
  tracked.set(token,btn);void check();return btn;
 }
 function saved(){
  const token=key();
  localStorage.setItem(prefix+token,'active');sessionStorage.removeItem(pending);confirmed=false;
  const btn=track(token),info=document.getElementById('order-chat-followup');
  if(info){
   info.hidden=false;info.textContent='Suivi disponible dans Mon panier sur ce navigateur, jusqu’à la fin de la commande.';
   const open=document.createElement('button');open.type='button';open.className='cg-alt';open.textContent='Ouvrir la discussion';
   open.onclick=()=>{fermerOrderPopup();btn.click();};info.append(open);
  }
 }
 document.addEventListener('DOMContentLoaded',()=>{
  try{for(const k of Object.keys(localStorage))if(k.startsWith(prefix)&&k.length===prefix.length+72)track(k.slice(prefix.length));}catch{}
 });
 return {choose,key,saved,reset(){confirmed=false;},get confirmed(){return confirmed;}};
})();
