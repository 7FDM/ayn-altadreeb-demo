'use strict';
const RATES = ['ضعيف', 'مقبول', 'جيد', 'جيد جدًا', 'ممتاز'];
const FILTER = { shifts: 'type', lectures: 'kind', meals: 'meal', sports: 'source', rest: 'done', open: 'activity', breaks: 'injury', suggestions: 'status' };
const TONE = { 'سليمة': 'good', 'سليمة مع ملاحظة': 'warn', 'غير سليمة': 'bad', 'كافية': 'good', 'ناقصة': 'warn', 'ناقصة جدًا': 'bad', 'نُفذت': 'good', 'نُفذت جزئيًا': 'warn', 'لم تُنفذ': 'bad', 'مناسب': 'good', 'مرهق': 'bad', 'أقل من المطلوب': 'warn', 'نُفذ': 'good', 'معتمد': 'good', 'قيد الدراسة': 'warn' };
const latin = s => String(s).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
/* الرقم ثم الاسم، والاسم وحده لمن لم يُضف رقمه */
const whoIs = s => `${s.number} ${s.name}`.trim();
const unitOf = s => [s.company, s.platoon].filter(Boolean).join('، ');
let pwId = 0;
/* خانة كلمة المرور: مخفية حتى يُضغط زر العين */
function password(label, name, o) {
  const id = 'pw' + ++pwId, i = h('input', { id, name, type: 'password', required: true, dir: 'ltr', autocapitalize: 'none', spellcheck: 'false', ...o });
  const eye = h('button', { type: 'button', 'aria-controls': id, onclick: () => { i.type = i.type === 'password' ? 'text' : 'password'; draw(); } });
  const draw = () => { const on = i.type === 'text', t = on ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'; eye.replaceChildren(icon(on ? 'eyeoff' : 'eye')); eye.title = t; eye.setAttribute('aria-label', t); };
  draw();
  return h('div', { class: 'field' }, h('label', { for: id }, label), h('div', { class: 'pw' }, i, eye), o.help && h('small', {}, o.help));
}
const input = (label, name, type = 'text', o = {}) => type === 'password' ? password(label, name, o) : h('label', { class: 'field' }, h('span', {}, label), h('input', { name, type, required: true, ...o }), o.help && h('small', {}, o.help));
const formOf = f => Object.fromEntries(new FormData(f));
const stackTable = (heads, rows, cls = '') => h('table', { class: 'stack ' + cls }, h('thead', {}, h('tr', {}, heads.map(x => h('th', {}, x)))), h('tbody', {}, rows));
const cell = (label, v, cls = '') => h('td', { 'data-l': label, class: cls }, v);

/* ---------- اختيار الوقت: كتابة سريعة (0730) أو لوحة ساعات ودقائق ---------- */
function timePicker(name, value, o = {}) {
  const inp = h('input', { name, type: 'text', inputmode: 'numeric', autocomplete: 'off', maxlength: 5, placeholder: '00:00', dir: 'ltr', required: o.required, disabled: o.disabled, value: value || '', 'aria-label': o.label });
  const read = () => {
    const m = /^(\d{1,2})(?:[:.\s]?(\d{2}))?$/.exec(latin(inp.value).trim());
    return m && +m[1] < 24 && +(m[2] || 0) < 60 ? [+m[1], +(m[2] || 0)] : null;
  };
  const tidy = () => { const t = read(); if (t) inp.value = `${pad(t[0])}:${pad(t[1])}`; inp.setCustomValidity(inp.value && !t ? 'اكتب الوقت بنظام 24 ساعة، مثل 07:30' : ''); };
  const put = (hh, mm) => { inp.value = `${pad((hh + 24) % 24)}:${pad((mm + 60) % 60)}`; tidy(); draw(); inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); };
  inp.addEventListener('blur', tidy); inp.addEventListener('change', tidy);
  inp.addEventListener('keydown', e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const t = read() || mt(nowTime()), n = t[0] * 60 + t[1] + (e.key === 'ArrowUp' ? 1 : 1439); put(Math.floor(n / 60) % 24, n % 60); } });
  const wrap = h('span', { class: 'tp' }, inp);
  if (o.disabled) return wrap;
  const mt = t => [mins(t) / 60 | 0, mins(t) % 60];
  const dh = h('b'), dm = h('b'), grid = (n, step, fn) => h('div', { class: 'tp-grid' }, Array.from({ length: n }, (_, i) => h('button', { type: 'button', onclick: () => fn(i * step), 'data-v': i * step }, pad(i * step))));
  const cur = () => read() || (o.planned ? mt(o.planned) : mt(nowTime()));
  const hours = grid(24, 1, v => put(v, read() ? read()[1] : 0)), minutes = grid(12, 5, v => put(cur()[0], v));
  const step = (box, fn) => h('div', { class: 'tp-step' }, h('button', { type: 'button', 'aria-label': 'زيادة', onclick: () => fn(1) }, icon('up')), box, h('button', { type: 'button', 'aria-label': 'إنقاص', onclick: () => fn(-1) }, icon('dn')));
  const pop = h('div', { popover: 'auto', class: 'tp-pop', role: 'dialog', 'aria-label': `اختيار ${o.label || 'الوقت'}` },
    h('div', { class: 'tp-face', dir: 'ltr' }, step(dh, d => put(cur()[0] + d, cur()[1])), h('b', {}, ':'), step(dm, d => { const t = cur(), n = (t[0] * 60 + t[1] + d + 1440) % 1440; put(n / 60 | 0, n % 60); })),
    h('div', { class: 'tp-cols' }, h('div', {}, h('span', {}, 'الساعة'), hours), h('div', {}, h('span', {}, 'الدقيقة'), minutes)),
    h('footer', {}, btn('الآن', () => put(...mt(nowTime())), { cls: 'small' }), o.planned && btn(`المقرر ${o.planned}`, () => put(...mt(o.planned)), { cls: 'small' }), btn('تم', () => pop.hidePopover(), { cls: 'small main' })));
  const draw = () => {
    const t = read(), c = cur();
    dh.textContent = pad(c[0]); dm.textContent = pad(c[1]);
    for (const [g, v] of [[hours, t?.[0]], [minutes, t?.[1]]]) for (const b of g.children) b.setAttribute('aria-pressed', +b.dataset.v === v);
  };
  const open = h('button', { type: 'button', class: 'tp-btn', 'aria-label': `فتح لوحة الوقت${o.label ? ': ' + o.label : ''}`, onclick: () => {
    draw(); pop.showPopover();
    if (innerWidth > 640) { const r = wrap.getBoundingClientRect(), H = pop.offsetHeight, w = pop.offsetWidth; pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px'; pop.style.top = Math.max(8, r.bottom + H + 12 > innerHeight ? r.top - H - 6 : r.bottom + 6) + 'px'; } else { pop.style.left = pop.style.top = ''; }
  } }, icon('clock'));
  wrap.append(open, pop);
  return wrap;
}

/* ينقل سطرًا كُتب وقته إلى مكانه بين السطور حسب الوقت، ما لم يكن المستخدم يكتب فيه */
function settle(box, it, time) {
  if (!it.isConnected || it.contains(document.activeElement) || !time(it)) return;
  const next = [...box.children].find(x => x !== it && (time(x) || '99') > time(it)) || null;
  if (next !== it.nextElementSibling) box.insertBefore(it, next);
}
/* ---------- ترتيب بالسحب أو بالأسهم ---------- */
const mover = label => h('span', { class: 'mover' }, h('span', { class: 'grip', title: 'اسحب للترتيب', 'aria-hidden': 'true' }, icon('grip')),
  h('button', { type: 'button', 'data-mv': '-1', 'aria-label': `نقل ${label} لأعلى` }, icon('up')), h('button', { type: 'button', 'data-mv': '1', 'aria-label': `نقل ${label} لأسفل` }, icon('dn')));
function sortable(box, changed) {
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-mv]'); if (!b) return;
    const it = b.closest('[data-item]'), to = b.dataset.mv === '1' ? it.nextElementSibling?.nextElementSibling : it.previousElementSibling;
    if (b.dataset.mv === '1' ? it.nextElementSibling : it.previousElementSibling) { box.insertBefore(it, to || null); b.focus(); changed?.(); }
  });
  box.addEventListener('pointerdown', e => {
    if (!e.target.closest('.grip')) return;
    e.preventDefault();
    const it = e.target.closest('[data-item]'); it.classList.add('drag');
    const move = ev => {
      const next = [...box.children].filter(x => x !== it).find(x => { const r = x.getBoundingClientRect(); return ev.clientY < r.top + r.height / 2; }) || null;
      if (next !== it.nextElementSibling) { box.insertBefore(it, next); changed?.(); }
    };
    const end = () => { it.classList.remove('drag'); removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  });
  return box;
}

/* ---------- السجلات ---------- */
function show(f, r) {
  const v = r.data[f.key];
  if (f.type === 'student') return whoIs(r.student);
  if (f.when && r.data[f.when[0]] !== f.when[1]) return h('span', { class: 'soft' }, 'لا ينطبق');
  if (v == null || v === '') return h('span', { class: 'soft' }, 'لم يُسجل');
  if (f.type === 'rate') return h('span', { class: 'pips', role: 'img', 'aria-label': RATES[v - 1], title: RATES[v - 1] }, [1, 2, 3, 4, 5].map(i => h('i', { class: i <= v ? 'on' : '' })));
  return TONE[v] ? chip(TONE[v], v) : v;
}
function control(f, v, ro, data) {
  const base = { name: f.key, required: f.req, disabled: ro };
  if (f.type === 'time') return timePicker(f.key, v, { required: f.req, disabled: ro, label: f.label, planned: f.key === 'actual' ? data.planned : null });
  if (f.type === 'rate') return h('div', { class: 'rate' }, RATES.map((l, i) => h('label', {}, h('input', { ...base, type: 'radio', value: String(i + 1), checked: v === i + 1 }), h('span', {}, l))));
  if (f.type === 'long') return h('textarea', { ...base, rows: 3, maxlength: 5000, value: v ?? '' });
  if (f.type === 'select' || f.type === 'schedule') {
    const opts = f.options || App.schema.schedule.map(x => x[0]);
    return h('select', base, h('option', { value: '' }, 'اختر'), [...new Set([...opts, ...(v ? [v] : [])])].map(o => h('option', { value: o, selected: o === v }, o)));
  }
  if (f.type === 'student') {
    const name = whoIs, all = App.schema.students, cur = all.find(s => s.id === v);
    return [h('input', { ...base, list: 'stu', autocomplete: 'off', value: cur ? name(cur) : '', placeholder: 'اكتب الرقم أو الاسم' }), h('datalist', { id: 'stu' }, all.filter(s => s.active).map(s => h('option', { value: name(s) }, unitOf(s))))];
  }
  return h('input', { ...base, type: f.type === 'int' ? 'number' : f.type, inputmode: f.type === 'int' ? 'numeric' : null, min: f.min, max: f.max, maxlength: f.type === 'text' ? 200 : null, value: v ?? '' });
}
function openRecord(sec, r, preset = {}, locked = false) {
  const { review, delall } = App.schema.can, sug = sec.key === 'suggestions', ro = locked || !(r ? sec.can_edit : sec.can_add) || (sug && r), data = r ? r.data : preset, boxes = {};
  const fields = sec.fields.filter(f => !f.review || r).map(f => {
    const off = f.review ? !review : ro || f.locked, name = f.label + (f.req || off ? '' : ' (اختياري)');
    const box = ['rate', 'time'].includes(f.type) ? h('fieldset', { class: 'field' }, h('legend', {}, name), control(f, data[f.key], off, data)) : h('label', { class: 'field' + (f.type === 'long' ? ' full' : '') }, h('span', {}, name), control(f, data[f.key], off, data));
    if (f.help) box.append(h('small', {}, f.help));
    return boxes[f.key] = box;
  });
  const sync = () => sec.fields.forEach(f => { if (f.when) boxes[f.key].hidden = form.elements[f.when[0]].value !== f.when[1]; });
  const picker = h('input', { type: 'file', multiple: true, accept: '.pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx,.ppt,.pptx' });
  const anon = h('input', { type: 'checkbox', onchange: () => { att.hidden = anon.checked; picker.value = ''; } });
  const att = h('div', { class: 'field full' }, h('span', {}, 'المرفقات'), r?.files.length ? h('ul', { class: 'files' }, r.files.map(f => h('li', {}, icon('clip'), h('a', { href: '#', onclick: e => { e.preventDefault(); act(e, () => Demo.save('files/' + f.id, f.name)); } }, f.name), h('span', { class: 'soft' }, `${Math.ceil(f.size / 1024)} ك.ب`),
    !ro && (delall || r.mine) && btn('حذف', e => sure(e, ['حذف المرفق؟', `يُحذف «${f.name}» من هذا السجل.`, 'حذف المرفق'], async () => { const x = await api('DELETE', 'files/' + f.id); d.close(); toast('حُذف المرفق', false, f.name, undoDelete(x, `المرفق ${f.name}`)); refresh(); }), { cls: 'ghost small' })))) : ro && h('p', { class: 'soft' }, 'لا توجد مرفقات'),
    !ro && [picker, h('small', {}, 'PDF أو صور أو Word أو Excel أو PowerPoint، حتى 10 ميجابايت للملف')]);
  const canSave = !ro || (sug && review && r);
  const form = h('form', { onchange: sync, onsubmit: e => {
    e.preventDefault();
    act(e, async () => {
      const out = {};
      for (const f of sec.fields) {
        const el = form.elements[f.key]; if (!el || boxes[f.key]?.hidden) continue;
        let v = el.value; if (v === '') continue;
        if (f.type === 'student') { v = App.schema.students.find(s => whoIs(s) === v.trim())?.id; if (!v) throw new Error('اختر الطالب من القائمة. إن لم يكن موجودًا أضفه من صفحة الطلاب'); }
        out[f.key] = ['int', 'rate'].includes(f.type) ? +v : v;
      }
      const big = [...picker.files].find(f => f.size > 10485760);
      if (big) throw new Error(`الملف «${big.name}» أكبر من 10 ميجابايت`);
      const body = { date: form.elements._date.value, data: out, version: r?.version, anonymous: anon.checked };
      const { id } = r ? await api('PUT', 'records/' + r.id, body) : await api('POST', 'records/' + sec.key, body);
      let failed = '';
      for (const f of picker.files) try { await api('POST', 'files/' + id, f, { 'X-Filename': encodeURIComponent(f.name) }); } catch (x) { failed = `حُفظ السجل، لكن لم يُرفع «${f.name}»: ${x.message}`; }
      d.close(); failed ? toast(failed, true) : toast(sug && !r ? 'وصل اقتراحك إلى هيئة السيطرة' : 'حُفظ السجل'); refresh();
    });
  } }, h('div', { class: 'form' }, h('label', { class: 'field' }, h('span', {}, 'التاريخ'), h('input', { type: 'date', name: '_date', required: true, disabled: ro || (r && !sec.can_add), value: r?.date || preset._date || today() })), fields,
      sug && !r && h('label', { class: 'check full' }, anon, 'إرسال بدون اسمي (لن يظهر في قائمتك بعد الإرسال)'), att),
    r && h('p', { class: 'soft' }, `أضافه ${r.author}، ${stamp(r.created_at)}`),
    (canSave || r) && h('footer', {}, canSave && btn(r ? 'حفظ التعديل' : 'حفظ', null, { type: 'submit', cls: 'main' }),
      r && !locked && sec.can_del && (delall || r.mine) && btn('حذف السجل', e => sure(e, ['حذف هذا السجل؟', 'يختفي من التقارير والإحصائيات.', 'حذف السجل'], async () => { const x = await api('DELETE', 'records/' + r.id), what = `${sec.one}، ${shortDate(r.date)}`; d.close(); toast('حُذف السجل', false, what, undoDelete(x, what)); refresh(); }), { cls: 'danger' })));
  const d = dialog(r ? sec.one : `إضافة ${sec.one}`, form, { wide: true });
  sync();
  return d;
}

/* ---------- نفس أمس: ينقل المحتوى الثابت فقط، والتقييم والفحص يُسجلان من جديد ---------- */
const COPY = { meals: ['meal', 'items', 'benefit_for', 'inspector'], sports: ['kind', 'source', 'activity', 'minutes'] };
async function sameAsYesterday(sec) {
  const recs = await api('GET', `records/${sec.key}?from=${addDays(today(), -7)}&to=${today()}`), now = recs.filter(r => r.date === today());
  const day = recs.map(r => r.date).filter(d => d < today()).sort().at(-1);
  if (!day) throw new Error('لا توجد سجلات في الأيام السبعة الماضية لنقلها');
  const key = r => sec.key === 'meals' ? r.data.meal : r.data.kind + r.data.activity;
  const list = recs.filter(r => r.date === day).reverse();
  const d = dialog('نفس أمس', h('div', { class: 'body' }, h('p', {}, `من سجلات ${day === addDays(today(), -1) ? 'أمس' : longDate(day)}. اختر ما تكرر اليوم، ثم سجل ${sec.key === 'meals' ? 'السلامة والكفاية' : 'الأداء'} لأنها تخص اليوم.`),
    h('div', { class: 'picks' }, list.map(r => { const done = now.some(n => key(n) === key(r)); return h('button', { type: 'button', class: 'pick', disabled: done, onclick: () => { d.close(); openRecord(sec, null, Object.fromEntries(COPY[sec.key].map(k => [k, r.data[k]]))); } },
      h('b', {}, sec.key === 'meals' ? r.data.meal : `${r.data.kind}: ${r.data.activity}`), h('span', {}, sec.key === 'meals' ? r.data.items : r.data.source), done && chip('good', 'سُجلت اليوم')); }))));
}

/* ---------- صفحة قسم ---------- */
async function sectionPage(sec) {
  const st = STATE.range[sec.key] ||= { from: addDays(today(), -30), to: today(), pick: '', q: '' };
  const recs = await api('GET', `records/${sec.key}?from=${st.from}&to=${st.to}`);
  const cols = sec.fields.filter(f => f.list), pf = sec.fields.find(f => f.key === FILTER[sec.key]), info = h('p', { class: 'soft' }), body = h('tbody');
  const empty = h('p', { class: 'empty' }, sec.can_add ? 'لا توجد سجلات في هذه الفترة. أضف أول سجل أو غيّر التاريخ.' : 'لا توجد سجلات في هذه الفترة.');
  const draw = () => {
    const rows = recs.filter(r => (!st.pick || r.data[pf.key] === st.pick) && (!st.q || JSON.stringify([Object.values(r.data), r.student, r.author]).includes(st.q)));
    info.textContent = `عدد السجلات: ${rows.length}`; empty.hidden = rows.length > 0;
    body.replaceChildren(...rows.map(r => h('tr', { class: 'click', onclick: e => { if (!e.target.closest('button')) openRecord(sec, r); } },
      cell('التاريخ', [h('button', { class: 'link', onclick: () => openRecord(sec, r) }, shortDate(r.date)), r.waiting && [' ', chip('warn', 'بانتظار الرفع')]]), cols.map(f => cell(f.label, show(f, r), f.type === 'long' ? 'long' : '')), cell('مرفقات', r.files.length ? [icon('clip'), ` ${r.files.length}`] : '', r.files.length ? '' : 'none'))));
  };
  const dt = k => h('input', { type: 'date', value: st[k], onchange: e => { if (e.target.value) { st[k] = e.target.value; e.target.blur(); route(); } } });
  const pickOpts = [...new Set([...(pf.options || App.schema.schedule.map(x => x[0])), ...recs.map(r => r.data[pf.key]).filter(Boolean)])];
  draw();
  return [h('div', { class: 'head' }, h('div', {}, h('h1', {}, sec.label), h('p', {}, sec.hint)),
    App.schema.can.export && btn('تصدير', e => act(e, () => Demo.save(`export/${sec.key}?from=${st.from}&to=${st.to}`, `${sec.label}.csv`)), { icon: 'down', title: 'تصدير إلى Excel' }),
    COPY[sec.key] && sec.can_add && btn('نفس أمس', e => act(e, () => sameAsYesterday(sec)), { icon: 'repeat' }),
    sec.can_add && btn(`إضافة ${sec.one}`, () => openRecord(sec, null), { icon: 'plus', cls: 'main' })),
  h('section', {}, h('div', { class: 'filters' }, h('label', {}, 'من', dt('from')), h('label', {}, 'إلى', dt('to')),
    h('label', {}, pf.label, h('select', { onchange: e => { st.pick = e.target.value; draw(); } }, h('option', { value: '' }, 'الكل'), pickOpts.map(o => h('option', { value: o, selected: o === st.pick }, o)))),
    h('label', {}, 'بحث', h('input', { type: 'search', value: st.q, oninput: e => { st.q = e.target.value; draw(); } })), info),
  h('div', { class: 'scroll' }, h('table', { class: 'stack' }, h('thead', {}, h('tr', {}, ['التاريخ', ...cols.map(f => f.label), 'مرفقات'].map(x => h('th', {}, x)))), body)), empty)];
}
