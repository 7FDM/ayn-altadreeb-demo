'use strict';
/* ---------- الرئيسية: لكل دور ما يحتاجه الآن ---------- */
async function homePage() {
  const role = App.user.role, hello = h('div', { class: 'head' }, h('div', {}, h('h1', {}, { training: 'النوبة الحالية', catering: 'وجبات اليوم', sports: 'رياضة اليوم', viewer: 'موقف اليوم' }[role] || 'موقف اليوم'), h('p', {}, longDate(today()))));
  if (role === 'catering') return [hello, await mealsToday()];
  const [d, al] = await Promise.all([api('GET', 'day'), api('GET', 'alerts')]), open = al.filter(a => !a.ack);
  if (role === 'training') return [hello, nowCard(d), h('div', { class: 'two half' }, nextList(d), attention(open))];
  if (role === 'sports') {
    const plans = await api('GET', 'returns'), wait = plans.filter(p => p.requested_by), S = App.schema.sections.sports, recs = d.records.filter(r => r.section === 'sports');
    return [hello, h('div', { class: 'two half' }, h('section', {}, h('h2', {}, 'حصص اليوم'), recs.length ? h('div', { class: 'picks' }, recs.map(r => h('button', { type: 'button', class: 'pick', onclick: () => openRecord(S, r, {}, !!d.approval) }, h('b', {}, `${r.data.kind}: ${r.data.activity}`), h('span', {}, `الأداء ${RATES[r.data.performance - 1]}`)))) : h('p', { class: 'empty' }, 'لم تُسجل حصة اليوم.'),
      !d.approval && h('div', { class: 'acts' }, btn('تسجيل حصة', () => openRecord(S, null), { icon: 'plus', cls: 'main big' }), btn('نفس أمس', e => act(e, () => sameAsYesterday(S)), { icon: 'repeat', cls: 'big' }))), attention(open)),
    h('section', {}, h('h2', {}, 'طلبات انتقال بانتظار موافقتك'), wait.length ? h('div', { class: 'plans' }, wait.map(p => planCard(p))) : h('p', { class: 'empty' }, 'لا توجد طلبات.'))];
  }
  return [hello, threeLines(d, open), role !== 'viewer' && [nowCard(d), h('div', { class: 'two half' }, nextList(d), attention(open))],
    role === 'viewer' && h('div', { class: 'acts' }, h('a', { class: 'btn big main', href: '#/week' }, icon('week'), App.schema.pages.week.label), h('a', { class: 'btn big', href: '#/day' }, icon('day'), App.schema.pages.day.label))];
}
function threeLines(d, open) {
  const sh = d.records.filter(r => r.section === 'shifts'), late = sh.filter(r => lateBy(r.data) > 5).length, ix = d.indexes.filter(i => i.value != null), low = [...ix].sort((a, b) => a.value - b.value)[0];
  const rest = new Set(d.on_break.map(b => b.number)).size;
  return h('section', { class: 'brief' }, [
    ['people', 'القوة', d.strength ? `${d.strength - rest - d.partial} جاهزون من ${d.strength}. في استراحة ${rest}، وتدريب جزئي ${d.partial}.` : 'لم تُضف أسماء الطلاب بعد.'],
    ['day', 'اليوم', `سُجلت ${sh.length} من ${d.schedule.length} نوبات، تأخر منها ${late}.${low && low.value < 70 ? ` أضعف جانب: ${low.label} (${low.value}).` : ''}${d.approval ? ' الإيجاز معتمد.' : ''}`],
    ['alert', 'الانتباه', open.length ? `${count(open.length, W.al)} بانتظار إجراء. أهمها: ${open[0].title}.` : 'لا توجد تنبيهات مفتوحة.']].map(([ic, l, t]) => h('p', {}, icon(ic), h('b', {}, l), h('span', {}, t))));
}
function nowCard(d) {
  const S = App.schema.sections.shifts, now = mins(nowTime()), left = d.schedule.filter(([n]) => !d.records.some(r => r.section === 'shifts' && r.data.type === n)).sort((a, b) => mins(a[1]) - mins(b[1]));
  if (d.approval) return h('section', { class: 'nowcard' }, h('h2', {}, 'إيجاز اليوم معتمد'), h('p', {}, 'السجلات مقفلة.'));
  if (!left.length) return h('section', { class: 'nowcard' }, h('h2', {}, 'اكتملت نوبات اليوم'), h('p', {}, 'راجع التقييمات ثم الإيجاز.'), h('a', { class: 'btn big gold', href: '#/day' }, App.schema.pages.day.label));
  const cur = left.filter(x => mins(x[1]) <= now + 30).at(-1) || left[0], df = mins(cur[1]) - now, wait = n => n >= 60 ? `${Math.floor(n / 60)} س ${n % 60} د` : count(n, W.min);
  const missed = left.filter(x => mins(x[1]) < mins(cur[1]));
  return h('section', { class: 'nowcard' }, h('div', {}, h('h2', {}, cur[0]), h('p', {}, `المقرر ${cur[1]}، ${df > 0 ? `بعد ${wait(df)}` : df < 0 ? `مضى ${wait(-df)}` : 'الآن'}`)),
    h('div', { class: 'acts' }, btn('تسجيل الآن', e => act(e, async () => { await api('POST', 'records/shifts', { date: today(), data: { type: cur[0], planned: cur[1], actual: nowTime() } }); toast(`سُجلت نوبة ${cur[0]}`); refresh(); }), { icon: 'check', cls: 'big gold' }), btn('بوقت آخر', () => openRecord(S, null, { type: cur[0], planned: cur[1] }), { icon: 'clock', cls: 'big line' })),
    missed.length > 0 && h('p', { class: 'missed' }, 'لم تُسجل: ', missed.map((m, i) => [i > 0 && '، ', h('button', { type: 'button', onclick: () => openRecord(S, null, { type: m[0], planned: m[1] }) }, m[0])])));
}
function nextList(d) {
  const S = App.schema.sections.shifts;
  return h('section', {}, h('h2', {}, 'نوبات اليوم'), h('ul', { class: 'mini' }, d.schedule.map(([n, t]) => { const r = d.records.find(x => x.section === 'shifts' && x.data.type === n), l = r && lateBy(r.data);
    return h('li', {}, h('span', {}, t), h('b', {}, n), r ? [chip(l > 5 ? 'warn' : 'good', lateText(l)), btn(r.data.discipline || d.approval ? 'عرض' : 'إكمال التقييم', () => openRecord(S, r, {}, !!d.approval), { cls: 'small' })] : chip('', 'لم تُسجل')); })), h('a', { class: 'link', href: '#/day' }, `فتح ${App.schema.pages.day.label}`));
}
const attention = open => h('section', {}, h('h2', {}, 'يحتاج انتباهك'), open.length ? h('ul', { class: 'mini' }, open.slice(0, 5).map(a => h('li', {}, chip(...LEVEL[a.level]), h('b', {}, a.title), h('span', { class: 'soft' }, shortDate(a.date))))) : h('p', { class: 'empty' }, 'لا توجد تنبيهات مفتوحة.'), h('a', { class: 'link', href: '#/alerts' }, open.length > 5 ? `كل التنبيهات (${open.length})` : 'فتح التنبيهات'));
async function mealsToday() {
  const S = App.schema.sections.meals, recs = (await api('GET', `records/meals?from=${today()}&to=${today()}`)), opts = S.fields.find(f => f.key === 'meal').options;
  return [h('div', { class: 'meals' }, opts.map(m => { const r = recs.find(x => x.data.meal === m);
    return h('section', { class: r ? 'done' : '' }, h('h2', {}, m), r ? [h('p', {}, r.data.items), h('p', {}, show(S.fields.find(f => f.key === 'safety'), r), ' ', show(S.fields.find(f => f.key === 'enough'), r)), btn('عرض', () => openRecord(S, r))] : [h('p', { class: 'soft' }, 'لم تُسجل بعد.'), btn('تسجيل', () => openRecord(S, null, { meal: m }), { icon: 'plus', cls: 'main big' })]); })),
    h('div', { class: 'acts' }, btn('نفس أمس', e => act(e, () => sameAsYesterday(S)), { icon: 'repeat', cls: 'big' }), h('a', { class: 'btn big', href: '#/s/meals' }, 'كل الوجبات'))];
}
