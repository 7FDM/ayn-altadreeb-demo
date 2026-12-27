/* يقرأ كشف الطلاب (Excel وWord وPowerPoint وPDF وCSV) داخل المتصفح. يُحمّل عند الاستيراد فقط */
import { loadPyodide } from './pyodide/pyodide.mjs';

const ready = (async () => {
  const v = new URL(self.location.href).searchParams.get('app') || '';
  const [py, zip] = await Promise.all([loadPyodide({ indexURL: new URL('./pyodide/', import.meta.url).href }),
    fetch(new URL(`./app.zip?v=${v}`, import.meta.url)).then(r => { if (!r.ok) throw new Error('app.zip ' + r.status); return r.arrayBuffer(); })]);
  py.unpackArchive(zip, 'zip', { extractDir: '/ayn/app' });
  return py.runPython(`
import sys, json
sys.path.insert(0, "/ayn/app")
import importer
def read(name, data):
    ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    if ext not in importer.READERS:
        return json.dumps({"error": "ارفع ملف PDF أو Word أو Excel أو PowerPoint أو CSV"})
    try:
        rows = importer.students(importer.READERS[ext](bytes(data)))
    except importer.Unreadable as e:
        return json.dumps({"error": str(e)})
    except Exception:
        return json.dumps({"error": "تعذرت قراءة الملف. جرّب ملفًا أصغر أو استخدم Excel"})
    return json.dumps({"rows": rows} if rows else {"error": "لم أجد أسماء وأرقامًا في الملف. الأفضل جدول فيه أعمدة: الرقم العسكري، الاسم، السرية، الفصيل"})
read`);
})();
onmessage = async ({ data: { id, name, bytes } }) => {
  try { postMessage({ id, ...JSON.parse((await ready)(name, bytes)) }); } catch (e) { console.error(e); postMessage({ id, error: 'تعذر تجهيز قارئ الملفات. تأكد من الاتصال وحدّث الصفحة' }); }
};
