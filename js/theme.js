// Vzhľad: témy a vlastná farba. Ukladá sa v zariadení (localStorage), takže si ju každý nastaví po svojom.
const THEMES={
 smaragd:{n:'Smaragd',c:'#2df29a',h:152},
 ocean:{n:'Oceán',c:'#38b6ff',h:205},
 fialova:{n:'Fialová',c:'#a78bfa',h:260},
 ruzova:{n:'Ružová',c:'#ff6fae',h:335},
 zapad:{n:'Západ slnka',c:'#ff9a3c',h:28},
 citron:{n:'Citrón',c:'#d9f24a',h:68},
 cervena:{n:'Červená',c:'#ff5a5f',h:357}
};
const THEME_KEY='kinergy_theme';
const hex2rgb=h=>{h=h.replace('#','');return[0,2,4].map(i=>parseInt(h.slice(i,i+2),16))};
const rgb2hsl=([r,g,b])=>{r/=255;g/=255;b/=255;const M=Math.max(r,g,b),m=Math.min(r,g,b),l=(M+m)/2;let h=0,s=0;
 if(M!==m){const d=M-m;s=l>.5?d/(2-M-m):d/(M+m);h=M===r?(g-b)/d+(g<b?6:0):M===g?(b-r)/d+2:(r-g)/d+4;h*=60}
 return[h,s*100,l*100]};
const hsl=(h,s,l)=>`hsl(${Math.round(h)} ${Math.round(s)}% ${Math.round(l)}%)`;
function themeVars(c,bgTone){
 const rgb=hex2rgb(c),[h,s0]=rgb2hsl(rgb),s=Math.max(20,Math.min(s0,100)),tone=bgTone??h;
 const light=rgb2hsl(rgb)[2]>=50;
 return{
  '--go':c,'--gr':rgb.join(' '),'--edge':`rgb(${rgb.join(' ')} / .25)`,'--glow':`0 0 18px rgb(${rgb.join(' ')} / .18)`,
  '--f1':hsl(h,Math.min(100,s+5),Math.min(72,rgb2hsl(rgb)[2]+8)),'--f2':hsl(h,s,Math.max(38,rgb2hsl(rgb)[2]-16)),
  '--ink':light?hsl(tone,60,7):'#fff',
  '--bg':hsl(tone,28,3.5),'--card':hsl(tone,22,7),'--line':hsl(tone,20,14),'--mute':hsl(tone,10,62),
  '--c1':hsl(tone,26,10),'--c2':hsl(tone,28,5),'--on':hsl(h,45,16),'--hr':hex2rgb(hslHex(tone,35,4)).join(' '),
  '--l1':hsl(h,40,19),'--l2':hsl(h,45,30),'--l3':hsl(h,48,42)
 }}
function hslHex(h,s,l){s/=100;l/=100;const a=s*Math.min(l,1-l),f=n=>{const k=(n+h/30)%12,v=l-a*Math.max(-1,Math.min(k-3,9-k,1));return Math.round(255*v).toString(16).padStart(2,'0')};return'#'+f(0)+f(8)+f(4)}
function themeGet(){try{const t=JSON.parse(localStorage.getItem(THEME_KEY)||'null');if(t&&/^#[0-9a-f]{6}$/i.test(t.c))return t}catch{}return{id:'smaragd',c:THEMES.smaragd.c}}
function themeApply(t){
 const r=document.documentElement.style,def=t.id==='smaragd';
 const names=['--go','--gr','--edge','--glow','--f1','--f2','--ink','--bg','--card','--line','--mute','--c1','--c2','--on','--hr','--l1','--l2','--l3'];
 if(def){names.forEach(n=>r.removeProperty(n))}
 else{const v=themeVars(t.c,THEMES[t.id]?.h);for(const k in v)r.setProperty(k,v[k])}
 const m=document.querySelector('meta[name=theme-color]');if(m)m.content=def?'#050a08':hslHex(THEMES[t.id]?.h??rgb2hsl(hex2rgb(t.c))[0],28,3.5);
}
function themeSave(t){try{localStorage.setItem(THEME_KEY,JSON.stringify(t))}catch{}themeApply(t)}
function themePick(id){themeSave({id,c:THEMES[id].c});themeMark()}
function themeCustom(c){themeSave({id:'vlastna',c});themeMark()}
function themeReset(){themePick('smaragd')}
function themeMark(){const t=themeGet();document.querySelectorAll('.themes button[data-t]').forEach(b=>b.classList.toggle('on',b.dataset.t===t.id));
 const i=document.getElementById('tcustom');if(i)i.value=t.c;const b=document.querySelector('.themes label.tc');if(b)b.classList.toggle('on',t.id==='vlastna')}
function themeHtml(){
 const t=themeGet();
 return `<h2>Vzhľad</h2><p class="mute">Vyber si tému alebo vlastnú farbu. Platí len na tomto zariadení.</p><div class="themes">${Object.entries(THEMES).map(([id,x])=>`<button type="button" data-t="${id}" class="${t.id===id?'on':''}" onclick="themePick('${id}')" aria-label="Téma ${x.n}"><i style="background:${x.c}"></i>${x.n}</button>`).join('')}<label class="tc ${t.id==='vlastna'?'on':''}"><input id="tcustom" type="color" value="${t.c}" oninput="themeCustom(this.value)" aria-label="Vlastná farba"><span>Vlastná farba</span></label></div>`;
}
themeApply(themeGet());
