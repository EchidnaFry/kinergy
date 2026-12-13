// Produkčný build: overí projekt, vloží konfiguráciu z prostredia a zloží priečinok dist/ na nasadenie.
// Použitie:  npm run build            (vyžaduje SUPABASE_URL a SUPABASE_ANON_KEY alebo vyplnený js/config.js)
//            npm run build:test       (povolí zástupné hodnoty, len na overenie postupu)
//            npm run check            (iba kontroly, nič nezapisuje)
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),dist=path.join(root,'dist');
const args=new Set(process.argv.slice(2)),checkOnly=args.has('--check'),allowPlaceholder=args.has('--allow-placeholder')||checkOnly;
const errors=[],warns=[];const bad=m=>errors.push(m),warn=m=>warns.push(m);

// --- .env (voliteľné) + premenné prostredia hostingu
const env={...process.env};
const envFile=path.join(root,'.env');
if(fs.existsSync(envFile))for(const l of fs.readFileSync(envFile,'utf8').split(/\r?\n/)){const m=l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);if(m&&!l.trim().startsWith('#')&&env[m[1]]===undefined)env[m[1]]=m[2].replace(/^["']|["']$/g,'')}

// --- súbory, ktoré sa nasadzujú
const SHIP=['index.html','manifest.json','sw.js','_headers','css','js','icons','img'];
const exists=p=>fs.existsSync(path.join(root,p));
for(const f of ['index.html','manifest.json','sw.js','css/style.css','js/config.js','js/app.js','icons/icon-192.png','icons/icon-512.png'])if(!exists(f))bad(`Chýba povinný súbor: ${f}`);

// --- referencie z index.html, sw.js a manifestu musia existovať
const html=exists('index.html')?fs.readFileSync(path.join(root,'index.html'),'utf8'):'';
const local=u=>u&&!/^(https?:|data:|#|mailto:)/.test(u);
const refs=[...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m=>m[1]).filter(local);
const swSrc=exists('sw.js')?fs.readFileSync(path.join(root,'sw.js'),'utf8'):'';
const swList=(swSrc.match(/F=\[(.*?)\]/s)?.[1]||'').match(/'[^']+'/g)?.map(x=>x.slice(1,-1))||[];
let manifest={};try{manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8'))}catch(e){bad('manifest.json nie je platný JSON: '+e.message)}
const mIcons=(manifest.icons||[]).map(i=>i.src);
for(const r of new Set([...refs,...swList.filter(x=>x!=='./'),...mIcons]))if(!exists(r.split('?')[0]))bad(`Odkazovaný súbor neexistuje: ${r}`);
for(const r of refs.filter(x=>x.startsWith('js/')))if(!swList.includes(r))warn(`Service worker necachuje ${r} (offline kostra bude neúplná)`);
if(!manifest.icons?.some(i=>i.sizes==='512x512'))bad('manifest.json nemá ikonu 512x512 (nutné pre inštaláciu)');
if(manifest.display!=='standalone')warn('manifest.display nie je standalone');

// --- syntax všetkých JS
for(const f of [...fs.readdirSync(path.join(root,'js')).map(x=>'js/'+x),'sw.js'].filter(x=>x.endsWith('.js'))){
  const r=spawnSync(process.execPath,['--check',path.join(root,f)],{encoding:'utf8'});if(r.status)bad(`Syntaktická chyba v ${f}:\n${r.stderr}`)}

// --- konfigurácia
const cfgSrc=exists('js/config.js')?fs.readFileSync(path.join(root,'js/config.js'),'utf8'):'';
const pick=(k,re)=>env[k]??cfgSrc.match(re)?.[1];
const url=pick('SUPABASE_URL',/SUPABASE_URL\s*=\s*'([^']*)'/),key=pick('SUPABASE_ANON_KEY',/SUPABASE_KEY\s*=\s*'([^']*)'/),vapid=pick('VAPID_PUBLIC',/VAPID_PUBLIC\s*=\s*'([^']*)'/),giphy=pick('GIPHY_KEY',/GIPHY_KEY\s*=\s*'([^']*)'/);
const placeholder=!url||/TVOJ/.test(url)||!key||/TVOJ/.test(key);
if(placeholder)(allowPlaceholder?warn:bad)('Chýba konfigurácia Supabase: nastav SUPABASE_URL a SUPABASE_ANON_KEY (premenné prostredia, .env alebo js/config.js).');
else{
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$/i.test(url)&&!/^https:\/\//.test(url))bad('SUPABASE_URL musí byť https:// adresa projektu.');
  if(/^sb_secret_/.test(key))bad('SUPABASE_ANON_KEY je TAJNÝ kľúč (sb_secret_). Do frontendu patrí iba verejný/publishable kľúč.');
  const jwt=key.split('.');if(jwt.length===3){try{const p=JSON.parse(Buffer.from(jwt[1],'base64url').toString());if(p.role==='service_role')bad('SUPABASE_ANON_KEY je kľúč service_role. Ten nikdy nepatrí do frontendu, použi anon/publishable kľúč.')}catch{}}
}
if(!vapid)(allowPlaceholder?warn:bad)('Chýba VAPID_PUBLIC: push notifikácie by v nasadenej appke NEFUNGOVALI. Nastav premennú VAPID_PUBLIC v hostingu (Netlify/Vercel > Environment variables) alebo ju pridaj do js/config.js.');
if(vapid&&!/^[A-Za-z0-9_-]{80,100}$/.test(vapid))bad('VAPID_PUBLIC nevyzerá ako verejný VAPID kľúč (base64url, ~87 znakov).');

if(giphy&&!/^[A-Za-z0-9]{20,64}$/.test(giphy))bad('GIPHY_KEY nevyzerá ako API kľúč z developers.giphy.com.');
const done=()=>{for(const w of warns)console.warn('VAROVANIE:',w);if(errors.length){for(const e of errors)console.error('CHYBA:',e);console.error(`\nBuild zlyhal (${errors.length} chýb).`);process.exit(1)}};
if(checkOnly){done();console.log(`Kontrola OK: ${refs.length} odkazov, ${swList.length} súborov v cache, ${fs.readdirSync(path.join(root,'js')).length} JS súborov.`+(warns.length?` Varovaní: ${warns.length}.`:''));process.exit(0)}
done();

// --- dist
fs.rmSync(dist,{recursive:true,force:true});fs.mkdirSync(dist,{recursive:true});
for(const p of SHIP)if(exists(p))fs.cpSync(path.join(root,p),path.join(dist,p),{recursive:true});
if(!placeholder){
  fs.writeFileSync(path.join(dist,'js/config.js'),`// Vygenerované buildom. Obsahuje iba verejné hodnoty.\nconst SUPABASE_URL=${JSON.stringify(url)};\nconst SUPABASE_KEY=${JSON.stringify(key)};\n${vapid?`const VAPID_PUBLIC=${JSON.stringify(vapid)};\n`:''}${giphy?`const GIPHY_KEY=${JSON.stringify(giphy)};\n`:''}`);
}
// cache service workera sa mení s obsahom, takže po nasadení sa stará verzia zahodí
const h=crypto.createHash('sha256');
(function walk(d){for(const f of fs.readdirSync(d).sort()){const p=path.join(d,f);fs.statSync(p).isDirectory()?walk(p):f!=='sw.js'&&h.update(f).update(fs.readFileSync(p))}})(dist);
const stamp=h.digest('hex').slice(0,10),swp=path.join(dist,'sw.js');
fs.writeFileSync(swp,fs.readFileSync(swp,'utf8').replace(/const C='[^']*'/,`const C='kinergy-${stamp}'`));
let n=0,size=0;(function walk(d){for(const f of fs.readdirSync(d)){const p=path.join(d,f);fs.statSync(p).isDirectory()?walk(p):(n++,size+=fs.statSync(p).size)}})(dist);
console.log(`Build OK: dist/ (${n} súborov, ${(size/1024).toFixed(1)} KB), cache kinergy-${stamp}${placeholder?'\nPOZOR: build so zástupnou konfiguráciou. Appka sa nepripojí na databázu.':''}`);
