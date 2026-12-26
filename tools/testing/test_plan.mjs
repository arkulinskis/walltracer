// Hand-calculated examples for theme/assets/wt-plan.js (paint amounts, areas, wall gaps).   node tools/testing/test_plan.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const root = new URL('../../theme/assets/', import.meta.url);
const w = { WT: {} };
// the three small functions of wt.js the sums use (wt.js itself needs a browser)
const src = fs.readFileSync(new URL('wt.js', root), 'utf8');
const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
const ctx = vm.createContext({ window: w, WT: w.WT, Math, Object, console });
vm.runInContext(cut('WT.DEFAULTS =', 'WT.LOOKS =') + cut('WT.aspect =', 'WT.fmtSize ='), ctx);
vm.runInContext(fs.readFileSync(new URL('wt-plan.js', root), 'utf8'), ctx);
const P = w.WT.plan, near = (a, b, e = 0.005) => assert.ok(Math.abs(a - b) < e, `${a} should be ${b}`);
const picture = (wpx, hpx, at) => { const d = new Uint8ClampedArray(wpx * hpx * 4); for (let y = 0; y < hpx; y++) for (let x = 0; x < wpx; x++) d.set([...at(x, y), 255], (y * wpx + x) * 4); return d; };

// 200 x 100 cm = 2 m2, half red, half blue: 1 m2 each. 2 coats at 8 m2/L = 0.25 L, no spare.
let q = P.quantise(picture(200, 100, (x) => x < 100 ? [200, 30, 30] : [30, 60, 200]), 200, 100, 8);
assert.equal(q.colours.length, 2); near(q.colours[0].share, 0.5); near(q.colours[1].share, 0.5);
let p = { w: 200, h: 100, source: 'upload', settings: { width_cm: 200, unit: 'cm', paint: { coats: 2, cover: 8, extra: 0 } } };
let l = P.list(q.colours, p);
near(l.rows[0].m2, 1); near(l.rows[0].litres, 0.25); assert.equal(l.rows[0].needText, '250 ml'); assert.equal(l.rows[0].buyText, '250 ml'); assert.equal(l.rows[0].areaText, '1 m²');
p.settings.paint.extra = 10; l = P.list(q.colours, p);        // + 10% = 0.275 L: 280 ml, so the 500 ml can
assert.equal(l.rows[0].needText, '280 ml'); assert.equal(l.rows[0].buyText, '500 ml');

// inches: 120 x 60 in = 50 sq ft; a quarter of it = 12.5 sq ft; 2 coats at 350 sq ft/gal = 25/350 gal = 0.0714 gal = 9.14 fl oz -> 10
q = P.quantise(picture(240, 120, (x) => x < 60 ? [20, 120, 60] : [250, 200, 60]), 240, 120, 6);
p = { w: 240, h: 120, source: 'upload', settings: { width_cm: 304.8, unit: 'in', paint: { coats: 2, cover: P.coverFrom(350, 'in'), extra: 0 } } };
l = P.list(q.colours, p);
near(l.area * P.FT2, 50, 0.01); near(l.rows[1].m2 * P.FT2, 12.5, 0.05); near(l.rows[1].litres * P.FLOZ, 9.143, 0.05);
assert.equal(l.rows[1].needText, '10 fl oz'); assert.equal(l.rows[1].buyText, '1 qt'); assert.equal(P.coverTo(P.coverFrom(350, 'in'), 'in'), 350);
assert.equal(P.coverTo(8, 'in'), 326);

// a whole wall, 400 x 250 cm = 10 m2, 2 coats, 10 m2/L = 2 L -> a 2.5 L can; 7.2 L -> 5 L + 2.5 L; 12 L -> 2 x 5 L + 2.5 L
near(P.litres(10, { coats: 2, cover: 10, extra: 0 }), 2); assert.equal(P.fmtBuy(2, 'cm'), '2.5 L'); assert.equal(P.fmtBuy(7.2, 'cm'), '5 L + 2.5 L'); assert.equal(P.fmtBuy(12, 'cm'), '2 × 5 L + 2.5 L');
assert.equal(P.fmtBuy(9, 'cm'), '2 × 5 L'); assert.equal(P.fmtVol(3.785411784 * 1.5, 'in'), '1.5 gal'); assert.equal(P.fmtBuy(3.785411784 * 1.5, 'in'), '1 gal + 1 gal'.replace('1 gal + 1 gal', '2 × 1 gal'));

// where it sits: wall 400 x 250, picture 120 x 60 centred at 150 from the left, 145 from the floor
p = { w: 120, h: 60, source: 'upload', settings: { width_cm: 120, unit: 'cm', room: { wall_w: 400, wall_h: 250, x: 150, y: 145, furniture: 'none' } } };
let f = P.facts(p); assert.deepEqual([f.left, f.right, f.bottom, f.top], [90, 190, 115, 75]); assert.ok(f.fits); near(f.share, 0.072);
// a sofa 84 cm high in the middle (95 to 305 cm); the picture's lower edge at 60 cm: 24 cm hidden
p.settings.room = { wall_w: 400, wall_h: 250, x: 150, y: 90, furniture: 'sofa' }; assert.equal(P.facts(p).hidden, 24);
p.settings.room = { wall_w: 100, wall_h: 250, x: 50, y: 145 }; f = P.facts(p); assert.equal(f.left, -10); assert.ok(!f.fits); assert.match(P.verdict(p)[0].text, /10\s*cm past the left corner/);

// black lines with soft grey edges on white: two colours, no grey "paints"
q = P.quantise(picture(300, 300, (x) => { const m = x % 30; return m === 10 || m === 14 ? [128, 128, 128] : m > 10 && m < 14 ? [20, 20, 20] : [255, 255, 255]; }), 300, 300, 10);
assert.equal(q.colours.length, 2); assert.ok(q.colours[0].white && !q.colours[1].white); assert.equal(q.colours[1].hex, '#141414');
p = { w: 300, h: 300, source: 'lettering', settings: { width_cm: 100 } }; l = P.list(q.colours, p); assert.ok(l.rows[0].skip && !l.rows[1].skip, 'white is the bare wall for line art');
p.settings.paint = { skip: { [l.rows[0].hex]: false } }; assert.ok(!P.list(q.colours, p).rows[0].skip, 'your own choice wins');
// a turned picture swaps its sides: 100 wide, 200 high
near(P.facts({ w: 200, h: 100, settings: { width_cm: 100, rotate: 90 } }).h, 200);
// tape-measure lengths: 80 cm = 31.496 in = 31 1/2, 135 cm = 53.15 in = 53 1/8, 98.5 cm stays 98.5
assert.equal(P.len(80, 'in').replace(/\u00a0/g, ' '), '31 1/2 in'); assert.equal(P.len(135, 'in').replace(/\u00a0/g, ' '), '53 1/8 in'); assert.equal(P.len(98.5, 'cm').replace(/\u00a0/g, ' '), '98.5 cm'); assert.equal(P.len(1, 'in').replace(/\u00a0/g, ' '), '3/8 in');
assert.equal(P.len(-10, 'cm').replace(/\u00a0/g, ' '), '-10 cm'); assert.equal(P.len(0, 'in').replace(/\u00a0/g, ' '), '0 in'); assert.equal(P.len(304.8, 'in').replace(/\u00a0/g, ' '), '120 in');
// size hint: sofa 210 cm -> 140 to 157.5, shown as 140 to 160; an empty 400 cm wall -> 228.6 to 300, capped by the height (250 - 35 = 215 x aspect 1 = 215)
let h = P.sizeHint({ w: 1600, h: 900, settings: { width_cm: 240, room: { wall_w: 400, wall_h: 250, furniture: 'sofa' } } }); assert.deepEqual([h.lo, h.hi, h.cm], [140, 160, 150]);
h = P.sizeHint({ w: 500, h: 500, settings: { width_cm: 100, room: { wall_w: 400, wall_h: 250, furniture: 'none' } } }); assert.deepEqual([h.lo, h.hi], [215, 215]); assert.match(h.text, /about 215/);
// height above furniture: a 90 cm high picture over an 84 cm sofa hangs with its middle at 84 + 20 + 45 = 149; a 60 cm one stays at eye level
assert.equal(P.eyeLevel(90, 250, 84), 149); assert.equal(P.eyeLevel(60, 250, 84), 145); assert.equal(P.eyeLevel(135, 250, 84), 171.5); assert.equal(P.eyeLevel(60, 250), 145);
console.log('ALL OK (wt-plan.js)');
