/* "Fact or hocus pocus?" in real Chromium: tap sizes, narrow screens, keyboard-only play,
   focus, reduced motion, the clipboard, and no errors.
   Run: node run.js learn   (set BESTDAY_HTML to test a scratch build instead of index.html). */
const { chromium } = require('playwright');
const { test, run, assert, serve, fileUrl, PAGE } = require('../lib');

const KEY = 'bestday.v1.learn';
let base = null, browser = null;

async function start() {
  if (browser) return;
  base = await serve();
  browser = await chromium.launch();
}
/* a fresh page. Requests to other origins are answered with nothing (the page must not need them),
   and any made after the page has loaded are counted: the game must not reach out. */
async function open(opts = {}) {
  await start();
  const ctx = await browser.newContext({
    viewport: { width: opts.width || 375, height: opts.height || 812 },
    reducedMotion: opts.reducedMotion || 'no-preference',
    permissions: opts.permissions || [],
  });
  const page = await ctx.newPage();
  const issues = [], outside = [];
  let armed = false;
  page.on('console', m => { if (m.type() === 'error') issues.push('console: ' + m.text()); });
  page.on('pageerror', e => issues.push('page error: ' + e.message));
  await page.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.protocol === 'file:') return route.continue();
    if (u.hostname === '127.0.0.1') return u.pathname === '/favicon.ico' ? route.fulfill({ status: 204 }) : route.continue();
    if (armed) outside.push(u.href);
    return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
  });
  await page.goto(opts.file ? fileUrl() : `${base.url}/${PAGE}`);
  await page.evaluate(() => Learn.setClock(() => new Date(2026, 10, 27, 12)));      // brew No. 1
  armed = true;
  return { ctx, page, issues, outside, arm: on => { armed = on; } };
}
async function finish(h) { await h.ctx.close(); }

const active = page => page.evaluate(() => {
  const e = document.activeElement, cs = e ? getComputedStyle(e) : null;
  return e ? { id: e.id, focusVisible: e.matches(':focus-visible'), outline: cs.outlineStyle, width: parseFloat(cs.outlineWidth) } : null;
});
async function assertFocus(page, id, label) {
  const a = await active(page);
  assert.strictEqual(a && a.id, id, label + ': focus is on #' + id + ', not #' + (a && a.id));
  assert.ok(a.focusVisible && a.outline !== 'none' && a.width >= 2, label + ': the focus ring is visible on #' + id + ' ' + JSON.stringify(a));
}
async function noSideScroll(page, label) {
  const o = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, win: window.innerWidth }));
  assert.ok(o.doc <= o.win && o.body <= o.win, label + ': page is wider than the window ' + JSON.stringify(o));
}
async function tapTargets(page, scope, label) {
  const found = await page.evaluate(sel => Array.from(document.querySelectorAll(sel + ' button, ' + sel + ' summary'))
    .filter(e => e.offsetParent !== null)
    .map(e => ({ name: e.id || e.textContent.trim().slice(0, 30), h: e.offsetHeight, w: e.offsetWidth })), scope);
  assert.ok(found.length > 0, label + ': controls found');
  found.forEach(c => assert.ok(c.h >= 43.99 && c.w >= 43.99, label + ': ' + c.name + ' is ' + c.w.toFixed(1) + ' by ' + c.h.toFixed(1)));
}
const ids = page => page.evaluate(() => Array.from(Learn.roundFor(1)));
const screenOf = page => page.evaluate(() => document.querySelector('.screen.on').id);
/* a locked plan on the active screen, as the page leaves it (the test sets the stage; the game never writes S) */
const planDay = page => page.evaluate(() => {
  Object.assign(S, { score: { low: 40, high: 50 }, answers: {}, sig: { wakeHour: 7 },
    tasks: [{ time: '7:00 AM', title: 'First thing', why: 'It sets the day.', weight: 60, tag: 'anchor' }, { time: '9:00 AM', title: 'Second thing', why: 'It closes the day.', weight: 40, tag: 'close' }] });
  lockPlan(); beginDay(false);
});
/* put a saved value in place and reload, then set the clock to brew No. n (the reload asks for the page's own head again; that is not the game) */
async function seed(h, obj, n = 1) {
  await h.page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(obj)]);
  h.arm(false);
  await h.page.reload();
  await h.page.evaluate(n => Learn.setClock(() => new Date(2026, 10, 27 + n - 1, 12)), n);
  h.arm(true);
}
async function tabTo(page, id, max = 60) {
  for (let k = 0; k < max; k++) { if ((await active(page)).id === id) return true; await page.keyboard.press('Tab'); }
  return (await active(page)).id === id;
}
/* answer the claim on screen correctly, by reading the facts, then move on */
const rightAnswer = page => page.evaluate(() => {
  const f = LEARN_FACTS.find(x => x.claim === document.getElementById('lrn-claim').textContent);
  document.getElementById(f.truth ? 'lrn-fact' : 'lrn-myth').click();
});
const FULL_LINE = 'Every page is filled. From here the brews bring pages back in a new mix, and seeing them again is how they stick.';

/* ---------- the entry cards ---------- */
test('the welcome entry is visible, at least 44px high, and nothing scrolls sideways at 375 and 320 wide', async () => {
  for (const width of [375, 320]) {
    const h = await open({ width, height: 700 });
    const btn = h.page.locator('#lrn-w-btn');
    assert.ok(await btn.isVisible(), 'visible at ' + width);
    const box = await btn.boundingBox(), card = await h.page.locator('#lrn-welcome').boundingBox();
    assert.ok(box.height >= 44 && box.width >= 44, width + ': button ' + box.width + ' by ' + box.height);
    assert.ok(card.x >= 0 && card.x + card.width <= width, width + ': the card stays inside the window');
    assert.strictEqual((await btn.textContent()).trim(), 'Play brew No. 1');
    assert.ok((await h.page.locator('#lrn-welcome').textContent()).includes('Fact or hocus pocus? Seven claims a day about focus, sleep and habits. A few minutes.'));
    await noSideScroll(h.page, 'welcome at ' + width);
    assert.ok(!(await h.page.evaluate(() => document.getElementById('tc').checked)), 'the terms box is still empty');
    await h.page.evaluate(() => go('s-done'));
    const d = await h.page.locator('#lrn-d-btn').boundingBox();
    assert.ok(d && d.height >= 44, width + ': the done-screen button');
    await noSideScroll(h.page, 'done screen at ' + width);
    assert.deepStrictEqual(h.issues, []);
    await finish(h);
  }
});

/* ---------- narrow screens, every view ---------- */
test('at 320 wide every game view fits, and every control is at least 44px', async () => {
  const h = await open({ width: 320, height: 640 });
  const { page } = h;
  await page.click('#lrn-w-btn');
  await tapTargets(page, '#s-learn', 'first claim');
  for (let i = 0; i < 7; i++) {
    await noSideScroll(page, 'claim ' + (i + 1));
    await page.click(i % 2 ? '#lrn-myth' : '#lrn-fact');
    await noSideScroll(page, 'verdict ' + (i + 1));
    await tapTargets(page, '#s-learn', 'verdict ' + (i + 1));
    await page.click('#lrn-next');
  }
  await noSideScroll(page, 'result');
  await tapTargets(page, '#s-learn', 'result');
  await page.click('#lrn-copy');
  await noSideScroll(page, 'copy box');
  await page.click('#lrn-tobook');
  await noSideScroll(page, 'spellbook');
  await tapTargets(page, '#s-book', 'spellbook');
  /* the fullest spellbook: every page filled */
  await page.evaluate(k => {
    const seen = {};
    LEARN_FACTS.forEach(f => { seen[f.id] = 1; });
    localStorage.setItem(k, JSON.stringify({ v: 1, seen, days: { 1: { s: 5, p: '1111100' } }, cur: null, played: 3 }));
  }, KEY);
  h.arm(false);                                  // reloading asks for the page's own head again; that is not the game
  await page.reload();
  await page.evaluate(() => Learn.setClock(() => new Date(2026, 10, 27, 12)));
  h.arm(true);
  assert.strictEqual((await page.textContent('#lrn-w-btn')).trim(), 'Brew No. 1: 5 of 7. Open my spellbook');
  /* every page filled: the welcome card says so, in view and inside the window */
  const wnote = page.locator('#lrn-welcome .lrn-entry-note');
  assert.ok(await wnote.isVisible(), 'the welcome card carries the end-state line');
  assert.strictEqual((await wnote.textContent()).trim(), FULL_LINE);
  const wn = await wnote.boundingBox();
  assert.ok(wn.x >= 0 && wn.x + wn.width <= 320, 'inside the window');
  await noSideScroll(page, 'welcome with every page filled');
  await page.click('#lrn-w-btn');
  assert.strictEqual((await page.textContent('#lrn-book-count')).trim(), '70 of 70 pages');
  assert.ok(await page.locator('#lrn-book-full').isVisible());
  assert.strictEqual((await page.textContent('#lrn-book-full')).trim(), FULL_LINE);
  assert.strictEqual(await page.locator('#lrn-book-themes .lrn-page').count(), 70);
  await noSideScroll(page, 'full spellbook');
  await tapTargets(page, '#s-book', 'full spellbook');
  await page.click('#lrn-book-see');
  await noSideScroll(page, 'saved result');
  assert.deepStrictEqual(h.issues, []);
  assert.deepStrictEqual(h.outside, [], 'the game made no request to another origin');
  await finish(h);
});

/* ---------- keyboard only ---------- */
test('a whole round plays with the keyboard alone; focus is visible and moves verdict, next claim, result', async () => {
  const h = await open({ width: 375, height: 812 });
  const { page } = h;
  let reached = false;
  for (let k = 0; k < 40 && !reached; k++) { await page.keyboard.press('Tab'); reached = (await active(page)).id === 'lrn-w-btn'; }
  assert.ok(reached, 'the entry button can be reached with Tab');
  await page.keyboard.press('Enter');
  const round = await ids(page);
  const facts = await page.evaluate(() => LEARN_FACTS.map(f => ({ id: f.id, claim: f.claim, why: f.why, src: f.src, truth: f.truth })));
  for (let i = 0; i < 7; i++) {
    await assertFocus(page, 'lrn-claim', 'claim ' + (i + 1));
    const f = facts.find(x => x.id === round[i]);
    assert.strictEqual((await page.textContent('#lrn-claim')).trim(), f.claim);
    await page.keyboard.press('Tab');
    await assertFocus(page, 'lrn-fact', 'claim ' + (i + 1));
    if (i % 2) { await page.keyboard.press('Tab'); await assertFocus(page, 'lrn-myth', 'claim ' + (i + 1)); await page.keyboard.press('Space'); }
    else await page.keyboard.press('Enter');
    await assertFocus(page, 'lrn-verdict', 'verdict ' + (i + 1));
    assert.ok((await page.textContent('#lrn-vword')).trim() === (f.truth ? 'Fact.' : 'Hocus pocus.'));
    assert.strictEqual((await page.textContent('#lrn-src')).trim(), f.src);
    assert.ok((await page.textContent('#lrn-live')).includes((await page.textContent('#lrn-vcall')).trim()), 'announced in the live region');
    await page.keyboard.press('Tab');
    await assertFocus(page, 'lrn-next', 'verdict ' + (i + 1));
    await page.keyboard.press(i % 3 ? 'Enter' : 'Space');
  }
  await assertFocus(page, 'lrn-score', 'result');
  assert.ok(/^\d of 7$/.test((await page.textContent('#lrn-score')).trim()));
  assert.strictEqual(await page.evaluate(() => Learn.state().played), 1);
  assert.strictEqual(await page.evaluate(() => Object.keys(Learn.state().days).length), 1);
  /* on from the result by keyboard: Tab reaches Copy my result */
  await page.keyboard.press('Tab');
  assert.strictEqual((await active(page)).id, 'lrn-copy');
  assert.deepStrictEqual(h.issues, [], 'no console or page errors');
  assert.deepStrictEqual(h.outside, []);
  await finish(h);
});

/* ---------- motion ---------- */
test('under reduced motion nothing in the game animates; with motion allowed the verdict settles', async () => {
  const calm = await open({ reducedMotion: 'reduce' });
  await calm.page.click('#lrn-w-btn');
  for (let i = 0; i < 7; i++) {
    const r = await calm.page.evaluate(i => {
      document.getElementById(i % 2 ? 'lrn-myth' : 'lrn-fact').click();
      const s = document.getElementById('s-learn'), v = document.getElementById('lrn-verdict'), cs = getComputedStyle(v);
      const mark = document.getElementById('lrn-prog').children[i], ms = getComputedStyle(mark);
      return {
        running: s.getAnimations({ subtree: true }).length,
        verdictAnimation: cs.animationName, markAnimation: ms.animationName,
        settleClass: v.classList.contains('lrn-settle') || mark.classList.contains('lrn-settle'),
        transition: getComputedStyle(document.getElementById('lrn-next')).transitionDuration,
      };
    }, i);
    assert.strictEqual(r.running, 0, 'claim ' + (i + 1) + ': nothing is animating');
    assert.strictEqual(r.verdictAnimation, 'none');
    assert.strictEqual(r.markAnimation, 'none');
    assert.ok(!r.settleClass);
    assert.ok(/^0s(, 0s)*$/.test(r.transition), 'no transitions: ' + r.transition);
    await calm.page.click('#lrn-next');
  }
  assert.deepStrictEqual(calm.issues, []);
  await finish(calm);

  const lively = await open({ reducedMotion: 'no-preference' });
  await lively.page.click('#lrn-w-btn');
  const r = await lively.page.evaluate(() => {
    document.getElementById('lrn-fact').click();
    const v = document.getElementById('lrn-verdict');
    return { running: v.getAnimations().length, name: getComputedStyle(v).animationName, mark: document.getElementById('lrn-prog').children[0].getAnimations().length };
  });
  assert.ok(r.running >= 1 && r.name === 'lrn-settle' && r.mark >= 1, 'the verdict and the progress mark settle: ' + JSON.stringify(r));
  assert.deepStrictEqual(lively.issues, []);
  await finish(lively);
});

/* ---------- Copy my result ---------- */
test('Copy my result puts the four-line text on the real clipboard, announces it, and shows a sighted person a line that says so', async () => {
  const h = await open({ permissions: ['clipboard-read', 'clipboard-write'] });
  const { page } = h;
  await page.click('#lrn-w-btn');
  for (let i = 0; i < 7; i++) { await page.click(i % 2 ? '#lrn-myth' : '#lrn-fact'); await page.click('#lrn-next'); }
  assert.ok(!(await page.locator('#lrn-copied').isVisible()), 'nothing before the button is pressed');
  await page.click('#lrn-copy');
  await page.waitForFunction(() => document.getElementById('lrn-live').textContent === 'Copied.' || document.getElementById('lrn-live').textContent === 'Select and copy', null, { timeout: 4000 });
  const live = (await page.textContent('#lrn-live')).trim();
  assert.strictEqual(live, 'Copied.', 'the clipboard took it');
  /* what a person sees: a real line under the buttons, at a readable size, not the 1px screen-reader node */
  const note = page.locator('#lrn-copied');
  await note.waitFor({ state: 'visible', timeout: 4000 });
  assert.ok(/^Copied\./.test((await note.textContent()).trim()), 'it says Copied');
  const nb = await note.boundingBox(), cb = await page.locator('#lrn-copy').boundingBox(), ab = await page.locator('#lrn-again').boundingBox();
  assert.ok(nb.width > 100 && nb.height >= 14, 'a line with a real size: ' + JSON.stringify(nb));
  assert.ok(nb.y >= Math.max(cb.y + cb.height, ab.y + ab.height) - 1, 'under the buttons');
  const look = await note.evaluate(e => { const cs = getComputedStyle(e); return { clip: cs.clip, clipPath: cs.clipPath, opacity: cs.opacity, size: parseFloat(cs.fontSize), position: cs.position }; });
  assert.ok(look.clip === 'auto' && look.clipPath === 'none' && look.opacity === '1' && look.size >= 13 && look.position !== 'absolute', 'not hidden by styling: ' + JSON.stringify(look));
  assert.strictEqual((await page.textContent('#lrn-copy')).trim(), 'Copy my result', 'the button keeps its name');
  /* it lasts until the result is drawn again, and needs no timer */
  await page.waitForTimeout(600);
  assert.ok(await note.isVisible(), 'still there a moment later');
  await page.click('#lrn-tobook');
  await page.click('#lrn-book-back');
  assert.ok(!(await note.isVisible()), 'gone when the result is drawn again');
  await page.click('#lrn-copy');
  await note.waitFor({ state: 'visible', timeout: 4000 });
  assert.ok(!(await page.locator('#lrn-share').isVisible()), 'no fallback box');
  const want = await page.evaluate(() => Learn.shareText(1));
  assert.strictEqual(want.split('\n').length, 4);
  let got = null;
  try { got = await page.evaluate(() => navigator.clipboard.readText()); } catch (e) { got = null; }
  if (got !== null) assert.strictEqual(got.split('\r\n').join('\n'), want, 'the clipboard holds exactly the share text');   // Windows adds CR when it reads text back
  assert.deepStrictEqual(h.issues, []);
  await finish(h);
});

/* ---------- from disk ---------- */
test('the game also works when the page is opened from disk', async () => {
  const h = await open({ file: true });
  const { page } = h;
  await page.click('#lrn-w-btn');
  for (let i = 0; i < 7; i++) { await page.click('#lrn-fact'); await page.click('#lrn-next'); }
  assert.ok(/^\d of 7$/.test((await page.textContent('#lrn-score')).trim()));
  await page.click('#lrn-back');
  assert.ok(/^Brew No\. 1: \d of 7\. Open my spellbook$/.test((await page.textContent('#lrn-w-btn')).trim()));
  assert.deepStrictEqual(h.issues, []);
  await finish(h);
});

/* ---------- the entry on the active day ---------- */
test('the active-day entry sits under "End my day": 44px and inside the window at 375 and 320; the game opens from it and Back returns to the plan with its ticks', async () => {
  for (const width of [375, 320]) {
    const h = await open({ width, height: 700 });
    const { page } = h;
    await planDay(page);
    assert.strictEqual(await screenOf(page), 's-active');
    const btn = page.locator('#lrn-a-btn');
    assert.ok(await btn.isVisible(), 'the entry is on the plan screen');
    const b = await btn.boundingBox(), c = await page.locator('#lrn-active').boundingBox(), fin = await page.locator('#finishBtn').boundingBox();
    assert.ok(b.height >= 44 && b.width >= 44, width + ': ' + b.width + ' by ' + b.height);
    assert.ok(c.x >= 0 && c.x + c.width <= width, width + ': the card stays inside the window');
    assert.ok(c.y >= fin.y + fin.height - 1, 'under the End my day button');
    assert.strictEqual((await btn.textContent()).trim(), 'Play brew No. 1');
    await noSideScroll(page, 'plan with the card at ' + width);
    await page.click('#actTasks [data-task] >> nth=0');
    assert.strictEqual(await page.locator('#actTasks [aria-checked="true"]').count(), 1);
    await btn.click();
    assert.strictEqual(await screenOf(page), 's-learn');
    await page.click('#lrn-fact');
    await page.click('#lrn-back');
    assert.strictEqual(await screenOf(page), 's-active', 'Back returns to the plan');
    assert.strictEqual((await active(page)).id, 'lrn-a-btn', 'with focus on the entry button');
    assert.strictEqual(await page.locator('#actTasks [aria-checked="true"]').count(), 1, 'the tick is still there');
    assert.strictEqual(await page.locator('#actTasks [data-task]').count(), 2, 'the same two tasks');
    assert.ok(/Locked\./.test(await page.textContent('#lockNote')), 'still locked');
    /* the same button goes on with the round, and later opens the spellbook */
    await btn.click();
    assert.strictEqual((await page.textContent('#lrn-count')).trim(), 'Claim 2 of 7');
    for (let i = 1; i < 7; i++) { await rightAnswer(page); await page.click('#lrn-next'); }
    await page.click('#lrn-back');
    assert.ok(/^Brew No\. 1: \d of 7\. Open my spellbook$/.test((await btn.textContent()).trim()));
    await btn.click();
    assert.strictEqual(await screenOf(page), 's-book');
    await page.click('#lrn-book-back');
    assert.strictEqual(await screenOf(page), 's-active');
    assert.deepStrictEqual(h.issues, []);
    assert.deepStrictEqual(h.outside, []);
    await finish(h);
  }
});

test('Back out of the game puts keyboard focus, with its ring, on the entry button of the welcome, plan and done screens', async () => {
  const h = await open({ width: 375, height: 812 });
  const { page } = h;
  for (const [screen, btn] of [['s-welcome', 'lrn-w-btn'], ['s-active', 'lrn-a-btn'], ['s-done', 'lrn-d-btn']]) {
    if (screen === 's-active') await planDay(page);
    if (screen === 's-done') await page.evaluate(() => go('s-done'));
    assert.strictEqual(await screenOf(page), screen);
    assert.ok(await tabTo(page, btn), screen + ': Tab reaches ' + btn);
    await page.keyboard.press('Enter');
    await assertFocus(page, 'lrn-claim', screen + ' opens the round');
    await page.keyboard.press('Shift+Tab');
    assert.strictEqual((await active(page)).id, 'lrn-back', 'Shift+Tab from the claim reaches Back');
    await page.keyboard.press('Enter');
    assert.strictEqual(await screenOf(page), screen, 'Back returns to ' + screen);
    await assertFocus(page, btn, screen + ' after Back');
    /* a second Enter on the button goes straight back in: focus was never lost */
    await page.keyboard.press('Enter');
    assert.strictEqual(await screenOf(page), 's-learn', screen + ': the keyboard can go on from where it is');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    await assertFocus(page, btn, screen + ' after a second Back');
  }
  assert.deepStrictEqual(h.issues, []);
  await finish(h);
});

/* ---------- how to play, past brews ---------- */
test('how to play shows on the first claim and nowhere else, in plain words; the spellbook lists past brews newest first; all of it fits at 375 and 320', async () => {
  for (const width of [375, 320]) {
    const h = await open({ width, height: 700 });
    const { page } = h;
    await page.click('#lrn-w-btn');
    const how = page.locator('#lrn-how');
    assert.ok(await how.isVisible(), width + ': the help is on the first claim');
    const t = (await how.textContent()).replace(/\s+/g, ' ');
    ['How to play', 'Hocus pocus means it is a myth', 'Everyone gets the same seven claims today', 'Your first finish is the one that is saved', 'Playing again is practice'].forEach(s => assert.ok(t.includes(s), 'it says: ' + s));
    const hb = await how.boundingBox(), ch = await page.locator('#lrn-choices').boundingBox();
    assert.ok(hb.x >= 0 && hb.x + hb.width <= width, 'inside the window');
    assert.ok(hb.y >= ch.y + ch.height, 'under the two answers, not over them');
    const look = await how.locator('li').first().evaluate(e => { const cs = getComputedStyle(e); return { size: parseFloat(cs.fontSize), color: cs.color }; });
    assert.ok(look.size >= 14, 'readable: ' + look.size);
    await noSideScroll(page, 'how to play at ' + width);
    await tapTargets(page, '#s-learn', 'first claim with the help');
    await page.click('#lrn-fact');
    assert.ok(!(await how.isVisible()), 'gone on the verdict');
    await page.click('#lrn-next');
    assert.ok(!(await how.isVisible()), 'and on the second claim');
    for (let i = 1; i < 7; i++) { await rightAnswer(page); await page.click('#lrn-next'); }
    /* the spellbook now lists today's brew; then a longer history */
    await page.click('#lrn-tobook');
    const past = page.locator('#lrn-past');
    assert.ok(await past.isVisible(), 'the list is there once a brew is saved');
    assert.strictEqual(await page.locator('#lrn-past-list > li').count(), 1);
    assert.strictEqual((await page.textContent('#lrn-past-count')).trim(), '1 brew');
    assert.deepStrictEqual(h.issues, []);
    await finish(h);

    const g = await open({ width, height: 700 });
    const days = {};
    for (let n = 1; n <= 12; n++) { const s = n % 8; days[n] = { s, p: '1'.repeat(s) + '0'.repeat(7 - s) }; }
    await seed(g, { v: 1, seen: {}, days, cur: null, played: 12 }, 13);
    await g.page.click('#lrn-w-btn');
    assert.strictEqual(await screenOf(g.page), 's-learn', 'brew 13 is a new brew');
    await g.page.click('#lrn-back');
    await g.page.evaluate(() => Learn.open('book'));
    const folded = g.page.locator('#lrn-past');
    assert.ok(await folded.isVisible());
    assert.ok(!(await folded.evaluate(e => e.open)), 'folded after a week of brews');
    await tapTargets(g.page, '#s-book', 'spellbook with past brews');
    await g.page.click('#lrn-past > summary');
    const rows = g.page.locator('#lrn-past-list > li');
    assert.strictEqual(await rows.count(), 12);
    const order = await rows.evaluateAll(l => l.map(x => x.children[0].textContent));
    assert.deepStrictEqual(order, Array.from({ length: 12 }, (_, k) => 'Brew No. ' + (12 - k)), 'newest first');
    const first = await rows.first().evaluate(e => Array.from(e.children).map(c => c.textContent));
    assert.deepStrictEqual(first, ['Brew No. 12', '4 of 7', '✦✦✦✦○○○']);
    for (const r of [await rows.first().boundingBox(), await rows.last().boundingBox()]) assert.ok(r.x >= 0 && r.x + r.width <= width, 'every row stays inside the window');
    assert.strictEqual(await g.page.locator('#lrn-past-list button, #lrn-past-list a, #lrn-past-list input').count(), 0, 'read-only');
    await noSideScroll(g.page, 'twelve past brews at ' + width);
    assert.deepStrictEqual(g.issues, []);
    assert.deepStrictEqual(g.outside, []);
    await finish(g);
  }
});

/* ---------- the line at the foot of the round screen ---------- */
test('the round screen ends with "General information, not medical or professional advice." on the claim, the verdict and the result, readable and inside the window at 375 and 320', async () => {
  for (const width of [375, 320]) {
    const h = await open({ width, height: 700 });
    const { page } = h;
    const note = page.locator('#s-learn .lrn-note');
    const check = async (label, above) => {
      assert.ok(await note.isVisible(), width + ' ' + label + ': the line is on screen');
      assert.strictEqual((await note.textContent()).trim(), 'General information, not medical or professional advice.');
      const nb = await note.boundingBox(), ab = await page.locator(above).boundingBox();
      assert.ok(nb.x >= 0 && nb.x + nb.width <= width, width + ' ' + label + ': inside the window');
      assert.ok(nb.y >= ab.y + ab.height - 1, width + ' ' + label + ': under ' + above + ', at the foot');
      const size = await note.evaluate(e => parseFloat(getComputedStyle(e).fontSize));
      assert.ok(size >= 12.5, label + ': readable size ' + size);
      await noSideScroll(page, width + ' ' + label);
    };
    await page.click('#lrn-w-btn');
    await check('claim', '#lrn-how');
    await rightAnswer(page);
    await check('verdict', '#lrn-next');
    await page.click('#lrn-next');
    for (let i = 1; i < 7; i++) { await rightAnswer(page); await page.click('#lrn-next'); }
    await check('result', '#lrn-themes');
    assert.deepStrictEqual(h.issues, []);
    await finish(h);
  }
});

/* ---------- two tabs, one save ---------- */
test('two tabs share one save: a tab opened earlier hears the other finish, never writes over it, and erased data does not come back', async () => {
  const h = await open({ width: 375, height: 812 });
  const A = h.page, problems = [];
  const B = await h.ctx.newPage();
  B.on('pageerror', e => problems.push('page error: ' + e.message));
  B.on('console', m => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  await B.route('**/*', route => (new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.fulfill({ status: 200, contentType: 'text/css', body: '' })));
  await B.goto(`${base.url}/${PAGE}`);
  await B.evaluate(() => Learn.setClock(() => new Date(2026, 10, 27, 12)));
  const stored = p => p.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);

  assert.strictEqual((await A.textContent('#lrn-w-btn')).trim(), 'Play brew No. 1', 'tab A has been sitting on the welcome screen');
  await B.bringToFront();
  await B.click('#lrn-w-btn');
  for (let i = 0; i < 7; i++) { await rightAnswer(B); await B.click('#lrn-next'); }
  assert.strictEqual((await B.textContent('#lrn-score')).trim(), '7 of 7');
  const done = await stored(B);
  assert.strictEqual(done.days[1].s, 7);

  /* A hears it by itself */
  await A.waitForFunction(() => document.getElementById('lrn-w-btn').textContent.includes('7 of 7'), null, { timeout: 6000, polling: 100 });
  assert.strictEqual((await A.textContent('#lrn-w-btn')).trim(), 'Brew No. 1: 7 of 7. Open my spellbook');
  await A.bringToFront();
  await A.click('#lrn-w-btn');
  assert.strictEqual(await screenOf(A), 's-book', 'the card opens the spellbook, not a new round');
  assert.deepStrictEqual(await stored(A), done, 'nothing was written over the other tab\'s result');
  assert.strictEqual((await A.textContent('#lrn-book-todaytext')).trim(), 'Brew No. 1: 7 of 7');

  /* B erases everything the page keeps (the real Erase my data path) */
  await B.bringToFront();
  await B.evaluate(() => reset());
  assert.strictEqual(await B.evaluate(k => localStorage.getItem(k), KEY), null);
  await A.waitForFunction(() => document.getElementById('lrn-w-btn').textContent === 'Play brew No. 1', null, { timeout: 6000, polling: 100 });
  await A.bringToFront();
  await A.click('#lrn-book-back');
  await A.click('#lrn-w-btn');
  assert.strictEqual(await screenOf(A), 's-learn', 'a fresh round, as the erase left things');
  await A.click('#lrn-fact');
  const after = await stored(A);
  assert.deepStrictEqual(after.days, {}, 'the erased result did not come back');
  assert.strictEqual(Object.keys(after.seen).length, 1, 'only the claim just answered is kept');
  assert.strictEqual(after.played, 0);
  assert.deepStrictEqual(h.issues, []);
  assert.deepStrictEqual(problems, []);
  await finish(h);
});

test('zz. close the browser', async () => {
  if (browser) await browser.close();
  if (base) base.close();
  browser = null;
});

run();
