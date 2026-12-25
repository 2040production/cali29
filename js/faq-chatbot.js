(() => {
  "use strict";
  const SHOP_ID = "5a2d6373-8f06-4fb9-ac90-a87d237a8cbc";
  const normaliser = value => String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  let entries = [];
  let delivery = { minimums: null, methods: [], zones: [], minimumsUnavailable: true, rulesUnavailable: true };

  function addMessage(list, text, kind) {
    const bubble = document.createElement("article"); bubble.className = `cali-faq-message ${kind}`;
    const body = document.createElement("p"); body.textContent = text; bubble.appendChild(body); list.appendChild(bubble); list.scrollTop = list.scrollHeight;
    return bubble;
  }

  async function loadKnowledge() {
    if (typeof supabaseClient === "undefined") return;
    const [faq, minimums, methods, zones] = await Promise.all([
      supabaseClient.from("faq_entries").select("question,answer,keywords,sort_order").eq("shop_id", SHOP_ID).eq("is_active", true).order("sort_order").limit(80),
      supabaseClient.rpc("cali29_public_delivery_minimums"),
      supabaseClient.from("delivery_methods").select("name,fee,free_from").eq("shop_id", SHOP_ID).eq("active", true),
      supabaseClient.from("delivery_zones").select("city,surcharge").eq("shop_id", SHOP_ID).eq("active", true)
    ]);
    if (!faq.error) entries = faq.data || [];
    delivery = {
      minimums: minimums.error ? null : (minimums.data || {}),
      methods: methods.error ? [] : (methods.data || []),
      zones: zones.error ? [] : (zones.data || []),
      minimumsUnavailable: Boolean(minimums.error),
      rulesUnavailable: Boolean(methods.error || zones.error),
    };
  }

  const topics = [
    ["Modifier ou annuler", /annul|modifi|rectifi|corrig|tromp|erreur.*(adresse|commande)|chang.*(adresse|heure|commande)/, "Ouvre Mon compte → Commandes et retrouve la référence. Écris à l’équipe dans la discussion de la commande si elle est ouverte, sinon sur Telegram. Indique la correction souhaitée et attends la confirmation avant de refaire une commande. La FAQ ne modifie rien."],
    ["Suivre ma commande", /suiv|ou (est|en est)|statut|discuss|messag|contact|photo|livreur|retard|joindre|chat\b/, "Avec un compte, ouvre Commandes et sélectionne ta commande. Tu peux aussi retrouver les échanges dans Discussions. Si le chat est ouvert, utilise Ajouter une photo puis Envoyer.\n\nEn invité, retourne dans Mon panier sur le même navigateur. Si la discussion est indisponible, contacte l’équipe sur Telegram avec ta référence."],
    ["Commander en invité", /invite\b|invitee\b|sans compte|sans (me )?(connecter|inscri)/, "Dans le panier, choisis Continuer en tant qu’invité puis confirme le mode invité. Renseigne ton adresse et l’heure souhaitée. À la fin, copie le récapitulatif pour Telegram.\n\nLe suivi reste dans Mon panier sur ce navigateur jusqu’à la livraison, au refus ou à l’annulation. Pas d’historique, de concours, de parrainage ni de points, même après création d’un compte."],
    ["Parrainage", /parrain|filleul|filleule|inviter un ami/, "Ouvre Mon compte → Parrainage. Crée ton lien puis copie-le et partage-le. Ton filleul doit accepter l’invitation sur son compte. Il ne peut avoir qu’un parrain.\n\nChaque commande livrée de ton filleul te rapporte 1 point. Il conserve ses propres points et tu ne vois pas ses commandes."],
    ["Points et remises", /fidel|point|tampon|remise|recompens/, "Consulte Mon compte → Fidélité. Les points sont crédités après livraison. Une carte de 10 points donne une remise de 10 € ou 20 € selon le montant cumulé.\n\nLa remise s’applique automatiquement sur une commande éligible. Elle ne se cumule pas avec une autre promotion. Hors Brest, le minimum doit encore être atteint après remise."],
    ["Finaliser une commande", /recap|telegram|copi|passer (une |ma )?commande|comment commander|finalis/, "Dans Mon panier, vérifie les quantités, puis saisis ton adresse, le code postal, la ville et l’heure souhaitée. Vérifie le total avant de confirmer.\n\nÀ la fin, appuie sur Copier mon récapitulatif, ouvre Telegram et colle le texte dans la conversation avec l’équipe. Copier le texte ne l’envoie pas."],
    ["Produits épuisés", /rupture|epuise|disponibilite|en stock/, "Vérifie la fiche du produit et les quantités proposées. Si le produit est épuisé, retire-le du panier. La FAQ ne réserve pas de stock et ne peut pas annoncer une date de retour."],
    ["Promotions", /promo|reduction/, "Consulte la rubrique Promotions, puis vérifie la quantité concernée et le total dans Mon panier. Une promotion ne se cumule pas avec une remise fidélité."],
    ["Concours", /concours|snake|podium/, "Connecte-toi puis ouvre Neon Snake dans ton compte. Consulte les règles et les dates de l’événement affiché avant de participer. Le mode invité ne donne pas accès aux concours."]
  ];
  function answerFor(question) {
    const q = normaliser(question);
    if (/impossible de verifier|frais.*(erreur|bloqu)|bloqu.*livraison/.test(q)) return "Vérifie la ville et le code postal, puis réessaie. Si le blocage persiste, contacte l’équipe avec le message affiché. Ne partage pas ton adresse dans la FAQ.";
    if (/minimum|minimale|montant mini/.test(q)) {
      if(delivery.minimumsUnavailable||!delivery.minimums)return "Minimum indisponible. Vérifie le montant dans Mon panier après avoir saisi la ville et le code postal.";
      const rules=Object.entries(delivery.minimums).filter(([,v])=>v!=null&&Number.isFinite(Number(v)));
      const match=rules.filter(([city])=>city!=='default'&&(' '+q+' ').includes(' '+normaliser(city)+' '));
      return rules.length?"Minimum de commande\n"+(match.length?match:rules).map(([city,v])=>(city==='default'?'Autres villes':city)+' · '+v+' €').join('\n'):"Vérifie le minimum dans Mon panier.";
    }
    if (/frais|prix.*livraison|tarif.*livraison|combien.*livraison|livraison.*combien.*euro/.test(q)) {
      const method=delivery.methods.find(m=>/domicile|livraison/i.test(m.name||""))||delivery.methods[0];
      const hint="Saisis ta ville et ton code postal dans Mon panier pour vérifier le total avant validation.";
      if(!method||delivery.rulesUnavailable||!delivery.zones.length)return hint;
      const match=delivery.zones.filter(z=>z.city&&(' '+q+' ').includes(' '+normaliser(z.city)+' '));
      return "Frais indicatifs hors remises\n"+(match.length?match:delivery.zones).map(z=>(z.city||"Autres zones")+" · "+(Number(method.fee||0)+Number(z.surcharge||0))+" €").join("\n")+"\n"+(method.free_from?"Seuil de gratuité du mode de livraison · "+method.free_from+" €\n":"")+hint;
    }
    const topic=topics.find(([label,pattern])=>normaliser(label)===q||pattern.test(q));
    if(topic)return topic[2];
    const terms=s=>new Set(normaliser(s).split(' ').filter(w=>w.length>2&&!/^(les|une|des|est|sur|dans|mon|mes|avec|pour|comment|que|qui|peux|quoi|commande|livraison|vous|votre|pas|faire|cali29|puis|elle|avoir|veux)$/.test(w)));
    const words=terms(q);
    let best=null,score=0;
    for(const entry of entries){
      if(!entry.answer)continue;
      if(q&&normaliser(entry.question)===q)return entry.answer;
      const corpus=terms([entry.question,...(Array.isArray(entry.keywords)?entry.keywords:[])].join(' '));
      const hits=[...words].filter(w=>corpus.has(w)).length;
      if(hits&&hits>=words.size/2&&hits>score){best=entry;score=hits}
    }
    return best?.answer||"Je n’ai pas identifié ta question. Essaie « suivi », « points » ou « frais » avec ta ville. Pour une commande précise, utilise Discussions ou Telegram.";
  }
  async function init() {
    if (document.getElementById("cali-faq-widget")) return;
    const widget = document.createElement("section"); widget.id = "cali-faq-widget"; widget.className = "cali-faq-widget";
    widget.innerHTML = `
      <button type="button" class="cali-faq-launch" aria-label="Ouvrir l’assistant FAQ" aria-expanded="false" aria-controls="cali-faq-panel">
        <span class="cali-faq-launch-avatar"><img src="assets/images/persoFooter.png" alt=""></span>
        <span class="cali-faq-launch-label"><strong>FAQ</strong><small>Une question ?</small></span>
      </button>
      <div id="cali-faq-panel" class="cali-faq-panel" hidden>
        <header>
          <div class="cali-faq-header-brand">
            <span class="cali-faq-header-avatar"><img src="assets/images/persoFooter.png" alt=""></span>
            <span><strong>Assistant CALI29</strong><small>Réponses automatiques</small></span>
          </div>
          <button type="button" class="cali-faq-close" aria-label="Fermer">×</button>
        </header>
        <div class="cali-faq-log" aria-live="polite"></div>
        <form class="cali-faq-form"><input name="question" aria-label="Ta question" maxlength="300" autocomplete="off" placeholder="Pose ta question…" required><button type="submit" aria-label="Envoyer">➤</button></form>
      </div>`;
    document.body.appendChild(widget);
    const launcher = widget.querySelector(".cali-faq-launch"); const panel = widget.querySelector(".cali-faq-panel"); const log = widget.querySelector(".cali-faq-log");
    let ready;
    const open=()=>{
      panel.hidden=false;launcher.setAttribute("aria-expanded","true");launcher.hidden=true;
      if(!log.childElementCount){
        addMessage(log,"Choisis un sujet ou écris ta question. Pour les frais ou le minimum, indique seulement ta ville. Je n’ai pas accès à ta commande.","bot");
        const box=document.createElement("div");box.className="cali-faq-suggestions";
        for(const label of [...topics.map(t=>t[0]),"Frais de livraison","Minimum de commande"]){
          const button=document.createElement("button");button.type="button";button.textContent=label;
          button.onclick=()=>ask(label);box.append(button);
        }
        log.append(box);
      }
      delivery.rulesUnavailable=delivery.minimumsUnavailable=true;
      ready=loadKnowledge().catch(()=>{delivery.rulesUnavailable=delivery.minimumsUnavailable=true});
      widget.querySelector(".cali-faq-close").focus({preventScroll:true});
    };
    const close=()=>{panel.hidden=true;launcher.hidden=false;launcher.setAttribute("aria-expanded","false");launcher.focus()};
    async function ask(question){
      const clean=String(question||"").trim();if(!clean)return;
      addMessage(log,clean,"user");
      const reply=addMessage(log,"Recherche…","bot");
      if(!topics.some(([label,pattern])=>normaliser(label)===normaliser(clean)||pattern.test(normaliser(clean)))||/frais|minimum|tarif/.test(normaliser(clean))){
        await Promise.race([ready,new Promise(resolve=>setTimeout(resolve,3500))]);
      }
      reply.firstChild.textContent=answerFor(clean);
      if(log.lastElementChild===reply){
        log.scrollTop=log.scrollHeight;
        log.scrollTop+=Math.min(0,reply.getBoundingClientRect().top-log.getBoundingClientRect().top-6);
      }
    }
    let scrollFadeTimer;
    window.addEventListener("scroll", () => {
      widget.classList.add("is-scrolling");
      window.clearTimeout(scrollFadeTimer);
      scrollFadeTimer = window.setTimeout(() => widget.classList.remove("is-scrolling"), 650);
    }, { passive: true });
    launcher.addEventListener("click",open); widget.querySelector(".cali-faq-close").addEventListener("click",close);
    widget.querySelector(".cali-faq-form").addEventListener("submit",event=>{event.preventDefault();const input=event.currentTarget.elements.question;const q=input.value;input.value="";void ask(q);});
    document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!panel.hidden)close();});
    if (window.visualViewport) window.visualViewport.addEventListener("resize",()=>{widget.style.setProperty("--cali-visual-height",`${window.visualViewport.height}px`);});
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
