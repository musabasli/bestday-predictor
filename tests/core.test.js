/* The app core in jsdom: the skip path against the frozen reference, saving the day,
   hostile storage, blocked storage, reset and erase, the song's mouth, the public picker,
   and text hygiene.  Run from tests\: node run.js core

   BASE is the frozen copy of index.html the team started from, kept in tests\fixtures\baseline.html.
   Point BESTDAY_BASE at another copy if needed; when it is missing, test 1 still checks the digests
   recorded from it. */
const { test, run, assert, load, until, sleep } = require('./lib');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PAGE_FILE = process.env.BESTDAY_HTML || path.join(__dirname, '..', 'index.html');
const BASE = process.env.BESTDAY_BASE || path.join(__dirname, 'fixtures', 'baseline.html');
const CORE_KEYS = ['bestday.v1.profile', 'bestday.v1.traits', 'bestday.v1.song', 'bestday.v1.deck', 'bestday.v1.days', 'bestday.v1.plan', 'bestday.v1.consent'];

const $ = (w, id) => w.document.getElementById(id);
const on = (w, id) => $(w, id).classList.contains('on');
const json = (w, expr) => JSON.parse(w.eval(`JSON.stringify(${expr})`));
const storeOf = w => { const o = {}; for (let i = 0; i < w.localStorage.length; i++) { const k = w.localStorage.key(i); o[k] = w.localStorage.getItem(k); } return o; };
const reopen = (w, opts = {}) => load(Object.assign({ store: storeOf(w) }, opts));
const noErrors = (w, what) => assert.deepStrictEqual(w.__errors, [], (what || 'page') + ' reported errors');
/* nothing the page built from stored text became an element, and no handler ran */
const noMarkup = w => {
  assert.strictEqual(w.document.querySelector('#pwn, .pwn, [onerror]'), null, 'an element was created from stored text');
  assert.strictEqual(w.__pwn, undefined, 'stored text ran as script');
};

const ANS = { wake: 'up at 7, slept 7h', keystone: 'Finish the report draft', freeHours: '4', obstacles: 'youtube', peakTime: 'morning', avoiding: 'email', feeling: 'calm' };

/* answers in, wait for the forecast (or the "more questions" notice, then build the plan as v5t did) */
async function toReveal(w, A = ANS) {
  if (!w.eval('S.questions.length')) w.eval('startQuestions()');
  w.eval(`S.answers = ${JSON.stringify(A)}; S.qi = S.questions.length - 1; analyze()`);
  await until(() => on(w, 's-reveal') || on(w, 's-more'), 6000);
  if (on(w, 's-more')) w.eval('S.tasks = buildTasks(S.sig, S.answers); reveal()');
  w.eval('if (S.witch.pending) dismissGuess()');
}
async function planDay(w, A = ANS) {
  await toReveal(w, A);
  w.eval("go('s-preview'); lockPlan(); beginDay(false)");
  assert.ok(on(w, 's-active'), 'the locked plan did not open on s-active');
}
const rows = w => [...$(w, 'actTasks').querySelectorAll('[data-task]')];
const activeView = w => ({
  rows: rows(w).map(r => ({ id: r.dataset.task, checked: r.getAttribute('aria-checked'), done: r.classList.contains('done'),
    time: r.querySelector('.tm').textContent, title: r.querySelector('.ti').textContent, why: r.querySelector('.wy').textContent, weight: r.querySelector('.w').textContent })),
  forecast: $(w, 'livePred').textContent, banked: $(w, 'liveNow').textContent,
});
const press = (w, el, key) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
/* the text a person can see in el: hidden parts removed (jsdom has no layout) */
const visibleText = el => { const c = el.cloneNode(true); c.querySelectorAll('[hidden]').forEach(x => x.remove()); return c.textContent.replace(/\s+/g, ' '); };

/* ---------- 1. the skip path equals the frozen reference ---------- */
const SKIP_SETS = [
  { wake: 'Up at 7:30, slept 6 hours.', keystone: 'Ship the save system PR for my game.', freeHours: 'About 4 hours.', obstacles: 'yeah, Valorant every night', peakTime: 'Sharp in the morning until 11.', avoiding: 'Calling the bank about loan paperwork.', feeling: 'Like I got ahead for once.' },
  ANS,
  { wake: 'idk', keystone: 'stuff', freeHours: 'some', obstacles: 'nothing really', peakTime: 'not sure', avoiding: 'meh', feeling: 'ok' },
];
/* sha256 (first 16 hex) of each snapshot below, taken from BASE on 2026-11-27 */
const SKIP_DIGESTS = ['bd112c222791c345', '47b2aa7fe1b345d3', 'b5854d9d0ebbcaa2'];
async function skipSnapshot(opts, A) {
  const w = load(opts);
  w.eval('startQuestions()');
  const questions = json(w, 'S.questions');
  w.eval(`S.answers = ${JSON.stringify(A)}; S.qi = S.questions.length - 1; analyze()`);
  await until(() => on(w, 's-reveal') || on(w, 's-more'), 6000);
  const snap = w.eval(`JSON.stringify({ questions: ${JSON.stringify(questions)}, screen: document.getElementById('s-more').classList.contains('on') ? 'more' : 'reveal', sig: S.sig, score: S.score, tasks: S.tasks || buildTasks(S.sig, S.answers) })`);
  noErrors(w);
  return snap;
}
test('1. skip path: questions, signals, score and tasks equal the frozen reference', async () => {
  const haveBase = fs.existsSync(BASE);
  if (!haveBase) console.log('        (BASE not found at ' + BASE + '; checking the recorded digests only)');
  const mine = await Promise.all(SKIP_SETS.map(A => skipSnapshot({}, A)));
  if (haveBase) {
    const ref = await Promise.all(SKIP_SETS.map(A => skipSnapshot({ html: BASE }, A)));
    mine.forEach((m, i) => assert.deepStrictEqual(JSON.parse(m), JSON.parse(ref[i]), `answer set ${i + 1} differs from BASE`));
  }
  mine.forEach((m, i) => assert.strictEqual(crypto.createHash('sha256').update(m).digest('hex').slice(0, 16), SKIP_DIGESTS[i], `answer set ${i + 1} differs from the recorded reference`));
  // the direct engine calls too, with no profile and no traits
  const w = load();
  for (const A of SKIP_SETS) {
    const r = json(w, `(() => { const A = ${JSON.stringify(A)}; const s = extractSignals(A, []); return { same: applyTraits(s, { seen: 0, t: {} }, A, null, {}) === s && applyProfile(s, null, A) === s, q: buildDay1Questions(null) }; })()`);
    assert.ok(r.same, 'without a profile or taps the signals must be passed through untouched');
    assert.deepStrictEqual(r.q, json(w, 'CORE_7'));
  }
});

/* ---------- 2. a locked plan survives a reload ---------- */
test('2. lock a plan, tick two tasks (click and keyboard), reopen: same tasks, ticks, forecast and banked figure', async () => {
  const w = load();
  w.eval('startQuestions()');
  await planDay(w);
  const plan = JSON.parse(w.localStorage.getItem('bestday.v1.plan'));
  assert.strictEqual(plan.v, 1); assert.strictEqual(plan.started, true); assert.deepStrictEqual(plan.done, []);
  rows(w)[0].click();
  const r1 = rows(w)[1];
  r1.focus();
  press(w, r1, ' ');
  assert.strictEqual(w.document.activeElement.dataset.task, 't1', 'focus left the row it toggled');
  assert.deepStrictEqual(rows(w).map(r => r.getAttribute('aria-checked')).slice(0, 3), ['true', 'true', 'false']);
  press(w, w.document.activeElement, 'Enter');          // Enter toggles too
  assert.strictEqual(rows(w)[1].getAttribute('aria-checked'), 'false');
  press(w, w.document.activeElement, 'Enter');
  assert.deepStrictEqual(JSON.parse(w.localStorage.getItem('bestday.v1.plan')).done, [0, 1]);
  const before = activeView(w);
  assert.notStrictEqual(before.banked, '0%');
  // rows are checkboxes with a name, with no handler in the markup
  rows(w).forEach(r => {
    assert.strictEqual(r.getAttribute('role'), 'checkbox'); assert.strictEqual(r.getAttribute('tabindex'), '0');
    assert.ok(!r.hasAttribute('onclick'));
    assert.ok(r.getAttribute('aria-labelledby').split(' ').every(id => $(w, id)), 'aria-labelledby points nowhere');
  });
  const w2 = reopen(w);
  assert.ok(on(w2, 's-active'), 'reload did not land on the active day');
  assert.deepStrictEqual(activeView(w2), before);
  assert.ok($(w2, 'lockedA').hidden, 'a plan locked today needs no "locked on" line');
  assert.ok(!$(w2, 'timer').classList.contains('on'));
  noErrors(w); noErrors(w2);
});

test('2b. a plan locked earlier still opens with one neutral line; the timer shows only while its start is ahead', async () => {
  const w = load();
  w.eval("today = () => '2020-02-29'");                  // the clock seam
  w.eval('startQuestions()');
  await toReveal(w);
  w.eval("go('s-preview'); lockPlan()");
  assert.ok(on(w, 's-when'));
  assert.strictEqual(JSON.parse(w.localStorage.getItem('bestday.v1.plan')).date, '2020-02-29');
  // locked but not started: back to s-when
  const w2 = reopen(w);
  assert.ok(on(w2, 's-when'), 'a locked, unstarted plan should reopen on s-when');
  assert.ok(!$(w2, 'lockedW').hidden);
  assert.ok(/^You locked this plan on .*29.*\.$/.test($(w2, 'lockedW').textContent), $(w2, 'lockedW').textContent);
  // started tomorrow morning: the timer comes back while the start is ahead
  w2.eval('beginDay(true)');
  const w3 = reopen(w2);
  assert.ok(on(w3, 's-active'));
  assert.ok($(w3, 'timer').classList.contains('on'), 'the corner timer should be back');
  assert.ok(!$(w3, 'lockedA').hidden);
  // the same plan with a start in the past: no timer
  const p = JSON.parse(w3.localStorage.getItem('bestday.v1.plan'));
  p.start = Date.now() - 3600e3;
  const w4 = load({ store: { 'bestday.v1.plan': JSON.stringify(p) } });
  assert.ok(on(w4, 's-active')); assert.ok(!$(w4, 'timer').classList.contains('on'));
  [w, w2, w3, w4].forEach(x => noErrors(x));
});

test('2c. another tab changing or banking the plan re-renders this one', async () => {
  const w = load();
  w.eval('startQuestions()');
  await planDay(w);
  const p = JSON.parse(w.localStorage.getItem('bestday.v1.plan'));
  p.done = [0, 2];
  w.localStorage.setItem('bestday.v1.plan', JSON.stringify(p));
  w.dispatchEvent(new w.StorageEvent('storage', { key: 'bestday.v1.plan' }));
  assert.deepStrictEqual(rows(w).map(r => r.getAttribute('aria-checked')).slice(0, 3), ['true', 'false', 'true']);
  // banked elsewhere: the plan is gone and a day is in the history
  const days = { v: 1, n: 1, shields: 0, hist: [{ d: '2026-11-27', lo: p.score.low, hi: p.score.high, c: 1, sh: 0, act: 50 }], last: { answers: p.answers, sig: p.sig } };
  w.localStorage.setItem('bestday.v1.days', JSON.stringify(days));
  w.localStorage.removeItem('bestday.v1.plan');
  w.dispatchEvent(new w.StorageEvent('storage', { key: 'bestday.v1.plan' }));
  assert.ok(on(w, 's-welcome'));
  assert.strictEqual($(w, 'beginBtn').textContent, 'Set up day 2');
  noErrors(w);
});

/* two tabs share one storage: copy a's into b and fire the storage events b gets (events false: they have not arrived yet) */
function share(a, b, events = true) {
  const before = storeOf(b), now = storeOf(a);
  for (const k of new Set([...Object.keys(before), ...Object.keys(now)])) {
    if (before[k] === now[k]) continue;
    if (now[k] === undefined) b.localStorage.removeItem(k); else b.localStorage.setItem(k, now[k]);
    if (events) b.dispatchEvent(new b.StorageEvent('storage', { key: k, oldValue: before[k] === undefined ? null : before[k], newValue: now[k] === undefined ? null : now[k] }));
  }
}
const deckOf = st => JSON.parse(st['bestday.v1.deck']).have;

test('2d. another tab banked the day first: this tab takes that version, never banks it twice, and keeps the other tab\'s deck', async () => {
  const A = load();
  A.eval('startQuestions()');
  await toReveal(A);
  A.eval("go('s-preview'); lockPlan()");
  const B = reopen(A), C = reopen(A);                      // two more tabs on the locked plan
  assert.ok(on(B, 's-when') && on(C, 's-when'));
  A.eval('beginDay(false)');
  const D = reopen(A);                                     // and one on the started day
  assert.ok(on(D, 's-active'));
  A.eval('S.tasks.forEach(t => S.checked.add(t.id)); finishDay()');
  const banked = storeOf(A);
  assert.strictEqual(deckOf(banked).length, 1);
  // B gets the events on s-when: it lands on the returning welcome with A's day and A's deck
  share(A, B);
  assert.ok(on(B, 's-welcome')); assert.strictEqual($(B, 'beginBtn').textContent, 'Set up day 2');
  assert.deepStrictEqual(json(B, 'S.deck.have'), deckOf(banked));
  // C's events are late: Start today looks at the storage first, takes A's version and writes nothing
  share(A, C, false);
  C.eval('beginDay(false)');
  assert.ok(on(C, 's-welcome'), 'C should have taken the banked version');
  assert.deepStrictEqual(storeOf(C), banked, 'C wrote over the banked day');
  // D shows the active day: End my day banks nothing a second time and draws no card
  share(A, D, false);
  D.eval('S.tasks.forEach(t => S.checked.add(t.id)); finishDay()');
  assert.ok(on(D, 's-welcome'), 'D should have taken the banked version');
  assert.deepStrictEqual(storeOf(D), banked, 'D banked the day again');
  // a tab still on its plan preview does not lock over a plan another tab locked meanwhile
  const E = load(), F = reopen(E);
  E.eval('startQuestions()'); F.eval('startQuestions()');
  await toReveal(E, SKIP_SETS[0]); await toReveal(F);
  F.eval("go('s-preview'); lockPlan()");
  const locked = storeOf(F);
  E.eval("go('s-preview')");
  share(F, E);                                             // E is on s-preview: the events change nothing yet
  assert.ok(on(E, 's-preview'));
  E.eval('lockPlan()');
  assert.deepStrictEqual(storeOf(E), locked, 'E locked its plan over the other one');
  assert.ok(on(E, 's-when'));
  assert.deepStrictEqual(json(E, 'S.tasks.map(t => t.title)'), JSON.parse(locked['bestday.v1.plan']).tasks.map(t => t.title));
  [A, B, C, D, E, F].forEach(x => noErrors(x));
});

test('2e. "Erase my data" in another tab is not undone by this one', async () => {
  const B = load();
  B.eval("document.getElementById('tc').checked = true; S.profile = buildProfile('', [pickRec(SITES.find(s => s.name === 'Steam'))]); saveProfile(); startQuestions()");
  await planDay(B);
  B.eval("lockTrait('chronotype', 'owl', 'confirmed'); S.tasks.forEach(t => S.checked.add(t.id)); finishDay()");
  assert.ok(on(B, 's-done'));
  for (const k of ['bestday.v1.days', 'bestday.v1.deck', 'bestday.v1.traits', 'bestday.v1.profile']) assert.ok(B.localStorage.getItem(k), k + ' was not saved');
  const C = reopen(B);                                     // a second tab, on the returning welcome
  assert.ok(on(C, 's-welcome'));
  // A erases everything
  const A = reopen(B);
  A.eval('eraseNow()');
  assert.deepStrictEqual(Object.keys(storeOf(A)), []);
  // B gets the events on its done screen: it lets go of the erased days, deck, traits and profile
  share(A, B);
  assert.ok(on(B, 's-welcome')); assert.strictEqual($(B, 'beginBtn').textContent, 'Get started'); assert.ok(!$(B, 'tcRow').hidden);
  assert.deepStrictEqual(json(B, '[S.history.length, S.deck.have, Object.keys(S.traits.t), S.profile]'), [0, [], [], null]);
  $(B, 'tc').checked = true; $(B, 'tc').dispatchEvent(new B.Event('change'));
  B.eval('begin()');
  assert.ok(on(B, 's-sites'), 'the erased profile came back');
  B.eval('skipSites()');
  await planDay(B);
  B.eval('S.tasks.forEach(t => S.checked.add(t.id)); finishDay()');
  const st = storeOf(B);
  assert.strictEqual(JSON.parse(st['bestday.v1.days']).hist.length, 1, 'the erased day came back');
  assert.strictEqual(deckOf(st).length, 1, 'the erased card came back');
  assert.ok(!('chronotype' in JSON.parse(st['bestday.v1.traits']).t), 'the erased trait came back');
  assert.ok(!('bestday.v1.profile' in st), 'the erased profile came back');
  // C missed the events: when it next tries to lock a plan it takes the emptied storage instead of writing its old days
  share(A, C, false);
  C.eval('nextDay()');
  await toReveal(C);
  C.eval("go('s-preview'); lockPlan()");
  assert.ok(on(C, 's-welcome')); assert.strictEqual($(C, 'beginBtn').textContent, 'Get started');
  for (const k of ['bestday.v1.days', 'bestday.v1.plan', 'bestday.v1.deck', 'bestday.v1.profile']) assert.strictEqual(C.localStorage.getItem(k), null, k + ' came back');
  [A, B, C].forEach(x => noErrors(x));
});

test('2f. an active day that went stale (the game was open, or the storage event never came) takes the stored version before a tick or a timer change', async () => {
  // the game opened from the active day; another tab erases meanwhile; Back, then a tick
  const B = load();
  B.eval('startQuestions()');
  await planDay(B);
  const A = reopen(B);
  $(B, 'lrn-a-btn').click();
  assert.ok(on(B, 's-learn'));
  A.eval('eraseNow()');
  share(A, B);                                             // B is in the game, so its plan screen stays as it was
  $(B, 'lrn-back').click();
  assert.ok(on(B, 's-active'), 'Back should return to the plan');
  rows(B)[0].click();
  assert.deepStrictEqual(storeOf(B), {}, 'the tick wrote the erased plan back');
  assert.ok(on(B, 's-welcome')); assert.strictEqual($(B, 'beginBtn').textContent, 'Get started');
  // a tab that missed the storage events: a tick, a nudge of the start time, or Start
  for (const act of ['tick', 'nudge(30)', 'startNow()']) {
    const D = load();
    D.eval('startQuestions()');
    await toReveal(D);
    D.eval(`go('s-preview'); lockPlan(); beginDay(${act !== 'tick'})`);
    const E = reopen(D);
    E.eval('eraseNow()');
    share(E, D, false);
    assert.ok(on(D, 's-active'));
    if (act === 'tick') rows(D)[0].click(); else D.eval(act);
    assert.deepStrictEqual(storeOf(D), {}, act + ' wrote the erased plan back');
    assert.ok(on(D, 's-welcome'), act + ': should land on the first-visit welcome'); assert.strictEqual($(D, 'beginBtn').textContent, 'Get started');
    assert.ok(!$(D, 'timer').classList.contains('on'), act + ': the erased plan\'s timer is still showing');
    [D, E].forEach(x => noErrors(x));
  }
  [A, B].forEach(x => noErrors(x));
});

/* ---------- 3. finishing the day, and the returning welcome ---------- */
test('3. finish the day: days written, plan deleted; reopened, "Set up day 2" with no terms box; day-2 questions from the stored answers', async () => {
  const w = load();
  assert.ok(!$(w, 'tcRow').hidden, 'a first visit shows the terms box');
  assert.strictEqual($(w, 'beginBtn').textContent, 'Get started');
  $(w, 'tc').checked = true; $(w, 'tc').dispatchEvent(new w.Event('change'));
  w.eval('begin()');
  const consent = JSON.parse(w.localStorage.getItem('bestday.v1.consent'));
  assert.deepStrictEqual(Object.keys(consent).sort(), ['date', 'terms', 'v']);
  assert.strictEqual(consent.terms, '2026-11-27'); assert.strictEqual(consent.date, w.eval('today()'));
  assert.ok(on(w, 's-sites'));
  w.eval('skipSites()');
  await planDay(w);
  w.eval('S.tasks.forEach(t => S.checked.add(t.id)); finishDay()');
  assert.ok(on(w, 's-done'));
  const st = storeOf(w);
  assert.ok(!('bestday.v1.plan' in st), 'the plan should be deleted once the day is banked');
  const days = JSON.parse(st['bestday.v1.days']);
  assert.strictEqual(days.v, 1); assert.strictEqual(days.n, 1); assert.strictEqual(days.hist.length, 1);
  assert.strictEqual(days.hist[0].c, 1); assert.strictEqual(days.hist[0].d, w.eval('today()'));
  assert.deepStrictEqual(days.last.answers, ANS);
  const w2 = load({ store: st });
  assert.ok(on(w2, 's-welcome'));
  assert.ok(!$(w2, 'wBack').hidden); assert.ok(/Day 2 is ready to plan\. Your streak is 1 day\./.test($(w2, 'wbP').textContent), $(w2, 'wbP').textContent);
  assert.strictEqual($(w2, 'beginBtn').textContent, 'Set up day 2');
  assert.strictEqual($(w2, 'beginBtn').disabled, false);
  assert.ok($(w2, 'tcRow').hidden, 'the terms box should not come back');
  assert.ok(!$(w2, 'tcDone').hidden); assert.ok($(w2, 'tcDate').textContent.length > 4);
  assert.strictEqual($(w2, 'wHow').open, false, 'the long explanation is folded');
  assert.ok(!$(w2, 'wHow').classList.contains('first'));
  assert.ok($(w2, 'streak').classList.contains('on'));
  // day 2 from the stored answers equals day 2 without the reload
  w.eval('nextDay()');
  w2.eval('begin()');
  assert.ok(on(w2, 's-q'));
  assert.deepStrictEqual(json(w2, 'S.questions'), json(w, 'S.questions'));
  assert.strictEqual(w2.eval('S.questions[0].key'), 'keystoneResult');
  assert.ok(w2.eval('S.questions[0].q').includes('Finish the report draft'));
  const pend = x => json(x, 'S.witch.pending && { axis: S.witch.pending.axis, value: S.witch.pending.value, kind: S.witch.pending.kind }');
  assert.deepStrictEqual(pend(w2), pend(w), 'the opening guess should read the same banked day');
  // an older terms version asks again
  const old = Object.assign({}, st, { 'bestday.v1.consent': JSON.stringify({ v: 1, terms: '2025-01-01', date: '2025-01-02' }) });
  const w3 = load({ store: old });
  assert.ok(!$(w3, 'tcRow').hidden); assert.strictEqual($(w3, 'beginBtn').disabled, true);
  [w, w2, w3].forEach(x => noErrors(x));
});

/* ---------- 4. eight days, as the old v5t run, with a reload after each ---------- */
test('4. eight days in a row keep the streak, shield and card behaviour, across a reload after each day', async () => {
  // what the old v5t run printed against BASE
  const doneH = ['First Light, day 1', 'First Light, day 2', 'Momentum, day 3', 'Momentum, day 4', 'Momentum, day 5', 'Momentum, day 6', 'Week One, day 7', 'Moon Shield used.'];
  const pill = ['1 day', '2 days', '3 days', '4 days', '5 days', '6 days', '7 days· 1 shield', '7 days'];
  const shields = [0, 0, 0, 0, 0, 0, 1, 0];
  let w = load();
  w.eval("document.getElementById('tc').checked = true; startQuestions()");
  for (let d = 1; d <= 8; d++) {
    await toReveal(w);
    w.eval(`go('s-preview'); lockPlan(); beginDay(false); S.tasks.forEach((t, i) => { if (${d} !== 8 || i > 0) S.checked.add(t.id); }); finishDay()`);
    assert.strictEqual($(w, 'doneH').textContent, doneH[d - 1], 'day ' + d);
    assert.strictEqual($(w, 'streakN').textContent + $(w, 'shieldN').textContent, pill[d - 1], 'day ' + d);
    assert.strictEqual(w.eval('S.shields'), shields[d - 1], 'day ' + d);
    assert.strictEqual(w.eval('S.deck.have.length'), d, 'day ' + d);
    assert.ok($(w, 'deckN').textContent.startsWith('New card.'), 'day ' + d);
    if (d === 7) assert.strictEqual($(w, 'tName').textContent, 'The Full Moon Streak');
    if (d === 8) assert.strictEqual($(w, 'tName').textContent, 'The Comeback');
    assert.ok($(w, 'medalG').querySelector('svg'), 'the medal is drawn');
    assert.ok(!$(w, 'doneP').textContent.includes('placeholder'));
    noErrors(w, 'day ' + d);
    w = reopen(w);
    assert.ok(on(w, 's-welcome'), 'day ' + d + ': reload should land on the returning welcome');
    assert.strictEqual($(w, 'beginBtn').textContent, `Set up day ${d + 1}`);
    assert.strictEqual($(w, 'streakN').textContent + $(w, 'shieldN').textContent, pill[d - 1], 'pill after reload, day ' + d);
    assert.strictEqual(w.eval('S.history.length'), d);
    assert.strictEqual(w.eval('S.shields'), shields[d - 1]);
    w.eval('nextDay()');
    w.eval('if (S.witch.pending) dismissGuess()');
    assert.strictEqual(w.eval('S.day'), d + 1);
  }
  noErrors(w);
});

/* ---------- 5. hostile stored values ---------- */
const PWN = '<img id="pwn" class="pwn" src="x" onerror="window.__pwn=1"><b class="pwn">x</b>';
test('5. hostile stored values: nothing throws, nothing becomes markup, a bad plan is deleted, a future version is left alone', async () => {
  const task = { time: '7:00 AM', title: PWN, why: PWN, weight: 50, tag: 'anchor' };
  // (a) markup in a tag, an id and the answers: the plan is bad and goes
  const bad = { v: 1, day: 1, date: '2026-11-27', started: true, start: null, score: { low: 40, high: 46 }, tasks: [Object.assign({}, task, { tag: PWN, id: PWN })], done: [0], answers: { [PWN]: PWN }, sig: {}, adjusted: false };
  let w = load({ store: { 'bestday.v1.plan': JSON.stringify(bad) } });
  assert.ok(on(w, 's-welcome')); assert.strictEqual(w.localStorage.getItem('bestday.v1.plan'), null);
  noMarkup(w); noErrors(w);
  // (b) markup in the text, wild numbers and wrong types: coerced, shown as text
  const wild = { v: 1, day: 1, date: '<b>x</b>', started: true, start: 'soon', score: { low: -50, high: 1e9 },
    tasks: [Object.assign({}, task, { weight: -5 }), Object.assign({}, task, { tag: 'keystone', weight: 1e9, id: "x');window.__pwn=1;('" })],
    done: [0, 0, 5, -1, 'x', 1.5, null], answers: { keystone: PWN + 'y'.repeat(400), evil: 'x', wake: 7 }, sig: [1, 2], adjusted: 'yes' };
  w = load({ store: { 'bestday.v1.plan': JSON.stringify(wild) } });
  assert.ok(on(w, 's-active'));
  assert.deepStrictEqual(json(w, 'S.score'), { low: 0, high: 100 });
  assert.deepStrictEqual(rows(w).map(r => [r.dataset.task, r.getAttribute('aria-checked'), r.querySelector('.w').textContent]), [['t0', 'true', '0%'], ['t1', 'false', '100%']]);
  assert.strictEqual(rows(w)[0].querySelector('.ti').textContent, PWN, 'stored markup must show as text');
  assert.strictEqual(w.eval('S.startAt'), null); assert.strictEqual(w.eval('S.planDate'), ''); assert.strictEqual(w.eval('S.adjusted'), false);
  assert.deepStrictEqual(Object.keys(json(w, 'S.answers')), ['keystone']); assert.strictEqual(w.eval('S.answers.keystone.length'), 280);
  assert.strictEqual(w.eval('S.sig.wakeHour'), 8);
  rows(w)[1].click();
  assert.strictEqual(rows(w)[1].getAttribute('aria-checked'), 'true');
  noMarkup(w); noErrors(w);
  // (c) a hostile history: entries coerced or dropped, the prototype untouched
  const days = '{"v":1,"n":-3,"shields":99,"hist":[{"d":"<b>x</b>","lo":-50,"hi":1e9,"c":"yes","sh":[],"act":"x"},"str",null,[1,2],{"lo":"40","hi":50},' +
    '{"d":"2026-11-26","lo":40,"hi":46,"c":1,"sh":0,"act":120}],"last":{"answers":{"__proto__":{"polluted":1},"keystone":' + JSON.stringify(PWN + ' finish the essay') + ',"wake":7},"sig":{"softObstacle":"<b>","sleepH":"x","wakeHour":99}}}';
  w = load({ store: { 'bestday.v1.days': days, 'bestday.v1.consent': '{"v":1,"terms":"2026-11-27","date":"<img src=x onerror=window.__pwn=1>"}' } });
  assert.deepStrictEqual(json(w, 'S.history.map(h => [h.low, h.high, h.completed, h.shielded, h.actual, h.date])'), [[0, 100, false, false, 0, ''], [40, 46, true, false, 100, '2026-11-26']]);
  assert.strictEqual(w.eval('S.shields'), 2); assert.strictEqual(w.eval('S.day'), 2);
  assert.deepStrictEqual(Object.keys(json(w, 'S.history[1].answers')), ['keystone']);
  assert.deepStrictEqual(json(w, 'S.history[1].sig'), { softObstacle: null, hardObstacle: null, sleepH: null, wakeHour: 23, peakHour: null });
  assert.strictEqual(w.eval('({}).polluted'), undefined);
  assert.ok(!$(w, 'tcRow').hidden, 'a consent record with a bad date does not count');
  assert.strictEqual($(w, 'beginBtn').textContent, 'Set up day 3');
  w.eval('nextDay()');
  assert.ok(on(w, 's-q')); assert.ok($(w, 'qText').textContent.includes('<img'), 'the stored answer reaches the question as text');
  noMarkup(w); noErrors(w);
  // (d) a record from a newer build is ignored, kept, and never overwritten
  const future = { 'bestday.v1.days': JSON.stringify({ v: 2, hist: 'elsewhere' }), 'bestday.v1.plan': JSON.stringify({ v: 3, tasks: 'later' }), 'bestday.v1.consent': JSON.stringify({ v: 2, terms: 'x' }) };
  w = load({ store: future });
  assert.ok(on(w, 's-welcome')); assert.strictEqual(w.eval('S.history.length'), 0); assert.ok(!$(w, 'tcRow').hidden);
  w.eval('startQuestions()');
  await planDay(w);
  w.eval('S.tasks.forEach(t => S.checked.add(t.id)); finishDay()');
  for (const k of Object.keys(future)) assert.strictEqual(w.localStorage.getItem(k), future[k], k + ' was touched');
  noErrors(w);
  // (e) unreadable and wrongly typed records
  for (const raw of ['{bad', '[]', '"str"', '123', 'null', 'true', '{"v":1}', '{"v":"1","tasks":[]}', '{"v":1,"day":1,"tasks":{"0":1},"score":[]}']) {
    w = load({ store: { 'bestday.v1.plan': raw, 'bestday.v1.days': raw, 'bestday.v1.consent': raw } });
    assert.ok(on(w, 's-welcome'), raw);
    assert.strictEqual(w.localStorage.getItem('bestday.v1.plan'), null, 'bad plan kept: ' + raw);
    assert.strictEqual(w.localStorage.getItem('bestday.v1.days'), null, 'bad days kept: ' + raw);
    assert.strictEqual(w.eval('S.history.length'), 0);
    noMarkup(w); noErrors(w, raw);
  }
});

/* ---------- 6. storage blocked ---------- */
test('6. storage blocked: a whole day runs with no errors and the cannot-save line shows', async () => {
  const w = load({ throwStorage: true });
  assert.ok(on(w, 's-welcome'));
  $(w, 'tc').checked = true; $(w, 'tc').dispatchEvent(new w.Event('change'));
  w.eval('begin()');
  w.eval('skipSites()');
  await planDay(w);
  const line = $(w, 's-active').querySelector('.savefail');
  assert.ok(line && !line.hidden, 'the cannot-save line should show');
  assert.ok(/isn't letting the site save.*only while the tab stays open/.test(line.textContent), line.textContent);
  assert.ok(!$(w, 's-when').querySelector('.savefail').hidden);
  rows(w)[0].click();
  assert.strictEqual(rows(w)[0].getAttribute('aria-checked'), 'true');
  w.eval('S.tasks.forEach(t => S.checked.add(t.id)); finishDay()');
  assert.ok(on(w, 's-done'));
  w.eval('nextDay()');
  assert.ok(on(w, 's-q'));
  assert.strictEqual(w.eval('S.day'), 2);
  noErrors(w);
});

/* ---------- 7. reset and the erase control ---------- */
const FULL_STORE = () => ({
  'bestday.v1.profile': JSON.stringify({ v: 1, handle: '', sites: ['GitHub', 'Steam'] }),
  'bestday.v1.traits': JSON.stringify({ v: 1, seen: 1, t: {} }),
  'bestday.v1.song': 'off',
  'bestday.v1.deck': JSON.stringify({ v: 1, have: ['owl'] }),
  'bestday.v1.days': JSON.stringify({ v: 1, n: 1, shields: 0, hist: [{ d: '2026-11-26', lo: 40, hi: 46, c: 1, sh: 0, act: 46 }], last: { answers: ANS, sig: {} } }),
  'bestday.v1.plan': JSON.stringify({ v: 1, day: 2, date: '2026-11-27', started: true, start: null, score: { low: 41, high: 47 }, tasks: [{ time: '7:00 AM', title: 'One', why: 'Why one', weight: 60, tag: 'anchor' }, { time: 'Anytime', title: 'Two', why: 'Why two', weight: 40, tag: 'win' }], done: [1], answers: ANS, sig: {}, adjusted: false }),
  'bestday.v1.consent': JSON.stringify({ v: 1, terms: '2026-11-27', date: '2026-11-26' }),
  'someone.else': 'keep',
});
test('7. reset deletes every core key, keeps others, and runs RESET_HOOKS; the erase control asks once, then resets', () => {
  let w = load({ store: FULL_STORE() });
  assert.ok(on(w, 's-active'));
  assert.strictEqual(w.eval('S.profile.accounts.length'), 2);
  w.eval('window.__spy = 0; RESET_HOOKS.push(() => { window.__spy++; })');
  w.eval('reset()');
  for (const k of CORE_KEYS) assert.strictEqual(w.localStorage.getItem(k), null, k + ' survived reset');
  assert.strictEqual(w.localStorage.getItem('someone.else'), 'keep');
  assert.strictEqual(w.__spy, 1);
  assert.ok(on(w, 's-welcome')); assert.strictEqual($(w, 'beginBtn').textContent, 'Get started'); assert.ok(!$(w, 'tcRow').hidden);
  assert.strictEqual($(w, 'songAuto').checked, true); assert.strictEqual(w.eval('S.history.length'), 0);
  noErrors(w);
  // the footer control
  w = load({ store: FULL_STORE() });
  w.eval('window.__spy = 0; RESET_HOOKS.push(() => { window.__spy++; })');
  assert.ok($(w, 'eraseQ').hidden);
  $(w, 'eraseBtn').click();
  assert.ok(!$(w, 'eraseQ').hidden); assert.strictEqual($(w, 'eraseBtn').getAttribute('aria-expanded'), 'true');
  assert.deepStrictEqual([$(w, 'eraseYes').textContent, $(w, 'eraseNo').textContent], ['Erase', 'Keep']);
  $(w, 'eraseNo').click();
  assert.ok($(w, 'eraseQ').hidden); assert.strictEqual(w.__spy, 0);
  assert.ok(w.localStorage.getItem('bestday.v1.plan'), 'Keep must not delete anything');
  const scrolls = [];
  w.scrollTo = o => { scrolls.push(JSON.parse(JSON.stringify(o))); };
  $(w, 'eraseBtn').click(); $(w, 'eraseYes').click();
  assert.strictEqual(w.__spy, 1);
  for (const k of CORE_KEYS) assert.strictEqual(w.localStorage.getItem(k), null, k + ' survived erase');
  assert.ok($(w, 'eraseQ').hidden); assert.ok($(w, 'eraseDone').textContent.length > 0);
  // the welcome scrolls to the top, then the page scrolls back to the confirmation (no motion when motion is reduced), which takes focus
  assert.strictEqual(w.document.activeElement, $(w, 'eraseDone'), 'focus should move to the confirmation');
  assert.deepStrictEqual(scrolls.map(o => o.behavior), ['auto', 'auto']);
  assert.strictEqual(scrolls[0].top, 0); assert.strictEqual(typeof scrolls[1].top, 'number');
  w.matchMedia = () => ({ matches: false });
  scrolls.length = 0;
  $(w, 'eraseBtn').click(); $(w, 'eraseYes').click();
  assert.deepStrictEqual(scrolls.map(o => o.behavior), ['smooth', 'smooth'], 'with motion allowed it may glide');
  assert.strictEqual(w.document.activeElement, $(w, 'eraseDone'));
  // user-facing copy names the public control; only the demo bar keeps its own button
  const outsideDev = w.document.body.innerHTML.replace($(w, 'dev').outerHTML, '');
  assert.ok(!outsideDev.includes('Reset to day 1') && !outsideDev.includes('Reset clears it'), 'copy should say Erase my data');
  noErrors(w);
});

/* ---------- 8. the song's mouth, without audio ---------- */
/* the rule for her mouth, written out a second time: shape 0 is her own smile, 1 to 3 the sung shapes. A level opens a
   shape at UP and lets it go under DOWN. Each frame hears the loudest of itself and the next EARLY frames, and a shape
   stays at least HOLD frames. Where the curve itself (UP and DOWN alone) shuts for fewer than REST frames between two
   notes, the small shape takes the place of her smile. A run of a smaller sung shape shorter than DIP frames between
   two runs of one shape takes that shape. Last, inside the song her smile stays REST frames or more, or the small
   shape takes its place. */
const runsOf = a => { const r = []; a.forEach((x, k) => { if (k && x === a[k - 1]) r[r.length - 1].n++; else r.push({ x, at: k, n: 1 }); }); return r; };
function mouthTrackOf(d, { UP, DOWN, HOLD, EARLY, REST, DIP }) {
  const lv = [...d].map(c => parseInt(c, 16) / 15);
  const shapeOf = (v, s) => { while (s < 3 && v >= UP[s]) s++; while (s > 0 && v < DOWN[s - 1]) s--; return s; };
  const out = []; let s = 0, since = -HOLD, curve = 0;
  lv.forEach((v, k) => {
    const want = shapeOf(Math.max(...lv.slice(k, k + EARLY + 1)), s);
    if (want !== s && k - since >= HOLD) { s = want; since = k; }
    out.push(s);
  });
  runsOf(lv.map(v => (curve = shapeOf(v, curve)) ? 1 : 0)).forEach((r, i, all) => {
    if (!r.x && i > 0 && i < all.length - 1 && r.n < REST) for (let k = r.at; k < r.at + r.n; k++) out[k] = out[k] || 1;
  });
  const runs = runsOf(out);
  for (let i = 1; i < runs.length - 1; i++) {
    const a = runs[i - 1], b = runs[i], c = runs[i + 1];
    if (b.n < DIP && b.x > 0 && b.x < a.x && a.x === c.x) { b.x = a.x; out.fill(a.x, b.at, b.at + b.n); }
  }
  runsOf(out).forEach((r, i, all) => { if (!r.x && i > 0 && i < all.length - 1 && r.n < REST) out.fill(1, r.at, r.at + r.n); });
  return out;
}
test('8. the mouth holds a sung line (her smile only in a rest of 300 ms, no flicker, at most 5 changes a second, in time), is read at (t + 0.04) * fps, needs her picture, and never smiles mid-song without a curve', () => {
  const w = load();
  const env = json(w, '({ fps: SONG_ENV.fps, d: SONG_ENV.d })');
  assert.ok(env.fps > 0 && env.d.length > 0);
  const rule = json(w, '({ UP: MOUTH_UP, DOWN: MOUTH_DOWN, HOLD: MOUTH_HOLD, EARLY: MOUTH_EARLY, REST: MOUTH_REST, DIP: MOUTH_DIP })');
  // the thresholds are in order, each shape lets go below where it opens; a shape is held for a moment, the track hears
  // at most 2 frames ahead, and inside the song her smile stays 300 ms or does not show
  assert.strictEqual(rule.UP.length, 3); assert.strictEqual(rule.DOWN.length, 3);
  for (let k = 0; k < 3; k++) {
    assert.ok(rule.DOWN[k] > 0 && rule.DOWN[k] < rule.UP[k] && rule.UP[k] <= 1, 'thresholds of shape ' + (k + 1));
    if (k) assert.ok(rule.UP[k - 1] < rule.DOWN[k], 'shape ' + (k + 1) + ' lets go above where shape ' + k + ' opens');
  }
  for (const k of ['HOLD', 'EARLY', 'REST', 'DIP']) assert.ok(Number.isInteger(rule[k]) && rule[k] > 0, 'MOUTH_' + k + ' is a whole number of frames');
  assert.ok(rule.HOLD >= 3 && rule.HOLD / env.fps <= 0.12, 'a shape is held, but not for long');
  assert.ok(rule.EARLY <= 2, 'the mouth opens at most 2 frames early');
  const rest = Math.round(0.3 * env.fps);
  assert.strictEqual(rule.REST, rest, 'inside the song her smile stays 300 ms');
  const track = mouthTrackOf(env.d, rule);
  assert.strictEqual(w.eval('mouthTrack()'), track.join(''), 'the track of shapes');
  // the song uses all four pictures, and every run but the last lasts HOLD frames or more
  assert.deepStrictEqual([...new Set(track)].sort(), [0, 1, 2, 3]);
  const runs = runsOf(track), n = track.length, level = k => parseInt(env.d[k], 16) / 15;
  runs.slice(0, -1).forEach(r => assert.ok(r.n >= rule.HOLD, `a run of ${r.n} frame(s) at frame ${r.at}`));
  // where the curve itself is open (from UP[0]) or shut (under DOWN[0]); its closings between notes are its rests and short closings
  let o = 0; const closings = runsOf([...env.d].map((c, k) => (o = level(k) >= rule.UP[0] || (o && level(k) >= rule.DOWN[0]) ? 1 : 0)));
  // a. between two sung shapes her smile shows only inside a rest of 300 ms or more; a shorter closing shows a sung shape
  runs.slice(1, -1).filter(r => r.x === 0).forEach(r => {
    const c = closings.find(c => !c.x && c.at <= r.at && r.at + r.n <= c.at + c.n);
    assert.ok(c && c.n >= rest, `her smile at frames ${r.at} to ${r.at + r.n - 1} is not inside a rest of ${rest} frames`);
  });
  closings.slice(1, -1).filter(c => !c.x && c.n < rest).forEach(c => assert.ok(track.slice(c.at, c.at + c.n).every(x => x > 0), `her smile in a closing of ${c.n} frames at frame ${c.at}`));
  // and nowhere in the track does a stretch of her smile shorter than MOUTH_REST frames lie between two sung shapes
  runs.slice(1, -1).filter(r => r.x === 0).forEach(r => assert.ok(r.n >= rule.REST, `her smile for only ${r.n} frame(s) at frame ${r.at}`));
  // b. no flicker: no shape stands for fewer than 3 frames between two stretches of one and the same other shape
  for (let i = 1; i < runs.length - 1; i++) assert.ok(runs[i].n >= 3 || runs[i - 1].x !== runs[i + 1].x, `a flicker of ${runs[i].n} frame(s) at frame ${runs[i].at}`);
  // c. over the time she sings at most 5 changes a second on average, and no second with more than 9
  let last = n - 1; while (!track[last]) last--;
  const changes = []; for (let k = 1; k < n; k++) if (track[k] !== track[k - 1]) changes.push(k);
  const perSecond = changes.length * env.fps / (last - track.findIndex(x => x > 0) + 1);
  assert.ok(perSecond <= 5, perSecond.toFixed(2) + ' changes a second');
  for (let k = 0; k < n; k++) { const c = changes.filter(x => x >= k && x < k + env.fps).length; assert.ok(c <= 9, `${c} changes in the second from frame ${k}`); }
  // d. in time: after a rest the mouth is open on the onset and, where she smiled in the rest, opens at most 2 frames
  //    before it; a loud note held 3 frames or more is the wide shape; where the curve is shut for 300 ms or more and
  //    she smiles in it, her smile shows from the third frame on (the rule may show the small shape all through instead)
  closings.slice(0, -1).filter(c => !c.x && c.n >= rest).forEach(c => {
    const at = c.at + c.n, smiled = track.slice(c.at, at).includes(0);
    assert.ok(track[at] > 0 && (!smiled || track[at - 3] === 0), `the onset at frame ${at}: ${track.slice(at - 3, at + 1).join('')}`);
  });
  for (let k = 0, j; k < n; k = Math.max(j, k + 1)) {
    for (j = k; j < n && level(j) >= rule.UP[2]; j++);
    if (j - k >= 3) for (let i = k; i < j; i++) assert.strictEqual(track[i], 3, `not wide at frame ${i} of a loud note`);
  }
  for (let k = 0, j; k < n; k = Math.max(j, k + 1)) {
    for (j = k; j < n && level(j) < rule.DOWN[0]; j++);
    if (j - k >= rest && track.slice(k, j).includes(0)) for (let i = k + 2; i < (j < n ? j - 2 : j); i++) assert.strictEqual(track[i], 0, `no smile at frame ${i} of a rest`);
  }
  // e. the three sung shapes all stay in use: each on at least 10 % of the frames in which her mouth is open
  const open = track.filter(x => x > 0).length;
  for (const s of [1, 2, 3]) { const m = track.filter(x => x === s).length; assert.ok(m >= 0.1 * open, `shape ${s} on ${m} of ${open} open frames`); }
  // small made-up curves: silence stays her smile; a held loud note opens wide; a dip of 200 ms inside a note does not
  // bring her smile back; a rest of 400 ms does
  const fr = ms => Math.round(ms / 1000 * env.fps), z = ms => '0'.repeat(fr(ms)), f = ms => 'f'.repeat(fr(ms));
  const made = d => { const t = w.eval(`SONG_ENV.d = '${d}'; mouthTrack()`); assert.strictEqual(t, mouthTrackOf(d, rule).join(''), 'the track of ' + d); return [...t].map(Number); };
  assert.ok(made(z(2000)).every(x => x === 0), 'silence is her own smile');
  const held = made(z(500) + f(1000) + z(500));
  assert.ok(held.slice(fr(500), fr(1500)).every(x => x === 3) && held[0] === 0 && held[held.length - 1] === 0, 'a held loud note is the wide shape: ' + held.join(''));
  const dip = made(z(500) + f(700) + z(200) + f(700) + z(500)), dipSung = dip.slice(dip.indexOf(3), dip.lastIndexOf(3) + 1);
  assert.ok(!dipSung.includes(0) && dipSung.includes(1), 'a dip of 200 ms shows the small shape, not her smile: ' + dip.join(''));
  const pause = made(z(500) + f(700) + z(400) + f(700) + z(500)), pauseSung = pause.slice(pause.indexOf(3), pause.lastIndexOf(3) + 1);
  assert.ok(pauseSung.includes(0), 'a rest of 400 ms brings her smile back: ' + pause.join(''));
  w.eval(`SONG_ENV.d = '${env.d}'`);
  assert.strictEqual(w.eval('mouthTrack()'), track.join(''));
  const end = env.d.length / env.fps;
  const at = t => { const k = Math.floor((t + 0.04) * env.fps); return k >= 0 && k < track.length ? track[k] : 0; };
  for (const t of [0, 0.02, 0.5, 1, 3.3, 7.41, 8, 8.017, 9.5, 12.5, 15.2, 20.73, 29.99, end - 0.5, end - 0.05]) assert.strictEqual(w.eval(`mouthShapeAt(${t})`), at(t), `mouthShapeAt(${t})`);
  for (let k = 0; k < track.length; k++) assert.strictEqual(w.eval(`mouthShapeAt(${(k + 0.5) / env.fps - 0.04})`), track[k], 'frame ' + k);
  for (const t of [end + 0.1, end + 5, 1e4, -5, NaN]) assert.strictEqual(w.eval(`mouthShapeAt(${t})`), 0, 'her own smile at ' + t);
  // the mouth itself: each shape where the track has it, none without her picture, buffering shuts it, reduced motion
  // holds it a little open, paused stops it. jsdom loads no pictures, so hers is made to count as loaded.
  const a = $(w, 'song'), st = { paused: false, ended: false, readyState: 4, currentTime: 0 };
  for (const k of Object.keys(st)) Object.defineProperty(a, k, { configurable: true, get: () => st[k], set: v => { st[k] = v; } });
  const pic = { complete: true, naturalWidth: 374 }, face = $(w, 'singer').querySelector('img');
  for (const k of Object.keys(pic)) Object.defineProperty(face, k, { configurable: true, get: () => pic[k] });
  const shape = () => $(w, 'mouth').dataset.shape;
  const tick = () => w.eval('mouthTick(); cancelAnimationFrame(Song.raf)');
  assert.strictEqual(shape(), '0', 'before the song she smiles');
  w.matchMedia = () => ({ matches: false });
  for (const s of [3, 1, 0, 2]) { st.currentTime = (track.indexOf(s) + 0.5) / env.fps - 0.04; tick(); assert.strictEqual(shape(), String(s), 'shape ' + s + ' at ' + st.currentTime + ' s'); }
  st.currentTime = (track.indexOf(3) + 0.5) / env.fps - 0.04; tick(); assert.strictEqual(shape(), '3');
  pic.naturalWidth = 0; tick();
  assert.strictEqual(shape(), '0', 'her picture is missing or still loading, yet a sung mouth shows');
  pic.naturalWidth = 374; tick(); assert.strictEqual(shape(), '3');
  st.readyState = 2; tick();
  assert.strictEqual(shape(), '0', 'buffering shuts the mouth');
  st.readyState = 4; w.matchMedia = () => ({ matches: true }); tick();
  assert.strictEqual(shape(), '1', 'reduced motion: a still, small open mouth');
  st.currentTime = (track.indexOf(0) + 0.5) / env.fps - 0.04; tick();
  assert.strictEqual(shape(), '1', 'reduced motion: the same mouth wherever the song is');
  st.paused = true; w.eval('mouthTick()');
  assert.strictEqual(shape(), '0'); assert.ok(!$(w, 'singer').classList.contains('singing'));
  // without the curve: a flapping level in 0..1 that moves with time, and a mouth that moves with it but never shows her smile while she sings
  w.eval("SONG_ENV.d = ''");
  assert.strictEqual(w.eval('mouthShapeAt(9.5)'), 0, 'no curve, no track');
  const s = [0.3, 1, 1.3, 2.2, 5].map(t => w.eval(`songFlapAt(${t})`));
  s.forEach(v => assert.ok(v >= 0 && v <= 1, 'fallback out of range: ' + v));
  assert.ok(new Set(s.map(v => v.toFixed(4))).size > 2, 'the fallback should change with time');
  const sine = t => Math.min(1, Math.max(0, Math.sin(t * 13.5) * 0.55 + Math.sin(t * 5.1) * 0.35 + 0.15));
  assert.ok(Math.abs(s[1] - sine(1)) < 1e-12);
  assert.strictEqual(w.eval('songFlapAt(NaN)'), 0);
  st.paused = false; w.matchMedia = () => ({ matches: false });
  const seen = new Set();
  for (let t = 0; t < 3; t += 1 / 60) { st.currentTime = t; tick(); seen.add(shape()); }
  assert.ok(!seen.has('0') && seen.size >= 2, 'the flapping mouth moves, and shows at least the small shape while she sings: ' + [...seen].join(' '));
  st.readyState = 2; tick(); assert.strictEqual(shape(), '0');
  st.paused = true; w.eval('mouthTick()');
  assert.strictEqual(w.eval("typeof Song.ctx + typeof Song.an + typeof Song.buf"), 'undefinedundefinedundefined');
  noErrors(w);
});

test('8a. her sung mouth is a picture laid exactly over her own: one element, three shapes in witch/sing.webp, the old drawn mouth gone', () => {
  const w = load();
  const page = fs.readFileSync(PAGE_FILE, 'utf8');
  const singer = $(w, 'singer'), img = singer.querySelector('img'), m = $(w, 'mouth');
  assert.ok(m && m.parentNode === singer && m.classList.contains('mouth'), 'the mouth sits in the singer');
  assert.ok(img.compareDocumentPosition(m) & w.Node.DOCUMENT_POSITION_FOLLOWING, 'the mouth comes after her picture, so it is drawn over it');
  assert.strictEqual(m.getAttribute('aria-hidden'), 'true'); assert.strictEqual(m.dataset.shape, '0'); assert.strictEqual(m.textContent, '');
  assert.strictEqual(w.document.querySelectorAll('.mouth').length, 1);
  for (const id of ['mOpen', 'mTeeth', 'mTongue', 'skin']) assert.strictEqual($(w, id), null, 'the old drawn mouth is still there: #' + id);
  assert.strictEqual(singer.querySelector('svg'), null);
  // the styles: the box of her picture (same width, same proportions as the picture file), the file, and one place per shape
  const rule = /\.mouth\{([^}]*)\}/.exec(page);
  assert.ok(rule, 'no .mouth rule');
  assert.match(rule[1], /position:absolute;left:0;top:0;width:100%/);
  assert.match(rule[1], /background:url\(witch\/sing\.webp\) 0 0\/300% 100% no-repeat/);
  assert.match(rule[1], /opacity:0/); assert.match(rule[1], /pointer-events:none/);
  assert.ok(!/transition|animation/.test(rule[1]), 'a shape is shown at once, not faded');
  const sing = require('../tools/make-sing');
  const full = sing.webpSize(path.join(__dirname, '..', 'witch', 'full.webp'));
  assert.deepStrictEqual(full, [Number(img.getAttribute('width')), Number(img.getAttribute('height'))], 'her picture has the size the page states');
  assert.ok(rule[1].includes(`aspect-ratio:${full[0]}/${full[1]}`), 'the mouth box has the proportions of her picture');
  assert.match(page, /\.mouth\[data-shape="1"\],\.mouth\[data-shape="2"\],\.mouth\[data-shape="3"\]\{opacity:1\}/);
  assert.match(page, /\.mouth\[data-shape="2"\]\{background-position:50% 0\}/);
  assert.match(page, /\.mouth\[data-shape="3"\]\{background-position:100% 0\}/);
  assert.ok(!/\.singer\.singing \.mouth/.test(page), 'singing alone must not show a mouth: her own smile stays until the curve opens one');
  // the file: there, and three pictures the size of hers
  assert.strictEqual(sing.SHAPES.length, 3);
  assert.deepStrictEqual(sing.problems(), []);
  assert.deepStrictEqual(sing.webpSize(path.join(__dirname, '..', 'witch', 'sing.webp')), [3 * full[0], full[1]]);
  for (const sh of sing.SHAPES) assert.ok(fs.existsSync(path.join(__dirname, '..', 'docs', 'sing', sh.name + '.png')), 'docs/sing/' + sh.name + '.png, which tools/make-sing.js builds from');
  noErrors(w);
});

test('8b. the song button nudges only when the browser refused to play and the welcome still shows', async () => {
  const w = load();
  const nudged = () => $(w, 'songBtn').classList.contains('nudge');
  async function arrive(error, leave) {
    let refuse = null;
    w.HTMLMediaElement.prototype.play = () => new Promise((ok, no) => { refuse = no; });
    w.eval("go('s-welcome'); songStop(); Song.tried = false; songAutoplay()");
    if (leave) w.eval("go('s-sites')");
    refuse(new w.DOMException('play() failed', error));
    await sleep(0);
    if (leave) w.eval("go('s-welcome')");
    return nudged();
  }
  assert.strictEqual(await arrive('NotAllowedError', false), true, 'a refused autoplay on the welcome should nudge');
  assert.strictEqual(await arrive('AbortError', false), false, 'an aborted play is not a refusal');
  assert.strictEqual(await arrive('NotAllowedError', true), false, 'no nudge once the person has left the welcome');
  noErrors(w);
});

test('8c. played on from outside the page (a headset button, the media controls): on the welcome she sings again, on another screen the song stops', () => {
  const w = load();
  w.eval("go('s-welcome')");
  const a = $(w, 'song'), st = { paused: false, currentTime: 7 };
  for (const k of Object.keys(st)) Object.defineProperty(a, k, { configurable: true, get: () => st[k], set: v => { st[k] = v; } });
  let pauses = 0; a.pause = () => { pauses++; st.paused = true; };
  const singing = () => $(w, 'singer').classList.contains('singing'), label = () => $(w, 'songLbl').textContent;
  assert.ok(!singing()); assert.strictEqual(label(), "Hear the witch's song");
  a.dispatchEvent(new w.Event('playing'));
  assert.ok(singing(), 'resumed on the welcome: she sings again'); assert.strictEqual(label(), 'Stop the song'); assert.strictEqual(pauses, 0);
  w.eval("cancelAnimationFrame(Song.raf); go('s-sites')");
  assert.ok(!singing());
  st.paused = false; st.currentTime = 7; pauses = 0;
  a.dispatchEvent(new w.Event('playing'));
  assert.strictEqual(pauses, 1, 'resumed on another screen: the song is not stopped'); assert.strictEqual(st.currentTime, 0);
  assert.ok(!singing()); assert.strictEqual(label(), "Hear the witch's song");
  noErrors(w);
});

/* ---------- 9. the public picker ---------- */
test('9. picker: nothing ticked; zero ticks give CORE_7; GitHub, Steam and Strava give the scan\'s nine questions; reload keeps it; demo still scans', async () => {
  const w = load();
  assert.strictEqual(w.eval('SHERLOCK.mode'), 'pick');
  assert.ok($(w, 'dev').hidden, 'the demo controls are hidden in public');
  const card = $(w, 's-welcome').cloneNode(true);
  card.querySelectorAll('[id^="lrn-"], [class*="lrn-"]').forEach(x => x.remove());   // the game's own card is not this copy
  const welcome = visibleText(card);
  assert.ok(!/Instagram|handle|look(ed)? up/i.test(welcome), 'public welcome copy talks about a handle or a lookup');
  assert.ok(/tick the sites/i.test(welcome), 'public welcome copy should talk about ticking sites');
  w.eval('begin()');
  assert.ok(on(w, 's-sites'));
  const boxes = [...$(w, 'sList').querySelectorAll('input[type=checkbox]')];
  assert.strictEqual(boxes.length, w.eval('SITES.length'));
  assert.strictEqual(boxes.filter(b => b.checked).length, 0, 'nothing may be ticked for the person');
  assert.strictEqual($(w, 'sList').querySelectorAll('fieldset legend').length, new Set(json(w, 'SITES.map(s => s.cat)')).size);
  assert.ok($(w, 'sGo').hidden, 'no build button with nothing ticked');
  assert.ok(/Nothing is looked up/.test($(w, 's-sites').textContent) && /Erase my data/.test($(w, 's-sites').textContent));
  // Skip is offered right under the intro as well as after the list: same words, same weight
  const skipTop = $(w, 'sSkipTop'), skipEnd = $(w, 'sSkip');
  assert.ok(!skipTop.hidden && !skipEnd.hidden);
  assert.strictEqual(skipTop.textContent, 'Skip, just ask the questions'); assert.strictEqual(skipEnd.textContent, skipTop.textContent);
  assert.strictEqual(skipTop.className, skipEnd.className, 'the two Skips carry the same weight');
  assert.ok(skipTop.compareDocumentPosition(boxes[0]) & w.Node.DOCUMENT_POSITION_FOLLOWING, 'the first Skip comes before the checkboxes');
  assert.strictEqual(skipTop.parentElement.previousElementSibling.tagName, 'P', 'the first Skip sits right under the intro');
  skipTop.click();
  assert.ok(on(w, 's-q'));
  assert.strictEqual(w.eval('S.profile'), null);
  assert.deepStrictEqual(json(w, 'S.questions'), json(w, 'CORE_7'));
  assert.strictEqual(w.localStorage.getItem('bestday.v1.profile'), null);
  // tick three
  const w2 = load();
  w2.eval('begin()');
  [...$(w2, 'sList').querySelectorAll('input')].forEach(i => { if (['GitHub', 'Steam', 'Strava'].includes(i.value)) i.checked = true; });
  $(w2, 'sList').dispatchEvent(new w2.Event('change', { bubbles: true }));
  assert.ok(!$(w2, 'sGo').hidden); assert.strictEqual($(w2, 'sGo').textContent, 'Build my profile from 3 sites');
  assert.strictEqual($(w2, 'sGo').className, $(w2, 'sSkip').className, 'the two choices carry equal weight');
  w2.eval('confirmSites()');
  assert.ok(on(w2, 's-profile'));
  assert.strictEqual($(w2, 'pH').textContent, '3 sites you use');
  assert.ok(!$(w2, 's-profile').textContent.includes('@'), 'no handle on the profile screen');
  assert.ok(!/https?:|www\./.test($(w2, 's-profile').textContent), 'no URL on the profile screen');
  assert.strictEqual($(w2, 'pChange').textContent, 'Change sites');
  w2.eval('startQuestions()');
  const picked = json(w2, 'S.questions');
  assert.strictEqual(picked.length, 9);
  // the same through the simulated scan in demo mode
  const w3 = load({ url: 'https://example.test/?demo' });
  assert.strictEqual(w3.eval('SHERLOCK.mode'), 'simulated'); assert.ok(!$(w3, 'dev').hidden);
  w3.eval('begin()');
  assert.ok(on(w3, 's-handle'));
  $(w3, 'hIn').value = '@tinyforge'; $(w3, 'hIn').dispatchEvent(new w3.Event('input'));
  w3.eval('startScan()'); w3.eval('skipScan()');
  await until(() => on(w3, 's-confirm'), 6000);
  assert.ok(/Same username/.test($(w3, 'cP').textContent));
  const res = json(w3, 'S.scan.results');
  [...$(w3, 'cList').querySelectorAll('input')].forEach(i => { if (['GitHub', 'Steam', 'Strava'].includes(res[+i.value].site)) i.checked = true; });
  w3.eval('confirmAccounts(); startQuestions()');
  assert.deepStrictEqual(picked, json(w3, 'S.questions'), 'the picker and the confirmed scan must ask the same questions');
  // the same downstream plan for the same answers
  const A = { wake: 'Up at 7:30, slept 6 hours.', keystone: 'Ship the save system PR for my game.', freeHours: 'About 4 hours.', obstacles: 'yeah, Valorant every night', peakTime: 'Sharp in the morning until 11.', avoiding: 'Calling the bank about loan paperwork.', trainPlan: '5k at 7am', gameCutoff: 'off at 10:30', feeling: 'Like I got ahead for once.' };
  const plan = x => json(x, `(() => { const A = ${JSON.stringify(A)}; const s = applyProfile(extractSignals(A, []), S.profile, A); return { s, score: computeScore(s, []), tasks: buildTasks(s, A) }; })()`);
  assert.deepStrictEqual(plan(w2), plan(w3));
  // a reload keeps the picked profile; Change sites ticks the earlier picks and says so
  const w4 = reopen(w2);
  assert.strictEqual(w4.eval('S.profile.accounts.map(a => a.site).join()'), 'GitHub,Steam,Strava');
  w4.eval('begin()');
  assert.ok(on(w4, 's-profile')); assert.strictEqual($(w4, 'pH').textContent, '3 sites you use');
  w4.eval('changeAccounts()');
  assert.ok(on(w4, 's-sites'));
  assert.deepStrictEqual([...$(w4, 'sList').querySelectorAll('input:checked')].map(i => i.value).sort(), ['GitHub', 'Steam', 'Strava']);
  assert.strictEqual($(w4, 'sNote').textContent, 'Your earlier picks are ticked.');
  assert.strictEqual($(w4, 'sSkip').textContent, 'Keep my profile as it was');
  assert.strictEqual($(w4, 'sSkipTop').textContent, 'Keep my profile as it was');
  [w, w2, w3, w4].forEach(x => noErrors(x));
});

test('9b. a picked profile: the day-2 questions after a reload are the ones the same tab asks', async () => {
  const w = load();
  w.eval('begin()');
  [...$(w, 'sList').querySelectorAll('input')].forEach(i => { if (['Steam', 'Twitch'].includes(i.value)) i.checked = true; });
  $(w, 'sList').dispatchEvent(new w.Event('change', { bubbles: true }));
  w.eval('confirmSites(); startQuestions()');
  // the answers name no site, so the time thief on the plan comes from the profile
  await planDay(w, Object.assign({}, ANS, { obstacles: 'Honestly my evenings just disappear', gameCutoff: 'PC off at 10:30pm' }));
  assert.strictEqual(w.eval('S.sig.softObstacle'), 'Steam');
  w.eval('S.tasks.forEach(t => S.checked.add(t.id)); finishDay()');
  const w2 = reopen(w);
  w.eval('nextDay()');
  w2.eval('begin()');
  assert.ok(on(w2, 's-q'));
  assert.ok(json(w, 'S.questions').some(q => q.key === 'obstacleResult' && /games-off plan/.test(q.q)), 'the same tab asks whether the games-off plan held');
  assert.deepStrictEqual(json(w2, 'S.questions'), json(w, 'S.questions'));
  // the banked day keeps the site in storage
  assert.strictEqual(JSON.parse(w.localStorage.getItem('bestday.v1.days')).last.sig.softObstacle, 'Steam');
  [w, w2].forEach(x => noErrors(x));
});

/* ---------- 10. text hygiene ---------- */
test('10. no em dash, and no fetch(, XMLHttpRequest, alert(, confirm(, prompt(, AudioContext or createMediaElementSource in the page', () => {
  const html = fs.readFileSync(PAGE_FILE, 'utf8');
  const EM = String.fromCharCode(0x2014);              // spelled out so this file has none itself
  assert.ok(!html.includes(EM), 'index.html has an em dash');
  for (const bad of ['fetch(', 'XMLHttpRequest', 'alert(', 'confirm(', 'prompt(', 'AudioContext', 'createMediaElementSource']) assert.ok(!html.includes(bad), 'index.html contains ' + bad);
  for (const f of [__filename, path.join(__dirname, 'e2e', 'core.e2e.js')]) if (fs.existsSync(f)) assert.ok(!fs.readFileSync(f, 'utf8').includes(EM), path.basename(f) + ' has an em dash');
});

run();
