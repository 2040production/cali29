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

  function answerFor(question) {
    const q = normaliser(question);
    if (/frais|prix.*livraison|livraison.*combien|tarif.*livraison/.test(q)) {
      if (delivery.rulesUnavailable || !delivery.methods.length || !delivery.zones.length) return "Je ne peux pas lire les frais de livraison configurés en ce moment. Réessaie plus tard ou contacte l’équipe.";
      const method = delivery.methods.find(item => /domicile|livraison/i.test(item.name || "")) || delivery.methods[0];
      const labels = delivery.zones.map(zone => `${zone.city || "Autres zones"} : ${Number(method.fee || 0) + Number(zone.surcharge || 0)} €${method.free_from ? ` (offerts dès ${method.free_from} €)` : ""}`);
      return `Les frais actuellement configurés sont : ${labels.join(" · ")}.`;
    }
    if (/minimum|commande minimale|montant minimum/.test(q)) {
      if (delivery.minimumsUnavailable || !delivery.minimums) return "Je ne peux pas lire le minimum de commande configuré en ce moment. Réessaie plus tard ou contacte l’équipe.";
      const rules = delivery.minimums;
      const labels = Object.entries(rules).map(([city, amount]) => `${city === "default" ? "Autres villes" : city} : ${amount} €`);
      return labels.length ? `Les minimums configurés sont : ${labels.join(" · ")}.` : "Aucun minimum de commande n’est actuellement indiqué dans les paramètres consultables.";
    }
    const terms = q.split(" ").filter(word => word.length > 2);
    let best = null; let bestScore = 0;
    entries.forEach(entry => {
      const corpus = normaliser([entry.question, ...(entry.keywords || [])].join(" "));
      const score = terms.reduce((sum, term) => sum + (corpus.includes(term) ? 1 : 0), 0);
      if (score > bestScore) { best = entry; bestScore = score; }
    });
    return best && bestScore ? best.answer : "Je ne connais pas encore la réponse à cette question. Tu peux contacter l’équipe sur Telegram ou suivre ta commande depuis ton compte CALI29.";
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
            <span><strong>Assistant CALI29</strong><small>FAQ automatique · sans messagerie humaine</small></span>
          </div>
          <button type="button" class="cali-faq-close" aria-label="Fermer">×</button>
        </header>
        <div class="cali-faq-log" aria-live="polite"></div>
        <form class="cali-faq-form"><input name="question" maxlength="300" autocomplete="off" placeholder="Pose ta question…" required><button type="submit" aria-label="Envoyer">➤</button></form>
      </div>`;
    document.body.appendChild(widget);
    const launcher = widget.querySelector(".cali-faq-launch"); const panel = widget.querySelector(".cali-faq-panel"); const log = widget.querySelector(".cali-faq-log");
    const open = async () => { panel.hidden = false; launcher.setAttribute("aria-expanded", "true"); launcher.hidden = true; if (!log.childElementCount) { addMessage(log, "Bonjour ! Je peux répondre aux questions fréquentes sur les commandes, les livraisons, les promotions et ton compte.", "bot"); await loadKnowledge(); const suggestions=entries.slice(0,4); if(suggestions.length){const box=document.createElement("div");box.className="cali-faq-suggestions";suggestions.forEach(entry=>{const b=document.createElement("button");b.type="button";b.textContent=entry.question;b.addEventListener("click",()=>ask(entry.question));box.appendChild(b);});log.appendChild(box);} } panel.querySelector("input")?.focus(); };
    const close = () => { panel.hidden = true; launcher.hidden = false; launcher.setAttribute("aria-expanded", "false"); launcher.focus(); };
    async function ask(question) { const clean=String(question||"").trim(); if(!clean)return; addMessage(log,clean,"user"); const answer=answerFor(clean); window.setTimeout(()=>addMessage(log,answer,"bot"),130); }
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
