// The sums in theme/assets/wt-wall.js: marks, bent walls, ladder zones, costs.   node tools/testing/test_wall.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const w = { WT: {} };
vm.runInContext(fs.readFileSync(new URL('../../theme/assets/wt-wall.js', import.meta.url), 'utf8'), vm.createContext({ window: w, Math, Object, Array, JSON }));
const { marks: M, bend: B, ladder: L, cost: C } = w.WT, near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} should be ${b}`);
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
const rot = (ax, ang) => { const l = Math.hypot(...ax), [x, y, z] = ax.map((v) => v / l), c = Math.cos(ang), s = Math.sin(ang), k = 1 - c; return [[c + x * x * k, x * y * k - z * s, x * z * k + y * s], [y * x * k + z * s, c + y * y * k, y * z * k - x * s], [z * x * k - y * s, z * y * k + x * s, c + z * z * k]]; };
const mul = (R, v) => R.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]), plus = (a, b) => a.map((v, i) => v + b[i]), d = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const noisy = (v, mm) => v.map((x) => x + gauss() * mm / 1000 / Math.sqrt(3));

// exact: a wall seen from another place in the room (turned about the vertical, moved) comes back exactly
const S = [[-0.7, 0.45, 0], [0.72, 0.3, 0], [0.4, -0.52, 0], [-0.68, -0.4, 0.02]];
let R = rot([0, 1, 0], 1.1), t = [2, 0.4, -3], P = S.map((v) => plus(mul(R, v), t)), r = M.check(S, P, { up: [0, 1, 0] });
assert.equal(r.state, 'good'); assert.ok(r.worst < 1e-3); near(d(M.move(r.T, [0.3, 0.2, 0]), plus(mul(R, [0.3, 0.2, 0]), t)), 0, 1e-9);
// no scaling: a wall 2% bigger is reported, not hidden
r = M.check(S, S.map((v) => v.map((x) => x * 1.02)), { up: [0, 1, 0] }); assert.ok(r.worst > 5, 'a scale error shows as an error');

// 6000 random walls: size, number of marks, walls turned any way, 3 mm of noise in every touch, both days
let good = 0, wrong = 0, off = [], exp = [], N = 6000;
for (let i = 0; i < N; i++) {
  const W = 0.6 + rnd() * 5, H = 0.5 + rnd() * 2.2, n = 3 + Math.floor(rnd() * 4);
  let true_ = Array.from({ length: n }, () => [(rnd() - 0.5) * W * 1.15, (rnd() - 0.5) * H * 1.15, 0]);
  if (!M.layout(true_, W, H).ok || M.spread(true_).rms[1] < M.spread(true_).rms[0] * 0.2) { i--; continue; }
  R = rot([0, 1, 0], rnd() * 6.28); t = [rnd() * 6 - 3, rnd(), rnd() * 6 - 3];
  const saved = true_.map((v) => noisy(v, 3)), touched = true_.map((v) => noisy(plus(mul(R, v), t), 3)), g = M.check(saved, touched, { up: [0, 1, 0], eye: plus(mul(R, [0, 0.2, 0.6]), t) });
  if (g.state === 'good' && g.moved == null && !g.swapped) good++; else if (g.state === 'bad') wrong++;
  if (g.T && g.state !== 'bad') { const c = [W / 2, H / 2, 0]; off.push(d(M.move(g.T, c), plus(mul(R, c), t)) * 1000); exp.push(M.expect(true_, W, H)); }
}
off.sort((a, b) => a - b);
assert.ok(good / N > 0.985, `good ${good} of ${N}`); assert.ok(wrong / N < 0.002, `refused ${wrong}`);
const rms = Math.sqrt(off.reduce((s, v) => s + v * v, 0) / off.length), erms = Math.sqrt(exp.reduce((s, v) => s + v * v, 0) / exp.length);
assert.ok(rms < erms * 1.15, `corner error ${rms} against the promised ${erms}`);
console.log(`marks: ${good} of ${N} random walls good, ${wrong} refused; picture corner off by ${off[off.length >> 1].toFixed(1)} mm (median), ${off[Math.floor(off.length * 0.95)].toFixed(1)} mm (95%)`);

// a mark that moved 3 to 30 cm: found by name with 4 or more marks, never accepted silently with 3
let found = 0, blamed = 0, silent = 0, T3 = 0, bad3 = 0; N = 3000;
for (let i = 0; i < N; i++) {
  const W = 1 + rnd() * 3, H = 1 + rnd() * 1.4, n = i % 4 === 0 ? 3 : 4 + Math.floor(rnd() * 3);
  const base = M.suggest(W, H).map(M.vec).concat([[0, H / 2 + 0.05, 0], [W * 0.2, -H * 0.1, 0]]).slice(0, n), k = Math.floor(rnd() * n), a = rnd() * 6.28, len = 0.03 + rnd() * 0.27;
  R = rot([0, 1, 0], rnd() * 6.28); t = [rnd(), 0, rnd()];
  const real = base.map((v, q) => q === k ? plus(v, [Math.cos(a) * len, Math.sin(a) * len, 0]) : v), g = M.check(base.map((v) => noisy(v, 2)), real.map((v) => noisy(plus(mul(R, v), t), 2)), { up: [0, 1, 0] });
  if (n === 3) { T3++; if (g.state !== 'good') bad3++; else if (len > 0.06 && g.worst < 4) silent++; continue; }
  if (g.moved === k) found++; else if (g.moved != null) blamed++;
  if (g.state === 'good' && g.moved == null && !g.swapped && len > 0.05) silent++;
}
assert.ok(found / (N - T3) > 0.8, `found ${found} of ${N - T3}`); assert.ok(blamed / (N - T3) < 0.03, `blamed another mark ${blamed}`); 
console.log(`moved mark: found ${found} of ${N - T3} (4 to 6 marks), another one blamed ${blamed}; with 3 marks ${bad3} of ${T3} reported; silently accepted ${silent}`);
assert.ok(silent / N < 0.03, `silent ${silent}`);

// two marks touched in the wrong order: put right, also for a perfect rectangle (gravity decides), 2000 times
let fixed = 0; N = 2000;
for (let i = 0; i < N; i++) {
  const W = 1 + rnd() * 3, H = 0.8 + rnd() * 1.4, box = i % 2 ? [[-W / 2, H / 2, 0], [W / 2, H / 2, 0], [W / 2, -H / 2, 0], [-W / 2, -H / 2, 0]] : M.suggest(W, H).map(M.vec);
  R = rot([0, 1, 0], rnd() * 6.28); const o = [0, 1, 2, 3], a = Math.floor(rnd() * 4), b = (a + 1 + Math.floor(rnd() * 3)) % 4; [o[a], o[b]] = [o[b], o[a]];
  const now = box.map((v) => noisy(mul(R, v), 2)), g = M.check(box.map((v) => noisy(v, 2)), o.map((k) => now[k]), { up: [0, 1, 0], eye: mul(R, [rnd() * 2 - 1, 0.3, 0.3 + rnd() * 2]) }), c = [W / 2, 0, 0];
  if (g.state === 'good' && g.swapped && d(M.move(g.T, c), mul(R, c)) < 0.02) fixed++;
}
assert.ok(fixed / N > 0.97, `swaps put right ${fixed} of ${N}`); console.log(`swapped marks put right: ${fixed} of ${N}`);
// a table: up is out of the picture
R = rot([1, 0, 0], -Math.PI / 2); r = M.check(S, S.map((v) => mul(R, v)), { up: [0, 0, 1] }); assert.equal(r.state, 'good');
// warnings before saving
assert.ok(!M.layout([[0, 0, 0], [0.5, 0.005, 0], [1, 0, 0]], 1, 1).ok); assert.match(M.layout([[0, 0, 0], [0.5, 0.005, 0], [1, 0, 0]], 1, 1).warn.join(), /one line/);
assert.match(M.layout([[0, 0, 0], [0.03, 0.2, 0], [0.05, 0.22, 0]], 1, 1).warn.join(), /cm apart/); assert.match(M.layout([[-0.1, 0, 0], [0.1, 0.02, 0], [0, 0.15, 0]], 5, 2.5).warn.join(), /far corner/);
assert.deepEqual([...M.layout(M.suggest(1.2, 0.8), 1.2, 0.8).warn], []); assert.match(M.layout([[-1, 1, 0], [1, 1, 0], [1, -1, 0], [-1, -1, 0]], 2, 2).warn.join(), /regular/);
assert.equal(M.check(S, [S[0], S[0], S[2], S[3]], {}).state, 'bad'); assert.equal(M.check(S.slice(0, 2), P.slice(0, 2)).state, 'bad');

// flat screens: a projector at an angle, 4 to 6 marks, 1000 times with half a pixel of noise
for (let i = 0; i < 1000; i++) {
  const h = [600 + rnd() * 500, rnd() * 120 - 60, 200 + rnd() * 200, rnd() * 120 - 60, 400 + rnd() * 300, 150 + rnd() * 150, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5], map = ([u, v]) => { const q = h[6] * u + h[7] * v + 1; return [(h[0] * u + h[1] * v + h[2]) / q, (h[3] * u + h[4] * v + h[5]) / q]; };
  const n = 4 + i % 3, uv = [[-0.05, 0.05], [1.05, 0.2], [0.9, 1.06], [-0.05, 0.9], [0.5, -0.05], [0.5, 0.5]].slice(0, n), g = M.flat(uv, uv.map(map).map((p) => p.map((x) => x + gauss() * 0.5)));
  assert.ok(g.ok, g.text); [[0, 0], [1, 0], [1, 1], [0, 1]].forEach((c, k) => assert.ok(Math.hypot(...g.corners[k].map((x, z) => x - map(c)[z])) < 8, 'corner'));
}
r = M.flat([[0, 0], [1, 0], [0, 1]], [[100, 100], [500, 100], [100, 300]]); assert.ok(r.ok); near(r.corners[2][0], 500, 1e-6); near(r.corners[2][1], 300, 1e-6);
assert.ok(!M.flat([[0, 0], [1, 0], [1, 1], [0, 1]], [[100, 100], [500, 100], [100, 300], [500, 300]]).ok, 'two dots swapped'); assert.ok(!M.flat([[0, 0], [1, 0], [0.5, 0]], [[0, 0], [9, 0], [5, 0]]).ok);

// bent walls: the way along the wall never changes, the middle stays, the folded part stands at the right angle
for (const s of [{ kind: 'corner', at: 30, angle: 90 }, { kind: 'corner', at: 70, angle: -90 }, { kind: 'slope', at: 60, angle: 40 }, { kind: 'column', round: 200 }, { kind: 'column', round: 150, inward: true }].map(B.shape)) {
  for (let i = 0; i < 400; i++) {
    const x = (rnd() - 0.5) * 1.4, y = (rnd() - 0.5), e = 1e-5, a = B.at(s, x, y, 1.4, 1), b = B.at(s, x + e, y, 1.4, 1), c = B.at(s, x, y + e, 1.4, 1);
    near(d(a.p, b.p) / e, 1, 0.02); near(d(a.p, c.p) / e, 1, 0.02); near(Math.hypot(...a.n), 1, 1e-9);
    near(a.n.reduce((q, v, k) => q + v * (b.p[k] - a.p[k]), 0) / e, 0, 0.02);
  }
  assert.deepEqual([...B.at(s, 0, 0, 1.4, 1).p].map((v) => v + 0), [0, 0, 0]);
}
r = B.at(B.shape({ kind: 'corner', at: 75, angle: 90 }), 0.5, 0.1, 1, 1).p; near(r[0], 0.25); near(r[2], 0.25);     // 25 cm past an inside corner = 25 cm towards you
r = B.at(B.shape({ kind: 'corner', at: 25, angle: -90 }), -0.5, 0, 1, 1).p; near(r[0], -0.25); near(r[2], -0.25);    // round an outside corner on the left = away
r = B.at(B.shape({ kind: 'column', round: 100 }), 0.25, 0, 0.5, 1).p; near(r[0], 1 / (2 * Math.PI)); near(r[2], -1 / (2 * Math.PI));   // a quarter of the way round
near(B.lines(B.shape({ kind: 'corner', at: 30 }), 200, 100)[0].at, 60); near(B.lines(B.shape({ kind: 'slope', at: 60 }), 200, 100)[0].at, 60); assert.equal(B.lines(B.shape({ kind: 'column', round: 100 }), 50, 9).length, 3);
assert.match(B.say(B.shape({ kind: 'column', round: 100 }), 120, 50, String), /overlap/); assert.equal(B.shape({}), null);

// ladder: 300 x 200 cm hanging 60 above the floor, you reach 190: 130 from the floor, 70 above; 100 wide places = 3, one height
let p = L.plan(300, 200, L.opts({}, 60)); assert.equal(p.places, 3); assert.equal(p.moves, 2); assert.equal(p.heights, 1); near(p.high, 70); near(p.low, 130); near(p.zones.reduce((s, z) => s + z.w * z.h, 0), 60000, 1e-6);
assert.equal(L.next(p, { 'z:0,0': 1 }).key, 'z:1,0'); assert.equal(L.next(p, Object.fromEntries(p.zones.map((z) => [z.key, 1]))), null);
p = L.plan(300, 400, L.opts({ tall: 80 }, 0)); assert.equal(p.heights, 3); assert.deepEqual(Array.from(p.zones.slice(0, 4), (z) => z.key), ['z:0,0', 'z:0,1', 'z:0,2', 'z:1,0'], 'one place from top to bottom, then move'); near(p.zones[0].to, 400);
assert.equal(L.plan(300, 100, L.opts({}, 60)).places, 0, 'low picture: no ladder');

// costs: headset 350 against 60 a day, 2 days, 20 trip = 140 a mural; 2 years
let q = C.sums({ murals: 1, days: 2, years: 2, headset: 350, rent: 60, trip: 20, projector: 360, app: 9 }); near(q.total.headset, 359); near(q.total.rent, 280); assert.equal(q.win, 'rent'); assert.equal(q.even, 2);
q = C.sums({ murals: 6, days: 2, years: 2, headset: 350, rent: 60, trip: 20, projector: 200 }); assert.equal(q.win, 'own'); near(q.per.rent, 140);
console.log('ALL OK (wall sums)');
