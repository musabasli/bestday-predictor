/* The baked mouth curve: parts/song-env.js is well formed, looks like singing
   (some silence, some wide-open frames), and is the one spliced into the page.
   Regenerate it with `node song-envelope.js` whenever witch/song.mp3 changes. */
const fs = require('fs');
const path = require('path');
const { test, run, assert, load, ROOT } = require('./lib');

const src = fs.readFileSync(path.join(ROOT, 'parts', 'song-env.js'), 'utf8');
const m = /const SONG_ENV = \{ fps: (\d+), d: '([0-9a-f]*)' \};/.exec(src);

test('parts/song-env.js declares SONG_ENV with an fps and a hex string', () => {
  assert.ok(m, 'expected: const SONG_ENV = { fps: N, d: \'hex\' };');
  assert.strictEqual(Number(m[1]), 30);
  assert.ok(m[2].length > 300 && m[2].length < 20000, 'unexpected length ' + m[2].length);
});

test('the curve has silence and wide-open frames, like a song with rests', () => {
  const v = [...m[2]].map(c => parseInt(c, 16) / 15);
  const share = f => v.filter(f).length / v.length;
  assert.ok(share(x => x === 0) >= 0.05, 'the mouth is never shut');
  assert.ok(share(x => x >= 0.8) >= 0.05, 'the mouth never opens wide');
  assert.strictEqual(v[0], 0, 'the mouth should start shut');
  assert.strictEqual(v[v.length - 1], 0, 'the mouth should end shut');
});

test('the page carries the same curve as parts/song-env.js', () => {
  const w = load();
  const e = w.eval('SONG_ENV');
  assert.strictEqual(e.fps, Number(m[1]));
  assert.strictEqual(e.d, m[2], 'index.html is out of date: run `node ../tools/splice.js --only song-env`');
});

run();
