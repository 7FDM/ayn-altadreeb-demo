/* يحفظ ملفات النسخة التجريبية في الجهاز لتعمل دون إنترنت. لا يحفظ ما يكتبه المستخدم. */
const VERSION = 'cf44bec366b7', FILES = ["./", "admin.js", "app.css", "app.js", "app.webmanifest", "app.zip", "bridge.js", "charts.js", "fonts/Plex-400.ttf", "fonts/Plex-600.ttf", "fonts/ReemKufi.ttf", "forms.js", "home.js", "icon-180.png", "icon-192.png", "icon-512.png", "icon-mask.png", "icon.svg", "people.js", "pyodide/pyodide-lock.json", "pyodide/pyodide.asm.mjs", "pyodide/pyodide.asm.wasm", "pyodide/pyodide.mjs", "pyodide/python_stdlib.zip", "reports.js", "ui.js", "worker.js"], PREFIX = 'ayn-demo-';

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(PREFIX + VERSION);
  await c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' })));
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== PREFIX + VERSION) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const c = await caches.open(PREFIX + VERSION);
    return await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true }) || fetch(e.request);
  })());
});
