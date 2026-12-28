'use strict';
/* ---------- التقرير اليومي ---------- */
const lateBy = d => d.planned && d.actual ? ((x => x > 720 ? x - 1440 : x < -720 ? x + 1440 : x)(mins(d.actual) - mins(d.planned))) : null;
const lateText = n => n == null ? 'مسجلة' : n > 0 ? `تأخر ${count(n, W.min)}` : n < 0 ? `مبكر ${count(-n, W.min)}` : 'في الوقت';
/* حالة النوبة: [لون الشارة، النص، شكل النقطة] */
const shiftState = r => {
  if (!r) return ['', 'لم تُسجل', 'wait'];
  const n = lateBy(r.data), part = r.data.done === 'نُفذت جزئيًا';
  if (r.data.done === 'لم تُنفذ') return ['bad', 'لم تُنفذ', 'late'];
  return [n > App.brand.late || part ? 'warn' : 'good', part ? `نُفذت جزئيًا${n > App.brand.late ? `، ${lateText(n)}` : ''}` : lateText(n), n > App.brand.late ? 'late' : 'ok'];
};
const avgRate = (rs, k) => { const x = rs.map(r => r.data[k]).filter(Boolean); return x.length ? RATES[Math.round(x.reduce((a, b) => a + b) / x.length) - 1] : null; };
function describe(key, rs) {
  const list = k => [...new Set(rs.map(r => r.data[k]).filter(Boolean))].join('، '), n = (k, v) => rs.filter(r => r.data[k] === v).length;
  const join = a => a.filter(Boolean).join('. ') + '.';
  switch (key) {
    case 'shifts': { const late = rs.filter(r => lateBy(r.data) > App.brand.late), un = rs.filter(r => r.data.done === 'لم تُنفذ'); return join([`سُجلت ${count(rs.length, W.shift)}`, un.length && `لم تُنفذ: ${un.map(r => r.data.type).join('، ')}`, late.length ? `تأخرت: ${late.map(r => `${r.data.type} (${count(lateBy(r.data), W.min)})`).join('، ')}` : `لا تأخير يتجاوز ${count(App.brand.late, W.min)}`, avgRate(rs, 'discipline') && `الانضباط ${avgRate(rs, 'discipline')}`, avgRate(rs, 'adaptation') && `التأقلم ${avgRate(rs, 'adaptation')}`]); }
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
    ...d.records.filter(r => r.section === 'shifts' && !d.schedule.some(s => s[0] === r.data.type)).map(r => ({ name: r.data.type, t: r.data.planned || r.data.actual, r }))].filter(i => i.t).sort((a, b) => a.t.localeCompare(b.t));
  const lo = Math.min(...items.map(i => mins(i.t))), hi = Math.max(...items.map(i => mins(i.t)));
  /* مسافة دنيا بين كل نوبتين حتى لا تتداخل أسماء النوبات المتقاربة، والباقي حسب الوقت */
  const least = Math.min(.075, 1 / Math.max(1, items.length - 1)), part = m => (m - lo) / Math.max(1, hi - lo), place = (m, before) => ((1 - least * (items.length - 1)) * part(m) + least * before) * 100 + '%';
  const nowAt = m => { const i = items.findLastIndex(x => mins(x.t) <= m), a = mins(items[i].t), b = items[i + 1] ? mins(items[i + 1].t) : a; return place(m, i + (b > a ? (m - a) / (b - a) : 0)); };
  const now = mins(nowTime());
  return h('section', { class: 'strip', 'aria-label': 'نوبات اليوم على خط الزمن' }, h('div', { class: 'key' }, [['ok', 'في الوقت'], ['late', `متأخرة أكثر من ${count(App.brand.late, W.min)} أو لم تُنفذ`], ['wait', 'لم تُسجل']].map(([c, l]) => h('span', {}, h('i', { class: c }), l)), d.date === today() && h('span', {}, `الساعة الآن ${nowTime()}`)),
    h('div', { class: 'rail' }, d.date === today() && now >= lo && now <= hi && h('span', { class: 'now', style: { right: nowAt(now) } }), items.map((it, i) => {
      const s = shiftState(it.r), at = it.r?.data.actual;
      return h('div', { class: 'nob' + (i % 2 ? ' up' : ''), style: { right: place(mins(it.t), i) } }, tip(h('span', { class: 'dot ' + s[2] }), `${it.name}، المقرر ${it.t}${at ? `، البداية ${at}` : ''}${it.r?.data.ended ? `، الانتهاء ${it.r.data.ended}، المتوسط ${midTime(it.r.data)}` : ''}، ${s[1]}`), h('div', { class: 'tx' }, h('b', {}, at || it.t), it.name));
    })));
}

/* نوبات الجدول ثم ما سُجل خارجه */
/* كل نوبات اليوم: الجدول وما أُضيف خارجه، مرتبة بالوقت */
const dayItems = d => [...d.schedule.map(([name, planned]) => ({ name, planned, r: d.records.find(r => r.section === 'shifts' && r.data.type === name) })), ...d.records.filter(r => r.section === 'shifts').filter(r => !d.schedule.some(s => s[0] === r.data.type)).map(r => ({ name: r.data.type, planned: r.data.planned || '', r }))].sort(byTime);
/* قوة الدفعة: مجموع ما كُتب للسرايا، وإن لم يُكتب شيء فعدد الطلاب المسجلين */
const sumOf = counts => { const v = Object.values(counts || {}).filter(n => n != null); return v.length ? v.reduce((a, b) => a + b, 0) : null; };
const force = d => sumOf(d.companies?.counts) ?? d.strength;
/* خانة لكل سرية بلونها. ما يُكتب يسري من يومه حتى يُكتب غيره */
function forceBox(d, rest) {
  const C = d.companies, open = C && App.schema.can.strength && !d.approval && d.date <= today(), drafts = STATE.drafts ||= {}, key = d.date + '|force', top = h('div', { class: 'force' });
  const draw = n => top.replaceChildren(...[['قوة الدفعة', n], ['في استراحة', rest], ['تدريب جزئي', d.partial], ['جاهز', Math.max(0, n - rest - d.partial)]].map(([l, v]) => h('div', {}, h('b', {}, v), h('span', {}, l))));
  draw(force(d));
  if (!C) return top;
  const tile = (k, label, x) => h(open ? 'label' : 'div', { class: 'co ' + k }, h('span', {}, label), x);
  if (!open) return [top, h('div', { class: 'cos' }, C.list.map(([k, label]) => tile(k, label, h('b', {}, C.counts[k] ?? 'لم تُكتب'))))];
  const was = drafts[key]?.was || C.counts, text = v => v == null ? '' : String(v);
  const boxes = C.list.map(([k, label]) => [k, label, h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', maxlength: 4, placeholder: 'العدد', 'aria-label': `قوة سرية ${label}`, value: drafts[key]?.now[k] ?? text(was[k]) })]);
  const read = ([k, label, i]) => { const t = latin(i.value).trim(); if (t && !/^\d{1,4}$/.test(t)) { i.focus(); throw new Error(`اكتب قوة سرية ${label} رقمًا، مثل 120`); } return [k, t ? +t : null]; };
  const save = btn('حفظ القوة', null, { type: 'submit', cls: 'main' });
  const f = h('form', { class: 'co-form', onsubmit: e => { e.preventDefault(); act(e, async () => {
    await api('PUT', 'strength', { date: d.date, counts: Object.fromEntries(boxes.map(read)), was });
    delete drafts[key]; delete f.dataset.dirty; document.activeElement?.blur(); toast('حُفظت قوة السرايا'); refresh();
  }); } }, h('div', { class: 'cos' }, boxes.map(([k, label, i]) => tile(k, label, i))), h('footer', {}, h('small', {}, 'تبقى الأرقام كما هي في الأيام التالية حتى تغيّرها.'), save));
  /* المسودة تبقى حين تُحدث الصفحة بعد تسجيل نوبة */
  const keep = () => {
    const now = Object.fromEntries(boxes.map(([k, , i]) => [k, i.value])), changed = boxes.some(([k, , i]) => latin(i.value).trim() !== text(was[k]));
    if (changed) { drafts[key] = { now, was }; f.dataset.dirty = '1'; } else { delete drafts[key]; delete f.dataset.dirty; }
    save.hidden = !changed;
    draw(sumOf(Object.fromEntries(boxes.map(([k, , i]) => [k, /^\d+$/.test(latin(i.value).trim()) ? +latin(i.value) : null]))) ?? d.strength);
  };
  f.addEventListener('input', keep); keep();
  return [top, f];
}
async function dayPage() {
  const d = await api('GET', 'day?date=' + STATE.day), { sections, can, pages } = App.schema, S = sections.shifts;
  const go = n => { STATE.day = n; route(); }, open = !d.approval && d.date <= today();
  const noted = S && S.fields.some(f => f.key === 'notes' && !f.locked), drafts = STATE.drafts ||= {}, ends = S && S.fields.some(f => f.key === 'ended' && !f.locked);
  /* سطر تحت النوبة لما حصل فيها */
  const under = (...x) => h('tr', { class: 'nt' }, h('td', { colspan: 4 }, x));
  const noteOf = (r, name) => {
    const t = r.data.notes, edit = open && S.can_edit && noted;
    return (t || edit) && under(t && h('p', {}, h('b', {}, 'ملاحظة: '), t), edit && h('button', { type: 'button', class: 'link noprint', onclick: () => ask(`ملاحظة ${name}`, 'ما حصل أثناء النوبة', 'حفظ الملاحظة', false, async v => { await api('PUT', 'records/' + r.id, { date: r.date, version: r.version, data: { ...r.data, notes: v } }); toast(`حُفظت ملاحظة ${name}`); refresh(); }, t || '') }, t ? 'تعديل الملاحظة' : 'إضافة ملاحظة'));
  };
  /* وقت الانتهاء يُسجل بعد البداية: الوقت الحالي أو ما يكتبه المستخدم */
  const finish = (r, name) => {
    const t = timePicker('', d.date === today() ? nowTime() : '', { label: `وقت انتهاء ${name}`, required: true }), v = () => t.querySelector('input').value;
    const w = dialog(`انتهاء ${name}`, h('form', { onsubmit: e => { e.preventDefault(); act(e, async () => { await api('PUT', 'records/' + r.id, { date: r.date, version: r.version, data: { ...r.data, ended: v() } }); w.close(); toast(`سُجل انتهاء ${name}`); refresh(); }); } },
      h('p', { class: 'soft gap' }, `بدأت الساعة ${r.data.actual}.`), h('div', { class: 'field' }, h('span', {}, 'وقت الانتهاء'), t), h('footer', {}, btn('حفظ', null, { type: 'submit', cls: 'main' }))));
  };
  const times = (r, name) => [h('b', {}, r.data.actual), r.data.ended ? h('small', {}, `حتى ${r.data.ended}، المتوسط ${midTime(r.data)}`) : r.data.actual && open && ends && S.can_edit && h('button', { type: 'button', class: 'link noprint', onclick: () => finish(r, name) }, 'تسجيل الانتهاء')];
  /* fresh: سطر فارغ يكتب المستخدم اسم نوبته */
  const row = ([name, planned], fresh) => {
    const r = !fresh && d.records.find(x => x.section === 'shifts' && x.data.type === name), s = shiftState(r);
    const head = h('td', { class: 'nm' }, h('i', { class: 'dot ' + s[2] }), h('span', {}, h('b', {}, name), h('small', {}, planned && `المقرر ${planned}`)));
    if (r) return [h('tr', {}, head, h('td', { class: 'tm' }, times(r, name)), h('td', { class: 'st' }, chip(s[0], s[1])), h('td', { class: 'go noprint' }, btn(!open || !S.can_edit ? 'عرض' : r.data.discipline || r.data.done === 'لم تُنفذ' ? 'تعديل' : 'إكمال التقييم', () => openRecord(S, r, {}, !!d.approval), { cls: 'small' }))), noteOf(r, name)];
    if (!open || !S.can_add) return h('tr', {}, head, h('td', { class: 'tm' }), h('td', { class: 'st' }, chip('', 'لم تُسجل')), h('td', { class: 'go' }));
    const key = `${d.date}|${name}`, old = drafts[key] || {}, t = timePicker('', old.time, { label: `وقت بداية ${name}`, planned }), t2 = ends && timePicker('', old.end, { label: `وقت انتهاء ${name}` }), till = () => t2 ? t2.querySelector('input') : { value: '', checkValidity: () => true }, nm = fresh && h('input', { type: 'text', maxlength: 60, 'aria-label': 'اسم النوبة الإضافية', placeholder: 'اسم النوبة', value: old.name || '' }), called = () => nm ? nm.value.trim() : name, v = () => t.querySelector('input');
    const n = noted && h('textarea', { rows: 1, maxlength: 500, 'aria-label': `ملاحظة ${name}`, placeholder: 'ملاحظة: ما حصل أثناء النوبة (اختياري)', value: old.note || '' });
    /* المسودة تبقى حين تُحدث الصفحة بعد تسجيل نوبة أخرى */
    const keep = () => { const x = { time: v().value, end: till().value, note: n ? n.value : '', name: nm ? nm.value : '' }, any = x.time || x.end || x.note || x.name; if (any) { drafts[key] = x; t.dataset.dirty = '1'; } else { delete drafts[key]; delete t.dataset.dirty; } };
    t.addEventListener('input', keep); [t2, n, nm].forEach(x => x && x.addEventListener('input', keep)); keep();
    return [h('tr', {}, nm ? h('td', { class: 'nm' }, nm) : head, h('td', { class: 'tm' }, t2 ? [h('div', { class: 'tm2' }, h('small', {}, 'البداية'), t), h('div', { class: 'tm2' }, h('small', {}, 'الانتهاء'), t2)] : t), h('td', { class: 'st' }, chip('', 'لم تُسجل')), h('td', { class: 'go noprint' },
      btn('تسجيل', e => act(e, async () => { if (!called()) { nm.focus(); throw new Error('اكتب اسم النوبة أولًا'); } if (!v().value && !till().value && d.date === today()) v().value = nowTime(); if (!v().value || !v().checkValidity()) { v().focus(); throw new Error(`اكتب وقت بداية «${called()}» مثل 07:30`); } if (!till().checkValidity()) { till().focus(); throw new Error(`اكتب وقت انتهاء «${called()}» مثل 07:30`); } await api('POST', 'records/shifts', { date: d.date, data: { type: called(), ...(planned ? { planned } : {}), actual: v().value, ...(till().value ? { ended: till().value } : {}), ...(n && n.value.trim() ? { notes: n.value.trim() } : {}) } }); delete drafts[key]; toast(`سُجلت نوبة ${called()}`); delete t.dataset.dirty; refresh(); }), { cls: 'small main', title: d.date === today() ? `تسجيل ${name}، وإن تُرك الوقت فارغًا يُسجل الوقت الحالي` : `تسجيل ${name}` }))), n && under(n)];
  };
  const rest = new Set(d.on_break.map(b => b.number || b.name)).size;
  return [dayPaper(d, dayItems(d), pages.day.label), h('div', { class: 'noprint' }, h('div', { class: 'head' }, h('div', {}, h('h1', {}, pages.day.label), h('p', {}, longDate(d.date))),
    h('div', { class: 'stepper noprint' }, btn('', () => go(addDays(d.date, -1)), { icon: 'prev', title: 'اليوم السابق' }), h('input', { type: 'date', 'aria-label': 'التاريخ', value: d.date, onchange: e => { if (e.target.value) { e.target.blur(); go(e.target.value); } } }), btn('', () => go(addDays(d.date, 1)), { icon: 'next', title: 'اليوم التالي' }), d.date !== today() && btn('اليوم', () => go(today()))),
    can.print && reportButtons('d' + d.date),
    can.approve && (d.approval ? btn('إلغاء الاعتماد', () => ask('إلغاء اعتماد الإيجاز', 'سبب الإلغاء (يُحفظ في سجل التدقيق)', 'إلغاء الاعتماد', true, async note => { await api('POST', 'unapprove', { date: d.date, note }); toast('أُلغي الاعتماد'); refresh(); }), { cls: 'noprint' })
      : d.date <= today() && btn('اعتماد الإيجاز', () => ask('اعتماد إيجاز اليوم', `بعد الاعتماد تُقفل سجلات اليوم ولا تُعدل.${d.missing.length ? ` أقسام لم تُسجل: ${d.missing.map(k => App.schema.labels[k]).join('، ')}.` : ''} ملاحظة (اختياري)`, 'اعتماد الإيجاز', false, async note => { await api('POST', 'approve', { date: d.date, note }); toast('اعتُمد الإيجاز'); refresh(); }), { icon: 'lock', cls: 'main noprint' }))),
  d.approval && h('div', { class: 'seal' }, icon('lock'), h('span', {}, `اعتمده ${d.approval.by}، ${stamp(d.approval.at)}. السجلات مقفلة.${d.approval.note ? ' ' + d.approval.note : ''}`)),
  dayStrip(d),
  h('div', { class: 'two' }, h('section', {}, h('div', { class: 'sec-h' }, h('h2', {}, 'نوبات اليوم'), can.schedule && h('a', { class: 'link noprint', href: '#/schedule' }, 'تحرير النوبات')), h('table', { class: 'nobat' }, h('tbody', {}, dayItems(d).map(x => row([x.name, x.planned])))),
      open && S?.can_add && [h('div', { class: 'sec-h more' }, h('h2', {}, 'إضافة نوبة')), h('p', { class: 'soft noprint' }, 'اكتب اسم النوبة ووقتها ثم «تسجيل»، وتأخذ مكانها حسب وقتها بين نوبات اليوم، ويظهر لك سطر فارغ للنوبة التالية.'),
        h('table', { class: 'nobat' }, h('tbody', {}, row(['نوبة إضافية', ''], true)))]),
    h('section', {}, h('h2', {}, 'قوة الدفعة'), forceBox(d, rest), force(d) || d.on_break.length ? [d.on_break.length ? stackTable(['الطالب', 'الحالة', 'حتى'], d.on_break.map(b => h('tr', {}, cell('الطالب', whoIs(b)), cell('الحالة', b.injury), cell('حتى', shortDate(b.until))))) : h('p', { class: 'soft' }, 'لا يوجد طلاب في استراحة.')]
      : null)),
  h('section', {}, h('h2', {}, 'ملخص الأقسام'), Object.values(sections).map(s => {
    const rs = d.records.filter(r => r.section === s.key), ix = d.indexes.filter(i => i.key === s.key || (s.key === 'sports' && i.key === 'march')).map(i => i.value).filter(v => v != null);
    const v = ix.length ? Math.round(ix.reduce((a, b) => a + b) / ix.length) : null, g = grade(v), opt = ['breaks', 'suggestions'].includes(s.key);
    return h('div', { class: 'sum' }, h('span', { class: 'nm' }, icon(s.icon), s.label), h('span', { class: 'gr' }, v != null ? chip(g[0], `${v} ${g[1]}`) : opt || rs.length ? '' : chip('', 'لم يُسجل')), h('span', { class: 'tx' }, rs.length ? describe(s.key, rs) : h('span', { class: 'soft' }, opt ? 'لا جديد اليوم.' : 'لا توجد سجلات لهذا اليوم.')),
      s.can_add && s.key !== 'shifts' && !(d.approval && s.key !== 'suggestions') ? btn('إضافة', () => openRecord(s, null, { _date: d.date }), { icon: 'plus', cls: 'small noprint', title: `إضافة ${s.one}` }) : h('span'));
  }),
  /* أقسام لا يفتح هذا الدور سجلاتها: يظهر مستواها فقط */
  d.indexes.filter(i => !sections[i.key === 'march' ? 'sports' : i.key]).map(i => { const g = grade(i.value); return h('div', { class: 'sum' }, h('span', { class: 'nm' }, i.label), h('span', { class: 'gr' }, i.value != null ? chip(g[0], `${i.value} ${g[1]}`) : chip('', 'لم يُسجل')), h('span', { class: 'tx soft' }, 'المستوى فقط، والسجلات لدى القسم المختص.')); })))];
}
const printHead = () => h('div', { class: 'ph' }, printLogo(), h('div', {}, App.brand.unit && h('b', {}, App.brand.unit), h('span', {}, App.brand.name)));

/* ---------- تقرير النوبات اليومي: كل نوبات اليوم، ومكوناتها، وهل نُفذت في وقتها ---------- */
async function dailyPage() {
  const d = await api('GET', 'day?date=' + STATE.day), S = App.schema.sections.shifts, pg = App.schema.pages.daily;
  const canEdit = S?.can_write && !d.approval && d.date <= today(), editing = canEdit && STATE.dailyEdit === d.date;
  const go = n => { STATE.day = n; STATE.dailyEdit = ''; route(); }, shifts = d.records.filter(r => r.section === 'shifts');
  const items = dayItems(d);
  const late = shifts.filter(r => r.data.done !== 'لم تُنفذ' && lateBy(r.data) > App.brand.late).length, un = shifts.filter(r => r.data.done === 'لم تُنفذ').length, part = shifts.filter(r => r.data.done === 'نُفذت جزئيًا' && !(lateBy(r.data) > App.brand.late)).length;
  const head = h('div', { class: 'head noprint' }, h('div', {}, h('h1', {}, pg.label), h('p', {}, longDate(d.date))),
    !editing && h('div', { class: 'stepper noprint' }, btn('', () => go(addDays(d.date, -1)), { icon: 'prev', title: 'اليوم السابق' }), h('input', { type: 'date', 'aria-label': 'التاريخ', value: d.date, onchange: e => { if (e.target.value) { e.target.blur(); go(e.target.value); } } }), btn('', () => go(addDays(d.date, 1)), { icon: 'next', title: 'اليوم التالي' }), d.date !== today() && btn('اليوم', () => go(today()))),
    !editing && App.schema.can.print && reportButtons('d' + d.date),
    canEdit && !editing && btn('تعديل التقرير', () => { STATE.dailyEdit = d.date; route(); }, { icon: 'log', cls: 'main noprint' }));
  if (editing) return [head, dailyForm(d, S, items)];
  return [dayPaper(d, items), head, d.approval && h('div', { class: 'seal noprint' }, icon('lock'), h('span', {}, `اعتمده ${d.approval.by}، ${stamp(d.approval.at)}. السجلات مقفلة.`)),
    h('section', { class: 'noprint' }, h('div', { class: 'force' }, [['نوبات اليوم', items.length], ['نُفذت في الوقت', shifts.length - late - un - part], ['متأخرة', late], part && ['نُفذت جزئيًا', part], ['لم تُنفذ', un], ['لم تُسجل', items.length - shifts.length]].filter(Boolean).map(([l, v]) => h('div', {}, h('b', {}, v), h('span', {}, l)))),
      stackTable(['النوبة', 'المقرر', 'البداية', 'الانتهاء', 'متوسط التنفيذ', 'هل نُفذت في وقتها؟', 'مكونات النوبة', 'ملاحظات'], items.map(({ name, planned, r }) => { const s = shiftState(r); return h('tr', {}, cell('النوبة', h('b', {}, name)), cell('المقرر', r?.data.planned || planned), cell('البداية', r?.data.actual || ''), cell('الانتهاء', r?.data.ended || ''), cell('متوسط التنفيذ', midTime(r?.data) && h('b', {}, midTime(r.data))), cell('هل نُفذت في وقتها؟', chip(s[0], s[1])), cell('مكونات النوبة', r?.data.contents || '', 'wrap'), cell('ملاحظات', r?.data.notes || '', 'wrap')); }), 'daily'))];
}
function dailyForm(d, S, items) {
  const box = h('div', { class: 'dr' }), rows = [], done = S.fields.find(f => f.key === 'done').options;
  const add = ({ name, planned, r }) => {
    const x = r?.data || {}, label = name || 'النوبة الجديدة';
    const el = { type: name ? null : h('input', { type: 'text', maxlength: 60, 'aria-label': 'اسم النوبة', placeholder: 'اسم النوبة' }), planned: timePicker('', x.planned || planned, { label: `الوقت المقرر: ${label}` }), actual: timePicker('', x.actual, { label: `وقت البداية: ${label}`, planned }), ended: timePicker('', x.ended, { label: `وقت الانتهاء: ${label}` }),
      done: h('select', {}, h('option', { value: '' }, 'حسب الوقت'), done.map(o => h('option', { value: o, selected: o === x.done }, o))), contents: h('textarea', { rows: 2, maxlength: 5000, value: x.contents || '' }), notes: h('textarea', { rows: 2, maxlength: 5000, value: x.notes || '' }) };
    const of = k => el[k].matches('.tp') ? el[k].querySelector('input') : el[k], values = () => Object.fromEntries(Object.keys(el).filter(k => el[k]).map(k => [k, of(k).value.trim()]));
    /* خانة ليست من صلاحيته تُعرض ولا تُكتب */
    const may = r ? S.can_edit : S.can_add, shut = k => !may || S.fields.find(f => f.key === k).locked;
    Object.keys(el).filter(k => el[k] && shut(k)).forEach(k => { of(k).disabled = true; el[k].querySelector?.('.tp-btn')?.setAttribute('disabled', ''); });
    const st = h('span'), row = { name, r, el, of, values, was: null };
    const sync = () => {
      const v = values(), no = v.done === 'لم تُنفذ';
      for (const k of ['actual', 'ended']) { if (no && !shut(k)) of(k).value = ''; of(k).disabled = el[k].querySelector('.tp-btn').disabled = no || shut(k); }
      st.replaceChildren(chip(...shiftState(v.actual || no ? { data: v } : null).slice(0, 2)));
    };
    const f = (l, c, cls = '') => h('label', { class: 'field ' + cls }, h('span', {}, l), c), t = (l, c) => h('div', { class: 'field' }, h('span', {}, l), c);
    row.box = h('fieldset', { class: 'dr-row' }, h('div', { class: 'dr-h' }, el.type || h('h3', {}, name), st), t('الوقت المقرر', el.planned), t('وقت البداية', el.actual), t('وقت الانتهاء', el.ended), f('التنفيذ', el.done), f('مكونات النوبة', el.contents, 'dr-w'), f('ملاحظات', el.notes, 'dr-w'));
    row.box.addEventListener('input', () => { box.dataset.dirty = '1'; sync(); }); row.box.addEventListener('change', sync);
    /* النوبة تنتقل إلى مكانها حسب وقتها بعد الخروج من خاناتها */
    row.box.addEventListener('focusout', e => { if (!e.relatedTarget || !row.box.contains(e.relatedTarget)) setTimeout(() => settle(box, row.box, b => { const v = rows.find(x => x.box === b).values(); return v.planned || v.actual; })); });
    sync(); row.was = JSON.stringify(values()); rows.push(row); box.append(row.box);
    return row;
  };
  items.forEach(add);
  const save = async () => {
    const list = rows.filter(x => JSON.stringify(x.values()) !== x.was);
    for (const x of list) {
      const v = x.values(), type = x.name || v.type, stop = (k, m) => { x.box.scrollIntoView({ block: 'center' }); x.of(k).focus(); throw new Error(m); };
      if (!type) stop('type', 'اكتب اسم النوبة الجديدة');
      for (const k of ['planned', 'actual', 'ended']) if (!x.of(k).checkValidity()) stop(k, `اكتب وقت «${type}» مثل 07:30`);
      if (!v.actual && v.done !== 'لم تُنفذ') stop('actual', `اكتب وقت بداية نوبة «${type}»، أو اختر أنها لم تُنفذ`);
    }
    for (const x of list) {
      const v = x.values(), data = { ...x.r?.data, ...v, type: x.name || v.type };
      const out = x.r ? await api('PUT', 'records/' + x.r.id, { date: d.date, data, version: x.r.version }) : await api('POST', 'records/shifts', { date: d.date, data });
      x.r = { ...x.r, id: out.id, version: out.version, data }; x.was = JSON.stringify(v);
    }
    toast(list.length ? 'حُفظ التقرير' : 'لا توجد تغييرات'); leave();
  };
  const leave = () => { delete box.dataset.dirty; STATE.dailyEdit = ''; refresh(); };
  /* المكونات تتكرر غالبًا كل يوم، فتُنقل من آخر يوم سُجلت فيه إلى الخانات الفارغة */
  const copy = async () => {
    const old = await api('GET', `records/shifts?from=${addDays(d.date, -14)}&to=${addDays(d.date, -1)}`); let n = 0;
    for (const x of rows) { const v = x.values(), o = old.find(r => r.data.type === x.name && r.data.contents); if (o && !x.el.contents.disabled && !v.contents && (v.actual || v.done)) { x.el.contents.value = o.data.contents; n++; } }
    if (n) box.dataset.dirty = '1';
    toast(n ? `نُقلت مكونات ${count(n, W.shift)}. راجعها ثم احفظ` : 'لا توجد خانات فارغة لنوبات مسجلة');
  };
  return h('section', {}, h('div', { class: 'sec-h' }, h('p', { class: 'soft' }, 'عدّل ما تريد ثم احفظ مرة واحدة. النوبة التي لم يحن وقتها اتركها كما هي.'), btn('نقل المكونات من آخر يوم', e => act(e, copy), { icon: 'repeat', cls: 'small' })), box,
    h('div', { class: 'acts dr-f' }, btn('حفظ التقرير', e => act(e, save), { icon: 'check', cls: 'main' }), S.can_add && btn('إضافة نوبة لهذا اليوم', () => { const x = add({ name: '', planned: '' }); box.dataset.dirty = '1'; x.el.type.focus(); }, { icon: 'plus' }), btn('إلغاء', () => { if (!box.dataset.dirty || confirm('لم تحفظ التغييرات. هل تريد الخروج؟')) leave(); }, { cls: 'ghost' })));
}

/* ---------- التقرير الأسبوعي ---------- */
const LEVELS = '85 فأكثر ممتاز، 70 فأكثر جيد، 50 فأكثر يحتاج متابعة، وأقل من ذلك ضعيف.';
const BASIS = 'المؤشر العام متوسط مستويات الجوانب المسجلة هذا الأسبوع، ولكل جانب الوزن نفسه. الجانب الذي لا سجلات له لا يدخل في الحساب.';
const minus = n => n ? h('span', { class: 'minus' }, `خصم ${n}`) : h('span', { class: 'soft' }, 'لا خصم');
/* سبب مستوى جانب واحد: مم يتكون، وأي السجلات خفّضته */
function whySide(r, w) {
  const g = grade(r.value), sec = App.schema.sections[r.section];
  const open = x => btn('فتح السجل', e => act(e, async () => { const rec = await api('GET', 'record/' + x.id); d.close(); openRecord(sec, rec, {}, w.locked.includes(rec.date)); }), { cls: 'small' });
  const item = x => h('li', {}, h('div', {}, h('b', {}, `${dayName(x.date)}، ${x.name}`), h('span', {}, x.reasons.join('، '))), minus(x.lost), sec && open(x));
  const d = dialog(r.label, h('div', { class: 'body whys' }, h('div', { class: 'riskbox' }, ring(r.value, r.label), h('div', {}, chip(g[0], g[1]), h('p', {}, r.value == null ? 'لا توجد سجلات لهذا الجانب في هذا الأسبوع.' : `المستوى ${r.value} من 100، محسوب من سجلات هذا الأسبوع.`))),
    r.parts.length > 0 && [h('h3', {}, 'على ماذا بُني المستوى'), h('p', { class: 'soft' }, r.parts.length > 1 ? 'المستوى متوسط العناصر التالية، ولكل عنصر الوزن نفسه.' : 'المستوى مبني على عنصر واحد.'),
      h('ul', {}, r.parts.map(p => h('li', {}, h('div', {}, h('b', {}, `${p.label}: ${p.value} من 100`), h('span', { class: 'soft' }, p.basis)), minus(p.lost)))),
      h('h3', {}, 'ما الذي خفّض المستوى'), !r.why ? h('p', { class: 'soft' }, 'تفاصيل السجلات متاحة للقسم المختص.') : r.why.length ? [h('p', { class: 'soft' }, 'الأكثر تأثيرًا أولًا. الخصم بالنقاط من مستوى هذا الجانب.'), h('ul', {}, r.why.slice(0, 8).map(item)), r.why.length > 8 && h('details', {}, h('summary', {}, `بقية الأسباب (${r.why.length - 8})`), h('ul', {}, r.why.slice(8).map(item)))] : h('p', {}, 'لا شيء. كل السجلات بدرجة كاملة.')]), { wide: true });
}
function whyOverall(w) {
  const on = w.rows.filter(r => r.value != null), off = w.rows.filter(r => r.value == null), v = w.overall.at(-1), g = grade(v);
  dialog('المؤشر العام', h('div', { class: 'body whys' }, h('div', { class: 'riskbox' }, ring(v, 'المؤشر العام'), h('div', {}, chip(g[0], g[1]), h('p', {}, BASIS))),
    on.length > 0 && [h('p', {}, `الحساب: (${on.map(r => r.value).join(' + ')}) ÷ ${on.length} = ${v}`), h('h3', {}, 'ما الذي خفّض المؤشر'), h('ul', {}, [...on].sort((a, b) => a.value - b.value).map(r => h('li', {}, h('div', {}, h('b', {}, `${r.label}: ${r.value} من 100`), h('span', { class: 'soft' }, r.parts.map(p => `${p.label} ${p.value}`).join('، '))), minus(Math.round((100 - r.value) / on.length * 10) / 10), btn('السبب', () => whySide(r, w), { cls: 'small' }))))],
    off.length > 0 && h('p', { class: 'soft' }, `لم تدخل في الحساب لعدم وجود سجلات: ${off.map(r => r.label).join('، ')}.`), h('p', { class: 'soft' }, LEVELS)), { wide: true });
}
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
const BLOCKS = { summary: 'الخلاصة', levels: 'مستوى كل جانب', matrix: 'خريطة الأسبوع', trend: 'مسار الأسابيع', breaks: 'الاستراحات', causes: 'أسباب الاستراحات', lectures: 'المحاضرات والاقتراحات' };
function arrangeWeek() {
  const w = App.schema.weekly, box = sortable(h('div'));
  w.order.forEach(k => box.append(h('div', { class: 'opt', 'data-item': k }, mover(BLOCKS[k]), h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !w.hidden.includes(k) }), BLOCKS[k]))));
  const d = dialog('ترتيب التقرير الأسبوعي', h('form', { onsubmit: e => { e.preventDefault(); act(e, async () => { const it = [...box.children]; await api('PUT', 'weekly', { order: it.map(x => x.dataset.item), hidden: it.filter(x => !x.querySelector('input').checked).map(x => x.dataset.item) }); App.schema = await api('GET', 'schema'); d.close(); toast('حُفظ ترتيب التقرير'); refresh(); }); } },
    h('p', { class: 'soft gap' }, 'اسحب الأجزاء لترتيبها، وألغِ تحديد ما لا تريد ظهوره. الترتيب يظهر لكل من يفتح التقرير.'), box, h('footer', {}, btn('حفظ الترتيب', null, { type: 'submit', cls: 'main' }))));
}
async function weekPage() {
  const w = await api('GET', 'week?start=' + STATE.week), extras = await weekExtras(w), go = n => { STATE.week = n; route(); }, { can, pages, sections, weekly } = App.schema;
  const cur = w.overall.at(-1), prev = w.overall.at(-2), days = w.daily.map(d => dayName(d.date)), lbl = s => `${dayName(s)} ${shortDate(s)}`;
  const trendRows = w.weeks.map((d, i) => ({ label: shortDate(d), value: w.overall[i], tip: `أسبوع ${shortDate(d)}: ${w.overall[i] ?? 'لا بيانات'}` })), brk = w.weeks.map((d, i) => ({ label: shortDate(d), value: w.breaks.trend[i], tip: `أسبوع ${shortDate(d)}: ${w.breaks.trend[i]}` }));
  const B = {
    summary: () => h('section', {}, h('p', { class: 'lead' }, weekText(w))),
    levels: () => h('section', { class: 'wide' }, h('h2', {}, BLOCKS.levels), h('p', { class: 'soft noprint' }, `${BASIS} اضغط أي دائرة لترى على ماذا بُني المستوى وما الذي خفّضه.`), h('div', { class: 'levels noprint' }, [...w.rows, { label: 'المؤشر العام', value: cur, prev, trend: w.overall }].map(r => { const g = grade(r.value); const o = ring(r.value, r.label); o.removeAttribute('tabindex');
      return h('div', { class: 'lv' }, h('button', { type: 'button', class: 'lv-b', 'aria-label': `${r.label}: ${r.value ?? 'لا بيانات'}. عرض السبب`, onclick: () => r.key ? whySide(r, w) : whyOverall(w) }, o, h('span', {}, h('b', {}, r.label), h('span', {}, chip(g[0], g[1]), h('small', {}, delta(r.value, r.prev))), h('small', { class: 'cta' }, 'عرض السبب'))), spark(r.trend, w.weeks, r.label)); })), h('p', { class: 'soft noprint' }, 'الأعمدة الصغيرة مستوى آخر 8 أسابيع، والأخير هو هذا الأسبوع.')),
    matrix: () => figure('matrix', BLOCKS.matrix, 'مستوى كل جانب في كل يوم. الأغمق أعلى.', [['خريطة', 'heat', heat(days, w.rows.map(r => ({ label: r.label, values: w.daily.map(d => d.values[r.key]) })))]], ['الجانب', ...days], w.rows.map(r => [r.label, ...w.daily.map(d => d.values[r.key])]), { cls: 'wide', blank: true }),
    trend: () => figure('trend', BLOCKS.trend, 'المؤشر العام في آخر 8 أسابيع', [['خط', 'line', line(trendRows, { max: 100, grid: [50, 70, 85] })], ['أعمدة', 'week', columns(trendRows)]], ['بداية الأسبوع', 'المؤشر العام'], w.overall.some(v => v != null) ? trendRows.map(r => [r.label, r.value]) : []),
    breaks: () => figure('wbreaks', 'الاستراحات الجديدة كل أسبوع', 'آخر 8 أسابيع', [['أعمدة', 'week', columns(brk)], ['خط', 'line', line(brk)]], ['بداية الأسبوع', 'الاستراحات'], brk.map(r => [r.label, r.value])),
    causes: () => figure('wcauses', BLOCKS.causes, 'حسب السبب المسجل هذا الأسبوع', w.breaks.causes.length ? [['دائرة', 'chart', donut(w.breaks.causes, optionsOf('breaks', 'cause'))], ['أشرطة', 'bars', hbars(w.breaks.causes.map(([label, value]) => ({ label, value })))]] : [], ['السبب', 'العدد'], w.breaks.causes),
    lectures: () => h('section', {}, h('h2', {}, `${sections.lectures.label} وأثرها`), w.lectures.length ? stackTable(['المحاضرة', 'ألقاها', 'الأثر', 'الاختبار'], w.lectures.map(l => h('tr', {}, cell('المحاضرة', l.title), cell('ألقاها', l.lecturer), cell('الأثر', RATES[l.impact - 1]), cell('الاختبار', l.before != null && l.after != null ? `من ${l.before}% إلى ${l.after}%` : 'لم يُجر')))) : h('p', { class: 'empty' }, 'لا توجد محاضرات في هذا الأسبوع.'), h('p', { class: 'soft' }, `اقتراحات الأسبوع: ${w.suggestions.count}، اعتُمد أو نُفذ منها ${w.suggestions.done}.`)),
  };
  return [h('div', { class: 'head noprint' }, h('div', {}, h('h1', {}, pages.week.label)), h('div', { class: 'stepper' }, btn('', () => go(addDays(w.start, -7)), { icon: 'prev', title: 'الأسبوع السابق' }), btn('هذا الأسبوع', () => go(today())), btn('', () => go(addDays(w.start, 7)), { icon: 'next', title: 'الأسبوع التالي' })), can.arrange && btn('ترتيب التقرير', arrangeWeek, { icon: 'grip' }), can.print && reportButtons('w' + w.start, true)),
  weekPaper(w, extras), h('section', { class: 'cover noprint' }, h('div', { class: 'who' }, brandLogo(), h('div', {}, h('span', {}, App.brand.unit || App.brand.name), h('h2', {}, pages.week.label), h('p', {}, `${longDate(w.start)} إلى ${longDate(w.end)}`))),
    h('button', { type: 'button', class: 'gauge-b', 'aria-label': `المؤشر العام: ${cur ?? 'لا بيانات'}. عرض أساس الحساب`, onclick: () => whyOverall(w) }, gauge(cur, 'المؤشر العام')), h('dl', {}, [['عن الأسبوع السابق', delta(cur, prev)], ['استراحات جديدة', w.breaks.count], ['أيام تدريب مفقودة', w.breaks.lost], ['أيام معتمدة', `${w.approved} من 7`]].map(([l, v]) => h('div', {}, h('dt', {}, l), h('dd', {}, v))))),
  h('div', { class: 'blocks noprint' }, weekly.order.filter(k => !weekly.hidden.includes(k) && (k !== 'lectures' || sections.lectures)).map(k => B[k]()))];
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
    App.schema.can.browse && h('a', { class: 'btn noprint', href: '#/s/breaks' }, icon('medical'), 'جدول الاستراحات'), App.schema.can.print && btn('طباعة', () => print(), { icon: 'down', cls: 'noprint' })),
  h('div', { class: 'blocks' }, h('section', {}, h('p', { class: 'lead' }, lead)),
    figure('causes', 'السبب المسجل', 'ما كتبه من سجل الاستراحة', b.total ? [['دائرة', 'chart', donut(b.causes, optionsOf('breaks', 'cause'))], ['أشرطة', 'bars', hb(b.causes, b.total)]] : [], ['السبب', 'العدد'], b.causes),
    figure('injuries', 'الإصابات الأكثر تكرارًا', '', [['أشرطة', 'bars', hb(b.injuries, b.total)], b.total && ['دائرة', 'chart', donut(b.injuries, optionsOf('breaks', 'injury'))]].filter(Boolean), ['الإصابة', 'العدد'], b.injuries),
    figure('btrend', 'الاستراحات عبر الأسابيع', 'حسب تاريخ بداية الأسبوع', [['خط', 'line', line(tr)], ['أعمدة', 'week', columns(tr)]], ['بداية الأسبوع', 'العدد'], b.total ? tr.map(t => [t.label, t.value]) : []),
    b.companies.length > 0 && unit('comp', 'الاستراحات حسب السرية', b.companies),
    h('section', { class: 'wide' }, h('h2', {}, 'طلاب تكررت استراحاتهم'), b.top.length ? stackTable(['الطالب', 'الاستراحات', 'مجموع الأيام', 'أكثر إصابة', 'السبب الغالب'], b.top.map(t => h('tr', {}, cell('الطالب', studentLink(t.student_id, whoIs(t))), cell('الاستراحات', t.count), cell('مجموع الأيام', t.days), cell('أكثر إصابة', t.same > 1 ? chip('bad', t.same === 2 ? `${t.injury} مرتين` : `${t.injury} ${t.same} مرات`) : t.injury), cell('السبب الغالب', t.cause)))) : h('p', { class: 'empty' }, 'لا يوجد تكرار في هذه الفترة.')))];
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
