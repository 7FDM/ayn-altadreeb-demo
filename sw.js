/* يفتح الموقع دون إنترنت. يحفظ الصفحة الرئيسية وملفاتها فقط، ولا يحفظ أي بيانات.
   ملفات البرنامج مختومة ببصمتها (?v=)، فلا تُحفظ صفحة إلا بعد التأكد أن كل ملفاتها من نسختها. لا يلزم تعديل هذا الملف عند تغيير الموقع */
const CACHE = 'ayn-shell-1', TOOLS = 'ayn-tools-1', WAIT = 3000, HOME = new URL('./', self.registration.scope).href;
const EXTRA = ['print-logo.png', 'icon-192.png', 'icon-512.png', 'icon-mask.png'];
const links = (text, re, base) => [...text.matchAll(re)].map(m => new URL(m[1], base).href).filter(u => u.startsWith(HOME));
const mark = u => new URL(u).searchParams.get('v');

async function get(url, cache = mark(url) ? 'default' : 'no-cache') {
  const v = mark(url), r = await fetch(url, { cache });
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  const body = await r.arrayBuffer();
  if (v) {
    const sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', body))].map(b => b.toString(16).padStart(2, '0')).join('');
    /* ملف قديم في ذاكرة المتصفح: يُطلب مرة من الموقع نفسه */
    if (!sum.startsWith(v)) { if (cache === 'reload') throw new Error('stale ' + url); return get(url, 'reload'); }
  }
  return new Response(body, { headers: { 'Content-Type': r.headers.get('Content-Type') || '', 'Cache-Control': 'no-cache' } });
}
/* الصفحة تُحفظ أخيرًا: إن انقطع الاتصال قبلها تبقى النسخة السابقة كاملة */
async function store(page) {
  const c = await caches.open(CACHE), html = await page.clone().text(), was = await c.match(HOME);
  if (was && await was.text() === html) return;
  const files = [...links(html, /<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+)"/g, HOME), ...EXTRA.map(f => new URL(f, HOME).href)];
  const add = async u => { if (!mark(u) || !await c.match(u)) await c.put(u, await get(u)); };
  /* قارئ كشوف الطلاب يُحمّل عند الحاجة، ونسخته مكتوبة في الصفحة */
  for (const m of html.matchAll(/<meta name="ayn-(import|detect)" content="(\w{12})/g)) files.push(new URL(`${m[1]}.js?v=${m[2]}`, HOME).href);
  await Promise.all(files.map(add));
  for (const css of files.filter(u => /\.css(\?|$)/.test(u))) {
    const inner = links(await (await c.match(css)).text(), /url\(\s*['"]?([^'")]+)['"]?\s*\)/g, css);
    await Promise.all(inner.map(add)); files.push(...inner);
  }
  await c.put(HOME, new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' } }));
  for (const k of await c.keys()) if (k.url !== HOME && !files.includes(k.url)) await c.delete(k);
}
let storing = Promise.resolve();
const keep = page => storing = storing.then(() => store(page)).catch(e => console.warn('shell', e));

self.addEventListener('install', e => e.waitUntil((async () => { await store(await get(HOME)); await self.skipWaiting(); })()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  /* ملفات النسخة التجريبية القديمة التي كانت تُفتح من هذا الرابط */
  const old = (await caches.keys()).filter(k => k.startsWith('ayn-demo-'));
  await Promise.all(old.map(k => caches.delete(k)));
  await self.clients.claim();
  /* بلا انتظار: فتح الصفحة ينتظر اكتمال هذا التفعيل */
  if (old.length) for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url).catch(() => {});
})()));
self.addEventListener('fetch', e => {
  const { request: r } = e, url = new URL(r.url);
  if (r.method !== 'GET' || !r.url.startsWith(HOME)) return;
  if (r.mode === 'navigate') {
    if (![HOME, HOME + 'index.html'].includes(url.origin + url.pathname)) return;
    const live = get(HOME);
    e.waitUntil(live.then(p => keep(p.clone())).catch(() => {}));
    e.respondWith((async () => {
      const saved = await (await caches.open(CACHE)).match(HOME);
      if (!saved) return live.catch(() => fetch(r));
      /* اتصال بطيء أو مقطوع: افتح المحفوظ */
      return Promise.race([live.then(p => p.clone()), new Promise((_, no) => setTimeout(no, WAIT))]).catch(() => saved);
    })());
    return;
  }
  /* مكتبات قراءة PDF والصور كبيرة: تُحفظ أول ما تُستعمل، ورقم إصدارها في مسارها */
  if (r.url.startsWith(HOME + 'vendor/')) {
    e.respondWith((async () => { const c = await caches.open(TOOLS), was = await c.match(r.url); if (was) return was; const x = await fetch(r); if (x.status === 200) e.waitUntil(c.put(r.url, x.clone())); return x; })());
    return;
  }
  e.respondWith((async () => {
    const saved = await (await caches.open(CACHE)).match(r.url);
    if (mark(r.url)) {
      if (saved) return saved;
      /* لا نسخة مطابقة للبصمة بعد: يُفتح الموجود، ولا يبقى في ذاكرة المتصفح */
      return get(r.url).catch(async () => { const x = await fetch(r), hd = new Headers(x.headers); hd.set('Cache-Control', 'no-cache'); return new Response(x.body, { status: x.status, headers: hd }); });
    }
    return fetch(r).catch(x => { if (saved) return saved; throw x; });
  })());
});
