/* wt-tools.js: helpers for the painting day that every way onto the wall shares (headset, practice room, projector, lightbox, print):
   - WT.only: one paint colour at a time, the same colours as the paint list. WT.only.canvas(art, img, p, hex) keeps the drawn
     lines of that colour's area and fills it lightly; WT.only.rows(img, p) is the list; the choice is remembered per project.
   - WT.zones: ladder zones drawn over a picture (the sums are WT.ladder in wt-wall.js)
   - WT.finish(p, key, on): tick a colour ("#c4552d") or a zone ("z:0,1") as finished, on the server or on this device
   - WT.rest: the break timer. Off until somebody turns it on; it counts headset time, or time with a projector page open. */
(function () {
  'use strict';
  var WT = window.WT = window.WT || {}, O = WT.only = {}, Z = WT.zones = {}, R = WT.rest = {};

  /* ------------------------------------------------------------------ one colour */
  O.rows = function (img, p) { return WT.plan.list(WT.plan.colours(img, p).colours, p).rows.filter(function (r) { return !r.skip; }); };
  O.get = function (id) { return UI.store.get('only.' + id, '') || ''; };
  O.set = function (id, hex) { UI.store.set('only.' + id, hex || ''); };
  O.name = function (r) { return r.no + (r.name ? '. ' + r.name : '. ' + r.hex); };
  /* The next colour in the list that isn't finished yet (any other one when all are). d = 1 forward, -1 back. */
  O.step = function (rows, hex, d, painted) {
    if (!rows.length) return '';
    var at = rows.map(function (r) { return r.hex; }).indexOf(hex), k, i;
    for (k = 1; k <= rows.length; k++) { i = ((at < 0 && d < 0 ? 0 : at) + d * k + rows.length * 2) % rows.length; if (!(painted || {})[rows[i].hex]) return rows[i].hex; }
    return rows[((at < 0 ? -1 : at) + d + rows.length) % rows.length].hex;
  };
  var maskMemo = null;
  function mask(img, p, hex) {
    var q = WT.plan.colours(img, p), n = -1; q.colours.forEach(function (c, i) { if (c.hex === hex) n = i; });
    if (n < 0) return null;
    if (maskMemo && maskMemo.q === q && maskMemo.n === n) return maskMemo;
    var w = q.w, h = q.h, c = WT.canvas(w, h), g = c.getContext('2d'), id = g.createImageData(w, h), t = q.colours[n].rgb, i;
    for (i = 0; i < q.map.length; i++) if (q.map[i] === n) { id.data[i * 4] = t[0]; id.data[i * 4 + 1] = t[1]; id.data[i * 4 + 2] = t[2]; id.data[i * 4 + 3] = 255; }
    g.putImageData(id, 0, 0);
    // a hair wider than the area, so the line round it stays
    var wide = WT.canvas(w, h), G = wide.getContext('2d'), r = Math.max(2, Math.round(Math.max(w, h) / 160)), a;
    for (a = 0; a < 12; a++) G.drawImage(c, Math.cos(a * Math.PI / 6) * r, Math.sin(a * Math.PI / 6) * r);
    G.drawImage(c, 0, 0);
    maskMemo = { q: q, n: n, area: c, wide: wide, hex: hex };
    return maskMemo;
  }
  /* art = the processed picture (any look). Returns a new canvas of the same size, or art itself when the colour is unknown.
     o.fill: how strongly the area is filled (0 = lines only). Pale and dark colours both get a clear edge. */
  O.canvas = function (art, img, p, hex, o) {
    var m = hex && mask(img, p, hex); if (!m) return art;
    var w = art.width, h = art.height, c = WT.canvas(w, h), g = c.getContext('2d'), fill = o && o.fill != null ? o.fill : 0.55;
    g.drawImage(art, 0, 0); g.globalCompositeOperation = 'destination-in'; g.drawImage(m.wide, 0, 0, w, h);
    g.globalCompositeOperation = 'destination-over';
    if (fill) { g.globalAlpha = fill; g.drawImage(m.area, 0, 0, w, h); g.globalAlpha = 1; }
    if (o && o.edge === false) return c;
    var e = WT.canvas(w, h), G = e.getContext('2d'), k = Math.max(1.5, Math.max(w, h) / 700), a;   // the outline of the area itself
    for (a = 0; a < 8; a++) G.drawImage(m.area, Math.cos(a * Math.PI / 4) * k, Math.sin(a * Math.PI / 4) * k, w, h);
    G.globalCompositeOperation = 'source-in'; G.fillStyle = (o && o.line) || WT.settings(p.settings).color; G.fillRect(0, 0, w, h);
    G.globalCompositeOperation = 'destination-out'; G.drawImage(m.area, 0, 0, w, h);
    g.drawImage(e, 0, 0); g.globalCompositeOperation = 'source-over';
    return c;
  };

  /* ------------------------------------------------------------------ finished colours and zones */
  WT.finish = function (p, key, on) {
    var was = Object.assign({}, p.painted || {}), now = Object.assign({}, was);
    if (on) now[key] = now[key] || Math.round(Date.now() / 1000); else delete now[key];
    p.painted = now;   // on screen at once; put back when the save fails
    var save = WT.isDevice(p.id) ? WT.store.painted(p.id, key, on) : p.id ? UI.apiQuiet('mark_wall', p.id, key, !!on).then(function (r) { return r.painted; }) : Promise.resolve(now);
    return save.then(function (all) { if (all) p.painted = all; return p.painted; }, function (e) { p.painted = was; UI.toast('That tick was not saved: ' + ((e && e.message) || e), 'error'); throw e; });
  };

  /* ------------------------------------------------------------------ ladder zones */
  Z.plan = function (p) {
    var z = WT.sizeCm(p), s = WT.settings(p.settings);
    return WT.ladder.plan(z.w, z.h, WT.ladder.opts(s.ladder, WT.plan.facts(p).bottom));
  };
  Z.name = function (z) { return z.ladder ? 'Ladder ' + z.place + (+z.key.split(',')[1] ? ', level ' + (+z.key.split(',')[1] + 1) : '') : 'Floor ' + (+z.key.slice(2) + 1); };
  /* o: {done: {key: time}, at: key of the zone being painted, ink, labels} */
  Z.draw = function (g, X, Y, W, H, p, o) {
    var pl = Z.plan(p), s = WT.sizeCm(p), kx = W / s.w, ky = H / s.h, lw = Math.max(1.5, Math.min(W, H) / 260), done = o.done || {}, ink = o.ink || '#ffb347';
    g.save(); g.lineJoin = 'round';
    pl.zones.forEach(function (z) {
      var x = X + z.x * kx, y = Y + z.y * ky, w = z.w * kx, h = z.h * ky, on = !!done[z.key], cur = o.at === z.key;
      if (on) { g.fillStyle = 'rgba(47, 143, 100, .38)'; g.fillRect(x, y, w, h); }
      else if (o.at && !cur) { g.fillStyle = 'rgba(20, 18, 16, .30)'; g.fillRect(x, y, w, h); }
      g.setLineDash(z.ladder ? [] : [lw * 5, lw * 4]); g.lineWidth = lw * (cur ? 2.6 : 1); g.strokeStyle = cur ? ink : 'rgba(255, 255, 255, .9)'; g.strokeRect(x + lw, y + lw, w - lw * 2, h - lw * 2);
      g.setLineDash([]); g.lineWidth = lw * 0.5; g.strokeStyle = 'rgba(20, 18, 16, .7)'; g.strokeRect(x + lw, y + lw, w - lw * 2, h - lw * 2);
      if (o.labels === false) return;
      var t = (on ? '✓ ' : '') + Z.name(z), fs = Math.max(11, Math.min(W / 32, w / (t.length * 0.62), h * 0.4)), tw;
      g.font = '700 ' + fs + 'px Inter, Arial, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; tw = g.measureText(t).width;
      g.fillStyle = 'rgba(24, 21, 19, .82)'; var ly = y + h - lw * 2 - fs * 1.55;   // bottom left: the grid's own names sit top left
      g.fillRect(x + lw * 2, ly, tw + fs * 0.9, fs * 1.55); g.fillStyle = '#fff'; g.fillText(t, x + lw * 2 + fs * 0.45, ly + fs * 0.82);
    });
    g.restore();
    return pl;
  };

  /* ------------------------------------------------------------------ breaks */
  /* Meta's own words for Quest 3 (health and safety page, checked 27 December 2026): start with at most 30 minutes of use plus
     a break of 15 minutes. */
  R.SOURCE = 'https://www.meta.com/legal/quest/health-and-safety-warnings/quest-3/';
  R.EVERY = [0, 20, 30, 45]; R.LONG = 15;
  var run = { used: 0, last: 0, rest: 0, told: 0, chip: null, timer: 0, where: '', saved: 0 };
  R.every = function () { var v = +UI.store.get('rest_every', 0); return R.EVERY.indexOf(v) >= 0 ? v : 0; };
  R.set = function (min) { UI.store.set('rest_every', min); run.used = 0; run.told = 0; run.rest = 0; keep(); draw(); };
  function keep() { UI.store.set('rest_now', { used: Math.round(run.used), at: Date.now(), rest: run.rest }); }
  (function () {   // a reload or the next page carries on; away for a whole break = rested
    var o = UI.store.get('rest_now', null);
    if (o && Date.now() - o.at < R.LONG * 60000) { run.used = +o.used || 0; run.rest = +o.rest || 0; }
  })();
  R.left = function () { return R.every() ? Math.max(0, R.every() * 60 - run.used) : null; };      // seconds of painting left
  R.resting = function () { return run.rest > Date.now() ? Math.ceil((run.rest - Date.now()) / 1000) : 0; };
  R.label = function () { var l = R.left(); return !R.every() ? 'Break timer off' : R.resting() ? 'Resting: ' + clock(R.resting()) : l ? 'Break in ' + Math.max(1, Math.ceil(l / 60)) + ' min' : 'Break is due'; };
  function clock(s) { return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  /* dt seconds of use. say(text) is called when a break is due, and again every two minutes. */
  R.use = function (dt, say) {
    if (!R.every() || !(dt > 0)) return;
    var was = R.left(); run.used += dt; run.rest = 0;
    if (Math.abs(run.used - run.saved) > 10) { run.saved = run.used; keep(); }
    if (was > 300 && R.left() <= 300 && R.every() > 5) say('Five more minutes, then a break. Finish the line you are on.');
    if (!R.left() && run.used - run.told > 120) { run.told = run.used; say('Time for a break: ' + R.every() + ' minutes of work. Take ' + R.LONG + ' minutes off' + (run.where === 'xr' ? ', without the headset.' : '.')); }
  };
  R.pause = function () { if (!R.every()) return; run.rest = Date.now() + R.LONG * 60000; run.used = 0; run.told = 0; keep(); draw(); };
  R.where = function (w) { run.where = w; };
  /* The small clock on a projector or practice page (nothing is shown while the timer is off). Returns a stop function. */
  R.watch = function (host) {
    run.where = 'screen'; run.last = Date.now();
    var c = run.chip = document.createElement('button'); c.type = 'button'; c.className = 'wl-rest'; host.appendChild(c);
    c.addEventListener('click', function () { if (R.resting()) { run.rest = 0; run.used = 0; keep(); } else R.pause(); draw(); });
    draw();
    var t = setInterval(function () {
      var n = Date.now(), dt = Math.min(2, (n - run.last) / 1000), was = run.wasRest; run.last = n; run.wasRest = R.resting() > 0;
      if (was && !run.wasRest) { run.rest = 0; UI.toast('Break over. Look at the whole wall from a few steps back before you go on.', 'ok'); }
      if (run.where === 'screen' && document.visibilityState === 'visible' && !R.resting()) R.use(dt, function (m) { UI.toast(m); });
      draw();
    }, 1000);
    return function () { clearInterval(t); c.remove(); if (run.chip === c) run.chip = null; };
  };
  function draw() {
    var c = run.chip; if (!c) return;
    c.hidden = !R.every(); c.classList.toggle('due', R.left() === 0 && !R.resting());
    var t = R.label(); if (c.textContent !== t) { c.textContent = t; c.setAttribute('aria-label', t + '. ' + (R.resting() ? 'Press to go on working now' : 'Press to take a ' + R.LONG + ' minute break now')); }
  }
  R.LADDER = 'Never wear the headset on a ladder, a scaffold, stairs or near an edge. Trace what you can reach from the floor; for the rest use marks, a grid or a projector.';
})();
