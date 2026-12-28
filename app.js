'use strict';
const STATE = { day: today(), week: today(), range: {} };
let drawing = 0, pending = false;
const rights = () => h('footer', { class: 'rights' }, App.brand ? App.brand.rights : 'جميع الحقوق محفوظة © 2026 | سالم عبدالوهاب الفدامه');

/* ---------- التثبيت كبرنامج على الجهاز. يظهر الزر فقط حين يسمح المتصفح بالتثبيت ---------- */
let installer = null;
const showInstall = () => document.querySelectorAll('.install').forEach(b => { b.hidden = !installer; });
const installBtn = cls => h('button', { type: 'button', class: 'install ' + cls, hidden: !installer, onclick: async () => { const p = installer; if (!p) return; installer = null; showInstall(); $('#usermenu')?.hidePopover(); await p.prompt(); } }, icon('down'), h('span', {}, 'تثبيت على الجهاز'));
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; showInstall(); });
addEventListener('appinstalled', () => { installer = null; showInstall(); toast('ثُبّتت المنصة، وتجدها في قائمة ابدأ أو الشاشة الرئيسية'); });

/* ---------- الدخول ---------- */
function applyBrand(b) {
  App.brand = b;
  paint(b);
  try { localStorage.setItem('ayn-look', JSON.stringify({ primary: b.primary, accent: b.accent, chart: b.chart, size: b.size, head: b.head })); } catch { /* التخزين مغلق */ }
}
async function boot() {
  document.querySelectorAll('dialog').forEach(d => d.remove());
  let s;
  try { s = await api('GET', 'state'); } catch (e) { $('#app').replaceChildren(h('main', {}, h('h1', {}, 'المنصة لا تعمل الآن'), h('p', {}, e.message), btn('إعادة المحاولة', () => location.reload(), { cls: 'main' })), rights()); return; }
  App.user = s.user; App.demo = s.demo; App.trial = s.trial; applyBrand(s.brand);
  if (s.setup) return gate('setup');
  if (!s.user) return gate('login');
  if (s.user.must_change) return gate('change');
  App.schema = await api('GET', 'schema');
  App.version = null;
  shell();
  route();
  api('GET', 'version').then(x => { App.version = x.v; }, () => {});
}
function gate(mode) {
  const B = App.brand;
  const err = h('p', { class: 'err', role: 'alert' });
  const T = { setup: ['إنشاء حساب المدير', 'هذا أول تشغيل. الحساب الذي تنشئه الآن يدير المستخدمين والصلاحيات.', 'إنشاء الحساب'],
    login: ['تسجيل الدخول', 'الحسابات يصدرها مدير النظام.', 'دخول'], change: ['تغيير كلمة المرور', 'اختر كلمة مرور لا يعرفها غيرك قبل المتابعة.', 'حفظ ومتابعة'] }[mode];
  const np = o => input(mode === 'setup' ? 'كلمة المرور' : 'كلمة المرور الجديدة', 'new', 'password', { autocomplete: 'new-password', minlength: 10, help: '10 أحرف على الأقل، فيها حروف وأرقام', ...o });
  const form = h('form', { onsubmit: async e => {
    e.preventDefault(); err.textContent = '';
    const v = Object.fromEntries(new FormData(form)), b = e.submitter;
    if (v.again !== undefined && v.again !== v.new) { err.textContent = 'كلمتا المرور غير متطابقتين'; return; }
    if (b) b.disabled = true;
    try {
      if (mode === 'setup') await api('POST', 'setup', { username: v.username, name: v.name, password: v.new, code: v.code });
      else if (mode === 'login') await api('POST', 'login', { username: v.username, password: v.password, remember: !!v.remember });
      else await api('POST', 'password', { old: v.password, new: v.new });
      await boot();
    } catch (x) { err.textContent = x.message; } finally { if (b) b.disabled = false; }
  } }, h('h2', {}, T[0]), h('p', {}, T[1]),
    mode === 'setup' && [input('رمز التفعيل', 'code', 'text', { dir: 'ltr', autocomplete: 'one-time-code', autofocus: true, help: 'يُستعمل مرة واحدة' }), input('الاسم والرتبة', 'name')],
    mode !== 'change' && input('اسم المستخدم', 'username', 'text', { autocomplete: 'username', dir: 'ltr', autofocus: mode === 'login' }),
    mode !== 'setup' && input(mode === 'login' ? 'كلمة المرور' : 'كلمة المرور الحالية', 'password', 'password', { autocomplete: 'current-password' }),
    mode === 'login' && h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'remember', checked: true }), 'أبقني داخلًا على هذا الجهاز 30 يومًا'),
    mode === 'login' && !App.demo && h('p', { class: 'soft keep-in' }, 'يلزم اختيارها ليفتح الموقع بدون إنترنت بعد إطفاء الجهاز.'),
    mode !== 'login' && [np(), input('أعد كتابتها', 'again', 'password', { autocomplete: 'new-password' })],
    err, btn(T[2], null, { type: 'submit', cls: 'main' }), mode === 'login' && installBtn('btn'));
  $('#app').replaceChildren(h('div', { class: 'gate' }, h('div', { class: 'pic' }, brandLogo(), B.unit && h('p', {}, B.unit), h('h1', {}, B.name),
    h('p', {}, B.tagline)), form, rights()));
  document.title = B.name;
}
function changePw() {
  const f = h('form', { onsubmit: e => { e.preventDefault(); act(e, async () => { const v = Object.fromEntries(new FormData(f)); await api('POST', 'password', v); d.close(); toast('تغيرت كلمة المرور'); }); } },
    input('كلمة المرور الحالية', 'old', 'password', { autocomplete: 'current-password' }), h('br'), input('كلمة المرور الجديدة', 'new', 'password', { minlength: 10, autocomplete: 'new-password', help: '10 أحرف على الأقل، فيها حروف وأرقام' }),
    h('footer', {}, btn('حفظ', null, { type: 'submit', cls: 'main' })));
  const d = dialog('تغيير كلمة المرور', f);
}

/* ---------- الأبواب الأربعة ---------- */
const DOORS = [
  ['today', 'اليوم', 'day', ['day', 's/shifts', 's/lectures', 's/meals', 's/sports', 's/rest', 's/open']],
  ['reports', 'التقارير', 'week', ['week', 'daily', 'breakstats']],
  ['people', 'الطلاب', 'people', ['students', 's/breaks', 'returns', 's/suggestions']],
  ['admin', 'الإدارة', 'gear', ['users', 'settings', 'schedule', 'audit']]];
const FIXED = { settings: 'إعدادات الموقع', users: 'إدارة الحسابات', audit: 'سجل التدقيق', help: 'طريقة الاستخدام' };
const PAGES = { day: dayPage, daily: dailyPage, week: weekPage, breakstats: breakPage, alerts: alertsPage, students: studentsPage, returns: returnsPage, schedule: schedulePage, settings: settingsPage, users: usersPage, audit: auditPage, help: helpPage };
const PAGE_ICONS = { day: 'log', daily: 'day', week: 'week', breakstats: 'chart', alerts: 'bell', students: 'people', returns: 'steps', settings: 'gear', schedule: 'clock', users: 'user', audit: 'lock' };
const title = r => r.startsWith('s/') ? App.schema.sections[r.slice(2)].label : FIXED[r] || App.schema.pages[r].label;
function allowed(r) {
  const { sections, can } = App.schema;
  if (r.startsWith('s/')) return can.browse && !!sections[r.slice(2)];
  if (r === 'help') return true;
  if (['settings', 'users', 'audit'].includes(r)) return can.admin;
  return !!PAGES[r] && !!can[r];
}
const doors = () => DOORS.map(([k, l, ic, items]) => [k, App.schema.doors[k] || l, ic, items.filter(allowed)]).filter(d => d[3].length);

function shell() {
  const { roles } = App.schema, u = App.user, acting = u.role !== u.real_role, B = App.brand;
  /* تقريب المؤشر يعرض محتوى الباب مختصرًا، والضغط يفتح الدرج كاملًا */
  const drawer = door => nav.querySelectorAll('.door').forEach(d => { d.classList.toggle('open', d === door); d.querySelector('button')?.setAttribute('aria-expanded', d === door); });
  const press = e => { const d = e.currentTarget.parentElement, close = d.classList.contains('open'); drawer(close ? null : d); nav.classList.toggle('quiet', close); };
  const link = (k, items) => (r, i) => h('a', { href: '#/' + r, class: k === 'today' && i && r.startsWith('s/') && !items[i - 1].startsWith('s/') ? 'cut' : null }, icon(r.startsWith('s/') ? App.schema.sections[r.slice(2)].icon : PAGE_ICONS[r]), title(r));
  const nav = h('nav', { class: 'doors', 'aria-label': 'الأبواب الرئيسية' }, doors().map(([k, l, ic, items]) => h('div', { class: 'door' },
    items.length < 2 ? h('a', { href: '#/' + items[0], class: 'knob', 'data-door': k }, icon(items[0] === 'schedule' ? 'clock' : ic), h('span', {}, items[0] === 'schedule' ? title('schedule') : l))
      : [h('button', { type: 'button', class: 'knob', 'data-door': k, 'aria-expanded': false, 'aria-controls': 'fly-' + k, onclick: press }, icon(ic), h('span', {}, l)),
        h('div', { class: 'fly', id: 'fly-' + k }, h('b', {}, l), items.map(link(k, items)))])));
  const shade = h('div', { class: 'shade noprint', onclick: () => drawer(null) });
  /* بعد اختيار صفحة، أو بزر Esc، تختفي القائمة حتى يبتعد المؤشر ويعود */
  nav.addEventListener('click', e => { if (e.target.closest('a')) { drawer(null); nav.classList.add('quiet'); if (e.detail) document.activeElement?.blur(); } });
  nav.addEventListener('keydown', e => { if (e.key === 'Escape') { nav.querySelector('.open > .knob')?.focus(); drawer(null); nav.classList.add('quiet'); } });
  nav.addEventListener('pointerleave', () => nav.classList.remove('quiet'));
  nav.addEventListener('focusout', e => { if (e.relatedTarget && !nav.contains(e.relatedTarget)) drawer(null); });
  const as = role => e => act(e, async () => { menu.hidePopover(); await api('POST', 'act-as', { role }); STATE.topic = ''; location.hash = ''; await boot(); toast(role ? `تعمل الآن بدور ${roles[role]}` : 'عدت إلى حسابك الأساسي'); });
  const menu = h('div', { popover: 'auto', class: 'menu', id: 'usermenu' }, h('p', {}, h('b', {}, u.name), h('span', {}, roles[u.role])),
    u.switch.length > 0 && [h('h3', {}, 'العمل بدور آخر'), acting && h('button', { onclick: as(null) }, icon('back'), 'العودة إلى حسابي'), u.switch.filter(r => r !== u.role).map(r => h('button', { onclick: as(r) }, icon('swap'), roles[r]))],
    h('h3', {}, 'الحساب'), installBtn(''), h('button', { onclick: () => { menu.hidePopover(); location.hash = '#/help'; } }, icon('help'), 'طريقة الاستخدام'), h('button', { onclick: () => { menu.hidePopover(); changePw(); } }, icon('key'), 'تغيير كلمة المرور'),
    h('button', { onclick: e => act(e, async () => { if (Demo.leave && !Demo.leave()) return; await api('POST', 'logout', {}); location.hash = ''; boot(); }) }, icon('out'), 'تسجيل الخروج'));
  $('#app').replaceChildren(h('div', { class: 'shell' + (nav.querySelectorAll('a').length < 2 ? ' solo' : '') }, h('header', { class: 'top' }, h('a', { class: 'brand', href: '#/' }, brandLogo(), h('span', {}, h('b', {}, B.name), B.unit && h('small', {}, B.unit))),
      App.schema.can.search && h('button', { type: 'button', class: 'search', onclick: searchBox, 'aria-label': 'بحث' }, icon('search'), h('span', {}, 'ابحث برقم طالب أو عنوان محاضرة')), h('span', { class: 'live', id: 'live' }),
      allowed('alerts') && h('a', { class: 'btn ghost bell', href: '#/alerts', 'aria-label': 'التنبيهات' }, icon('bell'), h('b', { id: 'nalerts', hidden: true })),
      h('button', { type: 'button', class: 'btn ghost me', popovertarget: 'usermenu', 'aria-label': 'حسابي' }, icon('user'), h('span', {}, roles[u.role])), menu), shade,
    nav, h('div', { class: 'page' }, Demo.bar?.(), acting && h('div', { class: 'acting' }, h('span', {}, `تعمل بدور ${roles[u.role]}. كل إجراء يُسجل باسمك.`), btn('العودة إلى حسابي', as(null), { cls: 'small', icon: 'back' })),
      App.demo && h('div', { class: 'demo' }, 'نسخة تجريبية: البيانات مختلقة، وما تكتبه يُحفظ في هذا المتصفح فقط دون حماية. لا تكتب بيانات حقيقية.'),
      App.trial && h('div', { class: 'demo' }, 'فترة التجربة: البيانات مختلقة. لا تُدخل أسماء حقيقية قبل موافقة الجهة.'), h('div', { class: 'tabs', id: 'tabs' }), h('main', { id: 'main', tabindex: -1 }), rights())));
}
async function route() {
  if (!App.schema) return;
  const home = allowed('day') ? 'day' : doors()[0]?.[3][0] || 'help';
  let r = location.hash.slice(2) || home;
  const person = /^student\/(\d+|q:[\w:-]+)$/.exec(r);
  if (person ? !App.schema.can.students : !allowed(r)) r = home;
  const base = person ? 'students' : r, door = doors().find(d => d[3].includes(base));
  document.querySelectorAll('.fly a').forEach(a => a.getAttribute('href') === '#/' + base ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  document.querySelectorAll('.knob').forEach(a => door && a.dataset.door === door[0] ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
  /* صفحات «اليوم» في الدرج وحده، فلا شريط فوقها */
  $('#tabs').hidden = !door || door[0] === 'today' || door[3].length < 2;
  $('#tabs').replaceChildren(...(door ? door[3].map(k => h('a', { href: '#/' + k, 'aria-current': k === base ? 'page' : null }, title(k))) : []));
  const t = $('#tabs [aria-current]'); if (t) { const a = t.getBoundingClientRect(), b = $('#tabs').getBoundingClientRect(); if (a.left < b.left || a.right > b.right) $('#tabs').scrollLeft += a.left - b.left - (b.width - a.width) / 2; }
  const me = ++drawing, same = App.route === r, y = scrollY;
  paint(App.brand); /* يلغي معاينة ألوان لم تُحفظ */
  App.route = r; pending = false; Demo.turn?.();
  /* الصفحة المحفوظة تظهر فورًا، والشريط لما يتأخر فقط */
  const slow = setTimeout(() => $('#main')?.classList.add('wait'), 150);
  try {
    const page = await (person ? studentPage(person[1]) : r.startsWith('s/') ? sectionPage(App.schema.sections[r.slice(2)]) : PAGES[r]());
    if (me !== drawing) return;
    $('#tip').hidden = true;
    $('#main').replaceChildren(...[page].flat(4).filter(Boolean));
    if (!same) { $('#main').classList.remove('in'); void $('#main').offsetWidth; $('#main').classList.add('in'); }
    document.title = `${$('#main h1')?.textContent || title(base)} | ${App.brand.name}`;
    $('#live').textContent = Demo.seen?.() || `آخر تحديث ${nowTime()}`;
    scrollTo(0, same ? y : 0);
    badge();
  } catch (e) {
    if (e.status === 401) return boot();
    if (me === drawing) $('#main').replaceChildren(h('h1', {}, 'تعذر فتح الصفحة'), h('p', {}, e.message), btn('إعادة المحاولة', route));
  } finally { clearTimeout(slow); if (me === drawing) $('#main')?.classList.remove('wait'); }
}
async function badge() {
  const n = $('#nalerts'); if (!n) return;
  try { const open = (await api('GET', 'alerts')).filter(a => !a.ack).length; n.textContent = open; n.hidden = !open; n.parentElement.setAttribute('aria-label', `التنبيهات المفتوحة: ${open}`); } catch { /* تظهر المشكلة في الصفحة نفسها */ }
}
addEventListener('hashchange', route);

/* ---------- البحث في كل شيء ---------- */
function searchBox() {
  if ($('dialog') || !App.schema.can.search) return;
  const out = h('div', { class: 'found' }), q = h('input', { type: 'search', placeholder: 'رقم طالب، اسم، عنوان محاضرة، إصابة', 'aria-label': 'بحث', autofocus: true });
  let timer, seq = 0;
  const run = async () => {
    const v = q.value.trim(), me = ++seq;
    if (!v) { out.replaceChildren(h('p', { class: 'soft' }, 'اكتب أي كلمة أو رقم. يمكنك فتح البحث من أي صفحة بـ Ctrl+K.')); return; }
    try {
      const r = await api('GET', 'search?q=' + encodeURIComponent(v)); if (me !== seq) return;
      const pages = doors().flatMap(d => d[3]).filter(k => title(k).includes(v)), secs = App.schema.sections;
      const row = (ic, t, s, fn) => h('button', { type: 'button', onclick: fn }, icon(ic), h('span', {}, h('b', {}, t), h('small', {}, s)));
      out.replaceChildren(...[pages.length && [h('h3', {}, 'الصفحات'), pages.map(k => row('open_page', title(k), '', () => { d.close(); location.hash = '#/' + k; }))],
        r.students.length && [h('h3', {}, 'الطلاب'), r.students.map(s => row('people', whoIs(s), unitOf(s), () => { d.close(); location.hash = '#/student/' + s.id; }))],
        r.records.length && [h('h3', {}, 'السجلات'), r.records.map(x => row(secs[x.section].icon, x.student ? `${x.student.name}: ${x.data.injury}` : x.data.title || x.data.activity || x.data.meal || x.data.type || x.data.kind, `${secs[x.section].label}، ${shortDate(x.date)}`, () => { d.close(); openRecord(secs[x.section], x); }))]].flat(3).filter(Boolean));
      if (!out.children.length) out.replaceChildren(h('p', {}, `لا توجد نتائج لـ «${v}». جرّب جزءًا من الاسم أو الرقم.`));
    } catch (e) { if (me === seq) out.replaceChildren(h('p', { class: 'err' }, e.message)); }
  };
  q.addEventListener('input', e => { e.stopPropagation(); clearTimeout(timer); timer = setTimeout(run, 200); });
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); out.querySelector('button')?.click(); } });
  const d = dialog('بحث', h('div', { class: 'body' }, q, out), { wide: true });
  run();
}
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK' && App.schema && App.user) { e.preventDefault(); searchBox(); } });

/* تحديث مستمر: نسأل الخادم كل مدة، ولا نعيد الرسم أثناء الكتابة */
let lastPing = Date.now();
async function redraw() {
  const look = JSON.stringify([App.brand, App.schema]);
  App.schema = await api('GET', 'schema'); applyBrand((await api('GET', 'state')).brand);
  if (look !== JSON.stringify([App.brand, App.schema])) shell();
  await route();
}
/* وصل من الخادم ما يختلف عن المعروض. whole: تغيرت الصلاحيات أو الهوية أيضًا */
let renewing = 0, whole = false;
function renewed(all) {
  whole ||= !!all; clearTimeout(renewing);
  renewing = setTimeout(() => { if (!App.schema || !App.user) return; if (busy()) { pending = true; return; } const f = whole ? redraw : route; whole = false; f().catch(e => { if (e.status === 401) boot(); }); }, 60);
}
const busy = () => $('dialog') || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName) || $('#main [data-dirty]') || $(':popover-open');
setInterval(async () => {
  if (!App.user || !App.schema || document.hidden) return;
  try {
    const { v } = await api('GET', 'version');
    if (App.version === null) App.version = v; else if (v !== App.version) { App.version = v; pending = true; Demo.stale?.(); }
    if (pending && !busy()) await redraw(); else if (pending) $('#live').textContent = 'توجد بيانات جديدة، ستظهر بعد إنهاء الكتابة';
  } catch (e) {
    if (e.status === 401 && !$('dialog')) { App.schema = null; boot(); } else if (e.status === 0) $('#live').textContent = 'انقطع الاتصال بالخادم';
  }
}, Demo.every);
['keydown', 'pointerdown'].forEach(ev => addEventListener(ev, () => { if (App.schema && Date.now() - lastPing > 240000) { lastPing = Date.now(); api('GET', 'version').catch(() => {}); } }, { passive: true }));
const refresh = async () => { const v = api('GET', 'version').then(x => { App.version = x.v; }); await route(); await v.catch(() => {}); };

/* ملخص الصلاحيات كما يطبقه الخادم، حتى يعرف المدير ما يفتحه كل دور قبل أن يمنحه */
function accessTable() {
  const td = (l, v) => h('td', { 'data-l': l }, v), list = x => x.length === Object.keys(App.schema.sections).length ? 'كل الأقسام' : x.join('، ');
  return h('section', {}, h('h2', {}, 'ماذا يرى كل دور؟'), h('p', { class: 'soft gap' }, 'هذه البداية لكل دور. ولك أن تزيد أو تنقص لأي حساب من زر «الصلاحيات».'), h('table', { class: 'stack' }, h('thead', {}, h('tr', {}, ['الدور', 'يطّلع على', 'يسجل في', 'التقارير', 'جدول النوبات'].map(x => h('th', {}, x)))),
    h('tbody', {}, App.schema.access.map(r => { const has = k => r.perms.includes(k); return h('tr', {}, td('الدور', h('b', {}, r.label)), td('يطّلع على', has('browse') ? list(r.read) : 'التقارير فقط'), td('يسجل في', list(r.write) || 'لا شيء'), td('التقارير', [has('day') && 'اليومي', has('week') && 'الأسبوعي'].filter(Boolean).join(' و') || 'لا شيء'), td('جدول النوبات', has('schedule') ? 'يعدله' : 'لا يعدله')); }))));
}
/* ---------- إدارة الحسابات: لمدير النظام وحده ---------- */
/* مربعات صلاحيات حساب واحد. اختيار صلاحية يختار ما تحتاجه، وإزالتها تزيل ما يعتمد عليها */
function permsBox(start, onchange) {
  const { perms, needs, labels, modes, fields } = App.schema, boxes = {}, counts = {}, on = k => !!boxes[k]?.checked, fs = k => fields[k].map(([f]) => `field.${k}.${f}`), writes = k => on('add.' + k) || on('edit.' + k);
  const flip = (k, v) => { if (!boxes[k]) return; boxes[k].checked = v; if (v) (needs[k] || []).filter(x => !on(x)).forEach(x => flip(x, true)); else Object.keys(needs).filter(x => needs[x].includes(k) && on(x)).forEach(x => flip(x, false)); };
  const tally = () => Object.keys(labels).forEach(k => { const n = fs(k).filter(on).length; counts[k].textContent = !writes(k) ? 'لا يسجل' : n === fs(k).length ? 'كل الخانات' : `${n} من ${fs(k).length}`; });
  /* من يضيف أو يعدل يحتاج خانة يكتب فيها، ومن له خانة يحتاج أن يعدل */
  const picked = (k, v) => {
    flip(k, v);
    const [m, s] = k.split('.');
    if (m === 'field') { if (v && !writes(s)) flip(boxes['edit.' + s] ? 'edit.' + s : 'add.' + s, true); if (!fs(s).some(on)) ['add', 'edit'].forEach(x => flip(`${x}.${s}`, false)); }
    else if (s && v && ['add', 'edit'].includes(m) && fs(s).filter(on).length <= (needs[k] || []).length - 1) fs(s).forEach(x => flip(x, true));
    if (s && !writes(s)) fs(s).forEach(x => flip(x, false));
    tally(); onchange();
  };
  const box = (k, label) => boxes[k] = h('input', { type: 'checkbox', 'aria-label': label, onchange: e => picked(k, e.target.checked) });
  const rows = Object.entries(labels).map(([k, l]) => {
    const more = h('tr', { class: 'pf', hidden: true }, h('td', { colspan: modes.length + 2 }, h('div', {}, fields[k].map(([f, t]) => h('label', { class: 'check' }, box(`field.${k}.${f}`, `${l}: يسجل ${t}`), t)))));
    const open = h('button', { type: 'button', class: 'link', 'aria-expanded': false, 'aria-label': `خانات ${l}`, onclick: () => { more.hidden = !more.hidden; open.setAttribute('aria-expanded', !more.hidden); } }); counts[k] = open;
    return [h('tr', {}, h('td', {}, l), modes.map(([m, t]) => h('td', {}, m === 'edit' && k === 'suggestions' ? '' : h('label', {}, box(`${m}.${k}`, `${l}: ${t}`)))), h('td', {}, open)), more];
  });
  const el = h('div', { class: 'perms' }, h('table', {}, h('thead', {}, h('tr', {}, ['القسم', ...modes.map(m => m[1]), 'ما يسجله'].map(t => h('th', {}, t)))), h('tbody', {}, rows)),
    h('p', { class: 'soft' }, 'اضغط الكلمة التي تحت «ما يسجله» لتختار الخانات التي يكتبها بنفسه، وبقية الخانات يراها ولا يغيرها. من يطّلع على قسم دون «صفحات الأقسام» يرى سجلاته داخل التقارير فقط.'),
    [...new Set(perms.map(p => p[1]))].map(g => h('div', {}, h('h3', {}, g), perms.filter(p => p[1] === g).map(([k, , l]) => h('label', { class: 'check' }, box(k, l), l)))));
  const set = list => { Object.keys(boxes).forEach(k => { boxes[k].checked = list.includes(k); }); tally(); };
  set(start);
  return { el, set, get: () => Object.keys(boxes).filter(on) };
}
async function usersPage() {
  const all = await api('GET', 'users'), { roles, access } = App.schema, me = App.user.id;
  const same = (a, b) => a.length === b.length && a.every(k => b.includes(k)), of = k => access.find(a => a.key === k).perms;
  const put = (u, o) => api('PUT', 'users/' + u.id, { name: u.name, username: u.username, role: u.role, active: !!u.active, ...o });
  const edit = (u, open) => {
    const own = u?.id === me, tick = (l, on) => { const c = h('input', { type: 'checkbox', checked: on }); return [c, h('label', { class: 'check full' }, c, l)]; };
    const [must, mustBox] = tick('يُطلب منه تغيير كلمة المرور عند أول دخول', !own), [active, activeBox] = tick('الحساب مفعل', u ? !!u.active : true), about = h('small', { class: 'soft' });
    const note = () => { const full = role.value === 'admin', own = same(box.get(), of(role.value)); more.hidden = full; back.hidden = own; about.textContent = full ? 'كل الصلاحيات، ومنها إدارة الحسابات والإعدادات.' : own ? 'صلاحيات الدور كما هي. افتح «تخصيص الصلاحيات» لتزيد أو تنقص.' : 'صلاحيات مخصصة لهذا الحساب.'; };
    const role = h('select', { name: 'role', required: true, disabled: own, onchange: () => { box.set(of(role.value)); note(); } }, Object.entries(roles).map(([k, l]) => h('option', { value: k, selected: k === (u?.role || 'officer') }, l)));
    const box = permsBox(u ? u.perms : of(role.value), () => note()), back = btn('إرجاع صلاحيات الدور', () => { box.set(of(role.value)); note(); }, { icon: 'back', cls: 'small' });
    const more = h('details', { class: 'full', open: !!open }, h('summary', {}, 'تخصيص الصلاحيات'), box.el, back);
    note();
    const pwBox = () => input(u ? 'كلمة المرور الجديدة' : 'كلمة المرور', 'password', 'password', { minlength: 10, autocomplete: 'new-password', help: '10 أحرف على الأقل، فيها حروف وأرقام' });
    /* لا توضع الخانة إلا بطلب، حتى لا يملأها المتصفح وحده فتتغير كلمة المرور عند حفظ تعديل آخر */
    const renew = h('div', { class: 'field full' }, btn('تغيير كلمة المرور', () => { const x = pwBox(); renew.replaceWith(x, mustBox); x.querySelector('input').focus(); }, { icon: 'key', cls: 'small' }));
    const f = h('form', { onsubmit: e => { e.preventDefault(); act(e, async () => {
      const v = { ...formOf(f), role: role.value, active: active.checked, must_change: must.checked, perms: box.get() };
      await (u ? put(u, v) : api('POST', 'users', v)); d.close(); toast(u ? 'حُفظ الحساب' : `أُنشئ حساب ${v.username}`); if (own) return boot(); route();
    }); } }, h('div', { class: 'form' }, input('الاسم والرتبة', 'name', 'text', { value: u?.name, maxlength: 120 }), input('اسم المستخدم', 'username', 'text', { value: u?.username, dir: 'ltr', autocomplete: 'off', maxlength: 40, help: 'يدخل به، دون مسافات' }),
      h('label', { class: 'field full' }, h('span', {}, 'الدور'), role, about),
      u ? renew : [pwBox(), mustBox], u && !own && activeBox, more), h('footer', {}, btn('حفظ', null, { type: 'submit', cls: 'main' })));
    const d = dialog(u ? `تعديل حساب ${u.name}` : 'إنشاء حساب', f, { wide: true });
    if (open) more.scrollIntoView({ block: 'nearest' });
  };
  const toggle = u => e => act(e, async () => { await put(u, { active: !u.active }); toast(u.active ? `أُوقف حساب ${u.name}` : `فُعّل حساب ${u.name}`); route(); });
  const del = u => e => { if (confirm(`حذف حساب ${u.name}؟ لن يستطيع الدخول، وتبقى سجلاته السابقة باسمه.`)) act(e, async () => { await api('DELETE', 'users/' + u.id); toast('حُذف الحساب'); route(); }); };
  return [h('div', { class: 'head' }, h('div', {}, h('h1', {}, FIXED.users), h('p', {}, 'أنشئ حسابًا لكل شخص، واختر دوره، وزد في صلاحياته أو أنقص منها متى شئت.')), btn('إنشاء حساب', () => edit(null), { icon: 'plus', cls: 'main' })),
    App.demo && h('p', { class: 'soft gap' }, 'الحسابات محفوظة في هذا المتصفح فقط، فلا يدخل بها أحد من جهاز آخر.'),
    h('section', {}, h('table', { class: 'stack' }, h('thead', {}, h('tr', {}, ['الاسم', 'اسم المستخدم', 'الصلاحية', 'آخر دخول', 'الحالة', ''].map(x => h('th', {}, x)))), h('tbody', {}, all.map(u => h('tr', {}, h('td', { 'data-l': 'الاسم' }, h('b', {}, u.name)), h('td', { 'data-l': 'اسم المستخدم' }, h('bdi', {}, u.username)), h('td', { 'data-l': 'الصلاحية' }, roles[u.role], u.custom && [' ', chip('warn', 'مخصصة')]), h('td', { 'data-l': 'آخر دخول' }, u.last_login ? stamp(u.last_login) : 'لم يدخل بعد'), h('td', { 'data-l': 'الحالة' }, u.active ? chip('good', 'مفعل') : chip('bad', 'موقوف')),
      h('td', { class: 'go' }, h('div', { class: 'go-b' }, btn('تعديل', () => edit(u), { cls: 'small' }), u.role !== 'admin' && btn('الصلاحيات', () => edit(u, true), { cls: 'small' }), u.id !== me && [btn(u.active ? 'إيقاف' : 'تفعيل', toggle(u), { cls: 'small' }), btn('حذف', del(u), { cls: 'small danger' })]))))))), accessTable()];
}
async function auditPage() {
  const a = await api('GET', 'audit');
  return [h('div', { class: 'head' }, h('div', {}, h('h1', {}, 'سجل التدقيق'), h('p', {}, 'آخر 500 عملية. يُسجل كل دخول وإضافة وتعديل وحذف وتصدير.')), a.ok ? chip('good', 'السجل سليم ومتسلسل') : chip('bad', 'تحذير: السجل عُبث به خارج المنصة')),
    h('section', {}, h('table', { class: 'stack' }, h('thead', {}, h('tr', {}, ['الوقت', 'المستخدم', 'العملية', 'التفاصيل'].map(x => h('th', {}, x)))), h('tbody', {}, a.rows.map(r => h('tr', {}, h('td', { 'data-l': 'الوقت' }, stamp(r.at)), h('td', { 'data-l': 'المستخدم' }, r.who), h('td', { 'data-l': 'العملية' }, r.action), h('td', { 'data-l': 'التفاصيل' }, r.detail && h('button', { class: 'link', onclick: () => { let t = r.detail; try { t = JSON.stringify(JSON.parse(t), null, 2); } catch { /* نص عادي */ } dialog(r.action, h('div', { class: 'body' }, h('p', { style: { 'white-space': 'pre-wrap', 'overflow-wrap': 'anywhere' } }, t)), { wide: true }); } }, 'عرض')))))))];
}
function helpPage() {
  const { can, sections, pages } = App.schema, has = k => sections[k]?.can_write, role = App.user.role;
  const ready = h('p', { class: 'para', role: 'status' }); Demo.standby?.().then(t => { ready.textContent = t; }, () => {});
  /* التخزين الدائم: يمنع المتصفح من حذف المحفوظ من نفسه. القرار للمتصفح، فتُعرض حالته ويمكن طلبه من جديد */
  const lasting = h('div', { style: { margin: '.5rem 0 .8rem' } }), room = navigator.storage, showLasting = asked => room?.persisted?.().then(on => lasting.replaceChildren(
    h('p', { class: 'para', role: 'status' }, on ? 'التخزين الدائم مفعّل: لا يحذف المتصفح الموقع وبياناته من نفسه، ولو امتلأ الجهاز. مسحك لبيانات المتصفح يحذفها.'
      : asked ? 'لم يوافق المتصفح على التخزين الدائم. ثبّت المنصة على الجهاز وافتحها من أيقونتها، ثم اطلبه من جديد. وفي Firefox اختر السماح حين يسألك.'
        : 'التخزين الدائم غير مفعّل: قد يحذف المتصفح المحفوظ إن امتلأ الجهاز.'),
    ...(on ? [] : [h('div', { class: 'acts' }, btn('تفعيل التخزين الدائم', e => act(e, async () => { await room.persist(); await showLasting(true); })), installBtn('btn'))])));
  if (Demo.standby) showLasting()?.catch(() => {});
  const S = (t, ...p) => h('section', {}, h('h2', {}, t), p.filter(Boolean).map(x => h('p', { class: 'para' }, x)));
  return [h('div', { class: 'head' }, h('div', {}, h('h1', {}, 'طريقة الاستخدام'), h('p', {}, `ما تحتاجه بصلاحية ${App.schema.roles[role]}.`))), h('div', { class: 'narrow' },
    has('shifts') && S('أثناء اليوم', `افتح «${pages.day.label}»، وهو أول صفحة بعد الدخول. اضغط «تسجيل» أمام النوبة ليُحفظ الوقت الحالي، أو اكتب وقتها أولًا إن فات. وعند انتهائها اضغط «تسجيل الانتهاء»، فيظهر في التقرير متوسط وقت التنفيذ.`, 'لوحة الوقت: اضغط الساعة ثم الدقيقة، أو اكتب الأرقام مباشرة مثل 0730.', 'بعد انتهاء النوبة اضغط «إكمال التقييم» لتسجيل الحضور والانضباط والتأقلم.'),
    Object.values(sections).some(s => s.can_write) && S('تسجيل الأقسام', `الأقسام التي تسجل فيها: ${Object.values(sections).filter(s => s.can_write).map(s => s.label).join('، ')}.`, 'مع كل سجل يمكنك إرفاق PDF أو صورة أو Word أو Excel أو PowerPoint.', (has('meals') || has('sports')) && 'زر «نفس أمس» ينقل الأصناف أو محتوى الحصة فقط. السلامة والكفاية والأداء تُسجل كل يوم لأنها تخص اليوم نفسه.'),
    can.search && S('البحث', 'اضغط خانة البحث في الأعلى أو Ctrl+K، واكتب رقم طالب أو عنوان محاضرة أو إصابة.'),
    can.schedule && S(pages.schedule.label, 'أضف نوبة أو احذفها أو غيّر اسمها ووقتها المقرر، ثم اضغط «حفظ الجدول». تترتب النوبات حسب وقتها تلقائيًا. التعديل لا يغير السجلات السابقة.'),
    can.week && S('التقارير', 'التقرير الأسبوعي يُبنى تلقائيًا من سجلات الأيام. الأزرار الصغيرة فوق كل رسم تغيّر شكله أو تعرض أرقامه كجدول.', 'اضغط دائرة أي جانب، أو المؤشر العام، لترى على ماذا بُني المستوى وأي السجلات خفّضته.', `تقرير النوبات اليومي يجمع نوبات اليوم كلها${has('shifts') ? ': اضغط «تعديل التقرير» لكتابة مكونات كل نوبة ووقتها وهل نُفذت' : ''}.`, 'المؤشر من 100. النوبات: الالتزام بالوقت والانضباط والتأقلم. الإعاشة: السلامة والكفاية والفائدة. الراحة: الدقائق المنفذة من المقررة. المحاضرات: تقييم الأثر. الرياضة: الأداء والتأقلم ومناسبة الجدول. المشاة: الأداء والتوافق.', '85 فأكثر ممتاز، 70 فأكثر جيد، 50 فأكثر يحتاج متابعة، وأقل من ذلك ضعيف.'),
    can.students && S('مؤشر خطر الإصابة', 'النقاط من 100: استراحة واحدة خلال 60 يومًا 20، واثنتان 40، وثلاث فأكثر 55. تكرار الإصابة نفسها 15. خطة عودة لم تكتمل 10. حِمل عالٍ في آخر 3 أيام 15. راحة ناقصة 15.', 'من 60 أحمر، ومن 30 أصفر، وأقل من ذلك أخضر. الأوزان تقديرية ويجب أن يراجعها المختص، والقرار الطبي للعيادة.'),
    can.returns && S(pages.returns.label, 'تُفتح خطة العودة تلقائيًا مع كل استراحة: راحة، ثم تمرين خفيف، ثم نصف حصة، ثم حصة كاملة.', 'قسم التدريب يطلب الانتقال، والموافقة من الشؤون الرياضية أو هيئة السيطرة أو المدير. لا يبدأ التمرين قبل انتهاء مدة الاستراحة.'),
    can.roster && S('استيراد الطلاب', 'من باب «الطلاب» اضغط «استيراد من ملف». اختر الكشف بأي صيغة: Excel أو Word أو PDF أو PowerPoint أو CSV أو صورة. راجع الأسماء وعدّلها ثم اعتمدها.', 'لا يُؤخذ رقم على أنه عسكري إلا إذا كان عنوانه واضحًا أو أكدته أنت. وأي عمود غير موجود في جدولك يُعرض عليك لإضافته.', 'اختر سرية طلاب الملف قبل إرفاقه إن أردت. وإن خلا الملف من عمود آخر فاكتبه مرة واحدة في نافذة المراجعة لتُضاف لكل طلاب الملف، أو اتركها فارغة. ولتعديل المسجلين حدّدهم في الجدول ثم اختر العمود واكتب القيمة.', 'الصور والأوراق الممسوحة تُقرأ أيضًا، لكنها أقل دقة من الملف الأصلي فراجعها قبل الاعتماد.'),
    can.approve && S('آخر اليوم', 'راجع ملخص الأقسام ثم اضغط «اعتماد الإيجاز». تُقفل سجلات اليوم، ويمكن فتحها بإلغاء الاعتماد مع كتابة السبب.'),
    App.user.switch.length > 0 && S('العمل بدور آخر', 'من زر حسابك في الأعلى اختر الدور. ترى المنصة كما يراها صاحب الدور، ويُسجل كل إجراء باسمك. اضغط «العودة إلى حسابي» للرجوع.'),
    Demo.standby && h('section', {}, h('h2', {}, 'العمل بدون إنترنت'), ready, lasting, h('p', { class: 'para' }, 'سجّل كالمعتاد، ويُرفع ما سجلته حين يعود الاتصال والموقع مفتوح. تسجيل الخروج يمسح البيانات من الجهاز، فيحتاج الدخول بعده إلى اتصال.'), h('p', { class: 'para' }, 'في الآيفون استعمل المنصة من أيقونتها في الشاشة الرئيسية، وسجّل الدخول من داخلها. متصفح Safari قد يحذف بيانات المواقع التي لم تُفتح منذ أسبوع.')),
    S('تثبيت المنصة كبرنامج', 'في ويندوز: افتح المنصة بمتصفح Edge أو Chrome، ثم اضغط «تثبيت على الجهاز» في صفحة الدخول أو في قائمة حسابك.', 'في الآيفون: من Safari اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية». في أندرويد: من قائمة Chrome اختر التثبيت.'),
    !App.demo ? S('حسابك', 'ما تحفظه يصل إلى الخادم، ويراه من له الصلاحية من أي جهاز. ودون اتصال تفتح آخر البيانات المحفوظة في جهازك، ويُحفظ فيه ما تسجله وتعدله ثم يُرفع حين يعود الاتصال والموقع مفتوح.', 'الدخول وكلمات المرور والحسابات والصلاحيات والشعارات وإضافة أعمدة للطلاب تحتاج إلى اتصال.', 'اضغط «تسجيل الخروج» بعد استعمال جهاز لا يخصك.') : S('حسابك','هذه نسخة تجريبية تعمل داخل متصفحك فقط. ما تكتبه يُحفظ في هذا المتصفح ولا يصل إلى أجهزة أخرى، ويُمسح إذا مسحت بيانات المتصفح.'))];
}
boot();
