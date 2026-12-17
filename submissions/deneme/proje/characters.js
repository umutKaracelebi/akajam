/* Original hand-drawn pixel character designs; no photographs are embedded. */
window.ROSTER = [
{id:'eren',name:"FES'li Shaco",realName:'Feyzi Eren Sabancı',title:'DOĞUM GÜNÜNÜN KURNAZI',color:'#ff7052',skin:'#d5a384',hair:'#29232a',outfit:'#35313e',speed:9,power:9,hp:108,special:'Doğum Günü Numarası',description:'Kutudan çıkan FES! Rakibin arkasına ışınlanır, doğum günü sürpriziyle vurur.',quote:'Bende kandırmaca çok.'},
{id:'furkan',name:'Kabak Furkan',title:'BALKABAĞI KRALLIĞI',color:'#f59339',skin:'#dfac8d',hair:'#4d3a31',outfit:'#ec8735',speed:5,power:10,hp:118,special:'Kabak Postası',description:'Kütür kütür balkabağı fırlatır. Uzaktan dağ gibi gelir; tam kafadan!',quote:'Bu kabak tatlıdan sert.'},
{id:'murat',name:'Acıkan Murat',title:'AÇLIK BÖYLE BİR ŞEY',color:'#f4c643',skin:'#c58e66',hair:'#29251f',outfit:'#e7b337',speed:6,power:7,hp:114,special:'Son Lokma',description:'Dövüş ortasında acil durum tostunu yer, 25 can yeniler.',quote:'Kavga tamam da, yemek nerede?'},
{id:'sukru',name:'Boss Şükrü',title:'MÜDÜR BEY SAHADA',color:'#8d8aa8',skin:'#ddbaa5',hair:'#665248',outfit:'#30303c',speed:4,power:10,hp:126,special:'Toplantı Bitti',description:'Yere öyle bir vurur ki yakındaki rakibi toplantıdan erken çıkarır. Kaçamazsan savun.',quote:'Bu konuyu kapatalım.'},
{id:'utku',name:'Kıvrak Utku',title:'DANS PİSTİNİN SAVAŞÇISI',color:'#eb4863',skin:'#dbab8d',hair:'#2d2528',outfit:'#33303c',speed:10,power:8,hp:102,special:'Kaydırak Hamlesi',description:'Omuz omza kıvrak bir atılış; rakibin gardını aşmak için hop diye öne kayarsın.',quote:'Sana bir dans figürüm var.'},
{id:'kaan',name:'Fatih Oğlu Kaan',title:'BİR UYKU FETHEDER',color:'#7190ea',skin:'#d9ae91',hair:'#534639',outfit:'#516990',speed:5,power:9,hp:120,special:'Fetih Kalkanı',description:'Efsanevi gözlüğünü parlatıp geniş bir kılıç dalgası açar. Mesafeyi fetheder.',quote:'Atam Fatih olsa heykelimi dikerdi.'},
{id:'cevdet',name:'Balık Cevdet',title:'DENİZDEN YENİ ÇIKTI',color:'#59bbc2',skin:'#d4ab8a',hair:'#45352f',outfit:'#6299a6',speed:7,power:8,hp:109,special:'Limonlu Levrek',description:'Limonu ağzında levrek fırlatır. Balığa gelen 3 saniye ağır çekim yürür.',quote:'Denizden babam çıksa yerim.'},
{id:'berke',name:'Kutup Ayısı Berke',title:'BUZ GİBİ AMA SICAKKANLI',color:'#68d3cc',skin:'#e0b19b',hair:'#292631',outfit:'#eae1cb',speed:4,power:10,hp:128,special:'Ayı Kışı',description:'Kürkünü kabartır, önündeki rakibi 2 saniyeliğine buz kesilir.',quote:'Ben ayıyım, pazar değil.'},
{id:'yagiz',name:'Masum Yağız',title:'BEN YAPMADIM AMCA',color:'#e4b879',skin:'#deb597',hair:'#4b3b31',outfit:'#bcaa8b',speed:6,power:7,hp:116,special:'Masumiyet Kalkanı',description:'Kocaman masum gözlerle 4 saniye boyunca gelen hasarı yarıya indirir.',quote:'Top bana çarptı, ben bir şey yapmadım.'},
{id:'kamil',name:'Uzun Kamil',title:'BOYU BOYUNA HUYU BACAKLARINA',color:'#a390ee',skin:'#d5a485',hair:'#22212a',outfit:'#5c557b',speed:7,power:8,hp:108,special:'Merdiven Tekmesi',description:'Uzun bacaklar ataşa kalkar. Neredeyse yarım arenayı mesafe saymadan tekmeler.',quote:'Boy değil, mesafe farkı.'},
{id:'ahmet',name:'Küçük Ahmet',title:'BOYUNDAN BÜYÜK İŞLER',color:'#74bd7b',skin:'#d9ac8b',hair:'#24232b',outfit:'#51896c',speed:10,power:6,hp:100,special:'Mini Mini Kombo',description:'Peş peşe üç minik ama sinir bozucu darbe indirir.',quote:'Küçük dedin de ne oldu?'},
{id:'umut',name:'Düşünen Umut',title:'BİR SANİYE, DÜŞÜNÜYORUM',color:'#edb143',skin:'#d3a382',hair:'#252329',outfit:'#353540',speed:5,power:9,hp:116,special:'Bir Dakika Düşüneyim',description:'Çenesini sıvazlar, rakibin 4 saniyesini derin düşüncelere dalarak yavaşlatır.',quote:'Komboyu düşünüyorum, bekle.'}
];
(function(){
'use strict';
const ink='#221c29';
function R(ctx,c,x,y,w,h){ctx.fillStyle=c;ctx.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));}
function eye(ctx,x,y,c=ink){R(ctx,'#f8e9ce',x-2,y-1,6,4);R(ctx,c,x,y,2,4);}
function hair(ctx,kind,c){
 if(kind==='curly'){R(ctx,c,-13,-57,24,8);[-13,-8,-2,5,9].forEach((x,i)=>R(ctx,c,x,-60-(i%2)*2,6,6));R(ctx,c,-13,-53,4,9);R(ctx,c,8,-54,4,7);}
 else if(kind==='long'){R(ctx,c,-13,-58,26,6);R(ctx,c,-12,-54,5,18);R(ctx,c,7,-54,6,21);R(ctx,c,-10,-61,18,3);R(ctx,c,7,-60,8,3);}
 else if(kind==='swoop'){R(ctx,c,-13,-55,24,5);R(ctx,c,-10,-59,23,5);R(ctx,c,0,-62,15,4);R(ctx,c,10,-59,6,9);R(ctx,c,-13,-52,4,6);}
 else if(kind==='crew'){R(ctx,c,-12,-56,23,5);R(ctx,c,-10,-58,19,3);R(ctx,c,-13,-54,3,6);R(ctx,c,9,-54,3,5);}
 else{R(ctx,c,-12,-56,23,5);R(ctx,c,-10,-59,18,4);R(ctx,c,8,-58,6,4);R(ctx,c,-13,-54,4,7);R(ctx,c,9,-54,4,6);}
}
function beard(ctx,c){R(ctx,c,-8,-42,2,1);R(ctx,c,-3,-41,1,1);R(ctx,c,1,-41,1,1);R(ctx,c,5,-42,2,1);}
function glasses(ctx,square){R(ctx,ink,-12,-50,11,8);R(ctx,ink,2,-50,11,8);R(ctx,'#bcc9ce',-10,-49,7,4);R(ctx,'#bcc9ce',4,-49,7,4);R(ctx,ink,-2,-48,4,2);eye(ctx,-7,-47);eye(ctx,7,-47);if(square)R(ctx,'#e8e6d3',-9,-49,3,1);}
function fishBody(ctx){R(ctx,ink,-17,-36,34,23);R(ctx,'#85adaf',-15,-34,31,19);R(ctx,'#bed2c7',-14,-21,28,6);R(ctx,'#526f7f',-12,-33,20,6);[-9,-3,3,8].forEach(x=>R(ctx,'#557d86',x,-26,2,3));R(ctx,ink,-12,-15,7,6);R(ctx,ink,7,-15,7,6);}
function poly(ctx,color,points){ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(points[0][0],points[0][1]);for(let i=1;i<points.length;i++)ctx.lineTo(points[i][0],points[i][1]);ctx.closePath();ctx.fill();}
function arm(ctx,skin,shirt,side,pose,time=0){
 const swing=pose==='walk'?Math.round(Math.sin(time*.016)*3):0;
 const shoulder=side*13, elbow=side*(pose==='punch'&&side<0?20:18), hand=side*15+swing;
 poly(ctx,ink,[[shoulder-4,-36],[shoulder+4,-36],[elbow+4,-30],[elbow+3,-22],[hand+5,-21],[hand+3,-14],[hand-4,-14],[hand-5,-21],[elbow-4,-22],[elbow-4,-32]]);
 poly(ctx,shirt,[[shoulder-2,-34],[shoulder+3,-33],[elbow+2,-30],[elbow+1,-24],[elbow-3,-24],[elbow-2,-31]]);
 poly(ctx,skin,[[elbow-2,-23],[elbow+2,-24],[hand+2,-23],[hand+3,-16],[hand-2,-16],[hand-3,-23]]);
}
window.drawFighter=function(ctx,c,x,y,scale=1,facing=1,pose='idle',time=0){
 ctx.save();ctx.translate(Math.round(x),Math.round(y));ctx.scale(scale*facing,scale);ctx.imageSmoothingEnabled=false;
 const step=pose==='walk'?Math.sin(time*.016)*3:0;
 const bob=(pose==='idle'||pose==='walk')?Math.round(Math.sin(time/260+c.speed))*.5:0;
 const lean=pose==='hurt'?-3:pose==='special'?2:0;
 const tall=c.id==='kamil';const short=c.id==='ahmet';const bear=c.id==='berke';const fish=c.id==='cevdet';
 ctx.translate(lean,short?5:0);ctx.scale(1,short ? .89 : 1);ctx.translate(0,bob);
 if(pose==='special'){ctx.globalAlpha=.17;R(ctx,c.color,-25,-72,50,74);ctx.globalAlpha=1;}
 // Deep outline, separately animated legs.
 if(pose==='kick'||(pose==='special'&&c.id==='kamil')){
  const reach=c.id==='kamil'?49:36;R(ctx,ink,-8,tall?-26:-15,13,tall?27:17);R(ctx,'#333142',-6,tall?-24:-13,9,tall?20:12);R(ctx,ink,0,-22,reach,12);R(ctx,'#3d3a4f',2,-20,reach-5,7);R(ctx,ink,reach-1,-23,12,12);R(ctx,'#24212b',reach,-21,10,8);
 }else if(pose==='jump'){
  ctx.save();ctx.translate(0,tall?-6:0);
  poly(ctx,ink,[[-13,-19],[-3,-19],[-2,-12],[-11,-7],[-16,-4],[-23,-4],[-22,-10],[-15,-12]]);
  poly(ctx,ink,[[2,-19],[11,-19],[18,-11],[20,-4],[11,-3],[6,-9],[1,-12]]);
  R(ctx,'#3d3a4f',-11,-17,7,5);R(ctx,'#3d3a4f',4,-17,7,5);
  R(ctx,'#24212b',-21,-8,10,4);R(ctx,'#24212b',11,-8,9,5);
  ctx.restore();
 }else{
  const bearOffset=bear?2:0;
  [-8,6].forEach((hip,i)=>{
   const stride=i===0?step:-step, knee=hip+stride*.4, foot=hip+stride, hipY=tall?-28:-18, kneeY=tall?-15:-9;
   poly(ctx,ink,[[hip-5-bearOffset,hipY],[hip+5+bearOffset,hipY],[knee+5+bearOffset,kneeY],[foot+4+bearOffset,-3],[foot-5-bearOffset,-3],[knee-5-bearOffset,kneeY]]);
   poly(ctx,bear?'#d8d0ba':'#3d3a4f',[[hip-3-bearOffset,hipY+2],[hip+3+bearOffset,hipY+2],[knee+3+bearOffset,kneeY+1],[foot+2+bearOffset,-6],[foot-3-bearOffset,-6],[knee-3-bearOffset,kneeY+1]]);
   R(ctx,ink,foot-6-bearOffset,-5,15+bearOffset*2,6);R(ctx,bear?'#54515a':'#24212b',foot-4-bearOffset,-3,12+bearOffset*2,3);
  });
 }
 if(fish)fishBody(ctx);
 else if(bear){R(ctx,ink,-20,-38,40,27);R(ctx,'#ece2c9',-18,-36,36,23);R(ctx,'#c8bea9',-17,-19,34,7);R(ctx,'#59c3bc',-13,-35,31,5);R(ctx,'#59c3bc',9,-21,6,14);R(ctx,'#408f93',9,-9,6,2);}
 else{
  const hem=tall?-24:-14;
  poly(ctx,ink,[[-10,-38],[10,-38],[18,-31],[16,hem],[-16,hem],[-18,-31]]);
  poly(ctx,c.outfit,[[-9,-35],[9,-35],[14,-29],[14,hem+2],[-14,hem+2],[-14,-29]]);
  if(tall)R(ctx,ink,-13,-25,26,3);
  if(c.id==='furkan'){R(ctx,'#ffb33e',-5,-34,9,18);R(ctx,'#b96031',-10,-26,5,10);R(ctx,'#ffd46d',4,-30,4,10);R(ctx,'#537243',-2,-41,6,7);}
  if(c.id==='kaan'){R(ctx,'#bd924e',-12,-35,24,5);R(ctx,'#343b54',-7,-28,15,11);R(ctx,'#d0b06c',-4,-27,2,8);R(ctx,'#d0b06c',2,-27,2,8);R(ctx,'#29273a',-13,-14,26,5);R(ctx,'#d2b27a',-2,-14,5,4);}
  if(c.id==='yagiz'){R(ctx,'#d4c09c',-12,-33,24,15);R(ctx,'#6d5140',-13,-17,26,5);R(ctx,'#cab780',-2,-17,5,4);R(ctx,'#4e392e',-6,-35,3,14);}
  if(c.id==='murat'){R(ctx,'#f6d160',-11,-33,22,5);R(ctx,'#cd682c',-5,-30,10,10);R(ctx,'#ffdb78',-2,-26,4,4);}
  if(c.id==='eren'){R(ctx,'#e4ddd1',-10,-32,6,7);R(ctx,'#e4ddd1',5,-32,6,7);R(ctx,'#ad4c55',-3,-28,6,2);R(ctx,'#808091',-2,-9,4,3);}
  if(c.id==='umut'){R(ctx,'#696474',-11,-33,5,14);R(ctx,'#c59c40',5,-34,5,5);}
 }
 // The opposing arm tracks a guard; the striking arm stays horizontal.
 if(pose==='block'){
  R(ctx,ink,-17,-37,8,22);R(ctx,c.outfit,-15,-35,5,11);R(ctx,ink,12,-37,10,8);R(ctx,c.outfit,13,-36,8,6);R(ctx,ink,17,-49,8,15);R(ctx,c.skin,18,-47,6,11);
 }else if(pose==='windup'){
  arm(ctx,c.skin,c.outfit,-1,pose,time);
  R(ctx,ink,8,-37,16,9);R(ctx,c.outfit,10,-36,11,7);R(ctx,ink,8,-43,9,11);R(ctx,c.skin,10,-41,5,7);
 }else if(pose==='slam'){
  R(ctx,ink,-19,-32,10,24);R(ctx,c.outfit,-17,-30,6,9);R(ctx,c.skin,-17,-21,6,9);R(ctx,ink,-21,-11,13,8);
  R(ctx,ink,9,-32,10,24);R(ctx,c.outfit,11,-30,6,9);R(ctx,c.skin,11,-21,6,9);R(ctx,ink,8,-11,13,8);
 }else if(pose==='punch'){
  arm(ctx,c.skin,c.outfit,-1,pose,time);R(ctx,ink,7,-39,30,11);R(ctx,c.outfit,10,-37,14,7);R(ctx,c.skin,24,-37,10,7);R(ctx,ink,33,-42,10,13);R(ctx,c.skin,34,-40,7,9);
 }else if(pose==='special'){
  R(ctx,ink,-21,-42,9,18);R(ctx,c.skin,-20,-40,7,12);R(ctx,ink,14,-43,9,18);R(ctx,c.skin,15,-41,7,12);
  if(c.id==='furkan'){R(ctx,ink,23,-52,22,22);R(ctx,'#ef8c35',25,-50,18,18);R(ctx,'#ffc05b',29,-49,5,15);R(ctx,'#526442',32,-55,5,5);}
  if(c.id==='murat'){R(ctx,'#efe0a0',11,-43,15,5);R(ctx,'#815032',12,-41,13,3);R(ctx,'#a9c956',11,-38,15,2);R(ctx,'#e4ab4b',11,-36,15,4);}
  if(c.id==='cevdet'){R(ctx,ink,17,-41,24,15);R(ctx,'#7cb4b4',19,-39,20,11);R(ctx,'#375e72',17,-38,4,8);R(ctx,'#c5ddd3',23,-31,16,3);R(ctx,ink,39,-37,2,2);R(ctx,'#f4d45d',39,-32,6,6);}
  if(c.id==='kaan'){R(ctx,'#e1b968',12,-46,15,4);R(ctx,'#554155',19,-43,4,8);poly(ctx,ink,[[15,-45],[17,-82],[22,-91],[26,-83],[24,-45]]);poly(ctx,'#bccbe9',[[18,-46],[19,-81],[22,-86],[23,-81],[21,-46]]);R(ctx,'#f2df9b',18,-75,3,16);}
 }else{arm(ctx,c.skin,c.outfit,-1,pose,time);arm(ctx,c.skin,c.outfit,1,pose,time);}
 // Face and silhouettes inspired by each friend's reference, rather than filtered photos.
 const headX=bear?-3:0;const wide=c.id==='murat'||c.id==='sukru'?12:11;
 R(ctx,c.skin,-4,-40,8,6);
 poly(ctx,ink,[[headX-wide+3,-60],[headX+wide-3,-60],[headX+wide+1,-55],[headX+wide+1,-43],[headX+wide-4,-38],[headX-wide+4,-38],[headX-wide-1,-43],[headX-wide-1,-55]]);
 poly(ctx,c.skin,[[headX-wide+3,-57],[headX+wide-3,-57],[headX+wide-1,-54],[headX+wide-1,-44],[headX+wide-4,-40],[headX-wide+4,-40],[headX-wide+1,-44],[headX-wide+1,-54]]);
 R(ctx,c.skin,headX-wide-3,-50,3,6);R(ctx,c.skin,headX+wide,-50,3,6);R(ctx,'#a47666',headX+wide-2,-48,2,6);
 if(!bear)hair(ctx,c.id==='cevdet'?'curly':c.id==='kamil'||c.id==='yagiz'?'long':c.id==='eren'||c.id==='utku'?'swoop':c.id==='murat'||c.id==='umut'?'crew':'short',c.hair);
 if(bear){R(ctx,'#eee3c9',-24,-42,13,14);R(ctx,'#eee3c9',12,-42,12,13);R(ctx,'#ddd2b5',-24,-31,14,7);
   // Signature black-and-white checker beanie.
   R(ctx,ink,-15,-62,25,14);R(ctx,'#e9e1d0',-13,-60,21,10);
   for(let r=0;r<3;r++)for(let col=0;col<5;col++)if((r+col)%2===0)R(ctx,ink,-13+col*5,-60+r*5,5,5);
   R(ctx,ink,-18,-64,5,5);R(ctx,'#e9e1d0',-17,-63,3,3);
 }
 if(c.id==='yagiz'){R(ctx,ink,-13,-70,27,17);R(ctx,'#383033',-11,-68,23,14);R(ctx,'#665045',-9,-66,19,3);R(ctx,'#e0b879',-2,-64,4,9);}
 if(c.id==='eren'){R(ctx,'#33243d',-15,-63,28,8);R(ctx,ink,-11,-72,23,12);R(ctx,'#c8485a',-9,-70,19,9);R(ctx,'#e9be66',-6,-66,13,2);R(ctx,'#f3d76e',-3,-69,6,4);R(ctx,'#c8485a',-16,-66,6,14);R(ctx,'#df515f',14,-62,8,9);R(ctx,'#f5d15c',19,-65,5,5);}
 if(c.id==='sukru'||c.id==='kaan')glasses(ctx,c.id==='sukru');
 else if(pose==='hurt'){R(ctx,ink,-10,-48,7,2);R(ctx,ink,4,-48,7,2);R(ctx,ink,-7,-43,14,2);}
 else if(c.id==='yagiz'){eye(ctx,-7,-47);eye(ctx,7,-47);R(ctx,ink,-9,-52,7,1);R(ctx,ink,3,-52,7,1);R(ctx,'#723d3a',-4,-42,9,2);}
 else{eye(ctx,-7,-48);eye(ctx,7,-48);R(ctx,c.hair,-10,-52,8,2);R(ctx,c.hair,3,-52,8,2);R(ctx,ink,-3,-44,c.id==='murat'?7:5,2);}
 if(c.id==='umut')beard(ctx,'#66514b');
 if(c.id==='utku'){R(ctx,'#fff0da',-6,-44,12,3);R(ctx,ink,-4,-42,8,1);}
 if(c.id==='eren'){R(ctx,'#ead1b2',-7,-44,14,2);R(ctx,'#9b5a51',0,-45,2,2);}
 if(c.id==='furkan'){R(ctx,'#efbb9e',-4,-44,9,2);R(ctx,ink,-2,-43,6,1);}
 if(pose==='special'&&c.id==='sukru'){R(ctx,'#f5db73',-24,-58,4,4);R(ctx,'#f5db73',-28,-52,3,3);}
 ctx.restore();
};
})();
