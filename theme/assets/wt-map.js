/* wt-map.js: the pictures you can press on the planning pages (window.WT.map). The words, lists and buttons are Python Forms.
   - marks(el, project, o)    #hold: the picture on its wall with the marks you can drag (or move with the arrow keys)
   - zones(el, project, o)    #ladder: the picture split into zones; pressing one ticks it
   - compare(el, before, after)   #client and #preview: the wall photo before and after, with a slider
   - night(el, room)          #landing: the headset loses its place overnight, you touch the four marks, the picture returns
   Sums: WT.marks and WT.ladder in wt-wall.js. Marks and zones save themselves through WT.store, like the other engines. */
(function () {
  'use strict';
  var WT = window.WT, MP = WT.map = {}, esc = UI.esc;
  WT.previewDraft = null;   // {id, before, after, thumb, size}: from #mockup to #client, in memory only

  function wallCanvas(img, p, W, H, x, y, w, h, faint) {
    var s = WT.settings(p.settings), c = WT.canvas(W, H), g = c.getContext('2d'); g.fillStyle = s.wall; g.fillRect(0, 0, W, H);
    var art = WT.plan.picture(img, p, Object.assign({}, WT.plan.room(p), { show: 'painted' }));
    g.globalAlpha = faint || 1; g.drawImage(art, x, y, w, h); g.globalAlpha = 1;
    g.strokeStyle = WT.isDark(s.wall) ? 'rgba(255,255,255,.55)' : 'rgba(42,37,34,.45)'; g.lineWidth = Math.max(1, W / 700); g.setLineDash([W / 90, W / 130]); g.strokeRect(x, y, w, h); g.setLineDash([]);
    return c;
  }

  /* ------------------------------------------------------------------ marks */
  /* "12 cm left of the left edge, 5 cm below the top edge": what you measure with a tape. m in metres from the middle. */
  MP.where = function (m, w, h, u) {
    function L(v) { return WT.plan.len(Math.abs(v) * 100, u); }
    if (Math.abs(m.y - h / 2) < 0.0025) { var top = 'level with its top edge'; }
    var l = m.x + w / 2, r = m.x - w / 2, t = h / 2 - m.y, b = -h / 2 - m.y, out = [];
    out.push(l < 0 ? L(l) + ' left of the picture\'s left edge' : r > 0 ? L(r) + ' right of its right edge' : L(l) + ' in from its left edge');
    out.push(top ? top : t < 0 ? L(t) + ' above its top edge' : b > 0 ? L(b) + ' below its lower edge' : L(t) + ' down from its top edge');
    return out.join(', ');
  };
  MP.marks = function (el, p, o) {
    o = o || {};
    return WT.loadImage(p.image).then(function (img) {
      var z = WT.sizeCm(p), w = z.w / 100, h = z.h / 100, u = WT.settings(p.settings).unit, hold = p.hold || {}, marks = (hold.marks || []).map(function (m) { return Object.assign({}, m); });
      var fixed = hold.by === 'touch' && marks.length > 0, changed = null, view = null, drag = null, shape = WT.bend.shape(WT.settings(p.settings).bend), says = null, tmr = 0, dirty = false;
      if (p.crew) fixed = true;
      el.innerHTML = '<div class="wl-map"></div>'; var box = el.firstChild;
      function frame() {   // the wall that is shown: the picture, some wall round it, and every mark
        var g = Math.max(0.18, Math.max(w, h) * 0.13), x0 = -w / 2 - g, x1 = w / 2 + g, y0 = -h / 2 - g, y1 = h / 2 + g;
        marks.forEach(function (m) { x0 = Math.min(x0, m.x - g * 0.5); x1 = Math.max(x1, m.x + g * 0.5); y0 = Math.min(y0, m.y - g * 0.5); y1 = Math.max(y1, m.y + g * 0.5); });
        view = { x: x0, y: y1, w: x1 - x0, h: y1 - y0 };
      }
      function draw() {
        frame(); var W = 1200, k = W / view.w, H = Math.round(view.h * k), c = wallCanvas(img, p, W, H, (-w / 2 - view.x) * k, (view.y - h / 2) * k, w * k, h * k, 0.92);
        c.className = 'wl-cv'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'The picture on its wall with ' + UI.plural(marks.length, 'mark') + '. The list beside it says where each one is.');
        var old = box.querySelector('canvas'); if (old) old.replaceWith(c); else box.insertBefore(c, box.firstChild);
        box.style.aspectRatio = W + ' / ' + H; box.style.setProperty('--wl-ratio', W / H); handles();
      }
      function handles() {
        var had = document.activeElement && document.activeElement.getAttribute && box.contains(document.activeElement) ? document.activeElement.getAttribute('data-i') : null;
        box.querySelectorAll('.wl-mark').forEach(function (b) { b.remove(); });
        marks.forEach(function (m, i) {
          var b = document.createElement('button'); b.type = 'button'; b.className = 'wl-mark'; b.disabled = fixed; b.setAttribute('data-i', i);
          b.innerHTML = '<i aria-hidden="true"></i><span>' + WT.marks.NAMES[i] + '</span>'; b.setAttribute('aria-label', 'Mark ' + WT.marks.NAMES[i] + ', ' + MP.where(m, w, h, u) + '. ' + (fixed ? 'Measured in the headset.' : 'Drag it, or use the arrow keys.'));
          place(b, m); box.appendChild(b);
        });
        if (had != null) { var f = box.querySelector('[data-i="' + had + '"]'); if (f) f.focus({ preventScroll: true }); }
      }
      function place(b, m) { b.style.left = (m.x - view.x) / view.w * 100 + '%'; b.style.top = (view.y - m.y) / view.h * 100 + '%'; b.classList.toggle('l', (m.x - view.x) / view.w > 0.86); }
      function flush() {
        clearTimeout(tmr); if (!dirty) return; dirty = false;
        WT.store.update(p.id, { hold: JSON.parse(ctl.hold()) }).then(function () { if (says) says('Saved'); }, function (e) { dirty = true; if (says) says('Not saved'); UI.toast('The marks were not saved: ' + ((e && e.message) || e), 'error'); });
      }
      function tell(final) { if (final && p.id && !p.crew) { dirty = true; if (says) says('Saving…'); clearTimeout(tmr); tmr = setTimeout(flush, 700); } if (changed) changed(!!final); }
      function put(i, x, y) { var m = marks[i]; m.x = Math.round(Math.max(view.x + 0.01, Math.min(view.x + view.w - 0.01, x)) * 1000) / 1000; m.y = Math.round(Math.max(view.y - view.h + 0.01, Math.min(view.y - 0.01, y)) * 1000) / 1000; }
      box.addEventListener('pointerdown', function (e) {
        var b = e.target.closest('.wl-mark'); if (!b || fixed || e.button > 0) return;
        e.preventDefault(); b.focus({ preventScroll: true }); drag = { b: b, i: +b.getAttribute('data-i'), id: e.pointerId }; try { b.setPointerCapture(e.pointerId); } catch (x) { /* old browsers */ }
      });
      box.addEventListener('pointermove', function (e) {
        if (!drag || e.pointerId !== drag.id) return;
        var r = box.getBoundingClientRect(); put(drag.i, view.x + (e.clientX - r.left) / r.width * view.w, view.y - (e.clientY - r.top) / r.height * view.h); place(drag.b, marks[drag.i]); drag.moved = true;
      });
      function up(e) { if (drag && e.pointerId === drag.id) { var m = drag.moved; drag = null; if (m) { draw(); tell(true); } } }
      box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
      box.addEventListener('keydown', function (e) {
        var b = e.target.closest('.wl-mark'), d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!b || !d || fixed) return;
        e.preventDefault(); var i = +b.getAttribute('data-i'), st = e.shiftKey ? 0.1 : 0.01; put(i, marks[i].x + d[0] * st, marks[i].y + d[1] * st); place(b, marks[i]);
        clearTimeout(box._k); box._k = setTimeout(function () { draw(); tell(true); }, 500);
      });
      draw();
      var ctl = {
        /* what the page shows: {marks: [{letter, name, where}], ok, warn, expect (words), fixed, note} */
        info: function () {
          var l = WT.marks.layout(marks, w, h), was = hold.width_cm, note = [];
          if (was && Math.abs(was - z.w) > 0.5 && marks.length) note.push('The picture was ' + WT.plan.len(was, u) + ' wide when these marks were saved and is ' + WT.plan.len(z.w, u) + ' now. The marks still find the place; the size is the new one.');
          if (shape && marks.length) note.push('This wall is set as ' + ({ corner: 'a corner', column: 'a column', slope: 'a slope' })[shape.kind] + '. Put every mark on the part of the wall where the middle of the picture is.');
          return JSON.stringify({ marks: marks.map(function (m, i) { return { i: i, letter: WT.marks.NAMES[i], name: m.name === WT.marks.NAMES[i] ? '' : m.name || '', where: MP.where(m, w, h, u) }; }), ok: l.ok, warn: marks.length ? l.warn : [],
            expect: l.expect == null ? '' : 'about ' + Math.max(1, Math.round(l.expect)) + ' mm', fixed: fixed, note: note.join(' '), most: marks.length >= WT.marks.MAX });
        },
        changed: function (fn) { changed = fn; }, saved: function (fn) { says = fn; },
        suggest: function () { marks = WT.marks.suggest(w, h); fixed = false; draw(); tell(true); },
        add: function () { if (marks.length >= WT.marks.MAX) return; marks.push({ x: Math.round((marks.length % 2 ? w * 0.2 : -w * 0.2) * 1000) / 1000, y: Math.round((h / 2 + 0.06) * 1000) / 1000, z: 0, name: '' }); fixed = false; draw(); tell(true); },
        remove: function (i) { marks.splice(i, 1); draw(); tell(true); },
        rename: function (i, name) { if (marks[i]) marks[i].name = String(name || '').slice(0, 40); tell(true); },
        free: function () { fixed = false; hold = Object.assign({}, hold, { by: 'tape' }); handles(); tell(false); },
        hold: function () { return JSON.stringify(marks.length ? Object.assign({ marks: marks, by: fixed ? 'touch' : 'tape', width_cm: Math.round(z.w * 10) / 10, rot: hold.rot || 0 }, fixed ? { up: hold.up, fit: hold.fit } : {}) : {}); },
        project: function () { return p; }, destroy: function () { clearTimeout(box._k); flush(); el.innerHTML = ''; }
      };
      return ctl;
    });
  };
  MP.marksId = function (el, id) { return WT.store.get(id).then(function (p) { return MP.marks(el, p); }); };

  /* ------------------------------------------------------------------ ladder zones */
  MP.zonesId = function (el, id) { return WT.store.get(id).then(function (p) { return MP.zones(el, p); }); };
  MP.zones = function (el, p) {
    return WT.loadImage(p.image).then(function (img) {
      var z = WT.sizeCm(p), u = WT.settings(p.settings).unit, press = null, W = 1200, H = Math.round(W * z.h / z.w), base = wallCanvas(img, p, W, H, 0, 0, W, H), cv = WT.canvas(W, H), pl = null, tmr = 0, pend = null, says = null;
      if (H > W * 1.6) { H = Math.round(W * 1.6); W = Math.round(H * z.w / z.h); base = wallCanvas(img, p, W, H, 0, 0, W, H); cv = WT.canvas(W, H); }
      cv.className = 'wl-cv wl-zones'; cv.setAttribute('role', 'img'); el.innerHTML = ''; el.appendChild(cv);
      function at() { var n = WT.ladder.next(WT.zones.plan(p), p.painted || {}); return n ? n.key : ''; }
      function draw() { var g = cv.getContext('2d'); g.drawImage(base, 0, 0); pl = WT.zones.draw(g, 0, 0, W, H, p, { done: p.painted || {}, at: at() }); cv.setAttribute('aria-label', 'The picture split into ' + UI.plural(pl.zones.length, 'zone') + '. The list beside it says the same.'); }
      cv.addEventListener('click', function (e) {
        var r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * z.w, y = (e.clientY - r.top) / r.height * z.h;
        var hit = pl.zones.filter(function (q) { return x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h; })[0]; if (hit && press) press(hit.key);
      });
      function flush() {
        clearTimeout(tmr); tmr = 0; if (!pend) return; var s = pend; pend = null;
        WT.store.update(p.id, { settings: { ladder: s } }).then(function () { if (says) says('Saved'); }, function (e) { if (says) says(''); UI.toast('That change was not saved: ' + ((e && e.message) || e), 'error'); });
      }
      draw();
      return {
        info: function () {
          var done = p.painted || {}, o = WT.ladder.opts(WT.settings(p.settings).ladder, WT.plan.facts(p).bottom), a = at(), n = pl.zones.filter(function (q) { return done[q.key]; }).length;
          return JSON.stringify({ unit: u, title: p.title, size: WT.fmtSize(p), crew: !!p.crew, opts: o, places: pl.places, moves: pl.moves, top: WT.plan.len(pl.top, u), high: pl.high > 0, done: n, total: pl.zones.length,
            zones: pl.zones.map(function (q) { return { key: q.key, name: WT.zones.name(q), ladder: q.ladder, on: !!done[q.key], next: q.key === a, when: done[q.key] || 0,
              where: 'from ' + WT.plan.len(q.x, u) + ' to ' + WT.plan.len(q.x + q.w, u) + ' from the left, ' + WT.plan.len(q.from, u) + ' to ' + WT.plan.len(q.to, u) + ' above the floor' }; }) });
        },
        pressed: function (fn) { press = fn; }, saved: function (fn) { says = fn; },
        patch: function (q) {
          if (typeof q === 'string') q = JSON.parse(q);
          var l = Object.assign({}, WT.settings(p.settings).ladder, q); p.settings = Object.assign({}, p.settings, { ladder: l }); draw(); pend = l; if (says) says('Saving…'); clearTimeout(tmr); tmr = setTimeout(flush, 700);
        },
        tick: function (key, on) { var s = WT.finish(p, key, on); draw(); return s.then(function () { draw(); return true; }, function () { draw(); return false; }); },
        destroy: function () { flush(); el.innerHTML = ''; }
      };
    });
  };

  MP.save = function (dataUrl, name) {
    var s = atob(String(dataUrl).split(',')[1]), a = new Uint8Array(s.length), i; for (i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    WT.room.save(new Blob([a], { type: 'image/jpeg' }), name);
  };

  /* ------------------------------------------------------------------ before and after */
  MP.compare = function (el, before, after, title) {
    el.innerHTML = '<div class="wl-cmp"><img alt="' + esc('The wall with the design: ' + (title || '')) + '" src="' + esc(after) + '"><img class="b" alt="The wall as it is now" src="' + esc(before) + '"><i aria-hidden="true"></i></div>' +
      '<label class="wl-cmpr"><span>Now</span><input class="ui-range" type="range" min="0" max="100" value="35" aria-label="How much of the wall as it is now you see"><span>With the design</span></label>';
    var box = el.firstChild, r = el.querySelector('input'), on = false;
    function set(v) { box.style.setProperty('--wl-at', (100 - v) + '%'); }
    r.value = 65; set(65); r.addEventListener('input', function () { set(+r.value); });
    function from(e) { var b = box.getBoundingClientRect(); r.value = 100 - Math.max(0, Math.min(100, (e.clientX - b.left) / b.width * 100)); set(+r.value); }
    box.addEventListener('pointerdown', function (e) { on = true; try { box.setPointerCapture(e.pointerId); } catch (x) { /* fine */ } from(e); });
    box.addEventListener('pointermove', function (e) { if (on) from(e); });
    box.addEventListener('pointerup', function () { on = false; }); box.addEventListener('pointercancel', function () { on = false; });
  };

  /* ------------------------------------------------------------------ the landing page: next morning */
  /* room = the controller of the 3D room (wt-nd.js). The sums are the real ones; the unsteady hand is made up, and it says so. */
  MP.night = function (el, room) {
    var host = document.createElement('div'); host.className = 'wl-night'; el.appendChild(host);
    var still = matchMedia('(prefers-reduced-motion: reduce)').matches, alive = true, raf = 0, on = false, home = null, was = null, marks = [], hit = [], off = null, look = 'door', tmr = 0;
    var NIGHT = { x: 14, y: -7, tilt: -0.035 };
    function bar(text, btn) { host.querySelector('.wl-nbar').innerHTML = (text ? '<p role="status">' + text + '</p>' : '') + (btn ? '<button type="button" class="ui-btn sm" data-n="' + btn[0] + '">' + btn[1] + '</button>' : ''); }
    host.innerHTML = '<div class="wl-nbar"></div>'; bar('', ['go', UI.icon('moon') + 'Stop for the night']);
    function ready() { return room.screen(1, 1); }
    function place() {
      if (!alive || !on) return;
      host.querySelectorAll('.wl-mark').forEach(function (b, i) { var q = room.screen(home.x + marks[i].x * 100, home.y + marks[i].y * 100); b.hidden = !q; if (q) { b.style.left = q[0] + 'px'; b.style.top = q[1] + 'px'; } });
      raf = requestAnimationFrame(place);
    }
    function hang(k) { room.patch({ x: home.x + off.x * k, y: home.y + off.y * k }, true); room.tilt(off.tilt * k); }
    function glide(from, to, ms, then) {
      if (still) { hang(to); then(); return; }
      var t0 = performance.now(); (function step() { if (!alive || !on) return; var t = Math.min(1, (performance.now() - t0) / ms), e = 1 - Math.pow(1 - t, 3); hang(from + (to - from) * e); if (t < 1) requestAnimationFrame(step); else then(); })();
    }
    function start() {
      if (!ready()) { bar('The 3D room is still loading. Try again in a moment.', ['go', 'Try again']); return; }
      var r = room.room(), p = room.project(), z = WT.sizeCm(p), w = z.w / 100, h = z.h / 100, g = 0.09; look = room.viewName();
      was = { person: r.person, marks: r.marks, light: r.light, x: r.x, y: r.y }; home = { x: r.x, y: r.y }; off = NIGHT; hit = []; on = true;
      marks = [[-w / 2 - g, h * 0.1], [w / 2 + g, h * 0.16], [w / 2 + g, -h * 0.32], [-w / 2 - g, -h * 0.42]].map(function (q, i) { return { x: q[0], y: q[1], z: 0, name: WT.marks.NAMES[i] }; });
      room.patch({ person: 0, marks: false, light: 'lamp' }, true); room.view('front');
      host.querySelectorAll('.wl-mark').forEach(function (b) { b.remove(); });
      marks.forEach(function (m, i) { var b = document.createElement('button'); b.type = 'button'; b.className = 'wl-mark'; b.disabled = true; b.setAttribute('data-i', i); b.innerHTML = '<i aria-hidden="true"></i><span>' + m.name + '</span>'; b.setAttribute('aria-label', 'Touch mark ' + m.name); host.appendChild(b); });
      place(); bar('Four bits of tape stay on the wall. You touched each one before you stopped.');
      clearTimeout(tmr); tmr = setTimeout(function () {
        room.patch({ light: 'morning' }, true);
        glide(0, 1, 900, function () { host.querySelectorAll('.wl-mark').forEach(function (b) { b.disabled = false; }); bar('Next morning the headset has lost its place. <b>Touch your four marks.</b>'); });
      }, still ? 400 : 2200);
    }
    function touch(b) {
      var i = +b.getAttribute('data-i'); if (hit.some(function (q) { return q.i === i; })) return;
      function shake() { return (Math.random() - 0.5) * 0.005; }
      hit.push({ i: i, p: [marks[i].x + shake(), marks[i].y + shake(), shake()] }); b.classList.add('on'); b.setAttribute('aria-pressed', 'true');
      if (hit.length < 4) { bar('<b>' + hit.length + ' of 4.</b> Touch the others.'); return; }
      var s = hit.slice().sort(function (a, c) { return a.i - c.i; }), r = WT.marks.check(marks, s.map(function (q) { return q.p; }), {});
      glide(1, 0, 900, function () { bar('Back in its place: every mark fits within <b>' + Math.max(1, Math.ceil(r.worst)) + ' mm</b>. We made up the unsteady hand, the sums are the real ones.', ['end', 'Done']); });
    }
    function end() {
      if (!on) return; on = false; cancelAnimationFrame(raf); clearTimeout(tmr); room.tilt(0); if (was) room.patch(was); room.view(look);
      host.querySelectorAll('.wl-mark').forEach(function (b) { b.remove(); }); bar('', ['go', UI.icon('moon') + 'Stop for the night']);
    }
    host.addEventListener('click', function (e) {
      var b = e.target.closest('[data-n]'); if (b) { if (b.getAttribute('data-n') === 'go') start(); else end(); return; }
      b = e.target.closest('.wl-mark'); if (b && !b.disabled) touch(b);
    });
    return { end: end, active: function () { return on; }, destroy: function () { alive = false; on = false; cancelAnimationFrame(raf); clearTimeout(tmr); host.remove(); } };
  };
})();
