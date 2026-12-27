'use strict';
/* يصل الواجهة بالنسخة العاملة داخل المتصفح بدل الخادم */
const Demo = (() => {
  const wait = new Map();
  let seq = 0, broken = null;
  const fail = msg => {
    broken = msg; console.error(msg);
    wait.forEach(w => w.no(new Error(msg))); wait.clear();
    const p = document.getElementById('loading');
    if (p) p.textContent = 'تعذر تشغيل النسخة التجريبية. تأكد من الاتصال، وحدّث المتصفح إلى آخر إصدار، ثم أعد فتح الرابط.';
  };
  let w;
  try {
    w = new Worker('worker.js', { type: 'module' });
    w.onerror = e => fail(e.message || 'worker');
    w.onmessage = ({ data }) => {
      if (data.fatal) return fail(data.fatal);
      if (data.ready) return offline();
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
  return { call, save, offline };
})();
