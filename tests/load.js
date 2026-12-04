/* Load the page into jsdom and return its window.

   load(opts):
     html          path to another build of the page (default ../index.html, or the BESTDAY_HTML environment variable)
     store         { key: string } put into localStorage before the page script runs
     preStore      string for the profile key (older name, kept for the older tests)
     throwStorage  localStorage throws on every access
     url           page address (default https://example.test/)
     animated      true: matchMedia reports "no reduced motion", so the animated branch runs
     fastTimers    number of ms: every setTimeout delay in the page is cut down to at most this, so
                   a 1.9 s "reading your answers" pause costs milliseconds. Leave unset for tests
                   that measure time.
     seed          number: Math.random inside the page becomes a seeded generator (repeatable runs)

   jsdom has no audio, so play() rejects the way a browser does on a first visit.
   matchMedia reports reduced motion unless animated is set.
   On the returned window:
     __errors       page script errors (window "error" events)
     __jsdomErrors  things jsdom reports as not implemented or failed to parse
     __logs         console.error and console.warn calls made by the page */
const { JSDOM, VirtualConsole } = require('jsdom');
const fs = require('fs');
const path = require('path');

function seeded(seed) {
  let a = seed | 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

module.exports = function load(opts = {}) {
  const file = opts.html || process.env.BESTDAY_HTML || path.join(__dirname, '..', 'index.html');
  const html = fs.readFileSync(file, 'utf8');
  const errors = [], jsdomErrors = [], logs = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', e => jsdomErrors.push(String((e && e.message) || e)));
  virtualConsole.on('error', (...a) => logs.push('error: ' + a.join(' ')));
  virtualConsole.on('warn', (...a) => logs.push('warn: ' + a.join(' ')));
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: opts.url || 'https://example.test/', virtualConsole,
    beforeParse(w) {
      w.scrollTo = () => {};
      const reduced = !opts.animated;
      w.matchMedia = () => ({ matches: reduced, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
      w.HTMLMediaElement.prototype.play = function () { return Promise.reject(new Error('NotAllowedError')); };
      w.HTMLMediaElement.prototype.pause = function () {};
      w.HTMLMediaElement.prototype.load = function () {};
      if (typeof opts.seed === 'number') w.Math.random = seeded(opts.seed);
      if (typeof opts.fastTimers === 'number') {
        const real = w.setTimeout.bind(w), cap = opts.fastTimers;
        w.setTimeout = (fn, ms, ...rest) => real(fn, Math.min(Number(ms) || 0, cap), ...rest);
      }
      if (opts.throwStorage) Object.defineProperty(w, 'localStorage', { get() { throw new Error('blocked'); } });
      if (opts.preStore) w.localStorage.setItem('bestday.v1.profile', opts.preStore);
      if (opts.store) for (const [k, v] of Object.entries(opts.store)) w.localStorage.setItem(k, v);
      w.addEventListener('error', e => errors.push(e.message));
    },
  });
  dom.window.__errors = errors;
  dom.window.__jsdomErrors = jsdomErrors;
  dom.window.__logs = logs;
  return dom.window;
};
module.exports.seeded = seeded;
