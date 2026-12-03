// حالة البوت الخارجي مستقلة عن مساعد الدروس.
(function () {
  'use strict';
  var button = document.getElementById('agentency-open');
  var status = document.getElementById('agentency-status');
  var script = document.getElementById('agentency-widget-script');
  var ready = false;
  function mounted() {
    ready = true;
    button.disabled = false;
    status.textContent = 'البوت جاهز للمحادثة.';
  }
  window.addEventListener('agentency:ready', mounted);
  window.addEventListener('agentency:destroy', function () {
    ready = false;
    button.disabled = true;
    status.textContent = 'توقفت نافذة البوت. يمكنك استخدام مساعد الدرس مؤقتًا.';
  });
  button.addEventListener('click', function () {
    if (!ready || !window.AgentencyWidget) return;
    try {window.AgentencyWidget.open();}
    catch (error) {status.textContent = 'تعذر فتح البوت. تحقق من تفعيله ونطاق الموقع في Agentency.';}
  });
  script.addEventListener('load', function () {
    if (window.AgentencyWidget && typeof window.AgentencyWidget.ready === 'function') {
      window.AgentencyWidget.ready(mounted);
    }
  });
  script.addEventListener('error', function () {
    if (!ready) status.textContent = 'المتصفح لم يتمكن من تحميل البوت. تحقق من الاتصال وحاجب المحتوى.';
  });
  setTimeout(function () {
    if (!ready && !status.textContent.includes('المتصفح')) {
      status.textContent = 'البوت لم يجهز بعد. راجع حالة «نشط» والنطاق المسموح saif2327.github.io في Agentency.';
    }
  }, 15000);
})();
