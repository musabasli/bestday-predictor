#!/usr/bin/env node
// Builds dist/: exactly the files the public site is made of, and nothing else (no tests, parts, docs, tools,
// notes or scratch builds). Cloudflare runs this as its build command and serves dist/.
//
//   node tools/make-dist.js                         check the release gate, then copy
//   node tools/make-dist.js --site https://x.example   also rewrite the default address in the copied files; the contact
//                                                      address becomes privacy@x.example unless --mail names another
//   node tools/make-dist.js --mail me@x.example        the contact address to write into the copied files
//   node tools/make-dist.js --out dist2              another output folder inside the project (default dist)
//   node tools/make-dist.js --page index.c.html      ship another build of the page as index.html (tests use this)
//   node tools/make-dist.js --draft                  copy even when the gate fails, and say so loudly (never publish a draft)
//
// The release gate refuses to build while any of these is true:
//   - fonts/ does not hold the six font files, or a shipped file still mentions fonts.googleapis.com or fonts.gstatic.com
//     (run node tools/get-fonts.js first)
//   - a shipped file still holds a placeholder in double square brackets, such as [[CONTROLLER_ADDRESS]]
//   - the ADS block of the page is set to 'adsense' but the publisher id or a slot id is a placeholder, or _headers
//     still has the strict policy that blocks Google's scripts, or ads.txt has no matching line
//   - index.html and parts/ have drifted apart (node tools/splice.js --check)
//   - the page's TERMS_VERSION is not written on the terms and privacy pages
//   - witch/sing.webp is missing, is not three of her pictures wide and one high, carries a colour profile, or it or a
//     file it is built from is no longer the one docs/sing/built-from.json records (run node tools/make-sing.js)
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { FILES: FONT_FILES } = require('./get-fonts');
const { problems: singProblems } = require('./make-sing');

const PROJECT = path.join(__dirname, '..');
/* Where BestDay lives: one project of mxaworks.com, on its own subdomain, with the one contact address of that site.
   The source files carry these two values as written here; --site and --mail change them in the copy only. */
const DEFAULT_SITE = 'https://bestdaypredictor.mxaworks.com';
const DEFAULT_MAIL = 'privacy@mxaworks.com';
/* what ships: single files, then whole folders */
const SHIPPED_FILES = ['index.html', 'privacy.html', 'terms.html', '404.html', 'robots.txt', 'sitemap.xml', 'ads.txt', '_headers', '_redirects', 'site.webmanifest', 'favicon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'og.png'];
const SHIPPED_DIRS = ['witch', 'fonts'];
/* names that must never appear in dist */
const FORBIDDEN = ['tests', 'parts', 'docs', 'tools', 'NOTES.md', 'README.md', 'index.b.html', 'index.c.html', 'node_modules', '.gitignore', 'dist', 'dist-test'];
const TEXT_EXT = new Set(['.html', '.css', '.js', '.txt', '.xml', '.webmanifest', '.svg', '.json', '']);
const isText = file => TEXT_EXT.has(path.extname(file).toLowerCase()) || ['_headers', '_redirects'].includes(path.basename(file));

function listDir(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listDir(p)); else out.push(p);
  }
  return out;
}
/* every file that would ship, as { from, to } with `to` relative to dist */
function plan(root, page) {
  const items = [];
  for (const f of SHIPPED_FILES) items.push({ from: path.join(root, f === 'index.html' ? page : f), to: f });
  for (const d of SHIPPED_DIRS) for (const p of listDir(path.join(root, d))) items.push({ from: p, to: path.relative(root, p).split(path.sep).join('/') });
  return items;
}
const lineOf = (text, index) => text.slice(0, index).split('\n').length;
const read = p => fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';

function gate(root, items, page, siteArg, checkSplice) {
  const problems = [];
  const missing = items.filter(i => !fs.existsSync(i.from)).map(i => i.to);
  if (missing.length) problems.push('files that should ship are missing: ' + missing.join(', '));
  const text = new Map();
  for (const i of items) if (fs.existsSync(i.from) && isText(i.from)) text.set(i, fs.readFileSync(i.from, 'utf8'));

  // fonts
  const haveFonts = FONT_FILES.filter(f => fs.existsSync(path.join(root, 'fonts', f.out)));
  if (haveFonts.length < FONT_FILES.length) problems.push(`fonts/ holds ${haveFonts.length} of ${FONT_FILES.length} font files: run node tools/get-fonts.js first`);
  for (const [i, t] of text) {
    const m = /fonts\.(googleapis|gstatic)\.com/.exec(t);
    if (m) problems.push(`${i.to} line ${lineOf(t, m.index)} still mentions ${m[0]}: run node tools/get-fonts.js first`);
  }
  // her sung mouth: witch/sing.webp against her picture and the record of what it was built from (tools/make-sing.js)
  problems.push(...singProblems(root));
  // placeholders
  const holes = [];
  for (const [i, t] of text) for (const m of t.matchAll(/\[\[[A-Z][A-Z0-9_]*\]\]/g)) holes.push(`${i.to} line ${lineOf(t, m.index)}: ${m[0]}`);
  if (holes.length) problems.push('placeholders still to fill in:\n    ' + holes.join('\n    '));
  // ads
  const pageText = read(path.join(root, page));
  const ads = /const ADS\s*=\s*(\{[\s\S]*?\});/.exec(pageText);
  if (ads) {
    let cfg = null;
    try { cfg = new Function('return (' + ads[1] + ')')(); } catch (e) { problems.push('the ADS block of the page could not be read: ' + e.message); }
    if (cfg && cfg.mode === 'adsense') {
      const id = String(cfg.client || '');
      if (!/^ca-pub-\d{16}$/.test(id) || /^ca-pub-0+$/.test(id)) problems.push(`ADS.mode is 'adsense' but ADS.client is "${id}", not a real publisher id`);
      const slots = Object.entries(cfg.slots || {});
      if (!slots.length || slots.some(([, v]) => !v)) problems.push("ADS.mode is 'adsense' but a slot id is empty");
      const csp = read(path.join(root, '_headers')).split('\n').filter(l => !l.trim().startsWith('#')).find(l => /Content-Security-Policy:/i.test(l)) || '';
      if (!/script-src[^;]*https:/.test(csp)) problems.push("ADS.mode is 'adsense' but the Content-Security-Policy in _headers still blocks Google's scripts (see the comment block at the end of _headers)");
      const pub = id.replace(/^ca-/, '');
      if (!new RegExp('^google\\.com,\\s*' + pub + ',\\s*DIRECT', 'm').test(read(path.join(root, 'ads.txt')))) problems.push(`ADS.mode is 'adsense' but ads.txt has no line "google.com, ${pub}, DIRECT, f08c47fec0942fa0"`);
    }
  }
  // drift between index.html and parts/
  if (checkSplice && page === 'index.html') {
    const r = spawnSync(process.execPath, [path.join(__dirname, 'splice.js'), '--check'], { cwd: root, encoding: 'utf8' });
    if (r.status !== 0) problems.push('index.html and parts/ differ: run node tools/splice.js\n    ' + String(r.stderr || r.stdout).trim().split('\n').join('\n    '));
  }
  // the terms version on the legal pages
  const tv = /const TERMS_VERSION\s*=\s*'([^']+)'/.exec(pageText);
  if (tv) for (const f of ['terms.html', 'privacy.html']) {
    if (!read(path.join(root, f)).includes('Version ' + tv[1])) problems.push(`${f} does not say "Version ${tv[1]}", the TERMS_VERSION of the page`);
  }
  // the address in the page against the default
  const su = /const SITE\s*=\s*\{[^}]*url:\s*'([^']+)'/.exec(pageText);
  if (su && !siteArg && su[1] !== DEFAULT_SITE) problems.push(`SITE.url in the page is ${su[1]}, but the legal pages, sitemap and tags say ${DEFAULT_SITE}: pass --site ${su[1]}`);
  return problems;
}

/* build({ root, out, page, site, mail, draft }) -> { ok, problems, copied, out }. root defaults to the project; tests pass a scratch project. */
function build(opts = {}) {
  const root = path.resolve(opts.root || PROJECT);
  const page = opts.page || 'index.html';
  const out = path.resolve(root, opts.out || 'dist');
  const rel = path.relative(root, out);
  const top = rel.split(path.sep)[0];
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || (FORBIDDEN.includes(top) && top !== 'dist' && top !== 'dist-test')) throw new Error('refusing to use ' + out + ' as the output folder (it must be a new folder inside the project, such as dist)');
  const siteArg = opts.site ? String(opts.site).replace(/\/+$/, '') : null;
  // the address and the contact address the copy will carry; checked before anything is deleted or written
  const site = siteArg || DEFAULT_SITE, host = new URL(site).host;
  const mail = opts.mail ? String(opts.mail).trim() : (siteArg ? 'privacy@' + host : DEFAULT_MAIL);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) throw new Error('--mail must be a mail address, got ' + mail);
  const rewrite = site !== DEFAULT_SITE || mail !== DEFAULT_MAIL;
  const items = plan(root, page);
  const problems = gate(root, items, page, siteArg, opts.checkSplice !== undefined ? opts.checkSplice : root === PROJECT);
  if (problems.length && !opts.draft) return { ok: false, problems, copied: [], out };

  fs.rmSync(out, { recursive: true, force: true });
  const copied = [];
  for (const i of items) {
    if (!fs.existsSync(i.from)) continue;
    const to = path.join(out, i.to);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    if (rewrite && isText(i.from)) {
      // the contact address first (it is not on the site's own host), then the full address, then the bare host
      const t = fs.readFileSync(i.from, 'utf8').split(DEFAULT_MAIL).join(mail).split(DEFAULT_SITE).join(site).split(new URL(DEFAULT_SITE).host).join(host);
      fs.writeFileSync(to, t);
    } else fs.copyFileSync(i.from, to);
    copied.push({ file: i.to, bytes: fs.statSync(to).size });
  }
  if (problems.length) fs.writeFileSync(path.join(out, 'DRAFT-DO-NOT-PUBLISH.txt'), 'This folder was built with --draft while the release gate was failing:\n' + problems.join('\n') + '\n');
  const bad = listDir(out).map(p => path.relative(out, p).split(path.sep)[0]).filter(n => FORBIDDEN.includes(n));
  if (bad.length) throw new Error('dist holds files that must not ship: ' + [...new Set(bad)].join(', '));
  return { ok: !problems.length, problems, copied, out };
}

function main() {
  const a = process.argv.slice(2);
  const val = n => { const i = a.indexOf('--' + n); return i >= 0 ? a[i + 1] : null; };
  const draft = a.includes('--draft');
  let r;
  try { r = build({ site: val('site'), mail: val('mail'), out: val('out'), page: val('page'), draft }); }
  catch (e) { console.error('make-dist: ' + e.message); process.exit(1); }
  if (!r.ok && !draft) {
    console.error('make-dist: the release gate says no, nothing was built.\n');
    r.problems.forEach(p => console.error('  - ' + p));
    console.error('\nFix these, or build a throwaway copy with --draft (never publish a draft).');
    process.exit(1);
  }
  if (!r.ok) { console.error('make-dist: DRAFT. The release gate failed, so this folder must not be published:\n'); r.problems.forEach(p => console.error('  - ' + p)); console.error(''); }
  let total = 0;
  for (const c of r.copied) { total += c.bytes; console.log(String(c.bytes).padStart(9) + '  ' + c.file); }
  console.log(`\n${r.copied.length} files, ${(total / 1024).toFixed(1)} KB, written to ${path.relative(PROJECT, r.out) || '.'}${r.ok ? '' : '  (DRAFT)'}`);
}

module.exports = { build, gate, plan, listDir, isText, SHIPPED_FILES, SHIPPED_DIRS, FORBIDDEN, DEFAULT_SITE, DEFAULT_MAIL, PROJECT };
if (require.main === module) main();
