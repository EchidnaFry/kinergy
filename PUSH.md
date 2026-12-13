# Push notifikácie – nastavenie
1. `npx web-push generate-vapid-keys` (vypíše verejný a súkromný kľúč).
2. Do js/config.js pridaj: `const VAPID_PUBLIC='verejný kľúč';`
3. Nastav tajomstvá (súkromný kľúč NIKDY do frontendu):
   `npx supabase login` a `npx supabase link --project-ref TVOJ_REF`
   `npx supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:ty@domena.sk HOOK_SECRET=dlhy-nahodny-text`
4. `npx supabase functions deploy push --no-verify-jwt`
5. Dashboard > Database > Webhooks: nový webhook, tabuľka notifications, udalosti Insert a Update, typ HTTP POST na https://TVOJ_REF.supabase.co/functions/v1/push, hlavička x-hook-secret = HOOK_SECRET.
6. Appka musí bežať cez HTTPS. Na iPhone (iOS 16.4+) ju najprv pridaj na plochu a push zapni v nej.

## Voliteľné: uzatváranie týždňa bez otvorenia appky
Zapni rozšírenie pg_cron a spusti:
`select cron.schedule('kinergy-week','5 * * * *','select public.sync_badges()');`
