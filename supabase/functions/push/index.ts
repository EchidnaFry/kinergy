// Volá ju Database Webhook pri novom upozornení. Tajné kľúče sú iba v Secrets.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
const env = (k) => Deno.env.get(k);
webpush.setVapidDetails(env('VAPID_SUBJECT'), env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));
const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));

Deno.serve(async (req) => {
  if (!env('HOOK_SECRET') || req.headers.get('x-hook-secret') !== env('HOOK_SECRET')) return new Response('no', { status: 401 });
  const { record } = await req.json();
  if (!record || record.read_at) return new Response('skip');
  const { data } = await sb.from('push_subscriptions').select().eq('user_id', record.user_id);
  await Promise.all((data ?? []).map((s) =>
    webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify({ title: record.title, link: record.link, tag: record.dedupe }))
      .catch(async (e) => {
        if (e.statusCode === 404 || e.statusCode === 410) await sb.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
        else console.error(e.statusCode);
      })));
  return new Response('ok');
});
