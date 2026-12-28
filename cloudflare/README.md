# مهمة Cloudflare

`worker.js` يطلب خادم الموقع كل ساعتين، وفتح رابطه يعرض آخر مرة نجح فيها. لا يحتاج أي مفتاح أو كلمة مرور.

يقلل احتمال إيقاف المشروع المجاني ولا يضمن منعه، والضمان في خطة Supabase المدفوعة.

## التركيب من لوحة Cloudflare

1. **المخزن:** افتح Workers KV، ثم Create instance، واكتب الاسم `ayn-status`، ثم Create.
2. **المهمة:** افتح Workers & Pages، ثم Create application، ثم Start with Hello World!، واكتب الاسم `ayn-pulse`، ثم Deploy.
3. **الربط:** داخل `ayn-pulse` افتح Bindings، ثم Add binding، ثم KV namespace. اكتب في Variable name الاسم `STATUS` بحروف كبيرة، واختر `ayn-status`، ثم Add binding.
4. **الكود:** اضغط Edit code، وامسح الموجود، والصق محتوى `worker.js` كاملًا، ثم Deploy.
5. **الموعد:** افتح Settings، ثم Triggers، ثم Cron Triggers، وأضف `17 */2 * * *`.

قد يتأخر تفعيل الموعد حتى 15 دقيقة، ثم تعمل المهمة في الدقيقة 17 من كل ساعتين. بعدها افتح رابط `ayn-pulse` وتأكد أن المكتوب «تعمل».
