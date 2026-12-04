/* The launch shell: legal pages, head and footer parts, icons, manifest, hosting files, fonts wiring and the
   release gate of tools/make-dist.js. No browser here (see e2e/shell.e2e.js for that).
   Run against the scratch build of the page: BESTDAY_HTML=<root>/index.c.html node run.js shell

   Tests that need the self-hosted font files print one SKIPPED line and pass while fonts/ is empty; the script
   tools/get-fonts.js is what fills it. Everything else runs always. */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { test, run, assert, load, until, ROOT, pagePath, readPage, parseHeaders } = require('./lib');
const dist = require('../tools/make-dist');
const { FILES: FONT_FILES } = require('../tools/get-fonts');
const sing = require('../tools/make-sing');

const EM = String.fromCharCode(0x2014);   // written this way so this file holds no em dash itself
const MAIL = dist.DEFAULT_MAIL;                                  // the one contact address, as tools/make-dist.js names it
const SITE_DEFAULT = dist.DEFAULT_SITE, SITE_HOST = new URL(dist.DEFAULT_SITE).host;   // and the address the source files carry
const KEYS = ['profile', 'traits', 'deck', 'song', 'days', 'plan', 'consent', 'learn'].map(k => 'bestday.v1.' + k);
const at = p => path.join(ROOT, p);
const exists = p => fs.existsSync(at(p));
const text = p => fs.readFileSync(at(p), 'utf8');
const dom = html => new JSDOM(html).window.document;
const fontsComplete = () => FONT_FILES.every(f => exists('fonts/' + f.out));
const SITE_URL = () => (/const SITE\s*=\s*\{[^}]*url:\s*'([^']+)'/.exec(readPage()) || [])[1];
/* the page under test as a path inside the project, or index.html when BESTDAY_HTML points elsewhere */
const pageRel = () => { const r = path.relative(ROOT, pagePath()); return r && !r.startsWith('..') && !path.isAbsolute(r) ? r.split(path.sep).join('/') : 'index.html'; };
const skipped = (id, why) => console.log(`  SKIPPED  ${id}: ${why}`);
const pngSize = f => { const b = fs.readFileSync(at(f)); assert.strictEqual(b.readUInt32BE(0), 0x89504e47, f + ' is not a PNG'); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
/* the head of a WebP file of w x h pixels, as much as tools/make-sing.js reads: its size and its flags (0x20: a colour profile) */
const webpHead = (w, h, flags = 0) => { const b = Buffer.alloc(30); b.write('RIFF', 0, 'ascii'); b.writeUInt32LE(22, 4); b.write('WEBPVP8X', 8, 'ascii'); b.writeUInt32LE(10, 16); b[20] = flags; b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3); return b; };

/* the launch files, scanned for em dashes along with what ships */
const OWN = ['privacy.html', 'terms.html', '404.html', 'robots.txt', 'sitemap.xml', 'ads.txt', '_headers', '_redirects', 'site.webmanifest', 'favicon.svg', '.gitignore',
  'parts/head.html', 'parts/shell.css', 'parts/foot.html', 'parts/fonts.css.ready', 'parts/fonts.css', 'fonts/fonts.css', 'fonts/OFL.txt',
  'tools/make-dist.js', 'tools/make-og.js', 'tools/get-fonts.js', 'tools/make-sing.js',
  'tests/package.json', 'tests/lib.js', 'tests/load.js', 'tests/run.js', 'tests/shot.js', 'tests/legacy-sherlock.test.js', 'tests/legacy-witch.test.js', 'tests/legacy-daily.test.js', 'tests/shell.test.js', 'tests/e2e/shell.e2e.js'];

/* a throwaway project inside tests/ (removed after the test, also when filling it fails) that has every file the gate looks at */
function withProject(change, body) {
  const dir = fs.mkdtempSync(path.join(__dirname, '.tmp-gate-'));
  try {
    const put = (rel, content) => { const p = path.join(dir, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, content); };
    put('index.html', "<script>const SITE = { name: 'BestDay', url: '" + SITE_DEFAULT + "' }; const TERMS_VERSION = '2026-11-27'; const ADS = { mode: 'house', client: 'ca-pub-0000000000000000', slots: { preview: '', done: '' } };</script>");
    put('privacy.html', '<p>Version 2026-11-27. Write to ' + MAIL + '. See ' + SITE_DEFAULT + '/privacy</p>');
    put('terms.html', '<p>Version 2026-11-27</p>');
    put('404.html', '<p>not here</p>');
    put('robots.txt', 'Sitemap: ' + SITE_DEFAULT + '/sitemap.xml\n');
    put('sitemap.xml', '<loc>' + SITE_DEFAULT + '/</loc>');
    put('ads.txt', '# nothing yet\n');
    put('_headers', "/*\n  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'\n");
    put('_redirects', '/kvkk /privacy 301\n');
    put('site.webmanifest', '{}');
    put('favicon.svg', '<svg/>');
    for (const f of ['icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'og.png']) put(f, 'png');
    put('witch/idle.webp', 'webp');
    // her sung mouth: her picture, the sprite three of her pictures wide, the cuts it is built from, and the record of the five
    put('witch/full.webp', webpHead(10, 20)); put('witch/sing.webp', webpHead(30, 20));
    for (const s of sing.SHAPES) put('docs/sing/' + s.name + '.png', 'cut ' + s.name);
    put('docs/sing/built-from.json', JSON.stringify({ sha256: sing.recordOf(dir) }));
    for (const f of FONT_FILES) put('fonts/' + f.out, 'font');
    put('fonts/OFL.txt', 'licence');
    for (const f of ['tests/a.test.js', 'parts/head.html', 'docs/x.md', 'tools/x.js', 'NOTES.md', 'README.md', 'index.c.html']) put(f, 'internal');
    for (const [rel, content] of Object.entries(change || {})) { if (content === null) fs.rmSync(path.join(dir, rel), { force: true }); else put(rel, content); }
    return body(dir);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
/* a run that was stopped half way never reached its finally: clear what it left before this one starts */
for (const f of fs.readdirSync(__dirname)) if (f.startsWith('.tmp-gate-')) fs.rmSync(path.join(__dirname, f), { recursive: true, force: true });
const gateOf = (change, opts = {}) => withProject(change, dir => dist.build(Object.assign({ root: dir, out: 'out' }, opts)));
const mentions = (r, word) => r.problems.some(p => p.includes(word));

/* ------------------------------------------------------------------ 1 to 7: what ships and whether it is consistent */
test('S1 make-dist copies every shipped file, and dist holds none of tests, parts, docs, tools, the notes or the scratch builds', () => {
  for (const f of dist.SHIPPED_FILES.filter(f => f !== 'index.html')) assert.ok(exists(f), f + ' is missing from the project');
  assert.ok(fs.existsSync(pagePath()), 'the page under test exists');
  assert.ok(exists('witch/song.mp3') && exists('witch/full.webp'));
  const r = dist.build({ draft: true, out: 'dist-test', page: pageRel() });
  try {
    const names = r.copied.map(c => c.file);
    for (const f of dist.SHIPPED_FILES) assert.ok(names.includes(f), f + ' was not copied');
    assert.ok(names.some(n => n.startsWith('witch/')), 'the witch folder was copied');
    const all = dist.listDir(at('dist-test')).map(p => path.relative(at('dist-test'), p).split(path.sep).join('/'));
    for (const bad of dist.FORBIDDEN) assert.ok(!all.some(f => f === bad || f.startsWith(bad + '/')), 'dist holds ' + bad);
    assert.ok(!all.some(f => /(^|\/)index\.[bc]\.html$/.test(f)), 'no scratch build in dist');
    assert.strictEqual(fs.readFileSync(at('dist-test/index.html'), 'utf8'), fs.readFileSync(at(pageRel()), 'utf8'), 'the page under test ships as index.html');
  } finally { fs.rmSync(at('dist-test'), { recursive: true, force: true }); }
});

test(`S2 no shipped or owned text file contains an em dash, and the page has none either`, () => {
  const bad = [];
  const scan = (name, body) => { const i = body.indexOf(EM); if (i >= 0) bad.push(`${name} line ${body.slice(0, i).split('\n').length}`); };
  scan('the page under test', readPage());
  for (const f of OWN) if (exists(f)) scan(f, text(f));
  for (const f of dist.listDir(at('witch')).concat(dist.listDir(at('fonts')))) if (dist.isText(f)) scan(path.relative(ROOT, f), fs.readFileSync(f, 'utf8'));
  assert.deepStrictEqual(bad, [], 'em dash found');
});

test('S2b no shipped text file mentions fonts.googleapis.com or fonts.gstatic.com (runs once fonts/ holds the files)', () => {
  if (!fontsComplete()) return skipped('S2b', 'fonts/ is empty, so the working copy still uses Google Fonts; run node tools/get-fonts.js, then this checks the whole site');
  const hits = [];
  const files = dist.SHIPPED_FILES.filter(f => f !== 'index.html').map(f => [f, at(f)]).concat([[pageRel(), pagePath()]]);
  for (const [name, p] of files) if (fs.existsSync(p) && dist.isText(p) && /fonts\.(googleapis|gstatic)\.com/.test(fs.readFileSync(p, 'utf8'))) hits.push(name);
  assert.deepStrictEqual(hits, []);
});

test('S3 every local href and src in privacy.html, terms.html, 404.html and the page points at a file that exists, and local #anchors exist', () => {
  const problems = [];
  const skip = /^(https?:|mailto:|tel:|data:|javascript:|#|\/\/)/;
  for (const [name, html] of [['privacy.html', text('privacy.html')], ['terms.html', text('terms.html')], ['404.html', text('404.html')], [pageRel(), readPage()]]) {
    const doc = dom(html);
    for (const el of doc.querySelectorAll('[href], [src]')) {
      const ref = el.getAttribute('href') !== null ? el.getAttribute('href') : el.getAttribute('src');
      if (!ref || skip.test(ref)) continue;
      const [file, frag] = ref.split('#');
      let rel = (file === '/' || file === '') ? 'index.html' : file.replace(/^\//, '').split('?')[0];
      if (!path.extname(rel) && exists(rel + '.html')) rel += '.html';              // Cloudflare Pages serves /terms from terms.html
      if (rel.includes('{') || rel.includes('${')) continue;                      // template text, not a real address
      if (!exists(rel === 'index.html' ? pageRel() : rel)) { problems.push(`${name}: ${ref} -> missing ${rel}`); continue; }
      if (frag && /\.html$/.test(rel)) {
        const target = rel === 'index.html' ? readPage() : text(rel);
        if (!dom(target).getElementById(frag)) problems.push(`${name}: ${ref} -> no element with id ${frag}`);
      }
    }
  }
  assert.deepStrictEqual(problems, []);
});

test('S4 the manifest parses, and every icon it names exists with the stated size; the share image is 1200x630 and the touch icon 180x180', () => {
  const m = JSON.parse(text('site.webmanifest'));
  assert.strictEqual(m.start_url, '/');
  assert.strictEqual(m.display, 'standalone');
  assert.ok(m.name && m.short_name);
  assert.ok(m.icons.length >= 2);
  for (const ic of m.icons) {
    assert.ok(exists(ic.src), ic.src + ' is missing');
    const [w, h] = ic.sizes.split('x').map(Number);
    assert.deepStrictEqual(pngSize(ic.src), [w, h], `${ic.src} is not ${ic.sizes}`);
  }
  assert.deepStrictEqual(pngSize('og.png'), [1200, 630]);
  assert.deepStrictEqual(pngSize('apple-touch-icon.png'), [180, 180]);
  const doc = dom(readPage());
  assert.strictEqual(doc.querySelector('meta[name="theme-color"]').content, m.theme_color, 'the page and the manifest agree on the theme colour');
  assert.ok(/<svg[^>]*viewBox="0 0 64 64"/.test(text('favicon.svg')) && text('favicon.svg').includes('M11.5 1.5a7.5'), 'favicon.svg is the crescent mark');
});

test('S5 sitemap.xml, robots.txt, the canonical link, og:url and the legal pages all use the address in SITE.url from the page', () => {
  const site = SITE_URL();
  assert.match(site, /^https:\/\/[a-z0-9.-]+$/);
  const locs = [...text('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  assert.deepStrictEqual(locs, [site + '/', site + '/privacy', site + '/terms']);
  assert.match(text('robots.txt'), new RegExp('^Sitemap: ' + site.replace(/\./g, '\\.') + '/sitemap\\.xml$', 'm'));
  assert.match(text('robots.txt'), /^User-agent: \*$/m);
  const doc = dom(readPage());
  assert.strictEqual(doc.querySelector('link[rel="canonical"]').href, site + '/');
  assert.strictEqual(doc.querySelector('meta[property="og:url"]').content, site + '/');
  for (const sel of ['meta[property="og:image"]', 'meta[name="twitter:image"]']) {
    const c = doc.querySelector(sel).content;
    assert.strictEqual(c, site + '/og.png');
    assert.ok(exists(c.slice(site.length + 1)), 'the image exists');
  }
  assert.strictEqual(doc.querySelector('meta[property="og:image:width"]').content, '1200');
  assert.strictEqual(doc.querySelector('meta[property="og:image:height"]').content, '630');
  assert.strictEqual(doc.querySelector('meta[name="twitter:card"]').content, 'summary_large_image');
  assert.strictEqual(doc.querySelector('meta[property="og:title"]').content, doc.title, 'the share title is the page title');
  assert.strictEqual(doc.querySelector('meta[name="twitter:title"]').content, doc.title);
  assert.strictEqual(dom(text('privacy.html')).querySelector('link[rel="canonical"]').href, site + '/privacy');
  assert.strictEqual(dom(text('terms.html')).querySelector('link[rel="canonical"]').href, site + '/terms');
  const ld = JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent);
  assert.strictEqual(ld.url, site + '/');
  assert.strictEqual(ld['@type'], 'WebApplication');
  assert.ok(doc.querySelector('meta[name="description"]').content.length <= 160, 'description fits a search result');
});

test('S6 the privacy page names all eight storage keys and has the KVKK section, the erase control and one small script; the terms page has the not-advice, liability and governing-law sections; both carry the version', () => {
  const p = dom(text('privacy.html')), t = dom(text('terms.html'));
  const codes = [...p.querySelectorAll('code')].map(c => c.textContent);
  for (const k of KEYS) assert.ok(codes.includes(k), k + ' is not described on the privacy page');
  const kvkk = p.getElementById('kvkk');
  assert.ok(kvkk, 'the KVKK section exists');
  assert.match(kvkk.querySelector('h2').textContent, /KVKK Aydınlatma Metni/);
  assert.ok(kvkk.querySelector('[lang="tr"]') && kvkk.querySelector('[lang="en"]'), 'the notice is in Turkish and in English');
  for (const w of ['Veri sorumlusu', 'Hukuki sebep', 'Aktarım', 'Haklarınız', 'Başvuru', 'KVKK m. 11']) assert.ok(kvkk.textContent.includes(w), 'Turkish part lacks ' + w);
  for (const w of ['Data controller', 'Legal basis', 'Transfer', 'Your rights', 'How to apply']) assert.ok(kvkk.textContent.includes(w), 'English part lacks ' + w);
  const erase = p.getElementById('erase');
  assert.ok(erase && erase.querySelector('button#eraseBtn'), 'erase control at #erase');
  assert.ok(p.querySelector('#eraseOut[aria-live="polite"]'), 'result goes to an aria-live line');
  assert.match(erase.textContent, /reload that tab/);
  assert.strictEqual(p.querySelectorAll('script').length, 1, 'the privacy page has exactly one script');
  assert.strictEqual(t.querySelectorAll('script').length, 0, 'the terms page has none');
  assert.strictEqual(dom(text('404.html')).querySelectorAll('script').length, 0, 'nor has the 404 page');
  assert.match(t.getElementById('advice').textContent, /not medical, psychological or professional advice/);
  assert.ok(t.getElementById('liability'), 'limitation of liability');
  assert.match(t.getElementById('law').textContent, /Republic of Türkiye/);
  for (const [name, d] of [['privacy', p], ['terms', t]]) {
    assert.match(d.body.textContent, /Version 2026-11-27/, name + ' version');
    assert.match(d.body.textContent, /Last updated: 27 November 2026/, name + ' date');
    assert.ok(d.querySelector('a[href="index.html"]'), name + ' links back to the app');
  }
  assert.ok(p.querySelector('a[href="terms.html"]') && t.querySelector('a[href="privacy.html"]'), 'each links to the other');
  const tv = /const TERMS_VERSION\s*=\s*'([^']+)'/.exec(readPage());
  if (tv) for (const d of [p, t]) assert.ok(d.body.textContent.includes('Version ' + tv[1]), 'the pages say the page\'s TERMS_VERSION');
  const mails = new Set((text('privacy.html') + text('terms.html') + text('parts/foot.html')).match(/[A-Za-z0-9._+-]+@[A-Za-z0-9-]+\.[A-Za-z.]+/g));
  assert.deepStrictEqual([...mails], [MAIL], 'only the one contact address is used');
});

test('S6b no blank is left: the privacy page names the controller and his city in its three places, the terms name the courts of that city; and every claim about what the page stores matches the code', () => {
  const holes = new Set();
  for (const f of ['privacy.html', 'terms.html', '404.html', 'parts/head.html', 'parts/foot.html']) for (const m of text(f).matchAll(/\[\[[^\]]*\]\]/g)) holes.add(m[0]);
  // the two blanks were filled on 28 November 2026 (the city only); a blank must not come back (make-dist would refuse to build)
  assert.deepStrictEqual([...holes], [], 'a blank is left in a legal page or a part');
  assert.strictEqual((text('privacy.html').match(/Musa Başlı, İzmir, Türkiye\./g) || []).length, 3, 'the controller line in the summary, in the Turkish notice and in the English notice');
  assert.match(dom(text('terms.html')).getElementById('law').textContent, /The courts of İzmir have jurisdiction/);
  const html = readPage();
  assert.ok(!/document\.cookie|sessionStorage|indexedDB/.test(html), 'the page sets no cookies and uses no other storage');
  for (const bad of ['fetch(', 'XMLHttpRequest', 'sendBeacon(', 'new WebSocket(', 'new EventSource(', 'serviceWorker.register']) assert.ok(!html.includes(bad), 'the page uses ' + bad + ', which the privacy page rules out');
});

test('S7 every @font-face rule points at a woff2 file that exists, or at one that tools/get-fonts.js fetches', () => {
  const wanted = new Set(FONT_FILES.map(f => f.out));
  const sources = ['parts/fonts.css.ready', 'parts/fonts.css', 'fonts/fonts.css'].filter(exists);
  assert.ok(sources.length > 0, 'a font rules file exists');
  for (const s of sources) {
    const rules = text(s).split('\n').filter(l => l.startsWith('@font-face'));
    assert.strictEqual(rules.length, 6, s + ' has six rules (three families, latin and latin-ext)');
    const seen = new Set();
    for (const r of rules) {
      const u = /url\(([^)]+)\)/.exec(r)[1];
      const name = path.basename(u);
      assert.ok(wanted.has(name), `${s}: ${u} is not a file get-fonts.js fetches`);
      seen.add(name);
      if (fontsComplete()) assert.ok(exists('fonts/' + name), `${s}: fonts/${name} does not exist`);
      assert.match(r, /format\('woff2'\)/); assert.match(r, /font-display:swap/); assert.match(r, /unicode-range:U\+/);
      assert.match(u, s === 'fonts/fonts.css' ? /^[a-z-]+\.woff2$/ : /^fonts\/[a-z-]+\.woff2$/, s + ' uses the right relative address');
    }
    assert.strictEqual(seen.size, 6);
    const fam = Object.fromEntries(rules.map(r => [/font-family:'([^']+)'/.exec(r)[1], /font-weight:([0-9 ]+);/.exec(r)[1]]));
    assert.deepStrictEqual(fam, { Nunito: '400 800', Grandstander: '500 800', Caveat: '500 700' });
  }
  assert.strictEqual(FONT_FILES.reduce((n, f) => n + f.size, 0), 255460, 'the sizes in get-fonts.js add up to the 255,460 bytes that were measured');
  if (fontsComplete()) for (const f of FONT_FILES) {
    const b = fs.readFileSync(at('fonts/' + f.out));
    assert.strictEqual(b.slice(0, 4).toString('latin1'), 'wOF2'); assert.strictEqual(b.readUInt32BE(8), b.length, f.out + ': the woff2 length field matches the file');
  }
});

test('S7b before get-fonts.js has run the working copy is consistent: Google lines in the head part, no font files, the rules waiting as .ready; after it, none of that', () => {
  const head = text('parts/head.html');
  const google = /fonts\.googleapis\.com/.test(head);
  if (fontsComplete()) {
    assert.ok(!google, 'head part still names Google');
    assert.ok(exists('parts/fonts.css') && !exists('parts/fonts.css.ready'), 'rules are live');
    // no font preload, on purpose: a browser refuses one on a page opened from disk and logs an error (the e2e tests
    // "the song over file://", "the game also works when the page is opened from disk" and E2b catch it in Chromium)
    assert.ok(!/rel="preload"/.test(head), 'the head part has a preload again; a font preload breaks the page opened from disk');
    assert.ok(!/rel="preload"[^>]*\.woff2/.test(readPage()), 'the page has a font preload again');
    for (const f of ['privacy.html', 'terms.html', '404.html']) assert.ok(/@font-face\{font-family:'Nunito'/.test(text(f)), f + ' has its font block filled');
  } else {
    assert.ok(google, 'until the fonts are downloaded the head part keeps the Google lines');
    assert.ok(exists('parts/fonts.css.ready') && !exists('parts/fonts.css'), 'the rules wait as .ready so the splice does not use them yet');
    for (const f of ['privacy.html', 'terms.html', '404.html']) {
      const m = /\/\* @part fonts-css \*\/([\s\S]*?)\/\* @end fonts-css \*\//.exec(text(f));
      assert.ok(m && m[1].trim() === '', f + ' has an empty marked font block');
      assert.ok(!/googleapis|gstatic/.test(text(f)), f + ' never mentions Google');
    }
  }
});

/* ------------------------------------------------------------------ hosting files */
test('S8 _headers: the policy fits the page, the security headers are set once on /*, fonts cache for a year, the witch art for less, and the looser AdSense policy is only a comment', () => {
  const rules = parseHeaders(at('_headers'));
  assert.ok(rules.length <= 100, 'at most 100 rules');
  for (const l of text('_headers').split('\n')) assert.ok(l.length <= 2000, 'a line over 2000 characters');
  const all = rules.find(r => r.pattern === '/*');
  const h = n => (all.headers.find(x => x.name === n) || {}).value;
  const csp = h('content-security-policy');
  for (const d of ["default-src 'self'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self'", "media-src 'self'", "object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'"]) assert.ok(csp.includes(d), 'policy lacks ' + d);
  assert.ok(!/connect-src/.test(csp), 'no connect-src: the page makes no network requests');
  assert.ok(!/unsafe-eval/.test(csp) && !/https?:/.test(csp), 'no eval and no outside host in the active policy');
  assert.strictEqual(h('x-content-type-options'), 'nosniff');
  assert.strictEqual(h('x-frame-options'), 'DENY');
  assert.strictEqual(h('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.match(h('strict-transport-security'), /max-age=\d{7,}/);
  assert.match(h('permissions-policy'), /camera=\(\)/);
  const cacheOf = pat => (rules.find(r => r.pattern === pat).headers.find(x => x.name === 'cache-control') || {}).value;
  assert.match(cacheOf('/fonts/*'), /max-age=31536000/);
  assert.match(cacheOf('/witch/*'), /max-age=86400/);
  assert.ok(Number(/max-age=(\d+)/.exec(cacheOf('/witch/*'))[1]) < Number(/max-age=(\d+)/.exec(cacheOf('/fonts/*'))[1]));
  assert.ok(rules.some(r => /pages\.dev/.test(r.pattern) && r.headers.some(x => x.name === 'x-robots-tag' && x.value === 'noindex')), '*.pages.dev is noindex');
  assert.ok(!rules.some(r => r.pattern !== '/*' && r.headers.some(x => x.name === 'content-security-policy')), 'the policy is set in one place');
  const comments = text('_headers').split('\n').filter(l => l.startsWith('#')).join('\n');
  assert.match(comments, /script-src 'self' 'unsafe-inline' 'unsafe-eval' https:/, 'the looser policy waits in a comment block');
  assert.strictEqual(rules.filter(r => r.headers.some(x => x.name === 'content-security-policy')).length, 1, 'and only one live policy');
});

test('S9 _redirects points only at pages that exist; ads.txt holds no live line while the ads are house ads; robots.txt allows everything', () => {
  for (const line of text('_redirects').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'))) {
    const [from, to, code] = line.split(/\s+/);
    assert.ok(from.startsWith('/') && to.startsWith('/'), line);
    assert.ok(['301', '302', '308'].includes(code), line);
    const file = to === '/privacy' ? 'privacy.html' : to === '/terms' ? 'terms.html' : to.slice(1);
    assert.ok(exists(file), `${line} -> ${file} does not exist`);
  }
  const live = text('ads.txt').split('\n').filter(l => l.trim() && !l.trim().startsWith('#'));
  const ads = /const ADS\s*=\s*\{[^}]*mode:\s*'(\w+)'/.exec(readPage());
  if (!ads || ads[1] === 'house') assert.deepStrictEqual(live, [], 'ads.txt must be comments only while there is no AdSense');
  assert.match(text('ads.txt'), /google\.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0/);
  assert.ok(!/^Disallow:\s*\/\s*$/m.test(text('robots.txt')));
});

test('S10 the head part: description, canonical, theme colour, Open Graph, Twitter card, icons, manifest and JSON-LD, with no outside origin (the Google font lines are gone once get-fonts.js has run)', () => {
  const head = text('parts/head.html');
  const d = dom('<head>' + head + '</head>');
  for (const sel of ['meta[name="description"]', 'link[rel="canonical"]', 'meta[name="theme-color"]', 'meta[property="og:title"]', 'meta[property="og:description"]', 'meta[property="og:image"]', 'meta[property="og:image:alt"]', 'meta[name="twitter:card"]', 'link[rel="icon"][type="image/svg+xml"]', 'link[rel="apple-touch-icon"]', 'link[rel="manifest"]']) assert.ok(d.querySelector(sel), 'head part lacks ' + sel);
  const withGoogleRemoved = head.replace(/<!-- fonts-google[\s\S]*?<!-- \/fonts-google -->/, '');
  const hosts = new Set([...withGoogleRemoved.matchAll(/https?:\/\/([a-z0-9.-]+)/g)].map(m => m[1]));
  assert.deepStrictEqual([...hosts].sort(), [SITE_HOST, 'schema.org'].sort(), 'only the site itself and the schema.org vocabulary name');
  assert.ok(!/<title>/.test(head), 'the title belongs to the page');
});

test('S11 the footer part: Terms, Privacy and KVKK open in a new tab, Contact is a mailto, a noscript line, no erase link and no hidden consent button', () => {
  const d = dom('<body>' + text('parts/foot.html') + '</body>');
  const links = [...d.querySelectorAll('nav.sh-links a')];
  assert.deepStrictEqual(links.map(a => a.textContent), ['Terms', 'Privacy', 'KVKK', 'Contact']);
  assert.deepStrictEqual(links.map(a => a.getAttribute('href')), ['terms.html', 'privacy.html', 'privacy.html#kvkk', 'mailto:' + MAIL]);
  for (const a of links.slice(0, 3)) { assert.strictEqual(a.getAttribute('target'), '_blank'); assert.match(a.getAttribute('rel'), /noopener/); }
  assert.ok(d.querySelector('noscript'));
  assert.ok(!/erase/i.test(d.body.textContent) && !d.querySelector('button, [hidden]'));
  const css = text('parts/shell.css');
  assert.match(css, /\.sh-links a\{[^}]*min-height:44px/);
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const sel of [...rules.matchAll(/(^|\})\s*([^{}]+)\{/g)].map(m => m[2].trim())) assert.ok(/^\.sh-|^label\.chk a/.test(sel), 'unexpected selector in shell.css: ' + sel);
});

/* ------------------------------------------------------------------ the release gate */
test('S12 release gate: a complete project passes, and each fault is refused with a reason', () => {
  assert.strictEqual(gateOf({}).ok, true, JSON.stringify(gateOf({}).problems));
  assert.ok(mentions(gateOf({ 'privacy.html': '<p>[[CONTROLLER_ADDRESS]] Version 2026-11-27</p>' }), 'CONTROLLER_ADDRESS'), 'placeholder');
  assert.ok(mentions(gateOf({ 'terms.html': '<p>[[VENUE_CITY]] Version 2026-11-27</p>' }), 'VENUE_CITY'));
  assert.ok(mentions(gateOf({ '404.html': '<link href="https://fonts.googleapis.com/css2">' }), 'get-fonts.js first'), 'google fonts');
  assert.ok(mentions(gateOf({ 'fonts/nunito-latin.woff2': null }), 'run node tools/get-fonts.js first'), 'missing font');
  assert.ok(mentions(gateOf({ 'witch/idle.webp': 'x', 'ads.txt': null }), 'missing'), 'missing file');
  assert.ok(mentions(gateOf({ 'terms.html': '<p>Version 2020-01-01</p>' }), 'TERMS_VERSION'), 'terms version');
  const adsPage = (mode, client, slots) => `<script>const SITE = { url: '${SITE_DEFAULT}' }; const TERMS_VERSION = '2026-11-27'; const ADS = { mode: '${mode}', client: '${client}', slots: ${slots} };</script>`;
  assert.ok(mentions(gateOf({ 'index.html': adsPage('adsense', 'ca-pub-0000000000000000', "{ preview: '1', done: '2' }") }), 'not a real publisher id'));
  assert.ok(mentions(gateOf({ 'index.html': adsPage('adsense', 'ca-pub-1234567890123456', "{ preview: '', done: '2' }") }), 'slot id is empty'));
  assert.ok(mentions(gateOf({ 'index.html': adsPage('adsense', 'ca-pub-1234567890123456', "{ preview: '1', done: '2' }") }), 'still blocks'), 'strict policy with AdSense on');
  const loose = { 'index.html': adsPage('adsense', 'ca-pub-1234567890123456', "{ preview: '1', done: '2' }"), '_headers': "/*\n  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https:\n" };
  assert.ok(mentions(gateOf(loose), 'ads.txt'), 'ads.txt line missing');
  assert.strictEqual(gateOf(Object.assign({ 'ads.txt': 'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n' }, loose)).ok, true, 'AdSense fully set up passes');
  assert.ok(mentions(gateOf({ 'index.html': "<script>const SITE = { url: 'https://other.example' };</script>" }), '--site'), 'address differs');
  // her sung mouth: each fault names the file, says what is wrong and what to run
  const singFault = (change, file, word) => {
    const r = gateOf(change);
    assert.strictEqual(r.ok, false, `${file} ${word}: the gate let it through`);
    assert.ok(r.problems.some(p => p.includes(file) && p.includes(word) && p.includes('run node tools/make-sing.js')), `${file} ${word}: ${JSON.stringify(r.problems)}`);
  };
  singFault({ 'witch/sing.webp': null }, 'witch/sing.webp', 'missing');
  singFault({ 'witch/sing.webp': webpHead(33, 20) }, 'witch/sing.webp', 'expected 30x20');
  singFault({ 'witch/full.webp': webpHead(10, 20, 0x10) }, 'witch/full.webp', 'has changed');
  singFault({ 'witch/sing.webp': webpHead(30, 20, 0x10) }, 'witch/sing.webp', 'not the file');
  singFault({ 'witch/sing.webp': webpHead(30, 20, 0x20) }, 'witch/sing.webp', 'colour profile');
  singFault({ 'docs/sing/built-from.json': null }, 'docs/sing/built-from.json', 'missing');
});

test('S13 a refused build writes nothing; --draft writes a folder marked DRAFT-DO-NOT-PUBLISH; a good build has no marker', () => {
  withProject({ 'terms.html': '<p>[[VENUE_CITY]] Version 2026-11-27</p>' }, dir => {
    const refused = dist.build({ root: dir, out: 'out' });
    assert.strictEqual(refused.ok, false);
    assert.ok(!fs.existsSync(path.join(dir, 'out')), 'nothing was built');
    const draft = dist.build({ root: dir, out: 'out', draft: true });
    assert.strictEqual(draft.ok, false);
    assert.ok(fs.existsSync(path.join(dir, 'out', 'DRAFT-DO-NOT-PUBLISH.txt')));
    assert.ok(draft.copied.length > 10);
  });
  withProject({}, dir => {
    const good = dist.build({ root: dir, out: 'out' });
    assert.strictEqual(good.ok, true);
    assert.ok(!fs.existsSync(path.join(dir, 'out', 'DRAFT-DO-NOT-PUBLISH.txt')));
    const names = dist.listDir(path.join(dir, 'out')).map(p => path.relative(path.join(dir, 'out'), p).split(path.sep).join('/'));
    for (const bad of ['tests/a.test.js', 'parts/head.html', 'docs/x.md', 'tools/x.js', 'NOTES.md', 'README.md', 'index.c.html']) assert.ok(!names.includes(bad), bad + ' was copied');
    assert.ok(names.includes('fonts/OFL.txt') && names.includes('witch/idle.webp') && names.includes('_headers') && names.includes('index.html'));
    assert.throws(() => dist.build({ root: dir, out: 'tests' }), /refusing/);
    assert.throws(() => dist.build({ root: dir, out: '..' }), /refusing/);
  });
});

test('S14 --site rewrites the default address and the mail domain in the copied text files, and leaves nothing of the old one', () => {
  withProject({ 'index.html': "<script>const SITE = { url: '" + SITE_DEFAULT + "' }; const TERMS_VERSION = '2026-11-27';</script>" }, dir => {
    const r = dist.build({ root: dir, out: 'out', site: 'https://example.org/' });
    assert.strictEqual(r.ok, true, JSON.stringify(r.problems));
    for (const f of ['index.html', 'privacy.html', 'robots.txt', 'sitemap.xml']) {
      const t = fs.readFileSync(path.join(dir, 'out', f), 'utf8');
      assert.ok(!t.includes(SITE_HOST) && !t.includes(MAIL.split('@')[1]), f + ' still has the old address or the old mail domain');
    }
    assert.ok(fs.readFileSync(path.join(dir, 'out', 'privacy.html'), 'utf8').includes('privacy@example.org'));
    assert.ok(fs.readFileSync(path.join(dir, 'out', 'sitemap.xml'), 'utf8').includes('<loc>https://example.org/</loc>'));
    assert.strictEqual(fs.readFileSync(path.join(dir, 'out', 'og.png'), 'utf8'), 'png', 'binary files are copied untouched');
  });
});

test('S14b --mail writes that contact address into the copy: alone it leaves the site address alone, with --site it wins over the address made from the host, and a value that is no mail address is refused before anything is deleted', () => {
  withProject({}, dir => {
    const a = dist.build({ root: dir, out: 'out', mail: 'hello@example.net' });
    assert.strictEqual(a.ok, true, JSON.stringify(a.problems));
    const p = fs.readFileSync(path.join(dir, 'out', 'privacy.html'), 'utf8');
    assert.ok(p.includes('hello@example.net') && !p.includes(MAIL), 'the contact address was not replaced');
    assert.ok(p.includes(SITE_DEFAULT + '/privacy'), 'the site address must stay as it is');
    const b = dist.build({ root: dir, out: 'out', site: 'https://example.org', mail: 'hello@example.net' });
    assert.strictEqual(b.ok, true, JSON.stringify(b.problems));
    const q = fs.readFileSync(path.join(dir, 'out', 'privacy.html'), 'utf8');
    assert.ok(q.includes('hello@example.net') && q.includes('https://example.org/privacy') && !q.includes('privacy@example.org'), q);
    assert.throws(() => dist.build({ root: dir, out: 'out', mail: 'not a mail address' }), /--mail/);
    assert.ok(fs.existsSync(path.join(dir, 'out', 'privacy.html')), 'the earlier build was deleted by a refused one');
    const c = dist.build({ root: dir, out: 'out' });
    assert.strictEqual(fs.readFileSync(path.join(dir, 'out', 'privacy.html'), 'utf8'), fs.readFileSync(path.join(dir, 'privacy.html'), 'utf8'), 'with neither option the copy is the source');
    assert.strictEqual(c.ok, true);
  });
});

test('S15 get-fonts.js and make-dist.js agree: the font table is the one the rules use, the downloads are over https from one pinned source, and --check works offline', () => {
  const src = text('tools/get-fonts.js');
  assert.match(src, /cdn\.jsdelivr\.net\/npm\/@fontsource-variable\//);
  assert.match(src, /const VERSION = '\d+\.\d+\.\d+'/);
  assert.ok(!/http:\/\//.test(src.replace(/http:\/\/www\.w3\.org/g, '')), 'no plain http download');
  assert.deepStrictEqual(FONT_FILES.map(f => f.out).sort(), ['caveat-latin-ext.woff2', 'caveat-latin.woff2', 'grandstander-latin-ext.woff2', 'grandstander-latin.woff2', 'nunito-latin-ext.woff2', 'nunito-latin.woff2']);
  const { spawnSync } = require('child_process');
  const r = spawnSync(process.execPath, [at('tools/get-fonts.js'), '--check', '--accept-sizes'], { encoding: 'utf8' });
  assert.strictEqual(r.status, fontsComplete() ? 0 : 1, 'the check reflects what fonts/ holds');
  assert.ok(!exists('fonts') || fontsComplete() || fs.readdirSync(at('fonts')).length === 0, 'fonts/ is either empty or complete, never half-filled');
});

/* ------------------------------------------------------------------ the privacy page against the finished page */
const keysIn = body => new Set([...body.matchAll(/bestday\.v1\.[a-z]+/g)].map(m => m[0]));
const $id = (w, id) => w.document.getElementById(id);
const onScreen = (w, id) => $id(w, id).classList.contains('on');
const ANSWERS = {
  wake: 'Usually up around 7:30. Slept maybe 6 hours, woke up twice.', keystone: 'Finish the slides for the Thursday client presentation.',
  freeHours: 'About 4 hours that are actually mine, after work.', obstacles: 'YouTube mostly. I sit down to work and lose an hour before I notice.',
  peakTime: 'Sharp in the morning until about 11. I crash hard around 3pm.', avoiding: 'Calling the bank about the loan paperwork. Been two weeks.',
  feeling: 'Like I got ahead for once instead of just keeping up.',
};

test('S16 storage-key gate: the keys the page and its parts write are exactly the eight the privacy page describes', () => {
  const used = keysIn(readPage());
  for (const f of fs.readdirSync(at('parts'))) if (/^(learn|song-env|head|foot|shell)/.test(f) && /\.(js|html|css)$/.test(f)) for (const k of keysIn(text('parts/' + f))) used.add(k);
  const documented = new Set([...dom(text('privacy.html')).querySelectorAll('dt code')].map(c => c.textContent));
  assert.deepStrictEqual([...used].filter(k => !documented.has(k)).sort(), [], 'keys the page writes but the privacy page does not describe');
  assert.deepStrictEqual([...documented].filter(k => !used.has(k)).sort(), [], 'keys the privacy page describes but nothing writes');
  assert.deepStrictEqual([...used].sort(), KEYS.slice().sort());
});

test('S17 the page footer has the "Erase my data" control that the privacy page and the terms line point to', () => {
  const d = dom(readPage());
  const b = d.querySelector('footer.foot #eraseBtn');
  assert.ok(b, 'no erase control in the footer');
  assert.match(b.textContent, /Erase my data/);
  assert.match(d.getElementById('eraseQ').textContent, /everything BestDay keeps in this browser/);
  const label = d.querySelector('label.chk');
  assert.ok(label.querySelector('a[href="terms.html"]') && label.querySelector('a[href="privacy.html"]'), 'the terms checkbox links to both legal pages');
  assert.strictEqual(label.querySelector('a[href="terms.html"]').getAttribute('target'), '_blank');
});

test('S18 the sites picker keeps only the names of the ticked sites: the profile key holds an empty handle and the names, and no ticks save nothing', () => {
  const w = load();
  assert.ok($id(w, 's-sites'), 'the page has the sites picker');
  w.eval('begin()');
  assert.ok(onScreen(w, 's-sites'), 'Get started opens the picker');
  for (const i of w.document.querySelectorAll('#sList input')) i.checked = ['GitHub', 'Strava'].includes(i.value);
  $id(w, 'sList').dispatchEvent(new w.Event('change', { bubbles: true }));
  w.eval('confirmSites()');
  assert.deepStrictEqual(JSON.parse(w.localStorage.getItem('bestday.v1.profile')), { v: 1, handle: '', sites: ['GitHub', 'Strava'] });
  const none = load();
  none.eval('begin(); confirmSites()');
  assert.strictEqual(none.localStorage.getItem('bestday.v1.profile'), null, 'no ticks, no profile');
});

test('S19 the consent record holds the terms version and a date and nothing else, and the pages carry that version', () => {
  const w = load();
  $id(w, 'tc').checked = true; $id(w, 'tc').dispatchEvent(new w.Event('change'));
  w.eval('begin()');
  const rec = JSON.parse(w.localStorage.getItem('bestday.v1.consent'));
  assert.deepStrictEqual(Object.keys(rec).sort(), ['date', 'terms', 'v']);
  assert.match(rec.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.strictEqual(rec.terms, w.eval('TERMS_VERSION'));
  for (const f of ['terms.html', 'privacy.html']) assert.ok(text(f).includes('Version ' + rec.terms), f + ' says another version than the page');
});

test('S20 "Erase my data" removes all eight keys the privacy page lists, after a real day, a second locked plan, a song choice and a game round', async () => {
  const w = load({ fastTimers: 8 });
  const settle = async () => { await until(() => onScreen(w, 's-reveal') || onScreen(w, 's-more'), 5000); if (onScreen(w, 's-more')) w.eval('S.extraAsked = 1; S.tasks = buildTasks(S.sig, S.answers); reveal()'); };
  $id(w, 'tc').checked = true; $id(w, 'tc').dispatchEvent(new w.Event('change'));
  w.eval('begin()');
  for (const i of w.document.querySelectorAll('#sList input')) i.checked = i.value === 'GitHub';
  $id(w, 'sList').dispatchEvent(new w.Event('change', { bubbles: true }));
  w.eval('confirmSites(); startQuestions()');
  const day = async () => { w.eval(`S.answers = ${JSON.stringify(ANSWERS)}; S.qi = S.questions.length - 1; analyze()`); await settle(); };
  await day();
  w.eval("go('s-preview'); go('s-when'); beginDay(false); S.tasks.forEach(t => S.checked.add(t.id)); finishDay()");
  w.eval('nextDay(); if (S.witch.pending) dismissGuess()');
  await day();
  w.eval("go('s-preview'); go('s-when'); beginDay(false)");
  $id(w, 'songAuto').checked = false; $id(w, 'songAuto').dispatchEvent(new w.Event('change'));
  w.eval("Learn.open('daily')");
  $id(w, 'lrn-fact').click();
  const before = Object.keys(w.localStorage).filter(k => k.startsWith('bestday.')).sort();
  assert.deepStrictEqual(before, KEYS.slice().sort(), 'the day really did create all eight keys');
  w.eval('eraseNow()');
  assert.deepStrictEqual(Object.keys(w.localStorage).filter(k => k.startsWith('bestday.')), [], 'something survived the erase');
  assert.match($id(w, 'eraseDone').textContent, /^Done\. Your BestDay data is erased from this browser\.$/);
  assert.ok(onScreen(w, 's-welcome'));
  assert.deepStrictEqual(w.__errors, []);
});

run();
