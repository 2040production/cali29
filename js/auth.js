
/* ==========================================
   CALI29 V2 - ESPACE CLIENT
   Authentification / Adresse / Commandes
========================================== */

(() => {
    "use strict";

    if (window.__caliAuthInitialized) return;
    window.__caliAuthInitialized = true;

    const INSCRIPTION_FUNCTION = "auth-pseudo";
    const suspension='Votre accès à CALI29 a été suspendu pour non-respect des règles du service. Si vous pensez qu’il s’agit d’une erreur, contactez l’équipe.';
    const CONNEXION_FUNCTION = "connexion-pseudo";

    const $ = (selector) => document.querySelector(selector);

    const modal = $("#compte-modal");
    const openDesktop = $("#ouvrir-compte");
    const openMobile = $("#ouvrir-compte-mobile");
    const labelCompte = $("#libelle-compte");
    const authViews = $("#compte-auth-vues");
    const connectedView = $("#compte-connecte");
    const formLogin = $("#form-connexion");
    const formSignup = $("#form-inscription");
    const formAdresse = $("#form-adresse");
    const message = $("#compte-message");
    const title = $("#compte-titre");
    const description = $("#compte-description");

    if (
        !modal ||
        !authViews ||
        !connectedView ||
        !formLogin ||
        !formSignup ||
        !message ||
        !window.supabase ||
        typeof supabaseClient === "undefined"
    ) {
        console.error("CALI29 Auth : éléments ou client Supabase introuvables.");
        return;
    }

    let profilActuel = null;
    let historyRealtimeChannel = null;
    let historyRealtimeUserId = null;
    let historyRefreshTimer = null;
    let historyLoading = false;

    /* ==========================================
       MESSAGES
    ========================================== */

    function afficherMessage(texte, succes = false) {
        message.textContent = texte || "";
        message.classList.toggle("succes", succes);
    }

    /* ==========================================
       MODALE
    ========================================== */

    function ouvrirModal() {
        modal.hidden = false;
        document.body.classList.add("compte-modal-ouvert");
        afficherMessage("");
    }

    function fermerModal() {
        modal.hidden = true;
        document.body.classList.remove("compte-modal-ouvert");
    }

    function changerVue(vue) {
        const inscription = vue === "inscription";

        formLogin.hidden = inscription;
        formSignup.hidden = !inscription;

        document.querySelectorAll(".compte-onglet").forEach((button) => {
            button.classList.toggle("actif", button.dataset.vue === vue);
        });

        if (title) {
            title.textContent = inscription ? "Créer mon compte" : "Mon compte";
        }

        if (description) {
            description.textContent = inscription
                ? "Choisissez un pseudo et un mot de passe."
                : "Connectez-vous avec votre pseudo et votre mot de passe.";
        }

        afficherMessage("");
    }

    function verrouillerFormulaire(form, verrouille, texteBouton) {
        const bouton = form.querySelector('button[type="submit"]');

        if (!bouton) return;

        bouton.disabled = verrouille;

        if (texteBouton) {
            bouton.textContent = texteBouton;
        }
    }

    /* ==========================================
       PROFIL CLIENT
    ========================================== */

    async function chargerProfil(user) {
        const { data, error } = await supabaseClient
            .from("profiles")
            .select("id, pseudo, delivery_address, postal_code, city")
            .eq("id", user.id)
            .maybeSingle();

        if (error) {
            if(error.message==='cali_account_disabled'){
                await supabaseClient.auth.signOut({scope:'local'});
                ouvrirModal();
                changerVue('connexion');
                afficherMessage(suspension);
                return null;
            }
            console.error("CALI29 Auth - lecture profil :", error);

            afficherMessage(
                "Impossible de charger votre profil. Vérifiez les droits d'accès Supabase."
            );

            return null;
        }

        return data;
    }

    /* ==========================================
       ADRESSE CLIENT
    ========================================== */

    function afficherAdresse(profil) {
        if (!formAdresse) return;

        const champRue = $("#adresse-rue");
        const champCodePostal = $("#adresse-code-postal");
        const champVille = $("#adresse-ville");
        const adresseEnregistree = $("#adresse-enregistree");
        const rueAffichee = $("#adresse-rue-affichee");
        const villeAffichee = $("#adresse-ville-affichee");
        const boutonAnnuler = $("#annuler-adresse");
        const boutonEnregistrer = $("#enregistrer-adresse");

        if (
            !champRue ||
            !champCodePostal ||
            !champVille ||
            !adresseEnregistree ||
            !rueAffichee ||
            !villeAffichee
        ) {
            return;
        }

        const rue = profil?.delivery_address?.trim() || "";
        const codePostal = profil?.postal_code?.trim() || "";
        const ville = profil?.city?.trim() || "";

        const complete = Boolean(rue && codePostal && ville);

        champRue.value = rue;
        champCodePostal.value = codePostal;
        champVille.value = ville;

        rueAffichee.textContent = rue;
        villeAffichee.textContent = complete ? `${codePostal} ${ville}` : "";

        adresseEnregistree.hidden = !complete;
        formAdresse.hidden = complete;

        if (boutonAnnuler) boutonAnnuler.hidden = true;

        if (boutonEnregistrer) {
            boutonEnregistrer.textContent = complete
                ? "Enregistrer les modifications"
                : "Enregistrer mon adresse";
        }
    }

    function afficherProfil(profil, user) {
        profilActuel = profil;

        const pseudo =
            profil?.pseudo ||
            user?.user_metadata?.pseudo ||
            "Client";

        if (labelCompte) {
            labelCompte.textContent = pseudo;
        }

        const pseudoConnecte = $("#compte-pseudo-connecte");

        if (pseudoConnecte) {
            pseudoConnecte.textContent = pseudo;
        }

        authViews.hidden = true;
        connectedView.hidden = false;

        if (title) title.textContent = "Mon espace client";

        if (description) {
            description.textContent = "Retrouvez votre adresse et vos commandes.";
        }

        afficherAdresse(profil);
    }

    /* ==========================================
       ENREGISTREMENT DE L'ADRESSE
    ========================================== */

    async function enregistrerAdresse(event) {
        event.preventDefault();

        afficherMessage("");

        const { data: sessionData, error: sessionError } =
            await supabaseClient.auth.getSession();

        const user = sessionData?.session?.user;

        if (sessionError || !user) {
            afficherMessage("Votre session a expiré. Reconnectez-vous.");
            return;
        }

        const adresse = $("#adresse-rue").value.trim();
        const codePostal = $("#adresse-code-postal").value.trim();
        const ville = $("#adresse-ville").value.trim();

        if (!adresse || !codePostal || !ville) {
            afficherMessage("Complétez les trois champs de l'adresse.");
            return;
        }

        const bouton = $("#enregistrer-adresse");

        bouton.disabled = true;
        bouton.textContent = "Enregistrement...";

        const { data, error } = await supabaseClient
            .from("profiles")
            .update({
                delivery_address: adresse,
                postal_code: codePostal,
                city: ville,
                updated_at: new Date().toISOString()
            })
            .eq("id", user.id)
            .select("id, pseudo, delivery_address, postal_code, city")
            .maybeSingle();

        bouton.disabled = false;
        bouton.textContent = "Enregistrer mon adresse";

        if (error) {
            console.error("CALI29 - Enregistrement adresse :", error);

            afficherMessage(
                "Adresse non enregistrée. Vérifiez les autorisations UPDATE de la table profiles."
            );

            return;
        }

        if (!data) {
            afficherMessage(
                "Aucun profil modifié. Vérifiez que votre profil existe et que la politique RLS autorise sa modification."
            );

            return;
        }

        profilActuel = data;
        afficherAdresse(data);
        afficherMessage("Adresse enregistrée.", true);
    }

    /* ==========================================
       HISTORIQUE DES COMMANDES
       Cinq commandes récentes et historique sur 30 jours
    ========================================== */

    function preparerHistorique() {
        let historique = $("#historique-commandes");

        if (historique) return historique;

        historique = document.createElement("section");
        historique.id = "historique-commandes";
        historique.className = "historique-commandes";

        historique.innerHTML = `
            <div class="historique-entete">
                <div>
                    <span class="historique-surtitre">VOTRE ACTIVITÉ</span>
                    <h3>Commandes récentes</h3>
                    <p>Vos 5 dernières commandes · historique disponible sur 30 jours.</p>
                </div>
                <span id="historique-compteur">0</span>
            </div>
            <div id="historique-liste">
                <p class="historique-chargement">
                    Chargement de vos commandes...
                </p>
            </div>
        `;

        const boutonDeconnexion = $("#bouton-deconnexion");

        if (boutonDeconnexion) {
            connectedView.insertBefore(historique, boutonDeconnexion);
        } else {
            connectedView.appendChild(historique);
        }

        return historique;
    }

    function formaterPrix(montant) {
        return Number(montant || 0).toLocaleString("fr-FR", {
            style: "currency",
            currency: "EUR"
        });
    }

    function formaterDate(date) {
        if (!date) return "Date inconnue";

        return new Date(date).toLocaleDateString("fr-FR", {
            day: "2-digit",
            month: "long",
            year: "numeric"
        });
    }

    function traduireStatut(statut) {
        const statuts = {
            pending: "En attente",
            confirmed: "Confirmée",
            preparing: "Affectée à une tournée",
            ready: "Prête",
            delivering: "En livraison",
            shipped: "En livraison",
            not_delivered: "Non livrée",
            completed: "Livrée",
            rejected: "Refusée",
            cancelled: "Annulée"
        };

        return statuts[statut] || statut || "Inconnue";
    }

    function ajouterLigneDetail(conteneur, libelle, valeur, classe = "") {
        const ligne = document.createElement("div");
        ligne.className = `historique-detail-ligne ${classe}`.trim();

        const nom = document.createElement("span");
        nom.textContent = libelle;

        const montant = document.createElement("strong");
        montant.textContent = valeur;

        ligne.append(nom, montant);
        conteneur.appendChild(ligne);
    }

    function afficherCommandes(commandes) {
        const liste = $("#historique-liste");
        const compteur = $("#historique-compteur");

        if (!liste || !compteur) return;

        const commandesOuvertes = new Set(Array.from(liste.querySelectorAll(".historique-commande-details[open]"))
            .map(details => details.closest(".historique-carte")?.dataset.orderId).filter(Boolean));
        const historique30Ouvert = Boolean(liste.querySelector("#historique-commandes-30-jours")?.open);

        commandes = Array.isArray(commandes) ? commandes : [];

        compteur.textContent = String(commandes.length);

        if (!commandes.length) {
            liste.innerHTML = `
                <div class="historique-vide">
                    <span>—</span>
                    <p>Vous n'avez pas encore de commande.</p>
                    <a href="index.html">Découvrir la boutique</a>
                </div>
            `;
            return;
        }

        liste.innerHTML = "";
        const commandesRecentes = document.createElement("div");
        commandesRecentes.id = "historique-commandes-recentes";
        const anciennesCommandes = commandes.slice(5);
        let listeAnciennesCommandes = null;
        let detailsHistorique = null;

        if (anciennesCommandes.length) {
            detailsHistorique = document.createElement("details");
            detailsHistorique.className = "historique-30-jours";
            detailsHistorique.id = "historique-commandes-30-jours";

            const resumeHistorique = document.createElement("summary");
            resumeHistorique.textContent = `Voir les ${anciennesCommandes.length} autres commandes des 30 derniers jours`;
            detailsHistorique.appendChild(resumeHistorique);

            listeAnciennesCommandes = document.createElement("div");
            listeAnciennesCommandes.className = "historique-30-jours-liste";
        }

        commandes.forEach((commande, index) => {
            const carte = document.createElement("article");
            carte.className = "historique-carte";
            const statutClasse = ({
                pending: "attente", confirmed: "confirmee", preparing: "en-cours", ready: "en-cours",
                delivering: "en-livraison", shipped: "en-livraison", not_delivered: "non-livree",
                completed: "livree", rejected: "annulee", cancelled: "annulee"
            })[String(commande.status || "").toLowerCase()];
            if (statutClasse) carte.classList.add(`statut-${statutClasse}`);
            carte.dataset.orderId = commande.id;

            const details = document.createElement("details");
            details.className = "historique-commande-details";

            if (index === 0 || commandesOuvertes.has(String(commande.id))) details.open = true;

            const resume = document.createElement("summary");
            resume.className = "historique-carte-resume";

            const informations = document.createElement("div");
            informations.className = "historique-resume-informations";

            const nom = document.createElement("strong");
            nom.textContent = "CALI29";

            const date = document.createElement("span");
            date.textContent = formaterDate(commande.created_at);

            informations.append(nom, date);

            const chiffres = document.createElement("div");
            chiffres.className = "historique-resume-chiffres";

            const statut = document.createElement("span");
            statut.className = "historique-statut";
            if (statutClasse) statut.classList.add(`statut-${statutClasse}`);
            statut.textContent = traduireStatut(commande.status);

            const total = document.createElement("strong");
            total.textContent = formaterPrix(commande.total);

            chiffres.append(statut, total);
            resume.append(informations, chiffres);

            const contenu = document.createElement("div");
            contenu.className = "historique-commande-contenu";

            const titreDetail = document.createElement("strong");
            titreDetail.className = "historique-detail-titre";
            titreDetail.textContent = "Détail de la commande";
            contenu.appendChild(titreDetail);

            const articles = Array.isArray(commande.order_items)
                ? commande.order_items
                : [];

            if (!articles.length) {
                const vide = document.createElement("p");
                vide.textContent = "Le détail des articles n'est pas disponible.";
                contenu.appendChild(vide);
            } else {
                articles.forEach((article) => {
                    const ligne = document.createElement("div");
                    ligne.className = "historique-article-ligne";

                    const produit = document.createElement("span");
                    const variation = String(article.product_description || "").match(/(\d+(?:[.,]\d+)?\s*g)\s*$/i)?.[1];
                    produit.textContent = variation
                        ? `${article.product_name} · ${variation}`
                        : article.product_name;

                    const quantite = document.createElement("span");
                    quantite.textContent = `× ${article.quantity}`;

                    const prix = document.createElement("strong");
                    prix.textContent = formaterPrix(article.total_price);

                    ligne.append(produit, quantite, prix);
                    contenu.appendChild(ligne);
                });
            }

            const separateur = document.createElement("div");
            separateur.className = "historique-detail-separateur";
            contenu.appendChild(separateur);

            ajouterLigneDetail(
                contenu,
                "Sous-total",
                formaterPrix(commande.subtotal)
            );

            ajouterLigneDetail(
                contenu,
                "Frais de livraison",
                formaterPrix(commande.delivery_fee)
            );

            if (Number(commande.discount) > 0) {
                ajouterLigneDetail(
                    contenu,
                    "Réduction",
                    `− ${formaterPrix(commande.discount)}`
                );
            }

            ajouterLigneDetail(
                contenu,
                "Total",
                formaterPrix(commande.total),
                "historique-detail-total"
            );

            const boutonRecommander = document.createElement("button");
            boutonRecommander.type = "button";
            boutonRecommander.className = "historique-recommander";
            boutonRecommander.textContent = "Commander à nouveau";

            boutonRecommander.addEventListener("click", async () => {
                if (typeof window.recommanderCommande !== "function") {
                    window.caliToast("Le panier n'est pas encore disponible. Rechargez la page.");
                    return;
                }

                boutonRecommander.disabled = true;
                boutonRecommander.textContent = "Préparation du panier...";

                try {
                    await window.recommanderCommande(articles);
                } catch (error) {
                    console.error("CALI29 - Nouvelle commande :", error);
                    window.caliToast(error.message || "Impossible de préparer cette commande.");
                } finally {
                    boutonRecommander.disabled = false;
                    boutonRecommander.textContent = "Commander à nouveau";
                }
            });

            contenu.appendChild(boutonRecommander);
            const discussion = document.createElement("section");
            discussion.className = "cali-order-chat";
            discussion.dataset.orderId = commande.id;
            contenu.appendChild(discussion);
            details.append(resume, contenu);
            carte.appendChild(details);
            if (index < 5) {
                commandesRecentes.appendChild(carte);
            } else {
                listeAnciennesCommandes.appendChild(carte);
            }
        });

        liste.appendChild(commandesRecentes);
        if (detailsHistorique && listeAnciennesCommandes) {
            detailsHistorique.open = historique30Ouvert;
            detailsHistorique.appendChild(listeAnciennesCommandes);
            liste.appendChild(detailsHistorique);
        }
    }

    const discussionsSuivies = new Set();
    const discussionsMessagesSuivies = new Set();
    const statutsDiscussionConnus = new Map();

    // Actualise uniquement l’historique, en gardant le formulaire et le clavier
    // mobile montés dans le DOM pendant les messages temps réel.
    async function actualiserMessagesDiscussion(chat, user, conteneur) {
        const { data: messages, error } = await supabaseClient
            .from("order_chat_messages")
            .select("id,sender_role,sender_id,sender_name,body,created_at,attachment_path")
            .eq("chat_id", chat.id)
            .order("created_at", { ascending: true })
            .limit(500);
        if (error) {
            console.warn("CALI29 - Actualisation des messages :", error.message);
            return;
        }

        const {data:readState}=await supabaseClient.from("order_chats").select("admin_last_read_at,driver_last_read_at").eq("id",chat.id).maybeSingle();
        if(readState)Object.assign(chat,readState);
        const previousList = conteneur.querySelector(".cali-chat-messages");
        if(previousList && !document.hidden && previousList.getClientRects().length)
            void supabaseClient.rpc("mark_order_chat_read",{p_chat_id:chat.id});
        const wasNearBottom = !previousList || previousList.scrollHeight - previousList.scrollTop - previousList.clientHeight < 48;
        const liste = document.createElement("div");
        liste.className = "cali-chat-messages";
        const attachmentPaths = [...new Set((messages || []).map(message => message.attachment_path).filter(Boolean))];
        const signedResult = attachmentPaths.length
            ? await supabaseClient.storage.from("order-chat-attachments").createSignedUrls(attachmentPaths, 60 * 60)
            : { data: [], error: null };
        const signedUrls = new Map((signedResult.error ? [] : signedResult.data || []).map(file => [file.path, file.signedUrl]));

        for (const message of messages || []) {
            const carte = document.createElement("article");
            carte.className = "cali-chat-message";
            carte.dataset.chatMessageId = String(message.id);
            carte.classList.toggle("is-own", message.sender_role === "customer" && message.sender_id === user.id);
            const auteur = document.createElement("strong");
            auteur.textContent = message.sender_role === "system" ? "CALI29" : (message.sender_role === "customer" && message.sender_id === user.id ? "Vous" : (message.sender_name || "Équipe CALI29"));
            const texte = document.createElement("p"); texte.textContent = message.body;
            if (message.attachment_path && signedUrls.get(message.attachment_path)) {
                const link = document.createElement("a"); link.className = "cali-chat-image-link";
                link.href = signedUrls.get(message.attachment_path); link.target = "_blank"; link.rel = "noopener";
                const image = document.createElement("img"); image.className = "cali-chat-attachment";
                image.src = link.href; image.alt = "Photo envoyée dans la discussion"; image.loading = "lazy";
                link.appendChild(image); carte.appendChild(link);
            }
            const horodatage = document.createElement("small");
            horodatage.textContent = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" }).format(new Date(message.created_at));
            carte.append(auteur, texte, horodatage);
            if(message.sender_role === "customer" && message.sender_id === user.id && window.chatReceipt){
                const holder=document.createElement("span");
                holder.innerHTML=window.chatReceipt("cali",message.id);
                carte.append(holder.firstElementChild);
            }
            liste.appendChild(carte);
        }
        if (!messages?.length) {
            const vide = document.createElement("p"); vide.className = "cali-chat-note";
            vide.textContent = "La discussion est ouverte. Tu peux envoyer ton premier message."; liste.appendChild(vide);
        }
        if (previousList) {
            for (const node of liste.querySelectorAll(".chat-receipt")) {
                const old=previousList.querySelector('[data-chat-message-id="'+node.closest("[data-chat-message-id]").dataset.chatMessageId+'"] .chat-receipt');
                if(old){old.textContent=node.textContent;old.className=node.className;}
            }
            const currentIds = new Set([...previousList.querySelectorAll("[data-chat-message-id]")].map(node => node.dataset.chatMessageId));
            const nextIds = new Set((messages || []).map(message => String(message.id)));
            const removed = [...currentIds].some(id => !nextIds.has(id));
            const added = [...liste.querySelectorAll("[data-chat-message-id]")].filter(node => !currentIds.has(node.dataset.chatMessageId));
            if (removed) previousList.replaceChildren(...liste.childNodes);
            else if (added.length) {
                previousList.querySelector(".cali-chat-note")?.remove();
                added.forEach(node => previousList.appendChild(node));
            }
            if ((removed || added.length) && wasNearBottom) previousList.scrollTop = previousList.scrollHeight;
        } else {
            conteneur.appendChild(liste);
            if (wasNearBottom) liste.scrollTop = liste.scrollHeight;
        }
    }

    async function chargerDiscussionCommande(commande, user, conteneur) {
        if (!conteneur || !commande?.id) return;

        const { data: chat, error: chatError } = await supabaseClient
            .from("order_chats")
            .select("id,status,opened_at,closed_at,close_reason,admin_last_read_at,driver_last_read_at")
            .eq("order_id", commande.id)
            .maybeSingle();
        if (chat?.status) statutsDiscussionConnus.set(commande.id, chat.status);

        conteneur.replaceChildren();
        const titre = document.createElement("h4");
        titre.textContent = "Discussion avec l’équipe CALI29";
        conteneur.appendChild(titre);

        if (chatError) {
            const note = document.createElement("p");
            note.className = "cali-chat-note";
            note.textContent = "La discussion sera disponible après l’affectation de ta commande à un livreur.";
            conteneur.appendChild(note);
            console.warn("CALI29 - Lecture du chat :", chatError.message);
            return;
        }

        if (!discussionsSuivies.has(commande.id)) {
            discussionsSuivies.add(commande.id);
            supabaseClient.channel(`cali-order-chat-${commande.id}`)
                .on("postgres_changes", {
                    event: "*", schema: "public", table: "order_chats", filter: `order_id=eq.${commande.id}`
                }, payload => {
                    const nextStatus = payload.new?.status;
                    if (nextStatus && statutsDiscussionConnus.get(commande.id) === nextStatus) return;
                    if (nextStatus) statutsDiscussionConnus.set(commande.id, nextStatus);
                    void chargerDiscussionCommande(commande, user, conteneur);
                })
                .subscribe();
        }

        if (!chat) {
            const note = document.createElement("p");
            note.className = "cali-chat-note";
            note.textContent = "L’équipe peut te contacter ici avant la validation de ta commande.";
            conteneur.appendChild(note);
            return;
        }

        const etat = document.createElement("p");
        etat.className = "cali-chat-note";
        etat.textContent = chat.status === "open"
            ? "Discussion ouverte · échange avec l’équipe CALI29."
            : chat.close_reason === "delivered"
                ? "Discussion terminée car la commande a été livrée. L’historique et ses photos seront conservés 90 jours."
                : chat.close_reason === "rejected"
                    ? "Discussion terminée car la commande a été refusée. L’historique et ses photos seront conservés 90 jours."
                    : "Discussion terminée. L’historique et ses photos seront conservés 90 jours.";
        conteneur.appendChild(etat);

        await supabaseClient.rpc("mark_order_chat_read", { p_chat_id: chat.id });
        await actualiserMessagesDiscussion(chat, user, conteneur);

        clearInterval(conteneur._receiptTimer);
        conteneur._receiptTimer=setInterval(()=>{
            if(!conteneur.isConnected){clearInterval(conteneur._receiptTimer);return;}
            if(!document.hidden && conteneur.getClientRects().length){
                void actualiserMessagesDiscussion(chat,user,conteneur);
            }
        },30000);
        if (!discussionsMessagesSuivies.has(chat.id)) {
            discussionsMessagesSuivies.add(chat.id);
            supabaseClient.channel(`cali-order-chat-messages-${chat.id}`)
                .on("postgres_changes", {
                    event: "*", schema: "public", table: "order_chat_messages", filter: `chat_id=eq.${chat.id}`
                }, () => {
                    void actualiserMessagesDiscussion(chat, user, conteneur)
                        .then(() => supabaseClient.rpc("mark_order_chat_read", { p_chat_id: chat.id }));
                })
                .subscribe();
        }

        if (chat.status === "open" && ["pending", "confirmed", "preparing", "shipped", "not_delivered"].includes(commande.status)) {
            const formulaire = document.createElement("form");
            formulaire.className = "cali-chat-form";
            const saisie = document.createElement("textarea");
            saisie.name = "message";
            saisie.maxLength = 2000;
            saisie.rows = 2;
            saisie.placeholder = "Écris un message à l’équipe CALI29…";
            saisie.required = false;
            const photoLabel = document.createElement("label");
            photoLabel.className = "cali-chat-attachment-picker";
            photoLabel.append("Ajouter une photo");
            const photo = document.createElement("input");
            photo.type = "file";
            photo.name = "image";
            photo.accept = "image/jpeg,image/png,image/webp";
            photo.capture = "environment";
            photoLabel.appendChild(photo);
            const envoyer = document.createElement("button");
            envoyer.type = "submit";
            envoyer.className = "historique-recommander";
            envoyer.textContent = "Envoyer";
            formulaire.append(saisie, photoLabel, envoyer);
            formulaire.addEventListener("submit", async (event) => {
                event.preventDefault();
                const message = saisie.value.trim();
                const fichier = photo.files?.[0];
                if (!message && !fichier) return;
                envoyer.disabled = true;
                envoyer.textContent = "Envoi…";
                try {
                    if (fichier) {
                        const blob = await window.caliCompressChatImage(fichier);
                        const extension = blob.type === "image/webp" ? "webp" : blob.type === "image/png" ? "png" : "jpg";
                        const path = `${chat.id}/${crypto.randomUUID()}.${extension}`;
                        const upload = await supabaseClient.storage.from("order-chat-attachments").upload(path, blob, {
                            contentType: blob.type,
                            upsert: false
                        });
                        if (upload.error) throw upload.error;
                        const result = await supabaseClient.rpc("send_order_chat_attachment", {
                            p_chat_id: chat.id,
                            p_storage_path: path,
                            p_caption: message
                        });
                        if (result.error) {
                            await supabaseClient.storage.from("order-chat-attachments").remove([path]);
                            throw result.error;
                        }
                    } else {
                        const result = await supabaseClient.rpc("send_order_chat_message", {
                            p_chat_id: chat.id,
                            p_body: message
                        });
                        if (result.error) throw result.error;
                    }
                    saisie.value = "";
                    photo.value = "";
                    await actualiserMessagesDiscussion(chat, user, conteneur);
                    saisie.focus({ preventScroll: true });
                } catch (error) {
                    envoyer.disabled = false;
                    window.caliToast?.(error.message || "Le message ou la photo n’a pas pu être envoyé.", "error");
                } finally {
                    envoyer.disabled = false;
                    envoyer.textContent = "Envoyer";
                }
            });
            conteneur.appendChild(formulaire);
        }
    }

    async function chargerHistorique(user) {
        if (historyLoading) return;
        historyLoading = true;
        const historique = preparerHistorique();
        const liste = historique.querySelector("#historique-liste");

        const previous = window.cali29AccountChatContext;
        const hasHistory = previous?.user?.id === user.id && Array.isArray(previous.commandes);
        if (!hasHistory) liste.innerHTML = '<p class="historique-chargement">Chargement de vos commandes...</p>';
        try {

        const { data, error } = await supabaseClient
            .from("orders")
            .select(`
                id,
                order_number,
                status,
                subtotal,
                delivery_fee,
                discount,
                total,
                created_at,
                order_items (
                    product_id,
                    product_name,
                    product_description,
                    quantity,
                    unit_price,
                    total_price
                )
            `)
            .eq("customer_id", user.id)
            .gte("created_at", new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString())
            .order("created_at", { ascending: false })

        if (error) {
            throw error;
        }

        const commandes = data || [];
        window.cali29AccountChatContext = { user, commandes };
        window.cali29OpenCustomerChat = async (orderId, host) => {
            const order = window.cali29AccountChatContext?.commandes?.find(item => String(item.id) === String(orderId));
            if (!order) return;
            await chargerDiscussionCommande(order, window.cali29AccountChatContext.user, host);
            const { data: chat } = await supabaseClient.from("order_chats").select("id").eq("order_id", orderId).maybeSingle();
            if (chat?.id) await supabaseClient.rpc("mark_order_chat_read", { p_chat_id: chat.id });
        };
        afficherCommandes(commandes);
        const listeCommandes = historique.querySelector("#historique-liste");
        const chargerDiscussions = liste => Promise.all(liste.map(commande => {
            const conteneur = listeCommandes.querySelector(
                `.cali-order-chat[data-order-id="${CSS.escape(commande.id)}"]`
            );
            return chargerDiscussionCommande(commande, user, conteneur);
        }));

        await chargerDiscussions(commandes.slice(0, 5));
        const detailsHistorique = listeCommandes.querySelector("#historique-commandes-30-jours");
        detailsHistorique?.addEventListener("toggle", () => {
            if (!detailsHistorique.open || detailsHistorique.dataset.chatsLoaded === "true") return;
            detailsHistorique.dataset.chatsLoaded = "true";
            void chargerDiscussions(commandes.slice(5));
        });
        if (detailsHistorique?.open) {
            detailsHistorique.dataset.chatsLoaded = "true";
            await chargerDiscussions(commandes.slice(5));
        }
        window.dispatchEvent(new CustomEvent("cali29:orders-loaded", { detail: { user, commandes } }));
        if (historyRealtimeUserId !== user.id) {
            if (historyRealtimeChannel) void supabaseClient.removeChannel(historyRealtimeChannel);
            historyRealtimeUserId = user.id;
            historyRealtimeChannel = supabaseClient.channel(`cali-customer-orders-${user.id}`)
                .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `customer_id=eq.${user.id}` }, () => {
                    clearTimeout(historyRefreshTimer);
                    historyRefreshTimer = setTimeout(() => { void chargerHistorique(user); }, 250);
                })
                .subscribe((state) => {
                    if (["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(state)) console.warn("Realtime CALI29 interrompu; le rafraîchissement périodique prendra le relais.");
                });
        }
        } catch (error) {
            if (!hasHistory) {
                liste.innerHTML = '<p class="historique-erreur">Connexion interrompue. Tes commandes seront actualisées dès que possible.</p>';
            }
            // Conserver les données affichées et laisser le prochain cycle réessayer.
            if (navigator.onLine && connectedView && !connectedView.hidden) {
                clearTimeout(historyRefreshTimer);
                historyRefreshTimer = setTimeout(() => {
                    if (connectedView && !connectedView.hidden) void chargerHistorique(user);
                }, 15000);
            }
        } finally {
            historyLoading = false;
        }
    }

    /* ==========================================
       ACTUALISATION DU COMPTE
    ========================================== */

    async function actualiserEtatCompte() {
        const { data, error } = await supabaseClient.auth.getSession();

        if (error) {
            console.error("CALI29 Auth - session :", error.message);
        }

        const user = data?.session?.user;

        if (!user) {
            window.cali29AccountChatContext = null;
            if (historyRealtimeChannel) void supabaseClient.removeChannel(historyRealtimeChannel);
            historyRealtimeChannel = null;
            historyRealtimeUserId = null;
            clearTimeout(historyRefreshTimer);
            profilActuel = null;

            if (labelCompte) {
                labelCompte.textContent = "Mon compte";
            }

            authViews.hidden = false;
            connectedView.hidden = true;
            changerVue("connexion");
            return;
        }

        const profil = await chargerProfil(user);

        if(!profil)return;
        afficherProfil(profil, user);
        if(profil.delivery_address&&profil.postal_code){
            const check=await supabaseClient.rpc('cali_checkout_access',{p_street:profil.delivery_address,p_zip:profil.postal_code});
            if(check.data===false)window.caliToast?.('Les livraisons à votre adresse enregistrée sont suspendues pour non-respect des règles du service.','error');
        }
        await chargerHistorique(user);
    }

    window.addEventListener("online", () => {
        const user = window.cali29AccountChatContext?.user;
        if (user && connectedView && !connectedView.hidden) void chargerHistorique(user);
        else if (connectedView && !connectedView.hidden) void actualiserEtatCompte();
    });

    window.setInterval(async () => {
        if (document.visibilityState !== "visible" || !connectedView || connectedView.hidden || historyLoading) return;
        const chatInUse = document.activeElement?.closest?.(".cali-chat-form") || [...document.querySelectorAll(".cali-chat-form")].some(form => form.elements.message?.value || form.elements.image?.files?.length);
        // L’historique est reconstruit de bout en bout par chargerHistorique.
        // Ne pas le relancer tant qu’un fil est affiché, même s’il est clôturé
        // et ne contient donc plus de formulaire de saisie.
        const chatThreadVisible = [...document.querySelectorAll(".cali-chat-messages")].some(thread => {
            const panel = thread.closest(".cali-order-chat, .dashboard-discussion-view");
            return panel && !panel.hidden && panel.getClientRects().length > 0;
        });
        if (chatInUse || chatThreadVisible) return;
        // Le contexte du compte connecté évite un appel /auth/v1/user à chaque cycle.
        // Les lectures restent protégées par les règles Supabase.
        const user = window.cali29AccountChatContext?.user;
        if (!user || user.id !== historyRealtimeUserId || !navigator.onLine) return;
        try { await chargerHistorique(user); } catch (_) {}

    }, 30000);

    /* ==========================================
       APPELS EDGE FUNCTIONS
    ========================================== */

    async function appelerFonction(nom, donnees) {
        const { data, error } = await supabaseClient.functions.invoke(nom, {
            body: donnees
        });

        if (error) {
            let detail =
                error.message || "Erreur de communication avec le serveur.";

            if (error.context && typeof error.context.json === "function") {
                try {
                    const body = await error.context.json();
                    if (body?.error) detail = body.error;
                } catch (_) {}
            }

            throw new Error(detail);
        }

        if (!data?.success) {
            throw new Error(data?.error || "L'opération n'a pas abouti.");
        }

        return data;
    }

    /* ==========================================
       CONNEXION
    ========================================== */

    async function connecter(pseudo, password) {
        const resultat = await appelerFonction(
            CONNEXION_FUNCTION,
            { pseudo, password }
        );

        const { access_token, refresh_token } = resultat.session || {};

        if (!access_token || !refresh_token) {
            throw new Error("La session reçue est incomplète.");
        }

        // Check the issued token before storing it or displaying customer data.
        const check=await fetch(SUPABASE_URL+'/rest/v1/rpc/cali_access_guard',{
            method:'POST',headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer '+access_token,'Content-Type':'application/json'},body:'{}'
        });
        if(!check.ok){
            const problem=await check.json().catch(()=>({}));
            if(problem.message==='cali_account_disabled')throw new Error(suspension);
            throw new Error('Vérification du compte indisponible. Réessayez dans un instant.');
        }
        const { error } = await supabaseClient.auth.setSession({
            access_token,
            refresh_token
        });

        if (error) throw error;

        await actualiserEtatCompte();
    }

    /* ==========================================
       OUVERTURE DU COMPTE
       Ouverture immédiate, actualisation ensuite
    ========================================== */

    openDesktop?.addEventListener("click", () => {
        ouvrirModal();
        actualiserEtatCompte();
    });

    openMobile?.addEventListener("click", () => {
        const menu = $("#menu-mobile");

        if (menu) menu.hidden = true;

        $("#menu-burger")?.setAttribute("aria-expanded", "false");

        ouvrirModal();
        actualiserEtatCompte();
    });

    modal.querySelectorAll("[data-fermer-compte]").forEach((element) => {
        element.addEventListener("click", fermerModal);
    });

    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !modal.hidden) {
            fermerModal();
        }
    });

    /* ==========================================
       ONGLETS CONNEXION / INSCRIPTION
    ========================================== */

    document.querySelectorAll(".compte-onglet").forEach((button) => {
        button.addEventListener("click", () => {
            changerVue(button.dataset.vue);
        });
    });

    /* ==========================================
       FORMULAIRE CONNEXION
    ========================================== */

    formLogin.addEventListener("submit", async (event) => {
        event.preventDefault();

        afficherMessage("");
        verrouillerFormulaire(formLogin, true, "Connexion...");

        try {
            await connecter(
                $("#connexion-pseudo").value.trim(),
                $("#connexion-motdepasse").value
            );

            afficherMessage("Connexion réussie.", true);
            formLogin.reset();

        } catch (error) {
            afficherMessage(error.message || "Connexion impossible.");

        } finally {
            verrouillerFormulaire(formLogin, false, "Se connecter");
        }
    });

    /* ==========================================
       FORMULAIRE INSCRIPTION
    ========================================== */

    formSignup.addEventListener("submit", async (event) => {
        event.preventDefault();

        afficherMessage("");

        const pseudo = $("#inscription-pseudo").value.trim();
        const password = $("#inscription-motdepasse").value;
        const confirmation = $("#inscription-confirmation").value;

        if (password !== confirmation) {
            afficherMessage("Les deux mots de passe ne correspondent pas.");
            return;
        }

        verrouillerFormulaire(formSignup, true, "Création...");

        try {
            await appelerFonction(INSCRIPTION_FUNCTION, {
                pseudo,
                password
            });

            await connecter(pseudo, password);

            afficherMessage("Compte créé et connexion réussie.", true);
            formSignup.reset();

        } catch (error) {
            afficherMessage(error.message || "Création du compte impossible.");

        } finally {
            verrouillerFormulaire(formSignup, false, "Créer mon compte");
        }
    });

    /* ==========================================
       FORMULAIRE ADRESSE
    ========================================== */

    if (formAdresse) {
        formAdresse.addEventListener("submit", enregistrerAdresse);
    }

    $("#modifier-adresse")?.addEventListener("click", () => {
        if (!formAdresse) return;

        formAdresse.hidden = false;

        const adresseEnregistree = $("#adresse-enregistree");

        if (adresseEnregistree) {
            adresseEnregistree.hidden = true;
        }

        const boutonAnnuler = $("#annuler-adresse");

        if (boutonAnnuler) {
            boutonAnnuler.hidden = false;
        }

        const boutonEnregistrer = $("#enregistrer-adresse");

        if (boutonEnregistrer) {
            boutonEnregistrer.textContent = "Enregistrer les modifications";
        }

        $("#adresse-rue")?.focus();
    });

    $("#annuler-adresse")?.addEventListener("click", () => {
        afficherAdresse(profilActuel);
        afficherMessage("");
    });

    /* ==========================================
       DÉCONNEXION
    ========================================== */

    $("#bouton-deconnexion")?.addEventListener("click", async () => {
        const bouton = $("#bouton-deconnexion");

        bouton.disabled = true;

        await window.tourneoPush?.disable().catch(()=>{});
        const { error } = await supabaseClient.auth.signOut({scope:'local'});

        bouton.disabled = false;

        if (error) {
            afficherMessage("Déconnexion impossible : " + error.message);
            return;
        }

        afficherMessage("Vous êtes déconnecté.", true);
        await actualiserEtatCompte();
    });

    /* ==========================================
       ÉCOUTE DE LA SESSION
    ========================================== */

    supabaseClient.auth.onAuthStateChange((_event, session) => {
        if (!session) {
            profilActuel = null;

            if (labelCompte) {
                labelCompte.textContent = "Mon compte";
            }

            authViews.hidden = false;
            connectedView.hidden = true;
        }
    });

    /* ==========================================
       INITIALISATION
    ========================================== */

    actualiserEtatCompte();

})();
