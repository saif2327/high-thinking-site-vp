(function () {
  'use strict';

  // نخزّن الحركات لكل سؤال في ذاكرة الصفحة، ونعيد رسمها عند فتح اللوحة أو التراجع.
  var drafts = new Map();
  var dialog = document.getElementById('drawing-dialog');
  var question = document.getElementById('drawing-question');
  var canvas = document.getElementById('drawing-canvas');
  var ctx = canvas.getContext('2d');
  var undo = document.getElementById('drawing-undo');
  var tools = dialog.querySelectorAll('[data-drawing-tool]');
  var current;
  var pointer = null;
  var trigger;

  function paint(tool, from, to) {
    var erasing = tool === 'eraser';
    var width = erasing ? 40 : 5;
    ctx.globalCompositeOperation = erasing ? 'destination-out' : 'source-over';
    ctx.strokeStyle = ctx.fillStyle = erasing ? '#000' : tool;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (from.x === to.x && from.y === to.y) {
      ctx.arc(from.x, from.y, width / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function refreshTools() {
    tools.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.drawingTool === current.tool));
    });
    undo.disabled = !current.strokes.length || pointer !== null;
  }

  function repaint() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    current.strokes.forEach(function (stroke) {
      stroke.points.forEach(function (point, index) {
        paint(stroke.tool, stroke.points[Math.max(0, index - 1)], point);
      });
    });
    refreshTools();
  }

  function position(event) {
    var bounds = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * canvas.width / bounds.width,
      y: (event.clientY - bounds.top) * canvas.height / bounds.height
    };
  }

  function stopDrawing() {
    if (pointer === null) return;
    var ended = pointer;
    pointer = null;
    if (canvas.hasPointerCapture(ended)) canvas.releasePointerCapture(ended);
    refreshTools();
  }

  document.addEventListener('click', function (event) {
    var button = event.target.closest('[data-drawing-id]');
    if (!button || dialog.open) return;
    var id = button.dataset.drawingId;
    var isLessonBoard = id === 'lesson';
    var lessonTitle = isLessonBoard ? document.getElementById('lesson-title').textContent.trim() : '';
    if (isLessonBoard) id = 'lesson:' + lessonTitle;
    if (!drafts.has(id)) drafts.set(id, {tool: '#171717', strokes: []});
    current = drafts.get(id);
    trigger = button;
    question.textContent = isLessonBoard ? lessonTitle : button.dataset.drawingQuestion;
    repaint();
    dialog.showModal();
  });

  tools.forEach(function (button) {
    button.addEventListener('click', function () {
      if (!current) return;
      current.tool = button.dataset.drawingTool;
      refreshTools();
    });
  });
  undo.addEventListener('click', function () {
    if (!current || pointer !== null) return;
    current.strokes.pop();
    repaint();
  });

  canvas.addEventListener('pointerdown', function (event) {
    if (!dialog.open || event.button !== 0 || pointer !== null) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    pointer = event.pointerId;
    var point = position(event);
    current.strokes.push({tool: current.tool, points: [point]});
    paint(current.tool, point, point);
    refreshTools();
  });
  function extend(event) {
    var stroke = current.strokes[current.strokes.length - 1];
    var previous = stroke.points[stroke.points.length - 1];
    var point = position(event);
    if (previous.x === point.x && previous.y === point.y) return;
    stroke.points.push(point);
    paint(stroke.tool, previous, point);
  }
  canvas.addEventListener('pointermove', function (event) {
    if (pointer === event.pointerId) extend(event);
  });
  canvas.addEventListener('pointerup', function (event) {
    if (pointer !== event.pointerId) return;
    extend(event);
    stopDrawing();
  });
  ['pointercancel', 'lostpointercapture'].forEach(function (type) {
    canvas.addEventListener(type, function (event) {
      if (pointer === event.pointerId) stopDrawing();
    });
  });
  dialog.addEventListener('close', function () {
    stopDrawing();
    if (trigger && trigger.isConnected) trigger.focus();
  });
})();
