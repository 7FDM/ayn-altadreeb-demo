'use strict';
/* رابط ملف الطالب لمن يفتح ملفات الطلاب، واسمه فقط لغيره */
const studentLink = (id, name) => App.schema.can.students ? h('a', { class: 'link', href: '#/student/' + id }, name) : h('b', {}, name);
/* ---------- الطلاب ومؤشر الخطر والعودة للتدريب ---------- */
const RISK = { high: ['bad', 'خطر مرتفع'], medium: ['warn', 'يحتاج انتباه'], low: ['good', 'منخفض'] };
const riskChip = r => r ? chip(RISK[r.level][0] + ' dotty', RISK[r.level][1]) : chip('', 'خارج القوة');
const RISK_NOTE = 'المؤشر تقدير أولي من تكرار الاستراحات وحِمل التدريب والراحة، ليساعد المدرب على الانتباه المبكر. القرار الطبي للعيادة.';

async function studentsPage() {
  const all = await api('GET', 'people'), st = STATE.people ||= { q: '', risk: '', company: '' }, can = App.schema.can, body = h('tbody'), info = h('p', { class: 'soft' });
  const n = l => all.filter(s => s.risk?.level === l).length;
  const draw = () => {
    const rows = all.filter(s => (!st.q || latin(`${s.number} ${s.name} ${unitOf(s)}`).includes(latin(st.q))) && (!st.risk || s.risk?.level === st.risk) && (!st.company || s.company === st.company)).sort((a, b) => st.risk ? b.risk.score - a.risk.score : 0);
    info.textContent = `المعروض: ${rows.length}`;
    body.replaceChildren(...rows.map(s => h('tr', { class: 'click', onclick: e => { if (!e.target.closest('a,button')) location.hash = '#/student/' + s.id; } }, cell('الرقم العسكري', s.number), cell('الاسم', h('a', { class: 'link', href: '#/student/' + s.id }, s.name)), cell('السرية', s.company), cell('الفصيل', s.platoon),
      cell('مؤشر الخطر', riskChip(s.risk)), cell('الحالة', !s.active ? 'خارج القوة' : s.resting ? 'في استراحة' : s.stage != null ? `عودة: ${App.schema.stages[s.stage]}` : 'تدريب كامل'))));
  };
  const tiles = [['high', 'خطر مرتفع'], ['medium', 'يحتاج انتباه'], ['low', 'منخفض']].map(([k, l]) => h('button', { type: 'button', class: 'tile ' + RISK[k][0], 'aria-pressed': st.risk === k, onclick: e => { st.risk = st.risk === k ? '' : k; tiles.forEach(t => t.setAttribute('aria-pressed', false)); e.currentTarget.setAttribute('aria-pressed', st.risk === k); draw(); } }, h('b', {}, n(k)), l));
  const comps = [...new Set(all.map(s => s.company).filter(Boolean))];
  draw();
  return [h('div', { class: 'head' }, h('div', {}, h('h1', {}, App.schema.pages.students.label), h('p', {}, `على القوة: ${all.filter(s => s.active).length}`)),
    can.roster && [btn('إضافة طالب', () => editStudent(null), { icon: 'plus' }), btn('استيراد من ملف', () => importDialog(all), { icon: 'upload', cls: 'main' })]),
  all.length > 0 && [h('div', { class: 'tiles' }, tiles), h('p', { class: 'soft gap' }, RISK_NOTE)],
  h('section', {}, all.length ? [h('div', { class: 'filters' }, h('label', {}, 'بحث', h('input', { type: 'search', value: st.q, oninput: e => { st.q = e.target.value.trim(); draw(); } })), comps.length > 0 && h('label', {}, 'السرية', h('select', { onchange: e => { st.company = e.target.value; draw(); } }, h('option', { value: '' }, 'الكل'), comps.map(c => h('option', { value: c, selected: c === st.company }, c)))), info),
    h('div', { class: 'scroll' }, h('table', { class: 'stack' }, h('thead', {}, h('tr', {}, ['الرقم العسكري', 'الاسم', 'السرية', 'الفصيل', 'مؤشر الخطر', 'الحالة'].map(x => h('th', {}, x)))), body))]
    : h('p', { class: 'empty' }, can.roster ? 'استورد كشف الطلاب من Excel أو Word أو PDF أو PowerPoint لتبدأ.' : 'لم تُضف أسماء الطلاب بعد.'))];
}
function editStudent(s) {
  const active = h('input', { type: 'checkbox', checked: s ? !!s.active : true });
  const f = h('form', { onsubmit: e => { e.preventDefault(); act(e, async () => { const v = formOf(f); if (s) await api('PUT', 'students/' + s.id, { ...v, active: active.checked }); else { const r = await api('POST', 'students', { rows: [v] }); if (!r.added) throw new Error('الرقم مستخدم لطالب آخر'); } d.close(); toast('حُفظ الطالب'); App.schema = await api('GET', 'schema'); refresh(); }); } },
    h('div', { class: 'form' }, input('الرقم العسكري', 'number', 'text', { value: s?.number }), input('الاسم', 'name', 'text', { value: s?.name }), input('السرية', 'company', 'text', { value: s?.company, required: false }), input('الفصيل', 'platoon', 'text', { value: s?.platoon, required: false }), s && h('label', { class: 'check' }, active, 'على القوة')), h('footer', {}, btn('حفظ', null, { type: 'submit', cls: 'main' })));
  const d = dialog(s ? 'تعديل طالب' : 'إضافة طالب', f);
}

/* ---------- الاستيراد: قراءة، ثم مراجعة وتعديل، ثم اعتماد ---------- */
function importDialog(existing) {
  const file = h('input', { type: 'file', accept: '.pdf,.docx,.xlsx,.pptx,.csv,.txt,.doc,.xls,.ppt' }), msg = h('p', { class: 'err', role: 'alert' }), t = h('textarea', { rows: 5, placeholder: '1001\tالاسم\tالسرية الأولى\tالفصيل الثاني', 'aria-label': 'لصق الكشف' });
  const read = async () => {
    msg.textContent = ''; const f = file.files[0]; if (!f) return;
    if (f.size > 10485760) { msg.textContent = 'الملف أكبر من 10 ميجابايت'; return; }
    drop.classList.add('busy'); label.textContent = `تُقرأ الأسماء من ${f.name}`;
    try { const r = await api('POST', 'students/parse', f, { 'X-Filename': encodeURIComponent(f.name) }); d.close(); reviewImport(r.rows, existing, f.name); } catch (x) { msg.textContent = x.message; } finally { drop.classList.remove('busy'); label.textContent = 'اختر ملفًا أو اسحبه إلى هنا'; file.value = ''; }
  };
  file.addEventListener('change', read);
  const label = h('b', {}, 'اختر ملفًا أو اسحبه إلى هنا');
  const drop = h('label', { class: 'drop', ondragover: e => { e.preventDefault(); drop.classList.add('over'); }, ondragleave: () => drop.classList.remove('over'), ondrop: e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files.length) { file.files = e.dataTransfer.files; read(); } } }, icon('upload'), label, h('span', {}, 'Excel أو Word أو PowerPoint أو PDF أو CSV'), file);
  const d = dialog('استيراد الطلاب', h('div', { class: 'body' }, h('p', {}, 'تقرأ المنصة الرقم العسكري والاسم والسرية والفصيل، ثم تعرضها عليك للتعديل. لا يُضاف أحد قبل اعتمادك.'), drop, msg,
    h('details', {}, h('summary', {}, 'أو الصق من Excel مباشرة'), t, btn('مراجعة ما لصقته', () => {
      const rows = t.value.split('\n').map(l => l.split(/\t|,|،|;/).map(x => x.trim())).filter(r => r[0] && r[1]).map(([number, name, company = '', platoon = '']) => ({ number: latin(number), name, company, platoon }));
      if (!rows.length) { msg.textContent = 'اكتب في كل سطر الرقم ثم الاسم'; return; }
      t.value = ''; d.close(); reviewImport(rows, existing, 'اللصق');
    }))), { wide: true });
}
function reviewImport(rows, existing, from) {
  const have = new Set(existing.map(s => s.number)), body = h('tbody'), sum = h('p', { role: 'status' }), upd = h('input', { type: 'checkbox', onchange: () => check() }), onlyBad = h('input', { type: 'checkbox', onchange: () => check() });
  const add = r => {
    const f = (k, l) => h('td', { 'data-l': l }, h('input', { value: r[k] || '', 'data-k': k, 'aria-label': l, maxlength: 120 }));
    const tr = h('tr', { 'data-item': true }, h('td', { 'data-l': 'النتيجة', class: 'state' }), f('number', 'الرقم العسكري'), f('name', 'الاسم'), f('company', 'السرية'), f('platoon', 'الفصيل'), h('td', { class: 'go' }, btn('', () => { tr.remove(); check(); }, { icon: 'close', cls: 'ghost small', title: 'إزالة السطر' })));
    body.append(tr); return tr;
  };
  const val = (tr, k) => tr.querySelector(`[data-k=${k}]`).value.trim();
  let ready = 0;
  const check = () => {
    const seen = {}, c = { good: 0, upd: 0, skip: 0, bad: 0 };
    for (const tr of body.rows) seen[val(tr, 'number')] = (seen[val(tr, 'number')] || 0) + 1;
    for (const tr of body.rows) {
      const num = val(tr, 'number');
      const [k, cls, l] = !num ? ['bad', 'bad', 'ينقصه الرقم'] : !val(tr, 'name') ? ['bad', 'bad', 'ينقصه الاسم'] : seen[num] > 1 ? ['bad', 'bad', 'رقم مكرر'] : have.has(latin(num)) ? (upd.checked ? ['upd', 'warn', 'سيُحدّث'] : ['skip', '', 'مسجل سابقًا']) : ['good', 'good', 'جديد'];
      c[k]++; tr.dataset.k = k; tr.firstChild.replaceChildren(chip(cls, l)); tr.hidden = onlyBad.checked && k !== 'bad';
    }
    ready = c.good + c.upd;
    sum.textContent = `جديد: ${c.good}، سيُحدّث: ${c.upd}، مسجل سابقًا: ${c.skip}، يحتاج تصحيحًا: ${c.bad}`;
    save.disabled = !ready || c.bad > 0; save.lastChild.textContent = c.bad ? 'صحح الأسطر الناقصة أولًا' : `اعتماد ${count(ready, W.stu)}`;
  };
  const save = btn('اعتماد', e => act(e, async () => {
    const out = [...body.rows].filter(tr => ['good', 'upd'].includes(tr.dataset.k)).map(tr => ({ number: latin(val(tr, 'number')), name: val(tr, 'name'), company: val(tr, 'company'), platoon: val(tr, 'platoon') }));
    const r = await api('POST', 'students', { rows: out, update: upd.checked });
    d.close(); toast(`أُضيف ${r.added}${r.updated ? `، وحُدّث ${r.updated}` : ''}`); App.schema = await api('GET', 'schema'); refresh();
  }), { cls: 'main' });
  const all = (k, l) => h('label', { class: 'field' }, h('span', {}, `${l} للجميع`), h('input', { placeholder: 'تُكتب في كل الأسطر', onchange: e => { if (e.target.value.trim()) { for (const tr of body.rows) tr.querySelector(`[data-k=${k}]`).value = e.target.value.trim(); check(); } } }));
  rows.forEach(add);
  body.addEventListener('input', check);
  const d = dialog(`مراجعة ${rows.length} من ${from}`, h('div', { class: 'body' }, h('div', { class: 'form' }, all('company', 'السرية'), all('platoon', 'الفصيل')), h('div', { class: 'opts' }, h('label', { class: 'check' }, upd, 'تحديث بيانات المسجلين سابقًا'), h('label', { class: 'check' }, onlyBad, 'عرض ما يحتاج تصحيحًا فقط')), sum,
    h('div', { class: 'scroll tall' }, h('table', { class: 'stack edit' }, h('thead', {}, h('tr', {}, ['النتيجة', 'الرقم العسكري', 'الاسم', 'السرية', 'الفصيل', ''].map(x => h('th', {}, x)))), body)),
    h('footer', {}, save, btn('إضافة سطر', () => { add({}).querySelector('input').focus(); check(); }, { icon: 'plus' }))), { wide: true });
  d.dispatchEvent(new Event('input'));
  check();
}

/* ---------- ملف الطالب ---------- */
async function studentPage(id) {
  const p = await api('GET', 'people/' + id), s = p.student, stages = App.schema.stages, A = { approve: 'انتقل إلى', back: 'أُعيد إلى', request: 'طُلب الانتقال من', refuse: 'رُفض الانتقال من' };
  const events = [...p.breaks.map(b => ({ at: b.date, cls: 'bad', t: `استراحة: ${b.data.injury}`, d: `${count(b.data.days, W.day)}، السبب المرجح: ${b.data.cause}`, r: b })), ...p.log.map(l => ({ at: l.at, cls: l.action === 'approve' ? 'good' : 'warn', t: `${A[l.action]} «${stages[l.stage]}»`, d: `${l.who}${l.note ? '. ' + l.note : ''}` }))].sort((a, b) => b.at.localeCompare(a.at));
  return [h('div', { class: 'head' }, h('div', {}, h('h1', {}, s.name), h('p', {}, `الرقم العسكري ${s.number}${unitOf(s) ? '، ' + unitOf(s) : ''}`)), btn('طباعة', () => print(), { icon: 'print', cls: 'noprint' }),
    App.schema.sections.breaks.can_add && btn('تسجيل استراحة', () => openRecord(App.schema.sections.breaks, null, { student_id: s.id }), { icon: 'plus' }), App.schema.can.roster && btn('تعديل البيانات', () => editStudent(s), { cls: 'main' })),
  h('div', { class: 'two half' }, h('section', {}, h('h2', {}, 'مؤشر خطر الإصابة'), p.risk ? [h('div', { class: 'riskbox' }, ring(p.risk.score, 'المؤشر'), riskChip(p.risk)), p.risk.reasons.length ? h('ul', { class: 'why' }, p.risk.reasons.map(r => h('li', {}, r))) : h('p', {}, 'لا توجد عوامل خطر مسجلة.')] : h('p', {}, 'الطالب خارج القوة.'), h('p', { class: 'soft' }, RISK_NOTE)),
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
