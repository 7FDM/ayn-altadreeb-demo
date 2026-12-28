'use strict';
/* العمل دون اتصال: يحفظ آخر بيانات فُتحت للعرض، ويحفظ ما يسجله المستخدم في طابور بهذا الجهاز ثم يرفعه حين يعود الاتصال.
   لكل تسجيل رقم عملية (op) يعرفه الخادم، فإعادة إرساله بعد انقطاع لا تكرره. وما يرفضه الخادم يبقى في الطابور حتى يقرر صاحبه */
function Offline(raw, token) {
  const PROBE = 15000, KEEP = 45, DAYS = 14, DAY = 86400000;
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
  const quiet = p => p.catch(e => console.warn('offline', e)), say = m => Object.assign(new Error(m), { say: m });
  const reply = (body, status = 200) => Response.json(body, { status });
  const channel = 'BroadcastChannel' in window ? new BroadcastChannel('ayn-offline') : null;

  /* ---------- نسخة العرض: مرتبطة برمز الدخول، وتُمسح معه ---------- */
  const tag = async () => { const t = token(); return t && [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16)).join(''); };
  async function put(key, body, make) {
    const by = await tag(); if (!by) return;
    await tx(['cache'], 'readwrite', async s => { const old = make && await done(s.get(key)); s.put({ by, at: Date.now(), body: make ? make(old?.by === by ? old.body : null) : body }, key); });
  }
  async function peek(key) { const by = await tag(), x = by && await tx(['cache'], 'readonly', s => done(s.get(key))); return x && x.by === by && x.at > Date.now() - 30 * DAY ? x : null; }
  const wipe = () => quiet(tx(['cache', 'alias'], 'readwrite', (c, a) => { c.clear(); a.clear(); }));

  const latest = (a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id;
  const keepRecords = (section, from, to, list) => put('records/' + section, null, old => [...(old || []).filter(r => r.date < from || r.date > to), ...list].filter(r => r.date >= addDays(today(), -KEEP)).sort(latest));
  async function learn(path, q, body) {
    if (path === 'state') { if (body.user) { me = { id: body.user.id, name: body.user.name }; await put('state', body); } }
    else if (path === 'version') await put(path, body);
    else if (path === 'schema') {
      await put(path, body);
      /* قسم سُحبت صلاحيته لا تبقى سجلاته في الجهاز */
      await tx(['cache'], 'readwrite', async s => { for (const k of await done(s.getAllKeys())) if (k.startsWith('records/') && !body.sections[k.slice(8)]) s.delete(k); });
    } else if (path === 'week') await put('week?' + q.get('start'), body);
    else if (path === 'day') {
      const { records, ...rest } = body;
      await put('day/' + body.date, rest);
      for (const k of Object.keys((await peek('schema'))?.body.sections || {})) await keepRecords(k, body.date, body.date, records.filter(r => r.section === k));
      await tx(['cache'], 'readwrite', async s => { for (const k of (await done(s.getAllKeys())).filter(k => /^(day\/|week\?)/.test(k))) if (k.slice(-10) < addDays(today(), -DAYS)) s.delete(k); });
    } else if (path.startsWith('records/')) await keepRecords(path.slice(8), q.get('from'), q.get('to'), body);
  }
  async function recall(path, q) {
    if (path === 'version') return (await peek(path))?.body || { v: 'offline' };
    if (path.startsWith('records/')) return ((await peek(path))?.body || []).filter(r => r.date >= q.get('from') && r.date <= q.get('to'));
    if (path === 'week') return (await peek('week?' + q.get('start')))?.body;
    if (path !== 'day') return (await peek(path))?.body;
    const date = q.get('date'), schema = (await peek('schema'))?.body; if (!schema) return null;
    let day = (await peek('day/' + date))?.body;
    if (!day) {
      /* يوم لم يُفتح مع اتصال: يُبنى من آخر يوم محفوظ ومن السجلات المحفوظة */
      const last = (await tx(['cache'], 'readonly', s => done(s.getAllKeys()))).filter(k => k.startsWith('day/')).sort().at(-1), was = last && (await peek(last))?.body;
      day = { partial: 0, date, approval: null, missing: [], schedule: schema.schedule, strength: was?.strength ?? 0, on_break: (was?.on_break || []).filter(b => b.until >= date), indexes: (was?.indexes || []).map(i => ({ ...i, value: null })) };
    }
    const records = [];
    for (const k of Object.keys(schema.sections)) records.push(...((await peek('records/' + k))?.body || []).filter(r => r.date === date));
    return { ...day, records: records.sort((a, b) => a.id - b.id) };
  }
  const CACHED = /^(state|schema|version|day|week|records\/\w+)$/;

  /* ---------- الطابور ---------- */
  const mine = list => list.filter(o => o.owner === me?.id);
  async function reload() { ops = await tx(['queue'], 'readonly', s => done(s.getAll())); draw(); }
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
        const s = o.section === 'breaks' && schema?.students?.find(s => s.id === o.data.student_id);
        out.set(o.rid, { id: o.rid, section: o.section, date: o.date, data: o.section === 'suggestions' ? { status: 'جديد', ...o.data } : o.data, author: o.anonymous ? 'بدون اسم' : o.name, created_at: o.at, updated_at: o.at, version: 0, files: [], mine: true, waiting: true,
          ...(o.section === 'breaks' ? { student: { name: s?.name || '', number: s?.number || '', company: s?.company || '', platoon: s?.platoon || '' } } : {}) });
      } else if (o.kind === 'del') out.delete(o.rid);
      else if (cur && o.kind === 'edit') out.set(o.rid, { ...cur, date: o.date, data: o.section === 'suggestions' ? { ...cur.data, ...o.data } : o.data, waiting: true });
      else if (cur && o.kind === 'file') out.set(o.rid, { ...cur, waiting: true, files: [...cur.files, { id: 'q:' + o.op, name: o.filename, size: o.file.size }] });
    }
    return [...out.values()].filter(wanted);
  }
  async function present(path, q, body) {
    if (!mine(ops).length || path !== 'day' && !path.startsWith('records/')) return body;
    const schema = (await quiet(peek('schema')))?.body;
    if (path !== 'day') { const s = path.slice(8), a = q.get('from'), b = q.get('to'); return overlay(body, r => r.section === s && r.date >= a && r.date <= b, schema).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0); }
    const records = overlay(body.records, r => r.date === body.date && (!schema || !!schema.sections[r.section]), schema);
    return { ...body, records, missing: body.missing.filter(k => !records.some(r => r.section === k)) };
  }

  /* ما رُفع من الطابور أخذ رقمًا ونسخة جديدين، وقد تبقى صفحة مفتوحة على القديم */
  async function current(rid, version) {
    const a = await quiet(tx(['alias'], 'readonly', s => done(s.get(rid))));
    return a ? { rid: String(a.id), version: rid.startsWith('q:') || a.from.includes(version) ? a.to : version } : { rid, version };
  }
  async function enqueue(o) {
    navigator.storage?.persist?.().catch(() => {});
    try {
      await tx(['queue'], 'readwrite', async s => {
        const chain = (await done(s.getAll())).filter(x => x.rid === o.rid);
        /* سجل لم يصل الخادم منه شيء: حذفه يلغيه من الطابور */
        if (o.kind === 'del' && o.rid.startsWith('q:') && !chain.some(x => x.tried)) return chain.forEach(x => s.delete(x.n));
        s.add(o);
      });
    } catch (e) { console.error(e); throw say('لا يوجد اتصال، وتعذر الحفظ في هذا الجهاز. لا تغلق الصفحة قبل عودة الاتصال'); }
    note = 'حُفظ في هذا الجهاز، ويُرفع تلقائيًا حين يعود الاتصال';
    await changed();
    if (!down) setTimeout(sync, 1000);
    return reply({ id: o.rid, version: o.version ?? 0 });
  }
  /* أهم ما يرفضه الخادم يُفحص هنا أيضًا، حتى لا يعرف المستخدم به بعد ساعات */
  async function objection(o) {
    if (o.kind === 'file' || o.kind === 'del') return null;
    const { section: s, date, data } = o;
    if (s !== 'suggestions' && (await peek('day/' + date))?.body.approval) return `إيجاز يوم ${date} معتمد ومقفل. اطلب من هيئة السيطرة إلغاء الاعتماد أولًا`;
    if (s === 'rest' && data.done === 'لم تُنفذ' && data.actual_min > 0) return 'كتبت مدة فعلية لراحة لم تُنفذ. صحح أحد الحقلين';
    if (s === 'shifts' && data.done === 'لم تُنفذ' && (data.actual || data.ended)) return 'كتبت وقتًا لنوبة لم تُنفذ. احذف الوقت أو صحح التنفيذ';
    if (s === 'shifts' && data.done !== 'لم تُنفذ' && !data.actual) return `اكتب وقت بداية نوبة «${data.type}»، أو اختر أنها لم تُنفذ`;
    if (s === 'shifts' && data.ended && lasted(data) > 720) return 'وقت الانتهاء قبل وقت البداية. صحح أحد الوقتين';
    const key = SAME[s]; if (!key || data[key] === 'وجبة خفيفة') return null;
    const there = overlay((await peek('records/' + s))?.body || [], r => r.section === s && r.date === date);
    return there.some(r => r.data[key] === data[key] && String(r.id) !== o.rid) ? `«${data[key]}» مسجلة لهذا اليوم. افتح السجل الموجود وعدّله` : null;
  }
  const SAME = { shifts: 'type', meals: 'meal' };

  /* ---------- الاتصال ---------- */
  function setDown(v) {
    if (down === v) return;
    down = v; if (v) since = new Date().toISOString();
    draw();
    if (!v && App.schema) { if (busy()) App.version = null; else quiet(refresh()); }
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
    const path = { add: 'records/' + o.section, edit: 'records/' + o.rid, del: 'records/' + o.rid, file: 'files/' + o.rid }[o.kind];
    const body = o.kind === 'file' ? o.file : JSON.stringify(o.kind === 'del' ? {} : { date: o.date, data: o.data, version: o.version, anonymous: o.anonymous });
    return [`/api/${path}?op=${o.op}`, { method: { add: 'POST', edit: 'PUT', del: 'DELETE', file: 'POST' }[o.kind], headers: headersOf(o), body }];
  }

  async function call(path, o = {}) {
    await ready;
    const method = o.method || 'GET', url = new URL(path.slice(5), 'http://x/'), p = url.pathname.slice(1), q = url.searchParams;
    if (method === 'GET') {
      if (!CACHED.test(p)) return net(path, o);
      if (!down) {
        let r = null;
        try { r = await net(path, o, { ms: 15000 }); } catch (e) { console.warn('offline', e); }
        if (r) {
          if (!r.ok) return r;
          const body = await r.json();
          await quiet(learn(p, q, body));
          if (p === 'state' && body.user) { draw(); setTimeout(sync, 0); setTimeout(() => quiet(stock()), 4000); }
          return reply(await present(p, q, body));
        }
      }
      const body = await quiet(recall(p, q));
      if (!body) throw say(p === 'state' ? 'لا يوجد اتصال بالإنترنت. أول دخول من هذا الجهاز يحتاج إلى اتصال' : 'لا يوجد اتصال، وهذه الصفحة لم تُحفظ في الجهاز. افتحها حين يعود الاتصال');
      if (p === 'state') { me = { id: body.user.id, name: body.user.name }; draw(); }
      return reply(await present(p, q, body));
    }

    const m = /^(records|files)\/([\w:-]+)$/.exec(p);
    if (!m || m[1] === 'files' && method === 'DELETE') {
      if (m && m[2].startsWith('q:')) return dropFile(m[2].slice(2));
      if (p === 'logout' && down) return reply({});
      const r = await net(path, o).catch(e => { if (p === 'logout') return reply({}); throw e; });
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
    }
    const behind = mine(ops).some(x => x.rid === op.rid);          // قبله في الطابور شيء لنفس السجل
    if (!down && !behind && !op.rid.startsWith('q:') || !down && op.kind === 'add') {
      op.tried = true;
      try { return await net(...requestOf(op), op.kind === 'file' ? {} : { ms: 15000 }); } catch (e) { console.warn('offline', e); }
    } else { const no = await quiet(objection(op)); if (no) return reply({ error: no }, 409); }
    return enqueue(op);
  }
  async function find(rid) {
    const all = (await quiet(tx(['cache'], 'readonly', async s => { const keys = await done(s.getAllKeys()), v = await done(s.getAll()); return v.filter((_, i) => keys[i].startsWith('records/')).flatMap(x => x.body); }))) || [];
    return overlay(all, r => String(r.id) === rid)[0] || null;
  }
  async function dropFile(id) {
    const ok = await tx(['queue'], 'readwrite', async s => { const x = (await done(s.getAll())).find(x => x.op === id && !x.tried); if (x) s.delete(x.n); return !!x; });
    await changed();
    return ok ? reply({}) : reply({ error: 'بدأ رفع هذا المرفق. احذفه بعد اكتمال الرفع' }, 409);
  }
  const blobOf = id => ops.find(o => 'q:' + o.op === id)?.file;

  /* يجهز أقسام المستخدم للعمل دون اتصال، ولو لم يفتحها اليوم */
  let stocked = 0;
  async function stock() {
    if (down || !App.schema || Date.now() - stocked < 3600000) return;
    stocked = Date.now();
    await call('/api/day?date=' + today());
    for (const k of Object.keys(App.schema.sections)) { if (down) { stocked = 0; return; } await call(`/api/records/${k}?from=${addDays(today(), -30)}&to=${today()}`); }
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
      const bad = stuck(), o = mine(ops).find(o => !bad.has(o.rid) && (o.kind === 'add' || !o.rid.startsWith('q:')));
      if (!o) break;
      await tx(['queue'], 'readwrite', s => { s.put({ ...o, tried: true }); });
      const [path, req] = requestOf(o), r = await net(path, req, { tok }), out = await r.json().catch(() => ({}));
      if (r.status === 401 || r.status === 408 || r.status === 429 || r.status >= 500) break;
      if (!r.ok && !(o.kind === 'del' && r.status === 404)) { await fail(o, r.status, out.error || 'رفض الخادم هذا التسجيل'); continue; }
      await landed(o, out); sent++;
    }
    await changed();
    if (sent) { toast(`رُفع ما سجلته دون اتصال${mine(ops).length ? '، وبقي ما يحتاج إلى مراجعتك' : ''}`); if (busy()) App.version = null; else if (App.schema) await refresh(); }
  }
  const fail = (o, status, error) => tx(['queue'], 'readwrite', s => { s.put({ ...o, tried: true, status, error }); });
  /* حذف العملية وتحديث ما بعدها لنفس السجل معًا، فلا يضيع رقم السجل الجديد إن أُغلقت الصفحة */
  const landed = (o, out) => tx(['queue', 'alias'], 'readwrite', async (s, a) => {
    s.delete(o.n);
    if (o.kind !== 'add' && o.kind !== 'edit') return;
    const rid = String(out.id);
    for (const x of await done(s.getAll())) if (x.n !== o.n && x.rid === o.rid) s.put({ ...x, rid, ...(x.kind === 'edit' ? { version: out.version } : {}) });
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
  const nameOf = o => { const s = App.schema?.sections[o.section], d = o.data || o.rec?.data || {}; return `${{ add: 'إضافة', edit: 'تعديل', del: 'حذف', file: 'مرفق' }[o.kind]} ${s ? s.one : 'سجل'}: ${o.filename || d.type || d.title || d.meal || d.activity || d.kind || d.injury || ''}${o.date || o.rec ? `، ${shortDate(o.date || o.rec.date)}` : ''}`; };
  function list() {
    const bad = stuck(), row = o => h('li', {}, h('div', {}, h('b', {}, nameOf(o)), h('span', { class: o.error ? 'err' : 'soft' }, o.error || (bad.has(o.rid) ? 'ينتظر مراجعة ما قبله' : 'بانتظار الاتصال'))), o.error && btn('مراجعة', () => { d.close(); act(null, () => review(o)); }, { cls: 'small main' }));
    const d = dialog('ما لم يُرفع بعد', h('div', { class: 'body whys' }, h('p', {}, 'هذه التسجيلات محفوظة في هذا الجهاز ولم تصل إلى الخادم. لا تمسح بيانات المتصفح قبل رفعها.'), h('ul', {}, mine(ops).map(row)), !down && btn('رفع الآن', () => { d.close(); sync(); }, { icon: 'upload' })), { wide: true });
  }
  /* ما في الخادم الآن مقابل ما كتبه المستخدم */
  async function review(o) {
    if (down) throw say('المراجعة تحتاج إلى اتصال');
    const sec = App.schema.sections[o.section], key = SAME[o.section], get = async p => { const r = await net('/api/' + p); if (r.status === 404) return null; const x = await r.json(); if (!r.ok) throw say(x.error); return x; };
    const now = o.kind === 'add' ? key && o.status === 409 ? (await get(`records/${o.section}?from=${o.date}&to=${o.date}`))?.find(r => r.data[key] === o.data[key]) : null : await get('record/' + o.rid);
    const mineRec = o.data && { ...(now || o.rec), date: o.date, data: o.section === 'suggestions' ? { ...now?.data, ...o.data } : o.data, student: App.schema.students?.find(s => s.id === o.data.student_id) || o.rec?.student || { number: '', name: '' } };
    const cellOf = (f, r) => r ? show(f, r) : '', fields = !sec || !mineRec ? [] : sec.fields.filter(f => JSON.stringify(mineRec.data[f.key] ?? '') !== JSON.stringify(now?.data[f.key] ?? ''));
    const finish = async fn => { await tx(['queue'], 'readwrite', fn); d.close(); await changed(); sync(); };
    const again = change => () => finish(s => { s.put({ ...o, error: null, status: null, op: crypto.randomUUID(), ...change }); });
    /* يحوّل الإضافة المرفوضة إلى تعديل على السجل الموجود، مع ما بعدها من مرفقات وتعديلات */
    const onto = () => finish(async s => { for (const x of await done(s.getAll())) if (x.rid === o.rid) s.put({ ...x, rid: String(now.id), rec: now, ...(x.n === o.n ? { kind: 'edit', version: now.version, error: null, status: null, op: crypto.randomUUID() } : {}) }); });
    const fresh = () => finish(async s => { const op = crypto.randomUUID(); for (const x of await done(s.getAll())) if (x.rid === o.rid) s.put({ ...x, rid: 'q:' + op, ...(x.n === o.n ? { kind: 'add', version: undefined, error: null, status: null, op } : {}) }); });
    const drop = () => { if (confirm('حذف ما سجلته هنا؟ لن يمكن استرجاعه.')) finish(async s => { for (const x of await done(s.getAll())) if (o.kind === 'file' ? x.n === o.n : x.rid === o.rid) s.delete(x.n); }); };
    const gone = o.kind === 'edit' && !now;
    const d = dialog('تسجيل لم يُرفع', h('div', { class: 'body' }, h('p', {}, h('b', {}, nameOf(o))), h('p', { class: 'err' }, gone ? 'حُذف هذا السجل من الخادم بعد أن فتحته.' : o.kind === 'edit' && o.status === 409 && now.version !== o.version ? 'عدّل شخص آخر هذا السجل قبل أن يُرفع تعديلك. اختر ما يبقى.' : o.error),
      fields.length > 0 && h('table', { class: 'stack' }, h('thead', {}, h('tr', {}, ['الخانة', 'ما كتبته', now && 'الموجود في الخادم'].filter(Boolean).map(x => h('th', {}, x)))), h('tbody', {}, fields.map(f => h('tr', {}, cell('الخانة', f.label), cell('ما كتبته', cellOf(f, mineRec)), now && cell('الموجود في الخادم', cellOf(f, now)))))),
      now && h('p', { class: 'soft' }, `آخر تعديل في الخادم ${stamp(now.updated_at)}. إن اعتمدت ما كتبته يحل محل الموجود، ويبقى السابق في سجل التدقيق.`),
      h('footer', {}, gone ? sec?.can_add && btn('إضافته كسجل جديد', fresh, { cls: 'main' }) : o.kind === 'add' && now ? sec.can_edit && btn('اعتماد ما كتبته', onto, { cls: 'main' }) : btn(now && o.kind === 'edit' ? 'اعتماد ما كتبته' : 'إعادة المحاولة', again(o.kind === 'edit' ? { version: now.version } : {}), { cls: 'main' }),
        btn(now && o.kind !== 'file' ? 'الإبقاء على الموجود وحذف ما كتبته' : 'حذف ما كتبته', drop, { cls: 'danger' }))), { wide: true });
  }

  addEventListener('online', () => { sync(); });
  addEventListener('offline', () => setDown(true));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  setInterval(() => { if (!document.hidden) sync(); }, PROBE);
  return { call, wipe, blobOf,
    bar: () => { draw(); return bar; },
    /* رسالة الحفظ تختلف حين يُحفظ في الجهاز */
    local: () => { const n = note; note = ''; return n; },
    seen: () => down && since ? `محفوظ قبل انقطاع الاتصال ${pad(new Date(since).getHours())}:${pad(new Date(since).getMinutes())}` : down ? 'بيانات محفوظة في الجهاز' : '',
    leave: () => { const n = mine(ops).length; return !n || confirm(`لديك ${count(n, W2)} في هذا الجهاز لم تُرفع بعد. إن خرجت الآن تبقى محفوظة، وتُرفع حين تدخل بحسابك من هذا الجهاز. هل تريد الخروج؟`); },
    down: x => x.say || 'هذا الإجراء يحتاج إلى اتصال بالإنترنت. أعد المحاولة حين يعود الاتصال' };
}
