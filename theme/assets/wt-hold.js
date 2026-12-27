/* wt-hold.js: "Wall tools", an add-on to the tracing session in wt-screens.js (headset and practice room). It is its own file so
   the tuned tracing code stays as it is: wt-screens.js calls the hooks below, and while nobody opens Wall tools every hook hands
   back what it was given. Hooks (all through X = WT.hold.attach(api)):
     menu(list, inXR)      one extra menu button "Wall tools", or its own list while that menu is open
     run(id)               a press on one of those buttons
     select(inp)           a trigger pull, only while marks are being touched
     click(point)          the same in the practice room (a click on the wall)
     art(canvas)           the picture, or only the current colour of it, or only the current ladder zone
     overlay(g, m)         ladder zones over the picture
     shape(mesh, kx, ky)   the picture folded round a corner, a slope or a column
     handle(mesh, h, w, h) step 2's dots on the folded picture
     bent()                true while such a shape is on
     locked()              step 3 was reached: marks touched in this session follow a picture that was moved
     lost()                the saved spot was not found: point to the marks
     placed()              true once the marks put the picture back: a late answer about the old spot is ignored
     recentred()           the headset moved its zero point and nothing held the picture: this session's mark places are dropped
     busy() / sub()        marks are being touched / the line of help in the menu (and at the top of the practice room)
     intro() / summary()   the lines on the web page before and after a session
     tips(hand)            the controller labels while marks are being touched
     frame(dt) / tick(dt)  every headset frame / every frame: steady controller tip, break timer
     start(kind) / end()   a session begins / ends;  destroy()
   What it does: marks on the wall (WT.marks), one colour at a time (WT.only), ladder zones (WT.zones), bent walls (WT.bend), breaks (WT.rest). */
(function () {
  'use strict';
  var WT = window.WT = window.WT || {};
  WT.hold = {};
  WT.hold.attach = function (A) {
    var T = A.T, st = A.st, xr = A.xr, P = A.P, S = A.S, H = { menu: '', mode: '', pts: [], skip: [], gen: -1 }, X = {};
    var marks = (P.hold && P.hold.marks) || [], dots = [], tapes = [], still = {}, world = null, worldW = 0, tip = null, colour = '', zone = '', zonesOn = false, rows = null, plain = null;
    var shape = WT.bend.shape(S.bend), own = P.crew ? false : true, V = function (a) { return new T.Vector3(a[0], a[1], a[2]); }, arr = function (v) { return [v.x, v.y, v.z]; };
    function pic() { return { id: P.id, w: P.w, h: P.h, source: P.source, settings: S, painted: P.painted }; }
    function names(i) { return (marks[i] && marks[i].name) || WT.marks.NAMES[i]; }
    function size() { var w = S.width_cm / 100; return { w: w, h: w / WT.aspect({ w: P.w, h: P.h, settings: S }) }; }

    /* ------------------------------------------------------------------ the menu */
    function b(id, label, icon, o) { return Object.assign({ id: 'x-' + id, label: label, icon: icon }, o || {}); }
    X.menu = function (list, inXR) {
      if (H.mode) return touching(inXR);
      if (!H.menu) {   // one extra button, next to the last ones
        var at = list.map(function (a) { return a.id; }).indexOf('exit'); if (list.length < 24) list.splice(at < 0 ? list.length : at, 0, b('open', 'Wall tools', 'cross', { on: !!(colour || zonesOn) }));
        if (st.phase === 'place' && marks.length >= 3) list.splice(1, 0, b('find', 'Touch my marks', 'target', { primary: true }));
        return list;
      }
      var a = [], placed = st.phase !== 'place';
      if (H.menu === 'main') {
        if (placed && own) a.push(b('learn', marks.length ? 'New marks' : 'Save marks', 'cross', { primary: !marks.length }));
        if (marks.length >= 3) a.push(b('find', 'Touch my marks', 'target', { primary: true }));
        if (!inXR && placed && marks.length >= 3) a.push(b('tomorrow', 'Next morning', 'sun'));
        if (placed) {
          a.push(b('colour', 'One colour', 'palette', { on: !!colour }), b('zones', 'Ladder zones', 'layers', { on: zonesOn }));
          if (own) a.push(b('bend', 'Bent wall', 'mirror', { on: !!shape }));
        }
        a.push(b('rest', WT.rest.label(), 'clock', { on: !!WT.rest.every() }));
      } else if (H.menu === 'colour') {
        a.push(b('c-prev', 'Colour before', 'back'), b('c-next', 'Next colour', 'arrow', { primary: true }));
        if (colour) a.push(b('c-done', (P.painted || {})[colour] ? 'Not done yet' : 'Colour done', 'check'), b('c-off', 'All colours', 'image'));
      } else if (H.menu === 'zones') {
        a.push(b('z-prev', 'Zone before', 'back'), b('z-next', 'Next zone', 'arrow', { primary: true }));
        if (zone) a.push(b('z-done', (P.painted || {})[zone] ? 'Not done yet' : 'Zone done', 'check'), b('z-all', 'Whole picture', 'image'));
        a.push(b('z-off', 'Zones off', 'x'));
      } else if (H.menu === 'bend') {
        [['', 'Flat'], ['corner', 'Corner'], ['column', 'Column'], ['slope', 'Slope']].forEach(function (k) { a.push(b('b-' + (k[0] || 'flat'), k[1], 'mirror', { on: (shape ? shape.kind : '') === k[0] })); });
        if (shape) a.push(b('b-less', shape.kind === 'column' ? 'Thinner' : 'Line ' + (shape.kind === 'slope' ? 'down' : 'left'), 'back'), b('b-more', shape.kind === 'column' ? 'Thicker' : 'Line ' + (shape.kind === 'slope' ? 'up' : 'right'), 'arrow'));
        if (shape && shape.kind !== 'column') a.push(b('b-in', 'Angle +5°', 'plus'), b('b-out', 'Angle -5°', 'chevron'));
        if (shape && shape.kind === 'column') a.push(b('b-turn', shape.inward ? 'Bulges out' : 'Curves in', 'refresh'));
      }
      a.push(b('back', H.menu === 'main' ? 'Back to tracing' : 'Wall tools', 'back'));
      if (inXR) a.push({ id: 'close', label: 'Close menu', icon: 'x' }, { id: 'exit', label: 'Leave VR', icon: 'flag', danger: true });
      return a;
    };
    function touching(inXR) {
      var a = [], n = H.pts.length;
      if (H.mode === 'learn' && n >= 3) a.push(b('done', 'Done: ' + n + ' marks', 'check', { primary: true }));
      if (n) a.push(b('undo', 'Undo last', 'refresh'));
      if (H.mode === 'find' && marks.length - H.skip.length > 3) a.push(b('skip', names(next()) + ' is gone', 'x'));
      a.push(b('stop', 'Stop', 'back'));
      if (inXR) a.push({ id: 'close', label: 'Close menu', icon: 'x' });
      return a;
    }
    X.sub = function () {
      return H.mode ? guide() : H.menu === 'colour' && colour ? 'Now: ' + colourName() : H.menu === 'zones' && zone ? 'Now: ' + zoneName() : H.menu === 'bend' && shape ? WT.bend.say(shape, S.width_cm, size().h * 100, function (v) { return WT.fmtLen(v, S.unit); }) : H.menu ? 'Tools for marks, colours, ladder places and bent walls' : '';
    };

    /* ------------------------------------------------------------------ marks */
    function next() { var i = 0; while (i < marks.length && (H.skip.indexOf(i) >= 0 || H.pts.some(function (p) { return p.i === i; }))) i++; return i; }
    function guide() {
      var n = H.pts.length, how = st.mode === 'xr' ? 'Rest the controller tip on it and pull the trigger.' : 'Click it on the wall.';
      if (H.mode === 'learn') return n < 3 ? 'Mark ' + WT.marks.NAMES[n] + ': a tape cross or a socket corner. ' + how : n < WT.marks.MAX ? n + ' marks. One more is safer, or press Done.' : 'Six marks is the most. Press Done.';
      return 'Touch mark ' + names(next()) + '. ' + how;
    }
    function label(text, col) {
      var c = WT.canvas(96, 96), g = c.getContext('2d');
      g.fillStyle = 'rgba(24, 21, 19, .85)'; g.beginPath(); g.arc(48, 48, 44, 0, 7); g.fill(); g.fillStyle = col; g.font = '700 54px Inter, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 48, 51);
      var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
      var s = new T.Sprite(new T.SpriteMaterial({ map: t, depthTest: false, transparent: true })); s.scale.setScalar(0.05); s.renderOrder = 41; return s;
    }
    function dot(p, text, col) {
      var g = new T.Group(), m = new T.Mesh(new T.SphereGeometry(0.007, 14, 10), new T.MeshBasicMaterial({ color: col || 0xffe14d, depthTest: false })); m.renderOrder = 40;
      var l = label(String(text).slice(0, 2), '#ffe14d'); l.position.set(0, 0.045, 0); if (st.mode !== 'xr') { l.scale.setScalar(0.1); l.position.y = 0.1; } g.add(m, l); g.position.copy(p); A.scene.add(g); dots.push(g);
    }
    function wipe(list) { list.forEach(function (d) { A.scene.remove(d); d.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); }); list.length = 0; }
    function tape(p, normal) {   // the practice room's own tape cross, stuck to its wall
      var g = new T.Group(); [0, Math.PI / 2].forEach(function (a) { var m = new T.Mesh(new T.PlaneGeometry(0.07, 0.016), new T.MeshBasicMaterial({ color: 0x2f6fb8, side: T.DoubleSide })); m.rotation.z = a + 0.2; g.add(m); });
      g.position.copy(p).addScaledVector(normal, 0.0006); g.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), normal); A.scene.add(g); tapes.push(g);
    }
    function begin(mode) {
      H.mode = mode; H.pts = []; H.skip = []; H.menu = ''; wipe(dots);
      if (mode === 'find') { xr.restoring = false; if (st.phase === 'place') { st.method = 'marks'; A.art.visible = false; } }
      if (mode === 'learn') { st.shown = true; if (st.mode !== 'xr') wipe(tapes); }
      A.applyVis(); A.changed(); A.say(guide());
      if (st.mode === 'xr') setTimeout(function () { if (H.mode) A.closePanel(); }, 500);
    }
    function stop() { if (st.method === 'marks') st.method = xr.hasHitTest || st.mode !== 'xr' ? 'aim' : 'touch'; H.mode = ''; H.pts = []; H.skip = []; wipe(dots); if (tip) tip.visible = false; A.changed(); }
    /* one touch: p in today's room (THREE.Vector3) */
    function touch(p) {
      if (H.mode === 'learn' && H.pts.length >= WT.marks.MAX) { A.say('Six marks is the most. Press Done.'); return; }
      var i = H.mode === 'learn' ? H.pts.length : next();
      H.pts.push({ i: i, p: p.clone() }); dot(p, H.mode === 'learn' ? WT.marks.NAMES[i] : names(i)); A.haptic(null, 0.6, 60);
      if (H.mode === 'find' && H.pts.length + H.skip.length >= marks.length) { settle(); return; }
      A.say(guide()); A.changed();
    }
    function save() {
      P.hold = { marks: marks, by: 'touch', up: upHere(), fit: st.fit.offs.slice(), width_cm: Math.round(S.width_cm * 10) / 10, rot: Math.round(S.rot * 10) / 10 };
      if (!own) return Promise.resolve();
      return WT.store.update(P.id, { hold: P.hold, settings: { width_cm: P.hold.width_cm, rot: P.hold.rot } }).then(function () { return true; }, function (e) { A.say('The marks were not saved: ' + ((e && e.message) || 'no connection') + ' Try Save marks again.'); return false; });
    }
    function upHere() { return arr(new T.Vector3(0, 1, 0).applyQuaternion(A.art.quaternion.clone().invert())).map(function (v) { return Math.round(v * 10000) / 10000; }); }
    function local(p) { A.art.updateMatrixWorld(true); var v = A.art.worldToLocal(p.clone()); return { x: Math.round(v.x * 10000) / 10000, y: Math.round(v.y * 10000) / 10000, z: Math.round(v.z * 10000) / 10000 }; }
    function remember() { A.art.updateMatrixWorld(true); world = marks.map(function (m) { return A.art.localToWorld(new T.Vector3(m.x, m.y, m.z || 0)); }); H.gen = xr.poseGen; worldW = S.width_cm; }
    function learnt() {
      var z = size(), now = H.pts.map(function (q, i) { return Object.assign(local(q.p), { name: WT.marks.NAMES[i] }); }), l = WT.marks.layout(now, z.w, z.h);
      if (!l.ok) { A.say(l.warn[0]); return; }
      marks = now; remember(); stop(); H.menu = '';
      save().then(function (good) { if (good !== false) A.say('Marks saved. ' + (l.warn[0] && marks.length > 3 ? l.warn[0] : 'Tomorrow, touch them in the same order.')); A.changed(); });
    }
    /* All marks touched: work out the move and check it before the picture goes anywhere. */
    function settle() {
      var list = H.pts.slice().sort(function (p, q) { return p.i - q.i; }), saved = list.map(function (q) { return Object.assign({}, marks[q.i], { name: names(q.i) }); });
      var eye = st.mode === 'xr' && xr.head ? xr.head : A.camera.position, r = WT.marks.check(saved, list.map(function (q) { return arr(q.p); }), { up: (P.hold && P.hold.up) || [0, 1, 0], eye: arr(eye) });
      H.last = { state: r.state, worst: r.worst, moved: r.moved, swapped: r.swapped, text: r.text, errs: r.errs };
      if (r.state === 'bad') { A.haptic(null, 0.9, 200); var again = H.skip.slice(); H.pts = []; H.skip = again; wipe(dots); A.changed(); A.say(r.text); if (st.mode === 'xr') A.openPanel(); return; }
      var q = new T.Quaternion(r.T.q[0], r.T.q[1], r.T.q[2], r.T.q[3]);
      A.art.position.set(r.T.t[0], r.T.t[1], r.T.t[2]); A.art.quaternion.copy(q);
      var n = new T.Vector3(0, 0, 1).applyQuaternion(q);
      st.surface = { normal: n, point: A.art.position.clone(), horizontal: Math.abs(n.y) > 0.85, free: false };
      if (P.hold && P.hold.fit && P.hold.fit.length === 4) { st.fit.offs = P.hold.fit.slice(); st.fit.dirty = true; }
      if (P.hold && P.hold.rot != null) S.rot = P.hold.rot;
      A.art.visible = true; st.shown = true; 
      A.moved(); A.applySize(); A.applyFit(); stop(); H.menu = ''; world = null; H.placed = true;
      A.lock(); remember();
      A.say(r.text + (P.hold && P.hold.width_cm && Math.abs(P.hold.width_cm - S.width_cm) > 0.5 ? ' Its size was changed since the marks were saved.' : ''));
      setTimeout(function () { if (!H.mode) A.say(r.text); }, 3300);
    }
    /* Step 3 again after the picture was moved or sized in this session: the marks are still on the wall, so their place in the picture is new. */
    X.locked = function () {
      if (!world || !marks.length || (H.gen === xr.poseGen && worldW === S.width_cm)) return;
      marks = marks.map(function (m, i) { return Object.assign(local(world[i]), { name: m.name }); }); H.gen = xr.poseGen; worldW = S.width_cm;
      if (own) save().then(function (good) { if (good !== false) A.say('Marks kept for the new place.'); });
    };
    X.lost = function () { if (marks.length >= 3) { A.say('Your last spot was not found. Touch your ' + marks.length + ' marks: press "Touch my marks".'); } };
    X.recentred = function () { world = null; };
    X.placed = function () { return !!H.placed || H.mode === 'find'; };
    X.select = function (inp) {
      if (!H.mode) return false;
      if (!inp || inp.isHand) { A.say('Marks need a controller: rest its tip on the mark and pull the trigger.'); return true; }
      var h = still[inp.src.handedness || 'none'] || [], sum = new T.Vector3(), worst = 0;
      h.forEach(function (v) { sum.add(v); }); if (h.length) sum.multiplyScalar(1 / h.length); else sum.copy(inp.origin);
      h.forEach(function (v) { worst = Math.max(worst, v.distanceTo(sum)); });
      if (worst > 0.008) { A.haptic(inp.src, 0.3, 120); A.say('Hold the tip still on the mark, then pull the trigger.'); return true; }
      touch(sum); return true;
    };
    X.click = function (p, normal) {
      if (!H.mode) return false;
      if (H.mode === 'learn' && H.pts.length < WT.marks.MAX) tape(p, normal);
      touch(p); return true;
    };
    X.tips = function (h) {
      if (!H.mode) return null;
      return h === 'right' ? ['Tip on ' + (H.mode === 'learn' ? 'mark ' + WT.marks.NAMES[Math.min(5, H.pts.length)] : names(next())) + ' + trigger: touch it', 'Hold still: it is measured'] : ['Y: menu (undo, done, stop)', 'hold Y: leave VR'];
    };
    X.busy = function () { return !!H.mode; };

    /* ------------------------------------------------------------------ colours and zones */
    function list() { if (!rows) { rows = WT.only.rows(A.img, pic()); } return rows; }
    function colourName() { var r = list().filter(function (q) { return q.hex === colour; })[0]; return r ? 'colour ' + WT.only.name(r) + ', ' + r.areaText : ''; }
    function setColour(hex, quiet) { colour = hex; WT.only.set(P.id, hex); A.refreshArt(); A.applyVis(); if (!quiet) A.say(hex ? 'Only ' + colourName() : 'All colours'); }
    function zoneName() { var z = WT.zones.plan(pic()).zones.filter(function (q) { return q.key === zone; })[0]; return z ? WT.zones.name(z) + ', ' + WT.fmtLen(z.from, S.unit) + ' to ' + WT.fmtLen(z.to, S.unit) + ' above the floor' : ''; }
    function stepZone(d) { var l = WT.zones.plan(pic()).zones, i = l.map(function (z) { return z.key; }).indexOf(zone); setZone(l[(i < 0 ? (d > 0 ? 0 : l.length - 1) : i + d + l.length) % l.length].key); }
    function setZone(k) { zone = k; A.refreshArt(); A.applyVis(); if (k) A.say(zoneName()); }
    function finish(key, words) {
      var on = !(P.painted || {})[key];
      WT.finish(P, key, on).then(function () { if (A.alive()) { A.applyVis(); A.changed(); } }, function () { A.say('That tick was not saved. Check the connection.'); });
      A.say(words + (on ? ' done' : ' not done')); return on;
    }
    var artMemo = null;
    X.art = function (src) {
      if (!colour && !(zonesOn && zone)) return src;
      var key = colour + '|' + (zonesOn ? zone : '') + '|' + (st.spot ? 1 : 0);
      if (artMemo && artMemo.src === src && artMemo.key === key) return artMemo.out;
      var out = colour ? WT.only.canvas(src, A.img, pic(), colour) : src;
      if (zonesOn && zone) {
        var z = WT.zones.plan(pic()).zones.filter(function (q) { return q.key === zone; })[0], s = WT.sizeCm(pic()), c = WT.canvas(src.width, src.height), g = c.getContext('2d');
        if (z) { var kx = src.width / s.w, ky = src.height / s.h; g.globalAlpha = 0.12; g.drawImage(out, 0, 0); g.globalAlpha = 1; g.save(); g.beginPath(); g.rect(z.x * kx, z.y * ky, z.w * kx, z.h * ky); g.clip(); g.clearRect(0, 0, c.width, c.height); g.drawImage(out, 0, 0); g.restore(); out = c; }
      }
      artMemo = { src: src, key: key, out: out }; return out;
    };
    X.overlay = function (g, m, w, h) { if (zonesOn) WT.zones.draw(g, m, m, w, h, pic(), { done: P.painted, at: zone }); };

    /* ------------------------------------------------------------------ bent walls */
    /* Folding needs a line of points exactly on the fold: the mesh gets its own fine grid whose nearest column (or row) sits on it. */
    X.shape = function (mesh, kx, ky) {
      if (!shape) { if (mesh.userData.flat) { mesh.geometry.dispose(); mesh.geometry = mesh.userData.flat; mesh.userData.flat = null; } return false; }
      if (!mesh.userData.flat) { mesh.userData.flat = mesh.geometry; mesh.geometry = new T.PlaneGeometry(1, 1, 48, 48); mesh.userData.base = mesh.geometry.attributes.position.array.slice(); }
      var p = mesh.geometry.attributes.position, uv = mesh.geometry.attributes.uv, base = mesh.userData.base, z = size(), up = shape.kind === 'slope', fold = shape.kind === 'column' ? null : (shape.at / 100 - 0.5) / (up ? ky : kx), near = fold == null ? 0 : (Math.round((fold + 0.5) * 48) / 48 - 0.5), i;
      for (i = 0; i < p.count; i++) {
        var x = base[i * 3], y = base[i * 3 + 1];
        if (fold != null && near > -0.499 && near < 0.499) { if (up && Math.abs(y - near) < 1e-6) y = fold; else if (!up && Math.abs(x - near) < 1e-6) x = fold; }
        var q = WT.bend.at(shape, x * kx * z.w, y * ky * z.h, z.w, z.h), d = A.zAt(x * kx, y * ky);
        p.setXYZ(i, (q.p[0] + q.n[0] * d) / mesh.scale.x, (q.p[1] + q.n[1] * d) / mesh.scale.y, q.p[2] + q.n[2] * d); uv.setXY(i, x + 0.5, y + 0.5);
      }
      p.needsUpdate = uv.needsUpdate = true; mesh.geometry.computeBoundingSphere(); mesh.geometry.computeBoundingBox(); return true;
    };
    X.handle = function (mesh, h) {
      if (!shape) return; var z = size(), q = WT.bend.at(shape, h.x * z.w, h.y * z.h, z.w, z.h), d = A.zAt(h.x, h.y) + 0.003;
      mesh.position.set(q.p[0] + q.n[0] * d, q.p[1] + q.n[1] * d, q.p[2] + q.n[2] * d);
    };
    X.bent = function () { return !!shape; };
    function setShape(s) {
      S.bend = s || {}; shape = WT.bend.shape(S.bend); A.applyFit(); A.applyVis();
      if (own) { clearTimeout(H.bendT); H.bendT = setTimeout(function () { WT.store.update(P.id, { settings: { bend: S.bend } }).catch(function () { A.say('The wall shape was not saved. Check the connection.'); }); }, 900); }
      A.say(shape ? WT.bend.say(shape, S.width_cm, size().h * 100, function (v) { return WT.fmtLen(v, S.unit); }) : 'Flat wall');
    }
    function tune(d, a) {
      var s = Object.assign({}, S.bend);
      if (shape.kind === 'column') s.round = Math.max(30, Math.min(2000, shape.round * (1 + d * 0.04))); else if (d) s.at = Math.max(0, Math.min(100, shape.at + d * 100 / (shape.kind === 'slope' ? size().h * 100 : S.width_cm)));   // one cm a press
      if (a) s.angle = Math.max(-150, Math.min(150, shape.angle + a));
      setShape(s);
    }

    /* ------------------------------------------------------------------ buttons */
    var RUN = {
      open: function () { H.menu = 'main'; if (st.mode === 'xr') A.openPanel(); }, back: function () { H.menu = H.menu === 'main' ? '' : 'main'; },
      learn: function () { begin('learn'); }, find: function () { begin('find'); }, stop: function () { stop(); A.say('Stopped. Nothing was changed.'); }, done: learnt,
      undo: function () { H.pts.pop(); var d = dots.pop(); if (d) wipe([d]); if (H.mode === 'learn' && st.mode !== 'xr') { var t = tapes.pop(); if (t) wipe([t]); } A.say(guide()); },
      skip: function () { H.skip.push(next()); if (H.pts.length + H.skip.length >= marks.length) settle(); else A.say(guide()); },
      tomorrow: function () { plain = null; st.phase = 'place'; st.surface = null; A.art.visible = false; world = null; H.menu = ''; A.applyVis(); begin('find'); },
      colour: function () { H.menu = 'colour'; if (!colour) setColour(WT.only.step(list(), '', 1, P.painted)); },
      'c-next': function () { setColour(WT.only.step(list(), colour, 1, P.painted)); }, 'c-prev': function () { setColour(WT.only.step(list(), colour, -1, P.painted)); },
      'c-done': function () { if (finish(colour, 'Colour')) setColour(WT.only.step(list(), colour, 1, P.painted)); }, 'c-off': function () { setColour(''); H.menu = 'main'; },
      zones: function () { H.menu = 'zones'; zonesOn = true; if (!zone) { var n = WT.ladder.next(WT.zones.plan(pic()), P.painted || {}); setZone(n ? n.key : ''); } else setZone(zone); },
      'z-next': function () { stepZone(1); }, 'z-prev': function () { stepZone(-1); }, 'z-all': function () { setZone(''); A.say('Whole picture, with the zones'); },
      'z-done': function () { if (finish(zone, 'Zone')) { var n = WT.ladder.next(WT.zones.plan(pic()), P.painted || {}), was = zone; if (n) { setZone(n.key); A.say(n.ladder && n.key.split(',')[0] !== was.split(',')[0] ? 'Move the ladder: ' + zoneName() : zoneName()); } else A.say('Every zone is done.'); } },
      'z-off': function () { zonesOn = false; zone = ''; A.refreshArt(); A.applyVis(); H.menu = 'main'; A.say('Zones off'); },
      bend: function () { H.menu = 'bend'; }, 'b-flat': function () { setShape(null); }, 'b-corner': function () { setShape({ kind: 'corner', at: 50, angle: 90 }); }, 'b-slope': function () { setShape({ kind: 'slope', at: 50, angle: 45 }); }, 'b-column': function () { setShape({ kind: 'column', round: 120 }); },
      'b-less': function () { tune(-1); }, 'b-more': function () { tune(1); }, 'b-in': function () { tune(0, 5); }, 'b-out': function () { tune(0, -5); }, 'b-turn': function () { setShape(Object.assign({}, S.bend, { inward: !shape.inward })); },
      rest: function () { var e = WT.rest.EVERY; WT.rest.set(e[(e.indexOf(WT.rest.every()) + 1) % e.length]); A.say(WT.rest.every() ? 'A break every ' + WT.rest.every() + ' minutes. ' + WT.rest.LADDER.split('.')[0] + '.' : 'Break timer off'); }
    };
    X.run = function (id) { if (id.indexOf('x-') !== 0 || !RUN[id.slice(2)]) return false; RUN[id.slice(2)](); A.changed(); return true; };

    /* ------------------------------------------------------------------ sessions and frames */
    X.start = function (kind) { H.menu = ''; H.mode = ''; H.placed = false; world = null; WT.rest.where(kind === 'flat' ? 'screen' : 'xr'); };
    X.frame = function () {
      if (world && H.gen === xr.poseGen && worldW === S.width_cm) remember();   // the anchor may correct the picture by a millimetre: the marks go along
      if (H.mode) {
        if (!tip) { tip = new T.Mesh(new T.SphereGeometry(0.004, 12, 8), new T.MeshBasicMaterial({ color: 0xffe14d, depthTest: false })); tip.renderOrder = 42; A.scene.add(tip); }
        var i = xr.inputs.right && !xr.inputs.right.isHand ? xr.inputs.right : xr.inputs.left; tip.visible = !!i && !i.isHand; if (tip.visible) tip.position.copy(i.origin);
        Object.keys(xr.inputs).forEach(function (h) { var l = still[h] = still[h] || []; l.push(xr.inputs[h].origin.clone()); if (l.length > 12) l.shift(); });
      } else if (tip) tip.visible = false;
    };
    X.tick = function (dt) { if (st.mode === 'xr') WT.rest.use(dt, function (m) { A.say(m); A.haptic(null, 0.7, 200); }); };
    X.end = function () { stop(); H.menu = ''; if (tip) tip.visible = false; if (WT.rest.left() === 0) WT.rest.pause(); WT.rest.where('screen'); };
    X.destroy = function () { wipe(dots); wipe(tapes); clearTimeout(H.bendT); };
    X.intro = function () {
      var m = marks.length, e = WT.rest.every();
      return (P.crew ? '<p class="ui-note">' + UI.esc(P.owner) + ' handed this wall over to you. Your ticks are saved in their project.</p>' : '') +
        '<div class="wl-intro"><p>' + UI.icon('cross') + '<span>' + (m >= 3 ? '<b>' + m + ' marks are saved for this wall.</b> Start, choose <b>Touch my marks</b>, and the picture goes back to its exact place.' : '<b>Coming back tomorrow?</b> When the picture hangs right, open <b>Wall tools</b> and save 3 or 4 marks.') + (WT.isDevice(P.id) && !UI.me ? '' : ' <a href="#hold/' + encodeURIComponent(P.id) + '">' + (m ? 'See the marks' : 'How it works') + '</a>') + '</span></p>' +
        '<p>' + UI.icon('shield') + '<span><b>Never on a ladder.</b> ' + UI.esc(WT.rest.LADDER.replace('Never wear the headset on a ladder, a scaffold, stairs or near an edge. ', 'Not on a scaffold, stairs or near an edge either. ')) + '</span></p>' +
        '<label>' + UI.icon('clock') + '<span>Remind me to take a break</span><select data-rest aria-label="Break reminder">' + WT.rest.EVERY.map(function (v) { return '<option value="' + v + '"' + (v === e ? ' selected' : '') + '>' + (v ? 'every ' + v + ' min' : 'off') + '</option>'; }).join('') + '</select></label></div>';
    };
    X.summary = function () {
      var r = WT.rest.resting();
      return (r ? '<p class="ui-note">Take your break now. The clock below counts ' + WT.rest.LONG + ' minutes.</p>' : '') +
        (marks.length < 3 && !P.crew ? '<p class="small muted">Going on another day? Next time, save marks under Wall tools before you stop. <a href="#hold/' + encodeURIComponent(P.id) + '">How marks work</a></p>' : '');
    };
    X.state = function () { return { menu: H.menu, mode: H.mode, touched: H.pts.length, marks: marks.map(function (m) { return Object.assign({}, m); }), last: H.last || null, colour: colour, zones: zonesOn, zone: zone, bend: shape ? shape.kind : '' }; };
    X.touch = function (p) { if (H.mode) touch(V(p)); };   // tests only
    var kept = WT.only.get(P.id); if (kept) { colour = kept; if (!list().some(function (r) { return r.hex === kept; })) colour = ''; }
    return X;
  };
})();
