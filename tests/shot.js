/* Screenshots of the page for a human to look at: `node shot.js` (npm run shots).

   Serves the project with serve(), opens the page under test (PAGE, or BESTDAY_HTML) in real Chromium and walks
   the main path twice, at 1000x1000 and at 375x812:
     welcome, a question with the witch, the guess panel, the forecast, the plan, the active day, the done screen.
   The PNGs go to tests/shots/ as NAME-NN-screen.png (NAME is desk or mob). Page errors and console errors are
   printed, and the exit code is 1 when there were any. The walk answers with fixed sample text and taps the
   witch's first button ("Spot on"), so every run shows the same screens. */
const fs = require('fs');
const path = require('path');
const { serve, pw, PAGE } = require('./lib');

const OUT = path.join(__dirname, 'shots');
const ANSWERS = [
  'Usually up around 7:30. Slept maybe 6 hours, woke up twice.',
  'Finish the slides for the Thursday client presentation.',
  'About 4 hours that are actually mine, after work.',
  'YouTube mostly. I sit down to work and lose an hour before I notice.',
  'Sharp in the morning until about 11. I crash hard around 3pm.',
  'Calling the bank about the loan paperwork. Been two weeks.',
  'Like I got ahead for once instead of just keeping up.',
];
const EXTRA = ['About 7 hours a night.', 'A client call at ten and school pickup at three.', 'Just opening the file.', 'Phone, mostly, around mid-morning.'];

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const base = await serve();
  const browser = await pw().chromium.launch();
  const problems = [];
  const written = [];
  try {
    for (const [w, h, name] of [[1000, 1000, 'desk'], [375, 812, 'mob']]) {
      const page = await browser.newPage({ viewport: { width: w, height: h } });
      page.on('pageerror', e => problems.push(`${name}: page error: ${e.message}`));
      page.on('console', m => { if (m.type() === 'error') problems.push(`${name}: console error: ${m.text()}`); });
      let n = 0;
      const shot = async (label, opts = {}) => {
        const file = path.join(OUT, `${name}-${String(++n).padStart(2, '0')}-${label}.png`);
        await page.screenshot(Object.assign({ path: file }, opts));
        written.push(path.relative(__dirname, file));
      };
      const settle = ms => page.waitForTimeout(ms);
      /* a witch guess can be open after question 3, 6 and on the forecast: tap "Spot on" when it is */
      const tapGuess = async () => {
        const open = await page.evaluate(() => { const o = document.getElementById('oracle'); return !!o && !o.hidden; });
        if (!open) return false;
        await settle(500);
        await page.click('#oOpts button >> nth=0');
        await settle(300);
        return true;
      };
      const answer = async text => { await page.fill('#qIn', text); await page.click('#nextBtn'); await settle(350); };

      await page.goto(`${base.url}/${PAGE}`);
      await settle(1200);
      await shot('welcome', { fullPage: true });

      await page.check('#tc');
      await page.click('#beginBtn');
      await settle(400);
      const skip = page.locator('.screen.on button', { hasText: /skip/i }).first();
      if (await skip.count()) { await skip.click(); await settle(400); }
      if (!(await page.evaluate(() => document.getElementById('s-q').classList.contains('on')))) await page.evaluate(() => startQuestions());
      await settle(500);
      await shot('question-with-witch');

      for (let i = 0; i < ANSWERS.length; i++) {
        await answer(ANSWERS[i]);
        if (i === 2 || i === 5) {
          if (await page.evaluate(() => { const o = document.getElementById('oracle'); return !!o && !o.hidden; })) {
            await settle(600);
            if (i === 2) await shot('guess-panel');
            await tapGuess();
          }
        }
      }
      await page.waitForSelector('#s-reveal.on, #s-more.on', { timeout: 8000 });
      if (await page.evaluate(() => document.getElementById('s-more').classList.contains('on'))) {
        await page.click('#moreBtn');
        for (const t of EXTRA) { if (!(await page.evaluate(() => document.getElementById('s-q').classList.contains('on')))) break; await answer(t); }
        await page.waitForSelector('#s-reveal.on', { timeout: 8000 });
      }
      await settle(1900);
      await shot('forecast', { fullPage: true });
      /* the witch may open a last guess a few seconds after the forecast shows; answer it so the page is usable again */
      await page.waitForFunction(() => { const o = document.getElementById('oracle'); return !!o && !o.hidden; }, null, { timeout: 4500 }).catch(() => {});
      await tapGuess();
      await settle(500);

      await page.click('#planBtn');
      await settle(600);
      await shot('plan', { fullPage: true });

      await page.click('text=These work, lock them in');
      await page.click('text=Start today');
      await page.waitForSelector('#s-active.on');
      await settle(400);
      await shot('active-day', { fullPage: true });

      const tasks = page.locator('#actTasks .task');
      for (let i = 0, k = await tasks.count(); i < k; i++) await tasks.nth(i).click();
      await page.click('#finishBtn');
      await page.waitForSelector('#s-done.on');
      await settle(1800);
      await shot('done', { fullPage: true });
      await page.close();
    }
  } finally {
    await browser.close();
    base.close();
  }
  written.forEach(f => console.log('wrote ' + f));
  if (problems.length) { problems.forEach(p => console.log('PROBLEM ' + p)); process.exit(1); }
  console.log(`${written.length} screenshots, no page errors`);
}
main().catch(e => { console.error(e); process.exit(1); });
