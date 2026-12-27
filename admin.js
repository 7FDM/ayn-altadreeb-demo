'use strict';
/* ---------- إعدادات الموقع ---------- */
async function settingsPage() {
  const s = await api('GET', 'settings'), tab = STATE.settings || 'brand';
  const T = { brand: ['الهوية والشعار', brandForm], words: ['الكلمات والعناوين', wordsForm], lists: ['القوائم', listsForm] };
  return [h('div', { class: 'head' }, h('div', {}, h('h1', {}, 'إعدادات الموقع'), h('p', {}, 'هوية الجهة وكلمات الصفحات وقوائم الاختيار. يظهر التعديل عند الجميع خلال ثوانٍ.'))),
    h('div', { class: 'tabs in' }, Object.entries(T).map(([k, v]) => h('button', { type: 'button', 'aria-pressed': k === tab, onclick: () => { if ($('#main [data-dirty]') && !confirm('لم تحفظ التعديلات. هل تريد الانتقال؟')) return; STATE.settings = k; route(); } }, v[0]))), T[tab][1](s)];
}
const settled = async msg => { toast(msg); const st = await api('GET', 'state'); applyBrand(st.brand); App.schema = await api('GET', 'schema'); App.version = (await api('GET', 'version')).v; shell(); route(); };
const dirtyForm = (onsave, ...kids) => { const f = h('form', { oninput: () => { f.dataset.dirty = '1'; }, onsubmit: e => { e.preventDefault(); act(e, onsave); } }, kids); return f; };

function brandForm(s) {
  const b = s.brand, logo = h('input', { type: 'file', accept: 'image/png,image/jpeg' });
  const color = (k, l, help) => h('label', { class: 'field' }, h('span', {}, l), h('input', { type: 'color', name: k, value: b[k] }), h('small', {}, help));
  const f = dirtyForm(async () => {
    const v = formOf(f);
    await api('PUT', 'settings/brand', { value: { name: v.name, unit: v.unit, tagline: v.tagline, primary: v.primary, accent: v.accent } });
    if (logo.files[0]) { if (logo.files[0].size > 2097152) throw new Error('الشعار أكبر من 2 ميجابايت'); await api('POST', 'logo', logo.files[0]); }
    delete f.dataset.dirty; await settled('حُفظت الهوية');
  }, h('div', { class: 'form' }, input('اسم الموقع', 'name', 'text', { value: b.name, maxlength: 40 }), input('اسم الجهة أو الوحدة', 'unit', 'text', { value: b.unit, maxlength: 80, required: false, help: 'يظهر في صفحة الدخول وأعلى الإيجاز المطبوع' }),
      h('label', { class: 'field full' }, h('span', {}, 'العبارة التعريفية في صفحة الدخول'), h('textarea', { name: 'tagline', rows: 2, maxlength: 200, value: b.tagline })),
      color('primary', 'اللون الأساسي', 'لون القوائم والأزرار. اختر درجة غامقة'), color('accent', 'لون التمييز', 'لون العلامات والشارات. اختر درجة فاتحة'),
      h('div', { class: 'field full' }, h('span', {}, 'شعار الجهة'), h('div', { class: 'logo-row' }, h('img', { src: b.logo || 'icon.svg', alt: 'الشعار الحالي' }), logo), h('small', {}, 'صورة PNG أو JPG حتى 2 ميجابايت. يظهر الشعار في صفحة الدخول قبل تسجيل الدخول، فلا تضع فيه معلومة خاصة'))),
    h('footer', { class: 'row' }, btn('حفظ الهوية', null, { type: 'submit', cls: 'main' }), b.logo && btn('إزالة الشعار', e => { if (confirm('إزالة شعار الجهة؟')) act(e, async () => { await api('DELETE', 'logo'); await settled('أُزيل الشعار'); }); }, {}),
      btn('الألوان الأصلية', () => { f.elements.primary.value = s.brand_defaults.primary; f.elements.accent.value = s.brand_defaults.accent; f.dataset.dirty = '1'; }, { cls: 'ghost' })));
  return h('section', { class: 'narrow' }, f);
}
const GROUPS = s => [...Object.keys(App.schema.sections).map(k => [`${k}`, App.schema.sections[k].label, x => x.startsWith(`s.${k}.`) || x.startsWith(`f.${k}.`)]), ['pages', 'عناوين الصفحات', x => x.startsWith('p.')], ['indexes', 'مؤشرات التقرير الأسبوعي', x => x.startsWith('i.')]];
const pickGroup = (key, groups) => h('label', { class: 'field' }, h('span', {}, 'الصفحة'), h('select', { onchange: e => { STATE[key] = e.target.value; delete $('#main form')?.dataset.dirty; e.target.blur(); route(); } }, groups.map(g => h('option', { value: g[0], selected: g[0] === STATE[key] }, g[1]))));
function wordsForm(s) {
  const groups = GROUPS(s); STATE.wg ||= groups[0][0];
  const g = groups.find(x => x[0] === STATE.wg), keys = Object.keys(s.defaults).filter(g[2]), K = { label: 'اسم الصفحة', one: 'اسم السجل الواحد', hint: 'وصف الصفحة' };
  const f = dirtyForm(async () => { const v = formOf(f), out = Object.fromEntries(Object.entries(s.words).filter(([k]) => k in s.defaults)); for (const k of keys) out[k] = v[k]; await api('PUT', 'settings/words', { value: out }); delete f.dataset.dirty; await settled('حُفظت الكلمات'); },
    h('p', { class: 'soft gap' }, 'اترك الحقل فارغًا لتعود الكلمة الأصلية المكتوبة فوقه.'),
    h('div', { class: 'form' }, keys.map(k => { const [t, , p] = k.split('.'), name = t === 'f' || t === 'i' ? s.defaults[k] : t === 's' ? `${K[p]}: ${s.defaults[k]}` : `${K[p]}: ${s.defaults[k]}`;
      return h('label', { class: 'field' + (p === 'hint' ? ' full' : '') }, h('span', {}, name), h('input', { name: k, maxlength: p === 'hint' ? 300 : 60, value: s.words[k] || '', placeholder: s.defaults[k] })); })),
    h('footer', { class: 'row' }, btn('حفظ الكلمات', null, { type: 'submit', cls: 'main' }), btn('إرجاع كلمات هذه الصفحة', () => { keys.forEach(k => { f.elements[k].value = ''; }); f.dataset.dirty = '1'; }, { cls: 'ghost' })));
  return h('section', { class: 'narrow' }, pickGroup('wg', groups), h('br'), f);
}
function listsForm(s) {
  const secs = App.schema.sections, groups = Object.values(secs).filter(x => x.fields.some(f => f.custom)).map(x => [x.key, x.label]); STATE.lg ||= groups[0][0];
  const sec = secs[STATE.lg], boxes = {};
  const row = (v, box) => { const it = h('div', { class: 'opt', 'data-item': true }, mover(v || 'الخيار'), h('input', { value: v, maxlength: 80, required: true, 'aria-label': 'الخيار' }), btn('', () => { it.remove(); f.dataset.dirty = '1'; }, { icon: 'close', cls: 'ghost small', title: 'حذف الخيار' })); box.append(it); return it; };
  const fields = sec.fields.filter(x => x.options && !x.review), locked = fields.filter(x => !x.custom);
  const lists = fields.filter(x => x.custom).map(x => { const box = sortable(h('div'), () => { f.dataset.dirty = '1'; }); boxes[`${sec.key}.${x.key}`] = box; x.options.forEach(o => row(o, box));
    return h('fieldset', { class: 'field listbox' }, h('legend', {}, x.label), box, btn('إضافة خيار', () => { row('', box).querySelector('input').focus(); f.dataset.dirty = '1'; }, { icon: 'plus', cls: 'small' })); });
  const f = dirtyForm(async () => { const out = { ...s.lists }; for (const [k, b] of Object.entries(boxes)) out[k] = [...b.querySelectorAll('input')].map(i => i.value.trim()); await api('PUT', 'settings/lists', { value: out }); delete f.dataset.dirty; await settled('حُفظت القوائم'); },
    h('p', { class: 'soft gap' }, 'رتّب الخيارات بالسحب أو بالأسهم. حذف خيار أو تغييره لا يمس السجلات السابقة.'), h('div', { class: 'form' }, lists),
    locked.length > 0 && h('p', { class: 'soft gap' }, `قوائم ثابتة لأن المؤشرات والتنبيهات تُحسب منها: ${locked.map(x => x.label).join('، ')}.`), h('footer', { class: 'row' }, btn('حفظ القوائم', null, { type: 'submit', cls: 'main' }),
      btn('إرجاع القوائم الأصلية', () => { for (const [k, b] of Object.entries(boxes)) { b.replaceChildren(); s.list_defaults[k].forEach(o => row(o, b)); } f.dataset.dirty = '1'; }, { cls: 'ghost' })));
  return h('section', {}, pickGroup('lg', groups), h('br'), f);
}

/* ---------- جدول النوبات ---------- */
async function schedulePage() {
  const mark = () => { f.dataset.dirty = '1'; }, box = sortable(h('div'), mark);
  const add = (n = '', t = '') => { const it = h('div', { class: 'opt sch', 'data-item': true }, mover(n || 'النوبة'), h('input', { value: n, maxlength: 60, required: true, 'aria-label': 'اسم النوبة', class: 'nm' }), timePicker('', t, { required: true, label: 'الوقت المقرر' }), btn('', () => { it.remove(); mark(); }, { icon: 'close', cls: 'ghost small', title: 'حذف النوبة' })); box.append(it); return it; };
  App.schema.schedule.forEach(r => add(...r));
  const time = it => it.querySelector('.tp input').value, pg = App.schema.pages.schedule;
  const f = dirtyForm(async () => { await api('PUT', 'schedule', { rows: [...box.children].map(it => [it.querySelector('.nm').value, time(it)]) }); delete f.dataset.dirty; App.schema = await api('GET', 'schema'); toast('حُفظ جدول النوبات'); route(); }, box,
    h('footer', { class: 'row' }, btn('حفظ الجدول', null, { type: 'submit', cls: 'main' }), btn('إضافة نوبة', () => { add().querySelector('.nm').focus(); mark(); }, { icon: 'plus' }), btn('ترتيب حسب الوقت', () => { [...box.children].sort((a, b) => time(a).localeCompare(time(b))).forEach(x => box.append(x)); mark(); }, { icon: 'clock', cls: 'ghost' })));
  return [h('div', { class: 'head' }, h('div', {}, h('h1', {}, pg.label), h('p', {}, pg.hint))), h('section', { class: 'narrow' }, f)];
}
