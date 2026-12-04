/* Tiny test helper. No dependencies beyond jsdom (and Playwright for e2e files).

   A jsdom test is a plain node script named NAME.test.js in this folder:

     const { test, run, assert, load } = require('./lib');
     test('skip path gives the seven core questions', () => {
       const w = load();
       w.eval('startQuestions()');
       assert.strictEqual(w.eval('S.questions.length'), 7);
     });
     run();

   A browser test is NAME.e2e.js in e2e/ and uses serve(), fileUrl(), PAGE and pw()
   with Playwright. `node run.js` (npm test) finds and runs both kinds. A file
   fails when any test throws. Keep tests independent: load() gives a fresh page.

   To run any test against another build of the page (a scratch build in the
   project root), set BESTDAY_HTML to its path.

   Exports: test, run, assert, load, sleep, until, serve, fileUrl, ROOT, PAGE (all older, unchanged)
            rng, pw, pagePath, readPage, parseHeaders (added) */
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const url = require('url');
const load = require('./load');

const ROOT = path.join(__dirname, '..');
/* file name of the page under test, for e2e files: `${base.url}/${PAGE}` */
const PAGE = process.env.BESTDAY_HTML ? path.basename(process.env.BESTDAY_HTML) : 'index.html';
/* full path and text of the page under test */
const pagePath = () => process.env.BESTDAY_HTML ? path.resolve(process.env.BESTDAY_HTML) : path.join(ROOT, 'index.html');
const readPage = () => fs.readFileSync(pagePath(), 'utf8');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const tests = [];
function test(name, fn) { tests.push([name, fn]); }

async function run() {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log('  ok    ' + name); }
    catch (e) {
      failed++;
      const msg = String((e && (e.stack || e.message)) || e).split('\n').slice(0, 6).join('\n        ');
      console.log('  FAIL  ' + name + '\n        ' + msg);
    }
  }
  console.log(`  ${tests.length - failed} of ${tests.length} passed`);
  process.exit(failed ? 1 : 0);
}

/* wait until fn() is truthy, or throw after ms */
async function until(fn, ms = 4000, step = 20) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const v = await fn(); if (v) return v; await sleep(step); }
  throw new Error('until(): condition not met within ' + ms + ' ms');
}

/* a seeded random generator (mulberry32), so a failing random test can be repeated: const r = rng(42); r() gives 0..1 */
const rng = load.seeded;

/* Playwright, loaded only when a browser test asks for it (jsdom tests never pay for it) */
function pw() { return require('playwright'); }

/* Read a Cloudflare Pages _headers file into rules: [{ pattern, headers: [{ name, value } | { name, detach }] }] */
function parseHeaders(file) {
  const rules = []; let cur = null;
  if (!fs.existsSync(file)) return rules;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (/^\s/.test(raw)) {
      if (!cur) continue;
      if (line.startsWith('!')) { cur.headers.push({ name: line.slice(1).trim().toLowerCase(), detach: true }); continue; }
      const i = line.indexOf(':');
      if (i > 0) cur.headers.push({ name: line.slice(0, i).trim().toLowerCase(), value: line.slice(i + 1).trim() });
    } else { cur = { pattern: line, headers: [] }; rules.push(cur); }
  }
  return rules;
}
function patternRx(p) {
  if (/^https?:\/\//.test(p) || p.includes(':')) return null; // host rules and placeholders only matter on Cloudflare
  return new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
}
function headersFor(rules, pathname) {
  const out = new Map();
  for (const r of rules) {
    const rx = patternRx(r.pattern);
    if (!rx || !rx.test(pathname)) continue;
    for (const h of r.headers) {
      if (h.detach) out.delete(h.name);
      else out.set(h.name, out.has(h.name) ? out.get(h.name) + ', ' + h.value : h.value);
    }
  }
  return out;
}
/* Cloudflare Pages _redirects: "/from /to [code]", exact paths and one trailing splat */
function parseRedirects(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'))
    .map(l => l.split(/\s+/)).filter(p => p.length >= 2).map(p => ({ from: p[0], to: p[1], code: Number(p[2]) || 302 }));
}

/* a static server for the project root, for browser tests. Supports Range, which audio needs.
     const base = await serve(); ... await page.goto(base.url + '/' + PAGE); ... base.close();
   serve(root)                    older form: serve this folder
   serve({ root, headers: true }) behave like Cloudflare Pages: apply _headers and _redirects, serve /privacy from
                                  privacy.html, answer a path that does not exist with 404.html and status 404, and
                                  never serve _headers or _redirects themselves. The page and its resources then
                                  come with the real Content-Security-Policy, so a CSP violation shows in a browser test.
                                  (Pages also redirects /privacy.html to /privacy; this server serves both, so a scratch
                                  build such as index.c.html can be opened by its file name.) */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };
function serve(arg) {
  const opts = typeof arg === 'string' ? { root: arg } : (arg || {});
  const root = opts.root || ROOT;
  const pages = !!opts.headers;
  const rules = pages ? parseHeaders(path.join(root, '_headers')) : [];
  const redirects = pages ? parseRedirects(path.join(root, '_redirects')) : [];
  const exists = f => f.startsWith(path.normalize(root)) && fs.existsSync(f) && fs.statSync(f).isFile();
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
      const pathname = p;
      let f = path.normalize(path.join(root, p));
      let status = 200;
      if (pages) {
        const rd = redirects.find(r => r.from === pathname);
        if (rd) { res.writeHead(rd.code, { Location: rd.to }); res.end(); return; }
        const hidden = ['/_headers', '/_redirects'].includes(pathname);
        if (hidden || !exists(f)) {
          const alt = path.normalize(path.join(root, pathname + '.html'));
          if (!hidden && !path.extname(pathname) && exists(alt)) f = alt;
          else { f = exists(path.join(root, '404.html')) ? path.join(root, '404.html') : null; status = 404; }
        }
      }
      if (!f || !exists(f)) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('not found'); return; }
      const size = fs.statSync(f).size, type = MIME[path.extname(f).toLowerCase()] || 'application/octet-stream';
      const extra = {};
      if (pages) for (const [k, v] of headersFor(rules, pathname)) extra[k] = v;
      const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
      if (m && status === 200) {
        const a = m[1] ? parseInt(m[1], 10) : 0, b = m[2] ? Math.min(parseInt(m[2], 10), size - 1) : size - 1;
        res.writeHead(206, Object.assign({ 'content-type': type, 'content-range': `bytes ${a}-${b}/${size}`, 'accept-ranges': 'bytes', 'content-length': b - a + 1 }, extra));
        fs.createReadStream(f, { start: a, end: b }).pipe(res);
      } else {
        res.writeHead(status, Object.assign({ 'content-type': type, 'content-length': size, 'accept-ranges': 'bytes' }, extra));   // extra holds lower-case names, so a Content-Type in _headers replaces ours
        fs.createReadStream(f).pipe(res);
      }
    });
    srv.listen(0, '127.0.0.1', () => resolve({ url: 'http://127.0.0.1:' + srv.address().port, close: () => srv.close() }));
  });
}
/* file:// address of a file in the project root (default: the page under test) */
function fileUrl(name = PAGE) { return url.pathToFileURL(path.join(ROOT, name)).href; }

module.exports = { test, run, assert, load, sleep, until, serve, fileUrl, ROOT, PAGE, rng, pw, pagePath, readPage, parseHeaders };
