/* wt-plan.js: the sums behind "Stand in the room" and the paint list (window.WT.plan). No drawing on screen, no server.
   Everything is in centimetres and litres inside; only the text helpers know about inches, square feet and gallons.
   Loaded after wt.js. Checked by hand-calculated examples in tools/testing/test_plan.mjs (node).
   - WT.plan.room(p) / WT.plan.paint(p): a project's saved room and paint choices (settings.room / settings.paint) with defaults
   - WT.plan.facts(p): where the picture sits on the wall: gaps to floor, ceiling, corners, what hides behind furniture
   - WT.plan.quantise(rgba, w, h, n): a picture -> its few flat paint colours + which pixel is which colour
   - WT.plan.colours(img, p): the same for a project's finished picture (cached)
   - WT.plan.list(shares, p): area, litres and what to buy for every colour
   What the amounts assume: litres = area x coats / coverage, plus a spare share. Coverage differs per paint, so it is a
   setting; the default 8 m2 per litre (326 sq ft per US gallon) sits in the middle of the 250 to 400 sq ft per gallon
   Golden's Just Paint gives for one thin coat. */
(function () {
  'use strict';
  var WT = window.WT = window.WT || {};
  var PL = WT.plan = {};
  PL.IN = 2.54;                    // cm in an inch
  PL.FT2 = 10.7639104;             // square feet in a square metre
  PL.GAL = 3.785411784;            // litres in a US gallon
  PL.FLOZ = 33.8140227;            // US fluid ounces in a litre
  PL.COVER = 8;                    // m2 per litre, one coat

  /* Furniture at its real size in cm: width, height, depth (what stands against the wall). */
  PL.FURNITURE = {
    none: { label: 'Nothing', w: 0, h: 0, d: 0 },
    sofa: { label: 'Sofa', w: 210, h: 84, d: 92 },
    bed: { label: 'Double bed', w: 160, h: 108, d: 206 },
    sideboard: { label: 'Sideboard', w: 160, h: 78, d: 44 }
  };

  function num(v, d, lo, hi) { v = parseFloat(v); return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; }

  /* ------------------------------------------------------------------ the room */
  PL.room = function (p) {
    var s = WT.settings(p.settings), z = WT.sizeCm(p), r = s.room || {}, o = {};
    o.wall_w = num(r.wall_w, Math.max(360, Math.ceil((z.w + 60) / 10) * 10), 50, 3000);
    o.wall_h = num(r.wall_h, Math.max(250, Math.ceil((z.h + 40) / 10) * 10), 50, 1500);
    o.x = r.x == null ? o.wall_w / 2 : num(r.x, o.wall_w / 2, 0, o.wall_w);            // the picture's centre from the left corner
    o.y = r.y == null ? PL.eyeLevel(z.h, o.wall_h, (PL.FURNITURE[r.furniture] || PL.FURNITURE.none).h) : num(r.y, 145, 0, o.wall_h);       // ... and from the floor
    o.person = [0, 110, 170].indexOf(+r.person) >= 0 && r.person != null ? +r.person : 170;
    o.furniture = PL.FURNITURE[r.furniture] ? r.furniture : 'none';
    o.light = ['morning', 'day', 'lamp'].indexOf(r.light) >= 0 ? r.light : 'day';
    o.show = ['painted', 'paints', 'lines'].indexOf(r.show) >= 0 ? r.show : 'painted';
    o.bare = r.bare == null ? p.source !== 'upload' : !!r.bare;                       // white in the picture = the wall itself
    o.marks = r.marks == null ? true : !!r.marks;
    return o;
  };
  /* Where a picture usually hangs: its middle at 145 cm, higher when furniture stands below it (20 cm clear when that
     fits), moved when it would touch the floor or the ceiling. */
  PL.eyeLevel = function (h, wallH, below) {
    if (h >= wallH - 20) return wallH / 2;
    return Math.max(h / 2 + 10, Math.min(wallH - h / 2 - 10, Math.max(145, below ? below + 20 + h / 2 : 0)));
  };
  /* The gaps round the picture, in cm. Negative = it sticks out over that edge. hidden = how much of the picture's
     height the furniture (in the middle of the wall) covers, seen straight on. */
  PL.facts = function (p, room) {
    var r = room || PL.room(p), z = WT.sizeCm(p), f = PL.FURNITURE[r.furniture] || PL.FURNITURE.none;
    var o = { w: z.w, h: z.h, left: r.x - z.w / 2, right: r.wall_w - r.x - z.w / 2, bottom: r.y - z.h / 2, top: r.wall_h - r.y - z.h / 2 };
    var fl = r.wall_w / 2 - f.w / 2, fr = r.wall_w / 2 + f.w / 2;
    var over = f.w > 0 && o.left < fr && o.left + z.w > fl;
    o.hidden = over ? Math.max(0, Math.min(z.h, f.h - Math.max(0, o.bottom))) : 0;
    o.fits = o.left > -0.05 && o.right > -0.05 && o.bottom > -0.05 && o.top > -0.05;
    o.share = z.w * z.h / (r.wall_w * r.wall_h);
    return o;
  };

  /* ------------------------------------------------------------------ colours */
  function lab(r, g, b) {
    function l(v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
    function f(t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; }
    var R = l(r), G = l(g), B = l(b);
    var x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047), y = f(0.2126 * R + 0.7152 * G + 0.0722 * B), z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  PL.lab = lab;
  function d2(a, b) { var x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2]; return x * x + y * y + z * z; }
  function hex(c) { return '#' + c.map(function (v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? '0' : '') + v.toString(16); }).join(''); }
  /* How far c is from the straight line between a and b (soft edges between two colours lie on it). */
  function between(c, a, b) {
    var ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
    if (!L) return Infinity;
    var t = ((c[0] - a[0]) * ab[0] + (c[1] - a[1]) * ab[1] + (c[2] - a[2]) * ab[2]) / L;
    if (t <= 0.02 || t >= 0.98) return Infinity;
    return Math.sqrt(d2(c, [a[0] + t * ab[0], a[1] + t * ab[1], a[2] + t * ab[2]]));
  }

  /* data = RGBA bytes. Returns {colours: [{hex, rgb, share, white}], map: Uint8Array (index per pixel), w, h}.
     Always the same answer for the same picture (no random start). At most n colours, fewer when the picture has fewer. */
  PL.quantise = function (data, w, h, n) {
    n = Math.max(2, Math.min(16, n | 0));
    var N = w * h, i, k, x, y, flat = new Uint8Array(N), bins = {}, list = [];
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {     // flat = no edge here, so it is a real colour and not a soft border
      i = y * w + x; var o = i * 4, e = 0;
      [x ? -4 : 0, x < w - 1 ? 4 : 0, y ? -4 * w : 0, y < h - 1 ? 4 * w : 0].forEach(function (d) {
        e = Math.max(e, Math.abs(data[o] - data[o + d]), Math.abs(data[o + 1] - data[o + d + 1]), Math.abs(data[o + 2] - data[o + d + 2]));
      });
      flat[i] = e < 20 ? 1 : 0;
      var key = (data[o] >> 3) << 10 | (data[o + 1] >> 3) << 5 | (data[o + 2] >> 3), b = bins[key];
      if (!b) { b = bins[key] = { r: 0, g: 0, b: 0, n: 0, flat: 0 }; list.push(b); }
      b.r += data[o]; b.g += data[o + 1]; b.b += data[o + 2]; b.n++; b.flat += flat[i];
    }
    list.forEach(function (b) { b.rgb = [b.r / b.n, b.g / b.n, b.b / b.n]; b.lab = lab(b.rgb[0], b.rgb[1], b.rgb[2]); b.wt = b.flat + 0.05 * (b.n - b.flat); });
    list.sort(function (a, b) { return b.wt - a.wt || a.r - b.r; });
    // start from the biggest colour, then again and again the one that is furthest from all chosen (and not just a speck)
    var C = [list[0].lab.slice()];
    while (C.length < n) {
      var best = null, bs = 0;
      list.forEach(function (b) {
        var m = Infinity; C.forEach(function (c) { m = Math.min(m, d2(b.lab, c)); });
        var sc = m * Math.pow(b.wt, 0.4); if (m > 36 && sc > bs) { bs = sc; best = b; }
      });
      if (!best) break;
      C.push(best.lab.slice());
    }
    function near(l) { var m = Infinity, r = 0; for (var q = 0; q < C.length; q++) { var dd = d2(l, C[q]); if (dd < m) { m = dd; r = q; } } return r; }
    function settle(rounds) {
      for (var it = 0; it < rounds; it++) {
        var S = C.map(function () { return [0, 0, 0, 0]; });
        list.forEach(function (b) { var c = near(b.lab), s = S[c]; b.c = c; s[0] += b.lab[0] * b.wt; s[1] += b.lab[1] * b.wt; s[2] += b.lab[2] * b.wt; s[3] += b.wt; });
        S.forEach(function (s, q) { if (s[3]) C[q] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
      }
      list.forEach(function (b) { b.c = near(b.lab); });
    }
    settle(12);
    // drop colours that are only soft edges between two others, near doubles, and specks
    for (var again = true; again && C.length > 2;) {
      again = false;
      var T = C.map(function () { return { n: 0, flat: 0 }; });
      list.forEach(function (b) { T[b.c].n += b.n; T[b.c].flat += b.flat; });
      for (k = C.length - 1; k >= 0 && !again; k--) {
        var gone = T[k].n / N < 0.002;
        for (var a = 0; a < C.length && !gone; a++) for (var c2 = 0; c2 < C.length && !gone; c2++) {
          if (a === k || c2 === k) continue;
          if (a === c2) gone = d2(C[a], C[k]) < 49 && T[k].n <= T[a].n;
          else if (T[k].flat < 0.12 * T[k].n) gone = between(C[k], C[a], C[c2]) < 12;
        }
        if (gone) { C.splice(k, 1); settle(3); again = true; }
      }
    }
    // the colour people mix = the most common exact shade in each group (a mean would drift towards the edges)
    var rep = C.map(function () { return null; });
    list.forEach(function (b) { if (!rep[b.c] || b.wt > rep[b.c].wt) rep[b.c] = b; });
    var big = C.map(function (c, q) {
      var tot = [0, 0, 0, 0]; list.forEach(function (b) { if (b.c === q) { tot[0] += b.rgb[0] * b.wt; tot[1] += b.rgb[1] * b.wt; tot[2] += b.rgb[2] * b.wt; tot[3] += b.wt; } });
      return rep[q] && rep[q].wt > 0.4 * tot[3] ? rep[q].rgb : tot.slice(0, 3).map(function (v) { return v / (tot[3] || 1); });
    });
    var map = new Uint8Array(N), memo = {};
    for (i = 0; i < N; i++) {
      var q4 = i * 4, kk = (data[q4] >> 3) << 10 | (data[q4 + 1] >> 3) << 5 | (data[q4 + 2] >> 3);
      if (memo[kk] == null) memo[kk] = bins[kk].c;
      map[i] = memo[kk];
    }
    map = tidy(tidy(map, w, h, C.length), w, h, C.length);
    var count = C.map(function () { return 0; }); for (i = 0; i < N; i++) count[map[i]]++;
    var order = count.map(function (v, q) { return q; }).filter(function (q) { return count[q] > 0; }).sort(function (a, b) { return count[b] - count[a]; });
    var to = []; order.forEach(function (q, r) { to[q] = r; });
    for (i = 0; i < N; i++) map[i] = to[map[i]];
    return { w: w, h: h, map: map, colours: order.map(function (q) {
      var l = lab(big[q][0], big[q][1], big[q][2]);
      return { hex: hex(big[q]), rgb: big[q].map(Math.round), share: count[q] / N, white: l[0] > 94 && Math.hypot(l[1], l[2]) < 6 };
    }) };
  };
  /* A pixel that disagrees with 3 of its 4 neighbours joins them: no one-pixel fringes in the areas. */
  function tidy(m, w, h, n) {
    var out = new Uint8Array(m);
    for (var y = 1; y < h - 1; y++) for (var x = 1; x < w - 1; x++) {
      var i = y * w + x, a = m[i - 1], b = m[i + 1], c = m[i - w], d = m[i + w], v = m[i];
      if ((a === b && a === c && a !== v) || (a === b && a === d && a !== v) || (a === c && a === d && a !== v)) out[i] = a;
      else if (b === c && b === d && b !== v) out[i] = b;
    }
    return out;
  }

  /* ------------------------------------------------------------------ the paint list */
  PL.paint = function (p) {
    var q = WT.settings(p.settings).paint || {};
    return { n: Math.round(num(q.n, 8, 2, 12)), coats: Math.round(num(q.coats, 2, 1, 5)), cover: num(q.cover, PL.COVER, 1, 30), extra: Math.round(num(q.extra, 10, 0, 100)),
      skip: q.skip || {}, names: q.names || {}, base: !!q.base };
  };
  var last = null;
  /* The finished picture (turned, mirrored, contrast) split into its paints; the biggest picture side is 900 px. */
  PL.colours = function (img, p) {
    var s = WT.settings(p.settings), n = PL.paint(p).n, key = [n, s.rotate, s.mirror, s.contrast, s.brightness, s.invert].join('|');
    if (last && last.img === img && last.key === key) return last.q;
    var cv = WT.process(img, Object.assign({}, s, { look: 'photo' }), 900), d = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cv.width, cv.height);
    var q = PL.quantise(d.data, cv.width, cv.height, n);
    last = { img: img, key: key, q: q };
    return q;
  };
  /* Litres for an area: area x coats / coverage + the spare share. */
  PL.litres = function (m2, o) { return m2 * o.coats / o.cover * (1 + o.extra / 100); };
  /* Rows for every colour + the totals. A colour counts as bare wall (no paint) when it was switched off, or when it is
     white and "white is the bare wall" is on for this project; an explicit choice (skip[hex] true / false) wins. */
  PL.list = function (colours, p) {
    var o = PL.paint(p), r = PL.room(p), z = WT.sizeCm(p), u = WT.settings(p.settings).unit, area = z.w * z.h / 1e4, tot = 0, lit = 0;
    var rows = colours.map(function (c, i) {
      var skip = o.skip[c.hex] != null ? !!o.skip[c.hex] : (c.white && r.bare), m2 = area * c.share, L = skip ? 0 : PL.litres(m2, o);
      if (!skip) { tot += m2; lit += L; }
      return { no: i + 1, hex: c.hex, name: o.names[c.hex] || '', share: c.share, m2: m2, litres: L, skip: skip,
        areaText: PL.fmtArea(m2, u), needText: skip ? 'Bare wall' : PL.fmtVol(L, u), buyText: skip ? '' : PL.fmtBuy(L, u) };
    });
    var wall = r.wall_w * r.wall_h / 1e4, wl = PL.litres(wall, o);
    return { unit: u, coats: o.coats, cover: o.cover, extra: o.extra, area: area, rows: rows, painted: tot, litres: lit,
      areaText: PL.fmtArea(area, u), paintedText: PL.fmtArea(tot, u), litresText: PL.fmtVol(lit, u), coverText: PL.fmtCover(o.cover, u),
      base: { on: o.base, m2: wall, litres: wl, areaText: PL.fmtArea(wall, u), needText: PL.fmtVol(wl, u), buyText: PL.fmtBuy(wl, u) } };
  };

  /* What to put in the basket: colours you gave the same name are one paint, so their amounts are added before the cans are chosen.
     [{key, name, hex: [..], nos: [..], litres, needText, buyText, wall}] */
  PL.shop = function (list) {
    var out = [], by = {};
    if (list.base.on) out.push({ key: 'wall', name: 'The wall itself', hex: [], nos: [], litres: list.base.litres, wall: true });
    list.rows.forEach(function (r) {
      if (r.skip) return; var k = r.name ? r.name.trim().toLowerCase() : r.hex, x = by[k];
      if (!x) { x = by[k] = { key: k, name: r.name || r.hex, hex: [], nos: [], litres: 0, wall: false }; out.push(x); }
      x.hex.push(r.hex); x.nos.push(r.no); x.litres += r.litres;
    });
    out.forEach(function (x) { x.needText = PL.fmtVol(x.litres, list.unit); x.buyText = PL.fmtBuy(x.litres, list.unit); });
    return out;
  };

  /* ------------------------------------------------------------------ words */
  function up(v, step) { return Math.ceil(v / step - 1e-6) * step; }
  function trim(v, d) { return String(+v.toFixed(d)); }
  PL.fmtArea = function (m2, u) {
    if (u === 'in') { var f = m2 * PL.FT2; return f < 0.1 ? 'under 0.1 sq ft' : trim(f, f < 10 ? 1 : 0) + ' sq ft'; }
    return m2 < 0.01 ? 'under 0.01 m²' : trim(m2, m2 < 10 ? 2 : 1) + ' m²';
  };
  /* Amounts are rounded UP, so a rounded number never leaves you short. */
  PL.fmtVol = function (L, u) {
    if (u === 'in') {
      var oz = L * PL.FLOZ;
      if (oz < 32) return Math.max(1, up(oz, oz < 4 ? 0.5 : 1)) + ' fl oz';
      return oz < 128 ? trim(up(oz / 32, 0.1), 1) + ' qt' : trim(up(oz / 128, 0.1), 1) + ' gal';
    }
    return L < 1 ? Math.max(10, up(L * 1000, 10)) + ' ml' : trim(up(L, 0.1), 1) + ' L';
  };
  PL.CANS = { cm: [[0.1, '100 ml'], [0.25, '250 ml'], [0.5, '500 ml'], [1, '1 L'], [2.5, '2.5 L'], [5, '5 L']],
    'in': [[2 / PL.FLOZ, '2 fl oz'], [8 / PL.FLOZ, '8 fl oz'], [32 / PL.FLOZ, '1 qt'], [PL.GAL, '1 gal']] };
  /* The smallest usual can that holds it; more than the biggest can = several of those plus one for the rest. */
  PL.cans = function (L, u) {
    var C = PL.CANS[u === 'in' ? 'in' : 'cm'], out = [], top = C[C.length - 1], k = 0;
    while (L > top[0] + 1e-9) { k++; L -= top[0]; }
    if (k) out.push([k, top[1]]);
    if (L > 1e-9) { for (var i = 0; i < C.length; i++) if (L <= C[i][0] + 1e-9) { if (k && i === C.length - 1) out[0][0]++; else out.push([1, C[i][1]]); break; } }
    return out;
  };
  PL.fmtBuy = function (L, u) { return PL.cans(L, u).map(function (c) { return (c[0] > 1 ? c[0] + ' × ' : '') + c[1]; }).join(' + '); };
  PL.coverFrom = function (v, u) { return u === 'in' ? v / PL.FT2 / PL.GAL : +v; };            // sq ft per gallon -> m2 per litre
  PL.coverTo = function (c, u) { return u === 'in' ? Math.round(c * PL.FT2 * PL.GAL) : Math.round(c * 10) / 10; };
  PL.fmtCover = function (c, u) { return PL.coverTo(c, u) + (u === 'in' ? ' sq ft per gallon' : ' m² per litre'); };
  /* A length to mark with a tape measure: to half a centimetre, or to an eighth of an inch ("31 1/2 in"). */
  PL.len = function (cm, u) {
    var neg = cm < 0 ? '-' : ''; cm = Math.abs(cm);
    if (u !== 'in') return neg + Math.round(cm * 2) / 2 + '\u00a0cm';   // no-break spaces: a length never splits over two lines
    var e = Math.round(cm / 2.54 * 8), whole = Math.floor(e / 8), f = ['', '1/8', '1/4', '3/8', '1/2', '5/8', '3/4', '7/8'][e % 8];
    return neg + (whole || !f ? whole : '') + (whole && f ? '\u00a0' : '') + f + '\u00a0in';
  };

  /* The decorator's rule of thumb: two thirds to three quarters of the furniture below it (or 4/7 to 3/4 of an empty wall), and
     never so high that less than 15 cm is left above and 20 cm below. {lo, hi, cm: a width to try, text} */
  PL.sizeHint = function (p, room) {
    room = room || PL.room(p);
    var u = WT.settings(p.settings).unit, f = PL.FURNITURE[room.furniture], base = f.w || room.wall_w, step = u === 'in' ? 2.54 : 5;
    var most = Math.max(step, (room.wall_h - f.h - 35) * WT.aspect(p)), hi = Math.min(base * 0.75, most, room.wall_w), lo = Math.min(base * (f.w ? 2 / 3 : 4 / 7), hi);
    function r(v) { return Math.max(step, Math.round(v / step) * step); }
    var a = r(lo), b = r(hi), what = f.w ? 'Above a ' + f.label.toLowerCase() + ' of ' + PL.len(f.w, u) : 'On an empty wall of ' + PL.len(room.wall_w, u);
    return { lo: a, hi: b, cm: r((lo + hi) / 2), text: what + ', ' + (a === b ? 'about ' + PL.len(a, u) : PL.len(a, u) + ' to ' + PL.len(b, u)) + ' wide usually looks balanced. That is a rule of thumb for a framed picture; a mural may fill the wall.' };
  };

  /* One or two plain sentences about the size, for the room page, the editor and shared links. */
  PL.verdict = function (p, room) {
    var f = PL.facts(p, room), u = WT.settings(p.settings).unit, out = [];
    if (!f.fits) {
      var off = [];
      if (f.left < 0) off.push(PL.len(-f.left, u) + ' past the left corner');
      if (f.right < 0) off.push(PL.len(-f.right, u) + ' past the right corner');
      if (f.top < 0) off.push(PL.len(-f.top, u) + ' above the wall');
      if (f.bottom < 0) off.push(PL.len(-f.bottom, u) + ' below the floor');
      out.push({ bad: true, text: 'It does not fit: ' + off.join(', ') + '.' });
    } else {
      var pc = Math.round(f.share * 100);
      out.push({ bad: false, text: 'It covers ' + (pc < 1 ? 'under 1' : pc) + '% of the wall.' });
    }
    if (f.hidden > 0.5) out.push({ bad: true, text: 'The furniture hides the lowest ' + PL.len(f.hidden, u) + ' of it.' });
    return out;
  };

  /* ------------------------------------------------------------------ pictures for the room and the paint map */
  /* White fades out, so the wall shows through (a mural on the wall and not a poster). */
  PL.bare = function (cv) {
    var c = WT.canvas(cv.width, cv.height), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(cv, 0, 0);
    var id = g.getImageData(0, 0, c.width, c.height), d = id.data;
    for (var i = 0; i < d.length; i += 4) {
      var m = Math.min(d[i], d[i + 1], d[i + 2]), sat = Math.max(d[i], d[i + 1], d[i + 2]) - m;
      if (m > 225 && sat < 12) {   // near white only (cream stays); un-mix it from soft edges so no pale rim is left
        var a = m >= 250 ? 0 : (250 - m) / 25;
        if (a > 0) for (var k = 0; k < 3; k++) d[i + k] = Math.max(0, Math.min(255, (d[i + k] - 255 * (1 - a)) / a));
        d[i + 3] = Math.round(d[i + 3] * a);
      }
    }
    g.putImageData(id, 0, 0);
    return c;
  };
  /* The picture in only its paint colours. o.skip = leave bare wall see-through; o.numbers = numbers and borders (the map). */
  PL.paintCanvas = function (q, list, o) {
    o = o || {};
    var k = o.scale || 1, c = WT.canvas(q.w, q.h), g = c.getContext('2d'), id = g.createImageData(q.w, q.h), d = id.data, i, n = q.w * q.h;
    var rgb = q.colours.map(function (x) { return x.rgb; }), off = list.rows.map(function (r) { return r.skip; });
    for (i = 0; i < n; i++) {
      var v = q.map[i], t = rgb[v], z = i * 4;
      if (off[v]) { d[z] = d[z + 1] = d[z + 2] = 255; d[z + 3] = o.numbers ? 255 : 0; continue; }
      var f = o.numbers ? 0.45 : 0;   // the map is pale, so the numbers read
      d[z] = t[0] + (255 - t[0]) * f; d[z + 1] = t[1] + (255 - t[1]) * f; d[z + 2] = t[2] + (255 - t[2]) * f; d[z + 3] = 255;
      if (o.numbers) { var x = i % q.w; if ((x && q.map[i - 1] !== v) || (i >= q.w && q.map[i - q.w] !== v)) { d[z] = d[z + 1] = d[z + 2] = 60; } }
    }
    g.putImageData(id, 0, 0);
    if (!o.numbers && k === 1) return c;
    var out = WT.canvas(q.w * k, q.h * k), G = out.getContext('2d');
    G.imageSmoothingEnabled = !o.numbers; G.drawImage(c, 0, 0, out.width, out.height);
    if (o.numbers) {
      var fs = Math.max(11, Math.round(out.width / 60));
      G.textAlign = 'center'; G.textBaseline = 'middle';
      PL.spots(q).forEach(function (s) {
        if (off[s.c]) return;
        var size = Math.max(fs * 0.8, Math.min(fs * 1.6, s.r * k * 1.1));
        G.font = '700 ' + size + 'px Inter, Arial, sans-serif';
        G.lineWidth = size * 0.28; G.lineJoin = 'round'; G.strokeStyle = '#fff'; G.strokeText(s.c + 1, s.x * k, s.y * k);
        G.fillStyle = '#1b1816'; G.fillText(s.c + 1, s.x * k, s.y * k);
      });
    }
    return out;
  };
  /* One good place for a number in every larger patch: the point furthest from the patch's border. */
  PL.spots = function (q) {
    var w = q.w, h = q.h, m = q.map, n = w * h, D = new Uint16Array(n), seen = new Uint8Array(n), out = [], x, y, i, least = Math.max(5, Math.round(Math.max(w, h) / 130));
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { i = y * w + x; D[i] = !x || !y || m[i - 1] !== m[i] || m[i - w] !== m[i] ? 1 : Math.min(D[i - 1], D[i - w]) + 1; }
    for (y = h - 1; y >= 0; y--) for (x = w - 1; x >= 0; x--) { i = y * w + x; D[i] = x === w - 1 || y === h - 1 || m[i + 1] !== m[i] || m[i + w] !== m[i] ? 1 : Math.min(D[i], D[i + 1] + 1, D[i + w] + 1); }
    for (i = 0; i < n; i++) {
      if (seen[i]) continue;
      var st = [i], c = m[i], best = i; seen[i] = 1;
      while (st.length) {
        var j = st.pop(), jx = j % w; if (D[j] > D[best]) best = j;
        if (jx && !seen[j - 1] && m[j - 1] === c) { seen[j - 1] = 1; st.push(j - 1); }
        if (jx < w - 1 && !seen[j + 1] && m[j + 1] === c) { seen[j + 1] = 1; st.push(j + 1); }
        if (j >= w && !seen[j - w] && m[j - w] === c) { seen[j - w] = 1; st.push(j - w); }
        if (j < n - w && !seen[j + w] && m[j + w] === c) { seen[j + w] = 1; st.push(j + w); }
      }
      if (D[best] >= least) out.push({ c: c, x: best % w, y: (best / w) | 0, r: D[best] });
    }
    return out;
  };
  /* What hangs in the 3D room for a project: a canvas for room.show = painted | paints | lines. */
  PL.picture = function (img, p, room) {
    var s = WT.settings(p.settings), r = room || PL.room(p);
    if (r.show === 'lines') return WT.process(img, s, 1400);
    if (r.show === 'paints') { var q = PL.colours(img, p); return PL.paintCanvas(q, PL.list(q.colours, p), {}); }
    var cv = WT.process(img, Object.assign({}, s, { look: 'photo' }), 1600);
    return r.bare ? PL.bare(cv) : cv;
  };
})();
