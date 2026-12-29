// Several fingers at once on the built screen, in Chromium with a touch screen. node test/touch.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, hasTouch: true });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  await page.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    window.clicks = [];
    window.addEventListener('click', ({ target }) => window.clicks.push(target.closest('button')?.getAttribute('aria-label')));
  });
  const wait = (ms) => page.waitForTimeout(ms);
  const until = async (read, want, what) => {
    let got;
    for (let i = 0; i < 40; i++) { got = await read(); if (got === want) return; await wait(50); }
    assert.equal(got, want, what);
  };

  // Real touches: a start and a move say where every finger is, and an end which one went up
  const session = await context.newCDPSession(page);
  const fingers = new Map();
  const send = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
  const down = (id, [x, y]) => { fingers.set(id, { id, x, y }); return send('touchStart', [...fingers.values()]); };
  const move = (id, [x, y]) => { fingers.set(id, { id, x, y }); return send('touchMove', [...fingers.values()]); };
  const up = (id) => { const last = fingers.get(id); fingers.delete(id); return send('touchEnd', [last]); };
  const middle = async (what) => { const b = await what.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const tap = async (id, what, ms = 50) => { await down(id, await middle(what)); await wait(ms); await up(id); };

  const exec = (no) => page.locator('.exec').nth(no - 1);
  const key = (no, id) => exec(no).locator(`.key--${id}`);
  const fader = (no) => exec(no).locator('.fader');
  const level = async (no) => Number(await fader(no).getAttribute('aria-valuenow'));
  const runs = (no) => exec(no).evaluate((e) => e.classList.contains('is-running'));
  const cell = (pool, text) => page.locator(`.${pool} .cell`, { hasText: text }).first();
  const picked = () => page.locator('.mark.is-picked').count();
  const encoder = (id) => page.locator(`.encoder--${id}`);

  // two faders with two hands, each its own way
  let one = await middle(fader(1));
  let two = await middle(fader(2));
  const [was1, was2] = [await level(1), await level(2)];
  await down(1, one);
  await down(2, two);
  for (let i = 1; i <= 8; i++) { await move(1, [one[0], one[1] - i * 2]); await move(2, [two[0], two[1] + i * 5]); }
  await up(1);
  await wait(50);
  assert.ok(await level(1) > was1 && await level(2) < was2, 'two faders');
  const rest = await level(2);
  await move(2, [two[0], two[1]]);
  await wait(50);
  assert.ok(await level(2) > rest, 'the second goes on when the first is gone');
  await up(2);

  // keys work while a finger is on a fader, one press at a time
  await down(1, one);
  await move(1, [one[0], one[1] + 20]);
  await tap(2, key(6, 'go'));
  await until(() => runs(6), true, 'Go with a hand on a fader');
  await tap(2, key(6, 'off'));
  await until(() => runs(6), false, 'Off with a hand on a fader');
  await up(1);
  await tap(1, cell('groups', 'All pars'));
  await until(picked, 8, 'a tap alone');

  // a flash that is held, while the other hand picks a colour and a fixture on the stage
  await down(1, await middle(key(7, 'flash')));
  await until(() => runs(7), true);
  await tap(2, cell('presets', 'Red'));
  await until(() => cell('presets', 'Red').evaluate((e) => e.classList.contains('is-on')), true, 'a colour with a flash held');
  await tap(2, page.locator('.mark[data-id="201"]'));
  await until(picked, 9, 'a fixture with a flash held');
  assert.equal(await runs(7), true, 'the flash is still held');
  await up(1);
  await until(() => runs(7), false);

  // two keys at the same moment, and three
  const count = await page.evaluate(() => window.clicks.length);
  for (const [id, no] of [[1, 5], [2, 6], [3, 7]]) await down(id, await middle(key(no, 'go')));
  for (const id of [2, 1, 3]) await up(id);
  for (const no of [5, 6, 7]) await until(() => runs(no), true, `three at once: ${no}`);
  await wait(500);
  // The click of the flash above can still be on its way on a slow computer, so only these keys count
  const pressed = (await page.evaluate((from) => window.clicks.slice(from), count));
  if (process.env.CLICKS) console.log(pressed);
  assert.deepEqual(pressed.filter((name) => name?.startsWith('Go ')).sort(), ['Go Blinder', 'Go Par chase', 'Go Strobe'], `each once: ${pressed}`);

  // a slow press is a press too
  await tap(1, key(5, 'off'), 900);
  await until(() => runs(5), false, 'a slow press');
  await tap(1, key(5, 'go'), 200);
  await until(() => runs(5), true);
  for (const no of [5, 6, 7]) await tap(1, key(no, 'off'));

  // two flashes that slide apart don't zoom, and don't let go
  const [left, right] = [await middle(key(5, 'flash')), await middle(key(7, 'flash'))];
  await down(1, left);
  await down(2, right);
  for (let i = 1; i <= 15; i++) { await move(1, [left[0] - i * 4, left[1]]); await move(2, [right[0] + i * 4, right[1]]); }
  await wait(100);
  assert.deepEqual([await runs(5), await runs(7)], [true, true], 'two flashes');
  assert.equal(await page.evaluate(() => window.visualViewport.scale), 1, 'zoomed');
  await up(1);
  await until(() => runs(5), false);
  assert.equal(await runs(7), true);
  await up(2);
  await until(() => runs(7), false);

  // neither do two on empty places
  const [a, b] = [await middle(page.locator('.stage__count')), await middle(page.locator('.presets .pool'))];
  await down(1, a);
  await down(2, b);
  for (let i = 1; i <= 15; i++) { await move(1, [a[0] - i * 4, a[1]]); await move(2, [b[0] + i * 4, b[1]]); }
  await up(1);
  await up(2);
  assert.equal(await page.evaluate(() => window.visualViewport.scale), 1, 'zoomed on the panels');

  // two fingers on one flash: it goes on until the last one is gone
  await down(1, left);
  await down(2, [left[0] + 12, left[1]]);
  await up(1);
  await wait(80);
  assert.equal(await runs(5), true, 'one of two fingers on a flash');
  await up(2);
  await until(() => runs(5), false);

  // a second finger on a fader doesn't make it jump
  one = await middle(fader(1));
  const before = await level(1);
  await down(1, one);
  await down(2, [one[0], one[1] + 40]);
  await move(1, [one[0], one[1] - 2]);
  await wait(50);
  assert.ok(Math.abs(await level(1) - before) < 4, 'one fader, two fingers');
  await up(1);
  await up(2);

  // pan and tilt together, and one step to undo
  await page.locator('#command-line').fill('101');
  await page.locator('#command-line').press('Enter');
  const text = (id) => encoder(id).locator('output').innerText();
  const [pan, tilt] = [await text('pan'), await text('tilt')];
  one = await middle(encoder('pan'));
  two = await middle(encoder('tilt'));
  await down(1, one);
  await down(2, two);
  for (let i = 1; i <= 10; i++) { await move(1, [one[0] + i * 4, one[1]]); await move(2, [two[0] - i * 4, two[1]]); await wait(16); }
  await up(1);
  await up(2);
  await wait(80);
  assert.ok(await text('pan') !== pan && await text('tilt') !== tilt, 'pan and tilt');
  // One step, or a few when this computer stalled in between. history.test.js has the rule with a clock of its own
  const undone = page.locator('.command__message');
  let steps = 0;
  while (steps < 6 && (await text('pan') !== pan || await text('tilt') !== tilt)) {
    await tap(1, page.getByRole('button', { name: 'Undo', exact: true }));
    await until(async () => /^Undone: turned /.test(await undone.innerText()), true, 'Undo answers');
    await wait(100);
    steps++;
  }
  if (process.env.CLICKS) console.log('undone in', steps);
  assert.deepEqual([await text('pan'), await text('tilt')], [pan, tilt], 'both are back');

  // the lists still scroll with one finger
  const pool = page.locator('.groups .pool');
  await page.setViewportSize({ width: 1440, height: 620 });
  await wait(100);
  const at = await middle(pool);
  await down(1, [at[0], at[1] + 60]);
  for (let i = 1; i <= 10; i++) { await move(1, [at[0], at[1] + 60 - i * 12]); await wait(16); }
  await up(1);
  await until(() => pool.evaluate((e) => e.scrollTop > 20), true, 'the groups scroll');

  assert.deepEqual(problems, []);
  console.log('several fingers passed');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
