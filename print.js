'use strict';
/* ---------- الطباعة الرسمية: ترويسة، وعنوان بالتاريخ الهجري، وجدول ملون بخانة ملاحظات، وتوقيعان ---------- */
const arabic = s => String(s).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const hijri = s => { const p = Object.fromEntries(new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab', { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(asDate(s)).map(x => [x.type, x.value])); return `${p.year}/${p.month}/${p.day}هـ`; };
const clock = t => t ? arabic(t.replace(':', '')) : '';

/* الموقعان يُحفظان في هذا المتصفح فقط. الرقم والملاحظات تخص كل تقرير فلا تُحفظ */
const SIGNERS = [{ rank: '', name: '', title: 'مدير قسم التدريب' }, { rank: '', name: '', title: 'قائد كتيبة الطلاب' }], PAPER = {};
const signers = () => { try { return JSON.parse(localStorage.getItem('ayn-signers')) || SIGNERS; } catch { return SIGNERS; } };
/* يُسأل عن بيانات الورقة قبل الطباعة، وكلها اختيارية */
function printDialog(key, week) {
  const p = PAPER[key] || {}, sg = signers(), f = (l, name, value, o = {}) => input(l, name, 'text', { value: value || '', required: false, maxlength: 80, ...o });
  const form = h('form', { onsubmit: async e => {
    e.preventDefault();
    const v = formOf(form);
    PAPER[key] = { no: v.no.trim(), week: v.week?.trim(), notes: v.notes.trim() };
    try { localStorage.setItem('ayn-signers', JSON.stringify([0, 1].map(i => ({ rank: v['rank' + i].trim(), name: v['name' + i].trim(), title: v['title' + i].trim() })))); } catch { /* التخزين مغلق: تُطبع هذه المرة دون حفظ */ }
    d.close(); await route(); print();
  } }, h('p', { class: 'soft gap' }, 'كل الخانات اختيارية. ما تتركه فارغًا يبقى له مكان للكتابة بالقلم.'), h('div', { class: 'form' }, f('الرقم', 'no', p.no), week && f('اسم الأسبوع', 'week', p.week, { placeholder: 'الأسبوع التاسع' }),
    h('label', { class: 'field full' }, h('span', {}, 'ملاحظات تظهر في التقرير'), h('textarea', { name: 'notes', rows: 3, maxlength: 600, value: p.notes || '' })),
    ['التوقيع الأيمن', 'التوقيع الأيسر'].map((l, i) => h('fieldset', { class: 'field sg' }, h('legend', {}, l), f('الرتبة', 'rank' + i, sg[i].rank), f('الاسم', 'name' + i, sg[i].name), f('المنصب', 'title' + i, sg[i].title)))),
  h('footer', {}, btn('طباعة', null, { type: 'submit', cls: 'main', icon: 'print' })));
  const d = dialog('تجهيز الطباعة', form, { wide: true });
}

/* اسم الجهة يُقسم أسطرًا عند الفاصلة */
const letterhead = no => h('div', { class: 'of-h' }, h('div', {}, (App.brand.unit || App.brand.name).split(/\s*[،,|]\s*/).map(x => h('b', {}, x))), h('img', { src: App.brand.logo || 'icon.svg', alt: '' }), h('div', { class: 'of-no' }, h('b', {}, `الرقم: ${no ? arabic(no) : ''}`), h('b', {}, 'التاريخ:')));
const signBox = () => h('div', { class: 'of-s' }, signers().map(s => h('div', {}, h('b', {}, s.rank || 'الرتبة:'), h('span', { class: 'of-sp' }), h('b', {}, s.name || 'الاسم:'), h('b', {}, s.title))));
const official = (key, title, period, ...body) => h('div', { class: 'ponly of' }, letterhead(PAPER[key]?.no), h('h1', { class: 'of-t' }, title, h('br'), period), body, signBox());
const oth = (t, o) => h('th', o || {}, t);
const box = (cls, ...x) => h('div', { class: 'of-b ' + cls }, x);
const ownNotes = key => PAPER[key]?.notes && box('', h('b', { class: 'of-n' }, 'ملاحظة'), h('p', {}, PAPER[key].notes));

/* ---------- التقرير الأسبوعي ---------- */
const levelTone = v => v == null ? '' : v >= 85 ? 't-green' : v >= 70 ? '' : v >= 50 ? 't-yellow' : 't-red';
function weekPaper(w) {
  const { weekly, sections, pages } = App.schema, key = 'w' + w.start, on = k => !weekly.hidden.includes(k), cur = w.overall.at(-1), prev = w.overall.at(-2), days = w.daily.map(d => dayName(d.date)), name = PAPER[key]?.week;
  const level = (label, v, before, basis, why) => [h('td', { class: 'nm' }, label), h('td', { class: 'v' }, v == null ? '' : arabic(v)), h('td', {}, v == null ? '' : grade(v)[1]), h('td', {}, v == null || before == null ? '' : v === before ? 'مثله' : arabic(`${v > before ? '▲' : '▼'} ${Math.abs(v - before)}`)), h('td', {}, basis), h('td', {}, why)];
  const notes = h('td', { class: 'of-notes', rowspan: w.rows.length + 1 }, on('summary') && box('', h('b', { class: 'of-n' }, 'الخلاصة'), h('p', {}, arabic(weekText(w)))),
    on('breaks') && box('t-blue', h('p', {}, arabic(`استراحات جديدة: ${w.breaks.count}`)), h('p', {}, arabic(`أيام تدريب مفقودة: ${w.breaks.lost}`)), h('p', {}, arabic(`أيام معتمدة: ${w.approved} من 7`))),
    on('causes') && w.breaks.causes.length > 0 && box('line', h('b', {}, 'أسباب الاستراحات'), w.breaks.causes.map(([k, n]) => h('p', {}, arabic(`${k}: ${n}`)))), ownNotes(key));
  const main = h('table', { class: 'of-m' }, h('thead', {}, h('tr', {}, oth('الجانب', { rowspan: 2 }), oth('المستوى', { colspan: 3 }), oth('مبني على', { rowspan: 2 }), oth('أبرز سبب للنقص', { rowspan: 2 }), oth('ملاحظات', { rowspan: 2, class: 'of-nw' })), h('tr', {}, oth('من ١٠٠'), oth('التقدير'), oth('عن السابق'))),
    h('tbody', {}, w.rows.map((r, i) => { const y = r.why?.[0]; return h('tr', { class: levelTone(r.value) }, level(r.label, r.value, r.prev, arabic(r.parts.map(p => `${p.label} ${p.value}`).join('، ')), y ? arabic(`${dayName(y.date)}، ${y.name}: ${y.reasons.join('، ')}`) : ''), i === 0 && notes); }),
      h('tr', { class: 'of-sum' }, level('المؤشر العام', cur, prev, 'متوسط الجوانب المسجلة بالتساوي', ''))));
  const small = (title, heads, rows) => h('table', { class: 'of-x' }, h('thead', {}, h('tr', { class: 'cap' }, oth(title, { colspan: heads.length })), h('tr', {}, heads.map(x => oth(x)))), h('tbody', {}, rows));
  const cells = vs => vs.map(v => h('td', { class: 'v ' + levelTone(v) }, v == null ? '' : arabic(v)));
  const more = {
    matrix: () => small(BLOCKS.matrix, ['الجانب', ...days], w.rows.map(r => h('tr', {}, h('td', { class: 'nm' }, r.label), cells(w.daily.map(d => d.values[r.key]))))),
    lectures: () => sections.lectures && w.lectures.length > 0 && small(`${sections.lectures.label} وأثرها`, ['المحاضرة', 'ألقاها', 'الأثر', 'الاختبار'], w.lectures.map(l => h('tr', {}, h('td', {}, l.title), h('td', {}, l.lecturer), h('td', {}, RATES[l.impact - 1]), h('td', {}, l.before != null && l.after != null ? arabic(`من ${l.before}% إلى ${l.after}%`) : '')))),
    trend: () => small('آخر ٨ أسابيع', ['بداية الأسبوع', ...w.weeks.map(d => arabic(shortDate(d)))], [h('tr', {}, h('td', { class: 'nm' }, 'المؤشر العام'), cells(w.overall)), on('breaks') && h('tr', {}, h('td', { class: 'nm' }, 'الاستراحات الجديدة'), w.breaks.trend.map(n => h('td', { class: 'v' }, arabic(n))))]) };
  return official(key, `${pages.week.label}${name ? ` (${name})` : ''} خلال الفترة`, `من (${hijri(w.start)}) إلى (${hijri(w.end)})`, on('levels') ? main : null,
    on('levels') && h('p', { class: 'of-k' }, [['t-green', '٨٥ فأكثر ممتاز'], ['t-gray', '٧٠ فأكثر جيد'], ['t-yellow', '٥٠ فأكثر يحتاج متابعة'], ['t-red', 'أقل من ٥٠ ضعيف']].map(([c, l]) => h('span', {}, h('i', { class: c }), l))),
    weekly.order.filter(k => on(k) && more[k]).map(k => more[k]()));
}

/* ---------- تقرير النوبات اليومي ---------- */
/* لون النوبة من اسمها، بألوان برنامج النشاط اليومي */
const shiftTone = n => /صلاة/.test(n) ? 't-green' : /مذاكرة/.test(n) ? 't-deep' : /حصة|رياضة|مشاة/.test(n) ? 't-peach' : /مكاتب/.test(n) ? 't-blue' : /مفتوح/.test(n) ? 't-yellow' : /إداري|اداري/.test(n) ? 't-red' : '';
function dayPaper(d, items) {
  const key = 'd' + d.date, rows = items.map(x => ({ ...x, from: x.r?.data.planned || x.planned })).sort((a, b) => (a.from || '99').localeCompare(b.from || '99')), timed = rows.filter(x => x.from);
  const done = rows.filter(x => x.r).map(x => shiftState(x.r)), n = c => done.filter(s => s[0] === c).length, noted = rows.filter(x => x.r?.data.notes);
  const notes = h('td', { class: 'of-notes', rowspan: rows.length }, box('t-blue', [['نوبات اليوم', rows.length], ['في الوقت', n('good')], ['متأخرة أو جزئية', n('warn')], ['لم تُنفذ', n('bad')], ['لم تُسجل', rows.length - done.length]].map(([l, v]) => h('p', {}, arabic(`${l}: ${v}`)))),
    noted.length > 0 && box('line', h('b', { class: 'of-n' }, 'ملاحظات النوبات'), noted.map(x => h('p', {}, h('b', {}, `${x.name}: `), arabic(x.r.data.notes)))), ownNotes(key));
  /* نهاية النوبة هي بداية التي بعدها، والأخيرة تنتهي ببداية اليوم التالي */
  const body = rows.map((x, i) => {
    const at = timed.indexOf(x), to = at < 0 || timed.length < 2 ? '' : timed[(at + 1) % timed.length].from, len = to ? (mins(to) - mins(x.from) + 1440) % 1440 : null, s = shiftState(x.r);
    return h('tr', { class: shiftTone(x.name) }, h('td', { class: 'v' }, clock(x.from)), h('td', { class: 'v' }, clock(to)), h('td', { class: 'ac' }, h('b', {}, x.name), x.r?.data.contents && h('p', {}, arabic(x.r.data.contents))), h('td', { class: 'v' }, len == null ? '' : arabic(pad(len % 60))), h('td', { class: 'v' }, len >= 60 ? arabic(Math.floor(len / 60)) : ''),
      h('td', { class: 'v' }, clock(x.r?.data.actual)), h('td', { class: { bad: 't-red', warn: 't-yellow' }[s[0]] || '' }, x.r ? arabic(s[1]) : ''), i === 0 && notes);
  });
  return official(key, `${App.schema.pages.daily.label} ليوم ${dayName(d.date)}`, `(${hijri(d.date)})`, h('table', { class: 'of-m day' }, h('thead', {}, h('tr', {}, oth('الوقت', { colspan: 2 }), oth('النشاط', { rowspan: 2, class: 'of-ac' }), oth('مدة النوبة', { colspan: 2 }), oth('التنفيذ', { colspan: 2 }), oth('ملاحظات', { rowspan: 2, class: 'of-nw' })), h('tr', {}, ['من', 'إلى', 'دقيقة', 'ساعة', 'الفعلي', 'الحالة'].map(x => oth(x)))), h('tbody', {}, body)));
}
