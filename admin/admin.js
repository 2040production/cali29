/* =========================================================
   ADMIN CALI29
   DASHBOARD + GESTION DU CATALOGUE
========================================================= */


/* =========================================================
   1. RÉCUPÉRATION DES DONNÉES
========================================================= */

const CLE_CATALOGUE = "catalogueCali29";
const VERSION_CATALOGUE = 4;

document.addEventListener("click", event => {
    document.querySelectorAll(".admin-commandes-30-jours[open]").forEach(historique => {
        if (!historique.contains(event.target)) historique.open = false;
    });
});

function chargerCatalogue() {

    try {

        const donnees = localStorage.getItem(CLE_CATALOGUE);

        if (donnees === null) {

            localStorage.setItem(
                CLE_CATALOGUE,
                JSON.stringify(produits)
            );

            localStorage.setItem(
                "catalogueCali29Version",
                String(VERSION_CATALOGUE)
            );

            return [...produits];

        }

        const catalogueSauvegarde = JSON.parse(donnees);

        if (!Array.isArray(catalogueSauvegarde)) {
            throw new Error("Catalogue invalide.");
        }

        const versionStockee = Number(
            localStorage.getItem("catalogueCali29Version") || 0
        );

        if (versionStockee < VERSION_CATALOGUE) {

            const catalogueFusionne = new Map();

            produits.forEach(produit => {
                catalogueFusionne.set(produit.id, { ...produit });
            });

            catalogueSauvegarde.forEach(produit => {

                if (!produit.id) return;

                catalogueFusionne.set(produit.id, {
                    ...(catalogueFusionne.get(produit.id) || {}),
                    ...produit
                });

            });

            const nouveauCatalogue = [
                ...catalogueFusionne.values()
            ];

            localStorage.setItem(
                CLE_CATALOGUE,
                JSON.stringify(nouveauCatalogue)
            );

            localStorage.setItem(
                "catalogueCali29Version",
                String(VERSION_CATALOGUE)
            );

            return nouveauCatalogue;

        }

        return catalogueSauvegarde;

    } catch (erreur) {

        console.error("Erreur de lecture du catalogue :", erreur);

        return [...produits];

    }

}

let catalogue = chargerCatalogue();


function creerSlugProduit(nom) {
    return String(nom || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function afficherEtatCatalogueAdmin(message) {
    const liste = document.getElementById("liste-produits");
    if (!liste) return;
    liste.innerHTML = "";
    const ligne = document.createElement("tr");
    const cellule = document.createElement("td");
    cellule.colSpan = 5;
    cellule.textContent = message;
    ligne.appendChild(cellule);
    liste.appendChild(ligne);
}

async function chargerCatalogueSupabaseAdmin() {
    if (typeof supabaseClient === "undefined") throw new Error("Supabase n'est pas initialisé.");
    const { data: sessionData, error: sessionError } = await supabaseClient.auth.getSession();
    if (sessionError) throw sessionError;
    if (!sessionData?.session?.user) throw new Error("Connecte-toi avec le compte administrateur pour gérer le catalogue.");
    const { data, error } = await supabaseClient.from("products")
        .select(`id, legacy_id, name, slug, description, image_url, video_url, price, popularity, position, status, categories(name, slug), product_prices(quantity_min, quantity_max, total_price, promo_price, city)`)
        .eq("shop_id", CALI29_SHOP_ID).neq("status", "archived").order("position", { ascending: true });
    if (error) throw error;
    catalogue = (data || []).map(p => ({
        id: p.legacy_id || p.id, uuid: p.id, nom: p.name, categorie: p.categories?.slug || "",
        prix: Number(p.price) || 0,
        tarifs: (p.product_prices || []).filter(t => t.city === null)
            .map(t => ({ grammage: Number(t.quantity_min), prix: Number(t.total_price), prixPromo: t.promo_price == null ? null : Number(t.promo_price) }))
            .sort((a, b) => a.grammage - b.grammage),
        image: p.image_url || "", video: p.video_url || "", description: p.description || "",
        popularite: Number(p.popularity) || 0, status: p.status
    }));
    actualiserAffichage();
    return catalogue;
}

async function enregistrerTarifsSupabase(productId, tarifs) {
    const { error: deleteError } = await supabaseClient.from("product_prices").delete()
        .eq("product_id", productId).is("city", null);
    if (deleteError) throw deleteError;
    if (!tarifs.length) return;
    const { error } = await supabaseClient.from("product_prices").insert(tarifs.map(t => ({
        product_id: productId, quantity_min: t.grammage, quantity_max: t.grammage,
        total_price: t.prix, promo_price: t.prixPromo ?? null, city: null
    })));
    if (error) throw error;
}

async function sauvegarderProduitSupabase(donnees, produitExistant = null) {
    const { data: categorie, error: categorieError } = await supabaseClient.from("categories")
        .select("id").eq("slug", donnees.categorie).maybeSingle();
    if (categorieError) throw categorieError;
    if (!categorie?.id) throw new Error("Catégorie introuvable dans Supabase : " + donnees.categorie);
    const payload = {
        shop_id: CALI29_SHOP_ID, category_id: categorie.id, name: donnees.nom,
        slug: creerSlugProduit(donnees.nom) + (produitExistant ? "" : "-" + Date.now().toString(36)),
        description: donnees.description, image_url: donnees.image || null, price: donnees.prix,
        status: produitExistant?.status || "published", popularity: produitExistant?.popularite || 0,
        position: produitExistant ? catalogue.findIndex(p => p.id === produitExistant.id) : catalogue.length
    };
    let produitDb;
    if (produitExistant?.uuid) {
        const { data, error } = await supabaseClient.from("products").update(payload)
            .eq("id", produitExistant.uuid).select("id").single();
        if (error) throw error;
        produitDb = data;
    } else {
        payload.legacy_id = "cali29-" + creerSlugProduit(donnees.nom) + "-" + Date.now();
        const { data, error } = await supabaseClient.from("products").insert(payload).select("id").single();
        if (error) throw error;
        produitDb = data;
    }
    await enregistrerTarifsSupabase(produitDb.id, donnees.tarifs);
    await chargerCatalogueSupabaseAdmin();
}


/* =========================================================
   2. SAUVEGARDE DU CATALOGUE
========================================================= */

function sauvegarderCatalogue() {

    try {

        if (!Array.isArray(catalogue)) {
            throw new Error("Le catalogue à sauvegarder est invalide.");
        }

        localStorage.setItem(
            CLE_CATALOGUE,
            JSON.stringify(catalogue)
        );

        localStorage.setItem(
            "catalogueCali29Version",
            String(VERSION_CATALOGUE)
        );

        return true;

    } catch (erreur) {

        console.error(
            "Erreur de sauvegarde du catalogue :",
            erreur
        );

        window.caliToast(
            "Impossible d'enregistrer le catalogue. " +
            "Vérifie les paramètres de stockage de ton navigateur."
        );

        return false;

    }

}


/* =========================================================
   3. NAVIGATION ADMINISTRATION
========================================================= */

function ouvrirOngletAdmin(nomOnglet) {

    const lien = document.querySelector(
        `[data-admin-tab="${nomOnglet}"]`
    );

    if (lien) {
        lien.click();
    }

}


/* =========================================================
   4. AFFICHAGE DES PRODUITS
========================================================= */

function afficherProduits(listeProduits = catalogue) {

    const liste = document.getElementById("liste-produits");

    if (!liste) return;

    liste.innerHTML = "";

    if (listeProduits.length === 0) {

        const ligne = document.createElement("tr");
        const cellule = document.createElement("td");

        cellule.colSpan = 5;
        cellule.textContent = "Aucun produit trouvé.";

        ligne.appendChild(cellule);
        liste.appendChild(ligne);

        return;

    }

    listeProduits.forEach(produit => {

        const ligne = document.createElement("tr");

        // Nom
        const celluleNom = document.createElement("td");
        celluleNom.textContent = produit.nom || "";

        // Catégorie
        const celluleCategorie = document.createElement("td");
        celluleCategorie.textContent = produit.categorie || "";

        // Prix
        const cellulePrix = document.createElement("td");

        cellulePrix.textContent =
            Number(produit.prix).toFixed(2) + " €";

        // Tarifs
        const celluleTarifs = document.createElement("td");

        celluleTarifs.textContent =
            produit.tarifs && produit.tarifs.length
                ? produit.tarifs.length + " tarifs"
                : "Prix unique";

        // Actions
        const celluleActions = document.createElement("td");

        const boutonModifier = document.createElement("button");

        boutonModifier.type = "button";
        boutonModifier.textContent = "Modifier";
        boutonModifier.className = "btn-modifier";
        boutonModifier.dataset.id = produit.id;

        const boutonSupprimer = document.createElement("button");

        boutonSupprimer.type = "button";
        boutonSupprimer.textContent = "Supprimer";
        boutonSupprimer.className = "btn-supprimer";
        boutonSupprimer.dataset.id = produit.id;

        celluleActions.append(
            boutonModifier,
            boutonSupprimer
        );

        ligne.append(
            celluleNom,
            celluleCategorie,
            cellulePrix,
            celluleTarifs,
            celluleActions
        );

        liste.appendChild(ligne);

    });

}

/* =========================================================
   5. STATISTIQUES CATALOGUE
========================================================= */

function actualiserStatistiques() {

    const nombreProduits =
        document.getElementById("nombre-produits");

    const nombreCategories =
        document.getElementById("nombre-categories");

    const categories = new Set(
        catalogue.map(produit => produit.categorie)
    );

    if (nombreProduits) {
        nombreProduits.textContent = catalogue.length;
    }

    if (nombreCategories) {
        nombreCategories.textContent = categories.size;
    }

}


/* =========================================================
   6. STATISTIQUES DASHBOARD
========================================================= */

function actualiserDashboardCatalogue() {

    const nombreProduits = catalogue.length;

    const categories = new Set(
        catalogue.map(produit => produit.categorie)
    );

    const elementsProduits = [
        document.getElementById("dashboard-produits"),
        document.getElementById("dashboard-nombre-produits")
    ];

    elementsProduits.forEach(element => {

        if (element) {
            element.textContent = nombreProduits;
        }

    });

    const elementCategories = document.getElementById(
        "dashboard-nombre-categories"
    );

    if (elementCategories) {
        elementCategories.textContent = categories.size;
    }

}


/* =========================================================
   7. DASHBOARD VENTES — SUPABASE
========================================================= */

const CALI29_SHOP_ID = "5a2d6373-8f06-4fb9-ac90-a87d237a8cbc";
const CALI29_PERIODE_DEFAUT = 30;
let commandesSupabase = [];
let lignesCommandesSupabase = [];
let chargementVentesEnCours = false;
let ventesChargees = false;

const formatEuroAdmin = montant =>
    new Intl.NumberFormat("fr-FR", {
        style: "currency",
        currency: "EUR"
    }).format(Number(montant) || 0);

const formatDateAdmin = valeur => {
    if (!valeur) return "—";
    const date = new Date(valeur);
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat("fr-FR", {
        dateStyle: "short",
        timeStyle: "short"
    }).format(date);
};

function afficherMessageAdmin(conteneur, message, classe = "dashboard-empty") {
    if (!conteneur) return;
    conteneur.innerHTML = "";
    const paragraphe = document.createElement("p");
    paragraphe.className = classe;
    paragraphe.textContent = message;
    conteneur.appendChild(paragraphe);
}

function obtenirPeriodeVentes() {
    const select = document.getElementById("periode-ventes");
    const valeur = Number(select?.value || CALI29_PERIODE_DEFAUT);
    return [7, 30, 90].includes(valeur) ? valeur : CALI29_PERIODE_DEFAUT;
}

function commandesDansPeriode(nombreJours) {
    const debut = new Date();
    debut.setHours(0, 0, 0, 0);
    debut.setDate(debut.getDate() - (nombreJours - 1));
    return commandesSupabase.filter(commande => {
        const date = new Date(commande.created_at);
        return !Number.isNaN(date.getTime()) && date >= debut;
    });
}

function actualiserDashboardVentes() {
    const periode = obtenirPeriodeVentes();
    const commandes = commandesDansPeriode(periode);
    const ca = commandes.reduce((total, commande) => total + Number(commande.total || 0), 0);
    const nombre = commandes.length;
    const panier = nombre ? ca / nombre : 0;

    const elementCA = document.getElementById("dashboard-ca");
    const elementCommandes = document.getElementById("dashboard-commandes");
    const elementPanier = document.getElementById("dashboard-panier-moyen");

    if (elementCA) elementCA.textContent = formatEuroAdmin(ca);
    if (elementCommandes) elementCommandes.textContent = String(nombre);
    if (elementPanier) elementPanier.textContent = formatEuroAdmin(panier);

    actualiserGraphiqueVentes();
    afficherCommandesRecentes();
    afficherMeilleuresVentes();
    afficherListeCommandes();
}

function afficherGraphiqueVentesVide(message = "Aucune commande sur cette période.") {
    const canvas = document.getElementById("ventes-chart");
    const zoneMessage = document.getElementById("graphique-ventes-vide");

    if (canvas) {
        const contexte = canvas.getContext("2d");
        if (contexte) contexte.clearRect(0, 0, canvas.width, canvas.height);
        canvas.style.display = "none";
    }
    if (zoneMessage) {
        zoneMessage.style.display = "flex";
        const texte = zoneMessage.querySelector("strong");
        if (texte) texte.textContent = message;
        const description = zoneMessage.querySelector("p");
        if (description) description.textContent = "";
    }
}

function actualiserGraphiqueVentes() {
    const canvas = document.getElementById("ventes-chart");
    const zoneMessage = document.getElementById("graphique-ventes-vide");
    if (!canvas) return;

    // Le graphique suit les changements de largeur (mobile, rotation, panneau latéral).
    if (!canvas.dataset.resizeObserved && "ResizeObserver" in window) {
        const observer = new ResizeObserver(() => actualiserGraphiqueVentes());
        observer.observe(canvas.parentElement || canvas);
        canvas.dataset.resizeObserved = "true";
    }

    const periode = obtenirPeriodeVentes();
    const commandes = commandesDansPeriode(periode);
    if (!commandes.length) {
        afficherGraphiqueVentesVide();
        return;
    }

    const buckets = [];
    const maintenant = new Date();
    for (let i = periode - 1; i >= 0; i--) {
        const jour = new Date(maintenant);
        jour.setHours(0, 0, 0, 0);
        jour.setDate(jour.getDate() - i);
        const cle = `${jour.getFullYear()}-${String(jour.getMonth() + 1).padStart(2, "0")}-${String(jour.getDate()).padStart(2, "0")}`;
        buckets.push({ cle, date: jour, total: 0 });
    }

    const indexParJour = new Map(buckets.map((bucket, index) => [bucket.cle, index]));
    commandes.forEach(commande => {
        const date = new Date(commande.created_at);
        const cle = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
        const index = indexParJour.get(cle);
        if (index !== undefined) buckets[index].total += Number(commande.total || 0);
    });

    const contexte = canvas.getContext("2d");
    if (!contexte) return;
    const largeur = Math.max(Math.floor(canvas.clientWidth || 1), 1);
    const hauteur = Math.max(canvas.clientHeight || 260, 200);
    const ratio = window.devicePixelRatio || 1;
    canvas.width = largeur * ratio;
    canvas.height = hauteur * ratio;
    canvas.style.width = "100%";
    canvas.style.height = hauteur + "px";
    canvas.style.display = "block";
    contexte.scale(ratio, ratio);
    contexte.clearRect(0, 0, largeur, hauteur);

    if (zoneMessage) zoneMessage.style.display = "none";

    const marge = { haut: 18, droite: 12, bas: largeur < 360 ? 28 : 32, gauche: largeur < 360 ? 48 : 64 };
    const plotW = largeur - marge.gauche - marge.droite;
    const plotH = hauteur - marge.haut - marge.bas;
    const maximum = Math.max(...buckets.map(b => b.total), 1);
    const plafond = maximum * 1.15;

    contexte.font = `${largeur < 360 ? 10 : 11}px Manrope, Arial, sans-serif`;
    contexte.textAlign = "right";
    contexte.textBaseline = "middle";
    contexte.strokeStyle = "rgba(255,255,255,0.10)";
    contexte.fillStyle = "rgba(220,220,235,0.75)";

    for (let i = 0; i <= 4; i++) {
        const y = marge.haut + plotH * i / 4;
        contexte.beginPath();
        contexte.moveTo(marge.gauche, y);
        contexte.lineTo(largeur - marge.droite, y);
        contexte.stroke();
        const valeurAxe = Math.round(plafond * (1 - i / 4)).toLocaleString("fr-FR");
        contexte.fillText(`${valeurAxe} €`, marge.gauche - 7, y);
    }

    const points = buckets.map((bucket, index) => ({
        x: marge.gauche + (buckets.length === 1 ? plotW / 2 : plotW * index / (buckets.length - 1)),
        y: marge.haut + plotH * (1 - bucket.total / plafond),
        bucket
    }));

    contexte.strokeStyle = "#a855f7";
    contexte.lineWidth = 2.5;
    contexte.beginPath();
    points.forEach((point, index) => {
        if (index === 0) contexte.moveTo(point.x, point.y);
        else contexte.lineTo(point.x, point.y);
    });
    contexte.stroke();

    contexte.fillStyle = "#a855f7";
    points.forEach(point => {
        contexte.beginPath();
        contexte.arc(point.x, point.y, 3, 0, Math.PI * 2);
        contexte.fill();
    });

    contexte.textAlign = "center";
    contexte.textBaseline = "top";
    const pas = Math.max(1, Math.ceil(buckets.length / 6));
    points.forEach((point, index) => {
        if (index % pas !== 0 && index !== points.length - 1) return;
        const label = periode <= 7
            ? point.bucket.date.toLocaleDateString("fr-FR", { weekday: "short" })
            : point.bucket.date.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
        contexte.fillText(label, point.x, hauteur - marge.bas + 12);
    });
}

function boutonContactClient(commande,host){
    if((!commande.customer_id && !commande.guestChatId) || commande.chatStatus==='closed' ||
       !['pending','confirmed','preparing','shipped','not_delivered'].includes(commande.status))return;
    const bouton=document.createElement('button');
    bouton.type='button';
    bouton.className='admin-contact-client';
    bouton.textContent=commande.chatStatus==='open'?'Ouvrir la discussion':'Contacter le client';
    bouton.onclick=async()=>{
        bouton.disabled=true;
        try{
            const {data:id,error}=commande.guestChatId?{data:commande.guestChatId}:await supabaseClient.rpc('cali29_admin_contact',{p_order:commande.id});
            if(error||!id)throw error||new Error();
            commande.chatStatus='open';
            bouton.textContent='Ouvrir la discussion';
            document.querySelector('[data-admin-tab="discussions"]').click();
            await ouvrirDiscussionAdmin(id);
            if(chatAdminSelectionne!==id)return;
            const detail=document.getElementById('admin-chat-detail');
            detail.scrollIntoView({block:'start'});
            detail.querySelector('textarea')?.focus({preventScroll:true});
        }catch(e){
            window.caliToast(e.message==='chat_closed'?'Cette discussion est clôturée.':'Impossible d’ouvrir la discussion. Actualise les commandes.','error');
        }finally{bouton.disabled=false;}
    };
    host.appendChild(bouton);
}

function afficherCommandesRecentes() {
    const conteneur = document.getElementById("dashboard-commandes-recentes");
    if (!conteneur) return;
    conteneur.innerHTML = "";

    const recentes = commandesSupabase.slice(0, 5);
    if (!recentes.length) {
        afficherMessageAdmin(conteneur, "Aucune commande enregistrée.");
        return;
    }

    recentes.forEach(commande => {
        const ligne = document.createElement("div");
        ligne.className = "admin-commande-recente";

        const infos = document.createElement("div");
        const numero = document.createElement("strong");
        numero.textContent = commande.order_number || String(commande.id).slice(0, 8);
        const client = document.createElement("p");
        client.textContent = commande.customer_name || "Client";
        const date = document.createElement("small");
        date.textContent = formatDateAdmin(commande.created_at);
        infos.append(numero, client, date);
        boutonContactClient(commande,infos);

        const montant = document.createElement("strong");
        montant.textContent = formatEuroAdmin(commande.total);

        ligne.append(infos, montant);
        conteneur.appendChild(ligne);
    });
}

function afficherMeilleuresVentes() {
    const conteneur = document.getElementById("dashboard-meilleures-ventes");
    if (!conteneur) return;
    conteneur.innerHTML = "";

    const ventes = new Map();
    lignesCommandesSupabase.forEach(ligne => {
        const nom = String(ligne.product_name || "Produit");
        const quantite = Number(ligne.quantity || 0);
        ventes.set(nom, (ventes.get(nom) || 0) + quantite);
    });

    const top = [...ventes.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);

    if (!top.length) {
        afficherMessageAdmin(conteneur, "Aucune vente de produit disponible.");
        return;
    }

    top.forEach(([nom, quantite], index) => {
        const ligne = document.createElement("div");
        ligne.className = "admin-meilleure-vente";
        const rang = document.createElement("span");
        rang.textContent = String(index + 1).padStart(2, "0");
        const nomProduit = document.createElement("strong");
        nomProduit.textContent = nom;
        const total = document.createElement("span");
        total.textContent = `${quantite} vendu${quantite > 1 ? "s" : ""}`;
        ligne.append(rang, nomProduit, total);
        conteneur.appendChild(ligne);
    });
}

const champCommande = document.getElementById("admin-order-query");
const rechercheRapide = document.getElementById("admin-quick-order");
const effacerCommande = document.getElementById("admin-order-clear");
const resultatCommande = document.getElementById("admin-order-count");
const normaliserCommande = valeur => String(valeur ?? "").normalize("NFD")
    .replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
let rechercheVersion = 0, rechercheTimer, rechercheInfo = "";
const pseudosCommandes = new Map();

function filtrerCommandes(){
    const version = ++rechercheVersion;
    clearTimeout(rechercheTimer);
    const texte = champCommande.value.trim().replace(/^@/,"");
    rechercheRapide.querySelector("input").value = champCommande.value;
    effacerCommande.hidden = !champCommande.value;
    pseudosCommandes.clear();
    const verifier = texte.length >= 2 && (!/\s/.test(texte) || champCommande.value.trim().startsWith("@"));
    rechercheInfo = verifier ? " · Vérification des pseudos…" : "";
    afficherListeCommandes();
    if(!verifier)return;
    rechercheTimer = setTimeout(async()=>{
        try {
            const {data,error} = await supabaseClient.rpc("admin_search_discount_accounts",{p_search:texte});
            if(version!==rechercheVersion)return;
            if(error)throw error;
            for(const compte of data||[])pseudosCommandes.set(compte.id,compte.pseudo);
            rechercheInfo = data?.length===20 ? " · Précisez le pseudo si nécessaire" : "";
        } catch {
            if(version!==rechercheVersion)return;
            rechercheInfo = " · Recherche des pseudos indisponible";
        }
        afficherListeCommandes();
    },220);
}
champCommande.addEventListener("input",filtrerCommandes);
effacerCommande.addEventListener("click",()=>{
    champCommande.value="";filtrerCommandes();champCommande.focus();
});
rechercheRapide.addEventListener("submit",event=>{
    event.preventDefault();
    champCommande.value=rechercheRapide.querySelector("input").value;
    document.querySelector('.commandes-recentes [data-admin-tab="commandes"]').click();
    filtrerCommandes();
    champCommande.focus({preventScroll:true});
    document.getElementById("commandes").scrollIntoView({block:"start"});
});

function afficherListeCommandes() {
    const conteneur = document.getElementById("liste-commandes");
    if (!conteneur) return;

    conteneur.innerHTML = "";

    const seuil30Jours = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const recherche = normaliserCommande(champCommande.value);
    const mots = recherche.split(" ");
    const commandes30Jours = commandesSupabase.filter(commande => {
        const dateCommande = Date.parse(commande.created_at);
        if(!Number.isFinite(dateCommande)||dateCommande<seuil30Jours)return false;
        if(!recherche||pseudosCommandes.has(commande.customer_id))return true;
        const a = commande.delivery_address || {};
        const texte = normaliserCommande([commande.customer_name,typeof a==="string"?a:a.adresse,a.codePostal,a.ville].join(" "));
        return mots.every(mot=>texte.includes(mot));
    });

    const nb = commandes30Jours.length;
    resultatCommande.textContent = recherche ? String(nb)+" résultat"+(nb>1?"s":"")+" sur 30 jours"+rechercheInfo : "";
    if (!nb && recherche) {
        if(!rechercheInfo)afficherMessageAdmin(conteneur,"Aucune correspondance. Essaie une ville, une rue ou un pseudo.");
        return;
    }
    if (!commandes30Jours.length) {
        afficherMessageAdmin(conteneur, "Aucune commande enregistrée sur les 30 derniers jours.");
        return;
    }

    const libellesStatut = {
        pending: "En attente de validation", confirmed: "Validée · en attente d’affectation",
        preparing: "Affectée à une tournée", shipped: "En livraison", completed: "Livrée",
        not_delivered: "Non livrée", rejected: "Refusée", cancelled: "Annulée"
    };

    function creerTableCommandes(commandes) {
        const wrapper = document.createElement("div");
        wrapper.className = "table-responsive";

        const table = document.createElement("table");
        const thead = document.createElement("thead");
        const trHead = document.createElement("tr");

        [
            "N° commande",
            "Client",
            "Date",
            "Statut",
            "Paiement",
            "Total",
            "Récapitulatif",
            "Gestion dans TOURNEO"
        ].forEach(titre => {
            const th = document.createElement("th");
            th.textContent = titre;
            trHead.appendChild(th);
        });

        thead.appendChild(trHead);
        const tbody = document.createElement("tbody");

        commandes.forEach(commande => {
            const tr = document.createElement("tr");

            const tdNumero = document.createElement("td");
            tdNumero.textContent =
                commande.order_number || String(commande.id).slice(0, 8);

            const tdClient = document.createElement("td");
            const clientInfo = document.createElement("div");
            clientInfo.className = "cali-order-client-info";
            const clientName = document.createElement("strong");
            clientName.textContent = commande.customer_name || "Client";
            const clientStatus = document.createElement("small");
            clientStatus.textContent = commande.customer_id ? "Compte connecté" : "Commande invitée";
            const pseudo = pseudosCommandes.get(commande.customer_id);
            if(pseudo && pseudo!==commande.customer_name)clientStatus.textContent="@"+pseudo;
            clientInfo.append(clientName, clientStatus);
            if (commande.customer_phone) { const phone=document.createElement("small"); phone.textContent=commande.customer_phone; clientInfo.appendChild(phone); }
            tdClient.appendChild(clientInfo);
            boutonContactClient(commande,tdClient);

            const tdDate = document.createElement("td");
            tdDate.textContent = formatDateAdmin(commande.created_at);

            const tdStatut = document.createElement("td");
            const statutLecture = document.createElement("span");
            statutLecture.className = `admin-order-status status-${commande.status}`;
            statutLecture.textContent = libellesStatut[commande.status] || commande.status;
            tdStatut.appendChild(statutLecture);

            const tdPaiement = document.createElement("td");
            tdPaiement.textContent = ({pending:"En attente",paid:"Payé",refunded:"Remboursé",failed:"Échec"})[commande.payment_status] || commande.payment_status || "—";

            const tdTotal = document.createElement("td");
            tdTotal.textContent = formatEuroAdmin(commande.total);

            const tdRecap = document.createElement("td");
            const articlesCommande = lignesCommandesSupabase.filter(ligne =>
                String(ligne.order_id) === String(commande.id)
            );
            if (articlesCommande.length) {
                const listeArticles = document.createElement("ul");
                listeArticles.className = "admin-recapitulatif-articles";
                articlesCommande.forEach(article => {
                    const item = document.createElement("li");
                    const nom = article.product_name || "Article";
                    const variationLabel = String(article.product_description || "").match(/(\d+(?:[.,]\d+)?\s*g)\s*$/i)?.[1];
                    const variation = variationLabel ? " · " + variationLabel : "";
                    item.textContent = `${nom}${variation} × ${article.quantity} — ${formatEuroAdmin(article.total_price)}`;
                    listeArticles.appendChild(item);
                });
                tdRecap.appendChild(listeArticles);
            } else {
                tdRecap.textContent = "Détail indisponible";
            }
            const adresse = commande.delivery_address || {};
            const delivery = document.createElement("small");
            delivery.className = "cali-order-delivery-info";
            delivery.textContent = [
                [typeof adresse==="string"?adresse:adresse.adresse, adresse.codePostal, adresse.ville].filter(Boolean).join(", ") || "Adresse de livraison indisponible",
                adresse.heureSouhaitee ? `Heure souhaitée : ${adresse.heureSouhaitee}` : ""
            ].filter(Boolean).join(" · ");
            tdRecap.appendChild(delivery);
            const controls=document.createElement('details');
            const title=document.createElement('summary');
            title.textContent='Gérer les accès';
            title.style.cssText='cursor:pointer;padding:12px 0';
            controls.append(title);
            if(commande.customer_id)controls.append(accessButton('Désactiver le compte',()=>disableCustomer(commande.customer_id,pseudo||commande.customer_name)));
            if(adresse.adresse&&adresse.codePostal)controls.append(accessButton('Bloquer cette adresse',()=>blockAddress(adresse.adresse,adresse.codePostal)));
            if(controls.children.length>1)tdRecap.append(controls);
            if (commande.chatStatus) {
                const chat = document.createElement("small");
                chat.className = "cali-order-chat-info";
                chat.textContent = `Discussion ${commande.chatStatus === "open" ? "ouverte" : "clôturée"}${commande.chatUnread ? ` · ${commande.chatUnread} non lu${commande.chatUnread > 1 ? "s" : ""}` : ""}`;
                tdRecap.appendChild(chat);
            }

            const tdAction = document.createElement("td");
            tdAction.textContent = "Statut géré depuis TOURNEO";

            tr.append(tdNumero, tdClient, tdDate, tdStatut, tdPaiement, tdTotal, tdRecap, tdAction);
            tbody.appendChild(tr);
        });

        table.append(thead, tbody);
        wrapper.appendChild(table);
        return wrapper;
    }

    if(recherche){
        conteneur.appendChild(creerTableCommandes(commandes30Jours));
        return;
    }
    const commandesRecentes = commandes30Jours.slice(0, 5);
    const commandesPlusAnciennes = commandes30Jours.slice(5);
    conteneur.appendChild(creerTableCommandes(commandesRecentes));

    if (commandesPlusAnciennes.length) {
        const historique = document.createElement("details");
        historique.className = "admin-commandes-30-jours";

        const resume = document.createElement("summary");
        resume.textContent = `Voir les ${commandesPlusAnciennes.length} autres commandes des 30 derniers jours`;
        historique.appendChild(resume);
        historique.appendChild(creerTableCommandes(commandesPlusAnciennes));
        conteneur.appendChild(historique);
    }
}

async function modifierStatutCommande(
    commandeId,
    selectStatut,
    bouton
) {
    const commande = commandesSupabase.find(
        item => String(item.id) === String(commandeId)
    );

    if (!commande) {
        window.caliToast("Commande introuvable.");
        return;
    }

    const nouveauStatut = selectStatut.value;

    const statutsAutorises = [
        "pending",
        "confirmed",
        "preparing",
        "shipped",
        "completed",
        "rejected",
        "cancelled"
    ];

    if (!statutsAutorises.includes(nouveauStatut)) {
        window.caliToast("Statut invalide.");
        return;
    }

    if (nouveauStatut === commande.status) {
        return;
    }

    if (nouveauStatut === "cancelled") {
        const confirmation = await window.caliConfirm(
            "Voulez-vous vraiment annuler cette commande ?",
            { title: "Annuler la commande", confirmLabel: "Annuler la commande" }
        );

        if (!confirmation) {
            selectStatut.value = commande.status;
            return;
        }
    }

    bouton.disabled = true;
    bouton.textContent = "Enregistrement…";

    try {
        const { data, error } = await supabaseClient.rpc("admin_update_cali29_order_status", {
            p_order_id: commande.id,
            p_status: nouveauStatut,
            p_note: ""
        });

        if (error) {
            throw error;
        }

        if (!data) throw new Error("La commande n’a pas été modifiée.");
        commande.status = data;

        afficherListeCommandes();
        void chargerCommandesSupabase();

        window.caliToast("Statut de la commande mis à jour.");

    } catch (erreur) {
        console.error(
            "Erreur modification statut commande :",
            erreur
        );

        selectStatut.value = commande.status;

        bouton.disabled = false;
        bouton.textContent = "Enregistrer";

        window.caliToast(
            "Impossible de modifier le statut : " +
            (erreur.message || "Erreur inconnue.")
        );
    }
}

/* =========================================================
   CHARGEMENT DES COMMANDES SUPABASE
========================================================= */

async function chargerCommandesSupabase() {

    if (chargementVentesEnCours) return;

    chargementVentesEnCours = true;

    const recentContainer = document.getElementById(
        "dashboard-commandes-recentes"
    );

    afficherMessageAdmin(
        recentContainer,
        "Chargement des commandes…"
    );

    try {

        if (
            typeof supabaseClient === "undefined" ||
            !supabaseClient?.auth
        ) {
            throw new Error(
                "Le client Supabase n'est pas chargé. Vérifie les scripts dans admin/index.html."
            );
        }
                // Vérifier qu'une session Supabase est active.
        const {
            data: sessionData,
            error: sessionError
        } = await supabaseClient.auth.getSession();

        if (sessionError) {
            throw sessionError;
        }

        const session = sessionData?.session;

        if (
            !session?.access_token ||
            !session.user?.id
        ) {
            throw new Error(
                "Aucune session Supabase active. Connecte-toi avec le compte administrateur."
            );
        }

        // Charger les commandes de la boutique CALI29.
        const {
            data: commandes,
            error: commandesError
        } = await supabaseClient
            .from("orders")
            .select(`
                id,
                shop_id,
                customer_id,
                order_number,
                status,
                payment_status,
                customer_name,
                customer_email,
                customer_phone,
                delivery_address,
                subtotal,
                delivery_fee,
                discount,
                total,
                created_at,
                updated_at
            `)
            .eq("shop_id", CALI29_SHOP_ID)
            .order("created_at", {
                ascending: false
            })
            .limit(1000);

        if (commandesError) {
            throw commandesError;
        }

        commandesSupabase = Array.isArray(commandes)
            ? commandes
            : [];
        window.accountBellRefresh?.();

        const commandesEnAttente = commandesSupabase.filter(item => item.status === "pending").length;
        const compteurAttente = document.getElementById("admin-order-unread");
        if (compteurAttente) { compteurAttente.hidden = commandesEnAttente === 0; compteurAttente.textContent = String(commandesEnAttente); compteurAttente.setAttribute("aria-label",commandesEnAttente+" commandes à traiter"); }

        lignesCommandesSupabase = [];

        // Charger les lignes de commande pour les statistiques.
        // Si cette table/lecture échoue, la liste des commandes
        // reste utilisable et les statuts peuvent quand même être modifiés.
        const ids = commandesSupabase
            .map(commande => commande.id)
            .filter(Boolean);

        if (ids.length) {
            const { data: chats, error: chatsError } = await supabaseClient.from("order_chats")
                .select("id,order_id,status,admin_last_read_at").in("order_id", ids);
            if (!chatsError && chats?.length) {
                const { data: chatMessages } = await supabaseClient.from("order_chat_messages")
                    .select("chat_id,sender_role,created_at").in("chat_id", chats.map(chat => chat.id));
                commandesSupabase.forEach(order => {
                    const chat = chats.find(item => item.order_id === order.id);
                    if (!chat) return;
                    order.chatStatus = chat.status;
                    if(!order.customer_id && chat.status==='open') order.guestChatId=chat.id;
                    order.chatUnread = (chatMessages || []).filter(message => message.chat_id === chat.id && message.sender_role === "customer" && (!chat.admin_last_read_at || message.created_at > chat.admin_last_read_at)).length;
                });
            }
        }

        try {

            for (let i = 0; i < ids.length; i += 75) {

                const lot = ids.slice(i, i + 75);

                const {
                    data: lignes,
                    error: lignesError
                } = await supabaseClient
                    .from("order_items")
                    .select(`
                        order_id,
                        product_id,
                        product_name,
                        product_description,
                        quantity,
                        unit_price,
                        total_price
                    `)
                    .in("order_id", lot);

                if (lignesError) {
                    throw lignesError;
                }

                if (Array.isArray(lignes)) {
                    lignesCommandesSupabase.push(...lignes);
                }

            }

        } catch (erreurLignes) {

            console.warn(
                "Les commandes sont chargées, mais les lignes de commande n'ont pas pu être récupérées :",
                erreurLignes
            );

            lignesCommandesSupabase = [];

        }

        ventesChargees = true;

        // Actualiser les chiffres, les commandes récentes,
        // les meilleures ventes et la liste modifiable.
        actualiserDashboardVentes();

    } catch (erreur) {

        console.error(
            "Erreur chargement dashboard CALI29 :",
            erreur
        );

        const message = erreur?.message ||
            "Erreur inconnue lors du chargement des commandes.";

        afficherMessageAdmin(
            recentContainer,
            message
        );

        afficherMessageAdmin(
            document.getElementById(
                "dashboard-meilleures-ventes"
            ),
            "Impossible de charger les ventes."
        );

        afficherMessageAdmin(
            document.getElementById(
                "liste-commandes"
            ),
            "Impossible de charger les commandes."
        );

                const ca = document.getElementById(
            "dashboard-ca"
        );

        const nb = document.getElementById(
            "dashboard-commandes"
        );

        const panier = document.getElementById(
            "dashboard-panier-moyen"
        );

        if (ca) ca.textContent = "—";
        if (nb) nb.textContent = "—";
        if (panier) panier.textContent = "—";

        afficherGraphiqueVentesVide(
            "Impossible de charger les ventes."
        );

    } finally {

        chargementVentesEnCours = false;

    }

}

/* =========================================================
   9. RECHERCHE PRODUITS
========================================================= */

function rechercherProduit() {

    const champRecherche = document.getElementById(
        "recherche-produit"
    );

    if (!champRecherche) return;

    const recherche = champRecherche.value
        .toLowerCase()
        .trim();

    const resultats = catalogue.filter(produit => {

        const nom = String(produit.nom || "").toLowerCase();

        const categorie = String(
            produit.categorie || ""
        ).toLowerCase();

        return (
            nom.includes(recherche) ||
            categorie.includes(recherche)
        );

    });

    afficherProduits(resultats);

}


/* =========================================================
   10. GESTION DU FORMULAIRE
========================================================= */

function ouvrirFormulaire() {

    ouvrirOngletAdmin("produits");

    const formulaire = document.getElementById(
        "formulaire-produit"
    );

    const form = document.getElementById("form-produit");

    form.reset();

    document.getElementById("produit-id").value = "";

    document.getElementById("titre-formulaire").textContent =
        "Ajouter un produit";

    document.getElementById("lignes-tarifs").innerHTML = "";

    document.getElementById("liste-tarifs").hidden = true;

    formulaire.hidden = false;

    formulaire.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });

}


function fermerFormulaire() {

    const formulaire = document.getElementById(
        "formulaire-produit"
    );

    formulaire.hidden = true;

    document.getElementById("form-produit").reset();

    document.getElementById("produit-id").value = "";

    document.getElementById("lignes-tarifs").innerHTML = "";

    document.getElementById("liste-tarifs").hidden = true;

}


/* =========================================================
   11. GESTION DES TARIFS DÉGRESSIFS
========================================================= */

function ajouterLigneTarif(grammage = "", prix = "", prixPromo = "") {

    const conteneur = document.getElementById(
        "lignes-tarifs"
    );

    const ligne = document.createElement("div");

    ligne.className = "ligne-tarif";

    const champGrammage = document.createElement("input");

    champGrammage.type = "number";
    champGrammage.className = "tarif-grammage";
    champGrammage.placeholder = "Grammage";
    champGrammage.min = "0.01";
    champGrammage.step = "any";
    champGrammage.value = grammage;
    champGrammage.required = true;

    const champPrix = document.createElement("input");

    champPrix.type = "number";
    champPrix.className = "tarif-prix";
    champPrix.placeholder = "Prix (€)";
    champPrix.min = "0.01";
    champPrix.step = "0.01";
    champPrix.value = prix;
    champPrix.required = true;

    const champPrixPromo = document.createElement("input");
    champPrixPromo.type = "number";
    champPrixPromo.className = "tarif-promo-prix";
    champPrixPromo.placeholder = "Prix promo (€)";
    champPrixPromo.min = "0.01";
    champPrixPromo.step = "0.01";
    champPrixPromo.value = prixPromo ?? "";
    champPrixPromo.setAttribute("aria-label", `Prix promotionnel pour ${grammage || "ce grammage"} g (facultatif)`);

    const boutonSupprimer = document.createElement("button");

    boutonSupprimer.type = "button";
    boutonSupprimer.textContent = "Supprimer";
    boutonSupprimer.className = "supprimer-tarif";

    boutonSupprimer.addEventListener("click", () => {
        ligne.remove();
    });

    ligne.append(
        champGrammage,
        champPrix,
        champPrixPromo,
        boutonSupprimer
    );

    conteneur.appendChild(ligne);

}


/* Afficher ou masquer les tarifs */

function gererAffichageTarifs() {

    const checkbox = document.getElementById(
        "activer-tarifs"
    );

    const liste = document.getElementById(
        "liste-tarifs"
    );

    liste.hidden = !checkbox.checked;

}

/* Récupérer les tarifs */

function recupererTarifs() {

    const checkbox = document.getElementById(
        "activer-tarifs"
    );

    if (!checkbox.checked) {
        return [];
    }

    const lignes = document.querySelectorAll(
        ".ligne-tarif"
    );

    if (lignes.length === 0) {

        window.caliToast("Ajoute au moins un tarif dégressif.");

        return null;

    }

    const tarifs = [];

    for (const ligne of lignes) {

        const grammage = Number(
            ligne.querySelector(".tarif-grammage").value
        );

        const prix = Number(
            ligne.querySelector(".tarif-prix").value
        );
        const prixPromoTexte = ligne.querySelector(".tarif-promo-prix").value.trim();
        const prixPromo = prixPromoTexte === "" ? null : Number(prixPromoTexte);

        if (
            !Number.isFinite(grammage) ||
            grammage <= 0 ||
            !Number.isFinite(prix) ||
            prix <= 0
            || (prixPromo !== null && (!Number.isFinite(prixPromo) || prixPromo <= 0 || prixPromo >= prix))
        ) {

            window.caliToast("Vérifie les grammages, les prix et les prix promo (inférieurs au tarif normal).");

            return null;

        }

        tarifs.push({
            grammage: grammage,
            prix: prix,
            prixPromo: prixPromo
        });

    }

    tarifs.sort((a, b) => a.grammage - b.grammage);

    return tarifs;

}


/* =========================================================
   12. RÉCUPÉRATION DU FORMULAIRE
========================================================= */

function recupererDonneesFormulaire() {

    return {

        nom: document
            .getElementById("nom-produit")
            .value
            .trim(),

        categorie: document
            .getElementById("categorie-produit")
            .value,

        prix: Number(
            document.getElementById("prix-produit").value
        ),

        image: document
            .getElementById("image-produit")
            .value
            .trim(),

        description: document
            .getElementById("description-produit")
            .value
            .trim(),

        tarifs: recupererTarifs()

    };

}


/* =========================================================
   13. VALIDATION
========================================================= */

function produitValide(produit) {

    if (!produit.nom) {

        window.caliToast("Le nom du produit est obligatoire.");

        return false;

    }

    if (!produit.categorie) {

        window.caliToast("Choisis une catégorie.");

        return false;

    }

    if (
        !Number.isFinite(produit.prix) ||
        produit.prix <= 0
    ) {

        window.caliToast("Le prix doit être supérieur à zéro.");

        return false;

    }

    if (produit.tarifs === null) {
        return false;
    }

    return true;

}


/* =========================================================
   14. CRÉER UN PRODUIT
========================================================= */

async function ajouterProduit() {
    const donnees = recupererDonneesFormulaire();
    if (!produitValide(donnees)) return;
    const bouton = document.querySelector('#form-produit [type="submit"]');
    if (bouton) { bouton.disabled = true; bouton.textContent = "Enregistrement…"; }
    try {
        await sauvegarderProduitSupabase(donnees);
        fermerFormulaire();
        window.caliToast("Produit ajouté au catalogue partagé.");
    } catch (erreur) {
        console.error("Enregistrement produit CALI29 :", erreur);
        window.caliToast("Le produit n'a pas pu être enregistré dans Supabase : " + (erreur.message || "Erreur inconnue."));
    } finally {
        if (bouton) { bouton.disabled = false; bouton.textContent = "Enregistrer le produit"; }
    }
}

/* =========================================================
   15. MODIFIER UN PRODUIT
========================================================= */

function modifierProduit(id) {

    const produit = catalogue.find(
        item => item.id === id
    );

    if (!produit) {

        window.caliToast("Produit introuvable.");

        return;

    }

    ouvrirOngletAdmin("produits");

    const formulaire = document.getElementById(
        "formulaire-produit"
    );

    formulaire.hidden = false;

    document.getElementById("titre-formulaire").textContent =
        "Modifier un produit";

    document.getElementById("produit-id").value =
        produit.id;

    document.getElementById("nom-produit").value =
        produit.nom;

    document.getElementById("categorie-produit").value =
        produit.categorie;
            document.getElementById("prix-produit").value =
        produit.prix;

    document.getElementById("image-produit").value =
        produit.image || "";

    document.getElementById("description-produit").value =
        produit.description || "";

    const tarifs = produit.tarifs || [];

    const checkbox = document.getElementById(
        "activer-tarifs"
    );

    const liste = document.getElementById(
        "liste-tarifs"
    );

    const conteneur = document.getElementById(
        "lignes-tarifs"
    );

    conteneur.innerHTML = "";

    checkbox.checked = tarifs.length > 0;

    liste.hidden = tarifs.length === 0;

    tarifs.forEach(tarif => {

        ajouterLigneTarif(
            tarif.grammage,
            tarif.prix,
            tarif.prixPromo
        );

    });

    formulaire.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });

}


/* =========================================================
   16. ENREGISTRER UNE MODIFICATION
========================================================= */

async function enregistrerModification(id) {
    const produit = catalogue.find(p => String(p.id) === String(id));
    if (!produit) { window.caliToast("Produit introuvable."); return; }
    const donnees = recupererDonneesFormulaire();
    if (!produitValide(donnees)) return;
    const bouton = document.querySelector('#form-produit [type="submit"]');
    if (bouton) { bouton.disabled = true; bouton.textContent = "Enregistrement…"; }
    try {
        await sauvegarderProduitSupabase(donnees, produit);
        fermerFormulaire();
        window.caliToast("Produit modifié dans le catalogue partagé.");
    } catch (erreur) {
        console.error("Modification produit CALI29 :", erreur);
        window.caliToast("La modification n'a pas pu être enregistrée dans Supabase : " + (erreur.message || "Erreur inconnue."));
    } finally {
        if (bouton) { bouton.disabled = false; bouton.textContent = "Enregistrer le produit"; }
    }
}

/* =========================================================
   17. SUPPRIMER UN PRODUIT
========================================================= */

async function supprimerProduit(id) {
    const produit = catalogue.find(p => String(p.id) === String(id));
    if (!produit) { window.caliToast("Produit introuvable."); return; }
    if (!(await window.caliConfirm(`Voulez-vous vraiment retirer "${produit.nom}" du catalogue ?`, { title: "Retirer le produit", confirmLabel: "Retirer" }))) return;
    if (!produit.uuid) { window.caliToast("Identifiant Supabase manquant pour ce produit."); return; }
    try {
        const { error } = await supabaseClient.from("products").update({ status: "archived" })
            .eq("id", produit.uuid).eq("shop_id", CALI29_SHOP_ID);
        if (error) throw error;
        await chargerCatalogueSupabaseAdmin();
        window.caliToast("Produit retiré du catalogue.");
    } catch (erreur) {
        console.error("Archivage produit CALI29 :", erreur);
        window.caliToast("Impossible de retirer le produit : " + (erreur.message || "Erreur inconnue."));
    }
}

/* =========================================================
   18. ACTUALISER L'AFFICHAGE
========================================================= */

function actualiserAffichage() {

    afficherProduits();

    actualiserStatistiques();

    actualiserDashboardCatalogue();

    actualiserDashboardVentes();

    actualiserGraphiqueVentes();

}


/* =========================================================
   19. INITIALISATION
========================================================= */

let chatAdminSelectionne = null;
let chatAdminStatutSelectionne = null;
const notificationsAffichees = new Set();

function formaterDateAdmin(date) {
    return date ? new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" }).format(new Date(date)) : "—";
}

async function chargerNotificationsAdmin() {
    const host = document.getElementById("admin-notification-list");
    if (!host || typeof supabaseClient === "undefined") return;
    const { data, error } = await supabaseClient.from("admin_notifications")
        .select("id,event_type,order_id,chat_id,title,body,created_at,read_at")
        .eq("shop_id", CALI29_SHOP_ID).order("created_at", { ascending: false }).limit(30);
    if (error) { host.textContent = "Notifications momentanément indisponibles."; console.warn("Notifications CALI29", error); return; }
    const rows = data || [];
    host.replaceChildren();
    if (!rows.length) { host.textContent = "Aucune notification pour le moment."; return; }
    rows.forEach(row => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `cali-admin-notification${row.read_at ? " is-read" : " is-unread"}`;
        const title = document.createElement("strong"); title.textContent = row.title;
        const body = document.createElement("span"); body.textContent = row.body || "";
        const date = document.createElement("small"); date.textContent = formaterDateAdmin(row.created_at);
        button.append(title, body, date);
        button.addEventListener("click", async () => {
            if (!row.read_at) {
                await supabaseClient.from("admin_notifications").update({ read_at: new Date().toISOString() }).eq("id", row.id);
                row.read_at = new Date().toISOString();
            }
            if (row.chat_id) { history.replaceState(null, "", "#discussions"); document.querySelector('[data-admin-tab="discussions"]')?.click(); await ouvrirDiscussionAdmin(row.chat_id); }
            else if (row.order_id) { history.replaceState(null, "", "#commandes"); document.querySelector('[data-admin-tab="commandes"]')?.click(); }
            void chargerNotificationsAdmin();
        });
        host.appendChild(button);
    });
}

async function chargerDiscussionsAdmin() {
    const host = document.getElementById("admin-chat-list");
    if (!host || typeof supabaseClient === "undefined") return;
    const { data, error } = await supabaseClient.from("order_chats")
        .select("id,order_id,status,close_reason,opened_at,closed_at,admin_last_read_at,orders!inner(order_number,customer_name,status,shop_id)")
        .eq("orders.shop_id", CALI29_SHOP_ID).order("updated_at", { ascending: false }).limit(200);
    if (error) { host.textContent = "Impossible de charger les discussions."; console.error("Discussions CALI29", error); return; }
    const chats = data || [];
    host.replaceChildren();
    if (!chats.length) { host.textContent = "Ouvre une discussion depuis la commande du client."; return; }
    const messageResult = await supabaseClient.from("order_chat_messages").select("chat_id,sender_role,created_at").in("chat_id", chats.map(chat => chat.id));
    const messages = messageResult.data || [];
    let totalUnread = 0;
    chats.forEach(chat => {
        const unread = messages.filter(message => message.chat_id === chat.id && message.sender_role === "customer" && (!chat.admin_last_read_at || message.created_at > chat.admin_last_read_at)).length;
        totalUnread += unread;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "cali-admin-chat-entry";
        button.classList.toggle("is-active", chatAdminSelectionne === chat.id);
        const title = document.createElement("strong"); title.textContent = chat.orders?.order_number || "Commande CALI29";
        const name = document.createElement("span"); name.textContent = chat.orders?.customer_name || "Client";
        const state = document.createElement("small"); state.textContent = chat.status === "open" ? "Discussion ouverte" : "Discussion clôturée";
        button.append(title, name, state);
        if (unread) { const badge = document.createElement("b"); badge.className = "cali-chat-unread-badge"; badge.textContent = String(unread); button.appendChild(badge); }
        button.addEventListener("click", () => ouvrirDiscussionAdmin(chat.id));
        host.appendChild(button);
    });
    window.accountBellRefresh?.();
    const badge = document.getElementById("admin-chat-unread");
    if (badge) { badge.hidden = totalUnread === 0; badge.textContent = String(totalUnread); badge.setAttribute("aria-label",totalUnread+" messages non lus"); }
}

async function actualiserMessagesDiscussionAdmin(chatId = chatAdminSelectionne) {
    if (!chatId || chatId !== chatAdminSelectionne || document.visibilityState !== "visible") return;
    const host = document.getElementById("admin-chat-detail");
    const previous = host?.querySelector(".cali-chat-admin-messages");
    if (!previous) return;
    const { data: chat, error: chatError } = await supabaseClient.from("order_chats")
        .select("id,order_id,status,close_reason,orders!inner(order_number,customer_name,status,shop_id)")
        .eq("id", chatId).eq("orders.shop_id", CALI29_SHOP_ID).maybeSingle();
    if (chatError || !chat) return;
    chatAdminStatutSelectionne = chat.status;
    if (chat.status !== "open" && host.querySelector(".cali-chat-admin-form")) {
        await afficherDiscussionAdmin(chat);
        return;
    }
    const { data: messages, error } = await supabaseClient.from("order_chat_messages")
        .select("id,sender_role,sender_id,sender_name,body,created_at,attachment_path").eq("chat_id", chatId)
        .order("created_at", { ascending: true }).limit(500);
    if (error || chatId !== chatAdminSelectionne) return;
    if(!document.hidden && previous.getClientRects().length)void supabaseClient.rpc("mark_order_chat_read",{p_chat_id:chatId});
    const nearBottom = previous.scrollHeight - previous.scrollTop - previous.clientHeight < 48;
    const messagesHost = document.createElement("div"); messagesHost.className = "cali-chat-admin-messages";
    const attachmentPaths = [...new Set((messages || []).map(message => message.attachment_path).filter(Boolean))];
    const signedResult = attachmentPaths.length
        ? await supabaseClient.storage.from("order-chat-attachments").createSignedUrls(attachmentPaths, 60 * 60)
        : { data: [], error: null };
    const signedUrls = new Map((signedResult.error ? [] : signedResult.data || []).map(file => [file.path, file.signedUrl]));
    for (const message of messages || []) {
        const bubble = document.createElement("article");
        bubble.className = `cali-chat-admin-bubble ${message.sender_role === "customer" ? "from-customer" : "from-team"}`;
        bubble.dataset.chatMessageId = String(message.id);
        const sender = document.createElement("strong"); sender.textContent = message.sender_name || (message.sender_role === "system" ? "CALI29" : "Équipe CALI29");
        const body = document.createElement("p"); body.textContent = message.body;
        const time = document.createElement("small"); time.textContent = formaterDateAdmin(message.created_at);
        if (message.attachment_path && signedUrls.has(message.attachment_path)) {
            const link = document.createElement("a"); link.className = "cali-chat-admin-image-link";
            link.href = signedUrls.get(message.attachment_path); link.target = "_blank"; link.rel = "noopener";
            const image = document.createElement("img"); image.className = "cali-chat-admin-attachment";
            image.src = link.href; image.alt = "Photo envoyée dans la discussion"; image.loading = "lazy";
            link.appendChild(image); bubble.appendChild(link);
        }
        bubble.classList.toggle("is-own",message.sender_role !== "customer" && message.sender_role !== "system");
        bubble.append(sender, body, time);
        if(bubble.classList.contains("is-own")){
            const holder=document.createElement("span");
            holder.innerHTML=window.chatReceipt("cali",message.id);
            bubble.append(holder.firstElementChild);
        }
        messagesHost.appendChild(bubble);
    }
    if (!messages?.length) messagesHost.textContent = "Aucun message pour le moment.";
    if (chatId !== chatAdminSelectionne || !previous.isConnected) return;
    const currentIds = new Set([...previous.querySelectorAll("[data-chat-message-id]")].map(node => node.dataset.chatMessageId));
    const nextIds = new Set((messages || []).map(message => String(message.id)));
    const removed = [...currentIds].some(id => !nextIds.has(id));
    const added = [...messagesHost.querySelectorAll("[data-chat-message-id]")].filter(node => !currentIds.has(node.dataset.chatMessageId));
    if (removed) previous.replaceChildren(...messagesHost.childNodes);
    else if (added.length) {
        previous.querySelector(".empty-state")?.remove();
        added.forEach(node => previous.appendChild(node));
    }
    if ((removed || added.length) && nearBottom) previous.scrollTop = previous.scrollHeight;
}

async function ouvrirDiscussionAdmin(chatId) {
    chatAdminSelectionne = chatId;
    chatAdminStatutSelectionne = null;
    await afficherDiscussionAdmin(null);
    await supabaseClient.rpc("mark_order_chat_read", { p_chat_id: chatId });
    await chargerDiscussionsAdmin();
}

async function afficherDiscussionAdmin(chat) {
    const chatIdAttendu = chatAdminSelectionne;
    const host = document.getElementById("admin-chat-detail");
    if (!host || !chatAdminSelectionne) return;
    if (!chat) {
        const { data, error } = await supabaseClient.from("order_chats")
            .select("id,order_id,status,close_reason,orders!inner(order_number,customer_name,status,shop_id)")
            .eq("id", chatAdminSelectionne).eq("orders.shop_id", CALI29_SHOP_ID).maybeSingle();
        if (chatAdminSelectionne !== chatIdAttendu) return;
        if (error || !data) { host.textContent = "Discussion inaccessible."; return; }
        chat = data;
    }
    chatAdminStatutSelectionne = chat.status;
    const { data: messages, error } = await supabaseClient.from("order_chat_messages")
        .select("id,sender_role,sender_id,sender_name,body,created_at,attachment_path").eq("chat_id", chat.id)
        .order("created_at", { ascending: true }).limit(500);
    if (chatAdminSelectionne !== chat.id) return;
    host.replaceChildren();
    if (error) { host.textContent = "Impossible de charger les messages."; return; }
    const header = document.createElement("header"); header.className = "cali-chat-admin-header";
    const title = document.createElement("h3"); title.textContent = `${chat.orders?.order_number || "Commande"} · ${chat.orders?.customer_name || "Client"}`;
    const status = document.createElement("p"); status.textContent = chat.status === "open" ? "Discussion ouverte" : "Discussion clôturée · historique et photos conservés 90 jours";
    header.append(title, status);
    const messagesHost = document.createElement("div"); messagesHost.className = "cali-chat-admin-messages";
    const attachmentPaths = [...new Set((messages || []).map(message => message.attachment_path).filter(Boolean))];
    const signedResult = attachmentPaths.length
        ? await supabaseClient.storage.from("order-chat-attachments").createSignedUrls(attachmentPaths, 60 * 60)
        : { data: [], error: null };
    const signedUrls = new Map((signedResult.error ? [] : signedResult.data || []).map(file => [file.path, file.signedUrl]));
    for (const message of (messages || [])) {
        const bubble = document.createElement("article");
        bubble.className = `cali-chat-admin-bubble ${message.sender_role === "customer" ? "from-customer" : "from-team"}`;
        bubble.dataset.chatMessageId = String(message.id);
        const sender = document.createElement("strong"); sender.textContent = message.sender_name || (message.sender_role === "system" ? "CALI29" : "Équipe CALI29");
        const body = document.createElement("p"); body.textContent = message.body;
        const time = document.createElement("small"); time.textContent = formaterDateAdmin(message.created_at);
        if (message.attachment_path) {
            const signedUrl = signedUrls.get(message.attachment_path);
            if (signedUrl) {
                const link = document.createElement("a"); link.className = "cali-chat-admin-image-link";
                link.href = signedUrl; link.target = "_blank"; link.rel = "noopener";
                const image = document.createElement("img"); image.className = "cali-chat-admin-attachment";
                image.src = signedUrl; image.alt = "Photo envoyée dans la discussion"; image.loading = "lazy";
                link.appendChild(image); bubble.appendChild(link);
            }
        }
        bubble.classList.toggle("is-own",message.sender_role !== "customer" && message.sender_role !== "system");
        bubble.append(sender, body, time);
        if(bubble.classList.contains("is-own")){
            const holder=document.createElement("span");
            holder.innerHTML=window.chatReceipt("cali",message.id);
            bubble.append(holder.firstElementChild);
        }
        messagesHost.appendChild(bubble);
    }
    if (!messages?.length) messagesHost.textContent = "Aucun message pour le moment.";
    host.append(header, messagesHost);
    if (chat.status === "open") {
        const form = document.createElement("form"); form.className = "cali-chat-admin-form";
        const textarea = document.createElement("textarea"); textarea.maxLength = 2000; textarea.required = false; textarea.rows = 2; textarea.placeholder = "Répondre au client…";
        const photoLabel = document.createElement("label"); photoLabel.className = "cali-chat-admin-attachment-picker"; photoLabel.append("Ajouter une photo");
        const photo = document.createElement("input"); photo.type = "file"; photo.name = "image"; photo.accept = "image/jpeg,image/png,image/webp"; photo.capture = "environment"; photoLabel.appendChild(photo);
        const send = document.createElement("button"); send.type = "submit"; send.className = "bouton-principal"; send.textContent = "Envoyer";
        form.append(textarea, photoLabel, send);
        form.addEventListener("submit", async event => {
            event.preventDefault();
            const message = textarea.value.trim(), fichier = photo.files?.[0];
            if (!message && !fichier) return;
            send.disabled = true; send.textContent = "Envoi…";
            try {
                if (fichier) {
                    const blob = await window.caliCompressChatImage(fichier);
                    const extension = blob.type === "image/webp" ? "webp" : blob.type === "image/png" ? "png" : "jpg";
                    const path = `${chat.id}/${crypto.randomUUID()}.${extension}`;
                    const upload = await supabaseClient.storage.from("order-chat-attachments").upload(path, blob, { contentType: blob.type, upsert: false });
                    if (upload.error) throw upload.error;
                    const result = await supabaseClient.rpc("admin_send_order_chat_attachment", { p_chat_id: chat.id, p_storage_path: path, p_caption: message });
                    if (result.error) { await supabaseClient.storage.from("order-chat-attachments").remove([path]); throw result.error; }
                } else {
                    const result = await supabaseClient.rpc("admin_send_order_chat_message", { p_chat_id: chat.id, p_body: message });
                    if (result.error) throw result.error;
                }
                textarea.value = ""; photo.value = "";
                await actualiserMessagesDiscussionAdmin(chat.id);
            } catch (error) {
                window.caliToast(error.message || "Le message ou la photo n’a pas pu être envoyé.", "error");
            } finally { send.disabled = false; send.textContent = "Envoyer"; }
        });
        host.appendChild(form);
        const close = document.createElement("button"); close.type = "button"; close.className = "cali-admin-secondary"; close.textContent = "Clôturer la discussion";
        close.addEventListener("click", async () => {
            if (!(await window.caliConfirm("Le client et l’équipe ne pourront plus envoyer de message. L’historique restera consultable.", { title: "Clôturer la discussion" }))) return;
            const result = await supabaseClient.rpc("admin_close_order_chat", { p_chat_id: chat.id });
            if (result.error) { window.caliToast("La discussion n’a pas pu être clôturée.", "error"); return; }
            window.caliToast("Discussion clôturée.", "success"); await chargerDiscussionsAdmin();
        });
        form.after(close);
    }
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "cali-admin-delete"; remove.textContent = "Supprimer la discussion";
    remove.addEventListener("click", async () => {
        if (!(await window.caliConfirm("Seule la discussion et ses messages seront supprimés. La commande restera intacte.", { title: "Supprimer définitivement", confirmLabel: "Supprimer" }))) return;
        const result = await supabaseClient.rpc("admin_delete_order_chat", { p_chat_id: chat.id });
        if (result.error) { window.caliToast("La discussion n’a pas pu être supprimée.", "error"); return; }
        chatAdminSelectionne = null; window.caliToast("Discussion supprimée.", "success"); await chargerDiscussionsAdmin(); host.textContent = "Choisis une discussion.";
    });
    host.appendChild(remove);
    messagesHost.scrollTop = messagesHost.scrollHeight;
}

async function chargerPromotionsAdmin() {
    const host = document.getElementById("cali-promo-list");
    if (!host) return;
    const { data, error } = await supabaseClient.from("cali29_discount_codes").select("id,code,discount_type,discount_value,minimum_subtotal,is_active,starts_at,ends_at,restricted_to_accounts").eq("shop_id", CALI29_SHOP_ID).order("code");
    host.replaceChildren();
    if (error) { host.textContent = "Gestion des promotions indisponible."; return; }
    (data || []).forEach(promo => {
        const row = document.createElement("article"); row.className = "cali-admin-row";
        const label = document.createElement("strong"); label.textContent = `${promo.code} · ${promo.discount_type === "percentage" ? `${promo.discount_value}%` : `${promo.discount_value} €`}`;
        const condition = document.createElement("small"); condition.textContent = `Minimum : ${promo.minimum_subtotal} € · ${promo.is_active ? "Active" : "Désactivée"}`;
        const toggle = document.createElement("button"); toggle.type = "button"; toggle.textContent = promo.is_active ? "Désactiver" : "Activer";
        toggle.addEventListener("click", async () => { const result=await supabaseClient.from("cali29_discount_codes").update({is_active:!promo.is_active,updated_at:new Date().toISOString()}).eq("id",promo.id); if(result.error){window.caliToast("Modification impossible.","error");return;} await chargerPromotionsAdmin(); });
        row.append(label, condition, toggle);
        const access = document.createElement("button"); access.type="button";
        access.textContent=promo.restricted_to_accounts ? "Gérer les comptes" : "Réserver aux comptes";
        access.onclick=async()=>{
            if (!promo.restricted_to_accounts) {
                if (!await window.caliConfirm("Ce code sera réservé aux comptes attribués.",{title:"Restreindre le code"})) return;
                const {error}=await supabaseClient.from("cali29_discount_codes").update({restricted_to_accounts:true}).eq("id",promo.id);
                if(error){window.caliToast("Modification impossible.","error");return;}
                await chargerPromotionsAdmin();return;
            }
            const existing=row.querySelector(".promo-accounts"); if(existing){existing.remove();return;}
            const box=document.createElement("div");box.className="promo-accounts";row.append(box);
            const input=document.createElement("input");input.placeholder="Rechercher un pseudo (2 caractères)";input.setAttribute("aria-label","Rechercher un compte");
            const results=document.createElement("div"), assigned=document.createElement("div");box.append(input,results,assigned);
            const refresh=async()=>{
                const {data,error}=await supabaseClient.rpc("admin_discount_accounts",{p_code_id:promo.id});
                assigned.replaceChildren();if(error){assigned.textContent="Chargement impossible.";return;}
                const ids=new Set((data||[]).map(a=>a.id));box.dataset.ids=JSON.stringify([...ids]);
                const info=document.createElement("small");info.textContent=ids.size+" compte(s) attribué(s)";assigned.append(info);
                for(const account of data||[]){
                    const id=account.id;
                    const remove=document.createElement("button");remove.type="button";remove.textContent="Retirer "+account.pseudo;
                    remove.onclick=async()=>{const res=await supabaseClient.from("cali29_discount_accounts").delete().eq("code_id",promo.id).eq("user_id",id);if(res.error)window.caliToast("Retrait impossible.","error");else await refresh();};assigned.append(remove);
                }
            };
            let timer,serial=0;
            input.oninput=()=>{clearTimeout(timer);const version=++serial;results.replaceChildren();if(input.value.trim().length<2)return;
                timer=setTimeout(async()=>{const {data,error}=await supabaseClient.rpc("admin_search_discount_accounts",{p_search:input.value.trim()});
                    if(version!==serial)return;if(error){results.textContent="Recherche indisponible.";return;}
                    for(const user of data||[]){const button=document.createElement("button");button.type="button";button.textContent="Attribuer à "+user.pseudo;
                        button.onclick=async()=>{const res=await supabaseClient.from("cali29_discount_accounts").insert({code_id:promo.id,user_id:user.id});
                            if(res.error){window.caliToast(res.error.code==="23505"?"Déjà attribué.":"Attribution impossible.","error");return;}
                            window.caliToast("Code attribué à "+user.pseudo,"success");await refresh();};results.append(button);}
                },250);
            };
            await refresh();
        };
        row.append(access); host.appendChild(row);
    });
}

async function chargerFAQAdmin() {
    const host = document.getElementById("cali-faq-list");
    if (!host) return;
    const { data, error } = await supabaseClient.from("faq_entries").select("id,question,answer,keywords,is_active,sort_order").eq("shop_id", CALI29_SHOP_ID).order("sort_order");
    host.replaceChildren();
    if (error) { host.textContent = "La FAQ est indisponible."; return; }
    (data || []).forEach(entry => {
        const form = document.createElement("form"); form.className = "cali-admin-row cali-faq-row";
        const question=document.createElement("input"); question.name="question"; question.required=true; question.maxLength=180; question.value=entry.question;
        const answer=document.createElement("textarea"); answer.name="answer"; answer.required=true; answer.maxLength=1200; answer.rows=2; answer.value=entry.answer;
        const keywords=document.createElement("input"); keywords.name="keywords"; keywords.value=(entry.keywords||[]).join(", "); keywords.maxLength=300;
        const save=document.createElement("button"); save.type="submit"; save.textContent="Enregistrer";
        const toggle=document.createElement("button"); toggle.type="button"; toggle.textContent=entry.is_active?"Désactiver":"Activer";
        const remove=document.createElement("button"); remove.type="button"; remove.className="cali-admin-delete"; remove.textContent="Supprimer";
        form.append(question,answer,keywords,save,toggle,remove);
        form.addEventListener("submit",async event=>{event.preventDefault();const result=await supabaseClient.from("faq_entries").update({question:question.value.trim(),answer:answer.value.trim(),keywords:keywords.value.split(",").map(x=>x.trim()).filter(Boolean),updated_at:new Date().toISOString()}).eq("id",entry.id);if(result.error){window.caliToast("Enregistrement FAQ impossible.","error");return;}window.caliToast("Réponse FAQ enregistrée.","success");});
        toggle.addEventListener("click",async()=>{const result=await supabaseClient.from("faq_entries").update({is_active:!entry.is_active,updated_at:new Date().toISOString()}).eq("id",entry.id);if(result.error){window.caliToast("Modification impossible.","error");return;}await chargerFAQAdmin();});
        remove.addEventListener("click",async()=>{if(!(await window.caliConfirm("Cette réponse sera retirée du chatbot.",{title:"Supprimer la réponse FAQ",confirmLabel:"Supprimer"})))return;const result=await supabaseClient.from("faq_entries").delete().eq("id",entry.id);if(result.error){window.caliToast("Suppression impossible.","error");return;}await chargerFAQAdmin();});
        host.appendChild(form);
    });
}

let caliAdminRealtimeRetry = null;
let caliAdminRealtimeRetryAttempt = 0;
function initialiserTempsReelAdmin() {
    if (!supabaseClient?.channel || window.caliAdminRealtime) return;
    const channel = supabaseClient.channel("cali29-admin-live");
    window.caliAdminRealtime = channel
        .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `shop_id=eq.${CALI29_SHOP_ID}` }, () => { void chargerCommandesSupabase(); })
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "admin_notifications", filter: `shop_id=eq.${CALI29_SHOP_ID}` }, payload => {
            const item = payload.new;
            if (item?.id && !notificationsAffichees.has(item.id)) {
                notificationsAffichees.add(item.id);
                window.caliToast(item.title || "Nouvelle notification CALI29", item.event_type === "new_message" ? "info" : "success", 6000);
            }
            void chargerNotificationsAdmin(); void chargerCommandesSupabase(); void chargerDiscussionsAdmin();
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "order_chat_messages" }, payload => {
            void chargerDiscussionsAdmin();
            if (payload.new?.chat_id === chatAdminSelectionne) void actualiserMessagesDiscussionAdmin(chatAdminSelectionne);
        })
        .subscribe(status => {
            if (status === "SUBSCRIBED") { caliAdminRealtimeRetryAttempt = 0; return; }
            if (!["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(status)) return;
            console.warn("Realtime CALI29 interrompu; nouvelle tentative automatique et rafraîchissement périodique actif.");
            window.caliAdminRealtime = null;
            if (caliAdminRealtimeRetry) return;
            const delay = Math.min(30000, 2000 * (2 ** caliAdminRealtimeRetryAttempt++));
            caliAdminRealtimeRetry = window.setTimeout(async () => {
                caliAdminRealtimeRetry = null;
                await supabaseClient.removeChannel(channel);
                initialiserTempsReelAdmin();
            }, delay);
        });
}

function initialiserFormulairesAutonomes() {
    document.getElementById("cali-promo-form")?.addEventListener("submit", async event => {
        event.preventDefault(); const f=event.currentTarget; const form=new FormData(f);
        const record={shop_id:CALI29_SHOP_ID,code:String(form.get("code")).trim().toUpperCase(),discount_type:form.get("discount_type"),discount_value:Number(form.get("discount_value")),minimum_subtotal:Number(form.get("minimum_subtotal")||0),restricted_to_accounts:form.get("restricted")==="private",is_active:true};
        const {error}=await supabaseClient.from("cali29_discount_codes").insert(record);
        if(error){window.caliToast(error.code==="23505"?"Ce code existe déjà.":"Code promo non enregistré.","error");return;}
        f.reset(); window.caliToast("Code promo ajouté.","success"); await chargerPromotionsAdmin();
    });
    document.getElementById("cali-faq-form")?.addEventListener("submit",async event=>{
        event.preventDefault();const f=event.currentTarget;const data=new FormData(f);
        const record={shop_id:CALI29_SHOP_ID,question:String(data.get("question")).trim(),answer:String(data.get("answer")).trim(),keywords:String(data.get("keywords")||"").split(",").map(x=>x.trim()).filter(Boolean),sort_order:Date.now(),is_active:true};
        const {error}=await supabaseClient.from("faq_entries").insert(record);if(error){window.caliToast("Réponse FAQ non enregistrée.","error");return;}
        f.reset();window.caliToast("Réponse ajoutée au chatbot.","success");await chargerFAQAdmin();
    });
    const loyaltySearch=document.getElementById("cali-loyalty-customer-search");
    const loyaltyResults=document.getElementById("cali-loyalty-customer-results");
    const loyaltyForm=document.getElementById("cali-loyalty-credit-form");
    const loyaltyName=document.getElementById("cali-loyalty-selected-customer");
    const loyaltyTotals=document.getElementById("cali-loyalty-customer-totals");
    let loyaltyTimer=0,loyaltyQuery=0,loyaltyCustomer=null;
    loyaltySearch?.addEventListener("input",()=>{
        clearTimeout(loyaltyTimer); const query=++loyaltyQuery; loyaltyResults?.replaceChildren();
        if(loyaltySearch.value.trim().length<2)return;
        loyaltyTimer=window.setTimeout(async()=>{
            const {data,error}=await supabaseClient.rpc("admin_search_discount_accounts",{p_search:loyaltySearch.value.trim()});
            if(query!==loyaltyQuery)return;
            if(error){loyaltyResults.textContent="Recherche de compte indisponible.";return;}
            (data||[]).forEach(user=>{const btn=document.createElement("button");btn.type="button";btn.className="cali-admin-secondary";btn.textContent=user.pseudo;
                btn.onclick=async()=>{loyaltyCustomer=user;loyaltyName.textContent=user.pseudo;loyaltyForm.hidden=false;loyaltyTotals.textContent="Chargement des commandes…";
                    const {data:snapshot,error:readError}=await supabaseClient.rpc("admin_customer_loyalty_snapshot",{p_user_id:user.id});
                    if(readError){loyaltyTotals.textContent="Impossible de lire la fidélité du compte.";return;}
                    loyaltyForm.elements.legacy_order_count.value=Number(snapshot?.legacy_order_count)||0;
                    loyaltyTotals.textContent=`${Number(snapshot?.completed_order_count)||0} commande(s) déjà validée(s) sur CALI29 · ${Number(snapshot?.total_order_count)||0} au total.`;
                };loyaltyResults.append(btn);});
            if(!(data||[]).length)loyaltyResults.textContent="Aucun compte trouvé.";
        },250);
    });
    loyaltyForm?.addEventListener("submit",async event=>{event.preventDefault();if(!loyaltyCustomer)return;
        const count=Number(loyaltyForm.elements.legacy_order_count.value);
        const {data,error}=await supabaseClient.rpc("admin_set_customer_loyalty_credit",{p_user_id:loyaltyCustomer.id,p_legacy_order_count:count});
        if(error){window.caliToast(error.message?.includes("below_rewards_used")?"Ce nombre est inférieur aux récompenses déjà utilisées.":"Carte de fidélité non enregistrée.","error");return;}
        loyaltyTotals.textContent=`${Number(data?.completed_order_count)||0} commande(s) validée(s) sur CALI29 · ${Number(data?.total_order_count)||0} au total.`;
        window.caliToast("Carte de fidélité mise à jour.","success");
    });
    void chargerNotificationsAdmin(); void chargerDiscussionsAdmin(); void chargerPromotionsAdmin(); void chargerFAQAdmin(); initialiserTempsReelAdmin();
}

/* =========================================================
   20. INITIALISATION
========================================================= */

document.addEventListener("DOMContentLoaded", () => {

    // Le catalogue partagé Supabase est la source de vérité de l’admin.
    afficherEtatCatalogueAdmin("Chargement du catalogue partagé…");
    chargerCatalogueSupabaseAdmin().catch(erreur => {
        console.error("Chargement catalogue admin CALI29 :", erreur);
        afficherEtatCatalogueAdmin("Catalogue Supabase indisponible : " + (erreur.message || "vérifie ta connexion et les droits administrateur."));
    });

    // Chargement des commandes réelles depuis Supabase.
    chargerCommandesSupabase();
    const synchroniserVersTourneo = async () => {
        try {
            const { data, error } = await supabaseClient.functions.invoke("sync-tourneo-orders", { body: {} });
            if (error) throw error;
            if (data?.failed || data?.pending) console.warn("Synchronisation TOURNEO en attente :", data);
        } catch (error) {
            console.warn("La file CALI29 → TOURNEO sera reprise ultérieurement :", error);
        }
    };
    void synchroniserVersTourneo();
    initialiserFormulairesAutonomes();
    // Garder le tableau à jour lorsqu'il reste ouvert pendant l'arrivée d'une commande.
    window.setInterval(() => {
        if (!document.hidden) {
            void chargerCommandesSupabase();
            void chargerNotificationsAdmin();
            void synchroniserVersTourneo();
        }
    }, 20000);
    window.setInterval(() => {
        // Les discussions clôturées sont consultables en historique ; elles
        // n’ont plus besoin d’un polling périodique.
        if (!document.hidden && chatAdminSelectionne && chatAdminStatutSelectionne === "open" && document.querySelector('#admin-chat-detail .cali-chat-admin-form')) {
            void actualiserMessagesDiscussionAdmin(chatAdminSelectionne);
        }
    }, 12000);

    // Recherche
    const recherche = document.getElementById(
        "recherche-produit"
    );

    if (recherche) {

        recherche.addEventListener(
            "input",
            rechercherProduit
        );

    }


    // Ouvrir le formulaire
    const boutonAjouter = document.getElementById(
        "bouton-ajouter"
    );

    if (boutonAjouter) {

        boutonAjouter.addEventListener(
            "click",
            ouvrirFormulaire
        );

    }


    // Fermer le formulaire
    const boutonFermer = document.getElementById(
        "bouton-fermer"
    );

    if (boutonFermer) {

        boutonFermer.addEventListener(
            "click",
            fermerFormulaire
        );

    }


    // Annuler
    const boutonAnnuler = document.getElementById(
        "annuler-formulaire"
    );

    if (boutonAnnuler) {

        boutonAnnuler.addEventListener(
            "click",
            fermerFormulaire
        );

    }


    // Activer les tarifs
    const checkboxTarifs = document.getElementById(
        "activer-tarifs"
    );

    if (checkboxTarifs) {

        checkboxTarifs.addEventListener(
            "change",
            gererAffichageTarifs
        );

    }


    // Ajouter un grammage
    const boutonAjouterTarif = document.getElementById(
        "ajouter-tarif"
    );

    if (boutonAjouterTarif) {

        boutonAjouterTarif.addEventListener(
            "click",
            () => ajouterLigneTarif()
        );

    }


    // Changement de période du graphique
    const periodeVentes = document.getElementById(
        "periode-ventes"
    );

    if (periodeVentes) {

        periodeVentes.addEventListener(
            "change",
            actualiserDashboardVentes
        );

    }


    // Soumission du formulaire
    const formulaireProduit = document.getElementById(
        "form-produit"
    );

    if (formulaireProduit) {

        formulaireProduit.addEventListener(
            "submit",
            event => {

                event.preventDefault();

                const id = document.getElementById(
                    "produit-id"
                ).value;

                if (id) {

                    enregistrerModification(id);

                } else {

                    ajouterProduit();

                }

            }
        );

    }

        // Actions sur les produits
    const listeProduits = document.getElementById(
        "liste-produits"
    );

    if (listeProduits) {

        listeProduits.addEventListener(
            "click",
            event => {

                const bouton = event.target.closest("button");

                if (!bouton) return;

                const id = bouton.dataset.id;

                if (
                    bouton.classList.contains("btn-modifier")
                ) {

                    modifierProduit(id);

                }

                if (
                    bouton.classList.contains("btn-supprimer")
                ) {

                    supprimerProduit(id);

                }

            }
        );

    }

});


// Restrictions are enforced by Supabase, including guest checkout.
const accessPanel=document.getElementById('access-panel');
const accessList=document.getElementById('access-list');
const accessStatus=document.getElementById('access-status');
function accessButton(label,action){
    const button=document.createElement('button');
    button.type='button';
    button.className='access-button';
    button.textContent=label;
    button.onclick=action;
    return button;
}
let accessBusy=false;
async function manageAccess(args={}){
    if(accessBusy)return;
    accessBusy=true;
    accessStatus.textContent='Vérification…';
    try{
        const {data,error}=await supabaseClient.rpc('cali_admin_restrictions',args);
        if(error)throw error;
        accessList.replaceChildren();
        for(const row of data){
            const item=document.createElement('div');
            const name=document.createElement('span');
            name.textContent=(row.account?'Compte · @':'Adresse · ')+row.label;
            const action=row.account?'Réactiver':'Débloquer';
            item.append(name,accessButton(action,()=>{
                if(confirm(action+' '+row.label+' ?'))manageAccess({p_action:'remove',p_id:row.id});
            }));
            accessList.append(item);
        }
        accessStatus.textContent=data.length?data.length+' restriction(s) active(s)':'Aucune restriction active';
        if(args.p_action)window.caliToast?.('Restrictions mises à jour.','success');
    }catch(error){
        accessStatus.textContent=error.message==='protected_account'?'Compte protégé.':'Vérification impossible. Actualise la liste.';
        window.caliToast?.(accessStatus.textContent,'error');
    }finally{accessBusy=false;}
}
function disableCustomer(id,name){
    if(confirm('Désactiver le compte de '+name+' ? Son accès à CALI29 sera suspendu jusqu’à réactivation.'))manageAccess({p_action:'account',p_id:id});
}
function blockAddress(street,zip){
    if(confirm('Bloquer les commandes au '+street+', '+zip+' pour tous les clients, y compris les invités ?'))manageAccess({p_action:'address',p_street:street,p_zip:zip});
}
accessPanel.addEventListener('toggle',()=>{if(accessPanel.open)manageAccess();});
document.getElementById('access-address').onsubmit=event=>{
    event.preventDefault();
    const fields=new FormData(event.currentTarget);
    blockAddress(fields.get('street').trim(),fields.get('zip').trim());
};
let accessQuery=0,accessTimer;
document.getElementById('access-search').oninput=event=>{
    const term=event.target.value.trim(),query=++accessQuery;
    const results=document.getElementById('access-results');
    results.replaceChildren();
    clearTimeout(accessTimer);
    if(term.length<2)return;
    accessTimer=setTimeout(async()=>{
        const {data,error}=await supabaseClient.rpc('admin_search_discount_accounts',{p_search:term});
        if(query!==accessQuery)return;
        if(error||!data?.length){results.textContent=error?'Recherche indisponible.':'Aucun compte trouvé.';return;}
        for(const user of data)results.append(accessButton('Désactiver @'+user.pseudo,()=>disableCustomer(user.id,'@'+user.pseudo)));
    },300);
};
