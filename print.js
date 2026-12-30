'use strict';
/* ---------- طباعة التقارير: ترويسة، وبطاقات أرقام، وفقرات مرقمة، وتوقيعان. كلها من سجلات الموقع ---------- */
const arabic = s => String(s).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const western = s => String(s).replace(/[٠-٩]/g, c => c.charCodeAt(0) & 15);
const hijri = s => { const p = Object.fromEntries(new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab', { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(asDate(s)).map(x => [x.type, x.value])); return `${p.year}/${p.month}/${p.day}هـ`; };
const hijriDay = s => new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab', { day: 'numeric', month: 'long' }).format(asDate(s));
const clock = t => t ? arabic(t.replace(':', '')) : '';

/* الموقعان يُحفظان في هذا المتصفح فقط. الملاحظات تخص كل تقرير فلا تُحفظ */
const SIGNERS = [{ rank: '', name: '', title: 'معد التقرير' }, { rank: '', name: '', title: 'هيئة السيطرة' }], PAPER = {};
const signers = () => { try { return JSON.parse(localStorage.getItem('ayn-signers')) || SIGNERS; } catch { return SIGNERS; } };
const FILES = { pdf: 'PDF', docx: 'Word', xlsx: 'Excel' };
const reportButtons = (key, week) => [btn('طباعة', () => printDialog(key, week), { icon: 'print', cls: 'noprint' }), btn('حفظ أو مشاركة', () => printDialog(key, week, true), { icon: 'down', cls: 'noprint' })];
const fileType = () => h('label', { class: 'field ftype', oninput: e => e.stopPropagation() }, h('span', {}, 'نوع الملف'), h('select', { name: 'kind' }, Object.entries(FILES).map(([k, l]) => h('option', { value: k }, l))));
const paperNow = () => document.querySelector('#main .pr');
/* الورقة المعدلة تبقى ما دامت الصفحة مفتوحة، وتسقط إن تغيرت السجلات أو الملاحظات أو التوقيعات من بعدها */
const DRAFTS = {};
async function freshPaper(key) {
  await route();
  const now = paperNow(), draft = DRAFTS[key];
  if (!now) throw new Error('تعذر تجهيز الورقة. حدّث الصفحة');
  if (draft?.from === now.textContent) now.replaceWith(Save.copy(draft.paper));
  else if (draft) { delete DRAFTS[key]; toast('تغيرت بيانات التقرير، فبدأت الورقة من جديد دون تعديلاتك السابقة'); }
  return now;
}
/* قائمة المشاركة في الجهاز نفسه. ما لا يقبله الجهاز يُحفظ ليُرسل من التنزيلات */
async function share(file) {
  if (!navigator.canShare?.({ files: [file] })) { Save.download(file); toast('هذا المتصفح لا يشارك هذا النوع مباشرة، فحُفظ الملف في التنزيلات لترسله منها'); return; }
  try { await navigator.share({ files: [file], title: file.name.replace(/\.\w+$/, '') }); } catch (e) {
    if (e.name === 'AbortError') return;
    if (e.name !== 'NotAllowedError') throw new Error('تعذر فتح قائمة المشاركة. احفظ الملف ثم أرسله من التنزيلات');
    /* تجهيز الملف طال فطلب المتصفح ضغطة جديدة */
    const d = dialog('الملف جاهز', h('div', { class: 'body' }, h('p', {}, file.name), h('footer', {}, btn('مشاركة الآن', e => act(e, async () => { try { await navigator.share({ files: [file] }); d.close(); } catch (x) { if (x.name !== 'AbortError') throw new Error('تعذر فتح قائمة المشاركة. احفظ الملف ثم أرسله من التنزيلات'); } }), { icon: 'out', cls: 'main' }), btn('حفظ', () => { Save.download(file); d.close(); }, { icon: 'down' }))));
  }
}
async function output(todo, kind, key) {
  if (todo === 'print') { await Promise.all([...document.querySelectorAll('#main img')].map(i => i.decode().catch(() => {}))); print(); return; }
  const file = await Save.build(kind, key.slice(1));
  if (todo === 'share') { await share(file); return; }
  Save.download(file);
  toast(`حُفظ التقرير ملف ${FILES[kind]} في التنزيلات${kind === 'xlsx' && DRAFTS[key] ? '. الجداول التفصيلية فيه من السجلات كما هي' : ''}`);
}
/* يُسأل عن بيانات الورقة قبل حفظها ملفًا أو طباعتها، وكلها اختيارية */
function printDialog(key, week, save) {
  const p = PAPER[key] || {}, sg = signers(), f = (l, name, value, o = {}) => input(l, name, 'text', { value: value || '', required: false, maxlength: 80, ...o });
  const submit = (k, l, o) => { const b = btn(l, null, { type: 'submit', ...o }); b.value = k; return b; };
  const form = h('form', { onsubmit: e => { e.preventDefault(); act(e, async () => {
    const todo = e.submitter?.value || (save ? 'save' : 'print'), v = formOf(form);
    PAPER[key] = { week: v.week?.trim(), notes: v.notes.trim() };
    try { localStorage.setItem('ayn-signers', JSON.stringify([0, 1].map(i => ({ rank: v['rank' + i].trim(), name: v['name' + i].trim(), title: v['title' + i].trim() })))); } catch { /* التخزين مغلق: تُطبع هذه المرة دون حفظ */ }
    const original = await freshPaper(key);
    if (todo === 'edit') { d.close(); await editPaper(key, original); return; }
    if (todo === 'print') d.close();
    await output(todo, v.kind, key); d.close();
  }); } }, h('p', { class: 'soft gap' }, 'كل الخانات اختيارية. ما تتركه فارغًا يبقى له مكان للكتابة بالقلم.'), h('div', { class: 'form' }, week && f('اسم الأسبوع', 'week', p.week, { placeholder: 'الأسبوع التاسع' }),
    h('label', { class: 'field full' }, h('span', {}, 'ملاحظات تظهر في التقرير'), h('textarea', { name: 'notes', rows: 3, maxlength: 600, value: p.notes || '' })),
    ['التوقيع الأيمن', 'التوقيع الأيسر'].map((l, i) => h('fieldset', { class: 'field sg' }, h('legend', {}, l), f('الرتبة', 'rank' + i, sg[i].rank), f('الاسم', 'name' + i, sg[i].name), f('المنصب', 'title' + i, sg[i].title)))),
  h('footer', {}, save ? [fileType(), submit('save', 'حفظ', { icon: 'down', cls: 'main' }), submit('share', 'مشاركة', { icon: 'out' })] : submit('print', 'طباعة', { icon: 'print', cls: 'main' }), submit('edit', 'تعديل الورقة', { icon: 'log' })));
  const d = dialog(save ? 'حفظ التقرير أو مشاركته' : 'طباعة التقرير', form, { wide: true });
}

/* ---------- تعديل الورقة قبل الطباعة: كل نص فيها يُكتب فوقه، وكل سطر يُحذف. لا يمس السجلات ---------- */
const REMOVABLE = '.pr-p, .pr-n, .pr-c > div, .pr tbody tr';
async function editPaper(key, original) {
  const desk = h('div', { class: 'desk' }), pages = h('span', { class: 'soft' }), type = fileType(), run = (e, todo) => act(e, async () => { keep(); await output(todo, type.querySelector('select').value, key); });
  const bar = h('div', { class: 'desk-bar' }, btn('طباعة', e => run(e, 'print'), { icon: 'print', cls: 'main' }), type, btn('حفظ', e => run(e, 'save'), { icon: 'down' }), btn('مشاركة', e => run(e, 'share'), { icon: 'out' }), btn('استرجاع الأصل', e => act(e, async () => { delete DRAFTS[key]; paperNow().replaceWith(Save.copy(original)); await open(); }), { icon: 'repeat' }), pages);
  const d = dialog('تعديل الورقة', h('div', { class: 'body' }, h('p', { class: 'soft gap' }, 'اضغط على أي نص في الورقة واكتب. التعديل لهذه الورقة فقط، ولا يغير السجلات المحفوظة في الموقع.'), bar, desk), { wide: true, onclose: () => keep() });
  d.classList.add('sheet');
  let sheet = null, touched = false;
  /* ينقل ما كُتب إلى ورقة الصفحة، ومنها تُطبع وتُحفظ */
  function keep() {
    if (!sheet || !touched || !paperNow()) return;
    const out = Save.copy(sheet);
    out.classList.remove('ed'); out.querySelectorAll('.ed-x').forEach(x => x.remove());
    out.querySelectorAll('[contenteditable]').forEach(n => ['contenteditable', 'spellcheck', 'data-hint'].forEach(a => n.removeAttribute(a)));
    const was = [...original.querySelectorAll('.pr-p')];
    out.querySelectorAll('.pr-p').forEach(p => { const o = was[p.dataset.n]; p.sheets = o.sheets; p.changed = o.textContent !== p.textContent; });
    DRAFTS[key] = { from: original.textContent, paper: out };
    paperNow().replaceWith(Save.copy(out));
  }
  async function open() {
    const now = paperNow();
    sheet = null; touched = Boolean(DRAFTS[key]); desk.replaceChildren();
    const { page, count } = await Save.stage(now, desk), el = page.querySelector('.pr'), doc = page.ownerDocument, make = (tag, props) => Object.assign(doc.createElement(tag), props);
    /* رقم كل فقرة في الأصل، لتُعرف بياناتها ولو حُذف ما قبلها */
    el.querySelectorAll('.pr-p').forEach((p, i) => { p.dataset.n ??= i; });
    el.classList.add('ed');
    for (const n of el.querySelectorAll('*')) if (!n.children.length && !n.matches('img, i:empty, col')) {
      n.setAttribute('contenteditable', 'plaintext-only'); if (n.contentEditable !== 'plaintext-only') n.setAttribute('contenteditable', 'true');
      n.spellcheck = false; if (n.matches('td.note')) n.dataset.hint = 'أضف ملاحظة';
    }
    el.querySelectorAll(REMOVABLE).forEach(n => n.append(make('button', { type: 'button', className: 'ed-x', textContent: '×', title: 'حذف من الورقة' })));
    const measure = () => { const n = count(); pages.textContent = n === 1 ? 'الورقة صفحة واحدة' : `عدد الصفحات: ${n}`; };
    doc.addEventListener('input', () => { touched = true; measure(); });
    doc.addEventListener('click', e => { const x = e.target.closest('.ed-x'); if (x) { touched = true; x.parentElement.remove(); measure(); } });
    doc.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.target.closest('.tx, .pr-n')) { e.preventDefault(); e.target.blur(); } else if (e.key === 'Escape') d.close(); });
    doc.addEventListener('paste', e => { e.preventDefault(); doc.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
    sheet = el; measure();
  }
  try { await open(); } catch (e) { d.close(); throw e; }
}

/* اسم التطبيق ثم الجهة. وكلاهما من إعدادات الموقع */
const banner = (title, period) => h('div', { class: 'pr-h' }, printLogo(), h('div', {}, h('span', {}, App.brand.name), App.brand.unit && h('span', { class: 'unit' }, App.brand.unit), h('h1', {}, title), h('b', {}, period)));
const signBox = () => h('div', { class: 'pr-s' }, signers().map(s => h('div', {}, h('b', {}, s.title), h('span', {}, [s.rank, s.name].filter(Boolean).join(' ')), h('i'))));
const paper = (head, ...body) => h('div', { class: 'ponly pr' }, head, body, signBox());
const cards = list => h('div', { class: 'pr-c' }, list.filter(Boolean).map(([v, label, small, hot]) => h('div', { class: hot ? 'hot' : '' }, h('b', {}, arabic(v)), h('span', {}, label), small && h('small', {}, arabic(small)))));
const part = (title, ...x) => h('div', { class: 'pr-p' }, h('h2', {}, title), x);
/* بيانات الفقرة كما تُكتب في ملف Excel. النغمة تلوّن الخلية */
const sheets = (el, ...list) => el && Object.assign(el, { sheets: list.filter(Boolean).map(([name, head, rows]) => ({ name, head, rows })) });
const toned = (v, by = v) => ({ v, tone: by == null ? null : by >= 85 ? 'good' : by >= 70 ? 'ok' : by >= 50 ? 'warn' : 'bad' });
/* وقت التنفيذ في التقرير: المتوسط، وما لم يُسجل انتهاؤه فوقت بدايته. البداية والانتهاء يُعرضان في الموقع فقط */
const doneTime = t => midTime(t) || t?.actual || '';
/* الزمن المنقضي: من بداية النوبة إلى انتهائها، بالدقائق. فارغ ما لم يُسجل الوقتان */
const took = t => t?.actual && t.ended ? lasted(t) : null;
const HOUR = ['ساعة', 'ساعتان', 'ساعات', 'ساعة'];
const span = m => { if (m == null) return ''; const r = m % 60; return [m >= 60 && count(m / 60 | 0, HOUR), (r || m < 60) && (r ? count(r, W.min) : 'أقل من دقيقة')].filter(Boolean).join(' و'); };
const shiftRow = r => { const s = shiftState(r), t = r?.data || {}; return [took(t), doneTime(t), { v: s[1], tone: s[0] || null }, t.contents, t.notes]; };
const SHIFT_HEAD = ['النوبة', 'الزمن المنقضي (دقيقة)', 'وقت التنفيذ', 'الحالة', 'مكونات النوبة', 'ملاحظات'];
/* جدول الورقة. cols: [العنوان، العرض النسبي، الصنف]، والخلية نص أو [نص، صنف] */
const ruled = (cols, rows) => { const all = cols.reduce((a, c) => a + c[1], 0); return h('table', { 'data-w': cols.map(c => c[1]).join() }, h('colgroup', {}, cols.map(c => h('col', { style: { width: c[1] / all * 100 + '%' } }))), h('thead', {}, h('tr', {}, cols.map(([t, , k]) => h('th', { class: k || '' }, t)))),
  h('tbody', {}, rows.map(r => h('tr', {}, r.map((c, i) => { const [v, tone] = Array.isArray(c) ? c : [c]; return h('td', { class: [cols[i][2], tone].filter(Boolean).join(' ') }, v == null || v === false ? '' : arabic(v)); }))))); };
const panel = (title, rows, none) => h('div', { class: 'pr-x' }, h('h3', {}, title), rows.length ? h('ul', {}, rows.map(([k, v]) => h('li', {}, h('span', {}, arabic(k)), h('b', {}, arabic(v))))) : h('p', {}, none));
const tally = (rows, fn) => Object.entries(rows.reduce((a, r) => { const k = fn(r); a[k] = (a[k] || 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1]);
const noteBox = (key, ...x) => { const own = PAPER[key]?.notes; return (x.flat().some(Boolean) || own) && h('div', { class: 'pr-n' }, x, own && h('p', {}, h('b', {}, 'ملاحظات: '), h('span', {}, arabic(own)))); };
const levelTone = v => v == null ? '' : v >= 85 ? 't-green' : v >= 70 ? 't-gray' : v >= 50 ? 't-yellow' : 't-red';

/* ---------- التقرير الأسبوعي ---------- */
/* سجلات الأسبوع من الأقسام التي يحق للمستخدم الاطلاع عليها */
async function weekExtras(w) {
  const keys = ['shifts', 'lectures', 'sports', 'rest', 'open', 'breaks'].filter(k => App.schema.sections[k]);
  const [stats, ...lists] = await Promise.all([api('GET', `breakstats?from=${w.weeks[0]}&to=${w.end}`), ...keys.map(k => api('GET', `records/${k}?from=${w.start}&to=${w.end}`))]);
  return { stats, ...Object.fromEntries(keys.map((k, i) => [k, inTime(lists[i].reverse())])) };
}
function weekPaper(w, x) {
  const { weekly, pages, students = [] } = App.schema, key = 'w' + w.start, on = k => !weekly.hidden.includes(k), cur = w.overall.at(-1), prev = w.overall.at(-2), name = PAPER[key]?.week;
  const of = (k, d) => (x[k] || []).filter(r => !d || r.date === d), late = r => r.data.done !== 'لم تُنفذ' && lateBy(r.data) > App.brand.late, un = r => r.data.done === 'لم تُنفذ', sh = of('shifts'), brk = of('breaks'), hurt = new Set(brk.map(r => r.data.student_id)).size;
  const names = (l, rs) => rs.length > 0 && `${l}: ${rs.map(r => r.data.type || r.data.kind).join('، ')}`, lines = a => a.filter(Boolean).join('\n');
  /* مجموع الزمن المنقضي لما سُجلت بدايته وانتهاؤه */
  const total = rs => { const t = rs.map(r => took(r.data)).filter(v => v != null); return t.length ? t.reduce((a, v) => a + v, 0) : null; };
  const days = [['اليوم', 10, 'nm', d => `${dayName(d)}\n${hijriDay(d)}`], x.shifts && ['النوبات', 9, 'v', d => of('shifts', d).length || ''], x.shifts && ['الزمن المنقضي', 14, '', d => span(total(of('shifts', d)))],
    (x.shifts || x.rest) && ['ما تأخر أو لم يُنفذ', 20, 'tx', d => lines([names('متأخرة', of('shifts', d).filter(late)), names('لم تُنفذ', [...of('shifts', d), ...of('rest', d)].filter(un))])],
    x.lectures && ['المحاضرات والداخليات', 16, 'tx', d => lines(of('lectures', d).map(r => r.data.title))],
    (x.sports || x.open) && ['الرياضة والأنشطة', 25, 'tx', d => lines([...of('sports', d).map(r => r.data.activity + (r.data.minutes ? `، ${count(r.data.minutes, W.min)}` : '')), ...of('open', d).map(r => r.data.activity)])],
    x.breaks && ['الاستراحات', 12, 'v', d => of('breaks', d).length || '']].filter(Boolean);
  /* الجانب في كل يوم ثم في الأسبوع كله، في جدول واحد */
  const lv = on('levels'), mx = on('matrix');
  const levels = ruled([['الجانب', 17, 'nm'], ...(mx ? w.daily.map(d => [dayName(d.date), 9, 'v']) : []), ...(lv ? [['الأسبوع', 9, 'v'], ['التقدير', 13, ''], ['عن السابق', 10, 'v']] : [])], w.rows.filter(r => r.value != null).map(r => { const v = r.value; return [r.label, ...(mx ? w.daily.map(d => [d.values[r.key], levelTone(d.values[r.key])]) : []), ...(lv ? [v, [grade(v)[1], levelTone(v)], r.prev == null ? '' : v === r.prev ? 'مثله' : `${v > r.prev ? '▲' : '▼'} ${Math.abs(v - r.prev)}`] : [])]; }));
  const unseen = w.rows.filter(r => r.value == null).map(r => r.label);
  const chart = h('div', { class: 'pr-g' }, w.weeks.map((d, i) => h('div', { class: i === w.weeks.length - 1 ? 'cur' : '' }, h('span', {}, w.overall[i] != null && [h('b', {}, arabic(w.overall[i])), h('i', { style: { height: w.overall[i] * .8 + '%' } })]), h('small', {}, arabic(shortDate(d))))));
  const comps = [...new Set(students.filter(s => s.active && s.company).map(s => s.company))], low = w.rows.filter(r => r.value != null && r.value < 70).sort((a, b) => a.value - b.value);
  const byCompany = comps.map(c => { const b = brk.filter(r => r.student.company === c), inj = tally(b, r => r.data.injury)[0]; return [c, students.filter(s => s.active && s.company === c).length, b.length, new Set(b.map(r => r.data.student_id)).size, b.reduce((a, r) => a + r.data.days, 0), inj ? inj[0] : '']; });
  return paper(banner(`${pages.week.label}${name ? `: ${name}` : ''}`, `من ${dayName(w.start)} ${hijri(w.start)} إلى ${dayName(w.end)} ${hijri(w.end)}`),
    cards([[cur ?? '', 'المؤشر العام', prev == null || cur == null ? '' : delta(cur, prev)], x.shifts && [sh.length, 'نوبات مسجلة'], x.shifts && [sh.filter(r => !late(r) && !un(r)).length, 'نُفذت في الوقت', `تأخرت ${sh.filter(late).length}، ولم تُنفذ ${sh.filter(un).length}`], x.lectures && [x.lectures.length, 'محاضرات وداخليات'], x.sports && [x.sports.length, 'حصص رياضة ومشاة'], [w.breaks.count, 'استراحات جديدة', `عدد الطلاب ${hurt}`], [w.breaks.lost, 'أيام تدريب مفقودة']]),
    sheets(part('سير الأسبوع', ruled(days, w.daily.map(d => days.map(c => c[3](d.date)))), x.shifts && total(sh) != null && h('p', { class: 'pr-k' }, 'الزمن المنقضي مجموع مدد النوبات التي سُجلت بدايتها وانتهاؤها.')),
      ['سير الأسبوع', ['اليوم', 'التاريخ', 'المؤشر العام', ...days.slice(1).map(c => c[0] === 'الزمن المنقضي' ? 'الزمن المنقضي (دقيقة)' : c[0])], w.daily.map(d => [dayName(d.date), d.date, toned(d.overall), ...days.slice(1).map(c => c[0] === 'الزمن المنقضي' ? total(of('shifts', d.date)) : c[3](d.date))])],
      x.shifts && ['نوبات الأسبوع', ['التاريخ', ...SHIFT_HEAD], sh.map(r => [r.date, r.data.type, ...shiftRow(r)])],
      x.lectures && ['المحاضرات', ['التاريخ', 'العنوان', 'النوع', 'ألقاها', 'الأثر', 'قبل %', 'بعد %'], x.lectures.map(({ date, data: l }) => [date, l.title, l.kind, l.lecturer, RATES[l.impact - 1], l.before, l.after])]),
    (lv || mx) && sheets(part('مستوى كل جانب من ١٠٠', levels, h('p', { class: 'pr-k' }, arabic(`${LEVELS}${unseen.length ? ` لم يُسجل: ${unseen.join('، ')}.` : ''}`))),
      lv && ['مستوى الجوانب', ['الجانب', 'من 100', 'التقدير', 'الأسبوع السابق', 'مبني على', 'أبرز سبب للنقص'], w.rows.map(r => [r.label, toned(r.value), r.value == null ? '' : grade(r.value)[1], r.prev, r.parts.map(p => `${p.label} ${p.value}`).join('، '), r.why?.[0] ? `${dayName(r.why[0].date)}، ${r.why[0].name}: ${r.why[0].reasons.join('، ')}` : ''])],
      mx && ['خريطة الأسبوع', ['الجانب', ...w.daily.map(d => dayName(d.date))], w.rows.map(r => [r.label, ...w.daily.map(d => toned(d.values[r.key]))])]),
    on('trend') && sheets(part('المؤشر العام في آخر ٨ أسابيع', chart), ['آخر 8 أسابيع', ['بداية الأسبوع', 'المؤشر العام', 'استراحات جديدة'], w.weeks.map((d, i) => [d, toned(w.overall[i]), w.breaks.trend[i]])]),
    comps.length > 0 && sheets(part('السرايا', ruled([['السرية', 22, 'nm'], ['القوة', 12, 'v'], ['استراحات جديدة', 15, 'v'], ['طلاب أخذوا استراحة', 17, 'v'], ['أيام الاستراحات', 15, 'v'], ['أكثر إصابة', 19, '']], byCompany)), ['السرايا', ['السرية', 'القوة', 'استراحات جديدة', 'طلاب أخذوا استراحة', 'مجموع أيام الاستراحات', 'أكثر إصابة'], byCompany]),
    on('breaks') && sheets(part('الاستراحات والإصابات', h('div', { class: 'pr-2' }, panel('إصابات هذا الأسبوع', tally(brk, r => r.data.injury), 'لم تُسجل استراحات جديدة.'), on('causes') && w.breaks.causes.length > 0 && panel('الأسباب المسجلة', w.breaks.causes),
      x.stats.top.length > 0 && panel('الأكثر استراحات في آخر ٨ أسابيع', x.stats.top.slice().sort((a, b) => b.count - a.count).slice(0, 5).map(t => [`${t.number ?? ''} ${t.name}`.trim(), t.count])))),
      x.breaks && ['استراحات الأسبوع', ['التاريخ', 'الرقم', 'الاسم', 'السرية', 'الفصيل', 'الإصابة أو الحالة', 'السبب المرجح', 'الأيام'], brk.map(({ date, data: b, student: s }) => [date, String(s.number), s.name, s.company, s.platoon, b.injury, b.cause, b.days])],
      ['الأكثر استراحات', ['الرقم', 'الاسم', 'استراحات آخر 8 أسابيع', 'مجموع الأيام'], x.stats.top.slice().sort((a, b) => b.count - a.count).map(t => [String(t.number), t.name, t.count, t.days])]),
    low.length > 0 && part('جوانب تحتاج متابعة', ruled([['الجانب', 20, 'nm'], ['من ١٠٠', 10, 'v'], ['أبرز سبب للنقص', 70, 'tx']], low.map(r => { const y = r.why?.[0]; return [r.label, [r.value, levelTone(r.value)], y && `${dayName(y.date)}، ${y.name}: ${y.reasons.join('، ')}`]; }))),
    noteBox(key, on('summary') && h('p', {}, h('b', {}, 'الخلاصة: '), h('span', {}, arabic(weekText(w))))));
}

/* ---------- التقرير اليومي وتقرير النوبات اليومي. الأول يزيد مستوى كل جانب ---------- */
function dayPaper(d, items, full) {
  const key = 'd' + d.date, secs = App.schema.sections, rows = items.map(x => ({ ...x, from: x.r?.data.planned || x.planned }));
  const st = rows.filter(x => x.r).map(x => shiftState(x.r)), n = c => st.filter(s => s[0] === c).length, rest = new Set(d.on_break.map(b => b.number || b.name)).size;
  /* التأخر المسموح يُكتب «في الوقت»، والتفصيل بالدقائق في ملف Excel وصفحة اليوم */
  const status = r => { const [tone, text] = shiftState(r), n = r && lateBy(r.data); return [tone !== 'good' ? text : n == null ? 'نُفذت' : n > 0 ? 'في الوقت' : text, { warn: 't-yellow', bad: 't-red' }[tone]]; };
  const line = x => { const t = x.r?.data || {}; return [span(took(t)), x.name, clock(doneTime(t)), status(x.r), [t.contents, t.notes].filter(Boolean).join('\n')]; };
  const open = rows.some(x => x.r?.data.actual && !x.r.data.ended);
  const did = ['lectures', 'sports', 'meals', 'rest', 'open'].filter(k => secs[k]).map(k => [secs[k], d.records.filter(r => r.section === k)]).filter(([, rs]) => rs.length);
  const ix = d.indexes.filter(i => i.value != null), avg = ix.length ? Math.round(ix.reduce((a, i) => a + i.value, 0) / ix.length) : null, unseen = d.indexes.filter(i => i.value == null).map(i => i.label);
  const page = paper(banner(full || App.schema.pages.daily.label, `${dayName(d.date)} ${hijri(d.date)}`),
    cards([full && [avg ?? '', 'مستوى اليوم', avg == null ? '' : grade(avg)[1]], [rows.length, 'نوبات اليوم'], [n('good'), 'نُفذت في الوقت'], [n('warn'), 'متأخرة أو جزئية', '', n('warn') > 0], [n('bad'), 'لم تُنفذ', '', n('bad') > 0], d.strength > 0 && [d.strength - rest - d.partial, 'طالبًا جاهزًا', `من ${d.strength}`], d.strength > 0 && [rest, 'طلاب الاستراحات']]),
    sheets(part('نوبات اليوم', ruled([['الزمن المنقضي', 13, ''], ['النوبة', 18, 'nm'], ['وقت التنفيذ', 11, 'v'], ['الحالة', 14, ''], ['ملاحظات', 44, 'tx note']], rows.map(line)), h('p', { class: 'pr-k' }, arabic(`وقت التنفيذ متوسط البداية والانتهاء.${open ? ' النوبة التي لم يُسجل انتهاؤها يُكتب وقت بدايتها ويبقى زمنها فارغًا.' : ''} التأخر حتى ${count(App.brand.late, W.min)} يُعد في الوقت.`))), ['النوبات', SHIFT_HEAD, rows.map(x => [x.name, ...shiftRow(x.r)])]),
    full && ix.length > 0 && sheets(part('مستوى كل جانب من ١٠٠', ruled(ix.map(i => [i.label, 10, 'v']), [ix.map(i => [i.value, levelTone(i.value)]), ix.map(i => [grade(i.value)[1], levelTone(i.value)])]), h('p', { class: 'pr-k' }, arabic(`${LEVELS}${unseen.length ? ` لم يُسجل: ${unseen.join('، ')}.` : ''}`))), ['مستوى الجوانب', ['الجانب', 'من 100', 'التقدير'], d.indexes.map(i => [i.label, toned(i.value), i.value == null ? 'لم يُسجل' : grade(i.value)[1]])]),
    did.length > 0 && sheets(part('ما نُفذ اليوم', ruled([['القسم', 20, 'nm'], ['التفاصيل', 80, 'tx']], did.map(([s, rs]) => [s.label, describe(s.key, rs)]))), ['ما نُفذ اليوم', ['القسم', 'التفاصيل'], did.map(([s, rs]) => [s.label, describe(s.key, rs)])]),
    d.on_break.length > 0 && sheets(part('طلاب الاستراحات', ruled([['الطالب', 40, 'nm'], ['الحالة', 40, 'tx'], ['حتى', 20, '']], d.on_break.map(b => [whoIs(b), b.injury, shortDate(b.until)]))), ['طلاب الاستراحات', ['الرقم', 'الاسم', 'الفصيل', 'الحالة', 'حتى'], d.on_break.map(b => [String(b.number ?? ''), b.name, b.platoon, b.injury, b.until])]),
    noteBox(key));
  /* صفوف أقصر ليبقى التقرير في صفحة واحدة */
  if (full && rows.length > 8) page.classList.add('tight');
  return page;
}
