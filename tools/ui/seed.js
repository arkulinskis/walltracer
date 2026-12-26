/* Sample data for the page check (new-dawn `nd.py check`): signs up a new member, makes three projects from the example
   murals (one tagged as half traced), shares one of them. window.SEED holds the addresses of the pages that need an id. */
(async function () {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, what, ms) {
    const end = Date.now() + (ms || 40000);
    while (Date.now() < end) { try { const v = fn(); if (v) return v; } catch (e) {} await sleep(150); }
    throw new Error('seed: timed out waiting for ' + what);
  }
  function type(i, v) { i.focus(); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); }
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  await until(() => window.UI_READY, 'the first page');
  window.UI_READY = false; location.hash = '#auth/signup';
  await until(() => window.UI_READY && $$('.au-card input').length >= 3, 'sign up');
  await sleep(400);
  const f = $$('.au-card input[type=text], .au-card input[type=email], .au-card input[type=password]');
  type(f[0], 'Robin Test'); type(f[1], 'seed' + Date.now() + Math.floor(Math.random() * 1e6) + '@example.com'); type(f[2], 'Seed-wall-Kq7-2026');
  const tick = document.querySelector('.au-card input[type=checkbox]'); if (tick && !tick.checked) tick.click();
  $$('.au-card .anvil-role-btn-block button').find((b) => /Create account/.test(b.textContent)).click();
  await until(() => location.hash.indexOf('#studio') === 0 && window.UI_READY, 'the studio');
  const made = [];
  for (const k of ['leaf', 'rainbow', 'hills']) made.push(await WT.room.copyOf(WT.room.example(k)));
  await WT.store.update(made[1].id, { settings: { grid: true, cols: 4 }, done: ['0,0', '1,0', '2,0', '3,0', '3,1', '2,1', '1,1', '0,1', '0,2', '1,2', '2,2', '3,2'] });
  const link = await UI.api('share_create', made[2].id);
  const id = encodeURIComponent(made[2].id);
  window.SEED = { room: '#room/' + id, paint: '#paint/' + id, edit: '#edit/' + id, project: '#project/' + id, mockup: '#mockup/' + id, print: '#print/' + id, trace: '#trace/' + id, lapse: '#edit/' + encodeURIComponent(made[1].id), see: '#see/' + link.link.token };
  await sleep(500);
  return window.SEED;
})()
