(() => {
  'use strict';
  const canvas = document.querySelector('#scene');
  const ctx = canvas.getContext('2d');
  const $ = (s) => document.querySelector(s);
  const ui = {
    start: $('#start-screen'), upgrade: $('#upgrade-screen'), over: $('#game-over'),
    startBtn: $('#start-btn'), resume: $('#resume-btn'), pause: $('#pause-btn'), upgradeOptions: $('#upgrade-options'),
    wave: $('#wave-number'), waveStatus: $('#wave-status'), gate: $('#gate-fill'), gatePct: $('#gate-percent'),
    health: $('#health-fill'), healthVal: $('#health-value'), level: $('#level-value'), xp: $('#xp-label'), xpFill: $('#xp-fill'),
    enemies: $('#enemy-count'), threats: [...document.querySelectorAll('.threat-pips i')], xpPool: $('#upgrade-xp'),
    toast: $('#toast'), crosshair: $('#crosshair'),
  };
  const rand = (a,b) => a + Math.random() * (b-a);
  const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
  const state = {
    running:false, paused:true, ended:false, last:0, time:0, wave:1, waveSpawned:0, waveTotal:0,
    spawnTimer:0, intermission:0, enemies:[], bolts:[], particles:[], kills:0, gate:100,
    xp:0, level:1, xpNext:30, health:100, maxHealth:100, spells:{ember:1,frost:0},
    selected:'ember', player:{x:0,z:10}, keys:{}, movement:{x:0,y:0}, pointer:{x:innerWidth/2,y:innerHeight*.48},
    audio:false, audioCtx:null, cameraShake:0, toastTimer:0, mobileCast:false,
  };
  let W=innerWidth,H=innerHeight,DPR=1;
  function resize(){DPR=Math.min(devicePixelRatio||1,2);W=innerWidth;H=innerHeight;canvas.width=Math.floor(W*DPR);canvas.height=Math.floor(H*DPR);ctx.setTransform(DPR,0,0,DPR,0,0);}
  addEventListener('resize',resize); resize();
  function setAim(x,y){state.pointer={x:clamp(x,12,W-12),y:clamp(y,70,H-100)};ui.crosshair.style.left=`${state.pointer.x}px`;ui.crosshair.style.top=`${state.pointer.y}px`;}
  function showToast(message){ui.toast.textContent=message;ui.toast.classList.add('show');state.toastTimer=1.6;}
  function beep(freq=360,duration=.08,type='sine',volume=.035){
    if(!state.audio)return;
    try{state.audioCtx ||= new (window.AudioContext||window.webkitAudioContext)();const o=state.audioCtx.createOscillator(),g=state.audioCtx.createGain();o.type=type;o.frequency.value=freq;g.gain.setValueAtTime(volume,state.audioCtx.currentTime);g.gain.exponentialRampToValueAtTime(.001,state.audioCtx.currentTime+duration);o.connect(g);g.connect(state.audioCtx.destination);o.start();o.stop(state.audioCtx.currentTime+duration);}catch(_){ }
  }
  function project(x,z){const depth=Math.max(1.05,state.player.z-z);const focal=Math.min(W*.78,760);const scale=focal/depth;return{x:W/2+(x-state.player.x)*scale,y:H*.315+scale*1.12,scale,depth};}
  function reset(){
    Object.assign(state,{running:true,paused:false,ended:false,last:performance.now(),time:0,wave:1,waveSpawned:0,waveTotal:7,spawnTimer:.8,intermission:0,enemies:[],bolts:[],particles:[],kills:0,gate:100,xp:0,level:1,xpNext:30,health:100,maxHealth:100,spells:{ember:1,frost:0},selected:'ember',cameraShake:0});
    state.player.x=0;state.player.z=10;state.keys={};state.movement={x:0,y:0};state.pointer={x:W/2,y:H*.48};setAim(state.pointer.x,state.pointer.y);ui.start.classList.remove('visible');ui.over.classList.remove('visible');ui.upgrade.classList.remove('visible');updateHUD();
  }
  function spawnEnemy(alpha=false){
    const side=Math.random()<.5?-1:1;
    state.enemies.push({x:rand(-5.4,5.4),z:rand(-.15,1.3),hp:alpha?8+state.wave*1.25:2+Math.floor(state.wave*.22),maxHp:alpha?8+state.wave*1.25:2+Math.floor(state.wave*.22),alpha,speed:alpha?rand(.32,.43):rand(.38,.57),attack:rand(.3,1),targetX:side*5,hit:0,attackFlash:0,seed:Math.random()*100});
    if(alpha)showToast('ALPHA BREACHER · A MONSTER EMERGES');
  }
  function beginWave(){state.wave++;state.waveSpawned=0;state.waveTotal=6+state.wave*2;state.spawnTimer=1.1;state.intermission=0;showToast(`WAVE ${String(state.wave).padStart(2,'0')} · THE HORDE GROWS`);}
  function openUpgrades(){if(!state.running||state.ended)return;state.paused=true;renderUpgrades();ui.upgrade.classList.add('visible');}
  function closeUpgrades(){ui.upgrade.classList.remove('visible');if(state.running&&!state.ended){state.paused=false;state.last=performance.now();}}
  function levelCost(){return 30+(state.level-1)*18;}
  function renderUpgrades(){
    ui.xpPool.textContent=state.xp;
    const options=[
      {id:'level',icon:'✧',name:`WARDEN · LEVEL ${state.level+1}`,desc:`+25 max vitality, restore 25 health. Alpha zombie joins the hunt.`,cost:levelCost(),kind:'durability'},
      {id:'ember',icon:'✹',name:`EMBERBOLT · LEVEL ${state.spells.ember+1}`,desc:`Wider blast · ${Math.round((1+state.spells.ember*.75)*100)}% → ${Math.round((1+(state.spells.ember+1)*.75)*100)} damage.`,cost:22+state.spells.ember*15,kind:'spell'},
      {id:'frost',icon:'❄',name:state.spells.frost?`GLACIAL BURST · LEVEL ${state.spells.frost+1}`:'UNLOCK · GLACIAL BURST',desc:state.spells.frost?`Broader frost nova · stronger area damage and slow.`:'Unlock an icy area spell. Its blast grows with every upgrade.',cost:state.spells.frost?28+state.spells.frost*17:40,kind:'spell',locked:state.level<2},
    ];
    ui.upgradeOptions.innerHTML='';
    options.forEach(o=>{const b=document.createElement('button');b.className='upgrade-option';b.disabled=state.xp<o.cost||o.locked;b.innerHTML=`<span class="option-icon">${o.icon}</span><span class="option-main"><b>${o.name}${o.locked?' · NEED LEVEL 2':''}</b><small>${o.desc}</small></span><span class="option-price">${o.cost} XP</span>`;b.addEventListener('click',()=>buyUpgrade(o));ui.upgradeOptions.append(b);});
  }
  function buyUpgrade(option){
    if(state.xp<option.cost||option.locked)return;
    state.xp-=option.cost;
    if(option.id==='level'){
      state.level++;state.maxHealth+=25;state.health=Math.min(state.maxHealth,state.health+25);state.xpNext=30+(state.level-1)*12;spawnEnemy(true);showToast(`WARDEN LEVEL ${state.level} · VITALITY RESTORED`);beep(540,.3,'triangle');
    }else if(option.id==='ember'){state.spells.ember++;showToast(`EMBERBOLT LEVEL ${state.spells.ember} · BLAST EXPANDED`);beep(480,.18,'triangle');}
    else{state.spells.frost++;state.selected='frost';showToast(state.spells.frost===1?'GLACIAL BURST LEARNED':'GLACIAL BURST ENHANCED');beep(660,.25,'sine');}
    updateHUD();renderUpgrades();
  }
  function selectSpell(spell){if(spell==='frost'&&!state.spells.frost){showToast(`GLACIAL BURST · UNLOCK AT WARDEN LEVEL 2`);return;}state.selected=spell;document.querySelectorAll('.spell-card').forEach(b=>b.classList.toggle('active',b.dataset.spell===spell));}
  function updateHUD(){
    ui.wave.textContent=String(state.wave).padStart(2,'0');ui.gate.style.width=`${state.gate}%`;ui.gatePct.textContent=`${Math.ceil(state.gate)}%`;ui.health.style.width=`${state.health/state.maxHealth*100}%`;ui.healthVal.textContent=Math.ceil(state.health);ui.level.textContent=String(state.level).padStart(2,'0');ui.xp.textContent=`${state.xp} / ${state.xpNext} XP`;ui.xpFill.style.width=`${Math.min(100,state.xp/Math.max(1,state.xpNext)*100)}%`;ui.enemies.textContent=state.enemies.length;
    $('#ember-level').textContent=`LV. ${state.spells.ember} · ${state.spells.ember<3?'SINGLE TARGET':'WIDE BLAST'}`;
    const frost=$('.spell-card[data-spell="frost"]');frost.classList.toggle('locked',!state.spells.frost);$('#frost-level').textContent=state.spells.frost?`LV. ${state.spells.frost} · AREA BLAST`:`LOCKED · WARDEN LV. 2`;
    const gateNear=state.enemies.filter(e=>e.z>5.6&&!isPlayerThreat(e)).length;const threat=Math.min(5,Math.ceil(gateNear/2));ui.threats.forEach((p,i)=>p.classList.toggle('on',i<threat));
  }
  function isPlayerThreat(e){return Math.hypot(e.x-state.player.x,9.25-e.z)<3.15;}
  function addParticle(x,y,color,n=8,power=90){for(let i=0;i<n;i++)state.particles.push({x,y,vx:rand(-power,power),vy:rand(-power,power),life:rand(.25,.65),max:.65,color,size:rand(1.5,4)});}
  function attack(){
    if(!state.running||state.paused||state.ended)return;
    const frost=state.selected==='frost';const level=frost?state.spells.frost:state.spells.ember;if(!level)return;
    const targetX=state.pointer.x,targetY=state.pointer.y;
    const candidates=state.enemies.map(e=>({e,p:project(e.x,e.z)})).filter(o=>Math.abs(o.p.x-targetX)<Math.max(12,o.p.scale*.34)&&Math.abs(o.p.y-o.p.scale*1.12*.55-targetY)<Math.max(22,o.p.scale*.48)).sort((a,b)=>a.p.depth-b.p.depth);
    const chosen=candidates[0];const radius=frost?(.65+level*.38):(.22+Math.max(0,level-1)*.25);const damage=frost?2.8+level*1.25:2.4+level*.95;
    const color=frost?'#8be7ee':'#ffb35f';
    if(chosen){
      const cx=chosen.e.x,cz=chosen.e.z;
      for(const e of [...state.enemies])if(Math.hypot(e.x-cx,(e.z-cz)*.72)<=radius+0.12){e.hp-=damage;e.hit=.18;if(frost){e.speed*=.68;setTimeout(()=>{if(e.speed<.56)e.speed=Math.min(.56,e.speed*1.42);},1000);}if(e.hp<=0)killEnemy(e);}
      const p=project(cx,cz);addParticle(p.x,p.y-p.scale*.7,color,18,140);state.bolts.push({x1:W*.78,y1:H*.93,x2:p.x,y2:p.y-p.scale*.65,color,life:.16,max:.16});state.cameraShake=.07;
    }else{
      const x=targetX,y=targetY;state.bolts.push({x1:W*.78,y1:H*.93,x2:x,y2:y,color,life:.13,max:.13});addParticle(x,y,color,5,45);
    }
    beep(frost?240:170,.12,frost?'sine':'sawtooth',.045);
    const cross=ui.crosshair;cross.style.transform='translate(-50%,-50%) scale(1.35)';setTimeout(()=>cross.style.transform='translate(-50%,-50%) scale(1)',90);
  }
  function killEnemy(enemy){const i=state.enemies.indexOf(enemy);if(i<0)return;state.enemies.splice(i,1);state.kills++;const reward=enemy.alpha?18:8;state.xp+=reward;const p=project(enemy.x,enemy.z);addParticle(p.x,p.y-p.scale*.5,enemy.alpha?'#f0aa68':'#b8c792',enemy.alpha?22:12,120);showToast(enemy.alpha?`ALPHA SLAIN · +${reward} ESSENCE`:`+${reward} ESSENCE`);beep(enemy.alpha?105:270,.13,'triangle');if(state.xp>=state.xpNext)showToast('ESSENCE GATHERED · [U] CHOOSE AN UPGRADE');updateHUD();}
  function damagePlayer(amount){state.health-=amount;state.cameraShake=.22;beep(95,.15,'sawtooth',.05);if(state.health<=0){state.health=0;endGame('The warden fell. The gate could not hold.');}updateHUD();}
  function damageGate(amount){state.gate=Math.max(0,state.gate-amount);state.cameraShake=.16;if(state.gate<=0)endGame('The main gate splintered. The kingdom is lost.');updateHUD();}
  function endGame(text){state.ended=true;state.paused=true;$('#ending-copy').textContent=text;$('#run-stats').innerHTML=`<span><b>${state.wave}</b><small>WAVES</small></span><span><b>${state.kills}</b><small>UNDEAD SLAIN</small></span><span><b>${state.level}</b><small>WARDEN LEVEL</small></span>`;ui.over.classList.add('visible');}
  function update(dt){
    if(!state.running||state.paused||state.ended)return;
    state.time+=dt;
    const speed=4.2*dt;
    const moveX=state.movement.x+(state.keys.KeyD||state.keys.ArrowRight?1:0)-(state.keys.KeyA||state.keys.ArrowLeft?1:0);
    const moveY=state.movement.y+(state.keys.KeyS||state.keys.ArrowDown?1:0)-(state.keys.KeyW||state.keys.ArrowUp?1:0);
    state.player.x=clamp(state.player.x+clamp(moveX,-1,1)*speed,-5.2,5.2);
    // The warden can reposition around the gate, but cannot leave the defensive line.
    state.player.z=clamp(state.player.z+clamp(moveY,-1,1)*speed*.35,9.1,10.8);
    if(state.waveSpawned<state.waveTotal){state.spawnTimer-=dt;if(state.spawnTimer<=0){spawnEnemy();state.waveSpawned++;state.spawnTimer=Math.max(.48,1.35-state.wave*.035)+rand(0,.35);}}
    state.enemies.forEach(e=>{
      e.hit=Math.max(0,e.hit-dt);e.attackFlash=Math.max(0,e.attackFlash-dt);
      const playerDistance=Math.hypot(e.x-state.player.x,9.25-e.z);
      const chasingPlayer=playerDistance<4.2;
      if(chasingPlayer)e.targetX=state.player.x;
      else e.targetX+=(0-e.targetX)*dt*.36;
      const dx=e.targetX-e.x;e.x+=clamp(dx,-1,1)*e.speed*dt;
      if(chasingPlayer&&playerDistance<1.38){e.attack-=dt;if(e.attack<=0){damagePlayer(e.alpha?13:7);e.attack=.9; e.attackFlash=.22;}}
      else if(!chasingPlayer&&e.z>8.1){e.attack-=dt;if(e.attack<=0){damageGate(e.alpha?9:5);e.attack=1.05;e.attackFlash=.28;}}
      else {e.z+=e.speed*dt;if(chasingPlayer&&e.z>8.95)e.z=8.95;}
    });
    state.bolts=state.bolts.filter(b=>(b.life-=dt)>0);state.particles=state.particles.filter(p=>{p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=75*dt;p.vx*=.98;return p.life>0;});
    state.cameraShake=Math.max(0,state.cameraShake-dt);if(state.toastTimer>0){state.toastTimer-=dt;if(state.toastTimer<=0)ui.toast.classList.remove('show');}
    if(state.waveSpawned>=state.waveTotal&&state.enemies.length===0){state.intermission+=dt;ui.waveStatus.textContent=state.intermission<3?'BREACH HELD':'NEXT WAVE INCOMING';if(state.intermission>4)beginWave();}else ui.waveStatus.textContent=state.waveSpawned<state.waveTotal?'THE DEAD APPROACH':'CLEAR THE BREACH';
    updateHUD();
  }
  function path(points,fill,stroke=null,width=1){ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill();}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}}
  function drawBackground(){
    const sky=ctx.createLinearGradient(0,0,0,H*.68);sky.addColorStop(0,'#131d23');sky.addColorStop(.52,'#394143');sky.addColorStop(1,'#715e48');ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);
    const moonX=W*.73,moonY=H*.19;const moon=ctx.createRadialGradient(moonX,moonY,2,moonX,moonY,80);moon.addColorStop(0,'rgba(246,219,167,.34)');moon.addColorStop(1,'rgba(246,219,167,0)');ctx.fillStyle=moon;ctx.fillRect(moonX-85,moonY-85,170,170);ctx.beginPath();ctx.arc(moonX,moonY,17,0,Math.PI*2);ctx.fillStyle='#ddcfad';ctx.fill();ctx.beginPath();ctx.arc(moonX+7,moonY-5,16,0,Math.PI*2);ctx.fillStyle='#273136';ctx.fill();
    // distant mountains and pine line
    path([[0,H*.41],[W*.12,H*.3],[W*.2,H*.39],[W*.34,H*.27],[W*.46,H*.4],[W*.61,H*.31],[W*.73,H*.4],[W*.88,H*.29],[W,H*.38],[W,H*.56],[0,H*.56]],'#263234');
    ctx.fillStyle='#172223';for(let i=0;i<42;i++){let x=i*W/41+Math.sin(i*81)*13;let h=H*(.07+(Math.sin(i*14)*.5+.5)*.11);const y=H*.43;path([[x-18,y],[x,y-h],[x+19,y]],'#172223');}
    // moonlit clouds
    for(let i=0;i<7;i++){const x=((i*203+state.time*3)% (W+160))-80,y=H*(.18+(i%3)*.07);ctx.fillStyle=`rgba(136,147,143,${.025+(i%2)*.015})`;ctx.beginPath();ctx.ellipse(x,y,95,13,0,0,Math.PI*2);ctx.fill();}
    // ground
    const ground=ctx.createLinearGradient(0,H*.43,0,H);ground.addColorStop(0,'#3f4035');ground.addColorStop(.32,'#252b25');ground.addColorStop(1,'#151c1b');ctx.fillStyle=ground;ctx.fillRect(0,H*.42,W,H*.58);
    // broad worn road converge to gate
    path([[W*.485,H*.405],[W*.515,H*.405],[W*.88,H],[W*.08,H]],'#454335');path([[W*.497,H*.405],[W*.503,H*.405],[W*.55,H],[W*.45,H]],'rgba(198,166,107,.13)');
    // road ruts / stones perspective
    for(let i=0;i<9;i++){const z=(i/8)*8.8;const py=project(0,z).y;const s=project(0,z).scale;const width=s*4.4;ctx.strokeStyle=`rgba(207,187,143,${.06+i*.006})`;ctx.lineWidth=Math.max(1,s*.012);ctx.beginPath();ctx.moveTo(W/2-width,py);ctx.lineTo(W/2+width,py);ctx.stroke();}
    // ruined walls around gate
    const gy=H*.39;ctx.fillStyle='#343a35';ctx.fillRect(W*.365,gy-H*.12,W*.27,H*.15);ctx.fillStyle='#4b4c42';ctx.fillRect(W*.39,gy-H*.17,W*.22,H*.17);
    ctx.fillStyle='#343b36';ctx.fillRect(W*.39,gy-H*.21,W*.047,H*.12);ctx.fillRect(W*.563,gy-H*.21,W*.047,H*.12);
    for(let i=0;i<7;i++){const x=W*.39+i*W*.034;ctx.fillRect(x,gy-H*.225,W*.019,H*.025);}
    // gate arch
    const gx=W/2,gw=W*.095,gh=H*.122;ctx.fillStyle='#202722';ctx.fillRect(gx-gw/2,gy-gh,gw,gh);ctx.beginPath();ctx.arc(gx,gy-gh,gw/2,Math.PI,0);ctx.fill();ctx.fillStyle='#49392d';ctx.fillRect(gx-gw*.42,gy-gh*.85,gw*.84,gh*.85);ctx.beginPath();ctx.arc(gx,gy-gh*.85,gw*.42,Math.PI,0);ctx.fill();
    ctx.strokeStyle='#7d6848';ctx.lineWidth=2;for(let i=-3;i<=3;i++){const x=gx+i*gw*.12;ctx.beginPath();ctx.moveTo(x,gy-gh*.78);ctx.lineTo(x,gy);ctx.stroke();}ctx.beginPath();ctx.moveTo(gx-gw*.41,gy-gh*.46);ctx.lineTo(gx+gw*.41,gy-gh*.46);ctx.stroke();
    ctx.fillStyle='#dcae61';ctx.fillRect(gx-2,gy-gh*.57,4,4);ctx.shadowColor='#dbad5c';ctx.shadowBlur=14;ctx.beginPath();ctx.arc(gx,gy-gh*.56,2,0,7);ctx.fill();ctx.shadowBlur=0;
    // broken wall towers / torches
    for(const side of [-1,1]){const x=W/2+side*W*.18;ctx.fillStyle='#44483e';ctx.fillRect(x-W*.026,gy-H*.24,W*.052,H*.24);ctx.fillStyle='#545348';ctx.fillRect(x-W*.033,gy-H*.26,W*.066,H*.03);ctx.fillStyle='#d7964f';ctx.shadowColor='#ec9e48';ctx.shadowBlur=18;ctx.beginPath();ctx.ellipse(x,gy-H*.19,3,7,0,0,7);ctx.fill();ctx.shadowBlur=0;}
    // foreground terrain silhouettes
    path([[0,H*.72],[W*.06,H*.68],[W*.1,H*.73],[W*.16,H*.69],[W*.24,H*.75],[W*.3,H*.71],[W*.36,H*.78],[0,H*.84]],'#1b2421');path([[W,H*.74],[W*.92,H*.69],[W*.85,H*.74],[W*.78,H*.7],[W*.7,H*.78],[W*.63,H*.72],[W,H*.85]],'#1b2421');
  }
  function drawZombie(e){
    const p=project(e.x,e.z);if(p.x<-p.scale*2||p.x>W+p.scale*2||p.y>H+p.scale*2)return;
    const s=p.scale,base=p.y,bodyH=s*1.05,bodyW=s*.43;const bob=Math.sin(state.time*4+e.seed)*s*.018;
    ctx.save();ctx.translate(p.x,base+bob);
    ctx.fillStyle='rgba(6,9,8,.45)';ctx.beginPath();ctx.ellipse(0,0,bodyW*.8,Math.max(2,s*.09),0,0,Math.PI*2);ctx.fill();
    if(e.alpha){ctx.fillStyle='rgba(231,91,58,.15)';ctx.beginPath();ctx.ellipse(0,-bodyH*.56,bodyW*1.7,bodyH*.8,0,0,7);ctx.fill();}
    const shade=e.hit?'#b8d7a2':e.alpha?'#5c4a3c':'#40534a';
    ctx.strokeStyle=e.alpha?'#41362f':'#293a34';ctx.lineWidth=Math.max(2,s*.115);ctx.lineCap='round';
    const stride=Math.sin(state.time*5+e.seed)*s*.095;
    ctx.beginPath();ctx.moveTo(-bodyW*.25,-bodyH*.27);ctx.lineTo(-bodyW*.3+stride,-bodyH*.03);ctx.moveTo(bodyW*.25,-bodyH*.27);ctx.lineTo(bodyW*.34-stride,-bodyH*.02);ctx.stroke();
    path([[-bodyW*.44,-bodyH*.82],[-bodyW*.27,-bodyH*.94],[bodyW*.24,-bodyH*.91],[bodyW*.43,-bodyH*.76],[bodyW*.33,-bodyH*.31],[bodyW*.23,-bodyH*.25],[-bodyW*.3,-bodyH*.29],[-bodyW*.42,-bodyH*.49]],shade,e.alpha?'#ab7653':'#63715a',Math.max(1,s*.017));
    ctx.fillStyle=e.alpha?'#342f2c':'#26332f';path([[-bodyW*.38,-bodyH*.64],[-bodyW*.05,-bodyH*.53],[bodyW*.03,-bodyH*.28],[-bodyW*.31,-bodyH*.27]],ctx.fillStyle);
    ctx.strokeStyle=e.alpha?'#a77b51':'#7b9070';ctx.lineWidth=Math.max(1,s*.018);ctx.beginPath();ctx.moveTo(-bodyW*.1,-bodyH*.77);ctx.lineTo(bodyW*.17,-bodyH*.57);ctx.moveTo(bodyW*.13,-bodyH*.78);ctx.lineTo(-bodyW*.04,-bodyH*.62);ctx.stroke();
    ctx.strokeStyle=e.alpha?'#765643':'#68795f';ctx.lineWidth=Math.max(2,s*.095);ctx.beginPath();ctx.moveTo(-bodyW*.35,-bodyH*.74);ctx.lineTo(-bodyW*.65,-bodyH*.57);ctx.lineTo(-bodyW*.76,-bodyH*.4);ctx.moveTo(bodyW*.35,-bodyH*.75);ctx.lineTo(bodyW*.62,-bodyH*.56);ctx.lineTo(bodyW*.72,-bodyH*.42);ctx.stroke();
    ctx.fillStyle=e.alpha?'#8a6549':'#708064';ctx.beginPath();ctx.ellipse(0,-bodyH*.98,bodyW*.3,bodyH*.2,0,0,7);ctx.fill();ctx.fillStyle='#252a25';ctx.fillRect(-bodyW*.2,-bodyH*.94,bodyW*.4,bodyH*.07);
    ctx.fillStyle=e.alpha?'#ff8b57':'#efbd6e';ctx.shadowColor=ctx.fillStyle;ctx.shadowBlur=s*.13;ctx.fillRect(-bodyW*.16,-bodyH*1.005,Math.max(1,s*.045),Math.max(1,s*.035));ctx.fillRect(bodyW*.08,-bodyH*1.005,Math.max(1,s*.045),Math.max(1,s*.035));ctx.shadowBlur=0;
    if(e.alpha){ctx.fillStyle='#c48b51';path([[-bodyW*.22,-bodyH*1.1],[-bodyW*.48,-bodyH*1.27],[-bodyW*.12,-bodyH*1.19]],ctx.fillStyle);path([[bodyW*.18,-bodyH*1.1],[bodyW*.45,-bodyH*1.3],[bodyW*.09,-bodyH*1.19]],ctx.fillStyle);ctx.strokeStyle='#c99155';ctx.lineWidth=Math.max(2,s*.04);ctx.beginPath();ctx.arc(0,-bodyH*.98,bodyW*.46,Math.PI*1.05,Math.PI*1.95);ctx.stroke();}
    if(e.alpha&&e.hp<e.maxHp){ctx.fillStyle='rgba(12,14,13,.72)';ctx.fillRect(-bodyW*.65,-bodyH*1.38,bodyW*1.3,Math.max(2,s*.035));ctx.fillStyle='#df7856';ctx.fillRect(-bodyW*.65,-bodyH*1.38,bodyW*1.3*e.hp/e.maxHp,Math.max(2,s*.035));}
    if(e.attackFlash>0){ctx.strokeStyle='rgba(255,151,108,.8)';ctx.lineWidth=Math.max(1,s*.035);ctx.beginPath();ctx.arc(0,-bodyH*.5,bodyW*.78,0,7);ctx.stroke();}
    ctx.restore();
  }
  function drawWeapon(){
    const pulse=Math.sin(state.time*3)*2;const x=W*.82,y=H*1.04;ctx.save();ctx.translate(x,y);ctx.rotate(-.27);
    ctx.fillStyle='#34302a';ctx.beginPath();ctx.moveTo(-W*.04,0);ctx.lineTo(-W*.012,-H*.27);ctx.lineTo(W*.004,-H*.28);ctx.lineTo(W*.017,0);ctx.closePath();ctx.fill();
    ctx.strokeStyle='#9e784b';ctx.lineWidth=Math.max(3,W*.006);ctx.beginPath();ctx.moveTo(-W*.005,-H*.25);ctx.lineTo(W*.005,-H*.4);ctx.stroke();
    const color=state.selected==='frost'?'#9ae8e9':'#ffb05b';ctx.shadowColor=color;ctx.shadowBlur=25;ctx.fillStyle=color;ctx.beginPath();ctx.arc(0,-H*.41+pulse*.35,Math.max(7,W*.012),0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;
    ctx.fillStyle='rgba(245,184,106,.22)';ctx.beginPath();ctx.ellipse(-W*.013,-H*.34,W*.035,H*.11,-.3,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#263430';ctx.beginPath();ctx.moveTo(-W*.075,-H*.02);ctx.lineTo(-W*.053,-H*.16);ctx.lineTo(W*.014,-H*.16);ctx.lineTo(W*.06,H*.03);ctx.fill();ctx.strokeStyle='#8c7555';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-W*.05,-H*.15);ctx.lineTo(W*.01,-H*.15);ctx.stroke();ctx.restore();
  }
  function render(){
    const shake=state.cameraShake?rand(-state.cameraShake*12,state.cameraShake*12):0;ctx.save();ctx.translate(shake,shake*.45);drawBackground();
    [...state.enemies].sort((a,b)=>a.z-b.z).forEach(drawZombie);
    state.bolts.forEach(b=>{ctx.globalAlpha=b.life/b.max;ctx.strokeStyle=b.color;ctx.shadowColor=b.color;ctx.shadowBlur=18;ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(b.x1,b.y1);ctx.lineTo(b.x2,b.y2);ctx.stroke();ctx.globalAlpha=1;ctx.shadowBlur=0;});
    state.particles.forEach(p=>{ctx.globalAlpha=Math.max(0,p.life/p.max);ctx.fillStyle=p.color;ctx.shadowColor=p.color;ctx.shadowBlur=8;ctx.beginPath();ctx.arc(p.x,p.y,p.size,0,Math.PI*2);ctx.fill();});ctx.globalAlpha=1;ctx.shadowBlur=0;drawWeapon();ctx.restore();
  }
  function frame(now){const dt=Math.min(.04,(now-state.last)/1000||0);state.last=now;update(dt);render();requestAnimationFrame(frame);}
  requestAnimationFrame(frame);
  canvas.addEventListener('pointermove',e=>{if(e.pointerType!=='touch')setAim(e.clientX,e.clientY);});
  canvas.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch'){setAim(e.clientX,e.clientY);attack();}});
  document.addEventListener('keydown',e=>{
    if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();state.keys[e.code]=true;if(e.repeat)return;
    if(e.code==='KeyU'){if(ui.upgrade.classList.contains('visible'))closeUpgrades();else openUpgrades();}
    if(e.code==='Escape'){if(ui.upgrade.classList.contains('visible'))closeUpgrades();else if(state.running&&!state.ended)openUpgrades();}
    if(e.code==='Digit1')selectSpell('ember');if(e.code==='Digit2')selectSpell('frost');if(e.code==='Space')attack();
  });
  document.addEventListener('keyup',e=>{state.keys[e.code]=false;});
  document.querySelectorAll('.spell-card').forEach(b=>b.addEventListener('click',()=>selectSpell(b.dataset.spell)));
  ui.startBtn.addEventListener('click',reset);$('#restart-btn').addEventListener('click',reset);
  ui.resume.addEventListener('click',closeUpgrades);ui.pause.addEventListener('click',()=>ui.upgrade.classList.contains('visible')?closeUpgrades():openUpgrades());
  $('#sound-btn').addEventListener('click',e=>{state.audio=!state.audio;e.currentTarget.textContent=state.audio?'♫':'♩';if(state.audio)beep(540,.08);});
  $('#mobile-cast').addEventListener('pointerdown',e=>{e.preventDefault();attack();});
  $('#mobile-menu').addEventListener('pointerdown',e=>{e.preventDefault();ui.upgrade.classList.contains('visible')?closeUpgrades():openUpgrades();});
  const moveStick=$('#move-stick'),stickKnob=$('#stick-knob');let movePointer=null;
  function updateMoveStick(e){const r=moveStick.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),limit=r.width*.34,len=Math.hypot(dx,dy),scale=len>limit?limit/len:1;const x=dx*scale,y=dy*scale;stickKnob.style.transform=`translate(${x}px,${y}px)`;state.movement={x:x/limit,y:y/limit};}
  moveStick.addEventListener('pointerdown',e=>{e.preventDefault();movePointer=e.pointerId;moveStick.setPointerCapture(e.pointerId);updateMoveStick(e);});
  moveStick.addEventListener('pointermove',e=>{if(e.pointerId===movePointer)updateMoveStick(e);});
  function releaseMove(e){if(e.pointerId!==movePointer)return;movePointer=null;state.movement={x:0,y:0};stickKnob.style.transform='translate(0,0)';}
  ['pointerup','pointercancel','lostpointercapture'].forEach(ev=>moveStick.addEventListener(ev,releaseMove));
  const lookZone=$('#look-zone');let lookPointer=null,lookX=0,lookY=0;
  lookZone.addEventListener('pointerdown',e=>{e.preventDefault();lookPointer=e.pointerId;lookX=e.clientX;lookY=e.clientY;lookZone.setPointerCapture(e.pointerId);});
  lookZone.addEventListener('pointermove',e=>{if(e.pointerId!==lookPointer)return;const dx=e.clientX-lookX,dy=e.clientY-lookY;lookX=e.clientX;lookY=e.clientY;setAim(state.pointer.x+dx*1.25,state.pointer.y+dy*1.25);});
  ['pointerup','pointercancel','lostpointercapture'].forEach(ev=>lookZone.addEventListener(ev,e=>{if(e.pointerId===lookPointer)lookPointer=null;}));
  updateHUD();
})();
