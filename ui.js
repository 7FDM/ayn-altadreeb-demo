'use strict';
/* أدوات الواجهة. كل النصوص تُدرج كنص صِرف (لا innerHTML) فلا يمكن حقن شيفرة عبر البيانات. */
const $ = (s, r = document) => r.querySelector(s);

function h(tag, props, ...kids) {
  const svg = ['svg', 'path', 'circle'].includes(tag);
  const el = svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v != null && k.startsWith('aria-')) { el.setAttribute(k, String(v)); continue; }
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter(k => k != null && k !== false && k !== '').map(k => k instanceof Node ? k : String(k)));
  return el;
}

const ICONS = {
  eye: 'M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7s-7-2-10-7M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  eyeoff: 'M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7s-7-2-10-7M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M4 4l16 16',
  day: 'M4 5h16v15H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4',
  week: 'M4 20V4M4 20h16M8 20v-6M12 20V9M16 20v-9M20 20V6',
  alert: 'M12 4 2.500 20h19zM12 10v5M12 17.500v.5',
  bugle: 'M3 12h9c4 0 5-4 9-6v12c-4-2-5-6-9-6M5 12v3a3 3 0 0 0 6 0v-3M3 10v4',
  lecture: 'M3 5h18v11H3zM12 16v4M8 20h8M7 9h7M7 12h4',
  meal: 'M3 17h18M5 17a7 7 0 0 1 14 0M12 10V8M3 20h18',
  run: 'M14 5a1.500 1.500 0 1 0 .1 0M5 11l4-3 4 2-3 5 4 2v5M10 15l-2 3H4M13 10l2 3h4',
  rest: 'M20 14A8 8 0 1 1 10 4a6.500 6.500 0 0 0 10 10zM15 4h4l-4 4h4',
  open: 'M3 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 21c2-2 4-2 6 0s4 2 6 0 4-2 6 0M8 13l5-5-3-3M16 9a2 2 0 1 0 .1 0',
  medical: 'M4 4h16v16H4zM12 8v8M8 12h8',
  idea: 'M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0c-1 1-1 2-1 4H9c0-2 0-3-1-4z',
  people: 'M9 11a3.500 3.500 0 1 0-.1 0M2 20c0-4 3-6 7-6s7 2 7 6M16 4.500a3.500 3.500 0 0 1 0 6.500M18 14.500c2.500.7 4 2.500 4 5.500',
  camera: 'M4 8h4l1.500-3h5L16 8h4v11H4zM12 10a3.500 3.500 0 1 0 .1 0',
  clock: 'M12 3a9 9 0 1 0 .1 0M12 7v5l3 3',
  key: 'M8 16a4 4 0 1 1 3.500-6H21v4h-3v2h-3v-2h-3.500A4 4 0 0 1 8 16zM8 12h.1',
  log: 'M6 3h9l4 4v14H6zM9 9h6M9 13h7M9 17h7',
  chart: 'M12 3v9l7 5M12 3a9 9 0 1 0 .1 0',
  note: 'M5 4h14v12l-4 4H5zM15 20v-4h4M8 9h8M8 13h5',
  plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6 6 18', print: 'M7 9V4h10v5M5 9h14v8h-3v3H8v-3H5zM8 15h8',
  next: 'M15 5l-7 7 7 7', prev: 'M9 5l7 7-7 7', down: 'M12 4v11M7 11l5 5 5-5M5 20h14', lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
  out: 'M14 4h5v16h-5M4 12h10M8 8l-4 4 4 4', menu: 'M4 6h16M4 12h16M4 18h16', check: 'M5 12l5 5 9-10', clip: 'M18 9l-7.500 7.500a2.500 2.500 0 0 1-3.500-3.500L15 5a4 4 0 0 1 5.500 5.500L12 19',
  gear: 'M12 9a3 3 0 1 0 .1 0M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100', search: 'M11 4a7 7 0 1 0 .1 0M16 16l5 5',
  user: 'M12 4a4 4 0 1 0 .1 0M4 21c0-4 3.500-7 8-7s8 3 8 7', swap: 'M4 8h15l-4-4M20 16H5l4 4', back: 'M4 12h13a4 4 0 0 1 0 8h-3M4 12l5-5M4 12l5 5', up: 'M6 15l6-6 6 6', dn: 'M6 9l6 6 6-6', grip: 'M9 6h.1M15 6h.1M9 12h.1M15 12h.1M9 18h.1M15 18h.1',
  repeat: 'M4 11V9a3 3 0 0 1 3-3h12l-3-3M20 13v2a3 3 0 0 1-3 3H5l3 3', upload: 'M12 16V5M7 10l5-5 5 5M5 20h14', table: 'M4 5h16v14H4zM4 10h16M4 14.500h16M10 5v14', bars: 'M20 4v16M20 7H6M20 12h-9M20 17H9', line: 'M3 17l5-6 4 3 8-9', heat: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  steps: 'M20 19h-4v-4h-4v-4H8V7H4', open_page: 'M6 3h8l4 4v14H6zM14 3v4h4',
  help: 'M12 3a9 9 0 1 0 .1 0M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.3-1 .8-1 1.700M12 16.500v.3',
};
const icon = (n, cls = '') => h('svg', { viewBox: '0 0 24 24', class: 'ic ' + cls, 'aria-hidden': 'true' }, h('path', { d: ICONS[n] }));
const btn = (label, onclick, o = {}) => h('button', { type: o.type || 'button', class: 'btn ' + (o.cls || ''), onclick, title: o.title, 'aria-label': o.title, disabled: o.disabled },
  o.icon && icon(o.icon), label && h('span', {}, label));

/* ---------- تواريخ ---------- */
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const asDate = s => new Date(s + 'T12:00:00');
/* الوقت الآن بتوقيت الرياض مهما كانت منطقة الجهاز الزمنية */
const riyadh = () => { const d = new Date(); return new Date(d.getTime() + (180 + d.getTimezoneOffset()) * 60000); };
const today = () => iso(riyadh());
const addDays = (s, n) => { const d = asDate(s); d.setDate(d.getDate() + n); return iso(d); };
const fmt = (s, o) => new Intl.DateTimeFormat('ar-KW-u-nu-latn-ca-gregory', o).format(asDate(s));
const longDate = s => fmt(s, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const shortDate = s => fmt(s, { day: 'numeric', month: 'short' });
const dayName = s => fmt(s, { weekday: 'long' });
const stamp = s => `${shortDate(s.slice(0, 10))}، ${s.slice(11, 16)}`;
const nowTime = () => { const d = riyadh(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const mins = t => +t.slice(0, 2) * 60 + +t.slice(3);
/* مدة النوبة، ومتوسط وقت تنفيذها: منتصف ما بين البداية والانتهاء. ما ينتهي بعد منتصف الليل يُحسب من اليوم التالي */
const lasted = d => (mins(d.ended) - mins(d.actual) + 1440) % 1440;
/* نوبة تمتد ساعات إلى اليوم التالي مثل نوبة النوم: وقت تنفيذها بدايتها، فمنتصفها بعد منتصف الليل لا معنى له */
const overnight = d => Boolean(d?.actual && d.ended) && mins(d.ended) < mins(d.actual) && lasted(d) > 180;
const midTime = d => { if (!d?.actual || !d.ended || overnight(d)) return ''; const m = Math.round(mins(d.actual) + lasted(d) / 2) % 1440; return `${pad(m / 60 | 0)}:${pad(m % 60)}`; };
/* عدّ عربي سليم: [مفرد، مثنى، جمع، تمييز] */
const count = (n, [one, two, few, many]) => n === 0 ? `لا ${many}` : n === 1 ? one : n === 2 ? two : n % 100 >= 3 && n % 100 <= 10 ? `${n} ${few}` : `${n} ${many}`;
const W = { brk: ['استراحة واحدة', 'استراحتان', 'استراحات', 'استراحة'], day: ['يوم واحد', 'يومان', 'أيام', 'يوم'], min: ['دقيقة واحدة', 'دقيقتان', 'دقائق', 'دقيقة'],
  stu: ['طالب واحد', 'طالبان', 'طلاب', 'طالب'], shift: ['نوبة واحدة', 'نوبتان', 'نوبات', 'نوبة'] };

/* ---------- ألوان الموقع وخطه: كل الدرجات في app.css مشتقة من هذه القيم ---------- */
const contrast = (a, b) => {
  const lum = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4).reduce((s, x, i) => s + x * [.2126, .7152, .0722][i], 0);
  const [x, y] = [lum(a), lum(b)].sort((m, n) => m - n); return (y + .05) / (x + .05);
};
/* نفس شروط الخادم، حتى يظهر التنبيه أثناء الاختيار */
const colorIssue = c => contrast(c.primary, '#ffffff') < 6 ? 'اللون الأساسي فاتح ولن تُقرأ الكتابة البيضاء فوقه. اختر درجة أغمق.' : contrast(c.accent, c.primary) < 3 ? 'لون التمييز قريب من اللون الأساسي ولن يظهر فوقه. اختر لونًا أفتح.' : contrast(c.chart, '#ffffff') < 3 ? 'لون الرسوم فاتح ولن تظهر الأعمدة والخطوط على الأبيض. اختر درجة أغمق.' : '';
const markUrl = c => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="8" fill="${c.primary}"/><path d="M5 24C11 14 17 10 24 10s13 4 19 14c-6 10-12 14-19 14S11 34 5 24Z" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><path d="m24 15 2.600 5.800 6.400.7-4.800 4.200 1.400 6.300L24 28.800 18.400 32l1.400-6.300-4.800-4.200 6.400-.7Z" fill="${c.accent}"/></svg>`);
function paint(c) {
  const root = document.documentElement, set = (k, v) => root.style.setProperty(k, v);
  set('--petrol', c.primary); set('--brass', c.accent); set('--s1', c.chart);
  set('--on-brass', contrast(c.accent, '#1c1503') >= contrast(c.accent, '#ffffff') ? '#1c1503' : '#ffffff');
  root.dataset.size = c.size; root.dataset.head = c.head;
  $('meta[name=theme-color]').content = c.primary; $('link[rel=icon]').href = markUrl(c);
  document.querySelectorAll('img[data-mark]').forEach(i => { i.src = markUrl(c); });
}
const brandLogo = () => h('img', App.brand.logo ? { src: App.brand.logo, alt: '' } : { src: markUrl(App.brand), alt: '', 'data-mark': true });
const printLogo = () => h('img', { src: App.brand.print_logo || 'print-logo.png', alt: '' });
/* يُحفظ الشكل ليظهر بألوانه من أول لحظة، قبل اكتمال التشغيل */
try { const c = JSON.parse(localStorage.getItem('ayn-look')); if (c) paint(c); } catch { /* أول فتح */ }

/* ---------- الاتصال بالخادم ---------- */
const App = { user: null, schema: null, version: null };
/* النوبات مرتبة بالوقت أينما ظهرت: المقرر، وما لا مقرر له فبوقته الفعلي. الترتيب هنا مرة واحدة لكل ما يأتي من الخادم أو من المحفوظ دون اتصال */
const shiftTime = x => x.r?.data.planned || x.planned || x.r?.data.actual || '99';
const byTime = (a, b) => shiftTime(a).localeCompare(shiftTime(b));
function inTime(out) {
  if (out?.schedule) out.schedule = out.schedule.slice().sort((a, b) => a[1].localeCompare(b[1]));
  /* تُرتب نوبات كل يوم في أماكنها من القائمة، فيبقى ترتيب الأيام وبقية الأقسام */
  for (const list of [out, out?.records]) if (Array.isArray(list)) {
    const days = new Map();
    list.forEach((r, i) => { if (r?.section === 'shifts') days.set(r.date, [...(days.get(r.date) || []), i]); });
    for (const at of days.values()) at.map(i => list[i]).sort((a, b) => byTime({ r: a }, { r: b })).forEach((r, n) => { list[at[n]] = r; });
  }
  return out;
}
async function api(method, path, body, headers = {}) {
  const raw = body instanceof Blob;
  let r;
  try {
    r = await Demo.call('/api/' + path, { method, credentials: 'same-origin', cache: 'no-store',
      headers: { ...(method === 'GET' ? {} : { 'X-Requested-With': 'ayn', 'X-CSRF': App.user?.csrf || '' }), ...(body && !raw ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: raw ? body : body && JSON.stringify(body) });
  } catch (x) { throw Object.assign(new Error(Demo.down(x)), { status: 0 }); }
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(out.error || 'تعذر تنفيذ الطلب'), { status: r.status });
  return method === 'GET' ? inTime(out) : out;
}
/* ---------- التراجع عن الحذف: كل حذف يُسجل هنا، وCtrl+Z يسترجع آخر ما حُذف ---------- */
const UNDO = [];
/* fn تعيد ما حُذف. place: مكانه في صفحة لم تُحفظ بعد، فيسقط التراجع بإغلاقها */
function undoable(label, fn, place) { const x = { label, fn, place }; UNDO.push(x); if (UNDO.length > 50) UNDO.shift(); return x; }
/* حذف وصل الخادم أو طابور الجهاز، ورقمه في الرد */
const undoDelete = (r, label) => r?.undo ? undoable(label, async () => { await api('POST', 'undo/' + r.undo, {}); renewed(true); }) : null;
/* حذف من صفحة لم تُحفظ بعد */
const removed = (msg, label, fn, place) => toast(msg, false, label, undoable(label, fn, place));
const forget = x => { const i = UNDO.indexOf(x); if (i >= 0) UNDO.splice(i, 1); };
async function undo(x) {
  if (x.busy || !UNDO.includes(x)) return;
  x.busy = true;
  try { await x.fn(); forget(x); x.toast?.remove(); toast('رجع ما حذفته', false, x.label); } catch (e) {
    toast(e.message, true);
    if (e.status === 401) return boot();
    /* ما قد ينجح لاحقًا يبقى، ولا يحجب ما قبله. وانقطاع الاتصال يعيده في مكانه */
    if ([409, 423].includes(e.status)) { forget(x); UNDO.unshift(x); } else if (e.status >= 400 && e.status < 500) { forget(x); x.toast?.remove(); }
  } finally { x.busy = false; }
}
/* من يكتب في خانة يتراجع عن كتابته كالمعتاد */
const typing = el => !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|file|color|range)$/.test(el.type));
function undoKey(e) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.repeat || e.defaultPrevented || !(e.key.toLowerCase() === 'z' || e.code === 'KeyZ' && !/^[a-z]$/i.test(e.key))) return;
  if (typing(e.target.ownerDocument?.activeElement)) return;
  for (let i = UNDO.length; i--;) if (UNDO[i].place && !UNDO[i].place.isConnected) UNDO.splice(i, 1);
  /* والنافذة مفتوحة: ما حُذف داخلها فقط */
  const box = [...document.querySelectorAll('dialog[open]')].at(-1); if (box?.classList.contains('sure')) return;
  const x = UNDO.findLast(x => box ? x.place && box.contains(x.place) : true);
  if (x) { e.preventDefault(); undo(x); }
}
addEventListener('keydown', undoKey);

/* الإشعارات داخل النافذة المفتوحة، وإلا لا تُضغط أزرارها. وترجع إلى الصفحة قبل إغلاقها */
const seat = (to = [...document.querySelectorAll('dialog[open]')].at(-1) || document.body) => { const box = $('#toasts'); if (box.parentElement !== to) to.append(box); if (box.showPopover && box.children.length && !box.matches(':popover-open')) box.showPopover(); return box; };
const unseat = d => { if (d.contains($('#toasts'))) seat([...document.querySelectorAll('dialog[open]')].filter(x => x !== d).at(-1) || document.body); };
/* إشعار قصير في طرف الشاشة. more سطر ثانٍ: اسم من تغيّر أو ما يترتب على العملية. back: ما يسترجعه زر «تراجع» */
function toast(msg, bad, more = '', back = null) {
  const kept = !bad && Demo.local?.();          // حُفظ في الجهاز ولم يصل الخادم بعد
  if (kept) { if (!back) msg = 'حُفظ في هذا الجهاز'; more = [more, kept].filter(Boolean).join('. '); }
  const box = seat(), t = h('div', { class: 'toast' + (bad ? ' bad' : kept ? ' kept' : '') }, h('span', { class: 'mark' }, icon(bad ? 'alert' : kept ? 'clock' : 'check')), h('div', {}, h('b', {}, msg), more && h('p', {}, more)),
    back && h('button', { type: 'button', class: 'undo', title: 'Ctrl+Z', onclick: () => undo(back) }, icon('back'), 'تراجع'),
    h('button', { type: 'button', 'aria-label': 'إغلاق الإشعار', onclick: () => t.remove() }, icon('close')));
  if (back) back.toast = t;
  /* فوق كل شيء، ولو كانت نافذة مفتوحة */
  if (box.showPopover) { if (box.matches(':popover-open')) box.hidePopover(); box.showPopover(); }
  box.append(t);
  while (box.children.length > 3) box.firstChild.remove();
  let timer; const leave = () => { timer = setTimeout(() => { t.classList.add('off'); setTimeout(() => { t.remove(); if (!box.children.length && box.matches(':popover-open')) box.hidePopover(); }, 200); }, back ? 10000 : bad ? 7000 : more ? 5000 : 3500); };
  /* لا يختفي والمؤشر فوقه */
  t.addEventListener('pointerenter', () => clearTimeout(timer)); t.addEventListener('pointerleave', leave); leave();
}
/* يشغّل إجراءً مع تعطيل الزر وإظهار الخطأ */
async function act(e, fn) {
  const b = e?.submitter || e?.currentTarget;
  if (b && 'disabled' in b) b.disabled = true;
  try { return await fn(); } catch (x) { toast(x.message, true); if (x.status === 401) boot(); } finally { if (b && 'disabled' in b) b.disabled = false; }
}

/* ---------- نافذة ---------- */
function dialog(title, body, o = {}) {
  const d = h('dialog', { class: o.wide ? 'wide' : '', 'aria-label': title, onclose: () => { unseat(d); d.remove(); o.onclose?.(); } },
    h('header', {}, h('h2', {}, title), btn('', () => tryClose(), { icon: 'close', cls: 'ghost', title: 'إغلاق' })), body);
  let dirty = false;
  const tryClose = async () => { if (!dirty || await confirmBox('إغلاق دون حفظ؟', 'لم تحفظ التغييرات، وستُفقد عند الإغلاق.', 'إغلاق دون حفظ')) d.close(); };
  d.addEventListener('input', () => { dirty = true; });
  d.addEventListener('cancel', e => { e.preventDefault(); tryClose(); });
  document.body.append(d);
  d.showModal();
  return d;
}
/* تأكيد بتصميم الموقع بدل نافذة المتصفح. يرجع true إن وافق المستخدم */
function confirmBox(title, text, verb, { danger = true, no = 'إلغاء' } = {}) {
  return new Promise(ok => {
    let yes = false;
    const stay = btn(no, () => d.close()), d = h('dialog', { class: 'sure' + (danger ? ' danger' : ''), role: 'alertdialog', 'aria-labelledby': 'sure-t', 'aria-describedby': 'sure-p', onclose: () => { unseat(d); d.remove(); ok(yes); } },
      h('div', { class: 'mark' }, icon(danger ? 'alert' : 'help')), h('h2', { id: 'sure-t' }, title), h('p', { id: 'sure-p' }, text),
      h('footer', {}, btn(verb, () => { yes = true; d.close(); }, { cls: danger ? 'stop' : 'main' }), stay));
    /* ضغطة خارج النافذة تلغي */
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
    document.body.append(d); d.showModal(); stay.focus();
  });
}
/* زر يحتاج إلى تأكيد: q ما يُعرض، وfn ما يُنفذ بعد الموافقة */
async function sure(e, q, fn) { const b = e.currentTarget; if (await confirmBox(...q)) return act({ currentTarget: b }, fn); }

/* الخانة الناقصة أو الخاطئة: الرسالة تحتها بلغة الموقع، بدل فقاعة المتصفح */
function wrong(el) {
  const v = el.validity;
  if (v.customError) return el.validationMessage;
  if (v.valueMissing) return el.type === 'radio' || el.tagName === 'SELECT' ? 'اختر قيمة' : 'هذه الخانة مطلوبة';
  if (v.tooShort) return `اكتب ${el.minLength} أحرف على الأقل`;
  if (v.rangeUnderflow || v.rangeOverflow) return el.min !== '' && el.max !== '' ? `اكتب رقمًا من ${el.min} إلى ${el.max}` : v.rangeUnderflow ? `أقل قيمة ${el.min}` : `أكبر قيمة ${el.max}`;
  return v.badInput || v.stepMismatch ? 'اكتب رقمًا صحيحًا' : 'القيمة غير صحيحة';
}
let halted = null;
document.addEventListener('invalid', e => {
  const el = e.target, form = el.form; e.preventDefault();
  if (halted && halted === form) return;          // رسالة واحدة في كل مرة، لأول خانة
  halted = form; setTimeout(() => { halted = null; });
  document.querySelectorAll('.wrong').forEach(x => x.remove());
  const field = el.closest('.field') || el.closest('label'), msg = wrong(el);
  if (!field) toast(msg, true);
  else {
    const note = h('small', { class: 'wrong', role: 'alert' }, msg), clear = () => { note.remove(); field.removeEventListener('input', clear); field.removeEventListener('change', clear); };
    field.append(note); field.addEventListener('input', clear); field.addEventListener('change', clear);
  }
  el.closest('details')?.setAttribute('open', '');
  (field || el).scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true });
}, true);
function ask(title, label, verb, required, fn, value = '') {
  const t = h('textarea', { rows: 3, required, maxlength: 500, value });
  const d = dialog(title, h('form', { onsubmit: e => { e.preventDefault(); act(e, async () => { await fn(t.value); d.close(); }); } },
    h('label', { class: 'field' }, h('span', {}, label), t), h('footer', {}, btn(verb, null, { type: 'submit', cls: 'main' }))));
}

