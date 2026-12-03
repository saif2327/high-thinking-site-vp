/* ==========================================================================
   app.js — منطق الموقع والواجهة
   كل الحالة في الذاكرة فقط: لا localStorage ولا sessionStorage ولا cookies.
   ========================================================================== */
(function () {
  'use strict';

  /* ---------- أدوات قصيرة ---------- */
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) { return ESC_MAP[c]; });
  }

  var SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  function sup(n) {
    return String(n).split('').map(function (d) { return SUP[d] || d; }).join('');
  }

  // تحويل تقريبي من LaTeX إلى نص مقروء عند فشل تحميل KaTeX
  function texToPlain(t) {
    var s = String(t == null ? '' : t);
    s = s.replace(/\\sqrt\{([^{}]*)\}/g, '√($1)')
      .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)')
      .replace(/\\cdot/g, '·')
      .replace(/\\times/g, '×')
      .replace(/\\div/g, '÷')
      .replace(/\\pm/g, '±')
      .replace(/\\quad|\\qquad/g, '   ')
      .replace(/\\left|\\right/g, '')
      .replace(/\\[a-zA-Z]+/g, '')
      .replace(/[{}]/g, '')
      .replace(/\^\{?\s*(\d+)\s*\}?/g, function (m, d) { return sup(d); });
    return s.trim();
  }

  function mathSpan(latex, plain) {
    return '<span class="math" dir="ltr" data-tex="' + esc(latex) + '">' +
      esc(plain || texToPlain(latex)) + '</span>';
  }

  // عرض KaTeX داخل عنصر، مع إبقاء النص البديل عند الفشل
  function renderMathIn(root) {
    if (!root) return;
    $$('.math[data-tex]', root).forEach(function (el) {
      if (el.dataset.rendered === '1') return;
      if (typeof window.katex === 'undefined') return;
      var tex = el.getAttribute('data-tex');
      if (!tex) return;
      try {
        window.katex.render(tex, el, { throwOnError: true, displayMode: false, strict: 'ignore' });
        el.dataset.rendered = '1';
      } catch (e) {
        // نترك النص البديل كما هو
      }
    });
  }

  /* ---------- الحالة ---------- */
  var TOTAL_EXERCISES = 9;
  var state = {
    name: '',
    screen: 'login',
    lessonId: null,
    lessonTab: 'learn',
    practiceTab: 'mixed',
    drafts: {},
    analyses: {},
    completed: new Set(),
    attempted: new Set(),
    chatUsed: 0,
    theme: 'light'
  };

  var errorPicks = {};
  var genCounter = 0;
  var genAnswers = {};
  var usedSignatures = new Set();
  var toastTimer = null;

  /* ---------- أدوات واجهة ---------- */
  function toast(message, tone) {
    var el = $('#toast');
    el.textContent = message;
    el.hidden = false;
    el.style.background = tone === 'bad' ? 'var(--danger)' : (tone === 'ok' ? 'var(--mint)' : '');
    el.style.color = tone ? '#fff' : '';
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 4200);
  }

  function setButtonLoading(btn, loading, loadingText) {
    if (!btn) return;
    if (loading) {
      if (!btn.dataset.original) btn.dataset.original = btn.innerHTML;
      btn.disabled = true;
      btn.classList.add('is-loading');
      btn.innerHTML = '<span class="spinner" aria-hidden="true"></span> ' + esc(loadingText || 'جارٍ التحليل…');
    } else {
      btn.disabled = false;
      btn.classList.remove('is-loading');
      if (btn.dataset.original) btn.innerHTML = btn.dataset.original;
    }
  }

  function findExercise(id) {
    var lessons = CONTENT.lessons;
    for (var key in lessons) {
      if (!Object.prototype.hasOwnProperty.call(lessons, key)) continue;
      var found = lessons[key].exercises.filter(function (ex) { return ex.id === id; })[0];
      if (found) return { exercise: found, lesson: lessons[key] };
    }
    return null;
  }

  function lessonOfExercise(id) {
    var f = findExercise(id);
    return f ? f.lesson : null;
  }

  function currentLesson() {
    return state.lessonId ? CONTENT.lessons[state.lessonId] : null;
  }

  /* ---------- شاشة التسجيل ---------- */
  function initLogin() {
    var form = $('#login-form');
    var input = $('#name-input');
    var error = $('#name-error');

    input.addEventListener('input', function () {
      error.hidden = true;
      input.removeAttribute('aria-invalid');
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = input.value.replace(/\s+/g, ' ').trim();
      if (!name) {
        error.textContent = 'اكتب اسمك أولاً لنبدأ معاً.';
        error.hidden = false;
        input.setAttribute('aria-invalid', 'true');
        input.focus();
        return;
      }
      if (name.length > 30) {
        error.textContent = 'الاسم طويل قليلاً؛ اجعله 30 حرفاً أو أقل.';
        error.hidden = false;
        input.focus();
        return;
      }
      state.name = name;
      error.hidden = true;
      enterSite();
    });
  }

  function enterSite() {
    var site = $('#site');
    site.hidden = false;
    $('#screen-login').hidden = true;
    $('#home-name').textContent = state.name;
    state.screen = 'home';
    renderProgress();
    renderBadges();
    showScreen('home');
    $('#main').focus({ preventScroll: true });
  }

  /* ---------- التنقل بين الشاشات ---------- */
  function showScreen(name) {
    state.screen = name;
    ['home', 'lesson', 'practice'].forEach(function (key) {
      var el = $('#screen-' + key);
      if (el) el.hidden = key !== name;
    });
    $('#btn-home').hidden = name === 'home';
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (name !== 'lesson') {
      // لا نغيّر الدرس الحالي حتى يبقى سياق الشات
    }
  }

  function goHome() {
    state.lessonId = null;
    state.lessonTab = 'learn';
    showScreen('home');
    renderProgress();
    renderBadges();
    $('#main').focus({ preventScroll: true });
  }

  /* ---------- التقدم والشارات ---------- */
  function renderProgress() {
    var done = state.completed.size;
    var pct = Math.round((done / TOTAL_EXERCISES) * 100);
    var bar = $('#progress-bar');
    bar.style.width = pct + '%';
    bar.setAttribute('aria-valuenow', String(pct));
    $('#progress-label').textContent = done + ' من ' + TOTAL_EXERCISES + ' تمارين';
  }

  function badgeDefs() {
    return [
      { label: 'أول محاولة', on: state.attempted.size >= 1 },
      { label: 'ثلاث محاولات', on: state.attempted.size >= 3 },
      { label: 'أكملت التمارين', on: state.completed.size >= TOTAL_EXERCISES }
    ];
  }

  function renderBadges() {
    var wrap = $('#badges');
    wrap.innerHTML = badgeDefs().map(function (b) {
      return '<span class="badge' + (b.on ? ' is-on' : '') + '">' +
        (b.on ? '★' : '☆') + ' ' + esc(b.label) + '</span>';
    }).join('');
  }

  function markAttempted(id) {
    var before = state.attempted.size;
    state.attempted.add(id);
    if (state.attempted.size !== before) {
      renderBadges();
      if (state.attempted.size === 1) toast('شارة جديدة: أول محاولة', 'ok');
      if (state.attempted.size === 3) toast('شارة جديدة: ثلاث محاولات', 'ok');
    }
  }

  function markCompleted(id) {
    var before = state.completed.size;
    state.completed.add(id);
    if (state.completed.size !== before) {
      renderProgress();
      renderBadges();
      if (state.completed.size === TOTAL_EXERCISES) toast('أكملت جميع التمارين. عمل ممتاز.', 'ok');
    }
  }

  /* ---------- الصفحة الرئيسية ---------- */
  function initHome() {
    $$('#home-cards [data-open]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = btn.getAttribute('data-open');
        if (target === 'practice') openPractice();
        else openLesson(target);
      });
    });
  }

  /* ---------- الدرس ---------- */
  function openLesson(id) {
    state.lessonId = id;
    state.lessonTab = 'learn';
    buildLesson(id);
    showScreen('lesson');
  }

  function buildLesson(id) {
    var L = CONTENT.lessons[id];
    if (!L) return;
    $('#lesson-code').textContent = 'الدرس ' + L.code;
    $('#lesson-title').textContent = L.name;
    renderLearn(L);
    renderSolve(L);
    renderAnalyze(L, null);
    renderCalc(L);
    switchLessonTab('learn');
  }

  function switchLessonTab(tab) {
    state.lessonTab = tab;
    $$('#lesson-tabs .tab').forEach(function (btn) {
      var active = btn.getAttribute('data-lesson-tab') === tab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      btn.tabIndex = active ? 0 : -1;
    });
    ['learn', 'solve', 'analyze', 'calc'].forEach(function (key) {
      var panel = $('#tab-' + key);
      var active = key === tab;
      panel.hidden = !active;
      panel.classList.toggle('is-active', active);
    });
    if (tab === 'analyze' && state.lessonId) renderAnalyze(CONTENT.lessons[state.lessonId], null);
  }

  /* ---------- تبويب تعلّم ---------- */
  function complexPlaneSvg() {
    var x0 = 34, y0 = 22, w = 252, h = 196;
    var reMin = -2, reMax = 8, imMin = -5, imMax = 5;
    function px(re) { return x0 + ((re - reMin) / (reMax - reMin)) * w; }
    function py(im) { return y0 + ((imMax - im) / (imMax - imMin)) * h; }
    var axisY = py(0), axisX = px(0);
    var pointX = px(7), pointY = py(-3);
    var ticksX = [-2, 2, 4, 6, 8];
    var ticksY = [-4, -2, 2, 4];
    var svg = '<svg viewBox="0 0 320 250" role="img" aria-label="مستوى مركب يوضح النقطة 7 ناقص 3i">';
    svg += '<rect x="0" y="0" width="320" height="250" fill="none"/>';
    // شبكة خفيفة
    for (var gx = -2; gx <= 8; gx += 2) {
      svg += '<line x1="' + px(gx) + '" y1="' + y0 + '" x2="' + px(gx) + '" y2="' + (y0 + h) + '" stroke="var(--line)" stroke-width="1" stroke-dasharray="2 4"/>';
    }
    // المحاور
    svg += '<line x1="' + x0 + '" y1="' + axisY + '" x2="' + (x0 + w + 6) + '" y2="' + axisY + '" stroke="var(--line-strong)" stroke-width="1.6"/>';
    svg += '<line x1="' + axisX + '" y1="' + (y0 + h + 4) + '" x2="' + axisX + '" y2="' + (y0 - 8) + '" stroke="var(--line-strong)" stroke-width="1.6"/>';
    // أسهم
    svg += '<path d="M' + (x0 + w + 6) + ' ' + axisY + ' l-7 -4 v8 z" fill="var(--line-strong)"/>';
    svg += '<path d="M' + axisX + ' ' + (y0 - 8) + ' l-4 7 h8 z" fill="var(--line-strong)"/>';
    // تسميات المحاور
    svg += '<text x="' + (x0 + w - 8) + '" y="' + (axisY + 16) + '" font-size="9" fill="var(--muted)">الحقيقي</text>';
    svg += '<text x="' + (axisX + 8) + '" y="' + (y0 + 4) + '" font-size="9" fill="var(--muted)">التخيلي</text>';
    // تدريجات
    ticksX.forEach(function (t) {
      svg += '<line x1="' + px(t) + '" y1="' + (axisY - 3) + '" x2="' + px(t) + '" y2="' + (axisY + 3) + '" stroke="var(--line-strong)" stroke-width="1.4"/>';
      if (t !== 0) svg += '<text x="' + px(t) + '" y="' + (axisY + 14) + '" font-size="8" text-anchor="middle" fill="var(--muted)">' + t + '</text>';
    });
    ticksY.forEach(function (t) {
      svg += '<line x1="' + (axisX - 3) + '" y1="' + py(t) + '" x2="' + (axisX + 3) + '" y2="' + py(t) + '" stroke="var(--line-strong)" stroke-width="1.4"/>';
      svg += '<text x="' + (axisX - 7) + '" y="' + (py(t) + 3) + '" font-size="8" text-anchor="end" fill="var(--muted)">' + (t < 0 ? '−' + Math.abs(t) : t) + '</text>';
    });
    // خطوط متقطعة إلى النقطة
    svg += '<line x1="' + pointX + '" y1="' + axisY + '" x2="' + pointX + '" y2="' + pointY + '" stroke="var(--primary)" stroke-width="1.3" stroke-dasharray="4 3"/>';
    svg += '<line x1="' + axisX + '" y1="' + pointY + '" x2="' + pointX + '" y2="' + pointY + '" stroke="var(--primary)" stroke-width="1.3" stroke-dasharray="4 3"/>';
    // النقطة
    svg += '<circle cx="' + pointX + '" cy="' + pointY + '" r="5.5" fill="var(--primary)"/>';
    svg += '<circle cx="' + pointX + '" cy="' + pointY + '" r="10" fill="none" stroke="var(--primary)" stroke-opacity="0.28" stroke-width="2"/>';
    svg += '<text x="' + (pointX - 8) + '" y="' + (pointY - 12) + '" font-size="11" font-weight="bold" fill="var(--primary)" text-anchor="end">7 − 3i</text>';
    svg += '</svg>';
    return svg;
  }

  function synthTableHtml(result, r) {
    if (!result || result.error) return '';
    var coeffs = result.table.coeffs;
    var mult = result.table.mult;
    var sums = result.table.sums;
    var html = '<table class="synth-table"><caption class="sr-only">جدول القسمة التركيبية</caption><tbody>';
    html += '<tr><th class="r-cell" rowspan="3" scope="row">' + esc(MathKit.fmt(r)) + '</th>';
    coeffs.forEach(function (c) { html += '<td>' + esc(MathKit.fmt(c)) + '</td>'; });
    html += '</tr><tr><td class="blank">·</td>';
    for (var i = 1; i < mult.length; i++) html += '<td>' + esc(MathKit.fmt(mult[i])) + '</td>';
    html += '</tr><tr>';
    sums.forEach(function (s, idx) {
      html += '<td class="' + (idx === sums.length - 1 ? 'rem-cell' : '') + '">' + esc(MathKit.fmt(s)) + '</td>';
    });
    html += '</tr></tbody></table>';
    return html;
  }

  function cycleTableHtml() {
    return '<div class="formula-table cycle-table"><table dir="ltr" aria-label="دورة قوى الوحدة التخيلية"><tbody>' +
      '<tr><th scope="row" dir="rtl">الأس</th><td>1</td><td>2</td><td>3</td><td>4</td></tr>' +
      '<tr><th scope="row" dir="rtl">القيمة</th><td>i</td><td>−1</td><td>−i</td><td>1</td></tr>' +
      '</tbody></table><p class="table-note">بعد الأس الرابع تعود الدورة إلى البداية.</p></div>';
  }

  function mathList(items) {
    return '<ol class="numbered">' + items.map(function (st) {
      return '<li>' + esc(st.text) + (st.tex ? ' ' + mathSpan(st.tex, texToPlain(st.tex)) : '') + '</li>';
    }).join('') + '</ol>';
  }

  function renderLearn(L) {
    var el = $('#tab-learn');
    var visual = '';
    if (L.visual === 'cycle') {
      visual = cycleTableHtml();
    } else if (L.visual === 'synth') {
      var res = MathKit.synth(L.example.coeffs, L.example.r);
      visual = synthTableHtml(res, L.example.r) +
        '<p class="table-note">آخر عدد هو الباقي، وما قبله معاملات الخارج.</p>';
    }

    var facts = '';
    if (L.facts && L.facts.length) {
      facts = '<ul class="fact-list">' + L.facts.map(function (f) {
        return '<li><span>' + esc(f.text) + '</span>' +
          (f.tex ? mathSpan(f.tex, texToPlain(f.tex)) : '') + '</li>';
      }).join('') + '</ul>';
    }

    var firstStep = '';
    if (L.firstSteps) {
      firstStep = '<section class="panel steps-panel"><span class="pill pill-mint">ابدأ من هنا</span>' +
        '<h2>' + esc(L.firstSteps.title) + '</h2>' +
        '<p class="lead-copy">' + L.firstSteps.lead + '</p>' +
        mathList(L.firstSteps.steps) + '</section>';
    }

    var sheet = '';
    if (L.sheet && L.sheet.length) {
      sheet = '<section class="panel sheet-panel"><h2>أمثلة من ورقة الدرس</h2>' +
        '<p class="field-help">افتح كل سؤال بعد أن تحاول بنفسك.</p>' +
        L.sheet.map(function (item) {
          return '<details class="sheet-item"><summary>' + esc(item.title) + '</summary>' +
            mathList(item.steps) + '</details>';
        }).join('') + '</section>';
    }

    var examplePrompt = mathSpan(L.example.promptTex, L.example.prompt);
    var exampleResult = mathSpan(L.example.resultTex, L.example.result);

    el.innerHTML =
      '<div class="learn-grid">' +
        '<article class="panel">' +
          '<h2>الفكرة والقاعدة</h2>' +
          '<div class="panel-copy">' + L.intro.map(function (p) { return '<p>' + p + '</p>'; }).join('') + '</div>' +
          '<div class="rule-box">' +
            '<span class="rule-label">' + esc(L.rule.title) + '</span>' +
            '<div class="rule-tex">' + mathSpan(L.rule.tex) + '</div>' +
            '<p class="rule-note">' + L.rule.text + '</p>' +
          '</div>' +
          facts +
        '</article>' +
        '<aside class="panel visual-card">' +
          '<h2>' + esc(L.visualTitle) + '</h2>' +
          '<div class="plane-wrap">' + visual + '</div>' +
          '<p class="visual-note">' + L.visualNote + '</p>' +
        '</aside>' +
      '</div>' +
      firstStep +
      sheet +
      '<section class="example-card">' +
        '<div class="example-head"><span class="pill">مثال محلول</span><h2>' + esc(L.example.title) + '</h2></div>' +
        '<div class="example-prompt">' + examplePrompt + '</div>' +
        '<ol class="example-steps">' + L.example.steps.map(function (s) { return '<li>' + s + '</li>'; }).join('') + '</ol>' +
        '<div class="example-result">النتيجة: ' + exampleResult +
          (L.example.check ? '<br><span style="font-weight:400;font-size:.85rem">' + esc(L.example.check) + '</span>' : '') +
        '</div>' +
      '</section>' +
      '<section class="panel methods">' +
        '<h2>ثلاث طرق للحل</h2>' +
        '<div class="method-switch" role="group" aria-label="اختر طريقة الحل">' +
          '<button class="method-btn is-active" type="button" data-method="manual" aria-pressed="true">الطريقة اليدوية</button>' +
          '<button class="method-btn" type="button" data-method="calculator" aria-pressed="false">الحاسبة العلمية</button>' +
          '<button class="method-btn" type="button" data-method="tool" aria-pressed="false">أداة الموقع</button>' +
        '</div>' +
        '<div class="method-body" id="method-body"></div>' +
      '</section>';

    renderMathIn(el);
    bindMethods(L);
    showMethod(L, 'manual');
  }

  function bindMethods(L) {
    $$('#tab-learn .method-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $$('#tab-learn .method-btn').forEach(function (b) {
          b.classList.toggle('is-active', b === btn);
          b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
        });
        showMethod(L, btn.getAttribute('data-method'));
      });
    });
  }

  function showMethod(L, key) {
    var body = $('#method-body');
    if (!body) return;
    var m = L.methods[key];
    var html = '<p class="field-help" style="margin-bottom:10px">' + esc(m.intro) + '</p>';

    if (key === 'tool') {
      if (L.id === 'c1') {
        html += '<div class="mini-tool">' +
          '<div class="mini-grid">' +
            '<div><label for="mini-a">حقيقي 1 (a)</label><input id="mini-a" class="text-input" inputmode="decimal" value="5"></div>' +
            '<div><label for="mini-b">تخيلي 1 (b)</label><input id="mini-b" class="text-input" inputmode="decimal" value="-7"></div>' +
            '<div><label for="mini-c">حقيقي 2 (c)</label><input id="mini-c" class="text-input" inputmode="decimal" value="2"></div>' +
            '<div><label for="mini-d">تخيلي 2 (d)</label><input id="mini-d" class="text-input" inputmode="decimal" value="4"></div>' +
          '</div>' +
          '<div><label class="field-label" for="mini-op">العملية</label>' +
            '<select id="mini-op" class="text-input"><option value="add">جمع</option><option value="sub">طرح</option><option value="mul">ضرب</option><option value="div">قسمة</option></select>' +
          '</div>' +
          '<button class="btn btn-primary btn-sm" type="button" id="mini-run">احسب</button>' +
          '<div class="mini-result" id="mini-out">الناتج سيظهر هنا.</div>' +
        '</div>';
      } else {
        html += '<div class="mini-tool">' +
          '<div><label class="field-label" for="mini-coeffs">المعاملات (مفصولة بفاصلة)</label>' +
            '<input id="mini-coeffs" class="text-input" dir="ltr" value="2, -13, 26, -24"></div>' +
          '<div><label class="field-label" for="mini-r">r</label>' +
            '<input id="mini-r" class="text-input" inputmode="decimal" value="4"></div>' +
          '<button class="btn btn-primary btn-sm" type="button" id="mini-run">احسب</button>' +
          '<div class="mini-result" id="mini-out">الجدول سيظهر هنا.</div>' +
        '</div>';
      }
    } else {
      html += '<ol class="numbered">' + m.steps.map(function (s) { return '<li>' + s + '</li>'; }).join('') + '</ol>';
      if (m.note) html += '<div class="note-box">' + esc(m.note) + '</div>';
    }

    body.innerHTML = html;
    if (key === 'tool') bindMiniTool(L);
  }

  function bindMiniTool(L) {
    var btn = $('#mini-run');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var out = $('#mini-out');
      if (L.id === 'c1') {
        var a = MathKit.parseNumber($('#mini-a').value);
        var b = MathKit.parseNumber($('#mini-b').value);
        var c = MathKit.parseNumber($('#mini-c').value);
        var d = MathKit.parseNumber($('#mini-d').value);
        if ([a, b, c, d].some(function (v) { return !isFinite(v); })) {
          out.innerHTML = '<span class="error-text">أدخل أعداداً صحيحة أو عشرية في الحقول الأربعة.</span>';
          return;
        }
        var res = MathKit.complex(a, b, c, d, $('#mini-op').value);
        if (res.error) {
          out.innerHTML = '<span class="error-text">' + esc(res.error) + '</span>';
          return;
        }
        out.innerHTML = '<strong>' + esc(res.answer) + '</strong><ol class="calc-steps">' +
          res.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>';
      } else {
        var coeffs = MathKit.parseList($('#mini-coeffs').value);
        var r = MathKit.parseNumber($('#mini-r').value);
        if (!coeffs.length || coeffs.some(function (v) { return !isFinite(v); }) || !isFinite(r)) {
          out.innerHTML = '<span class="error-text">أدخل المعاملات مفصولة بفاصلة، وقيمة r عدداً.</span>';
          return;
        }
        var sres = MathKit.synth(coeffs, r);
        if (sres.error) {
          out.innerHTML = '<span class="error-text">' + esc(sres.error) + '</span>';
          return;
        }
        out.innerHTML = synthTableHtml(sres, r) +
          '<p style="margin-top:8px"><strong>الخارج:</strong> ' + esc(sres.quotientText) +
          ' &nbsp; <strong>الباقي:</strong> ' + esc(MathKit.fmt(sres.remainder)) + '</p>';
      }
    });
  }

  /* ---------- تبويب حلّ بنفسك ---------- */
  function getDraft(id) {
    if (!state.drafts[id]) state.drafts[id] = { steps: '', answer: '' };
    return state.drafts[id];
  }

  function renderSolve(L) {
    var el = $('#tab-solve');
    el.innerHTML = '<div class="practice-intro">' +
      '<div><h2>حلّ بنفسك</h2><p>اكتب كل خطوة في سطر منفصل، ثم ضع إجابتك النهائية. مسودتك تبقى أثناء التنقل.</p></div>' +
      '<span class="pill pill-mint">' + L.exercises.length + ' تمارين</span>' +
      '</div>' +
      '<div class="exercise-stack">' + L.exercises.map(function (ex) { return exerciseCardHtml(ex); }).join('') + '</div>';

    renderMathIn(el);

    if (el.dataset.bound === '1') return;
    el.dataset.bound = '1';

    el.addEventListener('input', function (e) {
      var field = e.target.closest('[data-role]');
      if (!field) return;
      var card = field.closest('[data-ex]');
      if (!card) return;
      var id = card.getAttribute('data-ex');
      var draft = getDraft(id);
      if (field.getAttribute('data-role') === 'steps') draft.steps = field.value;
      else draft.answer = field.value;
    });

    el.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-act]');
      if (!btn) return;
      var card = btn.closest('[data-ex]');
      if (!card) return;
      var id = card.getAttribute('data-ex');
      var act = btn.getAttribute('data-act');
      if (act === 'hint') {
        var hint = $('#hint-' + id);
        var open = hint.hidden;
        hint.hidden = !open;
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        btn.textContent = open ? 'إخفاء التلميح' : 'تلميح';
      } else if (act === 'analyze') {
        analyzeExercise(id, btn);
      }
    });
  }

  function exerciseCardHtml(ex) {
    var draft = getDraft(ex.id);
    return '<article class="exercise-card" data-ex="' + esc(ex.id) + '">' +
      '<div class="exercise-head"><span class="pill">' + esc(ex.label || ('تمرين ' + ex.num)) + '</span>' +
        '<span class="pill pill-mint">' + esc(kindLabel(ex.kind)) + '</span></div>' +
      '<div class="math-block">' + mathSpan(ex.promptTex, ex.prompt) + '</div>' +
      '<div class="field-row">' +
        '<label class="field-label" for="steps-' + esc(ex.id) + '">خطوات حلك <span class="field-help" style="display:inline;font-weight:400">(كل خطوة في سطر)</span></label>' +
        '<textarea id="steps-' + esc(ex.id) + '" class="text-input" data-role="steps" rows="4" placeholder="مثال: حددت الجزء الحقيقي...&#10;جمعت...">' + esc(draft.steps) + '</textarea>' +
      '</div>' +
      '<div class="field-row">' +
        '<label class="field-label" for="ans-' + esc(ex.id) + '">الإجابة النهائية</label>' +
        '<input id="ans-' + esc(ex.id) + '" class="text-input" data-role="answer" dir="auto" value="' + esc(draft.answer) + '" placeholder="اكتب الإجابة هنا">' +
      '</div>' +
      '<div class="ex-actions">' +
        '<button class="btn btn-ghost btn-sm" type="button" data-act="hint" aria-expanded="false" aria-controls="hint-' + esc(ex.id) + '">تلميح</button>' +
        '<button class="btn btn-primary btn-sm" type="button" data-act="analyze">حلّل تفكيري</button>' +
      '</div>' +
      '<div class="hint-box" id="hint-' + esc(ex.id) + '" hidden>' + esc(ex.hint) + '</div>' +
    '</article>';
  }

  function kindLabel(kind) {
    var map = {
      add: 'جمع', sub: 'طرح', mul: 'ضرب', power: 'قوى i', equation: 'معادلة', synth: 'قسمة تركيبية'
    };
    return map[kind] || 'تمرين';
  }

  // منع أي تسريب للإجابة النهائية داخل نص التحليل
  function guardAgainstLeak(result, ex) {
    if (!result || result.mode !== 'ai') return result;
    var answers = (ex.accepts || []).map(function (a) { return MathKit.normalizeAnswer(a); })
      .filter(function (a) { return a && a.length >= 2 && a !== 'i'; });
    function leaks(text) {
      var t = MathKit.normalizeAnswer(text);
      return answers.some(function (a) { return t.indexOf(a) !== -1; });
    }
    if (result.question && leaks(result.question)) result.question = ex.hint;
    if (result.step && leaks(result.step)) result.step = 'راجع هذه الخطوة بعناية: هل طبّقت القاعدة المناسبة؟';
    return result;
  }

  async function analyzeExercise(id, btn) {
    var found = findExercise(id);
    if (!found) return;
    var ex = found.exercise;
    var L = found.lesson;
    var card = $('[data-ex="' + id + '"]', $('#tab-solve'));
    if (!card) return;
    var steps = $('[data-role="steps"]', card).value.trim();
    var answer = $('[data-role="answer"]', card).value.trim();
    getDraft(id).steps = steps;
    getDraft(id).answer = answer;

    if (!steps && !answer) {
      toast('اكتب خطواتك أو إجابتك أولاً، ثم اطلب التحليل.');
      $('[data-role="steps"]', card).focus();
      return;
    }

    markAttempted(id);
    setButtonLoading(btn, true, 'جارٍ التحليل…');
    var result = null;

    if (AI.hasKey()) {
      try {
        result = await AI.analyze({
          lessonTitle: L.cardTitle,
          exercisePrompt: ex.prompt,
          steps: steps,
          finalAnswer: answer
        });
        result = guardAgainstLeak(result, ex);
      } catch (err) {
        toast(err && err.message ? err.message : 'تعذّر التحليل. سنستخدم الوضع الاحتياطي.', 'bad');
      }
    }

    if (!result) {
      var ok = MathKit.answerMatches(answer, ex.accepts);
      result = {
        mode: 'fallback',
        verdict: ok,
        hint: ok ? 'إجابتك النهائية مطابقة للحل المخزن. راجع خطواتك لتتأكد من التسلسل.' : 'إجابتك النهائية لا تطابق الحل المخزن. أعد حساب الجزء الذي تشك فيه ثم قارن مرة أخرى.',
        question: ex.hint
      };
      if (ok) markCompleted(id);
    } else if (result.score >= 7) {
      markCompleted(id);
    }

    state.analyses[id] = result;
    setButtonLoading(btn, false);
    switchLessonTab('analyze');
    renderAnalyze(L, id);
  }

  /* ---------- تبويب حلّل تفكيري ---------- */
  function renderAnalyze(L, selectedId) {
    var el = $('#tab-analyze');
    if (!L) return;
    var ids = L.exercises.map(function (ex) { return ex.id; });
    var chosen = selectedId || state.lastAnalyzed || ids[0];
    if (ids.indexOf(chosen) === -1) chosen = ids[0];
    state.lastAnalyzed = chosen;

    var chips = L.exercises.map(function (ex) {
      var res = state.analyses[ex.id];
      var dot = '';
      if (res) {
        var good = res.mode === 'fallback' ? res.verdict : res.score >= 7;
        dot = '<span class="dot ' + (good ? 'ok' : 'warn') + '"></span>';
      }
      return '<button class="chip' + (ex.id === chosen ? ' is-active' : '') + '" type="button" data-analyze-id="' + esc(ex.id) + '">' +
        dot + 'تمرين ' + esc(ex.num) + '</button>';
    }).join('');

    var resultHtml = '';
    var res = state.analyses[chosen];
    if (!res) {
      var ex = L.exercises.filter(function (x) { return x.id === chosen; })[0];
      resultHtml = '<div class="result-card"><div class="empty-state">' +
        '<span class="empty-icon" aria-hidden="true">✎</span>' +
        '<p>لم تحلل التمرين ' + esc(ex.num) + ' بعد.</p>' +
        '<p class="field-help">اكتب خطواتك في تبويب «حلّ بنفسك» ثم اضغط «حلّل تفكيري».</p>' +
        '<div class="result-actions" style="justify-content:center">' +
          '<button class="btn btn-primary btn-sm" type="button" data-goto-solve="' + esc(chosen) + '">اذهب إلى حلّ بنفسك</button>' +
        '</div></div></div>';
    } else if (res.mode === 'fallback') {
      resultHtml = '<div class="result-card" aria-live="polite">' +
        '<div class="result-head"><div><h2>تحليل محلي لإجابتك</h2>' +
          '<p class="field-help">الوضع الاحتياطي — بدون درجة تخمينية</p></div></div>' +
        '<div class="fallback-note">لا يوجد مفتاح Gemini أو تعذّر الاتصال، لذلك نقارن إجابتك النهائية بالحل المخزن فقط. أضف المفتاح من الإعدادات لتحليل الخطوات.</div>' +
        '<div class="result-section ' + (res.verdict ? 'result-ok' : 'result-warn') + '">' +
          '<h3>' + (res.verdict ? '✅ إجابتك النهائية صحيحة' : '⚠️ إجابتك النهائية غير مطابقة') + '</h3>' +
          '<p>' + esc(res.hint) + '</p>' +
        '</div>' +
        '<div class="result-section result-question"><h3>💡 سؤال موجّه</h3><p>' + esc(res.question) + '</p></div>' +
        '<div class="result-actions"><button class="btn btn-ghost btn-sm" type="button" data-retry="' + esc(chosen) + '">حاول مرة أخرى</button></div>' +
      '</div>';
    } else {
      var correctList = res.correct && res.correct.length
        ? '<ul>' + res.correct.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul>'
        : '<p>لم تُحدد خطوات صحيحة صريحة. ابدأ بخطوة واحدة واضحة.</p>';
      resultHtml = '<div class="result-card" aria-live="polite">' +
        '<div class="result-head">' +
          '<div><h2>تحليل خطواتك</h2><p class="field-help">تمرين ' + esc(numOf(L, chosen)) + ' · تحليل بالذكاء الاصطناعي</p></div>' +
          '<div><div class="score-ring" style="--score:' + esc(res.score) + '" role="img" aria-label="تقييم جودة الخطوات ' + esc(res.score) + ' من 10"><span>' + esc(res.score) + '</span></div>' +
          '<p class="score-caption">من 10</p></div>' +
        '</div>' +
        '<div class="result-section result-ok"><h3>✅ خطوات صحيحة</h3>' + correctList + '</div>' +
        '<div class="result-section result-warn"><h3>⚠️ أول خطوة خاطئة <span class="type-tag">' + esc(res.type) + '</span></h3>' +
          '<p>' + esc(res.step) + '</p></div>' +
        '<div class="result-section result-question"><h3>💡 سؤال موجّه</h3><p>' + esc(res.question) + '</p></div>' +
        '<div class="result-actions"><button class="btn btn-ghost btn-sm" type="button" data-retry="' + esc(chosen) + '">حاول مرة أخرى</button></div>' +
      '</div>';
    }

    el.innerHTML = '<div class="analysis-layout">' +
      '<div class="panel"><h2>اختر تمريناً</h2><div class="chip-row">' + chips + '</div>' +
      '<p class="field-help" style="margin-top:8px">النقطة الخضراء تعني أن التحليل وجد الخطوات جيدة، والصفراء تحتاج مراجعة.</p></div>' +
      resultHtml +
    '</div>';

    if (el.dataset.bound !== '1') {
      el.dataset.bound = '1';
      el.addEventListener('click', function (e) {
        var chip = e.target.closest('[data-analyze-id]');
        if (chip && state.lessonId) {
          renderAnalyze(CONTENT.lessons[state.lessonId], chip.getAttribute('data-analyze-id'));
          return;
        }
        var goto = e.target.closest('[data-goto-solve]');
        if (goto) {
          switchLessonTab('solve');
          var id = goto.getAttribute('data-goto-solve');
          var ta = $('#steps-' + id);
          if (ta) ta.focus();
          return;
        }
        var retry = e.target.closest('[data-retry]');
        if (retry) {
          var rid = retry.getAttribute('data-retry');
          switchLessonTab('solve');
          var input = $('#ans-' + rid);
          if (input) { input.focus(); input.select(); }
        }
      });
    }
  }

  function numOf(L, id) {
    var ex = L.exercises.filter(function (x) { return x.id === id; })[0];
    return ex ? ex.num : '';
  }

  /* ---------- تبويب الحاسبة ---------- */
  var DESK_KEYS = ['AC', 'DEL', '(', ')', 'Ans', '7', '8', '9', '÷', '√', '4', '5', '6', '×', '^', '1', '2', '3', '−', 'i', '0', '.', '+', '='];
  var DESK_LABELS = { AC: 'مسح الشاشة', DEL: 'حذف آخر رمز', Ans: 'الناتج السابق', '^': 'رفع إلى أس', '√': 'جذر تربيعي', '=': 'يساوي' };
  var deskStates = {};

  function deskState(L) {
    if (!deskStates[L.id]) {
      deskStates[L.id] = { keys: [], ans: [0, 0], mode: 'COMP', menu: false, message: '', done: false };
    }
    return deskStates[L.id];
  }

  var DeskMath = (function () {
    function product(a, b) { return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]; }
    function quotient(a, b) {
      var n = b[0] * b[0] + b[1] * b[1];
      if (!n) throw new Error('القسمة على صفر غير ممكنة.');
      return [(a[0] * b[0] + a[1] * b[1]) / n, (a[1] * b[0] - a[0] * b[1]) / n];
    }
    function solve(source, ans) {
      ans = ans || [0, 0];
      var s = source.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
      var tokens = s.match(/Ans|\d*\.\d+|\d+\.?\d*|[i√()+*/^-]/g) || [];
      if (tokens.join('') !== s || tokens.length > 150) throw new Error('راجع العبارة أو اختصرها.');
      var p = 0;
      function atom() {
        var t = tokens[p++];
        if (t === 'Ans') return ans;
        if (t === 'i') return [0, 1];
        if (t === '(') {
          var v = sum();
          if (tokens[p++] !== ')') throw new Error('أغلق القوس بزر ).');
          return v;
        }
        if (t === '√') {
          var pair = atom();
          if (pair[1]) throw new Error('أدخل عددًا حقيقيًا تحت الجذر.');
          return pair[0] < 0 ? [0, Math.sqrt(-pair[0])] : [Math.sqrt(pair[0]), 0];
        }
        if (t && /^\d|^\./.test(t)) return [Number(t), 0];
        throw new Error('أكمل العدد أو العملية ثم اضغط =.');
      }
      function signed() {
        if (tokens[p] === '-') { p++; return signed().map(function (x) { return -x; }); }
        var v = atom();
        if (tokens[p] === '^') {
          p++;
          var power = signed();
          var n = power[0];
          if (power[1] || !Number.isInteger(n) || Math.abs(n) > 1000) throw new Error('اختر أسًا صحيحًا بين −1000 و1000.');
          var value = [1, 0];
          for (var i = 0; i < Math.abs(n); i++) value = product(value, v);
          v = n < 0 ? quotient([1, 0], value) : value;
        }
        return v;
      }
      function term() {
        var v = signed();
        while (p < tokens.length) {
          var t = tokens[p];
          if (t === '*' || t === '/') p++;
          else if (['i', '(', 'Ans', '√'].indexOf(t) === -1) break;
          v = t === '/' ? quotient(v, signed()) : product(v, signed());
        }
        return v;
      }
      function sum() {
        var v = term();
        while (['+', '-'].indexOf(tokens[p]) !== -1) {
          var sign = tokens[p++] === '+' ? 1 : -1;
          var w = term();
          v = [v[0] + sign * w[0], v[1] + sign * w[1]];
        }
        return v;
      }
      var out = sum();
      if (p !== tokens.length || !out.every(Number.isFinite)) throw new Error('راجع ترتيب الرموز وحجم الأعداد.');
      return out;
    }
    function display(pair) {
      var f = function (n) { return String(Number(n.toPrecision(12))); };
      var imag = Math.abs(pair[1]) === 1 ? 'i' : f(Math.abs(pair[1])) + 'i';
      return !pair[1] ? f(pair[0]) : (pair[0] ? f(pair[0]) + (pair[1] < 0 ? ' − ' : ' + ') : pair[1] < 0 ? '−' : '') + imag;
    }
    return { solve: solve, display: display };
  })();

  function deskHtml(L) {
    return '<div class="desk" role="group" aria-label="محاكي الحاسبة العلمية">' +
      '<div class="lcd" dir="ltr" aria-live="polite">' +
        '<strong class="desk-mode">COMP</strong>' +
        '<div class="desk-entry">0</div>' +
        '<output></output>' +
      '</div>' +
      '<div class="desk-modes">' +
        '<button type="button" data-k="MODE" aria-expanded="false">MODE</button>' +
        '<span class="desk-menu" hidden><button type="button" data-k="COMP">1 · COMP</button>' +
          '<button type="button" data-k="CMPLX">2 · CMPLX</button></span>' +
      '</div>' +
      '<div class="pad" dir="ltr">' + DESK_KEYS.map(function (k) {
        return '<button type="button" data-k="' + k + '" aria-label="' + (DESK_LABELS[k] || k) + '">' + k + '</button>';
      }).join('') + '</div>' +
    '</div>';
  }

  function drawDesk(root, state) {
    var desk = $('.desk', root);
    if (!desk) return;
    $('.desk-mode', desk).textContent = state.mode;
    $('.desk-modes .desk-menu', desk).hidden = !state.menu;
    $('[data-k="MODE"]', desk).setAttribute('aria-expanded', state.menu ? 'true' : 'false');
    $('.desk-entry', desk).textContent = state.keys.join('') || '0';
    $('output', desk).textContent = state.menu
      ? 'اختر 1 للحساب العادي أو 2 للأعداد المركبة.'
      : state.message;
  }

  function bindDesk(L) {
    var root = $('#tab-calc');
    drawDesk(root, deskState(L));
    if (root.dataset.deskBound === '1') return;
    root.dataset.deskBound = '1';
    root.addEventListener('click', function (e) {
      var btn = e.target.closest('.desk [data-k]');
      if (!btn || !state.lessonId) return;
      var lesson = CONTENT.lessons[state.lessonId];
      if (!lesson) return;
      var dstate = deskState(lesson);
      var k = btn.getAttribute('data-k');
      if (k === 'MODE') {
        dstate.menu = !dstate.menu;
      } else if (dstate.menu) {
        if (['COMP', 'CMPLX', '1', '2'].indexOf(k) !== -1) {
          var next = (k === 'CMPLX' || k === '2') ? 'CMPLX' : 'COMP';
          if (next !== dstate.mode) {
            dstate.keys = [];
            dstate.done = false;
            dstate.ans = [0, 0];
          }
          dstate.mode = next;
          dstate.menu = false;
          dstate.message = '';
        } else if (k === 'AC') {
          dstate.menu = false;
        }
      } else if (k === 'i' && dstate.mode === 'COMP') {
        dstate.message = 'اضغط MODE ثم اختر CMPLX لإدخال i.';
      } else if (k === 'AC') {
        dstate.keys = []; dstate.done = false; dstate.message = '';
      } else if (k === 'DEL') {
        dstate.keys.pop(); dstate.done = false; dstate.message = '';
      } else if (k === '=') {
        if (dstate.done) return;
        try {
          var value = DeskMath.solve(dstate.keys.join(''), dstate.ans);
          if (value[1] !== 0 && dstate.mode === 'COMP') throw new Error('للناتج التخيلي اضغط MODE ثم اختر CMPLX.');
          dstate.ans = value;
          dstate.message = DeskMath.display(dstate.ans);
          dstate.done = true;
        } catch (err) {
          dstate.message = err.message;
          dstate.done = false;
        }
      } else {
        if (dstate.done) dstate.keys = ['+', '−', '×', '÷', '^'].indexOf(k) !== -1 ? ['Ans'] : [];
        if (dstate.keys.length < 150) dstate.keys.push(k);
        if (k === '√' && dstate.keys.length < 150) dstate.keys.push('(');
        dstate.done = false;
        dstate.message = '';
      }
      drawDesk(root, dstate);
    });
  }

  function renderCalc(L) {
    var el = $('#tab-calc');
    var copy = L.id === 'c1'
      ? '<p>اضغط الأزرار بالترتيب من اليسار إلى اليمين، ثم اضغط زر المساواة.</p>' +
        '<p><bdi>MODE</bdi> يفتح قائمة الأوضاع. اختر <bdi>CMPLX</bdi>، وهو وضع الأعداد المركبة. عندما يظهر اسمه أعلى الشاشة، جرّب تمرين 2A: اكتب 3 ثم زر i، واضرب في 4 ثم i مرة ثانية.</p>' +
        '<p class="desk-hint" dir="ltr">3i × 4i = −12</p>'
      : '<p>استخدم الوضع العادي <bdi>COMP</bdi> لهذا الدرس. جرّب تمرين 2A: ابدأ بالمعامل الأول واحسب السطر الأول، وفي السطر الثاني اضغط Ans لاستعمال نتيجة السطر السابق.</p>' +
        '<p class="desk-hint" dir="ltr">1 × 3 + 7 = 10<br>Ans × 3 − 30 = 0</p>';
    var extra = L.id === 'c1'
      ? '<div class="calc-grid">' +
          '<section class="calc-card"><h3>العمليات على الأعداد المركبة</h3>' +
            '<p class="calc-sub">أدخل a + bi و c + di ثم اختر العملية.</p>' +
            '<div class="calc-form"><div class="calc-row">' +
              '<div><label for="calc-a">حقيقي 1 (a)</label><input id="calc-a" class="text-input" inputmode="decimal" placeholder="5"></div>' +
              '<div><label for="calc-b">تخيلي 1 (b)</label><input id="calc-b" class="text-input" inputmode="decimal" placeholder="-7"></div></div>' +
              '<div class="calc-row">' +
              '<div><label for="calc-c">حقيقي 2 (c)</label><input id="calc-c" class="text-input" inputmode="decimal" placeholder="2"></div>' +
              '<div><label for="calc-d">تخيلي 2 (d)</label><input id="calc-d" class="text-input" inputmode="decimal" placeholder="4"></div></div>' +
              '<div><label class="field-label" for="calc-op">العملية</label><select id="calc-op" class="text-input">' +
                '<option value="add">جمع</option><option value="sub">طرح</option><option value="mul">ضرب</option><option value="div">قسمة</option></select></div>' +
              '<button class="btn btn-primary" type="button" id="calc-run">احسب</button></div>' +
            '<div class="calc-output" id="calc-out" hidden></div></section>' +
          '<section class="calc-card"><h3>قوى i</h3>' +
            '<p class="calc-sub">أدخل الأس n لتبسيط iⁿ بقاعدة الباقي على 4.</p>' +
            '<div class="calc-form"><div><label class="field-label" for="calc-pow">الأس n</label>' +
              '<input id="calc-pow" class="text-input" inputmode="numeric" placeholder="31"></div>' +
              '<button class="btn btn-primary" type="button" id="calc-pow-run">بسّط iⁿ</button></div>' +
            '<div class="calc-output" id="calc-pow-out" hidden></div></section>' +
          '<section class="calc-card"><h3>تبسيط الجذر السالب</h3>' +
            '<p class="calc-sub">أدخل العدد الموجب تحت الجذر، مثل 27 لتبسيط √−27.</p>' +
            '<div class="calc-form"><div><label class="field-label" for="calc-neg">العدد تحت الجذر</label>' +
              '<input id="calc-neg" class="text-input" inputmode="numeric" placeholder="27"></div>' +
              '<button class="btn btn-primary" type="button" id="calc-neg-run">بسّط √−n</button></div>' +
            '<div class="calc-output" id="calc-neg-out" hidden></div></section>' +
        '</div>'
      : '<div class="calc-grid single"><section class="calc-card"><h3>القسمة التركيبية بجدول</h3>' +
          '<p class="calc-sub">المعاملات تنازلياً، وضع 0 لكل حد غائب. وللمقسوم عليه x + 3 استخدم r = −3.</p>' +
          '<div class="calc-form"><div><label class="field-label" for="calc-coeffs">معاملات المقسوم (مفصولة بفاصلة)</label>' +
            '<input id="calc-coeffs" class="text-input" dir="ltr" placeholder="2, -13, 26, -24"></div>' +
            '<div><label class="field-label" for="calc-r">r</label>' +
            '<input id="calc-r" class="text-input" inputmode="decimal" placeholder="4"></div>' +
            '<button class="btn btn-primary" type="button" id="calc-synth-run">اعرض جدول القسمة</button></div>' +
          '<div class="calc-output" id="calc-synth-out" hidden></div></section></div>';

    el.innerHTML =
      '<section class="desk-hero panel">' +
        '<div class="desk-copy"><span class="pill pill-mint">محاكي الحاسبة</span>' +
          '<h2>حاسبة علمية بوضعين</h2>' + copy +
          '<p class="field-help">زر DEL يحذف آخر رمز. زر AC يمسح الشاشة. زر Ans يسترجع آخر نتيجة.</p>' +
        '</div>' + deskHtml(L) +
      '</section>' +
      '<section class="calc-more"><div class="section-head"><h2>أدوات إضافية</h2>' +
        '<p>آلات مخصصة تختصر العمليات المتكررة في هذا الدرس.</p></div>' + extra + '</section>';

    bindDesk(L);
    if (L.id === 'c1') bindCalcC1(); else bindCalcC2();
  }

  function showCalcError(out, msg) {
    out.hidden = false;
    out.innerHTML = '<span class="error-text">' + esc(msg) + '</span>';
  }

  function bindCalcC1() {
    $('#calc-run').addEventListener('click', function () {
      var out = $('#calc-out');
      var a = MathKit.parseNumber($('#calc-a').value);
      var b = MathKit.parseNumber($('#calc-b').value);
      var c = MathKit.parseNumber($('#calc-c').value);
      var d = MathKit.parseNumber($('#calc-d').value);
      if ([a, b, c, d].some(function (v) { return !isFinite(v); })) {
        showCalcError(out, 'أدخل أعداداً فقط في الحقول الأربعة (تُقبل الأرقام العربية والإشارة −).');
        return;
      }
      var res = MathKit.complex(a, b, c, d, $('#calc-op').value);
      if (res.error) { showCalcError(out, res.error); return; }
      out.hidden = false;
      out.innerHTML = '<div class="calc-final">' + esc(res.answer) + '</div>' +
        '<ol class="calc-steps">' + res.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>';
    });

    $('#calc-pow-run').addEventListener('click', function () {
      var out = $('#calc-pow-out');
      var n = MathKit.parseNumber($('#calc-pow').value);
      if (!isFinite(n) || Math.floor(n) !== n) {
        showCalcError(out, 'أدخل أساً صحيحاً غير سالب، مثل 31.');
        return;
      }
      var res = MathKit.power_i(n);
      if (res.error) { showCalcError(out, res.error); return; }
      out.hidden = false;
      out.innerHTML = '<div class="calc-final">i^' + esc(n) + ' = ' + esc(res.answer) + '</div>' +
        '<ol class="calc-steps">' + res.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>';
    });

    $('#calc-neg-run').addEventListener('click', function () {
      var out = $('#calc-neg-out');
      var n = MathKit.parseNumber($('#calc-neg').value);
      if (!isFinite(n) || n <= 0) {
        showCalcError(out, 'أدخل عدداً موجباً أكبر من صفر تحت الجذر.');
        return;
      }
      var res = MathKit.negSqrt(n);
      if (res.error) { showCalcError(out, res.error); return; }
      out.hidden = false;
      out.innerHTML = '<div class="calc-final">√−' + esc(MathKit.fmt(n)) + ' = ' + esc(res.answer) + '</div>' +
        '<ol class="calc-steps">' + res.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>';
    });
  }

  function bindCalcC2() {
    $('#calc-synth-run').addEventListener('click', function () {
      var out = $('#calc-synth-out');
      var raw = $('#calc-coeffs').value.trim();
      var coeffs = MathKit.parseList(raw);
      var r = MathKit.parseNumber($('#calc-r').value);
      if (!raw) { showCalcError(out, 'أدخل معاملات المقسوم مفصولة بفاصلة.'); return; }
      if (!coeffs.length || coeffs.some(function (v) { return !isFinite(v); })) {
        showCalcError(out, 'المعاملات يجب أن تكون أعداداً فقط، مفصولة بفاصلة عادية أو عربية.');
        return;
      }
      if (!isFinite(r)) { showCalcError(out, 'أدخل قيمة r كعدد صحيح أو عشري.'); return; }
      var res = MathKit.synth(coeffs, r);
      if (res.error) { showCalcError(out, res.error); return; }
      out.hidden = false;
      out.innerHTML = synthTableHtml(res, r) +
        '<p style="margin-top:14px"><strong>الخارج:</strong> <span dir="ltr">' + esc(res.quotientText) + '</span></p>' +
        '<p><strong>الباقي:</strong> <span dir="ltr">' + esc(MathKit.fmt(res.remainder)) + '</span></p>' +
        '<p style="margin-top:8px"><strong>بالـ LaTeX:</strong> <span class="math" dir="ltr" data-tex="' + esc(res.quotientTex) + '">' + esc(res.quotientText) + '</span></p>' +
        '<ol class="calc-steps" style="margin-top:10px">' + res.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>';
      renderMathIn(out);
    });
  }

  /* ---------- صفحة التدريب ---------- */
  function openPractice() {
    state.practiceTab = 'mixed';
    renderPractice();
    showScreen('practice');
  }

  function renderPractice() {
    renderMixed();
    renderErrorSection();
    renderFlashcards();
    renderSolutions();
    switchPracticeTab(state.practiceTab || 'mixed');
  }

  function switchPracticeTab(tab) {
    state.practiceTab = tab;
    $$('#practice-tabs .tab').forEach(function (btn) {
      var active = btn.getAttribute('data-practice-tab') === tab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      btn.tabIndex = active ? 0 : -1;
    });
    ['mixed', 'error', 'cards', 'solutions'].forEach(function (key) {
      var panel = $('#ptab-' + key);
      var active = key === tab;
      panel.hidden = !active;
      panel.classList.toggle('is-active', active);
    });
  }

  function practiceCardHtml(ex, prefix) {
    return '<article class="practice-card" data-practice-ex="' + esc(ex.id) + '">' +
      '<div class="exercise-head"><span class="pill">' + esc(prefix === 'gen' ? 'مولّد' : 'تمرين') + '</span>' +
        '<span class="pill pill-mint">' + esc(kindLabel(ex.kind)) + '</span></div>' +
      '<div class="math-block">' + mathSpan(ex.promptTex, ex.prompt) + '</div>' +
      '<div class="field-row">' +
        '<label class="field-label" for="mix-' + esc(ex.id) + '">الإجابة النهائية</label>' +
        '<input id="mix-' + esc(ex.id) + '" class="text-input" data-mix-answer="' + esc(ex.id) + '" placeholder="اكتب إجابتك">' +
      '</div>' +
      '<div class="ex-actions">' +
        '<button class="btn btn-ghost btn-sm" type="button" data-mix-hint="' + esc(ex.id) + '" aria-expanded="false">تلميح</button>' +
        '<button class="btn btn-primary btn-sm" type="button" data-mix-check="' + esc(ex.id) + '">تحقق</button>' +
      '</div>' +
      '<div class="hint-box" data-mix-hintbox="' + esc(ex.id) + '" hidden>' + esc(ex.hint) + '</div>' +
      '<p class="practice-feedback" data-mix-feedback="' + esc(ex.id) + '" aria-live="polite"></p>' +
    '</article>';
  }

  function renderMixed() {
    var el = $('#ptab-mixed');
    var ids = CONTENT.practice.mixedIds;
    var cards = ids.map(function (id) {
      var f = findExercise(id);
      return f ? practiceCardHtml(f.exercise, 'mixed') : '';
    }).join('');

    el.innerHTML = '<div class="practice-intro">' +
      '<div><h2>تدريب مختلط</h2><p>تمارين من الدرسين بالتبادل. اكتب الإجابة النهائية ثم تحقق.</p></div>' +
      '<span class="pill pill-mint">6 تمارين</span>' +
      '</div>' +
      '<div class="mixed-grid">' + cards + '</div>' +
      '<div class="gen-section">' +
        '<div class="gen-head"><h3>ولّد تمريناً جديداً</h3>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-gen="c1">ولّد تمريناً · 3-1</button>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-gen="c2">ولّد تمريناً · 3-4</button>' +
        '</div>' +
        '<p class="field-help">يُولّد الموقع الأرقام ويحسب الجواب بنفسه، ولا يثق بحساب النموذج.</p>' +
        '<div class="gen-slot" id="gen-slot"></div>' +
      '</div>';

    renderMathIn(el);
    if (el.dataset.bound !== '1') {
      el.dataset.bound = '1';
      bindMixed();
    }
  }

  function bindMixed() {
    var el = $('#ptab-mixed');

    el.addEventListener('click', function (e) {
      var check = e.target.closest('[data-mix-check]');
      if (check) {
        var id = check.getAttribute('data-mix-check');
        var input = $('[data-mix-answer="' + id + '"]', el);
        var fb = $('[data-mix-feedback="' + id + '"]', el);
        var f = findExercise(id);
        if (!f) return;
        var val = input.value.trim();
        if (!val) { fb.className = 'practice-feedback bad'; fb.textContent = 'اكتب إجابتك أولاً.'; return; }
        markAttempted(id);
        if (MathKit.answerMatches(val, f.exercise.accepts)) {
          fb.className = 'practice-feedback ok';
          fb.textContent = 'إجابة صحيحة. جرّب كتابة الخطوات في تبويب «حلّ بنفسك» لتحليل أعمق.';
          markCompleted(id);
        } else {
          fb.className = 'practice-feedback bad';
          fb.textContent = 'ليست مطابقة بعد. افتح التلميح وراجع خطوة البداية.';
        }
        return;
      }

      var hintBtn = e.target.closest('[data-mix-hint]');
      if (hintBtn) {
        var hid = hintBtn.getAttribute('data-mix-hint');
        var box = $('[data-mix-hintbox="' + hid + '"]', el);
        box.hidden = !box.hidden;
        hintBtn.setAttribute('aria-expanded', box.hidden ? 'false' : 'true');
        hintBtn.textContent = box.hidden ? 'تلميح' : 'إخفاء التلميح';
        return;
      }

      var gen = e.target.closest('[data-gen]');
      if (gen) {
        generateExercise(gen.getAttribute('data-gen'), gen);
        return;
      }

      var genCheck = e.target.closest('[data-check-gen]');
      if (genCheck) {
        var gid = genCheck.getAttribute('data-check-gen');
        var ginput = $('[data-gen-answer="' + gid + '"]', el);
        var gfb = $('[data-gen-feedback="' + gid + '"]', el);
        var entry = genAnswers[gid];
        if (!entry) return;
        var gval = ginput.value.trim();
        if (!gval) { gfb.className = 'practice-feedback bad'; gfb.textContent = 'اكتب إجابتك أولاً.'; return; }
        if (MathKit.answerMatches(gval, entry.accepts)) {
          gfb.className = 'practice-feedback ok';
          gfb.textContent = 'إجابة صحيحة. الآن اشرح الخطوات كتابةً.';
        } else {
          gfb.className = 'practice-feedback bad';
          gfb.textContent = 'غير مطابقة. راجع التلميح ثم أعد المحاولة.';
        }
      }
    });
  }

  function randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function signatureOf(texLike) {
    return MathKit.normalizeAnswer(texLike);
  }

  function collectBookSignatures() {
    usedSignatures.clear();
    Object.keys(CONTENT.lessons).forEach(function (key) {
      CONTENT.lessons[key].exercises.forEach(function (ex) {
        usedSignatures.add(signatureOf(ex.promptTex));
      });
    });
  }

  function makeGeneratedExercise(lessonId, nums) {
    if (lessonId === 'c1') {
      var a = nums[0], b = nums[1], c = nums[2], d = nums[3];
      if ([a, b, c, d].some(function (n) { return n === 0; })) return null;
      var res = MathKit.complex(a, b, c, d, 'mul');
      if (res.error) return null;
      var p1 = MathKit.formatComplex(a, b);
      var p2 = MathKit.formatComplex(c, d);
      var tex1 = String(a) + (b < 0 ? '-' : '+') + Math.abs(b) + 'i';
      var tex2 = String(c) + (d < 0 ? '-' : '+') + Math.abs(d) + 'i';
      return {
        id: 'gen-' + lessonId + '-' + (++genCounter),
        kind: 'mul',
        prompt: '(' + p1 + ') × (' + p2 + ')',
        promptTex: '(' + tex1 + ')\\cdot(' + tex2 + ')',
        answer: res.answer,
        accepts: [res.answer, res.answer.replace(/−/g, '-')],
        hint: 'وزّع الحدود ثم استبدل i² بـ −1 قبل أن تجمع.',
        solutionHint: 'الناتج الصحيح: ' + res.answer + '.',
        generated: true
      };
    }

    var coeffs = [nums[0], nums[1], nums[2], nums[3]];
    var r = nums[4];
    if (coeffs[0] === 0 || !isFinite(r)) return null;
    var sres = MathKit.synth(coeffs, r);
    if (sres.error) return null;
    var remTxt = MathKit.fmt(sres.remainder);
    var divisor = r >= 0 ? '(x-' + r + ')' : '(x+' + Math.abs(r) + ')';
    return {
      id: 'gen-' + lessonId + '-' + (++genCounter),
      kind: 'synth',
      prompt: '(' + MathKit.polyText(coeffs) + ') ÷ ' + (r >= 0 ? '(x − ' + r + ')' : '(x + ' + Math.abs(r) + ')'),
      promptTex: '(' + MathKit.polyTex(coeffs) + ')\\div' + divisor,
      answer: sres.quotientText + (sres.remainder === 0 ? '' : '، الباقي ' + MathKit.fmt(sres.remainder)),
      accepts: [
        sres.quotientText,
        sres.quotientText + '، الباقي ' + remTxt,
        sres.quotientText + ' الباقي ' + remTxt,
        sres.quotientText + ', الباقي ' + remTxt
      ],
      hint: 'r = ' + MathKit.fmt(r) + '. أنزل أول معامل، ثم اضرب واجمع.',
      solutionHint: 'الخارج: ' + sres.quotientText + '، والباقي: ' + MathKit.fmt(sres.remainder) + '.',
      generated: true
    };
  }

  async function generateExercise(lessonId, btn) {
    var L = CONTENT.lessons[lessonId];
    var slot = $('#gen-slot');
    var isSynth = lessonId === 'c2';
    var numbers = null;
    var ex = null;
    var attempts = 0;

    setButtonLoading(btn, true, 'جارٍ التوليد…');

    if (AI.hasKey()) {
      try {
        numbers = await AI.generateNumbers({
          lessonTitle: L.cardTitle,
          kind: isSynth ? 'synth' : 'complex',
          kindLabel: isSynth ? 'قسمة تركيبية على x − r' : 'ضرب عددين مركبين',
          count: isSynth ? 5 : 4
        });
        ex = makeGeneratedExercise(lessonId, numbers);
      } catch (err) {
        toast(err && err.message ? err.message : 'تعذّر التوليد؛ سنستخدم مولّداً محلياً.', 'bad');
      }
    }

    while (!ex && attempts < 40) {
      attempts++;
      if (isSynth) {
        numbers = [randomInt(1, 6) * (Math.random() < 0.5 ? -1 : 1), randomInt(-9, 9), randomInt(-9, 9), randomInt(-9, 9), randomInt(1, 6) * (Math.random() < 0.5 ? -1 : 1)];
      } else {
        numbers = [randomInt(-6, 6), randomInt(-6, 6), randomInt(-6, 6), randomInt(-6, 6)];
      }
      var candidate = makeGeneratedExercise(lessonId, numbers);
      if (candidate && !usedSignatures.has(signatureOf(candidate.promptTex))) ex = candidate;
    }

    setButtonLoading(btn, false);

    if (!ex) {
      toast('تعذّر توليد تمرين جديد. حاول مرة أخرى.');
      return;
    }

    usedSignatures.add(signatureOf(ex.promptTex));
    genAnswers[ex.id] = { accepts: ex.accepts, answer: ex.answer };

    var card = '<article class="practice-card" data-gen-card="' + esc(ex.id) + '">' +
      '<div class="exercise-head"><span class="pill">تمرين مولّد · ' + esc(L.code) + '</span>' +
        '<span class="pill pill-amber">جديد</span></div>' +
      '<div class="math-block">' + mathSpan(ex.promptTex, ex.prompt) + '</div>' +
      '<div class="field-row"><label class="field-label" for="gen-' + esc(ex.id) + '">الإجابة النهائية</label>' +
        '<input id="gen-' + esc(ex.id) + '" class="text-input" data-gen-answer="' + esc(ex.id) + '" placeholder="اكتب إجابتك"></div>' +
      '<div class="ex-actions">' +
        '<button class="btn btn-ghost btn-sm" type="button" data-gen-hint="' + esc(ex.id) + '" aria-expanded="false">تلميح</button>' +
        '<button class="btn btn-primary btn-sm" type="button" data-check-gen="' + esc(ex.id) + '">تحقق</button>' +
      '</div>' +
      '<div class="hint-box" data-gen-hintbox="' + esc(ex.id) + '" hidden>' + esc(ex.hint) + '</div>' +
      '<p class="practice-feedback" data-gen-feedback="' + esc(ex.id) + '" aria-live="polite"></p>' +
    '</article>';

    slot.insertAdjacentHTML('afterbegin', card);
    renderMathIn(slot);
    slot.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    if (!slot.dataset.hintBound) {
      slot.dataset.hintBound = '1';
      slot.addEventListener('click', function (e) {
        var hb = e.target.closest('[data-gen-hint]');
        if (!hb) return;
        var id = hb.getAttribute('data-gen-hint');
        var box = $('[data-gen-hintbox="' + id + '"]', slot);
        box.hidden = !box.hidden;
        hb.setAttribute('aria-expanded', box.hidden ? 'false' : 'true');
        hb.textContent = box.hidden ? 'تلميح' : 'إخفاء التلميح';
      });
    }
  }

  /* ---------- اكتشف الخطأ ---------- */
  function renderErrorSection() {
    var el = $('#ptab-error');
    var cases = [CONTENT.lessons.c1.errorCase, CONTENT.lessons.c2.errorCase];
    el.innerHTML = '<div class="practice-intro">' +
      '<div><h2>اكتشف الخطأ</h2><p>حل فيه خطأ. اختر السبب ثم افتح التصحيح.</p></div>' +
      '<span class="pill pill-amber">حالتان</span>' +
      '</div>' +
      cases.map(function (c) {
        return '<article class="error-card" data-error="' + esc(c.id) + '">' +
          '<div class="exercise-head"><span class="pill">' + esc(c.title) + '</span></div>' +
          '<p>' + esc(c.question) + '</p>' +
          '<div class="error-work"><div class="who">حل ' + esc(c.studentName) + ':</div>' +
            '<div class="math" dir="ltr" data-tex="' + esc(c.workTex) + '">' + esc(c.workText) + '</div></div>' +
          '<div class="options" role="group" aria-label="اختر سبب الخطأ">' +
            c.options.map(function (o, i) {
              return '<button class="opt" type="button" data-opt="' + i + '" aria-pressed="false">' +
                '<span class="opt-mark" aria-hidden="true"></span><span>' + esc(o.text) + '</span></button>';
            }).join('') +
          '</div>' +
          '<div class="ex-actions"><button class="btn btn-primary btn-sm" type="button" data-reveal>أظهر التصحيح</button></div>' +
          '<div class="correction" hidden></div>' +
        '</article>';
      }).join('');

    $$('.error-card', el).forEach(function (card) {
      var id = card.getAttribute('data-error');
      card.addEventListener('click', function (e) {
        var opt = e.target.closest('[data-opt]');
        if (opt && !card.dataset.revealed) {
          errorPicks[id] = Number(opt.getAttribute('data-opt'));
          $$('.opt', card).forEach(function (o) { o.classList.remove('is-picked'); o.setAttribute('aria-pressed', 'false'); });
          opt.classList.add('is-picked');
          opt.setAttribute('aria-pressed', 'true');
        }
        var rev = e.target.closest('[data-reveal]');
        if (rev && !card.dataset.revealed) revealError(card, id);
      });
    });
  }

  function revealError(card, id) {
    var found = null;
    [CONTENT.lessons.c1.errorCase, CONTENT.lessons.c2.errorCase].forEach(function (c) {
      if (c.id === id) found = c;
    });
    if (!found) return;
    var pick = errorPicks[id];
    if (pick === undefined) { toast('اختر سبب الخطأ أولاً.'); return; }
    card.dataset.revealed = '1';
    $$('.opt', card).forEach(function (o, i) {
      o.classList.remove('is-picked');
      if (i === found.correct) o.classList.add('is-correct');
      else if (i === pick) o.classList.add('is-wrong');
      o.disabled = true;
    });
    var corr = $('.correction', card);
    corr.hidden = false;
    var ok = pick === found.correct;
    corr.innerHTML = '<h4>' + (ok ? '✅ إجابة صحيحة' : '⚠️ ليست الإجابة الصحيحة') + '</h4>' +
      '<ol class="numbered">' + found.correction.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>';
  }

  /* ---------- بطاقات المراجعة ---------- */
  function renderFlashcards() {
    var el = $('#ptab-cards');
    var cards = CONTENT.lessons.c1.cards.concat(CONTENT.lessons.c2.cards);
    el.innerHTML = '<div class="practice-intro">' +
      '<div><h2>بطاقات مراجعة</h2><p>اقرأ السؤال، توقّع الجواب، ثم اقلب البطاقة.</p></div>' +
      '<span class="pill pill-mint">' + cards.length + ' بطاقة</span>' +
      '</div>' +
      '<div class="flash-grid">' + cards.map(function (c, i) {
        return '<button class="flashcard" type="button" aria-pressed="false" data-flash="' + i + '">' +
          '<div class="flash-inner">' +
            '<div class="flash-face flash-front"><span class="flash-tag">سؤال</span>' +
              '<span class="flash-text">' + esc(c.front) + '</span>' +
              '<span class="flash-hint">اضغط للقلب</span></div>' +
            '<div class="flash-face flash-back"><span class="flash-tag">الجواب</span>' +
              '<span class="flash-text">' + esc(c.back) + '</span>' +
              (c.tex ? '<span class="math" dir="ltr" data-tex="' + esc(c.tex) + '">' + esc(texToPlain(c.tex)) + '</span>' : '') +
            '</div>' +
          '</div></button>';
      }).join('') + '</div>';

    renderMathIn(el);
    $$('.flashcard', el).forEach(function (card) {
      card.addEventListener('click', function () {
        card.classList.toggle('is-flipped');
        card.setAttribute('aria-pressed', card.classList.contains('is-flipped') ? 'true' : 'false');
      });
    });
  }

  /* ---------- حلولي ---------- */
  function renderSolutions() {
    var el = $('#ptab-solutions');
    var sols = CONTENT.practice.solutions;
    el.innerHTML = '<div class="practice-intro">' +
      '<div><h2>حلولي — مهارات التفكير العليا</h2><p>خمس مسائل من الكتاب، محلولة بخطوات كاملة. افتح كل مسألة بعد أن تحاول.</p></div>' +
      '<span class="pill pill-amber">5 مسائل</span>' +
      '</div>' +
      '<div class="solution-list">' + sols.map(function (s) {
        return '<details class="solution"><summary>' +
          '<span class="pill pill-mint">' + esc(s.tag) + '</span>' +
          '<span>' + esc(s.title) + '</span></summary>' +
          '<div class="solution-body">' +
            '<div class="solution-q">' + esc(s.question) +
              (s.questionTex ? ' <span class="math" dir="ltr" data-tex="' + esc(s.questionTex) + '">' + esc(texToPlain(s.questionTex)) + '</span>' : '') +
            '</div>' +
            '<ol class="numbered">' + s.steps.map(function (st) { return '<li>' + esc(st) + '</li>'; }).join('') + '</ol>' +
            '<div class="solution-answer">الجواب: ' + esc(s.answer) + '</div>' +
          '</div></details>';
      }).join('') + '</div>';
    renderMathIn(el);
  }

  /* ---------- الشات ---------- */
  function initChat() {
    var launcher = $('#chat-launcher');
    var panel = $('#chat-panel');
    var form = $('#chat-form');
    var input = $('#chat-input');
    var suggest = $('#chat-suggest');

    launcher.addEventListener('click', function () {
      var open = panel.hidden;
      panel.hidden = !open;
      launcher.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        populateChatSuggestions();
        input.focus();
      }
    });

    $('#chat-close').addEventListener('click', function () {
      panel.hidden = true;
      launcher.setAttribute('aria-expanded', 'false');
      launcher.focus();
    });

    suggest.addEventListener('change', function () {
      if (suggest.value) input.value = suggest.value;
      input.focus();
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      sendChat();
    });
  }

  function chatLesson() {
    if (state.screen === 'lesson' && state.lessonId) return CONTENT.lessons[state.lessonId];
    return null;
  }

  function populateChatSuggestions() {
    var L = chatLesson();
    var list = [];
    if (L) {
      list = L.chatQuestions;
      $('#chat-scope').textContent = 'الدرس الحالي: ' + L.code + ' ' + L.name;
    } else {
      list = CONTENT.lessons.c1.chatQuestions.slice(0, 2).concat(CONTENT.lessons.c2.chatQuestions.slice(0, 2));
      $('#chat-scope').textContent = 'الدرسان 3-1 و3-4';
    }
    $('#chat-suggest').innerHTML = '<option value="">اختر سؤالاً…</option>' +
      list.map(function (q) { return '<option value="' + esc(q) + '">' + esc(q) + '</option>'; }).join('');
    updateChatCounter();
  }

  function updateChatCounter() {
    var left = Math.max(0, 10 - state.chatUsed);
    $('#chat-counter').textContent = left ? 'المتبقي اليوم: ' + left : 'انتهى حد اليوم (10 رسائل)';
    $('#chat-send').disabled = left === 0;
    $('#chat-input').disabled = left === 0;
  }

  function appendChat(text, who) {
    var log = $('#chat-log');
    var div = document.createElement('div');
    div.className = 'chat-msg ' + (who === 'user' ? 'chat-user' : 'chat-bot');
    var p = document.createElement('p');
    p.textContent = text;
    div.appendChild(p);
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
  }

  async function sendChat() {
    if (state.chatUsed >= 10) { toast('انتهى حد الرسائل اليومي (10 رسائل).'); return; }
    var input = $('#chat-input');
    var msg = input.value.trim();
    if (!msg) { toast('اكتب رسالتك أولاً.'); input.focus(); return; }

    appendChat(msg, 'user');
    state.chatUsed++;
    updateChatCounter();
    input.value = '';

    var L = chatLesson();
    var reply = '';
    var btn = $('#chat-send');
    setButtonLoading(btn, true, 'يفكر…');

    if (AI.hasKey()) {
      try {
        var res = await AI.chat({
          lessonTitle: L ? (L.code + ' ' + L.name) : 'الدرسان 3-1 و3-4',
          suggested: $('#chat-suggest').value,
          message: msg
        });
        reply = res.reply;
      } catch (err) {
        toast(err && err.message ? err.message : 'تعذّر الوصول إلى المعلّم.', 'bad');
      }
    }

    if (!reply) {
      reply = L ? CONTENT.chatFallback[L.id] : CONTENT.chatFallback.general;
    }

    setButtonLoading(btn, false);
    appendChat(reply, 'bot');
    updateChatCounter();
  }

  /* ---------- الإعدادات ---------- */
  function initSettings() {
    var dialog = $('#settings-dialog');
    var keyInput = $('#settings-key');
    var modelInput = $('#settings-model');
    var status = $('#settings-status');

    $('#btn-settings').addEventListener('click', function () {
      keyInput.value = AI.getKey();
      modelInput.value = AI.getModel();
      status.textContent = AI.usesProxy() ? 'الاتصال الآمن مفعّل. يمكنك اختبار الاتصال مباشرة، ومفتاح صاحب المشروع محفوظ على الخادم.' : '';
      status.className = 'settings-status';
      keyInput.disabled = AI.usesProxy();
      modelInput.disabled = AI.usesProxy();
      dialog.showModal();
      keyInput.focus();
    });

    $('#settings-close').addEventListener('click', function () { dialog.close(); });

    dialog.addEventListener('click', function (e) {
      if (e.target === dialog) dialog.close();
    });

    $('#toggle-key').addEventListener('click', function () {
      var btn = $('#toggle-key');
      var show = keyInput.type === 'password';
      keyInput.type = show ? 'text' : 'password';
      btn.textContent = show ? 'إخفاء' : 'إظهار';
      btn.setAttribute('aria-pressed', show ? 'true' : 'false');
    });

    $('#btn-save-settings').addEventListener('click', function () {
      AI.setKey(keyInput.value);
      AI.setModel(modelInput.value);
      status.className = 'settings-status ok';
      status.textContent = AI.usesProxy() ? 'الاتصال الآمن مفعّل.' : AI.hasKey() ? 'تم حفظ المفتاح في ذاكرة الصفحة فقط. النموذج: ' + AI.getModel() : 'تم الحفظ بدون مفتاح؛ سيعمل الموقع بالوضع الاحتياطي.';
    });

    $('#btn-test-key').addEventListener('click', async function () {
      AI.setKey(keyInput.value);
      AI.setModel(modelInput.value);
      status.className = 'settings-status';
      status.textContent = 'جارٍ اختبار المفتاح…';
      setButtonLoading(this, true, 'جارٍ الاختبار…');
      try {
        var res = await AI.testKey();
        status.className = 'settings-status ok';
        status.textContent = res.message;
      } catch (err) {
        status.className = 'settings-status bad';
        status.textContent = err && err.message ? err.message : 'فشل الاختبار.';
      } finally {
        setButtonLoading(this, false);
      }
    });
  }

  /* ---------- الوضع الداكن وتغيير الاسم ---------- */
  function initHeader() {
    $('#btn-theme').addEventListener('click', function () {
      state.theme = state.theme === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', state.theme);
      this.setAttribute('aria-pressed', state.theme === 'dark' ? 'true' : 'false');
      this.setAttribute('aria-label', state.theme === 'dark' ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الداكن');
    });

    $('#btn-home').addEventListener('click', goHome);
    $('#lesson-back').addEventListener('click', goHome);
    $('#practice-back').addEventListener('click', goHome);

    $('#btn-rename').addEventListener('click', function () {
      var site = $('#site');
      site.hidden = true;
      $('#screen-login').hidden = false;
      $('#name-input').value = state.name;
      $('#name-input').focus();
      $('#name-input').select();
      state.screen = 'login';
    });
  }

  /* ---------- التبويبات بلوحة المفاتيح ---------- */
  function initTabKeys() {
    bindTablist($('#lesson-tabs'), function (btn) {
      switchLessonTab(btn.getAttribute('data-lesson-tab'));
    });
    bindTablist($('#practice-tabs'), function (btn) {
      switchPracticeTab(btn.getAttribute('data-practice-tab'));
    });
  }

  function bindTablist(container, onSelect) {
    if (!container) return;
    container.addEventListener('click', function (e) {
      var tab = e.target.closest('[role="tab"]');
      if (tab) onSelect(tab);
    });
    container.addEventListener('keydown', function (e) {
      var tabs = $$('[role="tab"]', container);
      var index = tabs.indexOf(document.activeElement);
      if (index === -1) return;
      var next = null;
      if (e.key === 'ArrowRight') next = (index - 1 + tabs.length) % tabs.length; // في RTL يمين = التبويب السابق
      else if (e.key === 'ArrowLeft') next = (index + 1) % tabs.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabs.length - 1;
      if (next === null) return;
      e.preventDefault();
      tabs[next].focus();
      onSelect(tabs[next]);
    });
  }

  /* ---------- الإقلاع ---------- */
  function init() {
    collectBookSignatures();
    initLogin();
    initHome();
    initHeader();
    initTabKeys();
    initChat();
    initSettings();
    renderProgress();
    renderBadges();

    // اختبارات سريعة في الكونسول عند الطلب فقط
    if (window.location.search.indexOf('test=1') !== -1 && window.MathKit) {
      MathKit.runTests();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
