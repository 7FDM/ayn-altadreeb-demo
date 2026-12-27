/* يحفظ ملفات النسخة التجريبية في الجهاز لتعمل دون إنترنت. ما يكتبه المستخدم يحفظه worker.js.
   عند كل فتح مع وجود اتصال يقارن الملفات بالمنشور ويجلب الجديد، ولا يعتمد الجديد إلا إذا طابقت كل ملفاته version.json، حتى لا تختلط نسختان. شغّل stamp.py قبل كل رفع.
   ملفات index.html و app.css تُكتشف وحدها. أضف إلى EXTRA أي ملف لا يُذكر فيهما. */
const PREFIX = 'ayn-demo-', DONE = '__complete', WAIT = 3000;
const EXTRA = ['worker.js', 'app.zip', 'print-logo.png', 'icon-192.png', 'icon-512.png', 'icon-mask.png'];
/* المحرك كبير ونادر التغيير: لا يُعاد تنزيله إلا إذا تغير LOCK */
const LOCK = 'pyodide/pyodide-lock.json';
const ENGINE = ['pyodide/pyodide.asm.mjs', 'pyodide/pyodide.asm.wasm', 'pyodide/pyodide.mjs', 'pyodide/python_stdlib.zip'];

let current = null, checking = null;
const abs = (f, base = self.registration.scope) => new URL(f, base).href;
const inScope = u => u.startsWith(self.registration.scope);
const found = (text, re, base) => [...text.matchAll(re)].map(m => abs(m[1], base)).filter(inScope);

async function get(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  /* no-cache: وإلا استعمل المتصفح نسخة ذاكرته القديمة بدل ما حُفظ هنا */
  return new Response(await r.blob(), { headers: { 'Content-Type': r.headers.get('Content-Type') || '', 'Cache-Control': 'no-cache' } });
}
/* يرفض النسخة إن كان أي ملف فيها لا يطابق بصمته: النشر لم يكتمل بعد، والمحفوظ السابق يبقى حتى الفتح التالي */
async function verify(files) {
  const { files: want } = await (await get(abs('version.json'))).json(), root = abs('./');
  await Promise.all([...files].map(async ([u, r]) => {
    const name = u.split('?')[0].slice(root.length) || 'index.html';
    if (!(name in want)) return;
    const sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await r.clone().arrayBuffer()))].map(b => b.toString(16).padStart(2, '0')).join('');
    if (sum !== want[name]) throw new Error('mixed ' + name);
  }));
}
async function same(a, b) {
  if (!a || !b) return false;
  const [x, y] = (await Promise.all([a.clone().arrayBuffer(), b.clone().arrayBuffer()])).map(v => new Uint8Array(v));
  return x.length === y.length && x.every((v, i) => v === y[i]);
}
/* أسماء النسخ المكتملة، الأحدث أولًا */
async function complete() {
  const names = (await caches.keys()).filter(k => /^\d+$/.test(k.slice(PREFIX.length)) && k.startsWith(PREFIX)).sort().reverse(), out = [];
  for (const k of names) if (await (await caches.open(k)).match(abs(DONE))) out.push(k);
  return out;
}
/* يجلب المنشور، ويحفظه نسخة كاملة جديدة إن اختلف عن المحفوظ. إن انقطع الاتصال في المنتصف تبقى النسخة السابقة كما هي */
async function refresh() {
  const [name] = await complete(), old = name && await caches.open(name), files = new Map();
  const load = urls => Promise.all([...new Set(urls)].filter(u => !files.has(u)).map(async u => files.set(u, await get(u))));
  const root = abs('./');
  await load([root]);
  const linked = found(await files.get(root).clone().text(), /<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+)"/g);
  await load([...linked, ...[...EXTRA, LOCK].map(f => abs(f))]);
  for (const css of linked.filter(u => /\.css(\?|$)/.test(u)))
    await load(found(await files.get(css).clone().text(), /url\(\s*['"]?([^'")]+)['"]?\s*\)/g, css));

  await verify(files);
  const keepEngine = old && await same(await old.match(abs(LOCK)), files.get(abs(LOCK)));
  if (keepEngine) {
    const equal = await Promise.all([...files].map(async ([u, r]) => same(await old.match(u), r)));
    if (equal.every(Boolean)) return;
  }
  const next = PREFIX + Date.now(), c = await caches.open(next);
  try {
    await Promise.all([...files].map(([u, r]) => c.put(u, r)));
    await Promise.all(ENGINE.map(async f => c.put(abs(f), keepEngine && await old.match(abs(f)) || await get(abs(f)))));
    await c.put(abs(DONE), new Response(''));
  } catch (e) { await caches.delete(next); throw e; }
}
const check = () => checking ||= refresh().finally(() => { checking = null; });

/* يعتمد أحدث نسخة مكتملة ويحذف ما قبلها. يحدث عند فتح الصفحة فقط، حتى لا تختلط ملفات نسختين */
async function promote() {
  const [name, ...older] = await complete();
  current = name || null;
  await Promise.all(older.map(k => caches.delete(k)));
}

self.addEventListener('install', e => e.waitUntil((async () => { await check(); await self.skipWaiting(); })()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  await promote();
  for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== current) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !inScope(e.request.url)) return;
  const page = e.request.mode === 'navigate', url = new URL(e.request.url);
  /* النسخة الفعلية تعمل بالاتصال ولا تُحفظ هنا */
  if (page && url.pathname.endsWith('/live.html')) return;
  if (!page && e.request.cache === 'reload') return;
  let update;
  if (page) { update = check().catch(() => {}); e.waitUntil(update); }
  e.respondWith((async () => {
    if (page) {
      /* اتصال بطيء: افتح المحفوظ بعد مهلة، ويكتمل التحديث في الخلفية للفتح التالي */
      await Promise.race([update, new Promise(ok => setTimeout(ok, WAIT))]);
      await promote();
    } else if (!current) [current = null] = await complete();
    const c = current && await caches.open(current);
    /* ملف يحمل بصمة لا يُؤخذ من المحفوظ إلا بالبصمة نفسها. ملفات EXTRA محفوظة بلا بصمة */
    const loose = page || !url.searchParams.has('v') || EXTRA.some(f => abs(f) === url.origin + url.pathname);
    return c && await c.match(page ? abs('./') : e.request, { ignoreSearch: loose }) || fetch(e.request);
  })());
});
