/* wt-wall.js: the sums about the wall itself. No drawing, no server, no headset; loaded after wt-plan.js.
   Checked in tools/testing/test_wall.mjs (node) with hand-made cases and thousands of random ones with measuring noise.
   - WT.marks: 3 to 6 small marks on the wall bring the picture back to its place.
       check(saved, touched, o)  the best move without any scaling (rotation + shift, Horn's quaternion method) from the saved
                                 marks to the touched ones, the error of every mark in millimetres, and what is wrong when it
                                 does not fit: a mark that moved, two marks touched in the wrong order, the wrong wall
       layout(marks, w, h)       before saving: are the marks good enough? (too close together, nearly in one line, alike)
       flat(points, dots)        without a headset: dots dragged onto the real marks -> the picture's four corners
       suggest(w, h)             four places just outside the picture
   - WT.bend: a corner, a column or a slope. The picture is folded or rolled, never stretched: sizes along the wall stay true.
   - WT.ladder: the wall split into zones you can reach, in an order with few ladder moves
   - WT.cost: headset, rented projector or own projector, by number of murals a year
   Lengths are metres in marks and bend, centimetres in ladder. */
(function () {
  'use strict';
  var WT = window.WT = window.WT || {};
  var M = WT.marks = {}, B = WT.bend = {}, L = WT.ladder = {}, C = WT.cost = {};
  M.MIN = 3; M.MAX = 6;
  M.GOOD = 10; M.FAIR = 20;        // mm: the worst mark up to here = good / usable; above = something is wrong
  M.TOUCH = 3;                     // mm: how exactly a controller tip can touch a mark (typical, each time)
  M.NAMES = ['A', 'B', 'C', 'D', 'E', 'F'];

  /* ------------------------------------------------------------------ small vector helpers (arrays of 3) */
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function mean(p) { var s = [0, 0, 0]; p.forEach(function (v) { s = add(s, v); }); return s.map(function (v) { return v / p.length; }); }
  function dist(a, b) { return len(sub(a, b)); }
  M.vec = function (m) { return Array.isArray(m) ? m : [m.x, m.y, m.z || 0]; };

  /* Eigenvalues (largest first) and vectors of a small symmetric matrix: Jacobi rotations. */
  function eigen(A) {
    var n = A.length, a = A.map(function (r) { return r.slice(); }), V = A.map(function (r, i) { return r.map(function (x, j) { return i === j ? 1 : 0; }); });
    for (var sweep = 0; sweep < 60; sweep++) {
      var off = 0, i, j, k;
      for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) off += a[i][j] * a[i][j];
      if (off < 1e-26) break;
      for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) {
        if (Math.abs(a[i][j]) < 1e-18) continue;
        var th = (a[j][j] - a[i][i]) / (2 * a[i][j]), t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (k = 0; k < n; k++) { var x = a[k][i], y = a[k][j]; a[k][i] = c * x - s * y; a[k][j] = s * x + c * y; }
        for (k = 0; k < n; k++) { x = a[i][k]; y = a[j][k]; a[i][k] = c * x - s * y; a[j][k] = s * x + c * y; }
        for (k = 0; k < n; k++) { x = V[k][i]; y = V[k][j]; V[k][i] = c * x - s * y; V[k][j] = s * x + c * y; }
      }
    }
    var order = a.map(function (r, q) { return q; }).sort(function (p, q) { return a[q][q] - a[p][p]; });
    return order.map(function (q) { return { value: a[q][q], vector: V.map(function (r) { return r[q]; }) }; });
  }
  /* How the points spread: rms distance along their three main directions, in metres. */
  M.spread = function (pts) {
    var p = pts.map(M.vec), c = mean(p), S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    p.forEach(function (v) { var d = sub(v, c); for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) S[i][j] += d[i] * d[j] / p.length; });
    var e = eigen(S);
    return { centre: c, axes: e.map(function (x) { return x.vector; }), rms: e.map(function (x) { return Math.sqrt(Math.max(0, x.value)); }) };
  };
  /* The rotation (matrix rows) and shift that bring points a closest to points b. No scaling: a wall doesn't grow overnight. */
  M.solve = function (a, b) {
    var ca = mean(a), cb = mean(b), S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    a.forEach(function (v, i) { var p = sub(v, ca), q = sub(b[i], cb); for (var r = 0; r < 3; r++) for (var s = 0; s < 3; s++) S[r][s] += p[r] * q[s]; });
    var x = S[0], y = S[1], z = S[2];
    var N = [[x[0] + y[1] + z[2], y[2] - z[1], z[0] - x[2], x[1] - y[0]],
      [y[2] - z[1], x[0] - y[1] - z[2], x[1] + y[0], z[0] + x[2]],
      [z[0] - x[2], x[1] + y[0], -x[0] + y[1] - z[2], y[2] + z[1]],
      [x[1] - y[0], z[0] + x[2], y[2] + z[1], -x[0] - y[1] + z[2]]];
    var q = eigen(N)[0].vector, l = Math.hypot(q[0], q[1], q[2], q[3]) || 1, w = q[0] / l, i = q[1] / l, j = q[2] / l, k = q[3] / l;
    var R = [[1 - 2 * (j * j + k * k), 2 * (i * j - k * w), 2 * (i * k + j * w)],
      [2 * (i * j + k * w), 1 - 2 * (i * i + k * k), 2 * (j * k - i * w)],
      [2 * (i * k - j * w), 2 * (j * k + i * w), 1 - 2 * (i * i + j * j)]];
    var T = { q: [i, j, k, w], R: R }; T.t = sub(cb, M.turn(T, ca));
    T.errs = a.map(function (v, n) { return dist(M.move(T, v), b[n]) * 1000; });
    T.worst = Math.max.apply(null, T.errs); T.rms = Math.sqrt(T.errs.reduce(function (s, e) { return s + e * e; }, 0) / T.errs.length);
    return T;
  };
  M.turn = function (T, v) { return T.R.map(function (r) { return dot(r, v); }); };
  M.move = function (T, v) { return add(M.turn(T, v), T.t); };
  /* How far off the picture's corners may be (mm, typical) when each touch is off by `touch` mm: the usual formula for
     point registration (Fitzpatrick, West and Maurer 1998), with both the saved and the new touch counted. */
  M.expect = function (marks, w, h, touch) {
    var p = marks.map(M.vec), s = M.spread(p), n = p.length, fle2 = 2 * 3 * Math.pow((touch == null ? M.TOUCH : touch) / Math.sqrt(3), 2), worst = 0;
    [[-w / 2, h / 2, 0], [w / 2, h / 2, 0], [w / 2, -h / 2, 0], [-w / 2, -h / 2, 0]].forEach(function (c) {
      var d = sub(c, s.centre), sum = 0;
      s.axes.forEach(function (ax, k) {
        var along = dot(d, ax), dk = dot(d, d) - along * along, fk = 0;
        s.rms.forEach(function (r, j) { if (j !== k) fk += r * r; });
        sum += dk / Math.max(fk, 1e-9);
      });
      worst = Math.max(worst, Math.sqrt(fle2 / n * (1 + sum / 3)));
    });
    return worst;
  };

  function orders(n) {
    var out = [];
    (function go(done, rest) { if (!rest.length) { out.push(done); return; } rest.forEach(function (v, i) { go(done.concat(v), rest.slice(0, i).concat(rest.slice(i + 1))); }); })([], Array.apply(null, Array(n)).map(function (x, i) { return i; }));
    return out;
  }
  function angle(a, b) { return Math.acos(Math.max(-1, Math.min(1, dot(a, b) / ((len(a) * len(b)) || 1)))) * 180 / Math.PI; }
  function nm(marks, i) { return (marks[i] && marks[i].name) || M.NAMES[i]; }
  function list(names) { return names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]; }

  /* saved: [{x, y, z, name}] in the picture's own frame (metres). touched: [[x, y, z]] in today's room, the same order.
     o.up: "up" in the picture's frame when the marks were saved (gravity does not change overnight, so it exposes a wrong order
     even when the marks form a regular shape). Today's up is always [0, 1, 0] in WebXR. o.eye: where your head is now, because
     you stand in front of the wall and never behind it.
     -> {state: good | fair | bad, T, errs (mm per mark), worst, rms, moved: index | null, swapped: [i, j] | null, text} */
  M.check = function (saved, touched, o) {
    o = o || {};
    var a = saved.map(M.vec), b = touched.map(M.vec), n = Math.min(a.length, b.length), all, i;
    a = a.slice(0, n); b = b.slice(0, n);
    if (n < M.MIN) return { state: 'bad', T: null, errs: [], text: 'Touch at least 3 marks.' };
    for (i = 0; i < n; i++) for (var j = i + 1; j < n; j++) if (dist(b[i], b[j]) < 0.03 && dist(a[i], a[j]) > 0.06) {
      return { state: 'bad', T: null, errs: [], text: nm(saved, i) + ' and ' + nm(saved, j) + ' were touched at the same place. Start again and touch each mark once.' };
    }
    function tilt(T) {   // degrees off upright; 180 when the picture would face into the wall (a mirrored order of a regular shape)
      if (o.eye) { var e = sub(o.eye, T.t); if (dot(e, M.turn(T, [0, 0, 1])) < -0.02) return 180; }
      return o.up ? angle(M.turn(T, o.up), [0, 1, 0]) : 0;
    }
    function result(T, state, extra) { return Object.assign({ state: state, T: T, errs: T.errs, worst: T.worst, rms: T.rms, tilt: tilt(T), moved: null, swapped: null, text: '' }, extra || {}); }
    var T = M.solve(a, b), straight = tilt(T) <= 12;
    if (straight && T.worst <= M.GOOD) return result(T, 'good', { text: 'Every mark fits within ' + Math.max(1, Math.ceil(T.worst)) + ' mm.' });
    // touched in another order? every order is tried (6 marks = 720), the one that fits must fit well and clearly better
    var best = null, second = Infinity;
    if (n <= 6) orders(n).forEach(function (p) {
      if (p.every(function (v, k) { return v === k; })) return;
      var t = M.solve(a, p.map(function (k) { return b[k]; }));
      if (tilt(t) > 12) return;
      if (!best || t.worst < best.t.worst) { if (best) second = Math.min(second, best.t.worst); best = { t: t, p: p }; } else second = Math.min(second, t.worst);
    });
    if (best && best.t.worst <= M.GOOD && (!straight || best.t.worst < T.worst / 2.5)) {
      var off = best.p.map(function (v, k) { return v !== k ? k : -1; }).filter(function (k) { return k >= 0; });
      if (second > best.t.worst + 5 || (o.up && o.eye)) return result(best.t, 'good', { swapped: off, order: best.p, text: list(off.map(function (k) { return nm(saved, k); })) + ' were touched in another order. That is sorted out: every mark fits within ' + Math.max(1, Math.ceil(best.t.worst)) + ' mm.' });
    }
    // one mark moved (tape fell off, a socket cover was changed)? leave each one out in turn
    if (n >= 4) {
      var tries = [];
      for (i = 0; i < n; i++) {
        var keep = function (v, k) { return k !== i; }, t = M.solve(a.filter(keep), b.filter(keep)), sp = M.spread(a.filter(keep));
        if (tilt(t) <= 12 && sp.rms[1] > 0.04) tries.push({ i: i, t: t });
      }
      tries.sort(function (p, q) { return p.t.worst - q.t.worst; });
      if (tries.length && tries[0].t.worst <= M.GOOD && T.worst > M.FAIR * 0.6 && (tries.length < 2 || tries[1].t.worst > tries[0].t.worst * 1.8 + 2)) {
        var k = tries[0].i, m = tries[0].t, gone = dist(M.move(m, a[k]), b[k]) * 1000;
        m.errs = a.map(function (v, x) { return dist(M.move(m, v), b[x]) * 1000; });
        return result(m, 'good', { moved: k, movedBy: gone, text: 'Mark ' + nm(saved, k) + ' is ' + Math.round(gone) + ' mm from where it was, so it was left out. The other ' + (n - 1) + ' fit within ' + Math.max(1, Math.ceil(m.worst)) + ' mm.' });
      }
    }
    if (straight && T.worst <= M.FAIR) return result(T, 'fair', { text: 'Usable, but one mark is ' + Math.round(T.worst) + ' mm off. For fine lines, touch the marks again.' });
    // say which mark looks wrong from the distances between them
    var bad = a.map(function () { return 0; }), widest = 0, pair = null;
    for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) {
      var df = Math.abs(dist(a[i], a[j]) - dist(b[i], b[j])) * 1000;
      if (df > M.GOOD) { bad[i]++; bad[j]++; }
      if (df > widest) { widest = df; pair = [i, j]; }
    }
    var top = Math.max.apply(null, bad), who = bad.filter(function (x) { return x === top; }).length === 1 ? bad.indexOf(top) : -1;
    var why = !straight && T.worst <= M.FAIR ? 'The marks fit, but the picture would hang tilted or face into the wall. They were probably touched in another order.'
      : who >= 0 && top > 1 ? 'Mark ' + nm(saved, who) + ' does not fit the others. It moved, or something else was touched.'
        : pair ? 'The distance from ' + nm(saved, pair[0]) + ' to ' + nm(saved, pair[1]) + ' is ' + Math.round(widest) + ' mm different from before.' : 'These marks do not fit.';
    return result(T, 'bad', { suspect: who >= 0 ? who : null, text: why + ' The picture was not moved. Touch the marks again, in the same order.' });
  };

  /* Before saving. w, h = the picture in metres. -> {ok, warn: [text], expect: mm at the worst corner} */
  M.layout = function (marks, w, h) {
    var p = marks.map(M.vec), warn = [], n = p.length, i, j;
    if (n < M.MIN) return { ok: false, warn: ['Three marks are the least; four are better, because then a moved one is found.'], expect: null };
    var s = M.spread(p), near = Infinity, close = null;
    for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) { var d = dist(p[i], p[j]); if (d < near) { near = d; close = [i, j]; } }
    var ex = M.expect(marks, w, h), ok = true;
    if (near < 0.08) { warn.push(nm(marks, close[0]) + ' and ' + nm(marks, close[1]) + ' are only ' + Math.round(near * 100) + ' cm apart. Put them further from each other.'); ok = false; }
    if (s.rms[1] < Math.max(0.04, s.rms[0] * 0.12)) { warn.push('The marks are nearly in one line, so the picture could tip over it. Move one well above or below the others.'); ok = ok && s.rms[1] >= 0.02; }
    else if (ex > 12) warn.push('The marks are close together for a picture this big: its far corner could be about ' + Math.round(ex) + ' mm off. Spread them out, near the corners.');
    // a regular shape fits in more than one order: gravity sorts that out in the headset, on a flat screen nothing does
    if (!warn.length && n <= 6 && orders(n).some(function (q) { return q.some(function (v, k) { return v !== k; }) && M.solve(p, q.map(function (k) { return p[k]; })).worst < 15; })) {
      warn.push('These marks form a regular shape, so it is easy to mix them up. Move one a hand-width, or write the letters beside them.');
    }
    if (n === 3) warn.push('With a fourth mark WallTracer can tell you which one moved.');
    return { ok: ok, warn: warn, expect: ex };
  };
  /* Four tape crosses just outside the picture, on purpose not a perfect rectangle. Metres from the middle of the picture. */
  M.suggest = function (w, h) {
    var g = Math.max(0.04, Math.min(0.12, Math.min(w, h) * 0.08));
    function r(v) { return Math.round(v * 1000) / 1000; }
    return [[-w / 2 - g, h / 2 - h * 0.05], [w / 2 + g, h / 2 - h * 0.22], [w / 2 - w * 0.12, -h / 2 - g], [-w / 2 - g, -h / 2 + h * 0.12]].map(function (p, i) { return { x: r(p[0]), y: r(p[1]), z: 0, name: M.NAMES[i] }; });
  };

  /* ------------------------------------------------------------------ without a headset: a projector, a tablet, a photo */
  function gauss(A, b) {
    var n = b.length, i, j, k, m = A.map(function (r, x) { return r.concat(b[x]); });
    for (i = 0; i < n; i++) {
      var p = i; for (j = i + 1; j < n; j++) if (Math.abs(m[j][i]) > Math.abs(m[p][i])) p = j;
      if (Math.abs(m[p][i]) < 1e-12) return null;
      var t = m[i]; m[i] = m[p]; m[p] = t;
      for (j = 0; j < n; j++) if (j !== i) { var f = m[j][i] / m[i][i]; for (k = i; k <= n; k++) m[j][k] -= f * m[i][k]; }
    }
    return m.map(function (r, x) { return r[n] / r[x]; });
  }
  function norm2(p) {
    var cx = 0, cy = 0, d = 0; p.forEach(function (q) { cx += q[0] / p.length; cy += q[1] / p.length; });
    p.forEach(function (q) { d += Math.hypot(q[0] - cx, q[1] - cy) / p.length; });
    var s = Math.SQRT2 / (d || 1); return { s: s, x: cx, y: cy, p: p.map(function (q) { return [(q[0] - cx) * s, (q[1] - cy) * s]; }) };
  }
  /* points: where the marks are in the picture ([u, v], 0..1 from its top left; outside the picture is fine). dots: where they
     are on the screen (px). 3 marks: a straight-on projector (parallel lines stay parallel); 4 or more: any angle.
     -> {ok, corners: [TL, TR, BR, BL] in px, errs in px, text} */
  M.flat = function (points, dots) {
    var n = Math.min(points.length, dots.length); points = points.slice(0, n); dots = dots.slice(0, n);
    if (n < 3) return { ok: false, text: 'Line up at least 3 marks.' };
    var a = norm2(points), b = norm2(dots), rows = [], rhs = [], full = n >= 4, i;
    for (i = 0; i < n; i++) {
      var u = a.p[i][0], v = a.p[i][1], x = b.p[i][0], y = b.p[i][1];
      rows.push(full ? [u, v, 1, 0, 0, 0, -u * x, -v * x] : [u, v, 1, 0, 0, 0]); rhs.push(x);
      rows.push(full ? [0, 0, 0, u, v, 1, -u * y, -v * y] : [0, 0, 0, u, v, 1]); rhs.push(y);
    }
    var k = full ? 8 : 6, A = [], R = [], r, c;
    for (r = 0; r < k; r++) { A.push([]); for (c = 0; c < k; c++) A[r].push(rows.reduce(function (s, q) { return s + q[r] * q[c]; }, 0)); R.push(rows.reduce(function (s, q, z) { return s + q[r] * rhs[z]; }, 0)); }
    var h = gauss(A, R); if (!h) return { ok: false, text: 'These marks are in one line. Use marks that form a triangle or a rectangle.' };
    if (!full) h = h.concat([0, 0]);
    var flip = false;
    function map(p) {
      var U = (p[0] - a.x) * a.s, V = (p[1] - a.y) * a.s, w = h[6] * U + h[7] * V + 1; if (w <= 0.02) flip = true;
      return [(h[0] * U + h[1] * V + h[2]) / w / b.s + b.x, (h[3] * U + h[4] * V + h[5]) / w / b.s + b.y];
    }
    var corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(map), errs = points.map(function (p, q) { var m = map(p); return Math.hypot(m[0] - dots[q][0], m[1] - dots[q][1]); });
    var turn = 0, good = true;
    for (i = 0; i < 4; i++) { var A0 = corners[i], B0 = corners[(i + 1) % 4], C0 = corners[(i + 2) % 4], z = (B0[0] - A0[0]) * (C0[1] - B0[1]) - (B0[1] - A0[1]) * (C0[0] - B0[0]); if (z <= 0) good = false; turn += z; }
    if (flip || !good) return { ok: false, errs: errs, text: 'The picture would fold over or show mirrored. Two dots are probably swapped: the letters on the screen belong on the same letters on the wall.' };
    return { ok: true, corners: corners, errs: errs, exact: n <= 4 && full || n === 3,
      text: n === 3 ? 'Lined up on 3 marks. That is right when the projector looks straight at the wall; from an angle, use 4.' : n === 4 ? 'Lined up on 4 marks. Look at a detail in the middle to be sure.' : 'Lined up on ' + n + ' marks; the worst is ' + Math.max.apply(null, errs).toFixed(1) + ' pixels off.' };
  };
  /* A mark (metres from the middle) -> [u, v] in the picture, and back. */
  M.uv = function (m, w, h) { return [m.x / w + 0.5, 0.5 - m.y / h]; };

  /* ------------------------------------------------------------------ corners, columns, slopes */
  B.KINDS = [['', 'Flat wall'], ['corner', 'Corner'], ['column', 'Column'], ['slope', 'Slope']];
  B.shape = function (s) {
    if (!s || ['corner', 'column', 'slope'].indexOf(s.kind) < 0) return null;
    function n(v, d, lo, hi) { v = parseFloat(v); return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; }
    return { kind: s.kind, at: n(s.at, 50, 0, 100), angle: n(s.angle, s.kind === 'slope' ? 45 : 90, -150, 150), round: n(s.round, 120, 30, 2000), inward: !!s.inward };
  };
  /* Where the point (x, y) of the flat picture (metres from its middle, x right, y up) sits on the shaped wall. The part with
     the picture's middle stays where it is; z is towards you. n = the direction the wall faces there.
     corner: angle 90 = an inside corner, the other wall comes towards you; -90 = round an outside corner, away from you.
     slope: the same over a level line `at` % up the picture. column: `round` = the way round it in cm. */
  B.at = function (shape, x, y, w, h) {
    var s = shape && shape.kind ? shape : null;
    if (!s) return { p: [x, y, 0], n: [0, 0, 1] };
    if (s.kind === 'column') {
      var r = s.round / 100 / (2 * Math.PI), f = x / r, k = s.inward ? 1 : -1;
      return { p: [r * Math.sin(f), y, k * r * (1 - Math.cos(f))], n: [-k * Math.sin(f), 0, Math.cos(f)] };
    }
    var up = s.kind === 'slope', size = up ? h : w, fold = (s.at / 100 - 0.5) * size, v = up ? y : x, side = fold >= 0 ? 1 : -1, d = (v - fold) * side;
    if (d <= 0) return { p: [x, y, 0], n: [0, 0, 1] };
    var a = s.angle * Math.PI / 180, V = fold + side * d * Math.cos(a), z = d * Math.sin(a), m = -side * Math.sin(a);
    return up ? { p: [x, V, z], n: [0, m, Math.cos(a)] } : { p: [V, y, z], n: [m, 0, Math.cos(a)] };
  };
  /* The lines to mark on paper and on the wall, in cm from the picture's left edge (corner, column) or lower edge (slope). */
  B.lines = function (shape, wcm, hcm) {
    if (!shape || !shape.kind) return [];
    if (shape.kind === 'corner') return [{ v: true, at: wcm * shape.at / 100, text: 'Fold here: the corner' }];
    if (shape.kind === 'slope') return [{ v: false, at: hcm * shape.at / 100, text: 'Fold here: the slope begins' }];
    var out = [], q = shape.round / 4, k;
    for (k = Math.ceil(-wcm / 2 / q); k * q <= wcm / 2 + 1e-9; k++) out.push({ v: true, at: wcm / 2 + k * q, text: k ? (Math.abs(k) * 90) + '° round' : 'Front of the column' });
    return out;
  };
  /* The same lines drawn over a picture: before folding the paper, before painting round the corner. */
  B.draw = function (g, X, Y, W, H, p, ink) {
    var sh = B.shape(WT.settings(p.settings).bend); if (!sh) return;
    var z = WT.sizeCm(p), lw = Math.max(1.5, Math.min(W, H) / 240), fs = Math.max(10, Math.min(W, H) / 34);
    g.save(); g.strokeStyle = g.fillStyle = ink || '#2563c9'; g.lineWidth = lw; g.setLineDash([lw * 6, lw * 3, lw, lw * 3]); g.font = '700 ' + fs + 'px Inter, Arial, sans-serif';
    B.lines(sh, z.w, z.h).forEach(function (l) {
      var a = l.v ? X + l.at / z.w * W : Y + H - l.at / z.h * H; g.beginPath();
      if (l.v) { g.moveTo(a, Y); g.lineTo(a, Y + H); } else { g.moveTo(X, a); g.lineTo(X + W, a); } g.stroke();
      g.save(); g.setLineDash([]); g.translate(l.v ? a + fs * 0.4 : X + fs * 0.6, l.v ? Y + H - fs * 0.8 : a - fs * 0.5); if (l.v) g.rotate(-Math.PI / 2); g.textBaseline = l.v ? 'top' : 'alphabetic';
      g.lineWidth = fs * 0.28; g.lineJoin = 'round'; g.strokeStyle = 'rgba(255,255,255,.9)'; g.strokeText(l.text, 0, 0); g.fillText(l.text, 0, 0); g.restore();
    });
    g.restore();
  };
  B.say = function (shape, wcm, hcm, fmt) {
    if (!shape || !shape.kind) return '';
    if (shape.kind === 'column') {
      var deg = Math.round(wcm / shape.round * 360);
      return deg > 360 ? 'The picture is wider than the way round this column, so it would overlap itself. Make it at most ' + fmt(shape.round) + ' wide.'
        : 'It goes ' + deg + '° round the column.' + (deg > 170 ? ' You can only see about half of it from one place.' : '');
    }
    var l = B.lines(shape, wcm, hcm)[0];
    return shape.kind === 'corner' ? 'The corner runs ' + fmt(l.at) + ' from the picture\'s left edge.' : 'The slope begins ' + fmt(l.at) + ' above the picture\'s lower edge.';
  };

  /* ------------------------------------------------------------------ ladder zones (cm) */
  /* o: {reach: how high you paint standing on the floor, span: how wide you reach from one ladder place, tall: how much height
     from one step, floor: floor to the picture's lower edge}. Columns are ladder places; you finish one place from the top
     down before the ladder moves (nothing drips on finished work), and the floor zones come last. */
  L.opts = function (s, bottom) {
    s = s || {}; function n(v, d) { return v == null || !isFinite(v) ? d : +v; }
    return { reach: n(s.reach, 190), span: n(s.span, 100), tall: n(s.tall, 80), floor: n(s.floor, Math.max(0, Math.round(bottom || 0))) };
  };
  L.plan = function (w, h, o) {
    var low = Math.max(0, Math.min(h, o.reach - o.floor)), high = h - low, out = [], c, r;
    if (high < 5) { high = 0; low = h; }                                  // a hand-width more is no reason for a ladder
    var cols = high > 0 ? Math.max(1, Math.ceil(w / o.span - 1e-6)) : 0, rows = high > 0 ? Math.max(1, Math.ceil(high / o.tall - 1e-6)) : 0;
    for (c = 0; c < cols; c++) for (r = 0; r < rows; r++) out.push({ key: 'z:' + c + ',' + r, place: c + 1, ladder: true, x: c * w / cols, w: w / cols, y: r * high / rows, h: high / rows,
      from: o.floor + h - (r + 1) * high / rows, to: o.floor + h - r * high / rows });
    if (low > 0) { var fc = Math.max(1, Math.ceil(w / Math.max(o.span, 60) - 1e-6)); for (c = 0; c < fc; c++) out.push({ key: 'f:' + c, place: 0, ladder: false, x: c * w / fc, w: w / fc, y: high, h: low, from: o.floor, to: o.floor + low }); }
    return { zones: out, places: cols, moves: Math.max(0, cols - 1), heights: rows, high: high, low: low, top: o.floor + h };
  };
  /* The zone to do next: an unfinished one at the ladder's current place first. */
  L.next = function (plan, done) { return plan.zones.filter(function (z) { return !done[z.key]; })[0] || null; };

  /* ------------------------------------------------------------------ what it costs (any currency) */
  /* o: {murals (a year), days (rental days a mural), years, headset, keep (other yearly costs of the headset), app, rent (a day), trip (fetching and
     returning, each rental), projector, lamp (yearly costs of an own projector)} -> totals over the years, the cheapest, and the
     number of murals a year from which buying a headset costs less than renting. */
  C.sums = function (o) {
    function n(k) { var v = parseFloat(o[k]); return isFinite(v) && v > 0 ? v : 0; }
    var y = Math.max(1, n('years')), m = n('murals'), each = n('days') * n('rent') + n('trip');
    var t = { headset: n('headset') + n('keep') * y + n('app'), rent: m * y * each, own: n('projector') + n('lamp') * y };
    var least = Math.min(t.headset, t.rent, t.own), win = ['rent', 'own', 'headset'].filter(function (k) { return t[k] <= least + 0.005; })[0];
    var per = {}; Object.keys(t).forEach(function (k) { per[k] = m ? t[k] / (m * y) : null; });
    var even = each > 0 ? t.headset / (each * y) : null;
    return { total: t, per: per, win: win, each: each, years: y, murals: m, even: even == null ? null : Math.ceil(even - 1e-9), evenOwn: each > 0 ? Math.ceil(t.own / (each * y) - 1e-9) : null };
  };
})();
