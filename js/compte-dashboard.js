
/* ==========================================
   CALI29 — DASHBOARD ESPACE CLIENT
   Interface visuelle uniquement
   Les données réelles restent dans Supabase
========================================== */

(() => {
    "use strict";

    const $ = (selector, parent = document) =>
        parent.querySelector(selector);

    const ADMIN_SHOP_ID = "5a2d6373-8f06-4fb9-ac90-a87d237a8cbc";

    function initialiserDashboard() {
        const modal = $("#compte-modal");
        const fenetre = $(".compte-fenetre", modal);
        const espace = $("#compte-connecte", modal);

        if (!modal || !fenetre || !espace) return;

        if ($("#dashboard-client", espace)) return;

        const bienvenue = $(".compte-bienvenue", espace);
        const adresse = $(".adresse-client", espace);
        const deconnexion = $("#bouton-deconnexion", espace);

        if (!bienvenue || !adresse || !deconnexion) return;

        const historique = $("#historique-commandes", espace);

        const dashboard = document.createElement("div");
        dashboard.id = "dashboard-client";
        dashboard.className = "dashboard-client";

        dashboard.innerHTML = `
            <aside class="dashboard-sidebar">
                <div class="dashboard-brand">
                    <span class="dashboard-brand-point"></span>
                    CALI29
                </div>

                <div class="dashboard-menu-label">ESPACE CLIENT</div>

                <nav class="dashboard-navigation">
                    <button class="dashboard-nav active" data-section="accueil">
                        <span>▦</span>
                        Tableau de bord
                    </button>

                    <button class="dashboard-nav" data-section="commandes">
                        <span>▤</span>
                        Mes commandes
                    </button>

                    <button class="dashboard-nav" data-section="discussions">
                        <span>◉</span>
                        Discussions
                    </button>

                    <button class="dashboard-nav" data-section="adresse">
                        <span>⌖</span>
                        Mon adresse
                    </button>

                    <button class="dashboard-nav" data-section="profil">
                        <span>♙</span>
                        Mon profil
                    </button>
                </nav>

                <div class="dashboard-sidebar-bottom">
                    <div class="dashboard-sidebar-status">
                        <span></span>
                        Compte actif
                    </div>

                    <button type="button" class="dashboard-sidebar-logout">
                        Déconnexion
                    </button>
                </div>
            </aside>

            <main class="dashboard-main">
                <header class="dashboard-topbar">
                    <div>
                        <span class="dashboard-breadcrumb">CALI29 / CLIENT</span>
                        <h2>Tableau de bord</h2>
                    </div>

                    <div class="dashboard-top-actions">
                        <span class="dashboard-online">
                            <i></i> En ligne
                        </span>
                        <div class="dashboard-user-avatar">C</div>
                    </div>
                </header>

                <section class="dashboard-content">
                    <div class="dashboard-welcome-slot"></div>

                    <div class="dashboard-section-title">
                        <div>
                            <span class="dashboard-eyebrow">VOTRE ACTIVITÉ</span>
                            <h3>Vue d'ensemble</h3>
                        </div>
                        <span class="dashboard-demo-label">APERÇU VISUEL</span>
                    </div>

                    <div class="dashboard-stats">
                        <article class="dashboard-stat">
                            <div class="dashboard-stat-top">
                                <span>Commandes</span>
                                <span class="dashboard-stat-icon">▤</span>
                            </div>
                            <strong data-stat="orders">--</strong>
                            <small>Vos commandes réelles</small>
                        </article>

                        <article class="dashboard-stat">
                            <div class="dashboard-stat-top">
                                <span>En cours</span>
                                <span class="dashboard-stat-icon">◷</span>
                            </div>
                            <strong data-stat="pending">--</strong>
                            <small>Commandes à traiter</small>
                        </article>

                        <article class="dashboard-stat">
                            <div class="dashboard-stat-top">
                                <span>Dernière commande</span>
                                <span class="dashboard-stat-icon">⌁</span>
                            </div>
                            <strong data-stat="last">--</strong>
                            <small>Date de votre dernière commande</small>
                        </article>

                        <article class="dashboard-stat dashboard-stat-highlight">
                            <div class="dashboard-stat-top">
                                <span>Statut du compte</span>
                                <span class="dashboard-stat-icon">✦</span>
                            </div>
                            <strong>ACTIF</strong>
                            <small>Votre espace est opérationnel</small>
                        </article>
                    </div>

                    <div class="dashboard-grid">
                        <section class="dashboard-panel dashboard-activity">
                            <div class="dashboard-panel-heading">
                                <div>
                                    <span class="dashboard-eyebrow">SUIVI</span>
                                    <h3>Activité récente</h3>
                                </div>
                                <span class="dashboard-panel-symbol">⌁</span>
                            </div>

                            <div class="dashboard-activity-list">
                                <div class="dashboard-activity-item">
                                    <span class="dashboard-activity-dot purple"></span>
                                    <div>
                                        <strong>Espace client créé</strong>
                                        <small>Votre compte CALI29 est prêt</small>
                                    </div>
                                    <span class="dashboard-activity-tag">Compte</span>
                                </div>

                                <div class="dashboard-activity-item">
                                    <span class="dashboard-activity-dot blue"></span>
                                    <div>
                                        <strong>Adresse de livraison</strong>
                                        <small>Enregistrez votre adresse habituelle</small>
                                    </div>
                                    <span class="dashboard-activity-tag">Profil</span>
                                </div>

                                <div class="dashboard-activity-item">
                                    <span class="dashboard-activity-dot green"></span>
                                    <div>
                                        <strong>Historique des commandes</strong>
                                        <small>Retrouvez vos achats dans cet espace</small>
                                    </div>
                                    <span class="dashboard-activity-tag">Suivi</span>
                                </div>
                            </div>

                            <div class="dashboard-progress">
                                <div>
                                    <span>Profil client</span>
                                    <strong id="dashboard-profile-progress">À compléter</strong>
                                </div>
                                <div class="dashboard-progress-track">
                                    <span id="dashboard-progress-bar"></span>
                                </div>
                                <small>Ajoutez une adresse pour faciliter vos prochaines commandes.</small>
                            </div>
                        </section>

                        <section class="dashboard-panel dashboard-quick">
                            <div class="dashboard-panel-heading">
                                <div>
                                    <span class="dashboard-eyebrow">RACCOURCIS</span>
                                    <h3>Accès rapide</h3>
                                </div>
                            </div>

                            <button type="button" data-section="commandes">
                                <span class="dashboard-quick-icon">▤</span>
                                <span>
                                    <strong>Mes commandes</strong>
                                    <small>Consulter mon historique</small>
                                </span>
                                <b>›</b>
                            </button>

                            <button type="button" data-section="adresse">
                                <span class="dashboard-quick-icon">⌖</span>
                                <span>
                                    <strong>Mon adresse</strong>
                                    <small>Modifier mes coordonnées</small>
                                </span>
                                <b>›</b>
                            </button>

                            <a href="index.html#categories">
                                <span class="dashboard-quick-icon">✦</span>
                                <span>
                                    <strong>La boutique</strong>
                                    <small>Découvrir les produits</small>
                                </span>
                                <b>›</b>
                            </a>

                            <div class="dashboard-quick-note">
                                <span>INFORMATION</span>
                                <p>Vos commandes et vos informations personnelles sont accessibles depuis votre espace client.</p>
                            </div>
                        </section>
                    </div>

                    <section class="dashboard-real-orders">
                        <div class="dashboard-section-title">
                            <div>
                                <span class="dashboard-eyebrow">HISTORIQUE</span>
                                <h3>Mes dernières commandes</h3>
                            </div>
                            <button type="button" data-section="commandes">
                                Tout afficher →
                            </button>
                        </div>
                        <div class="dashboard-orders-slot"></div>
                    </section>

                    <section class="dashboard-real-discussions">
                        <div class="dashboard-section-title">
                            <div><span class="dashboard-eyebrow">MESSAGERIE</span><h3>Mes discussions</h3></div>
                        </div>
                        <div class="dashboard-discussions-list"><p class="dashboard-discussions-empty">Chargement de vos discussions…</p></div>
                        <div class="dashboard-discussion-view" hidden></div>
                    </section>

                    <section class="dashboard-real-address">
                        <div class="dashboard-section-title">
                            <div>
                                <span class="dashboard-eyebrow">LIVRAISON</span>
                                <h3>Mon adresse habituelle</h3>
                            </div>
                        </div>
                        <div class="dashboard-address-slot"></div>
                    </section>

                    <footer class="dashboard-footer">
                        CALI29 CLIENT SPACE <span>•</span> Votre espace personnel
                    </footer>
                </section>
            </main>
        </div>
        `;

        espace.appendChild(dashboard);
        espace.classList.add("has-dashboard");

        const navigationCompte = $(".dashboard-navigation", dashboard);
        let verificationAdmin = 0;

        async function actualiserAccesAdministration(userId) {
            if (!navigationCompte) return;

            const generation = ++verificationAdmin;
            const lienExistant = $("[data-account-admin-link]", navigationCompte);

            if (!userId) {
                lienExistant?.remove();
                return;
            }

            if (typeof supabaseClient === "undefined") return;

            try {
                const [roleBoutique, adminPlateforme] = await Promise.all([
                    supabaseClient.rpc("has_shop_role", {
                        p_shop_id: ADMIN_SHOP_ID,
                        p_roles: ["owner", "admin", "manager"]
                    }),
                    supabaseClient.rpc("is_platform_admin")
                ]);

                if (generation !== verificationAdmin) return;

                const autorise =
                    (!roleBoutique.error && roleBoutique.data === true) ||
                    (!adminPlateforme.error && adminPlateforme.data === true);

                if (!autorise) {
                    lienExistant?.remove();
                    return;
                }

                if (lienExistant) return;

                const lien = document.createElement("a");
                lien.className = "dashboard-nav";
                lien.href = "admin/#dashboard";
                lien.dataset.accountAdminLink = "true";
                lien.setAttribute("aria-label", "Ouvrir l’administration CALI29");

                const icone = document.createElement("span");
                icone.setAttribute("aria-hidden", "true");
                icone.textContent = "⚙";
                lien.append(icone, document.createTextNode("Administration"));
                navigationCompte.appendChild(lien);
            } catch (error) {
                console.warn("CALI29 : vérification du lien administration impossible.", error);
                if (generation === verificationAdmin) lienExistant?.remove();
            }
        }

        if (typeof supabaseClient !== "undefined") {
            supabaseClient.auth.onAuthStateChange((_event, session) => {
                const userId = session?.user?.id || null;
                window.setTimeout(() => {
                    void actualiserAccesAdministration(userId);
                }, 0);
            });

            supabaseClient.auth.getSession().then(({ data, error }) => {
                if (error) throw error;
                return actualiserAccesAdministration(data?.session?.user?.id || null);
            }).catch((error) => {
                console.warn("CALI29 : session admin non vérifiée.", error);
            });
        }

        const welcomeSlot = $(".dashboard-welcome-slot", dashboard);
        const ordersSlot = $(".dashboard-orders-slot", dashboard);
        const addressSlot = $(".dashboard-address-slot", dashboard);
        const discussionsSlot = $(".dashboard-discussions-list", dashboard);
        const discussionView = $(".dashboard-discussion-view", dashboard);

        // L'historique est souvent créé après le rendu du dashboard, au retour
        // de la session Supabase. On le replace dès qu'il apparaît.
        const historiqueObserver = new MutationObserver(() => {
            const historiqueCharge = $("#historique-commandes", espace);
            if (historiqueCharge && !ordersSlot.contains(historiqueCharge)) {
                ordersSlot.appendChild(historiqueCharge);
            }
        });
        historiqueObserver.observe(espace, { childList: true });

        welcomeSlot.appendChild(bienvenue);
        addressSlot.appendChild(adresse);

        if (historique) {
            ordersSlot.appendChild(historique);
        }

        const logoutSlot = $(".dashboard-sidebar-logout", dashboard);

        logoutSlot.addEventListener("click", () => {
            deconnexion.click();
        });

        function afficherSection(section) {
            const sections = {
                accueil: $(".dashboard-content", dashboard),
                commandes: $(".dashboard-real-orders", dashboard),
                discussions: $(".dashboard-real-discussions", dashboard),
                adresse: $(".dashboard-real-address", dashboard),
                profil: $(".dashboard-welcome-slot", dashboard)
            };

            Object.entries(sections).forEach(([nom, element]) => {
                if (element) {
                    element.classList.toggle(
                        "dashboard-section-focused",
                        nom === section
                    );
                }
            });

            dashboard.querySelectorAll("[data-section]").forEach((button) => {
                button.classList.toggle(
                    "active",
                    button.dataset.section === section
                );
            });

            const titres = {
                accueil: "Tableau de bord",
                commandes: "Mes commandes",
                discussions: "Discussions",
                adresse: "Mon adresse",
                profil: "Mon profil"
            };

            const titre = $("h2", dashboard);
            if (titre) titre.textContent = titres[section] || titres.accueil;

            if (section === "commandes") {
                $(".dashboard-real-orders", dashboard)?.scrollIntoView({
                    behavior: "smooth",
                    block: "start"
                });
            }

            if (section === "discussions") {
                $(".dashboard-real-discussions", dashboard)?.scrollIntoView({ behavior: "smooth", block: "start" });
            }

            if (section === "adresse") {
                $(".dashboard-real-address", dashboard)?.scrollIntoView({
                    behavior: "smooth",
                    block: "start"
                });
            }

            if (section === "profil") {
                welcomeSlot.scrollIntoView({
                    behavior: "smooth",
                    block: "start"
                });
            }

            if (section === "accueil") {
                $(".dashboard-content", dashboard).scrollTo({
                    top: 0,
                    behavior: "smooth"
                });
            }
        }

        dashboard.querySelectorAll("[data-section]").forEach((button) => {
            button.addEventListener("click", () => {
                afficherSection(button.dataset.section);
            });
        });

        async function chargerDiscussionsCompte(context) {
            if (!discussionsSlot || !context?.user || typeof supabaseClient === "undefined") return;
            const { data: chats, error } = await supabaseClient.from("order_chats")
                .select("id,order_id,status,close_reason,customer_last_read_at,opened_at,closed_at,orders(order_number,status)")
                .order("updated_at", { ascending: false }).limit(300);
            discussionsSlot.replaceChildren();
            if (error) {
                const note=document.createElement("p"); note.className="dashboard-discussions-empty"; note.textContent="Impossible de charger les discussions pour le moment."; discussionsSlot.appendChild(note); return;
            }
            if (!chats?.length) {
                const note=document.createElement("p"); note.className="dashboard-discussions-empty"; note.textContent="Aucune discussion pour le moment. Une discussion privée apparaîtra après validation d’une commande."; discussionsSlot.appendChild(note); return;
            }
            const messagesResult = await supabaseClient.from("order_chat_messages").select("chat_id,sender_role,created_at").in("chat_id", chats.map(chat=>chat.id));
            const messages = messagesResult.data || [];
            chats.forEach(chat => {
                const unread=messages.filter(message=>message.chat_id===chat.id && message.sender_role!=="customer" && (!chat.customer_last_read_at || message.created_at>chat.customer_last_read_at)).length;
                const card=document.createElement("article"); card.className="dashboard-discussion-card";
                const meta=document.createElement("div");
                const ref=document.createElement("strong"); ref.textContent=chat.orders?.order_number || "Commande CALI29";
                const state=document.createElement("small"); state.textContent=`${chat.status==="open"?"Discussion active":"Historique en lecture seule"} · ${chat.orders?.status || "Commande"}`;
                meta.append(ref,state);
                const button=document.createElement("button"); button.type="button"; button.className="historique-recommander"; button.textContent=chat.status==="open"?"Ouvrir la discussion":"Consulter";
                if(unread){const count=document.createElement("span");count.className="dashboard-discussion-unread";count.textContent=`${unread} nouveau${unread>1?"x":""}`;meta.appendChild(count);}
                button.addEventListener("click",async()=>{
                    discussionView.hidden=false; discussionView.replaceChildren();
                    if(typeof window.cali29OpenCustomerChat!=="function"){discussionView.textContent="Recharge la page pour ouvrir la messagerie.";return;}
                    await window.cali29OpenCustomerChat(chat.order_id,discussionView);
                    discussionView.scrollIntoView({behavior:"smooth",block:"nearest"});
                });
                card.append(meta,button); discussionsSlot.appendChild(card);
            });
        }

        window.addEventListener("cali29:orders-loaded", event => { void chargerDiscussionsCompte(event.detail); });
        if (window.cali29AccountChatContext) void chargerDiscussionsCompte(window.cali29AccountChatContext);

        function actualiserIndicateurs() {
            // L'observateur porte sur `espace`, qui contient aussi le dashboard.
            // Ne réécrire que les valeurs différentes évite de générer en boucle
            // de nouvelles mutations à chaque passage de l'observateur.
            const definirTexteSiDifferent = (element, valeur) => {
                if (element && element.textContent !== String(valeur)) {
                    element.textContent = valeur;
                }
            };

            const cartes = $$(".historique-carte", dashboard);
            const compteur = $$(".historique-carte", dashboard).length;

            const ordersStat = $('[data-stat="orders"]', dashboard);
            const pendingStat = $('[data-stat="pending"]', dashboard);
            const lastStat = $('[data-stat="last"]', dashboard);

            definirTexteSiDifferent(ordersStat, compteur);

            if (pendingStat) {
                const enCours = cartes.filter((carte) => {
                    const statut = $(".historique-statut", carte);
                    return statut &&
                        !["Terminée", "Annulée"].includes(statut.textContent.trim());
                }).length;

                definirTexteSiDifferent(pendingStat, enCours);
            }

            if (lastStat) {
                const date = $(".historique-resume-informations span", cartes[0]);

                definirTexteSiDifferent(lastStat, date
                    ? date.textContent.trim()
                    : "Aucune");
            }

            const rue = $("#adresse-rue-affichee", dashboard)?.textContent.trim();
            const ville = $("#adresse-ville-affichee", dashboard)?.textContent.trim();
            const complete = Boolean(rue && ville);

            const progress = $("#dashboard-profile-progress", dashboard);
            const bar = $("#dashboard-progress-bar", dashboard);

            definirTexteSiDifferent(progress, complete ? "Complet" : "À compléter");
            const largeur = complete ? "100%" : "45%";
            if (bar && bar.style.width !== largeur) bar.style.width = largeur;

            const avatar = $(".dashboard-user-avatar", dashboard);
            const pseudo = $("#compte-pseudo-connecte", dashboard)?.textContent.trim();

            if (avatar && pseudo) {
                definirTexteSiDifferent(avatar, pseudo.charAt(0).toUpperCase());
            }
        }

        const observer = new MutationObserver(actualiserIndicateurs);
        observer.observe(espace, {
            childList: true,
            subtree: true,
            characterData: true
        });

        actualiserIndicateurs();

        const interval = window.setInterval(() => {
            if (!document.body.contains(dashboard)) {
                observer.disconnect();
                window.clearInterval(interval);
                return;
            }

            actualiserIndicateurs();
        }, 1200);
    }

    function $$(selector, parent = document) {
        return Array.from(parent.querySelectorAll(selector));
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initialiserDashboard);
    } else {
        initialiserDashboard();
    }

})();
