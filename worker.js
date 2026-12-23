/* يشغّل المنصة داخل متصفح الزائر. لا يرسل أي بيانات إلى أي جهة. */
import { loadPyodide } from './pyodide/pyodide.mjs';

const ready = (async () => {
  const [py, zip] = await Promise.all([
    loadPyodide({ indexURL: new URL('./pyodide/', import.meta.url).href }),
    fetch(new URL('./app.zip', import.meta.url)).then(r => { if (!r.ok) throw new Error('app.zip ' + r.status); return r.arrayBuffer(); })]);
  py.unpackArchive(zip, 'zip', { extractDir: '/ayn/app' });
  py.runPython('import sys; sys.path.insert(0, "/ayn/app"); import ayn_web; ayn_web.start()');
  return py.globals.get('ayn_web').handle;
})();
ready.then(() => postMessage({ ready: true }), e => postMessage({ fatal: String(e) }));

onmessage = async ({ data: { id, method, path, headers, body } }) => {
  try {
    const handle = await ready;
    const res = handle(method, path, JSON.stringify(headers || {}), body || new Uint8Array());
    const [status, type, bytes] = res.toJs();
    res.destroy();
    postMessage({ id, status, type, bytes });
  } catch (e) { postMessage({ id, error: String(e) }); }
};
