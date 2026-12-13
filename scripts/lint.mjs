// Lint: skripty sa v prehliadači načítavajú ako jeden globálny rozsah, preto ich spojíme v poradí z index.html
// a hľadáme nedefinované premenné, duplicitné deklarácie a pod. (chyby, ktoré by spadli až v prehliadači).
import {ESLint} from 'eslint';import globals from 'globals';import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const files=[...html.matchAll(/<script (?:defer )?src="(js\/[^"]+)"/g)].map(m=>m[1]);
let code='',map=[];for(const f of files){const t=fs.readFileSync(path.join(root,f),'utf8');map.push([code.split('\n').length,f]);code+=t+'\n'}
const eslint=new ESLint({overrideConfigFile:true,overrideConfig:[{files:['sw.js'],languageOptions:{globals:globals.serviceworker}},{
  files:['js/**/*.js','__bundle.js','sw.js'],languageOptions:{ecmaVersion:2023,sourceType:'script',globals:{...globals.browser,supabase:'readonly',VAPID_PUBLIC:'readonly',GIPHY_KEY:'readonly'}},
  linterOptions:{reportUnusedDisableDirectives:false},
  rules:{'no-undef':'error','no-redeclare':['error',{builtinGlobals:false}],'no-dupe-keys':'error','no-dupe-args':'error','no-unreachable':'error','no-const-assign':'error','no-func-assign':'error',
   'no-self-assign':'error','use-isnan':'error','valid-typeof':'error','no-unsafe-negation':'error','no-dupe-else-if':'error','no-duplicate-case':'error','no-import-assign':'error','no-invalid-regexp':'error'}}]});
const [r]=await eslint.lintText(code,{filePath:path.join(root,'__bundle.js')});
const where=l=>{let hit=map[0];for(const m of map)if(m[0]<=l)hit=m;return `${hit[1]}:${l-hit[0]+1}`};
for(const m of r.messages)console.error(`${where(m.line)}  ${m.severity===2?'chyba':'varovanie'}  ${m.message}  (${m.ruleId||'parse'})`);
const swr=(await eslint.lintText(fs.readFileSync(path.join(root,'sw.js'),'utf8'),{filePath:path.join(root,'sw.js')}))[0];
for(const m of swr.messages)console.error(`sw.js:${m.line}  ${m.message} (${m.ruleId})`);
const n=r.messages.filter(m=>m.severity===2).length+swr.messages.filter(m=>m.severity===2).length;
console.log(n?`Lint: ${n} chýb`:`Lint OK (${files.length} skriptov + sw.js)`);process.exit(n?1:0);
