#!/usr/bin/env node
// The one step that puts the site's fonts on the site itself, so no visitor's browser talks to Google.
//
//   node tools/get-fonts.js            download, check, and wire everything (it downloads files)
//   node tools/get-fonts.js --check    change nothing, no network; say whether fonts/ is complete and valid
//   node tools/get-fonts.js --force    download again even if fonts/ already holds valid files
//   node tools/get-fonts.js --accept-sizes   keep a file whose size differs from the table below (its signature must still be woff2)
//   node tools/get-fonts.js --from <folder>  take the six files and OFL.txt from a folder you filled yourself, instead of downloading
//                                            (they replace what fonts/ holds, after the same checks)
//
// What it does, in order:
//   1. downloads six variable woff2 files (latin and latin-ext for Nunito, Caveat and Grandstander, about 255 KB in all)
//      and the SIL Open Font License text of the three families, from the Fontsource packages on jsDelivr, pinned to one version
//   2. checks every file: exact size from the table, the woff2 signature, and the length field inside the file
//   3. writes them to fonts/ together with fonts/OFL.txt and fonts/fonts.css
//   4. renames parts/fonts.css.ready to parts/fonts.css (the splice then picks it up)
//   5. fills the marked font block of privacy.html, terms.html and 404.html
//   6. removes the two Google Fonts link lines from parts/head.html (and puts no font preload in their place, see fixHead)
//   7. runs `node tools/splice.js --only head,fonts-css`
//   8. draws og.png again with the real fonts (tools/make-og.js; a failure here is only a warning)
// Nothing else changes. Until this has run, the working copy keeps using Google Fonts and tools/make-dist.js refuses to build.
const fs = require('fs');
const path = require('path');
const https = require('https');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const VERSION = '5.3.0';   // @fontsource-variable/* version the sizes below were read from
const FILES = [
  { out: 'nunito-latin.woff2', pkg: 'nunito', file: 'nunito-latin-wght-normal.woff2', size: 39128 },
  { out: 'nunito-latin-ext.woff2', pkg: 'nunito', file: 'nunito-latin-ext-wght-normal.woff2', size: 35588 },
  { out: 'caveat-latin.woff2', pkg: 'caveat', file: 'caveat-latin-wght-normal.woff2', size: 74932 },
  { out: 'caveat-latin-ext.woff2', pkg: 'caveat', file: 'caveat-latin-ext-wght-normal.woff2', size: 29472 },
  { out: 'grandstander-latin.woff2', pkg: 'grandstander', file: 'grandstander-latin-wght-normal.woff2', size: 42376 },
  { out: 'grandstander-latin-ext.woff2', pkg: 'grandstander', file: 'grandstander-latin-ext-wght-normal.woff2', size: 33964 },
];
const FAMILIES = [['Nunito', 'nunito'], ['Caveat', 'caveat'], ['Grandstander', 'grandstander']];
const base = pkg => `https://cdn.jsdelivr.net/npm/@fontsource-variable/${pkg}@${VERSION}`;
const FONTS = path.join(ROOT, 'fonts');
const PARTS = path.join(ROOT, 'parts');

const args = process.argv.slice(2);
const has = f => args.includes(f);
const from = has('--from') ? path.resolve(args[args.indexOf('--from') + 1] || '') : null;   // a folder to copy from instead of downloading

function get(url, redirects = 5) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'font-fetch' }, timeout: 30000 }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
        res.resume(); resolve(get(new URL(res.headers.location, url).href, redirects - 1)); return;
      }
      if (res.statusCode !== 200) { res.resume(); reject(new Error(`${url}: HTTP ${res.statusCode}`)); return; }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
    });
    req.on('timeout', () => req.destroy(new Error(`${url}: timed out`)));
    req.on('error', reject);
  });
}

/* what is wrong with these bytes as one of our font files (empty string when nothing is) */
function problemWith(buf, f, acceptSizes) {
  if (buf.length < 44 || buf.slice(0, 4).toString('latin1') !== 'wOF2') return 'not a woff2 file (signature)';
  if (buf.readUInt32BE(8) !== buf.length) return `woff2 length field ${buf.readUInt32BE(8)} does not match the ${buf.length} bytes`;
  if (buf.length !== f.size && !acceptSizes) return `size ${buf.length} bytes, expected ${f.size}`;
  return '';
}
function checkDir(acceptSizes) {
  const bad = [];
  for (const f of FILES) {
    const p = path.join(FONTS, f.out);
    if (!fs.existsSync(p)) { bad.push(`${f.out}: missing`); continue; }
    const why = problemWith(fs.readFileSync(p), f, acceptSizes);
    if (why) bad.push(`${f.out}: ${why}`);
  }
  for (const extra of ['OFL.txt']) if (!fs.existsSync(path.join(FONTS, extra))) bad.push(`${extra}: missing`);
  return bad;
}

/* the @font-face rules, one per line, whichever of the two files holds them */
function ruleLines() {
  const f = ['fonts.css', 'fonts.css.ready'].map(n => path.join(PARTS, n)).find(p => fs.existsSync(p));
  if (!f) throw new Error('parts/fonts.css.ready is missing');
  return fs.readFileSync(f, 'utf8').split(/\r?\n/).filter(l => l.startsWith('@font-face'));
}
const FONT_BLOCK = /\/\* @part fonts-css \*\/[\s\S]*?\/\* @end fonts-css \*\//;
function fillBlock(file, lines) {
  const p = path.join(ROOT, file);
  if (!fs.existsSync(p)) return console.log(`  skipped ${file} (not there)`);
  const html = fs.readFileSync(p, 'utf8');
  if (!FONT_BLOCK.test(html)) return console.log(`  skipped ${file} (no marked font block)`);
  fs.writeFileSync(p, html.replace(FONT_BLOCK, () => `/* @part fonts-css */\n${lines.join('\n')}\n/* @end fonts-css */`));
  console.log(`  filled the font block in ${file}`);
}
function fixHead() {
  const p = path.join(PARTS, 'head.html');
  let html = fs.readFileSync(p, 'utf8');
  const block = /<!-- fonts-google[^\n]*-->\n[\s\S]*?<!-- \/fonts-google -->\n?/;
  // Nothing takes their place, on purpose: no <link rel="preload"> for the fonts. A browser refuses a font preload on a
  // page opened from disk (index.html is meant to open that way too) and logs an error. The price, measured on
  // 28 November 2026 (slow 4G, cold cache, page sent uncompressed, medians of five loads): without a preload the first
  // paint came sooner (0.49 s against 0.75 s) and Nunito and Grandstander arrived about 0.6 s later (1.7 s against 1.1 s),
  // so a first visit on a slow line shows the fallback font a little longer. A second visit takes them from the cache.
  if (block.test(html)) { html = html.replace(block, ''); fs.writeFileSync(p, html); console.log('  parts/head.html: Google Fonts lines removed'); }
  else console.log('  parts/head.html: no Google Fonts block left (already done)');
  if (/fonts\.(googleapis|gstatic)\.com/.test(fs.readFileSync(p, 'utf8'))) throw new Error('parts/head.html still mentions Google Fonts');
}

async function main() {
  if (has('--check')) {
    const bad = checkDir(has('--accept-sizes'));
    if (bad.length) { console.log('fonts/ is not ready:\n  ' + bad.join('\n  ') + '\nRun: node tools/get-fonts.js'); process.exit(1); }
    console.log(`fonts/ holds all ${FILES.length} font files and the licence, and they pass the checks`);
    process.exit(0);
  }
  const acceptSizes = has('--accept-sizes');
  if (!from && !has('--force') && checkDir(acceptSizes).length === 0) console.log('fonts/ already holds valid files; skipping the download (use --force to fetch again)');
  else {
    const total = FILES.reduce((n, f) => n + f.size, 0);
    if (from) console.log(`Taking ${FILES.length} font files and OFL.txt from ${from}`);
    else console.log(`Downloading ${FILES.length} font files (${total} bytes) and 3 licence texts from cdn.jsdelivr.net, @fontsource-variable/*@${VERSION}`);
    const got = [];
    for (const f of FILES) {
      const url = from ? path.join(from, f.out) : `${base(f.pkg)}/files/${f.file}`;
      const buf = from ? fs.readFileSync(url) : await get(url);
      const why = problemWith(buf, f, acceptSizes);
      if (why) throw new Error(`${f.out} (${url}): ${why}. Nothing was written.`);
      got.push([f, buf]);
      console.log(`  ok ${f.out} ${buf.length} bytes`);
    }
    let ofl;
    if (from) {
      ofl = fs.readFileSync(path.join(from, 'OFL.txt'), 'utf8');
      if (!/SIL OPEN FONT LICENSE/i.test(ofl)) throw new Error('OFL.txt in that folder does not look like the SIL Open Font License. Nothing was written.');
    } else {
      ofl = 'The fonts in this folder are distributed under the SIL Open Font License, Version 1.1.\nEach family keeps its own copyright notice, given below.\n\n';
      for (const [name, pkg] of FAMILIES) {
        const text = (await get(`${base(pkg)}/LICENSE`)).toString('utf8');
        if (!/SIL OPEN FONT LICENSE/i.test(text)) throw new Error(`${pkg} LICENSE does not look like the SIL Open Font License. Nothing was written.`);
        ofl += `==================== ${name} ====================\n${text.trim()}\n\n`;
        console.log(`  ok licence for ${name}`);
      }
    }
    fs.mkdirSync(FONTS, { recursive: true });
    for (const [f, buf] of got) { fs.writeFileSync(path.join(FONTS, f.out + '.tmp'), buf); fs.renameSync(path.join(FONTS, f.out + '.tmp'), path.join(FONTS, f.out)); }
    fs.writeFileSync(path.join(FONTS, 'OFL.txt'), ofl);
  }

  const lines = ruleLines();
  fs.writeFileSync(path.join(FONTS, 'fonts.css'), `/* Self-hosted fonts, URLs relative to this folder. SIL Open Font License 1.1, see OFL.txt. */\n${lines.map(l => l.replace(/url\(fonts\//g, 'url(')).join('\n')}\n`);
  console.log('  wrote fonts/fonts.css');
  const ready = path.join(PARTS, 'fonts.css.ready'), live = path.join(PARTS, 'fonts.css');
  fs.writeFileSync(live, `/* Self-hosted fonts: Nunito (400 to 800), Grandstander (500 to 800) and Caveat (500 to 700), SIL Open Font License 1.1 (text in fonts/OFL.txt).\n   One variable file per family and script range. The latin-ext files carry the Turkish letters that the footer uses. */\n${lines.join('\n')}\n`);
  if (fs.existsSync(ready)) fs.unlinkSync(ready);
  console.log('  parts/fonts.css is in place');
  fillBlock('privacy.html', lines);
  fillBlock('terms.html', lines);
  fillBlock('404.html', lines.map(l => l.replace(/url\(fonts\//g, 'url(/fonts/')));
  fixHead();

  const sp = spawnSync(process.execPath, [path.join(__dirname, 'splice.js'), '--only', 'head,fonts-css'], { cwd: ROOT, encoding: 'utf8' });
  process.stdout.write(sp.stdout || ''); process.stderr.write(sp.stderr || '');
  if (sp.status !== 0) throw new Error('the splice failed; fix that, then run: node tools/splice.js');
  const og = spawnSync(process.execPath, [path.join(__dirname, 'make-og.js')], { cwd: ROOT, encoding: 'utf8' });
  if (og.status === 0) console.log('  og.png and the icons were drawn again with the site fonts');
  else console.log('  could not redraw og.png (run node tools/make-og.js yourself): ' + String(og.stderr || og.stdout).trim().split('\n')[0]);
  console.log('\nFonts are now served from this site. Next: node tools/splice.js (the other regions), node tools/make-dist.js.');
}

module.exports = { FILES, VERSION, FAMILIES };
if (require.main === module) main().catch(e => { console.error('get-fonts: ' + e.message); process.exit(1); });
