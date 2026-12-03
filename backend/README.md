# تشغيل المساعد من رابط الموقع

يبقى الموقع على GitHub Pages. يعمل هذا المجلد كخدمة Cloudflare Worker تحتفظ بمفتاح Gemini كسرّ على الخادم.

## النشر من لوحة Cloudflare

1. افتح https://dash.cloudflare.com/ ثم Workers & Pages ثم Create application.
2. اختر استيراد مستودع GitHub وحدد saif2327/high-thinking-site-vp.
3. اجعل Root directory هو backend، واترك Build command فارغًا. أمر النشر هو npx wrangler deploy.
4. اختر خطة Workers Free، ثم انشر الخدمة.
5. من Settings ثم Variables and Secrets أضف Secret اسمه GEMINI_API_KEY، والصق المفتاح في قيمته داخل Cloudflare.
6. تأكد أن REQUEST_LIMITER موجود ضمن Bindings. ينشئه ملف wrangler.jsonc عند النشر من المستودع.
7. انسخ عنوان workers.dev. ضعه في ai-config.js بدل النص الفارغ، ثم احفظ التعديل في GitHub.

عند ضبط العنوان يستعمل الزائر الخدمة تلقائيًا. تتيح نافذة الإعدادات اختبار الاتصال. لا يحتاج الأستاذ إلى إدخال مفتاح.

## النموذج والحصة

الافتراضي gemini-3.8-flash، موثق في https://ai.google.dev/gemini-api/docs/models .
المجانية وتوفر النموذج يعتمدان على أهلية مشروع Google وحصته. لم يُختبر مفتاح المستخدم أثناء إعداد هذه الملفات.
يمكن تعيين GEMINI_MODEL في Variables لتغيير النموذج بعد التحقق من توفره عبر models.list.

الحد الخادمي عشرة طلبات في الدقيقة لكل عنوان IP، تقريبي حسب منطقة Cloudflare. وهو مستقل عن عداد رسائل المحادثة اليومي في الواجهة.
CORS يقيد استعمال المتصفح من النطاق المحدد. الخدمة عامة ولا تتضمن حسابات دخول، ولذلك لا يمنع CORS استدعاءات البرامج الخارجية. لا تشغّل فوترة Google المدفوعة تلقائيًا إن كنت تريد الاكتفاء بالحصة المجانية.

## التحقق المنفذ

اجتاز المنطق 14 تحققًا معزولًا بردود شبكة مصطنعة، شملت رفض المصدر الآخر والطلب الفارغ وغياب الإعدادات وتجاوز المعدل ومهلة الشبكة وإخفاء أخطاء المزود الحساسة.
تحققت الاختبارات أيضًا من إرسال المفتاح للخدمة الأصلية من الخادم فقط، وحد أقصى 4096 رمزًا، ومن عدم إرسال مفتاح المتصفح إلى الوسيط.
تحتاج حالة الإنتاج إلى نشر Worker وإضافة السر وضبط عنوانه، ثم اختبار حقيقي من الموقع.

المراجع
- https://developers.cloudflare.com/workers/configuration/secrets/
- https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/
- https://developers.cloudflare.com/workers/get-started/dashboard/
