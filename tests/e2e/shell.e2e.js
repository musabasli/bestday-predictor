/* Real-browser checks for the launch shell: the real Content-Security-Policy and headers, no outside requests,
   self-hosted fonts, the legal pages and the 404 page at 320 px, the erase button, and the footer links.
   The project is served by serve({ headers: true }), which applies _headers the way Cloudflare Pages does, so
   a policy violation in these tests is one a visitor would hit. Run: BESTDAY_HTML=<root>/index.c.html node run.js shell

   Tests that need the self-hosted font files (fonts applied, zero outside requests) print one SKIPPED line and
   pass while fonts/ is empty; until then the only outside origin allowed is Google Fonts, and policy violations
   about it are ignored. Everything else runs always. */
const fs = require('fs');
const path = require('path');
const { test, run, assert, serve, pw, PAGE, ROOT, sleep, fileUrl } = require('../lib');
const { FILES: FONT_FILES } = require('../../tools/get-fonts');
const { DEFAULT_MAIL } = require('../../tools/make-dist');

const GOOGLE = /fonts\.(googleapis|gstatic)\.com/;
const fontsComplete = () => FONT_FILES.every(f => fs.existsSync(path.join(ROOT, 'fonts', f.out)));
const skipped = (id, why) => console.log(`  SKIPPED  ${id}: ${why}`);
const RICH = {
  wake: 'Usually up around 7:30. Slept maybe 6 hours, woke up twice.', keystone: 'Finish the slides for the Thursday client presentation.',
  freeHours: 'About 4 hours that are actually mine, after work.', obstacles: 'YouTube mostly. I sit down to work and lose an hour before I notice.',
  peakTime: 'Sharp in the morning until about 11. I crash hard around 3pm.', avoiding: 'Calling the bank about the loan paperwork. Been two weeks.',
  feeling: 'Like I got ahead for once instead of just keeping up.',
};

let env = null;
async function getEnv() {
  if (!env) { const base = await serve({ headers: true }); const browser = await pw().chromium.launch(); env = { base, browser }; }
  return env;
}
/* a page that records console errors, page errors, every request and every policy violation */
async function open(viewport = { width: 1000, height: 900 }) {
  const { browser } = await getEnv();
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const seen = { errors: [], requests: [] };
  page.on('console', m => { if (m.type() === 'error') seen.errors.push(m.text()); });
  page.on('pageerror', e => seen.errors.push('page error: ' + e.message));
  page.on('request', r => seen.requests.push(r.url()));
  await page.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
  return { page, seen, ctx };
}
const url = p => `${env.base.url}${p}`;
const violations = async page => (await page.evaluate(() => window.__csp || [])).filter(v => fontsComplete() || !GOOGLE.test(v));
const cleanErrors = seen => seen.errors.filter(e => fontsComplete() || !GOOGLE.test(e) && !/Content Security Policy|Refused to/.test(e));

test('E1 the real headers come with every page, and _headers is applied the way Pages does it', async () => {
  const { page } = await open();
  await getEnv();
  const home = await page.goto(url('/' + PAGE));
  const h = home.headers();
  for (const [k, v] of [['x-content-type-options', 'nosniff'], ['x-frame-options', 'DENY'], ['referrer-policy', 'strict-origin-when-cross-origin']]) assert.strictEqual(h[k], v, k);
  assert.match(h['content-security-policy'], /default-src 'self'.*frame-ancestors 'none'/);
  const res = await page.request.get(url('/witch/idle.webp'));
  assert.match(res.headers()['cache-control'], /max-age=86400/);
  const man = await page.request.get(url('/site.webmanifest'));
  assert.strictEqual(man.headers()['content-type'], 'application/manifest+json');
  assert.strictEqual((await page.request.get(url('/_headers'))).status(), 404, '_headers is read by Pages, not served');
  assert.strictEqual((await page.request.get(url('/privacy'))).status(), 200, '/privacy serves privacy.html');
  assert.strictEqual((await page.request.get(url('/terms'))).status(), 200);
  const lost = await page.request.get(url('/definitely/not/here'));
  assert.strictEqual(lost.status(), 404);
  assert.match(await lost.text(), /This page is not here/);
  const red = await page.request.get(url('/privacy-policy'), { maxRedirects: 0 });
  assert.ok([301, 302, 308].includes(red.status()) && red.headers().location === '/privacy', 'vanity path redirects to /privacy');
});

test('E2 the page makes no request to any other origin, and the three font families are applied from the site (runs once fonts/ holds the files)', async () => {
  const { page, seen } = await open();
  await page.goto(url('/' + PAGE));
  await page.waitForLoadState('networkidle');
  const outside = seen.requests.filter(u => !u.startsWith(env.base.url) && !u.startsWith('data:') && !u.startsWith('blob:'));
  if (!fontsComplete()) {
    skipped('E2', 'fonts/ is empty, so the page still asks Google for its fonts; run node tools/get-fonts.js, then this checks that nothing leaves the site');
    assert.ok(outside.every(u => GOOGLE.test(u)), 'until the fonts are local the only outside origin is Google Fonts, got ' + outside.join(', '));
    return;
  }
  assert.deepStrictEqual(outside, [], 'requests to other origins');
  const loaded = await page.evaluate(async () => { await document.fonts.ready; return [...new Set([...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/"/g, '')))].sort(); });
  for (const fam of ['Caveat', 'Grandstander', 'Nunito']) assert.ok(loaded.includes(fam), `${fam} is not loaded; loaded: ${loaded.join(', ')}`);
  assert.ok(seen.requests.some(u => /\/fonts\/nunito-latin\.woff2$/.test(u)), 'Nunito came from /fonts/');
  assert.deepStrictEqual(await violations(page), []);
});

test('E2b opened from disk (file://), the page and the two legal pages log no error, ask the network for nothing, and still draw with the three families (runs once fonts/ holds the files)', async () => {
  if (!fontsComplete()) return skipped('E2b', 'fonts/ is empty; run node tools/get-fonts.js, then this checks the fonts on a page opened from disk');
  for (const name of [PAGE, 'privacy.html', 'terms.html']) {
    const { page, seen, ctx } = await open();
    await page.goto(fileUrl(name));
    await page.waitForLoadState('networkidle');
    const loaded = await page.evaluate(async () => { await document.fonts.ready; return [...new Set([...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/"/g, '')))].sort(); });
    for (const fam of ['Caveat', 'Grandstander', 'Nunito']) assert.ok(loaded.includes(fam), `${name} from disk: ${fam} is not loaded; loaded: ${loaded.join(', ')}`);
    assert.deepStrictEqual(seen.errors, [], name + ' from disk: console errors');   // a font preload shows up here: Chromium refuses it on file://
    assert.deepStrictEqual(seen.requests.filter(u => !u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:')), [], name + ' from disk asked the network for something');
    await ctx.close();
  }
});

for (const [name, route, h1] of [['privacy.html', '/privacy.html', 'Privacy and KVKK notice'], ['terms.html', '/terms.html', 'Terms of use'], ['extensionless /privacy', '/privacy', 'Privacy and KVKK notice'], ['the 404 page', '/no/such/page', 'This page is not here']]) {
  test(`E3 ${name} renders with no console error and no sideways scroll at 320 px, with tappable links`, async () => {
    const { page, seen } = await open({ width: 320, height: 700 });
    await getEnv();
    const resp = await page.goto(url(route));
    assert.strictEqual(resp.status(), route === '/no/such/page' ? 404 : 200);
    assert.strictEqual((await page.textContent('h1')).trim(), h1);
    await page.waitForLoadState('networkidle');
    // the browser itself logs "status of 404" for the document of a 404 page; that one line is expected there
    assert.deepStrictEqual(cleanErrors(seen).filter(e => !(route === '/no/such/page' && /status of 404/.test(e))), [], 'console errors');
    assert.deepStrictEqual(await violations(page), [], 'policy violations');
    const m = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: document.documentElement.clientWidth }));
    assert.ok(m.scroll <= m.width, `sideways scroll: page is ${m.scroll} px wide in a ${m.width} px window`);
    const small = await page.evaluate(() => [...document.querySelectorAll('.pages a, .toc a, .bye a, button')].filter(e => e.getBoundingClientRect().height < 43.5).map(e => e.textContent.trim()));
    assert.deepStrictEqual(small, [], 'tap targets under 44 px');
    assert.strictEqual(await page.evaluate(() => document.documentElement.lang), 'en');
    const outside = seen.requests.filter(u => !u.startsWith(env.base.url) && !u.startsWith('data:'));
    assert.deepStrictEqual(outside, [], 'legal and 404 pages never leave the site (not even for fonts)');
  });
}

test('E4 the links on the legal pages work: each page leads to the other and back to the app, the table of contents jumps to its sections', async () => {
  const { page } = await open({ width: 1000, height: 900 });
  await getEnv();
  await page.goto(url('/privacy.html'));
  await page.click('.pages a[href="terms.html"]');
  await page.waitForURL(/\/terms\.html$/);
  assert.strictEqual((await page.textContent('h1')).trim(), 'Terms of use');
  await page.click('.bye a[href="privacy.html"]');
  await page.waitForURL(/\/privacy\.html$/);
  assert.strictEqual((await page.request.get(url('/index.html'))).status(), 200);
  assert.ok(await page.$('.pages a[href="index.html"]') && await page.$('.brand[href="index.html"]'), 'two ways back to the app');
  await page.click('.toc a[href="#kvkk"]');
  await page.waitForFunction(() => location.hash === '#kvkk');
  const inView = await page.evaluate(() => { const r = document.getElementById('kvkk').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; });
  assert.ok(inView, 'the KVKK section scrolled into view');
  for (const href of await page.$$eval('main a[href]', as => as.map(a => a.getAttribute('href')))) {
    if (/^(mailto:|#)/.test(href)) continue;
    const status = (await page.request.get(url('/' + href.split('#')[0]))).status();
    assert.strictEqual(status, 200, href);
  }
});

test('E5 the erase button removes every bestday.* item and nothing else, says so in a live region, and reminds you to reload an open tab', async () => {
  const { page, seen } = await open();
  await getEnv();
  await page.goto(url('/privacy.html#erase'));
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('bestday.v1.deck', '{}'); localStorage.setItem('bestday.v1.learn', '{}'); localStorage.setItem('bestday.other', 'x'); localStorage.setItem('keep.me', 'y'); });
  await page.click('#eraseBtn');
  assert.deepStrictEqual(await page.evaluate(() => Object.keys(localStorage)), ['keep.me']);
  const msg = await page.textContent('#eraseOut');
  assert.match(msg, /Removed 3 items/);
  assert.match(msg, /reload that tab/);
  assert.strictEqual(await page.getAttribute('#eraseOut', 'aria-live'), 'polite');
  await page.click('#eraseBtn');
  assert.match(await page.textContent('#eraseOut'), /nothing/i);
  assert.deepStrictEqual(await violations(page), [], 'the inline script runs under the real policy');
  assert.deepStrictEqual(cleanErrors(seen), []);
});

test('E6 the footer links of the page are at least 44 px tall and open Terms, Privacy and the KVKK notice in a new tab; Contact is a mailto', async () => {
  for (const width of [1000, 375]) {
    const { page, ctx } = await open({ width, height: 800 });
    await getEnv();
    await page.goto(url('/' + PAGE));
    const links = await page.$$eval('footer.foot nav.sh-links a', as => as.map(a => ({ text: a.textContent, href: a.getAttribute('href'), h: a.getBoundingClientRect().height })));
    assert.deepStrictEqual(links.map(l => l.text), ['Terms', 'Privacy', 'KVKK', 'Contact']);
    for (const l of links) assert.ok(l.h >= 43.5, `${l.text} is ${l.h} px tall at ${width} px`);
    assert.strictEqual(links[3].href, 'mailto:' + DEFAULT_MAIL);
    for (const [label, tail, title] of [['Terms', /\/terms\.html$/, /Terms of use/], ['Privacy', /\/privacy\.html$/, /Privacy and KVKK/], ['KVKK', /\/privacy\.html#kvkk$/, /Privacy and KVKK/]]) {
      const [popup] = await Promise.all([page.waitForEvent('popup'), page.click(`footer.foot nav.sh-links a:text-is("${label}")`)]);
      await popup.waitForLoadState('domcontentloaded');
      assert.match(popup.url(), tail, label);
      assert.match(await popup.title(), title);
      await popup.close();
    }
    assert.strictEqual(await page.evaluate(() => document.getElementById('s-welcome').classList.contains('on')), true, 'the app stayed where it was');
    await ctx.close();
  }
});

test('E7 a whole day (questions, witch, forecast, plan, lock, ticks, finish, card) runs under the real policy with no violation, no console error, and only documented storage keys', async () => {
  const { page, seen } = await open({ width: 1000, height: 1100 });
  await getEnv();
  await page.goto(url('/' + PAGE));
  await sleep(500);
  const oracleOpen = () => page.evaluate(() => { const o = document.getElementById('oracle'); return !!o && !o.hidden; });
  const tapGuess = async () => { for (let i = 0; i < 4 && await oracleOpen(); i++) { await page.click('#oOpts button >> nth=0'); await sleep(250); } };
  await page.check('#tc');
  await page.click('#beginBtn');
  await sleep(300);
  const skip = page.locator('.screen.on button', { hasText: /skip/i }).first();
  if (await skip.count()) await skip.click();
  if (!(await page.evaluate(() => document.getElementById('s-q').classList.contains('on')))) await page.evaluate(() => startQuestions());
  const total = await page.evaluate(() => S.questions.length);
  for (let i = 0; i < total; i++) {
    const key = await page.evaluate(() => S.questions[S.qi].key);
    await page.fill('#qIn', RICH[key] || 'Not sure, honestly.');
    await page.click('#nextBtn');
    await sleep(300);
    await tapGuess();
  }
  await page.waitForSelector('#s-reveal.on, #s-more.on', { timeout: 8000 });
  if (await page.evaluate(() => document.getElementById('s-more').classList.contains('on'))) {
    await page.click('#moreBtn');
    for (const t of ['About 7 hours.', 'A call at ten.', 'Just opening the file.', 'Phone, mid-morning.']) {
      if (!(await page.evaluate(() => document.getElementById('s-q').classList.contains('on')))) break;
      await page.fill('#qIn', t); await page.click('#nextBtn'); await sleep(250);
    }
    await page.waitForSelector('#s-reveal.on', { timeout: 8000 });
  }
  await page.waitForFunction(() => { const o = document.getElementById('oracle'); return !!o && !o.hidden; }, null, { timeout: 4500 }).catch(() => {});
  await tapGuess();
  await page.click('#planBtn');
  await page.waitForSelector('#s-preview.on');
  assert.match(await page.textContent('#ad-preview'), /Sponsored/);
  await page.click('text=These work, lock them in');
  await page.click('text=Start today');
  await page.waitForSelector('#s-active.on');
  const tasks = page.locator('#actTasks .task');
  for (let i = 0, n = await tasks.count(); i < n; i++) await tasks.nth(i).click();
  await page.click('#finishBtn');
  await page.waitForSelector('#s-done.on');
  await page.click('#tarot');
  await sleep(300);
  assert.deepStrictEqual(await violations(page), [], 'policy violations');
  assert.deepStrictEqual(cleanErrors(seen), [], 'console errors');
  const documented = await page.evaluate(async () => { const t = await fetch('/privacy.html').then(r => r.text()); return [...t.matchAll(/<code>(bestday\.v1\.[a-z]+)<\/code>/g)].map(m => m[1]); });
  const kept = await page.evaluate(() => Object.keys(localStorage));
  assert.ok(kept.length > 0, 'the day saved something');
  assert.deepStrictEqual(kept.filter(k => !documented.includes(k)), [], 'storage keys the privacy page does not describe');
  assert.strictEqual(await page.evaluate(() => document.cookie), '', 'no cookies');
  if (fontsComplete()) assert.deepStrictEqual(seen.requests.filter(u => !u.startsWith(env.base.url) && !u.startsWith('data:')), [], 'no request left the site');
  else skipped('E7 (outside requests)', 'fonts/ is empty');
  // and the footer's "Erase my data" takes all of it away again
  await page.click('#eraseBtn');
  await page.click('#eraseYes');
  assert.deepStrictEqual(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('bestday.'))), [], 'Erase my data left something behind');
  assert.match(await page.textContent('#eraseDone'), /erased from this browser/);
});

test('E8 witch sparkles (rule R6, which jsdom cannot draw): answering draws sparkles when motion is allowed, and none under reduced motion', async () => {
  for (const [motion, expectSparks] of [['no-preference', true], ['reduce', false]]) {
    const { page, ctx } = await open();
    await page.emulateMedia({ reducedMotion: motion });
    await getEnv();
    await page.goto(url('/' + PAGE));
    await page.check('#tc');
    await page.click('#beginBtn');
    await sleep(300);
    const skip = page.locator('.screen.on button', { hasText: /skip/i }).first();
    if (await skip.count()) await skip.click();
    if (!(await page.evaluate(() => document.getElementById('s-q').classList.contains('on')))) await page.evaluate(() => startQuestions());
    await page.fill('#qIn', RICH.keystone);
    await page.click('#nextBtn');
    await sleep(120);
    const sparks = await page.evaluate(() => document.querySelectorAll('#fx .spark').length);
    const popped = await page.evaluate(() => document.getElementById('wFace').classList.contains('pop'));
    if (expectSparks) assert.ok(sparks > 0, 'no sparkles with motion allowed'); else { assert.strictEqual(sparks, 0, 'sparkles under reduced motion'); assert.strictEqual(popped, false, 'the face popped under reduced motion'); }
    await ctx.close();
  }
});

test('E9 the home page has no sideways scroll at 320 and 375 px', async () => {
  for (const width of [320, 375]) {
    const { page, ctx } = await open({ width, height: 800 });
    await getEnv();
    await page.goto(url('/' + PAGE));
    await sleep(400);
    const m = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: document.documentElement.clientWidth }));
    assert.ok(m.scroll <= m.width, `home page is ${m.scroll} px wide in a ${m.width} px window`);
    await ctx.close();
  }
});

process.on('exit', () => { try { if (env) { env.browser.close(); env.base.close(); } } catch (e) { /* the process is ending anyway */ } });
run();
