'use strict';
/* ---------- طباعة التقارير: ترويسة، وبطاقات أرقام، وفقرات مرقمة، وتوقيعان. كلها من سجلات الموقع ---------- */
/* كل أرقام التقارير إنجليزية، حتى ما كُتب بأرقام عربية في الملاحظات */
const digits = s => String(s).replace(/[٠-٩]/g, c => c.charCodeAt(0) & 15);
const hijri = s => { const p = Object.fromEntries(new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(asDate(s)).map(x => [x.type, x.value])); return `${p.year}/${p.month}/${p.day}هـ`; };
const hijriDay = s => new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'long' }).format(asDate(s));
const clock = t => digits(t || '');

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
const REMOVABLE = '.pr-p, .pr-n, .kq > div, .pr tbody tr';
async function editPaper(key, original) {
  const desk = h('div', { class: 'desk' }), pages = h('span', { class: 'soft' }), type = fileType(), run = (e, todo) => act(e, async () => { keep(); await output(todo, type.querySelector('select').value, key); });
  const bar = h('div', { class: 'desk-bar' }, btn('طباعة', e => run(e, 'print'), { icon: 'print', cls: 'main' }), type, btn('حفظ', e => run(e, 'save'), { icon: 'down' }), btn('مشاركة', e => run(e, 'share'), { icon: 'out' }), btn('استرجاع الأصل', e => act(e, async () => { keep(); const was = DRAFTS[key]; delete DRAFTS[key]; paperNow().replaceWith(Save.copy(original)); await open(); if (was) removed('رجعت الورقة إلى الأصل', 'تعديلاتك على الورقة', async () => { DRAFTS[key] = was; paperNow().replaceWith(Save.copy(was.paper)); await open(); }, desk); }), { icon: 'repeat' }), pages);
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
    for (const n of el.querySelectorAll('*')) if (!n.children.length && !n.matches('img, i:empty, col') && !n.closest('svg')) {
      n.setAttribute('contenteditable', 'plaintext-only'); if (n.contentEditable !== 'plaintext-only') n.setAttribute('contenteditable', 'true');
      n.spellcheck = false; if (n.matches('td.note')) n.dataset.hint = 'أضف ملاحظة';
    }
    el.querySelectorAll(REMOVABLE).forEach(n => n.append(make('button', { type: 'button', className: 'ed-x', textContent: '×', title: 'حذف من الورقة' })));
    const measure = () => { const n = count(); pages.textContent = n === 1 ? 'الورقة صفحة واحدة' : `عدد الصفحات: ${n}`; };
    doc.addEventListener('input', () => { touched = true; measure(); });
    doc.addEventListener('click', e => { const x = e.target.closest('.ed-x'); if (!x) return; const n = x.parentElement, from = n.parentElement, at = n.nextSibling; touched = true; n.remove(); measure(); undoable('سطر الورقة', () => { from.insertBefore(n, at?.parentNode === from ? at : null); measure(); }, doc.defaultView.frameElement); });
    doc.addEventListener('keydown', undoKey);
    doc.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.target.closest('.tx, .pr-n')) { e.preventDefault(); e.target.blur(); } else if (e.key === 'Escape') d.close(); });
    doc.addEventListener('paste', e => { e.preventDefault(); doc.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
    sheet = el; measure();
  }
  try { await open(); } catch (e) { d.close(); throw e; }
}

/* ترويسة ملونة للورقة والشاشة: الشعار واسم التطبيق وتحته الجهة من الإعدادات، ثم عنوان التقرير */
const banner = (title, period, ...more) => h('div', { class: 'pr-h' }, h('div', { class: 'org' }, printLogo(), h('div', {}, h('b', {}, App.brand.name), App.brand.unit && h('span', { class: 'unit' }, App.brand.unit))), h('div', { class: 'ttl' }, h('h1', {}, title), h('p', {}, period)), more);
const signBox = () => h('div', { class: 'pr-s' }, signers().map(s => h('div', {}, h('b', {}, s.title), h('span', {}, [s.rank, s.name].filter(Boolean).join(' ')), h('i'))));
const paper = (head, ...body) => h('div', { class: 'ponly pr' }, head, body, signBox());
/* مربعات النسب: [القيمة من 100 أو null، العنوان، التوضيح، المقارنة، نص بدل النسبة، عند الضغط] */
const TILES = ['#1b7a5a', '#1f5fa8', '#96610a', '#6b3f7c'];
const tiles = list => h('div', { class: 'kq' }, list.map(([v, title, note, diff, text, go], i) => h(go ? 'button' : 'div', { ...(go ? { type: 'button', onclick: go } : {}), 'data-c': TILES[i], style: { background: TILES[i], '--tc': TILES[i] } }, h('span', { class: 'rg' }, h('svg', { viewBox: '0 0 80 80', 'aria-hidden': 'true' }, h('circle', { cx: 40, cy: 40, r: 34, class: 'tr' }), v > 0 && h('circle', { cx: 40, cy: 40, r: 34, class: 'fl', pathLength: 100, 'stroke-dasharray': `${v} 100`, 'data-v': v })), h('b', {}, digits(text ?? (v == null ? '-' : v + '%')))),
  h('div', {}, h('b', {}, title), h('span', {}, digits(note || '')), diff && h('span', { class: 'df' }, digits(diff))))));
const pct = (a, b) => b > 0 ? Math.round(a / b * 100) : null;
const versus = (a, b, when) => a == null || b == null ? '' : a === b ? `مثل ${when}` : `${a > b ? '▲' : '▼'} ${Math.abs(a - b)} عن ${when}`;
/* خلية فيها شريط بطول النسبة وبعده نصها */
const bar = (p, text, tone) => ({ p, text, tone });
/* أعمدة: عدد ما نُفذ في وقته وما تأخر وما لم يُنفذ في كل يوم */
const SCORE = [['good', 'في الوقت'], ['warn', 'متأخرة أو جزئية'], ['bad', 'لم تُنفذ']];
const stacked = (days, open) => { const max = Math.max(1, ...days.map(d => d.n.reduce((a, v) => a + v, 0))); return h('div', { class: 'pr-v' }, days.map(d => h(open ? 'button' : 'div', open ? { type: 'button', onclick: () => open(d.date), 'aria-label': `تقرير ${dayName(d.date)}` } : {}, [2, 1, 0].map(i => d.n[i] > 0 && h('i', { class: SCORE[i][0], style: { '--k': d.n[i] / max } }, digits(d.n[i]))), h('small', {}, dayName(d.date))))); };
const scoreOf = rs => SCORE.map(([k]) => rs.filter(r => shiftState(r)[0] === k).length);
const legend = n => h('div', { class: 'lg' }, SCORE.map(([k, l], i) => h('b', { class: k }, `${l} ${digits(n[i])}`)));
/* فقرتان متجاورتان */
const pair = (...x) => { const on = x.filter(Boolean); return on.length > 1 ? h('div', { class: 'pr-w' }, on) : on[0]; };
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
  h('tbody', {}, rows.map(r => h('tr', {}, r.map((c, i) => { const [v, tone] = Array.isArray(c) ? c : [c], k = cols[i][2] || '', text = v == null || v === false ? '' : digits(v?.text ?? v); return h('td', { class: [k, tone].filter(Boolean).join(' ') }, v?.text != null ? h('div', { class: 'br' }, v.p > 0 && h('i', { class: v.tone, style: { width: v.p * .5 + '%' } }), h('span', {}, text)) : k === 'st' && tone ? h('b', {}, text) : text); }))))); };
const panel = (title, rows, none) => h('div', { class: 'pr-x' }, h('h3', {}, title), rows.length ? h('ul', {}, rows.map(([k, v]) => h('li', {}, h('span', {}, digits(k)), h('b', {}, digits(v))))) : h('p', {}, none));
const tally = (rows, fn) => Object.entries(rows.reduce((a, r) => { const k = fn(r); a[k] = (a[k] || 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1]);
const noteBox = (key, ...x) => { const own = PAPER[key]?.notes; return (x.flat().some(Boolean) || own) && h('div', { class: 'pr-n' }, x, own && h('p', {}, h('b', {}, 'ملاحظات: '), h('span', {}, digits(own)))); };
const barTone = v => v >= 85 ? 'good' : v >= 70 ? 'fair' : v >= 50 ? 'warn' : 'bad';
const levelTone = v => v == null ? '' : v >= 85 ? 't-green' : v >= 70 ? 't-gray' : v >= 50 ? 't-yellow' : 't-red';

/* ---------- التقرير الأسبوعي ---------- */
/* سجلات الأسبوع من الأقسام التي يحق للمستخدم الاطلاع عليها */
async function weekExtras(w) {
  const keys = ['shifts', 'lectures', 'sports', 'rest', 'open', 'breaks'].filter(k => App.schema.sections[k]);
  const [stats, ...lists] = await Promise.all([api('GET', `breakstats?from=${w.weeks[0]}&to=${w.end}`), ...keys.map(k => api('GET', `records/${k}?from=${w.start}&to=${w.end}`))]), before = App.schema.sections.shifts ? await api('GET', `records/shifts?from=${addDays(w.start, -7)}&to=${addDays(w.start, -1)}`).catch(() => []) : [];
  return { stats, before, ...Object.fromEntries(keys.map((k, i) => [k, inTime(lists[i].reverse())])) };
}
/* نسب الأسبوع. أيام التدريب من قوة جدول الطلاب، وما مضى من الأسبوع فقط */
function weekTiles(w, x, go) {
  const n = scoreOf(x.shifts || []), all = n[0] + n[1] + n[2], b = scoreOf(x.before), was = b[0] + b[1] + b[2], run = pct(all - n[2], all), time = pct(n[0], all), cur = w.overall.at(-1), prev = w.overall.at(-2), when = 'الأسبوع السابق';
  const force = (App.schema.students || []).filter(s => s.active).length, passed = w.daily.filter(d => d.date <= today()).length, days = force * passed;
  return tiles([x.shifts ? [run, 'تنفيذ النوبات', all ? `${all - n[2]} من ${all} مسجلة` : 'لم تُسجل نوبات', versus(run, pct(was - b[2], was), when)] : [null, 'محاضرات الأسبوع', '', '', String((x.lectures || w.lectures).length)], x.shifts ? [time, 'الالتزام بالوقت', `تأخرت ${n[1]}، ولم تُنفذ ${n[2]}`, versus(time, pct(b[0], was), when)] : [null, 'استراحات جديدة', '', '', String(w.breaks.count)],
    days ? [Math.max(0, pct(days - w.breaks.lost, days)), 'أيام التدريب المستفادة', `ضاع ${w.breaks.lost} من ${days} يوم تدريب`, `استراحات جديدة: ${w.breaks.count}`] : [null, 'أيام تدريب مفقودة', `استراحات جديدة: ${w.breaks.count}`, '', String(w.breaks.lost)], [cur, 'المؤشر العام', cur == null ? 'لا بيانات' : grade(cur)[1], versus(cur, prev, when), null, go]]);
}
const weekScores = (w, x) => w.daily.map(d => ({ date: d.date, n: scoreOf((x.shifts || []).filter(r => r.date === d.date)) }));
const weekSpan = w => `من ${dayName(w.start)} ${hijri(w.start)} إلى ${dayName(w.end)} ${hijri(w.end)}`;
/* السرايا: القوة والاستراحات في الأسبوع */
const weekCompanies = x => { const list = (App.schema.students || []).filter(s => s.active && s.company); return [...new Set(list.map(s => s.company))].map(c => { const b = (x.breaks || []).filter(r => r.student.company === c), inj = tally(b, r => r.data.injury)[0], size = list.filter(s => s.company === c).length, who = new Set(b.map(r => r.data.student_id)).size; return { c, size, count: b.length, who, days: b.reduce((a, r) => a + r.data.days, 0), inj: inj ? inj[0] : '', fit: pct(size - who, size) }; }); };
function weekPaper(w, x) {
  const { weekly, pages } = App.schema, key = 'w' + w.start, on = k => !weekly.hidden.includes(k), name = PAPER[key]?.week;
  const of = (k, d) => (x[k] || []).filter(r => !d || r.date === d), late = r => r.data.done !== 'لم تُنفذ' && lateBy(r.data) > App.brand.late, un = r => r.data.done === 'لم تُنفذ', sh = of('shifts'), brk = of('breaks');
  const names = (l, rs) => rs.length > 0 && `${l}: ${rs.map(r => r.data.type || r.data.kind).join('، ')}`, lines = a => a.filter(Boolean).join('\n');
  /* مجموع الزمن المنقضي لما سُجلت بدايته وانتهاؤه */
  const total = rs => { const t = rs.filter(r => !overnight(r.data)).map(r => took(r.data)).filter(v => v != null); return t.length ? t.reduce((a, v) => a + v, 0) : null; };
  const days = [['اليوم', 10, 'nm', d => `${dayName(d)}\n${hijriDay(d)}`], x.shifts && ['النوبات', 9, 'v', d => of('shifts', d).length || ''], x.shifts && ['الزمن المنقضي', 14, '', d => span(total(of('shifts', d)))],
    (x.shifts || x.rest) && ['ما تأخر أو لم يُنفذ', 20, 'tx', d => lines([names('متأخرة', of('shifts', d).filter(late)), names('لم تُنفذ', [...of('shifts', d), ...of('rest', d)].filter(un))])],
    x.lectures && ['المحاضرات والداخليات', 16, 'tx', d => lines(of('lectures', d).map(r => r.data.title))],
    (x.sports || x.open) && ['الرياضة والأنشطة', 25, 'tx', d => lines([...of('sports', d).map(r => r.data.activity + (r.data.minutes ? `، ${count(r.data.minutes, W.min)}` : '')), ...of('open', d).map(r => r.data.activity)])],
    x.breaks && ['الاستراحات', 12, 'v', d => of('breaks', d).length || '']].filter(Boolean);
  /* الجانب في كل يوم ثم في الأسبوع كله، في جدول واحد */
  const lv = on('levels'), mx = on('matrix');
  const levels = ruled([['الجانب', 17, 'nm'], ...(mx ? w.daily.map(d => [dayName(d.date), 9, 'v']) : []), ...(lv ? [['الأسبوع', 9, 'v'], ['التقدير', 13, ''], ['عن السابق', 10, 'v']] : [])], w.rows.filter(r => r.value != null).map(r => { const v = r.value; return [r.label, ...(mx ? w.daily.map(d => [d.values[r.key], levelTone(d.values[r.key])]) : []), ...(lv ? [v, [grade(v)[1], levelTone(v)], r.prev == null ? '' : v === r.prev ? 'مثله' : `${v > r.prev ? '▲' : '▼'} ${Math.abs(v - r.prev)}`] : [])]; }));
  const unseen = w.rows.filter(r => r.value == null).map(r => r.label);
  const chart = h('div', { class: 'pr-g' }, w.weeks.map((d, i) => h('div', { class: i === w.weeks.length - 1 ? 'cur' : '' }, h('span', {}, w.overall[i] != null && [h('b', {}, digits(w.overall[i])), h('i', { style: { height: w.overall[i] * .8 + '%' } })]), h('small', {}, digits(shortDate(d))))));
  const comps = x.breaks ? weekCompanies(x) : [], byCompany = comps.map(c => [c.c, c.size, c.count, c.who, c.days, c.inj]), low = w.rows.filter(r => r.value != null && r.value < 70).sort((a, b) => a.value - b.value);
  return paper(banner(`${pages.week.label}${name ? `: ${name}` : ''}`, weekSpan(w)), weekTiles(w, x),
    sh.length > 0 && part('تنفيذ النوبات في كل يوم', stacked(weekScores(w, x)), legend(scoreOf(sh))),
    sheets(part('سير الأسبوع', ruled(days, w.daily.map(d => days.map(c => c[3](d.date)))), x.shifts && total(sh) != null && h('p', { class: 'pr-k' }, `الزمن المنقضي مجموع مدد النوبات التي سُجلت بدايتها وانتهاؤها.${sh.some(r => overnight(r.data)) ? ' لا يشمل النوبة الممتدة إلى اليوم التالي، مثل نوبة النوم.' : ''}`)),
      ['سير الأسبوع', ['اليوم', 'التاريخ', 'المؤشر العام', ...days.slice(1).map(c => c[0] === 'الزمن المنقضي' ? 'الزمن المنقضي (دقيقة)' : c[0])], w.daily.map(d => [dayName(d.date), d.date, toned(d.overall), ...days.slice(1).map(c => c[0] === 'الزمن المنقضي' ? total(of('shifts', d.date)) : c[3](d.date))])],
      x.shifts && ['نوبات الأسبوع', ['التاريخ', ...SHIFT_HEAD], sh.map(r => [r.date, r.data.type, ...shiftRow(r)])],
      x.lectures && ['المحاضرات', ['التاريخ', 'العنوان', 'النوع', 'ألقاها', 'الأثر', 'قبل %', 'بعد %'], x.lectures.map(({ date, data: l }) => [date, l.title, l.kind, l.lecturer, RATES[l.impact - 1], l.before, l.after])]),
    (lv || mx) && sheets(part('مستوى كل جانب من 100', levels, h('p', { class: 'pr-k' }, digits(`${LEVELS}${unseen.length ? ` لم يُسجل: ${unseen.join('، ')}.` : ''}`))),
      lv && ['مستوى الجوانب', ['الجانب', 'من 100', 'التقدير', 'الأسبوع السابق', 'مبني على', 'أبرز سبب للنقص'], w.rows.map(r => [r.label, toned(r.value), r.value == null ? '' : grade(r.value)[1], r.prev, r.parts.map(p => `${p.label} ${p.value}`).join('، '), r.why?.[0] ? `${dayName(r.why[0].date)}، ${r.why[0].name}: ${r.why[0].reasons.join('، ')}` : ''])],
      mx && ['خريطة الأسبوع', ['الجانب', ...w.daily.map(d => dayName(d.date))], w.rows.map(r => [r.label, ...w.daily.map(d => toned(d.values[r.key]))])]),
    on('trend') && sheets(part('المؤشر العام في آخر 8 أسابيع', chart), ['آخر 8 أسابيع', ['بداية الأسبوع', 'المؤشر العام', 'استراحات جديدة'], w.weeks.map((d, i) => [d, toned(w.overall[i]), w.breaks.trend[i]])]),
    comps.length > 0 && sheets(part('السرايا', ruled([['السرية', 20, 'nm'], ['القوة', 9, 'v'], ['لم يأخذوا استراحة', 30, 'tx'], ['استراحات جديدة', 14, 'v'], ['أيام الاستراحات', 13, 'v'], ['أكثر إصابة', 18, '']], comps.map(c => [c.c, c.size, bar(c.fit, `${c.fit}%`, 'good'), c.count, c.days, c.inj]))), ['السرايا', ['السرية', 'القوة', 'استراحات جديدة', 'طلاب أخذوا استراحة', 'مجموع أيام الاستراحات', 'أكثر إصابة'], byCompany]),
    on('breaks') && sheets(part('الاستراحات والإصابات', h('div', { class: 'pr-2' }, panel('إصابات هذا الأسبوع', tally(brk, r => r.data.injury), 'لم تُسجل استراحات جديدة.'), on('causes') && w.breaks.causes.length > 0 && panel('الأسباب المسجلة', w.breaks.causes),
      x.stats.top.length > 0 && panel('الأكثر استراحات في آخر 8 أسابيع', x.stats.top.slice().sort((a, b) => b.count - a.count).slice(0, 5).map(t => [`${t.number ?? ''} ${t.name}`.trim(), t.count])))),
      x.breaks && ['استراحات الأسبوع', ['التاريخ', 'الرقم', 'الاسم', 'السرية', 'الفصيل', 'الإصابة أو الحالة', 'السبب المرجح', 'الأيام'], brk.map(({ date, data: b, student: s }) => [date, String(s.number), s.name, s.company, s.platoon, b.injury, b.cause, b.days])],
      ['الأكثر استراحات', ['الرقم', 'الاسم', 'استراحات آخر 8 أسابيع', 'مجموع الأيام'], x.stats.top.slice().sort((a, b) => b.count - a.count).map(t => [String(t.number), t.name, t.count, t.days])]),
    low.length > 0 && part('جوانب تحتاج متابعة', ruled([['الجانب', 20, 'nm'], ['من 100', 10, 'v'], ['أبرز سبب للنقص', 70, 'tx']], low.map(r => { const y = r.why?.[0]; return [r.label, [r.value, levelTone(r.value)], y && `${dayName(y.date)}، ${y.name}: ${y.reasons.join('، ')}`]; }))),
    noteBox(key, on('summary') && h('p', {}, h('b', {}, 'الخلاصة: '), h('span', {}, digits(weekText(w))))));
}

/* ---------- التقرير اليومي وتقرير النوبات اليومي. الأول يزيد مستوى كل جانب ---------- */
/* أرقام اليوم، وتُقارن بأمس إن سُجلت فيه نوبات */
function dayFigures(d) {
  const n = scoreOf(d.records.filter(r => r.section === 'shifts')), all = n[0] + n[1] + n[2], away = awayOf(d.on_break), rest = away.rest.length, ready = Math.max(0, d.strength - away.all.length - d.partial), ix = d.indexes.filter(i => i.value != null);
  const spent = d.records.filter(r => r.section === 'shifts' && !overnight(r.data)).map(r => took(r.data)).filter(v => v != null);
  return { n, all, rest, hospital: away.hospital.length, ready, run: pct(all - n[2], all), time: pct(n[0], all), fit: pct(ready, d.strength), mean: spent.length ? Math.round(spent.reduce((a, v) => a + v, 0) / spent.length) : null, level: ix.length ? Math.round(ix.reduce((a, i) => a + i.value, 0) / ix.length) : null };
}
const dayBefore = date => api('GET', 'day?date=' + addDays(date, -1)).catch(() => null);
function dayTiles(d, before, items, full) {
  const f = dayFigures(d), y = before && dayFigures(before), was = k => y?.all ? y[k] : null, left = items.length - f.all;
  return tiles([[f.run, 'تنفيذ النوبات', f.all ? `${f.all - f.n[2]} من ${f.all} مسجلة${left ? `، بقي ${left}` : ''}` : 'لم تُسجل نوبات بعد', versus(f.run, was('run'), 'أمس')], [f.time, 'الالتزام بالوقت', `تأخرت ${f.n[1]}، ولم تُنفذ ${f.n[2]}`, versus(f.time, was('time'), 'أمس')],
    d.strength > 0 ? [f.fit, 'جاهزية الطلاب', `${f.ready} جاهز من ${d.strength}${f.hospital ? `، وفي المستشفى ${f.hospital}` : ''}`, y?.strength ? versus(f.fit, y.fit, 'أمس') : ''] : [null, 'طلاب الاستراحات', '', '', String(f.rest)],
    full ? [f.level, 'مستوى اليوم', f.level == null ? 'لا بيانات' : grade(f.level)[1], versus(f.level, y?.level, 'أمس')] : [null, 'متوسط زمن النوبة', f.mean == null ? 'لم يُسجل انتهاء أي نوبة' : count(f.mean, W.min), y?.mean != null && f.mean != null ? `أمس ${count(y.mean, W.min)}` : '', f.mean == null ? '-' : `${f.mean}د`]]);
}
/* التأخر المسموح يُكتب «في الوقت»، والتفصيل بالدقائق في ملف Excel */
const shiftSays = r => { const [tone, text] = shiftState(r), n = r && lateBy(r.data); return [tone !== 'good' ? text : n == null ? 'نُفذت' : n > 0 ? 'في الوقت' : text, { good: 't-green', warn: 't-yellow', bad: 't-red' }[tone]]; };
/* السرايا اليوم: من في استراحة من كل سرية. تحتاج جدول الطلاب لمعرفة سرية الطالب */
function dayCompanies(d) {
  const C = d.companies, list = App.schema.students; if (!C || !list?.length || !d.strength) return [];
  const of = b => { const s = list.find(s => String(s.number) === String(b.number) && s.name === b.name) || list.find(s => s.name === b.name); return s && companyKey(s.company); }, away = awayOf(d.on_break).all.map(b => [of(b), b]);
  return C.list.map(([k, label]) => { const size = C.counts[k] ?? 0, who = away.filter(a => a[0] === k).map(a => a[1]), hospital = who.filter(b => b.hospital).length; return { k, label, size, who, hospital, rest: who.length - hospital, fit: pct(size - who.length, size) }; }).filter(c => c.size);
}
const dayDone = d => { const secs = App.schema.sections; return ['lectures', 'sports', 'meals', 'rest', 'open'].filter(k => secs[k]).map(k => [secs[k], d.records.filter(r => r.section === k)]).filter(([, rs]) => rs.length); };
const dayNote = rows => `وقت التنفيذ متوسط البداية والانتهاء.${rows.some(x => x.r?.data.actual && !x.r.data.ended) ? ' النوبة التي لم يُسجل انتهاؤها يُكتب وقت بدايتها ويبقى زمنها فارغًا.' : ''} ${rows.some(x => overnight(x.r?.data)) ? 'النوبة الممتدة إلى اليوم التالي، مثل نوبة النوم، يُكتب وقت بدايتها ولا تدخل في متوسط زمن النوبة. ' : ''}التأخر حتى ${count(App.brand.late, W.min)} يُعد في الوقت.`;
function dayPaper(d, items, before, full) {
  const key = 'd' + d.date, max = Math.max(1, ...items.map(x => overnight(x.r?.data) ? 0 : took(x.r?.data) || 0)), comps = dayCompanies(d), away = awayOf(d.on_break), did = dayDone(d), ix = d.indexes.filter(i => i.value != null), unseen = d.indexes.filter(i => i.value == null).map(i => i.label);
  const line = x => { const t = x.r?.data || {}, m = took(t); return [x.name, clock(doneTime(t)), m == null ? '' : bar(overnight(t) ? 0 : m / max * 100, span(m), shiftState(x.r)[0]), shiftSays(x.r), [t.contents, t.notes].filter(Boolean).join('\n')]; };
  const page = paper(banner(full || App.schema.pages.daily.label, `${dayName(d.date)} ${hijri(d.date)}`), dayTiles(d, before, items, full),
    sheets(part('النوبات والزمن المنقضي', ruled([['النوبة', 17, 'nm'], ['وقت التنفيذ', 10, 'v'], ['الزمن المنقضي', 25, 'tx'], ['الحالة', 14, 'st'], ['ملاحظات', 34, 'tx note']], items.map(line)), h('p', { class: 'pr-k' }, digits(dayNote(items)))), ['النوبات', SHIFT_HEAD, items.map(x => [x.name, ...shiftRow(x.r)])]),
    pair(comps.length > 0 && sheets(part('الجاهزية حسب السرية', ruled([['السرية', 26, 'nm'], ['طلاب الاستراحات', 22, 'v'], ['المستشفى', 21, 'v'], ['الجاهزون', 31, 'tx']], comps.map(c => [c.label, `${c.rest} من ${c.size}`, String(c.hospital), bar(c.fit, `${c.fit}%`, 'good')])), d.partial > 0 && h('p', { class: 'pr-k' }, digits(`لا يشمل من هم في تدريب جزئي، وعددهم ${d.partial}.`))), ['السرايا', ['السرية', 'القوة', 'طلاب الاستراحات', 'المستشفى', 'النسبة %'], comps.map(c => [c.label, c.size, c.rest, c.hospital, c.fit])]),
      full && ix.length > 0 && sheets(part('مستوى كل جانب من 100', ruled([['الجانب', 34, 'nm'], ['المستوى', 42, 'tx'], ['التقدير', 24, '']], ix.map(i => [i.label, bar(i.value, String(i.value), barTone(i.value)), grade(i.value)[1]])), unseen.length > 0 && h('p', { class: 'pr-k' }, `لم يُسجل: ${unseen.join('، ')}.`)), ['مستوى الجوانب', ['الجانب', 'من 100', 'التقدير'], d.indexes.map(i => [i.label, toned(i.value), i.value == null ? 'لم يُسجل' : grade(i.value)[1]])])),
    did.length > 0 && sheets(part('ما نُفذ اليوم', ruled([['القسم', 20, 'nm'], ['التفاصيل', 80, 'tx']], did.map(([s, rs]) => [s.label, describe(s.key, rs)]))), ['ما نُفذ اليوم', ['القسم', 'التفاصيل'], did.map(([s, rs]) => [s.label, describe(s.key, rs)])]),
    [['طلاب الاستراحات', away.rest, 'until'], ['المستشفى', away.hospital, 'hospital']].map(([title, list, end]) => list.length > 0 && sheets(part(title, ruled([['الطالب', 40, 'nm'], ['الحالة', 40, 'tx'], ['حتى', 20, '']], list.map(b => [whoIs(b), b.injury, shortDate(b[end])]))), [title, ['الرقم', 'الاسم', 'الفصيل', 'الحالة', 'حتى'], list.map(b => [String(b.number ?? ''), b.name, b.platoon, b.injury, b[end]])])),
    noteBox(key));
  /* صفوف أقصر ليبقى التقرير في صفحة واحدة */
  if (items.length > 8) page.classList.add('tight');
  return page;
}

/* ---------- التقرير التفاعلي على الشاشة ---------- */
const board = (head, tls, ...body) => h('div', { class: 'rp noprint' }, head, tls, body);
/* أيام الأسبوع في الترويسة، وكل يوم يفتح تقريره */
const dayTabs = (date, go) => h('div', { class: 'dt' }, Array.from({ length: 7 }, (_, i) => addDays(date, i - asDate(date).getDay())).map(x => h('button', { type: 'button', 'aria-pressed': x === date, disabled: x > today(), onclick: () => x !== date && go(x) }, dayName(x), h('small', {}, hijriDay(x)))));
const awayText = b => `${b.injury}، ${b.hospital ? `في المستشفى حتى ${shortDate(b.hospital)}` : `حتى ${shortDate(b.until)}`}`;
function dayBoard(d, items, before, full, go) {
  const f = dayFigures(d), max = Math.max(1, ...items.map(x => overnight(x.r?.data) ? 0 : took(x.r?.data) || 0)), comps = dayCompanies(d), did = dayDone(d), un = items.length - f.all;
  const rows = items.map(x => {
    const t = x.r?.data || {}, tone = shiftState(x.r)[0] || 'wait', m = took(t), more = [t.contents && ['مكونات النوبة', t.contents], t.notes && ['ملاحظات', t.notes]].filter(Boolean), info = h('div', { class: 'mo', hidden: tone === 'good' || !more.length }, more.map(([l, v]) => h('p', {}, h('b', {}, l + ': '), digits(v))));
    const b = h(more.length ? 'button' : 'div', { class: 'sh', ...(more.length ? { type: 'button', 'aria-expanded': !info.hidden, onclick: () => { info.hidden = !info.hidden; b.setAttribute('aria-expanded', !info.hidden); } } : {}) },
      h('span', { class: 'nm' }, h('b', {}, x.name), h('small', {}, t.actual ? digits(t.ended ? `من ${t.actual} إلى ${t.ended}` : `بدأت ${t.actual}`) : ''), more.length > 0 && h('small', { class: 'has' }, 'عرض الملاحظات')), h('time', {}, clock(doneTime(t))), h('span', { class: 'br' }, m > 0 && !overnight(t) && h('i', { class: tone, style: { width: m / max * 70 + '%' } }), h('span', {}, digits(span(m)))), h('b', { class: 'tg ' + tone }, digits(shiftSays(x.r)[0])));
    return { tone, el: h('div', {}, b, info) };
  });
  const none = h('p', { class: 'soft', hidden: true }, 'لا نوبات بهذه الحالة في هذا اليوم.');
  const chips = h('div', { class: 'cp' }, [['', 'الكل', items.length], ...SCORE.map(([k, l], i) => [k, l, f.n[i]]), un > 0 && ['wait', 'لم تُسجل', un]].filter(Boolean).map(([k, l, n]) => h('button', { type: 'button', class: k || 'all', 'aria-pressed': !k, onclick: e => { for (const c of chips.children) c.setAttribute('aria-pressed', c === e.currentTarget); let any = 0; for (const r of rows) { r.el.hidden = Boolean(k) && r.tone !== k; any += !r.el.hidden; } none.hidden = any > 0; } }, `${l} ${digits(n)}`)));
  const force = comps.map(c => h('details', { class: 'fc', open: c.who.length > 0 && c.who.length < 6 }, h('summary', {}, h('span', { class: 'ln' }, h('b', {}, c.label), h('strong', {}, digits(c.fit + '%'))), h('span', { class: 'mt' }, h('i', { style: { width: c.fit + '%' } })), h('span', { class: 'ln' }, h('span', {}, digits(`القوة ${c.size}`)), h('span', {}, digits(`طلاب الاستراحات ${c.rest}، المستشفى ${c.hospital}`)))), h('ul', {}, c.who.length ? c.who.map(b => h('li', {}, h('b', {}, digits(whoIs(b))), h('span', {}, digits(awayText(b))))) : h('li', { class: 'soft' }, 'لا أحد في استراحة.'))));
  const plain = !comps.length && d.on_break.length > 0 && h('ul', { class: 'fc' }, d.on_break.map(b => h('li', {}, h('b', {}, digits(whoIs(b))), h('span', {}, digits(awayText(b))))));
  const levels = full && h('div', {}, h('h2', {}, 'مستوى كل جانب من 100'), d.indexes.map(i => h('div', { class: 'as' }, h('b', {}, i.label), h('u', {}, i.value > 0 && h('i', { class: barTone(i.value), style: { width: i.value + '%' } })), h('b', {}, i.value == null ? '' : digits(i.value)))), d.indexes.some(i => i.value == null) && h('p', { class: 'soft' }, 'الجانب الفارغ لم يُسجل في هذا اليوم.'));
  const people = (force.length > 0 || plain) && h('div', {}, h('h2', {}, 'الجاهزية وطلاب الاستراحات والمستشفى'), force, plain, d.partial > 0 && h('p', { class: 'soft' }, digits(`في تدريب جزئي: ${d.partial}`)));
  return board(banner(full || App.schema.pages.daily.label, `${dayName(d.date)} ${hijri(d.date)}`, dayTabs(d.date, go)), dayTiles(d, before, items, full),
    h('div', { class: 'bx' }, h('div', { class: 'rw' }, h('h2', {}, 'النوبات والزمن المنقضي'), chips), rows.map(r => r.el), none, h('p', { class: 'soft' }, digits(dayNote(items)))),
    (people || levels) && h('div', { class: 'bx tn tw' }, people, levels),
    did.length > 0 && h('div', { class: 'bx' }, h('h2', {}, 'ما نُفذ اليوم'), did.map(([s, rs]) => h('div', { class: 'dn' }, h('b', {}, icon(s.icon), s.label), h('p', {}, digits(describe(s.key, rs)))))));
}
function weekBoard(w, x, open) {
  const comps = x.breaks ? weekCompanies(x) : [], n = scoreOf(x.shifts || []);
  return board(banner(App.schema.pages.week.label, `${weekSpan(w)}، الأيام المعتمدة ${digits(w.approved)} من 7`), weekTiles(w, x, () => whyOverall(w)),
    x.shifts?.length > 0 && h('div', { class: 'bx' }, h('div', { class: 'rw' }, h('h2', {}, 'تنفيذ النوبات في كل يوم'), legend(n)), stacked(weekScores(w, x), open), open && h('p', { class: 'soft' }, 'اضغط أي يوم لتفتح تقريره.')),
    comps.length > 0 && h('div', { class: 'bx tn' }, h('h2', {}, 'السرايا هذا الأسبوع'), h('div', { class: 'cg' }, comps.map(c => h('div', { class: 'fc' }, h('span', { class: 'ln' }, h('b', {}, c.c), h('strong', {}, digits(c.fit + '%'))), h('span', { class: 'mt' }, h('i', { style: { width: c.fit + '%' } })), h('span', { class: 'ln' }, h('span', {}, digits(`طلاب الاستراحات ${c.who} من ${c.size}`)), h('span', {}, digits(`مجموع الأيام ${c.days}`))))))));
}
