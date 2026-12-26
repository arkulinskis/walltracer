/* wt-lapse.js: the time-lapse of a wall (window.WT.lapse): your finished grid squares appear one after the other, in the order
   you ticked them off, and the finished picture at the end when every square is done. It plays in a dialog and can be saved as a
   video (MediaRecorder: MP4 where the browser can, otherwise WebM). Everything happens in the browser, nothing is uploaded.
   WT.lapse.can(project) says whether there is enough to show · WT.lapse.open(project, img) opens the dialog. */
(function () {
  'use strict';
  var WT = window.WT = window.WT || {}, esc = UI.esc;
  var LP = WT.lapse = {};
  function squares(p) { var g = WT.grid(p); return (p.done || []).map(function (k) { return String(k).split(',').map(Number); }).filter(function (c) { return c[0] < g.cols && c[1] < g.rows; }); }
  LP.can = function (p) { return !!WT.settings(p.settings).grid && squares(p).length >= 2; };
  /* {seconds, draw(ctx, t)}: the film as a function of time, so playing and recording show the same. */
  LP.film = function (p, img, W) {
    var s = WT.settings(p.settings), g = WT.grid(p), list = squares(p), all = list.length >= g.cells, a = WT.aspect(p);
    var mg = Math.round(W * 0.06), foot = Math.round(W * 0.075), aw = W - mg * 2, ah = aw / a, H = Math.round((ah + mg * 2 + foot) / 2) * 2;
    var art = WT.process(img, s, 1400), full = all ? WT.plan.picture(img, p, Object.assign({}, WT.plan.room(p), { show: 'painted' })) : null;
    var each = Math.max(0.12, Math.min(0.6, 14 / list.length)), t0 = 0.6, t1 = t0 + each * list.length, end = t1 + (all ? 3 : 1.6), cw = aw / g.cols, ch = ah / g.rows;
    var dark = WT.isDark(s.wall), ink = dark ? '#ffffff' : '#2a2522';
    return { w: W, h: H, seconds: end, squares: list.length, cells: g.cells, draw: function (c, t) {
      c.globalAlpha = 1; c.fillStyle = s.wall; c.fillRect(0, 0, W, H);
      var n = Math.max(0, Math.min(list.length, (t - t0) / each)), k = Math.floor(n), i;
      c.save(); c.beginPath();
      for (i = 0; i < k; i++) c.rect(mg + list[i][0] * cw - 0.5, mg + list[i][1] * ch - 0.5, cw + 1, ch + 1);
      if (k < list.length && n > k) c.rect(mg + list[k][0] * cw - 0.5, mg + list[k][1] * ch - 0.5, (cw + 1) * (n - k), ch + 1);
      c.clip(); c.drawImage(art, mg, mg, aw, ah); c.restore();
      if (k < list.length && t > t0) {   // the square being worked on
        c.strokeStyle = '#e0623a'; c.lineWidth = Math.max(2, W / 400); c.strokeRect(mg + list[k][0] * cw, mg + list[k][1] * ch, cw, ch);
      }
      if (full && t > t1 + 0.4) { c.globalAlpha = Math.min(1, (t - t1 - 0.4) / 0.9); c.drawImage(full, mg, mg, aw, ah); c.globalAlpha = 1; }
      var fs = Math.round(W / 42); c.fillStyle = ink; c.textBaseline = 'middle'; c.font = '600 ' + fs + 'px Inter, Arial, sans-serif'; c.textAlign = 'left';
      var name = p.title, right = Math.min(k, list.length) + ' of ' + g.cells + ' squares'; c.textAlign = 'right'; c.fillText(right, W - mg, H - foot * 0.62); var room = aw - c.measureText(right).width - fs * 2;
      while (name.length > 4 && c.measureText(name).width > room) name = name.slice(0, -2).replace(/…$/, '') + '…';
      c.textAlign = 'left'; c.fillText(name, mg, H - foot * 0.62);
    } };
  };
  LP.type = function () {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return '';
    return ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].filter(function (t) { return MediaRecorder.isTypeSupported(t); })[0] || '';
  };
  /* Plays the film once into a recorder. Resolves with the video Blob. */
  LP.record = function (film, onstep) {
    return new Promise(function (ok, no) {
      var type = LP.type(), cv = WT.canvas(film.w, film.h), c = cv.getContext('2d'), parts = [], rec, begun = 0;
      if (!type) { no(new Error('This browser cannot save a video. Try Chrome, Edge or Safari on a computer.')); return; }
      film.draw(c, 0);
      rec = new MediaRecorder(cv.captureStream(30), { mimeType: type, videoBitsPerSecond: 6000000 });
      rec.ondataavailable = function (e) { if (e.data.size) parts.push(e.data); };
      rec.onerror = function (e) { no(e.error || new Error('The video could not be recorded.')); };
      rec.onstop = function () { ok(new Blob(parts, { type: type.split(';')[0] })); };
      rec.start(500); begun = performance.now();
      var tick = setInterval(function () {   // a timer, not animation frames: those stop in a background tab
        var t = (performance.now() - begun) / 1000; film.draw(c, Math.min(t, film.seconds)); if (onstep) onstep(Math.min(1, t / film.seconds));
        if (t >= film.seconds + 0.2) { clearInterval(tick); rec.stop(); }
      }, 33);
    });
  };
  LP.open = function (p, img) {
    var film = LP.film(p, img, 960), alive = true, began = performance.now(), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    var m = UI.modal('<h2>Your wall, square by square</h2><p class="muted small">' + film.squares + ' of ' + film.cells + ' squares, in the order you ticked them off.' + (film.squares < film.cells ? ' Finish them all and the painted picture appears at the end.' : '') + '</p>' +
      '<canvas class="lapse" width="' + film.w + '" height="' + film.h + '" role="img" aria-label="' + esc(p.title) + ', ' + film.squares + ' of ' + film.cells + ' squares traced"></canvas>' +
      '<div class="ui-row" style="margin-top:14px"><button type="button" class="ui-btn primary" data-lapse-save>' + UI.icon('download') + 'Save as a video</button><button type="button" class="ui-btn" data-lapse-again>' + UI.icon('play') + 'Play again</button><span class="small muted" role="status" data-lapse-say></span></div>',
      { wide: true, onclose: function () { alive = false; } });
    var c = m.el.querySelector('canvas').getContext('2d'), say = m.el.querySelector('[data-lapse-say]'), save = m.el.querySelector('[data-lapse-save]');
    function loop() { if (!alive) return; var t = (performance.now() - began) / 1000; film.draw(c, Math.min(t, film.seconds)); if (t < film.seconds) requestAnimationFrame(loop); }
    if (still) film.draw(c, film.seconds); else loop();
    m.el.querySelector('[data-lapse-again]').addEventListener('click', function () { var run = (performance.now() - began) / 1000 < film.seconds; began = performance.now(); if (!run || still) loop(); });
    if (!LP.type()) { save.hidden = true; say.textContent = 'This browser can play it but not save it.'; }
    save.addEventListener('click', function () {
      save.disabled = true;
      LP.record(film, function (x) { say.textContent = 'Recording ' + Math.round(x * 100) + '%'; }).then(function (b) {
        WT.room.save(b, p.title + ' time-lapse.' + (/mp4/.test(b.type) ? 'mp4' : 'webm')); say.textContent = 'Saved to your downloads'; save.disabled = false;
      }, function (e) { say.textContent = ''; save.disabled = false; UI.toast((e && e.message) || 'The video could not be recorded.', 'error'); });
    });
    return m;
  };
})();
