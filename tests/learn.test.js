/* "Fact or hocus pocus?": facts, daily round, screens, storage, sharing, isolation.
   Run: node run.js learn   (set BESTDAY_HTML to test a scratch build instead of index.html).
   Words that must never appear in the game's files are written in pieces or reversed here,
   so this file stays clean when someone searches the project for them. */
const { test, run, assert, load, ROOT } = require('./lib');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const KEY = 'bestday.v1.learn';
const PARTS = path.join(ROOT, 'parts');
const FILES = ['learn-facts.js', 'learn.js', 'learn.css', 'learn.html', 'learn-welcome.html', 'learn-active.html', 'learn-done.html'];
const MARKUP = ['learn.html', 'learn-welcome.html', 'learn-active.html', 'learn-done.html'];
const read = f => fs.readFileSync(path.join(PARTS, f), 'utf8');
const rev = s => s.split('').reverse().join('');
const EM_DASH = String.fromCharCode(0x2014);
const RIGHT = '✦', OPEN = '○';

/* ---------- helpers ---------- */
const ST = L => JSON.parse(JSON.stringify(L.state()));       // a copy in this realm, so deepStrictEqual can compare it
const J = (w, code) => JSON.parse(w.eval('JSON.stringify(' + code + ')'));
const el = (w, id) => w.document.getElementById(id);
const on = (w, id) => el(w, id).classList.contains('on');
const text = (w, id) => el(w, id).textContent;
const shown = (w, id) => !el(w, id).hidden;
const day = (w, n, h = 12) => new w.Date(2026, 10, 27 + n - 1, h);      // brew No. n, local time
function page(opts = {}, n = 1) {
  const w = load(opts);
  const L = w.eval('Learn');
  L.setClock(() => day(w, n));
  return { w, L, facts: J(w, 'LEARN_FACTS') };
}
/* tap the button that gives the wanted outcome for the claim on screen */
function tap(w, facts, right) {
  const f = facts.find(x => x.claim === text(w, 'lrn-claim'));
  assert.ok(f, 'the claim on screen is one of the facts');
  el(w, (right ? f.truth : !f.truth) ? 'lrn-fact' : 'lrn-myth').click();
  return f;
}
/* from the first claim to the result view; pattern is seven 1/0 (1 = called it) */
function playRound(w, facts, pattern) {
  for (let i = 0; i < 7; i++) { tap(w, facts, pattern[i] === '1'); el(w, 'lrn-next').click(); }
}
/* a locked plan on the active screen, as the page leaves it. The game never writes S; the test sets the stage */
function activeDay(w) {
  w.eval(`Object.assign(S, { score: { low: 40, high: 50 }, answers: {}, sig: { wakeHour: 7 },
    tasks: [{ time: '7:00 AM', title: 'First thing', why: 'It sets the day.', weight: 60, tag: 'anchor' }, { time: '9:00 AM', title: 'Second thing', why: 'It closes the day.', weight: 40, tag: 'close' }] });
    lockPlan(); beginDay(false);`);
  assert.ok(on(w, 's-active'), 'the plan is on screen');
}
const seedFile = () => {
  const md = fs.readFileSync(path.join(ROOT, 'docs', 'FACT_SOURCES.md'), 'utf8');
  const rows = {};
  md.split(/\r?\n/).forEach(line => {
    const m = /^([fshpl]\d\d) \| (TRUE|MYTH) \| (.+?) \| (.+?) \| (.+)$/.exec(line.trim());
    if (m) rows[m[1]] = { truth: m[2] === 'TRUE', claim: m[3], real: m[4], src: m[5] };
  });
  const plan = {};
  const line = /^anchor -> .*$/m.exec(md);
  if (line) for (const m of line[0].matchAll(/(\w+) -> ([fshpl]\d\d)/g)) plan[m[1]] = m[2];
  return { rows, plan };
};
const sentences = t => (t.match(/[.!?](\s+(?=[A-Z"'])|$)/g) || []).length;
const numbers = t => t.match(/\d+(?:[.,]\d+)*%?/g) || [];
const factsFromFile = () => JSON.parse(JSON.stringify(vm.runInNewContext(read('learn-facts.js') + '\n;LEARN_FACTS')));

/* ---------- 1. facts ---------- */
test('1. facts: 70 records in five themes, 31 myths, every field in its limit, verdicts, numbers and sources as in the seed', () => {
  const facts = factsFromFile(), { rows, plan } = seedFile();
  assert.strictEqual(facts.length, 70);
  assert.strictEqual(Object.keys(rows).length, 70, 'the seed file has 70 rows');
  assert.strictEqual(new Set(facts.map(f => f.id)).size, 70, 'ids are unique');
  const themes = {};
  facts.forEach(f => { themes[f.theme] = (themes[f.theme] || 0) + 1; });
  assert.deepStrictEqual(themes, { focus: 14, sleep: 15, habits: 15, planning: 13, learning: 13 });
  assert.strictEqual(facts.filter(f => !f.truth).length, 31);
  assert.strictEqual(facts.filter(f => f.truth).length, 39);
  const letter = { focus: 'f', sleep: 's', habits: 'h', planning: 'p', learning: 'l' };
  const always = /\b(always|never)\b/i;
  facts.forEach(f => {
    const row = rows[f.id];
    assert.ok(row, f.id + ' is in the seed');
    assert.deepStrictEqual(Object.keys(f).filter(k => !['id', 'theme', 'claim', 'truth', 'why', 'src', 'sci'].includes(k)), [], f.id + ' has only known fields');
    assert.ok(/^[fshpl]\d\d$/.test(f.id) && f.id[0] === letter[f.theme], f.id + ' id matches its theme');
    assert.strictEqual(typeof f.truth, 'boolean', f.id + ' truth is a boolean');
    assert.strictEqual(f.truth, row.truth, f.id + ' verdict as in the seed');
    assert.strictEqual(f.src, row.src, f.id + ' source as in the seed');
    ['claim', 'why', 'src'].forEach(k => assert.ok(typeof f[k] === 'string' && f[k].trim() === f[k] && f[k].length > 0, f.id + ' has ' + k));
    assert.ok(f.claim.length <= 120, f.id + ' claim length ' + f.claim.length);
    assert.ok(sentences(f.claim) <= 1, f.id + ' claim is one sentence');
    assert.ok(f.why.length <= 240, f.id + ' why length ' + f.why.length);
    assert.ok(sentences(f.why) >= 1 && sentences(f.why) <= 2, f.id + ' why is one or two sentences');
    assert.strictEqual(always.test(f.claim), always.test(row.claim), f.id + ' claim keeps the seed\'s always/never wording');
    numbers(row.real).forEach(x => assert.ok(f.why.includes(x), f.id + ' why keeps the number ' + x));
    numbers(row.claim).forEach(x => assert.ok(f.claim.includes(x), f.id + ' claim keeps the number ' + x));
  });
  assert.strictEqual(Object.keys(plan).length, 11, 'the seed maps eleven plan tags (the stretch block has no study line)');
  const withSci = facts.filter(f => f.sci !== undefined).map(f => f.id).sort();
  assert.deepStrictEqual(withSci, Object.values(plan).sort(), 'sci exists on exactly the facts the plan shows, and on no other (a line no task can show is dead data)');
  facts.filter(f => f.sci !== undefined).forEach(f => assert.ok(typeof f.sci === 'string' && f.sci.length > 0 && f.sci.length <= 110, f.id + ' sci length'));
});

test('1b. the page carries the same facts, and the game is the only new top-level name', () => {
  const w = load();
  assert.deepStrictEqual(J(w, 'LEARN_FACTS'), factsFromFile());
  assert.strictEqual(w.eval('typeof Learn'), 'object');
  assert.deepStrictEqual(Object.keys(w.eval('Learn')).sort(), ['back', 'dayNo', 'open', 'reset', 'roundFor', 'science', 'setClock', 'shareText', 'state']);
  assert.deepStrictEqual(w.__errors, []);
});

/* ---------- 2. text hygiene and code shape ---------- */
test('2. hygiene: no dash, banned word, link, network call or inline handler in the seven part files', () => {
  const banned = ['kcis', 'yteixna', 'suoixna', 'sserped', 'aimosni', 'sonaid', 'redrosid', 'ypareht'].map(rev);
  const short = new RegExp('\\b' + rev('lli') + '\\b', 'i');      // the one banned word that is also a fragment of others
  const never = [['fe', 'tch('], ['XMLHttp', 'Request'], ['ale', 'rt('], ['conf', 'irm('], ['pro', 'mpt('], ['<a ', 'href']].map(p => p.join(''));
  FILES.forEach(f => {
    const t = read(f), low = t.toLowerCase();
    assert.ok(!t.includes(EM_DASH), f + ' has an em dash');
    banned.forEach(b => assert.ok(!low.includes(b), f + ' contains a banned word'));
    assert.ok(!short.test(t), f + ' contains a banned word');
    never.forEach(n => assert.ok(!t.includes(n), f + ' contains ' + n));
    assert.ok(!t.includes('\r'), f + ' uses LF line endings');
  });
  MARKUP.forEach(f => assert.ok(!/\son[a-z]+\s*=/i.test(read(f)), f + ' has an inline handler'));
  assert.ok(!read('learn.css').includes('--dim'), 'learn.css never uses --dim');
});

test('2b. code shape: one top-level name per script part, no direct storage, no markup built from data, no timers', () => {
  const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const top = s => strip(s).split('\n').filter(l => /^(const|let|var|function|class)\b/.test(l));
  assert.strictEqual(top(read('learn-facts.js')).length, 1);
  assert.ok(/^const LEARN_FACTS = \[/m.test(strip(read('learn-facts.js'))));
  assert.strictEqual(top(read('learn.js')).length, 1);
  assert.ok(/^const Learn = \(\(\) => \{/m.test(strip(read('learn.js'))));
  const js = read('learn.js');
  [['local', 'Storage'], ['session', 'Storage'], ['indexed', 'DB'], ['inner', 'HTML'], ['outer', 'HTML'], ['insertAdjacent', 'HTML'], ['document.', 'write'], ['set', 'Interval'], ['set', 'Timeout'], ['eval', '('], ['new Func', 'tion']]
    .map(p => p.join('')).forEach(n => assert.ok(!js.includes(n), 'learn.js contains ' + n));
  const css = read('learn.css');
  assert.ok(/\.lrn-btn\{[^}]*min-height:44px/.test(css), 'every game button is at least 44px high');
  assert.ok(/prefers-reduced-motion:reduce/.test(css), 'the stylesheet answers reduced motion');
  assert.ok(/\.sci\{/.test(css), '.sci is styled');
});

test('2c. every state the script sets and every class the markup uses has a rule in the stylesheet', () => {
  const css = read('learn.css'), js = read('learn.js');
  ['right', 'not'].forEach(v => {
    assert.ok(js.includes("'" + v + "'"), 'the script sets step state ' + v);
    assert.ok(css.includes('.lrn-step[data-s="' + v + '"]'), 'the stylesheet draws step state ' + v);
  });
  assert.ok(!css.includes(rev('gnorw')), 'the stylesheet only names states the script sets');
  ['.lrn-verdict[data-r="1"]', '.lrn-verdict[data-r="0"]', '.lrn-rc[data-r="1"]', '.lrn-ptag[data-v="myth"]', '.lrn-step[aria-current="step"]'].forEach(s => assert.ok(css.includes(s), s));
  const used = new Set(['lrn-settle']);
  const add = s => s.split(/\s+/).filter(c => /^lrn-/.test(c)).forEach(c => used.add(c));
  MARKUP.forEach(f => { for (const m of read(f).matchAll(/class="([^"]*)"/g)) add(m[1]); });
  for (const m of js.matchAll(/el\('[a-z0-9]+', '([^']+)'/g)) add(m[1]);
  const plain = new Set(['lrn-sheet', 'lrn-tname', 'lrn-srclabel', 'lrn-rbody']);      // wrappers that need no style of their own
  assert.ok(used.size > 40);
  used.forEach(c => assert.ok(plain.has(c) || new RegExp('\\.' + c + '(?![\\w-])').test(css), c + ' has a style'));
  /* every lrn- name the script mentions is an id that exists exactly once in the markup, or a class of the markup */
  const html = MARKUP.map(read).join('\n');
  let mentioned = 0;
  for (const m of js.matchAll(/'(lrn-[a-z-]+)'/g)) {
    const n = (html.match(new RegExp('id="' + m[1] + '"', 'g')) || []).length;
    assert.ok(n === 1 || (n === 0 && used.has(m[1])), m[1] + ' is in the markup ' + n + ' times as an id');
    mentioned++;
  }
  assert.ok(mentioned > 40);
  const ids = Array.from(html.matchAll(/\bid="([^"]+)"/g)).map(m => m[1]);
  assert.strictEqual(new Set(ids).size, ids.length, 'no id appears twice');
  ids.forEach(i => assert.ok(/^(lrn-|s-learn$|s-book$)/.test(i), i + ' follows the naming rule'));
  Array.from(html.matchAll(/class="([^"]*)"/g)).forEach(m => m[1].split(/\s+/).forEach(c => assert.ok(/^lrn-/.test(c) || c === 'screen' || c === 'card', c + ' follows the naming rule (only the page\'s own screen and card classes are borrowed)')));
});

/* ---------- 3. the daily round ---------- */
test('3. roundFor: pure, seven known ids, 3 or 4 myths, whole cycles of 10, a gap across each seam', () => {
  const { w, L, facts } = page();
  const truth = Object.fromEntries(facts.map(f => [f.id, f.truth]));
  const rounds = [null];
  for (let n = 1; n <= 400; n++) rounds.push(Array.from(L.roundFor(n)));
  for (let n = 1; n <= 400; n++) {
    const r = rounds[n];
    assert.strictEqual(r.length, 7, 'brew ' + n + ' has seven claims');
    assert.strictEqual(new Set(r).size, 7, 'brew ' + n + ' has no repeat');
    assert.ok(r.every(id => id in truth), 'brew ' + n + ' uses known ids');
    const myths = r.filter(id => !truth[id]).length;
    assert.ok(myths === 3 || myths === 4, 'brew ' + n + ' has ' + myths + ' myths');
    assert.deepStrictEqual(Array.from(L.roundFor(n)), r, 'brew ' + n + ' is the same every time');
  }
  for (let c = 0; c < 40; c++) {
    const cycle = [];
    for (let k = 1; k <= 10; k++) cycle.push(...rounds[c * 10 + k]);
    assert.strictEqual(new Set(cycle).size, 70, 'cycle ' + c + ' deals every fact once');
    if (c < 39) {
      const last14 = new Set([...rounds[c * 10 + 9], ...rounds[c * 10 + 10]]);
      rounds[(c + 1) * 10 + 1].forEach(id => assert.ok(!last14.has(id), 'seam ' + c + ': ' + id + ' came back too soon'));
    }
  }
  assert.deepStrictEqual(Array.from(L.roundFor(0)), Array.from(L.roundFor(1)), 'below 1 gives brew 1');
  assert.deepStrictEqual(Array.from(L.roundFor(NaN)), Array.from(L.roundFor(1)));
  assert.deepStrictEqual(Array.from(L.roundFor('7')), rounds[7]);
  assert.deepStrictEqual(Array.from(L.roundFor(7.9)), rounds[7]);
  /* the same for everyone: a second page deals the same rounds */
  const other = load().eval('Learn');
  for (let n = 1; n <= 60; n++) assert.deepStrictEqual(Array.from(other.roundFor(n)), rounds[n]);
});

test('3b. dayNo: 27 November 2026 is No. 1, earlier dates give 1, one more per local day', () => {
  const { w, L } = page();
  assert.strictEqual(L.dayNo(new w.Date(2026, 10, 27)), 1);
  assert.strictEqual(L.dayNo(new w.Date(2026, 10, 27, 23, 59, 59)), 1);
  assert.strictEqual(L.dayNo(new w.Date(2026, 10, 28, 0, 0, 1)), 2);
  assert.strictEqual(L.dayNo(new w.Date(2026, 10, 26)), 1);
  assert.strictEqual(L.dayNo(new w.Date(2020, 0, 1)), 1);
  assert.strictEqual(L.dayNo(), 1, 'the clock set by setClock is the source of now');
  L.setClock(() => day(w, 12));
  assert.strictEqual(L.dayNo(), 12);
  L.setClock(() => day(w, 3).getTime());
  assert.strictEqual(L.dayNo(), 3, 'a clock may give a number');
  /* built from year, month and day alone: a date object whose time is unusable still works */
  for (let k = 0; k <= 1500; k++) {
    const u = new Date(Date.UTC(2026, 10, 27 + k));
    const fake = { getFullYear: () => u.getUTCFullYear(), getMonth: () => u.getUTCMonth(), getDate: () => u.getUTCDate(), getTime: () => NaN };
    assert.strictEqual(L.dayNo(fake), k + 1, 'day ' + k + ' from its calendar fields');
  }
});

test('3c. dayNo across daylight saving changes in several time zones', () => {
  const { w, L } = page();
  const before = process.env.TZ;
  let dst = 0;
  try {
    for (const tz of ['UTC', 'America/New_York', 'Europe/Berlin', 'Australia/Sydney', 'Pacific/Auckland', 'America/Sao_Paulo', 'Asia/Tehran']) {
      process.env.TZ = tz;
      if (new w.Date(2027, 0, 15).getTimezoneOffset() !== new w.Date(2027, 6, 15).getTimezoneOffset()) dst++;
      for (let k = 0; k <= 1200; k++) for (const h of [0, 1, 2, 3, 12, 23]) {
        assert.strictEqual(L.dayNo(new w.Date(2026, 10, 27 + k, h)), k + 1, tz + ' day ' + k + ' hour ' + h);
      }
    }
  } finally { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; }
  console.log('        (' + dst + ' of 7 zones observed daylight saving in this run)');
});

/* ---------- 4. a whole daily round, by clicking ---------- */
test('4. a whole daily round: claims, verdicts, sources, live region, focus, progress, result, saved result', () => {
  const { w, L, facts } = page();
  const byId = Object.fromEntries(facts.map(f => [f.id, f]));
  const ids = Array.from(L.roundFor(1)), pattern = '1101001';
  assert.strictEqual(w.document.getElementById('tc').checked, false, 'the terms box is not ticked');
  assert.strictEqual(text(w, 'lrn-w-btn'), 'Play brew No. 1');
  assert.strictEqual(el(w, 'lrn-w-btn').disabled, false, 'the entry works without the terms box');
  el(w, 'lrn-w-btn').click();
  assert.ok(on(w, 's-learn') && !on(w, 's-welcome'));
  assert.strictEqual(text(w, 'lrn-title'), 'Fact or hocus pocus?');
  assert.strictEqual(text(w, 'lrn-label'), 'Brew No. 1');
  const steps = () => Array.from(el(w, 'lrn-prog').children);
  assert.strictEqual(steps().length, 7);
  for (let i = 0; i < 7; i++) {
    const f = byId[ids[i]];
    assert.strictEqual(text(w, 'lrn-claim'), f.claim);
    assert.strictEqual(text(w, 'lrn-count'), 'Claim ' + (i + 1) + ' of 7');
    assert.strictEqual(w.document.activeElement.id, 'lrn-claim', 'a new claim takes focus');
    assert.ok(shown(w, 'lrn-choices') && !shown(w, 'lrn-verdict'));
    assert.strictEqual(el(w, 'lrn-fact').className, el(w, 'lrn-myth').className, 'the two answers look the same');
    assert.ok(!/primary/.test(el(w, 'lrn-fact').className + el(w, 'lrn-myth').className), 'neither is the primary');
    assert.strictEqual(text(w, 'lrn-fact'), 'Fact');
    assert.strictEqual(text(w, 'lrn-myth'), 'Hocus pocus');
    steps().forEach((s, k) => {
      assert.strictEqual(s.dataset.s, k < i ? (pattern[k] === '1' ? 'right' : 'not') : 'wait', 'step ' + k + ' before claim ' + i);
      assert.strictEqual(s.hasAttribute('aria-current'), k === i);
    });
    const right = pattern[i] === '1';
    tap(w, facts, right);
    assert.strictEqual(text(w, 'lrn-vword'), f.truth ? 'Fact.' : 'Hocus pocus.');
    assert.strictEqual(text(w, 'lrn-vcall'), right ? 'You called it.' : 'Not this one.');
    assert.strictEqual(text(w, 'lrn-why'), f.why);
    assert.strictEqual(text(w, 'lrn-src'), f.src);
    assert.ok(text(w, 'lrn-remark').length > 0 && text(w, 'lrn-remark').length < 80, 'a one-line witch remark');
    assert.strictEqual(text(w, 'lrn-live'), text(w, 'lrn-vword') + ' ' + text(w, 'lrn-vcall'), 'the verdict is announced');
    assert.strictEqual(el(w, 'lrn-live').getAttribute('aria-live'), 'polite');
    assert.strictEqual(w.document.activeElement.id, 'lrn-verdict', 'the verdict takes focus');
    assert.ok(!shown(w, 'lrn-choices') && shown(w, 'lrn-verdict'), 'the two buttons are replaced by the verdict');
    const mark = steps()[i];
    assert.strictEqual(mark.dataset.s, right ? 'right' : 'not');
    assert.strictEqual(mark.children[0].textContent, right ? RIGHT : OPEN, 'a shape as well as a colour');
    assert.ok(/called it|not this one/.test(mark.children[1].textContent), 'and words for a screen reader');
    assert.strictEqual(text(w, 'lrn-next'), i === 6 ? 'See my brew' : 'Next claim');
    assert.ok(shown(w, 'lrn-play') && shown(w, 'lrn-back'), 'the round and Back stay on screen');
    el(w, 'lrn-next').click();
  }
  assert.ok(shown(w, 'lrn-result') && !shown(w, 'lrn-play'));
  assert.strictEqual(text(w, 'lrn-score'), '4 of 7');
  assert.strictEqual(w.document.activeElement.id, 'lrn-score');
  assert.ok(text(w, 'lrn-brew').length > 0 && text(w, 'lrn-brewline').length > 0);
  const recap = Array.from(el(w, 'lrn-recap').children);
  assert.strictEqual(recap.length, 7);
  recap.forEach((li, i) => {
    const f = byId[ids[i]], right = pattern[i] === '1', said = (right ? f.truth : !f.truth) ? 'Fact' : 'Hocus pocus';
    assert.ok(li.textContent.includes(f.claim));
    assert.ok(li.textContent.includes('Answer: ' + (f.truth ? 'Fact' : 'Hocus pocus') + '. You said: ' + said + '.'));
    assert.strictEqual(li.dataset.r, right ? '1' : '0');
  });
  ['lrn-copy', 'lrn-tobook', 'lrn-again', 'lrn-back'].forEach(id => assert.ok(shown(w, id), id + ' is on the result view'));
  assert.strictEqual(text(w, 'lrn-copy'), 'Copy my result');
  assert.strictEqual(text(w, 'lrn-tobook'), 'Open my spellbook');
  assert.strictEqual(text(w, 'lrn-back'), 'Back');
  assert.deepStrictEqual(Array.from(el(w, 'lrn-themes').children).map(b => b.textContent), ['Focus', 'Sleep and energy', 'Habits and motivation', 'Planning and time', 'Learning and the brain']);
  assert.ok(!shown(w, 'lrn-share'), 'the copy box stays hidden until it is needed');
  const st = ST(L);
  assert.deepStrictEqual(st.days, { 1: { s: 4, p: pattern } });
  assert.deepStrictEqual(Object.keys(st.seen).sort(), ids.slice().sort());
  assert.ok(Object.values(st.seen).every(n => n === 1));
  assert.strictEqual(st.cur, null);
  assert.strictEqual(st.played, 1);
  assert.strictEqual(JSON.parse(w.localStorage.getItem(KEY)).days[1].p, pattern, 'the result is stored');
  assert.deepStrictEqual(w.__errors, []);
});

test('4b. seven brew names, a kind line at every score, and no harsh wording anywhere in the game', () => {
  const names = [];
  const harsh = [['lo', '(st|se|ser|sing)'], ['fa', 'il\\w*'], ['wr', 'ong\\w*'], ['str', 'eak\\w*'], ['count', 'down'], ['hur', 'ry'], ['expir', '\\w*'], ['last ch', 'ance'], ["don't ", 'miss']].map(p => new RegExp('\\b' + p.join('') + '\\b', 'i'));
  for (let s = 0; s <= 7; s++) {
    const p = '1'.repeat(s) + '0'.repeat(7 - s);
    const { w, L } = page({ store: { [KEY]: JSON.stringify({ v: 1, seen: {}, days: { 1: { s, p } }, cur: null, played: 1 }) } });
    L.open('book');
    el(w, 'lrn-book-see').click();
    assert.strictEqual(text(w, 'lrn-score'), s + ' of 7');
    names.push(text(w, 'lrn-brew'));
    const line = text(w, 'lrn-brewline');
    assert.ok(line.length > 8, 'a line for score ' + s);
    harsh.forEach(rx => assert.ok(!rx.test(text(w, 'lrn-brew') + ' ' + line), 'score ' + s + ' wording'));
    ['s-learn', 's-book', 'lrn-welcome', 'lrn-active', 'lrn-done'].forEach(id => harsh.forEach(rx => assert.ok(!rx.test(el(w, id).textContent), id + ' matches ' + rx)));
  }
  assert.strictEqual(new Set(names).size, 7, 'seven names for eight scores');
  assert.strictEqual(names[0], names[1], 'the two lowest scores share the first name');
});

test('4c. entry cards: the exact line, the labels before and after the day, on the welcome and the done screen', () => {
  const { w, L, facts } = page();
  assert.strictEqual(text(w, 'lrn-welcome').replace(/\s+/g, ' ').trim().replace(/Play brew No\. 1$/, '').trim(), 'Fact or hocus pocus? Seven claims a day about focus, sleep and habits. A few minutes.');
  assert.ok(el(w, 'lrn-w-btn').closest('#s-welcome'), 'the welcome card sits on the welcome screen');
  assert.ok(el(w, 'lrn-d-btn').closest('#s-done'), 'the done card sits on the done screen');
  assert.ok(!el(w, 'lrn-welcome').closest('.foot'), 'nothing in the footer');
  assert.strictEqual(text(w, 'lrn-d-btn'), 'Play brew No. 1');
  /* from the done screen, and back to it */
  w.eval("go('s-done')");
  el(w, 'lrn-d-btn').click();
  assert.ok(on(w, 's-learn'));
  playRound(w, facts, '1111100');
  el(w, 'lrn-back').click();
  assert.ok(on(w, 's-done'), 'Back returns to the done screen');
  assert.strictEqual(text(w, 'lrn-d-btn'), 'Brew No. 1: 5 of 7. Open my spellbook');
  w.eval("go('s-welcome')");
  assert.strictEqual(text(w, 'lrn-w-btn'), 'Brew No. 1: 5 of 7. Open my spellbook');
  el(w, 'lrn-w-btn').click();
  assert.ok(on(w, 's-book'), 'after the round, the button opens the spellbook');
  /* the next day */
  let n = 1;
  L.setClock(() => day(w, n));
  n = 2;
  w.eval("go('s-welcome')");
  assert.strictEqual(text(w, 'lrn-w-btn'), 'Play brew No. 2');
  assert.strictEqual(text(w, 'lrn-d-btn'), 'Play brew No. 2');
  assert.deepStrictEqual(w.__errors, []);
});

test('4g. the active-day entry: one quiet card after "End my day", the done card\'s wording and label, Back returns to the plan with its ticks, no entry on the planning screens', () => {
  const { w, L, facts } = page();
  activeDay(w);
  const card = el(w, 'lrn-active'), btn = el(w, 'lrn-a-btn');
  const flat = id => text(w, id).replace(/\s+/g, ' ').trim();
  assert.ok(card.closest('#s-active') && btn.closest('#s-active'), 'the card sits on the active screen');
  assert.ok(el(w, 'finishBtn').closest('.btns').compareDocumentPosition(card) & 4, 'after the End my day button');
  assert.strictEqual(flat('lrn-active'), 'Fact or hocus pocus? A few quiet minutes with seven claims, if you want them. Play brew No. 1');
  assert.strictEqual(flat('lrn-active'), flat('lrn-done'), 'the same wording as the done card');
  assert.strictEqual(btn.tagName, 'BUTTON');
  assert.strictEqual(btn.type, 'button');
  assert.ok(!btn.hasAttribute('onclick'), 'no inline handler');
  assert.deepStrictEqual(Array.from(w.document.querySelectorAll('.lrn-entry')).map(e => e.closest('.screen').id).sort(), ['s-active', 's-done', 's-welcome'], 'an entry on the welcome, active and done screens and nowhere else');
  /* tick a task, go and play, come Back: the plan and its ticks are as they were */
  el(w, 'actTasks').querySelector('[data-task]').click();
  const plan = () => J(w, '({ tasks: S.tasks, checked: Array.from(S.checked), score: S.score, day: S.day, started: S.started })');
  const before = plan();
  assert.strictEqual(before.checked.length, 1);
  btn.click();
  assert.ok(on(w, 's-learn') && !on(w, 's-active'), 'the button opens the game');
  tap(w, facts, true);
  el(w, 'lrn-back').click();
  assert.ok(on(w, 's-active'), 'Back returns to the plan');
  assert.strictEqual(w.document.activeElement.id, 'lrn-a-btn', 'with focus on the entry button');
  assert.deepStrictEqual(plan(), before, 'the plan and its ticks are as they were');
  assert.strictEqual(el(w, 'actTasks').querySelectorAll('[aria-checked="true"]').length, 1);
  /* the same button carries on with the round, then offers the spellbook */
  btn.click();
  assert.strictEqual(text(w, 'lrn-count'), 'Claim 2 of 7');
  for (let i = 1; i < 7; i++) { tap(w, facts, true); el(w, 'lrn-next').click(); }
  el(w, 'lrn-back').click();
  assert.ok(on(w, 's-active'));
  assert.strictEqual(text(w, 'lrn-a-btn'), 'Brew No. 1: 7 of 7. Open my spellbook');
  btn.click();
  assert.ok(on(w, 's-book'), 'once the brew is played the button opens the spellbook');
  el(w, 'lrn-book-back').click();
  assert.ok(on(w, 's-active'), 'Back from the spellbook returns to the plan too');
  assert.deepStrictEqual(plan(), before);
  assert.deepStrictEqual(w.__errors, []);
});

test('4h. Back out of the game puts keyboard focus on the entry button of the screen it returns to', () => {
  const { w, L, facts } = page();
  activeDay(w);
  const cases = [['s-welcome', 'lrn-w-btn'], ['s-done', 'lrn-d-btn'], ['s-active', 'lrn-a-btn']];
  for (const [screen, btn] of cases) {
    w.eval(`go('${screen}')`);
    assert.ok(on(w, screen), screen + ' is showing');
    el(w, btn).click();
    assert.ok(on(w, 's-learn'), btn + ' opens the round');
    tap(w, facts, true);
    el(w, 'lrn-back').click();
    assert.ok(on(w, screen), 'Back returns to ' + screen);
    assert.strictEqual(w.document.activeElement.id, btn, screen + ': focus is on the entry button, not on the Back button that is gone');
  }
  /* from a finished result and from the spellbook, by the button and by the public Back */
  w.eval("go('s-done')");
  el(w, 'lrn-d-btn').click();
  for (let i = 3; i < 7; i++) { tap(w, facts, true); el(w, 'lrn-next').click(); }
  assert.ok(shown(w, 'lrn-result'));
  L.back();
  assert.ok(on(w, 's-done'));
  assert.strictEqual(w.document.activeElement.id, 'lrn-d-btn', 'from the result');
  for (const [screen, btn] of cases) {
    w.eval(`go('${screen}')`);
    el(w, btn).click();
    assert.ok(on(w, 's-book'), btn + ' opens the spellbook now');
    el(w, 'lrn-book-back').click();
    assert.ok(on(w, screen));
    assert.strictEqual(w.document.activeElement.id, btn, screen + ' from the spellbook');
    el(w, btn).click();
    L.back();
    assert.strictEqual(w.document.activeElement.id, btn, screen + ' through Learn.back');
  }
  assert.deepStrictEqual(w.__errors, []);
});

test('4d. the settle motion runs only when motion is allowed', () => {
  const calm = page();
  el(calm.w, 'lrn-w-btn').click();
  tap(calm.w, calm.facts, true);
  assert.ok(!el(calm.w, 'lrn-verdict').classList.contains('lrn-settle'), 'reduced motion: no animation class');
  const moving = page();
  moving.w.matchMedia = () => ({ matches: false });
  el(moving.w, 'lrn-w-btn').click();
  tap(moving.w, moving.facts, true);
  assert.ok(el(moving.w, 'lrn-verdict').classList.contains('lrn-settle'));
  assert.ok(el(moving.w, 'lrn-prog').children[0].classList.contains('lrn-settle'));
});

/* ---------- Back ---------- */
test('4e. Back goes to the screen the person came from, in every view', () => {
  const { w, L, facts } = page();
  const back = () => el(w, 'lrn-back').click();
  el(w, 'lrn-w-btn').click();
  assert.ok(shown(w, 'lrn-back'), 'Back on the first claim');
  tap(w, facts, true);
  assert.ok(shown(w, 'lrn-back'), 'Back on a verdict');
  back();
  assert.ok(on(w, 's-welcome'), 'from a half-played round to the welcome screen');
  /* a finished round: result -> spellbook -> Back -> result -> Back -> welcome */
  el(w, 'lrn-w-btn').click();
  assert.strictEqual(text(w, 'lrn-count'), 'Claim 2 of 7', 'the half-played round carries on');
  for (let i = 1; i < 7; i++) { tap(w, facts, true); el(w, 'lrn-next').click(); }
  assert.strictEqual(text(w, 'lrn-score'), '7 of 7');
  el(w, 'lrn-tobook').click();
  assert.ok(on(w, 's-book'));
  el(w, 'lrn-book-back').click();
  assert.ok(on(w, 's-learn') && shown(w, 'lrn-result') && text(w, 'lrn-score') === '7 of 7', 'Back from the spellbook shows the result again');
  /* practice from the result, then Back to the result */
  Array.from(el(w, 'lrn-themes').children)[1].click();
  assert.strictEqual(text(w, 'lrn-label'), 'Sleep and energy, practice');
  assert.ok(shown(w, 'lrn-back'));
  back();
  assert.ok(on(w, 's-learn') && shown(w, 'lrn-result') && text(w, 'lrn-label') === 'Brew No. 1', 'Back from practice returns to the brew result');
  /* replay from the result, then Back to the result */
  el(w, 'lrn-again').click();
  assert.strictEqual(text(w, 'lrn-label'), 'Brew No. 1, practice');
  back();
  assert.ok(shown(w, 'lrn-result') && text(w, 'lrn-label') === 'Brew No. 1');
  back();
  assert.ok(on(w, 's-welcome'), 'and out of the game');
  /* spellbook first, then practice from it: Back returns to the spellbook, then the welcome screen */
  el(w, 'lrn-w-btn').click();
  assert.ok(on(w, 's-book'));
  el(w, 'lrn-book-themes').querySelector('button').click();
  assert.ok(on(w, 's-learn'));
  back();
  assert.ok(on(w, 's-book'), 'Back from practice returns to the spellbook');
  el(w, 'lrn-book-back').click();
  assert.ok(on(w, 's-welcome'));
  /* practising theme after theme does not pile up Back steps */
  w.eval("go('s-done')");
  L.open('theme:focus');
  for (const t of ['sleep', 'habits', 'planning', 'learning']) {
    for (let i = 0; i < 7; i++) { tap(w, facts, true); el(w, 'lrn-next').click(); }
    Array.from(el(w, 'lrn-themes').children).find(b => b.textContent.toLowerCase().startsWith(t)).click();
  }
  back();
  assert.ok(on(w, 's-done'), 'five practice rounds later, one Back leaves the game');
  /* Back with no history still lands somewhere sensible */
  L.back();
  assert.ok(on(w, 's-welcome'));
});

test('4f. the round is fixed when it starts: midnight mid-round changes nothing', () => {
  const w = load(), L = w.eval('Learn'), facts = J(w, 'LEARN_FACTS');
  let when = new w.Date(2026, 10, 27, 23, 58);
  L.setClock(() => when);
  const ids = Array.from(L.roundFor(1));
  el(w, 'lrn-w-btn').click();
  for (let i = 0; i < 3; i++) { tap(w, facts, true); el(w, 'lrn-next').click(); }
  when = new w.Date(2026, 10, 28, 0, 3);
  assert.strictEqual(L.dayNo(), 2);
  assert.strictEqual(text(w, 'lrn-label'), 'Brew No. 1', 'the label does not change');
  for (let i = 3; i < 7; i++) {
    assert.strictEqual(text(w, 'lrn-claim'), facts.find(f => f.id === ids[i]).claim, 'still the same round');
    tap(w, facts, true); el(w, 'lrn-next').click();
  }
  assert.deepStrictEqual(Object.keys(ST(L).days), ['1'], 'the result belongs to brew No. 1');
  assert.ok(!/countdown|come back|hours? left/i.test(el(w, 's-learn').textContent), 'nothing about waiting for the next one');
  el(w, 'lrn-back').click();
  assert.strictEqual(text(w, 'lrn-w-btn'), 'Play brew No. 2', 'the new day offers the new brew');
});

/* ---------- 5. replay, reload, practice ---------- */
test('5. a replay is practice and never changes the saved result; a half-played round survives a reload; practice only adds to seen', () => {
  const a = page();
  el(a.w, 'lrn-w-btn').click();
  playRound(a.w, a.facts, '1111111');
  const saved = ST(a.L);
  assert.strictEqual(saved.days[1].s, 7);
  /* replay by opening the daily round again */
  a.L.open('daily');
  assert.strictEqual(text(a.w, 'lrn-label'), 'Brew No. 1, practice');
  assert.strictEqual(text(a.w, 'lrn-count'), 'Claim 1 of 7');
  playRound(a.w, a.facts, '0000000');
  assert.strictEqual(text(a.w, 'lrn-score'), '0 of 7');
  assert.ok(!shown(a.w, 'lrn-copy'), 'a replay offers no copy button: it is not the saved result');
  const after = ST(a.L);
  assert.deepStrictEqual(after.days, saved.days, 'the saved result is unchanged');
  assert.deepStrictEqual(after.seen, saved.seen);
  assert.strictEqual(after.played, 2);
  assert.strictEqual(a.L.shareText(1).split('\n')[1], '7/7 ' + RIGHT.repeat(7));

  /* a half-played round comes back after a reload */
  const b = page();
  el(b.w, 'lrn-w-btn').click();
  const ids = Array.from(b.L.roundFor(1));
  for (const right of [true, false, true]) { tap(b.w, b.facts, right); el(b.w, 'lrn-next').click(); }
  tap(b.w, b.facts, true);                                   // the fourth is answered, not yet moved on
  assert.deepStrictEqual(ST(b.L).cur, { n: 1, i: 4, p: '1011' });
  const c = page({ store: { [KEY]: b.w.localStorage.getItem(KEY) } });
  c.L.open('daily');
  assert.strictEqual(text(c.w, 'lrn-label'), 'Brew No. 1');
  assert.strictEqual(text(c.w, 'lrn-count'), 'Claim 5 of 7');
  assert.strictEqual(text(c.w, 'lrn-claim'), c.facts.find(f => f.id === ids[4]).claim);
  assert.deepStrictEqual(Array.from(el(c.w, 'lrn-prog').children).map(s => s.dataset.s), ['right', 'not', 'right', 'right', 'wait', 'wait', 'wait']);
  for (const right of [false, true, true]) { tap(c.w, c.facts, right); el(c.w, 'lrn-next').click(); }
  assert.strictEqual(text(c.w, 'lrn-score'), '5 of 7');
  assert.deepStrictEqual(ST(c.L).days, { 1: { s: 5, p: '1011011' } });
  assert.strictEqual(ST(c.L).cur, null);

  /* a half-played round from an earlier day is not carried into a new one */
  const d = page({ store: { [KEY]: b.w.localStorage.getItem(KEY) } }, 2);
  d.L.open('daily');
  assert.strictEqual(text(d.w, 'lrn-label'), 'Brew No. 2');
  assert.strictEqual(text(d.w, 'lrn-count'), 'Claim 1 of 7');

  /* practice: seven facts of one theme, unseen first, then the longest ago; it adds to seen and to nothing else */
  const stamps = { s01: 5, s02: 3, s03: 9, s04: 2, s05: 7, s06: 4, s07: 8, s08: 6, s09: 10, s10: 1, s11: 11 };
  const e = page({ store: { [KEY]: JSON.stringify({ v: 1, seen: stamps, days: {}, cur: null, played: 0 }) } }, 12);
  e.L.open('theme:sleep');
  assert.strictEqual(text(e.w, 'lrn-label'), 'Sleep and energy, practice');
  const shownIds = [];
  for (let i = 0; i < 7; i++) {
    const f = e.facts.find(x => x.claim === text(e.w, 'lrn-claim'));
    assert.strictEqual(f.theme, 'sleep', 'only sleep claims');
    shownIds.push(f.id);
    tap(e.w, e.facts, i % 2 === 0); el(e.w, 'lrn-next').click();
  }
  assert.deepStrictEqual(shownIds.slice(0, 4).sort(), ['s12', 's13', 's14', 's15'], 'the facts not yet seen come first');
  assert.deepStrictEqual(shownIds.slice(4), ['s10', 's04', 's02'], 'then the ones seen longest ago');
  const st = ST(e.L);
  assert.deepStrictEqual(st.days, {}, 'practice adds nothing to the saved results');
  assert.strictEqual(st.played, 1);
  assert.strictEqual(st.cur, null);
  ['s12', 's13', 's14', 's15', 's10', 's04', 's02'].forEach(id => assert.strictEqual(st.seen[id], 12, id + ' is stamped with today\'s brew'));
  assert.strictEqual(st.seen.s03, 9, 'facts not practised keep their stamp');
  assert.ok(!shown(e.w, 'lrn-again') && !shown(e.w, 'lrn-copy'), 'a practice result offers neither a replay nor a copy');
  /* every theme can be practised from the spellbook */
  e.L.open('book');
  assert.strictEqual(el(e.w, 'lrn-book-themes').querySelectorAll('button').length, 5);
});

/* ---------- the spellbook ---------- */
test('5b. the spellbook: pages seen with claim, verdict, why and source; blank pages counted; the advice line', () => {
  const { w, L, facts } = page();
  L.open('book');
  assert.strictEqual(text(w, 'lrn-book-count'), '0 of 70 pages');
  assert.strictEqual(el(w, 'lrn-book-bar').getAttribute('aria-valuenow'), '0');
  assert.strictEqual(el(w, 'lrn-book-themes').children.length, 5);
  assert.ok(/General information, not medical or professional advice\./.test(el(w, 's-book').textContent));
  assert.ok(el(w, 'lrn-book-themes').textContent.includes('14 pages still blank'));
  assert.ok(el(w, 'lrn-book-themes').textContent.includes('15 pages still blank'));
  assert.ok(el(w, 'lrn-book-themes').textContent.includes('13 pages still blank'));
  assert.ok(!shown(w, 'lrn-book-today'));
  assert.strictEqual(text(w, 'lrn-book-title'), 'Your spellbook');
  el(w, 'lrn-book-back').click();
  el(w, 'lrn-w-btn').click();
  playRound(w, facts, '1010101');
  el(w, 'lrn-tobook').click();
  assert.strictEqual(text(w, 'lrn-book-count'), '7 of 70 pages');
  assert.strictEqual(el(w, 'lrn-book-bar').getAttribute('aria-valuenow'), '7');
  assert.strictEqual(el(w, 'lrn-book-fill').style.width, '10%');
  const ids = Array.from(L.roundFor(1));
  const pages = Array.from(w.document.querySelectorAll('#lrn-book-themes .lrn-page'));
  assert.strictEqual(pages.length, 7);
  ids.forEach(id => {
    const f = facts.find(x => x.id === id);
    const p = pages.find(x => x.textContent.includes(f.claim));
    assert.ok(p, id + ' has a page');
    assert.ok(p.textContent.includes(f.why) && p.textContent.includes(f.src));
    assert.strictEqual(p.querySelector('.lrn-ptag').textContent, f.truth ? 'Fact' : 'Hocus pocus');
  });
  const byTheme = {};
  ids.forEach(id => { const t = facts.find(f => f.id === id).theme; byTheme[t] = (byTheme[t] || 0) + 1; });
  const sections = Array.from(el(w, 'lrn-book-themes').children);
  ['Focus', 'Sleep and energy', 'Habits and motivation', 'Planning and time', 'Learning and the brain'].forEach((name, k) => {
    const theme = ['focus', 'sleep', 'habits', 'planning', 'learning'][k], total = facts.filter(f => f.theme === theme).length, have = byTheme[theme] || 0;
    assert.ok(sections[k].querySelector('summary').textContent.includes(name));
    assert.ok(sections[k].textContent.includes(have + ' of ' + total + ' pages'));
    const blank = total - have;
    assert.ok(sections[k].textContent.includes(blank === 1 ? '1 page still blank' : blank + ' pages still blank'), name + ' blank line');
    assert.strictEqual(sections[k].querySelector('button').textContent, 'Practice this theme');
  });
  assert.strictEqual(text(w, 'lrn-book-todaytext'), 'Brew No. 1: 4 of 7');
  assert.strictEqual(text(w, 'lrn-played'), 'Brews played: 1');
  el(w, 'lrn-book-see').click();
  assert.ok(on(w, 's-learn') && text(w, 'lrn-score') === '4 of 7' && shown(w, 'lrn-copy'), 'a saved result can be opened and copied later');
});

test('5c. once every page is filled the spellbook and the entry cards say so, kindly; before that they say nothing of it', () => {
  const LINE = 'Every page is filled. From here the brews bring pages back in a new mix, and seeing them again is how they stick.';
  const ids = factsFromFile().map(f => f.id), seenAll = {};
  ids.forEach(id => { seenAll[id] = 1; });
  const store = o => ({ [KEY]: JSON.stringify(Object.assign({ v: 1, seen: seenAll, days: {}, cur: null, played: 12 }, o)) });
  const cards = ['lrn-welcome', 'lrn-active', 'lrn-done'];
  const noteOf = (w, id) => el(w, id).querySelector('.lrn-entry-note');
  const silent = w => cards.forEach(id => { const n = noteOf(w, id); assert.ok(!n || (n.hidden && n.textContent === ''), id + ' says nothing of it'); });
  const harsh = [['lo', '(st|se|ser|sing)'], ['fa', 'il\\w*'], ['wr', 'ong\\w*'], ['str', 'eak\\w*'], ['count', 'down'], ['hur', 'ry'], ['expir', '\\w*'], ['last ch', 'ance'], ["don't ", 'miss'], ['come ', 'back']].map(p => new RegExp('\\b' + p.join('') + '\\b', 'i'));

  /* one page short: nothing is said, and the cards read as they always did */
  const almost = Object.assign({}, seenAll); delete almost.f01;
  const a = page({ store: store({ seen: almost, days: { 1: { s: 5, p: '1111100' } } }) });
  a.L.open('book');
  assert.strictEqual(text(a.w, 'lrn-book-count'), (ids.length - 1) + ' of ' + ids.length + ' pages');
  assert.ok(!shown(a.w, 'lrn-book-full') && text(a.w, 'lrn-book-full') === '', 'the spellbook says nothing yet');
  silent(a.w);
  assert.strictEqual(text(a.w, 'lrn-welcome').replace(/\s+/g, ' ').trim(), 'Fact or hocus pocus? Seven claims a day about focus, sleep and habits. A few minutes. Brew No. 1: 5 of 7. Open my spellbook');

  /* every page */
  const b = page({ store: store({ days: { 1: { s: 5, p: '1111100' } } }) });
  b.L.open('book');
  assert.strictEqual(text(b.w, 'lrn-book-count'), ids.length + ' of ' + ids.length + ' pages');
  assert.ok(shown(b.w, 'lrn-book-full'));
  assert.strictEqual(text(b.w, 'lrn-book-full'), LINE);
  assert.ok(el(b.w, 'lrn-book-bar').compareDocumentPosition(el(b.w, 'lrn-book-full')) & 4, 'under the progress bar');
  cards.forEach(id => {
    const n = noteOf(b.w, id), btn = el(b.w, id).querySelector('button');
    assert.ok(n && !n.hidden, id + ' carries the line');
    assert.strictEqual(n.textContent, LINE);
    assert.strictEqual(n.nextElementSibling, btn, 'between the card\'s line and its button');
    assert.ok(n.previousElementSibling.classList.contains('lrn-entry-line'));
    assert.strictEqual(btn.textContent, 'Brew No. 1: 5 of 7. Open my spellbook', 'the button still says what it does');
  });
  assert.ok(!/!/.test(LINE) && !harsh.some(rx => rx.test(LINE)), 'calm wording, no pressure');
  assert.ok(/new mix/.test(LINE) && /how they stick/.test(LINE), 'says honestly that the pages return');
  b.w.eval('reset()');
  silent(b.w);
  b.L.open('book');
  assert.ok(!shown(b.w, 'lrn-book-full'), 'Erase my data takes it away');

  /* the last page filled by playing: the cards say so when the person is back on them */
  const first = Array.from(page().L.roundFor(1)), rest = Object.assign({}, seenAll);
  first.forEach(id => { delete rest[id]; });
  const c = page({ store: store({ seen: rest, played: 3 }) });
  c.L.open('book');
  assert.strictEqual(text(c.w, 'lrn-book-count'), (ids.length - 7) + ' of ' + ids.length + ' pages');
  assert.ok(!shown(c.w, 'lrn-book-full'));
  el(c.w, 'lrn-book-back').click();
  el(c.w, 'lrn-w-btn').click();
  playRound(c.w, c.facts, '1111111');
  el(c.w, 'lrn-tobook').click();
  assert.strictEqual(text(c.w, 'lrn-book-count'), ids.length + ' of ' + ids.length + ' pages');
  assert.strictEqual(text(c.w, 'lrn-book-full'), LINE);
  el(c.w, 'lrn-book-back').click();
  el(c.w, 'lrn-back').click();
  assert.ok(on(c.w, 's-welcome'));
  assert.strictEqual(noteOf(c.w, 'lrn-welcome').textContent, LINE);
  assert.strictEqual(text(c.w, 'lrn-w-btn'), 'Brew No. 1: 7 of 7. Open my spellbook');
  [a, b, c].forEach(x => assert.deepStrictEqual(x.w.__errors, []));
});

test('5d. the first claim of today\'s brew says how to play in plain words; the spellbook lists past brews, newest first, read-only', () => {
  const { w, L, facts } = page();
  el(w, 'lrn-w-btn').click();
  assert.ok(shown(w, 'lrn-how'), 'shown on the first claim');
  const how = text(w, 'lrn-how').replace(/\s+/g, ' ');
  ['Hocus pocus means it is a myth', 'Everyone gets the same seven claims today', 'Your first finish is the one that is saved', 'Playing again is practice'].forEach(s => assert.ok(how.includes(s), 'the help says: ' + s));
  assert.strictEqual(el(w, 'lrn-how').querySelectorAll('a, button, input, select, textarea').length, 0, 'plain text, nothing to press');
  assert.ok(el(w, 'lrn-how').compareDocumentPosition(el(w, 'lrn-choices')) & 2, 'under the two answers');
  tap(w, facts, true);
  assert.ok(!shown(w, 'lrn-how'), 'gone on the verdict');
  el(w, 'lrn-next').click();
  assert.strictEqual(text(w, 'lrn-count'), 'Claim 2 of 7');
  assert.ok(!shown(w, 'lrn-how'), 'and on the claims after the first');
  for (let i = 1; i < 7; i++) { tap(w, facts, true); el(w, 'lrn-next').click(); }
  assert.ok(shown(w, 'lrn-result') && !shown(w, 'lrn-play'), 'and the result has none');
  /* a replay of today's brew shows it on its first claim; a theme practice does not, and nor does a round carried on from the second claim */
  L.open('daily');
  assert.strictEqual(text(w, 'lrn-label'), 'Brew No. 1, practice');
  assert.ok(shown(w, 'lrn-how'));
  L.open('theme:focus');
  assert.ok(!shown(w, 'lrn-how'), 'a theme practice is not today\'s brew');
  const r = page();
  el(r.w, 'lrn-w-btn').click();
  tap(r.w, r.facts, true);
  const resumed = page({ store: { [KEY]: r.w.localStorage.getItem(KEY) } });
  resumed.L.open('daily');
  assert.strictEqual(text(resumed.w, 'lrn-count'), 'Claim 2 of 7');
  assert.ok(!shown(resumed.w, 'lrn-how'));

  /* past brews */
  const days = { 3: { s: 5, p: '1101110' }, 1: { s: 2, p: '1100000' }, 2: { s: 7, p: '1111111' } };
  const marks = p => p.split('').map(c => (c === '1' ? RIGHT : OPEN)).join('');
  const p = page({ store: { [KEY]: JSON.stringify({ v: 1, seen: {}, days, cur: null, played: 3 }) } }, 4);
  p.L.open('book');
  const rows = () => Array.from(el(p.w, 'lrn-past-list').children);
  assert.ok(shown(p.w, 'lrn-past') && el(p.w, 'lrn-past').open, 'listed, and open in a first week');
  assert.deepStrictEqual(rows().map(x => x.children[0].textContent), ['Brew No. 3', 'Brew No. 2', 'Brew No. 1'], 'newest first');
  assert.deepStrictEqual(rows().map(x => x.children[1].textContent), ['5 of 7', '7 of 7', '2 of 7']);
  assert.deepStrictEqual(rows().map(x => x.children[2].textContent), [marks('1101110'), marks('1111111'), marks('1100000')], 'the seven marks, a star for right and a ring for not this one');
  rows().forEach(x => {
    const m = x.children[2];
    assert.strictEqual(m.getAttribute('role'), 'img');
    assert.strictEqual(m.getAttribute('aria-label').split(', ').length, 7, 'the marks have words for a screen reader');
    assert.ok(/called it|not this one/.test(m.getAttribute('aria-label')));
  });
  assert.strictEqual(el(p.w, 'lrn-past-list').querySelectorAll('a, button, input, select, textarea, [onclick], [tabindex]').length, 0, 'read-only');
  assert.strictEqual(text(p.w, 'lrn-past-count'), '3 brews');
  assert.ok(el(p.w, 'lrn-past').compareDocumentPosition(el(p.w, 'lrn-book-themes')) & 4, 'above the themes');
  assert.ok(!/lrn-sr/.test(el(p.w, 'lrn-past-list').innerHTML), 'seen by everyone');
  /* none saved: no list; one: the singular; twelve: all there, folded; today's own result joins at the top */
  const none = page();
  none.L.open('book');
  assert.ok(!shown(none.w, 'lrn-past'));
  const one = page({ store: { [KEY]: JSON.stringify({ v: 1, seen: {}, days: { 1: days[1] }, cur: null, played: 1 }) } });
  one.L.open('book');
  assert.strictEqual(text(one.w, 'lrn-past-count'), '1 brew');
  const many = {};
  for (let n = 1; n <= 12; n++) many[n] = { s: n % 8, p: '1'.repeat(n % 8) + '0'.repeat(7 - (n % 8)) };
  const m = page({ store: { [KEY]: JSON.stringify({ v: 1, seen: {}, days: many, cur: null, played: 12 }) } }, 13);
  m.L.open('book');
  assert.strictEqual(el(m.w, 'lrn-past-list').children.length, 12);
  assert.strictEqual(el(m.w, 'lrn-past-list').firstElementChild.children[0].textContent, 'Brew No. 12');
  assert.strictEqual(el(m.w, 'lrn-past-list').lastElementChild.children[0].textContent, 'Brew No. 1');
  assert.ok(!el(m.w, 'lrn-past').open, 'folded once there are more than a week of them');
  const t = page();
  el(t.w, 'lrn-w-btn').click();
  playRound(t.w, t.facts, '1010101');
  el(t.w, 'lrn-tobook').click();
  assert.strictEqual(el(t.w, 'lrn-past-list').children.length, 1);
  assert.strictEqual(el(t.w, 'lrn-past-list').firstElementChild.textContent, 'Brew No. 1 4 of 7 ' + marks('1010101'), 'a row reads as words');
  [w, p.w, none.w, one.w, m.w, t.w].forEach(x => assert.deepStrictEqual(x.__errors, []));
});

/* ---------- 6. storage ---------- */
test('6. storage blocked: a whole round and the spellbook work from memory, no errors', () => {
  const { w, L, facts } = page({ throwStorage: true });
  assert.deepStrictEqual(w.__errors, []);
  el(w, 'lrn-w-btn').click();
  playRound(w, facts, '1110111');
  assert.strictEqual(text(w, 'lrn-score'), '6 of 7');
  assert.strictEqual(ST(L).days[1].s, 6);
  el(w, 'lrn-tobook').click();
  assert.strictEqual(text(w, 'lrn-book-count'), '7 of 70 pages');
  el(w, 'lrn-book-back').click();
  el(w, 'lrn-copy').click();
  assert.ok(shown(w, 'lrn-share'), 'with no clipboard the text is offered in a box');
  assert.strictEqual(text(w, 'lrn-live'), 'Select and copy');
  w.eval('reset()');
  assert.deepStrictEqual(ST(L), { v: 1, seen: {}, days: {}, cur: null, played: 0 });
  assert.deepStrictEqual(w.__errors, []);
});

test('6b. a corrupt stored value is deleted; a hostile one is cleaned and no markup reaches the page', () => {
  /* unreadable as a whole: the key goes (a record from a newer build is not unreadable: see 6e) */
  const blank = { v: 1, seen: {}, days: {}, cur: null, played: 0 };
  ['{bad', '', 'null', '[]', '"x"', '42', '{"v":0,"seen":{}}', '{"seen":{}}', 'x'.repeat(30000)].forEach(raw => {
    const { w, L } = page({ store: { [KEY]: raw } });
    assert.strictEqual(w.localStorage.getItem(KEY), null, 'deleted: ' + raw.slice(0, 20));
    assert.deepStrictEqual(ST(L), blank);
    assert.deepStrictEqual(w.__errors, []);
  });
  /* readable but hostile: cleaned down to what is valid */
  const hostile = '{"v":1,"seen":{"<img src=x onerror=alert(1)>":3,"f01":99999999999,"f02":5,"__proto__":{"f03":1},"f04":"<b>x</b>","f05":1.5,"f06":-1,"f07":0,"constructor":2},'
    + '"days":{"1":{"s":"<b>","p":"<script>"},"2":{"s":9,"p":"1111111"},"3":{"s":2,"p":"1100000"},"abc":{"s":1,"p":"1000000"},"-5":{"s":0,"p":"0000000"},"99999999999":{"s":7,"p":"1111111"},"4":{"s":3,"p":["1110000"]},"5":[1,2]},'
    + '"cur":{"n":"<i>","i":99,"p":"x"},"played":1e99,"extra":"<script>alert(1)</script>"}';
  const h = page({ store: { [KEY]: hostile } }, 3);
  assert.deepStrictEqual(ST(h.L), { v: 1, seen: { f02: 5 }, days: { 3: { s: 2, p: '1100000' } }, cur: null, played: 0 });
  assert.deepStrictEqual(JSON.parse(h.w.localStorage.getItem(KEY)), ST(h.L), 'the cleaned value is written back');
  h.L.open('book');
  el(h.w, 'lrn-book-see').click();
  h.L.open('daily');
  const html = el(h.w, 's-learn').innerHTML + el(h.w, 's-book').innerHTML + el(h.w, 'lrn-welcome').innerHTML + el(h.w, 'lrn-done').innerHTML;
  assert.ok(!/onerror|<script|alert\(1\)|<b>x/.test(html), 'no stored markup reached the page');
  assert.strictEqual(h.w.document.querySelectorAll('#s-learn [onerror], #s-book [onerror], #s-learn script, #s-book script').length, 0);
  assert.deepStrictEqual(h.w.__errors, []);
  /* a half-played round that does not add up is dropped; one whose day is already finished too */
  [{ n: 1, i: 3, p: '11' }, { n: 1, i: 7, p: '1111111' }, { n: 0, i: 0, p: '' }, { n: 1.5, i: 0, p: '' }, { n: 4, i: 2, p: '11' }].forEach((cur, k) => {
    const days = k === 4 ? { 4: { s: 3, p: '1110000' } } : {};
    const { L } = page({ store: { [KEY]: JSON.stringify({ v: 1, seen: {}, days, cur, played: 0 }) } });
    assert.strictEqual(ST(L).cur, null, 'cur ' + JSON.stringify(cur));
  });
  /* only the newest sixty results are kept */
  const many = {};
  for (let n = 1; n <= 80; n++) many[n] = { s: 7, p: '1111111' };
  const m = page({ store: { [KEY]: JSON.stringify({ v: 1, seen: {}, days: many, cur: null, played: 80 }) } });
  const kept = Object.keys(ST(m.L).days).map(Number).sort((a, b) => a - b);
  assert.strictEqual(kept.length, 60);
  assert.strictEqual(kept[0], 21);
  assert.strictEqual(kept[59], 80);
  /* a clean value is left alone */
  const clean = JSON.stringify({ v: 1, seen: { f01: 2 }, days: { 2: { s: 3, p: '1110000' } }, cur: { n: 3, i: 2, p: '10' }, played: 4 });
  const k = page({ store: { [KEY]: clean } });
  assert.strictEqual(k.w.localStorage.getItem(KEY), clean);
  assert.deepStrictEqual(ST(k.L), JSON.parse(clean));
});

test('6c. the game writes only its own key, and only through the page\'s storage helpers', () => {
  const { w, facts } = page();
  const keys = [], proto = w.Storage.prototype, orig = proto.setItem;
  proto.setItem = function (k, v) { keys.push(k); return orig.call(this, k, v); };
  el(w, 'lrn-w-btn').click();
  playRound(w, facts, '1010101');
  el(w, 'lrn-tobook').click();
  el(w, 'lrn-book-themes').querySelector('button').click();
  assert.ok(keys.length >= 7);
  assert.deepStrictEqual(Array.from(new Set(keys)), [KEY]);
  assert.strictEqual(w.eval('typeof storeGet + typeof storeSet + typeof storeDel'), 'functionfunctionfunction');
});

test('6d. two windows on the same stored value: the one opened earlier never writes over what the other saved, and erased data does not come back', () => {
  /* both windows open on one half-played round. Each page here has its own storage, so "the other tab wrote" is
     done by copying its value across, with the storage event (what a browser sends) or without it (a sleeping tab) */
  const half = JSON.stringify({ v: 1, seen: { f01: 1 }, days: {}, cur: { n: 1, i: 3, p: '101' }, played: 0 });
  const twin = () => [page({ store: { [KEY]: half } }), page({ store: { [KEY]: half } })];
  const finish = B => { el(B.w, 'lrn-w-btn').click(); for (let i = 3; i < 7; i++) { tap(B.w, B.facts, true); el(B.w, 'lrn-next').click(); } return B.w.localStorage.getItem(KEY); };
  const result = { 1: { s: 6, p: '1011111' } };
  const told = (A, value) => { A.w.localStorage.setItem(KEY, value); A.w.dispatchEvent(new A.w.StorageEvent('storage', { key: KEY, newValue: value })); };

  /* A is asleep and hears nothing: pressing the card still opens the spellbook, and writes nothing */
  { const [A, B] = twin(), done = finish(B);
    assert.deepStrictEqual(JSON.parse(done).days, result);
    assert.strictEqual(JSON.parse(done).cur, null);
    A.w.localStorage.setItem(KEY, done);
    assert.strictEqual(text(A.w, 'lrn-w-btn'), 'Play brew No. 1', 'the label is out of date');
    el(A.w, 'lrn-w-btn').click();
    assert.ok(on(A.w, 's-book'), 'the brew is done, so the button opens the spellbook');
    assert.strictEqual(A.w.localStorage.getItem(KEY), done, 'nothing was written over the other window\'s result');
    assert.strictEqual(text(A.w, 'lrn-book-todaytext'), 'Brew No. 1: 6 of 7');
    assert.deepStrictEqual(A.w.__errors, []); }

  /* a round begun some other way from the same stale window is practice, and the saved result stands */
  { const [A, B] = twin(), done = finish(B);
    A.w.localStorage.setItem(KEY, done);
    A.L.open('daily');
    assert.strictEqual(text(A.w, 'lrn-label'), 'Brew No. 1, practice');
    playRound(A.w, A.facts, '0000000');
    const after = JSON.parse(A.w.localStorage.getItem(KEY));
    assert.deepStrictEqual(after.days, result, 'the first finish is still the saved one');
    assert.strictEqual(after.cur, null, 'and the half-played round did not come back');
    assert.ok(!shown(A.w, 'lrn-copy'), 'what is on screen is not offered as the saved result');
    assert.strictEqual(text(A.w, 'lrn-score'), '0 of 7'); }

  /* A hears it: the label changes by itself, nothing is pressed */
  { const [A, B] = twin(), done = finish(B);
    told(A, done);
    assert.strictEqual(text(A.w, 'lrn-w-btn'), 'Brew No. 1: 6 of 7. Open my spellbook');
    assert.strictEqual(text(A.w, 'lrn-d-btn'), 'Brew No. 1: 6 of 7. Open my spellbook');
    assert.deepStrictEqual(ST(A.L).days, result);
    /* another key changing is none of its business */
    const [C, D] = twin(), doneD = finish(D);
    C.w.localStorage.setItem(KEY, doneD);
    C.w.dispatchEvent(new C.w.StorageEvent('storage', { key: 'bestday.v1.plan' }));
    assert.strictEqual(text(C.w, 'lrn-w-btn'), 'Play brew No. 1', 'an event for another key is ignored');
    /* an event that is not a storage event at all (no key) is ignored too */
    C.w.dispatchEvent(new C.w.Event('storage'));
    assert.strictEqual(text(C.w, 'lrn-w-btn'), 'Play brew No. 1'); }

  /* erased in the other window, by key and by clearing everything: nothing comes back when this one is used */
  for (const key of [KEY, null]) {
    const [A, B] = twin(), done = finish(B);
    told(A, done);
    assert.ok(/Open my spellbook/.test(text(A.w, 'lrn-w-btn')));
    A.w.localStorage.removeItem(KEY);
    A.w.dispatchEvent(new A.w.StorageEvent('storage', { key }));
    assert.strictEqual(text(A.w, 'lrn-w-btn'), 'Play brew No. 1', 'the label follows the erase (' + key + ')');
    assert.deepStrictEqual(ST(A.L), { v: 1, seen: {}, days: {}, cur: null, played: 0 });
    el(A.w, 'lrn-w-btn').click();
    tap(A.w, A.facts, true);
    const kept = JSON.parse(A.w.localStorage.getItem(KEY));
    assert.deepStrictEqual(kept.days, {}, 'no result came back (' + key + ')');
    assert.strictEqual(Object.keys(kept.seen).length, 1, 'only the claim just answered is kept');
    assert.strictEqual(kept.played, 0);
    assert.deepStrictEqual(kept.cur, { n: 1, i: 1, p: '1' });
  }

  /* looking at the tab again takes what is stored, but never from under a round on screen */
  { const [A, B] = twin(), done = finish(B);
    A.w.localStorage.setItem(KEY, done);
    A.w.document.dispatchEvent(new A.w.Event('visibilitychange'));
    assert.strictEqual(text(A.w, 'lrn-w-btn'), 'Brew No. 1: 6 of 7. Open my spellbook');
    const [C, D] = twin(), doneD = finish(D);
    el(C.w, 'lrn-w-btn').click();
    assert.strictEqual(text(C.w, 'lrn-count'), 'Claim 4 of 7');
    C.w.localStorage.setItem(KEY, doneD);
    C.w.document.dispatchEvent(new C.w.Event('visibilitychange'));
    assert.deepStrictEqual(ST(C.L).days, {}, 'a round on screen is left alone');
    assert.strictEqual(text(C.w, 'lrn-count'), 'Claim 4 of 7');
    /* the storage event does reach it: the round carries on as practice and the saved result stands */
    C.w.dispatchEvent(new C.w.StorageEvent('storage', { key: KEY, newValue: doneD }));
    assert.deepStrictEqual(ST(C.L).days, result);
    for (let i = 3; i < 7; i++) { tap(C.w, C.facts, false); el(C.w, 'lrn-next').click(); }
    assert.strictEqual(text(C.w, 'lrn-score'), '2 of 7');
    assert.deepStrictEqual(JSON.parse(C.w.localStorage.getItem(KEY)).days, result, 'the first finish stays the saved one');
    assert.ok(!shown(C.w, 'lrn-copy'));
    assert.deepStrictEqual(C.w.__errors, []); }

  /* blocked storage: memory is the only copy and is never replaced by what cannot be read */
  { const { w, L, facts } = page({ throwStorage: true });
    el(w, 'lrn-w-btn').click();
    playRound(w, facts, '1110111');
    w.dispatchEvent(new w.StorageEvent('storage', { key: KEY }));
    w.dispatchEvent(new w.StorageEvent('storage', { key: null }));
    w.document.dispatchEvent(new w.Event('visibilitychange'));
    assert.strictEqual(ST(L).days[1].s, 6, 'the round is still there');
    assert.strictEqual(text(w, 'lrn-w-btn'), 'Brew No. 1: 6 of 7. Open my spellbook');
    el(w, 'lrn-w-btn').click();
    assert.ok(on(w, 's-book'));
    assert.deepStrictEqual(w.__errors, []); }
});

test('6e. a record from a newer build is left alone: not deleted, not written over; the game plays from memory; Erase my data clears it', () => {
  const newer = JSON.stringify({ v: 2, seen: { f01: 1 }, days: { 1: { s: 7, p: '1111111' } }, cur: null, played: 9, extra: { future: true } });
  const { w, L, facts } = page({ store: { [KEY]: newer } });
  assert.strictEqual(w.localStorage.getItem(KEY), newer, 'kept on load');
  assert.deepStrictEqual(ST(L), { v: 1, seen: {}, days: {}, cur: null, played: 0 }, 'it cannot be read here, so memory starts empty');
  assert.strictEqual(text(w, 'lrn-w-btn'), 'Play brew No. 1');
  el(w, 'lrn-w-btn').click();
  playRound(w, facts, '1010101');
  assert.strictEqual(text(w, 'lrn-score'), '4 of 7', 'a whole round plays');
  assert.strictEqual(w.localStorage.getItem(KEY), newer, 'and nothing is written over the newer record');
  el(w, 'lrn-tobook').click();
  assert.strictEqual(text(w, 'lrn-book-count'), '7 of 70 pages', 'the spellbook works from memory');
  /* looking again, or the key changing under it, neither empties the memory nor touches the record */
  w.document.dispatchEvent(new w.Event('visibilitychange'));
  w.dispatchEvent(new w.StorageEvent('storage', { key: KEY, newValue: newer }));
  w.dispatchEvent(new w.StorageEvent('storage', { key: null }));
  assert.strictEqual(ST(L).days[1].s, 4);
  assert.strictEqual(w.localStorage.getItem(KEY), newer);
  el(w, 'lrn-book-back').click();
  el(w, 'lrn-again').click();
  playRound(w, facts, '1111111');
  assert.strictEqual(w.localStorage.getItem(KEY), newer, 'a replay writes nothing either');
  assert.strictEqual(ST(L).played, 2, 'but it is counted in memory');
  /* any higher version counts as newer; a lower or odd one is junk and goes */
  [3, 99, 2.5].forEach(v => {
    const raw = JSON.stringify({ v, seen: {}, days: {} });
    const x = page({ store: { [KEY]: raw } });
    assert.strictEqual(x.w.localStorage.getItem(KEY), raw, 'v ' + v + ' kept');
    assert.deepStrictEqual(x.w.__errors, []);
  });
  ['{"v":0,"seen":{}}', '{"v":"2","seen":{}}', '{"v":-1}', '{"v":null}'].forEach(raw => {
    const x = page({ store: { [KEY]: raw } });
    assert.strictEqual(x.w.localStorage.getItem(KEY), null, raw + ' is junk and goes');
  });
  /* Erase my data is the person's own word: it clears the newer record too, and the game saves again afterwards */
  w.eval('reset()');
  assert.strictEqual(w.localStorage.getItem(KEY), null);
  assert.deepStrictEqual(ST(L), { v: 1, seen: {}, days: {}, cur: null, played: 0 });
  L.open('theme:focus');                          // a way in that does not read storage first: the erase itself must have cleared the "newer" state
  tap(w, facts, true);
  assert.strictEqual(JSON.parse(w.localStorage.getItem(KEY)).v, 1, 'it writes its own record again');
  w.eval("go('s-welcome')");
  el(w, 'lrn-w-btn').click();
  assert.ok(on(w, 's-learn'), 'and the card works as before');
  /* Learn.reset on its own does the same */
  const y = page({ store: { [KEY]: newer } });
  y.L.reset();
  assert.strictEqual(y.w.localStorage.getItem(KEY), null);
  [w, y.w].forEach(x => assert.deepStrictEqual(x.__errors, []));
});

/* ---------- 7. reset ---------- */
test('7. Reset wipes the key and the in-memory state, and the game is registered with the page\'s hooks', () => {
  const { w, L, facts } = page();
  assert.ok(w.eval('RESET_HOOKS.length') >= 1 && w.eval('GO_HOOKS.length') >= 1, 'hooks registered');
  el(w, 'lrn-w-btn').click();
  playRound(w, facts, '1111000');
  L.open('theme:habits');
  tap(w, facts, true);
  assert.ok(w.localStorage.getItem(KEY));
  assert.ok(Object.keys(ST(L).seen).length > 7);
  w.eval('reset()');
  assert.strictEqual(w.localStorage.getItem(KEY), null, 'the key is gone');
  assert.deepStrictEqual(ST(L), { v: 1, seen: {}, days: {}, cur: null, played: 0 }, 'the memory is gone');
  assert.ok(on(w, 's-welcome'));
  assert.strictEqual(text(w, 'lrn-w-btn'), 'Play brew No. 1');
  L.open('book');
  assert.strictEqual(text(w, 'lrn-book-count'), '0 of 70 pages');
  /* Learn.reset on its own does the same */
  el(w, 'lrn-book-back').click();
  el(w, 'lrn-w-btn').click();
  tap(w, facts, true);
  L.reset();
  assert.strictEqual(w.localStorage.getItem(KEY), null);
  assert.deepStrictEqual(ST(L), { v: 1, seen: {}, days: {}, cur: null, played: 0 });
});

/* ---------- 8. isolation ---------- */
test('8. the game never changes S, the questions, the score or the plan', () => {
  const answers = { wake: 'up at 7, slept 7h', keystone: 'Finish the report draft', freeHours: '4', obstacles: 'youtube', peakTime: 'morning', avoiding: 'email', feeling: 'calm' };
  const probe = w => J(w, `(() => { const A = ${JSON.stringify(answers)}; const sig = extractSignals(A, []); const score = computeScore(sig, []); return { sig, score, tasks: buildTasks(sig, A) }; })()`);
  const snap = w => { const s = J(w, 'S'); delete s.scanRun; return s; };     // go() counts screen changes in scanRun; nothing else may move

  const never = page(), played = page();
  const before = snap(played.w);
  el(played.w, 'lrn-w-btn').click();
  playRound(played.w, played.facts, '1011010');
  played.L.open('theme:planning');
  for (let i = 0; i < 7; i++) { tap(played.w, played.facts, i % 3 !== 0); el(played.w, 'lrn-next').click(); }
  played.L.open('book');
  el(played.w, 'lrn-book-see').click();
  el(played.w, 'lrn-copy').click();
  played.L.back(); played.L.back(); played.L.back();
  assert.ok(on(played.w, 's-welcome'));
  assert.deepStrictEqual(snap(played.w), before, 'S is exactly as it was');
  assert.deepStrictEqual(snap(played.w), snap(never.w), 'and the same as on a page where the game was never opened');
  assert.deepStrictEqual(Object.keys(J(played.w, 'S')).sort(), Object.keys(J(never.w, 'S')).sort(), 'S has no new keys');

  for (const w of [never.w, played.w]) w.eval('startQuestions()');
  assert.deepStrictEqual(J(played.w, 'S.questions'), J(played.w, 'CORE_7'), 'the skip path still gives the seven core questions');
  assert.deepStrictEqual(J(never.w, 'S.questions'), J(played.w, 'S.questions'));
  assert.deepStrictEqual(probe(played.w), probe(never.w), 'signals, score and tasks are identical');
  assert.deepStrictEqual(Object.keys(J(played.w, 'S')).sort(), Object.keys(J(never.w, 'S')).sort());
  assert.deepStrictEqual(played.w.__errors, []);
});

/* ---------- 9. sharing ---------- */
test('9. share text: four lines, in order, with no name, answers or claims', () => {
  const { w, L, facts } = page();
  assert.strictEqual(L.shareText(1), '', 'nothing to share before the round is played');
  el(w, 'lrn-w-btn').click();
  playRound(w, facts, '1101110');
  const t = L.shareText(1), lines = t.split('\n');
  assert.strictEqual(lines.length, 4);
  assert.strictEqual(lines[0], 'BestDay · Fact or hocus pocus? No. 1');
  assert.strictEqual(lines[1], '5/7 ' + [RIGHT, RIGHT, OPEN, RIGHT, RIGHT, RIGHT, OPEN].join(''));
  assert.strictEqual(lines[2], 'Hocus pocus, find your focus.');
  assert.strictEqual(lines[3], w.eval('SITE.url'));
  assert.ok(!t.endsWith('\n') && !t.includes('\r'));
  Array.from(L.roundFor(1)).forEach(id => { const f = facts.find(x => x.id === id); assert.ok(!t.includes(f.claim) && !t.includes(id) && !t.includes(f.src)); });
  assert.strictEqual(L.shareText(2), '', 'no result for a day not played');
  assert.strictEqual(L.shareText(1), L.shareText('1'));
  /* the page's SITE decides the address */
  w.eval("SITE.url = 'https://example.org/x'");
  assert.strictEqual(L.shareText(1).split('\n')[3], 'https://example.org/x');
});

test('9b. Copy my result: the clipboard when there is one, otherwise a selected read-only box; never a share sheet', async () => {
  const a = page();
  el(a.w, 'lrn-w-btn').click();
  playRound(a.w, a.facts, '1111111');
  let got = null, shared = 0;
  Object.defineProperty(a.w.navigator, 'clipboard', { configurable: true, value: { writeText: async t => { got = t; } } });
  Object.defineProperty(a.w.navigator, 'share', { configurable: true, value: () => { shared++; } });
  el(a.w, 'lrn-copy').click();
  await new Promise(r => setTimeout(r, 10));
  assert.strictEqual(got, a.L.shareText(1));
  assert.strictEqual(text(a.w, 'lrn-live'), 'Copied.');
  assert.ok(!shown(a.w, 'lrn-share'), 'no box when the clipboard worked');
  assert.strictEqual(shared, 0, 'no share sheet');
  /* a clipboard that refuses falls back to the box */
  const b = page();
  el(b.w, 'lrn-w-btn').click();
  playRound(b.w, b.facts, '0101010');
  Object.defineProperty(b.w.navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } });
  el(b.w, 'lrn-copy').click();
  await new Promise(r => setTimeout(r, 10));
  assert.ok(shown(b.w, 'lrn-share'));
  assert.strictEqual(el(b.w, 'lrn-share').value, b.L.shareText(1));
  /* no clipboard at all */
  const c = page();
  el(c.w, 'lrn-w-btn').click();
  playRound(c.w, c.facts, '1010101');
  assert.strictEqual(c.w.navigator.clipboard, undefined, 'jsdom has no clipboard');
  el(c.w, 'lrn-copy').click();
  const ta = el(c.w, 'lrn-share');
  assert.ok(shown(c.w, 'lrn-share') && ta.readOnly, 'a read-only box');
  assert.strictEqual(ta.value, c.L.shareText(1));
  assert.strictEqual(ta.selectionStart, 0);
  assert.strictEqual(ta.selectionEnd, ta.value.length, 'the text is selected');
  assert.strictEqual(c.w.document.activeElement, ta);
  assert.strictEqual(text(c.w, 'lrn-share-hint'), 'Select and copy');
  assert.ok(shown(c.w, 'lrn-share-hint'));
  assert.strictEqual(text(c.w, 'lrn-live'), 'Select and copy');
  assert.strictEqual(el(c.w, 's-learn').querySelectorAll('a').length, 0, 'no link anywhere in the game');
});

test('9c. Copy my result shows a person that it worked: a visible line that needs no timer and goes when the result is drawn again; the announcement stays', async () => {
  const a = page();
  el(a.w, 'lrn-w-btn').click();
  playRound(a.w, a.facts, '1111111');
  assert.ok(!shown(a.w, 'lrn-copied'), 'nothing before the button is pressed');
  let got = null;
  Object.defineProperty(a.w.navigator, 'clipboard', { configurable: true, value: { writeText: async t => { got = t; } } });
  el(a.w, 'lrn-copy').click();
  await new Promise(r => setTimeout(r, 10));
  assert.strictEqual(got, a.L.shareText(1));
  assert.ok(shown(a.w, 'lrn-copied'), 'a line a sighted person can see');
  assert.ok(/^Copied\./.test(text(a.w, 'lrn-copied')));
  assert.ok(!el(a.w, 'lrn-copied').closest('.lrn-sr') && !/lrn-sr/.test(el(a.w, 'lrn-copied').className), 'not the screen-reader-only node');
  assert.ok(el(a.w, 'lrn-copy').compareDocumentPosition(el(a.w, 'lrn-copied')) & 4, 'under the buttons');
  assert.ok(!shown(a.w, 'lrn-share-hint') && !shown(a.w, 'lrn-share'), 'and no box to select from');
  assert.strictEqual(text(a.w, 'lrn-live'), 'Copied.', 'still announced');
  assert.strictEqual(text(a.w, 'lrn-copy'), 'Copy my result', 'the button keeps its name');
  /* drawn again (spellbook and Back): the line is gone */
  el(a.w, 'lrn-tobook').click();
  el(a.w, 'lrn-book-back').click();
  assert.ok(shown(a.w, 'lrn-result') && !shown(a.w, 'lrn-copied'));

  /* a clipboard that refuses: the box and "Select and copy" are what a person sees, not "Copied" */
  const b = page();
  el(b.w, 'lrn-w-btn').click();
  playRound(b.w, b.facts, '0101010');
  Object.defineProperty(b.w.navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } });
  el(b.w, 'lrn-copy').click();
  await new Promise(r => setTimeout(r, 10));
  assert.ok(shown(b.w, 'lrn-share') && shown(b.w, 'lrn-share-hint') && !shown(b.w, 'lrn-copied'));

  /* no clipboard, but the page may copy a selection: "Copied" instead of the hint */
  const c = page();
  el(c.w, 'lrn-w-btn').click();
  playRound(c.w, c.facts, '1010101');
  c.w.document.execCommand = () => true;
  el(c.w, 'lrn-copy').click();
  assert.ok(shown(c.w, 'lrn-copied') && !shown(c.w, 'lrn-share-hint'), 'copied from the box');
  assert.strictEqual(text(c.w, 'lrn-live'), 'Copied.');
  /* and when it cannot, the hint says what to do and nothing says it worked */
  const d = page();
  el(d.w, 'lrn-w-btn').click();
  playRound(d.w, d.facts, '1010101');
  d.w.document.execCommand = () => false;
  el(d.w, 'lrn-copy').click();
  assert.ok(!shown(d.w, 'lrn-copied') && shown(d.w, 'lrn-share-hint'));
  assert.strictEqual(text(d.w, 'lrn-live'), 'Select and copy');
  [a, b, c, d].forEach(x => assert.deepStrictEqual(x.w.__errors, []));
});

/* ---------- 10. plan science ---------- */
test('10. Learn.science: a line of at most 110 characters for eleven plan tags, none for stretch or anything else, a task title can take the line away or swap it, shown under a plan task', () => {
  const { w, L, facts } = page();
  const { plan } = seedFile();
  const tags = ['anchor', 'recovery', 'defense', 'keystone', 'avoidance', 'support', 'win', 'close', 'body', 'rest', 'practice'];
  assert.deepStrictEqual(Object.keys(plan).filter(t => t !== 'stretch').sort(), tags.slice().sort(), 'the seed maps these eleven tags to a fact (it may still list stretch; the page shows that tag no line)');
  const sciOf = id => facts.find(f => f.id === id).sci;      // the lines are read from the facts, never written out here
  tags.forEach(tag => {
    const s = L.science(tag);
    assert.ok(typeof s === 'string' && s.length > 0 && s.length <= 110, tag + ' line');
    assert.strictEqual(s, sciOf(plan[tag]), tag + ' shows the line of ' + plan[tag]);
    assert.ok(/\(.+ \d{4}\)\.$/.test(s), tag + ' ends with a named source and year');
  });
  ['nonsense', '', 'constructor', '__proto__', 'toString', 'hasOwnProperty', 'Keystone', ' keystone', null, undefined, 7, {}, ['keystone']].forEach(t => assert.strictEqual(L.science(t), null, String(t)));

  /* stretch has no line, with a title or without one */
  assert.strictEqual(L.science('stretch'), null);
  assert.strictEqual(L.science('stretch', 'Stretch block: take the keystone one step past "done"'), null);
  /* the title takes a line away or swaps it, for the tasks one tag names loosely */
  const TELL = 'Tell someone you need one protected block and say the exact time out loud';
  const DUMP = 'Two-minute brain dump before the deep block, then start';
  const BED = 'One tiny win: make the bed, or clear one surface';
  assert.strictEqual(L.science('defense', TELL), null, 'asking a person for a block: no line');
  assert.strictEqual(L.science('defense', DUMP), sciOf('p06'), 'a brain dump: the unfinished-task line');
  assert.strictEqual(L.science('defense', DUMP), L.science('close'), 'the same line the closing task carries');
  assert.strictEqual(L.science('win', BED), null, 'making the bed: no line');
  /* every other title keeps the tag's line */
  ['Phone in another room before the deep block', 'Log out of Instagram before the deep block', 'Put Steam out of reach before the deep block', 'Close every streaming tab before the deep block'].forEach(t => assert.strictEqual(L.science('defense', t), sciOf(plan.defense), t));
  assert.strictEqual(L.science('win', 'One tiny win: finish something small you have been leaving half-done'), sciOf(plan.win));
  /* "Tell someone" must start the title; the other two may sit anywhere in it; case and the space around the title do not matter */
  assert.strictEqual(L.science('defense', 'Remember to tell someone about the block'), sciOf(plan.defense), 'only a title that starts with it');
  assert.strictEqual(L.science('defense', '  TELL SOMEONE you need a block '), null);
  assert.strictEqual(L.science('defense', 'A short Brain Dump first'), sciOf('p06'));
  assert.strictEqual(L.science('win', 'Make The Bed, then one more thing'), null);
  /* and each only for its own tag */
  assert.strictEqual(L.science('keystone', TELL), sciOf(plan.keystone));
  assert.strictEqual(L.science('keystone', DUMP), sciOf(plan.keystone));
  assert.strictEqual(L.science('anchor', BED), sciOf(plan.anchor));
  assert.strictEqual(L.science('close', 'Tell someone you are done'), sciOf(plan.close));
  assert.strictEqual(L.science('win', TELL), sciOf(plan.win));
  assert.strictEqual(L.science('defense', BED), sciOf(plan.defense));
  /* no title, or one that is not text: the tag's line, as before (and still none for stretch) */
  [undefined, null, '', '   ', 7, {}, ['Tell someone'], true].forEach(t => {
    assert.strictEqual(L.science('defense', t), sciOf(plan.defense), String(t));
    assert.strictEqual(L.science('win', t), sciOf(plan.win), String(t));
    assert.strictEqual(L.science('stretch', t), null, String(t));
  });

  /* a rendered plan: the line sits under the keystone task's "why" */
  const answers = { wake: 'up at 7, slept 7h', keystone: 'Finish the report draft', freeHours: '4', obstacles: 'youtube', peakTime: 'morning', avoiding: 'email', feeling: 'calm' };
  w.eval(`S.answers = ${JSON.stringify(answers)}; S.sig = extractSignals(S.answers, []); S.score = computeScore(S.sig, []); S.tasks = buildTasks(S.sig, S.answers); go('s-preview')`);
  const tasks = J(w, 'S.tasks'), cards = Array.from(w.document.querySelectorAll('#prevTasks .task'));
  assert.strictEqual(cards.length, tasks.length);
  tasks.forEach((t, i) => {
    const sci = cards[i].querySelector('.sci'), want = L.science(t.tag, t.title);
    if (want) {
      assert.ok(sci, t.tag + ' task shows a study line');
      assert.strictEqual(sci.textContent, want);
      const why = cards[i].querySelector('.wy');
      assert.ok(why && (why.compareDocumentPosition(sci) & 4), 'under the task\'s why, not above it');
      assert.strictEqual(sci.querySelector('a'), null, 'not a link');
    } else assert.strictEqual(sci, null);
  });
  const key = tasks.findIndex(t => t.tag === 'keystone');
  assert.strictEqual(cards[key].querySelector('.sci').textContent, L.science('keystone'));
  assert.ok(tasks.filter(t => L.science(t.tag, t.title)).length >= 4, 'several tasks carry a study line');
  assert.deepStrictEqual(J(w, 'S.tasks'), tasks, 'showing the line changes no task');
  /* the four titles that matter, through the page itself: the core hands each task's title to Learn.science */
  const mk = (tag, title) => ({ time: 'Anytime', title, why: 'Because.', weight: 10, tag });
  const set = [mk('defense', TELL), mk('defense', DUMP), mk('win', BED), mk('stretch', 'Stretch block: take the keystone one step past "done"'), mk('defense', 'Phone in another room before the deep block'), mk('win', 'One tiny win: finish something small you have been leaving half-done')];
  w.eval(`S.tasks = ${JSON.stringify(set)}; go('s-preview')`);
  const lines = Array.from(w.document.querySelectorAll('#prevTasks .task')).map(c => { const s = c.querySelector('.sci'); return s ? s.textContent : null; });
  assert.deepStrictEqual(lines, [null, sciOf('p06'), null, null, sciOf(plan.defense), sciOf(plan.win)], 'the study line follows the task, not only its tag (the core must pass the title)');
  assert.deepStrictEqual(w.__errors, []);
});

test('10b. the round screen ends with the general-information line on every view, as the spellbook does', () => {
  const { w, facts } = page();
  const LINE = 'General information, not medical or professional advice.';
  el(w, 'lrn-w-btn').click();
  const notes = () => Array.from(el(w, 's-learn').querySelectorAll('.lrn-note'));
  assert.strictEqual(notes().length, 1, 'one line on the round screen');
  const note = notes()[0];
  assert.strictEqual(note.textContent, LINE);
  assert.strictEqual(el(w, 's-book').querySelector('.lrn-note').textContent, LINE, 'the same words as the spellbook');
  const visible = () => !note.hidden && !note.closest('[hidden]');
  assert.ok(visible(), 'on the first claim');
  assert.ok((el(w, 'lrn-play').compareDocumentPosition(note) & 4) && (el(w, 'lrn-result').compareDocumentPosition(note) & 4), 'at the foot, after the claim and the result');
  assert.ok(!note.closest('#lrn-play') && !note.closest('#lrn-result'), 'outside the parts that change');
  tap(w, facts, true);
  assert.ok(visible() && shown(w, 'lrn-verdict'), 'under a verdict, where the explanation is read');
  el(w, 'lrn-next').click();
  for (let i = 1; i < 7; i++) { tap(w, facts, true); el(w, 'lrn-next').click(); }
  assert.ok(shown(w, 'lrn-result') && visible(), 'and under the result');
  assert.ok(el(w, 'lrn-themes').compareDocumentPosition(note) & 4, 'after the last button');
  assert.deepStrictEqual(w.__errors, []);
});

run();
