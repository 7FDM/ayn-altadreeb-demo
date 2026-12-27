/* النسخة التجريبية كانت تُحفظ في الجهاز وتُفتح من هذا الرابط. هذا الملف يمسح ملفاتها المحفوظة ويزيل نفسه، فيفتح الرابط النسخة الفعلية.
   ما كتبه المستخدم في النسخة التجريبية محفوظ في مكان آخر ولا يُمس */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  const old = (await caches.keys()).filter(k => k.startsWith('ayn-demo-'));
  await Promise.all(old.map(k => caches.delete(k)));
  await self.registration.unregister();
  /* مرة واحدة: من لا ملفات قديمة عنده لا يُعاد فتح صفحته */
  if (old.length) for (const c of await self.clients.matchAll({ type: 'window' })) await c.navigate(c.url).catch(() => {});
})()));
