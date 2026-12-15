(() => {
  'use strict';
  const $=s=>document.querySelector(s);
  const canvas=$('#snakeCanvas'),ctx=canvas.getContext('2d');
  const panel=$('#snakeGame'),status=$('#snakeStatus'),start=$('#snakeStart');
  const W=24,H=18,S=24;
  canvas.width=W*S;canvas.height=H*S;
  let state=null,run=null,body=[],dir=[1,0],next=[1,0],food=null,score=0,level=1;
  let playing=false,paused=false,timer=null,tick=0,obstacles=[],queued=false,busy=false;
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
  function draw(){
    ctx.fillStyle='#0c1025';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.strokeStyle='#282342';ctx.lineWidth=1;
    for(let x=0;x<=W;x++){ctx.beginPath();ctx.moveTo(x*S,0);ctx.lineTo(x*S,H*S);ctx.stroke();}
    for(let y=0;y<=H;y++){ctx.beginPath();ctx.moveTo(0,y*S);ctx.lineTo(W*S,y*S);ctx.stroke();}
    for(const o of obstacles){
      const x=o.x*S,y=o.y*S,age=tick-o.born;
      ctx.globalAlpha=age<6?0.35+0.1*age:1;
      ctx.fillStyle=o.kind==='collapse'?'#6c3e9d':'#ce57ec';ctx.fillRect(x+2,y+3,S-4,S-6);
      ctx.strokeStyle='#f6bcff';ctx.strokeRect(x+2,y+3,S-4,S-6);
      ctx.strokeStyle='#361a53';ctx.lineWidth=2;ctx.beginPath();
      if(o.kind==='collapse'){ctx.moveTo(x+7,y+3);ctx.lineTo(x+13,y+11);ctx.lineTo(x+9,y+20);}
      else{ctx.moveTo(x+5,y+18);ctx.lineTo(x+16,y+5);}
      ctx.stroke();ctx.lineWidth=1;ctx.globalAlpha=1;
    }
    if(food){ctx.save();ctx.shadowColor='#f264ff';ctx.shadowBlur=15;ctx.fillStyle='#fa86ff';ctx.beginPath();ctx.arc((food[0]+.5)*S,(food[1]+.5)*S,7,0,Math.PI*2);ctx.fill();ctx.restore();}
    body.forEach(([x,y],i)=>{
      ctx.save();ctx.fillStyle=i===0?'#dca1ff':`hsl(${275-i*2},85%,${62-Math.min(i,25)*.5}%)`;
      ctx.shadowColor='#ad4cff';ctx.shadowBlur=i===0?12:5;
      ctx.beginPath();ctx.roundRect(x*S+2,y*S+2,S-4,S-4,6);ctx.fill();ctx.restore();
      if(i===0){ctx.fillStyle='#241435';ctx.beginPath();ctx.arc(x*S+9,y*S+9,2,0,7);ctx.arc(x*S+16,y*S+9,2,0,7);ctx.fill();}
    });
    $('#snakeScore').textContent=String(score);$('#snakeLevel').textContent=String(level);
  }
  function schedule(){clearTimeout(timer);if(playing&&!paused)timer=setTimeout(step,Math.max(125,245-(level-1)*12));}
  function step(){
    if(!playing||paused)return;
    tick++;dir=next;queued=false;
    const head=[body[0][0]+dir[0],body[0][1]+dir[1]],eat=food&&same(head,food);
    // Collapsing tiles disappear after a warning; barriers remain until their cycle ends.
    obstacles=obstacles.filter(o=>tick-o.born<(o.kind==='collapse'?18:35));
    const blocked=obstacles.some(o=>tick-o.born>=6&&o.x===head[0]&&o.y===head[1]);
    if(head[0]<0||head[0]>=W||head[1]<0||head[1]>=H||blocked||body.slice(0,eat?undefined:-1).some(p=>same(p,head))){void finish();return;}
    body.unshift(head);
    if(eat){score+=10;const newLevel=1+Math.floor(score/50);if(newLevel>level){level=newLevel;addObstacle();if(level>=3)addObstacle();status.textContent='Niveau '+level+' !';}
      placeFood();if(!food){void finish();return;}}
    else body.pop();
    draw();schedule();
  }
  function turn(x,y){if(!playing||paused||queued||x===-dir[0]&&y===-dir[1])return;next=[x,y];queued=true;}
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
    try{updateState(await rpc('snake_state'));await ranking();}
    catch{status.textContent='Jeu temporairement indisponible.';start.disabled=true;}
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
  async function begin(){
    if(busy||playing)return;busy=true;start.disabled=true;
    try{
      const result=await rpc('snake_start');run=result.run_id;updateState(result.state);
      body=[[7,9],[6,9],[5,9]];dir=[1,0];next=[1,0];score=0;level=1;tick=0;obstacles=[];queued=false;
      playing=true;paused=false;placeFood();status.textContent='Partie en cours';$('#snakePause').disabled=false;
      $('#snakePause').textContent='Pause';draw();schedule();
    }catch{status.textContent='Impossible de démarrer. Vérifie tes vies et ta connexion.';await refresh();}
    finally{busy=false;start.disabled=playing||!state?.lives;}
  }
  async function finish(){
    if(!playing)return;playing=false;clearTimeout(timer);busy=true;$('#snakePause').disabled=true;
    const id=run;run=null;status.textContent='Fin de partie · '+score+' points';
    try{const before=state?.best_score;updateState(await rpc('snake_finish',{p_run:id,p_food:score/10}));
      if(score>before)status.textContent='Nouveau record ! '+score+' points';await ranking();}
    catch{status.textContent+=' · Score non enregistré.';}
    finally{busy=false;start.disabled=!state?.lives;}
  }
  function pause(){if(!playing)return;paused=!paused;clearTimeout(timer);$('#snakePause').textContent=paused?'Reprendre':'Pause';if(!paused)schedule();}
  start.onclick=begin;$('#snakePause').onclick=pause;
  document.querySelectorAll('[data-snake-dir]').forEach(b=>b.onclick=()=>turn(...b.dataset.snakeDir.split(',').map(Number)));
  document.addEventListener('keydown',e=>{
    if(panel.hidden||!playing)return;
    const d={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
    if(d){e.preventDefault();turn(...d);}
  });
  let touch=null;
  canvas.addEventListener('touchstart',e=>{touch=[e.touches[0].clientX,e.touches[0].clientY];},{passive:true});
  canvas.addEventListener('touchend',e=>{if(!touch)return;const dx=e.changedTouches[0].clientX-touch[0],dy=e.changedTouches[0].clientY-touch[1];touch=null;
    if(Math.max(Math.abs(dx),Math.abs(dy))<18)return;
    if(Math.abs(dx)>Math.abs(dy))turn(Math.sign(dx),0);else turn(0,Math.sign(dy));},{passive:true});
  function suspend(){if(playing&&!paused)pause();}
  window.addEventListener('cali29:snake-hide',suspend);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend();else if(!panel.hidden)void refresh();});
  window.addEventListener('cali29:snake-show',()=>{draw();void refresh();});
  setInterval(()=>{
    if(panel.hidden||document.hidden)return;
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
