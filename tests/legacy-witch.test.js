/* Legacy checks, part 2: the witch (personality guesses and answer rewards).
   Test names carry the numbers of her rules:
     I1 to I5   the invariants
     R1 to R6   the reward rules
     G1 to G5   the guess rules (checkpoints, budget, dismissal, quiet, persistence)
     W01 to W14 the checklist
   This file replaces the old w1.js, which printed values and asserted nothing.
   Particles are drawn with the browser's animate(), which jsdom lacks, so R6 checks the class-based
   animation and the sparkle layer here; the sparkles themselves are checked in a real browser by
   tests/e2e/shell.e2e.js (test E8). */
const fs = require('fs');
const path = require('path');
const { test, run, assert, load, sleep, until, rng } = require('./lib');

const FAST = { fastTimers: 8 };
const RICH = {
  wake: 'Usually up around 7:30. Slept maybe 6 hours, woke up twice.',
  keystone: 'Finish the slides for the Thursday client presentation.',
  freeHours: 'About 4 hours that are actually mine, after work.',
  obstacles: 'YouTube mostly. I sit down to work and lose an hour before I notice.',
  peakTime: 'Sharp in the morning until about 11. I crash hard around 3pm.',
  avoiding: 'Calling the bank about the loan paperwork. Been two weeks.',
  feeling: 'Like I got ahead for once instead of just keeping up.',
};
const VIDEO_THIEF = Object.assign({}, RICH, { obstacles: 'YouTube and Netflix mostly. I sit down to work and lose an hour before I notice.' });
const ORDER = ['wake', 'keystone', 'freeHours', 'obstacles', 'peakTime', 'avoiding', 'feeling'];
const VAGUE = Object.fromEntries(ORDER.map(k => [k, 'ok']));

const win = opts => load(opts);
const $ = (w, id) => w.document.getElementById(id);
const on = (w, id) => $(w, id).classList.contains('on');
const json = (w, expr) => JSON.parse(w.eval(`JSON.stringify(${expr})`));
const answer = (w, text) => { const i = $(w, 'qIn'); i.value = text; i.dispatchEvent(new w.Event('input')); w.eval('nextQ()'); };
const pending = w => json(w, 'S.witch.pending && { cp: S.witch.pending.cp, axis: S.witch.pending.axis, value: S.witch.pending.value, kind: S.witch.pending.kind, step: S.witch.pending.step }');
const logOf = (w, type) => json(w, 'S.witch.log').filter(e => !type || e.type === type);
const buttons = w => [...$(w, 'oOpts').children].map(b => b.textContent);
const panelOpen = w => !$(w, 'oracle').hidden;
const dismissAll = w => w.eval('if (S.witch.pending) dismissGuess()');

/* answer questions 1 to n of RICH */
function answerTo(w, n) { for (let i = 0; i < n; i++) answer(w, RICH[ORDER[i]]); }
/* a day-1 window at the first question, optionally with seeded randomness */
function start(opts) { const w = win(Object.assign({}, FAST, opts)); w.eval('startQuestions()'); return w; }
const FALLBACK = { trainPlan: '5k at 7am', gameCutoff: 'off at 10:30' };
/* answer every question of the day (answers by key, a plain answer for profile questions), tapping the guesses
   after question 3 and 6 with taps.q3 and taps.q6 (or dismissing them), then wait for the reveal */
async function playDay(w, taps = {}, answers = RICH) {
  const total = w.eval('S.questions.length');
  for (let i = 0; i < total; i++) {
    const key = w.eval('S.questions[S.qi].key');
    answer(w, answers[key] || FALLBACK[key] || 'Not sure, honestly.');
    if (i === 2 || i === 5) {
      const tap = i === 2 ? taps.q3 : taps.q6;
      if (w.eval('!!S.witch.pending')) { if (tap) tap(w); else dismissAll(w); }
    }
  }
  await until(() => on(w, 's-reveal') || on(w, 's-more'), 4000);
  if (on(w, 's-more')) w.eval('S.extraAsked = 1; S.tasks = buildTasks(S.sig, S.answers); reveal()');
  await sleep(30);
}
const tasksOf = w => json(w, 'S.tasks.map(t => ({ time: t.time, title: t.title, tag: t.tag, why: t.why }))');
const BANNED = /\bill\b|sick|anxiety|anxious|depress|insomnia|diagnos|disorder|therapy/i;

/* ---------------- the checklist that points back at the profile checks ---------------- */
test('W01 items 1 to 28 of the profile checks each have a numbered test in legacy-sherlock.test.js', () => {
  const src = fs.readFileSync(path.join(__dirname, 'legacy-sherlock.test.js'), 'utf8');
  for (let i = 1; i <= 28; i++) assert.ok(src.includes(`test('${String(i).padStart(2, '0')} `), 'no test for item ' + i);
});

/* ---------------- invariants ---------------- */
test('I1 the witch never changes the score: a confirmed guess at the reveal leaves S.score and S.baseSig as they were', async () => {
  const w = start();
  await playDay(w);
  await until(() => w.eval('!!S.witch.pending'), 3000);
  const before = [w.eval('JSON.stringify(S.score)'), w.eval('JSON.stringify(S.baseSig)')];
  w.eval("guessAnswer('spot')");
  assert.strictEqual(w.eval('JSON.stringify(S.score)'), before[0]);
  assert.strictEqual(w.eval('JSON.stringify(S.baseSig)'), before[1]);
  assert.strictEqual(w.eval('JSON.stringify(S.score)'), w.eval('JSON.stringify(computeScore(S.baseSig, S.history))'), 'the score is computed from the base signals');
});

test('I2 no taps and nothing stored: sig, score and tasks equal the plain engine, with and without a profile; applyTraits hands back the same object', async () => {
  const w = start();
  await playDay(w);
  assert.strictEqual(w.eval('S.sig === S.baseSig'), true, 'no tapped trait means the very same signals object');
  assert.strictEqual(w.eval('JSON.stringify(S.tasks)'), w.eval(`JSON.stringify(buildTasks(extractSignals(${JSON.stringify(RICH)}, []), ${JSON.stringify(RICH)}))`));
  assert.strictEqual(w.eval('JSON.stringify(S.score)'), w.eval(`JSON.stringify(computeScore(extractSignals(${JSON.stringify(RICH)}, []), []))`));
  assert.strictEqual(w.eval(`(() => { const s = extractSignals({}, []); return applyTraits(s, { seen: 0, t: {} }, {}, null, {}) === s; })()`), true);
  const kept = w.localStorage.getItem('bestday.v1.traits');
  if (kept) assert.deepStrictEqual(JSON.parse(kept).t, {}, 'only the day counter may be stored, never a trait');
  // with a confirmed profile
  const p = start();
  p.eval(`S.profile = buildProfile('tinyforge', ['GitHub', 'Steam', 'Strava'].map(n => siteRec(SITES.find(s => s.name === n), 'tinyforge'))); startQuestions()`);
  await playDay(p);
  const A = p.eval('JSON.stringify(S.answers)');
  assert.strictEqual(p.eval('S.sig === S.baseSig'), true);
  assert.strictEqual(p.eval('JSON.stringify(S.tasks)'), p.eval(`JSON.stringify(buildTasks(applyProfile(extractSignals(${A}, []), S.profile, ${A}), ${A}))`));
});

test('I3 only tapped traits shape the plan: an inferred thief changes nothing until it is confirmed, and "Neither, really" never changes anything', async () => {
  const w = start();
  await playDay(w, {}, VIDEO_THIEF);
  assert.ok(tasksOf(w).some(t => t.tag === 'defense' && /^Put youtube out of reach/.test(t.title)), 'the plain defense task is there');
  assert.ok(!tasksOf(w).some(t => /^Close /.test(t.title)), 'the witch task is not');
  await until(() => w.eval('!!S.witch.pending'), 3000);
  assert.deepStrictEqual(pending(w).axis, 'thief');
  w.eval("guessAnswer('spot')");
  assert.ok(tasksOf(w).some(t => /^Close YouTube before the deep block/.test(t.title)), 'now it is');
  const neutral = { seen: 1, t: { chronotype: { v: null, s: 'neutral', r: null, h: null, n: null, d: 1 } } };
  assert.strictEqual(w.eval(`(() => { const s = extractSignals(${JSON.stringify(RICH)}, []); return applyTraits(s, ${JSON.stringify(neutral)}, ${JSON.stringify(RICH)}, null, {}) === s; })()`), true, '"Neither, really" returns the same object');
});

test('I4 guesses are not questions: the question list, the progress bar and "Question n of 7" do not change while a guess is open', () => {
  const w = start();
  answerTo(w, 3);
  assert.ok(pending(w), 'a guess is open after question 3');
  assert.ok(panelOpen(w));
  assert.strictEqual(w.eval('S.questions.length'), 7);
  assert.strictEqual($(w, 'qNum').textContent, 'Question 4 of 7');
  assert.strictEqual($(w, 'prog').children.length, 7);
  assert.strictEqual(w.eval('S.qi'), 3);
  w.eval("guessAnswer('spot')");
  assert.strictEqual(w.eval('S.questions.length'), 7);
  assert.strictEqual($(w, 'qNum').textContent, 'Question 4 of 7');
});

test('I5 witch copy never echoes raw user text, names only come from the fixed lists, and the stored traits hold no free text', async () => {
  const MARK = 'zqxvmark';
  const w = start();
  const dirty = Object.fromEntries(ORDER.map(k => [k, RICH[k] + ' ' + MARK]));
  dirty.obstacles = 'Valorant and YouTube ' + MARK + ' every night';
  for (let i = 0; i < 7; i++) {
    answer(w, dirty[ORDER[i]]);
    if ((i === 2 || i === 5) && w.eval('!!S.witch.pending')) {
      assert.ok(!$(w, 'oLine').textContent.includes(MARK), 'guess text echoed the answers');
      w.eval("guessAnswer('close')");
      assert.ok(!$(w, 'oLine').textContent.includes(MARK));
      const inp = $(w, 'wIn');
      if (!inp.hidden) { inp.value = MARK + ' 9pm'; w.eval('closeText(document.getElementById("wIn").value)'); } else w.eval('closeSkip()');
    }
  }
  await until(() => on(w, 's-reveal') || on(w, 's-more'), 4000);
  if (on(w, 's-more')) w.eval('S.extraAsked = 1; S.tasks = buildTasks(S.sig, S.answers); reveal()');
  await sleep(30);
  if (w.eval('!!S.witch.pending')) { assert.ok(!$(w, 'oLine').textContent.includes(MARK)); w.eval("guessAnswer('spot')"); }
  // everything the witch says or shows (the plan's own task text legitimately quotes the person's keystone, so it is not part of this)
  const said = [$(w, 'wLine').textContent, $(w, 'oLine').textContent, $(w, 'rLines').textContent, $(w, 'rProph').textContent, $(w, 'rSay').textContent, $(w, 'wExtra').textContent,
    ...json(w, 'S.witch.log').map(e => e.line || '')].join(' | ');
  assert.ok(said.length > 100, 'there was witch copy to look at');
  assert.ok(!said.includes(MARK), 'the witch repeated typed text: ' + said.slice(0, 200));
  const stored = w.localStorage.getItem('bestday.v1.traits') || '';
  assert.ok(!stored.includes(MARK), 'stored traits hold only fixed values');
  const names = json(w, "[...Object.values(THIEF_NAMES), ...SITES.map(s => s.name)]");
  for (const [ax, t] of Object.entries(json(w, 'S.traits.t'))) if (t.n != null) assert.ok(names.includes(t.n), `${ax} name ${t.n} is not from the fixed lists`);
});

/* ---------------- rewards ---------------- */
function replayRules(log, total) {
  // the reward rules, computed independently from the tiers the page reported
  const tiers = [], seenMs = {};
  return log.filter(e => e.type === 'answer' && !e.upgrade).map(e => {
    tiers[e.idx] = e.tier;
    let combo = 0; for (let j = e.idx; j >= 0 && tiers[j] >= 2; j--) combo++;
    let ms = null;
    if (e.idx === total - 1 && !seenMs.done) ms = seenMs.done = 'done';
    else if (e.idx + 1 === total - 1 && !seenMs.last) ms = seenMs.last = 'last';
    else if (e.idx + 1 === Math.ceil(total / 2) && !seenMs.half) ms = seenMs.half = 'half';
    return { idx: e.idx, combo, comboMoment: combo === 3 || combo === 5 || (combo >= 7 && combo % 2 === 1), milestone: ms };
  });
}
test('R1 the tier follows detail, not speed: a long vague answer scores below a short specific one', () => {
  const w = win();
  const t = (k, s) => w.eval(`answerTier(${JSON.stringify(k)}, ${JSON.stringify(s)})`);
  assert.ok(t('freeHours', '4') > t('keystone', 'maybe something like whatever anyway'), 'specific beats long and vague');
  assert.ok(t('keystone', 'Finish the slides for the Thursday client presentation.') >= 2);
  assert.strictEqual(t('keystone', 'idk'), 0);
});
test('R2 combos count consecutive tier 2 or 3 answers and flare at 3, 5 and every odd count from 7', async () => {
  const w = start();
  await playDay(w);
  const log = logOf(w, 'answer');
  const rules = replayRules(logOf(w), 7);
  assert.strictEqual(log.filter(e => !e.upgrade).length, 7);
  log.filter(e => !e.upgrade).forEach((e, i) => { assert.strictEqual(e.combo, rules[i].combo, 'combo at ' + e.idx); assert.strictEqual(e.comboMoment, rules[i].comboMoment, 'moment at ' + e.idx); });
  assert.ok(log.some(e => e.comboMoment), 'this run has at least one combo moment');
  assert.ok(log.every(e => e.tier >= 0 && e.tier <= 3));
});
test('R3 milestones half, last and done each fire once, at the right questions', async () => {
  const w = start();
  await playDay(w);
  const ms = logOf(w, 'answer').filter(e => e.milestone).map(e => [e.idx, e.milestone]);
  assert.deepStrictEqual(ms, [[3, 'half'], [5, 'last'], [6, 'done']]);
  // answering the last question again does not repeat it
  w.eval("go('s-q'); S.qi = 6; renderQ()");
  answer(w, RICH.feeling);
  assert.strictEqual(logOf(w, 'answer').filter(e => e.milestone === 'done').length, 1);
});
test('R4 after Back, re-submitting the same answer emits nothing; only a better answer emits, marked as an upgrade', () => {
  const w = start();
  answer(w, 'tired');
  const n0 = logOf(w, 'answer').length;
  const tier0 = logOf(w, 'answer')[0].tier;
  w.eval('prevQ()');
  answer(w, 'tired');
  assert.strictEqual(logOf(w, 'answer').length, n0, 'same answer, no event');
  w.eval('prevQ()');
  answer(w, RICH.wake);
  const after = logOf(w, 'answer');
  assert.strictEqual(after.length, n0 + 1, 'a better answer emits');
  assert.strictEqual(after[after.length - 1].upgrade, true);
  assert.ok(after[after.length - 1].tier > tier0);
  assert.strictEqual(after[after.length - 1].milestone, null, 'an upgrade never fires a milestone');
});
test('R5 no loss copy, no countdown, no urgency anywhere in the witch lines, and the witch starts no timer', async () => {
  const w = start();
  await playDay(w);
  assert.ok(!w.eval('S.tick'), 'no interval was started');
  const all = json(w, `[POOL, COMBO_LINE, MILESTONE_LINE, TIER_BADGE, SPOT, FLIP, Object.values(GUESS).map(f => f('X')), Object.values(CLOSE).map(c => c.p), CARD, MOMENTUM_NOTE, DRIVER_NOTE]`);
  const text = JSON.stringify(all);
  assert.doesNotMatch(text, /\b(hurry|running out|last chance|miss(ing)? out|expires?|countdown|too late|disappoint\w*|don'?t give up|you'?ll lose|losing)\b/i);
  const shown = [$(w, 'wLine').textContent, ...json(w, 'S.witch.log').map(e => e.line || '')].join(' ');
  assert.doesNotMatch(shown, /\b(hurry|running out|last chance|expires?|countdown|too late)\b/i);
});
test('R6 reduced motion: no pop class, no sparkles; with motion allowed the class-based animation runs (the sparkles themselves need a real browser: see E8 in e2e/shell.e2e.js)', () => {
  const calm = start();
  answerTo(calm, 2);
  assert.strictEqual($(calm, 'fx').children.length, 0);
  assert.ok(!$(calm, 'wFace').classList.contains('pop'));
  assert.ok(!$(calm, 'wBub').classList.contains('in'));
  const lively = start({ animated: true });
  answerTo(lively, 2);
  assert.ok($(lively, 'wFace').classList.contains('pop') || $(lively, 'wBub').classList.contains('in'), 'the animated branch ran');
});

/* ---------------- guess rules ---------------- */
test('G1 a day-1 run of seven questions guesses only at q3, q6 and the reveal: at most 3 a day, at most 2 mid-questions, at most 1 at the reveal', async () => {
  const w = start();
  await playDay(w, { q3: x => x.eval("guessAnswer('spot')"), q6: x => x.eval("guessAnswer('spot')") });
  await until(() => w.eval('!!S.witch.pending'), 3000);
  const cps = logOf(w, 'guess').map(e => e.cp);
  assert.ok(cps.every(c => ['q3', 'q6', 'reveal'].includes(c)), 'unexpected checkpoint in ' + cps);
  assert.strictEqual(new Set(cps).size, cps.length, 'one guess per checkpoint');
  assert.ok(cps.length <= 3);
  assert.ok(cps.filter(c => c !== 'reveal').length <= 2);
  assert.ok(cps.filter(c => c === 'reveal').length <= 1);
  assert.deepStrictEqual(cps, ['q3', 'q6', 'reveal']);
  assert.ok(w.eval('S.witch.used') <= 3 && w.eval('S.witch.mid') <= 2);
});
test('G2 a checkpoint with no candidate uses no budget (short, vague answers give no guess at all)', async () => {
  const w = start();
  for (let i = 0; i < 7; i++) answer(w, VAGUE[ORDER[i]]);
  await until(() => on(w, 's-reveal') || on(w, 's-more'), 4000);
  assert.strictEqual(logOf(w, 'guess').length, 0);
  assert.strictEqual(w.eval('S.witch.used'), 0);
  assert.strictEqual(w.eval('S.witch.pending'), null);
  assert.ok(!panelOpen(w));
});
test('G3 Back, Next and leaving the screen dismiss an open guess, and Back does not overwrite an answer', () => {
  const back = start();
  answerTo(back, 3);
  assert.ok(pending(back));
  $(back, 'qIn').value = 'a half typed draft';
  back.eval('prevQ()');
  assert.strictEqual(back.eval('S.witch.pending'), null);
  assert.ok(!panelOpen(back));
  assert.strictEqual(back.eval('S.qi'), 2);
  assert.strictEqual(back.eval('S.answers.obstacles'), undefined, 'the draft was not saved over the next answer');
  assert.strictEqual(back.eval('S.answers.freeHours'), RICH.freeHours);

  const next = start();
  answerTo(next, 3);
  assert.ok(pending(next));
  answer(next, RICH.obstacles);
  assert.strictEqual(next.eval('S.witch.pending'), null);
  assert.strictEqual(next.eval('S.qi'), 4);

  const leave = start();
  answerTo(leave, 3);
  assert.ok(pending(leave));
  leave.eval("go('s-welcome')");
  assert.strictEqual(leave.eval('S.witch.pending'), null);
  assert.ok(!panelOpen(leave));
});
test('G4 "Quiet, witch" stops guesses and lines for the day, and "Wake the witch" brings them back', () => {
  const w = start();
  assert.strictEqual($(w, 'wToggle').textContent, 'Quiet, witch');
  w.eval('quietWitch()');
  assert.strictEqual(w.eval('S.witch.on'), false);
  assert.strictEqual($(w, 'wToggle').textContent, 'Wake the witch');
  const line = $(w, 'wLine').textContent;
  answerTo(w, 3);
  assert.strictEqual(w.eval('S.witch.pending'), null, 'no guess while quiet');
  assert.strictEqual($(w, 'wLine').textContent, line, 'no new lines while quiet');
  assert.ok(logOf(w, 'answer').every(e => e.line === null), 'no answer carried a line while quiet');
  w.eval('wakeWitch()');
  assert.strictEqual(w.eval('S.witch.on'), true);
  assert.strictEqual($(w, 'wToggle').textContent, 'Quiet, witch');
  answer(w, RICH.obstacles);
  const last = logOf(w, 'answer').pop();
  assert.ok(typeof last.line === 'string' && last.line.length > 0, 'lines are back');
});
test('G5 traits persist as {v, seen, t}, energy is never stored, Reset clears them, Remove profile keeps them', async () => {
  const w = start();
  answerTo(w, 3);
  assert.deepStrictEqual(pending(w).axis, 'energy');
  w.eval("guessAnswer('spot')");
  assert.strictEqual(w.eval('S.witch.today.energy.s'), 'confirmed');
  assert.strictEqual(w.localStorage.getItem('bestday.v1.traits'), null, 'energy alone writes nothing');
  for (let i = 3; i < 6; i++) answer(w, RICH[ORDER[i]]);
  assert.deepStrictEqual(pending(w).axis, 'chronotype');
  w.eval("guessAnswer('not'); pickPole('owl')");
  const stored = JSON.parse(w.localStorage.getItem('bestday.v1.traits'));
  assert.strictEqual(stored.v, 1);
  assert.deepStrictEqual(Object.keys(stored.t), ['chronotype']);
  assert.deepStrictEqual(Object.keys(stored.t.chronotype).sort(), ['d', 'h', 'n', 'r', 's', 'v']);
  assert.ok(!('energy' in stored.t));
  w.eval("removeProfile()");
  assert.ok(w.localStorage.getItem('bestday.v1.traits'), 'removing the profile leaves the witch alone');
  w.eval('reset()');
  assert.strictEqual(w.localStorage.getItem('bestday.v1.traits'), null);
  assert.deepStrictEqual(json(w, 'S.traits'), { seen: 0, t: {} });
});

/* ---------------- checklist ---------------- */
test('W02 property: computeScore(applyTraits(...)) equals computeScore(sig) for 300 random answer sets x random trait sets, with no stray keys (seed 20261127)', () => {
  const r = rng(20261127);
  const pick = a => a[Math.floor(r() * a.length)];
  const cases = [];
  for (let i = 0; i < 300; i++) {
    const A = {
      wake: pick(['7am slept 5h', 'idk', 'up at 10, rested', 'Up at 6, slept 8 hours', 'not sure', 'up at 9, slept badly']),
      keystone: pick(['finish the report', 'start the essay', 'meh', 'Write chapter 3 of my thesis', 'ship the build']),
      freeHours: pick(['3', 'none', '6 hours', 'about 2', '']),
      obstacles: pick(['tiktok', 'my kids', 'nothing', 'overthinking', 'YouTube and Netflix', 'gaming at night', 'my phone']),
      peakTime: pick(['morning', 'night', '', 'afternoon, crash at 3', 'late evening']),
      avoiding: pick(['gym', "haven't started taxes", 'email', 'calling the bank']),
      feeling: pick(['calm', 'proud', 'ahead', 'relieved', 'tired']),
    };
    const T = { seen: 1 + Math.floor(r() * 4), t: {} };
    for (const ax of ['thief', 'chronotype', 'momentum', 'structure', 'driver']) {
      if (r() < 0.6) {
        const poles = { thief: ['feeds', 'games', 'video', 'phone', 'people', 'head'], chronotype: ['lark', 'owl'], momentum: ['starter', 'finisher'], structure: ['planner', 'improviser'], driver: ['relief', 'pride', 'calm', 'progress'] }[ax];
        const s = pick(['confirmed', 'corrected', 'close', 'neutral']);
        T.t[ax] = { v: s === 'neutral' ? null : pick(poles), s, r: null, h: r() < 0.2 ? 21 : null, n: ax === 'thief' ? pick([null, 'YouTube', 'Steam']) : null, d: 0 };
        if (T.t[ax].h != null) T.t[ax].r = 'hour';
      }
    }
    const today = r() < 0.7 ? { energy: { v: pick(['low', 'full']), s: pick(['confirmed', 'corrected', 'close', 'neutral']), r: pick([null, 'morning', 'afternoon', 'push', 'steady']) } } : {};
    cases.push({ A, T, today });
  }
  const w = win();
  const out = w.eval(`(() => {
    const allowedNew = ['softStart', 'witchThief', 'thiefName', 'traitNotes'], allowedChanged = ['peakHour', 'wantsStructure'];
    const bad = []; let changed = 0, same = 0;
    JSON.parse(${JSON.stringify(JSON.stringify(cases))}).forEach((c, i) => {
      const sig = extractSignals(c.A, []);
      const before = JSON.stringify(sig);
      const s2 = applyTraits(sig, c.T, c.A, null, c.today);
      if (JSON.stringify(sig) !== before) bad.push(i + ': input signals were modified');
      if (JSON.stringify(computeScore(sig, [])) !== JSON.stringify(computeScore(s2, []))) bad.push(i + ': score moved');
      if (s2 === sig) { same++; return; }
      changed++;
      const keys = Object.keys(s2);
      const extra = keys.filter(k => !(k in sig));
      if (!extra.every(k => allowedNew.includes(k))) bad.push(i + ': stray keys ' + extra);
      const diff = keys.filter(k => k in sig && JSON.stringify(sig[k]) !== JSON.stringify(s2[k]));
      if (!diff.every(k => allowedChanged.includes(k))) bad.push(i + ': changed ' + diff);
    });
    return JSON.stringify({ bad, changed, same });
  })()`);
  const res = JSON.parse(out);
  assert.deepStrictEqual(res.bad, []);
  assert.ok(res.changed > 100, 'the random traits really exercised applyTraits (' + res.changed + ' changed)');
  assert.ok(res.same > 5, 'and some had nothing active (' + res.same + ' unchanged)');
});

test('W03 no taps: the tasks equal the plain engine for the same answers, with and without a Sherlock profile', async () => {
  for (const withProfile of [false, true]) {
    const w = start();
    if (withProfile) w.eval(`S.profile = buildProfile('tinyforge', ['GitHub', 'Steam', 'Strava'].map(n => siteRec(SITES.find(s => s.name === n), 'tinyforge'))); startQuestions()`);
    const keys = json(w, 'S.questions.map(q => q.key)');
    const A = Object.fromEntries(keys.map(k => [k, RICH[k] || { trainPlan: '5k at 7am', gameCutoff: 'off at 10:30' }[k] || 'Not sure, honestly.']));
    w.eval(`S.answers = ${JSON.stringify(A)}; S.qi = S.questions.length - 1; analyze()`);
    await until(() => on(w, 's-reveal') || on(w, 's-more'), 4000);
    if (on(w, 's-more')) w.eval('S.extraAsked = 1; S.tasks = buildTasks(S.sig, S.answers); reveal()');
    assert.strictEqual(w.eval('S.sig === S.baseSig'), true);
    const plain = w.eval(`JSON.stringify(buildTasks(applyProfile(extractSignals(${JSON.stringify(A)}, []), S.profile, ${JSON.stringify(A)}), ${JSON.stringify(A)}))`);
    assert.strictEqual(w.eval('JSON.stringify(S.tasks)'), plain, 'withProfile=' + withProfile);
  }
});

test('W04 on day 1 with 7 questions guesses come only at q3, q6 and the reveal (and a returning person gets "open")', async () => {
  const w = start();
  assert.strictEqual(logOf(w, 'guess').length, 0, 'nothing before question 1 for a new person');
  assert.strictEqual($(w, 'wLine').textContent, "Answer honestly. I'll make a few guesses about you along the way.", 'the opening line for a new person');
  answerTo(w, 2);
  assert.strictEqual(logOf(w, 'guess').length, 0, 'nothing before question 3');
  answer(w, RICH.freeHours);
  assert.deepStrictEqual(logOf(w, 'guess').map(e => e.cp), ['q3']);
  dismissAll(w);
  answer(w, RICH.obstacles); answer(w, RICH.peakTime);
  assert.deepStrictEqual(logOf(w, 'guess').map(e => e.cp), ['q3'], 'nothing at questions 4 and 5');
  answer(w, RICH.avoiding);
  assert.deepStrictEqual(logOf(w, 'guess').map(e => e.cp), ['q3', 'q6']);
  dismissAll(w);
  const r = win({ ...FAST, store: { 'bestday.v1.traits': JSON.stringify({ v: 1, seen: 1, t: { chronotype: { v: 'owl', s: 'confirmed', r: null, h: null, n: null, d: 1 } } }) } });
  r.eval('startQuestions()');
  assert.deepStrictEqual(logOf(r, 'guess').map(e => e.cp), ['open']);
});

test('W05 the taps: Spot on, Close (options, skip, typed hour), Not me on a pair, Not me on thief or driver', () => {
  // Spot on: confirmed, with the SPOT line
  const a = start();
  answerTo(a, 3);
  assert.deepStrictEqual(buttons(a), ['Spot on', 'Close', 'Not me', 'Not now']);
  a.eval("guessAnswer('spot')");
  assert.strictEqual(a.eval('S.witch.today.energy.s'), 'confirmed');
  assert.strictEqual($(a, 'wLine').textContent, a.eval('SPOT.low'));
  assert.ok(!panelOpen(a));
  // Close: two options and Skip; an option confirms with a refinement
  const b = start();
  answerTo(b, 3);
  b.eval("guessAnswer('close')");
  assert.strictEqual($(b, 'oLine').textContent, 'Low, but when does it bite?');
  assert.deepStrictEqual(buttons(b), ['Mornings are slow', 'I fade after lunch', 'Skip']);
  $(b, 'oOpts').children[1].click();
  assert.deepStrictEqual(json(b, 'S.witch.today.energy'), { v: 'low', s: 'confirmed', r: 'afternoon', h: null, n: null, d: 0 });
  assert.strictEqual($(b, 'wLine').textContent, 'There it is. The cards bend to fit.');
  // Close then Skip: kept as "close"
  const c = start();
  answerTo(c, 3);
  c.eval("guessAnswer('close'); closeSkip()");
  assert.strictEqual(c.eval('S.witch.today.energy.s'), 'close');
  assert.strictEqual($(c, 'wLine').textContent, 'Close enough for a witch.');
  // Close with a typed hour: owl and "9pm" give hour 21; with peakTime unanswered the peak is clamped to 20
  const d = start();
  d.eval(`S.witch.pending = { cp: 'q3', axis: 'chronotype', value: 'owl', kind: 'read', step: 'guess', scores: {} }; guessAnswer('close'); closeText('9pm')`);
  assert.deepStrictEqual(json(d, 'S.traits.t.chronotype'), { v: 'owl', s: 'confirmed', r: 'hour', h: 21, n: null, d: 0 });
  const peak = d.eval(`applyTraits(extractSignals({ wake: 'up at 8', keystone: 'finish the report', freeHours: '4' }, []), S.traits, { wake: 'up at 8' }, null, {}).peakHour`);
  assert.strictEqual(peak, 20);
  // Not me on a pair: the opposite pole, "corrected", the upside-down line, and "Neither, really"
  const e = start();
  e.eval(`S.witch.pending = { cp: 'q6', axis: 'chronotype', value: 'lark', kind: 'read', step: 'guess', scores: {} }; guessAnswer('not')`);
  assert.strictEqual($(e, 'oLine').textContent, 'The cards were upside down. Which is it, then?');
  assert.deepStrictEqual(buttons(e), ['A night owl', 'Neither, really']);
  e.eval("pickPole('owl')");
  assert.strictEqual(e.eval('S.traits.t.chronotype.s'), 'corrected');
  assert.strictEqual(e.eval('S.traits.t.chronotype.v'), 'owl');
  assert.match($(e, 'wLine').textContent, /^The cards were upside down\. Turned the right way: you're a night owl/);
  const f = start();
  f.eval(`S.witch.pending = { cp: 'q6', axis: 'chronotype', value: 'lark', kind: 'read', step: 'guess', scores: {} }; guessAnswer('not'); pickPole(null)`);
  assert.deepStrictEqual(json(f, 'S.traits.t.chronotype'), { v: null, s: 'neutral', r: null, h: null, n: null, d: 0 });
  // Not me on thief or driver: three picks and "None of these"
  for (const [axis, value] of [['thief', 'video'], ['driver', 'pride']]) {
    const g = start();
    g.eval(`S.witch.pending = { cp: 'q6', axis: '${axis}', value: '${value}', kind: 'read', step: 'guess', scores: {} }; guessAnswer('not')`);
    const b3 = buttons(g);
    assert.strictEqual(b3.length, 4, axis + ': three picks and one more');
    assert.strictEqual(b3[3], 'None of these');
    assert.strictEqual($(g, 'oLine').textContent, 'The cards were upside down. Which one is it, then?');
  }
});

test('W06 a confirmed thief replaces the plain defense task with the witch task, exactly once, and softObstacle stays', async () => {
  const w = start();
  await playDay(w, {}, VIDEO_THIEF);
  const soft = w.eval('S.sig.softObstacle');
  assert.strictEqual(soft, 'youtube');
  assert.strictEqual(tasksOf(w).filter(t => t.tag === 'defense').length, 1);
  await until(() => w.eval('!!S.witch.pending'), 3000);
  assert.deepStrictEqual([pending(w).axis, pending(w).value], ['thief', 'video']);
  w.eval("guessAnswer('spot')");
  const defense = tasksOf(w).filter(t => t.tag === 'defense');
  assert.strictEqual(defense.length, 1, 'exactly one defense task');
  assert.strictEqual(defense[0].title, 'Close YouTube before the deep block');
  assert.strictEqual(w.eval('S.sig.softObstacle'), soft, 'softObstacle unchanged');
  assert.strictEqual(w.eval('S.sig.thiefName'), 'YouTube');
});

test('W07 an owl with no explicit peak time gets the keystone at 7:00 PM; explicit peak-time words win', () => {
  const w = win();
  const T = { seen: 1, t: { chronotype: { v: 'owl', s: 'confirmed', r: null, h: null, n: null, d: 1 } } };
  const A = { wake: 'up at 7, slept 7h', keystone: 'Finish the report draft', freeHours: '4', obstacles: 'nothing', avoiding: 'email', feeling: 'calm' };
  const keystone = a => json(w, `(() => { const s = applyTraits(extractSignals(${JSON.stringify(a)}, []), ${JSON.stringify(T)}, ${JSON.stringify(a)}, null, {}); return buildTasks(s, ${JSON.stringify(a)}).find(t => t.tag === 'keystone').time; })()`);
  assert.match(keystone(A), /^7:00 PM/);
  assert.match(keystone(Object.assign({}, A, { peakTime: 'Sharp in the morning, dead by 3.' })), /^(8|9):00 AM/, 'the words the person typed win');
  assert.match(keystone(Object.assign({}, A, { peakTime: 'after dinner' })), /^8:00 PM/, 'so do evening words');
});

test('W08 the reading card shows at most three lines, its prophecy band matches the score, and it is hidden when the witch is quiet and nothing is active', async () => {
  const w = start();
  await playDay(w, { q3: x => x.eval("guessAnswer('spot')"), q6: x => x.eval("guessAnswer('spot')") });
  await until(() => w.eval('!!S.witch.pending'), 3000);
  w.eval("guessAnswer('spot')");
  assert.strictEqual($(w, 'reading').hidden, false);
  const lines = $(w, 'rLines').children.length;
  assert.ok(lines >= 1 && lines <= 3, 'lines: ' + lines);
  const sc = json(w, 'S.score');
  const proph = $(w, 'rProph').textContent;
  assert.ok(proph.startsWith(`The cards say ${sc.low}–${sc.high}%.`), proph);
  assert.ok(proph.includes(sc.low >= 60 ? 'The day is on your side' : sc.low >= 40 ? 'Steady, not flashy' : 'A small day, on purpose'), 'band for ' + sc.low);
  const q = start();
  q.eval('quietWitch()');
  await playDay(q);
  assert.strictEqual($(q, 'reading').hidden, true, 'quiet and nothing active: no card');
});

test('W09 day 2 opens "Day 2. I remember you: ..." with a remind guess, and a reload with stored traits opens "Welcome back..."', async () => {
  const w = start();
  await playDay(w, { q3: x => x.eval("guessAnswer('spot')"), q6: x => x.eval("guessAnswer('not'); pickPole('owl')") });
  await until(() => w.eval('!!S.witch.pending'), 3000);
  w.eval("guessAnswer('spot')");
  const stored = w.localStorage.getItem('bestday.v1.traits');
  assert.ok(stored);
  w.eval("go('s-preview'); go('s-when'); beginDay(false); S.tasks.forEach(t => S.checked.add(t.id)); finishDay(); nextDay()");
  assert.match($(w, 'wLine').textContent, /^Day 2\. I remember you: haunted by YouTube and a night owl\.$/);
  assert.strictEqual(pending(w).kind, 'remind');
  assert.match($(w, 'oLine').textContent, /^Day 2\. I remember you: .* Still true\?$/);
  assert.deepStrictEqual(buttons(w), ['Still true', 'Partly', 'Not any more', 'Not now']);
  const r = win({ ...FAST, store: { 'bestday.v1.traits': stored } });
  r.eval('startQuestions()');
  assert.match($(r, 'wLine').textContent, /^Welcome back\. I remember you: /);
  assert.strictEqual(pending(r).cp, 'open');
});

test('W10 answerTier: freeHours "4" gives 2, "idk" 0, "Not sure, honestly." 0, a calm feeling 1, detailed answers 3 and 2', () => {
  const w = win();
  const t = (k, s) => w.eval(`answerTier(${JSON.stringify(k)}, ${JSON.stringify(s)})`);
  assert.strictEqual(t('freeHours', '4'), 2);
  assert.strictEqual(t('keystone', 'idk'), 0);
  assert.strictEqual(t('keystone', 'Not sure, honestly.'), 0);
  assert.strictEqual(t('feeling', 'calm'), 1);
  assert.strictEqual(t('keystone', 'Finish the slides for the Thursday client presentation.'), 3);
  assert.strictEqual(t('wake', 'Usually up around 7:30. Slept maybe 6 hours, woke up twice.'), 2);
  assert.strictEqual(t('wake', ''), 0);
});

test('W11 combos, milestones and upgrades follow the rules, and the line rotation is deterministic (the same seven answers give the same lines under two random seeds)', async () => {
  const lines = async seed => { const w = start({ seed }); await playDay(w); return json(w, 'S.witch.log').filter(e => e.type === 'answer').map(e => e.line); };
  const a = await lines(1), b = await lines(99999);
  assert.deepStrictEqual(a, b);
  assert.ok(a.every(l => typeof l === 'string' && l.length > 0), 'every answer got a line');
  assert.strictEqual(new Set(a).size, a.length, 'no line repeated within a day');
});

test('W12 localStorage throwing: a full day with guesses runs with no errors; a corrupt traits key is deleted; one bad entry is dropped and the others kept', async () => {
  const t = start({ throwStorage: true });
  await playDay(t, { q3: x => x.eval("guessAnswer('spot')"), q6: x => x.eval("guessAnswer('spot')") });
  await until(() => t.eval('!!S.witch.pending'), 3000);
  t.eval("guessAnswer('spot')");
  assert.ok(on(t, 's-reveal'));
  assert.deepStrictEqual(t.__errors, []);
  const c = win({ store: { 'bestday.v1.traits': '{not json' } });
  assert.deepStrictEqual(json(c, 'S.traits'), { seen: 0, t: {} });
  assert.strictEqual(c.localStorage.getItem('bestday.v1.traits'), null, 'the corrupt key was deleted');
  const good = { v: 'owl', s: 'confirmed', r: null, h: null, n: null, d: 1 };
  const mixed = win({ store: { 'bestday.v1.traits': JSON.stringify({ v: 1, seen: 2, t: { chronotype: good, thief: { v: 'bogus', s: 'confirmed', r: null, h: null, n: null, d: 1 }, driver: { v: 'pride', s: 'maybe', r: null, h: null, n: null, d: 1 }, nonsense: good } }) } });
  assert.deepStrictEqual(Object.keys(json(mixed, 'S.traits.t')), ['chronotype'], 'only the valid entry survives');
  assert.strictEqual(mixed.eval('S.traits.seen'), 2);
});

test('W13 markup typed into the answers never becomes markup in the witch DOM', async () => {
  const w = start();
  // specific enough that the plan quotes it back, so the text really travels to the screen
  const evil = '<img src=x onerror=alert(1)> then finish the draft by 5pm and send it to the client <b>bold</b> YouTube';
  for (let i = 0; i < 7; i++) {
    answer(w, ['keystone', 'obstacles', 'avoiding'].includes(ORDER[i]) ? evil : RICH[ORDER[i]]);
    if ((i === 2 || i === 5) && w.eval('!!S.witch.pending')) w.eval("guessAnswer('spot')");
  }
  await until(() => on(w, 's-reveal') || on(w, 's-more'), 4000);
  if (on(w, 's-more')) w.eval('S.extraAsked = 1; S.tasks = buildTasks(S.sig, S.answers); reveal()');
  await sleep(40);
  if (w.eval('!!S.witch.pending')) w.eval("guessAnswer('spot')");
  w.eval("go('s-preview')");
  assert.ok($(w, 'prevTasks').textContent.includes('<img src=x onerror=alert(1)>'), 'the typed markup reached the plan as plain text');
  for (const id of ['wBub', 'oracle', 'reading', 'wExtra', 'rSay', 'prevTasks']) {
    assert.strictEqual($(w, id).querySelectorAll('[onerror], img[src="x"], script, b').length, 0, id + ' got injected elements');
  }
  assert.deepStrictEqual(w.__errors, []);
});

test('W14 no banned words in any witch copy (sick, ill, anxiety, anxious, depress, insomnia, diagnos, disorder, therapy)', () => {
  const w = win();
  const copy = JSON.stringify(json(w, `[POOL, COMBO_LINE, MILESTONE_LINE, TIER_BADGE, SPOT, FLIP, LABEL, PICK_LABEL, SHORT, THIEF_GENERIC, CARD, MOMENTUM_NOTE, DRIVER_NOTE, CLOSE,
    Object.values(GUESS).map(f => f('Name')), Object.values(GUESS).map(f => f(null)),
    TRAIT_AXES.thief.poles.map(p => thiefTask({ witchThief: p, thiefName: 'Name' }, 10)),
    ['owl', 'lark', 'planner', 'improviser', 'starter', 'finisher', 'low', 'full', 'phone', 'feeds', 'games', 'video', 'people', 'head', 'relief', 'pride', 'calm', 'progress'].map(v => [SPOT[v], cardLine('x', { v, r: null, h: null, n: null })])]`));
  assert.ok(copy.length > 3000, 'the sweep covered a lot of copy (' + copy.length + ' characters)');
  const m = copy.match(BANNED);
  assert.strictEqual(m, null, 'banned word: ' + (m && m[0]));
});

run();
