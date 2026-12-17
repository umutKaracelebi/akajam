(function(){
'use strict';
const $=id=>document.getElementById(id);
const roster=window.ROSTER;
const find=id=>roster.find(c=>c.id===id);
let selection=['eren','furkan'],activePlayer=0,game=null,resultShown=false,paused=false;
let audioEnabled=false,audioContext=null;
function sound(kind){
 if(!audioEnabled)return;
 try{
  audioContext=audioContext||new (window.AudioContext||window.webkitAudioContext)();
  if(audioContext.state==='suspended')audioContext.resume();
  const notes={select:[430,.055,'square'],hit:[95,.13,'sawtooth'],block:[210,.075,'square'],jump:[260,.1,'square'],special:[670,.24,'triangle'],dash:[340,.1,'triangle'],counter:[1040,.18,'square'],grab:[78,.23,'square'],whiff:[130,.06,'sine'],shadow:[145,.42,'sawtooth'],start:[760,.2,'square'],win:[890,.38,'triangle'],lose:[180,.38,'sawtooth'],empty:[125,.075,'square'],throw:[160,.15,'square'],slam:[52,.34,'sawtooth']};
  const [freq,duration,type]=notes[kind]||notes.select;
  const osc=audioContext.createOscillator(),gain=audioContext.createGain();osc.type=type;osc.frequency.setValueAtTime(freq,audioContext.currentTime);
  osc.frequency.exponentialRampToValueAtTime(kind==='special'||kind==='jump'||kind==='win'?freq*1.8:Math.max(35,freq*.6),audioContext.currentTime+duration);
  gain.gain.setValueAtTime(.045,audioContext.currentTime);gain.gain.exponentialRampToValueAtTime(.001,audioContext.currentTime+duration);
  osc.connect(gain);gain.connect(audioContext.destination);osc.start();osc.stop(audioContext.currentTime+duration);
 }catch(_){/* Audio is optional; game input always works without it. */}
}
$('sound').onclick=()=>{audioEnabled=!audioEnabled;$('sound').textContent='SES: '+(audioEnabled?'AÇIK':'KAPALI');$('sound').setAttribute('aria-pressed',String(audioEnabled));$('sound').setAttribute('aria-label',audioEnabled?'Sesi kapat':'Sesi aç');if(audioEnabled)sound('select');};
function notify(text){$('selection-note').textContent=text;}
const note=document.createElement('p');note.id='selection-note';note.className='hint';note.setAttribute('aria-live','polite');document.querySelector('.selection-layout').after(note);
function choose(player,id,scroll=false){
 selection[player]=id;
 if(player===0){$('tab-p1').classList.add('active');$('tab-p2').classList.remove('active');}
 else{$('tab-p2').classList.remove('active');}
 document.querySelectorAll('.character-card').forEach(card=>{
  card.classList.toggle('selected',card.dataset.id===selection[activePlayer]);
  card.setAttribute('aria-pressed',String(card.dataset.id===selection[activePlayer]));
  const marker=card.querySelector('.player-marker');if(marker)marker.remove();
  if(card.dataset.id===selection[0]||card.dataset.id===selection[1]){
   const span=document.createElement('span');span.className='player-marker';span.textContent=card.dataset.id===selection[0]?'P1':'P2';span.style.cssText='position:absolute;bottom:47px;left:7px;color:#16111e;background:'+(card.dataset.id===selection[0]?'#dcff53':'#ff704d')+';font:7px monospace;padding:3px 4px;pointer-events:none';card.append(span);
  }
 });
 updateDetail();refreshPortraits();if(scroll)$(`card-${id}`).scrollIntoView({block:'nearest',behavior:'smooth'});
}
function updateDetail(){
 const c=find(selection[activePlayer]);$('detail-title').textContent=c.title;$('detail-name').textContent=c.name;$('detail-quote').textContent='“'+c.quote+'”';$('detail-special').textContent=c.special;$('detail-description').textContent=c.description;$('detail-tag').textContent=c.id==='eren'?'DOĞUM GÜNÜ ÇOCUĞU':activePlayer===0?'SENİN DÖVÜŞÇÜN':'RAKİBİN DÖVÜŞÇÜSÜ';
 $('stat-power').style.width=c.power*10+'%';$('stat-speed').style.width=c.speed*10+'%';
 $('p1-name').textContent=find(selection[0]).name;$('p2-name').textContent=find(selection[1]).name;
}
function paintPortrait(canvas,c){
 const w=Math.round(canvas.clientWidth),h=Math.round(canvas.clientHeight);if(!w||!h)return;
 const key=`${c.id}:${w}x${h}`;if(canvas.dataset.portrait===key)return;canvas.dataset.portrait=key;
 canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=false;
 const height=c.id==='kamil'?84:74,scale=Math.max(.7,Math.min((h-14)/height,(w-10)/58));
 window.drawFighter(ctx,c,w/2,h-7,scale,1,'idle',0);
}
function refreshPortraits(){document.querySelectorAll('.character-card canvas').forEach(canvas=>paintPortrait(canvas,find(canvas.dataset.character)));}
roster.forEach(c=>{
 const button=document.createElement('button');button.className='character-card';button.id='card-'+c.id;button.dataset.id=c.id;button.style.setProperty('--char-color',c.color);button.setAttribute('aria-label',c.name+': '+c.special);button.setAttribute('aria-pressed','false');
 const canvas=document.createElement('canvas');canvas.width=184;canvas.height=130;canvas.dataset.character=c.id;canvas.setAttribute('aria-hidden','true');button.append(canvas);
 const label=document.createElement('span');label.className='card-label';const name=document.createElement('b');name.textContent=c.name;const title=document.createElement('small');title.textContent=c.title;const dot=document.createElement('i');label.append(name,title,dot);button.append(label);
 button.onclick=()=>{
  const foe=1-activePlayer;
  if(c.id===selection[foe]){notify('Aynı kişi aynı anda iki yerde olamaz. Başka bir efsane seç!');sound('empty');return;}
  const pickedPlayer=activePlayer;
  choose(activePlayer,c.id);
  $('quick-start').firstChild.textContent='ARENAYA GİT ';
  $('quick-start').onclick=()=>$('start').click();
  if(activePlayer===0&&$('mode').value==='local')setPlayer(1);
  notify(pickedPlayer===0?c.name+' seninle. Rakibi değiştirmek için 02 RAKİP sekmesine dokun.':c.name+' rakip olarak hazır.');sound('select');
 };
 $('roster').append(button);
 paintPortrait(canvas,c);
});
function setPlayer(index){activePlayer=index;$('tab-p1').classList.toggle('active',index===0);$('tab-p2').classList.toggle('active',index===1);$('tab-p1').setAttribute('aria-pressed',String(index===0));$('tab-p2').setAttribute('aria-pressed',String(index===1));updateDetail();}
$('tab-p1').onclick=()=>setPlayer(0);$('tab-p2').onclick=()=>setPlayer(1);
function pickOpponent(){setPlayer(1);document.querySelector('.selection-heading').scrollIntoView({behavior:'smooth',block:'start'});notify('02 RAKİP açık. Dövüşecek kişiye dokun.');}
$('p2-name').onclick=pickOpponent;$('p2-name').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pickOpponent();}};
$('mode').onchange=()=>{const local=$('mode').value==='local';const training=$('mode').value==='training';$('difficulty').disabled=local||training;$('difficulty').closest('.setup-field').style.opacity=local||training?'.4':'1';setPlayer(local?activePlayer:0);notify(training?'Antrenman: rakip saldırmaz, enerji sınırsızdır. Süre ve nakavt yok.':local?'2. oyuncu için J / K / L ve ok tuşları hazır. İki kişilik mod aynı klavyede oynanır.':'Bilgisayara karşı mod. Rakibin zorluğunu seç, arenaya gir.');};
const touchOnly=window.matchMedia('(pointer: coarse) and (hover: none)');
function syncLocalMode(){const option=$('mode').querySelector('[value="local"]');option.hidden=option.disabled=touchOnly.matches;if(option.disabled&&$('mode').value==='local'&&!game){$('mode').value='ai';$('mode').onchange();}}
syncLocalMode();touchOnly.addEventListener('change',syncLocalMode);
choose(0,'eren');choose(1,'furkan');
let heroFrame;
function drawPreviews(t){
 const detail=$('detail-canvas'),ctx=detail.getContext('2d');
 const dw=Math.round(detail.clientWidth),dh=Math.round(detail.clientHeight);if(detail.width!==dw)detail.width=dw;if(detail.height!==dh)detail.height=dh;
 ctx.imageSmoothingEnabled=false;ctx.clearRect(0,0,dw,dh);window.drawFighter(ctx,find(selection[activePlayer]),dw/2,dh-8,Math.min(dh/92,dw/58),1,'idle',t);
 const hero=$('hero-canvas'),hc=hero.getContext('2d');hc.clearRect(0,0,440,260);hc.save();hc.fillStyle='#3b2e41';hc.fillRect(31,232,370,5);hc.fillRect(62,237,311,3);hc.restore();
 [find('furkan'),find('eren'),find('cevdet')].forEach((c,i)=>window.drawFighter(hc,c,100+i*137,230,i===1?3.4:2.55,i===2?-1:1,i===1?'special':'idle',t+i*300));
 if(!$('select-screen').hidden)heroFrame=requestAnimationFrame(drawPreviews);
}
heroFrame=requestAnimationFrame(drawPreviews);
window.addEventListener('resize',refreshPortraits);
function updateHud(s){
 $('timer').textContent=s.training?'∞':String(s.time).padStart(2,'0');$('round').textContent=s.training?'ANTRENMAN':'RAUND '+s.round;
 s.fighters.forEach((f,i)=>{
  const hp=$('hp-p'+(i+1));hp.max=f.maxHp;hp.value=f.hp;hp.setAttribute('aria-label',(i===0?'Senin':'Rakibin')+' canın: '+Math.ceil(f.hp));
  $('energy-p'+(i+1)).value=f.energy;$('wins-p'+(i+1)).textContent='★'.repeat(s.wins[i])+'☆'.repeat(2-s.wins[i]);
  if(i===0){
   const energy=Math.floor(f.energy),remaining=t=>Math.ceil(t*10)/10+' sn';
   $('special-status').textContent=f.specialCooldown>0?remaining(f.specialCooldown):energy<60?energy+'/60':'Hazır';
   $('shadow-status').textContent=f.shadow>0?remaining(f.shadow):energy<100?energy+'/100':'Hazır';
   const button=$('shadow-status').parentElement;button.classList.toggle('shadow-ready',energy>=100&&f.shadow<=0);
   button.setAttribute('aria-label','Coşku: '+(f.shadow>0?'etkin, ':'')+$('shadow-status').textContent);
  }
 });
}
function startMatch(){
 if(game)game.stop();cancelAnimationFrame(heroFrame);closeResult();paused=false;document.querySelectorAll('.touch-controls button').forEach(b=>b.classList.remove('pressed'));$('pause').textContent='DURAKLAT';$('pause').setAttribute('aria-pressed','false');
 $('select-screen').hidden=true;$('game-screen').hidden=false;document.body.classList.add('is-playing');document.querySelector('.topbar .edition').style.visibility='hidden';$('sound').style.visibility='hidden';window.scrollTo({top:0,behavior:'instant'});
 $('hud-p1').textContent=find(selection[0]).name;$('hud-p2').textContent=find(selection[1]).name;
 $('game-help').textContent=$('mode').value==='local'?'P1: A D W + F G H / S savunma · P2: ok tuşları + J K L / ↓ savunma · R / O coşku · Aynı yöne çift bas: atıl · S+F / ↓+J: tutuş':'P1: A D hareket · W zıpla · F yumruk · G tekme · H özel · R coşku · S savunma · Aynı yöne çift bas: atıl · SAVUN+YUMRUK: tutuş';
 if($('mode').value==='training')$('game-help').textContent='Antrenman · Sınırsız enerji · Rakip saldırmaz · ÖZEL ve COŞKU düğmelerini dene. Çıkış için menüye dön.';
 const touch=document.querySelector('.touch-controls');touch.style.display=$('mode').value==='local'?'none':'';
 game=new window.ArenaGame($('arena'),{p1:selection[0],p2:selection[1],mode:$('mode').value,difficulty:$('difficulty').value,onUpdate:updateHud,onEvent:sound,onEnd:endMatch});game.start();
}
function endMatch(result){
 resultShown=true;$('winner').textContent=result.name.toLocaleUpperCase('tr-TR')+' KAZANDI!';
 $('result-quote').textContent=result.wins[0]+' — '+result.wins[1]+' · '+(result.winner===0?'Bu tur senin. Pasta paylaşılacak mı?':result.winner===1&&$('mode').value==='ai'?'Rakip pastayı kaptı. Bir rövanş bunu çözer.':'İkinci oyuncu arenayı fethetti!');
 $('result-overlay').hidden=false;setPaused(true);
 // Freeze the final combat frame while keeping the result controls usable.
 $('pause-overlay').hidden=true;
}
function closeResult(){resultShown=false;$('result-overlay').hidden=true;$('pause-overlay').hidden=true;}
function leave(){document.body.classList.remove('is-playing');if(game)game.stop();game=null;resultShown=false;$('game-screen').hidden=true;$('select-screen').hidden=false;document.querySelector('.topbar .edition').style.visibility='';$('sound').style.visibility='';setPlayer(0);closeResult();cancelAnimationFrame(heroFrame);heroFrame=requestAnimationFrame(drawPreviews);window.scrollTo({top:0});}
function setPaused(value){if(!game)return;paused=value;game.pause(value);$('pause-overlay').hidden=!value;$('pause').textContent=value?'DEVAM ET':'DURAKLAT';$('pause').setAttribute('aria-pressed',String(value));document.querySelectorAll('.touch-controls button').forEach(b=>b.classList.remove('pressed'));if(value)document.querySelectorAll('.touch-controls button').forEach(b=>b.classList.remove('pressed'));}
$('start').onclick=()=>{sound('start');startMatch();};
function guideToFighters(){setPlayer(0);$('roster').scrollIntoView({behavior:'smooth',block:'start'});notify('Kendi dövüşçünü seç. Sonra 02 RAKİP ile rakibini seçip ARENAYA GİR düğmesine bas.');sound('select');}
$('quick-start').onclick=guideToFighters;$('leave').onclick=leave;$('reselect').onclick=leave;$('rematch').onclick=()=>{sound('start');startMatch();};$('pause').onclick=()=>{if(!resultShown){sound('select');setPaused(!paused);}};$('resume').onclick=()=>setPaused(false);
const fsElement=()=>document.fullscreenElement||document.webkitFullscreenElement;
function syncFullscreenButton(){$('fullscreen').textContent=fsElement()?'TAM EKRANDAN ÇIK':'TAM EKRAN';}
// Tam ekran tüm sayfaya uygulanır; böylece ana ekran da tam ekranda kaydırılabilir ve dokunulabilir kalır.
$('fullscreen').onclick=async()=>{const root=document.documentElement;try{if(fsElement()){await (document.exitFullscreen||document.webkitExitFullscreen).call(document);}else if(root.requestFullscreen){await root.requestFullscreen({navigationUI:'hide'});}else if(root.webkitRequestFullscreen){root.webkitRequestFullscreen();}else notify('Tarayıcında tam ekran özelliği bulunmuyor.');}catch(_){notify('Tam ekran açılamadı.');}syncFullscreenButton();};
document.addEventListener('fullscreenchange',syncFullscreenButton);document.addEventListener('webkitfullscreenchange',syncFullscreenButton);
const keymap={KeyA:[0,'left'],KeyD:[0,'right'],KeyW:[0,'jump'],KeyS:[0,'block'],KeyF:[0,'punch'],KeyG:[0,'kick'],KeyH:[0,'special'],ArrowLeft:[1,'left'],ArrowRight:[1,'right'],ArrowUp:[1,'jump'],ArrowDown:[1,'block'],KeyJ:[1,'punch'],KeyK:[1,'kick'],KeyL:[1,'special'],KeyR:[0,'shadow'],KeyO:[1,'shadow'],Escape:[0,'pause'],KeyP:[0,'pause']};
const held=new Set();
window.addEventListener('keydown',event=>{
 if(!game||$('game-screen').hidden)return;
 if(event.code==='Escape'||event.code==='KeyP'){event.preventDefault();if(!event.repeat&&!resultShown)setPaused(!paused);return;}
 const key=keymap[event.code];if(!key)return;
 if(key[0]===1&&$('mode').value!=='local')return;
 event.preventDefault();if(event.repeat||paused||resultShown)return;held.add(event.code);game.input(...key,true);
});
function releaseKey(code){if(!held.has(code))return;held.delete(code);const key=keymap[code];if(key&&game)game.input(key[0],key[1],false);}
window.addEventListener('keyup',event=>releaseKey(event.code));
window.addEventListener('blur',()=>{held.forEach(releaseKey);document.querySelectorAll('.touch-controls button').forEach(b=>b.classList.remove('pressed'));});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&game&&!$('game-screen').hidden&&!resultShown)setPaused(true);});
document.querySelectorAll('.touch-controls button').forEach(button=>{
 button.addEventListener('pointerdown',event=>{
  if(!game||paused||resultShown)return;event.preventDefault();button.setPointerCapture(event.pointerId);button.classList.add('pressed');game.input(0,button.dataset.action,true);
 });
 const release=()=>{if(!game)return;button.classList.remove('pressed');game.input(0,button.dataset.action,false);};
 button.addEventListener('pointerup',release);button.addEventListener('pointercancel',release);button.addEventListener('lostpointercapture',release);button.addEventListener('contextmenu',e=>e.preventDefault());
});
window.addEventListener('pagehide',()=>{if(game)game.stop();});
window.addEventListener('pageshow',()=>{if(game&&game._stopped&&!$('game-screen').hidden)startMatch();});
})();
