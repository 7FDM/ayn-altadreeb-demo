'use strict';
/* ---------- إعدادات الموقع ---------- */
async function settingsPage() {
  const s = await api('GET', 'settings'), tab = STATE.settings || 'look';
  const T = { look: ['الألوان والخط', lookForm], brand: ['الهوية والشعار', brandForm], reports: ['التقارير', reportForm], words: ['الكلمات والعناوين', wordsForm], lists: ['القوائم', listsForm] };
  return [h('div', { class: 'head' }, h('div', {}, h('h1', {}, 'إعدادات الموقع'), h('p', {}, 'ألوان الموقع وخطه وهويته وتقاريره وكلماته وقوائمه.')),
      btn('إرجاع كل الإعدادات', e => sure(e, ['إرجاع كل الإعدادات؟', 'ترجع الألوان والهوية والشعارات والكلمات والقوائم إلى الأصل. السجلات والحسابات وجدول النوبات لا تتأثر.', 'إرجاع الإعدادات'], async () => { const r = await api('DELETE', 'settings'); $('#main form')?.removeAttribute('data-dirty'); await settled('رجعت الإعدادات إلى الأصل', undoDelete(r, 'الإعدادات السابقة')); }), { cls: 'danger' }),
      !App.demo && btn('نسخة احتياطية', e => act(e, () => Demo.save('backup', `ayn-${today()}.json`)), { icon: 'down', title: 'تنزيل كل البيانات في ملف، دون كلمات المرور ومحتوى المرفقات' })),
    h('div', { class: 'tabs in' }, Object.entries(T).map(([k, v]) => h('button', { type: 'button', 'aria-pressed': k === tab, onclick: async () => { if ($('#main [data-dirty]') && !await confirmBox('الانتقال دون حفظ؟', 'لم تحفظ التعديلات، وستُفقد عند الانتقال.', 'انتقال دون حفظ')) return; STATE.settings = k; route(); } }, v[0]))), T[tab][1](s)];
}
const settled = async (msg, back) => { toast(msg, false, '', back); const st = await api('GET', 'state'); applyBrand(st.brand); App.schema = await api('GET', 'schema'); App.version = (await api('GET', 'version')).v; shell(); route(); };
const dirtyForm = (onsave, ...kids) => { const f = h('form', { oninput: () => { f.dataset.dirty = '1'; }, onsubmit: e => { e.preventDefault(); act(e, onsave); } }, kids); return f; };

/* الهوية والشكل والمهلة تُحفظ معًا، وكل تبويب يغير ما يخصه فقط */
const putBrand = (s, v) => api('PUT', 'settings/brand', { value: { ...Object.fromEntries(Object.keys(s.brand_defaults).map(k => [k, s.brand[k]])), ...v } });
/* لوحات من ألوان شعار الكلية: الأخضر والأحمر والذهبي والأسود. [المفتاح، الاسم، وصف، الأساسي، التمييز، الرسوم] */
const PALETTES = [
  ['green', 'أخضر الشعار', 'أخضر شريط الشعار مع ذهبي التاج', '#063d12', '#dcb71f', '#1f7a33'],
  ['light', 'أخضر السنابل', 'أخضر أفتح مع أصفر الشعلة', '#0f5a24', '#f0d84a', '#2b8a3e'],
  ['red', 'أحمر الشعار', 'أحمر الدائرة بدرجة غامقة مع الذهبي', '#7d0d10', '#e8c53a', '#1f7a33'],
  ['black', 'أسود وذهبي', 'أسود الحدود مع ذهبي التاج', '#1c1c17', '#d9b526', '#8a6d00'],
];
const COLORS = ['primary', 'accent', 'chart'];

function lookForm(s) {
  const b = s.brand, pick = (name, l, opts, help) => h('label', { class: 'field' }, h('span', {}, l), h('select', { name }, opts.map(([v, t]) => h('option', { value: v, selected: b[name] === v }, t))), h('small', {}, help));
  const color = (k, l, help) => h('label', { class: 'field' }, h('span', {}, l), h('input', { type: 'color', name: k, value: b[k] }), h('small', {}, help));
  const all = [...PALETTES, ['base', 'الألوان الأصلية', 'ألوان الموقع الأولى', ...COLORS.map(k => s.brand_defaults[k])]];
  const pals = h('div', { class: 'pals' }, all.map(p => h('button', { type: 'button', class: 'pal', 'data-pal': p[0], onclick: () => { COLORS.forEach((k, i) => { f.elements[k].value = p[3 + i]; }); f.dataset.dirty = '1'; preview(); } },
    h('span', { class: 'sw', 'aria-hidden': 'true' }, [3, 4, 5].map(i => h('i', { style: { background: p[i] } }))), h('b', {}, p[1]), h('small', {}, p[2]))));
  const warn = h('p', { class: 'err', role: 'alert' });
  const values = () => ({ ...Object.fromEntries(COLORS.map(k => [k, f.elements[k].value])), size: f.elements.size.value, head: f.elements.head.value });
  /* الاختيار يظهر على الموقع كله فورًا، ولا يثبت إلا بالحفظ */
  const preview = () => { const v = values(); warn.textContent = colorIssue(v); paint(v); pals.childNodes.forEach((x, i) => x.setAttribute('aria-pressed', COLORS.every((k, n) => all[i][3 + n] === v[k]))); };
  const f = dirtyForm(async () => { const v = values(), bad = colorIssue(v); if (bad) throw new Error(bad); await putBrand(s, v); delete f.dataset.dirty; await settled('حُفظ شكل الموقع'); },
    h('h2', {}, 'لوحات من شعار الكلية'), h('p', { class: 'soft gap' }, 'اضغط لوحة لتراها على الموقع كله، ثم احفظ. الانتقال من الصفحة دون حفظ يعيد الألوان السابقة.'), pals,
    h('div', { class: 'looks' }, color('primary', 'اللون الأساسي', 'القوائم والأزرار وترويسة التقارير'), color('accent', 'لون التمييز', 'العلامات والشارات'), color('chart', 'لون الرسوم', 'الأعمدة والخطوط والدوائر'),
      pick('size', 'حجم الخط', [['small', 'صغير'], ['normal', 'عادي'], ['large', 'كبير']], 'للشاشة فقط، والطباعة لا تتغير'), pick('head', 'خط العناوين', [['kufi', 'كوفي'], ['plex', 'خط النصوص نفسه']], 'في الصفحات والتقارير')),
    warn, h('div', { class: 'sample', 'aria-hidden': 'true' }, h('header', {}, printLogo(), h('b', {}, 'ترويسة التقرير'), h('i', {}, 'شارة')),
      h('div', {}, h('span', { class: 'btn main' }, 'زر أساسي'), h('span', { class: 'btn' }, 'زر عادي'), h('span', { class: 'link' }, 'رابط'), h('span', { class: 'mini' }, [40, 65, 55, 90, 75].map(x => h('i', { style: { height: x + '%' } }))))),
    h('p', { class: 'soft' }, 'الأخضر والأصفر والأحمر في حالات النوبات ومستويات التقارير ثابتة، لأن لها معنى واحدًا مهما تغيرت ألوان الموقع.'),
    h('footer', { class: 'row' }, btn('حفظ الشكل', null, { type: 'submit', cls: 'main' }), btn('إلغاء المعاينة', () => { delete f.dataset.dirty; route(); }, { cls: 'ghost' })));
  f.addEventListener('input', preview); preview();
  return h('section', {}, f);
}
/* خانة شعار: رفع أو إزالة. الموقع والطباعة لكل منهما شعاره */
function logoField(label, help, path, img, has) {
  const file = h('input', { type: 'file', accept: 'image/png,image/jpeg', 'aria-label': label });
  return { file, box: h('div', { class: 'field full' }, h('span', {}, label), h('div', { class: 'logo-row' }, img, file, has && btn('إزالة', e => sure(e, [`إزالة «${label}»؟`, 'يعود الشعار الأصلي مكانه.', 'إزالة الشعار'], async () => { const r = await api('DELETE', path); await settled('أُزيل الشعار', undoDelete(r, label)); }), { cls: 'small' })), h('small', {}, help)),
    save: async () => { const x = file.files[0]; if (!x) return; if (x.size > 2097152) throw new Error('الشعار أكبر من 2 ميجابايت'); if (!/^image\/(png|jpeg)$/.test(x.type)) throw new Error('الشعار يجب أن يكون صورة PNG أو JPG'); await api('POST', path, x); } };
}
function brandForm(s) {
  const b = s.brand, logo = logoField('شعار الموقع', 'صورة PNG أو JPG حتى 2 ميجابايت. يظهر في أعلى الموقع وفي صفحة الدخول قبل تسجيل الدخول، فلا تضع فيه معلومة خاصة', 'logo', brandLogo(), b.logo);
  const f = dirtyForm(async () => {
    const v = formOf(f);
    await logo.save(); await putBrand(s, { name: v.name, unit: v.unit, tagline: v.tagline, rights: v.rights });
    delete f.dataset.dirty; await settled('حُفظت الهوية');
  }, h('div', { class: 'form' }, input('اسم الموقع', 'name', 'text', { value: b.name, maxlength: 40 }), input('اسم الجهة أو الوحدة', 'unit', 'text', { value: b.unit, maxlength: 80, required: false, help: 'يظهر في صفحة الدخول وأعلى التقارير المطبوعة' }),
      h('label', { class: 'field full' }, h('span', {}, 'العبارة التعريفية في صفحة الدخول'), h('textarea', { name: 'tagline', rows: 2, maxlength: 200, value: b.tagline })),
      h('label', { class: 'field full' }, h('span', {}, 'سطر الحقوق أسفل الصفحات'), h('input', { name: 'rights', maxlength: 120, value: b.rights })), logo.box),
    h('footer', { class: 'row' }, btn('حفظ الهوية', null, { type: 'submit', cls: 'main' })));
  return h('section', { class: 'narrow' }, f);
}
function reportForm(s) {
  const b = s.brand, logo = logoField('شعار التقارير المطبوعة', 'صورة PNG أو JPG حتى 2 ميجابايت. الأصلي هو شعار الكلية', 'print-logo', printLogo(), b.print_logo);
  const f = dirtyForm(async () => { await logo.save(); await putBrand(s, { late: +f.elements.late.value }); delete f.dataset.dirty; await settled('حُفظت إعدادات التقارير'); },
    h('div', { class: 'form' }, input('مهلة التأخر بالدقائق', 'late', 'number', { value: b.late, min: 1, max: 30, step: 1, help: 'النوبة التي تتأخر أكثر من هذه المهلة تُعد متأخرة. يتغير بها حساب التقارير السابقة أيضًا' }), logo.box),
    h('footer', { class: 'row' }, btn('حفظ', null, { type: 'submit', cls: 'main' })), App.schema.can.arrange && h('p', { class: 'soft' }, 'ترتيب أجزاء التقرير الأسبوعي وإخفاؤها من ', h('a', { href: '#/week' }, 'صفحة التقرير نفسها'), '.'));
  return h('section', { class: 'narrow' }, f);
}
const GROUPS = s => [...Object.keys(App.schema.sections).map(k => [`${k}`, App.schema.sections[k].label, x => x.startsWith(`s.${k}.`) || x.startsWith(`f.${k}.`)]), ['pages', 'عناوين الصفحات', x => x.startsWith('p.')], ['indexes', 'مؤشرات التقرير الأسبوعي', x => x.startsWith('i.')], ['doors', 'أسماء الأبواب في القائمة', x => x.startsWith('d.')], ['roles', 'أسماء الأدوار', x => x.startsWith('r.')]];
const pickGroup = (key, groups) => h('label', { class: 'field' }, h('span', {}, 'الصفحة'), h('select', { onchange: e => { STATE[key] = e.target.value; delete $('#main form')?.dataset.dirty; e.target.blur(); route(); } }, groups.map(g => h('option', { value: g[0], selected: g[0] === STATE[key] }, g[1]))));
function wordsForm(s) {
  const groups = GROUPS(s); STATE.wg ||= groups[0][0];
  const g = groups.find(x => x[0] === STATE.wg), keys = Object.keys(s.defaults).filter(g[2]), K = { label: 'اسم الصفحة', one: 'اسم السجل الواحد', hint: 'وصف الصفحة' };
  const f = dirtyForm(async () => { const v = formOf(f), out = Object.fromEntries(Object.entries(s.words).filter(([k]) => k in s.defaults)); for (const k of keys) out[k] = v[k]; await api('PUT', 'settings/words', { value: out }); delete f.dataset.dirty; await settled('حُفظت الكلمات'); },
    h('p', { class: 'soft gap' }, 'اترك الحقل فارغًا لتعود الكلمة الأصلية المكتوبة فوقه.'),
    h('div', { class: 'form' }, keys.map(k => { const [t, , p] = k.split('.'), name = 'fidr'.includes(t) ? s.defaults[k] : t === 's' ? `${K[p]}: ${s.defaults[k]}` : `${K[p]}: ${s.defaults[k]}`;
      return h('label', { class: 'field' + (p === 'hint' ? ' full' : '') }, h('span', {}, name), h('input', { name: k, maxlength: p === 'hint' ? 300 : 60, value: s.words[k] || '', placeholder: s.defaults[k] })); })),
    h('footer', { class: 'row' }, btn('حفظ الكلمات', null, { type: 'submit', cls: 'main' }), btn('إرجاع كلمات هذه الصفحة', () => { const was = keys.map(k => f.elements[k].value); keys.forEach(k => { f.elements[k].value = ''; }); f.dataset.dirty = '1'; if (was.some(Boolean)) removed('أُفرغت الكلمات', 'كلمات هذه الصفحة', () => keys.forEach((k, i) => { f.elements[k].value = was[i]; }), f); }, { cls: 'ghost' })));
  return h('section', { class: 'narrow' }, pickGroup('wg', groups), h('br'), f);
}
function listsForm(s) {
  const secs = App.schema.sections, groups = Object.values(secs).filter(x => x.fields.some(f => f.custom)).map(x => [x.key, x.label]); STATE.lg ||= groups[0][0];
  const sec = secs[STATE.lg], boxes = {};
  const row = (v, box) => { const it = h('div', { class: 'opt', 'data-item': true }, mover(v || 'الخيار'), h('input', { value: v, maxlength: 80, required: true, 'aria-label': 'الخيار' }), btn('', () => { const at = it.nextElementSibling, name = it.querySelector('input').value; it.remove(); f.dataset.dirty = '1'; removed('حُذف الخيار من القائمة', name || 'خيار فارغ', () => box.insertBefore(it, at?.parentElement === box ? at : null), box); }, { icon: 'close', cls: 'ghost small', title: 'حذف الخيار' })); it.was = v; box.append(it); return it; };
  const fields = sec.fields.filter(x => x.options && !x.review), locked = fields.filter(x => !x.custom);
  const lists = fields.filter(x => x.custom).map(x => { const box = sortable(h('div'), () => { f.dataset.dirty = '1'; }); boxes[`${sec.key}.${x.key}`] = box; x.options.forEach(o => row(o, box));
    return h('fieldset', { class: 'field listbox' }, h('legend', {}, x.label), box, btn('إضافة خيار', () => { row('', box).querySelector('input').focus(); f.dataset.dirty = '1'; }, { icon: 'plus', cls: 'small' })); });
  const f = dirtyForm(async () => { const out = { ...s.lists }; for (const [k, b] of Object.entries(boxes)) out[k] = [...b.querySelectorAll('input')].map(i => i.value.trim());
    /* ما حُذف من كل قائمة ومكانه، ليرجع بالتراجع بعد الحفظ أيضًا */
    const lost = Object.keys(boxes).map(k => [k, (s.lists[k] || s.list_defaults[k]).map((v, i) => [v, i]).filter(([v]) => !out[k].includes(v) && ![...boxes[k].children].some(it => it.was === v))]).filter(([, l]) => l.length);
    await api('PUT', 'settings/lists', { value: out }); delete f.dataset.dirty;
    const gone = lost.flatMap(([, l]) => l.map(x => x[0]));
    await settled('حُفظت القوائم', gone.length ? undoable(gone.join('، '), async () => {
      const s = await api('GET', 'settings'), lists = { ...s.lists };
      for (const [k, l] of lost) { const now = [...(lists[k] || s.list_defaults[k])]; for (const [v, i] of l) if (!now.includes(v)) now.splice(i, 0, v); lists[k] = now; }
      await api('PUT', 'settings/lists', { value: lists }); renewed(true);
    }) : null); },
    h('p', { class: 'soft gap' }, 'رتّب الخيارات بالسحب أو بالأسهم. حذف خيار أو تغييره لا يمس السجلات السابقة.'), h('div', { class: 'form' }, lists),
    locked.length > 0 && h('p', { class: 'soft gap' }, `قوائم ثابتة لأن المؤشرات تُحسب منها: ${locked.map(x => x.label).join('، ')}.`), h('footer', { class: 'row' }, btn('حفظ القوائم', null, { type: 'submit', cls: 'main' }),
      btn('إرجاع القوائم الأصلية', () => { const was = Object.values(boxes).map(b => [b, [...b.children]]); removed('رجعت القوائم الأصلية', 'القوائم كما كانت', () => was.forEach(([b, l]) => b.replaceChildren(...l)), f); for (const [k, b] of Object.entries(boxes)) { b.replaceChildren(); s.list_defaults[k].forEach(o => row(o, b)); } f.dataset.dirty = '1'; }, { cls: 'ghost' })));
  return h('section', {}, pickGroup('lg', groups), h('br'), f);
}

/* ---------- جدول النوبات ---------- */
async function schedulePage() {
  const mark = () => { f.dataset.dirty = '1'; }, box = h('div'), time = it => it.querySelector('.tp input').value;
  const add = (n = '', t = '') => { const it = h('div', { class: 'opt sch', onfocusout: e => { if (!it.contains(e.relatedTarget)) setTimeout(() => settle(box, it, time)); } }, h('input', { value: n, maxlength: 60, required: true, 'aria-label': 'اسم النوبة', class: 'nm' }), timePicker('', t, { required: true, label: 'الوقت المقرر' }), btn('', () => { const at = it.nextElementSibling, name = it.querySelector('.nm').value; it.remove(); mark(); removed('حُذفت النوبة من الجدول', name || 'نوبة جديدة', () => box.insertBefore(it, at?.parentElement === box ? at : null), box); }, { icon: 'close', cls: 'ghost small', title: 'حذف النوبة' })); it.was = n; box.append(it); return it; };
  App.schema.schedule.forEach(r => add(...r));
  const pg = App.schema.pages.schedule;
  const f = dirtyForm(async () => { const order = l => l.sort((a, b) => a[1].localeCompare(b[1])), rows = order([...box.children].map(it => [it.querySelector('.nm').value.trim(), time(it)])), gone = App.schema.schedule.filter(r => !rows.some(x => x[0] === r[0]) && ![...box.children].some(it => it.was === r[0]));
    await api('PUT', 'schedule', { rows }); delete f.dataset.dirty; App.schema = await api('GET', 'schema');
    toast('حُفظ جدول النوبات', false, gone.length ? `حُذف ${gone.map(r => r[0]).join('، ')}` : '', gone.length ? undoable(gone.map(r => r[0]).join('، '), async () => {
      const now = (await api('GET', 'schema')).schedule; await api('PUT', 'schedule', { rows: order([...now, ...gone.filter(r => !now.some(x => x[0] === r[0]))]) }); renewed(true);
    }) : null); route(); }, box,
    h('footer', { class: 'row' }, btn('حفظ الجدول', null, { type: 'submit', cls: 'main' }), btn('إضافة نوبة', () => { add().querySelector('.nm').focus(); mark(); }, { icon: 'plus' })));
  return [h('div', { class: 'head' }, h('div', {}, h('h1', {}, pg.label), h('p', {}, pg.hint))), h('section', { class: 'narrow' }, f)];
}
