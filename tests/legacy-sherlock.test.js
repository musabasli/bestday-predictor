/* Legacy checks, part 1: the optional profile step ("Sherlock").
   28 acceptance items, one numbered test per item.
   This file replaces the old t1.js, which printed values and asserted nothing.

   Every test that uses the username scan sets SHERLOCK.mode = 'simulated' first, because the public
   default of the finished page is 'pick'. Run against any build of the page with BESTDAY_HTML=<path>.

   Item 1 once also banned "<a href" and "<img". That was a rule of the old sandboxed host and
   is dropped on purpose (the page now links to its legal pages and shows the witch's pictures). */
const { test, run, assert, load, sleep, until, readPage } = require('./lib');

const HANDLE = 'tinyforge';   // the demo handle: finds GitHub, Steam, Strava and more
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
const PROFILE_ANSWERS = {
  wake: 'Up at 7:30, slept 6 hours.', keystone: 'Ship the save system PR for my game.', freeHours: 'About 4 hours.',
  obstacles: 'yeah, Valorant every night', peakTime: 'Sharp in the morning until 11.', avoiding: 'Calling the bank about loan paperwork.',
  trainPlan: '5k at 7am', gameCutoff: 'off at 10:30', feeling: 'Like I got ahead for once.',
};

const win = (opts) => {
  const w = load(opts);
  w.eval("if (typeof SHERLOCK !== 'undefined') SHERLOCK.mode = 'simulated'");
  return w;
};
const $ = (w, id) => w.document.getElementById(id);
const on = (w, id) => $(w, id).classList.contains('on');
const json = (w, expr) => JSON.parse(w.eval(`JSON.stringify(${expr})`));
const keys = w => json(w, 'S.questions.map(q => q.key)');
const typeHandle = (w, h) => { const i = $(w, 'hIn'); i.value = h; i.dispatchEvent(new w.Event('input')); };

async function reachConfirm(w, handle = HANDLE) {
  w.eval('go("s-handle")');
  typeHandle(w, '@' + handle);
  w.eval('startScan()');
  w.eval('skipScan()');
  await until(() => on(w, 's-confirm'), 4000);
}
function tick(w, names) {
  const res = json(w, 'S.scan.results');
  [...$(w, 'cList').querySelectorAll('input')].forEach(i => { i.checked = names.includes(res[+i.value].site); });
  $(w, 'cList').dispatchEvent(new w.Event('change', { bubbles: true }));
}
async function confirmed(names = ['GitHub', 'Steam', 'Strava'], opts = FAST) {
  const w = win(opts);
  await reachConfirm(w);
  tick(w, names);
  w.eval('confirmAccounts()');
  return w;
}
async function analyzeAnswers(w, answers) {
  w.eval(`S.answers = ${JSON.stringify(answers)}; S.qi = S.questions.length - 1; analyze()`);
  await until(() => on(w, 's-reveal') || on(w, 's-more'), 4000);
  if (on(w, 's-more')) w.eval('S.extraAsked = 1; S.tasks = buildTasks(S.sig, S.answers); reveal()');
}
const tasksOf = w => json(w, 'S.tasks.map(t => ({ time: t.time, title: t.title, tag: t.tag, weight: t.weight }))');
const plan = (w, answers) => json(w, `(() => { const A = ${JSON.stringify(answers)}; const sig = applyProfile(extractSignals(A, []), S.profile, A); return buildTasks(sig, A).map(t => ({ time: t.time, title: t.title, tag: t.tag })); })()`);
const same = (a, b, msg) => assert.deepStrictEqual(a, b, msg);

/* a handle for which the simulator finds nothing, found by searching (item 14) */
function findZeroHandle(w) {
  for (let i = 0; i < 20000; i++) {
    const h = 'zz_' + i.toString(36) + '_q_x_y_z_0_1_2';
    if (w.eval(`normHandle(${JSON.stringify(h)}).ok && simulateFound(${JSON.stringify(h)}).length === 0`)) return h;
  }
  throw new Error('no zero-result handle found in 20000 tries');
}

/* 1 */
test('01 static: no fetch(, XMLHttpRequest, alert(, confirm( or prompt( in the page (the old "<a href" and "<img" bans are dropped on purpose)', () => {
  const html = readPage();
  for (const bad of ['fetch(', 'XMLHttpRequest', 'alert(', 'confirm(', 'prompt(']) assert.ok(!html.includes(bad), 'the page contains ' + bad);
});

/* 2 */
test('02 esc turns the apostrophe into &#39; and still escapes & < > "', () => {
  const w = win();
  assert.strictEqual(w.eval(`esc("'")`), '&#39;');
  assert.strictEqual(w.eval(`esc('&<>"')`), '&amp;&lt;&gt;&quot;');
  assert.strictEqual(w.eval('esc(5)'), '5');
});

/* 3 */
test('03 localStorage throwing: the page loads, scans, confirms and runs a day with no errors', async () => {
  const w = win({ throwStorage: true, ...FAST });
  await reachConfirm(w);
  [...$(w, 'cList').querySelectorAll('input')].slice(0, 3).forEach(i => { i.checked = true; });
  $(w, 'cList').dispatchEvent(new w.Event('change', { bubbles: true }));
  w.eval('confirmAccounts()');
  assert.ok(on(w, 's-profile'), 'profile screen shown even though nothing can be saved');
  w.eval('startQuestions()');
  const n = w.eval('S.questions.length');
  assert.ok(n >= 7 && n <= 9, 'day 1 has 7 to 9 questions, got ' + n);
  await analyzeAnswers(w, RICH);
  w.eval("go('s-preview'); go('s-when'); beginDay(false); S.tasks.forEach(t => S.checked.add(t.id)); finishDay()");
  assert.ok(on(w, 's-done'), 'the day can be finished');
  assert.deepStrictEqual(w.__errors, []);
  assert.deepStrictEqual(w.__jsdomErrors, []);
});

/* 4 */
test('04 skip path: questions equal CORE_7, and signals, score and tasks are exactly what the engine gives with no profile', async () => {
  const w = win(FAST);
  $(w, 'tc').checked = true; $(w, 'tc').dispatchEvent(new w.Event('change'));
  w.eval('begin()');
  assert.ok(on(w, 's-handle'));
  w.eval('startQuestions()');
  same(json(w, 'S.questions'), json(w, 'CORE_7'));
  assert.strictEqual(w.eval('S.profile'), null);
  await analyzeAnswers(w, RICH);
  assert.strictEqual(w.eval('S.sig.profile'), undefined, 'no profile key in the signals');
  same(json(w, 'S.sig'), json(w, `extractSignals(${JSON.stringify(RICH)}, [])`));
  same(json(w, 'S.score'), json(w, `computeScore(extractSignals(${JSON.stringify(RICH)}, []), [])`));
  if (!w.eval('S.extraAsked')) same(json(w, 'S.tasks'), json(w, `buildTasks(extractSignals(${JSON.stringify(RICH)}, []), ${JSON.stringify(RICH)})`));
});

/* 5 */
test('05 the skip button sits with the handle input, needs no handle, and leads to the standard questions', () => {
  const w = win();
  w.eval('go("s-handle")');
  const skip = [...w.document.querySelectorAll('#s-handle button')].find(b => /skip/i.test(b.textContent));
  assert.ok(skip, 'a skip button exists');
  assert.strictEqual(skip.disabled, false);
  assert.strictEqual(skip.closest('.card'), $(w, 'hIn').closest('.card'), 'same card as the input');
  assert.strictEqual($(w, 'hIn').value, '');
  skip.click();
  assert.ok(on(w, 's-q'));
  same(json(w, 'S.questions'), json(w, 'CORE_7'));
});

/* 6 */
test('06 consent copy is on screen before any scan, and a scan starts only on an explicit click', () => {
  const w = win();
  w.eval('go("s-handle")');
  const txt = $(w, 's-handle').textContent;
  assert.match(txt, /same username doesn't mean same person/i);
  assert.match(txt, /stays in this browser/i);
  assert.match(txt, /optional/i);
  assert.strictEqual(w.eval('S.scan'), null);
  typeHandle(w, '@tinyforge');
  assert.strictEqual(w.eval('S.scan'), null, 'typing a handle does not start a scan');
  assert.ok(!on(w, 's-scan'));
  assert.strictEqual($(w, 'scanLog').children.length, 0);
  $(w, 'hGo').click();
  assert.ok(on(w, 's-scan'), 'the button starts it');
  assert.ok(w.eval('S.scan') !== null);
});

/* 7 */
test('07 handle validation: normalised or refused with a message, and the button follows', () => {
  const w = win();
  const n = h => json(w, `normHandle(${JSON.stringify(h)})`);
  same(n('@@Foo.Bar'), { ok: true, handle: 'foo.bar', err: '' });
  assert.strictEqual(n('https://www.instagram.com/Some.User/?hl=en').handle, 'some.user');
  for (const h of ['a..b', '.ab', 'ab.', 'ab-c', 'a b', 'a'.repeat(31)]) {
    const r = n(h);
    assert.strictEqual(r.ok, false, JSON.stringify(h) + ' must be refused');
    assert.ok(r.err.length > 0, JSON.stringify(h) + ' needs a message');
  }
  assert.strictEqual(n('').ok, false);
  assert.strictEqual(n('').err, '');
  w.eval('go("s-handle")');
  for (const h of ['a..b', 'ab-c', 'a'.repeat(31)]) {
    typeHandle(w, h);
    assert.ok($(w, 'hErr').textContent.length > 0, 'inline error for ' + h);
    assert.strictEqual($(w, 'hGo').disabled, true, 'button disabled for ' + h);
  }
  typeHandle(w, '@@Foo.Bar');
  assert.strictEqual($(w, 'hGo').disabled, false);
  assert.strictEqual($(w, 'hGo').textContent, 'Check sites for @foo.bar');
  assert.strictEqual($(w, 'hErr').textContent, '');
});

/* 8 */
test('08 the simulator is deterministic per handle, differs between handles, and finds GitHub, Steam and Strava for the demo handle', () => {
  const w = win();
  const f = h => w.eval(`JSON.stringify(simulateFound(${JSON.stringify(h)}))`);
  assert.strictEqual(f('tinyforge'), f('tinyforge'));
  assert.notStrictEqual(f('tinyforge'), f('kitepilot'));
  const sites = json(w, `simulateFound('tinyforge').map(r => r.site)`);
  for (const s of ['GitHub', 'Steam', 'Strava']) assert.ok(sites.includes(s), s + ' missing for the demo handle');
});

/* 9 */
test('09 the log reads [*] Checking, [+] Site: url, [*] Search completed with k results, and the scan advances by itself within 6 s', async () => {
  const w = win({ animated: true });
  w.eval('go("s-handle")');
  typeHandle(w, '@' + HANDLE);
  const t0 = Date.now();
  w.eval('startScan()');
  await until(() => on(w, 's-confirm'), 6500, 50);
  assert.ok(Date.now() - t0 <= 6000, 'took ' + (Date.now() - t0) + ' ms');
  const lines = [...$(w, 'scanLog').children].map(d => d.textContent);
  const found = w.eval(`simulateFound('${HANDLE}').length`);
  assert.strictEqual(lines[0], '[*] Checking username tinyforge on:');
  assert.strictEqual(lines[lines.length - 1], `[*] Search completed with ${found} results`);
  const hits = lines.filter(l => l.startsWith('[+] '));
  assert.strictEqual(hits.length, found);
  assert.ok(hits.every(l => /^\[\+\] [^:]+: https:\/\/\S+$/.test(l)), 'each hit reads [+] Site: url');
});

/* 10 */
test('10 skip jumps to the results in under 300 ms, and Cancel returns to the handle screen with no further log lines', async () => {
  const w = win({ animated: true });
  w.eval('go("s-handle")');
  typeHandle(w, '@' + HANDLE);
  w.eval('startScan()');
  await sleep(150);
  const t0 = Date.now();
  w.eval('skipScan()');
  await until(() => on(w, 's-confirm'), 2000, 5);
  assert.ok(Date.now() - t0 < 300, 'took ' + (Date.now() - t0) + ' ms');

  const w2 = win({ animated: true });
  w2.eval('go("s-handle")');
  typeHandle(w2, '@' + HANDLE);
  w2.eval('startScan()');
  await sleep(250);
  const n1 = $(w2, 'scanLog').children.length;
  assert.ok(n1 > 0, 'the scan was running');
  const cancel = [...w2.document.querySelectorAll('#s-scan button')].find(b => /cancel/i.test(b.textContent));
  cancel.click();
  await sleep(600);
  assert.ok(on(w2, 's-handle'));
  assert.strictEqual($(w2, 'scanLog').children.length, n1, 'the log stopped growing');
});

/* 11 */
test('11 the "simulated" label appears exactly once (on the scan screen)', () => {
  const w = win();
  assert.strictEqual((w.document.body.innerHTML.match(/this scan is simulated/g) || []).length, 1);
});

/* 12 */
test('12 confirm screen: nothing pre-ticked, "same username is not the same person" stated, URLs are plain text', async () => {
  const w = win(FAST);
  await reachConfirm(w);
  assert.strictEqual($(w, 'cList').querySelectorAll('input:checked').length, 0);
  assert.strictEqual($(w, 'cList').querySelectorAll('input[checked]').length, 0);
  assert.match($(w, 'cP').textContent, /Same username ≠ same person/);
  assert.match($(w, 'cP').textContent, /Nothing is ticked for you/);
  assert.strictEqual($(w, 'cList').querySelectorAll('a').length, 0, 'no links');
  const urls = [...$(w, 'cList').querySelectorAll('.url')].map(e => e.textContent);
  assert.ok(urls.length > 0 && urls.every(u => /^https:\/\//.test(u)));
  const found = w.eval(`simulateFound('${HANDLE}').length`);
  assert.strictEqual($(w, 'cH').textContent, `Found ${found} accounts named @${HANDLE}. Which are yours?`);
});

/* 13 */
test('13 nothing ticked: "None of these are me, continue" gives the 7 standard questions, no profile, no stored key', async () => {
  const w = win(FAST);
  await reachConfirm(w);
  assert.strictEqual($(w, 'cGo').textContent, 'None of these are me, continue');
  w.eval('confirmAccounts()');
  assert.ok(on(w, 's-q'));
  same(json(w, 'S.questions'), json(w, 'CORE_7'));
  assert.strictEqual(w.eval('S.profile'), null);
  assert.strictEqual(w.localStorage.getItem('bestday.v1.profile'), null);
});

/* 14 */
test('14 a handle with no results renders the empty variant and continues with the 7 standard questions', async () => {
  const w = win(FAST);
  const h = findZeroHandle(w);
  w.eval('go("s-handle")');
  typeHandle(w, h);
  w.eval('startScan(); skipScan()');
  await until(() => on(w, 's-confirm'), 4000);
  assert.strictEqual($(w, 'cH').textContent, `No accounts found for @${h}.`);
  assert.strictEqual($(w, 'cGo').textContent, 'Continue with the standard questions');
  assert.strictEqual($(w, 'cList').children.length, 0);
  w.eval('confirmAccounts()');
  same(json(w, 'S.questions'), json(w, 'CORE_7'));
  assert.strictEqual(w.eval('S.profile'), null);
  assert.strictEqual(w.localStorage.getItem('bestday.v1.profile'), null);
});

/* 15 */
test('15 profile screen: handle and count, categories with site names, "What I will ask about" matching the questions, risks only for confirmed risky categories', async () => {
  const w = await confirmed();
  assert.strictEqual($(w, 'pH').textContent, '@tinyforge · 3 confirmed accounts');
  const cats = [...$(w, 'pCats').querySelectorAll('.cat')].map(c => [c.querySelector('.cl').textContent, c.querySelector('.cs').textContent]);
  same(cats, [['Fitness', '· Strava'], ['Games', '· Steam'], ['Code', '· GitHub']]);
  const ask = [...$(w, 'pAsk').children].map(li => li.textContent);
  same(ask, ["What you'll ship, by name", 'Whether gaming is eating your time', 'Your training session, at a set time', 'A hard stop for games or streams']);
  w.eval('startQuestions()');
  same(json(w, 'S.questions.filter(q => q.card).map(q => q.card)'), ask);
  same([...$(w, 'pRisk').children].map(li => li.textContent), ['Evening gaming can quietly eat the hours after dinner.']);
  assert.strictEqual($(w, 'pGo').textContent, 'Start the questions (9)');
  // GitHub alone carries no risk at all
  const w2 = await confirmed(['GitHub']);
  assert.strictEqual($(w2, 'pRiskWrap').style.display, 'none');
  assert.strictEqual($(w2, 'pRisk').children.length, 0);
});

/* 16 */
test('16 Strava + Steam + GitHub give 9 questions: keystone and obstacles rephrased, trainPlan and gameCutoff before feeling, feeling last, peakTime unchanged', async () => {
  const w = await confirmed();
  w.eval('startQuestions()');
  same(keys(w), ['wake', 'keystone', 'freeHours', 'obstacles', 'peakTime', 'avoiding', 'trainPlan', 'gameCutoff', 'feeling']);
  const q = k => json(w, `S.questions.find(q => q.key === '${k}')`);
  assert.match(q('keystone').q, /^You're on GitHub\./);
  assert.strictEqual(q('keystone').src, 'GitHub');
  assert.match(q('obstacles').q, /^You're on Steam\./);
  same(q('peakTime'), json(w, "CORE_7.find(q => q.key === 'peakTime')"));
  same(q('wake'), json(w, "CORE_7.find(q => q.key === 'wake')"));
  assert.strictEqual(w.eval('S.questions[S.questions.length - 1].key'), 'feeling');
});

/* 17 */
test('17 sites that were found but not ticked produce no question, no profile text and no task text', async () => {
  const w = await confirmed();
  const found = json(w, 'S.scan.results.map(r => r.site)');
  const unticked = found.filter(s => !['GitHub', 'Steam', 'Strava'].includes(s) && s.length >= 3);
  assert.ok(unticked.length >= 5, 'the scan found other sites too: ' + found.join(', '));
  w.eval('startQuestions()');
  await analyzeAnswers(w, PROFILE_ANSWERS);
  const seen = JSON.stringify(json(w, 'S.questions')) + $(w, 'pCats').textContent + $(w, 'pAsk').textContent + $(w, 'pRisk').textContent + JSON.stringify(tasksOf(w)) + JSON.stringify(json(w, 'S.tasks.map(t => t.why)'));
  for (const s of unticked) assert.ok(!new RegExp('\\b' + s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(seen), s + ' leaked into questions, profile or plan');
});

/* 18 */
test('18 core keys are always asked, day 1 has 7 to 9 questions, extra rounds never pass 20', async () => {
  const core = ['wake', 'keystone', 'freeHours', 'obstacles', 'peakTime', 'avoiding', 'feeling'];
  for (const names of [['GitHub'], ['Spotify'], ['GitHub', 'Steam', 'Strava'], ['Strava', 'Steam', 'GitHub', 'Duolingo']]) {
    const w = await confirmed(names);
    w.eval('startQuestions()');
    const k = keys(w);
    assert.ok(k.length >= 7 && k.length <= 9, names.join('+') + ' gave ' + k.length + ' questions');
    for (const c of core) assert.ok(k.includes(c), c + ' missing for ' + names.join('+'));
    assert.strictEqual(k[k.length - 1], 'feeling');
  }
  const w = win(FAST);
  w.eval('startQuestions()');
  w.eval('startExtra()');
  assert.strictEqual(w.eval('S.questions.length'), 11, '7 + up to 4 extra');
  const w2 = win(FAST);
  w2.eval('startQuestions(); S.questions = S.questions.concat(Array.from({ length: 12 }, (_, i) => ({ key: "pad" + i, q: "x", hint: "" })))');
  assert.strictEqual(w2.eval('S.questions.length'), 19);
  w2.eval('startExtra()');
  assert.ok(w2.eval('S.questions.length') <= 20, 'the cap of 20 holds');
});

/* 19 */
test('19 targeted questions say "From your Site", and on day 2 "Day 2 · From your Site"', async () => {
  const w = await confirmed();
  w.eval('startQuestions()');
  w.eval("S.qi = S.questions.findIndex(q => q.key === 'keystone'); renderQ()");
  assert.strictEqual($(w, 'qDay').textContent, 'From your GitHub');
  w.eval("S.qi = 0; renderQ()");
  assert.strictEqual($(w, 'qDay').textContent, '', 'a core question carries no source line');
  await analyzeAnswers(w, PROFILE_ANSWERS);
  w.eval("go('s-preview'); go('s-when'); beginDay(false); S.tasks.forEach(t => S.checked.add(t.id)); finishDay(); nextDay()");
  w.eval('S.qi = S.questions.findIndex(q => q.src); renderQ()');
  assert.strictEqual($(w, 'qDay').textContent, 'Day 2 · From your Strava');
});

/* 20 */
test('20 trainPlan "5k at 7am" adds "Training: 5k at 7am" at 7:00 AM; "rest day" adds nothing', async () => {
  const w = await confirmed();
  const train = plan(w, Object.assign({}, PROFILE_ANSWERS, { trainPlan: '5k at 7am' })).filter(t => /^Training/.test(t.title));
  same(train, [{ time: '7:00 AM', title: 'Training: 5k at 7am', tag: 'body' }]);
  const rest = plan(w, Object.assign({}, PROFILE_ANSWERS, { trainPlan: 'rest day' })).filter(t => /^Training/.test(t.title));
  same(rest, []);
});

/* 21 */
test('21 gameCutoff "off at 10:30" adds "Games off" at 10:30 PM directly before the shutdown, and the shutdown stays last', async () => {
  const w = await confirmed();
  const p = plan(w, PROFILE_ANSWERS);
  const i = p.findIndex(t => t.title === 'Games off, fully shut, not paused');
  assert.ok(i >= 0, 'games-off task present');
  assert.strictEqual(p[i].time, '10:30 PM');
  assert.match(p[i + 1].title, /^Shutdown/);
  assert.strictEqual(p[i + 1].time, '10:45 PM');
  assert.match(p[p.length - 1].title, /^Shutdown/);
});

/* 22 */
test('22 "yeah, Valorant every night" with Steam confirmed gives "Put Steam out of reach" and a negative friction part', async () => {
  const w = await confirmed();
  w.eval('startQuestions()');
  await analyzeAnswers(w, PROFILE_ANSWERS);
  const t = tasksOf(w).find(t => t.tag === 'defense' && /^Put Steam out of reach/.test(t.title));
  assert.ok(t, 'defense task for Steam');
  assert.ok(w.eval('S.score.parts.drag') < 0, 'friction is negative');
  assert.strictEqual(w.eval('S.sig.softObstacle'), 'Steam');
});

/* 23 */
test('23 adjusting with "add gym" when a body task exists adds no second one', async () => {
  const w = await confirmed();
  w.eval('startQuestions()');
  await analyzeAnswers(w, PROFILE_ANSWERS);
  assert.strictEqual(tasksOf(w).filter(t => t.tag === 'body').length, 1);
  const adj = json(w, "adjustTasks(S.tasks, 'add gym', S.sig).map(t => t.tag)");
  assert.strictEqual(adj.filter(t => t === 'body').length, 1);
  const w2 = win(FAST);
  w2.eval('startQuestions()');
  await analyzeAnswers(w2, RICH);
  assert.strictEqual(json(w2, "adjustTasks(S.tasks, 'add gym', S.sig).map(t => t.tag)").filter(t => t === 'body').length, 1, 'without one it adds exactly one');
});

/* 24 */
test('24 after a reload, "Get started" lands on the profile, and "Change accounts" ticks the earlier picks', async () => {
  const w = await confirmed();
  const stored = w.localStorage.getItem('bestday.v1.profile');
  assert.strictEqual(stored, '{"v":1,"handle":"tinyforge","sites":["GitHub","Steam","Strava"]}');
  const w2 = win({ store: { 'bestday.v1.profile': stored } });
  w2.eval('begin()');
  assert.ok(on(w2, 's-profile'));
  assert.strictEqual($(w2, 'pH').textContent, '@tinyforge · 3 confirmed accounts');
  w2.eval('changeAccounts()');
  assert.strictEqual($(w2, 'cList').querySelectorAll('input:checked').length, 3);
  assert.match($(w2, 'cP').textContent, /Your earlier picks are ticked\./);
});

/* 25 */
test('25 Remove profile and Reset clear the profile and its stored key; after Reset the handle screen is empty', async () => {
  const w = await confirmed();
  assert.ok(w.localStorage.getItem('bestday.v1.profile'));
  w.eval('removeProfile()');
  assert.strictEqual(w.eval('S.profile'), null);
  assert.strictEqual(w.localStorage.getItem('bestday.v1.profile'), null);
  const w2 = await confirmed();
  w2.eval('reset()');
  assert.strictEqual(w2.eval('S.profile'), null);
  assert.strictEqual(w2.localStorage.getItem('bestday.v1.profile'), null);
  w2.eval('begin()');
  assert.ok(on(w2, 's-handle'));
  assert.strictEqual($(w2, 'hIn').value, '');
});

/* 26 */
test('26 day 2 with a profile asks exactly one profile question before "wild", with a yesterday prefix; without a profile nothing changes', async () => {
  const w = await confirmed();
  w.eval('startQuestions()');
  await analyzeAnswers(w, PROFILE_ANSWERS);
  w.eval("go('s-preview'); go('s-when'); beginDay(false); S.tasks.forEach(t => S.checked.add(t.id)); finishDay(); nextDay()");
  same(keys(w), ['keystoneResult', 'avoidanceResult', 'obstacleResult', 'wake', 'breakPoint', 'keystone', 'freeHours', 'trainPlan', 'wild']);
  const q = json(w, "S.questions.find(q => q.key === 'trainPlan')");
  assert.ok(q.q.startsWith('Yesterday you said "5k at 7am". You\'re on Strava.'), q.q);
  assert.strictEqual(w.eval('S.questions[S.questions.length - 1].key'), 'wild');
  assert.match(json(w, "S.questions.find(q => q.key === 'obstacleResult')").q, /^Your games-off plan was "off at 10:30"/);
  // no profile: the day 2 list is the plain one
  const w2 = win(FAST);
  w2.eval('startQuestions()');
  await analyzeAnswers(w2, RICH);
  w2.eval("go('s-preview'); go('s-when'); beginDay(false); S.tasks.forEach(t => S.checked.add(t.id)); finishDay(); nextDay()");
  const k = keys(w2);
  for (const extra of ['trainPlan', 'gameCutoff', 'practiceSlot', 'readSlot', 'puzzleCap', 'musicFocus']) assert.ok(!k.includes(extra), extra + ' appeared without a profile');
  same(k, ['keystoneResult', 'avoidanceResult', 'obstacleResult', 'wake', 'breakPoint', 'keystone', 'freeHours', 'wild']);
});

/* 27 */
test('27 quotes and markup in a handle or site name stay text on the confirm and profile screens', () => {
  const w = win();
  w.eval(`S.profile = buildProfile("a<b>'\\"", [{ site: '<img src=x onerror=alert(1)>', url: '"><b>', category: 'games', maker: false }]); go('s-profile'); S.scan = { handle: "<i>x</i>", results: S.profile.accounts, done: true }; renderConfirm(false)`);
  assert.strictEqual(w.document.querySelectorAll('#s-confirm img, #s-profile img, #s-confirm [onerror], #s-profile [onerror]').length, 0, 'no image or handler was created');
  assert.strictEqual(w.document.querySelectorAll('#pCats b, #cH i, #cH b, #pH i, #pH b, #cList .url *').length, 0, 'no element was created from the text');
  assert.strictEqual($(w, 'cList').querySelectorAll('b').length, 1, 'only the one bold site name the page itself writes');
  assert.strictEqual($(w, 'cList').querySelector('b').textContent, '<img src=x onerror=alert(1)>');
  assert.ok($(w, 'pCats').textContent.includes('<img src=x onerror=alert(1)>'), 'shown as text');
  assert.ok($(w, 'cH').textContent.includes('<i>x</i>'));
  assert.ok($(w, 'cList').textContent.includes('"><b>'));
  assert.deepStrictEqual(w.__errors, []);
});

/* 28 */
test('28 autofill fills the demo handle on the handle screen, and does nothing (and does not throw) on the welcome screen', () => {
  const w = win();
  w.eval('autofill()');
  assert.deepStrictEqual(w.__errors, []);
  assert.strictEqual($(w, 'hIn').value, '');
  w.eval('go("s-handle")');
  w.eval('autofill()');
  assert.strictEqual($(w, 'hIn').value, '@tinyforge');
  assert.strictEqual($(w, 'hGo').textContent, 'Check sites for @tinyforge');
});

/* storage hardening, from the same old file */
test('29 a corrupt or unknown stored profile is dropped and its key deleted', () => {
  const w = win({ preStore: '{bad' });
  assert.strictEqual(w.eval('S.profile'), null);
  assert.strictEqual(w.localStorage.getItem('bestday.v1.profile'), null);
  const w2 = win({ preStore: JSON.stringify({ v: 1, handle: 'x', sites: ['Nope'] }) });
  assert.strictEqual(w2.eval('S.profile'), null);
  assert.strictEqual(w2.localStorage.getItem('bestday.v1.profile'), null);
  const w3 = win({ preStore: JSON.stringify({ v: 1, handle: 'bad handle!', sites: ['GitHub'] }) });
  assert.strictEqual(w3.eval('S.profile'), null);
  const w4 = win({ preStore: JSON.stringify({ v: 1, handle: 'tinyforge', sites: ['GitHub', 'Nope', 'GitHub'] }) });
  same(json(w4, 'S.profile.accounts.map(a => a.site)'), ['GitHub'], 'unknown and repeated names are dropped');
});

run();
