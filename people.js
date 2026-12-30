'use strict';
/* رابط ملف الطالب لمن يفتح ملفات الطلاب، واسمه فقط لغيره */
const studentLink = (id, name) => App.schema.can.students ? h('a', { class: 'link', href: '#/student/' + id }, name) : h('b', {}, name);
/* ---------- الطلاب ومؤشر الخطر والعودة للتدريب ---------- */
const RISK = { high: ['bad', 'خطر مرتفع'], medium: ['warn', 'يحتاج انتباه'], low: ['good', 'منخفض'] };
const riskChip = r => r ? chip(RISK[r.level][0] + ' dotty', RISK[r.level][1]) : chip('', 'خارج القوة');
const RISK_NOTE = 'المؤشر تقدير أولي من تكرار الاستراحات وحِمل التدريب والراحة، ليساعد المدرب على الانتباه المبكر. القرار الطبي للعيادة.';

/* سرية الطالب مهما كُتب اسمها، وما لا يُعرف: other. مثلها companyKey في الخادم */
const COMPANIES = ['abubakr', 'omar', 'othman'].map((k, i) => [k, COMPANY_NAMES[i]]);
const COMPANY_WORDS = { 'ابوبكر': 'abubakr', 'ابيبكر': 'abubakr', 'ابوبكرالصديق': 'abubakr', 'عمر': 'omar', 'عمربنالخطاب': 'omar', 'عثمان': 'othman', 'عثمانبنعفان': 'othman' };
/* نقاط المؤشر كما يحسبها الخادم في stats.ts */
const riskBasis = () => dialog('كيف يُحسب مؤشر خطر الإصابة؟', h('div', { class: 'body whys' }, h('p', {}, 'لكل طالب نقاط من 100، تُجمع تلقائيًا من السجلات. كلما زادت احتاج الطالب إلى انتباه أكثر.'),
  h('ul', {}, [['استراحة واحدة في آخر 60 يومًا', 20], ['استراحتان', 40], ['ثلاث استراحات أو أكثر', 55], ['تكررت الإصابة نفسها', 15], ['لم يكمل خطة العودة للتدريب', 10], ['حِمل تدريبي عالٍ في آخر 3 أيام', 15], ['راحة ناقصة في آخر 3 أيام', 15]].map(([t, n]) => h('li', {}, t, h('b', {}, `+${n}`)))),
  h('h3', {}, 'المستوى'), h('ul', {}, [['low', 'أقل من 30'], ['medium', 'من 30 إلى 59'], ['high', '60 فأكثر']].map(([k, t]) => h('li', {}, t, chip(RISK[k][0] + ' dotty', RISK[k][1])))),
  h('p', { class: 'soft' }, 'الحِمل والراحة يُحسبان للدفعة كلها، فوحدهما لا يرفعان طالبًا عن «منخفض». وإن لم تُسجل استراحات ظهر الجميع «منخفض». الأوزان تقديرية ويراجعها المختص، والقرار الطبي للعيادة.')));
function companyKey(name) {
  const words = String(name || '').replace(/[\u064b-\u0652\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').split(/[^\p{L}]+/u).filter(Boolean).map(w => w === 'ابن' ? 'بن' : w);
  if (/^(ال)?سريه$/.test(words[0] || '')) words.shift();
  return COMPANY_WORDS[words.join('')] || 'other';
}
function countCompanies(list) { const out = { abubakr: 0, omar: 0, othman: 0, other: 0 }; for (const s of list) if (s.active) out[companyKey(s.company)]++; return out; }

async function studentsPage() {
  const all = await api('GET', 'people'), st = STATE.people ||= { q: '', risk: '', company: '', state: '', page: 0 }, can = App.schema.can, extra = App.schema.student_fields || [], SIZE = 100;
  const NONE = '\0', body = h('tbody'), head = h('tr'), info = h('p', { class: 'soft' }), bar = h('div', { class: 'selbar' }), pages = h('div'), picked = new Set(), edits = new Map(); let editing = false;
  const columns = [...BASE, ...extra.map(f => ['f:' + f.key, f.label])], value = (s, k) => edits.get(s.id)?.[k] ?? (k.startsWith('f:') ? s.extra?.[k.slice(2)] || '' : s[k]);
  const n = l => all.filter(s => s.risk?.level === l).length;
  const shown = () => all.filter(s => (!st.q || latin(`${s.number} ${s.name} ${unitOf(s)} ${extra.map(f => s.extra?.[f.key] || '').join(' ')}`).includes(latin(st.q))) && (!st.risk || s.risk?.level === st.risk) && (!st.company || (st.company === NONE ? !s.company : st.company.startsWith('k:') ? companyKey(s.company) === st.company.slice(2) : s.company === st.company)) && (!st.state || (st.state === 'on') === !!s.active)).sort((a, b) => st.risk ? b.risk.score - a.risk.score : 0);
  /* الطالب كما يستلمه الخادم، مع ما تغيّر منه */
  const full = (s, ch = {}) => ({ id: s.id, number: latin(ch.number ?? s.number).trim(), name: (ch.name ?? s.name).trim(), company: (ch.company ?? s.company).trim(), platoon: (ch.platoon ?? s.platoon).trim(), active: ch.active ?? !!s.active, extra: Object.fromEntries(extra.map(f => [f.key, (ch['f:' + f.key] ?? s.extra?.[f.key] ?? '').trim()]).filter(([, v]) => v)) });
  const done = async (msg, back) => { delete box.dataset.dirty; toast(msg, false, '', back); App.schema = await api('GET', 'schema'); refresh(); };
  const put = rows => api('PUT', 'students', { rows });
  /* عمود واحد يُكتب لكل المحددين، ويبقى ما كُتب فيه وهو يحدد غيرهم */
  const fillable = columns.filter(([k]) => !['number', 'name'].includes(k)), fillText = h('input', { placeholder: 'اكتب القيمة', 'aria-label': 'القيمة' }), fillQuick = h('div'), fillKey = h('select', { 'aria-label': 'العمود', onchange: () => { fillText.value = ''; fillFor(); } }, fillable.map(([k, l]) => h('option', { value: k }, l)));
  const fillFor = () => { const k = fillKey.value; fillText.maxLength = LIMIT(k); fillText.setAttribute('list', 'hint-' + k); fillQuick.replaceChildren(quickValues(k, all, fillText)); };
  const fill = h('form', { class: 'fill', onsubmit: e => { e.preventDefault(); act(e, async () => {
    const k = fillKey.value, label = fillable.find(c => c[0] === k)[1], v = fillText.value.trim(), sel = all.filter(s => picked.has(s.id));
    if (!v && !await confirmBox(`مسح «${label}»؟`, `الخانة فارغة، فيُمسح ما كُتب في هذا العمود للمحددين: ${count(sel.length, STU)}.`, 'مسح')) return;
    if (editing) { for (const s of sel) edits.set(s.id, { ...edits.get(s.id), [k]: v }); draw(); return; }
    const was = new Map(sel.map(s => [s.id, value(s, k)]).filter(([, t]) => t));
    await put(sel.map(s => full(s, { [k]: v })));
    /* يرجع ما مُسح لمن بقيت خانته فارغة */
    const back = !v && was.size ? undoable(`عمود ${label}`, async () => { const rows = (await api('GET', 'people')).filter(s => was.has(s.id) && !(k.startsWith('f:') ? s.extra?.[k.slice(2)] : s[k])).map(s => full(s, { [k]: was.get(s.id) })); if (rows.length) await put(rows); renewed(true); }) : null;
    await done(v ? `كُتب «${v}» في عمود «${label}» لـ ${count(sel.length, STU)}` : `مُسح «${label}» من ${count(sel.length, STU)}`, back);
  }); } }, h('b', {}, 'كتابة للمحددين'), fillKey, fillText, btn('كتابة', null, { type: 'submit', cls: 'small main' }), fillQuick);
  const drawBar = () => {
    const list = shown(), every = list.length > 0 && list.every(s => picked.has(s.id)), sel = all.filter(s => picked.has(s.id)), k = sel.length;
    const allBox = h('input', { type: 'checkbox', checked: every, 'aria-label': 'تحديد الكل', onchange: e => { list.forEach(s => e.target.checked ? picked.add(s.id) : picked.delete(s.id)); e.target.blur(); draw(); } }); allBox.indeterminate = !every && k > 0;
    bar.classList.toggle('on', k > 0 || editing); box.toggleAttribute('data-dirty', k > 0 || editing);
    bar.replaceChildren(...[h('label', { class: 'check' }, allBox, k ? `المحدد: ${k}` : 'تحديد الكل'),
      k > 0 && !editing && fillable.length > 1 && btn('تعديل عدة أعمدة', () => bulk(sel), { cls: 'small' }), k > 0 && !editing && btn(sel.some(s => s.active) ? 'إخراج من القوة' : 'إعادة إلى القوة', e => act(e, async () => { const on = !sel.some(s => s.active); await put(sel.map(s => full(s, { active: on }))); await done(on ? 'أُعيدوا إلى القوة' : 'أُخرجوا من القوة'); }), { cls: 'small' }),
      k > 0 && !editing && btn('حذف المحدد', e => sure(e, [`حذف ${count(k, STU)}؟`, 'من له استراحات مسجلة يبقى في الجدول خارج القوة.', 'حذف'], async () => { const r = await api('POST', 'students/delete', { ids: sel.map(s => s.id) }); await done([r.deleted && `حُذف ${count(r.deleted, STU)}`, r.kept && `بقي ${count(r.kept, STU)} خارج القوة لوجود استراحات`].filter(Boolean).join('، و'), undoDelete(r, count(k, STU))); }), { cls: 'small danger' }),
      editing ? [btn(edits.size ? `حفظ التعديلات (${edits.size})` : 'حفظ التعديلات', e => act(e, async () => { if (edits.size) await put([...edits].map(([id, ch]) => full(all.find(s => s.id === id), ch))); await done('حُفظت التعديلات'); }), { cls: 'small main', disabled: !edits.size }), btn('إنهاء دون حفظ', async () => { if (!edits.size || await confirmBox('إنهاء دون حفظ؟', 'التعديلات التي كتبتها في الجدول ستُفقد.', 'إنهاء دون حفظ')) { edits.clear(); editing = false; draw(); } }, { cls: 'small ghost' })]
        : btn('تعديل الجدول', () => { editing = true; draw(); }, { cls: 'small rare', icon: 'table' }), !editing && btn('أعمدة الجدول', () => columnsDialog(extra), { cls: 'small rare', icon: 'gear' }), k > 0 && fill].flat().filter(Boolean));
  };
  const draw = () => {
    const rows = shown(), tick = can.roster;
    info.textContent = `المعروض: ${rows.length}`;
    head.replaceChildren(...[tick && h('th', {}), h('th', { title: 'التعداد' }, 'ت'), ...columns.map(([, l]) => h('th', {}, l)), !editing && h('th', {}, 'مؤشر الخطر'), h('th', {}, 'الحالة')].filter(Boolean));
    pages.replaceChildren(...[pager(st, rows.length, SIZE, draw)].filter(Boolean));
    body.replaceChildren(...rows.slice(st.page * SIZE, (st.page + 1) * SIZE).map((s, i) => h('tr', { class: editing ? '' : 'click', onclick: e => { if (!editing && !e.target.closest('a,button,input,label')) location.hash = '#/student/' + s.id; } },
      tick && h('td', { class: 'pick1' }, h('input', { type: 'checkbox', checked: picked.has(s.id), 'aria-label': `تحديد ${s.name}`, onchange: e => { e.target.checked ? picked.add(s.id) : picked.delete(s.id); e.target.blur(); drawBar(); } })),
      cell('ت', h('bdi', { class: 'num soft' }, st.page * SIZE + i + 1)),       // ترتيب المعروض، لا رقم محفوظ للطالب
      columns.map(([k, l]) => editing ? h('td', { 'data-l': l }, h('input', { value: value(s, k), dir: 'auto', class: k === 'name' ? 'nm' : k === 'number' ? 'num' : '', 'aria-label': `${l}: ${s.name}`, maxlength: LIMIT(k), list: ['number', 'name'].includes(k) ? null : 'hint-' + k, oninput: e => { edits.set(s.id, { ...edits.get(s.id), [k]: e.target.value }); clearTimeout(draw.t); draw.t = setTimeout(drawBar, 150); } }))
        : cell(l, k === 'name' ? h('a', { class: 'link', href: '#/student/' + s.id }, s.name) : k === 'number' && !s.number ? h('span', { class: 'soft' }, 'لم يُضف') : h('bdi', {}, value(s, k)))),
      !editing && cell('مؤشر الخطر', riskChip(s.risk)), cell('الحالة', !s.active ? 'خارج القوة' : s.resting ? 'في استراحة' : s.stage != null ? `عودة: ${App.schema.stages[s.stage]}` : 'تدريب كامل'))));
    if (tick) drawBar();
  };
  function bulk(sel) {
    const f = h('form', { onsubmit: e => { e.preventDefault(); act(e, async () => { const ch = Object.fromEntries(Object.entries(formOf(f)).filter(([, v]) => v.trim())); if (!Object.keys(ch).length) throw new Error('اكتب قيمة واحدة على الأقل'); await put(sel.map(s => full(s, ch))); d.close(); await done('حُفظت التعديلات'); }); } },
      h('p', { class: 'gap' }, `يُكتب لـ ${count(sel.length, STU)}. الخانة التي تتركها فارغة لا تتغير.`), h('div', { class: 'form' }, columns.filter(([k]) => !['number', 'name'].includes(k)).map(([k, l]) => input(l, k, 'text', { required: false, maxlength: LIMIT(k), list: 'hint-' + k }))), h('footer', {}, btn('حفظ', null, { type: 'submit', cls: 'main' }))), d = dialog('تعديل عدة أعمدة', f);
  }
  const tiles = [['high', 'خطر مرتفع'], ['medium', 'يحتاج انتباه'], ['low', 'منخفض']].map(([k, l]) => h('button', { type: 'button', class: 'tile ' + RISK[k][0], 'aria-pressed': st.risk === k, onclick: e => { st.risk = st.risk === k ? '' : k; st.page = 0; tiles.forEach(t => t.setAttribute('aria-pressed', false)); e.currentTarget.setAttribute('aria-pressed', st.risk === k); draw(); } }, h('b', {}, n(k)), l));
  /* السرايا الثلاث بأي كتابة، ثم ما كُتب بغير أسمائها */
  const odd = [...new Set(all.map(s => s.company).filter(c => c && companyKey(c) === 'other'))], comps = [...COMPANIES.map(([k, l]) => ['k:' + k, l]), ...odd.map(c => [c, c]), all.some(s => !s.company) && [NONE, 'دون سرية'], (odd.length > 0 || st.company === 'k:other') && ['k:other', 'دون سرية أو باسم مختلف']].filter(Boolean);
  const pick = (label, key, list) => h('label', {}, label, h('select', { onchange: e => { st[key] = e.target.value; st.page = 0; draw(); } }, [['', 'الكل'], ...list].map(([v, l]) => h('option', { value: v, selected: v === (st[key] || '') }, l))));
  const search = h('input', { type: 'search', value: st.q, oninput: e => { st.q = e.target.value.trim(); st.page = 0; draw(); } });
  const box = h('section', {}, all.length ? [h('div', { class: 'filters' }, h('label', {}, 'بحث', search), !st.only && pick('السرية', 'company', comps), !st.only && all.some(s => !s.active) && pick('الحالة', 'state', [['on', 'على القوة'], ['off', 'خارج القوة']]), info), can.roster && bar,
    h('div', { class: 'scroll' }, h('table', { class: 'stack sheet' }, h('thead', {}, head), body)), pages, can.roster && fillable.map(([k]) => hintList(k, all))]
    : can.roster ? h('div', { class: 'start' }, h('div', { class: 'orb' }, icon('people')), h('h2', {}, 'ابدأ بإضافة الطلاب'), h('p', {}, 'اختر كشف الأسماء بأي صيغة: Excel أو Word أو PDF أو صورة، ويُرتب لك تلقائيًا.'), btn('استيراد من ملف', () => importDialog(all), { icon: 'upload', cls: 'main big' })) : h('p', { class: 'empty' }, 'لم تُضف أسماء الطلاب بعد.'));
  fillFor(); draw();
  /* من مربع قوة الدفعة: أسماء السرية وحدها */
  if (st.only) { const label = COMPANIES.find(c => 'k:' + c[0] === st.company)?.[1]; return [h('div', { class: 'head' }, h('div', {}, h('h1', {}, label ? `سرية ${label}` : 'دون سرية أو باسم مختلف'), h('p', {}, `على القوة: ${all.filter(s => s.active && 'k:' + companyKey(s.company) === st.company).length}`)), btn('كل الطلاب', () => { STATE.people = null; refresh(); }, { icon: 'people' })), box]; }
  return [h('div', { class: 'head' }, h('div', {}, h('h1', {}, App.schema.pages.students.label), h('p', {}, `على القوة: ${all.filter(s => s.active).length}`)),
    can.roster && [btn('إضافة طالب', () => editStudent(null), { icon: 'plus' }), btn('استيراد من ملف', () => importDialog(all), { icon: 'upload', cls: 'main' })]),
  all.length > 0 && [h('div', { class: 'tiles' }, tiles), h('p', { class: 'soft gap' }, RISK_NOTE, ' ', h('button', { type: 'button', class: 'link', onclick: riskBasis }, 'كيف يُحسب؟'))], box];
}
/* أعمدة إضافية يختارها المستخدم: إضافة وتسمية وحذف */
function columnsDialog(fields) {
  const list = h('div', { class: 'collist' }), add = f => { const i = h('input', { value: f.label || '', maxlength: 40, required: true, 'aria-label': 'اسم العمود' }), row = h('div', { 'data-key': f.key }, i, btn('', async () => { if (!f.key || await confirmBox(`حذف عمود «${f.label}»؟`, 'يُحذف معه كل ما كُتب فيه لجميع الطلاب. يُنفذ عند الحفظ.', 'حذف العمود')) { const at = row.nextElementSibling; row.remove(); d.dispatchEvent(new Event('input')); removed('حُذف العمود من القائمة', `عمود ${i.value || f.label || 'جديد'}`, () => list.insertBefore(row, at?.parentElement === list ? at : null), list); } }, { icon: 'close', cls: 'ghost', title: 'حذف العمود' })); list.append(row); return i; };
  const f = h('form', { onsubmit: e => { e.preventDefault(); act(e, async () => { const gone = fields.filter(x => ![...list.children].some(r => r.dataset.key === x.key)), r = await api('PUT', 'students/fields', { fields: [...list.children].map(r => ({ ...(r.dataset.key ? { key: r.dataset.key } : {}), label: r.firstChild.value.trim() })) }); d.close(); toast('حُفظت الأعمدة', false, gone.length ? `حُذف ${gone.map(x => x.label).join('، ')}` : '', undoDelete(r, gone.map(x => `عمود ${x.label}`).join('، '))); App.schema = await api('GET', 'schema'); refresh(); }); } },
    h('p', { class: 'gap' }, 'الرقم العسكري والاسم والسرية والفصيل أعمدة ثابتة. أضف ما تحتاجه معها، مثل الرتبة أو الهاتف. يراها كل من له صلاحية فتح الطلاب.'), list, btn('إضافة عمود', () => add({}).focus(), { icon: 'plus' }), h('footer', {}, btn('حفظ', null, { type: 'submit', cls: 'main' })));
  fields.forEach(add); const d = dialog('أعمدة جدول الطلاب', f);
}
function editStudent(s) {
  const active = h('input', { type: 'checkbox', checked: s ? !!s.active : true }), extra = App.schema.student_fields || [];
  const company = input('السرية', 'company', 'text', { value: s?.company, required: false, maxlength: LIMIT('company'), placeholder: 'اختر أو اكتب', autocomplete: 'off' }), unit = h('div', { class: 'unit1' }, company, quickValues('company', App.schema.students || [], $('input', company)));
  const f = h('form', { onsubmit: e => { e.preventDefault(); act(e, async () => {
    const v = formOf(f), row = { number: latin(v.number).trim(), name: v.name, company: v.company, platoon: v.platoon, extra: Object.fromEntries(extra.map(x => [x.key, v['f:' + x.key].trim()]).filter(([, t]) => t)) };
    if (s) await api('PUT', 'students/' + s.id, { ...row, active: active.checked }); else { const r = await api('POST', 'students', { rows: [row] }); if (!r.added) throw new Error('الرقم مستخدم لطالب آخر'); }
    d.close(); toast(s ? 'حُفظت بيانات الطالب' : 'أُضيف الطالب', false, [v.name.trim(), v.company.trim()].filter(Boolean).join('، ')); App.schema = await api('GET', 'schema'); refresh();
  }); } },
    h('div', { class: 'form' }, !s && unit, input('الرقم العسكري', 'number', 'text', { value: s?.number, required: false, placeholder: 'يمكن إضافته لاحقًا' }), input('الاسم', 'name', 'text', { value: s?.name }), s && unit, input('الفصيل', 'platoon', 'text', { value: s?.platoon, required: false }), extra.map(x => input(x.label, 'f:' + x.key, 'text', { value: s?.extra?.[x.key], required: false, maxlength: 200 })), s && h('label', { class: 'check' }, active, 'على القوة')),
    h('footer', {}, btn('حفظ', null, { type: 'submit', cls: 'main' }), s && btn('حذف الطالب', e => sure(e, [`حذف ${s.name}؟`, 'إن كانت له استراحات مسجلة يبقى في الجدول خارج القوة.', 'حذف الطالب'], async () => { const r = await api('POST', 'students/delete', { ids: [s.id] }); d.close(); toast(r.deleted ? 'حُذف الطالب' : 'أصبح خارج القوة', false, r.deleted ? s.name : `${s.name} له استراحات مسجلة، فلم يُحذف`, undoDelete(r, s.name)); App.schema = await api('GET', 'schema'); if (r.deleted && location.hash.startsWith('#/student/')) location.hash = '#/students'; else refresh(); }), { cls: 'danger' })));
  const d = dialog(s ? 'تعديل طالب' : 'إضافة طالب', f);
}

/* ---------- ملف الطالب ---------- */
async function studentPage(id) {
  const p = await api('GET', 'people/' + id), s = p.student, stages = App.schema.stages, A = { approve: 'انتقل إلى', back: 'أُعيد إلى', request: 'طُلب الانتقال من', refuse: 'رُفض الانتقال من' };
  const events = [...p.breaks.map(b => ({ at: b.date, cls: 'bad', t: `استراحة: ${b.data.injury}`, d: `${count(b.data.days, W.day)}، السبب المرجح: ${b.data.cause}`, r: b })), ...p.log.map(l => ({ at: l.at, cls: l.action === 'approve' ? 'good' : 'warn', t: `${A[l.action]} «${stages[l.stage]}»`, d: `${l.who}${l.note ? '. ' + l.note : ''}` }))].sort((a, b) => b.at.localeCompare(a.at));
  return [h('div', { class: 'head' }, h('div', {}, h('h1', {}, s.name), h('p', {}, [s.number ? `الرقم العسكري ${s.number}` : 'لم يُضف رقمه العسكري', unitOf(s), ...(App.schema.student_fields || []).map(f => s.extra?.[f.key] && `${f.label}: ${s.extra[f.key]}`)].filter(Boolean).join('، '))), btn('طباعة', () => print(), { icon: 'print', cls: 'noprint' }),
    App.schema.sections.breaks.can_add && btn('تسجيل استراحة', () => openRecord(App.schema.sections.breaks, null, { student_id: s.id }), { icon: 'plus' }), App.schema.can.roster && btn('تعديل البيانات', () => editStudent(s), { cls: 'main' })),
  h('div', { class: 'two half' }, h('section', {}, h('h2', {}, 'مؤشر خطر الإصابة'), p.risk ? [h('div', { class: 'riskbox' }, ring(p.risk.score, 'المؤشر'), riskChip(p.risk)), p.risk.reasons.length ? h('ul', { class: 'why' }, p.risk.reasons.map(r => h('li', {}, r))) : h('p', {}, 'لا توجد عوامل خطر مسجلة.')] : h('p', {}, 'الطالب خارج القوة.'), h('p', { class: 'soft' }, RISK_NOTE, ' ', h('button', { type: 'button', class: 'link', onclick: riskBasis }, 'كيف يُحسب؟'))),
    h('section', {}, h('h2', {}, App.schema.pages.returns.label), p.plan ? planCard(p.plan, true) : h('p', { class: 'empty' }, 'لا توجد خطة عودة مفتوحة.'))),
  h('section', {}, h('h2', {}, 'سجل الطالب'), events.length ? h('ol', { class: 'tl' }, events.map(e => h('li', { class: e.cls }, h('span', { class: 'soft' }, shortDate(e.at.slice(0, 10))), h('div', {}, e.r ? h('button', { class: 'link', onclick: () => openRecord(App.schema.sections.breaks, e.r) }, e.t) : h('b', {}, e.t), h('p', {}, e.d))))) : h('p', { class: 'empty' }, 'لا توجد استراحات مسجلة لهذا الطالب.'))];
}

/* ---------- العودة للتدريب ---------- */
function planCard(p, solo) {
  const stages = App.schema.stages, sup = App.schema.can.supervise, train = App.schema.can.request;
  const go = (action, note) => api('POST', 'returns/' + p.record_id, { action, note, stage: p.stage }).then(() => { toast({ approve: `انتقل ${p.name} إلى ${stages[p.stage + 1]}`, request: 'أُرسل الطلب إلى المشرف', back: `أُعيد ${p.name} إلى ${stages[p.stage - 1]}`, refuse: 'رُفض الطلب' }[action]); refresh(); });
  return h('div', { class: 'plan' + (p.requested_by ? ' asked' : '') }, !solo && h('div', {}, studentLink(p.student_id, p.name), h('span', { class: 'soft' }, ` ${p.number}`)), h('p', {}, p.injury),
    h('ol', { class: 'steps', 'aria-label': `المرحلة ${stages[p.stage]}` }, stages.map((x, i) => h('li', { class: i < p.stage ? 'done' : i === p.stage ? 'cur' : '' }, x))),
    p.resting ? h('p', { class: 'soft' }, `الاستراحة حتى ${shortDate(p.until)}`) : p.requested_by && h('p', { class: 'ask' }, `طلب ${p.requested_by} الانتقال إلى ${stages[p.stage + 1]}.${p.request_note ? ' ' + p.request_note : ''}`),
    p.stage < 3 && !p.resting && h('div', { class: 'acts noprint' },
      sup && btn(`الموافقة: ${stages[p.stage + 1]}`, () => ask(`نقل ${p.name} إلى ${stages[p.stage + 1]}`, 'ملاحظة المشرف (اختياري)', 'الموافقة على الانتقال', false, n => go('approve', n)), { cls: 'small main' }),
      sup && p.requested_by && btn('رفض', () => ask('رفض الانتقال', 'سبب الرفض', 'رفض الانتقال', true, n => go('refuse', n)), { cls: 'small' }),
      train && !p.requested_by && btn('طلب الانتقال', () => ask(`طلب نقل ${p.name} إلى ${stages[p.stage + 1]}`, 'كيف كان أداؤه في المرحلة الحالية؟ (اختياري)', 'إرسال الطلب', false, n => go('request', n)), { cls: 'small main' }),
      sup && p.stage > 0 && btn('إرجاع مرحلة', () => ask('إرجاع مرحلة', 'سبب الإرجاع', 'إرجاع', true, n => go('back', n)), { cls: 'small ghost' })));
}
async function returnsPage() {
  const all = await api('GET', 'returns'), pg = App.schema.pages.returns;
  return [h('div', { class: 'head' }, h('div', {}, h('h1', {}, pg.label), h('p', {}, pg.hint))),
    all.length ? h('div', { class: 'lanes' }, App.schema.stages.map((s, i) => { const x = all.filter(p => p.stage === i); return h('section', {}, h('h2', {}, s, h('span', { class: 'cnt' }, x.length)), x.length ? x.map(p => planCard(p)) : h('p', { class: 'empty' }, i === 3 ? 'من يكمل الخطة يبقى هنا 14 يومًا.' : 'لا أحد في هذه المرحلة.')); }))
      : h('section', {}, h('p', { class: 'empty' }, 'لا توجد خطط عودة. تُفتح الخطة تلقائيًا عند تسجيل استراحة.'))];
}
