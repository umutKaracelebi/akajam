(function(){
'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const pick=id=>window.ROSTER.find(c=>c.id===id)||window.ROSTER[0];
const STEP=1/60;
const ATTACKS={
 punch:{active:.105,end:.15,duration:.40,whiff:.14,reach:112,force:6,scale:.82},
 kick:{active:.19,end:.27,duration:.57,whiff:.22,reach:135,force:10,scale:1.14}
};
const AI_RANGES={furkan:220,murat:105,sukru:130,utku:145,kaan:170,cevdet:230,berke:115,yagiz:125,kamil:180,ahmet:85,umut:130,eren:100};
const AI_LEVELS={
 easy:{think:.43,attack:.45,evade:.22,guard:.28},
 normal:{think:.23,attack:.68,evade:.45,guard:.48},
 hard:{think:.14,attack:.83,evade:.66,guard:.64}
};
class ArenaGame{
 constructor(canvas,options){
  this.canvas=canvas;this.ctx=canvas.getContext('2d');this.options=options;
  this.c1=typeof options.p1==='string'?pick(options.p1):options.p1;this.c2=typeof options.p2==='string'?pick(options.p2):options.p2;
  this.mode=options.mode||'ai';this.difficulty=options.difficulty||'normal';this.onUpdate=options.onUpdate||(()=>{});this.onEnd=options.onEnd||(()=>{});this.onEvent=options.onEvent||(()=>{});
  this._stopped=true;this.paused=false;this.accumulator=0;this.uiTime=0;this.rngState=37431;
  this.bg=document.createElement('canvas');this.bg.width=960;this.bg.height=540;this.drawBackground(this.bg.getContext('2d'));
 }
 rng(){this.rngState=(this.rngState*1664525+1013904223)>>>0;return this.rngState/4294967296;}
 newFighter(c,x,index){
  return{
   c,x,y:434,vy:0,hp:c.hp,maxHp:c.hp,energy:this.mode==='training'?100:60,face:index===0?1:-1,
   action:'idle',actionTime:0,didHit:false,connected:false,whiff:false,
   hitstun:0,specialCooldown:0,shield:0,frozen:0,slow:0,shadow:0,invulnerable:0,
   dashTime:0,dashCooldown:0,dashDir:0,lastTap:-10,lastDirection:'',
   bufferedAction:'',bufferTime:0,landingLag:0,airAttackUsed:false,
   counterTime:0,shadowLook:{...c,skin:'#282038',outfit:'#222034',hair:'#171323'},
   label:'',labelTime:0,trail:[],held:{left:false,right:false,block:false},
   aiNext:0,aiPlanTime:0,aiBlockTime:0,aiRelease:0
  };
 }
 start(){this.stop();this._stopped=false;this.paused=false;this.wins=[0,0];this.round=1;this.accumulator=0;this.resetRound();this.lastTime=performance.now();this.loop=this.loop.bind(this);this.raf=requestAnimationFrame(this.loop);}
 resetRound(){this.finishing=false;this.announce='';this.hitstop=0;this.elapsed=0;this.fighters=[this.newFighter(this.c1,235,0),this.newFighter(this.c2,725,1)];this.round=Math.min(3,this.wins[0]+this.wins[1]+1);this.time=60;this.phase='intro';this.phaseTime=0;this.projectiles=[];this.particles=[];this.waves=[];this.shake=0;this.flash=0;this.uiTime=0;this.rngState=1971+this.round;this.emitUpdate();}
 stop(){this._stopped=true;cancelAnimationFrame(this.raf);if(this.fighters)this.fighters.forEach(f=>Object.keys(f.held).forEach(k=>f.held[k]=false));}
 pause(value){this.paused=!!value;if(this.fighters)this.fighters.forEach(f=>Object.keys(f.held).forEach(k=>f.held[k]=false));this.lastTime=performance.now();this.emitUpdate();}
 input(player,action,pressed){
  if(this._stopped||this.paused||this.phase!=='fight')return;
  const f=this.fighters[player];if(!f)return;
  if(action==='block'){f.held.block=pressed;return;}
  if(action==='left'||action==='right'){
   if(pressed){this.tapDirection(f,action);f.held[action]=true;}
   else f.held[action]=false;
   return;
  }
  if(!pressed)return;
  if(action==='jump')this.jump(f);
  if(action==='punch'&&f.held.block)this.attack(f,'grab');
  else if(action==='punch'||action==='kick'||action==='special'||action==='shadow')this.attack(f,action);
 }
 tapDirection(f,direction){
  const d=direction==='right'?1:-1;
  if(this.elapsed-f.lastTap<=.25&&f.lastDirection===direction)this.startDash(f,d);
  f.lastTap=this.elapsed;f.lastDirection=direction;
 }
 startDash(f,direction){
  const back=direction!==f.face;
  if(f.action!=='idle'||f.frozen>0||f.hitstun>0||f.held.block||f.dashCooldown>0||f.dashTime>0||f.y<433)return false;
  if(back&&((f.x<=65&&direction<0)||(f.x>=895&&direction>0)))return false;
  f.dashDir=direction;f.dashTime=.22;f.dashCooldown=.6;f.actionTime=0;
  f.invulnerable=back?.12:0;f.bufferTime=0;f.bufferedAction='';
  f.label=back?'KAÇIŞ!':'HÜCUM!';f.labelTime=.35;
  this.dust(f.x,f.y-16,back?'#9acbdc':f.c.color,7);this.onEvent('dash');
  return true;
 }
 jump(f){
  if(this.phase!=='fight'||f.frozen>0||f.hitstun>0||f.dashTime>0||f.action!=='idle'||f.y<433)return;
  f.vy=-655;f.airAttackUsed=false;
  this.dust(f.x,437,'#bdb3ac',6);this.onEvent('jump');
 }
 attack(f,type){
  if(this.phase!=='fight'||this.paused||f.frozen>0||f.hitstun>0)return;
  if(!['punch','kick','special','shadow','grab'].includes(type))return;
  if(f.dashTime>0){
   if(f.dashDir===f.face&&f.actionTime>=.085)f.dashTime=0;
   else{
    if(type!=='special'){f.bufferedAction=type;f.bufferTime=.14;}
    return;
   }
  }
  if(f.action!=='idle'||f.landingLag>0||(type==='punch'||type==='kick')&&f.airAttackUsed){
   if(type!=='special'){f.bufferedAction=type;f.bufferTime=.14;}
   return;
  }
  if(f.held.block&&type!=='grab')return;
  const foe=this.fighters[this.fighters.indexOf(f)===0?1:0];
  if(type==='grab'){
   if(f.y<433)return;
   if(Math.abs(foe.x-f.x)>96){f.label='TUTMAK İÇİN YAKLAŞ';f.labelTime=.65;return;}
  }
  if(type==='shadow'){
   if(f.energy<100||f.shadow>0){f.label='100 ENERJİ LAZIM!';f.labelTime=.7;this.onEvent('empty');return;}
   if(this.mode!=='training')f.energy=0;f.shadow=5;f.label='COŞKU: 5 SANİYE';f.labelTime=1.6;this.dust(f.x,f.y-60,f.c.color,20);this.onEvent('shadow');return;
  }
  if(type==='special'){
   if(f.energy<60||f.specialCooldown>0){f.label=f.specialCooldown>0?'ÖZEL BEKLEMEDE':'60 ENERJİ LAZIM!';f.labelTime=.7;this.onEvent('empty');return;}
   if(this.mode!=='training')f.energy-=60;f.specialCooldown=1.2;f.label=f.c.special.toLocaleUpperCase('tr-TR');f.labelTime=1.45;this.onEvent('special',f.c.id);
  }
  f.action=type;f.actionTime=0;f.connected=false;f.didHit=false;f.whiff=false;f.bufferedAction='';f.bufferTime=0;
  if(f.y<433&&(type==='punch'||type==='kick'))f.airAttackUsed=true;
  if(type==='special'&&f.c.id==='murat')f.specialCooldown=6;
 }
 loop(now){
  if(this._stopped)return;const dt=Math.min(.1,Math.max(0,(now-this.lastTime)/1000));this.lastTime=now;
  if(!this.paused){
   this.accumulator+=dt;
   while(this.accumulator>=STEP){this.update(STEP);this.accumulator-=STEP;}
   this.draw(now);
  }else this.accumulator=0;
  this.uiTime+=dt;if(this.uiTime>.1){this.uiTime=0;this.emitUpdate();}
  if(!this._stopped)this.raf=requestAnimationFrame(this.loop);
 }
 update(dt){
  if(this.phase==='fight')this.elapsed+=dt;
  if(this.hitstop>0){this.hitstop-=dt;return;}
  this.phaseTime+=dt;
  if(this.phase==='intro'&&this.phaseTime>=2.65){this.phase='fight';this.phaseTime=0;this.onEvent('start');}
  if(this.phase==='ko'&&this.phaseTime>=3){
   if(Math.max(...this.wins)>=2){this.phase='ended';this.onEnd({winner:this.wins[0]>this.wins[1]?0:1,name:this.wins[0]>this.wins[1]?this.c1.name:this.c2.name,wins:[...this.wins]});}
   else this.resetRound();
  }
  this.shake=Math.max(0,this.shake-dt*22);this.flash=Math.max(0,this.flash-dt);
  this.particles.forEach(p=>{p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=p.gravity*dt;});this.particles=this.particles.filter(p=>p.life>0);
  this.waves.forEach(w=>w.life-=dt);this.waves=this.waves.filter(w=>w.life>0);
  if(this.phase!=='fight')return;
  if(this.mode!=='training')this.time=Math.max(0,this.time-dt);
  if(this.mode==='ai')this.ai(dt);
  this.fighters.forEach((f,i)=>{
   const foe=this.fighters[1-i];if(f.action==='idle'||f.action==='hurt')f.face=f.x<=foe.x?1:-1;
   ['hitstun','specialCooldown','shield','frozen','slow','invulnerable','labelTime','shadow','dashTime','dashCooldown','landingLag','bufferTime','counterTime'].forEach(k=>f[k]=Math.max(0,f[k]-dt));
   if(f.shadow<=0)f.energy=clamp(f.energy+3*dt,0,100);
   const before=f.actionTime;f.actionTime+=dt*(f.shadow>0?1.22:1);
   if(f.action==='punch'||f.action==='kick'){
    const data=ATTACKS[f.action];
    if(f.actionTime>data.duration+(f.whiff?data.whiff:0))f.action='idle';
   }
   if(f.action==='grab'&&f.actionTime>.53+(f.whiff?.14:0))f.action='idle';
   if(f.action==='special'){
    const duration=f.c.id==='ahmet'?1.05:f.c.id==='eren' ? .82 : .68;
    if(f.actionTime>=duration)f.action='idle';
   }
   if(f.hitstun>0)f.action='hurt';else if(f.action==='hurt'&&f.hitstun<=0)f.action='idle';
   if(f.action==='idle'&&f.bufferedAction&&f.bufferTime>0&&f.hitstun===0&&f.frozen===0&&f.landingLag===0&&f.dashTime===0){
    const next=f.bufferedAction;this.attack(f,next);
   }
   if(f.y<434||f.vy<0){
    f.vy+=1700*dt;f.y+=f.vy*dt;
    if(f.y>=434){f.y=434;f.vy=0;f.airAttackUsed=false;f.landingLag=Math.max(f.landingLag,.09);this.dust(f.x,436,'#b6a298',4);}
   }
   if(f.frozen<=0&&f.hitstun<=0){
    const speed=(150+f.c.speed*7)*(f.slow>0?.45:1)*(f.shadow>0?1.08:1);
    let move=(f.held.right?1:0)-(f.held.left?1:0);
    if(f.dashTime>0){
     f.x+=f.dashDir*820*(.55+.45*f.dashTime/.22)*dt;
     f.trail.push({x:f.x,y:f.y,face:f.face,life:.14});
    }else{
     if(f.action==='special'&&f.c.id==='utku'&&f.actionTime<.4)move=f.face*2;
     else if(f.action==='special'&&f.c.id==='ahmet'&&f.actionTime<.82)move=f.face*.6;
     if(f.action==='punch'||f.action==='kick')move*=.2;
     if(f.landingLag>0)move*=.5;
     if(f.held.block)move*=.35;
     f.x+=move*speed*dt;
    }
    if(f.action==='special'&&f.c.id==='utku'){const stopX=foe.x-f.face*86;if(f.face>0?f.x>stopX:f.x<stopX)f.x=stopX;}
    if((f.action==='special'&&f.c.id==='utku')&&f.actionTime>.045&&f.actionTime<.28)f.trail.push({x:f.x,y:f.y,face:f.face,life:.19});
   }
   if(f.action==='punch'||f.action==='kick'||f.action==='grab')this.basicAttack(f,foe,before);
   if(f.action==='special')this.special(f,foe,before);
   f.trail.forEach(t=>t.life-=dt);f.trail=f.trail.filter(t=>t.life>0);
   f.x=clamp(f.x,65,895);
  });
  const a=this.fighters[0],b=this.fighters[1];const overlap=74-Math.abs(a.x-b.x);
  if(overlap>0&&Math.abs(a.y-b.y)<90){const sign=a.x<=b.x?-1:1;a.x=clamp(a.x+sign*overlap*.5,65,895);b.x=clamp(b.x-sign*overlap*.5,65,895);}
  this.projectiles.forEach(p=>{
   p.life-=dt;p.x+=p.vx*dt;p.rot+=dt*10;
   const foe=this.fighters[1-p.owner];
   if(p.life>0&&Math.abs(p.x-foe.x)<39&&Math.abs(p.y-(foe.y-57))<68){const impact=this.hit(this.fighters[p.owner],foe,p.damage,12);if(impact){if(impact==='hit'&&p.type==='fish')foe.slow=3;p.life=0;}}
  });this.projectiles=this.projectiles.filter(p=>p.life>0&&p.x>-70&&p.x<1030);
  if(this.time<=0&&!this.finishing)this.finish(this.fighters[0].hp===this.fighters[1].hp?(this.fighters[0].energy>=this.fighters[1].energy?0:1):(this.fighters[0].hp>this.fighters[1].hp?0:1),'SÜRE BİTTİ!');
 }
 basicAttack(a,b,before){
  if(a.action==='grab'){
   if(!a.didHit&&a.actionTime>=.18){a.didHit=true;a.connected=this.resolveGrab(a,b);}
   if(!a.connected&&!a.whiff&&before<.25&&a.actionTime>=.25)this.markWhiff(a);
   return;
  }
  const data=ATTACKS[a.action];
  if(!a.didHit&&a.actionTime>=data.active&&before<data.end){
   const impact=this.melee(a,b,data.reach,a.c.power*data.scale,data.force);
   if(impact){a.didHit=true;a.connected=true;}
  }
  if(!a.connected&&!a.whiff&&before<data.end&&a.actionTime>=data.end)this.markWhiff(a);
 }
 markWhiff(a){
  a.whiff=true;a.label='ISKALA · AÇIK!';a.labelTime=.6;this.onEvent('whiff');
 }
 resolveGrab(a,b){
  if(b.invulnerable>0||b.hitstun>0||b.y<400||b.action==='punch'||b.action==='kick'||b.action==='special'||b.action==='grab')return false;
  if(Math.abs(a.x-b.x)>96||Math.abs(a.y-b.y)>40||(b.x-a.x)*a.face< -12)return false;
  const broken=b.held.block;
  b.hp=clamp(b.hp-(broken?13:6)*(b.shield>0?.5:1),0,b.maxHp);b.hitstun=broken?.55:.30;
  b.held.block=false;b.vy=-70;b.x=clamp(b.x+a.face*(broken?38:22),65,895);
  if(a.shadow<=0)a.energy=clamp(a.energy+9,0,100);b.energy=clamp(b.energy+5,0,100);
  a.label=broken?'GARD KIRILDI!':'YAKALADIM!';a.labelTime=.7;
  this.dust(b.x,b.y-55,broken?'#eac56d':'#ece0bc',14);this.shake=broken?6:3;
  this.onEvent('grab');if(b.hp<=0&&!this.finishing)this.finish(this.fighters.indexOf(a),'TUTTU VE VURDU!');
  return true;
 }
 melee(a,b,reach,damage,force){
  if(Math.abs(a.x-b.x)>reach||Math.abs(a.y-b.y)>115||(b.x-a.x)*a.face< -12){this.dust(a.x+a.face*60,a.y-60,'#e9d8c4',3);return null;}
  return this.hit(a,b,damage,force);
 }
 special(a,b,before){
  const t=a.actionTime;
  if(a.c.id==='eren'&&!a.didHit&&t>=.3){
   a.didHit=true;a.invulnerable=.3;a.x=clamp(b.x-b.face*74,65,895);a.face=b.face;
   if((b.x-a.x)*a.face<74)b.x=a.x+a.face*74;
   for(let i=0;i<16;i++)this.particle(a.x,a.y-60,'#d26cab',this.rng()*180-90,this.rng()*-200, .6);
   this.hit(a,b,20,13);a.label='TA-DA! PASTA NEREDE?';a.labelTime=1.2;
  }
  if(a.c.id==='ahmet'&&t>.1&&t<.95){
   if(!a.comboTimes)a.comboTimes=[.18,.48,.78];
   for(let i=0;i<3;i++)if(before<a.comboTimes[i]&&t>=a.comboTimes[i])this.melee(a,b,140,6.5,4);
   if(t>.94)a.comboTimes=null;
  }
  if(a.didHit||t<.3)return;
  // Delayed impact provides time to jump, dodge or block.
  if(t>=.3){
   a.didHit=true;
   if(a.c.id==='furkan'||a.c.id==='cevdet'){
    const fish=a.c.id==='cevdet';this.projectiles.push({x:a.x+a.face*55,y:a.y-70,vx:a.face*(fish?470:400),type:fish?'fish':'pumpkin',owner:this.fighters.indexOf(a),damage:fish?17:21,life:2.8,rot:0});this.onEvent('throw');
   }else if(a.c.id==='murat'){a.hp=Math.min(a.maxHp,a.hp+25);this.dust(a.x,a.y-65,'#ebef65',18);a.label='ŞİMDİ GÜÇ BENDE!';a.labelTime=1.2;}
   else if(a.c.id==='sukru'){this.waves.push({x:a.x+25*a.face,y:430,life:.65,color:'#c1a5dd',max:250});this.shake=12;if(Math.abs(a.x-b.x)<250&&b.y>380)this.hit(a,b,25,20);else a.label='TOPLANTI ERTELENDİ!';this.onEvent('slam');}
   else if(a.c.id==='utku')this.melee(a,b,150,22,18);
   else if(a.c.id==='kaan'){this.waves.push({x:a.x+a.face*60,y:a.y-62,life:.4,color:'#b4d1ff',max:205});if(Math.abs(a.x-b.x)<215)this.hit(a,b,20,17);}
   else if(a.c.id==='berke'){this.dust(a.x+a.face*65,a.y-50,'#a9eeff',24);this.waves.push({x:a.x+a.face*65,y:a.y-50,life:.7,color:'#8cd7f5',max:190});if(Math.abs(a.x-b.x)<190){const impact=this.hit(a,b,12,4);if(impact==='hit'){b.frozen=2;b.hitstun=2;b.label='DONDUM KALDIM!';b.labelTime=2;}}}
   else if(a.c.id==='yagiz'){a.shield=4;a.invulnerable=.15;this.dust(a.x,a.y-63,'#f6e094',20);}
   else if(a.c.id==='kamil')this.melee(a,b,215,20,16);
   else if(a.c.id==='umut'){b.slow=4;b.hitstun=Math.max(b.hitstun,.35);if(Math.abs(a.x-b.x)<250)this.hit(a,b,11,4);b.label='ŞİMDİ NE YAPSAM?';b.labelTime=2;}
  }
 }
hit(a,b,amount,force){
  if(this.phase!=='fight'||b.invulnerable>0)return null;
  const inFront=(a.x-b.x)*b.face>=0;
  const blocked=b.held.block&&b.hitstun<=0&&inFront;
  const counter=b.hitstun<=0&&(b.action==='punch'||b.action==='kick'||b.action==='special'||b.action==='grab'||(b.dashTime>0&&b.dashDir===b.face));
  const damage=amount*(blocked?.24:1)*(b.shield>0?.5:1)*(a.shadow>0?1.35:1)*(counter?1.25:1)*(.87+5/(5+a.c.power)*.13);
  b.hp=clamp(b.hp-damage,0,b.maxHp);b.hitstun=blocked?.14:counter?.42:force>=10?.31:.24;
  b.landingLag=0;
  if(!blocked){b.dashTime=0;b.dashDir=0;b.bufferedAction='';b.bufferTime=0;}
  if(a.shadow<=0)a.energy=clamp(a.energy+6,0,100);
  b.energy=clamp(b.energy+(blocked?4:10),0,100);
  const impulse=blocked?force*.25:force;b.x=clamp(b.x+a.face*impulse*2.3,65,895);if(!blocked)b.vy=force>13?-90:b.vy;
  this.shake=blocked?2:Math.min(8,force*.45);this.flash=.07;this.hitstop=blocked?0:counter?.065:force>13?.055:.035;
  this.dust(b.x-a.face*12,b.y-65,blocked?'#7ec5d2':counter?'#ffe173':'#fff1b2',blocked?8:15);this.waves.push({x:b.x-a.face*9,y:b.y-64,life:.19,color:blocked?'#75d3db':'#fff5b6',max:counter?62:40});
  if(counter){a.label='KONTRA!';a.labelTime=.7;a.counterTime=.7;}
  this.onEvent(blocked?'block':counter?'counter':'hit',a.c.id);
  if(b.hp<=0&&!this.finishing)this.finish(this.fighters.indexOf(a),'NAKAVT!');
  return blocked?'blocked':'hit';
 }
 finish(winner,label){if(this.mode==='training'){const dummy=this.fighters[1-winner];dummy.hp=dummy.maxHp;return;}this.finishing=true;this.phase='ko';this.phaseTime=0;this.wins[winner]++;this.announce=label;this.onEvent(winner===0?'win':'lose');this.fighters.forEach(f=>Object.keys(f.held).forEach(k=>f.held[k]=false));this.emitUpdate();}
 ai(dt){
  const f=this.fighters[1],enemy=this.fighters[0],diff=AI_LEVELS[this.difficulty]||AI_LEVELS.normal;
  f.aiNext-=dt;f.aiPlanTime=Math.max(0,f.aiPlanTime-dt);f.aiBlockTime=Math.max(0,f.aiBlockTime-dt);f.aiRelease=Math.max(0,f.aiRelease-dt);
  if(f.action!=='idle'||f.dashTime>0||f.hitstun>0||f.frozen>0||f.landingLag>0||f.y<433){f.held.left=f.held.right=false;return;}
  if(f.aiBlockTime>0){f.held.block=true;f.held.left=f.held.right=false;return;}
  if(f.aiNext>0||f.aiPlanTime>0)return;
  const dist=Math.abs(f.x-enemy.x);
  const projectile=this.projectiles.find(p=>p.owner===0&&(f.x-p.x)*p.vx>0&&Math.abs(f.x-p.x)<190);
  if(projectile){
   f.aiNext=diff.think;
   if(this.rng()<.7)this.jump(f);
   else{f.aiBlockTime=.27;f.held.block=true;}
   return;
  }
  f.aiNext=diff.think+this.rng()*.08;f.held.block=false;
  const toward=enemy.x>f.x?1:-1,away=-toward,keyToward=toward===1?'right':'left',keyAway=away===1?'right':'left';
  const canEscape=!(away<0&&f.x<108||away>0&&f.x>852);
  if(enemy.whiff&&(enemy.action==='punch'||enemy.action==='kick')&&dist<300){
   if(dist>135&&!this.startDash(f,toward))f.held[keyToward]=true;
   else if(dist<=145)this.attack(f,dist<100?'punch':'kick');
   f.aiPlanTime=.14;return;
  }
  const startup=(enemy.action==='punch'||enemy.action==='kick'||enemy.action==='grab')&&enemy.actionTime<(ATTACKS[enemy.action]?.active||.18);
  const specialStartup=enemy.action==='special'&&enemy.actionTime<.3;
  if((startup||specialStartup)&&dist<230){
   if(this.rng()<diff.evade&&canEscape&&this.startDash(f,away)){f.aiPlanTime=.32;return;}
   if(this.rng()<diff.guard){f.aiBlockTime=.24+this.rng()*.15;f.held.block=true;return;}
   if(specialStartup&&this.rng()<.65){this.jump(f);return;}
  }
  if(enemy.held.block&&dist<235){
   if(dist<=96){this.attack(f,'grab');f.aiPlanTime=.25;return;}
   if(this.startDash(f,toward)){f.aiPlanTime=.26;return;}
  }
  const specialRanges={furkan:560,murat:9999,sukru:235,utku:240,kaan:200,cevdet:540,berke:170,yagiz:9999,kamil:195,ahmet:125,umut:235,eren:9999};
  const support=(f.c.id==='murat'&&f.hp<f.maxHp*.72)||(f.c.id==='yagiz'&&f.shield<=.4);
  const ordinary=f.c.id!=='murat'&&f.c.id!=='yagiz';
  if((dist<(specialRanges[f.c.id]||170)&&ordinary&&f.aiRelease<=0)||support){
   if(f.energy>=60&&f.specialCooldown<=0&&this.rng()<diff.attack*.6){
    this.attack(f,f.energy>=100&&f.shadow<=0?'shadow':'special');f.aiRelease=support?5:.7;return;
   }
  }
  const preferred=AI_RANGES[f.c.id]||110;
  if(dist>preferred+28){
   if(dist>310&&this.rng()<diff.evade&&this.startDash(f,toward)){f.aiPlanTime=.25;return;}
   f.held[keyToward]=true;f.aiPlanTime=.2+this.rng()*.2;return;
  }
  if(dist<preferred-30&&canEscape){
   f.held[keyAway]=true;f.aiPlanTime=.17+this.rng()*.18;return;
  }
  if(canEscape&&f.dashCooldown<=0&&this.rng()<diff.evade*.27){this.startDash(f,away);f.aiPlanTime=.3;return;}
  if(this.rng()<diff.attack){this.attack(f,dist<105?'punch':'kick');f.aiPlanTime=.13;return;}
  if(this.rng()<.35){f.aiBlockTime=.2+this.rng()*.2;f.held.block=true;return;}
  f.held[away]=true;f.aiPlanTime=.14+this.rng()*.1;
 }
 emitUpdate(){if(!this.fighters)return;this.onUpdate({training:this.mode==='training',time:Math.ceil(this.time),round:this.round,wins:[...this.wins],phase:this.phase,paused:this.paused,fighters:this.fighters.map(f=>({hp:f.hp,maxHp:f.maxHp,energy:f.energy,specialCooldown:f.specialCooldown,name:f.c.name,shield:f.shield,frozen:f.frozen,shadow:f.shadow}))});}
 particle(x,y,color,vx,vy,life=.4,size=4){this.particles.push({x,y,color,vx,vy,life,maxLife:life,gravity:290,size});}
 dust(x,y,color,count){for(let i=0;i<count;i++)this.particle(x,y,color,(this.rng()-.5)*260,-this.rng()*220,this.rng()*.35+.18,this.rng()>.6?7:4);}
 rect(c,x,y,w,h,color){c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),w,h);}
 text(c,text,x,y,size,color='#faf1d9',align='center'){c.font=`700 ${size}px monospace`;c.textAlign=align;c.fillStyle='#211929';c.fillText(text,x+2,y+3);c.fillStyle=color;c.fillText(text,x,y);}
 drawBackground(c){
  const sky=c.createLinearGradient(0,0,0,440);sky.addColorStop(0,'#332849');sky.addColorStop(.55,'#a65566');sky.addColorStop(1,'#ed926a');c.fillStyle=sky;c.fillRect(0,0,960,540);
  [[90,70],[270,53],[520,86],[779,53],[856,109],[175,142],[643,48],[370,135]].forEach(([x,y])=>this.rect(c,x,y,3,3,'#e6b5ac'));
  this.rect(c,713,100,65,58,'#ffd59b');this.rect(c,708,118,7,28,'#ffd59b');this.rect(c,725,92,32,6,'#ffd59b');this.rect(c,713,137,65,5,'#db977c');
  // Pixel silhouettes of the neighborhood.
  const buildings=[[0,254,115,194,'#554057'],[88,210,93,232,'#604454'],[171,287,108,160,'#72505a'],[273,227,103,219,'#60404f'],[374,267,109,177,'#74494f'],[470,195,122,250,'#654351'],[581,258,97,184,'#5f404e'],[666,226,117,216,'#58404e'],[781,274,87,169,'#644251'],[859,198,108,243,'#4f394c']];
  buildings.forEach(([x,y,w,h,col],i)=>{this.rect(c,x,y,w,h,col);this.rect(c,x,y,w,5,'#483346');for(let yy=y+20;yy<429;yy+=32)for(let xx=x+13;xx<x+w-12;xx+=23)this.rect(c,xx,yy,8,13,(xx+yy+i)%3===0?'#ba7e67':'#493748');if(i%3===0){this.rect(c,x+21,y-19,8,19,'#483346');this.rect(c,x+17,y-22,15,4,'#483346');}});
  this.rect(c,0,390,960,57,'#3d3040');this.rect(c,0,418,960,7,'#2c2433');
  for(let x=12;x<960;x+=71){this.rect(c,x,356,4,68,'#423041');this.rect(c,x-11,364,27,4,'#423041');}
  this.rect(c,0,375,960,3,'#4c384a');
  // Birthday bunting and balloons.
  c.strokeStyle='#2e2638';c.lineWidth=3;c.beginPath();c.moveTo(0,31);c.quadraticCurveTo(475,118,960,25);c.stroke();
  for(let i=0;i<21;i++){const x=15+i*46,y=Math.round(31+Math.sin(x/960*Math.PI)*57);c.fillStyle=['#ddec64','#f58660','#8cc2ba','#ae88ba'][i%4];c.beginPath();c.moveTo(x,y);c.lineTo(x+23,y+2);c.lineTo(x+10,y+30+(i%2)*6);c.fill();}
  [[41,133,'#de5581'],[920,161,'#d9e85e'],[862,71,'#9782d3']].forEach(([x,y,col])=>{this.rect(c,x,y,24,31,col);this.rect(c,x-4,y+6,32,19,col);this.rect(c,x+10,y+31,4,4,'#d6c1a7');c.strokeStyle='#b2999c';c.lineWidth=1;c.beginPath();c.moveTo(x+12,y+35);c.quadraticCurveTo(x-8,y+80,x+3,y+151);c.stroke();});
  // Party table, with the birthday cake on its own pedestal.
  this.rect(c,444,360,72,7,'#282333');this.rect(c,438,367,84,38,'#ba545b');this.rect(c,442,367,9,38,'#da6c65');this.rect(c,475,367,9,38,'#da6c65');this.rect(c,512,367,9,38,'#da6c65');this.rect(c,454,345,52,14,'#f1c3ac');this.rect(c,454,346,52,5,'#f9e5c9');this.rect(c,464,333,31,12,'#d5756e');this.rect(c,464,334,31,3,'#f9e5c9');[467,477,489].forEach(x=>{this.rect(c,x,323,3,11,'#f2db87');this.rect(c,x,319,3,4,'#fff5c1');});
  // Concrete rooftop tiles, number markings and confetti.
  this.rect(c,0,442,960,98,'#7d5e67');this.rect(c,0,445,960,6,'#be8a7c');this.rect(c,0,472,960,3,'#6d515e');this.rect(c,0,508,960,3,'#6d515e');
  for(let x=0;x<960;x+=120){this.rect(c,x,446,3,27,'#6d515e');this.rect(c,x+60,474,3,35,'#6d515e');this.rect(c,x,510,3,30,'#6d515e');}
  [[92,463,'#e2d374'],[174,505,'#70bdbd'],[306,473,'#d35f7c'],[682,485,'#d9cf72'],[858,454,'#84bdcc'],[570,519,'#d5767b']].forEach(([x,y,col])=>{this.rect(c,x,y,9,4,col);this.rect(c,x+14,y-12,4,8,col);});
  this.rect(c,40,527,107,8,'#4b3d4c');this.text(c,'FES ARENA',58,523,10,'#b98c84','left');
 }
 draw(now){
  const c=this.ctx;c.save();c.imageSmoothingEnabled=false;const sx=this.shake?(this.rng()-.5)*this.shake:0,sy=this.shake?(this.rng()-.5)*this.shake:0;c.translate(Math.round(sx),Math.round(sy));c.drawImage(this.bg,0,0);
  this.waves.forEach(w=>{c.save();c.globalAlpha=Math.max(0,w.life*1.6);c.strokeStyle=w.color;c.lineWidth=5;c.beginPath();c.arc(w.x,w.y,(1-w.life)*w.max*.65+20,-1.1,1.1);c.stroke();c.restore();});
  this.projectiles.forEach(p=>this.drawProjectile(c,p));
  this.fighters.forEach((f,i)=>{
   f.trail.forEach(t=>{c.save();c.globalAlpha=t.life*2;window.drawFighter(c,f.c,t.x,t.y,2.45,t.face,'special',now);c.restore();});
   c.save();c.globalAlpha=.25;c.fillStyle='#211a2c';c.beginPath();c.ellipse(f.x,440,44,9,0,0,Math.PI*2);c.fill();c.restore();
   let pose=f.dashTime>0?'walk':f.action==='grab'?'punch':f.action==='idle'?(f.held.block?'block':f.y<434?'jump':Math.abs(f.held.left-f.held.right)>.1?'walk':'idle'):f.action;
   if(f.action==='punch'&&f.actionTime<.105)pose='windup';
   if(f.action==='kick'&&f.actionTime<.19)pose='windup';
   if(f.action==='special'&&f.c.id==='kamil'&&f.actionTime<.3)pose='windup';
   if(f.action==='special'&&f.c.id==='sukru'&&f.actionTime>=.3)pose='slam';
   if(f.hitstun>0)pose=f.frozen>0?'block':'hurt';
   if(f.shadow>0){c.save();c.globalAlpha=.32;window.drawFighter(c,f.shadowLook,f.x+f.face*8,f.y,2.45,f.face,pose,now);c.restore();}
   if(f.frozen>0){c.save();c.fillStyle='#9de1f630';c.fillRect(f.x-42,f.y-158,84,162);}
   window.drawFighter(c,f.c,f.x,f.y,2.45,f.face,pose,now);
   if(f.frozen>0){c.fillStyle='#b6effaa0';c.fillRect(f.x-41,f.y-156,82,158);for(let j=0;j<5;j++)this.rect(c,f.x-38+j*17,f.y-138+j*20,5,17,'#dcffffb0');c.restore();}
   if(f.shield>0){c.save();c.strokeStyle='#fbe5a6';c.lineWidth=3;c.globalAlpha=.65+.2*Math.sin(now*.012);c.strokeRect(f.x-46,f.y-164,92,168);this.text(c,'MASUM',f.x,f.y-174,9,'#fff2b3');c.restore();}
   if(f.slow>0){this.text(c,'...',f.x,f.y-171,17,'#d9baff');}
   if(f.labelTime>0)this.text(c,f.label,clamp(f.x,120,840),f.y-190,11,f.counterTime>0?'#ffe973':i===0?'#f4f2b3':'#e7b6ed');
   if(f.action==='special'&&f.c.id==='umut')this.text(c,'?',f.x+48,f.y-174,24,'#e4bc65');
   if(f.hp<=0&&this.phase==='ko'){c.fillStyle='#ffec7580';c.fillRect(f.x-42,f.y-145,84,145);}
  });
  this.particles.forEach(p=>{c.save();c.globalAlpha=clamp(p.life/p.maxLife,0,1);this.rect(c,p.x,p.y,p.size,p.size,p.color);c.restore();});
  if(this.phase==='fight'&&this.elapsed<7)this.text(c,'ÇİFT YÖN: KAÇIŞ · SAVUNMA + YUMRUK: TUTUŞ',480,511,11,'#eadab8');
  this.text(c,'DOĞUM GÜNÜ KAPIŞMASI',480,169,12,'#f7d9b4');
  if(this.phase==='intro'){const n=Math.max(1,3-Math.floor(this.phaseTime));this.text(c,`RAUND ${this.round}`,480,237,23,'#f3f0d3');this.text(c,this.phaseTime<2?String(n):'KAPIŞ!',480,302,53,'#e8ff6d');this.text(c,'İKİ RAUND ALAN PASTAYI KAPAR',480,331,12,'#ffdebb');}
  if(this.phase==='ko'){this.text(c,this.announce,480,287,58,'#edff83');this.text(c,`${this.wins[0]}  —  ${this.wins[1]}`,480,335,25,'#fff1d5');this.text(c,'SONRAKİ RAUND...',480,366,12,'#f2cdb7');}
  if(this.flash>0){c.fillStyle='#fff1bd12';c.fillRect(0,0,960,540);}c.restore();
 }
 drawProjectile(c,p){
  c.save();c.translate(Math.round(p.x),Math.round(p.y));
  if(p.type==='pumpkin'){c.rotate(Math.sin(p.rot)*.25);this.rect(c,-16,-17,32,34,'#342233');this.rect(c,-13,-14,26,28,'#ed8c32');this.rect(c,-6,-14,7,28,'#ffb84b');this.rect(c,5,-13,4,25,'#cb6632');this.rect(c,-3,-23,6,8,'#486146');this.rect(c,-9,-4,4,5,'#362330');this.rect(c,2,-4,4,5,'#362330');this.rect(c,-5,5,10,3,'#6e3526');}
  else{this.rect(c,-23,-9,37,18,'#294456');this.rect(c,-16,-7,27,14,'#91bbc1');this.rect(c,-24,-6,10,11,'#699aac');this.rect(c,-7,3,16,4,'#cae0d7');this.rect(c,8,-3,4,4,'#20273b');this.rect(c,14,-6,12,12,'#e5cb51');this.rect(c,17,-4,6,8,'#ffe98a');}
  c.restore();
 }
}
window.ArenaGame=ArenaGame;
})();
