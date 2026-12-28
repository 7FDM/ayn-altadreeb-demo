'use strict';
/* يصل الواجهة بالخادم الفعلي. القواعد والصلاحيات كلها هناك، وهنا إرسال الطلب ورمز الدخول فقط */
const Demo = (() => {
  const meta = n => document.querySelector(`meta[name=ayn-${n}]`).content, KEY = 'ayn-session';
  /* من اختار البقاء داخلًا يُحفظ رمزه في الجهاز، وغيره في هذه النافذة حتى تُغلق */
  const boxes = () => ['localStorage', 'sessionStorage'].map(k => { try { return window[k]; } catch { return null; } }).filter(Boolean);
  let memory = '';                                  // متصفح يمنع التخزين: يبقى الدخول حتى إغلاق الصفحة
  const token = () => boxes().map(b => b.getItem(KEY)).find(Boolean) || memory;
  const forget = () => { memory = ''; boxes().forEach(b => b.removeItem(KEY)); off.wipe(); };
  const keep = (t, long) => { forget(); memory = t; try { (long ? localStorage : sessionStorage).setItem(KEY, t); } catch { /* مغلق */ } };

  /* tok: رمز محدد بدل الحالي. ms: أقصى انتظار */
  async function raw(path, o = {}, { tok, ms } = {}) {
    const url = new URL(meta('server') + path.slice(4)), mine = tok || token(), headers = {};
    url.searchParams.set('forceFunctionRegion', meta('region'));        // قرب القاعدة، فالطلب الواحد يسألها مرات
    for (const [k, v] of Object.entries(o.headers || {})) if (/^(content-type|x-filename)$/i.test(k)) headers[k] = v;
    if (mine) headers['X-Ayn-Session'] = mine;
    const r = await fetch(url, { method: o.method || 'GET', headers, body: o.body, cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(ms || (o.body instanceof Blob ? 180000 : 30000)) });
    if (r.ok && (path === '/api/login' || path === '/api/setup')) { const { token: t } = await r.json(); keep(t, path === '/api/setup' || JSON.parse(o.body).remember); return Response.json({}); }
    if (r.status === 401 && path !== '/api/login' && mine === token()) forget();
    return r;
  }
  const off = Offline(raw, token);
  async function call(path, o = {}) {
    if (path === '/api/students/parse') return parse(o);
    const r = await off.call(path, o);
    if (r.ok && path === '/api/logout') forget();          // ودون اتصال أيضًا: يخرج من هذا الجهاز
    return r;
  }
  async function save(path, name) {
    const kept = path.startsWith('files/q:') && off.blobOf(path.slice(6)), r = kept ? new Response(kept) : await call('/api/' + path);
    if (!r.ok) throw new Error((await r.json()).error);
    const a = document.createElement('a'), url = URL.createObjectURL(await r.blob());
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  /* كشف الأسماء يُقرأ في هذا المتصفح ولا يُرفع. الخادم يستلم ما اعتمده المستخدم بعد المراجعة */
  let reader = null, seq = 0;
  const wait = new Map();
  function open() {
    reader = new Worker(`import.js?v=${meta('import').slice(0, 12)}&app=${meta('app').slice(0, 12)}`, { type: 'module' });
    reader.onmessage = ({ data }) => { wait.get(data.id)?.ok(data); wait.delete(data.id); };
    reader.onerror = e => { wait.forEach(w => w.no(new Error(e.message || 'import'))); wait.clear(); reader = null; };
  }
  async function parse(o) {
    if (!reader) open();
    const id = ++seq, bytes = new Uint8Array(await o.body.arrayBuffer()), name = decodeURIComponent(o.headers['X-Filename'] || '');
    const out = await new Promise((ok, no) => { wait.set(id, { ok, no }); reader.postMessage({ id, name, bytes }); });
    return Response.json(out.error ? { error: out.error } : { rows: out.rows }, { status: out.error ? 400 : 200 });
  }
  navigator.serviceWorker?.register('sw.js').catch(e => console.warn('sw', e));
  return { ...off, call, save, every: 30000 };
})();
