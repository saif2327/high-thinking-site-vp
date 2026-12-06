(function () {
  'use strict';
  var id = function (name) {return document.getElementById(name);};
  var dialog = id('adel-chat');
  var input = id('adel-input');
  var send = id('adel-send');
  var status = id('adel-status');
  var log = id('adel-log');
  var suggestions = id('adel-suggestions');
  var script = id('agentency-widget-script');
  var ready = false;
  var pending = null;
  var trigger = null;
  var offline = 'تعذّر الاتصال بعادل الآن. تقدر تستخدم مساعد الدرس في أسفل الموقع مؤقتًا.';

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
      if (!input.value) input.value = pending.text;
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
  window.addEventListener('agentency:ready', mounted);
  window.addEventListener('agentency:destroy', function () {
    ready = false;
    if (pending) finish(offline, true);
    else update(offline);
  });
  script.addEventListener('load', function () {
    if (typeof window.AgentencyWidget?.ready === 'function') window.AgentencyWidget.ready(mounted);
  });
  script.addEventListener('error', function () {if (!ready) update(offline);});
  setTimeout(function () {if (!ready) update(offline);}, 12000);
  update('جارٍ الاتصال بعادل…');

  window.addEventListener('agentency:message:received', function (event) {
    if (!pending || typeof event.detail?.text !== 'string' || !event.detail.text.trim()) return;
    append(event.detail.text, 'reply');
    finish('', false);
  });
  window.addEventListener('agentency:error', function (event) {
    var type = event.detail?.type;
    finish(type === 'rateLimited' || type === 'quotaExhausted'
      ? 'بلغت المحادثة حد الاستخدام. جرّب لاحقًا.'
      : 'تعذّر الحصول على رد. سؤالك محفوظ في خانة الكتابة.', true);
  });
  id('adel-form').addEventListener('submit', async function (event) {
    event.preventDefault();
    var question = input.value.trim();
    if (!question || !ready || pending || !window.AgentencyWidget) return;
    var topic = currentTopic();
    var widget = window.AgentencyWidget;
    var request = {
      text: question,
      bubble: append(question, 'user'),
      timer: setTimeout(function () {
        finish('تأخّر الرد. حاول مرة أخرى بعد قليل.', true);
      }, 45000)
    };
    pending = request;
    input.value = '';
    update('عادل يكتب…');
    try {
      var prompt = topic ? 'الدرس الحالي: ' + topic + '\nسؤال الطالب: ' + question : question;
      if (!await widget.sendMessage(prompt, {open: false}) && pending === request) {
        finish('تعذّر إرسال السؤال الآن. حاول مرة أخرى.', true);
      }
    } catch (error) {
      if (pending === request) finish('انقطع الاتصال. حاول مرة أخرى.', true);
    }
  });
  input.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    if (!send.disabled) id('adel-form').requestSubmit();
  });
})();
