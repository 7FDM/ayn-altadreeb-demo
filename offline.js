'use strict';
/* العمل من الجهاز: كل بيانات تصل من الخادم تُحفظ هنا، فتُفتح الصفحة منها فورًا ثم تُحدَّث من الخادم إن تغير شيء.
   وما يسجله المستخدم دون اتصال يُحفظ في طابور ثم يُرفع حين يعود الاتصال.
   لكل تسجيل رقم عملية (op) يعرفه الخادم، فإعادة إرساله بعد انقطاع لا تكرره. وما يرفضه الخادم يبقى في الطابور حتى يقرر صاحبه */
function Offline(raw, token) {
  const PROBE = 15000, RECENT = 10000, KEEP = 30 * 86400000, FILES = 20;
  const done = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  let opening, down = !navigator.onLine, me = null, note = '', ops = [], since = '';
  const db = () => opening ||= (() => {
    const r = indexedDB.open('ayn-offline', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('cache'); r.result.createObjectStore('alias'); r.result.createObjectStore('queue', { keyPath: 'n', autoIncrement: true }); };
    return done(r).catch(e => { opening = null; throw e; });
  })();
  /* معاملة واحدة: إما أن يُحفظ كل ما فيها أو لا شيء */
  async function tx(stores, mode, fn) {
    const t = (await db()).transaction(stores, mode, { durability: 'strict' }), end = new Promise((ok, no) => { t.oncomplete = ok; t.onabort = t.onerror = () => no(t.error); });
    end.catch(() => {});
    const out = await fn(...stores.map(s => t.objectStore(s)));
    await end;
    return out;
  }
  const quiet = p => Promise.resolve(p).catch(e => console.warn('offline', e)), say = m => Object.assign(new Error(m), { say: m });
  const reply = (body, status = 200) => Response.json(body, { status });
  const channel = 'BroadcastChannel' in window ? new BroadcastChannel('ayn-offline') : null;

  /* ---------- نسخة العرض: مرتبطة برمز الدخول، وتُمسح معه ---------- */
  const tag = async () => { const t = token(); return t && [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16)).join(''); };
  async function put(key, make) {
    const by = await tag(); if (!by) return;
    await tx(['cache'], 'readwrite', async s => { const old = await done(s.get(key)); s.put({ by, at: Date.now(), ...make(old?.by === by ? old : null) }, key); });
  }
  async function peek(key) { const by = await tag(), x = by && await tx(['cache'], 'readonly', s => done(s.get(key))); return x && x.by === by && x.at > Date.now() - KEEP ? x : null; }
  const body = async key => (await peek(key))?.body;
  const keysOf = test => tx(['cache'], 'readonly', async s => (await done(s.getAllKeys())).filter(test));
  const dropKeys = test => tx(['cache'], 'readwrite', async s => { for (const k of await done(s.getAllKeys())) if (test(k)) s.delete(k); });
  const wipe = () => quiet(tx(['cache', 'alias'], 'readwrite', (c, a) => { c.clear(); a.clear(); }));

  const latest = (a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id;
  /* سجلات القسم في قائمة واحدة. span: المدة التي وصلت كاملة، وما خارجها أيام متفرقة فُتحت وحدها */
  const keepRecords = (section, from, to, list) => put('records/' + section, old => {
    const all = [...(old?.body || []).filter(r => r.date < from || r.date > to), ...list].sort(latest), [a, b] = old?.span || [from, to];
    const whole = !old || from <= a && to >= b, touch = from <= addDays(b, 1) && to >= addDays(a, -1);
    return { body: all, span: whole ? [from, to] : touch ? [from < a ? from : a, to > b ? to : b] : [a, b], ...(whole ? {} : { at: old.at }) };
  });
  /* أي يوم من الأسبوع يفتح التقرير نفسه، والأسبوع يبدأ بالأحد */
  const weekOf = d => addDays(d, -new Date(d + 'T00:00:00Z').getUTCDay());
  const nameKey = (path, q) => path === 'week' ? 'week?' + weekOf(q.get('start')) : path === 'breakstats' ? `breakstats?${q.get('from')}&${q.get('to')}` : path === 'day' ? 'day/' + q.get('date') : path;
  async function learn(path, q, out) {
    if (path === 'state') { if (out.user) { me = { id: out.user.id, name: out.user.name }; await put('state', () => ({ body: out })); } return; }
    if (path.startsWith('records/')) return keepRecords(path.slice(8), q.get('from'), q.get('to'), out);
    if (path === 'day') {
      const { records, ...rest } = out;
      await put('day/' + out.date, () => ({ body: rest }));
      for (const k of Object.keys((await body('schema'))?.sections || {})) await keepRecords(k, out.date, out.date, records.filter(r => r.section === k));
      return;
    }
    await put(nameKey(path, q), () => ({ body: out }));
    /* قسم سُحبت صلاحيته لا تبقى سجلاته في الجهاز */
    if (path === 'schema') await dropKeys(k => k.startsWith('records/') && !out.sections[k.slice(8)] || !out.can.admin && ['users', 'settings', 'audit'].includes(k) || !out.can.students && /^people/.test(k));
  }
  async function recall(path, q) {
    if (path === 'version') return (await body(path)) || { v: 'offline' };
    if (path.startsWith('records/')) return ((await body(path)) || []).filter(r => r.date >= q.get('from') && r.date <= q.get('to'));
    if (path.startsWith('record/')) return (await everyRecord()).find(r => String(r.id) === path.slice(7));
    if (path.startsWith('people/')) return await body(path) || student(path.slice(7));
    if (path === 'search') return search(q.get('q'));
    if (path === 'breakstats') {
      const x = await allBreaks(q), was = await peek(nameKey(path, q));          // المحفوظ من يوم مضى لا يعد أيام الاستراحة التي مرت بعده
      return x && (!was || x.at >= was.at || down && was.at < Date.parse(today() + 'T00:00+03:00')) ? reckon(q, x) : was?.body;
    }
    if (path !== 'day') return body(nameKey(path, q));
    const date = q.get('date'), schema = await body('schema'); if (!schema) return null;
    let day = await body('day/' + date);
    if (!day) {
      /* يوم لم يُفتح مع اتصال: يُبنى من أقرب يوم محفوظ قبله ومن السجلات المحفوظة */
      const days = (await keysOf(k => k.startsWith('day/'))).sort(), last = days.filter(k => k.slice(4) <= date).at(-1) || days[0], was = last && await body(last);
      day = { ...was, partial: 0, date, approval: null, missing: [], schedule: schema.schedule, strength: was?.strength ?? 0, on_break: (was?.on_break || []).filter(b => b.until >= date).map(b => b.hospital && b.hospital < date ? { ...b, hospital: '' } : b), indexes: (was?.indexes || []).map(i => ({ ...i, value: null })) };
    }
    /* الطلاب المحفوظون أحدث من هذا اليوم المحفوظ: تُحسب القوة منهم */
    if (((await peek('schema'))?.at || 0) > ((await peek('day/' + date))?.at || 0)) day = manned(day, schema);
    const records = [];
    for (const k of Object.keys(schema.sections)) records.push(...((await body('records/' + k)) || []).filter(r => r.date === date));
    return { ...day, records: records.sort((a, b) => a.id - b.id) };
  }
  /* قوة الدفعة من جدول الطلاب المحفوظ. اليوم المعتمد وما مضى كما حفظهما الخادم */
  function manned(day, schema) {
    if (!schema?.students || day.approval || day.date < today()) return day;
    const counts = countCompanies(schema.students);
    return { ...day, strength: Object.values(counts).reduce((a, b) => a + b, 0), companies: { list: COMPANIES, counts } };
  }
  /* ---------- إحصائيات الاستراحات تُحسب هنا ----------
     كل الاستراحات محفوظة في الجهاز، فتُفتح أي فترة دون اتصال، ويدخل فيها ما سُجل هنا ولم يُرفع.
     الحساب هو breakStats في supabase/functions/api/stats.ts نفسه: أي تعديل هناك يُنقل إلى هنا */
  const FIRST = '2015-01-01', LAST = () => addDays(today(), 60);          // أوسع مدة يقبلها الخادم
  async function allBreaks(q) { const x = await peek('records/breaks'), to = q.get('to') < today() ? q.get('to') : today(); return x?.span && q.get('from') >= x.span[0] && to <= x.span[1] && await peek('schema') ? x : null; }
  function breakStats(list, students, start, end) {
    const idOf = r => /^q:/.test(r.id) ? Infinity : +r.id, common = xs => { const m = new Map(); for (const x of xs) m.set(x, (m.get(x) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
    const brk = list.filter(r => r.date >= start && r.date <= end).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : idOf(a) === idOf(b) ? 0 : idOf(a) - idOf(b)), of = new Map(students.map(s => [String(s.id), s])), per = new Map();
    for (const b of brk) { const k = String(b.data.student_id); per.has(k) ? per.get(k).push(b) : per.set(k, [b]); }
    const none = 'بدون سرية', size = new Map(common(students.filter(s => s.active).map(s => s.company || none))), until = today() < end ? today() : end;
    const top = [...per].filter(([, bs]) => bs.length > 1).map(([k, bs]) => {
      const [injury, same] = common(bs.map(b => b.data.injury))[0], s = of.get(k);
      return { student_id: bs[0].data.student_id, name: s?.name ?? 'محذوف', number: s?.number ?? '', platoon: [s?.company, s?.platoon].filter(Boolean).join(' '), count: bs.length, days: bs.reduce((n, b) => n + b.data.days, 0),
        injury, same, cause: common(bs.map(b => b.data.cause))[0][0], last: bs.reduce((m, b) => b.date > m ? b.date : m, '') };
    }).sort((a, b) => b.same - a.same || b.count - a.count || b.days - a.days);
    const trend = []; for (let w = weekOf(start); w <= end; w = addDays(w, 7)) { const e = addDays(w, 6); trend.push({ date: w, value: brk.filter(b => b.date >= w && b.date <= e).length }); }
    const lost = brk.reduce((n, b) => { const e = addDays(b.date, b.data.days - 1), z = e < until ? e : until; return n + Math.max(0, Math.round((Date.parse(z) - Date.parse(b.date)) / 86400000) + 1); }, 0);
    return { total: brk.length, students: per.size, repeated: top.length, lost, injuries: common(brk.map(b => b.data.injury)), causes: common(brk.map(b => b.data.cause)), top: top.slice(0, 30), trend,
      companies: students.some(s => s.company) ? common(brk.map(b => of.get(String(b.data.student_id))?.company || none)).map(([name, count]) => ({ name, count, size: size.get(name) || 0 })) : [] };
  }
  async function reckon(q, x) { return breakStats(x.body, (await body('schema')).students || [], q.get('from'), q.get('to')); }
  /* رقم الخادم غير رقم الجهاز: استراحة سُجلت من جهاز آخر، فتُحدَّث الاستراحات المحفوظة */
  async function mend(q, out) {
    const x = await allBreaks(q); if (x && JSON.stringify(await reckon(q, x)) === JSON.stringify(out)) return;
    const path = `records/breaks?from=${FIRST}&to=${LAST()}`, r = await net('/api/' + path, {}, { ms: 20000 });
    if (r.ok) await learn('records/breaks', new URLSearchParams(path.split('?')[1]), await r.json());
  }
  async function everyRecord() { const out = []; for (const k of await keysOf(k => k.startsWith('records/'))) out.push(...((await body(k)) || [])); return out; }
  /* ملف طالب لم يُفتح مع اتصال: يُجمع مما حُفظ في الصفحات الأخرى */
  async function student(id) {
    const s = await present('people', null, (await body('people')) || []).then(l => l.find(s => String(s.id) === id)); if (!s) return null;
    const plan = ((await body('returns')) || []).find(p => String(p.student_id) === id), breaks = ((await body('records/breaks')) || []).filter(r => String(r.data.student_id) === id);
    return { student: s, risk: s.risk, plan: plan || null, breaks, log: (plan?.log || []).slice().reverse() };
  }
  const fold = v => latin(String(v).toLowerCase()).replace(/[\u064b-\u0652]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى|ئ/g, 'ي').replace(/ؤ/g, 'و');
  async function search(text) {
    const terms = fold(text || '').split(/\s+/).filter(Boolean), hit = (...v) => { const t = fold(v.join(' ')); return terms.every(x => t.includes(x)); }; if (!terms.length) return { students: [], records: [] };
    const people = await present('people', null, (await body('people')) || []), all = overlay(await everyRecord(), () => true, await presentSchema());
    return { students: people.filter(s => hit(s.number, s.name, s.company, s.platoon)).slice(0, 8), records: all.sort((a, b) => a.date < b.date ? 1 : -1).filter(r => hit(r.date, r.student?.name || '', ...Object.values(r.data).filter(v => typeof v === 'string'))).slice(0, 20) };
  }
  /* ما كتبه هذا الجهاز يجب أن يظهر فور حفظه، فصفحاته تُقرأ من الخادم أول مرة بعده. وما كتبه غيره يُعرض المحفوظ ثم يُحدَّث */
  let floor = 0, records = 0, fresher = Date.now();          // ما حُفظ قبل فتح الصفحة يُسأل عنه أيضًا
  const wrote = section => { fresher = Date.now(); if (section && section !== 'breaks') records = fresher; else floor = fresher; };
  const floorOf = p => /^(day|week|records\/)/.test(p) ? Math.max(floor, records) : floor;
  /* هل يفتح الموقع في هذا الجهاز دون اتصال بعد إطفائه؟ وحتى متى */
  async function standby() {
    let kept = false; try { kept = localStorage.getItem('ayn-session') === token(); } catch { /* التخزين مغلق */ }
    if (!kept) return 'هذا الجهاز لا يفتح الموقع بدون إنترنت بعد إطفائه، لأنك دخلت دون اختيار «أبقني داخلًا». سجّل الخروج ثم ادخل من جديد مع اختيارها.';
    const page = await caches.match(new URL('./', location.href).href), all = await Promise.all(['state', 'schema'].map(peek));
    if (!page || all.includes(null)) return 'لم يكتمل تجهيز هذا الجهاز للعمل بدون إنترنت. ابقَ متصلًا دقيقة ثم افتح هذه الصفحة من جديد.';
    return `هذا الجهاز جاهز: يفتح الموقع بدون إنترنت بعد إطفائه، حتى ${longDate(new Date(Math.min(...all.map(x => x.at)) + KEEP).toLocaleDateString('en-CA'))}. وكل فتح مع اتصال يمد المدة 30 يومًا.`;
  }
  /* متى وصل المحفوظ من الخادم؟ صفر إن كان ناقصًا فلا يُعرض قبل سؤال الخادم */
  async function ageOf(path, q) {
    if (path === 'version' || path === 'search' || path.startsWith('record/')) return 0;
    const x = await peek(path.startsWith('records/') ? path : nameKey(path, q));
    if (path === 'breakstats') return Math.max(x?.at || 0, (await allBreaks(q))?.at || 0);
    return !x || x.span && (q.get('from') < x.span[0] || q.get('to') > x.span[1]) ? 0 : x.at;
  }
  const CACHED = /^(state|schema|version|day|week|breakstats|people|people\/[\w:-]+|returns|settings|users|audit|search|records\/\w+|record\/\d+)$/;

  /* ---------- الطابور ---------- */
  /* ما سُجل لصفحة أُزيلت من الموقع لا يُعرض ولا يُرفع */
  const mine = list => list.filter(o => o.owner === me?.id && (o.kind !== 'req' || RULES[o.rule]));
  /* رقم كُتب للسرايا قبل أن تُحسب من الجدول ولم يُرفع: لا حاجة إليه */
  async function reload() { ops = await tx(['queue'], 'readwrite', async s => (await done(s.getAll())).filter(o => o.kind !== 'req' || o.rule !== 'strength' || void s.delete(o.n))); draw(); }
  const changed = async () => { await reload(); channel?.postMessage(1); };
  if (channel) channel.onmessage = () => quiet(reload());
  /* السجلات التي توقف رفعها: يظهر في الصفحات ما في الخادم، وما كتبه المستخدم يظهر في المراجعة */
  const stuck = () => new Set(mine(ops).filter(o => o.error).map(o => o.rid));
  function overlay(list, wanted, schema) {
    const out = new Map(list.map(r => [String(r.id), r])), bad = stuck();
    for (const o of mine(ops)) {
      if (bad.has(o.rid)) continue;
      const cur = out.get(o.rid) || o.rec;
      if (o.kind === 'add') {
        const s = o.section === 'breaks' && schema?.students?.find(s => String(s.id) === String(o.data.student_id));
        out.set(o.rid, { id: o.rid, section: o.section, date: o.date, data: o.section === 'suggestions' ? { status: 'جديد', ...o.data } : o.data, author: o.anonymous ? 'بدون اسم' : o.name, created_at: o.at, updated_at: o.at, version: 0, files: [], mine: true, waiting: true,
          ...(o.section === 'breaks' ? { student: { name: s?.name || '', number: s?.number || '', company: s?.company || '', platoon: s?.platoon || '' } } : {}) });
      } else if (o.kind === 'del') out.delete(o.rid);
      else if (o.kind === 'back') { if (o.rec && !out.has(o.rid)) out.set(o.rid, { ...o.rec, id: /^\d+$/.test(o.rid) ? +o.rid : o.rid, waiting: true }); }
      else if (cur && o.kind === 'edit') out.set(o.rid, { ...cur, date: o.date, data: o.section === 'suggestions' ? { ...cur.data, ...o.data } : o.data, waiting: true });
      else if (cur && o.kind === 'file') out.set(o.rid, { ...cur, waiting: true, files: [...cur.files, { id: 'q:' + o.op, name: o.filename, size: o.file.size }] });
    }
    return [...out.values()].filter(wanted);
  }
  const presentSchema = async () => { const x = await quiet(body('schema')); return x && present('schema', null, x); };
  async function present(path, q, out) {
    const list = mine(ops); if (!list.length || !out) return out;
    for (const o of list) if (o.kind === 'req' && !o.error) out = RULES[o.rule].show?.(path, out, o) || out; else if (o.students && !o.error) out = onStudents(path, out, l => broughtBack(l, o.students)) || out;
    if (path === 'breakstats' && list.some(o => !o.error && (o.section === 'breaks' && o.kind !== 'file' || o.students || ['student', 'enrol', 'drop'].includes(o.rule)))) {
      const x = await allBreaks(q), schema = x && await presentSchema(); return x ? breakStats(overlay(x.body, r => r.section === 'breaks', schema), schema.students || [], q.get('from'), q.get('to')) : out;
    }
    if (path !== 'day' && !path.startsWith('records/')) return out;
    const schema = await presentSchema();
    if (path !== 'day') { const s = path.slice(8), a = q.get('from'), b = q.get('to'); return overlay(out, r => r.section === s && r.date >= a && r.date <= b, schema).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0); }
    const records = overlay(out.records, r => r.date === out.date && (!schema || !!schema.sections[r.section]), schema);
    if (list.some(o => (o.students || ['student', 'enrol', 'drop'].includes(o.rule)) && !o.error)) out = manned(out, schema);
    /* استراحة سُجلت أو عُدلت هنا ولم تُرفع: تدخل في طلاب الاستراحات والمستشفى */
    const bad = stuck(), touched = new Set(list.filter(o => o.section === 'breaks' && o.kind !== 'file' && !bad.has(o.rid)).map(o => o.rid));
    if (touched.size && out.on_break) {
      const end = (r, n) => addDays(r.date, n - 1), now = overlay((await quiet(body('records/breaks'))) || [], r => touched.has(String(r.id)) && r.date <= out.date && end(r, r.data.days) >= out.date, schema);
      out = { ...out, on_break: [...out.on_break.filter(b => !touched.has(String(b.id))), ...now.map(r => ({ id: r.id, name: r.student.name, number: r.student.number, platoon: r.student.platoon, injury: r.data.injury, cause: r.data.cause, until: end(r, r.data.days), hospital: r.data.hospital && end(r, r.data.hospital) >= out.date ? end(r, r.data.hospital) : '' }))] };
    }
    return { ...out, records, missing: out.missing.filter(k => !records.some(r => r.section === k)) };
  }

  /* ---------- تعديلات غير السجلات ----------
     want: الخانات التي غيّرها المستخدم فقط. base: قيمها حين رآها. قبل الرفع تُقرأ قيمها الحالية:
     إن تغيرت من جهاز آخر لا تُستبدل، ويختار المستخدم. وما لم يغيره هو يبقى كما في الخادم */
  const flatten = v => JSON.stringify(v ?? '', (k, x) => typeof x === 'string' ? x.trim() : x), eq = (a, b) => flatten(a) === flatten(b);
  const diff = (from, to) => { const k = Object.keys(to).filter(k => !eq(from[k], to[k])); return { want: Object.fromEntries(k.map(k => [k, to[k]])), base: Object.fromEntries(k.map(k => [k, from[k] ?? ''])) }; };
  const FIELDS_ = { number: 'الرقم العسكري', name: 'الاسم', company: 'السرية', platoon: 'الفصيل', active: 'على القوة' };
  const flat = list => Object.assign({}, ...list.map(s => ({ ...Object.fromEntries(Object.keys(FIELDS_).map(f => [`${s.id}|${f}`, f === 'active' ? !!s.active : s[f]])), ...Object.fromEntries(Object.entries(s.extra || {}).map(([k, v]) => [`${s.id}|x.${k}`, v])) })));
  const patchStudents = (list, want) => list.map(s => {
    const mine_ = Object.entries(want).filter(([k]) => k.startsWith(s.id + '|')); if (!mine_.length) return s;
    const out = { ...s, extra: { ...s.extra } };
    for (const [k, v] of mine_) { const f = k.slice(String(s.id).length + 1); if (f.startsWith('x.')) out.extra[f.slice(2)] = v; else out[f] = f === 'active' ? +v : v; }
    return out;
  });
  /* ما يظهر فيه جدول الطلاب */
  const onStudents = (path, out, fn) => path === 'people' ? fn(out) : path === 'schema' && out.students ? { ...out, students: fn(out.students) } : path.startsWith('people/') && out.student ? { ...out, student: fn([out.student])[0] || out.student } : null;
  /* طلاب استُرجعوا بعد حذفهم: من حُذف يعود، ومن أُخرج من القوة يرجع إليها */
  const broughtBack = (list, back) => { const by = new Map(back.map(s => [String(s.id), s])), here = new Set(list.map(s => String(s.id))); return [...list.map(s => by.has(String(s.id)) ? { ...s, active: by.get(String(s.id)).active } : s), ...back.filter(s => !here.has(String(s.id)))].sort((a, b) => a.number < b.number ? -1 : a.number > b.number ? 1 : 0); };
  /* خانة واحدة أو أكثر في رد واحد: read الرد، cur قيمها فيه، body ما يُرسل */
  const fieldRule = (read, cur, make, show, names) => ({ read: () => read,
    begin: (o, b, seen) => Object.assign(o, diff(cur(seen), make.want(b, seen))),
    empty: o => !Object.keys(o.want).length,
    clash: (o, now) => { const c = cur(now), k = Object.keys(o.want); return k.every(k => eq(c[k], o.want[k])) ? 'done' : k.some(k => !eq(c[k], o.base[k]) && !eq(c[k], o.want[k])) ? 'clash' : ''; },
    body: (o, now) => make.body({ ...cur(now), ...o.want }, o, now), show, keep: (o, now) => ({ base: Object.fromEntries(Object.keys(o.want).map(k => [k, cur(now)[k] ?? ''])) }),
    rows: (o, now) => Object.keys(o.want).filter(k => !eq(cur(now)[k], o.want[k])).map(k => [names(k, now), o.want[k], cur(now)[k]]) });
  const setting = (part, label, showState) => ({ label, method: 'PUT', re: new RegExp(`^settings/${part}$`), ...fieldRule('settings', s => part === 'lists' ? { ...s.list_defaults, ...s.lists } : s[part], {
    /* الكلمة الفارغة تعني الأصلية */
    want: (b, seen) => part === 'words' ? Object.fromEntries(Object.entries(b.value).map(([k, v]) => [k, v.trim() || seen.defaults[k]])) : b.value,
    body: (v, o, now) => ({ value: part === 'brand' ? Object.fromEntries(Object.keys(now.brand_defaults).map(k => [k, v[k]])) : part === 'words' ? Object.fromEntries(Object.entries(v).filter(([k]) => k in now.defaults)) : v }) },
    (path, out, o) => path === 'settings' ? { ...out, [part]: { ...out[part], ...o.want } } : showState && path === 'state' ? { ...out, brand: { ...out.brand, ...o.want } } : null, (k, now) => { const [s, f] = k.split('.'), sec = App.schema.sections[s]; return now.defaults?.[k] || BRAND_[k] || sec && `${sec.label}، ${sec.fields.find(x => x.key === f)?.label || ''}` || k; }) });
  const BRAND_ = { name: 'اسم الموقع', unit: 'اسم الجهة', tagline: 'العبارة التعريفية', primary: 'اللون الأساسي', accent: 'لون التمييز', chart: 'لون الرسوم', size: 'حجم الخط', head: 'خط العناوين', late: 'مهلة التأخر' };
  const whoAre = l => l.slice(0, 2).map(s => s.name).join('، ') + (l.length > 2 ? ` وغيرهم، والعدد ${l.length}` : '');
  const signs = (day, skip) => day.records.filter(r => !skip.includes(String(r.id))).map(r => `${r.id}:${r.version}`).sort().join();
  const RULES = {
    student: { label: 'تعديل طلاب', method: 'PUT', re: /^students(?:\/(\d+|q:[\w:-]+))?$/, ...fieldRule('people', flat, {
      want: (b, m) => flat((b.rows || [{ ...b, id: m }]).map(r => ({ ...r, active: r.active !== false }))),
      /* الأعمدة المضافة تُرسل كاملة لكل طالب، فتُبنى من الموجود الآن */
      body: (v, o, now) => ({ rows: patchStudents(now, o.want).filter(s => Object.keys(o.want).some(k => k.startsWith(s.id + '|'))).map(s => ({ id: s.id, number: s.number, name: s.name, company: s.company, platoon: s.platoon, active: !!s.active, extra: s.extra || {} })) }),
    }, (path, out, o) => onStudents(path, out, l => patchStudents(l, o.want)), (k, now) => { const [id, f] = k.split('|'); return `${now.find(s => String(s.id) === id)?.name || 'طالب محذوف'}، ${FIELDS_[f] || App.schema.student_fields?.find(x => 'x.' + x.key === f)?.label || f}`; }),
      begin(o, b, seen, m) {
        const rows = b.rows || [{ ...b, id: m[1] }], next = rows.map(r => ({ ...seen.find(s => String(s.id) === String(r.id)), ...r, active: r.active !== false }));
        const was = flat(seen.filter(s => rows.some(r => String(r.id) === String(s.id)))), will = flat(next);
        for (const k of Object.keys(was)) if (k.includes('|x.') && !(k in will)) will[k] = '';
        Object.assign(o, diff(was, will), { path: 'students', who: whoAre(seen.filter(s => rows.some(r => String(r.id) === String(s.id)))) });
      },
      bad: (o, seen) => { const all = patchStudents(seen, o.want), dup = all.find((s, i) => s.number && all.findIndex(x => x.number === s.number) !== i); return dup ? `الرقم ${dup.number} مستخدم لطالب آخر` : all.some(s => !s.name.trim()) ? 'اكتب اسم الطالب' : ''; } },
    enrol: { label: 'إضافة طلاب', method: 'POST', re: /^students$/, read: () => 'people',
      begin: (o, b, seen) => Object.assign(o, { data: b, have: seen.map(s => s.id), who: whoAre(b.rows) }),
      bad: (o, seen) => !o.data.update && o.data.rows.some(r => r.number && seen.some(s => s.number === r.number)) ? 'الرقم مستخدم لطالب آخر' : '',
      body: o => o.data, reply: o => { const n = o.data.rows.filter(r => r.id == null).length; return { added: n, updated: o.data.rows.length - n, skipped: 0 }; },
      show: (path, out, o) => path.startsWith('people/') ? null : onStudents(path, out, list => {
        const all = list.map(s => ({ ...s }));
        o.data.rows.forEach((r, i) => {
          const was = r.id != null ? all.find(s => String(s.id) === String(r.id)) : r.number && all.find(s => s.number === r.number);
          if (was) { if (o.data.update) Object.assign(was, { number: r.number || was.number, name: r.name, company: r.company || was.company, platoon: r.platoon || was.platoon, active: 1, extra: { ...was.extra, ...r.extra } }); }
          else all.push({ id: `q:${o.op}:${i}`, number: r.number || '', name: r.name, company: r.company || '', platoon: r.platoon || '', active: 1, extra: r.extra || {}, risk: { score: 0, level: 'low', reasons: [] }, stage: null, resting: false });
        });
        return all;
      }), rows: o => o.data.rows.slice(0, 30).map(r => [r.name, [r.number, r.company, r.platoon].filter(Boolean).join('، '), '']) },
    drop: { label: 'حذف طلاب', method: 'POST', re: /^students\/delete$/, read: () => 'people',
      begin: (o, b, seen) => { const l = seen.filter(s => b.ids.some(id => String(id) === String(s.id))); Object.assign(o, { ids: b.ids, base: flat(l), names: l.map(s => s.name), who: whoAre(l) }); },
      clash: (o, now) => { const c = flat(now), left = Object.keys(o.base).filter(k => k in c); return !left.length || o.tried && left.every(k => k.endsWith('|active') ? !c[k] : eq(c[k], o.base[k])) ? 'done' : left.some(k => !eq(c[k], o.base[k])) ? 'clash' : ''; },
      body: (o, now) => ({ ids: o.ids.filter(id => now.some(s => s.id === id)) }), reply: o => ({ deleted: o.ids.length, kept: 0 }), keep: (o, now) => ({ base: flat(now.filter(s => o.ids.includes(s.id))) }),
      show: (path, out, o) => path.startsWith('people/') ? null : onStudents(path, out, l => l.filter(s => !o.ids.some(id => String(id) === String(s.id)))), rows: o => o.names.map(n => [n, 'حذف', 'موجود، وتغيرت بياناته']) },
    schedule: { label: 'جدول النوبات', method: 'PUT', re: /^schedule$/, ...fieldRule('schema', s => ({ rows: s.schedule }), { want: b => ({ rows: b.rows }), body: v => ({ rows: v.rows }) }, (path, out, o) => path === 'schema' || path === 'day' ? { ...out, schedule: o.want.rows ?? out.schedule } : null, () => 'النوبات') },
    weekly: { label: 'ترتيب التقرير الأسبوعي', method: 'PUT', re: /^weekly$/, ...fieldRule('schema', s => ({ w: { order: s.weekly.order, hidden: s.weekly.hidden } }), { want: b => ({ w: { order: b.order, hidden: b.hidden } }), body: v => v.w }, (path, out, o) => path === 'schema' ? { ...out, weekly: o.want.w ?? out.weekly } : null, () => 'الترتيب') },
    brand: setting('brand', 'هوية الموقع وشكله', true), words: setting('words', 'كلمات الموقع'), lists: setting('lists', 'قوائم الموقع'),
    /* الاعتماد يقفل اليوم على الجميع، فلا يُرفع إن تغيرت سجلاته بعد أن رآها المعتمد */
    approve: { label: 'اعتماد الإيجاز', method: 'POST', re: /^approve$/, read: o => 'day?date=' + o.date,
      begin: (o, b, seen) => { const skip = mine(ops).filter(x => x.date === b.date && x.kind !== 'req').map(x => x.rid); Object.assign(o, { date: b.date, note: b.note, skip, base: signs(seen, skip) }); },
      clash: (o, now) => now.approval ? now.approval.by === o.name ? 'done' : 'clash' : signs(now, o.skip) !== o.base ? 'clash' : '',
      why: (o, now) => now.approval ? `اعتمده ${now.approval.by} قبلك.` : 'تغيرت سجلات هذا اليوم بعد أن اعتمدته. راجعها، ثم اعتمد أو احذف الاعتماد.',
      body: o => ({ date: o.date, note: o.note }), keep: (o, now) => now.approval ? null : ({ base: signs(now, o.skip) }), show: (path, out, o) => path === 'day' && out.date === o.date ? { ...out, approval: { date: o.date, by: o.name, at: o.at, note: o.note || '' } } : null },
    unapprove: { label: 'إلغاء اعتماد الإيجاز', method: 'POST', re: /^unapprove$/, read: o => 'day?date=' + o.date,
      begin: (o, b, seen) => Object.assign(o, { date: b.date, note: b.note, base: seen.approval && (mine(ops).some(x => x.rule === 'approve' && x.date === b.date) ? o.name : seen.approval.by) }),
      clash: (o, now) => !now.approval ? 'done' : now.approval.by !== o.base ? 'clash' : '', why: (o, now) => `اعتمده ${now.approval.by} بعد ذلك.`,
      body: o => ({ date: o.date, note: o.note }), keep: (o, now) => ({ base: now.approval?.by }), show: (path, out, o) => path === 'day' && out.date === o.date ? { ...out, approval: null } : null },
    /* الخادم يرفض الانتقال إن تغيرت مرحلة الطالب، فلا يحتاج إلى فحص هنا */
    returns: { label: 'خطة العودة', method: 'POST', re: /^returns\/(\d+)$/, read: () => 'returns',
      begin: (o, b, seen, m) => Object.assign(o, { data: b, record: +m[1], who: seen.find(p => p.record_id === +m[1])?.name || '' }), body: o => o.data,
      show(path, out, o) {
        const { action, note: n } = o.data, move = p => p.record_id !== o.record ? p : { ...p, stage: p.stage + (action === 'approve' ? 1 : action === 'back' ? -1 : 0), requested_by: action === 'request' ? o.name : '', request_note: action === 'request' ? n || '' : '' };
        return path === 'returns' ? out.map(move) : path.startsWith('people/') && out.plan ? { ...out, plan: move(out.plan) } : null;
      }, keep: () => null, rows: o => [['الطالب', o.who, ''], ['الإجراء', { approve: 'الموافقة على الانتقال', back: 'إرجاع مرحلة', request: 'طلب الانتقال', refuse: 'رفض الانتقال' }[o.data.action], ''], ['الملاحظة', o.data.note, '']] },
  };
  const ruleFor = (method, p) => Object.keys(RULES).find(k => RULES[k].method === method && RULES[k].re.test(p));
  /* رد الخادم على تعديل: يُفحص الموجود أولًا، ثم يُرسل */
  async function attempt(o, x) {
    const rule = RULES[o.rule], path = `/api/${o.path}?op=${o.op}`, send = b => net(path, { method: rule.method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }, x);
    if (!rule.clash) return send(rule.body(o));
    const r = await net('/api/' + rule.read(o), {}, { ms: 15000, ...x }); if (!r.ok) return r;
    const now = await r.json(), is = rule.clash(o, now);
    if (is === 'done') return reply(rule.reply?.(o) || {});
    return is ? reply({ error: rule.why?.(o, now) || 'غيّر شخص آخر هذه البيانات بعد أن فتحتها. حدّث الصفحة ثم أعد التعديل', clash: true }, 409) : send(rule.body(o, now));
  }

  /* ما رُفع من الطابور أخذ رقمًا ونسخة جديدين، وقد تبقى صفحة مفتوحة على القديم */
  async function current(rid, version) {
    const a = await quiet(tx(['alias'], 'readonly', s => done(s.get(rid))));
    return a ? { rid: String(a.id), version: rid.startsWith('q:') || a.from.includes(version) ? a.to : version } : { rid, version };
  }
  /* العملية نفسها بعد أن أخذ الطلاب المضافون أرقامهم الحقيقية */
  function renamed(x, ids) {
    const move = m => m && Object.fromEntries(Object.entries(m).map(([k, v]) => { const [id, f] = k.split('|'); return [id in ids ? `${ids[id]}|${f}` : k, v]; }));
    return x.data?.student_id in ids ? { ...x, data: { ...x.data, student_id: ids[x.data.student_id] } } : x.rule === 'student' ? { ...x, want: move(x.want), base: move(x.base) } : x.rule === 'drop' ? { ...x, base: move(x.base), ids: x.ids.map(id => ids[id] ?? id) } : x;
  }
  async function enqueue(o, back) {
    navigator.storage?.persist?.().catch(() => {});
    try {
      await tx(['queue', 'alias'], 'readwrite', async (s, a) => {
        /* قد يصل الطالب الجديد إلى الخادم بين فتح الصفحة والحفظ هنا */
        const ids = {}; for (const k of new Set([...Object.keys(o.want || {}).map(k => k.split('|')[0]), ...(o.ids || []), o.data?.student_id])) if (String(k).startsWith('q:')) { const real = await done(a.get(k)); if (real) ids[k] = real.id; }
        o = renamed(o, ids);
        const chain = (await done(s.getAll())).filter(x => x.rid === o.rid);
        /* سجل لم يصل الخادم منه شيء: حذفه يلغيه من الطابور */
        if (o.kind === 'del' && o.rid.startsWith('q:') && !chain.some(x => x.tried)) { gone.set(o.op, { chain }); return chain.forEach(x => s.delete(x.n)); }
        s.add(o);
      });
    } catch (e) { console.error(e); throw say('لا يوجد اتصال، وتعذر الحفظ في هذا الجهاز. لا تغلق الصفحة قبل عودة الاتصال'); }
    note = 'يُرفع تلقائيًا حين يعود الاتصال';
    await changed();
    if (!down) setTimeout(sync, 1000);
    return reply({ ...(back || { id: o.rid, version: o.version ?? 0 }), ...(o.kind === 'del' || o.rule === 'drop' ? { undo: o.op } : {}) });
  }
  /* أهم ما يرفضه الخادم يُفحص هنا أيضًا، حتى لا يعرف المستخدم به بعد ساعات */
  async function objection(o) {
    if (o.kind === 'file' || o.kind === 'del') return null;
    const { section: s, date, data } = o;
    const day = await present('day', null, { records: [], missing: [], date, approval: null, ...(await body('day/' + date)) });
    if (s !== 'suggestions' && day.approval) return `إيجاز يوم ${date} معتمد ومقفل. اطلب من هيئة السيطرة إلغاء الاعتماد أولًا`;
    if (s === 'rest' && data.done === 'لم تُنفذ' && data.actual_min > 0) return 'كتبت مدة فعلية لراحة لم تُنفذ. صحح أحد الحقلين';
    if (s === 'breaks' && data.hospital > data.days) return 'أيام المستشفى أكثر من مدة الاستراحة. صحح أحد الرقمين';
    if (s === 'shifts' && data.done === 'لم تُنفذ' && (data.actual || data.ended)) return 'كتبت وقتًا لنوبة لم تُنفذ. احذف الوقت أو صحح التنفيذ';
    if (s === 'shifts' && data.done !== 'لم تُنفذ' && !data.actual) return `اكتب وقت بداية نوبة «${data.type}»، أو اختر أنها لم تُنفذ`;
    if (s === 'shifts' && data.ended && lasted(data) > 720) return 'وقت الانتهاء قبل وقت البداية. صحح أحد الوقتين';
    const key = SAME[s]; if (!key || data[key] === 'وجبة خفيفة') return null;
    const there = overlay((await body('records/' + s)) || [], r => r.section === s && r.date === date);
    return there.some(r => r.data[key] === data[key] && String(r.id) !== o.rid) ? `«${data[key]}» مسجلة لهذا اليوم. افتح السجل الموجود وعدّله` : null;
  }
  const SAME = { shifts: 'type', meals: 'meal' };

  /* ---------- الاتصال ---------- */
  function setDown(v) {
    if (down === v) return;
    down = v; if (v) since = new Date().toISOString();
    draw();
    if (!v && App.schema) { fresher = Date.now(); renewed(); }
  }
  async function net(path, o, x) {
    let r;
    try { r = await raw(path, o, x); } catch (e) { setDown(true); throw e; }
    if ([502, 503, 504].includes(r.status)) { setDown(true); throw new Error('server ' + r.status); }
    setDown(false);
    return r;
  }
  const ready = quiet(reload());
  const headersOf = o => o.kind === 'file' ? { 'X-Filename': encodeURIComponent(o.filename) } : { 'Content-Type': 'application/json' };
  function requestOf(o) {
    const path = { add: 'records/' + o.section, edit: 'records/' + o.rid, del: 'records/' + o.rid, file: 'files/' + o.rid, back: 'undo/' + o.of }[o.kind];
    const body = o.kind === 'file' ? o.file : JSON.stringify(o.kind === 'del' || o.kind === 'back' ? {} : { date: o.date, data: o.data, version: o.version, anonymous: o.anonymous });
    return [`/api/${path}?op=${o.op}`, { method: { add: 'POST', edit: 'PUT', del: 'DELETE', file: 'POST', back: 'POST' }[o.kind], headers: headersOf(o), body }];
  }

  /* ---------- التراجع عن الحذف ----------
     gone: ما حُذف منذ فُتحت الصفحة، ومفتاحه رقم عملية الحذف. حذف لم يصل الخادم يُشطب من الطابور، وما وصله يُسترجع منه */
  const gone = new Map();
  async function restore(of, path, o) {
    const was = gone.get(of) || {};
    const here = await tx(['queue'], 'readwrite', async s => {
      if (was.chain) { was.chain.forEach(x => s.put(x)); return true; }
      const x = (await done(s.getAll())).find(x => x.op === of && (!x.tried || x.error)); if (x) s.delete(x.n);
      return !!x;
    });
    if (here) { gone.delete(of); await changed(); setTimeout(sync, 0); return reply({}); }
    /* حساب أو شعار أو عمود أو مرفق: استرجاعه يحتاج إلى اتصال */
    if (!was.rec && !was.students) { const r = await net(path, o); wrote(); return r; }
    const op = { op: crypto.randomUUID(), owner: me?.id, name: me?.name, at: `${today()}T${nowTime()}:00`, tried: false, kind: 'back', of };
    if (was.rec) Object.assign(op, { rid: (await current(was.rid)).rid, rec: was.rec, section: was.rec.section, date: was.rec.date, data: was.rec.data });
    else Object.assign(op, { rid: 'req:' + op.op, students: await Promise.all(was.students.map(async s => ({ ...s, id: await studentId(s.id) }))) });
    if (!down && !waits(op).length && !mine(ops).some(x => x.op === of || x.rid === op.rid)) {
      op.tried = true;
      try { const r = await net(...requestOf(op), { ms: 20000 }); wrote(); return r; } catch (e) { console.warn('offline', e); }
    } else if (was.rec) { const no = await quiet(objection(op)); if (no) return reply({ error: no }, 409); }
    return enqueue(op);
  }

  async function call(path, o = {}) {
    await ready;
    const method = o.method || 'GET', url = new URL(path.slice(5), 'http://x/'), p = url.pathname.slice(1), q = url.searchParams;
    if (method === 'GET') {
      if (/^files\/\d+$/.test(p)) return attachment(p, path);
      if (p.startsWith('export/')) return net(path, o).catch(() => csv(p.slice(7), q));
      if (!CACHED.test(p)) return net(path, o).catch(e => { console.warn('offline', e); throw say('هذا الإجراء يحتاج إلى اتصال بالإنترنت. أعد المحاولة حين يعود الاتصال'); });
      const real = p.startsWith('people/q:') ? await studentId(p.slice(7)) : null;
      if (real) return typeof real === 'number' ? call('/api/people/' + real) : reply(await present(p, q, await student(real)) || { error: 'الطالب غير موجود' });
      if (p === 'breakstats' && down) { const a = q.get('from'), b = q.get('to'), no = a < FIRST || b > LAST() ? 'التاريخ خارج النطاق المسموح' : a > b ? 'تاريخ البداية بعد تاريخ النهاية' : ''; if (no) return reply({ error: no }, 400); }
      reads.add(path);
      const at = await quiet(ageOf(p, q));
      if (at && (down || at > floorOf(p))) {
        const saved = await quiet(recall(p, q));
        if (saved) { if (p === 'state') signedAs(saved); if (!down && at < Math.max(fresher, Date.now() - RECENT)) renew(p, q, path, JSON.stringify(saved)); return reply(shown[p] = await present(p, q, saved)); }
      }
      if (!down) {
        let r = null;
        try { r = await net(path, o, { ms: 15000 }); } catch (e) { console.warn('offline', e); }
        if (r) {
          if (!r.ok) return r;
          const out = await r.json();
          if (p === 'search' || p.startsWith('record/')) return reply(out);
          await quiet(learn(p, q, out));
          if (p === 'breakstats') quiet(mend(q, out));
          if (p === 'state' && out.user) signedAs(out);
          return reply(shown[p] = await present(p, q, out));
        }
      }
      const saved = await quiet(recall(p, q));
      if (!saved) throw say(p === 'state' && token() ? 'لم يتصل هذا الجهاز بالإنترنت منذ 30 يومًا. اتصل مرة ليفتح الموقع من جديد. ما سجلته ولم يُرفع محفوظ في الجهاز' : p === 'state' ? 'لا يوجد اتصال بالإنترنت. أول دخول من هذا الجهاز يحتاج إلى اتصال' : p === 'week' ? 'لا يوجد اتصال، وهذا الأسبوع لم يُحفظ في الجهاز. المحفوظ هو الأسابيع الخمسة الأخيرة وما فتحته من قبل' : p === 'breakstats' ? 'لا يوجد اتصال، ولم يكتمل حفظ الاستراحات في هذا الجهاز. ابقَ متصلًا دقيقة ثم تعمل هذه الصفحة بدون إنترنت'
        : 'لا يوجد اتصال، وهذه الصفحة لم تُحفظ في الجهاز. افتحها حين يعود الاتصال');
      if (p === 'state') signedAs(saved);
      if (p.startsWith('records/') && App.route === 's/' + p.slice(8)) partial(p, q, await peek(p));
      return reply(shown[p] = await present(p, q, saved));
    }

    if (p.startsWith('undo/')) return restore(p.slice(5), path, o);
    const kind = ruleFor(method, p);
    if (kind) return change(kind, p, JSON.parse(o.body || '{}'));
    const m = /^(records|files)\/([\w:-]+)$/.exec(p);
    if (!m || m[1] === 'files' && method === 'DELETE') {
      if (m && m[2].startsWith('q:')) return dropFile(m[2].slice(2));
      if (p === 'logout' && down) return reply({});
      const r = await net(path, o).catch(e => { if (p === 'logout') return reply({}); throw e; });
      wrote();
      if (r.ok && p === 'act-as') await wipe();
      return r;
    }
    const b = m[1] === 'records' ? JSON.parse(o.body || '{}') : {}, op = { op: crypto.randomUUID(), owner: me?.id, name: me?.name, at: `${today()}T${nowTime()}:00`, tried: false };
    if (m[1] === 'files') Object.assign(op, { kind: 'file', rid: m[2], file: o.body, filename: decodeURIComponent(o.headers['X-Filename'] || '') });
    else if (method === 'POST') Object.assign(op, { kind: 'add', rid: 'q:' + op.op, section: m[2], date: b.date, data: b.data, anonymous: b.anonymous === true });
    else Object.assign(op, { kind: method === 'PUT' ? 'edit' : 'del', rid: m[2], date: b.date, data: b.data, version: b.version });
    if (op.kind !== 'add') {
      const c = await current(op.rid, op.version); op.rid = c.rid; if (op.kind === 'edit') op.version = c.version;
      op.rec = await find(op.rid); op.section = op.rec?.section;
      if (op.kind === 'del' && op.rec) gone.set(op.op, { rid: op.rid, rec: op.rec });
    }
    if (op.section === 'breaks' && String(op.data?.student_id).startsWith('q:')) op.data.student_id = await studentId(op.data.student_id);
    const behind = waits(op).length > 0 || mine(ops).some(x => x.rid === op.rid);          // قبله في الطابور شيء لنفس السجل
    if (!down && !behind && !op.rid.startsWith('q:') || !down && !behind && op.kind === 'add') {
      op.tried = true;
      try { const r = await net(...requestOf(op), op.kind === 'file' ? {} : { ms: 15000 }); wrote(op.section); return r; } catch (e) { console.warn('offline', e); }
    } else { const no = await quiet(objection(op)); if (no) return reply({ error: no }, 409); }
    return enqueue(op);
  }
  /* تصدير السجلات المحفوظة بترتيب ملف الخادم نفسه */
  async function csv(section, q) {
    const p = 'records/' + section, sec = (await presentSchema())?.sections[section], list = await present(p, q, await recall(p, q)); if (!sec) throw say('هذا القسم لم يُحفظ في الجهاز');
    const safe = v => { const t = String(v ?? ''); return /^[=+\-@\t]/.test(t) ? "'" + t : t; }, line = vs => vs.map(v => /[",\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v).join(',') + '\r\n';
    partial(p, q, await peek(p));
    return new Response('\ufeff' + line(['التاريخ', ...sec.fields.map(f => f.label), 'أضافه']) + list.reverse().map(r => line([r.date, ...sec.fields.map(f => safe(f.type === 'student' ? `${r.student?.number || ''} ${r.student?.name || ''}`.trim() : r.data[f.key])), safe(r.author)])).join(''), { headers: { 'Content-Type': 'text/csv; charset=utf-8' } });
  }
  /* الفترة المطلوبة أوسع من المحفوظ: يُنبَّه المستخدم مرة، فلا يظن أن الباقي لم يُسجل */
  const told = new Set();
  function partial(p, q, x) {
    const key = p + q; if (told.has(key) || x?.span && q.get('from') >= x.span[0]) return;
    told.add(key); toast(x?.span ? `لا يوجد اتصال، فتظهر السجلات المحفوظة في الجهاز من ${shortDate(x.span[0])} فقط` : 'لا يوجد اتصال، وسجلات هذا القسم لم تُحفظ في الجهاز كاملة', true);
  }
  async function find(rid) { return overlay((await quiet(everyRecord())) || [], r => String(r.id) === rid)[0] || null; }

  /* ---------- العرض من الجهاز ثم التحديث ---------- */
  const reads = new Set(), shown = {}, asking = new Set();
  let first = true;
  function signedAs(s) { me = { id: s.user.id, name: s.user.name }; draw(); if (first) { first = false; navigator.storage?.persist?.().catch(() => {});          // ألا يحذف المتصفح المحفوظ عند امتلاء الجهاز
    setTimeout(sync, 0); setTimeout(() => quiet(stock()), 3000); } }
  /* يسأل الخادم عن صفحة عُرضت من المحفوظ، ولا يعيد رسمها إلا إن تغير فيها شيء */
  async function renew(p, q, path, before) {
    if (asking.has(path)) return;
    asking.add(path);
    try {
      const r = await net(path, {}, { ms: 15000 });
      if (r.status === 401) return boot();
      if (r.status === 403 || r.status === 404) { await dropKeys(k => k === (p.startsWith('records/') ? p : nameKey(p, q))); return reads.has(path) && renewed(); }
      if (!r.ok) return;
      const out = await r.json();
      if (p === 'state' && (!out.user || out.user.must_change)) { await wipe(); return boot(); }
      await learn(p, q, out);
      if (p === 'breakstats') quiet(mend(q, out));
      if (JSON.stringify(await recall(p, q)) === before) return;
      if (p === 'state' || p === 'schema') renewed(true); else if (reads.has(path)) renewed();
    } catch (e) { console.warn('renew', path, e); } finally { asking.delete(path); }
  }
  async function attachment(p, path) {
    try {
      const r = await net(path, {});
      if (r.ok) { const blob = await r.clone().blob(); await quiet(put('file/' + p.slice(6), () => ({ body: blob }))); quiet(tx(['cache'], 'readwrite', async s => { const k = (await done(s.getAllKeys())).filter(k => k.startsWith('file/')), v = await Promise.all(k.map(x => done(s.get(x)))); k.map((x, i) => [x, v[i].at]).sort((a, b) => b[1] - a[1]).slice(FILES).forEach(([x]) => s.delete(x)); })); }
      return r;
    } catch (e) { const blob = await quiet(body('file/' + p.slice(6))); if (blob) return new Response(blob); throw say('لا يوجد اتصال، وهذا المرفق لم يُفتح من هذا الجهاز من قبل'); }
  }
  /* طالب أُضيف دون اتصال: رقمه الحقيقي بعد الرفع */
  async function studentId(id) { const a = await quiet(tx(['alias'], 'readonly', s => done(s.get(id)))); return a?.id ?? id; }
  async function change(rule, p, b) {
    const R = RULES[rule], op = { op: crypto.randomUUID(), owner: me?.id, name: me?.name, at: `${today()}T${nowTime()}:00`, tried: false, kind: 'req', rule, path: p, rid: '' }, m = R.re.exec(p), real = async id => typeof id === 'string' && id.startsWith('q:') ? studentId(id) : id;
    if (b.rows && rule === 'student') for (const r of b.rows) r.id = await real(r.id);
    if (b.ids) b.ids = await Promise.all(b.ids.map(real));
    if (rule === 'student' && m[1]) m[1] = await real(m[1]);
    if (b.fields?.length && down) throw say('إضافة أعمدة جديدة لجدول الطلاب تحتاج إلى اتصال');
    op.rid = 'req:' + op.op; op.date = b.date;
    const read = R.read(op), [rp, rq] = read.split('?'), q = new URLSearchParams(rq), key = rp;
    /* ما رآه المستخدم حين عدّل، لا ما وصل بعده */
    let seen = shown[key]; if (rp === 'day' && seen?.date !== b.date) seen = null;
    seen ||= await quiet(recall(rp, q).then(x => present(rp, q, x)));
    if (!seen && !down) seen = await (await net('/api/' + read, {})).json();
    if (!seen) throw say('لا يوجد اتصال، وهذه الصفحة لم تُحفظ في الجهاز. افتحها حين يعود الاتصال');
    R.begin(op, b, seen, m);
    if (R.empty?.(op)) return reply({});
    if (rule === 'drop') gone.set(op.op, { students: seen.filter(s => op.ids.some(id => String(id) === String(s.id))) });
    /* اعتماد لم يصل الخادم: إلغاؤه يشطبه من الطابور */
    const undo = rule === 'unapprove' && mine(ops).find(o => o.rule === 'approve' && o.date === op.date && !o.tried);
    if (undo) { await tx(['queue'], 'readwrite', s => { s.delete(undo.n); }); await changed(); return reply({}); }
    if (!down && !waits(op).length) {
      op.tried = true;
      try { const r = await attempt(op, { ms: 20000 }); if (r.ok) await quiet(absorb(op)); wrote(); return r; } catch (e) { if (e.say) throw e; console.warn('offline', e); }
      if (b.fields?.length) throw say('انقطع الاتصال، وإضافة أعمدة جديدة تحتاج إليه. أعد المحاولة حين يعود');
    }
    const no = R.bad?.(op, seen); if (no) return reply({ error: no }, 409);
    return enqueue(op, R.reply?.(op) || {});
  }
  /* عمليات في الطابور يجب أن تصل قبل هذه: طالب أُضيف ولم يُرفع، وما سُجل ليوم قبل اعتماده، وإلغاء الاعتماد قبل ما بعده */
  const locks = o => /approve$/.test(o.rule || ''), dateOf = o => o.date || o.rec?.date;
  function waits(o) {
    const text = o.kind === 'req' && o.rule !== 'enrol' ? JSON.stringify([o.want, o.ids]) : String(o.data?.student_id ?? '');
    return mine(ops).filter(x => x.op !== o.op && (x.rule === 'enrol' && text.includes('q:' + x.op) || (!o.n || x.n < o.n) && (locks(o) || locks(x)) && dateOf(x) && dateOf(x) === dateOf(o)));
  }
  /* ما وصل الخادم يُكتب في المحفوظ أيضًا، فيبقى ظاهرًا إن انقطع الاتصال قبل تحديث الصفحات. وقت المحفوظ لا يتغير فيُسأل عنه الخادم */
  const absorb = o => RULES[o.rule].show && o.rule !== 'enrol' && tx(['cache'], 'readwrite', async s => {
    for (const k of await done(s.getAllKeys())) { const x = await done(s.get(k)), out = RULES[o.rule].show(k.startsWith('day/') ? 'day' : k, x.body, o); if (out) s.put({ ...x, body: out }, k); }
  });
  async function dropFile(id) {
    const ok = await tx(['queue'], 'readwrite', async s => { const x = (await done(s.getAll())).find(x => x.op === id && !x.tried); if (x) { s.delete(x.n); gone.set(x.op, { chain: [x] }); } return !!x; });
    await changed();
    return ok ? reply({ undo: id }) : reply({ error: 'بدأ رفع هذا المرفق. احذفه بعد اكتمال الرفع' }, 409);
  }
  const blobOf = id => ops.find(o => 'q:' + o.op === id)?.file;

  /* يجهز أقسام المستخدم للعمل دون اتصال، ولو لم يفتحها اليوم */
  let stocked = 0;
  async function stock() {
    if (down || !App.schema || document.hidden || Date.now() - stocked < (fresher > stocked ? 900000 : 3600000)) return;          // أسرع إن تغير شيء في الخادم
    stocked = Date.now();
    const { sections, can } = App.schema, t = today(), list = ['state', 'schema'];
    if (sections.breaks) list.push(`records/breaks?from=${FIRST}&to=${LAST()}`);          // كلها، فتُحسب إحصائياتها لأي فترة
    if (can.day || can.daily) list.push('day?date=' + t, 'day?date=' + addDays(t, -1));
    for (const k of Object.keys(sections)) if (k !== 'breaks') list.push(`records/${k}?from=${addDays(t, -42)}&to=${addDays(t, 6)}`);
    if (can.week) list.push(...[-7, 0, 7, 14, 21, 28].map(n => 'week?start=' + addDays(t, -n)));
    if (can.returns) list.push('returns');
    if (can.students) list.push('people');
    if (can.admin) list.push('settings', 'users', 'audit');
    for (const x of list) {
      if (down) { stocked = 0; return; }
      const url = new URL(x, 'http://x/'), p = url.pathname.slice(1);
      /* أسبوع مضى: يكفيه تحديث كل يوم */
      const q = url.searchParams, old = p === 'week' && addDays(q.get('start'), 7) < t;
      if ((await ageOf(p, q)) > (old ? Date.now() - 86400000 : Math.max(floorOf(p), fresher, Date.now() - 600000))) continue;
      const r = await net('/api/' + x, {}, { ms: 20000 }); if (!r.ok) continue;
      const out = await r.json(); await learn(p, url.searchParams, out);
    }
    await tx(['cache'], 'readwrite', async s => { for (const k of await done(s.getAllKeys())) if ((await done(s.get(k))).at < Date.now() - KEEP) s.delete(k); });
    await tools();
  }
  /* مكتبات حفظ التقرير PDF وقراءة الكشوف تُحمّل عند الحاجة فقط، فتُنزّل مرة هنا لتعمل دون اتصال. يحفظها sw.js */
  async function tools() {
    if (!navigator.serviceWorker?.controller) return;
    const { can } = App.schema, list = [(can.print || can.day || can.week || can.daily) && ['fontkit-1.1.1/fontkit.umd.min.js'], can.roster && ['pdfjs-4.10.38/pdf.min.mjs', 'pdfjs-4.10.38/pdf.worker.min.mjs'],
      /* قراءة الصور نحو 9 ميجابايت، فلا تُنزّل لمن طلب توفير البيانات */
      can.roster && !navigator.connection?.saveData && ['tesseract.esm.min.js', 'worker.min.js', 'tesseract-core-simd-lstm.wasm.js', 'ara.traineddata.gz', 'eng.traineddata.gz'].map(f => 'tesseract-7.0.0/' + f)].filter(Boolean).flat();
    for (const f of list) { const url = new URL('vendor/' + f, location.href).href; if (down) return; if (!await caches.match(url)) await (await fetch(url)).arrayBuffer(); }
  }

  /* ---------- الرفع ---------- */
  let running = false;
  async function sync() {
    if (running || !me || !navigator.onLine || !(down || mine(ops).some(o => !o.error))) return;
    running = true;
    try { await (navigator.locks ? navigator.locks.request('ayn-sync', { ifAvailable: true }, l => l && push()) : push()); } catch (e) { console.warn('sync', e); } finally { running = false; draw(); }
  }
  async function push() {
    /* الرمز نفسه للطابور كله، وبعد التأكد من صاحبه: لا يُرفع تسجيل شخص باسم غيره */
    const tok = token(), s = tok && await (await net('/api/state', {}, { tok, ms: 15000 })).json();
    if (!s?.user || s.user.id !== me.id || s.user.must_change) return;
    let sent = 0;
    for (;;) {
      await reload();
      const bad = stuck(), o = mine(ops).find(o => !bad.has(o.rid) && (o.kind === 'add' || !o.rid.startsWith('q:')) && !waits(o).length);
      if (!o) break;
      await tx(['queue'], 'readwrite', s => { s.put({ ...o, tried: true }); });
      const r = o.kind === 'req' ? await attempt(o, { tok }) : await net(...requestOf(o), { tok }), out = await r.json().catch(() => ({}));
      if (r.status === 401 || r.status === 408 || r.status === 429 || r.status >= 500) break;
      if (!r.ok && !(o.kind === 'del' && r.status === 404)) { await fail(o, r.status, out.error || 'رفض الخادم هذا التسجيل'); continue; }
      if (o.rule === 'enrol') await enrolled(o, tok); else { if (o.kind === 'req') await quiet(absorb(o)); await landed(o, out); }
      sent++;
    }
    await changed();
    if (sent) { wrote(); toast(`رُفع ما سجلته دون اتصال${stuck().size ? '، وبقي ما يحتاج إلى مراجعتك' : ''}`); if (App.schema) renewed(true); }
  }
  /* الطلاب الجدد أخذوا أرقامًا في الخادم: تُكتب مكان أرقامهم المؤقتة فيما بقي في الطابور */
  async function enrolled(o, tok) {
    const r = await net('/api/people', {}, { tok }), now = r.ok ? await r.json() : null, used = new Set(o.have), ids = {};
    if (!now) throw new Error('people ' + r.status);          // تبقى في الطابور وتُعاد بالرقم نفسه فلا تتكرر
    o.data.rows.forEach((x, i) => { const s = x.id == null && now.filter(s => !used.has(s.id) && s.name === String(x.name).trim() && s.number === String(x.number || '').trim()).at(-1); if (s) { used.add(s.id); ids[`q:${o.op}:${i}`] = s.id; } });
    await tx(['queue', 'alias'], 'readwrite', async (s, a) => {
      s.delete(o.n);
      for (const [k, id] of Object.entries(ids)) a.put({ id }, k);
      for (const x of await done(s.getAll())) if (x.n !== o.n) {
        const y = renamed(x, ids); if (y !== x) s.put(y);
      }
    });
  }
  const fail = (o, status, error) => tx(['queue'], 'readwrite', s => { s.put({ ...o, tried: true, status, error }); });
  /* حذف العملية وتحديث ما بعدها لنفس السجل معًا، فلا يضيع رقم السجل الجديد إن أُغلقت الصفحة */
  const landed = (o, out) => tx(['queue', 'alias'], 'readwrite', async (s, a) => {
    s.delete(o.n);
    if (o.kind !== 'add' && o.kind !== 'edit') return;
    const rid = String(out.id);
    for (const x of await done(s.getAll())) if (x.n !== o.n && x.rid === o.rid) s.put({ ...x, rid, ...(x.kind === 'edit' ? { version: out.version } : {}) });
    for (const x of await done(s.getAll())) if (x.skip?.includes(o.rid)) s.put({ ...x, skip: x.skip.map(k => k === o.rid ? rid : k) });
    const was = await done(a.get(o.rid));
    a.put({ id: out.id, to: out.version, from: [...(was?.from || []), o.version] }, o.rid);
  });

  /* ---------- الشريط والمراجعة ---------- */
  let bar = null;
  const W2 = ['تسجيل واحد', 'تسجيلان', 'تسجيلات', 'تسجيلًا'];
  function draw() {
    if (typeof h !== 'function') return;
    bar ||= h('div', { class: 'net noprint', role: 'status' });
    const all = mine(ops), bad = stuck(), stop = all.filter(o => o.error).length, wait = all.filter(o => !bad.has(o.rid)).length;
    bar.hidden = !down && !all.length; bar.classList.toggle('bad', stop > 0);
    bar.replaceChildren(...(bar.hidden ? [] : [h('span', {}, [down && 'لا يوجد اتصال. سجّل كالمعتاد، ويُرفع ما تسجله حين يعود الاتصال والموقع مفتوح.', wait > 0 && `بانتظار الرفع: ${count(wait, W2)}.`, stop > 0 && `لم يُرفع ويحتاج إلى مراجعتك: ${count(stop, W2)}.`].filter(Boolean).join(' ')), all.length ? btn(stop ? 'مراجعة' : 'عرض', list, { cls: 'small' }) : '']));
  }
  const nameOf = o => { if (o.students) return `استرجاع طلاب: ${whoAre(o.students)}`; if (o.kind === 'req') return `${RULES[o.rule].label}${o.who ? `: ${o.who}` : ''}${o.date ? `، ${shortDate(o.date)}` : ''}`; const s = App.schema?.sections[o.section], d = o.data || o.rec?.data || {}; return `${{ add: 'إضافة', edit: 'تعديل', del: 'حذف', file: 'مرفق', back: 'استرجاع' }[o.kind]} ${s ? s.one : 'سجل'}: ${o.filename || d.type || d.title || d.meal || d.activity || d.kind || d.injury || ''}${o.date || o.rec ? `، ${shortDate(o.date || o.rec.date)}` : ''}`; };
  function list() {
    const bad = stuck(), row = o => h('li', {}, h('div', {}, h('b', {}, nameOf(o)), h('span', { class: o.error ? 'err' : 'soft' }, o.error || (bad.has(o.rid) || waits(o).some(x => bad.has(x.rid)) ? 'ينتظر مراجعة ما قبله' : down ? 'بانتظار الاتصال' : 'بانتظار الرفع'))), o.error && btn('مراجعة', () => { d.close(); act(null, () => review(o)); }, { cls: 'small main' }));
    const d = dialog('ما لم يُرفع بعد', h('div', { class: 'body whys' }, h('p', {}, 'هذه التسجيلات محفوظة في هذا الجهاز ولم تصل إلى الخادم. لا تمسح بيانات المتصفح قبل رفعها.'), h('ul', {}, mine(ops).map(row)), !down && btn('رفع الآن', () => { d.close(); sync(); }, { icon: 'upload' })), { wide: true });
  }
  const dropped = cut => toast('حُذف ما كتبته', false, nameOf(cut[0]), undoable(nameOf(cut[0]), async () => { await tx(['queue'], 'readwrite', s => { cut.forEach(x => s.put(x)); }); await changed(); renewed(true); }));
  /* ما في الخادم الآن مقابل ما كتبه المستخدم */
  async function review(o) {
    if (down) throw say('المراجعة تحتاج إلى اتصال');
    if (o.kind === 'req') return reviewChange(o);
    const sec = App.schema.sections[o.section], key = SAME[o.section], get = async p => { const r = await net('/api/' + p); if (r.status === 404) return null; const x = await r.json(); if (!r.ok) throw say(x.error); return x; };
    const now = o.kind === 'add' ? key && o.status === 409 ? (await get(`records/${o.section}?from=${o.date}&to=${o.date}`))?.find(r => r.data[key] === o.data[key]) : null : await get('record/' + o.rid);
    const mineRec = o.data && { ...(now || o.rec), date: o.date, data: o.section === 'suggestions' ? { ...now?.data, ...o.data } : o.data, student: App.schema.students?.find(s => s.id === o.data.student_id) || o.rec?.student || { number: '', name: '' } };
    const cellOf = (f, r) => r ? show(f, r) : '', fields = !sec || !mineRec ? [] : sec.fields.filter(f => JSON.stringify(mineRec.data[f.key] ?? '') !== JSON.stringify(now?.data[f.key] ?? ''));
    const finish = async fn => { await tx(['queue'], 'readwrite', fn); d.close(); await changed(); sync(); };
    const again = change => () => finish(s => { s.put({ ...o, error: null, status: null, op: crypto.randomUUID(), ...change }); });
    /* يحوّل الإضافة المرفوضة إلى تعديل على السجل الموجود، مع ما بعدها من مرفقات وتعديلات */
    const onto = () => finish(async s => { for (const x of await done(s.getAll())) if (x.rid === o.rid) s.put({ ...x, rid: String(now.id), rec: now, ...(x.n === o.n ? { kind: 'edit', version: now.version, error: null, status: null, op: crypto.randomUUID() } : {}) }); });
    const fresh = () => finish(async s => { const op = crypto.randomUUID(); for (const x of await done(s.getAll())) if (x.rid === o.rid) s.put({ ...x, rid: 'q:' + op, ...(x.n === o.n ? { kind: 'add', version: undefined, error: null, status: null, op } : {}) }); });
    const drop = async () => { if (!await confirmBox('حذف ما سجلته هنا؟', 'لم يصل إلى الخادم، ويبقى فيه الموجود كما هو.', 'حذف')) return; const cut = []; await finish(async s => { for (const x of await done(s.getAll())) if (o.kind === 'file' ? x.n === o.n : x.rid === o.rid) { cut.push(x); s.delete(x.n); } }); dropped(cut); };
    const gone = o.kind === 'edit' && !now;
    const d = dialog('تسجيل لم يُرفع', h('div', { class: 'body' }, h('p', {}, h('b', {}, nameOf(o))), h('p', { class: 'err' }, gone ? 'حُذف هذا السجل من الخادم بعد أن فتحته.' : o.kind === 'edit' && o.status === 409 && now.version !== o.version ? 'عدّل شخص آخر هذا السجل قبل أن يُرفع تعديلك. اختر ما يبقى.' : o.error),
      fields.length > 0 && h('table', { class: 'stack' }, h('thead', {}, h('tr', {}, ['الخانة', 'ما كتبته', now && 'الموجود في الخادم'].filter(Boolean).map(x => h('th', {}, x)))), h('tbody', {}, fields.map(f => h('tr', {}, cell('الخانة', f.label), cell('ما كتبته', cellOf(f, mineRec)), now && cell('الموجود في الخادم', cellOf(f, now)))))),
      now && h('p', { class: 'soft' }, `آخر تعديل في الخادم ${stamp(now.updated_at)}. إن اعتمدت ما كتبته يحل محل الموجود، ويبقى السابق في سجل التدقيق.`),
      h('footer', {}, gone ? sec?.can_add && btn('إضافته كسجل جديد', fresh, { cls: 'main' }) : o.kind === 'add' && now ? sec.can_edit && btn('اعتماد ما كتبته', onto, { cls: 'main' }) : btn(now && o.kind === 'edit' ? 'اعتماد ما كتبته' : 'إعادة المحاولة', again(o.kind === 'edit' ? { version: now.version } : {}), { cls: 'main' }),
        btn(now && o.kind !== 'file' ? 'الإبقاء على الموجود وحذف ما كتبته' : 'حذف ما كتبته', drop, { cls: 'danger' }))), { wide: true });
  }

  async function reviewChange(o) {
    const R = RULES[o.rule], r = await net('/api/' + R.read(o)), now = await r.json(); if (!r.ok) throw say(now.error);
    const textOf = v => Array.isArray(v) ? v.map(x => Array.isArray(x) ? x.join(' ') : x).join('، ') : v === true ? 'نعم' : v === false ? 'لا' : v && typeof v === 'object' ? 'ترتيب مختلف' : String(v ?? '');
    const rows = R.rows?.(o, now) || [], kept = R.keep?.(o, now), finish = async fn => { await tx(['queue'], 'readwrite', fn); d.close(); await changed(); renewed(true); sync(); };
    const d = dialog('تعديل لم يُرفع', h('div', { class: 'body' }, h('p', {}, h('b', {}, nameOf(o))), h('p', { class: 'err' }, R.clash?.(o, now) === 'clash' ? R.why?.(o, now) || 'غيّر شخص آخر هذه البيانات قبل أن يُرفع تعديلك. اختر ما يبقى.' : o.error),
      rows.length > 0 && h('table', { class: 'stack' }, h('thead', {}, h('tr', {}, ['الخانة', 'ما كتبته', 'الموجود في الخادم'].map(x => h('th', {}, x)))), h('tbody', {}, rows.map(([l, a, b]) => h('tr', {}, cell('الخانة', l), cell('ما كتبته', textOf(a)), cell('الموجود في الخادم', textOf(b)))))),
      h('footer', {}, kept !== null && btn(kept ? 'اعتماد ما كتبته' : 'إعادة المحاولة', () => finish(s => { s.put({ ...o, ...kept, error: null, status: null, op: crypto.randomUUID() }); }), { cls: 'main' }),
        btn('الإبقاء على الموجود وحذف ما كتبته', async () => { if (!await confirmBox('حذف ما كتبته هنا؟', 'لم يصل إلى الخادم، ويبقى فيه الموجود كما هو.', 'حذف')) return; await finish(s => { s.delete(o.n); }); dropped([o]); }, { cls: 'danger' }))), { wide: true });
  }

  addEventListener('online', () => { sync(); });
  addEventListener('offline', () => setDown(true));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  /* والبرنامج المفتوح أيامًا يبقى محفوظه حديثًا، ولو لم تُفتح صفحاته */
  setInterval(() => { if (document.hidden) return; sync(); if (me && token()) quiet(stock()); }, PROBE);
  return { call, wipe, blobOf, standby,
    /* بداية رسم صفحة: ما يُقرأ بعدها هو ما تعرضه */
    turn: () => reads.clear(),
    /* تغير شيء في الخادم: كل محفوظ قبل الآن يُسأل عنه حين يُفتح */
    stale: () => { fresher = Date.now(); },
    bar: () => { draw(); return bar; },
    /* رسالة الحفظ تختلف حين يُحفظ في الجهاز */
    local: () => { const n = note; note = ''; return n; },
    seen: () => down && since ? `محفوظ قبل انقطاع الاتصال ${pad(new Date(since).getHours())}:${pad(new Date(since).getMinutes())}` : down ? 'بيانات محفوظة في الجهاز' : '',
    leave: () => { const n = mine(ops).length; return !n || confirmBox('الخروج قبل الرفع؟', `لم يُرفع بعد من هذا الجهاز: ${count(n, W2)}. إن خرجت الآن يبقى محفوظًا، ويُرفع حين تدخل بحسابك من هذا الجهاز.`, 'تسجيل الخروج', { danger: false }); },
    down: x => x.say || 'هذا الإجراء يحتاج إلى اتصال بالإنترنت. أعد المحاولة حين يعود الاتصال' };
}
