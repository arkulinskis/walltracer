/* wt-lapse.js: the time-lapse of a wall (window.WT.lapse): your finished grid squares appear one after the other, in the order and
   with the times you ticked them off, with the photos you took in between, and the finished picture at the end when every square is
   done. It plays in a dialog and can be saved as a video, wide or upright (MediaRecorder: MP4 where the browser can, otherwise WebM).
   A web page can't film through the headset's cameras (WebXR gives no access to the passthrough picture), so this is drawn from your
   real progress; the dialog says so and names the headset's own recorder. Nothing is uploaded: the photos stay in this browser
   (IndexedDB walltracer-lapse).
   WT.lapse.can(project) says whether there is something to show · WT.lapse.open(project, img) opens the dialog. */
(function () {
  'use strict';
  var WT = window.WT = window.WT || {}, esc = UI.esc;
  var LP = WT.lapse = {};
  function squares(p) {   // [{c, r, t: seconds or 0, who}] in the order they were ticked
    if (!WT.settings(p.settings).grid) return [];
    var g = WT.grid(p), at = p.traced || {};
    return (p.done || []).map(function (k, i) { var c = String(k).split(',').map(Number), t = at[k] || []; return { c: c[0], r: c[1], t: +t[0] || 0, who: +t[1] || 0, i: i }; }).filter(function (q) { return q.c < g.cols && q.r < g.rows; })
      .sort(function (a, b) { return a.t && b.t && a.t !== b.t ? a.t - b.t : a.i - b.i; });
  }
  LP.can = function (p) { return squares(p).length >= 2 || +p.minutes > 0; };
  function when(s) { if (!s) return ''; var d = new Date(s * 1000); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ', ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }

  /* ------------------------------------------------------------------ the painter's photos, only in this browser */
  var DB = null;
  function db() {
    if (!DB) { DB = new Promise(function (ok, no) { var r; try { r = indexedDB.open('walltracer-lapse', 1); } catch (e) { no(e); return; } r.onupgradeneeded = function () { r.result.createObjectStore('photos'); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error || new Error('This browser can\'t keep photos.')); }; }); DB.catch(function () { DB = null; }); }
    return DB;
  }
  function op(mode, id, v) { return db().then(function (d) { return new Promise(function (ok, no) { var s = d.transaction('photos', mode === 'get' ? 'readonly' : 'readwrite').objectStore('photos'), q = mode === 'get' ? s.get(id) : s.put(v, id); q.onsuccess = function () { ok(q.result); }; q.onerror = function () { no(q.error); }; }); }); }
  LP.photos = function (id) { return op('get', id).then(function (l) { return l || []; }, function () { return []; }); };
  LP.keepPhotos = function (id, list) { return op('put', id, list); };
  LP.MAX = 24;

  /* {seconds, draw(ctx, t)}: the film as a function of time, so playing and recording show the same.
     o: {tall: 9:16, photos: [{t, el}], words: false = no title and no counter (a clean video)} */
  LP.film = function (p, img, W, o) {
    o = o || {}; var words = o.words !== false, shots = o.photos || [];
    var s = WT.settings(p.settings), g = WT.grid(p), list = squares(p), all = list.length >= g.cells && list.length > 0, a = WT.aspect(p);
    var mg = Math.round(W * 0.06), foot = words ? Math.round(W * (o.tall ? 0.13 : 0.075)) : 0, aw = W - mg * 2, ah = aw / a, H;
    if (o.tall) { H = Math.round(W * 16 / 9 / 2) * 2; if (ah > H - mg * 2 - foot * 2) { ah = H - mg * 2 - foot * 2; aw = ah * a; } } else { if (ah > W * 1.2) { ah = W * 1.2; aw = ah * a; } H = Math.round((ah + mg * 2 + foot) / 2) * 2; }
    var ax = (W - aw) / 2, ay = o.tall ? (H - foot - ah) / 2 : mg;
    var art = WT.process(img, s, 1400), full = all || !list.length ? WT.plan.picture(img, p, Object.assign({}, WT.plan.room(p), { show: 'painted' })) : null;
    var each = Math.max(0.12, Math.min(0.6, 14 / Math.max(1, list.length))), HOLD = 1.4, cw = aw / g.cols, ch = ah / g.rows, ev = [], t = 0.6, si = 0;
    shots = shots.slice().sort(function (x, y) { return x.t - y.t; });   // a photo comes after the squares that were done before it
    shots.forEach(function (ph) { while (si < list.length && (!list[si].t || list[si].t <= ph.t)) { ev.push({ at: t, dur: each, sq: si }); t += each; si++; } ev.push({ at: t, dur: HOLD, photo: ph }); t += HOLD; });
    while (si < list.length) { ev.push({ at: t, dur: each, sq: si }); t += each; si++; }
    var t1 = t, end = t1 + (full ? 3 : 1.6), dark = WT.isDark(s.wall), ink = dark ? '#ffffff' : '#2a2522';
    return { w: W, h: H, seconds: end, squares: list.length, cells: g.cells, photos: shots.length, draw: function (c, t) {
      c.globalAlpha = 1; c.fillStyle = s.wall; c.fillRect(0, 0, W, H);
      var k = 0, part = 0, now = null, ph = null, i;
      ev.forEach(function (e) { if (t < e.at) return; if (e.sq != null) { if (t >= e.at + e.dur) k = e.sq + 1; else { now = e; part = (t - e.at) / e.dur; } } else if (t < e.at + e.dur) ph = e; });
      c.save(); c.beginPath();
      for (i = 0; i < k; i++) c.rect(ax + list[i].c * cw - 0.5, ay + list[i].r * ch - 0.5, cw + 1, ch + 1);
      if (now) c.rect(ax + list[now.sq].c * cw - 0.5, ay + list[now.sq].r * ch - 0.5, (cw + 1) * part, ch + 1);
      c.clip(); c.drawImage(art, ax, ay, aw, ah); c.restore();
      if (now) { c.strokeStyle = '#e0623a'; c.lineWidth = Math.max(2, W / 400); c.strokeRect(ax + list[now.sq].c * cw, ay + list[now.sq].r * ch, cw, ch); }   // the square being worked on
      if (full && t > t1 + 0.4) { c.globalAlpha = Math.min(1, (t - t1 - 0.4) / 0.9); c.drawImage(full, ax, ay, aw, ah); c.globalAlpha = 1; }
      if (ph) {
        var im = ph.photo.el, u = t - ph.at, f = Math.max(W / im.width, (H - foot) / im.height), iw = im.width * f, ih = im.height * f;
        c.save(); c.globalAlpha = Math.min(1, u / 0.25, (ph.dur - u) / 0.25); c.beginPath(); c.rect(0, 0, W, H - foot); c.clip(); c.drawImage(im, (W - iw) / 2, (H - foot - ih) / 2, iw, ih); c.restore(); c.globalAlpha = 1;
      }
      if (!words) return;
      var fs = Math.round(W / (o.tall ? 26 : 42)), stamp = ph ? when(ph.photo.t) : now ? when(list[now.sq].t) : k ? when(list[k - 1].t) : ''; c.fillStyle = ink; c.textBaseline = 'middle'; c.font = '600 ' + fs + 'px Inter, Arial, sans-serif';
      var name = p.title, right = (stamp ? stamp + '  ·  ' : '') + (list.length ? k + ' of ' + g.cells : ''); c.textAlign = 'right'; c.fillText(right, W - mg, H - foot * 0.55); var room = W - mg * 2 - c.measureText(right).width - fs * 2;
      while (name.length > 4 && c.measureText(name).width > room) name = name.slice(0, -2).replace(/…$/, '') + '…';
      c.textAlign = 'left'; c.fillText(name, mg, H - foot * 0.55);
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
    var film = null, alive = true, began = 0, running = false, still = matchMedia('(prefers-reduced-motion: reduce)').matches, o = { tall: false, words: true, photos: [] }, kept = [], busy = false;
    var m = UI.modal('<h2>Your wall as a time-lapse</h2><p class="muted small" data-lapse-what></p>' +
      '<canvas class="lapse" role="img"></canvas>' +
      '<div class="ui-row wl-lapse"><button type="button" class="ui-btn primary" data-lapse-save>' + UI.icon('download') + 'Save as a video</button><button type="button" class="ui-btn" data-lapse-again>' + UI.icon('play') + 'Play again</button>' +
      '<label class="ui-check"><input type="checkbox" data-lapse-tall> Upright, for a phone</label><label class="ui-check"><input type="checkbox" data-lapse-words checked> Title and times</label><span class="small muted" role="status" data-lapse-say></span></div>' +
      '<h3>Your own photos</h3><p class="small muted">Take one from the same place at every break. They are shown between the squares, by the time they were taken, and never leave this browser.</p><div class="wl-shots" data-shots></div>' +
      '<p class="small muted">Filming from inside the headset: a web page is not allowed to see through its cameras. Your Quest can record what you see by itself; use its own recording button.</p>',
      { wide: true, onclose: function () { alive = false; } });
    var cv = m.el.querySelector('canvas'), c = cv.getContext('2d'), say = m.el.querySelector('[data-lapse-say]'), save = m.el.querySelector('[data-lapse-save]'), box = m.el.querySelector('[data-shots]');
    function loop() { if (!alive) return; var t = (performance.now() - began) / 1000; film.draw(c, Math.min(t, film.seconds)); if (t < film.seconds) requestAnimationFrame(loop); else running = false; }
    function play() { began = performance.now(); if (still) film.draw(c, film.seconds); else if (!running) { running = true; loop(); } }
    function make() {
      film = LP.film(p, img, o.tall ? 1080 : 960, o); cv.width = film.w; cv.height = film.h;
      m.el.querySelector('[data-lapse-what]').textContent = (film.squares ? film.squares + ' of ' + film.cells + ' squares, in the order you ticked them off.' + (film.squares < film.cells ? ' Finish them all and the painted picture appears at the end.' : '') : 'No squares are ticked yet: turn on the grid and tick them as you trace, or add photos.');
      cv.setAttribute('aria-label', p.title + ', ' + film.squares + ' of ' + film.cells + ' squares traced, ' + UI.plural(film.photos, 'photo')); play();
    }
    function shots() {
      box.innerHTML = kept.map(function (x, i) { return '<figure><img src="' + esc(x.data) + '" alt="Photo of ' + esc(when(x.t)) + '"><figcaption>' + esc(when(x.t)) + '</figcaption><button type="button" class="ui-btn sm ghost icon" data-shot-del="' + i + '" aria-label="Remove the photo of ' + esc(when(x.t)) + '">' + UI.icon('x') + '</button></figure>'; }).join('') +
        (kept.length < LP.MAX ? '<label class="ui-btn sm"><input type="file" accept="image/*" multiple hidden data-shot-add>' + UI.icon('camera') + 'Add photos</label>' : '');
      return Promise.all(kept.map(function (x) { return WT.loadImage(x.data).then(function (el) { return { t: x.t, el: el }; }, function () { return null; }); })).then(function (l) { o.photos = l.filter(Boolean); if (alive) make(); });
    }
    function keep() { return LP.keepPhotos(p.id, kept).catch(function () { UI.toast('This browser won\'t keep the photos, so they are gone after a reload.', 'error'); }); }
    make(); if (p.id) LP.photos(p.id).then(function (l) { kept = l; if (alive) shots(); }); else shots();
    m.el.addEventListener('change', function (e) {
      var t = e.target; if (busy) return;
      if (t.matches('[data-lapse-tall]')) { o.tall = t.checked; make(); } else if (t.matches('[data-lapse-words]')) { o.words = t.checked; make(); }
      else if (t.matches('[data-shot-add]')) {
        var files = Array.prototype.slice.call(t.files || []).slice(0, LP.MAX - kept.length); say.textContent = 'Reading the photos…';
        files.reduce(function (job, f) { return job.then(function () { return WT.readPicture(f, 1400).then(function (q) { kept.push({ t: Math.round((f.lastModified || Date.now()) / 1000), data: q.image }); }, function (err) { UI.toast(err.message, 'error'); }); }); }, Promise.resolve())
          .then(function () { kept.sort(function (a, b) { return a.t - b.t; }); say.textContent = ''; keep(); shots(); });
      }
    });
    m.el.addEventListener('click', function (e) { var b = e.target.closest('[data-shot-del]'); if (b && !busy) { kept.splice(+b.getAttribute('data-shot-del'), 1); keep(); shots(); } });
    m.el.querySelector('[data-lapse-again]').addEventListener('click', play);
    if (!LP.type()) { save.hidden = true; say.textContent = 'This browser can play it but not save it.'; }
    save.addEventListener('click', function () {
      save.disabled = busy = true;
      LP.record(film, function (x) { say.textContent = 'Recording ' + Math.round(x * 100) + '%'; }).then(function (b) {
        WT.room.save(b, p.title + ' time-lapse' + (o.tall ? ' upright' : '') + '.' + (/mp4/.test(b.type) ? 'mp4' : 'webm')); say.textContent = 'Saved to your downloads'; save.disabled = busy = false;
      }, function (e) { say.textContent = ''; save.disabled = busy = false; UI.toast((e && e.message) || 'The video could not be recorded.', 'error'); });
    });
    return m;
  };
})();
