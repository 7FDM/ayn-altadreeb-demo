'use strict';
/* رسوم المنصة: لكل نوع من البيانات شكله، ومع كل رسم جدول بأرقامه. */
function tip(el, text) {
  const t = $('#tip');
  const show = () => {
    t.textContent = text; t.hidden = false;
    const r = el.getBoundingClientRect(), w = t.offsetWidth;
    t.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    t.style.top = (r.top - t.offsetHeight - 8 < 4 ? r.bottom + 8 : r.top - t.offsetHeight - 8) + 'px';
  };
  const hide = () => { t.hidden = true; };
  el.addEventListener('mouseenter', show); el.addEventListener('focus', show); el.addEventListener('click', show);
  el.addEventListener('mouseleave', hide); el.addEventListener('blur', hide);
  el.setAttribute('tabindex', '0'); el.setAttribute('aria-label', text);
  return el;
}
addEventListener('scroll', () => { $('#tip').hidden = true; }, { passive: true });

const SHAPE = {};      // آخر شكل اختاره المستخدم لكل رسم
/* views: [[اسم الشكل، أيقونته، العنصر]] ويضاف إليها الجدول دائمًا */
function figure(id, title, note, views, head, rows, o = {}) {
  const table = h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, head.map(x => h('th', {}, x)))), h('tbody', {}, rows.map(r => h('tr', {}, r.map(x => h('td', {}, x ?? (o.blank ? '' : 'لا بيانات'))))))));
  const all = [...views, ['جدول', 'table', table]], box = h('div');
  const pick = i => { SHAPE[id] = i; box.replaceChildren(all[i][2]); [...bar.children].forEach((b, j) => b.setAttribute('aria-pressed', j === i)); if (o.legend) lg.hidden = i === all.length - 1; };
  const bar = h('div', { class: 'shapes noprint', role: 'group', 'aria-label': 'شكل العرض' }, all.map(([n, ic], i) => h('button', { type: 'button', title: n, 'aria-label': n, onclick: () => pick(i) }, icon(ic))));
  const lg = o.legend ? h('div', { class: 'legend' }, o.legend.map(([c, l]) => h('span', {}, h('i', { class: c }), l))) : h('span', { hidden: true });
  const has = rows.length > 0;
  if (has) pick(Math.min(SHAPE[id] || 0, all.length - 1));
  return h('figure', { class: o.cls || '' }, h('figcaption', {}, h('div', {}, h('h3', {}, title), note && h('p', {}, note)), has && bar), has ? [lg, box, o.foot] : h('p', { class: 'empty' }, 'لا توجد بيانات في هذه الفترة.'));
}

function hbars(rows, o = {}) {
  const max = o.max || Math.max(1, ...rows.map(r => r.value || 0));
  return h('div', { class: 'hbars' }, rows.map(r => tip(h('div', { class: 'hb' }, h('span', { class: 'lb' }, r.label),
    h('span', { class: 'tr' }, h('i', { class: r.cls || 's1', style: { width: (r.value || 0) / max * 84 + '%' } }), h('b', {}, r.value))), r.tip || `${r.label}: ${r.value}`)));
}
/* فترة طويلة: يُكتب نحو ثمانية تواريخ تحت الرسم فلا تتداخل، والباقي يظهر عند لمس النقطة */
const sparse = (n, i, label) => n <= 14 ? label : i % Math.ceil(n / 8) ? '' : h('span', { style: { display: 'flex', 'justify-content': 'center', 'white-space': 'nowrap' } }, label);
function columns(rows, dated) {
  const top = Math.max(1, ...rows.map(r => r.value || 0)), last = rows.length - 1, peak = rows.findIndex(r => r.value === top);
  return h('div', { class: 'cols' }, rows.map((r, i) => tip(h('div', { class: 'col' },
    h('span', { class: 'plot' }, (rows.length <= 5 || i === last || i === peak) && r.value != null && h('b', {}, r.value), h('i', { class: 's1', style: { height: (r.value || 0) / top * 78 + '%' } })),
    h('span', { class: 'lb' }, dated ? sparse(rows.length, i, r.label) : r.label)), r.tip || `${r.label}: ${r.value ?? 'لا بيانات'}`)));
}
/* خط زمني من اليمين إلى اليسار */
function line(rows, o = {}) {
  const top = o.max || Math.max(4, ...rows.map(r => r.value || 0)) * 1.15, n = rows.length, x = i => 100 - (i + .5) / n * 100, y = v => 100 - v / top * 100;
  const runs = []; let run = [];
  rows.forEach((r, i) => { if (r.value == null) { if (run.length) runs.push(run); run = []; } else run.push([x(i), y(r.value)]); });
  if (run.length) runs.push(run);
  const d = p => 'M' + p.map(a => a.join(' ')).join('L'), last = rows.findLastIndex(r => r.value != null);
  return h('div', { class: 'line' }, h('div', { class: 'area' }, (o.grid || []).map(g => h('span', { class: 'gl', style: { top: y(g) + '%' } }, h('small', {}, g))),
    h('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, runs.map(p => [h('path', { d: `${d(p)}L${p.at(-1)[0]} 100L${p[0][0]} 100Z`, class: 'wash' }), h('path', { d: d(p), class: 'ln' })])),
    rows.map((r, i) => r.value != null && tip(h('span', { class: 'pt', style: { left: x(i) + '%', top: y(r.value) + '%' } }, h('i'), i === last && h('b', {}, r.value)), r.tip || `${r.label}: ${r.value}`))),
  h('div', { class: 'xl' }, rows.map((r, i) => h('span', {}, sparse(rows.length, i, r.label)))));
}
/* دائرة مجوفة: الأجزاء من كل. اللون يتبع الخيار نفسه لا ترتيبه */
function donut(rows, order) {
  const total = rows.reduce((a, r) => a + r[1], 0), C = 2 * Math.PI * 44;
  const slot = k => { const i = order.indexOf(k); return i < 0 || i > 7 ? 'd0' : 'd' + (i + 1); };
  const sorted = [...rows].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
  let at = 0;
  const arcs = sorted.map(([k, v]) => {
    const len = v / total * C, a = h('circle', { cx: 60, cy: 60, r: 44, class: 'arc ' + slot(k), 'stroke-dasharray': `${Math.max(.5, len - (rows.length > 1 ? 2 : 0))} ${C}`, 'stroke-dashoffset': -at });
    at += len; return tip(a, `${k}: ${v} من ${total} (${Math.round(v / total * 100)}%)`);
  });
  return h('div', { class: 'donut' }, h('div', { class: 'ringbox' }, h('svg', { viewBox: '0 0 120 120' }, arcs), h('div', {}, h('b', {}, total), 'المجموع')),
    h('ul', {}, rows.map(([k, v]) => h('li', {}, h('i', { class: slot(k) }), h('span', {}, k), h('b', {}, v), h('small', {}, Math.round(v / total * 100) + '%')))));
}
function gauge(v, label) {
  const p = 'M10 60A50 50 0 0 0 110 60', arc = 'M110 60A50 50 0 0 0 10 60';
  return h('div', { class: 'gauge', role: 'img', 'aria-label': `${label}: ${v ?? 'لا بيانات'}` }, h('svg', { viewBox: '0 0 120 68' }, h('path', { d: arc, class: 'track' }), v != null && h('path', { d: arc, pathLength: 100, 'stroke-dasharray': `${v} 100`, class: 'fill' })),
    h('div', {}, h('b', {}, v ?? '-'), h('span', {}, label)));
}
const ring = (v, label) => tip(h('span', { class: 'ring' }, h('svg', { viewBox: '0 0 40 40' }, h('circle', { cx: 20, cy: 20, r: 16, class: 'track' }), v != null && h('circle', { cx: 20, cy: 20, r: 16, class: 'fill', pathLength: 100, 'stroke-dasharray': `${v} 100` })), h('b', {}, v ?? '-')), `${label}: ${v ?? 'لا بيانات'}`);
/* خريطة حرارية: صف لكل جانب وعمود لكل يوم */
function heat(cols, rows) {
  const q = v => v >= 85 ? 'q4' : v >= 70 ? 'q3' : v >= 50 ? 'q2' : 'q1';
  return h('div', { class: 'heat', style: { '--n': cols.length } }, h('span'), cols.map(c => h('span', { class: 'hd' }, c)),
    rows.map(r => [h('span', { class: 'rw' }, r.label), r.values.map((v, i) => v == null ? h('span', { class: 'cell q' }) : tip(h('span', { class: 'cell ' + q(v) }, v), `${r.label}، ${cols[i]}: ${v}`))]));
}
const spark = (vals, weeks, label) => h('span', { class: 'spark' }, vals.map((v, i) => tip(h('span', {}, h('i', { class: i === vals.length - 1 ? 'cur' : '', style: { height: (v || 0) + '%' } })), `${label}، أسبوع ${shortDate(weeks[i])}: ${v ?? 'لا بيانات'}`)));
const grade = v => v == null ? ['none', 'لا بيانات'] : v >= 85 ? ['good', 'ممتاز'] : v >= 70 ? ['good', 'جيد'] : v >= 50 ? ['warn', 'يحتاج متابعة'] : ['bad', 'ضعيف'];
const chip = (cls, label) => h('span', { class: 'chip ' + cls }, label);
