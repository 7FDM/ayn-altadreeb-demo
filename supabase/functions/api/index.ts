/* نقطة الدخول في Supabase Edge Functions: القاعدة والمخزن وعنوان الموقع المسموح */
import postgres from 'npm:postgres@3.4.5';
import { server } from './app.ts';
import { Bad } from './schema.ts';
import type { Store } from './app.ts';

const SITES = ['https://7fdm.github.io', 'https://ayn-altadreeb.fdm-ahda-demo.workers.dev'];
const env = (k: string) => Deno.env.get(k) || '';
const sql = postgres(env('SUPABASE_DB_URL'), { max: 2, idle_timeout: 20, prepare: false, onnotice: () => {} });

const key = env('SUPABASE_SERVICE_ROLE_KEY') || JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}').default || '', bucket = 'attachments';
async function storage(path: string, init: RequestInit = {}) {
  const r = await fetch(`${env('SUPABASE_URL')}/storage/v1/object/${path}`, { ...init, headers: { apikey: key, authorization: `Bearer ${key}`, ...init.headers } });
  if (!r.ok) throw new Error(`storage ${init.method || 'GET'} ${r.status} ${await r.text()}`);
  return r;
}
const store: Store = {
  put: async (name, bytes) => { await (await storage(`${bucket}/${name}`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: bytes as BodyInit })).body?.cancel(); },
  get: async name => new Uint8Array(await (await storage(`${bucket}/${name}`)).arrayBuffer()),
  del: async names => { await (await storage(bucket, { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prefixes: names }) })).body?.cancel(); },
};
const handle = server(sql, store);

Deno.serve(async (r: Request) => {
  const origin = r.headers.get('origin') || '', url = new URL(r.url);
  const headers = new Headers({ vary: 'Origin', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  if (SITES.includes(origin)) headers.set('access-control-allow-origin', origin);
  if (r.method === 'OPTIONS') {
    headers.set('access-control-allow-methods', 'GET, POST, PUT, DELETE');
    headers.set('access-control-allow-headers', 'content-type, x-ayn-session, x-filename');
    headers.set('access-control-max-age', '7200');
    return new Response(null, { status: 204, headers });
  }
  let filename = '';
  try { filename = decodeURIComponent(r.headers.get('x-filename') || ''); } catch { /* اسم تالف يُرفض لاحقًا */ }
  const out = await handle({
    method: r.method, path: url.pathname.replace(/^(\/functions\/v1)?\/api\b/, '/api'), query: url.searchParams, filename,
    session: r.headers.get('x-ayn-session') || '', ip: r.headers.get('cf-connecting-ip') || (r.headers.get('x-forwarded-for') || '').split(',')[0].trim(),
    async bytes(limit) {
      const big = () => new Bad(`الحجم أكبر من المسموح (${limit / 1048576} ميجابايت)`, 413);
      if (+(r.headers.get('content-length') || 0) > limit) throw big();
      const b = new Uint8Array(await r.arrayBuffer());
      if (b.length > limit) throw big();
      return b;
    },
  });
  headers.set('content-type', out.type || 'application/json; charset=utf-8');
  if (out.name) headers.set('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(out.name)}`);
  return new Response(out.body instanceof Uint8Array ? out.body as BodyInit : JSON.stringify(out.body), { status: out.status, headers });
});
