/* wt-paint.js: the paint list's picture side (window.WT.paintPage): the numbered map, lighting up one colour, the
   printed sheet and the map as a picture. The list itself is Python (Pages/Paint + Items/PaintRow); the sums are in wt-plan.js.
   WT.paintPage.open(el, project) -> Promise of a controller used by Pages/Paint. */
(function () {
  'use strict';
  var WT = window.WT = window.WT || {}, esc = UI.esc;
  var PP = WT.paintPage = {};
  PP.openId = function (el, id) { return WT.store.get(id).then(function (p) { return PP.open(el, p); }); };
  /* A short read-only list (shared links, the landing page): swatch, name, area, amount. */
  PP.mini = function (ul, img, p) {
    if (typeof p === 'string') p = JSON.parse(p);
    var l = WT.plan.list(WT.plan.colours(img, p).colours, p);
    ul.innerHTML = l.rows.filter(function (r) { return !r.skip; }).map(function (r) { return '<li><i style="background:' + esc(r.hex) + '"></i><b>' + esc(r.name || r.hex) + '</b><span>' + esc(r.areaText) + '</span><span>' + esc(r.needText) + '</span></li>'; }).join('');
    return l.litresText;
  };
  PP.open = function (el, p, o) {
    o = o || {}; if (typeof p === 'string') p = JSON.parse(p);
    return WT.loadImage(p.image).then(function (img) {
      p = Object.assign({}, p, { settings: WT.settings(p.settings) });
      var q, list, focus = '', saveT = 0, pend = false, roomToo = false, says = null, cv = document.createElement('canvas');
      cv.className = 'pn-map'; cv.setAttribute('role', 'img'); el.innerHTML = ''; el.appendChild(cv);
      function count() { q = WT.plan.colours(img, p); list = WT.plan.list(q.colours, p); }
      function draw() {
        var k = Math.max(1, Math.min(2, 1400 / q.w)), c = WT.plan.paintCanvas(q, list, { numbers: true, scale: k }), g = cv.getContext('2d');
        cv.width = c.width; cv.height = c.height; g.drawImage(c, 0, 0);
        cv.setAttribute('aria-label', 'The picture with a number in every colour. The list beside it says the same.');
        if (!focus) return;
        var i, n = -1; list.rows.forEach(function (r, x) { if (r.hex === focus) n = x; }); if (n < 0) return;
        var m = WT.canvas(q.w, q.h), G = m.getContext('2d'), id = G.createImageData(q.w, q.h), d = id.data, t = q.colours[n].rgb;
        for (i = 0; i < q.map.length; i++) { var on = q.map[i] === n; d[i * 4] = on ? t[0] : 250; d[i * 4 + 1] = on ? t[1] : 247; d[i * 4 + 2] = on ? t[2] : 242; d[i * 4 + 3] = on ? 255 : 215; }
        G.putImageData(id, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(m, 0, 0, cv.width, cv.height);
      }
      function flush() {
        clearTimeout(saveT); if (!pend) return; pend = false;
        WT.store.update(p.id, { settings: roomToo ? { paint: p.settings.paint, room: p.settings.room } : { paint: p.settings.paint } }).then(function () { if (says) says('Saved'); }, function (e) { if (says) says(''); UI.toast('That change was not saved: ' + ((e && e.message) || e), 'error'); });
      }
      count(); draw();
      var ctl = {
        title: function () { return p.title; },
        listJson: function () { return JSON.stringify(Object.assign({}, list, { paint: WT.plan.paint(p), size: WT.fmtSize(p), found: q.colours.length, coverValue: WT.plan.coverTo(list.cover, list.unit), done: p.painted || {}, shop: WT.plan.shop(list), have: UI.store.get('shop.' + p.id, {}) || {},
          wall: { w: WT.plan.room(p).wall_w, h: WT.plan.room(p).wall_h } })); },
        have: function (key, on) { var h = Object.assign({}, UI.store.get('shop.' + p.id, {}) || {}); if (on) h[key] = 1; else delete h[key]; UI.store.set('shop.' + p.id, h); },
        finish: function (hex, on) { return WT.finish(p, hex, on).then(function () { return true; }, function () { return false; }); },
        only: function (hex) { WT.only.set(p.id, hex); },
        wall: function (w, h) {   // the size of the wall, shared with Stand in the room
          p.settings = Object.assign({}, p.settings, { room: Object.assign({}, p.settings.room, w ? { wall_w: w } : {}, h ? { wall_h: h } : {}) }); count(); roomToo = pend = true; if (says) says('Saving…'); clearTimeout(saveT); saveT = setTimeout(flush, 700);
        },
        patch: function (x) {
          if (typeof x === 'string') x = JSON.parse(x);
          var was = WT.plan.paint(p), now = Object.assign({}, p.settings.paint, x);
          if (x.coverShown != null) { now.cover = WT.plan.coverFrom(x.coverShown, list.unit); delete now.coverShown; }
          p.settings = Object.assign({}, p.settings, { paint: now });
          var redraw = WT.plan.paint(p).n !== was.n || x.skip; count(); if (redraw) draw();
          pend = true; if (says) says('Saving…'); clearTimeout(saveT); saveT = setTimeout(flush, 700);
        },
        mark: function (hex) { focus = focus === hex ? '' : hex; draw(); return focus; },
        saved: function (fn) { says = fn; },
        text: function () {
          var L = [p.title + ', ' + WT.fmtSize(p), list.coats + (list.coats === 1 ? ' coat, ' : ' coats, ') + list.coverText + ', ' + list.extra + '% spare'];
          if (list.base.on) L.push('Wall colour: ' + list.base.areaText + ', ' + list.base.needText);
          list.rows.forEach(function (r) { L.push(r.no + '. ' + (r.name ? r.name + ' ' : '') + r.hex + ': ' + r.areaText + (r.skip ? ', bare wall' : ', ' + r.needText)); });
          L.push('', 'Shopping list'); WT.plan.shop(list).forEach(function (x) { L.push('- ' + x.name + (x.nos.length > 1 ? ' (colours ' + x.nos.join(', ') + ')' : '') + ': ' + x.buyText); });
          return L.join('\n');
        },
        map: function () { var c = WT.plan.paintCanvas(q, list, { numbers: true, scale: Math.max(1, 3000 / Math.max(q.w, q.h)) }); c.toBlob(function (b) { WT.room.save(b, p.title + ' paint map.png'); }, 'image/png'); },
        /* One page: the numbered map, swatches, amounts. Goes through the browser's print dialog (or "Save as PDF"). */
        print: function () {
          var us = list.unit === 'in', W = us ? 215.9 : 210, H = us ? 279.4 : 297, c = WT.plan.paintCanvas(q, list, { numbers: true, scale: Math.max(1, 1800 / Math.max(q.w, q.h)) });
          document.querySelectorAll('.wt-print-sheets, .wt-print-page').forEach(function (x) { x.remove(); });
          var box = document.createElement('div'), st = document.createElement('style'); box.className = 'wt-print-sheets'; st.className = 'wt-print-page';
          box.innerHTML = '<div class="pr-sheet pn-sheet" style="width:' + W + 'mm;height:' + H + 'mm;padding:12mm"><h1>' + esc(p.title) + ': paint list</h1><p>' + esc(WT.fmtSize(p)) + ' on the wall, ' + esc(list.areaText) + ', of which ' + esc(list.paintedText) + ' gets paint. ' +
            list.coats + (list.coats === 1 ? ' coat' : ' coats') + ' at ' + esc(list.coverText) + ', ' + list.extra + '% spare.</p><img class="pr-map" src="' + c.toDataURL('image/png') + '" alt=""><table><tr><th>No.</th><th></th><th>Paint</th><th>Area</th><th>Needed</th><th>Buy</th></tr>' +
            (list.base.on ? '<tr><td></td><td><i style="background:' + esc(p.settings.wall) + '"></i></td><td>The wall itself</td><td>' + esc(list.base.areaText) + '</td><td>' + esc(list.base.needText) + '</td><td>' + esc(list.base.buyText) + '</td></tr>' : '') +
            list.rows.map(function (r) { return '<tr><td>' + r.no + '</td><td><i style="background:' + esc(r.hex) + '"></i></td><td>' + (r.name ? esc(r.name) + ' <small>' + esc(r.hex) + '</small>' : esc(r.hex)) + '</td><td>' + esc(r.areaText) + '</td><td>' + esc(r.needText) + '</td><td>' + esc(r.buyText) + '</td></tr>'; }).join('') +
            '</table><p>Estimates: check the coverage on your own paint. Rough walls and pale colours over dark ones take more. Made with WallTracer.</p></div>';
          st.textContent = '@page { size: ' + W + 'mm ' + H + 'mm; margin: 0; }';
          document.body.appendChild(box); document.head.appendChild(st); document.documentElement.classList.add('wt-printing');
          function clean() { document.documentElement.classList.remove('wt-printing'); box.remove(); st.remove(); window.removeEventListener('afterprint', clean); }
          var im = box.querySelector('img');
          return (im.decode ? im.decode().catch(function () {}) : Promise.resolve()).then(function () { window.addEventListener('afterprint', clean); window.print(); setTimeout(clean, 1500); });
        },
        destroy: function () { flush(); }
      };
      return ctl;
    });
  };
})();
