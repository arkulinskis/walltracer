/* wt-nd.js: "Stand in the room" (window.WT.room), the 3D room where a picture hangs on a wall at its true size.
   Used on the landing page (a labelled example), in the editor, on #room/<id>, in the studio and on shared links.
   Drawn with ND.stage (nd-stage.js) and the app's own three.js r158 (three.min.js, the same file the headset uses).

   var r = WT.room.mount(el, scene, {onmove: fn(x, y, done)});
   scene = { pic: canvas or null, w, h: the picture in cm, wall: '#hex', opacity, room: WT.plan.room(...), unit: 'cm' | 'in' }
   r.set(scene) redraws with new values (only what changed is rebuilt) · r.view('front' | 'door' | 'seat' | 'near' | 'child')
   r.shot(w, h, caption) -> a canvas with the room as seen now · r.dispose()
   1 unit = 1 metre. The wall's front is the plane z = 0, its middle x = 0, the floor y = 0; the room comes towards +z. */
(function () {
  'use strict';
  var WT = window.WT = window.WT || {};
  var RM = WT.room = {};
  RM.VIEWS = [['front', 'Whole wall'], ['door', 'From the door'], ['seat', 'Sitting down'], ['near', 'Arm\'s length'], ['child', 'Child\'s eyes']];
  RM.LIGHTS = [['morning', 'Low sun'], ['day', 'Daylight'], ['lamp', 'Lamp at night']];
  var DEPTH = 3.4;

  /* ---------------------------------------------------------------- the flat stand-in (no WebGL, first moment) */
  RM.still = function (sc) {
    var r = sc.room, W = r.wall_w, H = r.wall_h, x = r.x - sc.w / 2, y = H - r.y - sc.h / 2, url = '', k = Math.min(1, 700 / Math.max(sc.pic ? sc.pic.width : 1, 1));
    if (sc.pic) { var c = WT.canvas(sc.pic.width * k, sc.pic.height * k); c.getContext('2d').drawImage(sc.pic, 0, 0, c.width, c.height); url = c.toDataURL('image/png'); }
    return '<svg class="nd-still" viewBox="-20 -14 ' + (W + 40) + ' ' + (H + 60) + '" preserveAspectRatio="xMidYMid meet" aria-hidden="true">' +
      '<rect width="' + W + '" height="' + H + '" fill="' + sc.wall + '"/><path d="M0 ' + H + 'h' + W + 'l18 40H-18z" fill="#b98d62"/>' +
      (url ? '<image href="' + url + '" x="' + x + '" y="' + y + '" width="' + sc.w + '" height="' + sc.h + '" preserveAspectRatio="none"/>' : '') + '</svg>';
  };

  /* ---------------------------------------------------------------- small modelling helpers */
  function kit(T) {
    var K = {};
    K.mat = function (hex, rough, more) { return new T.MeshStandardMaterial(Object.assign({ color: new T.Color(hex), roughness: rough == null ? 0.85 : rough, metalness: 0 }, more || {})); };
    /* A box with rounded edges, its middle at 0,0,0. */
    K.box = function (w, h, d, r, mat) {
      r = Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001);
      var s = new T.Shape(), a = w / 2 - r, b = h / 2 - r;
      s.moveTo(-a, -b - r); s.lineTo(a, -b - r); s.quadraticCurveTo(a + r, -b - r, a + r, -b); s.lineTo(a + r, b); s.quadraticCurveTo(a + r, b + r, a, b + r);
      s.lineTo(-a, b + r); s.quadraticCurveTo(-a - r, b + r, -a - r, b); s.lineTo(-a - r, -b); s.quadraticCurveTo(-a - r, -b - r, -a, -b - r);
      var e = r * 0.6, g = new T.ExtrudeGeometry(s, { depth: Math.max(0.001, d - 2 * e), bevelEnabled: true, bevelSize: e, bevelOffset: -e, bevelThickness: e, bevelSegments: 3, curveSegments: 5 });
      g.translate(0, 0, -(d - 2 * e) / 2);
      return K.mesh(g, mat);
    };
    K.mesh = function (g, mat) { var m = new T.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m; };
    K.at = function (m, x, y, z) { m.position.set(x, y, z); return m; };
    /* A limb between two points, thicker at the start. */
    K.limb = function (a, b, r1, r2, mat) {
      var A = new T.Vector3().fromArray(a), B = new T.Vector3().fromArray(b), g = new T.Group(), L = A.distanceTo(B);
      var c = K.mesh(new T.CylinderGeometry(r2, r1, L, 16), mat); c.position.y = L / 2; g.add(c);
      g.add(K.mesh(new T.SphereGeometry(r1, 16, 12), mat)); g.add(K.at(K.mesh(new T.SphereGeometry(r2, 16, 12), mat), 0, L, 0));
      g.position.copy(A); g.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), B.sub(A).normalize());
      return g;
    };
    K.lathe = function (pts, mat, sx, sz) { var m = K.mesh(new T.LatheGeometry(pts.map(function (p) { return new T.Vector2(p[0], p[1]); }), 28), mat); m.scale.set(sx || 1, 1, sz || 1); return m; };
    K.tex = function (w, h, draw, rx, ry) {
      var c = WT.canvas(w, h); draw(c.getContext('2d'), w, h);
      var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
      if (rx) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry); }
      return t;
    };
    return K;
  }
  function rnd(seed) { return function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }

  /* ---------------------------------------------------------------- a person, H metres tall, looking along +z */
  function person(T, K, H, child) {
    var g = new T.Group(), hh = H * (child ? 0.185 : 0.135), body = H - hh, s = body / 1.47, wide = child ? 0.92 : 1;
    var skin = K.mat('#c98f6b', 0.7), top = K.mat(child ? '#e0a63a' : '#c4552d', 0.92), legs = K.mat(child ? '#3f6f8f' : '#37424a', 0.95), shoe = K.mat('#f0e9dd', 0.7), hair = K.mat('#33241c', 0.95);
    var b = new T.Group(); b.scale.set(s * wide, s, s * wide); g.add(b);
    [-1, 1].forEach(function (k) {
      b.add(K.limb([k * 0.078, 0.8, 0], [k * 0.1, 0.44, 0.012], 0.08, 0.06, legs));
      b.add(K.limb([k * 0.1, 0.44, 0.012], [k * 0.11, 0.09, -0.005], 0.06, 0.05, legs));
      var f = K.box(0.095, 0.075, 0.25, 0.034, shoe); f.position.set(k * 0.112, 0.0385, 0.045); b.add(f);
    });
    b.add(K.lathe([[0.001, 0.7], [0.09, 0.71], [0.138, 0.76], [0.146, 0.86], [0.001, 0.92]], legs, 1.1, 0.72));
    b.add(K.lathe([[0.15, 0.815], [0.163, 0.812], [0.162, 0.85], [0.146, 0.92], [0.14, 0.98], [0.156, 1.12], [0.176, 1.24], [0.172, 1.31], [0.12, 1.37], [0.05, 1.395], [0.001, 1.4]], top, 1.12, 0.74));
    b.add(K.limb([0, 1.36, 0], [0, 1.47, 0.012], 0.052, 0.048, skin));
    // the left arm rests; the right hand holds a pencil out to the wall (the hand follows the forearm)
    b.add(K.limb([0.205, 1.31, 0], [0.245, 1.05, -0.01], 0.056, 0.046, top)); b.add(K.limb([0.245, 1.05, -0.01], [0.235, 0.83, 0.07], 0.036, 0.032, skin));
    b.add(K.at(K.mesh(new T.SphereGeometry(0.042, 16, 12), skin), 0.234, 0.79, 0.085));
    var arm = new T.Group(); arm.position.set(-0.205, 1.31, 0); b.add(arm);
    arm.add(K.limb([0, 0, 0], [-0.045, -0.17, 0.19], 0.056, 0.046, top)); arm.add(K.limb([-0.045, -0.17, 0.19], [-0.01, 0.0, 0.385], 0.036, 0.032, skin));
    arm.add(K.at(K.mesh(new T.SphereGeometry(0.043, 16, 12), skin), -0.003, 0.034, 0.425));
    arm.add(K.limb([-0.004, 0.005, 0.40], [0.006, 0.075, 0.52], 0.0065, 0.0065, K.mat('#f2b632', 0.5)));
    var head = new T.Group(); head.position.y = body + hh * 0.5; g.add(head);
    var skull = K.mesh(new T.SphereGeometry(hh * 0.5, 28, 22), skin); skull.scale.set(0.8, 1, 0.9); head.add(skull);
    var cap = K.mesh(new T.SphereGeometry(hh * 0.52, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.56), hair); cap.scale.set(0.84, 0.99, 0.95); cap.rotation.x = -0.42; cap.position.y = -hh * 0.005; head.add(cap);
    if (child) [-1, 1].forEach(function (k) { head.add(K.at(K.mesh(new T.SphereGeometry(hh * 0.15, 14, 12), hair), k * hh * 0.4, hh * 0.26, -hh * 0.16)); });
    else {   // the headset: a white visor with a strap
      var v = K.box(hh * 0.8, hh * 0.38, hh * 0.32, hh * 0.13, K.mat('#f4f1ec', 0.45)); v.position.set(0, hh * 0.05, hh * 0.42); head.add(v);
      var strap = K.mesh(new T.TorusGeometry(hh * 0.45, hh * 0.035, 8, 36), K.mat('#2a2522', 0.8)); strap.rotation.x = Math.PI / 2; strap.scale.set(0.93, 1.02, 1.6); strap.position.y = hh * 0.06; head.add(strap);
    }
    g.userData = { arm: arm, head: head };
    return g;
  }

  /* ---------------------------------------------------------------- furniture, standing on the floor with its back at z = 0 */
  function furniture(T, K, kind) {
    var g = new T.Group(), F = WT.plan.FURNITURE[kind], w = F.w / 100, h = F.h / 100, d = F.d / 100, wood = K.mat('#8d623d', 0.6), k;
    if (kind === 'sofa') {
      var cl = K.mat('#5f7f79', 0.97), cu = K.mat('#6d8f88', 0.97);
      g.add(K.at(K.box(w, 0.27, d - 0.04, 0.06, cl), 0, 0.27, d / 2));
      g.add(K.at(K.box(w - 0.1, h - 0.3, 0.24, 0.1, cl), 0, 0.3 + (h - 0.3) / 2, 0.15));
      [-1, 1].forEach(function (s) {
        g.add(K.at(K.box(0.22, 0.45, d - 0.03, 0.09, cl), s * (w / 2 - 0.11), 0.37, d / 2));
        g.add(K.at(K.box((w - 0.46) / 2 - 0.01, 0.17, d - 0.27, 0.06, cu), s * (w - 0.46) / 4, 0.47, d / 2 + 0.12));
        var p = K.box(0.43, 0.38, 0.14, 0.065, K.mat(s > 0 ? '#d79a4a' : '#eadfcf', 0.98)); p.position.set(s * 0.6, 0.72, 0.34); p.rotation.set(-0.3, s * -0.16, s * 0.08); g.add(p);
        [0.09, d - 0.09].forEach(function (z) { g.add(K.at(K.mesh(new T.CylinderGeometry(0.024, 0.016, 0.14, 12), wood), s * (w / 2 - 0.13), 0.07, z)); });
      });
    } else if (kind === 'bed') {
      g.add(K.at(K.box(w, h - 0.12, 0.07, 0.03, wood), 0, 0.12 + (h - 0.12) / 2, 0.04)); g.add(K.at(K.box(w, 0.2, d - 0.07, 0.03, wood), 0, 0.22, d / 2 + 0.03));
      g.add(K.at(K.box(w - 0.05, 0.2, d - 0.12, 0.07, K.mat('#f3eee6', 0.98)), 0, 0.41, d / 2 + 0.03));
      g.add(K.at(K.box(w + 0.05, 0.13, d - 0.68, 0.06, K.mat('#c9775a', 0.98)), 0, 0.5, d / 2 + 0.33)); g.add(K.at(K.box(w + 0.06, 0.145, 0.3, 0.06, K.mat('#eadfcf', 0.98)), 0, 0.505, 0.86));
      [-1, 1].forEach(function (s) { var p = K.box(0.64, 0.17, 0.42, 0.08, K.mat('#ffffff', 0.98)); p.position.set(s * 0.36, 0.6, 0.34); p.rotation.x = 0.35; g.add(p); [0.1, d - 0.12].forEach(function (z) { g.add(K.at(K.box(0.07, 0.14, 0.07, 0.015, wood), s * (w / 2 - 0.08), 0.07, z)); }); });
    } else if (kind === 'sideboard') {
      g.add(K.at(K.box(w, h - 0.18, d, 0.022, wood), 0, 0.18 + (h - 0.18) / 2, d / 2 + 0.005));
      for (k = 0; k < 3; k++) {
        g.add(K.at(K.box(w / 3 - 0.035, h - 0.26, 0.02, 0.008, K.mat('#a87a50', 0.6)), (k - 1) * (w / 3 - 0.008), 0.18 + (h - 0.18) / 2, d + 0.012));
        g.add(K.at(K.mesh(new T.SphereGeometry(0.014, 12, 10), K.mat('#d8c39a', 0.35)), (k - 1) * (w / 3 - 0.008) + (k === 1 ? 0.18 : 0.18 * (k - 1) * -1), 0.52, d + 0.034));
      }
      [-1, 1].forEach(function (s) { [0.07, d - 0.06].forEach(function (z) { g.add(K.at(K.mesh(new T.CylinderGeometry(0.02, 0.013, 0.18, 12), wood), s * (w / 2 - 0.09), 0.09, z)); }); });
      g.add(K.at(K.lathe([[0.001, 0], [0.055, 0], [0.085, 0.07], [0.07, 0.16], [0.03, 0.21], [0.036, 0.25], [0.028, 0.25]], K.mat('#f1e6d6', 0.4)), w / 2 - 0.25, h, d / 2));
      [['#c4552d', 0.2, 0], ['#e8dcc8', 0.17, 0.032], ['#2f8f83', 0.185, 0.064]].forEach(function (q) { g.add(K.at(K.box(q[1] + 0.03, 0.03, q[1], 0.006, K.mat(q[0], 0.8)), -w / 2 + 0.24, h + 0.016 + q[2], d / 2)); });
    }
    return g;
  }
  function plant(T, K) {
    var g = new T.Group(), leaf = K.mat('#4c7d57', 0.75, { side: T.DoubleSide }), r = rnd(7);
    g.add(K.lathe([[0.001, 0], [0.12, 0], [0.17, 0.3], [0.178, 0.31], [0.15, 0.31], [0.001, 0.28]], K.mat('#efe6d9', 0.6)));
    var s = new T.Shape(); s.moveTo(0, 0); s.bezierCurveTo(0.1, 0.08, 0.09, 0.25, 0, 0.36); s.bezierCurveTo(-0.09, 0.25, -0.1, 0.08, 0, 0);
    var lg = new T.ShapeGeometry(s, 10), pos = lg.attributes.position;
    for (var i = 0; i < pos.count; i++) pos.setZ(i, -0.9 * pos.getY(i) * pos.getY(i) + 1.6 * pos.getX(i) * pos.getX(i));
    lg.computeVertexNormals();
    for (var k = 0; k < 11; k++) {
      var a = k * 2.4, h = 0.42 + r() * 0.6, R = 0.06 + r() * 0.17, x = Math.cos(a) * R, z = Math.sin(a) * R;
      g.add(K.limb([x * 0.2, 0.28, z * 0.2], [x, h, z], 0.008, 0.005, leaf));
      var m = K.mesh(lg, leaf); m.position.set(x, h, z); m.rotation.set(0.75 + r() * 0.3, -a + Math.PI / 2, 0, 'YXZ'); m.scale.setScalar(0.75 + r() * 0.45); g.add(m);
    }
    return g;
  }
  function lamp(T, K) {
    var g = new T.Group(), dark = K.mat('#37322d', 0.5);
    g.add(K.lathe([[0.001, 0], [0.15, 0], [0.15, 0.018], [0.02, 0.03], [0.001, 0.03]], dark)); g.add(K.limb([0, 0.02, 0], [0, 1.42, 0], 0.011, 0.011, dark));
    var shade = K.mesh(new T.CylinderGeometry(0.13, 0.2, 0.27, 36, 1, true), new T.MeshStandardMaterial({ color: 0xf6ead6, roughness: 0.9, side: T.DoubleSide, emissive: 0xffc98a, emissiveIntensity: 0 }));
    shade.position.y = 1.5; shade.castShadow = false; g.add(shade); g.userData.shade = shade;
    return g;
  }

  /* ---------------------------------------------------------------- the scene */
  function build(ctx, h) {
    var T = ctx.THREE, scene = ctx.scene, cam = ctx.camera, R = ctx.renderer, K = kit(T), sc = h.scene, A = { asp: 1.6 };
    R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap; R.shadowMap.autoUpdate = false;
    R.toneMapping = T.NoToneMapping;   // colours as they are: people choose paint by them
    var hemi = new T.HemisphereLight(0xffffff, 0xc9a985, 1), sun = new T.DirectionalLight(0xffffff, 1), fill = new T.DirectionalLight(0xffffff, 0.3), bulb = new T.PointLight(0xffc890, 0, 0, 1.05);
    sun.castShadow = true; sun.shadow.mapSize.set(ctx.small ? 1024 : 2048, ctx.small ? 1024 : 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 4;
    bulb.shadow.mapSize.set(1024, 1024); bulb.shadow.radius = 5; bulb.shadow.bias = -0.003; bulb.shadow.normalBias = 0.03;
    scene.add(hemi, sun, sun.target, fill, bulb);
    var shell = null, objs = null, who = null, lampG = null, casters = [];
    var picMat = new T.MeshStandardMaterial({ transparent: true, roughness: 0.93, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    var linMat = new T.MeshBasicMaterial({ transparent: true, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    var pic = new T.Mesh(new T.PlaneGeometry(1, 1), picMat); pic.receiveShadow = true; pic.position.z = 0.003; scene.add(pic); ctx.pickables.push(pic);
    var marks = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ transparent: true, toneMapped: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); marks.position.z = 0.006; marks.renderOrder = 3; scene.add(marks);

    function drop(o) {
      if (!o) return; scene.remove(o);
      o.traverse(function (m) { if (m.geometry) m.geometry.dispose(); [].concat(m.material || []).forEach(function (x) { if (x.map) x.map.dispose(); x.dispose(); }); });
    }
    /* Walls, floor, skirting, window. Only rebuilt when the wall's size or colour changes. */
    function makeShell() {
      drop(shell); shell = new T.Group(); casters = [];
      var W = sc.room.wall_w / 100, H = sc.room.wall_h / 100, th = 0.12, r = rnd(11);
      var plaster = K.tex(256, 256, function (g, w, hh) {   // roller texture, very faint
        g.fillStyle = '#fff'; g.fillRect(0, 0, w, hh); for (var i = 0; i < 2600; i++) { g.fillStyle = r() > 0.5 ? 'rgba(0,0,0,.008)' : 'rgba(255,255,255,.5)'; g.fillRect(r() * w, r() * hh, 1 + r() * 3, 1 + r() * 3); }
      }, W / 0.8, H / 0.8);
      var wm = new T.MeshStandardMaterial({ color: new T.Color(sc.wall), map: plaster, roughness: 0.96 });
      var back = K.at(new T.Mesh(new T.PlaneGeometry(W, H), wm), 0, H / 2, 0); back.receiveShadow = true; shell.add(back);
      var core = K.mat('#d9cdbd', 0.95), slab = K.mesh(new T.BoxGeometry(W + th, H, th), core); slab.position.set(-th / 2, H / 2, -th / 2 - 0.002); shell.add(slab);
      // left wall with a window
      var z0 = 0.75, z1 = Math.min(2.25, DEPTH - 0.5), y0 = Math.min(0.85, H * 0.35), y1 = Math.min(2.15, H - 0.25), s = new T.Shape();
      s.moveTo(0, 0); s.lineTo(DEPTH, 0); s.lineTo(DEPTH, H); s.lineTo(0, H); s.lineTo(0, 0);
      var hole = new T.Path(); hole.moveTo(z0, y0); hole.lineTo(z0, y1); hole.lineTo(z1, y1); hole.lineTo(z1, y0); hole.lineTo(z0, y0); s.holes.push(hole);
      var side = K.mesh(new T.ExtrudeGeometry(s, { depth: th, bevelEnabled: false }), new T.MeshStandardMaterial({ color: new T.Color(sc.wall).lerp(new T.Color('#ffffff'), 0.45), roughness: 0.96 }));
      side.rotation.y = -Math.PI / 2; side.position.set(-W / 2, 0, 0); shell.add(side); casters.push(side);
      var fr = K.mat('#fbf8f2', 0.6), zc = (z0 + z1) / 2, yc = (y0 + y1) / 2, x = -W / 2 - 0.05;
      [[0.07, 0.05, z1 - z0 + 0.1, y0, zc], [0.07, 0.05, z1 - z0 + 0.1, y1, zc], [0.05, 0.035, z1 - z0, yc, zc]].forEach(function (b) { shell.add(K.at(K.box(b[0], b[1], b[2], 0.008, fr), x, b[3], b[4])); });
      [[0.05, z0], [0.05, z1], [0.035, zc]].forEach(function (b) { shell.add(K.at(K.box(0.05, y1 - y0, b[0], 0.008, fr), x, yc, b[1])); });
      shell.add(K.at(K.box(0.16, 0.03, z1 - z0 + 0.16, 0.01, fr), -W / 2 + 0.03, y0 - 0.03, zc));
      // what you see through it: plain sky, lit by the time of day
      var sky = K.at(new T.Mesh(new T.PlaneGeometry(z1 - z0 + 0.5, y1 - y0 + 0.3), new T.MeshBasicMaterial({ color: 0xcfe3ef })), -W / 2 - th - 0.02, yc, zc); sky.rotation.y = Math.PI / 2; shell.add(sky); shell.userData.sky = sky;
      // floor: planks
      var fl = K.tex(1024, 512, function (g, w, hh) {
        var rows = 4, q = rnd(5);
        for (var a = 0; a < rows; a++) {
          var y = a * hh / rows, cut = q() * w;
          [[0, cut], [cut, w - cut]].forEach(function (p) {
            var l = 49 + q() * 9; g.fillStyle = 'hsl(29,36%,' + l + '%)'; g.fillRect(p[0], y, p[1], hh / rows);
            for (var n = 0; n < 16; n++) { g.fillStyle = 'rgba(70,40,15,' + (0.03 + q() * 0.06) + ')'; g.fillRect(p[0], y + q() * hh / rows, p[1], 1 + q() * 2.4); }
            g.fillStyle = 'rgba(50,28,10,.5)'; g.fillRect(p[0], y, 2, hh / rows);
          });
          g.fillStyle = 'rgba(50,28,10,.5)'; g.fillRect(0, y, w, 2);
        }
      }, W / 2.2, DEPTH / 0.62);
      var floor = K.mesh(new T.BoxGeometry(W + th, 0.1, DEPTH), [core, core, new T.MeshStandardMaterial({ map: fl, roughness: 0.62 }), core, K.mat('#a87f58', 0.8), core]);
      floor.position.set(-th / 2, -0.05, DEPTH / 2); floor.castShadow = false; shell.add(floor);
      shell.add(K.at(K.box(W, 0.09, 0.018, 0.006, fr), 0, 0.045, 0.01)); var sk = K.box(DEPTH, 0.09, 0.018, 0.006, fr); sk.rotation.y = Math.PI / 2; shell.add(K.at(sk, -W / 2 + 0.01, 0.045, DEPTH / 2));
      // things nobody sees that keep the low sun out, except through the window
      var inv = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: T.DoubleSide });   // both sides: the wall's own edge lies inside these boxes
      [K.at(new T.Mesh(new T.BoxGeometry(W + 4.4, 0.12, DEPTH + 8), inv), 2, H + 0.02, DEPTH / 2 + 3), K.at(new T.Mesh(new T.BoxGeometry(0.1, H, 0.1), inv), -W / 2, H / 2, 0), K.at(new T.Mesh(new T.BoxGeometry(0.1, H, 6), inv), -W / 2 - 0.06, H / 2, DEPTH + 3), K.at(new T.Mesh(new T.BoxGeometry(5, H, 0.1), inv), -W / 2 - 2.6, H / 2, -0.1), K.at(new T.Mesh(new T.BoxGeometry(0.2, H, 0.24), inv), -W / 2 - 0.085, H / 2, 0)].forEach(function (m) { m.castShadow = true; casters.push(m); shell.add(m); });
      A.casters = casters; scene.add(shell);
    }
    function makeThings() {
      drop(objs); objs = new T.Group(); who = null;
      var W = sc.room.wall_w / 100, rug = K.box(Math.min(2.4, W * 0.62), 0.016, 1.5, 0.006, K.mat('#d9c7ae', 1)); rug.position.set(0, 0.008, 1.75); rug.castShadow = false; objs.add(rug);
      if (sc.room.furniture !== 'none') { var f = furniture(T, K, sc.room.furniture); f.position.z = 0.03; objs.add(f); }
      var pl = plant(T, K); pl.position.set(-W / 2 + 0.36, 0, 0.42); objs.add(pl); A.plant = pl;
      lampG = lamp(T, K); objs.add(lampG);
      if (sc.room.person) { who = person(T, K, sc.room.person / 100, sc.room.person < 140); objs.add(who); }
      scene.add(objs); placeThings();
    }
    /* The person stands beside the picture (in front of the furniture), the lamp and plant keep clear of it. */
    function placeThings() {
      var W = sc.room.wall_w / 100, px = sc.room.x / 100 - W / 2, hw = sc.w / 200, right = px + hw, F = WT.plan.FURNITURE[sc.room.furniture], deep = F.d / 100;
      var side = px - hw - 0.62 > -W / 2 ? -1 : right + 0.62 < W / 2 ? 1 : 0;
      if (who) {
        var x = side ? px + side * (hw + 0.36) : W / 2 - 0.42, inF = F.w && Math.abs(x) < F.w / 200 + 0.3;
        who.position.set(x, 0, inF ? deep + 0.36 : 0.52);
        who.rotation.y = side >= 0 ? -Math.PI / 2 - 0.75 : Math.PI / 2 + 0.75;
        if (sc.room.person < 140) who.position.z += 0.05;
      }
      var lx = W / 2 - 0.29, full = right > W / 2 - 0.5 || (F.w && F.w / 200 > lx - 0.22) || (who && Math.abs(who.position.x - lx) < 0.6);
      lampG.position.set(full ? -W / 2 + 0.35 : lx, 0, full ? DEPTH - 0.4 : 0.5);
      A.plant.visible = px - hw > -W / 2 + 0.55 && !(F.w && F.w / 200 > W / 2 - 0.62) && !(who && Math.abs(who.position.x + W / 2 - 0.36) < 0.55);
      bulb.position.set(lampG.position.x, 1.56, lampG.position.z + (full ? 0 : 0.55));   // a little into the room: no burnt-out spot on the wall
    }
    function setPic() {
      var room = sc.room, W = room.wall_w / 100, lines = room.show === 'lines';
      if (sc.pic && A.pic !== sc.pic) {
        if (A.tex) A.tex.dispose();
        A.pic = sc.pic; A.tex = new T.CanvasTexture(sc.pic); A.tex.colorSpace = T.SRGBColorSpace; A.tex.anisotropy = R.capabilities.getMaxAnisotropy();
        picMat.map = linMat.map = A.tex; picMat.needsUpdate = linMat.needsUpdate = true;
      }
      pic.material = lines ? linMat : picMat; linMat.opacity = sc.opacity == null ? 1 : sc.opacity;
      pic.visible = !!sc.pic; pic.scale.set(sc.w / 100, sc.h / 100, 1); pic.position.x = room.x / 100 - W / 2; pic.position.y = room.y / 100; pic.rotation.z = h.tilt || 0;
    }
    /* Measurements on the wall: width, height, and where the edges are from the floor and the nearest corner. */
    function drawMarks() {
      var room = sc.room, W = room.wall_w, H = room.wall_h; marks.visible = room.marks && !!sc.pic; if (!marks.visible) return;
      var px = Math.min(2048 / W, 1500 / H), c = WT.canvas(W * px, H * px), g = c.getContext('2d'), f = WT.plan.facts({ w: 1000, h: 1000 * sc.h / sc.w, settings: { width_cm: sc.w } }, room);
      var dark = WT.isDark(sc.wall), ink = dark ? '#ffffff' : '#7b2f14', bg = dark ? 'rgba(20,18,16,.88)' : 'rgba(255,252,247,.94)', fs = Math.max(20, Math.min(46, 9.5 * px));
      var L = f.left * px, RR = (f.left + f.w) * px, t = f.top * px, b = (f.top + f.h) * px, foot = H * px;
      g.strokeStyle = g.fillStyle = ink; g.lineWidth = Math.max(2, px * 0.55); g.font = '600 ' + fs + 'px Inter, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      function dim(x1, y1, x2, y2, cm, at) {
        if (cm < 1) return;
        var v = Math.abs(x1 - x2) < 1, k = fs * 0.32, len = Math.hypot(x2 - x1, y2 - y1), txt = WT.plan.len(cm, sc.unit), tw = g.measureText(txt).width;
        g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); [[x1, y1], [x2, y2]].forEach(function (p) { g.moveTo(p[0] - (v ? k : 0), p[1] - (v ? 0 : k)); g.lineTo(p[0] + (v ? k : 0), p[1] + (v ? 0 : k)); }); g.stroke();
        at = at || 0.5; var mx = x1 + (x2 - x1) * at, my = y1 + (y2 - y1) * at;
        if (len < (v ? fs * 1.8 : tw + fs)) { if (v) mx += tw / 2 + fs * 0.7; else my -= fs; }
        mx = Math.max(tw / 2 + fs * 0.4, Math.min(c.width - tw / 2 - fs * 0.4, mx)); my = Math.max(fs * 0.8, Math.min(c.height - fs * 0.8, my));
        g.fillStyle = bg; g.beginPath(); g.roundRect(mx - tw / 2 - fs * 0.32, my - fs * 0.68, tw + fs * 0.64, fs * 1.36, fs * 0.3); g.fill(); g.fillStyle = ink; g.fillText(txt, mx, my + fs * 0.05);
      }
      var gap = fs * 0.75, oy = t > fs * 2 ? t - gap : b + gap, ox = L > fs * 2 ? L - gap : RR + gap;
      dim(L, oy, RR, oy, f.w); dim(ox, t, ox, b, f.h);
      var fx = L + Math.min((RR - L) * 0.2, 25 * px); dim(fx, b, fx, foot, f.bottom);
      var ly = t + (b - t) * 0.12; if (f.left <= f.right) dim(0, ly, L, ly, f.left, f.left > 110 ? 0.25 : 0.5); else dim(RR, ly, c.width, ly, f.right);
      if (marks.material.map) marks.material.map.dispose();
      var tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = R.capabilities.getMaxAnisotropy(); marks.material.map = tx; marks.material.needsUpdate = true;
      marks.scale.set(W / 100, H / 100, 1); marks.position.y = H / 200;
    }
    function setLight() {
      var l = sc.room.light, W = sc.room.wall_w / 100, H = sc.room.wall_h / 100, sky = shell.userData.sky.material, sh = sun.shadow.camera, reach = Math.max(W, H, DEPTH) * 0.75 + 0.6;
      casters.forEach(function (m) { m.castShadow = l === 'morning'; });
      if (l === 'morning') {          // low sun through the window, raking over the wall
        hemi.color.set('#dfe7f2'); hemi.groundColor.set('#b89a78'); hemi.intensity = 2.25; sky.color.set('#ffe9c4');
        sun.color.set('#ffd6a0'); sun.intensity = 3.4; sun.target.position.set(-W / 2 + 1.5, 0.95, 0); sun.position.set(-W / 2 - 4.2, 3.35, 4.3); fill.intensity = 0.35; fill.color.set('#fff2df'); fill.position.set(2, 3, 6); bulb.intensity = 0;
      } else if (l === 'day') {
        hemi.color.set('#ffffff'); hemi.groundColor.set('#d6c3a9'); hemi.intensity = 1.95; sky.color.set('#cfe3ef');
        sun.color.set('#fff7ea'); sun.intensity = 1.75; sun.target.position.set(0, 0.8, 0.4); sun.position.set(-W / 2 - 1.2, H + 2.1, 5); fill.intensity = 0.4; fill.color.set('#e4eefc'); fill.position.set(4, 2, 5); bulb.intensity = 0;
      } else {
        hemi.color.set('#7f8fb5'); hemi.groundColor.set('#4a3a30'); hemi.intensity = 0.95; sky.color.set('#1f2a45');
        sun.intensity = 0; fill.intensity = 0.16; fill.color.set('#ffcf9a'); fill.position.set(2, 3, 5); bulb.intensity = 3.3;
      }
      bulb.castShadow = l === 'lamp'; sun.castShadow = l !== 'lamp';
      lampG.userData.shade.material.emissiveIntensity = l === 'lamp' ? 1.15 : 0;
      sh.left = -reach; sh.right = reach; sh.top = reach; sh.bottom = -reach; sh.near = 0.1; sh.far = 14 + W; sh.updateProjectionMatrix();
      R.shadowMap.needsUpdate = true;
    }

    /* ------------------------------------------------ where you stand */
    var now = null, goal = null;
    function fit(w, hh, fov) { var t = Math.tan(fov * Math.PI / 360); return Math.max(hh / 2 / t, w / 2 / t / A.asp); }
    function spot(name) {
      var W = sc.room.wall_w / 100, H = sc.room.wall_h / 100, px = sc.room.x / 100 - W / 2, py = sc.room.y / 100, v;
      if (name === 'door') { var d = fit(W * 1.12, H * 1.24, 36) + DEPTH * 0.35, a = 0.52; v = { fov: 36, t: [-0.12 * W * 0.4, H * 0.45, DEPTH * 0.16], p: [Math.sin(a) * d, H * 0.45 + d * 0.13, Math.cos(a) * d] }; }
      else if (name === 'seat') v = { fov: 58, t: [px * 0.8, py * 0.55 + 1.12 * 0.45, 0], p: [px * 0.5, 1.12, 3.1] };
      else if (name === 'near') v = { fov: 62, t: [px, py, 0], p: [px - 0.12, Math.max(1.0, Math.min(1.6, py + 0.15)), 0.95] };
      else if (name === 'child') v = { fov: 60, t: [px * 0.8, py * 0.7 + 0.35, 0], p: [px * 0.4 - 0.35, 1.02, 2.5] };
      else v = { fov: 34, t: [0, H * 0.475, 0], p: [0, H * 0.5, fit(W * 1.1, H * 1.16, 34) + 0.1] };
      if (h.turn) {   // you dragged: step round the point you look at
        var dx = v.p[0] - v.t[0], dz = v.p[2] - v.t[2], ang = Math.atan2(dx, dz) + h.turn, len = Math.hypot(dx, dz);
        ang = Math.max(-1.05, Math.min(1.15, ang)); v.p[0] = v.t[0] + Math.sin(ang) * len; v.p[2] = v.t[2] + Math.cos(ang) * len;
      }
      return [v.p[0], v.p[1], v.p[2], v.t[0], v.t[1], v.t[2], v.fov];
    }
    function aim(jump) { goal = spot(h.name); marks.visible = sc.room.marks && !!sc.pic && h.name !== 'near';   // at arm's length a label would fill the view
      if (jump || !now || ctx.still) { now = goal.slice(); put(); } }
    function put() { cam.position.set(now[0], now[1], now[2]); cam.fov = now[6]; cam.updateProjectionMatrix(); cam.lookAt(now[3], now[4], now[5]); }

    A.apply = function (old) {
      var a = old && old.room, b = sc.room, first = !old;
      if (first || a.wall_w !== b.wall_w || a.wall_h !== b.wall_h || old.wall !== sc.wall) makeShell();
      if (first || a.furniture !== b.furniture || a.person !== b.person || a.wall_w !== b.wall_w) makeThings(); else placeThings();
      setPic(); drawMarks(); setLight(); aim(first);
    };
    A.setScene = function (next, was) { sc = next; A.apply(was); };
    A.aim = aim;
    A.wallPoint = function (cx, cy, box) {   // screen -> centimetres on the wall (from the left corner, from the floor)
      var ray = new T.Raycaster(); ray.setFromCamera(new T.Vector2((cx - box.left) / box.width * 2 - 1, -(cy - box.top) / box.height * 2 + 1), cam);
      var p = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 0, 1), 0), new T.Vector3());
      return p ? { x: p.x * 100 + sc.room.wall_w / 2, y: p.y * 100, on: ray.intersectObject(pic).length > 0 } : null;
    };
    A.screen = function (x, y, box) {   // the other way: centimetres on the wall -> pixels inside the stage, null behind the camera
      cam.updateMatrixWorld(); var v = new T.Vector3(x / 100 - sc.room.wall_w / 200, y / 100, 0.004).project(cam);
      return v.z > 1 ? null : [(v.x + 1) / 2 * box.width, (1 - v.y) / 2 * box.height];
    };
    A.tilt = function () { setPic(); };
    A.shot = function (w, hh) {
      var el = ctx.el, pr = R.getPixelRatio(), keep = [now, goal, A.asp], c = WT.canvas(w, hh);
      R.setPixelRatio(1); R.setSize(w, hh, false); A.asp = w / hh; cam.aspect = A.asp; goal = spot(h.name); now = goal.slice(); put(); R.shadowMap.needsUpdate = true; R.render(scene, cam);
      c.getContext('2d').drawImage(R.domElement, 0, 0);
      now = keep[0]; goal = keep[1]; A.asp = keep[2]; R.setPixelRatio(pr); R.setSize(Math.max(1, el.clientWidth), Math.max(1, el.clientHeight), false); cam.aspect = A.asp; put(); R.render(scene, cam);
      return c;
    };
    A.info = function () { return { calls: R.info.render.calls, triangles: R.info.render.triangles, cam: now, person: who ? who.position.toArray() : null }; };
    h.api = A; A.apply(null);
    var t0 = 0;
    return {
      frame: function (t, dt) {
        t0 = t;
        if (goal && now) { var k = 1 - Math.exp(-dt * 5), far = 0; for (var i = 0; i < 7; i++) { now[i] += (goal[i] - now[i]) * k; far += Math.abs(goal[i] - now[i]); } if (far > 0.0005) put(); }
        if (who && !ctx.still) { who.userData.head.rotation.x = 0.06 + Math.sin(t * 0.7) * 0.03; who.userData.head.rotation.y = Math.sin(t * 0.43) * 0.08; who.userData.arm.rotation.x = Math.sin(t * 1.5) * 0.035; who.userData.arm.rotation.y = Math.sin(t * 0.9) * 0.05; }
      },
      resize: function (w, hh) { A.asp = w / hh; aim(true); },
      dispose: function () { h.api = null; }
    };
  }

  RM.mount = function (el, sc, o) {
    o = o || {};
    var h = { scene: sc, name: o.view || 'door', turn: 0, api: null, on: true }, stage = null;
    var old = el.querySelector('.nd-still'); if (old) old.remove();
    if (!o.keepStill) el.insertAdjacentHTML('afterbegin', RM.still(sc));
    function start() { if (h.on && window.ND) stage = window.ND.stage(el, { fov: 36, camera: [3, 2, 7], look: [0, 1.2, 0], build: function (ctx) { return build(ctx, h); } }); }
    if (window.ND) start(); else window.addEventListener('load', start, { once: true });
    // drag the picture along the wall, or drag the room to look round it. Up and down stays with the page on touch screens.
    var d = null;
    function down(e) {
      if (!h.api || e.button > 0 || e.target.closest('a,button,input,select,label')) return;
      var b = el.getBoundingClientRect(), p = h.api.wallPoint(e.clientX, e.clientY, b);
      d = { id: e.pointerId, x: e.clientX, y: e.clientY, turn: h.turn, pic: !!(o.onmove && p && p.on), p0: p, rx: h.scene.room.x, ry: h.scene.room.y, moved: false };
    }
    function move(e) {
      if (!h.api) return;
      var b = el.getBoundingClientRect();
      if (!d) { if (o.onmove && e.pointerType === 'mouse') { var q = h.api.wallPoint(e.clientX, e.clientY, b); el.style.cursor = q && q.on ? 'move' : 'grab'; } return; }
      if (e.pointerId !== d.id) return;
      if (!d.moved) { if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return; d.moved = true; try { el.setPointerCapture(d.id); } catch (err) {} }
      if (d.pic) {
        var p = h.api.wallPoint(e.clientX, e.clientY, b); if (!p) return;
        var r = h.scene.room, x = Math.max(0, Math.min(r.wall_w, d.rx + p.x - d.p0.x)), y = Math.max(0, Math.min(r.wall_h, d.ry + p.y - d.p0.y));
        if (e.pointerType === 'touch') y = d.ry;
        o.onmove(Math.round(x), Math.round(y), false);
      } else { h.turn = Math.max(-1.6, Math.min(1.6, d.turn - (e.clientX - d.x) / b.width * 2.4)); h.api.aim(false); if (stage) stage.redraw(); }
    }
    function up(e) { if (d && e.pointerId === d.id) { if (d.pic && d.moved) o.onmove(h.scene.room.x, h.scene.room.y, true); d = null; } }
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    var api = {
      set: function (next) { var was = h.scene; h.scene = next; if (h.api) { h.api.setScene(next, was); if (stage) stage.redraw(); } else if (!o.keepStill) { var s = el.querySelector('.nd-still'); if (s) s.remove(); el.insertAdjacentHTML('afterbegin', RM.still(next)); } },
      view: function (name) { h.name = name; h.turn = 0; if (h.api) { h.api.aim(false); if (stage) stage.redraw(); } },
      viewName: function () { return h.name; },
      screen: function (x, y) { return h.api ? h.api.screen(x, y, el.getBoundingClientRect()) : null; },
      tilt: function (rad) { h.tilt = rad; if (h.api) { h.api.tilt(); if (stage) stage.redraw(); } },
      scene: function () { return h.scene; },
      info: function () { return h.api ? h.api.info() : null; },
      shot: function (w, hh, caption, bg) {
        if (!h.api) return null;
        var c = h.api.shot(w || 1800, hh || 1200), out = WT.canvas(c.width, c.height), g = out.getContext('2d');
        g.fillStyle = bg || '#efe9e1'; g.fillRect(0, 0, out.width, out.height); g.drawImage(c, 0, 0);
        if (caption) { var fs = Math.round(out.width / 62); g.font = '600 ' + fs + 'px Inter, Arial, sans-serif'; g.textBaseline = 'middle'; var tw = g.measureText(caption).width; g.fillStyle = 'rgba(20,18,16,.82)'; g.beginPath(); g.roundRect(fs, out.height - fs * 3, tw + fs * 1.6, fs * 2, fs * 0.5); g.fill(); g.fillStyle = '#fff'; g.fillText(caption, fs * 1.8, out.height - fs * 1.95); }
        return out;
      },
      dispose: function () { h.on = false; el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); if (stage) stage.dispose(); stage = null; h.api = null; }
    };
    el.__room = api;   // tests and the page's own buttons
    return api;
  };

  /* ---------------------------------------------------------------- a project in the room, for the pages (Python calls these)
     RM.open(el, p, {view, save, keepStill, onchange: fn(final)}) -> Promise of a controller. p needs image, w, h, settings (a project from WT.store,
     an example, or a shared link). ctl.patch({light: 'lamp', width_cm: 120, wall: '#..'}) changes and, with save, keeps it. */
  RM.open = function (el, p, o) {
    o = o || {}; if (typeof p === 'string') p = JSON.parse(p); if (typeof o === 'string') o = JSON.parse(o);
    return WT.loadImage(p.image).then(function (img) {
      p = Object.assign({}, p, { settings: WT.settings(p.settings) });
      var room = WT.plan.room(p), alive = true, saveT = 0, pend = null, r = null, sc = RM.sceneOf(img, p, room), says = null;
      var ROOM = ['wall_w', 'wall_h', 'x', 'y', 'person', 'furniture', 'light', 'show', 'bare', 'marks'];
      function flush() {
        clearTimeout(saveT); saveT = 0; if (!pend) return Promise.resolve(); var s = pend; pend = null;
        return WT.store.update(p.id, { settings: s }).then(function () { if (says) says('Saved'); }, function (e) { if (says) says(''); UI.toast('That change was not saved: ' + ((e && e.message) || e), 'error'); });
      }
      function keep() {
        if (!o.save || !p.id) return;
        pend = { room: p.settings.room, width_cm: p.settings.width_cm, wall: p.settings.wall, unit: p.settings.unit }; if (says) says('Saving…');
        clearTimeout(saveT); saveT = setTimeout(flush, 700);
      }
      var ctl = {
        project: function () { return p; }, room: function () { return room; }, image: function () { return img; },
        roomJson: function () { return JSON.stringify(Object.assign({}, room, { width_cm: p.settings.width_cm, wall: p.settings.wall, unit: p.settings.unit })); },
        /* {w, h, left, right, top, bottom, hidden: words; fits, verdict: [{bad, text}]} */
        facts: function () {
          var f = WT.plan.facts(p, room), u = p.settings.unit, out = { fits: f.fits, verdict: WT.plan.verdict(p, room), hint: WT.plan.sizeHint(p, room) }; out.hint.label = WT.plan.len(out.hint.cm, u);
          ['w', 'h', 'left', 'right', 'top', 'bottom', 'hidden'].forEach(function (k) { out[k] = WT.plan.len(f[k], u); });
          return JSON.stringify(out);
        },
        patch: function (q, live) {
          if (typeof q === 'string') q = JSON.parse(q);
          var s = Object.assign({}, p.settings), rm = Object.assign({}, s.room), before = room, was = p.settings, size = q.width_cm != null || q.wall_w != null || q.wall_h != null;
          Object.keys(q).forEach(function (k) { if (ROOM.indexOf(k) >= 0) rm[k] = q[k]; else if (['width_cm', 'wall', 'unit'].indexOf(k) >= 0) s[k] = q[k]; });
          if (s.width_cm) s.width_cm = Math.max(5, Math.min(1000, s.width_cm));
          if (q.wall_w != null && before.wall_w && rm.x != null) rm.x = rm.x / before.wall_w * Math.max(50, Math.min(3000, q.wall_w));   // stay at the same place on the wall
          s.room = rm; p.settings = s; room = WT.plan.room(p);
          if (size) s.room = Object.assign({}, rm, { wall_w: room.wall_w, wall_h: room.wall_h });
          var same = before.show === room.show && before.bare === room.bare, z = WT.sizeCm(p);
          sc = { pic: same ? sc.pic : WT.plan.picture(img, p, room), w: z.w, h: z.h, wall: s.wall, opacity: s.opacity, room: room, unit: s.unit };
          if (r) r.set(sc); if (!live) keep(); if (o.onchange && was !== s) o.onchange(!live);
        },
        view: function (v) { if (r) r.view(v); }, viewName: function () { return r ? r.viewName() : ''; },
        screen: function (x, y) { return r ? r.screen(x, y) : null; }, tilt: function (rad) { if (r) r.tilt(rad); },
        centre: function () { var rm = Object.assign({}, p.settings.room); delete rm.x; delete rm.y; p.settings = Object.assign({}, p.settings, { room: rm }); ctl.patch({}); },
        saved: function (fn) { says = fn; }, changed: function (fn) { o.onchange = fn; },
        shot: function () {
          var c = r && r.shot(1800, 1200, p.title + ' · ' + WT.fmtSize(p) + ' · WallTracer'); if (!c) { UI.toast('The 3D room is not ready yet, or this browser can\'t draw it.', 'error'); return; }
          c.toBlob(function (b) { RM.save(b, p.title + ' in the room.png'); }, 'image/png');
        },
        destroy: function () { if (!alive) return; alive = false; flush(); if (r) r.dispose(); }
      };
      r = RM.mount(el, sc, { view: o.view, keepStill: o.keepStill, onmove: o.fixed ? null : function (x, y, done) { ctl.patch({ x: x, y: y }, !done); } });
      return ctl;
    });
  };
  /* The same for a project's address: from the account or this browser. */
  RM.openId = function (el, id, o) { return WT.store.get(id).then(function (p) { return RM.open(el, p, o); }); };
  /* Your own copy of a shared picture (or an example), in the account or in this browser. */
  RM.copyOf = function (p) {
    if (typeof p === 'string') p = JSON.parse(p);
    return WT.loadImage(p.image).then(function (img) {
      var png = /^data:image\/svg/.test(p.image) ? WT.base(img, {}, 1800).toDataURL('image/png') : p.image, s = Object.assign({}, p.settings);
      return WT.store.create({ title: p.title, image: png, w: p.w, h: p.h, thumb: WT.thumb(img, 360), source: 'copy', settings: s });
    });
  };
  RM.save = function (blob, name) {
    if (!blob) { UI.toast('That picture could not be made.', 'error'); return; }
    var url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = String(name).replace(/[\\/:*?"<>|]+/g, ' ').trim();
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 4000); UI.toast('Saved to your downloads', 'ok');
  };

  /* A project -> what mount() wants. pic is made here (a second or less), room = WT.plan.room(p) or your own copy. */
  RM.sceneOf = function (img, p, room) {
    var s = WT.settings(p.settings), z = WT.sizeCm(p), r = room || WT.plan.room(p);
    return { pic: WT.plan.picture(img, p, r), w: z.w, h: z.h, wall: s.wall, opacity: s.opacity, room: r, unit: s.unit };
  };

  /* ---------------------------------------------------------------- the landing page's example murals (drawn here, no files) */
  function svg(w, h, body) { return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '"><rect width="' + w + '" height="' + h + '" fill="#fff"/>' + body + '</svg>'); }
  RM.EXAMPLES = [
    { key: 'hills', title: 'Evening hills', cm: 240, w: 1600, h: 900, wall: '#f3efe8', furniture: 'sofa', person: 170, make: function () {
      var t = '', x; for (x = 90; x < 1560; x += 118) { var H = 95 + x * 37 % 70, b = 812 - Math.sin(x / 230) * 22; t += '<path d="M' + x + ' ' + (b - H) + 'l40 ' + H + 'h-80z"/>'; }
      return svg(1600, 900, '<circle cx="1120" cy="300" r="150" fill="#e9a13b"/><path d="M0 520 210 330 330 430 560 190 790 440 930 340 1180 560 1370 420 1600 590V900H0z" fill="#8fb0ae"/><path d="M560 190 645 282 590 268 556 300 505 247z" fill="#f6efe2"/>' +
        '<path d="M0 640Q230 500 470 610T930 600T1330 590T1600 660V900H0z" fill="#c4552d"/><path d="M0 760Q330 640 700 740T1300 720T1600 770V900H0z" fill="#2f5d62"/><g fill="#1f3f43">' + t + '</g>'); } },
    { key: 'rainbow', title: 'Nursery rainbow', cm: 150, w: 1400, h: 900, wall: '#e3ddd3', furniture: 'none', person: 110, make: function () {
      var a = ['#c4552d', '#e9a13b', '#f0d9a8', '#7fa98f', '#4f7f94'], s = '', i; for (i = 0; i < 5; i++) { var r = 520 - i * 78; s += '<path d="M' + (700 - r) + ' 720a' + r + ' ' + r + ' 0 0 1 ' + 2 * r + ' 0" fill="none" stroke="' + a[i] + '" stroke-width="62"/>'; }
      function cl(x) { return '<path d="M' + x + ' 830a70 70 0 0 1 6-139a108 108 0 0 1 196-34a84 84 0 0 1 128 58a60 60 0 0 1-8 115z" fill="#f7ead9"/>'; }
      return svg(1400, 900, s + cl(76) + cl(912)); } },
    { key: 'leaf', title: 'Monstera leaf', cm: 80, w: 1000, h: 1100, wall: '#cfd8d3', furniture: 'sideboard', person: 170, make: function () {
      return svg(1000, 1100, '<path d="M500 1060C492 960 498 900 500 840" stroke="#3b6b4b" stroke-width="26" fill="none" stroke-linecap="round"/><path d="M500 850C330 900 120 800 90 590C60 380 170 190 330 130C420 96 480 130 500 180C520 130 580 96 670 130C830 190 940 380 910 590C880 800 670 900 500 850z" fill="#3f8a5c"/>' +
        '<g fill="#fff"><path d="M70 420 330 470 92 520zM150 250 370 370 118 330zM96 640 340 590 150 730zM930 420 670 470 908 520zM850 250 630 370 882 330zM904 640 660 590 850 730zM230 850 390 700 330 880zM770 850 610 700 670 880z"/></g><path d="M500 190V840M500 400 330 280M500 400 670 280M500 540 270 480M500 540 730 480M500 680 300 660M500 680 700 660" stroke="#8cc79a" stroke-width="14" fill="none" stroke-linecap="round"/>'); } }];
  /* An example as a project (never saved): the same shape WT.store gives. */
  RM.example = function (key) {
    var e = RM.EXAMPLES.filter(function (x) { return x.key === key; })[0] || RM.EXAMPLES[0];
    return { id: '', title: e.title, image: e.make(), w: e.w, h: e.h, source: 'example', settings: WT.settings({ look: 'shapes', width_cm: e.cm, wall: e.wall, room: { wall_w: 400, wall_h: 250, furniture: e.furniture, person: e.person, bare: true, y: e.furniture === 'none' ? 118 : e.furniture === 'sofa' ? 166 : 150 } }) };
  };
})();
