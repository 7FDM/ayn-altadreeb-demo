'use strict';
/* ---------- التقرير اليومي ---------- */
const lateBy = d => d.planned && d.actual ? ((x => x > 720 ? x - 1440 : x < -720 ? x + 1440 : x)(mins(d.actual) - mins(d.planned))) : null;
const lateText = n => n == null ? 'مسجلة' : n > 0 ? `تأخر ${count(n, W.min)}` : n < 0 ? `مبكر ${count(-n, W.min)}` : 'في الوقت';
const avgRate = (rs, k) => { const x = rs.map(r => r.data[k]).filter(Boolean); return x.length ? RATES[Math.round(x.reduce((a, b) => a + b) / x.length) - 1] : null; };
function describe(key, rs) {
  const list = k => [...new Set(rs.map(r => r.data[k]).filter(Boolean))].join('، '), n = (k, v) => rs.filter(r => r.data[k] === v).length;
  const join = a => a.filter(Boolean).join('. ') + '.';
  switch (key) {
    case 'shifts': { const late = rs.filter(r => lateBy(r.data) > 5); return join([`سُجلت ${count(rs.length, W.shift)}`, late.length ? `تأخرت: ${late.map(r => `${r.data.type} (${count(lateBy(r.data), W.min)})`).join('، ')}` : 'لا تأخير يتجاوز 5 دقائق', avgRate(rs, 'discipline') && `الانضباط ${avgRate(rs, 'discipline')}`, avgRate(rs, 'adaptation') && `التأقلم ${avgRate(rs, 'adaptation')}`]); }
    case 'lectures': return rs.map(r => `«${r.data.title}» ألقاها ${r.data.lecturer}، والأثر ${RATES[r.data.impact - 1]}${r.data.before != null && r.data.after != null ? ` (الاختبار من ${r.data.before}% إلى ${r.data.after}%)` : ''}`).join('. ') + '.';
    case 'meals': { const bad = rs.filter(r => r.data.safety !== 'سليمة' || r.data.enough !== 'كافية'); return join([`قُدمت: ${list('meal')}`, bad.length ? bad.map(r => `${r.data.meal}: ${r.data.safety}، والكمية ${r.data.enough}`).join('. ') : 'كلها سليمة وكافية', `الفائدة ${avgRate(rs, 'benefit')}`]); }
    case 'sports': { const s = rs.reduce((a, r) => a + (r.data.struggling || 0), 0); return join([list('activity'), `الأداء ${avgRate(rs, 'performance')}`, avgRate(rs, 'coordination') && `التوافق الحركي ${avgRate(rs, 'coordination')}`, n('fit', 'مرهق') && 'وُصف الجدول بأنه مرهق', s && `صعوبة في التوافق لدى ${count(s, W.stu)}`]); }
    case 'rest': return rs.map(r => `${r.data.kind}: ${r.data.actual_min} من ${r.data.planned_min} دقيقة${r.data.why_not ? `، السبب: ${r.data.why_not}` : ''}`).join('. ') + '.';
    case 'open': return rs.map(r => `${r.data.activity} بغرض ${r.data.goal}، ${r.data.done}`).join('. ') + '.';
    case 'breaks': return rs.map(r => `${r.student.name}: ${r.data.injury}، ${count(r.data.days, W.day)}`).join('. ') + '.';
    default: return rs.map(r => `${r.data.kind}: ${r.data.title}`).join('. ') + '.';
  }
}
function dayStrip(d) {
  const items = [...d.schedule.map(([name, t]) => ({ name, t, r: d.records.find(r => r.section === 'shifts' && r.data.type === name) })),
    ...d.records.filter(r => r.section === 'shifts' && !d.schedule.some(s => s[0] === r.data.type)).map(r => ({ name: r.data.type, t: r.data.planned || r.data.actual, r }))].sort((a, b) => a.t.localeCompare(b.t));
  const lo = Math.min(...items.map(i => mins(i.t))), hi = Math.max(...items.map(i => mins(i.t))), pos = m => (m - lo) / Math.max(1, hi - lo) * 100 + '%';
  const now = mins(nowTime());
  return h('section', { class: 'strip', 'aria-label': 'نوبات اليوم على خط الزمن' }, h('div', { class: 'key' }, [['ok', 'في الوقت'], ['late', 'متأخرة أكثر من 5 دقائق'], ['wait', 'لم تُسجل']].map(([c, l]) => h('span', {}, h('i', { class: c }), l)), d.date === today() && h('span', {}, `الساعة الآن ${nowTime()}`)),
    h('div', { class: 'rail' }, d.date === today() && now >= lo && now <= hi && h('span', { class: 'now', style: { right: pos(now) } }), items.map((it, i) => {
      const n = it.r && lateBy(it.r.data);
      return h('div', { class: 'nob' + (i % 2 ? ' up' : ''), style: { right: pos(mins(it.t)) } }, tip(h('span', { class: 'dot ' + (!it.r ? 'wait' : n > 5 ? 'late' : 'ok') }), `${it.name}، المقرر ${it.t}${it.r ? `، الفعلي ${it.r.data.actual}، ${lateText(n)}` : '، لم تُسجل'}`), h('div', { class: 'tx' }, h('b', {}, it.r ? it.r.data.actual : it.t), it.name));
    })));
}

async function dayPage() {
  const d = await api('GET', 'day?date=' + STATE.day), { sections, can, pages } = App.schema, S = sections.shifts;
  const go = n => { STATE.day = n; route(); }, editable = S.can_write && !d.approval && d.date <= today();
  const row = ([name, planned]) => {
    const r = d.records.find(x => x.section === 'shifts' && x.data.type === name), n = r && lateBy(r.data);
    const head = h('td', { class: 'nm' }, h('i', { class: 'dot ' + (!r ? 'wait' : n > 5 ? 'late' : 'ok') }), h('span', {}, h('b', {}, name), h('small', {}, planned && `المقرر ${planned}`)));
    if (r) return h('tr', {}, head, h('td', { class: 'tm' }, h('b', {}, r.data.actual)), h('td', { class: 'st' }, chip(n > 5 ? 'warn' : 'good', lateText(n))), h('td', { class: 'go noprint' }, btn(!editable ? 'عرض' : r.data.discipline ? 'تعديل' : 'إكمال التقييم', () => openRecord(S, r, {}, !!d.approval), { cls: 'small' })));
    if (!editable) return h('tr', {}, head, h('td', { class: 'tm' }), h('td', { class: 'st' }, chip('', 'لم تُسجل')), h('td', { class: 'go' }));
    const t = timePicker('', '', { label: `وقت ${name}`, planned }), v = () => t.querySelector('input');
    t.addEventListener('input', () => { v().value ? t.dataset.dirty = '1' : delete t.dataset.dirty; });
    return h('tr', {}, head, h('td', { class: 'tm' }, t), h('td', { class: 'st' }, chip('', 'لم تُسجل')), h('td', { class: 'go noprint' },
      btn('تسجيل', e => act(e, async () => { if (!v().value && d.date === today()) v().value = nowTime(); if (!v().value || !v().checkValidity()) { v().focus(); throw new Error(`اكتب وقت «${name}» مثل 07:30`); } await api('POST', 'records/shifts', { date: d.date, data: { type: name, planned, actual: v().value } }); toast(`سُجلت نوبة ${name}`); delete t.dataset.dirty; refresh(); }), { cls: 'small main', title: d.date === today() ? `تسجيل ${name}، وإن تُرك الوقت فارغًا يُسجل الوقت الحالي` : `تسجيل ${name}` })));
  };
  const extra = d.records.filter(r => r.section === 'shifts' && !d.schedule.some(s => s[0] === r.data.type)), rest = new Set(d.on_break.map(b => b.number)).size;
  return [printHead(), h('div', { class: 'head' }, h('div', {}, h('h1', {}, pages.day.label), h('p', {}, longDate(d.date))),
    h('div', { class: 'stepper noprint' }, btn('', () => go(addDays(d.date, -1)), { icon: 'prev', title: 'اليوم السابق' }), h('input', { type: 'date', 'aria-label': 'التاريخ', value: d.date, onchange: e => { if (e.target.value) { e.target.blur(); go(e.target.value); } } }), btn('', () => go(addDays(d.date, 1)), { icon: 'next', title: 'اليوم التالي' }), d.date !== today() && btn('اليوم', () => go(today()))),
    btn('طباعة', () => print(), { icon: 'print', cls: 'noprint' }),
    can.lead && (d.approval ? btn('إلغاء الاعتماد', () => ask('إلغاء اعتماد الإيجاز', 'سبب الإلغاء (يُحفظ في سجل التدقيق)', 'إلغاء الاعتماد', true, async note => { await api('POST', 'unapprove', { date: d.date, note }); toast('أُلغي الاعتماد'); refresh(); }), { cls: 'noprint' })
      : d.date <= today() && btn('اعتماد الإيجاز', () => ask('اعتماد إيجاز اليوم', `بعد الاعتماد تُقفل سجلات اليوم ولا تُعدل.${d.missing.length ? ` أقسام لم تُسجل: ${d.missing.map(k => App.schema.labels[k]).join('، ')}.` : ''} ملاحظة (اختياري)`, 'اعتماد الإيجاز', false, async note => { await api('POST', 'approve', { date: d.date, note }); toast('اعتُمد الإيجاز'); refresh(); }), { icon: 'lock', cls: 'main noprint' }))),
  d.approval && h('div', { class: 'seal' }, icon('lock'), h('span', {}, `اعتمده ${d.approval.by}، ${stamp(d.approval.at)}. السجلات مقفلة.${d.approval.note ? ' ' + d.approval.note : ''}`)),
  dayStrip(d),
  h('div', { class: 'two' }, h('section', {}, h('div', { class: 'sec-h' }, h('h2', {}, 'نوبات اليوم'), can.roster && h('a', { class: 'link noprint', href: '#/schedule' }, 'تحرير النوبات وترتيبها')), h('table', { class: 'nobat' }, h('tbody', {}, d.schedule.map(row), extra.map(r => row([r.data.type, r.data.planned || '']))))),
    h('section', {}, h('h2', {}, 'موقف القوة'), d.strength ? [h('div', { class: 'force' }, [['القوة', d.strength], ['في استراحة', rest], ['تدريب جزئي', d.partial], ['جاهز', d.strength - rest - d.partial]].map(([l, v]) => h('div', {}, h('b', {}, v), h('span', {}, l)))),
      d.on_break.length ? stackTable(['الطالب', 'الحالة', 'حتى'], d.on_break.map(b => h('tr', {}, cell('الطالب', `${b.number} ${b.name}`), cell('الحالة', b.injury), cell('حتى', shortDate(b.until))))) : h('p', { class: 'soft' }, 'لا يوجد طلاب في استراحة.')]
      : h('p', { class: 'empty' }, 'لم تُضف أسماء الطلاب بعد. ', can.roster && h('a', { href: '#/students' }, 'إضافة الطلاب')))),
  h('section', {}, h('h2', {}, 'ملخص الأقسام'), Object.values(sections).map(s => {
    const rs = d.records.filter(r => r.section === s.key), ix = d.indexes.filter(i => i.key === s.key || (s.key === 'sports' && i.key === 'march')).map(i => i.value).filter(v => v != null);
    const v = ix.length ? Math.round(ix.reduce((a, b) => a + b) / ix.length) : null, g = grade(v), opt = ['breaks', 'suggestions'].includes(s.key);
    return h('div', { class: 'sum' }, h('span', { class: 'nm' }, icon(s.icon), s.label), h('span', { class: 'gr' }, v != null ? chip(g[0], `${v} ${g[1]}`) : opt || rs.length ? '' : chip('', 'لم يُسجل')), h('span', { class: 'tx' }, rs.length ? describe(s.key, rs) : h('span', { class: 'soft' }, opt ? 'لا جديد اليوم.' : 'لا توجد سجلات لهذا اليوم.')),
      s.can_write && s.key !== 'shifts' && !(d.approval && s.key !== 'suggestions') ? btn('إضافة', () => openRecord(s, null, { _date: d.date }), { icon: 'plus', cls: 'small noprint', title: `إضافة ${s.one}` }) : h('span'));
  }),
  /* أقسام لا يفتح هذا الدور سجلاتها: يظهر مستواها فقط */
  d.indexes.filter(i => !sections[i.key === 'march' ? 'sports' : i.key]).map(i => { const g = grade(i.value); return h('div', { class: 'sum' }, h('span', { class: 'nm' }, i.label), h('span', { class: 'gr' }, i.value != null ? chip(g[0], `${i.value} ${g[1]}`) : chip('', 'لم يُسجل')), h('span', { class: 'tx soft' }, 'المستوى فقط، والسجلات لدى القسم المختص.')); })), signs('معد الإيجاز', 'هيئة السيطرة')];
}
const printHead = () => h('div', { class: 'ph' }, h('img', { src: App.brand.logo || 'icon.svg', alt: '' }), h('div', {}, App.brand.unit && h('b', {}, App.brand.unit), h('span', {}, App.brand.name)));
const signs = (...x) => h('div', { class: 'signs' }, x.map(t => h('div', {}, t)));

/* ---------- التقرير الأسبوعي ---------- */
const delta = (a, b) => a == null || b == null ? 'لا مقارنة' : a === b ? 'دون تغيير' : a > b ? `▲ أعلى بـ ${a - b}` : `▼ أقل بـ ${b - a}`;
function weekText(w) {
  const cur = w.overall.at(-1), prev = w.overall.at(-2), rows = w.rows.filter(r => r.value != null);
  if (!rows.length && !w.breaks.count) return 'لا توجد سجلات في هذا الأسبوع. يُبنى هذا التقرير تلقائيًا من سجلات الأيام.';
  const s = [], sorted = [...rows].sort((a, b) => b.value - a.value);
  if (cur != null) s.push(`المؤشر العام للأسبوع ${cur} من 100${prev == null || prev === cur ? '' : cur > prev ? `، أعلى من الأسبوع السابق بـ ${cur - prev}` : `، أقل من الأسبوع السابق بـ ${prev - cur}`}`);
  if (sorted.length > 1) s.push(`أقوى جانب ${sorted[0].label} (${sorted[0].value})، وأكثر جانب يحتاج متابعة ${sorted.at(-1).label} (${sorted.at(-1).value})`);
  s.push(`عدد الاستراحات الجديدة ${w.breaks.count} مقابل ${w.breaks.prev} في الأسبوع السابق، وأيام التدريب المفقودة ${w.breaks.lost}`);
  if (w.start <= today() && w.end > today()) s.push('الأسبوع لم يكتمل بعد، والأرقام تتغير مع كل تسجيل');
  if (w.breaks.causes.length) s.push(`أكثر سبب مسجل: ${w.breaks.causes[0][0]}`);
  return s.join('. ') + '.';
}
const BLOCKS = { summary: 'الخلاصة', levels: 'مستوى كل جانب', matrix: 'خريطة الأسبوع', trend: 'مسار الأسابيع', impact: 'ما الذي يسبق الاستراحات؟', breaks: 'الاستراحات', causes: 'أسباب الاستراحات', delays: 'تأخر النوبات', lectures: 'المحاضرات والاقتراحات' };
function arrangeWeek() {
  const w = App.schema.weekly, box = sortable(h('div'));
  w.order.forEach(k => box.append(h('div', { class: 'opt', 'data-item': k }, mover(BLOCKS[k]), h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !w.hidden.includes(k) }), BLOCKS[k]))));
  const d = dialog('ترتيب التقرير الأسبوعي', h('form', { onsubmit: e => { e.preventDefault(); act(e, async () => { const it = [...box.children]; await api('PUT', 'weekly', { order: it.map(x => x.dataset.item), hidden: it.filter(x => !x.querySelector('input').checked).map(x => x.dataset.item) }); App.schema = await api('GET', 'schema'); d.close(); toast('حُفظ ترتيب التقرير'); refresh(); }); } },
    h('p', { class: 'soft gap' }, 'اسحب الأجزاء لترتيبها، وألغِ تحديد ما لا تريد ظهوره. الترتيب يظهر لكل من يفتح التقرير.'), box, h('footer', {}, btn('حفظ الترتيب', null, { type: 'submit', cls: 'main' }))));
}
async function weekPage() {
  const w = await api('GET', 'week?start=' + STATE.week), go = n => { STATE.week = n; route(); }, { can, pages, sections, weekly } = App.schema;
  const cur = w.overall.at(-1), prev = w.overall.at(-2), days = w.daily.map(d => dayName(d.date)), lbl = s => `${dayName(s)} ${shortDate(s)}`;
  const factors = w.impact.filter(f => f.enough), wait = w.impact.filter(f => !f.enough), mx = Math.max(.1, ...factors.flatMap(f => [f.good, f.bad]));
  const trendRows = w.weeks.map((d, i) => ({ label: shortDate(d), value: w.overall[i], tip: `أسبوع ${shortDate(d)}: ${w.overall[i] ?? 'لا بيانات'}` })), brk = w.weeks.map((d, i) => ({ label: shortDate(d), value: w.breaks.trend[i], tip: `أسبوع ${shortDate(d)}: ${w.breaks.trend[i]}` }));
  const delays = w.delays.map(x => ({ label: dayName(x.date), value: x.value, tip: `${lbl(x.date)}: ${x.value ?? 'لا بيانات'}` }));
  const B = {
    summary: () => h('section', {}, h('p', { class: 'lead' }, weekText(w))),
    levels: () => h('section', { class: 'wide' }, h('h2', {}, BLOCKS.levels), h('div', { class: 'levels' }, [...w.rows, { label: 'المؤشر العام', value: cur, prev, trend: w.overall }].map(r => { const g = grade(r.value); return h('div', { class: 'lv' }, ring(r.value, r.label), h('div', {}, h('b', {}, r.label), h('div', {}, chip(g[0], g[1]), h('small', {}, delta(r.value, r.prev)))), spark(r.trend, w.weeks, r.label)); })), h('p', { class: 'soft' }, 'الأعمدة الصغيرة مستوى آخر 8 أسابيع، والأخير هو هذا الأسبوع.')),
    matrix: () => figure('matrix', BLOCKS.matrix, 'مستوى كل جانب في كل يوم. الأغمق أعلى.', [['خريطة', 'heat', heat(days, w.rows.map(r => ({ label: r.label, values: w.daily.map(d => d.values[r.key]) })))]], ['الجانب', ...days], w.rows.some(r => r.value != null) ? w.rows.map(r => [r.label, ...w.daily.map(d => d.values[r.key])]) : [], { cls: 'wide' }),
    trend: () => figure('trend', BLOCKS.trend, 'المؤشر العام في آخر 8 أسابيع', [['خط', 'line', line(trendRows, { max: 100, grid: [50, 70, 85] })], ['أعمدة', 'week', columns(trendRows)]], ['بداية الأسبوع', 'المؤشر العام'], w.overall.some(v => v != null) ? trendRows.map(r => [r.label, r.value]) : []),
    impact: () => figure('impact', BLOCKS.impact, 'متوسط الاستراحات الجديدة في الأيام الثلاثة التي تلي كل نوع من الأيام، خلال آخر 8 أسابيع. الفرق يدل على ارتباط يستحق المراجعة، ولا يثبت السبب وحده.',
      [['أشرطة', 'bars', h('div', {}, factors.map(f => h('div', { class: 'pair' }, h('h4', {}, f.name), hbars([{ label: `بعد ${f.good_label}`, value: f.good, cls: 's1', tip: `بعد ${f.good_label}: ${f.good} استراحة، من ${count(f.good_n, W.day)}` }, { label: `بعد ${f.bad_label}`, value: f.bad, cls: 's2', tip: `بعد ${f.bad_label}: ${f.bad} استراحة، من ${count(f.bad_n, W.day)}` }], { max: mx }))), wait.length > 0 && h('p', { class: 'soft' }, `تحتاج بيانات أكثر (5 أيام على الأقل من كل نوع): ${wait.map(f => f.name).join('، ')}.`))]],
      ['العامل', 'بعد يوم جيد', 'أيام', 'بعد يوم ضعيف', 'أيام'], w.impact.map(f => [f.name, f.good, f.good_n, f.bad, f.bad_n]), { legend: [['s1', 'يوم جيد'], ['s2', 'يوم ضعيف']], cls: 'wide' }),
    breaks: () => figure('wbreaks', 'الاستراحات الجديدة كل أسبوع', 'آخر 8 أسابيع', [['أعمدة', 'week', columns(brk)], ['خط', 'line', line(brk)]], ['بداية الأسبوع', 'الاستراحات'], brk.map(r => [r.label, r.value])),
    causes: () => figure('wcauses', BLOCKS.causes, 'حسب السبب المسجل هذا الأسبوع', w.breaks.causes.length ? [['دائرة', 'chart', donut(w.breaks.causes, optionsOf('breaks', 'cause'))], ['أشرطة', 'bars', hbars(w.breaks.causes.map(([label, value]) => ({ label, value })))]] : [], ['السبب', 'العدد'], w.breaks.causes),
    delays: () => figure('delays', 'متوسط تأخر النوبات', 'بالدقائق لكل يوم من الأسبوع', [['أعمدة', 'week', columns(delays)], ['خط', 'line', line(delays)]], ['اليوم', 'متوسط التأخر بالدقائق'], w.delays.some(x => x.value != null) ? w.delays.map(x => [lbl(x.date), x.value]) : []),
    lectures: () => h('section', {}, h('h2', {}, `${sections.lectures.label} وأثرها`), w.lectures.length ? stackTable(['المحاضرة', 'ألقاها', 'الأثر', 'الاختبار'], w.lectures.map(l => h('tr', {}, cell('المحاضرة', l.title), cell('ألقاها', l.lecturer), cell('الأثر', RATES[l.impact - 1]), cell('الاختبار', l.before != null && l.after != null ? `من ${l.before}% إلى ${l.after}%` : 'لم يُجر')))) : h('p', { class: 'empty' }, 'لا توجد محاضرات في هذا الأسبوع.'), h('p', { class: 'soft' }, `اقتراحات الأسبوع: ${w.suggestions.count}، اعتُمد أو نُفذ منها ${w.suggestions.done}.`)),
  };
  return [h('div', { class: 'head noprint' }, h('div', {}, h('h1', {}, pages.week.label)), h('div', { class: 'stepper' }, btn('', () => go(addDays(w.start, -7)), { icon: 'prev', title: 'الأسبوع السابق' }), btn('هذا الأسبوع', () => go(today())), btn('', () => go(addDays(w.start, 7)), { icon: 'next', title: 'الأسبوع التالي' })), can.lead && btn('ترتيب التقرير', arrangeWeek, { icon: 'grip' }), btn('طباعة', () => print(), { icon: 'print' })),
  h('section', { class: 'cover' }, h('div', { class: 'who' }, h('img', { src: App.brand.logo || 'icon.svg', alt: '' }), h('div', {}, h('span', {}, App.brand.unit || App.brand.name), h('h2', {}, pages.week.label), h('p', {}, `${longDate(w.start)} إلى ${longDate(w.end)}`))),
    gauge(cur, 'المؤشر العام'), h('dl', {}, [['عن الأسبوع السابق', delta(cur, prev)], ['استراحات جديدة', w.breaks.count], ['أيام تدريب مفقودة', w.breaks.lost], ['أيام معتمدة', `${w.approved} من 7`]].map(([l, v]) => h('div', {}, h('dt', {}, l), h('dd', {}, v))))),
  h('div', { class: 'blocks' }, weekly.order.filter(k => !weekly.hidden.includes(k) && (k !== 'lectures' || sections.lectures)).map(k => B[k]())), signs('معد التقرير', 'هيئة السيطرة')];
}
const optionsOf = (s, f) => App.schema.sections[s].fields.find(x => x.key === f).options;

/* ---------- إحصائيات الاستراحات ---------- */
async function breakPage() {
  const st = STATE.range.bs ||= { from: addDays(today(), -55), to: today() }, b = await api('GET', `breakstats?from=${st.from}&to=${st.to}`), pg = App.schema.pages.breakstats;
  const dt = k => h('input', { type: 'date', value: st[k], onchange: e => { if (e.target.value) { st[k] = e.target.value; e.target.blur(); route(); } } });
  const pct = n => b.total ? Math.round(n / b.total * 100) : 0, hb = (rows, of) => hbars(rows.map(([label, value]) => ({ label, value, tip: `${label}: ${value} من ${of} (${Math.round(value / Math.max(1, of) * 100)}%)` })));
  const unit = (id, title, rows) => figure(id, title, 'ارتفاع وحدة عن غيرها قد يعني حِملًا تدريبيًا مختلفًا', [['أعمدة', 'week', columns(rows.map(p => ({ label: p.name, value: p.count, tip: `${p.name}: ${p.count} استراحة، القوة ${p.size}` })))], ['أشرطة', 'bars', hbars(rows.map(p => ({ label: p.name, value: p.count })))]], ['الوحدة', 'الاستراحات', 'القوة'], rows.map(p => [p.name, p.count, p.size]));
  const tr = b.trend.map(t => ({ label: shortDate(t.date), value: t.value }));
  const lead = b.total ? `سُجلت ${count(b.total, W.brk)} لعدد ${b.students} من الطلاب، وضاع بسببها ${count(b.lost, W.day)} من التدريب. أكثر إصابة: ${b.injuries[0][0]} (${pct(b.injuries[0][1])}%). أكثر سبب مسجل: ${b.causes[0][0]} (${pct(b.causes[0][1])}%). تكررت الاستراحة لدى ${b.repeated} من الطلاب.` : 'لا توجد استراحات في هذه الفترة.';
  return [printHead(), h('div', { class: 'head' }, h('div', {}, h('h1', {}, pg.label), h('p', {}, pg.hint)), h('div', { class: 'filters noprint', style: { margin: 0 } }, h('label', {}, 'من', dt('from')), h('label', {}, 'إلى', dt('to'))),
    h('a', { class: 'btn noprint', href: '#/s/breaks' }, icon('medical'), 'جدول الاستراحات'), btn('طباعة', () => print(), { icon: 'print', cls: 'noprint' })),
  h('div', { class: 'blocks' }, h('section', {}, h('p', { class: 'lead' }, lead)),
    figure('causes', 'السبب المسجل', 'ما كتبه من سجل الاستراحة', b.total ? [['دائرة', 'chart', donut(b.causes, optionsOf('breaks', 'cause'))], ['أشرطة', 'bars', hb(b.causes, b.total)]] : [], ['السبب', 'العدد'], b.causes),
    figure('injuries', 'الإصابات الأكثر تكرارًا', '', [['أشرطة', 'bars', hb(b.injuries, b.total)], b.total && ['دائرة', 'chart', donut(b.injuries, optionsOf('breaks', 'injury'))]].filter(Boolean), ['الإصابة', 'العدد'], b.injuries),
    figure('signs', 'ما سبق الاستراحة في السجلات', `ما رصدته المنصة في الأيام الثلاثة السابقة لكل استراحة. فُحصت ${b.checked} وقد تجتمع أكثر من علامة.`, [['حلقات', 'chart', h('div', { class: 'rings' }, b.signs.map(([k, v]) => h('div', {}, ring(Math.round(v / Math.max(1, b.checked) * 100), k), h('span', {}, k), h('small', {}, `${v} من ${b.checked}`))))], ['أشرطة', 'bars', hb(b.signs, b.checked)]], ['العلامة', 'عدد الاستراحات'], b.checked ? b.signs : [], { foot: null }),
    figure('btrend', 'الاستراحات عبر الأسابيع', 'حسب تاريخ بداية الأسبوع', [['خط', 'line', line(tr)], ['أعمدة', 'week', columns(tr)]], ['بداية الأسبوع', 'العدد'], b.total ? tr.map(t => [t.label, t.value]) : []),
    b.companies.length > 0 && unit('comp', 'الاستراحات حسب السرية', b.companies), unit('plat', 'الاستراحات حسب الفصيل', b.platoons),
    h('section', { class: 'wide' }, h('h2', {}, 'طلاب تكررت استراحاتهم'), b.top.length ? stackTable(['الطالب', 'الاستراحات', 'مجموع الأيام', 'أكثر إصابة', 'السبب الغالب'], b.top.map(t => h('tr', {}, cell('الطالب', h('a', { class: 'link', href: '#/student/' + t.student_id }, `${t.number} ${t.name}`)), cell('الاستراحات', t.count), cell('مجموع الأيام', t.days), cell('أكثر إصابة', t.same > 1 ? chip('bad', t.same === 2 ? `${t.injury} مرتين` : `${t.injury} ${t.same} مرات`) : t.injury), cell('السبب الغالب', t.cause)))) : h('p', { class: 'empty' }, 'لا يوجد تكرار في هذه الفترة.')))];
}

/* ---------- التنبيهات: قسم لكل موضوع ---------- */
const LEVEL = { critical: ['bad', 'عاجل'], serious: ['warn', 'مهم'], warning: ['', 'للمتابعة'] };
async function alertsPage() {
  const all = await api('GET', 'alerts'), secs = App.schema.sections, pg = App.schema.pages, canAck = App.schema.can.act, open = all.filter(a => !a.ack);
  const topics = [...Object.values(secs).map(s => [s.key, s.label, s.icon]), secs.breaks && ['returns', pg.returns.label, 'steps']].filter(Boolean);
  if (STATE.topic && !topics.some(t => t[0] === STATE.topic)) STATE.topic = '';
  const item = a => h('div', { class: 'alert' }, chip(...LEVEL[a.level]), h('div', {}, h('h3', {}, a.title), h('p', {}, a.body), h('p', { class: 'soft' }, a.ack ? `الإجراء: ${a.ack.note} (${a.ack.by}، ${stamp(a.ack.at)})` : `${shortDate(a.date)}، موجه إلى ${a.to}`)),
    !a.ack && (a.section === 'returns' ? h('a', { class: 'btn small', href: '#/returns' }, 'فتح الخطة') : canAck && btn('تسجيل الإجراء', () => ask(a.title, 'ما الإجراء المتخذ؟', 'حفظ الإجراء', true, async note => { await api('POST', 'alerts/ack', { key: a.key, note }); toast('سُجل الإجراء'); refresh(); }), { cls: 'small' })));
  const box = h('div'), n = k => open.filter(a => a.section === k).length;
  const draw = () => {
    [...bar.children].forEach(b => b.setAttribute('aria-pressed', b.dataset.k === (STATE.topic || '')));
    const list = topics.filter(t => !STATE.topic || t[0] === STATE.topic).filter(t => STATE.topic || n(t[0])), done = all.filter(a => a.ack && (!STATE.topic || a.section === STATE.topic));
    box.replaceChildren(...(list.length ? list.map(([k, l, ic]) => h('section', {}, h('h2', { class: 'ti' }, icon(ic), l, h('span', { class: 'cnt' }, n(k))), n(k) ? open.filter(a => a.section === k).map(item) : h('p', { class: 'empty' }, 'لا توجد تنبيهات مفتوحة في هذا القسم.'))) : [h('section', {}, h('p', { class: 'empty' }, 'لا توجد تنبيهات مفتوحة.'))]), done.length ? h('details', { class: 'done-box' }, h('summary', {}, `اتُخذ فيها إجراء: ${done.length}`), done.map(item)) : '');
  };
  const bar = h('div', { class: 'topics' }, [['', 'الكل', 'alert'], ...topics].map(([k, l, ic]) => h('button', { type: 'button', 'data-k': k, onclick: () => { STATE.topic = k; draw(); } }, icon(ic), h('span', {}, l), (k ? n(k) : open.length) > 0 && h('b', {}, k ? n(k) : open.length))));
  draw();
  return [h('div', { class: 'head' }, h('div', {}, h('h1', {}, pg.alerts.label), h('p', {}, pg.alerts.hint))), bar, box];
}
