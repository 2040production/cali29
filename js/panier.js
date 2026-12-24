/* ==========================================
   PANIER CALI29 V2
   Catalogue synchronisé avec Supabase
   Reconstruction des anciennes commandes
========================================== */

let panier = [];

function nettoyerPanier(donnees) {
    if (!Array.isArray(donnees)) return [];

    return donnees
        .filter(article =>
            article &&
            article.id !== undefined &&
            article.id !== null &&
            String(article.id).trim() !== ""
        )
        .map(article => {
            const quantite = Math.floor(Number(article.quantite));
            const prix = Number(article.prix);

            return {
                id: article.id,
                nom: String(article.nom || "Produit"),
                image: String(article.image || ""),
                grammage:
                    article.grammage === null ||
                    article.grammage === undefined
                        ? null
                        : Number(article.grammage),
                prix: Number.isFinite(prix) && prix >= 0 ? prix : 0,
                quantite:
                    Number.isFinite(quantite) && quantite > 0
                        ? quantite
                        : 1
            };
        });
}

try {
    panier = nettoyerPanier(
        JSON.parse(localStorage.getItem("panierCali29") || "[]")
    );
} catch (erreur) {
    panier = [];
}

let codePromoActif = "";
let montantReductionActive = 0;
let messagePromoActuel = "";
let statutPromoActuel = "";


/* ==========================================
   SAUVEGARDE
========================================== */

function sauvegarderPanier() {
    try {
        localStorage.setItem("panierCali29", JSON.stringify(panier));
    } catch (erreur) {
        console.error("Impossible de sauvegarder le panier :", erreur);
    }
}


/* ==========================================
   IDENTIFIER UNE LIGNE DU PANIER
========================================== */

function obtenirCleArticle(article) {
    return `${article.id}-${article.grammage ?? "unique"}`;
}


/* ==========================================
   RECHERCHER UN PRODUIT
========================================== */

function obtenirProduitPanier(idProduit) {
    if (!Array.isArray(window.produits)) return null;

    return window.produits.find(
        produit => String(produit.id) === String(idProduit)
    ) || null;
}


/* ==========================================
   SYNCHRONISER LES PRODUITS
========================================== */

function synchroniserPrixPanier() {
    panier = panier
        .map(article => {
            const produit = obtenirProduitPanier(article.id);

            // Si le produit a des volumes définis, une ligne sans volume valide
            // ne doit pas rester dans le panier (anciens ajouts incorrects).
            if (!produit) return article;
            if (produit.epuise) {
                const zone = document.querySelector('main') || document.body;
                const note = document.createElement('p');
                note.setAttribute('role','status');
                note.textContent = produit.nom + ' est épuisé et a été retiré du panier.';
                zone.prepend(note);
                return null;
            }

            const tarifs = Array.isArray(produit.tarifs)
                ? produit.tarifs
                : [];

            if (tarifs.length > 0) {
                if (article.grammage === null || article.grammage === undefined) {
                    return null;
                }

                const tarif = tarifs.find(
                    t => Number(t.grammage) === Number(article.grammage)
                );

                if (!tarif) return null;

                return {
                    ...article,
                    nom: produit.nom,
                    prix: Number(tarif.prix),
                    image: produit.image || ""
                };
            }

            // Un produit vendu à l'unité ne doit pas conserver un grammage.
            if (article.grammage !== null && article.grammage !== undefined) {
                return null;
            }

            return {
                ...article,
                nom: produit.nom,
                prix: Number(produit.prix),
                image: produit.image || ""
            };
        })
        .filter(Boolean);

    sauvegarderPanier();
}


/* ==========================================
   AJOUTER UN PRODUIT
========================================== */

function ajouterAuPanier(
    idProduit,
    quantite = 1,
    grammage = null,
    prixSelectionne = null
) {
    const produit = obtenirProduitPanier(idProduit);

    if (!produit || produit.epuise) {
        console.error("Produit introuvable :", idProduit);
        return false;
    }

    const quantiteValide = Math.max(
        1,
        Math.floor(Number(quantite) || 1)
    );

    const tarifs = Array.isArray(produit.tarifs)
        ? produit.tarifs
        : [];

    let prix = Number(produit.prix);

    if (tarifs.length > 0) {
        // Produit à volumes : grammage obligatoire et strictement prévu au catalogue.
        if (grammage === null || grammage === undefined || grammage === "") {
            console.error("Ajout refusé : choisissez un volume pour", produit.nom);
            return false;
        }

        const grammageValide = Number(grammage);

        const tarif = tarifs.find(
            t => Number(t.grammage) === grammageValide
        );

        if (!tarif) {
            console.error("Ajout refusé : grammage non proposé :", grammage);
            return false;
        }

        grammage = grammageValide;
        prix = Number(tarif.prix);
    } else {
        // Produit vendu à l'unité : ne jamais accepter un grammage ou un prix injecté.
        if (grammage !== null && grammage !== undefined) {
            console.error("Ajout refusé : ce produit ne propose pas de grammage.");
            return false;
        }

        grammage = null;
    }

    if (!Number.isFinite(prix) || prix < 0) {
        console.error("Prix invalide :", prix);
        return false;
    }

    const nouvelArticle = {
        id: produit.id,
        nom: produit.nom,
        image: produit.image || "",
        grammage: grammage,
        prix,
        quantite: quantiteValide
    };

    const articleExistant = panier.find(
        article =>
            obtenirCleArticle(article) === obtenirCleArticle(nouvelArticle)
    );

    if (articleExistant) {
        articleExistant.quantite += quantiteValide;
    } else {
        panier.push(nouvelArticle);
    }

    sauvegarderPanier();
    actualiserPanier();
    return true;
}


/* ==========================================
   COMMANDER À NOUVEAU
========================================== */

function normaliserNomProduit(nom) {
    return String(nom || "")
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ");
}

function trouverProduitAncienneCommande(article) {
    if (!Array.isArray(window.produits)) return null;

    const id = String(article.product_id || "");
    const nom = normaliserNomProduit(article.product_name);

    return window.produits.find(produit => {
        return (
            String(produit.id) === id ||
            String(produit.product_id || "") === id ||
            String(produit.uuid || "") === id
        );
    }) || window.produits.find(produit => {
        return normaliserNomProduit(produit.nom) === nom;
    }) || null;
}

function extraireGrammage(description) {
    const texte = String(description || "");
    const correspondance = texte.match(
        /(?:^|[—–-]\s*)(\d+(?:[.,]\d+)?)\s*g\s*$/i
    );

    if (!correspondance) return null;

    const grammage = Number(correspondance[1].replace(",", "."));

    return Number.isFinite(grammage) && grammage > 0
        ? grammage
        : null;
}


/* ==========================================
   CONFIRMATION CALI29 — REMPLACER LE PANIER
   Remplace l'alerte native du navigateur
========================================== */

function confirmerRemplacementPanier() {
    return new Promise(resolve => {
        const id = "cali-confirm-remplacement-panier";

        // Évite de créer plusieurs fenêtres si l'action est déclenchée deux fois.
        const ancienneFenetre = document.getElementById(id);
        if (ancienneFenetre) ancienneFenetre.remove();

        if (!document.getElementById("cali-confirm-remplacement-style")) {
            const style = document.createElement("style");
            style.id = "cali-confirm-remplacement-style";
            style.textContent = `
                .cali-confirm-overlay {
                    position: fixed;
                    inset: 0;
                    z-index: 10000;
                    display: grid;
                    place-items: center;
                    padding: 20px;
                    background: rgba(3, 2, 12, 0.78);
                    backdrop-filter: blur(9px);
                    -webkit-backdrop-filter: blur(9px);
                    opacity: 0;
                    transition: opacity 180ms ease;
                }

                .cali-confirm-overlay.is-visible {
                    opacity: 1;
                }

                .cali-confirm-dialog {
                    position: relative;
                    width: min(100%, 420px);
                    padding: 28px;
                    border: 1px solid rgba(157, 98, 255, 0.34);
                    border-radius: 22px;
                    background:
                        radial-gradient(ellipse at top right, rgba(123, 53, 211, 0.15), transparent 48%),
                        #0b0719;
                    color: #f7f2ff;
                    box-shadow: 0 24px 80px rgba(0, 0, 0, 0.58),
                                0 0 32px rgba(123, 53, 211, 0.12);
                    font-family: 'Manrope', sans-serif;
                    transform: translateY(12px) scale(0.98);
                    transition: transform 180ms ease;
                }

                .cali-confirm-overlay.is-visible .cali-confirm-dialog {
                    transform: translateY(0) scale(1);
                }

                .cali-confirm-mark {
                    display: grid;
                    place-items: center;
                    width: 44px;
                    height: 44px;
                    margin-bottom: 18px;
                    border: 1px solid rgba(166, 104, 255, 0.25);
                    border-radius: 14px;
                    background: rgba(139, 76, 255, 0.13);
                    color: #c49aff;
                    font-size: 22px;
                    line-height: 1;
                }

                .cali-confirm-eyebrow {
                    display: block;
                    margin-bottom: 8px;
                    color: #a77aff;
                    font-size: 10px;
                    font-weight: 800;
                    letter-spacing: 2px;
                    text-transform: uppercase;
                }

                .cali-confirm-title {
                    margin: 0 0 12px;
                    color: #fff;
                    font-size: 21px;
                    font-weight: 800;
                    line-height: 1.3;
                }

                .cali-confirm-message {
                    margin: 0;
                    color: #b9b1ca;
                    font-size: 13px;
                    font-weight: 400;
                    line-height: 1.75;
                }

                .cali-confirm-actions {
                    display: flex;
                    justify-content: flex-end;
                    gap: 10px;
                    margin-top: 26px;
                }

                .cali-confirm-btn {
                    min-height: 44px;
                    padding: 0 19px;
                    border-radius: 12px;
                    font: 700 12px/1 'Manrope', sans-serif;
                    cursor: pointer;
                    transition: transform 160ms ease, background 160ms ease, border-color 160ms ease;
                }

                .cali-confirm-btn:active {
                    transform: scale(0.97);
                }

                .cali-confirm-cancel {
                    border: 1px solid rgba(255, 255, 255, 0.12);
                    background: rgba(255, 255, 255, 0.04);
                    color: #d4cde1;
                }

                .cali-confirm-cancel:hover {
                    border-color: rgba(255, 255, 255, 0.24);
                    background: rgba(255, 255, 255, 0.08);
                }

                .cali-confirm-accept {
                    border: 1px solid rgba(177, 122, 255, 0.7);
                    background: linear-gradient(135deg, #8b4cff 0%, #6426c9 100%);
                    color: #fff;
                    box-shadow: 0 6px 20px rgba(115, 55, 210, 0.25);
                }

                .cali-confirm-accept:hover {
                    background: linear-gradient(135deg, #9b65ff 0%, #7435d9 100%);
                }

                .cali-confirm-btn:focus-visible {
                    outline: 2px solid #c9a8ff;
                    outline-offset: 3px;
                }

                @media (max-width: 480px) {
                    .cali-confirm-dialog {
                        padding: 23px 20px 20px;
                        border-radius: 19px;
                    }

                    .cali-confirm-title {
                        font-size: 19px;
                    }

                    .cali-confirm-actions {
                        flex-direction: column-reverse;
                    }

                    .cali-confirm-btn {
                        width: 100%;
                        min-height: 46px;
                    }
                }

                @media (prefers-reduced-motion: reduce) {
                    .cali-confirm-overlay,
                    .cali-confirm-dialog,
                    .cali-confirm-btn {
                        transition: none;
                    }
                }
            `;
            document.head.appendChild(style);
        }

        const overlay = document.createElement("div");
        overlay.id = id;
        overlay.className = "cali-confirm-overlay";
        overlay.setAttribute("role", "presentation");

        overlay.innerHTML = `
            <section class="cali-confirm-dialog"
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="cali-confirm-title"
                aria-describedby="cali-confirm-message">
                <div class="cali-confirm-mark" aria-hidden="true">↻</div>
                <span class="cali-confirm-eyebrow">CALI29 · Espace client</span>
                <h2 class="cali-confirm-title" id="cali-confirm-title">
                    Remplacer le panier ?
                </h2>
                <p class="cali-confirm-message" id="cali-confirm-message">
                    Votre panier actuel va être remplacé par les articles de cette ancienne commande. Continuer ?
                </p>
                <div class="cali-confirm-actions">
                    <button type="button" class="cali-confirm-btn cali-confirm-cancel">
                        Annuler
                    </button>
                    <button type="button" class="cali-confirm-btn cali-confirm-accept">
                        Continuer
                    </button>
                </div>
            </section>
        `;

        document.body.appendChild(overlay);

        const cancelButton = overlay.querySelector(".cali-confirm-cancel");
        const acceptButton = overlay.querySelector(".cali-confirm-accept");
        const dialog = overlay.querySelector(".cali-confirm-dialog");

        let resolved = false;
        const previousFocus = document.activeElement;

        function close(result) {
            if (resolved) return;
            resolved = true;

            overlay.classList.remove("is-visible");
            window.setTimeout(() => {
                overlay.remove();
                if (previousFocus && typeof previousFocus.focus === "function") {
                    previousFocus.focus();
                }
                resolve(result);
            }, 180);
        }

        cancelButton.addEventListener("click", () => close(false));
        acceptButton.addEventListener("click", () => close(true));

        overlay.addEventListener("click", event => {
            if (event.target === overlay) close(false);
        });

        function handleKeydown(event) {
            if (event.key === "Escape") {
                event.preventDefault();
                close(false);
                document.removeEventListener("keydown", handleKeydown);
            }

            if (event.key === "Tab") {
                const buttons = [cancelButton, acceptButton];
                const first = buttons[0];
                const last = buttons[buttons.length - 1];

                if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                }
            }
        }

        document.addEventListener("keydown", handleKeydown);

        // Nettoyage de l'écouteur clavier quelle que soit la réponse.
        const originalClose = close;
        close = function(result) {
            document.removeEventListener("keydown", handleKeydown);
            originalClose(result);
        };

        requestAnimationFrame(() => {
            overlay.classList.add("is-visible");
            acceptButton.focus();
        });
    });
}

async function recommanderCommande(anciensArticles) {
    if (!Array.isArray(anciensArticles) || anciensArticles.length === 0) {
        throw new Error("Cette commande ne contient aucun article.");
    }

    if (window.cataloguePret) {
        await window.cataloguePret;
    }

    if (!Array.isArray(window.produits) || window.produits.length === 0) {
        throw new Error("Le catalogue n'est pas disponible.");
    }

    if (
        panier.length > 0 &&
        !(await confirmerRemplacementPanier())
    ) {
        return;
    }

    const nouveauPanier = [];
    const indisponibles = [];

    anciensArticles.forEach(article => {
        const produit = trouverProduitAncienneCommande(article);

        if (!produit || produit.epuise) {
            indisponibles.push(article.product_name || "Produit inconnu");
            return;
        }

        const quantite = Math.floor(Number(article.quantity));

        if (!Number.isInteger(quantite) || quantite < 1) {
            indisponibles.push(article.product_name || produit.nom);
            return;
        }

        const grammage = extraireGrammage(article.product_description);
        const tarifs = Array.isArray(produit.tarifs)
            ? produit.tarifs
            : [];

        let prix = Number(produit.prix);

        if (tarifs.length > 0) {
            if (grammage === null) {
                indisponibles.push(
                    `${produit.nom} (volume non identifiable dans l'ancienne commande)`
                );
                return;
            }

            const tarif = tarifs.find(
                t => Number(t.grammage) === grammage
            );

            if (!tarif) {
                indisponibles.push(
                    `${produit.nom} (${grammage} g : tarif indisponible)`
                );
                return;
            }

            prix = Number(tarif.prix);
        } else if (grammage !== null) {
            indisponibles.push(`${produit.nom} (volume non proposé)`);
            return;
        }

        if (!Number.isFinite(prix) || prix < 0) {
            indisponibles.push(produit.nom);
            return;
        }

        const nouvelArticle = {
            id: produit.id,
            nom: produit.nom,
            image: produit.image || "",
            grammage,
            prix,
            quantite
        };

        const existant = nouveauPanier.find(
            item => obtenirCleArticle(item) === obtenirCleArticle(nouvelArticle)
        );

        if (existant) {
            existant.quantite += quantite;
        } else {
            nouveauPanier.push(nouvelArticle);
        }
    });

    if (nouveauPanier.length === 0) {
        throw new Error(
            "Aucun article de cette ancienne commande n'est actuellement disponible."
        );
    }

    panier = nettoyerPanier(nouveauPanier);

    codePromoActif = "";
    montantReductionActive = 0;
    messagePromoActuel = "";
    statutPromoActuel = "";

    const champCodePromo = document.getElementById("code-promo");

    if (champCodePromo) {
        champCodePromo.value = "";
    }

    sauvegarderPanier();
    actualiserPanier();

    if (indisponibles.length > 0) {
        window.caliToast(
            "Certains articles n'ont pas été ajoutés car ils ne sont plus disponibles :\n\n" +
            indisponibles.join("\n")
        );
    }

    window.location.href = "panier.html";
}

window.recommanderCommande = recommanderCommande;


/* ==========================================
   MODIFIER LA QUANTITÉ
========================================== */

function modifierQuantite(cleArticle, changement) {
    const article = panier.find(
        p => obtenirCleArticle(p) === cleArticle
    );

    if (!article) return;

    const variation = Number(changement);

    if (!Number.isFinite(variation)) return;

    article.quantite = Math.floor(Number(article.quantite) + variation);

    if (article.quantite <= 0) {
        panier = panier.filter(
            p => obtenirCleArticle(p) !== cleArticle
        );
    }

    sauvegarderPanier();
    actualiserPanier();
}


/* ==========================================
   SUPPRIMER UN ARTICLE
========================================== */

function supprimerDuPanier(cleArticle) {
    panier = panier.filter(
        article => obtenirCleArticle(article) !== cleArticle
    );

    sauvegarderPanier();
    actualiserPanier();
}


/* ==========================================
   VIDER LE PANIER
========================================== */

function viderPanier() {
    panier = [];

    codePromoActif = "";
    montantReductionActive = 0;
    messagePromoActuel = "";
    statutPromoActuel = "";

    const champCodePromo = document.getElementById("code-promo");

    if (champCodePromo) {
        champCodePromo.value = "";
    }

    sauvegarderPanier();
    actualiserPanier();
}


/* ==========================================
   CALCULS
========================================== */

function calculerNombreArticles() {
    return panier.reduce(
        (total, article) => total + Number(article.quantite || 0),
        0
    );
}

function calculerTotalPanier() {
    return panier.reduce(
        (total, article) =>
            total + Number(article.prix || 0) * Number(article.quantite || 0),
        0
    );
}


/* ==========================================
   GESTION DU CODE PROMO
========================================== */

function afficherMessagePromo(message, statut = "") {
    const element = document.getElementById("message-code-promo");

    messagePromoActuel = message;
    statutPromoActuel = statut;

    if (!element) return;

    element.textContent = message;
    element.classList.remove("succes", "erreur");

    if (statut) {
        element.classList.add(statut);
    }
}

function recalculerPromotionActive() {
    const sousTotal = calculerTotalPanier();

    if (!codePromoActif) {
        montantReductionActive = 0;
        return 0;
    }

    if (typeof verifierCodePromo !== "function") {
        return 0;
    }

    const resultat = verifierCodePromo(
        codePromoActif,
        sousTotal,
        "",
        panier
    );

    if (!resultat.valide) {
        codePromoActif = "";
        montantReductionActive = 0;

        afficherMessagePromo(resultat.message, "erreur");

        return 0;
    }

    montantReductionActive = Number(resultat.montantReduction) || 0;

    afficherMessagePromo(
        `Code ${codePromoActif} appliqué : -${montantReductionActive.toFixed(2).replace(".", ",")} €.`,
        "succes"
    );

    return montantReductionActive;
}

function appliquerCodePromo() {
    const champ = document.getElementById("code-promo");

    if (!champ) return;

    if (typeof verifierCodePromo !== "function") {
        afficherMessagePromo(
            "Le système de promotion n'est pas disponible.",
            "erreur"
        );
        return;
    }

    const code = champ.value.trim();

    if (!code) {
        codePromoActif = "";
        montantReductionActive = 0;

        afficherMessagePromo("Saisis un code promo.", "erreur");

        actualiserPanier();
        return;
    }

    const resultat = verifierCodePromo(
        code,
        calculerTotalPanier(),
        "",
        panier
    );

    if (!resultat.valide) {
        codePromoActif = "";
        montantReductionActive = 0;

        afficherMessagePromo(resultat.message, "erreur");

        actualiserPanier();
        return;
    }

    codePromoActif = resultat.promotion.code;
    montantReductionActive = Number(resultat.montantReduction) || 0;

    afficherMessagePromo(
        `Code ${codePromoActif} appliqué : -${montantReductionActive.toFixed(2).replace(".", ",")} €.`,
        "succes"
    );

    actualiserPanier();
}


/* ==========================================
   AFFICHER LES ARTICLES DU PANIER
========================================== */

function afficherArticlesPanier() {
    const liste = document.getElementById("liste-panier");

    if (!liste) return;

    liste.innerHTML = "";

    panier.forEach(article => {
        const cleArticle = obtenirCleArticle(article);

        const ligne = document.createElement("article");
        ligne.className = "article-panier";

        const urlProduit =
            `produit.html?id=${encodeURIComponent(article.id)}`;

        const lienImage = document.createElement("a");
        lienImage.href = urlProduit;
        lienImage.className = "article-panier-lien-image";
        lienImage.setAttribute("aria-label", `Voir ${article.nom}`);

        const image = document.createElement("img");
        image.src = article.image || "";
        image.alt = article.nom || "";

        lienImage.appendChild(image);

        const informations = document.createElement("div");
        informations.className = "article-panier-informations";

        const titre = document.createElement("h3");
        const lienTitre = document.createElement("a");

        lienTitre.href = urlProduit;
        lienTitre.textContent = article.nom;
        lienTitre.className = "article-panier-lien-titre";

        titre.appendChild(lienTitre);

        const prixUnitaire = document.createElement("p");
        prixUnitaire.textContent =
            Number(article.prix).toFixed(2) + " € / unité";

        if (article.grammage !== null && article.grammage !== undefined) {
            const grammage = document.createElement("p");
            grammage.textContent = article.grammage + " g";

            informations.append(titre, grammage, prixUnitaire);
        } else {
            informations.append(titre, prixUnitaire);
        }

        const quantite = document.createElement("div");
        quantite.className = "article-panier-quantite";

        const boutonMoins = document.createElement("button");
        boutonMoins.type = "button";
        boutonMoins.textContent = "−";
        boutonMoins.setAttribute("aria-label", "Diminuer la quantité");

        boutonMoins.addEventListener("click", () => {
            modifierQuantite(cleArticle, -1);
        });

        const nombre = document.createElement("span");
        nombre.textContent = article.quantite;

        const boutonPlus = document.createElement("button");
        boutonPlus.type = "button";
        boutonPlus.textContent = "+";
        boutonPlus.setAttribute("aria-label", "Augmenter la quantité");

        boutonPlus.addEventListener("click", () => {
            modifierQuantite(cleArticle, 1);
        });

        quantite.append(boutonMoins, nombre, boutonPlus);
        informations.append(quantite);

        const actions = document.createElement("div");

        const prixTotal = document.createElement("div");
        prixTotal.className = "article-panier-prix";
        prixTotal.textContent =
            (Number(article.prix) * Number(article.quantite)).toFixed(2) + " €";

        const supprimer = document.createElement("button");
        supprimer.type = "button";
        supprimer.className = "article-panier-supprimer";
        supprimer.textContent = "Supprimer";

        supprimer.addEventListener("click", () => {
            supprimerDuPanier(cleArticle);
        });

        actions.append(prixTotal, supprimer);
        ligne.append(lienImage, informations, actions);

        liste.appendChild(ligne);
    });
}

/* ==========================================
   ACTUALISER LES TOTAUX
========================================== */

function actualiserPanier() {
    const panierVide = document.getElementById("panier-vide");
    const panierRempli = document.getElementById("panier-rempli");

    const nombreArticles = calculerNombreArticles();
    const total = calculerTotalPanier();

    const reduction = recalculerPromotionActive();
    const totalApresReduction = Math.max(0, total - reduction);

    const compteur = document.getElementById("nombre-articles");
    const nombreTotal = document.getElementById("panier-nombre-total");
    const sousTotal = document.getElementById("panier-sous-total");
    const reductionElement = document.getElementById("panier-reduction");
    const totalElements = document.querySelectorAll("#panier-total");

    if (compteur) {
        compteur.textContent = nombreArticles;
    }

    if (nombreTotal) {
        nombreTotal.textContent = nombreArticles;
    }

    if (sousTotal) {
        sousTotal.textContent = total.toFixed(2) + " €";
    }

    if (reductionElement) {
        reductionElement.textContent =
            reduction > 0
                ? "- " + reduction.toFixed(2) + " €"
                : "0,00 €";
    }

    totalElements.forEach(element => {
        element.textContent = totalApresReduction.toFixed(2) + " €";
    });

    const champCodePromo = document.getElementById("code-promo");

    if (champCodePromo && !champCodePromo.value && codePromoActif) {
        champCodePromo.value = codePromoActif;
    }

    const messagePromo = document.getElementById("message-code-promo");

    if (messagePromo && messagePromoActuel) {
        messagePromo.textContent = messagePromoActuel;

        messagePromo.classList.remove("succes", "erreur");

        if (statutPromoActuel) {
            messagePromo.classList.add(statutPromoActuel);
        }
    }

    if (panierVide && panierRempli) {
        if (panier.length === 0) {
            panierVide.style.display = "block";
            panierRempli.style.display = "none";
        } else {
            panierVide.style.display = "none";
            panierRempli.style.display = "grid";
        }
    }

    afficherArticlesPanier();
}


/* ==========================================
   AJOUT AU PANIER DEPUIS LES CARTES
   Désactivé : le choix du volume se fait sur la fiche produit.
========================================== */


/* ==========================================
   ANIMATION APRÈS AJOUT AU PANIER
   Popup centré, plus grand, visible 2,5 secondes.
========================================== */

function animerAjoutPanier(bouton, nomProduit = "Produit ajouté") {
    // Crée le style du popup une seule fois.
    if (!document.getElementById("cali29-toast-style")) {
        const style = document.createElement("style");
        style.id = "cali29-toast-style";
        style.textContent = `
            .cali29-toast {
                position: fixed;
                left: 50%;
                top: 50%;
                bottom: auto;
                z-index: 99999;
                display: flex;
                align-items: center;
                gap: 13px;
                width: max-content;
                max-width: calc(100vw - 28px);
                padding: 17px 22px;
                border: 1px solid rgba(173, 112, 255, .55);
                border-radius: 14px;
                background: #130b24;
                color: #fff;
                box-shadow: 0 12px 36px rgba(0, 0, 0, .38), 0 0 18px rgba(145, 70, 255, .18);
                font: 700 16px/1.4 Manrope, Arial, sans-serif;
                opacity: 0;
                pointer-events: none;
                transform: translate(-50%, -50%) scale(.94);
            }
            .cali29-toast__check {
                display: grid;
                place-items: center;
                flex: 0 0 32px;
                width: 32px;
                height: 32px;
                border-radius: 50%;
                background: #8b4dff;
                color: #fff;
                font-size: 19px;
                line-height: 1;
            }
            .cali29-toast__text {
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }
            .cali29-toast__sub {
                display: block;
                margin-top: 2px;
                color: #c9b8e8;
                font-size: 13px;
                font-weight: 600;
            }
        `;
        document.head.appendChild(style);
    }

    // Réutilise le popup s'il y en a déjà un, afin d'éviter les doublons.
    let toast = document.getElementById("cali29-toast");
    if (!toast) {
        toast = document.createElement("div");
        toast.id = "cali29-toast";
        toast.className = "cali29-toast";
        toast.setAttribute("role", "status");
        toast.setAttribute("aria-live", "polite");
        document.body.appendChild(toast);
    }

    const nom = String(nomProduit || "Produit ajouté");

    toast.innerHTML = `
        <span class="cali29-toast__check" aria-hidden="true">✓</span>
        <span class="cali29-toast__text">
            ${nom.replace(/[&<>"']/g, caractere => ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;"
            })[caractere])}
            <span class="cali29-toast__sub">Ajouté au panier</span>
        </span>
    `;

    // Annule les animations en cours pour relancer le popup à chaque ajout.
    toast.getAnimations().forEach(animation => animation.cancel());

    toast.animate(
        [
            { opacity: 0, transform: "translate(-50%, -50%) scale(.92)" },
            { opacity: 1, transform: "translate(-50%, -50%) scale(1.08)", offset: 0.22 },
            { opacity: 1, transform: "translate(-50%, -50%) scale(1)" },
            { opacity: 1, transform: "translate(-50%, -50%) scale(1)", offset: 0.78 },
            { opacity: 0, transform: "translate(-50%, -50%) scale(.97)" }
        ],
        {
            duration: 6500,
            easing: "cubic-bezier(.22, 1, .36, 1)"
        }
    );
}


/* ==========================================
   BRANCHER LE BOUTON DE LA FICHE PRODUIT
========================================== */

function connecterBoutonFicheProduit() {
    const boutonFiche = document.getElementById("ajouter-produit-panier");

    if (!boutonFiche || boutonFiche.dataset.panierConnecte === "true") {
        return;
    }

    boutonFiche.dataset.panierConnecte = "true";

    boutonFiche.addEventListener("click", () => {
        const parametres = new URLSearchParams(window.location.search);
        const idProduit = parametres.get("id");

        const champQuantite = document.getElementById("quantite-produit");

        const quantite = champQuantite
            ? Math.max(1, Math.floor(Number(champQuantite.value) || 1))
            : 1;

        if (!idProduit) return;

        const selectGrammage = document.getElementById("grammage-produit");

        let grammage = null;
        let prix = null;

        if (selectGrammage && !selectGrammage.closest("[hidden]")) {
            grammage = Number(selectGrammage.value);

            const produit = obtenirProduitPanier(idProduit);

            const tarif = produit?.tarifs?.find(
                t => Number(t.grammage) === grammage
            );

            if (!tarif) {
                window.caliToast("Sélectionne un volume proposé pour ce produit.");
                return;
            }

            prix = Number(tarif.prix);
        }

        const ajoutEffectue = ajouterAuPanier(
            idProduit,
            quantite,
            grammage,
            prix
        );

        if (!ajoutEffectue) {
            const produit = obtenirProduitPanier(idProduit);

            if (Array.isArray(produit?.tarifs) && produit.tarifs.length > 0) {
                window.caliToast("Sélectionne un volume proposé pour ce produit.");
            }

            return;
        }

        // Popup uniquement si l'ajout a réussi.
        animerAjoutPanier(
            boutonFiche,
            obtenirProduitPanier(idProduit)?.nom || "Produit ajouté au panier"
        );
    });
}


/* ==========================================
   INITIALISATION
========================================== */

document.addEventListener("DOMContentLoaded", async () => {
    try {
        if (window.cataloguePret) {
            await window.cataloguePret;
        }

        synchroniserPrixPanier();
        actualiserPanier();

        // Aucun ajout direct depuis les cartes de catégorie.
        connecterBoutonFicheProduit();

    } catch (erreur) {
        console.error("Initialisation du panier impossible :", erreur);
        actualiserPanier();
    }

    const boutonVider = document.getElementById("vider-panier");

    if (boutonVider) {
        boutonVider.addEventListener("click", viderPanier);
    }

    const boutonPromo = document.getElementById("appliquer-code-promo");
    const champCodePromo = document.getElementById("code-promo");

    if (boutonPromo) {
        boutonPromo.addEventListener("click", appliquerCodePromo);
    }

    if (champCodePromo) {
        champCodePromo.addEventListener("keydown", event => {
            if (event.key === "Enter") {
                event.preventDefault();
                appliquerCodePromo();
            }
        });
    }
});