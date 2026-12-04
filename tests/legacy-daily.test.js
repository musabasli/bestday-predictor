/* Legacy checks, part 3: the daily return loop (tarot deck, Moon Shield, streak pill, sponsored slots, footer).
   Eight days are played through the real screens (analyze, preview, lock, active day, finish, next day); day 8 leaves
   the first task unchecked so the shield earned on day 7 gets used.
   This file replaces the old v5t.js, which printed what it saw and asserted nothing.
   The tarot card drawn on a normal day is random, so the checks are on counts, on the two special cards and on the
   stored deck, never on a particular card name. */
const { test, run, assert, load, until } = require('./lib');

const FAST = { fastTimers: 8 };
const ANSWERS = { wake: 'up at 7, slept 7h', keystone: 'Finish the report draft', freeHours: '4', obstacles: 'youtube', peakTime: 'morning', avoiding: 'email', feeling: 'calm' };

const $ = (w, id) => w.document.getElementById(id);
const on = (w, id) => $(w, id).classList.contains('on');
const json = (w, expr) => JSON.parse(w.eval(`JSON.stringify(${expr})`));

/* play one whole day on the page: answers, forecast, plan, lock, run, finish. leaveOpen = how many tasks to leave unchecked */
async function playDay(w, leaveOpen = 0) {
  w.eval(`S.answers = ${JSON.stringify(ANSWERS)}; S.qi = S.questions.length - 1; analyze()`);
  await until(() => on(w, 's-reveal') || on(w, 's-more'), 4000);
  if (on(w, 's-more')) w.eval('S.extraAsked = 1; S.tasks = buildTasks(S.sig, S.answers); reveal()');
  w.eval(`go('s-preview'); go('s-when'); beginDay(false); S.tasks.forEach((t, i) => { if (i >= ${leaveOpen}) S.checked.add(t.id); }); finishDay()`);
  assert.ok(on(w, 's-done'), 'the done screen is showing');
}
function snapshot(w) {
  return {
    heading: $(w, 'doneH').textContent, card: $(w, 'tName').textContent, deck: $(w, 'deckN').textContent,
    shields: w.eval('S.shields'), pill: $(w, 'streakN').textContent + $(w, 'shieldN').textContent,
    streak: w.eval('streakOf(S.history)'),
  };
}
function fresh() {
  const w = load(FAST);
  w.eval("document.getElementById('tc').checked = true; startQuestions()");
  return w;
}
const nextDay = w => { w.eval('nextDay()'); w.eval('if (S.witch.pending) dismissGuess()'); };

let eight = null;           // the played-through window and what each day showed, shared by the tests below
async function playEight() {
  if (eight) return eight;
  const w = fresh(), days = [];
  for (let d = 1; d <= 8; d++) {
    await playDay(w, d === 8 ? 1 : 0);
    days.push(snapshot(w));
    if (d === 1) days[0].ads = { done: $(w, 'ad-done').textContent.trim(), preview: $(w, 'ad-preview').textContent.trim() };
    nextDay(w);
  }
  eight = { w, days };
  return eight;
}

test('D1 the done heading follows the tiers: First Light, First Light, Momentum x4, Week One, then the shield on day 8', async () => {
  const { days } = await playEight();
  assert.deepStrictEqual(days.map(d => d.heading), [
    'First Light, day 1', 'First Light, day 2', 'Momentum, day 3', 'Momentum, day 4', 'Momentum, day 5', 'Momentum, day 6', 'Week One, day 7', 'Moon Shield used.',
  ]);
});

test('D2 the streak pill counts days, shows the shield earned on day 7, and keeps the streak on day 8 when the shield is spent', async () => {
  const { days } = await playEight();
  assert.deepStrictEqual(days.map(d => d.pill), ['1 day', '2 days', '3 days', '4 days', '5 days', '6 days', '7 days· 1 shield', '7 days']);
  assert.deepStrictEqual(days.map(d => d.shields), [0, 0, 0, 0, 0, 0, 1, 0]);
  assert.deepStrictEqual(days.map(d => d.streak), [1, 2, 3, 4, 5, 6, 7, 7]);
});

test('D3 every day adds one new card to the deck; day 7 gives the rare Full Moon Streak, day 8 the Comeback; the stored deck matches', async () => {
  const { w, days } = await playEight();
  assert.deepStrictEqual(days.map(d => d.deck), [1, 2, 3, 4, 5, 6, 7, 8].map(n => `New card. Your deck: ${n} of 12`));
  assert.strictEqual(days[6].card, 'The Full Moon Streak');
  assert.strictEqual(days[7].card, 'The Comeback');
  const stored = JSON.parse(w.localStorage.getItem('bestday.v1.deck'));
  assert.strictEqual(stored.v, 1);
  assert.strictEqual(stored.have.length, 8);
  assert.strictEqual(new Set(stored.have).size, 8, 'no card twice');
  assert.strictEqual(stored.have[6], 'fullmoon');
  assert.strictEqual(stored.have[7], 'comeback');
  assert.ok(stored.have.slice(0, 6).every(id => !['fullmoon', 'comeback'].includes(id)), 'ordinary days draw ordinary cards');
});

test('D4 the sponsored slots are labelled, are plain links to the maker\'s games that open a new tab, and never appear in the questions or the witch panel', async () => {
  const { w, days } = await playEight();
  assert.match(days[0].ads.done, /^SponsoredThe Last Boar/);
  assert.match(days[0].ads.preview, /^SponsoredEgg Crush/);
  for (const id of ['ad-done', 'ad-preview']) {
    const a = $(w, id).querySelector('a.ad');
    assert.ok(a, id + ' holds a link');
    assert.match(a.getAttribute('href'), /^https:\/\/muntvanes\.itch\.io/);
    assert.strictEqual(a.getAttribute('target'), '_blank');
    assert.match(a.getAttribute('rel'), /noopener/);
    assert.strictEqual($(w, id).querySelector('.lbl').textContent, 'Sponsored');
  }
  assert.strictEqual($(w, 's-q').querySelectorAll('.adslot, .ad').length, 0, 'no ad inside the questions');
  assert.strictEqual($(w, 'oracle').querySelectorAll('.adslot, .ad').length, 0, 'no ad inside the witch panel');
  assert.strictEqual($(w, 's-reveal').querySelectorAll('.adslot, .ad').length, 0, 'no ad on the forecast');
});

test('D5 a missed day with no shield resets the streak, the pill says "reset", and the tomorrow card is not lost copy', async () => {
  const { w } = await playEight();
  await playDay(w, 1);
  assert.strictEqual($(w, 'doneH').textContent, 'Streak reset.');
  assert.strictEqual($(w, 'streakN').textContent, 'reset');
  assert.strictEqual(w.eval('streakOf(S.history)'), 0);
  assert.doesNotMatch($(w, 'doneNote').textContent, /\b(you failed|shame|disappoint\w*|lost everything)\b/i);
});

test('D6 the footer carries the slogan and the copyright holder', async () => {
  const w = fresh();
  const foot = w.document.querySelector('.foot').textContent;
  assert.match(foot, /Hocus pocus, find your focus\./);
  assert.match(foot, /©\s*2026 Musa Başlı/);
});

test('D7 eight played days raise no page errors and nothing jsdom could not run', async () => {
  const { w } = await playEight();
  assert.deepStrictEqual(w.__errors, []);
  assert.deepStrictEqual(w.__jsdomErrors, []);
});

test('D8 Reset to day 1 clears the deck, the shields, the streak pill and the stored deck key', async () => {
  const { w } = await playEight();
  assert.ok(w.localStorage.getItem('bestday.v1.deck'));
  w.eval('reset()');
  assert.strictEqual(w.localStorage.getItem('bestday.v1.deck'), null);
  assert.strictEqual(w.eval('S.shields'), 0);
  assert.deepStrictEqual(json(w, 'S.deck'), { have: [] });
  assert.ok(!$(w, 'streak').classList.contains('on'));
  assert.ok(on(w, 's-welcome'));
});

run();
