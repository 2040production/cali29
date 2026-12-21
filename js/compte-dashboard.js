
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
        const informationsCompte = $(".compte-informations", espace);
        const deconnexion = $("#bouton-deconnexion", espace);

        if (!bienvenue || !deconnexion) return;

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

                <nav class="dashboard-navigation" aria-label="Navigation de l’espace client">
                    <button type="button" class="dashboard-nav active" data-section="accueil" aria-current="page">
                        <svg class="dashboard-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>
                        <span class="dashboard-nav-label">Accueil</span>
                    </button>
                    <button type="button" class="dashboard-nav" data-section="commandes">
                        <svg class="dashboard-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3.5h6M9 9h6M9 13h6M9 17h4"/></svg>
                        <span class="dashboard-nav-label">Commandes</span>
                        <span class="dashboard-message-badge" data-customer-order-badge hidden aria-label="Mises à jour des commandes">0</span>
                    </button>
                    <button type="button" class="dashboard-nav" data-section="discussions">
                        <svg class="dashboard-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/></svg>
                        <span class="dashboard-nav-label">Discussions</span>
                        <span class="dashboard-message-badge" data-customer-message-badge hidden aria-label="Messages non lus">0</span>
                    </button>
                    <button type="button" class="dashboard-nav" data-section="fidelite">
                        <svg class="dashboard-nav-icon dashboard-loyalty-nav-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12 2.8 2.76 5.59 6.17.9-4.46 4.35 1.05 6.14L12 16.88l-5.52 2.9 1.05-6.14L3.07 9.3l6.17-.9L12 2.8Z"/></svg>
                        <span class="dashboard-nav-label">Fidélité</span>
                    </button>
                    <button type="button" class="dashboard-nav" data-section="profil">
                        <svg class="dashboard-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M5 21a7 7 0 0 1 14 0"/></svg>
                        <span class="dashboard-nav-label">Mon compte</span>
                    </button>
                    <button type="button" class="dashboard-nav" data-section="snake">
                        <svg class="dashboard-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 8h10a5 5 0 0 1 5 5v3a3 3 0 0 1-5 2l-3-3h-4l-3 3a3 3 0 0 1-5-2v-3a5 5 0 0 1 5-5Z"/><path d="M7 10v5m-2.5-2.5h5m5-1h1m2 3h1"/></svg>
                        <span class="dashboard-nav-label">Neon Snake</span>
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

                <section class="dashboard-content" data-dashboard-view="accueil">
                    <div class="dashboard-section-title">
                        <div>
                            <span class="dashboard-eyebrow">VOTRE ACTIVITÉ</span>
                            <h3>Vue d'ensemble</h3>
                        </div>
                        <span class="dashboard-demo-label">SYNTHÈSE</span>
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

                            <button type="button" data-section="profil">
                                <span class="dashboard-quick-icon">⌖</span>
                                <span>
                                    <strong>Mon compte</strong>
                                    <small>Adresse et informations personnelles</small>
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

                            <button type="button" data-cali-install>
                                <span class="dashboard-quick-icon" aria-hidden="true">↓</span>
                                <span><strong>Installer CALI29</strong><small>Ajouter l’application à cet appareil</small></span>
                                <b aria-hidden="true">›</b>
                            </button>

                        </section>
                    </div>
                    <div class="dashboard-home-logout">
                        <button type="button" class="dashboard-sidebar-logout" data-home-logout>
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 17l5-5-5-5M15 12H3M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"/></svg>
                            Déconnexion
                        </button>
                    </div>
                </section>

                    <section class="dashboard-real-orders" data-dashboard-view="commandes" hidden>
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

                    <section class="dashboard-real-discussions" data-dashboard-view="discussions" hidden>
                        <div class="dashboard-section-title">
                            <div><span class="dashboard-eyebrow">MESSAGERIE</span><h3>Mes discussions</h3></div>
                        </div>
                        <button type="button" class="dashboard-contact-driver" data-contact-driver>Contacter le livreur</button>
                        <div class="dashboard-discussions-list"><p class="dashboard-discussions-empty">Chargement de vos discussions…</p></div>
                        <div class="dashboard-discussion-view" hidden></div>
                    </section>

                    <section class="dashboard-loyalty" data-dashboard-view="fidelite" hidden>
                        <div class="dashboard-section-title">
                            <div><span class="dashboard-eyebrow">VOTRE COMPTE</span><h3>Ma fidélité</h3></div>
                        </div>
                        <article class="dashboard-loyalty-card" aria-live="polite">
                            <div class="loyalty-pass" role="img" aria-label="CALI29 fidélité, 10 € de remise après 10 commandes"></div>
                            <strong class="dashboard-loyalty-count" data-loyalty-count>Chargement…</strong>
                            <div class="dashboard-loyalty-progress-track" role="progressbar" aria-label="Progression vers la prochaine récompense" aria-valuemin="0" aria-valuemax="10" aria-valuenow="0"><span data-loyalty-progress-bar></span></div>
                            <small class="dashboard-loyalty-hint" data-loyalty-hint>Les commandes livrées sont prises en compte.</small>
                        </article>
                        <aside class="dashboard-loyalty-rules">
                            <details><summary>Comment ça marche ?</summary>
                                <p>Chaque carte de 10 commandes donne droit à 10 € ou 20 € de remise selon le montant cumulé. La remise s’applique automatiquement sur une commande éligible.</p>
                            </details>
                            <details><summary>Conditions de la remise</summary>
                                <p>La remise ne se cumule pas avec une autre promotion. Hors Brest, le minimum de commande reste applicable après remise.</p>
                            </details>
                        </aside>
                    </section>

                    <section class="dashboard-real-account" data-dashboard-view="profil" hidden>
                        <div class="dashboard-profile-slot"></div>
                        <div class="dashboard-section-title">
                            <div>
                                <span class="dashboard-eyebrow">LIVRAISON</span>
                                <h3>Mon adresse habituelle</h3>
                            </div>
                        </div>
                        <div class="dashboard-address-slot"></div>
                    </section>

                    <section class="snake-game" id="snakeGame" data-dashboard-view="snake" hidden>
                        <div class="dashboard-section-title"><div><span class="dashboard-eyebrow">ARCADE</span><h3>Neon Snake</h3></div></div>
                        <div class="snake-topbar">
                          <div><small>Mes vies</small><strong id="snakeLives">—</strong><small id="snakeRecharge">Chargement…</small></div>
                          <div><small>Record personnel</small><strong id="snakeBest">0</strong></div>
                        </div>
                        <div class="snake-tabs" role="tablist" aria-label="Neon Snake">
                          <button type="button" role="tab" id="snakePlayTab" aria-selected="true" aria-controls="snakePlayPanel">Jeu</button>
                          <button type="button" role="tab" id="snakeRankTab" aria-selected="false" aria-controls="snakeRankPanel">Classement général</button>
                        </div>
                        <div id="snakePlayPanel" role="tabpanel" aria-labelledby="snakePlayTab" class="snake-board-panel">
                          <div class="snake-hud"><span>Score <b id="snakeScore">0</b></span><span>Niveau <b id="snakeLevel">1</b></span></div>
                          <div class="snake-arena">
                            <canvas id="snakeCanvas" aria-label="Terrain de jeu Neon Snake"></canvas>
                            <div class="snake-overlay" id="snakeOverlay" hidden aria-live="polite">
                              <div class="snake-overlay-card"><span id="snakeOverlayKicker">ARCADE</span><strong id="snakeOverlayTitle"></strong><p id="snakeOverlayText"></p><button type="button" id="snakeOverlayClose" hidden>Continuer</button></div>
                            </div>
                          </div>
                          <div class="snake-controls"><button type="button" id="snakeStart" disabled>Jouer</button><button type="button" id="snakePause" disabled>Pause</button></div>
                          <p id="snakeStatus" role="status">Prêt à jouer ? Utilise les flèches ou glisse sur le terrain.</p>
                          <div class="snake-pad" aria-label="Commandes tactiles">
                            <button type="button" data-snake-dir="0,-1" aria-label="Haut">↑</button>
                            <button type="button" data-snake-dir="-1,0" aria-label="Gauche">←</button>
                            <button type="button" data-snake-dir="0,1" aria-label="Bas">↓</button>
                            <button type="button" data-snake-dir="1,0" aria-label="Droite">→</button>
                          </div>
                        </div>
                        <div id="snakeRankPanel" class="snake-board-panel" role="tabpanel" aria-labelledby="snakeRankTab" hidden>
                          <h4>Classement général</h4><ol id="snakeRanking"><li>Chargement…</li></ol>
                        </div>
                    </section>

                    <footer class="dashboard-footer">
                        CALI29 CLIENT SPACE <span>•</span> Votre espace personnel
                    </footer>
            </main>
        </div>
        `;

        espace.appendChild(dashboard);
        const snakeScript=document.createElement("script");
        snakeScript.src="js/neon-snake.js?v=6";
        document.body.appendChild(snakeScript);
        function installerClocheClient(context){
            if(!context?.user?.id)return;
            window.mountAccountBell?.({host:dashboard.querySelector('.dashboard-top-actions'),key:'cali-client:'+context.user.id,
                load:async()=>{
                    const current=window.cali29AccountChatContext;if(current?.user?.id!==context.user.id)return [];
                    const [{data,error},{data:holds}]=await Promise.all([supabaseClient.rpc('customer_account_notifications'),supabaseClient.rpc('customer_hold_notifications')]);
                    if(!error&&holds&&Array.isArray(data))data.push(...holds);
                    if(error) throw error;
                    return (data||[]).map(n=>({id:n.notice_id,title:n.title,body:n.body,date:n.occurred_at,target:n.target}));
                },navigate:r=>{if(r.target==='catalogue'){document.querySelector('#compte-modal')?.querySelector('[data-fermer-compte]')?.click();window.location.href='index.html#categories';}else afficherSection(r.target);}});
        }
        window.addEventListener('cali29:orders-loaded',e=>{installerClocheClient(e.detail);window.accountBellRefresh?.();});
        installerClocheClient(window.cali29AccountChatContext);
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
                icone.className = "dashboard-nav-admin-icon";
                icone.setAttribute("aria-hidden", "true");
                icone.textContent = "⚙";
                const libelle = document.createElement("span");
                libelle.className = "dashboard-nav-label";
                libelle.textContent = "Admin";
                lien.append(icone, libelle);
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

        const ordersSlot = $(".dashboard-orders-slot", dashboard);
        const addressSlot = $(".dashboard-address-slot", dashboard);
        const discussionsSlot = $(".dashboard-discussions-list", dashboard);
        const discussionView = $(".dashboard-discussion-view", dashboard);
        const loyaltyView = $(".dashboard-loyalty", dashboard);

        async function actualiserFidelite(user) {
            const count = loyaltyView?.querySelector("[data-loyalty-count]");
            const bar = loyaltyView?.querySelector("[data-loyalty-progress-bar]");
            const track = loyaltyView?.querySelector("[role='progressbar']");
            const hint = loyaltyView?.querySelector("[data-loyalty-hint]");
            if (!count || !bar || !track || !hint) return;
            const pass = loyaltyView.querySelector(".loyalty-pass");
            function showReward(amount) {
                pass.dataset.amount = String(amount);
                pass.setAttribute("aria-label", `CALI29 fidélité, ${amount} € de remise après 10 commandes`);
            }
            showReward(10);
            if (!user?.id || typeof supabaseClient === "undefined") {
                count.textContent = "Connecte-toi pour consulter ta progression.";
                return;
            }
            count.textContent = "Actualisation…";
            const { data, error } = await supabaseClient.rpc("customer_loyalty_progress");
            if (error || !data) {
                count.textContent = "Progression temporairement indisponible.";
                hint.textContent = "Réessaie un peu plus tard.";
                return;
            }
            const current = Math.max(0, Math.min(10, Number(data.progress_count) || 0));
            bar.style.width = `${current * 10}%`;
            track.setAttribute("aria-valuenow", String(current));
            showReward(Number(data.reward_amount_cents) === 2000 ? 20 : 10);
            if (data.reward_reserved) {
                count.textContent = "Votre remise est réservée à une commande en cours.";
                hint.textContent = "La prochaine progression reprendra après livraison.";
            } else if (data.eligible_next_order) {
                count.textContent = "Votre remise fidélité sera appliquée automatiquement à une prochaine commande sans promotion.";
                hint.textContent = "Une seule promotion peut être utilisée par commande.";
            } else {
                const score = document.createElement("span");
                score.textContent = `${current} / 10`;
                count.replaceChildren("Commandes validées", score);
                hint.textContent = `Encore ${Number(data.orders_remaining) || 10} commande${Number(data.orders_remaining) === 1 ? "" : "s"} avant votre récompense.`;
            }
        }
        window.addEventListener("cali29:orders-loaded", event => { void actualiserFidelite(event.detail?.user); });
        if (window.cali29AccountChatContext?.user) void actualiserFidelite(window.cali29AccountChatContext.user);

        // L'historique est souvent créé après le rendu du dashboard, au retour
        // de la session Supabase. On le replace dès qu'il apparaît.
        const historiqueObserver = new MutationObserver(() => {
            const historiqueCharge = $("#historique-commandes", espace);
            if (historiqueCharge && !ordersSlot.contains(historiqueCharge)) {
                ordersSlot.appendChild(historiqueCharge);
            }
        });
        historiqueObserver.observe(espace, { childList: true });

        const profileSlot = $(".dashboard-profile-slot", dashboard);
        profileSlot?.appendChild(bienvenue);
        if (informationsCompte) profileSlot?.appendChild(informationsCompte);
        if (adresse) {
            addressSlot.appendChild(adresse);
        } else {
            const noteAdresse = document.createElement("p");
            noteAdresse.className = "dashboard-discussions-empty";
            noteAdresse.textContent = "La gestion de l’adresse n’est pas disponible sur cette page.";
            addressSlot.appendChild(noteAdresse);
        }

        if (historique) {
            ordersSlot.appendChild(historique);
        }

        const logoutSlot = $(".dashboard-sidebar-logout", dashboard);

        dashboard.querySelectorAll(".dashboard-sidebar-logout, [data-home-logout]").forEach(button => {
            button.addEventListener("click", () => deconnexion.click());
        });

        function afficherSection(section) {
            const vues = $$("[data-dashboard-view]", dashboard);
            if (!vues.some((vue) => vue.dataset.dashboardView === section)) section = "accueil";
            vues.forEach((vue) => {
                vue.hidden = vue.dataset.dashboardView !== section;
            });

            if (section === "fidelite") {
                void actualiserFidelite(window.cali29AccountChatContext?.user);
            }

            dashboard.querySelectorAll("[data-section]").forEach((button) => {
                const active = button.dataset.section === section;
                button.classList.toggle("active", active);
                if (button.classList.contains("dashboard-nav")) {
                    if (active) button.setAttribute("aria-current", "page");
                    else button.removeAttribute("aria-current");
                }
            });

            const titres = {
                accueil: "Tableau de bord",
                commandes: "Mes commandes",
                discussions: "Discussions",
                snake: "Neon Snake",
                profil: "Mon compte"
            };

            const titre = $("h2", dashboard);
            if (titre) titre.textContent = titres[section] || titres.accueil;

            window.dispatchEvent(new Event(section === "snake" ? "cali29:snake-show" : "cali29:snake-hide"));
            dashboard.querySelector(".dashboard-main")?.scrollTo({ top: 0, behavior: "smooth" });
        }

        dashboard.querySelectorAll("[data-section]").forEach((button) => {
            button.addEventListener("click", () => afficherSection(button.dataset.section));
        });

        const contactDriver = dashboard.querySelector("[data-contact-driver]");
        contactDriver?.addEventListener("click", async () => {
            const user = window.cali29AccountChatContext?.user;
            if (!user || typeof supabaseClient === "undefined") {
                window.caliToast?.("Connecte-toi pour contacter un livreur.", "info"); return;
            }
            contactDriver.disabled = true;
            try {
                const { data, error } = await supabaseClient.from("order_chats")
                    .select("id,order_id,orders!inner(status,customer_id)")
                    .eq("orders.customer_id", user.id).eq("status", "open").is("deleted_at", null);
                if (error) throw error;
                const active = (data || []).filter(chat =>
                    ["preparing", "shipped", "not_delivered"].includes(chat.orders?.status));
                if (!active.length) {
                    await window.caliAlert?.("Tu n’as pas de commande en cours attribuée à un livreur. Tu pourras le contacter ici dès que ta commande sera validée et affectée.", { title: "Aucune commande en cours" });
                    return;
                }
                if (active.length === 1) {
                    await ouvrirDiscussionClient(active[0].order_id);
                } else {
                    window.caliToast?.("Choisis la discussion correspondant à ta commande.", "info");
                    dashboard.querySelector(".dashboard-discussions-list")?.scrollIntoView({behavior:"smooth",block:"nearest"});
                }
            } catch (_) {
                window.caliToast?.("Impossible de vérifier tes commandes pour le moment. Réessaie.", "error");
            } finally { contactDriver.disabled = false; }
        });

        async function ouvrirDiscussionClient(orderId) {
            discussionView.hidden = false;
            discussionView.replaceChildren();
            const order = window.cali29AccountChatContext?.commandes?.find(o => String(o.id) === String(orderId));
            if (order) {
                const recap = document.createElement("section"); recap.className = "dashboard-chat-recap";
                const title = document.createElement("strong"); title.textContent = "Récapitulatif · " + (order.order_number || "CALI29");
                recap.appendChild(title);
                const format = value => new Intl.NumberFormat("fr-FR", {style:"currency",currency:"EUR"}).format(Number(value)||0);
                for (const item of order.order_items || []) {
                    const row = document.createElement("div");
                    const name = document.createElement("span"); name.textContent = (item.product_name || "Article") + " × " + item.quantity;
                    const price = document.createElement("b"); price.textContent = format(item.total_price);
                    row.append(name, price); recap.appendChild(row);
                }
                const row = document.createElement("div"); row.className = "dashboard-chat-total";
                const label = document.createElement("strong"); label.textContent = "Total";
                const price = document.createElement("strong"); price.textContent = format(order.total);
                row.append(label, price); recap.appendChild(row); discussionView.appendChild(recap);
            }
            const host = document.createElement("div"); discussionView.appendChild(host);
            if (typeof window.cali29OpenCustomerChat !== "function") { host.textContent = "Recharge la page pour ouvrir la messagerie."; return; }
            await window.cali29OpenCustomerChat(orderId, host);
            discussionView.scrollIntoView({behavior:"smooth",block:"nearest"});
        }

        let orderNotificationContext=null;
        function actualiserNotificationsCommandes(context) {
            if(!context?.user?.id||!Array.isArray(context.commandes))return;
            orderNotificationContext=context;
            const badge=dashboard.querySelector("[data-customer-order-badge]");
            if(!badge)return;
            const key="cali29-order-seen-"+context.user.id;
            let seen={};try{seen=JSON.parse(localStorage.getItem(key)||"null");}catch{}
            const states=Object.fromEntries(context.commandes.map(o=>[String(o.id),String(o.status||"")]));
            if(!seen){try{localStorage.setItem(key,JSON.stringify(states));}catch{}seen=states;}
            const count=Object.keys(states).filter(id=>seen[id]!==states[id]).length;
            badge.hidden=count===0;badge.textContent=count>99?"99+":String(count);
        }
        dashboard.querySelector('[data-section="commandes"]')?.addEventListener("click",()=>{
            if(!orderNotificationContext)return;
            const {user,commandes}=orderNotificationContext;
            try{localStorage.setItem("cali29-order-seen-"+user.id,JSON.stringify(Object.fromEntries(commandes.map(o=>[String(o.id),String(o.status||"")]))));}catch{}
            const badge=dashboard.querySelector("[data-customer-order-badge]");if(badge)badge.hidden=true;
        });
        window.addEventListener("cali29:orders-loaded",event=>actualiserNotificationsCommandes(event.detail));
        if(window.cali29AccountChatContext)actualiserNotificationsCommandes(window.cali29AccountChatContext);

        async function chargerDiscussionsCompte(context) {
            if (!discussionsSlot || !context?.user || typeof supabaseClient === "undefined") return;
            const { data: chats, error } = await supabaseClient.from("order_chats")
                .select("id,order_id,status,close_reason,customer_last_read_at,opened_at,closed_at,updated_at,orders!inner(order_number,status,customer_id)").eq("orders.customer_id", context.user.id).is("deleted_at", null)
                .order("updated_at", { ascending: false }).limit(300);
            discussionsSlot.replaceChildren();
            const badge=dashboard.querySelector("[data-customer-message-badge]");
            const setUnreadBadge=count=>{if(!badge)return;badge.textContent=count>99?"99+":String(count);badge.hidden=count===0;badge.setAttribute("aria-label",`${count} message${count>1?"s":""} non lu${count>1?"s":""}`);};
            if (error) {
                setUnreadBadge(0);
                const note=document.createElement("p"); note.className="dashboard-discussions-empty"; note.textContent="Impossible de charger les discussions pour le moment."; discussionsSlot.appendChild(note); return;
            }
            if (!chats?.length) {
                setUnreadBadge(0);
                const note=document.createElement("p"); note.className="dashboard-discussions-empty"; note.textContent="Aucune discussion pour le moment. Une discussion privée apparaîtra après validation d’une commande."; discussionsSlot.appendChild(note); return;
            }
            const messagesResult = await supabaseClient.from("order_chat_messages").select("chat_id,sender_role,created_at").in("chat_id", chats.map(chat=>chat.id));
            const messages = messagesResult.data || [];
            const unreadTotal=chats.reduce((total,chat)=>total+messages.filter(message=>message.chat_id===chat.id && message.sender_role!=="customer" && (!chat.customer_last_read_at || message.created_at>chat.customer_last_read_at)).length,0);
            setUnreadBadge(unreadTotal);
            chats.forEach(chat => {
                const unread=messages.filter(message=>message.chat_id===chat.id && message.sender_role!=="customer" && (!chat.customer_last_read_at || message.created_at>chat.customer_last_read_at)).length;
                const card=document.createElement("button"); card.type="button";
                card.className="dashboard-discussion-card";
                card.dataset.state=chat.status==="open"?"open":"closed";
                const meta=document.createElement("span"); meta.className="dashboard-discussion-meta";
                const ref=document.createElement("strong"); ref.textContent=chat.orders?.order_number ? `Commande ${chat.orders.order_number}` : "Discussion CALI29";
                const date=document.createElement("small");
                const latest=messages.filter(m=>m.chat_id===chat.id).reduce((d,m)=>m.created_at>d?m.created_at:d,chat.updated_at||chat.opened_at||"");
                const parsed=new Date(latest); date.textContent=latest && !Number.isNaN(parsed.getTime()) ? `Dernière activité · ${parsed.toLocaleDateString("fr-FR",{day:"2-digit",month:"short",year:"numeric"})}` : "Date indisponible";
                meta.append(ref,date);
                const labels={pending:"En attente",confirmed:"Confirmée",preparing:"Affectée à une tournée",ready:"Prête",delivering:"En livraison",shipped:"En livraison",delivered:"Livrée",completed:"Livrée",rejected:"Refusée",cancelled:"Annulée",canceled:"Annulée",not_delivered:"Non livrée"};
                const status=document.createElement("span"); status.className="dashboard-discussion-status";
                status.textContent=chat.status==="open" ? (labels[chat.orders?.status] || "Discussion active") : "Discussion clôturée";
                if(unread){const count=document.createElement("span");count.className="dashboard-discussion-unread";count.textContent=`${unread} nouveau${unread>1?"x":""}`;meta.appendChild(count);}
                const arrow=document.createElement("span");arrow.className="dashboard-discussion-arrow";arrow.textContent="›";arrow.setAttribute("aria-hidden","true");
                card.append(meta,status,arrow);
                card.addEventListener("click",async()=>{
                    try {
                        await ouvrirDiscussionClient(chat.order_id);
                        await chargerDiscussionsCompte(context);
                    } catch { window.caliToast?.("Impossible d’ouvrir la discussion pour le moment.", "error"); }
                });
                discussionsSlot.appendChild(card);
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
