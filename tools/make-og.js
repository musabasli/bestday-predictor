#!/usr/bin/env node
// Draws the site's icons and the share image with Playwright (real Chromium), so they can be made again:
//
//   node tools/make-og.js           write favicon.svg, icon-192.png, icon-512.png, apple-touch-icon.png and og.png
//   node tools/make-og.js --check   change nothing; exit 1 unless every file exists with the right pixel size
//
// The mark is the crescent from the page's brand block. The share image shows the witch (witch/full.webp), the
// name and the slogan on the page's dark background. When fonts/ holds the self-hosted fonts (after
// tools/get-fonts.js) they are used; before that a system font stands in, so run this again after get-fonts.js.
// Needs Playwright, which lives in tests/node_modules (cd tests && npm install && npx playwright install chromium).
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = {
  svg: path.join(ROOT, 'favicon.svg'),
  icons: [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]],
  og: path.join(ROOT, 'og.png'),
};
const SIZES = { 'icon-192.png': [192, 192], 'icon-512.png': [512, 512], 'apple-touch-icon.png': [180, 180], 'og.png': [1200, 630] };

/* the mark: the crescent of the page's brand block (an 18 by 18 path), on the amber to orange gradient */
const CRESCENT = 'M11.5 1.5a7.5 7.5 0 1 0 5 12.2A6 6 0 1 1 11.5 1.5z';
const GRADIENT = '<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb020"/><stop offset="1" stop-color="#ff7a3d"/></linearGradient>';
const mark = (size, radius) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}"><defs>${GRADIENT}</defs><rect width="64" height="64" rx="${radius}" fill="url(#g)"/><path transform="translate(15 15) scale(1.889)" d="${CRESCENT}" fill="#2a1500"/></svg>`;
const faviconSvg = () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="BestDay"><defs>${GRADIENT}</defs><rect width="64" height="64" rx="18" fill="url(#g)"/><path transform="translate(15 15) scale(1.889)" d="${CRESCENT}" fill="#2a1500"/></svg>\n`;

function pngSize(file) {
  const b = fs.readFileSync(file);
  if (b.length < 24 || b.readUInt32BE(0) !== 0x89504e47) return null;
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}
function check() {
  let bad = 0;
  if (!fs.existsSync(OUT.svg)) { console.log('missing favicon.svg'); bad++; }
  for (const [name, [w, h]] of Object.entries(SIZES)) {
    const f = path.join(ROOT, name);
    const s = fs.existsSync(f) ? pngSize(f) : null;
    if (!s || s[0] !== w || s[1] !== h) { console.log(`${name}: expected ${w}x${h}, found ${s ? s.join('x') : 'nothing'}`); bad++; }
  }
  console.log(bad ? `${bad} problem(s)` : 'all icon and share files are present with the right size');
  process.exit(bad ? 1 : 0);
}

/* the self-hosted fonts, as data URLs, when they have been downloaded */
function fontCss() {
  const dir = path.join(ROOT, 'fonts');
  const want = [['Nunito', 'nunito', '400 800'], ['Grandstander', 'grandstander', '500 800'], ['Caveat', 'caveat', '500 700']];
  let css = '', found = 0;
  for (const [family, base, weight] of want) {
    for (const part of ['latin', 'latin-ext']) {
      const f = path.join(dir, `${base}-${part}.woff2`);
      if (!fs.existsSync(f)) continue;
      found++;
      css += `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${fs.readFileSync(f).toString('base64')}) format('woff2');}\n`;
    }
  }
  return { css, found };
}

function shareHtml(witchData, fonts) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${fonts}
*{box-sizing:border-box;margin:0;padding:0}
body{width:1200px;height:630px;overflow:hidden;position:relative;color:#e9ecf2;font-family:'Nunito','Segoe UI',system-ui,sans-serif;
  background:radial-gradient(900px 520px at 80% -10%,rgba(255,176,32,.16),transparent 60%),radial-gradient(700px 500px at 5% 105%,rgba(74,222,128,.10),transparent 60%),#0a0b0e}
.card{position:absolute;left:44px;top:44px;right:44px;bottom:44px;overflow:hidden;border:1px solid #262b36;border-radius:34px;background:linear-gradient(180deg,#15181f,#101218);box-shadow:0 30px 80px rgba(0,0,0,.5)}
.brand{position:absolute;left:96px;top:84px;display:flex;align-items:center;gap:18px}
.brand svg{display:block;border-radius:16px;box-shadow:0 0 36px rgba(255,140,40,.35)}
.brand b{font-family:'Grandstander','Nunito',ui-rounded,'Segoe UI Rounded','Segoe UI',sans-serif;font-weight:700;font-size:30px;letter-spacing:-.4px}
.brand b i{font-style:normal;color:#6b7486;font-weight:400}
h1{position:absolute;left:96px;top:170px;width:580px;font-family:'Grandstander','Nunito',ui-rounded,'Segoe UI Rounded','Segoe UI',sans-serif;font-weight:700;font-size:78px;line-height:1.02;letter-spacing:-2px}
h1 span{display:block;color:#ffb020}
.slogan{position:absolute;left:96px;top:372px;width:580px;line-height:1.08;font-family:'Caveat','Segoe Script','Brush Script MT',cursive;font-weight:700;font-size:52px;color:#ffb020;transform:rotate(-2deg);transform-origin:left center}
.sub{position:absolute;left:96px;top:512px;width:580px;font-size:24px;color:#98a1b2}
.witch{position:absolute;right:92px;bottom:44px;height:540px;filter:drop-shadow(0 18px 34px rgba(0,0,0,.55))}
.glow{position:absolute;right:130px;top:150px;width:360px;height:360px;border-radius:50%;background:radial-gradient(circle,rgba(255,176,32,.28),rgba(255,176,32,0) 68%)}
</style></head><body>
<div class="card"></div>
<div class="glow"></div>
<div class="brand">${mark(64, 18)}<b>BestDay<i>.predictor</i></b></div>
<h1>Tomorrow,<span>predicted.</span></h1>
<div class="slogan">Hocus pocus, find your focus.</div>
<div class="sub">A daily forecast, a plan, and a short daily game.</div>
<img class="witch" src="${witchData}" alt="">
</body></html>`;
}

async function main() {
  if (process.argv.includes('--check')) return check();
  let playwright;
  try { playwright = require(path.join(ROOT, 'tests', 'node_modules', 'playwright')); }
  catch (e) { try { playwright = require('playwright'); } catch (e2) { console.error('make-og: Playwright is not installed. Run: cd tests && npm install && npx playwright install chromium'); process.exit(1); } }
  const witch = path.join(ROOT, 'witch', 'full.webp');
  if (!fs.existsSync(witch)) { console.error('make-og: witch/full.webp is missing'); process.exit(1); }
  const witchData = 'data:image/webp;base64,' + fs.readFileSync(witch).toString('base64');
  const { css, found } = fontCss();

  fs.writeFileSync(OUT.svg, faviconSvg());
  console.log('wrote favicon.svg');
  const browser = await playwright.chromium.launch();
  try {
    const page = await browser.newPage({ deviceScaleFactor: 1 });
    // icons are full-bleed squares (no rounded corners): the mark sits inside the central 60 percent, so the same file serves "any" and "maskable"
    for (const [name, size] of OUT.icons) {
      await page.setViewportSize({ width: size, height: size });
      await page.setContent(`<!doctype html><body style="margin:0;background:#ffb020">${mark(size, 0)}</body>`);
      await page.screenshot({ path: path.join(ROOT, name), type: 'png', clip: { x: 0, y: 0, width: size, height: size } });
      console.log(`wrote ${name} (${size}x${size})`);
    }
    await page.setViewportSize({ width: 1200, height: 630 });
    await page.setContent(shareHtml(witchData, css));
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);
    await page.screenshot({ path: OUT.og, type: 'png', clip: { x: 0, y: 0, width: 1200, height: 630 } });
    console.log('wrote og.png (1200x630)' + (found ? ` with ${found} site font files` : ' with a system font (run get-fonts.js, then this again)'));
  } finally { await browser.close(); }
  check();
}
main().catch(e => { console.error(e); process.exit(1); });
