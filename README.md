# KINERGY: Better together.

Rodinná fitness aplikácia (PWA). Statický frontend (vanilla JS) + Supabase (Auth, Postgres s RLS, Storage, Realtime).
Jedna inštalácia = jedna rodina. Žiadny build krok nie je nutný na vývoj; `npm run build` iba skladá nasaditeľný priečinok `dist/`.

## 1. Supabase (raz)

1. Na supabase.com vytvor projekt.
2. Otvor `supabase/schema.sql` a **prepíš `ZMEN-MA-na-tajny-kod`** na vlastný tajný text (aspoň 12 znakov). Je to kód, ktorým sa zaregistruje prvý správca.
   (Ak ho zabudneš zmeniť, `008_fixes.sql` ho zmaže a nebudeš sa vedieť zaregistrovať. To je zámer, bezpečnejšie než verejný kód.)
3. V **SQL Editore** spusti postupne, každý súbor **presne raz**, v tomto poradí:
   `schema.sql`, potom všetky súbory `002_…` až `030_…` podľa čísla (aktuálne končia súborom `030_junior.sql`).
4. Authentication > Providers > Email: nechaj zapnuté **Confirm email**.
5. Authentication > URL Configuration: **Site URL** = adresa appky (lokálne `http://localhost:8000`, po nasadení tvoja doména). Pridaj ju aj do **Redirect URLs**.
6. Authentication > SMTP: nastav vlastný SMTP. Vstavané posielanie e-mailov v Supabase je len na skúšanie a cudzím adresám nepošle, takže pozvaní členovia by nedostali potvrdzovací e-mail.
7. Project Settings > API: skopíruj **Project URL** a **anon / publishable** kľúč. Service_role kľúč nikdy nikde nepoužívaj vo frontende.

**Už máš nainštalovanú staršiu verziu?** Spusti iba `008_fixes.sql`. Opravuje komentáre (padali), sprísňuje bezpečnosť fotiek a odstraňuje predvolený admin kód.

## 2. Lokálne spustenie

```bash
npm install                 # iba kvôli testom a buildu; appka samotná nič nepotrebuje
cp .env.example .env        # vyplň SUPABASE_URL a SUPABASE_ANON_KEY
```
Do `js/config.js` doplň tie isté dve hodnoty (lokálny server číta tento súbor, `.env` číta až build):
```js
const SUPABASE_URL='https://TVOJ-PROJEKT.supabase.co';
const SUPABASE_KEY='tvoj-anon-kluc';
```
```bash
npm run dev                 # http://localhost:8000   (alebo: python -m http.server 8000)
```
Otvor appku, klikni **Mám pozvánku**, zadaj tajný kód zo `schema.sql`, meno, používateľské meno, názov rodiny, e-mail a heslo. Potvrď e-mail a prihlás sa. Stávaš sa správcom.
Pozor: kód prvého správcu platí **7 dní** od spustenia `schema.sql`. Ak vyprší:
`update invites set expires_at = now() + interval '7 days' where code = 'tvoj-kod';`

Ďalších členov pozývaš v **Nastavenia > Pozvánky** (odkaz platí 7 dní, pre jedného človeka).

## 3. Testy

```bash
npm test      # check + lint + databázové scenáre + UI smoke test
```
- `npm run check`: referencie v `index.html`/`sw.js`/manifeste, syntax, konfigurácia.
- `npm run lint`: nedefinované/duplicitné globálne premenné naprieč skriptami.
- `npm run test:db`: všetky migrácie na reálnom Postgrese (PGlite), scenáre pod RLS ako reálni používatelia, bezpečnostné sondy.
- `npm run test:ui`: appka v jsdom proti mocku Supabase, všetky trasy v prázdnom aj naplnenom stave, hlavné akcie, XSS payloady.

Netestuje sa živý Supabase, skutočný prehliadač, e-maily ani push. Pozri "Čo si over ručne".

## 4. Produkčný build a nasadenie

```bash
SUPABASE_URL=https://TVOJ-PROJEKT.supabase.co SUPABASE_ANON_KEY=... npm run build
```
Vznikne `dist/` (index, CSS, JS, ikony, manifest, service worker, `_headers`). Build **zlyhá**, ak chýba konfigurácia, ak kľúč vyzerá ako `service_role`/`sb_secret_`, alebo ak chýba odkazovaný súbor. `npm run build:test` povolí zástupné hodnoty (iba na overenie postupu).

Vyžaduje sa **HTTPS** (inak nefunguje service worker, inštalácia ani push). Hocijaký statický hosting:

| Hosting | Nastavenie |
|---|---|
| **Netlify** | Import z gitu. `netlify.toml` už obsahuje build aj `dist`. Environment variables: `SUPABASE_URL`, `SUPABASE_ANON_KEY`. |
| **Vercel** | Import z gitu. `vercel.json` obsahuje build, výstup aj hlavičky. Rovnaké env variables. |
| **Cloudflare Pages** | Build command `npm run build`, output `dist`. Hlavičky z `_headers`. Rovnaké env variables. |
| **Ručne** | `npm run build`, nahraj obsah `dist/` na hosting. |

Po nasadení: v Supabase nastav **Site URL** a **Redirect URLs** na ostrú doménu.

Hlavičky (`_headers`/`vercel.json`) obsahujú Content-Security-Policy povoľujúcu iba vlastnú doménu, `cdn.jsdelivr.net`, Google Fonts a `*.supabase.co`. Appka používa inline `onclick`, preto CSP povoľuje `'unsafe-inline'` pre skripty a obmedzuje najmä to, kam sa dajú posielať dáta. Ak používaš vlastnú doménu Supabase, pridaj ju do `connect-src`/`img-src`. Ak by po nasadení niečo zmizlo, pozri konzolu prehliadača (CSP chyby) a skús hlavičku dočasne premenovať na `Content-Security-Policy-Report-Only`.

## Storky (24 hodín)

Na úvodnej strane je nad feedom pás storiek. Ťuk na profilovku otvorí storku, vpravo ďalšia, vľavo späť, podržanie pozastaví, potiahnutie nadol zavrie. Člen, ktorý má storku, má okolo profilovky modrý rámik (po pozretí sivý). Pridáva sa cez **Pridať > Storka**: fotka, video (najviac 7 s, do 30 MB; MP4, WebM alebo MOV) alebo samotný text na farebnom pozadí, text sa dá dať hore, do stredu alebo dole. Autor vidí, kto storku videl.

- Migrácia `024_stories.sql` (spusti raz po 023) vytvorí tabuľky, súkromný bucket `stories` a pravidlá. Pred jej spustením appka funguje ďalej, storky sa len nezobrazujú.
- Storka všetkým zmizne presne po 24 hodinách (databáza ju už nevydá). Súbory a riadky zmaže automaticky appka, keď ju ktorýkoľvek člen po vypršaní otvorí (najviac raz za 10 minút). Netreba cron ani server.
- Dĺžku videa (7 s) kontroluje iba appka v prehliadači. Databáza vie obmedziť len veľkosť (30 MB) a typ súboru.
- iPhone nahráva video ako MOV (HEVC). Prehrá sa na iPhone a v Safari, v niektorých prehliadačoch na Androide alebo počítači nemusí. Ak to členom vadí, nech nahrajú MP4.
- V Supabase na free pláne je celkový limit veľkosti súboru 50 MB. Limit bucketu `stories` je 30 MB.

## 5. Voliteľné: push upozornenia
Pozri `PUSH.md` (tajomstvá: `supabase/functions/.env.example`). Bez toho appka funguje, upozornenia sa len zobrazujú vnútri appky.

## 6. Čo si over ručne po prvom nasadení
Na skutočnom mobile a Supabase projekte (toto automatické testy nepokryjú):
1. Registrácia cez pozvánku, prišiel potvrdzovací e-mail, prihlásenie.
2. Fotka z mobilu (profil, aktivita, chat) sa nahrá a zobrazí.
3. Inštalácia na plochu (Android: ponuka prehliadača; iPhone: Safari > Zdieľať > Pridať na plochu). Po zapnutí režimu lietadlo sa appka otvorí a ukáže offline pruh.
4. Dve zariadenia naraz: správa v chate sa zobrazí hneď (realtime).
5. Vzhľad na úzkom displeji (360 px): spodná navigácia, formulár aktivity, kalendár.

## Štruktúra
`index.html`, `manifest.json`, `sw.js`, `css/`, `js/` (appka), `icons/`, `supabase/` (SQL + push funkcia), `scripts/` (build, lint, dev server), `tests/`. Integrácie so zdravotnými službami: `INTEGRACIE.md`.
- Migrácia `025_daily_levels.sql` (spusti raz po 024, pred nasadením appky) pridá do 30-dňovej výzvy úroveň Extrém a body podľa úrovne.
- Migrácia `026_daily_10.sql` (spusti raz po 025) skráti výzvu na 10 dní.
- Migrácia `027_family.sql` (spusti raz) zmení automatickú rodinnú výzvu: bez limitu, cieľ podľa počtu zapojených.
- Migrácia `028_journey_world.sql` (spusti raz) predĺži rodinnú cestu do Tokia.
- Migrácia `029_goal.sql` (spusti raz po 027) pridá Môj týždenný cieľ.
- Migrácia `030_junior.sql` (spusti raz po 029) pridá junior režim.
