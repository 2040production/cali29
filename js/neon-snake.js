(() => {
  'use strict';
  const $=s=>document.querySelector(s);
  const canvas=$('#snakeCanvas'),ctx=canvas.getContext('2d');
  const panel=$('#snakeGame'),status=$('#snakeStatus'),start=$('#snakeStart');
  const W=24,H=18,S=24;
  canvas.width=W*S;canvas.height=H*S;
  let state=null,run=null,body=[],dir=[1,0],turns=[],food=null,score=0,level=1;
  let playing=false,paused=false,pausedAt=0,tick=0,obstacles=[],busy=false;
  let previous=[],motionStart=0,frame=0;
  const speed=()=>Math.max(125,245-(level-1)*12);
  const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
  const occupied=(x,y)=>body.some(p=>p[0]===x&&p[1]===y)||obstacles.some(p=>p.x===x&&p.y===y);
  function placeFood(){
    const free=[];
    for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++)if(!occupied(x,y))free.push([x,y]);
    food=free.length?free[Math.floor(Math.random()*free.length)]:null;
  }
  function addObstacle(){
    if(level<2)return;
    for(let attempt=0;attempt<80;attempt++){
      const x=2+Math.floor(Math.random()*(W-4)),y=2+Math.floor(Math.random()*(H-4));
      if(occupied(x,y)||food&&same(food,[x,y])||Math.abs(x-body[0][0])+Math.abs(y-body[0][1])<7)continue;
      // Keep at least two neighboring exits open around each obstacle.
      const exits=[[1,0],[-1,0],[0,1],[0,-1]].filter(([a,b])=>!occupied(x+a,y+b)).length;
      if(exits<3)continue;
      obstacles.push({x,y,born:tick,kind:level>=4&&level%2===0?'collapse':'barrier'});return;
    }
  }
  function drawAttract(){
    const w=canvas.width,h=canvas.height;
    const sky=ctx.createLinearGradient(0,0,w,h);
    sky.addColorStop(0,'#1b103e');sky.addColorStop(.55,'#30145c');sky.addColorStop(1,'#080e28');
    ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
    const halo=ctx.createRadialGradient(w*.68,h*.55,4,w*.68,h*.55,w*.43);
    halo.addColorStop(0,'rgba(226,75,255,.50)');halo.addColorStop(1,'rgba(87,42,190,0)');
    ctx.fillStyle=halo;ctx.fillRect(0,0,w,h);
    ctx.fillStyle='#ddbbff';
    for(let i=0;i<95;i++){ctx.globalAlpha=.18+(i%5)*.11;ctx.fillRect((i*137+31)%w,(i*89+17)%h,i%9===0?3:1.5,i%9===0?3:1.5);}
    ctx.globalAlpha=1;
    const horizon=h*.52;
    ctx.strokeStyle='rgba(194,95,255,.32)';ctx.lineWidth=1;
    for(let i=-12;i<=12;i++){ctx.beginPath();ctx.moveTo(w*.52+i*12,horizon);ctx.lineTo(w*.52+i*70,h);ctx.stroke();}
    for(let i=0;i<12;i++){const y=horizon+(h-horizon)*Math.pow(i/11,2);ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();}
    ctx.save();ctx.shadowColor='#dd55ff';ctx.shadowBlur=14;ctx.strokeStyle='#c668ff';ctx.beginPath();ctx.moveTo(0,horizon);ctx.lineTo(w,horizon);ctx.stroke();ctx.restore();
    const curve=()=>{ctx.beginPath();ctx.moveTo(w*.18,h*.78);ctx.bezierCurveTo(w*.42,h*.98,w*.20,h*.39,w*.53,h*.49);ctx.bezierCurveTo(w*.83,h*.59,w*.52,h*.87,w*.78,h*.68);};
    ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
    ctx.shadowColor='#d146ff';ctx.shadowBlur=30;ctx.strokeStyle='#7021bd';ctx.lineWidth=31;curve();ctx.stroke();
    ctx.shadowBlur=0;const g=ctx.createLinearGradient(w*.18,h*.8,w*.8,h*.5);
    g.addColorStop(0,'#6a31c6');g.addColorStop(.48,'#c559ff');g.addColorStop(1,'#fcadff');
    ctx.strokeStyle=g;ctx.lineWidth=24;curve();ctx.stroke();
    ctx.strokeStyle='rgba(255,215,255,.66)';ctx.lineWidth=4;curve();ctx.stroke();
    ctx.translate(w*.78,h*.68);ctx.rotate(-.5);ctx.shadowColor='#ff87ff';ctx.shadowBlur=18;
    ctx.fillStyle='#efacff';ctx.beginPath();ctx.roundRect(-15,-16,38,32,12);ctx.fill();
    ctx.shadowBlur=0;ctx.fillStyle='#30104a';for(const y of [-7,7]){ctx.beginPath();ctx.arc(11,y,3.5,0,Math.PI*2);ctx.fill();}
    ctx.restore();
    ctx.save();ctx.fillStyle='#f8d7ff';ctx.shadowColor='#ae43fa';ctx.shadowBlur=16;
    ctx.font='800 30px system-ui, sans-serif';ctx.fillText('NEON SNAKE',24,45);
    ctx.shadowBlur=0;ctx.fillStyle='#d3b8f5';ctx.font='500 15px system-ui, sans-serif';ctx.fillText('ARCADE  /  CALI29',25,69);ctx.restore();
  }
  let board=null,cornerLead=0;
  function createBoard(){
    const layer=document.createElement('canvas');
    layer.width=canvas.width;layer.height=canvas.height;
    const ctx=layer.getContext('2d',{alpha:false});
    const w=canvas.width,h=canvas.height;
    const bg=ctx.createRadialGradient(w*.48,h*.38,10,w*.5,h*.5,w*.65);
    bg.addColorStop(0,'#251346');bg.addColorStop(.6,'#110e2a');bg.addColorStop(1,'#080c1d');
    ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
    // Fine stars and a luminous circuit grid.
    ctx.fillStyle='#a48cdd';
    for(let i=0;i<75;i++){const x=(i*137+31)%w,y=(i*89+17)%h;ctx.globalAlpha=.16+(i%4)*.08;ctx.fillRect(x,y,2,2);}
    ctx.globalAlpha=1;ctx.strokeStyle='rgba(141,90,214,.15)';ctx.lineWidth=1;
    for(let x=0;x<=W;x++){ctx.beginPath();ctx.moveTo(x*S,0);ctx.lineTo(x*S,h);ctx.stroke();}
    for(let y=0;y<=H;y++){ctx.beginPath();ctx.moveTo(0,y*S);ctx.lineTo(w,y*S);ctx.stroke();}
    ctx.save();ctx.strokeStyle='#a566fa';ctx.shadowColor='#9b4cff';ctx.shadowBlur=12;ctx.lineWidth=2;ctx.strokeRect(2,2,w-4,h-4);ctx.restore();
    return layer;
  }
  function draw(){
    if(!playing){drawAttract();$('#snakeScore').textContent=String(score);$('#snakeLevel').textContent=String(level);return;}
    if(!board)board=createBoard();
    ctx.drawImage(board,0,0);
    for(const o of obstacles){
      const x=o.x*S,y=o.y*S,age=tick-o.born;
      ctx.save();ctx.globalAlpha=age<6?.35+age*.1:1;
      ctx.shadowColor='#f060db';ctx.shadowBlur=age<6?6:14;
      ctx.fillStyle=o.kind==='collapse'?'#573885':'#a83286';
      ctx.beginPath();ctx.roundRect(x+2,y+2,S-4,S-4,4);ctx.fill();
      ctx.shadowBlur=0;ctx.strokeStyle='#ffb3ed';ctx.lineWidth=2;
      ctx.stroke();ctx.beginPath();ctx.moveTo(x+6,y+18);ctx.lineTo(x+12,y+11);ctx.lineTo(x+9,y+6);ctx.lineTo(x+18,y+4);ctx.stroke();ctx.restore();
    }
    if(food){
      const x=(food[0]+.5)*S,y=(food[1]+.5)*S;
      ctx.save();ctx.translate(x,y);ctx.shadowColor='#f772ff';ctx.shadowBlur=22;
      ctx.fillStyle='#ff86ed';ctx.beginPath();ctx.moveTo(0,-9);ctx.lineTo(8,0);ctx.lineTo(0,9);ctx.lineTo(-8,0);ctx.closePath();ctx.fill();
      ctx.shadowBlur=0;ctx.fillStyle='#fff0ff';ctx.beginPath();ctx.arc(0,0,3,0,Math.PI*2);ctx.fill();ctx.restore();
    }
    const progress=Math.min(1,Math.max(0,((paused?pausedAt:performance.now())-motionStart)/speed()));
    const points=body.map(([x,y],i)=>{
      const old=previous[i]||previous[i-1]||[x,y];
      return [(old[0]+(x-old[0])*progress+.5)*S,(old[1]+(y-old[1])*progress+.5)*S];
    });
    if(points.length){
      // Ease into a queued corner while keeping collisions on the fixed grid.
      // Keep the visual lead below a fifth of a cell and fade it into the next step.
      if(cornerLead){
        const carry=cornerLead*(1-progress)*(1-progress);
        points[0][0]+=dir[0]*carry;
        points[0][1]+=dir[1]*carry;
      }
      if(turns.length && tick>0){
        const lead=4*progress*progress;
        points[0][0]+=turns[0][0]*lead;
        points[0][1]+=turns[0][1]*lead;
      }
      const trace=()=>{ctx.beginPath();ctx.moveTo(...points[0]);for(const p of points.slice(1))ctx.lineTo(...p);};
      ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
      ctx.shadowColor='#bd4cff';ctx.shadowBlur=18;ctx.strokeStyle='#942cff';ctx.lineWidth=19;
      trace();ctx.stroke();ctx.shadowBlur=0;
      const tail=points[points.length-1],head=points[0];
      const shine=ctx.createLinearGradient(tail[0],tail[1],head[0]+.01,head[1]+.01);
      shine.addColorStop(0,'#722fc1');shine.addColorStop(.6,'#bb5dff');shine.addColorStop(1,'#f3b5ff');
      ctx.strokeStyle=shine;ctx.lineWidth=14;trace();ctx.stroke();
      ctx.strokeStyle='rgba(255,222,255,.55)';ctx.lineWidth=3;trace();ctx.stroke();
      const facing=turns[0]||dir;
      ctx.translate(...head);ctx.rotate(Math.atan2(facing[1],facing[0]));
      ctx.shadowColor='#e889ff';ctx.shadowBlur=12;ctx.fillStyle='#f0afff';
      ctx.beginPath();ctx.roundRect(-10,-10,21,20,7);ctx.fill();ctx.shadowBlur=0;
      ctx.fillStyle='#31134d';for(const y of [-5,5]){ctx.beginPath();ctx.arc(5,y,2.4,0,Math.PI*2);ctx.fill();}
      ctx.restore();
    }
  }
  function animate(){
    if(!playing||paused||introActive)return;
    const now=performance.now(), interval=speed();
    if(now-motionStart>=interval){
      // Keep fractional time between frames, never replay a burst after a stall.
      motionStart=now-motionStart>=2*interval?now:motionStart+interval;
      step();
      if(!playing)return;
    }
    draw();
    frame=requestAnimationFrame(animate);
  }
  function step(){
    previous=body.slice();
    cornerLead=turns.length && tick>0 ? 4 : 0;
    tick++;
    dir=turns.shift()||dir;
    const head=[body[0][0]+dir[0],body[0][1]+dir[1]],eat=food&&same(head,food);
    // Collapsing tiles disappear after a warning; barriers remain until their cycle ends.
    obstacles=obstacles.filter(o=>tick-o.born<(o.kind==='collapse'?18:35));
    const blocked=obstacles.some(o=>tick-o.born>=6&&o.x===head[0]&&o.y===head[1]);
    if(head[0]<0||head[0]>=W||head[1]<0||head[1]>=H||blocked||body.slice(0,eat?undefined:-1).some(p=>same(p,head))){void finish();return;}
    body.unshift(head);
    if(eat){score+=10;const newLevel=1+Math.floor(score/50);if(newLevel>level){level=newLevel;addObstacle();if(level>=3)addObstacle();status.textContent='Niveau '+level+' !';}
      placeFood();if(!food){void finish();return;}}
    else body.pop();
    if(eat){
      $('#snakeScore').textContent=String(score);
      $('#snakeLevel').textContent=String(level);
    }
  }
  function turn(x,y){
    if(!playing||paused||introActive||turns.length>=2)return;
    const last=turns[turns.length-1]||dir;
    if(x*last[0]+y*last[1]!==0)return;
    turns.push([x,y]);
  }
  function updateState(s){
    state=s;if(!s)return;
    $('#snakeLives').textContent='♥ '.repeat(s.lives)+'· '.repeat(5-s.lives);
    $('#snakeBest').textContent=String(s.best_score);
    start.disabled=playing||busy||s.lives===0;
  }
  async function rpc(name,args={}){
    const {data,error}=await supabaseClient.rpc(name,args);
    if(error)throw error;return data;
  }
  async function refresh(){
    if(!window.supabaseClient && typeof supabaseClient==='undefined')return;
    try{updateState(await rpc('snake_state'));}
    catch{status.textContent='Connexion interrompue. Nouvelle tentative automatique.';start.disabled=true;return;}
    try{await ranking();}catch{}
  }
  async function ranking(){
    const rows=await rpc('snake_leaderboard');
    const list=$('#snakeRanking');list.replaceChildren();
    for(const [i,r] of (rows||[]).entries()){
      const li=document.createElement('li'),name=document.createElement('span'),value=document.createElement('strong');
      name.textContent=(i+1)+'. '+r.pseudo;value.textContent=r.score;li.append(name,value);list.append(li);
    }
    if(!rows?.length){const li=document.createElement('li');li.textContent='Aucun record pour le moment.';list.append(li);}
  }
  const overlay=$('#snakeOverlay'),overlayTitle=$('#snakeOverlayTitle'),overlayText=$('#snakeOverlayText'),overlayKicker=$('#snakeOverlayKicker'),overlayClose=$('#snakeOverlayClose');
  let introTimer=null, introActive=false;
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  function showOverlay(kind,kicker,title,description,closable=false){
    overlay.dataset.kind=kind;overlayKicker.textContent=kicker;overlayTitle.textContent=title;
    overlayText.textContent=description;overlayClose.hidden=!closable;overlay.hidden=false;
    overlay.classList.remove('snake-overlay-enter');void overlay.offsetWidth;overlay.classList.add('snake-overlay-enter');
  }
  overlayClose.onclick=()=>{overlay.hidden=true;start.focus();};
  async function intro(){
    introActive=true;
    if(!board)board=createBoard();
    for(const word of ['3','2','1','GO !']){
      showOverlay('intro','NEON SNAKE',word,'Prépare-toi !');
      await wait(word==='GO !'?380:530);
    }
    overlay.hidden=true;introActive=false;
  }
  function crashEffect(){
    showOverlay('crash','VIE PERDUE','Crash !',score+' points · Une vie utilisée.',true);
    overlayClose.focus({preventScroll:true});
  }
  function selectTab(rank){
    const play=$('#snakePlayPanel'),rankingPanel=$('#snakeRankPanel');
    play.hidden=rank;rankingPanel.hidden=!rank;
    $('#snakePlayTab').setAttribute('aria-selected',String(!rank));
    $('#snakeRankTab').setAttribute('aria-selected',String(rank));
    if(rank){if(playing&&!paused&&!introActive)pause();void ranking().catch(()=>{ $('#snakeRanking').textContent='Classement indisponible pour le moment.'; });}
  }
  $('#snakePlayTab').onclick=()=>selectTab(false);
  $('#snakeRankTab').onclick=()=>selectTab(true);
  async function begin(){
    if(busy||playing)return;busy=true;start.disabled=true;
    try{
      const result=await rpc('snake_start');run=result.run_id;updateState(result.state);
      body=[[7,9],[6,9],[5,9]];dir=[1,0];turns=[];cornerLead=0;score=0;level=1;tick=0;obstacles=[];touch=null;
      playing=true;paused=false;placeFood();status.textContent='Partie en cours';$('#snakePause').disabled=true;
      await intro();
      $('#snakePause').disabled=false;
      previous=body.map(p=>[...p]);motionStart=performance.now();
      $('#snakePause').textContent='Pause';$('#snakeScore').textContent='0';$('#snakeLevel').textContent='1';animate();
    }catch{status.textContent='Impossible de démarrer. Vérifie tes vies et ta connexion.';await refresh();}
    finally{busy=false;start.disabled=playing||!state?.lives;}
  }
  async function finish(){
    if(!playing)return;busy=true;$('#snakePause').disabled=true;
    cancelAnimationFrame(frame);draw();playing=false;crashEffect();
    const id=run;run=null;status.textContent='Fin de partie · '+score+' points';
    try{const before=state?.best_score;updateState(await rpc('snake_finish',{p_run:id,p_food:score/10}));
      if(score>before)status.textContent='Nouveau record ! '+score+' points';await ranking();}
    catch{status.textContent+=' · Score non enregistré.';}
    finally{busy=false;start.disabled=!state?.lives;}
  }
  function pause(){
    if(!playing||introActive)return;
    paused=!paused;touch=null;
    $('#snakePause').textContent=paused?'Reprendre':'Pause';
    if(paused){pausedAt=performance.now();cancelAnimationFrame(frame);draw();}
    else{motionStart+=performance.now()-pausedAt;animate();}
  }
  start.onclick=begin;$('#snakePause').onclick=pause;
  document.querySelectorAll('[data-snake-dir]').forEach(b=>{
    const press=()=>turn(...b.dataset.snakeDir.split(',').map(Number));
    b.style.touchAction='manipulation';
    b.addEventListener('pointerdown',e=>{if(e.isPrimary&&e.button===0)press();});
    b.onclick=e=>{if(!window.PointerEvent||e.detail===0)press();};
  });
  document.addEventListener('keydown',e=>{
    if(panel.hidden||!playing||introActive)return;
    const d={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
    if(d){e.preventDefault();if(!e.repeat)turn(...d);}
  });
  let touch=null;
  canvas.addEventListener('pointerdown',e=>{
    if(!playing||paused||introActive||!e.isPrimary||e.button!==0)return;
    touch={id:e.pointerId,x:e.clientX,y:e.clientY};
    if(canvas.hasPointerCapture(e.pointerId)===false&&e.isTrusted)canvas.setPointerCapture(e.pointerId);
  });
  function swipe(e){
    if(!touch||e.pointerId!==touch.id)return;
    const dx=e.clientX-touch.x,dy=e.clientY-touch.y;
    if(Math.max(Math.abs(dx),Math.abs(dy))<7)return;
    if(Math.abs(dx)>Math.abs(dy))turn(Math.sign(dx),0);
    else turn(0,Math.sign(dy));
    touch.x=e.clientX;touch.y=e.clientY;
  }
  // Use the earliest available movement event without processing a swipe twice.
  const moveEvent=window.isSecureContext && 'onpointerrawupdate' in window
    ? 'pointerrawupdate' : 'pointermove';
  canvas.addEventListener(moveEvent,swipe,{passive:true});
  const release=e=>{if(touch?.id===e.pointerId)touch=null;};
  canvas.addEventListener('pointerup',e=>{swipe(e);release(e);});
  canvas.addEventListener('pointercancel',release);
  canvas.addEventListener('lostpointercapture',release);
  function suspend(){if(playing&&!paused&&!introActive)pause();}
  window.addEventListener('cali29:snake-hide',suspend);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend();else if(!panel.hidden)void refresh();});
  window.addEventListener('cali29:snake-show',()=>{draw();void refresh();});
  setInterval(()=>{
    if(panel.hidden||document.hidden)return;
    if(!state || start.disabled && !playing && !busy && state.lives>0){void refresh();return;}
    if(state?.next_life_at){const seconds=Math.max(0,Math.ceil((new Date(state.next_life_at)-Date.now())/1000));
      $('#snakeRecharge').textContent=seconds?'Prochaine vie dans '+Math.floor(seconds/60)+' min '+String(seconds%60).padStart(2,'0')+' s':'Recharge disponible';
      if(!seconds)void refresh();
    }else $('#snakeRecharge').textContent='Vies complètes';
    if(!playing)void ranking().catch(()=>{});
  },15000);
  let rankingChannel=null;
  function subscribeRanking(){
    if(rankingChannel||typeof supabaseClient==='undefined')return;
    rankingChannel=supabaseClient.channel('cali29-snake-ranking')
      .on('postgres_changes',{event:'*',schema:'public',table:'snake_records'},()=>{void ranking().catch(()=>{});})
      .subscribe();
  }
  window.addEventListener('cali29:snake-show',subscribeRanking);
  window.addEventListener('pagehide',()=>{if(rankingChannel){void supabaseClient.removeChannel(rankingChannel);rankingChannel=null;}});
  body=[[7,9],[6,9],[5,9]];draw();
})();
