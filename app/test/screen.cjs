// Opens the built screen in Chromium and uses it like an operator. node test/screen.cjs [folder for pictures]
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

const page$ = 'file://' + path.resolve(__dirname, '../dist/index.html');
const shots = process.argv[2];
// A size can be given too, to run them side by side: node test/screen.cjs [folder] [size]
const all = { desktop: [1440, 900], laptop: [1280, 720], tablet: [820, 1180], phone: [390, 844] };
const sizes = process.argv[3] ? { [process.argv[3]]: all[process.argv[3]] } : all;

(async () => {
  const browser = await chromium.launch();
  const problems = [];
  for (const [name, [width, height]] of Object.entries(sizes)) {
    const small = width < 900;
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: small, isMobile: small });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(`${name}: ${m.text()}`));
    const shot = (what) => shots && page.screenshot({ path: `${shots}/${name}-${what}.png` });
    const part = async (label) => { if (small) await page.locator('.sections button', { hasText: label }).tap(); };
    const press = (locator) => (small ? locator.tap() : locator.click());
    const mark = (id) => page.locator(`.mark[data-id="${id}"]`);
    await page.goto(page$);
    await page.waitForTimeout(2500);
    await shot('1-open');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: page is wider than the screen`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), `${name}: page is higher than the screen`);

    const cutOff = () => page.locator('.stage .panel__head').evaluate((e) => e.scrollWidth > e.clientWidth);
    assert.equal(await cutOff(), false, `${name}: keys over the stage are cut off`);

    // a group, a colour, a value
    await part('Groups');
    await press(page.locator('.groups .cell', { hasText: 'Spots odd' }));
    assert.equal(await page.locator('.mark.is-picked').count(), 3);
    await part('Presets');
    await press(page.locator('.presets .cell', { hasText: 'Red' }));
    await page.waitForTimeout(100);
    assert.equal(await page.locator('.presets .cell.is-on').innerText().then((t) => /Red/.test(t)), true);
    await part('Values');
    const tilt = page.locator('.encoder--tilt');
    const before = await tilt.innerText();
    const box = await tilt.boundingBox();
    if (!small) {
      await page.mouse.move(box.x + 20, box.y + 20);
      await page.mouse.down();
      await page.mouse.move(box.x + 60, box.y + 20, { steps: 5 });
      await page.mouse.up();
      await page.waitForTimeout(80);
      assert.notEqual(await tilt.innerText(), before);
    }
    await shot('2-programmer');

    // the keyboard works wherever the hand was last
    if (!small) {
      const line = page.locator('#command-line');
      const selected = () => page.locator('.mark.is-picked').count();
      const picked = await selected();
      const had = await tilt.innerText();
      const group = page.locator('.groups .cell', { hasText: 'Spots odd' }); // that key has the focus then
      await press(group);
      await press(group);
      await page.keyboard.press('Control+z');
      await page.waitForTimeout(80);
      assert.equal(await tilt.innerText(), before, `${name}: Ctrl+Z`);
      await page.keyboard.press('Control+Shift+z');
      await page.waitForTimeout(80);
      assert.equal(await tilt.innerText(), had, `${name}: Ctrl+Shift+Z`);
      assert.equal(await selected(), picked);
      await page.keyboard.type('1 thru 2 at 30');
      assert.equal(await line.inputValue(), '1 thru 2 at 30');
      await page.keyboard.press('Control+a'); // stays a key of the field
      await page.keyboard.press('Delete');
      // Space is Go of the list that runs, also with a key that was just clicked
      await press(page.getByRole('button', { name: 'Blackout' }));
      await page.keyboard.press('Space');
      await page.waitForTimeout(80);
      assert.equal(await page.getByRole('button', { name: 'Blackout' }).getAttribute('aria-pressed'), 'true');
      assert.match(await page.locator('.command__message').innerText(), /^Cue \d+ in /);
      await press(page.getByRole('button', { name: 'Blackout' }));
      // one press too many
      const runs = () => page.locator('.exec.is-running').count();
      const count = await runs();
      await press(page.getByRole('button', { name: 'All executors off' }));
      assert.equal(await runs(), 0);
      await page.keyboard.press('Control+z');
      await page.waitForTimeout(80);
      assert.equal(await runs(), count, `${name}: everything runs again`);
    }

    // store it in executor 8, let go, and run it
    await press(page.getByRole('button', { name: 'Store', exact: true }));
    await part('Faders');
    const strip = page.locator('.exec').nth(7);
    await strip.scrollIntoViewIfNeeded();
    await press(strip.locator('.exec__head'));
    await page.locator('.q-dialog input').fill('Red spots');
    await shot('3-store');
    await press(page.getByRole('button', { name: 'Save' }));
    await page.locator('.q-dialog').waitFor({ state: 'detached' });
    const clear = page.getByRole('button', { name: 'Clear', exact: true });
    await press(clear);
    await press(clear);
    assert.equal(await page.locator('.mark__level.from-programmer').count(), 0);
    await press(strip.locator('.key--go'));
    await page.waitForTimeout(150);
    assert.ok(await strip.evaluate((e) => e.classList.contains('is-running')));
    assert.match(await strip.innerText(), /Red spots/);
    await shot('4-faders');

    // two fingers on two flash buttons: each one lets go of its own, also when the first one goes first
    if (name === 'tablet') {
      const flashes = page.locator('.exec__keys .key--flash');
      const finger = async (id) => { const b = await flashes.nth(id).boundingBox(); return { id, x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
      await flashes.nth(0).scrollIntoViewIfNeeded();
      const [one, two] = [await finger(0), await finger(1)];
      const downs = async (want) => { await page.waitForTimeout(150); assert.equal(await page.locator('.exec__keys .is-down').count(), want); };
      const touch = await context.newCDPSession(page);
      const send = (type, touchPoints) => touch.send('Input.dispatchTouchEvent', { type, touchPoints });
      await send('touchStart', [one]);
      await send('touchStart', [one, two]);
      await downs(2);
      await send('touchEnd', [two]);
      await downs(1);
      await send('touchEnd', []);
      await downs(0);
    }

    // one kind of value is let go of, the others stay
    await page.locator('#command-line').fill('1 at 35');
    await page.locator('#command-line').press('Enter');
    await press(page.getByRole('button', { name: 'Clear a part' }));
    await page.waitForTimeout(300);
    await shot('4-part');
    assert.equal(await page.locator('.parts .q-item').first().innerText().then((t) => t.trim().split('\n').at(-1)), 'Dimmer');
    await press(page.locator('.parts .q-item').first());
    await page.locator('.parts').waitFor({ state: 'detached' });
    assert.equal(await page.locator('.mark__level.from-programmer').count(), 0);
    await press(clear);

    // blind: the values are not on the lights, and leaving asks
    await press(page.getByRole('button', { name: 'Blind', exact: true }));
    await page.locator('#command-line').fill('1 at 35');
    await page.locator('#command-line').press('Enter');
    await page.waitForTimeout(100);
    assert.equal(await mark(1).locator('.mark__level').textContent(), '35');
    await shot('4-blind');
    assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), 'it still fits');
    await press(page.getByRole('button', { name: 'Leave Blind' }));
    await page.waitForTimeout(300);
    await shot('4-blind-leave');
    await press(page.getByRole('button', { name: 'Throw away' }));
    await page.locator('.q-dialog').waitFor({ state: 'detached' });
    assert.equal(await page.locator('.blind').count(), 0);
    assert.notEqual(await mark(1).locator('.mark__level').textContent(), '35');
    // a cue is changed there too
    await press(page.locator('.exec').nth(1).locator('.exec__head'));
    await press(page.getByRole('button', { name: 'What is in cue 2' }));
    await press(page.getByRole('button', { name: 'Change what is in cue 2' }));
    await page.waitForTimeout(500);
    await shot('4-blind-cue');
    assert.match(await page.locator('.blind').innerText(), /cue 2 of Par colours/);
    await press(page.getByRole('button', { name: 'Cancel' }));
    assert.equal(await page.locator('.blind').count(), 0);

    // locked: a cue still runs, and nothing begins that would change the show. A tap does not unlock it
    const lock = page.getByRole('button', { name: 'Lock the show' });
    await press(lock);
    await press(page.getByRole('button', { name: 'Store', exact: true }));
    assert.match(await page.locator('.command__message').innerText(), /show is locked/);
    assert.equal(await page.locator('.is-armed').count(), 0);
    await shot('4-locked');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the header still fits');
    await press(page.locator('.exec').nth(0).getByRole('button', { name: /^Set up/ }));
    await page.waitForTimeout(400);
    assert.equal(await page.locator('.q-dialog').count(), 0);
    await part('Presets');
    await press(page.locator('.presets [role=tab]', { hasText: 'Effects' }));
    await press(page.locator('.presets .cell').nth(1));
    assert.doesNotMatch(await page.locator('.command__message').innerText(), /locked/);
    await press(page.locator('.presets [role=tab]', { hasText: 'Colour' }));
    await part('Faders');
    await press(lock);
    assert.equal(await lock.getAttribute('aria-pressed'), 'true');
    await lock.dispatchEvent('pointerdown', { button: 0 });
    await page.waitForTimeout(1200);
    await lock.dispatchEvent('pointerup');
    await lock.dispatchEvent('click');
    assert.equal(await lock.getAttribute('aria-pressed'), 'false');

    {
      // an executor moves to an empty place, changes places with another one, and is copied
      const title = (id) => page.locator('.exec').nth(id - 1).locator('.exec__name');
      const place = async (from, how) => {
        await press(page.locator('.exec').nth(from - 1).getByRole('button', { name: /^Set up/ }));
        await press(page.getByRole('button', { name: how }));
        await page.locator('.is-carrying').waitFor();
        await page.locator('.q-dialog').waitFor({ state: 'detached' });
      };
      const told = page.locator('.command__message');
      const both = [await title(1).innerText(), await title(2).innerText()].map((text) => text.replace(/^\d+\s*/, ''));
      await place(1, 'Move it');
      assert.match(await told.innerText(), /^Move ".+": tap where it goes/);
      await shot('4-move');
      await press(title(2));
      assert.match(await told.innerText(), /changed places/);
      assert.ok((await title(2).innerText()).includes(both[0]) && (await title(1).innerText()).includes(both[1]));
      await page.keyboard.press('Control+z');
      assert.ok((await title(1).innerText()).includes(both[0]));
      await place(1, 'Copy it');
      await press(title(2));
      assert.match(await told.innerText(), /is used/);
      assert.equal(await page.locator('.is-armed').count(), 0);
      await place(1, 'Copy it');
      await page.locator('#command-line').fill('14');
      await page.locator('#command-line').press('Enter');
      assert.match(await told.innerText(), /^Copied ".+" to executor 14/);
      await page.locator('#command-line').blur();
      await page.keyboard.press('Control+z');
    }

    // a priority shows on the executor
    await press(page.locator('.exec').nth(0).getByRole('button', { name: /^Set up/ }));
    await press(page.getByRole('combobox', { name: 'Priority' }));
    await press(page.getByRole('option', { name: /^Low/ }));
    await press(page.getByRole('checkbox', { name: /the brightest wins/ }));
    await press(page.getByRole('button', { name: 'Done' }));
    await page.locator('.q-dialog').waitFor({ state: 'detached' });
    assert.equal(await page.locator('.exec').nth(0).locator('.exec__signs .q-icon').count(), 2);

    // highlight, one fixture at a time
    await press(page.locator('.stage').getByRole('button', { name: 'All', exact: true }));
    const count = await page.locator('.mark.is-picked').count();
    await press(page.getByRole('button', { name: 'Highlight', exact: true }));
    await press(page.getByRole('button', { name: 'Dim others' }));
    await press(page.getByRole('button', { name: 'Next fixture' }));
    await press(page.getByRole('button', { name: 'Next fixture' }));
    await page.waitForTimeout(120);
    assert.match(await page.locator('.stage__at').innerText(), new RegExp(`^2 of ${count}: `));
    assert.equal(await page.locator('.mark.is-picked .mark__level').textContent(), '100');
    assert.equal(await mark(1).locator('.mark__level').textContent(), '20');
    await shot('4-highlight');
    await press(page.getByRole('button', { name: `All ${count} again` }));
    assert.equal(await page.locator('.mark.is-picked').count(), count);
    await press(page.getByRole('button', { name: 'Dim others' }));
    await press(page.getByRole('button', { name: 'Highlight', exact: true }));
    assert.equal(await page.locator('.stage__steps').count(), 0);
    await press(clear);

    // selection tools: every other one, the next, another order, and a value that is spread
    await press(page.locator('.stage').getByRole('button', { name: 'All', exact: true }));
    const tools = page.locator('.stage__tools');
    await press(page.getByRole('button', { name: 'Selection tools' }));
    await press(tools.getByRole('button', { name: 'Every other' }));
    assert.equal(await page.locator('.mark.is-picked').count(), count / 2);
    assert.equal(await mark(1).evaluate((e) => e.classList.contains('is-picked')), true);
    await press(tools.getByRole('button', { name: 'Every other' }));
    assert.match(await tools.innerText(), /2 of 2/);
    assert.equal(await mark(1).evaluate((e) => e.classList.contains('is-picked')), false);
    await shot('4-tools');
    await press(tools.getByRole('button', { name: `Select all ${count} again` }));
    assert.equal(await page.locator('.mark.is-picked').count(), count);
    await press(clear);
    await page.locator('#command-line').fill('1 thru 4 at 100 thru 40');
    await page.locator('#command-line').press('Enter');
    await page.waitForTimeout(80);
    for (const [id, level] of [[1, 100], [2, 80], [3, 60], [4, 40]]) assert.equal(await mark(id).locator('.mark__level').textContent(), `${level}`);
    await press(tools.getByRole('button', { name: 'Order' }));
    await page.waitForTimeout(300);
    await shot('4-order');
    await press(page.locator('.q-menu .q-item', { hasText: 'The other way round' }));
    await page.locator('.q-menu').waitFor({ state: 'detached' });
    await press(tools.getByRole('button', { name: 'Spread' }));
    await press(page.locator('.q-menu .q-item', { hasText: 'The first stays' }));
    await page.locator('.q-menu').waitFor({ state: 'detached' });
    await part('Values');
    await page.locator('.encoder--dim').focus();
    await page.keyboard.press('PageUp');
    await page.waitForTimeout(80);
    assert.equal(await mark(4).locator('.mark__level').textContent(), '40', 'the first in the order stays');
    assert.equal(await mark(2).locator('.mark__level').textContent(), '87');
    assert.match(await page.locator('.encoder--dim output').innerText(), /^40 to 100$/);
    await shot('4-spread');
    await press(tools.getByRole('button', { name: 'Spread' }));
    await press(page.locator('.q-menu .q-item', { hasText: 'The same on all' }));
    await page.locator('.q-menu').waitFor({ state: 'detached' });
    await press(page.getByRole('button', { name: 'Selection tools' }));
    assert.equal(await tools.count(), 0);
    await part('Faders');
    await press(clear);
    await press(clear);

    // undo says what it takes back. Held, it shows the last steps, back and forward
    await page.locator('#command-line').fill('1 + 2 at 61');
    await page.locator('#command-line').press('Enter');
    await page.locator('#command-line').fill('1 + 2 at 62');
    await page.locator('#command-line').press('Enter');
    const undoKey = page.getByRole('button', { name: 'Undo', exact: true });
    await press(undoKey);
    await page.waitForTimeout(120);
    assert.equal(await mark(1).locator('.mark__level').textContent(), '61');
    assert.match(await page.locator('.command__message').innerText(), /Undone: set dimmer of 2 fixtures/);
    const hold = async () => {
      await undoKey.dispatchEvent('pointerdown', { button: 0 });
      await page.locator('.steps').waitFor();
      await undoKey.dispatchEvent('pointerup');
      await undoKey.dispatchEvent('click');
      await page.waitForTimeout(300);
    };
    await hold();
    await shot('4-steps');
    await press(page.locator('.steps').getByRole('button', { name: /^Redo: set dimmer/ }));
    await page.locator('.q-dialog').waitFor({ state: 'detached' });
    assert.equal(await mark(1).locator('.mark__level').textContent(), '62');
    await hold();
    await press(page.locator('.steps').getByRole('button', { name: /^Undo: set dimmer/ }).nth(1));
    await page.locator('.q-dialog').waitFor({ state: 'detached' });
    assert.notEqual(await mark(1).locator('.mark__level').textContent(), '61');
    await shot('4-undone');
    await press(clear);

    // park: it stays on in a blackout, and everything says so
    await page.locator('#command-line').fill('1 + 2 at 60');
    await page.locator('#command-line').press('Enter');
    await press(page.getByRole('button', { name: 'Park', exact: true }));
    await press(page.getByRole('button', { name: 'Everything', exact: true }));
    assert.equal(await page.locator('.park__list li').count(), 2);
    await shot('4-park');
    await press(page.locator('.q-dialog').getByRole('button', { name: 'Close' }));
    await page.locator('.q-dialog').waitFor({ state: 'detached' });
    await press(page.getByRole('button', { name: 'Blackout', exact: false }));
    await page.waitForTimeout(120);
    assert.equal(await page.locator('.mark__parked').count(), 2);
    assert.equal(await mark(1).locator('.mark__level').textContent(), '60');
    assert.match(await page.locator('.exec--master .exec__cue').textContent(), /2 stay on/);
    await shot('4-parked');
    await press(page.getByRole('button', { name: /^Blackout/ }));
    await press(page.getByRole('button', { name: 'Park, 2 parked' }));
    await press(page.getByRole('button', { name: 'Unpark all' }));
    assert.equal(await page.locator('.park__list').count(), 0);
    await press(page.locator('.q-dialog').getByRole('button', { name: 'Close' }));
    await page.locator('.q-dialog').waitFor({ state: 'detached' });
    await press(clear);
    await press(clear);

    // command line, number keys, cue list, undo
    await page.locator('#command-line').fill('1 thru 4 at 35');
    await page.locator('#command-line').press('Enter');
    await page.waitForTimeout(80);
    assert.equal(await mark(2).locator('.mark__level').textContent(), '35');
    await page.locator('#command-line').fill('77');
    await page.locator('#command-line').press('Enter');
    assert.match(await page.locator('.command__message').innerText(), /no fixture 77/);
    await page.locator('#command-line').fill('');
    await press(page.getByRole('button', { name: 'Number keys' }));
    for (const k of ['5', 'Thru', '8', 'At', 'Full']) await press(page.locator('.pad .key', { hasText: new RegExp(`^${k}$`) }));
    assert.equal(await page.locator('#command-line').inputValue(), '5 thru 8 at full');
    await shot('5-keys');
    await press(page.locator('.pad .key--enter'));
    await page.waitForTimeout(80);
    assert.equal(await page.locator('.mark.is-picked').count(), 4);
    await page.mouse.click(width / 2, 80);
    await page.locator('.pad').waitFor({ state: 'detached' });
    await press(page.locator('.exec').nth(2).locator('.exec__head'));
    await page.locator('.cues li').first().waitFor();
    assert.equal(await page.locator('.cues li').count(), 4);
    await page.waitForTimeout(400);
    await shot('6-cues');
    // times of a cue
    await press(page.getByRole('button', { name: 'Times of cue 2' }));
    const colourFade = page.getByLabel('Fade of colour, in seconds');
    assert.equal(await colourFade.getAttribute('placeholder'), '2');
    await colourFade.fill('0,5');
    await colourFade.press('Enter');
    await press(page.getByRole('button', { name: 'Fade of colour in seconds, change' }));
    assert.equal(await page.getByLabel('Fade of colour, in beats', { exact: true }).inputValue(), '1');
    await page.getByLabel('Delay of the whole cue, in seconds').fill('1');
    await page.getByLabel('Delay of the whole cue, in seconds').press('Enter');
    assert.equal(await page.locator('.cues__times.is-used').count(), 1);
    await page.waitForTimeout(200);
    await shot('6-cue-times');
    await press(page.getByRole('button', { name: 'Times of cue 2, has its own' }));
    // what a cue sets itself, and what comes from the ones before it
    await press(page.getByRole('button', { name: 'What is in cue 3' }));
    const cue = page.locator('.cue');
    assert.match(await cue.innerText(), /Set in this cue[\s\S]*Comes from cue 1, Fan, cyan/);
    await page.waitForTimeout(200);
    await shot('6-cue-details');
    await press(cue.getByRole('button', { name: /^Block/ }));
    assert.match(await cue.innerText(), /Nothing comes from the cues before it/);
    await press(cue.getByRole('button', { name: /^Take out what is the same/ }));
    assert.match(await cue.innerText(), /Comes from cue 1/);
    await cue.getByLabel('Number').fill('1,5');
    await cue.getByLabel('Number').press('Enter');
    assert.deepEqual(await page.locator('.cues__no').allInnerTexts(), ['1', '1.5', '2', '4']);
    await press(cue.getByRole('button', { name: 'Delete cue 1.5' }));
    await page.getByText('The cues after it stay as they are').waitFor();
    await press(page.locator('.q-dialog').last().getByRole('button', { name: 'Delete', exact: true }));
    await page.waitForFunction(() => document.querySelectorAll('.cues > li').length === 3);
    await page.waitForTimeout(400);
    await press(page.getByRole('button', { name: 'Close' }));
    await page.waitForTimeout(400);
    await press(page.getByRole('button', { name: 'Sheet' }));
    await page.waitForTimeout(100);
    await shot('7-sheet');
    await press(page.getByRole('button', { name: 'Sheet' }));

    // fader, flash
    if (!small) {
      const cap = await page.locator('.exec').nth(5).locator('.fader').boundingBox();
      await page.mouse.move(cap.x + cap.width / 2, cap.y + 20);
      await page.mouse.down();
      await page.mouse.move(cap.x + cap.width / 2, cap.y + 60, { steps: 4 });
      await page.mouse.up();
      assert.doesNotMatch(await page.locator('.exec').nth(5).locator('.exec__level').innerText(), /^100/);
      const bolt = await page.locator('.exec').nth(5).locator('.key--flash').boundingBox();
      await page.mouse.move(bolt.x + 8, bolt.y + 8);
      await page.mouse.down();
      await page.waitForTimeout(80);
      assert.equal(await page.locator('.exec').nth(5).evaluate((e) => e.classList.contains('is-running')), true);
      await page.mouse.up();
      await page.waitForTimeout(80);
      assert.equal(await page.locator('.exec').nth(5).evaluate((e) => e.classList.contains('is-running')), false);
      // swipe over the spots
      await press(clear);
      const [a, b] = [await mark(101).locator('.mark__body').boundingBox(), await mark(106).locator('.mark__body').boundingBox()];
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 40 });
      await page.mouse.up();
      assert.equal(await page.locator('.mark.is-picked').count(), 6);
      // a box around them, from right to left, and the same again lets go of them
      await press(clear);
      const around = async (from, to) => {
        await page.mouse.move(...from);
        await page.mouse.down();
        await page.mouse.move(...to, { steps: 8 });
        await shot('8-box');
        await page.mouse.up();
        return page.locator('.mark.is-picked').count();
      };
      const corners = [[b.x + b.width + 40, b.y - 12], [a.x - 12, a.y + a.height + 6]];
      assert.equal(await around(...corners), 6);
      assert.equal(await page.locator('.stage-view__box').count(), 0);
      assert.equal(await around(...corners), 0);
    }

    // it is all there after a restart
    await page.waitForTimeout(500);
    await page.reload();
    await page.waitForTimeout(400);
    assert.match(await page.locator('.executors').innerHTML(), /Red spots/);
    const small44 = await page.$$eval('button', (all) => all.filter((b) => b.offsetWidth && (b.offsetWidth < 28 || b.offsetHeight < 28)).map((b) => b.ariaLabel || b.innerText));
    assert.deepEqual(small44, [], `${name}: too small to hit`);
    if (!small) {
      const layout = (label) => page.locator('.layouts__list button', { hasText: label });
      for (const label of ['Pools', 'Program', 'Playback']) {
        await layout(label).click();
        await page.waitForTimeout(250);
        await shot(`9-${label.toLowerCase()}`);
        const cut = await page.$$eval('.window', (all) => all.filter((w) => w.offsetWidth < 60 || w.offsetHeight < 40).length);
        assert.equal(cut, 0, `${name} ${label}: a window is too small`);
        if (label === 'Pools') assert.equal(await cutOff(), false, `${name} ${label}: keys over the stage are cut off`);
      }
      // make a copy, change it, and get it back after a restart
      await layout('Playback').click();
      await page.getByRole('button', { name: 'New layout' }).click();
      await page.getByText('Start from Playback').click();
      await page.locator('.q-menu').waitFor({ state: 'detached' });
      assert.equal(await page.locator('.layouts__tab').count(), 5);
      await page.locator('#layout-name').fill('My gig');
      const windows = page.locator('.window');
      assert.equal(await windows.count(), 4);
      await windows.nth(1).getByRole('button', { name: 'Add a window below' }).click();
      assert.equal(await windows.count(), 5);
      await windows.nth(2).locator('select').selectOption('groups');
      const wide = (await windows.nth(0).boundingBox()).width;
      const line = await page.locator('.split--row > .split__line').first().boundingBox();
      await page.mouse.move(line.x + 4, line.y + 60);
      await page.mouse.down();
      await page.mouse.move(line.x - 146, line.y + 60, { steps: 6 });
      await page.mouse.up();
      assert.ok(Math.abs(wide - (await windows.nth(0).boundingBox()).width - 150) < 4);
      await shot('9-edit');
      const [from, to] = [await windows.nth(0).boundingBox(), await windows.nth(4).boundingBox()];
      await page.mouse.move(from.x + 20, from.y + 20);
      await page.mouse.down();
      await page.mouse.move(to.x + 30, to.y + 20, { steps: 6 });
      await page.mouse.up();
      assert.equal(await windows.nth(0).locator('select').inputValue(), 'faders');
      await page.getByRole('button', { name: 'Done' }).click();
      await page.reload();
      await page.waitForTimeout(400);
      assert.equal(await page.locator('.layouts__list [aria-pressed=true]').innerText(), 'My gig');
      assert.equal(await page.locator('.window').nth(0).locator('.executors').count(), 1);
      // leaving with Cancel changes nothing
      await page.getByRole('button', { name: 'Change My gig' }).click();
      await windows.nth(0).getByRole('button', { name: 'Remove this window' }).click();
      await page.getByRole('button', { name: 'Cancel' }).click();
      assert.equal(await windows.count(), 5);
      await page.getByRole('button', { name: 'New layout' }).click();
      await page.getByText('Start with one window').click();
      assert.equal(await windows.count(), 1);
      await page.getByRole('button', { name: 'Cancel' }).click();
      assert.equal(await page.locator('.layouts__tab').count(), 5);
      // two clocks beside each other, one for each kind of time
      await layout('Busk').click();
      await page.getByRole('button', { name: 'New layout' }).click();
      await page.getByText('Start from Busk').click();
      await page.locator('.q-menu').waitFor({ state: 'detached' });
      await windows.nth(0).getByRole('button', { name: 'Add a window below' }).click();
      await windows.nth(1).locator('select').selectOption('clock');
      await windows.nth(1).getByRole('button', { name: 'Add a window below' }).click();
      await windows.nth(2).locator('select').selectOption('clock');
      const lost = await page.$$eval('.window__edit', (all) => all.flatMap((w) => [...w.querySelectorAll('select, button')].filter((b) => {
        const [out, own] = [w.getBoundingClientRect(), b.getBoundingClientRect()];
        return own.top < out.top - 1 || own.bottom > out.bottom + 1 || own.left < out.left - 1 || own.right > out.right + 1;
      }).map((b) => b.ariaLabel || 'the list')));
      assert.deepEqual(lost, [], `${name}: cut off in a small window`);
      await windows.nth(2).getByRole('button', { name: 'Set up this clock' }).click();
      await page.locator('.clock-setup').getByRole('radio', { name: 'Timecode' }).click();
      await shot('9-clock-setup');
      await page.keyboard.press('Escape');
      await page.locator('.q-menu').waitFor({ state: 'detached' });
      await page.getByRole('button', { name: 'Done' }).click();
      await page.reload();
      await page.waitForTimeout(400);
      const clocks = page.locator('.clock');
      assert.match(await clocks.nth(0).innerText(), /^\d\d:\d\d:\d\d\s+Time of day$/);
      assert.match(await clocks.nth(1).innerText(), /^--:--:--:--\s+Timecode is off$/);
      const first = await clocks.nth(0).innerText();
      await page.waitForTimeout(1300);
      assert.notEqual(await clocks.nth(0).innerText(), first, 'the clock goes on');
      const spills = await page.$$eval('.clock', (all) => all.filter((c) => c.querySelector('.clock__time').getBoundingClientRect().width > c.clientWidth).length);
      assert.equal(spills, 0, `${name}: a clock is wider than its window`);
      await shot('9-clocks');
      await page.getByRole('button', { name: 'Change My layout 1' }).click();
      await page.getByRole('button', { name: 'Delete', exact: true }).click();
      await page.getByRole('button', { name: 'Done' }).click();
      await layout('Busk').click();
    }
    // a look needs no selection; effects are toggles that can be edited; faders and buttons can be chosen
    const cell = (label) => page.locator('.presets .cell', { hasText: label });
    const tab = (label) => press(page.locator('.types button', { hasText: label }));
    const pick = async (field, option) => {
      await press(page.locator('.q-dialog').getByRole('combobox', { name: field }));
      await press(page.locator('.q-menu .q-item', { hasText: option }));
      await page.locator('.q-menu').waitFor({ state: 'detached' });
    };
    const empty = async () => { while (await clear.isEnabled()) { await press(clear); await page.waitForTimeout(50); } };
    const closed = () => page.locator('.q-dialog').waitFor({ state: 'detached' });
    const lit = (locator) => locator.evaluate((e) => e.ariaPressed === 'true');
    await empty();
    await part('Presets');
    await tab('Looks');
    await press(cell('Fire'));
    await page.waitForTimeout(150);
    assert.equal(await lit(cell('Fire')), true);
    await shot('14-looks');
    await press(cell('Fire'));
    await page.waitForTimeout(150);
    assert.equal(await lit(cell('Fire')), false);
    // see what is in a look, change it with the usual tools, and take a part out
    const side = page.locator('.q-dialog');
    await press(page.getByRole('button', { name: 'Edit', exact: true }));
    await press(cell('Fire'));
    await side.locator('.look li').first().waitFor();
    const parts = await side.locator('.look').innerText();
    for (const text of [/14 fixtures/, /1–4/, /Amber/, /Sparkle/, /Straight down/]) assert.match(parts, text);
    await page.waitForTimeout(300);
    await shot('14-look');
    await press(side.getByRole('button', { name: 'Change it on the stage' }));
    await closed();
    assert.equal(await page.locator('.mark.is-picked').count(), 14);
    assert.equal(await page.locator('.mark__level.from-programmer').count(), 6);
    await shot('14-changing');
    await tab('Colour');
    await press(cell('Green'));
    await press(page.getByRole('button', { name: 'Save the look' }));
    await page.waitForTimeout(100);
    assert.equal(await page.locator('.mark.is-picked').count(), 0);
    await tab('Looks');
    await press(page.getByRole('button', { name: 'Edit', exact: true }));
    await press(cell('Fire'));
    await side.locator('.look li').first().waitFor();
    assert.doesNotMatch(await side.locator('.look').innerText(), /Amber/);
    assert.match(await side.locator('.look').innerText(), /Green/);
    await press(side.getByRole('button', { name: /^Take 101–106 out/ }));
    await page.waitForTimeout(100);
    assert.match(await side.locator('.look').innerText(), /8 fixtures/);
    await press(side.getByRole('button', { name: 'Done' }));
    await closed();
    // an effect runs along the pixels of the LED bars
    await press(cell('Pixel run'));
    await page.waitForTimeout(200);
    const colours = await mark(301).locator('rect').evaluateAll((all) => new Set(all.map((r) => r.getAttribute('fill'))).size);
    assert.ok(colours > 6, `${name}: ${colours} colours on a bar`);
    await shot('14-pixels');
    await press(cell('Pixel run'));
    await part('Groups');
    // a group: add what is selected, find one more, take one out and change the order
    const pars = page.locator('.groups .cell', { hasText: 'Truss pars' });
    await press(mark(201));
    await press(page.getByRole('button', { name: 'Edit', exact: true }));
    await press(pars);
    const members = () => side.locator('.members li b').allInnerTexts();
    await side.locator('.members li').first().waitFor();
    assert.deepEqual(await members(), ['1', '2', '3', '4']);
    assert.doesNotMatch(await side.innerText(), /<<<|>>>|===/);
    assert.equal(await side.getByRole('button', { name: 'Select them' }).count(), 1);
    await press(side.getByRole('button', { name: 'Add the 1 selected' }));
    await side.getByLabel('Find a fixture').fill('202');
    await press(page.locator('.q-menu .q-item', { hasText: '202' }));
    assert.deepEqual(await members(), ['1', '2', '3', '4', '201', '202']);
    await press(side.getByRole('button', { name: /^Take 2 / }));
    await press(side.getByRole('button', { name: /^Move 201 .* up$/ }));
    assert.deepEqual(await members(), ['1', '3', '201', '4', '202']);
    await page.waitForTimeout(300);
    await shot('14-group');
    assert.ok(await page.evaluate(() => document.querySelector('.members').scrollWidth <= document.querySelector('.members').clientWidth + 1), `${name}: the group is too wide`);
    await press(side.getByLabel('Put them in order'));
    await press(page.locator('.q-menu .q-item', { hasText: 'By number' }));
    assert.deepEqual(await members(), ['1', '3', '4', '201', '202']);
    await press(side.getByRole('button', { name: 'Done' }));
    await closed();
    assert.match(await pars.innerText(), /5 fixtures/);
    await press(page.getByRole('button', { name: 'Undo' }));
    for (let i = 0; i < 4; i++) await press(page.getByRole('button', { name: 'Undo' }));
    assert.match(await pars.innerText(), /4 fixtures/);
    await press(mark(201));
    await press(pars);
    await part('Presets');
    await tab('Effects');
    await press(cell('Chase'));
    await page.waitForTimeout(150);
    assert.equal(await lit(cell('Chase')), true);
    await press(page.getByRole('button', { name: 'Edit', exact: true }));
    await press(cell('Chase'));
    await page.waitForTimeout(400);
    await page.locator('.q-dialog').getByLabel('Name', { exact: true }).fill('Slow chase');
    await pick('Direction', 'Backwards');
    await press(page.locator('.q-dialog').getByText('It has its own fixtures', { exact: false }));
    await shot('15-effect');
    await press(page.locator('.q-dialog').getByRole('button', { name: 'Done' }));
    await closed();
    await press(cell('Slow chase'));
    await empty();
    await press(cell('Slow chase'));
    await page.waitForTimeout(150);
    assert.equal(await lit(cell('Slow chase')), true, `${name}: an effect with its own fixtures needs no selection`);
    await press(cell('Slow chase'));
    // an effect with steps of its own: from presets, and from what is set on the stage
    await press(mark(1));
    await press(page.getByRole('button', { name: 'New effect' }));
    await page.locator('.q-dialog .shapes h3').first().waitFor();
    await press(page.locator('.q-dialog .shapes', { hasText: 'Colour' }).getByRole('button', { name: 'Own steps' }));
    await side.locator('.steps').waitFor();
    await side.getByLabel('Name', { exact: true }).fill('Red blue');
    await pick('Add a preset as a step', 'Red');
    await pick('Add a preset as a step', 'Blue');
    await press(side.getByRole('button', { name: 'Make steps on the stage' }));
    await closed();
    await press(cell('Mint'));
    await press(page.getByRole('button', { name: 'Add step' }));
    assert.match(await page.locator('.changing').innerText(), /Red blue: 3/);
    await shot('15-stepping');
    await press(page.locator('.changing').getByRole('button', { name: 'Done' }));
    await side.locator('.steps').waitFor();
    const steps = side.locator('.steps__what');
    assert.deepEqual((await steps.allInnerTexts()).map((text) => text.split('\n').find((line) => /[A-Z]/.test(line)).trim()), ['Red', 'Blue', 'Mint']);
    await press(steps.nth(1));
    await side.locator('.steps__more').waitFor();
    await page.waitForTimeout(300);
    await shot('15-steps');
    assert.ok(await page.evaluate(() => document.querySelector('.steps').scrollWidth <= document.querySelector('.steps').clientWidth + 1), `${name}: the steps are too wide`);
    await press(side.getByRole('button', { name: 'Move step 2 up' }));
    assert.match(await steps.first().innerText(), /Blue/);
    await press(side.getByRole('button', { name: 'Delete step 1' }));
    assert.equal(await steps.count(), 2);
    await press(side.getByRole('button', { name: 'Done' }));
    await closed();
    await tab('Effects');
    await press(cell('Red blue'));
    await page.waitForTimeout(150);
    assert.equal(await lit(cell('Red blue')), true);
    await press(cell('Red blue'));
    await empty();
    await tab('Fades');
    await press(cell('4 beats'));
    await page.waitForTimeout(100);
    assert.match(await page.locator('.presets').innerText(), /Colour\s+4 beats/);
    await shot('16-fades');
    // a new time is typed
    await press(page.getByRole('button', { name: 'New time' }));
    await press(side.getByText('Seconds', { exact: true }));
    const field = side.locator('.time__number input');
    await field.fill('2,5');
    await shot('16-type');
    await field.press('Enter');
    await closed();
    assert.equal(await cell('2.5 s').count(), 1);
    await part('Faders');
    // up is a higher page
    const [upper, lower] = [await page.getByRole('button', { name: 'Next page' }).boundingBox(), await page.getByRole('button', { name: 'Previous page' }).boundingBox()];
    assert.ok(upper.y < lower.y);
    await press(page.getByRole('button', { name: 'Next page' }));
    // an empty executor can be set up also when there is something to store
    await part('Presets');
    await tab('Looks');
    await press(cell('Fire'));
    await part('Faders');
    await press(page.getByRole('button', { name: 'Set up executor 13' }));
    await pick('What it is', 'Speed of all effects');
    await press(side.getByRole('button', { name: 'Done' }));
    await closed();
    await part('Presets');
    await press(cell('Fire'));
    await part('Faders');
    await press(page.locator('.exec').nth(3).locator('.exec__head'));
    await pick('What it is', 'Fade time');
    await pick('Button 2', 'Tap tempo');
    await press(side.getByRole('button', { name: 'Add a button' }));
    await pick('Button 4', 'Seconds or beats');
    await shot('17-buttons');
    await press(page.locator('.q-dialog').getByRole('button', { name: 'Done' }));
    await closed();
    assert.match(await page.locator('.exec').nth(3).innerText(), /fade/i);
    assert.equal(await page.locator('.exec').nth(3).locator('.exec__keys .key').count(), 4);
    await shot('17-four');
    await press(page.getByRole('button', { name: 'Previous page' }));
    // the window with only buttons; a swap takes the light off everything else
    if (small) await part('Buttons');
    else await page.locator('.layouts__list button', { hasText: 'Playback' }).click();
    await page.waitForTimeout(200);
    const level = (id) => mark(id).locator('.mark__level').textContent();
    const lit201 = await level(201);
    assert.notEqual(lit201, '0');
    const swap = await page.locator('.keys .cell', { hasText: 'Spots only' }).boundingBox();
    await page.mouse.move(swap.x + 20, swap.y + 20);
    await page.mouse.down();
    await page.waitForTimeout(120);
    assert.equal(await level(201), '0');
    assert.equal(await level(101), '100');
    await shot('18-swap');
    await page.mouse.up();
    await page.waitForTimeout(120);
    assert.equal(await level(201), lit201);
    await press(page.locator('.keys .cell', { hasText: 'Bars red' }));
    await page.waitForTimeout(120);
    assert.equal(await lit(page.locator('.keys .cell', { hasText: 'Bars red' })), true);
    await press(page.locator('.keys .cell', { hasText: 'Bars red' }));
    await press(page.locator('.keys .cell.is-empty').first());
    await shot('18-setup');
    await press(side.getByRole('button', { name: 'Done' }));
    await closed();
    if (!small) await page.locator('.layouts__list button', { hasText: 'Busk' }).click();
    // the trusses
    if (name === 'phone') {
      await press(page.getByRole('button', { name: 'More', exact: true }));
      await press(page.locator('.q-menu .q-item', { hasText: 'Stage and trusses' }));
    } else await press(page.getByRole('button', { name: 'Set up the stage' }));
    await page.waitForTimeout(300);
    const trusses = page.locator('.stage-view [data-truss]');
    assert.equal(await trusses.count(), 4);
    await press(side.getByRole('button', { name: 'Tower', exact: true }));
    assert.equal(await trusses.count(), 5);
    const back = side.getByRole('region', { name: 'Back truss' });
    const high = (await mark(101).boundingBox()).y;
    await back.getByLabel('Height').fill('3.9');
    await back.getByLabel('Height').press('Tab');
    await page.waitForTimeout(150);
    assert.ok((await mark(101).boundingBox()).y > high + 5, 'fixtures move along with their truss');
    await shot('19-stage');
    await press(side.getByRole('button', { name: 'Done' }));
    await closed();
    // a new show, patched without StageWire
    const more = async (item) => {
      await press(page.getByRole('button', { name: 'More' }));
      await press(page.locator('.q-menu .q-item', { hasText: item }));
      await page.locator('.q-menu').waitFor({ state: 'detached' });
    };
    const dialog = page.locator('.q-dialog').last();
    await more('New show');
    await press(page.getByRole('button', { name: 'New show' }));
    await page.getByRole('heading', { name: 'Add fixtures' }).waitFor();
    await dialog.getByLabel('Fixture type').fill('mac aura');
    await press(page.locator('.q-menu .q-item', { hasText: 'Martin MAC Aura' }).first());
    await dialog.getByLabel('How many').fill('4');
    await dialog.getByLabel('How many').press('Tab');
    await shot('10-add');
    await press(dialog.getByRole('button', { name: 'Add 4 fixtures' }));
    const patched = page.locator('.patch__table tbody tr');
    assert.equal(await patched.count(), 4);
    assert.match(await patched.nth(3).innerText(), /1\.076–100/);
    {
      // Another mode of a fixture that the show has already
      await press(patched.nth(3));
      const use = dialog.getByRole('button', { name: 'Use this type' });
      const give = async (name, mode) => {
        await press(dialog.getByRole('button', { name: 'Change type' }));
        assert.equal(await use.isDisabled(), true, `${name}: a type is chosen before anyone picked one`);
        await dialog.getByLabel('Fixture type').fill(name);
        await press(page.locator('.q-menu .q-item', { hasText: name }).first());
        await page.locator('.q-menu').waitFor({ state: 'detached' });
        await press(dialog.locator('.patch__form .q-field', { hasText: 'Mode, as set' }));
        await press(page.locator('.q-menu .q-item', { hasText: mode }));
        await page.locator('.q-menu').waitFor({ state: 'detached' });
        await press(use);
      };
      const about = dialog.locator('.patch__form .note').first();
      await give('Martin MAC Aura', 'Standard');
      await use.waitFor({ state: 'detached' });
      assert.match(await about.innerText(), /MAC Aura, Standard/);
      await give('Martin MAC Aura', 'Extended');
      await use.waitFor({ state: 'detached' });
      assert.match(await about.innerText(), /MAC Aura, Extended/);
      const undo = async () => { // on a phone the list makes room for the form
        if (small) await press(dialog.getByRole('button', { name: 'All fixtures' }));
        await press(dialog.locator('.patch__tools').getByRole('button', { name: 'Undo' }));
        if (small) await press(patched.nth(0));
      };
      // One that would overlap the next gets another address suggested, and nothing changes before the answer
      if (small) await press(dialog.getByRole('button', { name: 'All fixtures' }));
      await press(patched.nth(0));
      await give('Martin MAC Aura XIP', 'Ludicrous');
      await page.getByRole('heading', { name: 'Move fixture 1 to a new address?' }).waitFor();
      await page.waitForTimeout(300);
      assert.match(await page.locator('.moves').innerText(), /1\.001[^]*1\.101–193[^]*share channels: 1, 2, 3, 4/);
      await shot('11-move');
      assert.ok(await page.locator('.moves').evaluate((e) => e.scrollWidth <= e.clientWidth + 1), `${name}: the suggestion is too wide`);
      await press(page.getByRole('button', { name: 'Cancel' }).last());
      await page.locator('.moves').waitFor({ state: 'detached' });
      assert.match(await patched.nth(0).innerText(), /1\.001–025/);
      await press(use);
      await press(page.getByRole('button', { name: 'Keep the address' }));
      await page.locator('.moves').waitFor({ state: 'detached' });
      assert.match(await patched.nth(0).innerText(), /1\.001–093/);
      await undo();
      await give('Martin MAC Aura XIP', 'Ludicrous');
      await press(page.getByRole('button', { name: 'Move it' }));
      await page.locator('.moves').waitFor({ state: 'detached' });
      assert.match(await patched.nth(0).innerText(), /1\.101–193/);
      await undo();
      assert.match(await patched.nth(0).innerText(), /1\.001–025/);
      if (small) await press(dialog.getByRole('button', { name: 'All fixtures' }));
      await press(patched.nth(3));
      // At the end of the universe there is no keeping it
      await dialog.getByLabel('Address', { exact: true }).fill('488');
      await press(dialog.getByRole('button', { name: 'Set address' }));
      await give('Martin MAC Aura XIP', 'Ludicrous');
      await page.locator('.moves').waitFor();
      assert.equal(await page.getByRole('button', { name: 'Keep the address' }).count(), 0);
      await press(page.getByRole('button', { name: 'Cancel' }).last());
      await page.locator('.moves').waitFor({ state: 'detached' });
      const why = dialog.locator('.patch__form .problem');
      // and what is wrong with an address is said beside the address
      const field = dialog.getByLabel('Address', { exact: true });
      await field.fill('500');
      await press(dialog.getByRole('button', { name: 'Set address' }));
      const above = await why.first().boundingBox();
      const under = await field.boundingBox();
      assert.match(await why.first().innerText(), /last address it can start on/);
      assert.ok(above.y > under.y && above.y - under.y < 160, `${name}: the problem is not beside the address`);
      await press(dialog.getByRole('button', { name: 'Cancel' }));
      await field.fill('76');
      await press(dialog.getByRole('button', { name: 'Set address' }));
      if (small) await press(dialog.getByRole('button', { name: 'All fixtures' }));
    }
    // one of an own type, on an address that is taken
    await press(page.getByRole('button', { name: 'Add fixtures' }));
    await press(page.getByRole('button', { name: /Make your own type/ }));
    await press(page.getByRole('button', { name: 'Save type' }));
    assert.match(await dialog.locator('.problem').innerText(), /needs a name/);
    await dialog.getByLabel('Name of the type').fill('Old par');
    await press(page.getByRole('button', { name: 'Save type' }));
    await page.getByRole('heading', { name: 'Fixture type' }).waitFor({ state: 'detached' });
    await dialog.getByLabel('Address', { exact: true }).fill('90');
    await dialog.getByLabel('Address', { exact: true }).press('Tab');
    await shot('11-own');
    await press(dialog.getByRole('button', { name: 'Add fixture', exact: true }));
    assert.match(await dialog.locator('.patch__form h3').innerText(), /5 Old par/);
    // give it cells: a matrix of three by two that goes back and forth, and a bar from a pasted list
    await press(dialog.getByRole('button', { name: 'Edit type' }));
    await dialog.getByLabel('Side by side').fill('3');
    await dialog.getByLabel('Rows', { exact: true }).fill('2');
    await dialog.getByLabel('Rows', { exact: true }).press('Tab');
    assert.match(await dialog.locator('.type .problem').innerText(), /3 × 2 is 6 cells/);
    await press(dialog.getByRole('button', { name: 'Fill in 6 cells' }));
    assert.match(await dialog.locator('.type__channels h3').innerText(), /19 channels/);
    await press(dialog.locator('.type .q-field', { hasText: 'Then they go' }));
    await press(page.locator('.q-menu .q-item', { hasText: 'Row by row, back' }));
    const middle = async (cell) => { const at = await dialog.getByLabel(cell, { exact: true }).boundingBox(); return [Math.round(at.x), Math.round(at.y)]; };
    assert.equal((await middle('Cell 6'))[0], (await middle('Cell 1'))[0], 'the second row goes back');
    await press(dialog.getByLabel('Cell 5', { exact: true }));
    assert.equal(await dialog.locator('.type .is-picked').count(), 3);
    await shot('22-type');
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('.type, .type__about, .type__channels')].every((e) => e.scrollWidth <= e.clientWidth + 1)), `${name}: the fixture editor is too wide`);
    const [qlc] = await Promise.all([page.waitForEvent('download'), press(dialog.getByRole('button', { name: 'Save as QLC+ file' }))]);
    assert.equal(qlc.suggestedFilename(), 'Own-Old-par.qxf');
    const qxf = await qlc.path();
    await press(dialog.getByRole('button', { name: 'Paste a list' }));
    // the tables of two modes: it says what it found, and nothing is taken yet
    const table = (count, lines) => `Par ${count} Channel - DMX Values & Functions\nChannel Value Function\n${lines}\n`;
    await dialog.getByLabel('Channels from the manual').fill(table(4, '1 RED\n0 - 255 0% - 100%\n2 GREEN\n0 - 255 0% - 100%\n3 BLUE\n0 - 255 0% - 100%\n4 PROGRAMS\n0 - 15 NOTHING\n16 - 255 PROGRAMS') + table(2, '1 STROBING\n0 - 7 NO STROBING\n8 - 255 STROBING SLOW - FAST\n2 MASTER DIMMER\n0 - 255 0% - 100%'));
    assert.match(await dialog.locator('.type__found').innerText(), /2 modes found[^]*4 channel: 4 channels, 1 with ranges[^]*2 channel: 2 channels, 1 with ranges/);
    await dialog.locator('.type__found').scrollIntoViewIfNeeded();
    await shot('22-paste');
    const modes = await dialog.locator('.type__modes .key').count();
    await press(dialog.getByRole('button', { name: 'Take 2 modes' }));
    assert.equal(await dialog.locator('.type__modes .key').count(), modes + 2);
    for (let i = 0; i < 2; i++) {
      await press(dialog.locator('.type__modes .key', { hasText: /^[24] channel/ }).first());
      await press(dialog.getByRole('button', { name: 'Delete this mode' }));
    }
    await press(dialog.locator('.type__modes .key').first());
    await press(dialog.getByRole('button', { name: 'Paste a list' }));
    await dialog.getByLabel('Channels from the manual').fill('1 Dimmer\n2-13 RGB');
    await press(dialog.getByRole('button', { name: 'Replace the channels' }));
    assert.equal(await dialog.locator('.cell-grid g').count(), 4);
    await shot('23-bar');
    await press(dialog.getByRole('button', { name: 'Save type' }));
    await dialog.getByText(/, 4 cells/).waitFor();
    // a mode that a fixture has is deleted: it gets another one
    await press(dialog.getByRole('button', { name: 'Edit type' }));
    const called = dialog.getByLabel('Name of the mode, as on the fixture');
    const addMode = dialog.locator('.type__modes .key').last();
    await called.fill('One');
    await press(addMode);
    await called.fill('Two');
    await press(addMode);
    await called.fill('Three');
    await press(dialog.locator('.type__modes .key').first());
    await press(dialog.getByRole('button', { name: 'Delete this mode' }));
    await press(dialog.getByRole('button', { name: 'Save type' }));
    assert.match(await dialog.locator('.ec-dialog__actions .problem').innerText(), /Choose which mode fixture 5 gets instead of One/);
    await press(dialog.locator('.type .q-field', { hasText: 'fixture 5 gets' }));
    await page.waitForTimeout(300);
    await shot('23-instead');
    await press(page.locator('.q-menu .q-item', { hasText: 'Three' }));
    await page.locator('.q-menu').waitFor({ state: 'detached' });
    await press(dialog.getByRole('button', { name: 'Save type' }));
    await page.locator('.type').waitFor({ state: 'detached' });
    assert.match(await dialog.locator('.patch__form .note').first().innerText(), /Old par, Three/);
    await press(dialog.getByRole('button', { name: 'Edit type' }));
    await press(dialog.locator('.type__modes .key', { hasText: 'Two' }));
    await press(dialog.getByRole('button', { name: 'Delete this mode' }));
    await called.fill('');
    await press(dialog.getByRole('button', { name: 'Save type' }));
    await page.locator('.type').waitFor({ state: 'detached' });
    // the file that was saved is the matrix
    await press(dialog.getByRole('button', { name: 'Change type' }));
    await dialog.locator('input[type=file]').setInputFiles({ name: 'matrix.qxf', mimeType: 'text/xml', buffer: require('node:fs').readFileSync(qxf) });
    await page.getByRole('heading', { name: 'Fixture from a file' }).waitFor();
    assert.equal(await dialog.locator('.cell-grid g').count(), 6);
    await press(dialog.getByRole('button', { name: 'Cancel' }).last());
    await page.locator('.type').waitFor({ state: 'detached' });
    await press(dialog.getByRole('button', { name: 'Cancel' }));
    if (small) await press(dialog.getByRole('button', { name: 'All fixtures' }));
    assert.match(await dialog.locator('.problem').innerText(), /2 fixtures share/);
    await press(patched.nth(4));
    await press(dialog.getByRole('button', { name: 'Next free' }));
    await page.waitForTimeout(100);
    assert.equal(await dialog.getByLabel('Address', { exact: true }).inputValue(), '101');
    await dialog.getByLabel('Number', { exact: true }).fill('77');
    await dialog.getByLabel('Number', { exact: true }).press('Enter');
    assert.match(await dialog.locator('.patch__form h3').innerText(), /77 Old par/);
    await shot('12-edit');
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('.patch, .patch__form, .patch__list')].every((e) => e.scrollWidth <= e.clientWidth + 1)), `${name}: the patch is too wide`);
    // move it on the stage
    await press(dialog.getByRole('button', { name: /Drag them/ }));
    await page.locator('.q-dialog').waitFor({ state: 'detached' });
    const was = await mark(77).locator('.mark__body').boundingBox();
    await page.mouse.move(was.x + was.width / 2, was.y + was.height / 2);
    await page.mouse.down();
    await page.mouse.move(was.x + was.width / 2 + 40, was.y + was.height / 2 + 30, { steps: 5 });
    await page.mouse.up();
    const is = await mark(77).locator('.mark__body').boundingBox();
    assert.ok(Math.abs(is.x - was.x - 40) < 8 && Math.abs(is.y - was.y - 30) < 8, `${name}: dragged by ${is.x - was.x}, ${is.y - was.y}`);
    await shot('13-arrange');
    await press(page.getByRole('button', { name: 'Done' }));
    await press(mark(77));
    assert.equal(await page.locator('.mark.is-picked').count(), 1);
    // it is still there after a restart, and in a file
    await page.waitForTimeout(500);
    await page.reload();
    await page.waitForTimeout(400);
    assert.equal(await page.locator('.mark').count(), 5);
    const [file] = await Promise.all([page.waitForEvent('download'), more('Save to a file')]);
    const saved = await file.path();
    await more('Load the demo show');
    await press(page.getByRole('button', { name: 'Load demo' }));
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.mark').count(), 20);
    await page.locator('input[type=file]').setInputFiles({ name: 'my.console.json', mimeType: 'application/json', buffer: require('node:fs').readFileSync(saved) });
    await press(page.getByRole('button', { name: 'Open', exact: true }));
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.mark').count(), 5);
    await press(page.getByRole('button', { name: 'Undo' }));
    await page.waitForTimeout(100);
    assert.equal(await page.locator('.mark').count(), 20);

    {
      // The own type is in My fixtures now, for the demo show too, and changes there
      await more('My fixtures');
      const mine = page.locator('.fixtures li', { hasText: 'Old par' });
      assert.match(await mine.innerText(), /13 ch/);
      await shot('24-mine');
      assert.ok(await page.evaluate(() => [...document.querySelectorAll('.fixtures')].every((e) => e.scrollWidth <= e.clientWidth + 1)), `${name}: my fixtures are too wide`);
      await press(mine.getByRole('button', { name: /^Old par/ }));
      await page.locator('.type').waitFor();
      assert.equal(await page.getByLabel('Change it in this show too').count(), 0, 'this show does not have it');
      await page.getByLabel('Name of the mode, as on the fixture').fill('Pixel');
      await page.getByLabel('Weight, kg').fill('3.5');
      await press(page.getByRole('button', { name: 'Save type' }));
      await page.locator('.type').waitFor({ state: 'detached' });
      assert.match(await mine.innerText(), /Pixel, 13 ch/);
      await press(page.getByRole('button', { name: 'Close' }));
      await page.locator('.q-dialog').waitFor({ state: 'detached' });
      await more('Patch');
      await press(page.getByRole('button', { name: 'Add fixtures' }));
      await dialog.getByLabel('Fixture type').fill('old par');
      await press(page.locator('.q-menu .q-item', { hasText: 'My fixtures' }));
      await press(dialog.getByRole('button', { name: 'Add fixture', exact: true }));
      await dialog.getByText(/Old par, Pixel, 4 cells/).waitFor();
      // changed in the show, and kept for others
      await press(dialog.getByRole('button', { name: 'Edit type' }));
      assert.equal(await page.getByLabel('Weight, kg').inputValue(), '3.5');
      await page.getByLabel('Name of the mode, as on the fixture').fill('Pixels');
      await press(page.getByRole('button', { name: 'Save type' }));
      await page.locator('.type').waitFor({ state: 'detached' });
      await press(page.getByRole('button', { name: 'Close' }));
      await page.locator('.q-dialog').waitFor({ state: 'detached' });
      await more('My fixtures');
      assert.match(await mine.innerText(), /Pixels, 13 ch/);
      assert.doesNotMatch(await mine.innerText(), /Pixel,/);
      await press(mine.getByRole('button', { name: /^Delete/ }));
      await press(page.getByRole('button', { name: 'Delete', exact: true }).last());
      await page.getByText('Only in this show').waitFor();
      await press(page.getByRole('button', { name: 'Close' }));
      await page.locator('.q-dialog').waitFor({ state: 'detached' });
      await more('Load the demo show');
      await press(page.getByRole('button', { name: 'Load demo' }));
      await page.waitForTimeout(200);

      // A type of the library that was changed goes back to how the library has it, here and in My fixtures
      await more('Patch');
      await press(dialog.locator('.patch__table tbody tr', { hasText: 'Spot 1' }));
      const reset = dialog.getByRole('button', { name: 'Reset type' });
      assert.equal(await reset.count(), 0, 'nothing was changed yet');
      await press(dialog.getByRole('button', { name: 'Edit type' }));
      await page.getByLabel('Name of channel 1', { exact: true }).fill('Wrong');
      await press(page.getByRole('button', { name: 'Save type' }));
      await page.locator('.type').waitFor({ state: 'detached' });
      await dialog.getByText('Changed from the library').waitFor();
      await shot('31-changed');
      await press(reset);
      await page.getByText('Your version goes away from My fixtures').waitFor();
      await page.waitForTimeout(300);
      await shot('32-reset');
      await press(page.getByRole('button', { name: 'Reset', exact: true }));
      await dialog.getByText('Changed from the library').waitFor({ state: 'detached' });
      assert.equal(await reset.count(), 0);
      await press(page.getByRole('button', { name: 'Close' }));
      await page.locator('.q-dialog').waitFor({ state: 'detached' });
      await more('My fixtures');
      await page.getByText('None yet').waitFor();
      await press(page.getByRole('button', { name: 'Close' }));
      await page.locator('.q-dialog').waitFor({ state: 'detached' });

      // The colour wheel of a spot: what its values do from the manual, and a colour by hand
      await more('Patch');
      await press(dialog.locator('.patch__table tbody tr', { hasText: 'Spot 1' }));
      await press(dialog.getByRole('button', { name: 'Edit type' }));
      await press(dialog.locator('.type tbody tr').nth(5).locator('td').nth(3));
      const ranges = dialog.locator('.ranges');
      assert.equal(await ranges.locator('li').count(), 28);
      await ranges.scrollIntoViewIfNeeded();
      await shot('29-ranges');
      await press(ranges.getByRole('button', { name: 'Paste from the manual' }));
      await ranges.getByLabel('Ranges, one on each line').fill('0 Open\n10 Red\n20 Colour 2\n30 Red / Blue\n40 Rainbow');
      await press(ranges.getByRole('button', { name: 'Use these' }));
      assert.equal(await ranges.locator('li').count(), 5);
      await press(ranges.getByRole('button', { name: 'Colour of range 3: none' }));
      await press(page.locator('.ranges__picker').getByRole('button', { name: '#0000ff' }));
      await page.waitForTimeout(300);
      await shot('30-colour');
      await ranges.getByRole('button', { name: 'Colour of range 3: #0000ff' }).waitFor();
      await page.keyboard.press('Escape');
      await page.locator('.ranges__picker').waitFor({ state: 'detached' });
      assert.ok(await page.evaluate(() => [...document.querySelectorAll('.type, .type__channels, .ranges')].every((e) => e.scrollWidth <= e.clientWidth + 1)), `${name}: the ranges are too wide`);
      await press(page.getByRole('button', { name: 'Save type' }));
      await page.locator('.type').waitFor({ state: 'detached' });
      await press(page.getByRole('button', { name: 'Close' }));
      await page.locator('.q-dialog').waitFor({ state: 'detached' });
      // and then the encoders know them
      await part('Groups');
      await press(page.locator('.groups .cell', { hasText: 'All spots' }));
      await part('Presets');
      await press(page.locator('.presets [role=tab]', { hasText: 'Colour' }));
      await part('Values');
      await press(page.locator('.encoder--wheel .encoder__pick'));
      await page.locator('.encoder__ranges').waitFor();
      await page.waitForTimeout(300);
      await shot('31-wheel');
      await press(page.locator('.encoder__ranges .q-item', { hasText: 'Colour 2' }));
      assert.match(await page.locator('.encoder--wheel output').innerText(), /^Colour 2$/);
      await press(page.locator('.encoder--more'));
      await shot('32-beam');
      assert.equal(await page.locator('.encoder--r').count(), 0);
      // a reset is asked about first, and nothing turns to it by accident
      await page.locator('.encoder--x5').focus();
      await page.keyboard.press('PageUp');
      assert.match(await page.locator('.encoder--x5 output').innerText(), /^No function/);
      await press(page.locator('.encoder--x5 .encoder__pick'));
      await press(page.locator('.encoder__ranges .q-item', { hasText: 'Reset entire fixture' }));
      await press(page.locator('.q-dialog').getByRole('button', { name: 'Cancel' }));
      await page.locator('.q-dialog').waitFor({ state: 'detached' });
      assert.match(await page.locator('.encoder--x5 output').innerText(), /^No function/);
      await press(page.locator('.encoder--more'));
      await more('Load the demo show');
      await press(page.getByRole('button', { name: 'Load demo' }));
      await page.waitForTimeout(200);
    }

    {
      // Timecode: record a few presses with the clock of its own, and play them back
      await press(page.getByRole('button', { name: 'More' }));
      await press(page.locator('.q-menu .q-item', { hasText: 'Timecode' }));
      const dialog = page.locator('.q-dialog');
      const choose = async (field, option) => {
        await press(dialog.getByRole('combobox', { name: field }));
        await press(page.locator('.q-menu .q-item', { hasText: option }).first());
        await page.locator('.q-menu').waitFor({ state: 'detached' });
      };
      await choose('Source', 'Its own clock');
      await shot('20-timecode-setup');
      if (small) await press(dialog.getByRole('button', { name: 'Timeline' }));
      else await press(dialog.getByRole('button', { name: 'Source and setup' }));
      await press(dialog.getByRole('button', { name: 'Record' }));
      await press(dialog.getByRole('button', { name: 'Play' }));
      await press(page.getByRole('button', { name: 'Close' }));
      await dialog.waitFor({ state: 'detached' });
      await part('Faders');
      await press(page.locator('.exec').nth(4).locator('.key').first());
      await page.waitForTimeout(400);
      await press(page.locator('.exec').nth(4).locator('.key').nth(1));
      await press(page.locator('.chip-time'));
      await press(dialog.getByRole('button', { name: 'Recording' }));
      await press(dialog.getByRole('button', { name: 'Pause' }));
      assert.equal(await dialog.locator('tbody tr').count(), 2);
      // a fader that goes up, as a curve that can be changed
      await press(dialog.locator('tbody button').first());
      assert.equal(await dialog.getByLabel('Put its fader at, %').inputValue(), '100');
      await choose('What happens', 'Move a fader');
      assert.equal(await dialog.locator('.curve li').count(), 2);
      await press(dialog.getByRole('button', { name: 'Point', exact: true }));
      await dialog.getByLabel('Point 3, percent').fill('40');
      await dialog.getByLabel('Point 3, percent').press('Tab');
      assert.match(await dialog.locator('.patch__form h3').innerText(), /to 40 % in 4 s/);
      await shot('21-curve');
      assert.ok(await page.evaluate(() => document.querySelector('.patch__form').scrollWidth <= document.querySelector('.patch__form').clientWidth + 1), `${name}: the curve is too wide`);
      await choose('What happens', 'Preset on fixtures');
      assert.match(await dialog.locator('.patch__form .note').first().innerText(), /No fixtures yet|Fixtures \d|its own fixtures/);
      await shot('21-preset');
      await choose('What happens', 'Go to a cue');
      if (small) await press(dialog.getByRole('button', { name: 'Timeline' }));
      await press(dialog.locator('tbody button').first());
      await dialog.getByLabel('Time', { exact: true }).fill('00:00:20:05');
      await dialog.getByLabel('Time', { exact: true }).press('Enter');
      await shot('21-timecode');
      assert.match(await dialog.locator('tbody tr').last().innerText(), /00:00:20:05/);
      await press(dialog.getByRole('button', { name: 'Delete' }));
      if (small) assert.equal(await dialog.locator('.patch__list').isVisible(), true);
      await press(dialog.getByRole('button', { name: 'Undo' }));
      assert.equal(await dialog.locator('tbody tr').count(), 2);
      await press(page.getByRole('button', { name: 'Close' }));
      await dialog.waitFor({ state: 'detached' });
    }

    // StageWire needs the program; the page to click around in says so
    await press(page.getByRole('button', { name: 'More' }));
    await press(page.locator('.q-menu .q-item', { hasText: 'StageWire' }));
    await page.getByText('It can’t reach StageWire', { exact: false }).waitFor();
    await press(page.getByRole('button', { name: 'Close' }));
    await page.locator('.q-dialog').waitFor({ state: 'detached' });

    if (name === 'desktop') {
      await page.getByRole('button', { name: 'More' }).click();
      await page.getByText('Light', { exact: true }).click();
      await page.waitForTimeout(400);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      await shot('8-light');
      const ms = await page.evaluate(() => new Promise((done) => {
        let n = 0; const start = performance.now();
        const next = () => (++n === 90 ? done((performance.now() - start) / 90) : requestAnimationFrame(next));
        requestAnimationFrame(next);
      }));
      console.log(`frame time ${ms.toFixed(1)} ms`);
    }
    console.log(`${name} passed`);
    await context.close();
  }
  await browser.close();
  assert.deepEqual(problems, []);
})().catch((e) => { console.error(e.stack.slice(0, 1500)); process.exit(1); });
