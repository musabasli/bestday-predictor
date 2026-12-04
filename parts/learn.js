/* ============================================================
   FACT OR HOCUS POCUS? A daily round of seven claims, a spellbook that
   keeps what the person learned, and a share line with no personal data.
   One top-level name (Learn). It reads LEARN_FACTS (learn-facts.js) and the core
   helpers of the page, never writes to S, and calls no
   core function that changes state except go(). Nothing here counts down.
   ============================================================ */
const Learn = (() => {
  'use strict';

  const KEY = 'bestday.v1.learn';
  const EPOCH = Date.UTC(2026, 10, 27);          // Brew No. 1 is 27 November 2026
  const DAY_MS = 86400000;
  const PER = 7;                                 // claims in a round
  const KEEP = 60;                               // saved results kept
  const MAX_N = 100000, MAX_PLAYED = 1000000, MAX_RAW = 20000;
  const RIGHT_MARK = '✦', OPEN_MARK = '○';

  const THEMES = [
    { id: 'focus', name: 'Focus' },
    { id: 'sleep', name: 'Sleep and energy' },
    { id: 'habits', name: 'Habits and motivation' },
    { id: 'planning', name: 'Planning and time' },
    { id: 'learning', name: 'Learning and the brain' },
  ];
  /* plan task tag -> the fact whose `sci` line is shown under that task. The stretch block has no line: the study
     on slower, harder practice is about learning, not about an extra block of work. A title can still take a line
     away or swap it (see science below), because one tag covers tasks that are not all the same thing. */
  const SCI = { anchor: 'f04', recovery: 's09', defense: 'h14', keystone: 'p07', avoidance: 'h12', support: 'f02', win: 'h09', close: 'p06', body: 's14', rest: 's15', practice: 'l02' };
  /* seven brew names for scores 0 to 7: 0 and 1 share the first, every one is kind */
  const BREWS = [
    { name: 'First Bubbles', line: 'Every cauldron starts here. Each page you just read is yours now.' },
    { name: 'Curious Cauldron', line: 'The tricky ones stick best. Look at what surprised you.' },
    { name: 'Fireside Simmer', line: 'Plenty of surprises in this one, and plenty learned.' },
    { name: 'Honey and Sage', line: 'A steady, balanced brew.' },
    { name: 'Moonmilk Tonic', line: 'A strong pour, with a few new pages to keep.' },
    { name: 'Golden Draught', line: 'Almost spotless. One small page left to fill.' },
    { name: 'Starlight Elixir', line: 'Not one claim slipped past you.' },
  ];
  const CALLED = ['Sharp. The cauldron approves.', 'You read that one like a pro.', 'Nicely spotted. Keep that page.', 'My crystal ball agrees with you.', 'Good instincts. On we go.'];
  const NOT_THIS = ['Sneaky one. Now it is a page in your spellbook.', 'Tricky, and now you know.', 'Better to learn it here, with me.', 'Every surprise makes the spellbook stronger.', 'That one has caught many a witch.'];

  /* ---------- the facts ---------- */
  const FACTS = (typeof LEARN_FACTS !== 'undefined' && Array.isArray(LEARN_FACTS)) ? LEARN_FACTS.filter(f => f && typeof f.id === 'string') : [];
  const BY_ID = new Map(FACTS.map(f => [f.id, f]));
  const MYTHS = FACTS.filter(f => !f.truth).map(f => f.id);
  const TRUTHS = FACTS.filter(f => f.truth).map(f => f.id);
  const R = Math.max(1, Math.floor(FACTS.length / PER));   // days in one cycle: every fact once per cycle
  const THEME_NAME = {};
  THEMES.forEach(t => { THEME_NAME[t.id] = t.name; });
  const fact = id => BY_ID.get(id);

  /* ---------- the clock and the brew number ---------- */
  let clock = null;
  function nowDate() {
    try {
      if (clock) {
        const t = clock();
        const d = t && typeof t.getTime === 'function' ? new Date(t.getTime()) : new Date(t);
        if (!isNaN(d.getTime())) return d;
      }
    } catch (e) { /* use the real clock */ }
    return new Date();
  }
  /* whole local days since 27 November 2026, plus 1. Built from the local year, month and day
     through Date.UTC, so a daylight saving change cannot move it. Earlier dates give 1. */
  function dayNo(date) {
    let d = date == null ? nowDate() : (typeof date === 'number' ? new Date(date) : date);
    if (!d || typeof d.getFullYear !== 'function') d = nowDate();
    const y = d.getFullYear(), m = d.getMonth(), k = d.getDate();
    if (!isFinite(y) || !isFinite(m) || !isFinite(k)) return dayNo(nowDate());
    const n = Math.round((Date.UTC(y, m, k) - EPOCH) / DAY_MS) + 1;
    return n < 1 ? 1 : n;
  }
  function setClock(fn) { clock = typeof fn === 'function' ? fn : null; refreshEntries(); }

  /* ---------- the daily round: a pure function of the brew number ----------
     Each cycle of R days deals every fact once. Every round gets 3 or 4 myths. The facts
     that closed the previous cycle (its last two rounds) stay out of the new cycle's first round. */
  const rngOf = (...parts) => mulberry32(fnv1a(parts.join('|')));
  function shuffle(a, rng) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function longestRun(ids) {
    let best = 1, run = 1;
    for (let i = 1; i < ids.length; i++) {
      run = fact(ids[i]).truth === fact(ids[i - 1]).truth ? run + 1 : 1;
      if (run > best) best = run;
    }
    return best;
  }
  /* mix a round, and try not to let one verdict run four times in a row */
  function arrange(ids, rng) {
    let first = null;
    for (let t = 0; t < 16; t++) {
      const a = shuffle(ids.slice(), rng);
      if (longestRun(a) <= 3) return a;
      if (!first) first = a;
    }
    return first;
  }
  const bases = new Map(), cycles = new Map();
  function baseOf(c) {
    let b = bases.get(c);
    if (b) return b;
    const rng = rngOf('lrn', 'cycle', c);
    const myths = shuffle(MYTHS.slice(), rng), truths = shuffle(TRUTHS.slice(), rng);
    const per = Math.floor(MYTHS.length / R), extra = MYTHS.length - per * R;
    const m = new Array(R).fill(per);
    shuffle(Array.from({ length: R }, (_, k) => k), rng).slice(0, extra).forEach(k => { m[k]++; });
    const ms = [0], ts = [0];                      // where each round starts in the myth and truth stacks
    for (let r = 0; r < R; r++) { ms.push(ms[r] + m[r]); ts.push(ts[r] + PER - m[r]); }
    b = { myths, truths, m, ms, ts };
    bases.set(c, b);
    return b;
  }
  /* the facts of the last two rounds of cycle c (they depend on c alone) */
  function tailOf(c) {
    const b = baseOf(c), s = new Set();
    b.myths.slice(b.ms[R - 2]).forEach(id => s.add(id));
    b.truths.slice(b.ts[R - 2]).forEach(id => s.add(id));
    return s;
  }
  /* swap any fact of `avoid` out of the first `head` slots, into the middle rounds only,
     so the last two rounds of this cycle stay as they were dealt */
  function keepAway(stack, head, mid, avoid, rng) {
    for (let j = 0; j < head; j++) {
      if (!avoid.has(stack[j])) continue;
      const slots = [];
      for (let p = head; p < mid; p++) if (!avoid.has(stack[p])) slots.push(p);
      if (!slots.length) continue;
      const p = slots[Math.floor(rng() * slots.length)], t = stack[j];
      stack[j] = stack[p]; stack[p] = t;
    }
  }
  function roundsOf(c) {
    let rounds = cycles.get(c);
    if (rounds) return rounds;
    const b = baseOf(c), myths = b.myths.slice(), truths = b.truths.slice();
    if (c > 0 && R >= 3) {
      const avoid = tailOf(c - 1), rng = rngOf('lrn', 'seam', c);
      keepAway(myths, b.m[0], b.ms[R - 2], avoid, rng);
      keepAway(truths, PER - b.m[0], b.ts[R - 2], avoid, rng);
    }
    rounds = [];
    for (let r = 0; r < R; r++) {
      const ids = myths.slice(b.ms[r], b.ms[r + 1]).concat(truths.slice(b.ts[r], b.ts[r + 1]));
      rounds.push(arrange(ids, rngOf('lrn', 'order', c, r)));
    }
    cycles.set(c, rounds);
    return rounds;
  }
  function roundFor(n) {
    n = Math.floor(Number(n));
    if (!isFinite(n) || n < 1) n = 1;
    return roundsOf(Math.floor((n - 1) / R))[(n - 1) % R].slice();
  }

  /* ---------- what is kept: bestday.v1.learn ----------
     { v: 1, seen: { factId: lastSeenBrewNo }, days: { n: { s: score, p: 'seven 1/0 chars' } },
       cur: { n, i, p } or null, played: count }
     i is how many claims of the half-played round are answered; p holds one 1/0 for each of them. */
  const blank = () => ({ v: 1, seen: {}, days: {}, cur: null, played: 0 });
  const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const isInt = (x, lo, hi) => typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi;
  const ones = p => { let k = 0; for (let i = 0; i < p.length; i++) if (p[i] === '1') k++; return k; };
  let state = blank(), run = null, trail = [];
  let newer = false;      // the stored record was written by a newer build: leave it as it is, play from memory, save nothing
  let writable = true;    // the last save stuck. When storage is blocked, memory is the only copy and is never replaced

  function trimDays(days) {
    const old = Object.keys(days).sort((a, b) => b - a).slice(KEEP);
    old.forEach(k => { delete days[k]; });
    return old.length > 0;
  }
  /* every value read back is checked; anything that does not check out is dropped */
  function clean(d) {
    const out = blank();
    let dirty = false;
    if (isObj(d.seen)) {
      Object.keys(d.seen).forEach(k => {
        if (BY_ID.has(k) && isInt(d.seen[k], 1, MAX_N)) out.seen[k] = d.seen[k]; else dirty = true;
      });
    } else if (d.seen !== undefined) dirty = true;
    if (isObj(d.days)) {
      Object.keys(d.days).forEach(k => {
        const v = d.days[k];
        if (/^[1-9][0-9]{0,5}$/.test(k) && +k <= MAX_N && isObj(v) && typeof v.p === 'string' && /^[01]{7}$/.test(v.p) && v.s === ones(v.p)) out.days[k] = { s: v.s, p: v.p };
        else dirty = true;
      });
      if (trimDays(out.days)) dirty = true;
    } else if (d.days !== undefined) dirty = true;
    const c = d.cur;
    if (isObj(c) && isInt(c.n, 1, MAX_N) && isInt(c.i, 0, PER - 1) && typeof c.p === 'string' && /^[01]{0,6}$/.test(c.p) && c.p.length === c.i && !out.days[c.n]) out.cur = { n: c.n, i: c.i, p: c.p };
    else if (c !== undefined && c !== null) dirty = true;
    if (isInt(d.played, 0, MAX_PLAYED)) out.played = d.played; else if (d.played !== undefined) dirty = true;
    return { s: out, dirty };
  }
  function loadState() {
    newer = false;
    const raw = storeGet(KEY);
    if (raw == null) return blank();
    let d = null;
    try { if (typeof raw === 'string' && raw.length <= MAX_RAW) d = JSON.parse(raw); } catch (e) { d = null; }
    if (isObj(d) && typeof d.v === 'number' && d.v > 1) { newer = true; return blank(); }
    if (!isObj(d) || d.v !== 1) { storeDel(KEY); return blank(); }
    const c = clean(d);
    if (c.dirty) storeSet(KEY, JSON.stringify(c.s));
    return c.s;
  }
  function save() {
    if (newer) return;
    writable = storeSet(KEY, JSON.stringify(state));
  }
  /* another tab may have saved or erased since this one loaded, so take what is stored before deciding anything.
     A newer build's record keeps the memory this tab has; blocked storage keeps it too. A round that was begun as
     the saved one, whose day another tab has since finished, carries on as practice. */
  function reloadState() {
    if (!writable) return;
    const keep = state, fresh = loadState();
    state = newer ? keep : fresh;
    if (run && run.kind === 'daily' && state.days[run.n]) run.kind = 'replay';
  }
  /* Erase my data is the person's own word: it clears a newer build's record too, as the page does for its keys */
  function reset() {
    state = blank(); run = null; trail = [];
    newer = false; writable = true;
    storeDel(KEY);
    refreshEntries();
  }

  /* ---------- small DOM helpers (text only: nothing here builds markup from data) ---------- */
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  const setText = (id, t) => { const e = $(id); if (e) e.textContent = t; };
  const shown = (id, on) => { const e = $(id); if (e) e.hidden = !on; };
  const focusOn = id => { const e = $(id); if (e && typeof e.focus === 'function') e.focus(); };
  const announce = t => setText('lrn-live', t);
  const on = (id, fn) => { const e = $(id); if (e) e.addEventListener('click', fn); };
  function face(s) {
    const f = $('lrn-face');
    if (f) f.querySelectorAll('img').forEach(im => im.classList.toggle('lrn-on', im.dataset.s === s));
  }
  function settle(e) { if (e && !reducedMotion()) retrigger(e, 'lrn-settle'); }
  const currentScreen = () => { const e = document.querySelector('.screen.on'); return e ? e.id : null; };

  /* ---------- where Back goes ----------
     trail is a short history of the views the person came from: { id, run }. Opening a game screen
     from outside starts it with that screen. Moving to a view already in the trail steps back to
     it, so Back never loops, and the views of a practice or replay round are not kept. */
  const viewNow = () => { const id = currentScreen() || 's-welcome'; return { id, run: id === 's-learn' ? run : null }; };
  const sameView = (a, b) => a.id === b.id && a.run === b.run;
  const worthKeeping = v => v.id !== 's-learn' || !!(v.run && (v.run.kind === 'daily' || v.run.kind === 'saved'));
  function enter(id, nextRun) {
    const here = viewNow(), target = { id, run: id === 's-learn' ? nextRun : null };
    if (here.id !== 's-learn' && here.id !== 's-book') trail = [here];
    else if (!sameView(here, target)) {
      const k = trail.findIndex(v => sameView(v, target));
      if (k >= 0) trail = trail.slice(0, k);
      else if (worthKeeping(here)) trail.push(here);
    }
    go(id);
  }
  /* the entry button on each screen the game opens from: Back puts the keyboard there, as the Back button it came from is gone */
  const ENTRY = { 's-welcome': 'lrn-w-btn', 's-done': 'lrn-d-btn', 's-active': 'lrn-a-btn' };
  function back() {
    const v = trail.length ? trail.pop() : { id: 's-welcome', run: null };
    if (v.id === 's-learn' && v.run) { run = v.run; go('s-learn'); renderRun(); focusOn(run.view === 'result' ? 'lrn-score' : 'lrn-claim'); }
    else if (v.id === 's-book') { go('s-book'); renderBook(); focusOn('lrn-book-title'); }
    else { const id = v.id === 's-learn' ? 's-welcome' : v.id; go(id); focusOn(ENTRY[id]); }
  }

  /* ---------- a round on screen ----------
     run: { kind: 'daily' | 'replay' | 'practice' | 'saved', n, theme?, ids, i, p, view, last }
     view is 'claim', 'verdict' or 'result'. Only a daily round is kept between visits. */
  const labelOf = r => r.kind === 'practice' ? `${THEME_NAME[r.theme]}, practice` : r.kind === 'replay' ? `Brew No. ${r.n}, practice` : `Brew No. ${r.n}`;
  function startRun(r) {
    const next = Object.assign({ view: 'claim', last: null }, r);
    enter('s-learn', next);
    run = next;
    renderRun();
    focusOn('lrn-claim');
  }
  function startDaily() {
    reloadState();
    const t = dayNo();
    if (state.days[t]) { startRun({ kind: 'replay', n: t, ids: roundFor(t), i: 0, p: '' }); return; }
    const c = state.cur;
    if (c && c.n === t) { startRun({ kind: 'daily', n: t, ids: roundFor(t), i: c.i, p: c.p }); return; }
    state.cur = { n: t, i: 0, p: '' };
    save();
    startRun({ kind: 'daily', n: t, ids: roundFor(t), i: 0, p: '' });
  }
  /* seven facts of one theme: not yet seen first, then the ones seen longest ago */
  function practiceIds(theme) {
    const rng = rngOf('lrn', 'practice', theme, state.played, Object.keys(state.seen).length);
    return FACTS.filter(f => f.theme === theme)
      .map(f => ({ id: f.id, at: state.seen[f.id] || 0, r: rng() }))
      .sort((a, b) => a.at - b.at || a.r - b.r)
      .slice(0, PER).map(x => x.id);
  }
  function startPractice(theme) {
    if (!THEME_NAME[theme]) return;
    const ids = practiceIds(theme);
    if (ids.length < PER) return;
    startRun({ kind: 'practice', n: dayNo(), theme, ids, i: 0, p: '' });
  }
  function showSaved(n) {
    const r = state.days[n];
    if (!r) return;
    const next = { kind: 'saved', n, ids: roundFor(n), i: PER - 1, p: r.p, view: 'result', last: null };
    enter('s-learn', next);
    run = next;
    renderRun();
    focusOn('lrn-score');
  }

  function drawProg() {
    const items = $('lrn-prog').children;
    const now = run.view === 'claim' ? run.p.length : -1;
    for (let k = 0; k < PER; k++) {
      const li = items[k], done = k < run.p.length, ok = done && run.p[k] === '1';
      li.dataset.s = done ? (ok ? 'right' : 'not') : 'wait';
      li.children[0].textContent = done ? (ok ? RIGHT_MARK : OPEN_MARK) : String(k + 1);
      li.children[1].textContent = `Claim ${k + 1}: ` + (done ? (ok ? 'called it' : 'not this one') : 'waiting');
      if (k === now) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    }
  }
  function renderRun() {
    if (!run) return;
    setText('lrn-label', labelOf(run));
    drawProg();
    const res = run.view === 'result';
    shown('lrn-play', !res);
    shown('lrn-result', res);
    if (res) drawResult();
    else if (run.view === 'verdict') drawVerdict(false);
    else drawClaim();
  }
  function drawClaim() {
    setText('lrn-count', `Claim ${run.i + 1} of ${PER}`);
    setText('lrn-claim', fact(run.ids[run.i]).claim);
    shown('lrn-choices', true);
    shown('lrn-verdict', false);
    shown('lrn-how', run.i === 0 && (run.kind === 'daily' || run.kind === 'replay'));      // the help shows on the first claim of today's brew
    face('thinking');
  }
  function drawVerdict(fresh) {
    const f = fact(run.ids[run.i]), right = run.p[run.i] === '1', v = $('lrn-verdict');
    const word = f.truth ? 'Fact.' : 'Hocus pocus.', call = right ? 'You called it.' : 'Not this one.';
    v.dataset.r = right ? '1' : '0';
    setText('lrn-vword', word);
    setText('lrn-vcall', call);
    setText('lrn-why', f.why);
    setText('lrn-src', f.src);
    const pool = right ? CALLED : NOT_THIS;
    setText('lrn-remark', pool[(run.n + run.i) % pool.length]);
    setText('lrn-next', run.p.length >= PER ? 'See my brew' : 'Next claim');
    shown('lrn-choices', false);
    shown('lrn-how', false);
    shown('lrn-verdict', true);
    face(right ? 'delighted' : 'surprised');
    announce(`${word} ${call}`);
    if (fresh) { settle(v); settle($('lrn-prog').children[run.i]); }
    v.focus();
  }
  function drawResult() {
    const s = ones(run.p), b = BREWS[Math.max(0, s - 1)];
    setText('lrn-score', `${s} of ${PER}`);
    setText('lrn-brew', b.name);
    setText('lrn-brewline', b.line);
    const list = $('lrn-recap');
    list.textContent = '';
    run.ids.forEach((id, k) => {
      const f = fact(id), right = run.p[k] === '1', tap = right ? !!f.truth : !f.truth;
      const li = el('li', 'lrn-rc'), body = el('div', 'lrn-rbody'), mark = el('span', 'lrn-rmark', right ? RIGHT_MARK : OPEN_MARK);
      li.dataset.r = right ? '1' : '0';
      mark.setAttribute('aria-hidden', 'true');
      body.appendChild(el('p', 'lrn-rclaim', f.claim));
      body.appendChild(el('p', 'lrn-rans', `Answer: ${f.truth ? 'Fact' : 'Hocus pocus'}. You said: ${tap ? 'Fact' : 'Hocus pocus'}.`));
      body.appendChild(el('span', 'lrn-sr', right ? 'You called it.' : 'Not this one.'));
      li.appendChild(mark);
      li.appendChild(body);
      list.appendChild(li);
    });
    shown('lrn-copy', run.kind === 'daily' || run.kind === 'saved');
    shown('lrn-again', run.kind !== 'practice');
    shown('lrn-share', false);
    shown('lrn-share-hint', false);
    shown('lrn-copied', false);                      // the "Copied" line lasts until the result is drawn again
    face(s >= 5 ? 'delighted' : 'idle');
  }

  function answer(tapFact) {
    if (!run || run.view !== 'claim') return;
    const f = fact(run.ids[run.i]);
    run.last = { right: tapFact === !!f.truth };
    run.p += run.last.right ? '1' : '0';
    run.view = 'verdict';
    state.seen[f.id] = run.kind === 'practice' ? dayNo() : run.n;
    if (run.p.length >= PER) finishRun();
    else if (run.kind === 'daily') state.cur = { n: run.n, i: run.p.length, p: run.p };
    save();
    drawProg();
    drawVerdict(true);
  }
  /* the first finish of a day is the saved result; a replay or practice only adds to what was learned */
  function finishRun() {
    state.played = Math.min(MAX_PLAYED, state.played + 1);
    if (run.kind === 'daily') {
      if (!state.days[run.n]) { state.days[run.n] = { s: ones(run.p), p: run.p }; trimDays(state.days); }
      state.cur = null;
    }
  }
  function next() {
    if (!run || run.view !== 'verdict') return;
    if (run.p.length >= PER) { run.view = 'result'; renderRun(); focusOn('lrn-score'); return; }
    run.i = run.p.length;
    run.view = 'claim';
    renderRun();
    focusOn('lrn-claim');
  }
  function again() {
    if (!run || run.kind === 'practice') return;
    startRun({ kind: 'replay', n: run.n, ids: roundFor(run.n), i: 0, p: '' });
  }

  /* ---------- sharing ---------- */
  function shareText(n) {
    n = n == null ? dayNo() : Math.floor(Number(n));
    const r = state.days[n];
    if (!r) return '';
    const marks = r.p.split('').map(c => (c === '1' ? RIGHT_MARK : OPEN_MARK)).join('');
    const site = (typeof SITE === 'object' && SITE) || {};
    return [`${site.name || 'BestDay'} · Fact or hocus pocus? No. ${n}`, `${r.s}/${PER} ${marks}`, 'Hocus pocus, find your focus.', String(site.url || '')].join('\n');
  }
  function manualCopy(t) {
    const ta = $('lrn-share');
    if (!ta) return;
    ta.value = t;
    ta.hidden = false;
    shown('lrn-share-hint', true);
    ta.focus();
    ta.select();
    try { ta.setSelectionRange(0, t.length); } catch (e) { /* not every browser allows it */ }
    let ok = false;
    try { ok = typeof document.execCommand === 'function' && !!document.execCommand('copy'); } catch (e) { ok = false; }
    announce(ok ? 'Copied.' : 'Select and copy');
    shown('lrn-share-hint', !ok);                    // what a person sees: either "Copied" or what to do next
    shown('lrn-copied', ok);
  }
  function copyResult() {
    if (!run) return;
    const t = shareText(run.n);
    if (!t) return;
    const nav = window.navigator;
    let p, used = false;
    try {
      if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') { p = nav.clipboard.writeText(t); used = true; }
    } catch (e) { used = false; }
    if (!used) { manualCopy(t); return; }
    Promise.resolve(p).then(() => { announce('Copied.'); shown('lrn-copied', true); }, () => manualCopy(t));
  }

  /* ---------- the spellbook ---------- */
  /* the saved daily results, newest first: brew number, score and the seven marks. Read-only; open for a first week, folded after */
  function renderPast() {
    const nums = Object.keys(state.days).map(Number).sort((a, b) => b - a);
    const list = $('lrn-past-list');
    shown('lrn-past', nums.length > 0);
    if (!list) return;
    list.textContent = '';
    nums.forEach(n => {
      const r = state.days[n], li = el('li', 'lrn-pastrow');
      const marks = el('span', 'lrn-pastmarks', r.p.split('').map(c => (c === '1' ? RIGHT_MARK : OPEN_MARK)).join(''));
      marks.setAttribute('role', 'img');
      marks.setAttribute('aria-label', r.p.split('').map((c, k) => `claim ${k + 1} ${c === '1' ? 'called it' : 'not this one'}`).join(', '));
      li.appendChild(el('span', 'lrn-pastname', `Brew No. ${n}`));
      li.appendChild(document.createTextNode(' '));         // so the row reads as words, not run together
      li.appendChild(el('span', 'lrn-pastscore', `${r.s} of ${PER}`));
      li.appendChild(document.createTextNode(' '));
      li.appendChild(marks);
      list.appendChild(li);
    });
    setText('lrn-past-count', `${nums.length} ${nums.length === 1 ? 'brew' : 'brews'}`);
    const box = $('lrn-past');
    if (box) box.open = nums.length <= 7;
  }
  function renderBook() {
    const total = FACTS.length, have = FACTS.filter(f => state.seen[f.id]).length;
    setText('lrn-book-count', `${have} of ${total} pages`);
    const bar = $('lrn-book-bar');
    bar.setAttribute('aria-valuemax', String(total));
    bar.setAttribute('aria-valuenow', String(have));
    $('lrn-book-fill').style.width = (total ? Math.round(have * 100 / total) : 0) + '%';
    const t = dayNo(), r = state.days[t];
    shown('lrn-book-today', !!r);
    if (r) setText('lrn-book-todaytext', `Brew No. ${t}: ${r.s} of ${PER}`);
    setText('lrn-book-full', allFilled() ? FULL_LINE : '');
    shown('lrn-book-full', allFilled());
    renderPast();
    const box = $('lrn-book-themes');
    box.textContent = '';
    THEMES.forEach(th => {
      const facts = FACTS.filter(f => f.theme === th.id), seen = facts.filter(f => state.seen[f.id]);
      const det = el('details', 'lrn-theme'), sum = el('summary'), pages = el('div', 'lrn-pages');
      det.open = true;
      sum.appendChild(el('span', 'lrn-tname', th.name));
      sum.appendChild(el('span', 'lrn-tcount', `${seen.length} of ${facts.length} pages`));
      det.appendChild(sum);
      seen.forEach(f => {
        const page = el('article', 'lrn-page'), tag = el('span', 'lrn-ptag', f.truth ? 'Fact' : 'Hocus pocus');
        tag.dataset.v = f.truth ? 'fact' : 'myth';
        page.appendChild(tag);
        page.appendChild(el('p', 'lrn-pclaim', f.claim));
        page.appendChild(el('p', 'lrn-pwhy', f.why));
        page.appendChild(el('p', 'lrn-psrc', 'Source: ' + f.src));
        pages.appendChild(page);
      });
      const blanks = facts.length - seen.length;
      pages.appendChild(el('p', 'lrn-blank', blanks ? `${blanks} ${blanks === 1 ? 'page' : 'pages'} still blank` : 'Every page in this theme is filled.'));
      const btn = el('button', 'lrn-btn', 'Practice this theme');
      btn.type = 'button';
      btn.setAttribute('aria-label', 'Practice this theme: ' + th.name);
      btn.addEventListener('click', () => startPractice(th.id));
      pages.appendChild(btn);
      det.appendChild(pages);
      box.appendChild(det);
    });
    setText('lrn-played', state.played ? `Brews played: ${state.played}` : '');
  }
  function showBook() {
    enter('s-book', null);
    renderBook();
    focusOn('lrn-book-title');
  }

  /* ---------- the entry buttons on the welcome, active-day and done screens ---------- */
  const FULL_LINE = 'Every page is filled. From here the brews bring pages back in a new mix, and seeing them again is how they stick.';
  const allFilled = () => FACTS.length > 0 && FACTS.every(f => state.seen[f.id]);
  /* the card's own line stays as it is; once every page is filled this one sits between it and the button (made on demand, empty otherwise) */
  function entryNote(card, show) {
    let p = card.querySelector('.lrn-entry-note');
    if (!p && !show) return;
    if (!p) { p = el('p', 'lrn-entry-note'); card.insertBefore(p, card.querySelector('button')); }
    p.textContent = show ? FULL_LINE : '';
    p.hidden = !show;
  }
  function refreshEntries() {
    const t = dayNo(), r = state.days[t], full = allFilled();
    const label = r ? `Brew No. ${t}: ${r.s} of ${PER}. Open my spellbook` : `Play brew No. ${t}`;
    ['lrn-w-btn', 'lrn-d-btn', 'lrn-a-btn'].forEach(id => {
      setText(id, label);
      const b = $(id);
      if (b && b.parentNode) entryNote(b.parentNode, full);
    });
  }
  function fromCard() { reloadState(); if (state.days[dayNo()]) open('book'); else open('daily'); }

  /* ---------- the public side ---------- */
  /* view: 'daily', 'book' or 'theme:<id>' */
  function open(view) {
    if (!FACTS.length || !$('s-learn') || !$('s-book')) return;
    const v = String(view == null ? 'daily' : view);
    if (v === 'book') { showBook(); return; }
    if (v.indexOf('theme:') === 0 && THEME_NAME[v.slice(6)]) { startPractice(v.slice(6)); return; }
    startDaily();
  }
  /* the study line for a plan task: its tag picks the fact, and the task's title (optional) can take the line away or
     swap it, since two defense tasks and two win tasks are not about the same thing. Without a title: the tag's line. */
  function science(tag, title) {
    if (typeof tag !== 'string' || !Object.prototype.hasOwnProperty.call(SCI, tag)) return null;
    const t = typeof title === 'string' ? title.trim().toLowerCase() : '';
    let id = SCI[tag];
    if (tag === 'defense' && t.indexOf('tell someone') === 0) return null;      // asking a person for a block is not about temptation
    if (tag === 'defense' && t.indexOf('brain dump') >= 0) id = 'p06';          // writing it down is about the unfinished task nagging
    if (tag === 'win' && t.indexOf('make the bed') >= 0) return null;          // a bed is not meaningful work
    const f = fact(id);
    return f && typeof f.sci === 'string' && f.sci ? f.sci : null;
  }
  const onGo = id => {
    if (id === 's-welcome' || id === 's-done' || id === 's-active') refreshEntries();
    if (id !== 's-learn' && id !== 's-book') { trail = []; run = null; }    // the person left the game
  };

  function init() {
    on('lrn-back', back);
    on('lrn-book-back', back);
    on('lrn-fact', () => answer(true));
    on('lrn-myth', () => answer(false));
    on('lrn-next', next);
    on('lrn-copy', copyResult);
    on('lrn-tobook', showBook);
    on('lrn-again', again);
    on('lrn-book-see', () => showSaved(dayNo()));
    on('lrn-w-btn', fromCard);
    on('lrn-d-btn', fromCard);
    on('lrn-a-btn', fromCard);
    const box = $('lrn-themes');
    if (box) THEMES.forEach(th => {
      const b = el('button', 'lrn-btn', th.name);
      b.type = 'button';
      b.addEventListener('click', () => startPractice(th.id));
      box.appendChild(b);
    });
    /* another tab may have saved or erased: take what is stored when this tab is looked at again (never under a round on screen) and when the key changes */
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      if (!(run && run.view !== 'result')) reloadState();
      refreshEntries();
    });
    window.addEventListener('storage', e => {
      if (e.key !== null && e.key !== KEY) return;           // a null key means everything was cleared
      reloadState();
      refreshEntries();
    });
    state = loadState();
    refreshEntries();
    if (typeof RESET_HOOKS !== 'undefined') RESET_HOOKS.push(reset);
    if (typeof GO_HOOKS !== 'undefined') GO_HOOKS.push(onGo);
  }
  try { init(); } catch (e) { /* if the game cannot start, the rest of the page still runs */ }

  const copyOf = o => JSON.parse(JSON.stringify(o));
  return { open, back, science, reset, state: () => copyOf(state), dayNo, roundFor, shareText, setClock };
})();
