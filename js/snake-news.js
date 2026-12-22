(() => {
  const end = Date.parse('2027-01-01T00:00:00+01:00');
  const url = 'apercu-podium-snake.html';
  const links = [];
  for (const nav of document.querySelectorAll('.navigation-desktop, #menu-mobile')) {
    const link = document.createElement('a');
    link.className = nav.id ? 'snake-nav' : 'lien-navigation snake-nav';
    link.href = url;
    link.innerHTML = '<span>Événement Snake</span><b>LIVE</b>';
    if (nav.id) nav.querySelector('a')?.after(link);
    else nav.append(link);
    links.push(link);
  }
  const hero = document.querySelector('#hero.hero');
  let stop = () => {};
  function closeEvent() {
    links.forEach(a => a.textContent = 'Résultats Snake');
    stop();
    clearInterval(check);
  }
  const check = setInterval(() => { if (Date.now() >= end) closeEvent(); },1000);
  if (Date.now() >= end) return closeEvent();
  if (!hero) return;
  const wrap = document.createElement('div');
  wrap.className = 'news-rotator';
  wrap.setAttribute('role','region');
  wrap.setAttribute('aria-label','À la une');
  wrap.setAttribute('aria-roledescription','carrousel');
  wrap.innerHTML = `
    <div class="news-stage">
      <section class="news-snake" aria-label="Concours Neon Snake">
        <div class="news-art"></div>
        <div class="news-copy">
          <div class="news-date">CONCOURS · JUSQU’AU 31 DÉCEMBRE</div>
          <h2>NEON <em>SNAKE</em></h2>
          <p>Décroche la première place et gagne <strong>20 € de crédit</strong> dès 50 € d’achat.</p>
          <a href="${url}">Voir le podium et les lots <span aria-hidden="true">→</span></a>
        </div>
      </section>
    </div>`;
  hero.before(wrap);
  const stage = wrap.firstElementChild, snake = stage.firstElementChild;
  stage.append(hero);
  let active=0, timer, start;
  const gate = document.getElementById('ecran-acces');
  const observer = new MutationObserver(schedule);
  if (gate) observer.observe(gate,{attributes:true,attributeFilter:['style','class','hidden']});
  function schedule() {
    clearTimeout(timer);
    if (!gate?.getClientRects().length && !document.hidden)
      timer=setTimeout(()=>show(1-active),3500);
  }
  function show(index) {
    active=index;
    [hero,snake].forEach((el,i)=>{
      el.inert=i!==index;
      el.setAttribute('aria-hidden',String(i!==index));
    });
    schedule();
  }
  stage.addEventListener('touchstart',e=>{start=e.touches.length===1?e.touches[0]:null;clearTimeout(timer)}, {passive:true});
  stage.addEventListener('touchend',e=>{
    const p=e.changedTouches[0];
    if(start && Math.abs(start.clientX-p.clientX)>45 && Math.abs(start.clientY-p.clientY)<40) show(1-active);
    else schedule();
    start=null;
  },{passive:true});
  stage.addEventListener('touchcancel',schedule);
  document.addEventListener('visibilitychange',schedule);
  show(0);
  stop=()=>{
    document.removeEventListener('visibilitychange',schedule);
    clearTimeout(timer);
    observer.disconnect();
    hero.inert=false;
    hero.removeAttribute('aria-hidden');
    wrap.replaceWith(hero);
  };
})();
