/* =========================================================
   ADMIN CALI29
   DASHBOARD + GESTION DU CATALOGUE
========================================================= */


/* =========================================================
   1. RÉCUPÉRATION DES DONNÉES
========================================================= */

const CLE_CATALOGUE = "catalogueCali29";
const VERSION_CATALOGUE = 4;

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
        .select(`id, legacy_id, name, slug, description, image_url, video_url, price, popularity, position, status, categories(name, slug), product_prices(quantity_min, quantity_max, total_price, city)`)
        .eq("shop_id", CALI29_SHOP_ID).neq("status", "archived").order("position", { ascending: true });
    if (error) throw error;
    catalogue = (data || []).map(p => ({
        id: p.legacy_id || p.id, uuid: p.id, nom: p.name, categorie: p.categories?.slug || "",
        prix: Number(p.price) || 0,
        tarifs: (p.product_prices || []).filter(t => t.city === null)
            .map(t => ({ grammage: Number(t.quantity_min), prix: Number(t.total_price) }))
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
        total_price: t.prix, city: null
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

        alert(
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
    const largeur = Math.max(canvas.clientWidth || 600, 300);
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

    const marge = { haut: 18, droite: 18, bas: 36, gauche: 58 };
    const plotW = largeur - marge.gauche - marge.droite;
    const plotH = hauteur - marge.haut - marge.bas;
    const maximum = Math.max(...buckets.map(b => b.total), 1);
    const plafond = maximum * 1.15;

    contexte.font = "12px Manrope, Arial, sans-serif";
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
        contexte.fillText(formatEuroAdmin(plafond * (1 - i / 4)).replace(/\s?€/g, "€"), marge.gauche - 8, y);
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

function afficherListeCommandes() {
    const conteneur = document.getElementById("liste-commandes");
    if (!conteneur) return;

    conteneur.innerHTML = "";

    const seuil30Jours = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const commandes30Jours = commandesSupabase.filter(commande => {
        const dateCommande = Date.parse(commande.created_at);
        return Number.isFinite(dateCommande) && dateCommande >= seuil30Jours;
    });

    if (!commandes30Jours.length) {
        afficherMessageAdmin(conteneur, "Aucune commande enregistrée sur les 30 derniers jours.");
        return;
    }

    const statuts = [
        { valeur: "pending", texte: "En attente" },
        { valeur: "confirmed", texte: "Confirmée / prise en charge" },
        { valeur: "preparing", texte: "En préparation" },
        { valeur: "shipped", texte: "Expédiée" },
        { valeur: "completed", texte: "Terminée" },
        { valeur: "cancelled", texte: "Annulée" }
    ];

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
            "Action"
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
            tdClient.textContent = commande.customer_name || "Client";

            const tdDate = document.createElement("td");
            tdDate.textContent = formatDateAdmin(commande.created_at);

            const tdStatut = document.createElement("td");
            const selectStatut = document.createElement("select");
            selectStatut.className = "admin-statut-select";

            statuts.forEach(statut => {
                const option = document.createElement("option");
                option.value = statut.valeur;
                option.textContent = statut.texte;
                option.selected = statut.valeur === commande.status;
                selectStatut.appendChild(option);
            });
            tdStatut.appendChild(selectStatut);

            const tdPaiement = document.createElement("td");
            tdPaiement.textContent = commande.payment_status || "—";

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
                    const variation = article.product_description &&
                        article.product_description !== nom ? " · " + article.product_description : "";
                    item.textContent = `${nom}${variation} × ${article.quantity} — ${formatEuroAdmin(article.total_price)}`;
                    listeArticles.appendChild(item);
                });
                tdRecap.appendChild(listeArticles);
            } else {
                tdRecap.textContent = "Détail indisponible";
            }

            const tdAction = document.createElement("td");
            const boutonEnregistrer = document.createElement("button");
            boutonEnregistrer.type = "button";
            boutonEnregistrer.textContent = "Enregistrer";
            boutonEnregistrer.className = "admin-statut-save";
            boutonEnregistrer.addEventListener("click", () => {
                modifierStatutCommande(commande.id, selectStatut, boutonEnregistrer);
            });
            tdAction.appendChild(boutonEnregistrer);

            tr.append(tdNumero, tdClient, tdDate, tdStatut, tdPaiement, tdTotal, tdRecap, tdAction);
            tbody.appendChild(tr);
        });

        table.append(thead, tbody);
        wrapper.appendChild(table);
        return wrapper;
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
        alert("Commande introuvable.");
        return;
    }

    const nouveauStatut = selectStatut.value;

    const statutsAutorises = [
        "pending",
        "confirmed",
        "preparing",
        "shipped",
        "completed",
        "cancelled"
    ];

    if (!statutsAutorises.includes(nouveauStatut)) {
        alert("Statut invalide.");
        return;
    }

    if (nouveauStatut === commande.status) {
        return;
    }

    if (nouveauStatut === "cancelled") {
        const confirmation = confirm(
            "Voulez-vous vraiment annuler cette commande ?"
        );

        if (!confirmation) {
            selectStatut.value = commande.status;
            return;
        }
    }

    bouton.disabled = true;
    bouton.textContent = "Enregistrement…";

    try {
        const { data, error } = await supabaseClient
            .from("orders")
            .update({
                status: nouveauStatut
            })
            .eq("id", commande.id)
            .eq("shop_id", CALI29_SHOP_ID)
            .select("id, status")
            .maybeSingle();

        if (error) {
            throw error;
        }

        if (!data) {
            throw new Error(
                "Aucune commande modifiée. Vérifie les droits Supabase et les règles RLS."
            );
        }

        commande.status = data.status;

        afficherListeCommandes();

        alert("Statut de la commande mis à jour.");

    } catch (erreur) {
        console.error(
            "Erreur modification statut commande :",
            erreur
        );

        selectStatut.value = commande.status;

        bouton.disabled = false;
        bouton.textContent = "Enregistrer";

        alert(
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

        lignesCommandesSupabase = [];

        // Charger les lignes de commande pour les statistiques.
        // Si cette table/lecture échoue, la liste des commandes
        // reste utilisable et les statuts peuvent quand même être modifiés.
        const ids = commandesSupabase
            .map(commande => commande.id)
            .filter(Boolean);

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

function ajouterLigneTarif(grammage = "", prix = "") {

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

        alert("Ajoute au moins un tarif dégressif.");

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

        if (
            !Number.isFinite(grammage) ||
            grammage <= 0 ||
            !Number.isFinite(prix) ||
            prix <= 0
        ) {

            alert("Vérifie les grammages et les prix.");

            return null;

        }

        tarifs.push({
            grammage: grammage,
            prix: prix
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

        alert("Le nom du produit est obligatoire.");

        return false;

    }

    if (!produit.categorie) {

        alert("Choisis une catégorie.");

        return false;

    }

    if (
        !Number.isFinite(produit.prix) ||
        produit.prix <= 0
    ) {

        alert("Le prix doit être supérieur à zéro.");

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
        alert("Produit ajouté au catalogue partagé.");
    } catch (erreur) {
        console.error("Enregistrement produit CALI29 :", erreur);
        alert("Le produit n'a pas pu être enregistré dans Supabase : " + (erreur.message || "Erreur inconnue."));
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

        alert("Produit introuvable.");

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
            tarif.prix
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
    if (!produit) { alert("Produit introuvable."); return; }
    const donnees = recupererDonneesFormulaire();
    if (!produitValide(donnees)) return;
    const bouton = document.querySelector('#form-produit [type="submit"]');
    if (bouton) { bouton.disabled = true; bouton.textContent = "Enregistrement…"; }
    try {
        await sauvegarderProduitSupabase(donnees, produit);
        fermerFormulaire();
        alert("Produit modifié dans le catalogue partagé.");
    } catch (erreur) {
        console.error("Modification produit CALI29 :", erreur);
        alert("La modification n'a pas pu être enregistrée dans Supabase : " + (erreur.message || "Erreur inconnue."));
    } finally {
        if (bouton) { bouton.disabled = false; bouton.textContent = "Enregistrer le produit"; }
    }
}

/* =========================================================
   17. SUPPRIMER UN PRODUIT
========================================================= */

async function supprimerProduit(id) {
    const produit = catalogue.find(p => String(p.id) === String(id));
    if (!produit) { alert("Produit introuvable."); return; }
    if (!confirm(`Voulez-vous vraiment retirer "${produit.nom}" du catalogue ?`)) return;
    if (!produit.uuid) { alert("Identifiant Supabase manquant pour ce produit."); return; }
    try {
        const { error } = await supabaseClient.from("products").update({ status: "archived" })
            .eq("id", produit.uuid).eq("shop_id", CALI29_SHOP_ID);
        if (error) throw error;
        await chargerCatalogueSupabaseAdmin();
        alert("Produit retiré du catalogue.");
    } catch (erreur) {
        console.error("Archivage produit CALI29 :", erreur);
        alert("Impossible de retirer le produit : " + (erreur.message || "Erreur inconnue."));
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

document.addEventListener("DOMContentLoaded", () => {

    // Le catalogue partagé Supabase est la source de vérité de l’admin.
    afficherEtatCatalogueAdmin("Chargement du catalogue partagé…");
    chargerCatalogueSupabaseAdmin().catch(erreur => {
        console.error("Chargement catalogue admin CALI29 :", erreur);
        afficherEtatCatalogueAdmin("Catalogue Supabase indisponible : " + (erreur.message || "vérifie ta connexion et les droits administrateur."));
    });

    // Chargement des commandes réelles depuis Supabase.
    chargerCommandesSupabase();
    // Garder le tableau à jour lorsqu'il reste ouvert pendant l'arrivée d'une commande.
    window.setInterval(() => {
        if (!document.hidden) chargerCommandesSupabase();
    }, 20000);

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
