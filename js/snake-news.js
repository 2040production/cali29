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
    </div>
    <div class="news-controls">
      <button type="button" aria-pressed="true">Neon Snake</button>
      <button type="button" aria-pressed="false">Royal Purple Ice</button>
      <button type="button" class="news-pause"></button>
    </div>`;
  hero.before(wrap);
  const stage = wrap.firstElementChild, snake = stage.firstElementChild;
  stage.append(hero);
  const buttons = [...wrap.querySelectorAll('button')], pause = buttons[2];
  let active=0, timer, start, paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gate = document.getElementById('ecran-acces');
  const observer = new MutationObserver(schedule);
  if (gate) observer.observe(gate,{attributes:true,attributeFilter:['style','class','hidden']});
  function schedule() {
    clearTimeout(timer);
    pause.textContent = paused ? '▶' : 'Ⅱ';
    pause.setAttribute('aria-label',paused?'Reprendre le défilement':'Mettre en pause');
    if (!paused && !gate?.getClientRects().length && !document.hidden && !stage.contains(document.activeElement))
      timer=setTimeout(()=>show(1-active),7500);
  }
  function show(index,manual=false) {
    active=index;
    if(manual) paused=true;
    [snake,hero].forEach((el,i)=>{
      el.inert=i!==index;
      el.setAttribute('aria-hidden',String(i!==index));
      buttons[i].setAttribute('aria-pressed',String(i===index));
    });
    schedule();
  }
  buttons.slice(0,2).forEach((b,i)=>b.onclick=()=>show(i,true));
  pause.onclick=()=>{paused=!paused;schedule()};
  stage.addEventListener('touchstart',e=>{start=e.touches.length===1?e.touches[0]:null;clearTimeout(timer)}, {passive:true});
  stage.addEventListener('touchend',e=>{
    const p=e.changedTouches[0];
    if(start && Math.abs(start.clientX-p.clientX)>45 && Math.abs(start.clientY-p.clientY)<40) show(1-active,true);
    else schedule();
    start=null;
  },{passive:true});
  stage.addEventListener('touchcancel',schedule);
  stage.addEventListener('focusin',()=>clearTimeout(timer));
  stage.addEventListener('focusout',()=>queueMicrotask(schedule));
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
