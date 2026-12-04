# BestDay

The source of [bestdaypredictor.mxaworks.com](https://bestdaypredictor.mxaworks.com). Hocus pocus, find your focus.

BestDay is a single-page web app with two things to do:

- The plan: answer 7 to 20 questions, get a predicted productivity range for tomorrow and a locked task plan, then tick it off. Each task shows the study it rests on.
- The game, "Fact or hocus pocus?": seven claims a day about focus, sleep, habits, planning and learning. Tap Fact or Hocus pocus, see the real answer with its source, and keep what you learned in a spellbook.

A witch guesses your personality and sings an intro song.

## How it works

- `index.html` is the whole app: HTML, CSS and plain JavaScript, with no framework and no build step. It opens straight from disk in a browser.
- The score and the plan are worked out by rules inside the page. What you answer stays in your browser (`localStorage`); `privacy.html` lists every key.
- The fonts are served by the site itself, from `fonts/`.
- Every fact of the game has its verdict, its numbers and its study in `docs/FACT_SOURCES.md`. General information only, never health advice.

## Run it

Open `index.html` in a browser. `node tools/make-dist.js` builds the folder that goes online, `dist/`, and refuses to build while something is missing or out of step.

## Tests

```
cd tests
npm install
npx playwright install chromium
npm test
```

## Where things are

| Path | What |
|---|---|
| `index.html` | The whole app |
| `privacy.html`, `terms.html`, `404.html` | The other pages |
| `parts/` | The blocks that fill the marked regions of `index.html` (`node tools/splice.js`) |
| `witch/` | The witch's pictures and her song |
| `fonts/` | The site's own fonts |
| `tools/` | The tools that build `dist/`, splice the parts and make the pictures |
| `tests/` | The tests |
| `docs/FACT_SOURCES.md` | Every fact of the game with its source |

## Licence

The fonts in `fonts/` are under the SIL Open Font License 1.1 (`fonts/OFL.txt`). The rest of this repository carries no open licence.

This repository is a snapshot of the site's source, so its history is short.
