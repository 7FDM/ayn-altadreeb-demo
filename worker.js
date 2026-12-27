/* يشغّل المنصة داخل متصفح الزائر. لا يرسل أي بيانات إلى أي جهة. ما يكتبه المستخدم يُحفظ في هذا المتصفح (IndexedDB). */
import { loadPyodide } from './pyodide/pyodide.mjs';

const UNSAVED = 'تعذر الحفظ في هذا الجهاز. ما تكتبه الآن يُمسح عند إغلاق الصفحة.';
const UNREADABLE = 'تعذر فتح ما حفظته سابقًا. لم يُحذف، لكن ما تكتبه الآن لن يُحفظ.';
let store = null, rev = 0, known = new Set(), warned = false;
const warn = (note, e) => { console.warn('store', e); if (!warned) postMessage({ note }); warned = true; };

/* ---------- المخزن: rev رقم آخر حفظ، db قاعدة البيانات، file/… المرفقات والشعار ---------- */
const done = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
function openStore() {
  const r = indexedDB.open('ayn-demo', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('data');
  return done(r);
}
const read = key => done(store.transaction('data').objectStore('data').get(key));

let py, web, DB, FILES;
const names = () => py.FS.readdir(FILES).filter(n => n !== '.' && n !== '..');
function clearDisk() {
  for (const p of [DB, DB + '-wal', DB + '-shm']) if (py.FS.analyzePath(p).exists) py.FS.unlink(p);
  if (py.FS.analyzePath(FILES).exists) for (const n of names()) py.FS.unlink(`${FILES}/${n}`);
}
/* يضع المحفوظ مكان ما في الذاكرة. عند الفتح يُستعاد دخول من اختار البقاء داخلًا، وبعدها يبقى دخول كل نافذة لها */
async function restore(opening) {
  const all = store.transaction('data').objectStore('data'), [keys, values] = await Promise.all([done(all.getAllKeys()), done(all.getAll())]);
  const saved = new Map(keys.map((k, i) => [k, values[i]]));
  const mine = web.get('keep_sessions')();
  clearDisk();
  py.FS.mkdirTree(FILES);
  py.FS.writeFile(DB, saved.get('db'));
  known = new Set();
  for (const [k, v] of saved) if (k.startsWith('file/')) { py.FS.writeFile(`${FILES}/${k.slice(5)}`, v); known.add(k.slice(5)); }
  if (opening) py.runPython('ayn_web.resume()'); else web.get('put_sessions')(mine);
  rev = saved.get('rev');
}
async function save() {
  const now = new Set(names()), t = store.transaction('data', 'readwrite'), s = t.objectStore('data');
  const end = new Promise((ok, no) => { t.oncomplete = ok; t.onabort = t.onerror = () => no(t.error); });
  s.put(py.FS.readFile(DB), 'db');
  for (const n of now) if (!known.has(n)) s.put(py.FS.readFile(`${FILES}/${n}`), 'file/' + n);
  for (const n of known) if (!now.has(n)) s.delete('file/' + n);
  s.put(rev + 1, 'rev');
  await end;
  known = now; rev++;
}
/* طلب واحد في كل مرة، حتى مع فتح الموقع في أكثر من نافذة، فلا تمسح نافذة ما حفظته الأخرى */
let queue = Promise.resolve();
const alone = fn => navigator.locks ? navigator.locks.request('ayn-demo', fn) : (queue = queue.then(fn, fn));

const SESSIONS = `
def keep_sessions():
    if not ayn_web.DB.exists():
        return []
    with ayn_web.db() as c:
        return [dict(r) for r in c.execute("SELECT * FROM sessions")]
def put_sessions(rows):
    with ayn_web.db(True) as c:
        c.execute("DELETE FROM sessions")
        for r in rows:
            c.execute(f"INSERT INTO sessions({','.join(r)}) VALUES({','.join('?' * len(r))})", list(r.values()))
`;
const start = fill => py.runPython(`
import demo
_fill = demo.fill
${fill ? '' : 'demo.fill = lambda *a: None'}
try:
    ayn_web.start()
finally:
    demo.fill = _fill
`);

/* ملف البرنامج يجب أن يطابق البصمة المكتوبة في الصفحة، وإلا فهو من نسخة أخرى بقيت في ذاكرة المتصفح */
async function program() {
  const want = new URL(self.location.href).searchParams.get('app');
  for (const cache of ['default', 'reload']) {
    const r = await fetch(new URL(`./app.zip?v=${(want || '').slice(0, 12)}`, import.meta.url), { cache });
    if (!r.ok) throw new Error('app.zip ' + r.status);
    const zip = await r.arrayBuffer();
    if (!want || [...new Uint8Array(await crypto.subtle.digest('SHA-256', zip))].map(b => b.toString(16).padStart(2, '0')).join('') === want) return zip;
  }
  postMessage({ stale: true });
  return new Promise(() => {});
}
const ready = (async () => {
  const [p, zip] = await Promise.all([
    loadPyodide({ indexURL: new URL('./pyodide/', import.meta.url).href }),
    program()]);
  py = p;
  py.unpackArchive(zip, 'zip', { extractDir: '/ayn/app' });
  py.runPython('import sys; sys.path.insert(0, "/ayn/app"); import ayn_web');
  py.runPython(SESSIONS);
  web = py.globals;
  [DB, FILES] = py.runPython('[str(ayn_web.DB), str(ayn_web.FILES)]').toJs();
  await alone(async () => {
    let saved = false;
    try { store = await openStore(); saved = !!await read('rev'); } catch (e) { store = null; warn(UNSAVED, e); }
    if (saved) try { await restore(true); return start(false); } catch (e) { store = null; clearDisk(); warn(UNREADABLE, e); }
    start(true);
  });
  return py.runPython('ayn_web.handle');
})();
ready.then(() => postMessage({ ready: true }), e => postMessage({ fatal: String(e) }));

onmessage = async ({ data: { id, method, path, headers, body } }) => {
  try {
    const handle = await ready;
    await alone(async () => {
      if (store) try { if ((await read('rev') || 0) > rev) await restore(); } catch (e) { warn(UNSAVED, e); }
      const res = handle(method, path, JSON.stringify(headers || {}), body || new Uint8Array());
      const [status, type, bytes] = res.toJs();
      res.destroy();
      if (store && method !== 'GET' && status < 400) try { await save(); warned = false; } catch (e) { warn(UNSAVED, e); }
      postMessage({ id, status, type, bytes });
    });
  } catch (e) { postMessage({ id, error: String(e) }); }
};
