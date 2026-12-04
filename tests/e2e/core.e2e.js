/* The app core in real Chromium: the song's mouth over http and over file://, a task ticked
   with the keyboard alone, small screens, and a clean console.  Run from tests\: node run.js core

   The mouth checks read SONG_ENV and the track of shapes from the page, so they test the
   mechanism and pass with whichever curve is spliced in. The picture checks look at what
   the screen draws: only her mouth may change. */
const { chromium } = require('playwright');
const { test, run, assert, serve, fileUrl, PAGE } = require('../lib');

const ANS = { wake: 'up at 7, slept 7h', keystone: 'Finish the report draft', freeHours: '4', obstacles: 'youtube', peakTime: 'morning', avoiding: 'email', feeling: 'calm' };
let browser = null, server = null;

/* a fresh context: motion allowed, Web Audio constructors counted before the page script runs,
   and any request to another origin answered locally and recorded. The fonts come from fonts/,
   so any request to another origin fails the test. */
async function setup() { if (!browser) { browser = await chromium.launch(); server = await serve(); } }
async function open(url, { viewport = { width: 1000, height: 900 }, songOff = false, dpr = 1 } = {}) {
  await setup();
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: dpr, reducedMotion: 'no-preference' });
  const external = [];
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1[:/])/, route => { external.push(route.request().url()); return route.fulfill({ status: 200, contentType: 'text/css', body: '' }); });
  await ctx.addInitScript(off => {
    window.__audioCtx = 0;
    const counted = C => new Proxy(C, { construct(t, a, n) { window.__audioCtx++; return Reflect.construct(t, a, n); }, apply() { window.__audioCtx++; throw new TypeError('not a function'); } });
    if (window.AudioContext) window.AudioContext = counted(window.AudioContext);
    window.webkitAudioContext = window.AudioContext || counted(function () {});
    if (off) try { localStorage.setItem('bestday.v1.song', 'off'); } catch (e) {}
  }, songOff);
  const page = await ctx.newPage();
  const errors = [], responses = [];
  page.on('pageerror', e => errors.push('page error: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console error: ' + m.text()); });
  page.on('response', r => responses.push({ url: r.url(), status: r.status() }));
  await page.goto(url);
  await page.waitForFunction(() => typeof landFromStore === 'function' && document.querySelector('.screen.on'));
  return { ctx, page, errors, external, responses };
}
const httpUrl = async () => { await setup(); return server.url + '/' + PAGE; };
async function clean({ errors, external }, label) {
  assert.deepStrictEqual(external, [], label + ': requests to other origins');
  assert.deepStrictEqual(errors, [], label + ': console or page errors');
}
const isOn = (page, id) => page.evaluate(id => document.getElementById(id).classList.contains('on'), id);

/* a locked plan through the page's own functions (the questions are not what these tests are about) */
async function planInPage(page) {
  await page.evaluate(A => { startQuestions(); S.answers = A; S.qi = S.questions.length - 1; analyze(); }, ANS);
  await page.waitForFunction(() => ['s-reveal', 's-more'].some(id => document.getElementById(id).classList.contains('on')), null, { timeout: 10000 });
  await page.evaluate(() => {
    if (document.getElementById('s-more').classList.contains('on')) S.tasks = buildTasks(S.sig, S.answers);
    if (S.witch.pending) dismissGuess();
    go('s-preview'); lockPlan(); beginDay(false);
  });
  assert.ok(await isOn(page, 's-active'));
}

/* ---------- the song ---------- */
async function songCheck(url, label) {
  const o = await open(url, { songOff: true });
  const { ctx, page } = o;
  try {
    // the shapes the curve asks for, one per frame of the curve (0 her own smile, 1 to 3 the sung shapes; core.test.js checks the rule)
    const env = await page.evaluate(() => ({ fps: SONG_ENV.fps, track: mouthTrack() }));
    const track = [...env.track].map(Number);
    assert.ok(track.length > 0 && track.includes(3) && track.includes(0));
    const near = t => {                              // what the track allows within 60 ms of this moment
      const set = new Set();
      for (let k = Math.floor((t + 0.04 - 0.06) * env.fps); k <= Math.floor((t + 0.04 + 0.06) * env.fps); k++) set.add(k >= 0 && k < track.length ? track[k] : 0);
      return set;
    };
    const shape = () => page.evaluate(() => document.getElementById('mouth').dataset.shape);
    assert.strictEqual(await page.getAttribute('#song', 'preload'), 'metadata');
    assert.strictEqual(await shape(), '0', `${label}: before the song she wears her own smile`);
    // a tap plays it, and the time moves
    await page.click('#songBtn');
    await page.waitForFunction(() => { const a = document.getElementById('song'); return !a.paused && a.currentTime > 0.4; }, null, { timeout: 15000 });
    // from 8 s, read the mouth on every frame for about 12 s. Each reading is taken once the frame's callbacks have run
    // (the page's tick among them), so it is what the screen shows: after the seek the page hears 'playing' and asks
    // for its tick again, behind this reader.
    const samples = await page.evaluate(() => new Promise(done => {
      const a = document.getElementById('song'), m = document.getElementById('mouth'), out = [];
      const next = fn => requestAnimationFrame(() => setTimeout(fn));
      a.addEventListener('seeked', () => next(() => {
        const t0 = performance.now();
        (function frame() {
          out.push({ t: a.currentTime, shape: Number(m.dataset.shape), shown: getComputedStyle(m).opacity, rs: a.readyState, paused: a.paused, seeking: a.seeking });
          if (performance.now() - t0 < 12000) next(frame); else done(out);
        })();
      }), { once: true });
      a.currentTime = 8;
    }));
    const live = samples.filter(s => !s.paused && !s.seeking);
    assert.ok(live.length > 300, `${label}: only ${live.length} frames were drawn`);
    assert.ok(live[live.length - 1].t - live[0].t > 9, `${label}: the song did not play on (${live[0].t} to ${live[live.length - 1].t} s)`);
    let wide = 0, shut = 0; const seen = new Set();
    for (const s of live) {
      assert.strictEqual(s.shown, s.shape ? '1' : '0', `${label}: shape ${s.shape} is ${s.shown === '1' ? 'shown' : 'hidden'} at ${s.t} s`);
      if (s.rs < 3) { assert.strictEqual(s.shape, 0, `${label}: the mouth is open while the audio buffers at ${s.t} s`); continue; }
      const ok = near(s.t);
      assert.ok(ok.has(s.shape), `${label}: at ${s.t.toFixed(3)} s the mouth shows shape ${s.shape}, the track allows ${[...ok].join(', ')}`);
      seen.add(s.shape);
      if (s.shape === 3) wide++;
      if (ok.size === 1 && ok.has(0)) shut++;
    }
    assert.ok(wide > 0, `${label}: the mouth never opened wide where the curve does`);
    assert.ok(shut > 0 && seen.size === 4, `${label}: in twelve seconds she should smile, and sing all three shapes; saw ${[...seen].sort().join(', ')}`);
    console.log(`        ${label}: ${live.length} frames, ${wide} wide open, ${shut} with her own smile where the track has only that`);
    // Stop shuts it
    await page.click('#songBtn');
    await page.waitForFunction(() => document.getElementById('song').paused);
    assert.strictEqual(await shape(), '0', `${label}: the mouth is open after Stop`);
    assert.strictEqual(await page.evaluate(() => document.getElementById('singer').classList.contains('singing')), false);
    // the last second: it ends and the mouth is shut
    await page.click('#songBtn');
    await page.waitForFunction(() => !document.getElementById('song').paused);
    await page.evaluate(() => new Promise((done, fail) => {
      const a = document.getElementById('song');
      const t = setTimeout(() => fail(new Error('the song never ended')), 8000);
      a.addEventListener('ended', () => { clearTimeout(t); done(); }, { once: true });
      a.currentTime = Math.max(0, a.duration - 0.8);
    }));
    await page.waitForTimeout(150);
    assert.strictEqual(await shape(), '0', `${label}: the mouth is open after the song ended`);
    assert.strictEqual(await page.textContent('#songLbl'), "Hear the witch's song");
    assert.strictEqual(await page.evaluate(() => window.__audioCtx), 0, `${label}: an AudioContext was constructed`);
    await clean(o, label);
  } finally { await ctx.close(); }
}
test('the song over http: plays on a tap, the mouth shows the shapes SONG_ENV asks for, her own smile after Stop and at the end, no AudioContext', async () => songCheck(await httpUrl(), 'http'));
test('the song over file://: the same', () => songCheck(fileUrl(), 'file'));

/* her sung mouth as a picture: it has to load, lie on her picture, and change nothing but her mouth */
async function mouthPicture(url, label, viewport, dpr) {
  const o = await open(url, { viewport, dpr, songOff: true });
  const { ctx, page } = o;
  try {
    await page.waitForFunction(() => document.getElementById('s-welcome').getAnimations().length === 0, null, { timeout: 3000 });
    await page.waitForFunction(() => { const i = document.querySelector('#singer img'); return i.complete && i.naturalWidth > 0; });
    if (url.startsWith('http')) {
      const got = o.responses.filter(r => /\/witch\/sing\.webp$/.test(r.url));
      assert.ok(got.length >= 1 && got.every(r => r.status === 200), `${label}: witch/sing.webp was asked for ${got.length} time(s): ${JSON.stringify(got)}`);
    }
    // the picture decodes, and it is three times as wide as hers
    const size = await page.evaluate(async () => { const i = new Image(); i.src = 'witch/sing.webp'; await i.decode(); const f = document.querySelector('#singer img'); return [i.naturalWidth, i.naturalHeight, f.naturalWidth, f.naturalHeight]; });
    assert.deepStrictEqual(size.slice(0, 2), [3 * size[2], size[3]], `${label}: witch/sing.webp is ${size[0]}x${size[1]}`);
    // the mouth has the box of her picture
    const box = await page.evaluate(() => { const r = el => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; }; return { img: r(document.querySelector('#singer img')), mouth: r(document.getElementById('mouth')) }; });
    box.img.forEach((v, k) => assert.ok(Math.abs(v - box.mouth[k]) < 0.02, `${label}: the mouth box ${box.mouth.map(n => n.toFixed(2))} is not her picture's box ${box.img.map(n => n.toFixed(2))}`));
    // each shape: where it is taken from, whether it shows, and what the screen really draws
    const [x, y, w, h] = box.img;
    const clip = (fx0, fy0, fx1, fy1) => ({ x: Math.floor(x + fx0 * w), y: Math.floor(y + fy0 * h), width: Math.ceil((fx1 - fx0) * w), height: Math.ceil((fy1 - fy0) * h) });
    const parts = { hat: clip(0, 0, 1, 0.34), mouth: clip(0.42, 0.37, 0.66, 0.5), robe: clip(0, 0.52, 1, 0.97) };
    const shots = [];
    for (const s of [0, 1, 2, 3]) {
      await page.evaluate(s => mouthSet(s), s);
      const look = await page.evaluate(() => { const cs = getComputedStyle(document.getElementById('mouth')); return { opacity: cs.opacity, at: cs.backgroundPositionX, size: cs.backgroundSize, repeat: cs.backgroundRepeat }; });
      assert.deepStrictEqual(look, { opacity: s ? '1' : '0', at: ['0px', '0px', '50%', '100%'][s], size: '300% 100%', repeat: 'no-repeat' }, `${label}: shape ${s}`);
      const shot = {};
      for (const [name, c] of Object.entries(parts)) shot[name] = await page.screenshot({ clip: c, animations: 'disabled' });
      shots.push(shot);
    }
    for (const s of [1, 2, 3]) {
      assert.ok(shots[s].hat.equals(shots[0].hat), `${label}: shape ${s} changes her hat or her eyes`);
      assert.ok(shots[s].robe.equals(shots[0].robe), `${label}: shape ${s} changes something below her chin`);
    }
    for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) assert.ok(!shots[a].mouth.equals(shots[b].mouth), `${label}: shapes ${a} and ${b} look the same on the screen`);
    await page.evaluate(() => mouthSet(0));
    await clean(o, label);
  } finally { await ctx.close(); }
}
test('her sung mouth is drawn on her face: the picture loads, has her picture\'s box, and only her mouth changes (three widths, three screens)', async () => {
  const url = await httpUrl();
  await mouthPicture(url, 'desktop 1x', { width: 1000, height: 900 }, 1);
  await mouthPicture(url, 'tablet 2x', { width: 560, height: 900 }, 2);
  await mouthPicture(url, 'phone 3x', { width: 390, height: 844 }, 3);
});
test('her sung mouth over file://: the same', () => mouthPicture(fileUrl(), 'file', { width: 1000, height: 900 }, 1));

/* ---------- the keyboard ---------- */
const checkedOf = (page, id) => page.evaluate(id => document.querySelector(`#actTasks [data-task="${id}"]`).getAttribute('aria-checked'), id);
test('a task ticked with the keyboard alone is still ticked after a reload', async () => {
  const o = await open(await httpUrl());
  const { ctx, page } = o;
  try {
    await planInPage(page);
    await page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
    let id = null;
    for (let i = 0; i < 30 && !id; i++) {
      await page.keyboard.press('Tab');
      id = await page.evaluate(() => { const el = document.activeElement; return el && el.getAttribute('role') === 'checkbox' ? el.dataset.task : null; });
    }
    assert.ok(id, 'Tab never reached a task row');
    const look = await page.evaluate(() => { const el = document.activeElement, cs = getComputedStyle(el); return { outline: cs.outlineStyle, width: parseFloat(cs.outlineWidth), color: cs.outlineColor, h: el.getBoundingClientRect().height, checked: el.getAttribute('aria-checked') }; });
    assert.strictEqual(look.outline, 'solid', 'no focus ring on the row');
    assert.ok(look.width >= 2 && /255, 176, 32/.test(look.color), 'the row should show the page\'s amber focus ring, got ' + look.color);
    assert.ok(look.h >= 44, 'row is ' + look.h + 'px high');
    assert.strictEqual(look.checked, 'false');
    await page.keyboard.press('Space');
    assert.strictEqual(await checkedOf(page, id), 'true', 'Space did not tick the row');
    assert.strictEqual(await page.evaluate(() => document.activeElement.dataset.task), id, 'focus left the row');
    const y0 = await page.evaluate(() => window.scrollY);
    await page.keyboard.press('Tab');
    const id2 = await page.evaluate(() => document.activeElement.dataset.task);
    assert.ok(id2 && id2 !== id);
    await page.keyboard.press('Enter');
    assert.strictEqual(await checkedOf(page, id2), 'true', 'Enter did not tick the row');
    assert.ok(Math.abs((await page.evaluate(() => window.scrollY)) - y0) < 200, 'Space scrolled the page');
    await page.reload();
    await page.waitForFunction(() => document.getElementById('s-active').classList.contains('on'));
    assert.strictEqual(await checkedOf(page, id), 'true', 'the tick did not survive the reload');
    assert.strictEqual(await checkedOf(page, id2), 'true');
    await clean(o, 'keyboard');
  } finally { await ctx.close(); }
});

/* ---------- small screens ---------- */
async function fits(page, id, width) {
  // measure once the screen has slid in: during that animation sizes come out a hair under their real value
  await page.waitForFunction(id => document.getElementById(id).getAnimations().length === 0, id, { timeout: 3000 });
  const r = await page.evaluate(id => {
    const shown = el => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
    const small = [...document.querySelectorAll('button, [role="checkbox"], summary, label.chk')].filter(shown).filter(el => el.getBoundingClientRect().height < 44)
      .map(el => `${el.tagName.toLowerCase()}#${el.id || '-'}.${String(el.className || '-')} "${el.textContent.trim().slice(0, 24)}" ${el.getBoundingClientRect().height.toFixed(1)}px`);
    return { on: document.getElementById(id).classList.contains('on'), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, small };
  }, id);
  assert.ok(r.on, id + ' is not showing');
  assert.ok(r.sw <= r.cw, `${id} at ${width}px: the page is ${r.sw}px wide in a ${r.cw}px window`);
  assert.deepStrictEqual(r.small, [], `${id} at ${width}px: touch targets under 44px`);
}
for (const width of [375, 320]) {
  test(`at ${width}px: the picker, the active day and the returning welcome fit, and every button is at least 44px high`, async () => {
    const o = await open(await httpUrl(), { viewport: { width, height: 760 } });
    const { ctx, page } = o;
    try {
      await page.evaluate(() => begin());
      // Skip is the first stop after the heading, and on the first screen
      await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'sH');
      await page.keyboard.press('Tab');
      const skip = await page.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(); return { id: e.id, text: e.textContent, bottom: r.bottom, vh: innerHeight }; });
      assert.strictEqual(skip.id, 'sSkipTop', 'one Tab from the heading should reach Skip, got ' + skip.id);
      assert.strictEqual(skip.text, 'Skip, just ask the questions');
      assert.ok(skip.bottom <= skip.vh, `Skip ends at ${skip.bottom}px, below the first ${skip.vh}px`);
      await fits(page, 's-sites', width);
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.getElementById('s-q').classList.contains('on'));
      await planInPage(page);
      await fits(page, 's-active', width);
      // the sponsored slot keeps its distance from the lock buttons
      const gap = await page.evaluate(() => {
        go('s-preview');
        const b = document.querySelector('#s-preview .btns').getBoundingClientRect(), ad = document.getElementById('ad-preview');
        const g = ad.getBoundingClientRect().top - b.bottom; go('s-active');
        return { g, label: ad.querySelector('.lbl') && ad.querySelector('.lbl').textContent };
      });
      assert.ok(gap.g >= 48, 'only ' + gap.g + 'px between the lock buttons and the sponsored slot');
      assert.strictEqual(gap.label, 'Sponsored');
      await page.evaluate(() => { S.tasks.forEach(t => S.checked.add(t.id)); finishDay(); });
      await fits(page, 's-done', width);
      await page.reload();
      await page.waitForFunction(() => document.getElementById('s-welcome').classList.contains('on'));
      assert.strictEqual(await page.textContent('#beginBtn'), 'Set up day 2');
      await fits(page, 's-welcome', width);
      await page.click('#wHow > summary');            // the folded explanation fits too
      assert.strictEqual(await page.evaluate(() => document.getElementById('wHow').open), true);
      await fits(page, 's-welcome', width);
      await clean(o, width + 'px');
    } finally { await ctx.close(); }
  });
}

/* ---------- focus after a screen change ---------- */
test('keyboard focus lands on the heading of the forecast, plan, change, when, active day and done screens', async () => {
  const o = await open(await httpUrl());
  const { ctx, page } = o;
  try {
    const focusIs = id => page.waitForFunction(id => document.activeElement && document.activeElement.id === id, id, { timeout: 2000 })
      .catch(async () => { throw new Error(`focus should be on #${id}, it is on ${await page.evaluate(() => { const e = document.activeElement; return e ? e.tagName + '#' + e.id : 'nothing'; })}`); });
    const press = async sel => { await page.focus(sel); await page.keyboard.press('Enter'); };
    await page.evaluate(A => { startQuestions(); S.witch.on = false; S.answers = A; S.qi = S.questions.length - 1; analyze(); }, ANS);
    await page.waitForFunction(() => ['s-reveal', 's-more'].some(id => document.getElementById(id).classList.contains('on')), null, { timeout: 10000 });
    await page.evaluate(() => { if (document.getElementById('s-more').classList.contains('on')) { S.tasks = buildTasks(S.sig, S.answers); reveal(); } });
    await focusIs('revDay');
    await press('#planBtn'); await focusIs('prevH');
    await press('#adjBtn'); await focusIs('adjH');
    await press('#s-adjust .btns .ghost'); await focusIs('prevH');
    await press('#s-preview .btns .mint'); await focusIs('whenH');
    await press('#s-when .btns .primary'); await focusIs('actH');
    await page.evaluate(() => S.tasks.forEach(t => S.checked.add(t.id)));
    await press('#finishBtn'); await focusIs('doneH');
    // a control that already has focus on the new screen keeps it
    await page.evaluate(() => { go('s-done'); document.getElementById('nextDayBtn').focus(); });
    await page.waitForTimeout(200);
    assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'nextDayBtn');
    await clean(o, 'focus');
  } finally { await ctx.close(); }
});

/* ---------- Erase my data ---------- */
test('Erase my data: afterwards the confirmation is on screen and has focus, with motion allowed and under reduced motion', async () => {
  for (const motion of ['no-preference', 'reduce']) {
    const o = await open(await httpUrl(), { viewport: { width: 390, height: 844 } });
    const { ctx, page } = o;
    try {
      await page.emulateMedia({ reducedMotion: motion });
      await page.click('#eraseBtn');
      await page.click('#eraseYes');
      const seen = () => page.evaluate(() => { const e = document.getElementById('eraseDone'), r = e.getBoundingClientRect(); return { focused: document.activeElement === e, top: r.top, bottom: r.bottom, vh: innerHeight, y: scrollY, text: e.textContent }; });
      // the line is the last thing on the page, so it may sit flush with the bottom edge (within a pixel)
      await page.waitForFunction(() => { const e = document.getElementById('eraseDone'), r = e.getBoundingClientRect(); return document.activeElement === e && r.top >= 0 && r.bottom <= innerHeight + 1; }, null, { timeout: 3000 })
        .catch(async () => { throw new Error(motion + ': the confirmation is not on screen with focus: ' + JSON.stringify(await seen())); });
      await page.waitForTimeout(800);                       // and nothing scrolls it away again
      const r = await seen();
      assert.ok(r.focused && r.top >= 0 && r.bottom <= r.vh + 1, motion + ': ' + JSON.stringify(r));
      assert.strictEqual(r.text, 'Done. Your BestDay data is erased from this browser.');
      assert.ok(await isOn(page, 's-welcome'));
      await clean(o, 'erase ' + motion);
    } finally { await ctx.close(); }
  }
});

run();
