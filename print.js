'use strict';
/* ---------- طباعة التقارير: ترويسة، وبطاقات أرقام، وفقرات مرقمة، وتوقيعان. كلها من سجلات الموقع ---------- */
const arabic = s => String(s).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const hijri = s => { const p = Object.fromEntries(new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab', { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(asDate(s)).map(x => [x.type, x.value])); return `${p.year}/${p.month}/${p.day}هـ`; };
const hijriDay = s => new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab', { day: 'numeric', month: 'long' }).format(asDate(s));
const clock = t => t ? arabic(t.replace(':', '')) : '';

/* الموقعان يُحفظان في هذا المتصفح فقط. الملاحظات تخص كل تقرير فلا تُحفظ */
const SIGNERS = [{ rank: '', name: '', title: 'معد التقرير' }, { rank: '', name: '', title: 'هيئة السيطرة' }], PAPER = {};
const signers = () => { try { return JSON.parse(localStorage.getItem('ayn-signers')) || SIGNERS; } catch { return SIGNERS; } };
/* يُسأل عن بيانات الورقة قبل الطباعة، وكلها اختيارية */
function printDialog(key, week) {
  const p = PAPER[key] || {}, sg = signers(), f = (l, name, value, o = {}) => input(l, name, 'text', { value: value || '', required: false, maxlength: 80, ...o });
  const form = h('form', { onsubmit: async e => {
    e.preventDefault();
    const v = formOf(form);
    PAPER[key] = { week: v.week?.trim(), notes: v.notes.trim() };
    try { localStorage.setItem('ayn-signers', JSON.stringify([0, 1].map(i => ({ rank: v['rank' + i].trim(), name: v['name' + i].trim(), title: v['title' + i].trim() })))); } catch { /* التخزين مغلق: تُطبع هذه المرة دون حفظ */ }
    d.close(); await route(); await Promise.all([...document.querySelectorAll('#main img')].map(i => i.decode().catch(() => {}))); print();
  } }, h('p', { class: 'soft gap' }, 'كل الخانات اختيارية. ما تتركه فارغًا يبقى له مكان للكتابة بالقلم.'), h('div', { class: 'form' }, week && f('اسم الأسبوع', 'week', p.week, { placeholder: 'الأسبوع التاسع' }),
    h('label', { class: 'field full' }, h('span', {}, 'ملاحظات تظهر في التقرير'), h('textarea', { name: 'notes', rows: 3, maxlength: 600, value: p.notes || '' })),
    ['التوقيع الأيمن', 'التوقيع الأيسر'].map((l, i) => h('fieldset', { class: 'field sg' }, h('legend', {}, l), f('الرتبة', 'rank' + i, sg[i].rank), f('الاسم', 'name' + i, sg[i].name), f('المنصب', 'title' + i, sg[i].title)))),
  h('footer', {}, btn('طباعة', null, { type: 'submit', cls: 'main', icon: 'print' })));
  const d = dialog('تجهيز الطباعة', form, { wide: true });
}

const banner = (title, period, tag) => h('div', { class: 'pr-h' }, printLogo(), h('div', {}, h('span', {}, App.brand.unit || App.brand.name), h('h1', {}, title), h('b', {}, period)), h('i', {}, tag));
const signBox = () => h('div', { class: 'pr-s' }, signers().map(s => h('div', {}, h('b', {}, s.title), h('span', {}, [s.rank, s.name].filter(Boolean).join(' ')), h('i'))));
const paper = (head, ...body) => h('div', { class: 'ponly pr' }, head, body, signBox());
const cards = list => h('div', { class: 'pr-c' }, list.filter(Boolean).map(([v, label, small, hot]) => h('div', { class: hot ? 'hot' : '' }, h('b', {}, arabic(v)), h('span', {}, label), small && h('small', {}, arabic(small)))));
const part = (title, ...x) => h('div', { class: 'pr-p' }, h('h2', {}, title), x);
const pill = (text, cls = '') => h('span', { class: 'pill ' + cls }, arabic(text));
const flow = rows => h('div', { class: 'pr-f' }, rows.map(([small, name, foot, pills, cls]) => h('div', { class: cls || '' }, h('div', {}, h('small', {}, small), h('b', {}, name), h('small', {}, foot)), h('p', {}, pills))));
const bars = rows => { const max = Math.max(1, ...rows.map(r => r[1])); return h('div', { class: 'pr-b' }, rows.map(([k, v]) => h('div', {}, h('span', {}, k), h('i', {}, h('u', { style: { width: v / max * 100 + '%' } })), h('b', {}, arabic(v))))); };
const panel = (title, ...x) => h('div', { class: 'pr-x' }, h('h3', {}, title), x);
const tally = (rows, fn) => Object.entries(rows.reduce((a, r) => { const k = fn(r); a[k] = (a[k] || 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1]);
const noteBox = (key, ...x) => { const own = PAPER[key]?.notes; return (x.flat().some(Boolean) || own) && h('div', { class: 'pr-n' }, x, own && h('p', {}, h('b', {}, 'ملاحظات: '), arabic(own))); };
const levelTone = v => v == null ? '' : v >= 85 ? 't-green' : v >= 70 ? 't-gray' : v >= 50 ? 't-yellow' : 't-red';

/* ---------- التقرير الأسبوعي ---------- */
/* سجلات الأسبوع من الأقسام التي يحق للمستخدم الاطلاع عليها */
async function weekExtras(w) {
  const keys = ['shifts', 'lectures', 'sports', 'rest', 'open', 'breaks'].filter(k => App.schema.sections[k]);
  const [stats, ...lists] = await Promise.all([api('GET', `breakstats?from=${w.weeks[0]}&to=${w.end}`), ...keys.map(k => api('GET', `records/${k}?from=${w.start}&to=${w.end}`))]);
  return { stats, ...Object.fromEntries(keys.map((k, i) => [k, lists[i].reverse()])) };
}
function weekPaper(w, x) {
  const { weekly, pages, students = [] } = App.schema, key = 'w' + w.start, on = k => !weekly.hidden.includes(k), cur = w.overall.at(-1), prev = w.overall.at(-2), name = PAPER[key]?.week;
  const of = (k, d) => (x[k] || []).filter(r => !d || r.date === d), late = r => r.data.done !== 'لم تُنفذ' && lateBy(r.data) > App.brand.late, un = r => r.data.done === 'لم تُنفذ', sh = of('shifts'), brk = of('breaks'), hurt = new Set(brk.map(r => r.data.student_id)).size;
  const pills = d => { const s = of('shifts', d), l = s.filter(late), b = of('breaks', d).length; return [s.length > 0 && pill(`النوبات المسجلة: ${s.length}`), l.length > 0 && pill(`متأخرة: ${l.map(r => r.data.type).join('، ')}`, 'warn'), s.filter(un).map(r => pill(`لم تُنفذ: ${r.data.type}`, 'bad')),
    of('sports', d).map(r => pill(`${r.data.kind}: ${r.data.activity}${r.data.minutes ? `، ${r.data.minutes} دقيقة` : ''}`)), of('lectures', d).map(r => pill(`${r.data.kind} «${r.data.title}»`, 'hl')), of('open', d).map(r => pill(`${r.data.activity}: ${r.data.goal}`)), of('rest', d).filter(un).map(r => pill(`لم تُنفذ: ${r.data.kind}`, 'bad')), b > 0 && pill(`استراحات جديدة: ${b}`, 'warn')]; };
  const levels = h('table', {}, h('thead', {}, h('tr', {}, ['الجانب', 'من ١٠٠', 'التقدير', 'عن السابق', 'مبني على', 'أبرز سبب للنقص'].map(t => h('th', {}, t)))), h('tbody', {}, w.rows.map(r => { const y = r.why?.[0], v = r.value; return h('tr', {}, h('td', { class: 'nm' }, r.label), h('td', { class: 'v' }, v == null ? '' : arabic(v)), h('td', { class: levelTone(v) }, v == null ? '' : grade(v)[1]), h('td', { class: 'v' }, v == null || r.prev == null ? '' : v === r.prev ? 'مثله' : arabic(`${v > r.prev ? '▲' : '▼'} ${Math.abs(v - r.prev)}`)),
    h('td', {}, arabic(r.parts.map(p => `${p.label} ${p.value}`).join('، '))), h('td', {}, y ? arabic(`${dayName(y.date)}، ${y.name}: ${y.reasons.join('، ')}`) : '')); })));
  const map = h('table', {}, h('thead', {}, h('tr', {}, ['الجانب', ...w.daily.map(d => dayName(d.date))].map(t => h('th', {}, t)))), h('tbody', {}, w.rows.map(r => h('tr', {}, h('td', { class: 'nm' }, r.label), w.daily.map(d => { const v = d.values[r.key]; return h('td', { class: 'v ' + levelTone(v) }, v == null ? '' : arabic(v)); })))));
  const chart = h('div', { class: 'pr-g' }, w.weeks.map((d, i) => h('div', { class: i === w.weeks.length - 1 ? 'cur' : '' }, h('span', {}, w.overall[i] != null && [h('b', {}, arabic(w.overall[i])), h('i', { style: { height: w.overall[i] * .8 + '%' } })]), h('small', {}, arabic(shortDate(d))))));
  const comps = [...new Set(students.filter(s => s.active && s.company).map(s => s.company))], low = w.rows.filter(r => r.value != null && r.value < 70).sort((a, b) => a.value - b.value);
  const company = c => { const list = students.filter(s => s.active && s.company === c), b = brk.filter(r => r.student.company === c), inj = tally(b, r => r.data.injury)[0];
    return h('div', {}, h('h3', {}, c), h('b', {}, arabic(list.length)), h('small', {}, 'القوة'), h('dl', {}, [['استراحات جديدة', b.length], ['طلاب أخذوا استراحة', new Set(b.map(r => r.data.student_id)).size], ['مجموع أيام الاستراحات', b.reduce((a, r) => a + r.data.days, 0)], ['أكثر إصابة', inj ? inj[0] : '']].map(([l, v]) => h('div', {}, h('dt', {}, l), h('dd', {}, arabic(v)))))); };
  return paper(banner(`${pages.week.label}${name ? `: ${name}` : ''}`, `من ${dayName(w.start)} ${hijri(w.start)} إلى ${dayName(w.end)} ${hijri(w.end)}`, 'تقرير أسبوعي'),
    cards([[cur ?? '', 'المؤشر العام', prev == null || cur == null ? '' : delta(cur, prev), true], x.shifts && [sh.length, 'نوبات مسجلة'], x.shifts && [sh.filter(r => !late(r) && !un(r)).length, 'نُفذت في الوقت', `تأخرت ${sh.filter(late).length}، ولم تُنفذ ${sh.filter(un).length}`], x.lectures && [x.lectures.length, 'محاضرات وداخليات'], x.sports && [x.sports.length, 'حصص رياضة ومشاة'], [w.breaks.count, 'استراحات جديدة', `عدد الطلاب ${hurt}`, true], [w.breaks.lost, 'أيام تدريب مفقودة']]),
    part('سير الأسبوع', flow(w.daily.map((d, i) => [`اليوم ${arabic(i + 1)}`, dayName(d.date), hijriDay(d.date), pills(d.date), i % 2 ? 'alt' : '']))),
    on('levels') && part('مستوى كل جانب، وعلى ماذا بُني', levels, h('p', { class: 'pr-k' }, arabic(`${BASIS} ${LEVELS}`))),
    on('trend') && part('المؤشر العام في آخر ٨ أسابيع', chart),
    on('matrix') && part('خريطة الأسبوع', map),
    comps.length > 0 && part('السرايا', h('div', { class: 'pr-co' }, comps.map(company))),
    on('breaks') && part('الاستراحات والإصابات', h('div', { class: 'pr-2' }, panel('إصابات هذا الأسبوع', brk.length ? bars(tally(brk, r => r.data.injury)) : h('p', {}, 'لم تُسجل استراحات جديدة.')), on('causes') && w.breaks.causes.length > 0 && panel('الأسباب المسجلة', bars(w.breaks.causes)),
      x.stats.top.length > 0 && panel('الأكثر استراحات في آخر ٨ أسابيع', h('ul', {}, x.stats.top.slice().sort((a, b) => b.count - a.count).slice(0, 5).map(t => h('li', {}, h('span', {}, arabic(`${t.number} ${t.name}`)), h('b', {}, arabic(t.count)))))))),
    low.length > 0 && part('جوانب تحتاج متابعة', h('div', { class: 'pr-l' }, low.map(r => { const y = r.why?.[0]; return h('div', {}, h('b', {}, arabic(`${r.label}: ${r.value}`)), y && h('span', {}, arabic(`${dayName(y.date)}، ${y.name}: ${y.reasons.join('، ')}`))); }))),
    noteBox(key, on('summary') && h('p', {}, h('b', {}, 'الخلاصة: '), arabic(weekText(w)))));
}

/* ---------- التقرير اليومي وتقرير النوبات اليومي. الأول يزيد مستوى كل جانب ---------- */
function dayPaper(d, items, full) {
  const key = 'd' + d.date, secs = App.schema.sections, rows = items.map(x => ({ ...x, from: x.r?.data.planned || x.planned })).sort((a, b) => (a.from || '99').localeCompare(b.from || '99'));
  const st = rows.filter(x => x.r).map(x => shiftState(x.r)), n = c => st.filter(s => s[0] === c).length, rest = new Set(d.on_break.map(b => b.number)).size;
  const pills = x => { const s = shiftState(x.r), t = x.r?.data; return [x.r && pill(`${s[1]}${t.actual ? ` (${clock(t.actual)})` : ''}`, { good: 'ok', warn: 'warn', bad: 'bad' }[s[0]]), (t?.contents || '').split(/[،,\n]/).map(c => c.trim()).filter(Boolean).map(c => pill(c)), t?.notes && h('span', { class: 'nq' }, h('b', {}, 'ملاحظة: '), arabic(t.notes))]; };
  const did = ['lectures', 'sports', 'meals', 'rest', 'open'].filter(k => secs[k]).map(k => [secs[k], d.records.filter(r => r.section === k)]).filter(([, rs]) => rs.length);
  const ix = d.indexes.filter(i => i.value != null), avg = ix.length ? Math.round(ix.reduce((a, i) => a + i.value, 0) / ix.length) : null, three = d.indexes.map((v, i) => i % 3 ? null : [v, d.indexes[i + 1], d.indexes[i + 2]]).filter(Boolean);
  const level = i => i ? [h('td', { class: 'nm' }, i.label), h('td', { class: 'v' }, i.value == null ? '' : arabic(i.value)), h('td', { class: levelTone(i.value) }, i.value == null ? 'لم يُسجل' : grade(i.value)[1])] : [h('td'), h('td'), h('td')];
  const page = paper(banner(full || App.schema.pages.daily.label, `${dayName(d.date)} ${hijri(d.date)}`, 'تقرير يومي'),
    cards([full && [avg ?? '', 'مستوى اليوم', avg == null ? '' : grade(avg)[1], true], [rows.length, 'نوبات اليوم'], [n('good'), 'نُفذت في الوقت'], [n('warn'), 'متأخرة أو جزئية', '', n('warn') > 0], [n('bad'), 'لم تُنفذ', '', n('bad') > 0], d.strength > 0 && [d.strength - rest - d.partial, 'طالبًا جاهزًا', `من ${d.strength}`], d.strength > 0 && [rest, 'في استراحة', '', rest > 0]]),
    part('سير اليوم', flow(rows.map((x, i) => [clock(x.from), x.name, '', pills(x), i % 2 ? 'alt' : ''])), h('p', { class: 'pr-k' }, arabic(`الوقت بين القوسين هو الوقت الفعلي. التأخر حتى ${count(App.brand.late, W.min)} يُعد في الوقت.`))),
    full && part('مستوى كل جانب', h('table', {}, h('thead', {}, h('tr', {}, [0, 1, 2].map(() => ['الجانب', 'من ١٠٠', 'التقدير'].map(t => h('th', {}, t))))), h('tbody', {}, three.map(p => h('tr', {}, p.map(level))))), h('p', { class: 'pr-k' }, arabic(`مستوى اليوم متوسط الجوانب المسجلة. ${LEVELS}`))),
    did.length > 0 && part('ما نُفذ اليوم', h('div', { class: 'pr-l plain' }, did.map(([s, rs]) => h('div', {}, h('b', {}, s.label), h('span', {}, arabic(describe(s.key, rs))))))),
    d.on_break.length > 0 && part('طلاب في استراحة', h('div', { class: 'pr-l' }, d.on_break.map(b => h('div', {}, h('b', {}, arabic(`${b.number} ${b.name}`)), h('span', {}, arabic(`${b.injury}، حتى ${shortDate(b.until)}`)))))),
    noteBox(key));
  /* صفوف أقصر ليبقى التقرير في صفحة واحدة */
  if (full) page.classList.add('one');
  return page;
}
