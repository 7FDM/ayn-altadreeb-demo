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

  /* التطبيق المثبت يبقى مفتوحًا أيامًا، فلا يعرف بالنسخة الجديدة إلا بالسؤال عنها. يُحدّث نفسه عند الرجوع إليه بعد غياب إن لم يكن فيه عمل لم يُحفظ، وإلا عرض زرًا */
  const mine = () => [...document.querySelectorAll('script[src*="?v="], link[href*="?v="]')].map(e => (e.getAttribute('src') || e.getAttribute('href')).split('?v='));
  let asked = 0, left = 0, bar = null;
  const working = () => busy() || Object.keys(STATE.drafts || {}).length || Object.keys(DRAFTS).length;
  async function fresh(back) {
    if (document.hidden || !navigator.onLine || Date.now() - asked < 60000) return;
    asked = Date.now();
    const r = await fetch('version.json', { cache: 'no-store' }).catch(() => null), { files } = r?.ok ? await r.json().catch(() => ({})) : {};
    if (!files || mine().every(([f, v]) => files[f]?.startsWith(v))) return;
    /* محاولة واحدة لكل نسخة، حتى لا يتكرر التحديث إن بقي المحفوظ قديمًا */
    const tag = files['app.js'] + files['app.css'], tried = sessionStorage.getItem('ayn-update') === tag;
    const go = () => { sessionStorage.setItem('ayn-update', tag); location.reload(); };
    if (back && !tried && !working()) return go();
    bar ||= document.body.appendChild(h('div', { class: 'update noprint', role: 'status' }, h('span', {}, 'توجد نسخة أحدث من الموقع. احفظ ما تعمل عليه ثم حدّث.'), btn('تحديث', go, { cls: 'small main' })));
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) left = Date.now(); else fresh(Date.now() - left > 300000); });
  addEventListener('focus', () => fresh(false)); setInterval(() => fresh(false), 600000);
  navigator.serviceWorker?.register('sw.js').catch(e => console.warn('sw', e));
  return { ...off, call, save, every: 30000 };
})();
