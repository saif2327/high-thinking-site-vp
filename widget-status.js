(function () {
  'use strict';
  var id = function (name) {return document.getElementById(name);};
  var dialog = id('adel-chat');
  var input = id('adel-input');
  var send = id('adel-send');
  var status = id('adel-status');
  var log = id('adel-log');
  var suggestions = id('adel-suggestions');
  var service = id('adel-service');
  var serviceWindow;
  var ready = false;
  var pending = null;
  var trigger = null;
  var offline = 'تعذّر الاتصال بعادل الآن. جرّب تحديث الصفحة بعد قليل.';

  function update(message) {
    status.textContent = message;
    send.disabled = !ready || Boolean(pending);
    dialog.setAttribute('aria-busy', pending ? 'true' : 'false');
  }

  function mounted() {
    ready = true;
    if (!pending) update('');
  }

  function currentTopic() {
    if (id('screen-lesson').hidden) return '';
    return id('lesson-title').textContent.trim();
  }

  function show(button) {
    trigger = button;
    var topic = currentTopic();
    id('adel-topic').textContent = topic || 'مساعد الرياضيات';
    var questions = /مركبة/.test(topic)
      ? ['اشرح لي معنى i²', 'أعطني تلميحًا لطرح عددين مركبين']
      : /قسمة/.test(topic)
      ? ['كيف أختار قيمة r؟', 'كيف أقرأ الباقي في الجدول؟']
      : ['اشرح الأعداد المركبة بمثال', 'كيف أبدأ القسمة التركيبية؟'];
    suggestions.replaceChildren();
    questions.forEach(function (question) {
      var choice = document.createElement('button');
      choice.type = 'button';
      choice.textContent = question;
      choice.addEventListener('click', function () {
        input.value = question;
        input.focus();
      });
      suggestions.append(choice);
    });
    if (!dialog.open) dialog.showModal();
    input.focus();
  }

  function append(text, type) {
    var bubble = document.createElement('p');
    bubble.className = 'adel-' + type;
    bubble.dir = 'auto';
    bubble.textContent = text;
    log.append(bubble);
    log.scrollTop = log.scrollHeight;
    return bubble;
  }

  function finish(message, restore) {
    if (!pending) return;
    clearTimeout(pending.timer);
    if (restore) {
      if (pending.restoreComposer && !input.value) input.value = pending.text;
      pending.bubble.remove();
    }
    pending = null;
    update(message);
  }

  document.querySelectorAll('[data-adel-open]').forEach(function (button) {
    button.addEventListener('click', function () {show(button);});
  });
  id('adel-close').addEventListener('click', function () {dialog.close();});
  dialog.addEventListener('close', function () {
    if (trigger) trigger.focus();
  });

  function destroyed() {
    ready = false;
    if (pending) finish(offline, true);
    else update(offline);
  }
  function initService() {
    serviceWindow = service.contentWindow;
    try {
      if (!serviceWindow || serviceWindow.document.URL === 'about:blank' || serviceWindow.document.readyState !== 'complete') return;
    } catch (error) {update(offline);return;}
    serviceWindow.addEventListener('agentency:ready', mounted);
    serviceWindow.addEventListener('agentency:destroy', destroyed);
    serviceWindow.addEventListener('agentency:message:received', received);
    serviceWindow.addEventListener('agentency:error', serviceError);
    serviceWindow.AgentencyWidget?.ready?.(mounted);
  }
  service.addEventListener('load', initService);
  setTimeout(function () {if (!ready) update(offline);}, 12000);
  update('جارٍ الاتصال بعادل…');

  function received(event) {
    if (!pending || typeof event.detail?.text !== 'string' || !event.detail.text.trim()) return;
    append(event.detail.text, 'reply');
    finish('', false);
  }
  function serviceError(event) {
    var type = event.detail?.type;
    finish(type === 'rateLimited' || type === 'quotaExhausted'
      ? 'بلغت المحادثة حد الاستخدام. جرّب لاحقًا.'
      : 'تعذّر الحصول على رد. بإمكانك إعادة إرسال رسالتك.', true);
  }
  initService();
  async function sendToAdel(text, prompt, restoreComposer) {
    var widget = serviceWindow?.AgentencyWidget;
    if (pending) {update('انتظر رد عادل قبل إرسال سؤال آخر.');return;}
    if (!ready || !widget) {update(offline);return;}
    if (typeof widget.sendMessage !== 'function') {
      if (typeof widget.open === 'function') {
        var fallbackNote = typeof widget.prefill === 'function'
          ? 'راجع الرسالة المجهّزة واضغط إرسال في نافذة عادل.'
          : 'انسخ الرسالة من خانة الكتابة، ثم الصقها في نافذة عادل واضغط إرسال.';
        if (typeof widget.prefill !== 'function') input.value = prompt;
        update(fallbackNote);
        service.hidden = false;
        service.classList.add('adel-service-fallback');
        if (typeof widget.prefill === 'function') widget.prefill(prompt);
        else widget.open();
      } else {
        update('تعذّر فتح خدمة الدردشة. بقي الحل محفوظًا في خانة الكتابة.');
      }
      return;
    }
    if (prompt.length > 2000) {update('اختصر الحل ثم أعد الإرسال.');return;}
    var request = {
      text: text,
      restoreComposer: restoreComposer,
      bubble: append(text, 'user'),
      timer: setTimeout(function () {finish('تأخّر الرد. أعد المحاولة بعد قليل.', true);}, 45000)
    };
    pending = request;
    if (restoreComposer) input.value = '';
    update('جارٍ الإرسال إلى عادل…');
    try {
      var accepted = await widget.sendMessage(prompt, {open: false});
      if (pending === request) {
        if (accepted) update('عادل يكتب…');
        else finish('تعذّر إرسال السؤال الآن. حاول مرة أخرى.', true);
      }
    } catch (error) {
      if (pending === request) finish('انقطع الاتصال. حاول مرة أخرى.', true);
    }
  }
  id('adel-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var message = input.value.trim();
    var topic = currentTopic();
    if (message) void sendToAdel(message, topic ? 'الدرس الحالي: ' + topic + '\nسؤال الطالب: ' + message : message, true);
  });
  window.addEventListener('adel:evaluate', function (event) {
    var detail = event.detail;
    var prompt = 'قيّم حلي لهذا السؤال. قل لي وش الصح، وحدد أول خطوة تحتاج تعديل، وعطني تلميحًا واحدًا بدون ما تكشف الحل كاملًا' +
      '\n\nالسؤال: ' + detail.question + '\n\nحلي: ' + detail.solution;
    show(detail.button);
    void sendToAdel(prompt, prompt, false);
  });
  input.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    if (!send.disabled) id('adel-form').requestSubmit();
  });
})();
