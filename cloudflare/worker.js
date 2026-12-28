/* مهمة Cloudflare: تطلب خادم الموقع كل ساعتين فيقرأ من قاعدة البيانات، حتى لا يوقف Supabase المشروع المجاني لقلة الاستعمال.
   فتح رابط المهمة في المتصفح يعرض آخر مرة نجحت فيها. الربط المطلوب: مخزن KV باسم STATUS. */
const SERVER = 'https://gdwexiwbflctsalpetyv.supabase.co/functions/v1/api/state';
const HOUR = 3600e3;

/* النجاح: رد من الخادم فيه نتيجة القراءة من القاعدة، لا مجرد وصول الطلب */
async function visit() {
  try {
    const r = await fetch(SERVER, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) { await r.body?.cancel(); return `الخادم رد بالرمز ${r.status}`; }
    return typeof (await r.json()).setup === 'boolean' ? '' : 'رد غير متوقع من الخادم';
  } catch { return 'تعذر الوصول إلى الخادم'; }
}

const when = t => new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Asia/Riyadh' }).format(t);

function page(s) {
  const fine = s.good && Date.now() - s.good < 5 * HOUR;
  const title = fine ? 'تعمل' : s.last ? 'تحتاج مراجعة' : 'لم تعمل بعد';
  const lines = [
    s.good ? `آخر مرة نجحت: ${when(s.good)}` : s.last ? 'لم تنجح أي مرة حتى الآن.' : 'تظهر النتيجة هنا بعد أول موعد، والمواعيد كل ساعتين.',
    s.error ? `آخر محاولة: ${when(s.last)}. السبب: ${s.error}` : '',
    s.last && Date.now() - s.last >= 5 * HOUR ? 'المهمة نفسها متوقفة: راجع موعد التشغيل (Cron Trigger) في Cloudflare.' : '',
  ].filter(Boolean);
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>قاعدة البيانات: ${title}</title>
<style>body{font:18px/1.8 system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1.25rem;color:#1c2b26;background:#fff}h1{font-size:1.8rem;margin:0 0 .5rem;color:${fine ? '#0a6b45' : '#9a4a00'}}p{margin:.25rem 0}</style>
<h1>${title}</h1>${lines.map(l => `<p>${l}</p>`).join('')}</html>`;
}

export default {
  async scheduled(event, env) {
    let error = '';
    for (let i = 0; i < 3; i++) {
      if (i) await new Promise(r => setTimeout(r, 5000));
      error = await visit();
      if (!error) break;
    }
    const old = await env.STATUS.get('last', 'json') || {}, now = Date.now();
    await env.STATUS.put('last', JSON.stringify({ last: now, good: error ? old.good : now, error }));
    if (error) throw new Error(error);   // حتى تظهر فاشلة في سجل Cloudflare أيضًا
  },
  async fetch(request, env) {
    return new Response(page(await env.STATUS.get('last', 'json') || {}), {
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" } });
  },
};
