'use strict';
/* نافذة استيراد الطلاب: اختيار الملف، ثم مراجعة ذكية وتعديل، ثم اعتماد. القراءة في import.js والفهم في detect.js، وكلاهما في هذا الجهاز */
const BASE = [['number', 'الرقم العسكري'], ['name', 'الاسم'], ['company', 'السرية'], ['platoon', 'الفصيل']];
const ROWS = ['سطر واحد', 'سطران', 'أسطر', 'سطرًا'], STU = ['طالب واحد', 'طالبان', 'طلاب', 'طالبًا'], COLS = ['عمود واحد', 'عمودان', 'أعمدة', 'عمودًا'];
/* سرايا الدفعة كما في defs.ts، تُعرض للاختيار حتى لا يُكتب الاسم بأكثر من صورة. والكتابة الحرة متاحة */
const COMPANY_NAMES = ['أبو بكر', 'عمر بن الخطاب', 'عثمان بن عفان'];
const LIMIT = k => ({ number: 30, name: 120, company: 60, platoon: 60 })[k] || 200;
/* قيم مقترحة لعمود: السرايا، وما كُتب فيه من قبل إن كان مما يتكرر */
function usualValues(key, people) {
  const now = [...new Set(people.map(s => (key.startsWith('f:') ? s.extra?.[key.slice(2)] : s[key]) || '').filter(Boolean))];
  return [...new Set([...(key === 'company' ? COMPANY_NAMES : []), ...(['number', 'name'].includes(key) || now.length > 12 ? [] : now)])];
}
/* قائمة تظهر أثناء الكتابة في خانات العمود */
const hintList = (key, people) => h('datalist', { id: 'hint-' + key }, usualValues(key, people).map(v => h('option', { value: v })));
/* أزرار تكتب القيمة في الخانة بضغطة */
const quickValues = (key, people, field) => h('div', { class: 'quick' }, usualValues(key, people).slice(0, 8).map(v => h('button', { type: 'button', onclick: () => { field.value = v; field.dispatchEvent(new Event('input', { bubbles: true })); } }, v)));
const intakeLib = () => { const v = n => document.querySelector(`meta[name=ayn-${n}]`).content.slice(0, 12); return Promise.all([import(`./import.js?v=${v('import')}`), import(`./detect.js?v=${v('detect')}`)]).catch(() => { throw new Error('تعذر تجهيز قارئ الملفات. تأكد من الاتصال وحدّث الصفحة'); }); };
/* أجوبة المستخدم عن عناوين الأعمدة (العناوين فقط، دون أي بيانات) حتى لا يُسأل مرتين */
const headMemory = { get() { try { return JSON.parse(localStorage.getItem('ayn-heads')) || {}; } catch { return {}; } }, set(k, v) { try { localStorage.setItem('ayn-heads', JSON.stringify({ ...this.get(), [k]: v })); } catch { /* مغلق */ } } };
/* صفحات صغيرة من الجدول، فلا يبطؤ مع آلاف الأسطر */
function pager(state, total, size, draw) {
  const last = Math.max(0, Math.ceil(total / size) - 1); state.page = Math.min(state.page || 0, last);
  if (!last) return null;
  const go = n => () => { state.page = n; draw(); };
  return h('div', { class: 'pager' }, btn('', go(state.page - 1), { icon: 'prev', cls: 'small', title: 'السابق', disabled: !state.page }), h('span', {}, `${state.page * size + 1} إلى ${Math.min(total, (state.page + 1) * size)} من ${total}`), btn('', go(state.page + 1), { icon: 'next', cls: 'small', title: 'التالي', disabled: state.page === last }));
}

function importDialog(existing) {
  const KINDS = [['Excel', 'xls'], ['Word', 'doc'], ['PDF', 'pdf'], ['PowerPoint', 'ppt'], ['صورة أو ورقة ممسوحة', 'img'], ['CSV أو نص', 'txt']];
  const file = h('input', { type: 'file', multiple: true, 'aria-label': 'اختيار ملف' }), shot = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true }), msg = h('p', { class: 'err', role: 'alert' });
  const title = h('b', {}), hint = h('span', {}), bar = h('i'), drop = h('label', { class: 'drop smart' }, h('div', { class: 'orb' }, icon('upload')), title, hint, h('div', { class: 'kinds', 'aria-hidden': 'true' }, KINDS.map(([l, c]) => h('em', { class: 'k-' + c }, l))), h('div', { class: 'prog' }, bar), file);
  const rest = () => { drop.classList.remove('busy'); title.textContent = 'اسحب الملف إلى هنا أو اضغط لاختياره'; hint.textContent = 'يمكنك اختيار أكثر من ملف معًا'; file.value = shot.value = ''; };
  const say = (t, k) => { title.textContent = t; bar.style.width = k == null ? '' : Math.round(8 + k * 90) + '%'; bar.classList.toggle('roll', k == null); };
  let gone = false;
  const understand = async (grids, ocr, names) => {
    const [, detect] = await intakeLib(), known = new Set(existing.map(s => latin(s.number)).filter(Boolean));
    const found = detect.analyze(grids, { known, fields: App.schema.student_fields || [], memory: headMemory.get(), ocr });
    if (gone) return;
    if (!found.rows.length && !found.left.length) throw new Error('لم أجد أسماء في الملف. تأكد أنه الكشف الصحيح');
    d.close(); reviewImport(found, existing, { names, ocr, detect, company: company.value.trim() });
  };
  const read = async list => {
    list = [...list]; if (!list.length || drop.classList.contains('busy')) return;
    msg.textContent = ''; const big = list.find(f => f.size > 26214400);
    if (big) { msg.textContent = `الملف «${big.name}» أكبر من 25 ميجابايت`; return; }
    drop.classList.add('busy'); hint.textContent = list.map(f => f.name).join('، '); say('تجهيز القارئ');
    try {
      const [reader, detect] = await intakeLib(), grids = []; let ocr = false;
      for (const [i, f] of list.entries()) {
        const more = list.length > 1 ? ` (${i + 1} من ${list.length})` : ''; say(`قراءة الملف${more}`);
        try { const r = await reader.read(f.name, new Uint8Array(await f.arrayBuffer()), { say: (t, k) => { if (gone) throw new Error('closed'); say(t + more, k); }, grid: detect.gridFrom }); grids.push(...r.grids); ocr ||= r.ocr; }
        catch (x) { if (gone) return; if (!(x instanceof reader.Unreadable)) console.error(x); throw new Error(`${list.length > 1 ? `«${f.name}»: ` : ''}${x instanceof reader.Unreadable ? x.message : 'تعذرت قراءة الملف. جرّب حفظه بصيغة Excel أو PDF'}`); }
      }
      say('ترتيب الأسماء والأرقام'); await understand(grids, ocr, list.map(f => f.name));
    } catch (x) { msg.textContent = x.message; } finally { rest(); }
  };
  const paste = async t => { msg.textContent = ''; if (!t.trim()) return; try { const [reader] = await intakeLib(); await understand([{ rows: reader.plain(t) }], false, ['النص الملصوق']); } catch (x) { msg.textContent = x.message; } };
  const area = h('textarea', { rows: 5, placeholder: 'انسخ الجدول من Excel أو Word أو واتساب والصقه هنا', 'aria-label': 'لصق الكشف' }), box = h('div', { class: 'pastebox', hidden: true }, area, btn('مراجعة ما لصقته', e => act(e, () => paste(area.value)), { cls: 'main' }));
  file.addEventListener('change', () => read(file.files)); shot.addEventListener('change', () => read(shot.files));
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); }); drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); read(e.dataTransfer.files); });
  const company = h('input', { maxlength: LIMIT('company'), placeholder: 'اختر أو اكتب، أو اتركها فارغة', autocomplete: 'off' });
  const body = h('div', { class: 'body', oninput: e => e.stopPropagation() }, h('div', { class: 'unit1' }, h('label', { class: 'field' }, h('span', {}, 'سرية طلاب هذا الملف (اختياري)'), company), quickValues('company', existing, company)), drop, msg, h('div', { class: 'ways' }, btn('تصوير ورقة', () => shot.click(), { icon: 'camera' }), btn('لصق جدول', () => { box.hidden = !box.hidden; if (!box.hidden) area.focus(); }, { icon: 'note' }), shot), box,
    h('ul', { class: 'promise' }, ['يتعرف على الاسم والرقم العسكري والسرية والفصيل أينما كانت في الملف.', 'لا يأخذ الرقم المدني أو الهاتف أو التسلسل على أنه رقم عسكري.', 'يُقرأ الملف داخل جهازك ولا يُرفع، ولا يُضاف أحد قبل اعتمادك.'].map(t => h('li', {}, icon('check'), t))));
  const d = dialog('استيراد الطلاب', body, { wide: true, onclose: () => { gone = true; } });
  d.classList.add('intake');
  d.addEventListener('paste', e => { if (e.target === area) return; const c = e.clipboardData; if (c.files.length) { e.preventDefault(); read(c.files); } else if (c.getData('text/plain').includes('\n')) { e.preventDefault(); paste(c.getData('text/plain')); } });
  rest();
}

function reviewImport(found, existing, { names, ocr, detect, company }) {
  const { nameKey, fold } = detect, fields = App.schema.student_fields || [], st = { tab: 'all', q: '', page: 0, update: true, wide: false };
  const cols = found.cols.map(c => ({ ...c, use: false })), own = [], whole = company ? { company } : {};       // whole: قيمة واحدة لكل من خانته فارغة في الملف، own: أعمدة يضيفها المستخدم هنا من عنده
  const rows = found.rows.map(r => ({ ...r, edit: {}, on: true })), left = found.left.map(t => ({ t }));
  let ask = found.ask && cols.find(c => c.id === found.ask), seq = 0;
  const byNumber = new Map(existing.filter(s => s.number).map(s => [latin(s.number), s])), byName = new Map();
  for (const s of existing) { const k = nameKey(s.name); byName.set(k, byName.has(k) ? null : s); }

  /* صورة قُرئ رقمها صحيحًا واسمها بخطأ حرف: الاسم المسجل عندك أصدق من قراءة الصورة */
  if (ocr) for (const r of rows) {
    const num = cols.find(c => c.role === 'number'), nm = cols.find(c => c.role === 'name'), was = num && nm && byNumber.get(latin(r.cells[num.id] || '').trim());
    if (was) { const a = nameKey(was.name).split(' '), b = nameKey(r.cells[nm.id] || '').split(' '); if (a.filter(w => b.includes(w)).length >= Math.max(1, a.length - 1)) r.edit.name = was.name; }
  }

  /* ---------- القيم: ما عدّله المستخدم أولًا، ثم ما في الملف ---------- */
  const targets = () => [...BASE.map(([key, label]) => ({ key, label })), ...fields.filter(f => whole['f:' + f.key] || cols.some(c => c.role === 'f:' + f.key)).map(f => ({ key: 'f:' + f.key, label: f.label })), ...cols.filter(c => c.role === 'new' && c.use).map(c => ({ key: 'n:' + c.id, label: c.label, col: c })), ...own.map(o => ({ key: 'n:' + o.id, label: o.label, own: o }))];
  const source = key => key.startsWith('n:') ? cols.find(c => 'n:' + c.id === key) : cols.find(c => c.role === key);
  const val = (r, key) => key in r.edit ? r.edit[key] : inFile(r, key) || whole[key] || '';
  const inFile = (r, key) => {
    const c = source(key), v = (c && r.cells[c.id]) || '';
    if (key === 'number') { const n = latin(v).trim(); return /\d/.test(n) ? n.replace(/\s+/g, '') : ''; }
    return v || r.ctx?.[key] || '';
  };
  const TABS = [['all', 'الكل'], ['good', 'جديد'], ['upd', 'تحديث'], ['same', 'مسجل دون تغيير'], ['look', 'يحتاج نظرك'], ['bad', 'ينقصه شيء']];
  function judge() {
    const nums = {}, keys = {}, len = {}, count_ = { all: rows.length, good: 0, upd: 0, same: 0, look: 0, bad: 0 }, list = targets();
    for (const r of rows) { r.n = latin(val(r, 'number')).trim(); r.k = nameKey(val(r, 'name')); if (r.n) { nums[r.n] = (nums[r.n] || 0) + 1; len[r.n.length] = (len[r.n.length] || 0) + 1; } else if (r.k) keys[r.k] = (keys[r.k] || 0) + 1; }
    const total = Object.values(len).reduce((a, b) => a + b, 0), usual = Object.entries(len).find(([, n]) => n >= total * .9)?.[0], claimed = new Map();
    for (const r of rows) {
      const same = r.n && byNumber.get(r.n), twin = r.k && byName.get(r.k), hit = same || (twin && (!r.n || !twin.number) ? twin : null);
      r.match = hit || null; r.look = '';
      if (!r.k) [r.s, r.why] = ['bad', 'ينقصه الاسم'];
      else if (r.n && nums[r.n] > 1) [r.s, r.why] = ['bad', 'رقم مكرر في الملف'];
      else if (!r.n && keys[r.k] > 1) [r.s, r.why] = ['bad', 'اسم مكرر دون رقم'];
      else if (hit && claimed.has(hit.id)) [r.s, r.why] = ['bad', 'مكرر لطالب واحد'];
      else if (hit) {
        claimed.set(hit.id, r);
        const diff = list.filter(({ key }) => { const v = key === 'number' ? r.n : val(r, key).trim(); return v && v !== (key.startsWith('f:') ? hit.extra?.[key.slice(2)] || '' : key.startsWith('n:') ? '' : hit[key]); });
        [r.s, r.why] = diff.length ? ['upd', `تحديث ${diff.map(x => x.label).join(' و')}`] : ['same', 'مسجل دون تغيير'];
        if (same && nameKey(same.name).split(' ')[0] !== r.k.split(' ')[0]) { r.look = `الرقم مسجل باسم ${same.name}`; if (!r.seen) r.on = false; r.seen = true; }
      } else { [r.s, r.why] = ['good', 'جديد']; if (twin) r.look = 'اسم مسجل برقم آخر'; }
      if (!r.look && usual && r.n && String(r.n.length) !== usual) r.look = 'طول الرقم مختلف عن البقية';
      if (!r.look && Object.keys(r.low || {}).some(id => list.some(({ key }) => source(key)?.id === id && !(key in r.edit)))) r.look = 'تأكد من القراءة';
      count_[r.s]++; if (r.look) count_.look++;
    }
    return count_;
  }
  const goes = r => r.on && (r.s === 'good' || r.s === 'upd' && st.update);

  /* ---------- الأسئلة الذكية ---------- */
  const cards = h('div', { class: 'cards' }), redraw = () => { drawCards(); drawMap(); draw(); };
  const newCols = () => cols.filter(c => c.role === 'new' && c !== ask);
  function drawCards() {
    const list = [], hasNumber = cols.some(c => c.role === 'number');
    if (ask) {
      const c = ask, done = yes => () => { headMemory.set(fold(c.label), yes ? 'number' : 'no'); if (yes) Object.assign(c, { role: 'number', why: 'كما أجبت', use: false }); ask = null; redraw(); };
      list.push(h('div', { class: 'qcard main' }, icon('help'), h('div', {}, h('b', {}, /^عمود \d/.test(c.label) ? 'وجدت أرقامًا بلا عنوان. هل هي الأرقام العسكرية؟' : `هل «${c.label}» هو الرقم العسكري؟`), h('p', {}, 'مثل: ', c.samples.map(s => h('bdi', { class: 'num' }, s)), ' لم تُوضع في خانة الرقم حتى تجيب.')), h('div', { class: 'qa' }, btn('نعم، عسكرية', done(true), { cls: 'main small' }), btn('لا', done(false), { cls: 'small' }))));
    } else if (!hasNumber && !rows.some(r => r.edit.number)) list.push(h('div', { class: 'qcard' }, icon('key'), h('div', {}, h('b', {}, 'لا يوجد رقم عسكري في هذا الملف'), h('p', {}, 'تُركت الخانة فارغة ولم يُسحب أي رقم آخر مكانها. يمكنك الاعتماد الآن وإضافة الأرقام لاحقًا.'))));
    const extra = newCols();
    if (extra.length) list.push(h('div', { class: 'qcard' }, icon('table'), h('div', {}, h('b', {}, extra.length === 1 ? 'في الملف عمود غير موجود في جدول الطلاب. هل تضيفه؟' : `في الملف ${count(extra.length, COLS)} غير موجودة في جدول الطلاب. هل تضيفها؟`), h('p', {}, 'اضغط ما تريد إضافته بجانب الاسم والرقم العسكري.'),
      h('div', { class: 'picks2' }, extra.map(c => h('button', { type: 'button', 'aria-pressed': c.use, onclick: () => { c.use = !c.use; redraw(); } }, icon(c.use ? 'check' : 'plus'), h('span', {}, c.label), h('small', {}, h('bdi', {}, c.samples[0] || '')))))), extra.length > 1 && h('div', { class: 'qa' }, btn(extra.every(c => c.use) ? 'إلغاء الكل' : 'إضافة الكل', () => { const on = !extra.every(c => c.use); extra.forEach(c => { c.use = on; }); redraw(); }, { cls: 'small' }))));
    if (left.length) list.push(h('details', { class: 'qcard fold', open: st.leftOpen, ontoggle: e => { st.leftOpen = e.currentTarget.open; } }, h('summary', {}, icon('log'), h('b', {}, left.length === 1 ? 'سطر واحد في الملف لم يُضف لأنه لا يبدو اسم طالب' : `${count(left.length, ROWS)} في الملف لم تُضف لأنها لا تبدو أسماء طلاب`), h('span', { class: 'link' }, 'عرض')), h('ul', {}, left.map(x => h('li', {}, h('span', {}, x.t), btn('إضافة هذا السطر', () => {
      const text = latin(x.t), r = { cells: {}, ctx: {}, low: {}, on: true, edit: { name: text.replace(/[\d\-/.:]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) } };
      left.splice(left.indexOf(x), 1); rows.unshift(r); Object.assign(st, { tab: 'all', q: '', page: 0 }); search.value = ''; redraw(); body.querySelector('[data-k=name]')?.focus();
    }, { icon: 'plus', cls: 'small' }))))));
    const gaps = [...BASE.slice(2).map(([key, label]) => ({ key, label })), ...fields.map(f => ({ key: 'f:' + f.key, label: f.label })), ...own.map(o => ({ key: 'n:' + o.id, label: o.label }))].map(t => ({ ...t, n: rows.filter(r => !inFile(r, t.key)).length })).filter(t => t.n);
    if (gaps.length && rows.length) list.push(h('div', { class: 'qcard' }, icon('people'), h('div', {}, h('b', {}, 'اكتب قيمة واحدة لكل طلاب الملف'), h('p', {}, 'هذه الأعمدة غير موجودة في الملف أو فيها خانات فارغة. ما تكتبه هنا يُضاف لكل من خانته فارغة، وما تتركه فارغًا لا يُضاف. ومن كان مسجلًا بقيمة أخرى يظهر أمامه «تحديث».'),
      h('div', { class: 'gaps' }, gaps.map(t => { const field = h('input', { value: whole[t.key] || '', maxlength: LIMIT(t.key), placeholder: 'اتركه فارغًا إن لم ترد إضافته', oninput: e => { whole[t.key] = e.target.value.trim(); clearTimeout(timer); timer = setTimeout(draw, 200); } });
        return h('div', {}, h('label', { class: 'field' }, h('span', {}, t.label, t.n < rows.length && h('small', {}, ` (${count(t.n, ROWS)} دون قيمة)`)), field), quickValues(t.key, existing, field)); })))));
    /* اختار سرية في البداية والملف فيه سرايا مكتوبة: ما في الملف يبقى إلا إن طلب غيره */
    const other = company && rows.filter(r => !('company' in r.edit) && inFile(r, 'company') && inFile(r, 'company') !== company).length;
    if (other) list.push(h('div', { class: 'qcard main' }, icon('help'), h('div', {}, h('b', {}, `في الملف سرية مكتوبة غير «${company}»`), h('p', {}, `${count(other, ROWS)} بقيت سريتها كما في الملف.`)), h('div', { class: 'qa' }, btn(`كتابة «${company}» للجميع`, () => { for (const r of rows) r.edit.company = company; redraw(); }, { cls: 'main small' }))));
    if (ocr) list.push(h('div', { class: 'qcard warn' }, icon('eye'), h('div', {}, h('b', {}, 'قُرئ هذا الملف من صورة'), h('p', {}, 'راجع الأسماء والأرقام قبل الاعتماد، خصوصًا المعلّمة بالأصفر.'))));
    cards.replaceChildren(...list);
  }

  /* ---------- مطابقة الأعمدة ---------- */
  const map = h('div', { class: 'maps' });
  function drawMap() {
    const opts = [...BASE, ...fields.map(f => ['f:' + f.key, f.label]), ['new', 'عمود جديد'], ['skip', 'تجاهل']];
    map.replaceChildren(...cols.map(c => {
      const now = c.role === 'new' && !c.use ? 'skip' : c.role;
      const pick = h('select', { 'aria-label': `أين يوضع ${c.label}`, onchange: e => { const v = e.target.value; if (!['new', 'skip'].includes(v)) for (const o of cols) if (o.role === v) { o.role = 'new'; o.use = false; } if (v === 'number') headMemory.set(fold(c.label), 'number'); else if (c.role === 'number') headMemory.set(fold(c.label), 'no'); if (ask === c) ask = null; Object.assign(c, { role: v === 'skip' ? 'new' : v, use: v === 'new', why: 'اختيارك' }); redraw(); } }, opts.map(([v, l]) => h('option', { value: v, selected: v === now }, l)));
      return h('div', { class: 'mapcol' + (now === 'skip' ? ' off' : '') }, h('b', {}, c.label), h('small', {}, h('bdi', {}, c.samples.slice(0, 2).join('، '))), icon('dn'), pick, now === 'new' ? h('input', { value: c.label, maxlength: 40, 'aria-label': 'اسم العمود الجديد', onchange: e => { c.label = e.target.value.trim() || c.label; redraw(); } }) : h('small', {}, now === 'skip' && c.role === 'new' ? 'لن يُضاف' : c.why));
    }));
  }

  /* ---------- الجدول ---------- */
  const SIZE = 50, head = h('tr'), body = h('tbody'), tabs = h('div', { class: 'tabs2', role: 'group', 'aria-label': 'عرض' }), pages = h('div'), tools = h('div', { class: 'tools' }), sum = h('p', { role: 'status', class: 'sumline' }), search = h('input', { type: 'search', placeholder: 'بحث بالاسم أو الرقم', 'aria-label': 'بحث', oninput: e => { e.stopPropagation(); st.q = fold(e.target.value); st.page = 0; draw(); } });
  const shown = () => rows.filter(r => (st.tab === 'all' || (st.tab === 'look' ? r.look : r.s === st.tab)) && (!st.q || fold(`${r.n} ${val(r, 'name')} ${val(r, 'company')} ${val(r, 'platoon')}`).includes(st.q)));
  const CLS = { good: 'good', upd: 'warn', same: '', bad: 'bad' };
  const badge = r => [chip(CLS[r.s], r.s === 'upd' && !st.update ? 'مسجل سابقًا' : r.s === 'upd' ? 'تحديث' : r.why), (r.look || r.s === 'upd') && h('small', { class: r.look ? 'look' : '' }, r.look || r.why)];
  let counts = {}, timer = 0;
  const totals = () => {
    counts = judge(); const go = rows.filter(goes), n = go.filter(r => r.s === 'good').length, u = go.length - n, on = rows.filter(r => r.on).length, stop = rows.filter(r => r.on && r.s === 'bad').length;
    tabs.replaceChildren(...TABS.filter(([k]) => k === 'all' || counts[k]).map(([k, l]) => h('button', { type: 'button', class: 't-' + k, 'aria-pressed': st.tab === k, onclick: () => { st.tab = k; st.page = 0; draw(); } }, l, h('b', {}, counts[k]))));
    sum.replaceChildren(...[n > 0 && `سيُضاف ${count(n, STU)}`, u > 0 && `سيُحدّث ${count(u, STU)}`].filter(Boolean).join('، و') || 'لا يوجد في التحديد ما يُضاف أو يُحدّث', stop ? h('small', {}, ` (${count(stop, ROWS)} ينقصها شيء ولن تُضاف حتى تصححها)`) : '');
    save.disabled = !go.length; save.lastChild.textContent = go.length ? `اعتماد ${count(go.length, STU)}` : 'اعتماد';
    drawTools(on);
  };
  const marks = () => { for (const tr of body.rows) { const r = tr.row; tr.className = `${r.s}${r.look ? ' look' : ''}${r.on ? '' : ' off'}`; tr.children[1].replaceChildren(...[badge(r)].flat().filter(Boolean)); } };
  function drawTools(on) {
    const list = shown(), all = list.length > 0 && list.every(r => r.on), some = !all && list.some(r => r.on);
    const box = h('input', { type: 'checkbox', checked: all, 'aria-label': 'تحديد الكل', onchange: e => { e.stopPropagation(); for (const r of list) r.on = e.target.checked; draw(); } }); box.indeterminate = some;
    const key = h('select', { 'aria-label': 'العمود', onchange: e => { st.fill = e.target.value; text.setAttribute('list', 'hint-' + st.fill); } }, targets().filter(t => !['number', 'name'].includes(t.key)).map(t => h('option', { value: t.key, selected: t.key === st.fill }, t.label))), text = h('input', { placeholder: 'القيمة', 'aria-label': 'القيمة', maxlength: 200, list: 'hint-' + (st.fill || 'company'), oninput: e => { st.text = e.target.value; }, value: st.text || '' });
    tools.replaceChildren(h('label', { class: 'check' }, box, `تحديد ${st.tab === 'all' && !st.q ? 'الكل' : 'المعروض'}`), h('span', { class: 'soft' }, `المحدد: ${on}`),
      h('div', { class: 'fill' }, key, text, btn('كتابة للمحدد', () => { st.fill = key.value; const t = text.value.trim().slice(0, LIMIT(key.value)); for (const r of rows) if (r.on) r.edit[key.value] = t; st.text = ''; draw(); }, { cls: 'small', disabled: !on })),
      btn('حذف المحدد', async () => { if (!await confirmBox(`حذف ${count(on, ROWS)}؟`, 'الحذف من هذه القائمة فقط، ولا يتأثر جدول الطلاب.', 'حذف')) return; const was = rows.slice(); for (let i = rows.length; i--;) if (rows[i].on) rows.splice(i, 1); draw(); removed(`حُذف ${count(on, ROWS)} من القائمة`, '', bringBack(was), body); }, { icon: 'close', cls: 'small', disabled: !on }),
      btn('إضافة سطر', () => { rows.unshift({ cells: {}, ctx: {}, low: {}, on: true, edit: {} }); Object.assign(st, { tab: 'all', q: '', page: 0 }); search.value = ''; draw(); body.querySelector('[data-k=number]').focus(); }, { icon: 'plus', cls: 'small' }),
      btn('إضافة عمود', () => ask1('اسم العمود الجديد', name => { if (targets().some(t => t.label === name)) throw new Error('يوجد عمود بالاسم نفسه'); own.push({ id: 'own' + ++seq, label: name }); redraw(); }), { icon: 'table', cls: 'small' }),
      ...(counts.upd ? [h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.update, onchange: e => { st.update = e.target.checked; draw(); } }), 'تحديث المسجلين سابقًا')] : []));
  }
  /* يعيد المحذوف إلى مكانه: was الأسطر قبل الحذف، وما أُضيف بعده يبقى في الأول */
  const bringBack = was => { const kept = new Set(rows), gone = was.filter(r => !kept.has(r)); return () => { const now = new Set(rows), list = [...rows.filter(r => !was.includes(r)), ...was.filter(r => now.has(r) || gone.includes(r))]; rows.splice(0, rows.length, ...list); draw(); }; };
  const ask1 = (label, fn) => { const i = h('input', { required: true, maxlength: 40 }), x = dialog(label, h('form', { onsubmit: e => { e.preventDefault(); act(e, () => { fn(i.value.trim()); x.close(); }); } }, h('label', { class: 'field' }, h('span', {}, label), i), h('footer', {}, btn('إضافة', null, { type: 'submit', cls: 'main' })))); i.focus(); };
  function draw() {
    totals();
    const list = shown(), cols_ = targets();
    head.replaceChildren(h('th', {}), h('th', {}, 'النتيجة'), ...cols_.map(t => h('th', {}, t.label, (t.col || t.own) && h('button', { type: 'button', class: 'x', title: `إزالة عمود ${t.label}`, 'aria-label': `إزالة عمود ${t.label}`, onclick: () => { const at = own.indexOf(t.own); if (t.col) t.col.use = false; else if (t.own) own.splice(at, 1); redraw(); removed('أُزيل العمود', t.label, () => { if (t.col) t.col.use = true; else own.splice(at, 0, t.own); redraw(); }, body); } }, icon('close')))), h('th', {}));
    pages.replaceChildren(...[pager(st, list.length, SIZE, draw)].filter(Boolean));
    body.replaceChildren(...list.slice(st.page * SIZE, (st.page + 1) * SIZE).map(r => {
      const tr = h('tr', {}, h('td', { class: 'pick1' }, h('input', { type: 'checkbox', checked: r.on, 'aria-label': `تحديد ${val(r, 'name') || 'السطر'}`, onchange: e => { r.on = e.target.checked; r.seen = true; totals(); marks(); } })), h('td', { class: 'state' }),
        cols_.map(t => h('td', { 'data-l': t.label }, h('input', { value: val(r, t.key), dir: 'auto', 'data-k': t.key, class: t.key === 'name' ? 'nm' : t.key === 'number' ? 'num' : '', 'aria-label': t.label, maxlength: LIMIT(t.key), list: ['number', 'name'].includes(t.key) ? null : 'hint-' + t.key, inputmode: t.key === 'number' ? 'numeric' : null, oninput: e => { r.edit[t.key] = e.target.value; clearTimeout(timer); timer = setTimeout(() => { totals(); marks(); }, 200); } }))),
        h('td', { class: 'go' }, btn('', () => { const was = rows.slice(); rows.splice(rows.indexOf(r), 1); draw(); removed('حُذف السطر من القائمة', val(r, 'name'), bringBack(was), body); }, { icon: 'close', cls: 'ghost small', title: 'حذف السطر' })));
      tr.row = r; return tr;
    }));
    if (!list.length) body.replaceChildren(h('tr', {}, h('td', { class: 'none', colspan: cols_.length + 3 }, 'لا توجد أسطر هنا.')));
    else marks();
  }
  const save = btn('اعتماد', e => act(e, async () => {
    clearTimeout(timer); draw();
    const list = rows.filter(goes), cols_ = targets().filter(t => t.key.includes(':')), fresh = cols_.filter(t => t.key.startsWith('n:')), sum = { added: 0, updated: 0 };
    if (!list.length) return;
    const names_ = [...BASE.map(b => b[1]), ...fields.map(f => f.label), ...fresh.map(t => t.label)]; if (new Set(names_).size !== names_.length) throw new Error('يوجد عمودان بالاسم نفسه. غيّر اسم أحدهما من «مطابقة الأعمدة»');
    let ids = new Map(cols_.map(t => [t.key, t.key.slice(2)])), send = fresh.map(t => ({ id: t.key.slice(2), label: t.label }));
    for (let i = 0; i < list.length; i += 1500) {
      const part = list.slice(i, i + 1500).map(r => ({ ...(r.match ? { id: r.match.id } : {}), number: latin(val(r, 'number')).trim(), name: val(r, 'name').trim(), company: val(r, 'company').trim(), platoon: val(r, 'platoon').trim(), extra: Object.fromEntries(cols_.map(t => [ids.get(t.key), val(r, t.key).trim()]).filter(([, v]) => v)) }));
      const out = await api('POST', 'students', { rows: part, update: true, fields: send }); sum.added += out.added; sum.updated += out.updated;
      App.schema = await api('GET', 'schema');
      /* الدفعة التالية تستعمل مفاتيح الأعمدة التي أنشأها الخادم */
      if (send.length) { ids = new Map(cols_.map(t => [t.key, t.key.startsWith('n:') ? App.schema.student_fields.find(f => f.label === t.label).key : t.key.slice(2)])); send = []; }
      for (const r of list.slice(i, i + 1500)) rows.splice(rows.indexOf(r), 1);       // إن انقطع الاتصال بعدها لا يُرسل ما وصل مرة ثانية
    }
    d.close(); toast([sum.added && `أُضيف ${count(sum.added, STU)}`, sum.updated && `حُدّث ${count(sum.updated, STU)}`].filter(Boolean).join('، و')); refresh();
  }), { cls: 'main big' });

  const d = dialog('مراجعة الطلاب قبل إضافتهم', h('div', { class: 'body' }, h('div', { class: 'src' }, icon('open_page'), h('b', {}, names.join('، ')), h('span', { class: 'soft' }, `وُجد ${count(rows.length, STU)}`)), cards,
    h('details', { class: 'mapbox' }, h('summary', {}, icon('swap'), h('b', {}, 'مطابقة الأعمدة'), h('span', { class: 'soft' }, 'غيّر مكان أي عمود إن لم يكن في موضعه')), map),
    h('div', { class: 'barline' }, tabs, search), tools, h('div', { class: 'scroll grid' }, h('table', { class: 'edit sheet' }, h('thead', {}, head), body)), pages, [...BASE.slice(2).map(b => b[0]), ...fields.map(f => 'f:' + f.key)].map(k => hintList(k, existing)),
    h('footer', { class: 'dock' }, sum, save)), { wide: true });
  d.classList.add('intake', 'full');
  d.dispatchEvent(new Event('input'));       // الإغلاق دون اعتماد يسأل أولًا
  redraw();
}
