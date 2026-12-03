/* ==========================================================================
   math.js — محرك الرياضيات المستقل عن الواجهة
   دوال نقية يمكن اختبارها من الكونسول عبر MathKit.runTests()
   ========================================================================== */
(function (root) {
  'use strict';

  /* ---------- أدوات مساعدة ---------- */

  // تقريب ذكي يتخلص من أخطاء الفاصلة العائمة (مثل 0.30000000000000004)
  function round12(n) {
    if (!isFinite(n)) return n;
    var r = Number(n.toPrecision(12));
    return Object.is(r, -0) ? 0 : r;
  }

  // تنسيق رقم للعرض: بدون أصفار زائدة وبإشارة سالب عربية أنيقة
  function fmt(n) {
    var r = round12(n);
    if (!isFinite(r)) return '∞';
    var s = String(r);
    if (s.indexOf('e') !== -1) s = r.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
    return s.replace('-', '−');
  }

  // التحقق من عدد منتهٍ
  function isNum(v) {
    return typeof v === 'number' ? isFinite(v) : (typeof v === 'string' && v.trim() !== '' && isFinite(Number(v)));
  }

  // تنسيق عدد مركب a + bi بشكل مقروء
  function formatComplex(re, im) {
    re = round12(re); im = round12(im);
    if (im === 0) return fmt(re);
    var sign = im < 0 ? ' − ' : ' + ';
    var absIm = Math.abs(im);
    var imPart = (absIm === 1 ? '' : fmt(absIm)) + 'i';
    if (re === 0) return (im < 0 ? '−' : '') + imPart;
    return fmt(re) + sign + imPart;
  }

  // تنسيق عدد مركب لصيغة LaTeX
  function complexTex(re, im) {
    re = round12(re); im = round12(im);
    if (im === 0) return fmt(re).replace('−', '-');
    var sign = im < 0 ? '-' : '+';
    var absIm = Math.abs(im);
    var imPart = (absIm === 1 ? '' : fmt(absIm)) + 'i';
    if (re === 0) return (im < 0 ? '-' : '') + imPart;
    return fmt(re).replace('−', '-') + ' ' + sign + ' ' + imPart;
  }

  // تحويل الأرقام العربية الهندية والفارسية إلى لاتينية
  function normalizeDigits(s) {
    return String(s)
      .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); })
      .replace(/٫/g, '.')
      .replace(/٬/g, '');
  }

  // قراءة عدد من نص المستخدم (يقبل − العربية والمسافات)
  function parseNumber(input) {
    if (typeof input === 'number') return isFinite(input) ? input : NaN;
    var s = normalizeDigits(String(input)).trim();
    s = s.replace(/[−–—]/g, '-').replace(/\s+/g, '').replace(/,/g, '');
    if (s === '' || s === '-' || s === '+') return NaN;
    if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(s)) return NaN;
    var n = Number(s);
    return isFinite(n) ? n : NaN;
  }

  // قراءة قائمة معاملات مفصولة بفاصلة عربية أو إنجليزية
  function parseList(input) {
    var s = normalizeDigits(String(input)).trim();
    if (s === '') return [];
    return s.split(/[,،]/).map(function (part) {
      return parseNumber(part);
    });
  }

  // توحيد نص الإجابة للمقارنة المحلية
  function normalizeAnswer(s) {
    if (s === null || s === undefined) return '';
    var t = normalizeDigits(String(s)).toLowerCase();
    t = t.replace(/[−–—]/g, '-')
      .replace(/[×·∗]/g, '*')
      .replace(/[√]/g, 'sqrt')
      .replace(/²/g, '^2')
      .replace(/³/g, '^3')
      .replace(/⁴/g, '^4')
      .replace(/⁵/g, '^5')
      .replace(/⁶/g, '^6')
      .replace(/٤/g, '4')
      .replace(/\s+/g, '')
      .replace(/\+/g, '+')
      .replace(/^الخارج=?/, '')
      .replace(/^q\(([xa])\)=/, '')
      .replace(/^q=/, '')
      .replace(/^x=/, '');
    // ترتيب موحد: إزالة الأقواس الخارجية البسيطة
    t = t.replace(/^\((.*)\)$/, '$1');
    return t;
  }

  // تفكيك نص كثير حدود إلى خريطة معاملات وباقٍ اختياري
  function polySignature(input) {
    var s = normalizeAnswer(input);
    if (!s) return null;
    if (s.indexOf('i') !== -1 || s.indexOf('sqrt') !== -1) return null;
    s = s.replace(/،/g, ',').replace(/والباقي/g, ',r=').replace(/الباقي/g, 'r=').replace(/,+/g, ',');
    s = s.replace(/a/g, 'x').replace(/\*/g, '');
    if (s.indexOf('x') === -1 && s.indexOf(',') === -1) return null;
    var parts = s.split(/[,;]/);
    if (parts.length > 2) return null;
    var body = parts[0];
    var remainder = 0;
    if (parts.length === 2) {
      var rp = parts[1].replace(/^(r|الباقي)=?/, '');
      var n = Number(rp);
      if (!isFinite(n)) return null;
      remainder = n;
    }
    body = body.replace(/^\(([^()]*)\)$/, '$1');
    if (!body) return null;
    var coeffs = {};
    var rest = body;
    var re = /([+-]?)(\d*\.?\d*)(x(?:\^(\d+))?)?/g;
    var consumed = '';
    var match;
    while ((match = re.exec(body)) !== null) {
      if (match[0] === '') break;
      consumed += match[0];
      var sign = match[1] === '-' ? -1 : 1;
      var raw = match[2];
      var hasX = !!match[3];
      if (!raw && !hasX) return null;
      var coef = raw === '' ? 1 : Number(raw);
      if (!isFinite(coef)) return null;
      var degree = hasX ? Number(match[4] || 1) : 0;
      coeffs[degree] = (coeffs[degree] || 0) + sign * coef;
    }
    if (consumed !== body) return null;
    return { coeffs: coeffs, remainder: remainder };
  }

  function polyEquals(a, b) {
    if (!a || !b) return false;
    if (Math.abs(a.remainder - b.remainder) > 1e-9) return false;
    var max = 0;
    [a.coeffs, b.coeffs].forEach(function (map) {
      Object.keys(map).forEach(function (k) { max = Math.max(max, Number(k)); });
    });
    for (var d = 0; d <= max; d++) {
      if (Math.abs((a.coeffs[d] || 0) - (b.coeffs[d] || 0)) > 1e-9) return false;
    }
    return true;
  }

  // مقارنة إجابة الطالب مع قائمة إجابات مقبولة
  function answerMatches(student, accepted) {
    var s = normalizeAnswer(student);
    if (!s) return false;
    if (!Array.isArray(accepted)) accepted = [accepted];
    return accepted.some(function (a) {
      var n = normalizeAnswer(a);
      if (s === n) return true;
      // قبول صيغ مكافئة مثل 5i و i5
      var re = /^([+-]?\d*\.?\d*)i$/;
      var m1 = s.match(re), m2 = n.match(re);
      if (m1 && m2) {
        var c1 = m1[1] === '' || m1[1] === '+' ? 1 : (m1[1] === '-' ? -1 : Number(m1[1]));
        var c2 = m2[1] === '' || m2[1] === '+' ? 1 : (m2[1] === '-' ? -1 : Number(m2[1]));
        return c1 === c2;
      }
      // قبول ±5i كـ 5i أو -5i
      if (n.indexOf('±') === 0) {
        var alt = n.slice(1);
        if (s === alt || s === '-' + alt) return true;
        var roots = s.split(/[,;و]/);
        if (roots.length === 2) {
          var r1 = roots[0].replace(/^[+-]/, '');
          var r2 = roots[1].replace(/^[+-]/, '');
          var s1 = roots[0].charAt(0) === '-' ? -1 : 1;
          var s2 = roots[1].charAt(0) === '-' ? -1 : 1;
          if (r1 === alt && r2 === alt && s1 !== s2) return true;
        }
      }
      // مقارنة كثيرات الحدود والخارج والباقي
      var ps = polySignature(s), pn = polySignature(n);
      if (ps && pn) return polyEquals(ps, pn);
      return false;
    });
  }

  // حذف الأقواس الزائدة في نص رياضي
  function stripOuterParens(s) {
    if (s.charAt(0) === '(' && s.charAt(s.length - 1) === ')') return s.slice(1, -1);
    return s;
  }

  /* ---------- الأعداد المركبة ---------- */

  var OPS = { add: '+', sub: '−', mul: '×', div: '÷' };
  var OPS_AR = { add: 'الجمع', sub: 'الطرح', mul: 'الضرب', div: 'القسمة' };

  /**
   * عمليات الأعداد المركبة
   * complex(a, b, c, d, op) حيث العددان a+bi و c+di
   * ترجع { expr, answer, steps, values } أو { error }
   */
  function complex(a, b, c, d, op) {
    a = Number(a); b = Number(b); c = Number(c); d = Number(d);
    if (![a, b, c, d].every(isFinite)) {
      return { error: 'أدخل أعداداً صحيحة أو عشرية في جميع الحقول الأربعة.' };
    }
    if (!OPS[op]) op = 'add';

    var expr = '(' + formatComplex(a, b) + ') ' + OPS[op] + ' (' + formatComplex(c, d) + ')';
    var steps = [];
    var re, im;

    if (op === 'add' || op === 'sub') {
      var sign = op === 'add' ? 1 : -1;
      re = a + sign * c;
      im = b + sign * d;
      steps.push('افصل الجزء الحقيقي عن التخيلي في كل عدد.');
      steps.push('الأجزاء الحقيقية: ' + fmt(a) + (op === 'add' ? ' + ' : ' − ') + fmt(Math.abs(c)) + ' = ' + fmt(re));
      steps.push('الأجزاء التخيلية: ' + fmt(b) + (op === 'add' ? ' + ' : ' − ') + fmt(Math.abs(d)) + ' = ' + fmt(im));
      steps.push('أعد كتابة الناتج على الصورة a + bi: ' + formatComplex(re, im));
    } else if (op === 'mul') {
      re = a * c - b * d;
      im = a * d + b * c;
      steps.push('وزّع الحدود: (' + fmt(a) + ')(' + fmt(c) + ') + (' + fmt(a) + ')(' + fmt(d) + ')i + (' + fmt(b) + 'i)(' + fmt(c) + ') + (' + fmt(b) + 'i)(' + fmt(d) + 'i).');
      steps.push('استبدل i² بـ −1: الحد الأخير يصبح ' + fmt(-b * d) + '.');
      steps.push('اجمع الأجزاء الحقيقية: ' + fmt(a * c) + ' − ' + fmt(b * d) + ' = ' + fmt(re));
      steps.push('اجمع الأجزاء التخيلية: ' + fmt(a * d) + ' + ' + fmt(b * c) + ' = ' + fmt(im));
      steps.push('الناتج: ' + formatComplex(re, im));
    } else {
      var den = c * c + d * d;
      if (den === 0) {
        return { error: 'لا يمكن القسمة على صفر: المقام (الجزء الحقيقي والتخيلي) يساوي 0.' };
      }
      re = (a * c + b * d) / den;
      im = (b * c - a * d) / den;
      steps.push('مرافق المقام هو ' + formatComplex(c, -d) + '، وحاصل ضربه في المقام = ' + fmt(den) + '.');
      steps.push('اضرب البسط والمقام في المرافق.');
      steps.push('البسط الجديد: (' + fmt(a) + ' + ' + fmt(b) + 'i)(' + fmt(c) + ' − ' + fmt(d) + 'i).');
      steps.push('الجزء الحقيقي للبسط: ' + fmt(a * c + b * d) + '، والجزء التخيلي: ' + fmt(b * c - a * d) + '.');
      steps.push('اقسم على ' + fmt(den) + ': ' + formatComplex(re, im));
    }

    re = round12(re); im = round12(im);
    return {
      expr: expr,
      answer: formatComplex(re, im),
      values: [re, im],
      steps: steps
    };
  }

  /* ---------- قوى i ---------- */

  /**
   * power_i(n): تبسيط i^n بقاعدة الباقي على 4
   * ترجع { answer, remainder, steps } أو { error }
   */
  function power_i(n) {
    n = Number(n);
    if (!isFinite(n) || Math.floor(n) !== n) {
      return { error: 'أدخل أساً صحيحاً غير سالب (مثل 31).' };
    }
    if (n < 0) {
      return { error: 'الأس يجب أن يكون صفراً أو عدداً صحيحاً موجباً.' };
    }
    var rem = ((n % 4) + 4) % 4;
    var map = { 0: '1', 1: 'i', 2: '−1', 3: '−i' };
    var steps = [];
    steps.push('اقسم الأس على 4: ' + n + ' ÷ 4 = ' + Math.floor(n / 4) + ' والباقي ' + rem + '.');
    steps.push('قوى i تتكرر كل 4: i¹ = i، i² = −1، i³ = −i، i⁴ = 1.');
    steps.push('لأن الباقي ' + rem + ' فإن i^' + n + ' = i^' + rem + ' = ' + map[rem] + '.');
    return { answer: map[rem], remainder: rem, steps: steps };
  }

  /* ---------- تبسيط الجذر السالب ---------- */

  /**
   * negSqrt(n): تبسيط √−n إلى k·i·√m بأبسط صورة
   * ترجع { answer, k, m, steps } أو { error }
   */
  function negSqrt(n) {
    n = Number(n);
    if (!isFinite(n) || n <= 0) {
      return { error: 'أدخل عدداً موجباً أكبر من صفر تحت الجذر (مثل 27).' };
    }
    if (Math.floor(n) !== n) {
      return { error: 'هذه الأداة تبسّط جذور الأعداد الصحيحة الموجبة فقط.' };
    }
    // نستخرج أكبر مربع كامل يقسم العدد
    var k = 1, m = n;
    for (var f = Math.floor(Math.sqrt(n)); f >= 2; f--) {
      if (n % (f * f) === 0) { k = f; m = n / (f * f); break; }
    }
    var answer = (m === 1 ? fmt(k) + 'i' : fmt(k) + 'i√' + fmt(m));
    var steps = [];
    steps.push('√−' + fmt(n) + ' = i√' + fmt(n) + '، لأن √−1 = i.');
    if (m === 1) {
      steps.push('أخرج المربع الكامل: √' + fmt(n) + ' = ' + fmt(k) + '.');
      steps.push('الناتج: ' + answer + '.');
    } else {
      steps.push('أخرج أكبر مربع كامل من ' + fmt(n) + ': ' + fmt(n) + ' = ' + fmt(k * k) + ' × ' + fmt(m) + '.');
      steps.push('√' + fmt(k * k) + ' = ' + fmt(k) + '، فيبقى √' + fmt(m) + '.');
      steps.push('الناتج: ' + answer + '.');
    }
    return { answer: answer, k: k, m: m, steps: steps };
  }

  /* ---------- تنسيق كثيرات الحدود ---------- */

  /**
   * polyText(coeffs, v): تحويل قائمة معاملات إلى نص كثير حدود
   * مثال: [2,-5,6] مع x → 2x² − 5x + 6
   */
  function polyText(coeffs, v) {
    v = v || 'x';
    var deg = coeffs.length - 1;
    var parts = [];
    for (var i = 0; i < coeffs.length; i++) {
      var c = round12(coeffs[i]);
      if (c === 0) continue;
      var d = deg - i;
      var abs = Math.abs(c);
      var coefTxt = (abs === 1 && d > 0) ? '' : fmt(abs);
      var varTxt = d === 0 ? '' : (d === 1 ? v : v + sup(d));
      var term = coefTxt + varTxt;
      if (parts.length === 0) {
        parts.push((c < 0 ? '−' : '') + term);
      } else {
        parts.push((c < 0 ? ' − ' : ' + ') + term);
      }
    }
    return parts.length ? parts.join('') : '0';
  }

  function polyTex(coeffs, v) {
    v = v || 'x';
    var deg = coeffs.length - 1;
    var parts = [];
    for (var i = 0; i < coeffs.length; i++) {
      var c = round12(coeffs[i]);
      if (c === 0) continue;
      var d = deg - i;
      var abs = Math.abs(c);
      var coefTxt = (abs === 1 && d > 0) ? '' : fmt(abs).replace('−', '-');
      var varTxt = d === 0 ? '' : (d === 1 ? v : v + '^{' + d + '}');
      var term = coefTxt + varTxt;
      if (parts.length === 0) {
        parts.push((c < 0 ? '-' : '') + term);
      } else {
        parts.push((c < 0 ? ' - ' : ' + ') + term);
      }
    }
    return parts.length ? parts.join('') : '0';
  }

  function sup(n) {
    var map = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
    return String(n).split('').map(function (d) { return map[d] || d; }).join('');
  }

  /* ---------- القسمة التركيبية ---------- */

  /**
   * synth(coeffs, r, v): قسمة تركيبية لكثيرة حدود على (x − r)
   * coeffs: من 2 إلى 8 معاملات، الأول غير صفري
   * ترجع { table:{coeffs,mult,sums}, quotient, remainder, quotientTex, steps, valid }
   */
  function synth(coeffs, r, v) {
    v = v || 'x';
    if (!Array.isArray(coeffs) || coeffs.length < 2 || coeffs.length > 8) {
      return { error: 'أدخل من 2 إلى 8 معاملات (مثل: 2، −13، 26، −24).' };
    }
    var nums = coeffs.map(function (x) { return Number(x); });
    if (!nums.every(isFinite)) {
      return { error: 'جميع المعاملات يجب أن تكون أعداداً صحيحة أو عشرية.' };
    }
    if (round12(nums[0]) === 0) {
      return { error: 'المعامل الأول لا يمكن أن يكون صفراً؛ احذف الأصفار البادئة.' };
    }
    r = Number(r);
    if (!isFinite(r)) {
      return { error: 'أدخل قيمة r كعدد (تذكّر: للمقسوم عليه x + 3 تكون r = −3).' };
    }

    var mult = [null];
    var sums = [round12(nums[0])];
    var steps = [];
    steps.push('اكتب معاملات المقسوم تنازلياً، وضع صفراً لكل حد غائب.');
    steps.push('r = ' + fmt(r) + ' يوضع في الصندوق.');

    for (var i = 1; i < nums.length; i++) {
      var p = round12(sums[i - 1] * r);
      mult.push(p);
      var s = round12(nums[i] + p);
      sums.push(s);
      steps.push('اضرب ' + fmt(sums[i - 1]) + ' × ' + fmt(r) + ' = ' + fmt(p) + '، ثم اجمع: ' + fmt(nums[i]) + ' + (' + fmt(p) + ') = ' + fmt(s) + '.');
    }

    var quotient = sums.slice(0, -1);
    var remainder = sums[sums.length - 1];
    steps.push('العدد الأخير هو الباقي: ' + fmt(remainder) + '.');
    steps.push('ما قبله معاملات الخارج، ودرجته أقل بواحد: ' + polyText(quotient, v) + '.');

    return {
      table: {
        coeffs: nums.map(round12),
        mult: mult,
        sums: sums.map(round12)
      },
      quotient: quotient,
      quotientText: polyText(quotient, v),
      quotientTex: polyTex(quotient, v),
      remainder: remainder,
      steps: steps,
      valid: true
    };
  }

  /* ---------- اختبارات ---------- */

  function runTests(silent) {
    var results = [];
    function eq(name, actual, expected) {
      var ok = JSON.stringify(actual) === JSON.stringify(expected);
      results.push({ name: name, ok: ok, actual: actual, expected: expected });
      if (!ok && !silent) console.warn('✗', name, '| الناتج:', actual, '| المتوقع:', expected);
    }
    function close(name, actual, expected) {
      var ok = Math.abs(actual - expected) < 1e-9;
      results.push({ name: name, ok: ok, actual: actual, expected: expected });
      if (!ok && !silent) console.warn('✗', name, '| الناتج:', actual, '| المتوقع:', expected);
    }

    var t1 = complex(2, 4, 9, -3, 'mul');
    eq('(2+4i)(9−3i)=30+30i', t1.values.map(round12), [30, 30]);

    var t2 = complex(5, -7, 2, 4, 'add');
    eq('(5−7i)+(2+4i)=7−3i', t2.values, [7, -3]);

    var t3 = complex(4, 6, -1, 2, 'sub');
    eq('(4+6i)−(−1+2i)=5+4i', t3.values, [5, 4]);

    var t4 = complex(-2, 5, 1, -7, 'add');
    eq('(−2+5i)+(1−7i)=−1−2i', t4.values, [-1, -2]);

    var t5 = complex(3, 2, 1, -4, 'div');
    close('(3+2i)/(1−4i) الجزء الحقيقي', t5.values[0], -5 / 17);
    close('(3+2i)/(1−4i) الجزء التخيلي', t5.values[1], 14 / 17);

    var t6 = complex(1, 2, 0, 0, 'div');
    results.push({ name: 'القسمة على صفر ترجع خطأ', ok: !!t6.error, actual: t6.error, expected: 'error' });

    var p1 = power_i(31);
    eq('i^31=−i', p1.answer, '−i');
    eq('i^4=1', power_i(4).answer, '1');

    eq('√−27=3i√3', negSqrt(27).answer, '3i√3');
    eq('√−64=8i', negSqrt(64).answer, '8i');

    var s1 = synth([1, -13, 12], 1);
    eq('(x²−13x+12)÷(x−1) الخارج', s1.quotient, [1, -12]);
    eq('(x²−13x+12)÷(x−1) الباقي', s1.remainder, 0);

    var s2 = synth([2, -13, 26, -24], 4);
    eq('(2x³−13x²+26x−24)÷(x−4) الخارج', s2.quotient, [2, -5, 6]);
    eq('(2x³−13x²+26x−24)÷(x−4) الباقي', s2.remainder, 0);

    var s3 = synth([4, 0, 2, -4, 12], -2, 'a');
    eq('(4a⁴+2a²−4a+12)÷(a+2) الخارج', s3.quotient, [4, -8, 18, -40]);
    eq('(4a⁴+2a²−4a+12)÷(a+2) الباقي', s3.remainder, 92);

    var s4 = synth([2, 3, -4, 15], -3);
    eq('(2x³+3x²−4x+15)÷(x+3) الباقي', s4.remainder, 0);
    eq('(2x³+3x²−4x+15)÷(x+3) الخارج', s4.quotient, [2, -3, 5]);

    var s5 = synth([3, -8, 11, -14], 2);
    eq('(3x³−8x²+11x−14)÷(x−2) الباقي', s5.remainder, 0);
    eq('(3x³−8x²+11x−14)÷(x−2) الخارج', s5.quotient, [3, -2, 7]);

    eq('الخارج 2x²−5x+6', s2.quotientText, '2x² − 5x + 6');
    eq('الباقي 92', synth([4, 0, 2, -4, 12], -2).remainder, 92);

    var passed = results.filter(function (r) { return r.ok; }).length;
    if (!silent) {
      console.log('%cاختبارات MathKit: ' + passed + '/' + results.length + ' ناجحة', passed === results.length ? 'color:#0f9d76;font-weight:bold' : 'color:#c0392b;font-weight:bold');
    }
    return { passed: passed, total: results.length, results: results };
  }

  /* ---------- التصدير ---------- */

  var api = {
    round12: round12,
    fmt: fmt,
    formatComplex: formatComplex,
    complexTex: complexTex,
    normalizeDigits: normalizeDigits,
    parseNumber: parseNumber,
    parseList: parseList,
    normalizeAnswer: normalizeAnswer,
    answerMatches: answerMatches,
    polySignature: polySignature,
    complex: complex,
    power_i: power_i,
    negSqrt: negSqrt,
    synth: synth,
    polyText: polyText,
    polyTex: polyTex,
    runTests: runTests
  };

  root.MathKit = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
