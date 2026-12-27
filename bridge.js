'use strict';
/* يصل الواجهة بالنسخة العاملة داخل المتصفح بدل الخادم */
const Demo = (() => {
  const wait = new Map();
  let seq = 0, broken = null;
  const fail = (msg, say) => {
    broken = msg; console.error(msg);
    wait.forEach(w => w.no(new Error(msg))); wait.clear();
    const p = document.getElementById('loading');
    if (p) p.textContent = say || 'تعذر تشغيل النسخة التجريبية. تأكد من الاتصال، وحدّث المتصفح إلى آخر إصدار، ثم أعد فتح الرابط.';
  };
  /* ملفات من نسختين: يمسح نسخة الملفات القديمة ويعيد الفتح مرة واحدة. ما كتبه المستخدم محفوظ في مكان آخر ولا يُمس */
  async function renew() {
    let again = true;
    try { again = !!sessionStorage.getItem('ayn-renew'); sessionStorage.setItem('ayn-renew', '1'); } catch { /* التخزين مغلق */ }
    if (again) {
      try { sessionStorage.removeItem('ayn-renew'); } catch { /* مغلق */ }
      return fail(STALE, STALE);
    }
    try {
      for (const k of await caches.keys()) if (k.startsWith('ayn-demo-')) await caches.delete(k);
      for (const r of await navigator.serviceWorker.getRegistrations()) if (r.scope === new URL('./', location.href).href) await r.unregister();
    } catch (e) { console.warn('renew', e); }
    location.reload();
  }
  const STALE = 'تُنشر الآن نسخة جديدة من الموقع. أعد فتح الصفحة بعد دقائق. ما حفظته باقٍ كما هو.';
  /* نسخة قديمة محفوظة فتحت هذه الصفحة مكان صفحة النسخة الفعلية */
  if (/\/live\.html$/.test(location.pathname)) { renew(); return { call: () => new Promise(() => {}) }; }
  let w;
  try {
    const mark = n => document.querySelector(`meta[name=ayn-${n}]`).content;
    w = new Worker(`worker.js?v=${mark('worker').slice(0, 12)}&app=${mark('app')}`, { type: 'module' });
    w.onerror = e => fail(e.message || 'worker');
    w.onmessage = ({ data }) => {
      if (data.fatal) return fail(data.fatal);
      if (data.stale) return renew();
      if (data.ready) { try { sessionStorage.removeItem('ayn-renew'); } catch { /* مغلق */ } return offline(); }
      if (data.note) return toast(data.note, true);
      const p = wait.get(data.id); if (!p) return;
      wait.delete(data.id);
      if (data.error) { console.error(data.error); p.no(new Error(data.error)); } else p.ok(new Response(data.bytes, { status: data.status, headers: { 'Content-Type': data.type } }));
    };
  } catch (e) { fail(String(e)); }
  async function call(path, o = {}) {
    if (broken) throw new Error(broken);
    const body = o.body == null ? null : new Uint8Array(await new Response(o.body).arrayBuffer());
    return new Promise((ok, no) => { const id = ++seq; wait.set(id, { ok, no }); w.postMessage({ id, method: o.method || 'GET', path, headers: o.headers || {}, body }); });
  }
  async function save(path, name) {
    const r = await call('/api/' + path);
    if (!r.ok) throw new Error((await r.json()).error);
    const a = document.createElement('a'), url = URL.createObjectURL(await r.blob());
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  /* حفظ الملفات في الجهاز بعد اكتمال التشغيل، حتى لا يبطئ أول فتح */
  async function offline() {
    /* يطلب من المتصفح ألا يحذف المحفوظ عند امتلاء الجهاز */
    navigator.storage?.persist?.().catch(() => {});
    if (!('serviceWorker' in navigator)) return;
    try {
      const first = !navigator.serviceWorker.controller;
      await navigator.serviceWorker.register('sw.js');
      await navigator.serviceWorker.ready;
      if (first) toast('النسخة جاهزة للعمل دون إنترنت');
    } catch (e) { console.warn('offline', e); }
  }
  return { call, save, every: 10000, down: x => x.message === STALE ? STALE : 'تعذر تشغيل النسخة التجريبية. حدّث الصفحة' };
})();
