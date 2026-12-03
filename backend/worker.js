// المفتاح يُقرأ من Secret في Cloudflare ولا يُرسل إلى المتصفح.
const ORIGIN = 'https://saif2327.github.io';
const SYSTEM = 'أنت معلم رياضيات عربي سقراطي. النطاق هو الأعداد المركبة والقسمة التركيبية فقط. وجّه الطالب بسؤال واحد ولا تكشف جواب تمرينه عند تحليل خطواته. اتبع مخطط JSON المطلوب.';

export default {
  async fetch(request, env) {
    const headers = {
      'Access-Control-Allow-Origin': ORIGIN,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Vary': 'Origin',
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    };
    const reply = (status, value) => new Response(JSON.stringify(value), {status, headers});
    const fail = (status, message) => reply(status, {error: {message}});
    if (request.headers.get('Origin') !== ORIGIN) return fail(403, 'افتح المساعد من موقع المعلم الذكي.');
    if (new URL(request.url).pathname !== '/') return fail(404, 'المسار غير موجود.');
    if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers});
    if (request.method !== 'POST') return fail(405, 'طريقة الطلب غير مدعومة.');
    if (!env.GEMINI_API_KEY || !env.REQUEST_LIMITER) return fail(503, 'إعداد خدمة الذكاء الاصطناعي لم يكتمل بعد.');
    if (!request.headers.get('Content-Type')?.startsWith('application/json')) return fail(415, 'يلزم إرسال JSON.');
    // نحد حجم الطلب أثناء القراءة لمنع تحميل جسم كبير إلى الذاكرة.
    let body;
    try {
      const reader = request.body?.getReader();
      if (!reader) return fail(400, 'أرسل سؤالًا أولًا.');
      const chunks = [];
      let size = 0;
      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 40000) {
          await reader.cancel();
          return fail(413, 'اختصر السؤال أو خطوات الحل.');
        }
        chunks.push(value);
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {bytes.set(chunk, offset);offset += chunk.length;}
      body = JSON.parse(new TextDecoder().decode(bytes));
    } catch {return fail(400, 'تعذرت قراءة الطلب.');}
    const parts = body?.contents?.[0]?.parts;
    const user = Array.isArray(parts) && parts.length === 1 && parts[0]?.text;
    if (typeof user !== 'string' || !user.trim() || user.length > 16000) return fail(400, 'السؤال فارغ أو طويل جدًا.');
    const generationConfig = {maxOutputTokens: 4096};
    const schema = body.generationConfig?.responseJsonSchema;
    if (schema) {
      if (typeof schema !== 'object' || Array.isArray(schema)) return fail(400, 'مخطط الرد غير صالح.');
      generationConfig.responseMimeType = 'application/json';
      generationConfig.responseJsonSchema = schema;
    }
    if (typeof body.generationConfig?.temperature === 'number') {
      generationConfig.temperature = Math.max(0, Math.min(1, body.generationConfig.temperature));
    }
    let allowed;
    try {
      allowed = await env.REQUEST_LIMITER.limit({key: request.headers.get('CF-Connecting-IP') || 'unknown'});
    } catch {return fail(503, 'تعذر التحقق من حصة الطلبات. حاول بعد قليل.');}
    if (!allowed.success) return fail(429, 'وصلت إلى حد الطلبات في الدقيقة. انتظر قليلًا ثم أعد المحاولة.');
    const model = env.GEMINI_MODEL || 'gemini-3.8-flash';
    if (!/^gemini-[a-z0-9.-]+$/.test(model)) return fail(503, 'اسم النموذج في إعدادات الخدمة غير صالح.');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18000);
    try {
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY},
        body: JSON.stringify({
          systemInstruction: {parts: [{text: SYSTEM}]},
          contents: [{role: 'user', parts: [{text: user}]}],
          generationConfig
        }),
        signal: controller.signal
      });
      if (!res.ok) {
        const messages = {400:'تعذر قبول طلب النموذج.',401:'تحتاج الخدمة إلى تحديث مفتاحها.',403:'مفتاح الخدمة غير مخوّل.',404:'النموذج غير متاح لهذا المشروع.',429:'انتهت الحصة المجانية أو تجاوزت معدل الطلبات.'};
        return fail(res.status, messages[res.status] || 'خدمة النموذج غير متاحة الآن.');
      }
      let data;
      try {data = await res.json();} catch {return fail(502, 'وصل رد غير صالح من النموذج.');}
      return reply(200, {candidates: data.candidates, promptFeedback: data.promptFeedback});
    } catch (error) {
      return fail(error.name === 'AbortError' ? 504 : 502, error.name === 'AbortError' ? 'انتهت مهلة الاتصال.' : 'تعذر الاتصال بخدمة النموذج.');
    } finally {clearTimeout(timer);}
  }
};
