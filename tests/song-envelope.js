/* Build the witch's mouth curve from the song.

     cd tests && node song-envelope.js        (or: npm run song-env)

   Reads ../witch/song.mp3, writes ../parts/song-env.js, then splices it into
   ../index.html. Run it again whenever the song file changes.

   Why a baked curve and not a live analyser: a Web Audio analyser fed from the
   <audio> element is silenced by the browser when the page is opened from disk
   (file://), it needs a tap before it may start, and it cannot tell the singer
   from the band. This curve is computed once, works everywhere, and stays shut
   when nobody is singing or speaking.

   How it finds the voice. The singer is mixed dead centre; most of the band is
   spread left and right. So in the presence band (2 to 6 kHz, where a voice,
   sung or whispered, carries its consonants and brightness):
     centred = what is in the middle minus what is at the sides
   Finger snaps and plucks are centred too, but they are over in a few frames,
   while a syllable is held. A morphological opening (HOLD frames) removes the
   short hits and keeps the held sounds. That gives the gate: "a voice is
   sounding now". Inside the gate the mouth follows the centred level against
   the local held level, and whispered lines open the mouth less than sung ones.

   Tuning:
     she moves her mouth where there is no voice  -> raise GATE (both numbers)
     a whispered line is missed                   -> lower GATE
     mouth too wide open most of the time         -> raise DROP or lower TOP
     whispers open too wide                       -> lower WHISPER[0] */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { chromium } = require('playwright');

const FPS = 30;                 // values per second
const BAND = [2000, 6000];      // presence band, Hz
const HOLD = 2;                 // opening half-width in frames: sounds shorter than 2*HOLD+1 frames are treated as hits, not voice
const GATE = [-54, -46];        // dB of the held centred level: below = no voice, above = voice
const REACH = 20;               // frames either side used to find the local held level
const DROP = 10;                // dB below the local held level at which the mouth is shut
const TOP = 2;                  // dB above the local held level at which the mouth is fully open
const WHISPER = [0.45, -46, -30]; // a voice whose held level is at -46 dB opens to 45% at most; at -30 dB and above, fully
const BODY = [-44, -38];        // dB: where the whole band stays this loud between hits, the song is in full swing
const HUM = 0.22;               // in full swing the mouth never freezes shut: it keeps a small movement, in case the
                                // voice there is spread wide (doubled or sung by a group) and so not 'centred'
const OPEN_RATE = 0.8, CLOSE_RATE = 0.5; // per frame: quick to open, a little slower to close

const ROOT = path.join(__dirname, '..');
const SONG = path.join(ROOT, 'witch', 'song.mp3');
const OUT = path.join(ROOT, 'parts', 'song-env.js');

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sstep = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const db = x => 20 * Math.log10(Math.max(x, 1e-6));

async function features() {
  const b64 = fs.readFileSync(SONG).toString('base64');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    return await page.evaluate(async ({ b64, FPS, BAND }) => {
      const bin = atob(b64); const raw = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) raw[i] = bin.charCodeAt(i);
      const buf = await new OfflineAudioContext(2, 44100, 44100).decodeAudioData(raw.buffer);
      const sr = buf.sampleRate, n = buf.length;
      const L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
      async function band(make) {
        const oc = new OfflineAudioContext(1, n, sr);
        const src = oc.createBufferSource(); const b1 = oc.createBuffer(1, n, sr); const d = b1.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = make(i);
        src.buffer = b1;
        let node = src;
        for (const [type, f] of [['highpass', BAND[0]], ['highpass', BAND[0]], ['lowpass', BAND[1]], ['lowpass', BAND[1]]]) {
          const q = oc.createBiquadFilter(); q.type = type; q.frequency.value = f; q.Q.value = 0.707; node.connect(q); node = q;
        }
        node.connect(oc.destination); src.start();
        return (await oc.startRendering()).getChannelData(0);
      }
      const mid = await band(i => (L[i] + R[i]) / 2), side = await band(i => (L[i] - R[i]) / 2);
      const hop = Math.round(sr / FPS), frames = Math.floor(n / hop);
      const rms = (a, f) => { let s = 0; for (let i = f * hop; i < (f + 1) * hop; i++) s += a[i] * a[i]; return Math.sqrt(s / hop); };
      const M = [], S = [];
      for (let f = 0; f < frames; f++) { M.push(rms(mid, f)); S.push(rms(side, f)); }
      return { dur: n / sr, mono: buf.numberOfChannels < 2, M, S };
    }, { b64, FPS, BAND });
  } finally { await browser.close(); }
}

function envelope({ M, S, mono }) {
  const N = M.length;
  const at = (a, i) => a[clamp(i, 0, N - 1)];
  const erode = (a, w) => a.map((_, i) => { let v = Infinity; for (let j = i - w; j <= i + w; j++) v = Math.min(v, at(a, j)); return v; });
  const dilate = (a, w) => a.map((_, i) => { let v = 0; for (let j = i - w; j <= i + w; j++) v = Math.max(v, at(a, j)); return v; });
  const smooth = (a, w) => a.map((_, i) => { let s = 0; for (let j = i - w; j <= i + w; j++) s += at(a, j); return s / (2 * w + 1); });
  // a mono file has no sides to subtract: fall back to the plain level
  const centred = M.map((m, i) => mono ? m : Math.sqrt(Math.max(m * m - S[i] * S[i], 0)));
  const held = dilate(erode(centred, HOLD), HOLD);                 // short hits removed
  const gate = smooth(held.map(v => sstep(db(v), GATE[0], GATE[1])), 2);
  const ref = dilate(held, REACH).map(db);                          // the local held level, dB
  const Md = M.map(db);
  const body = smooth(M.map((_, i) => { const w = Md.slice(Math.max(0, i - 15), Math.min(N, i + 16)).sort((a, b) => a - b); return sstep(w[Math.floor(w.length / 4)], BODY[0], BODY[1]); }), 4);
  const peak = dilate(M, REACH);
  const env = []; let prev = 0;
  for (let i = 0; i < N; i++) {
    const level = db((at(centred, i - 1) + 2 * centred[i] + at(centred, i + 1)) / 4);
    const rel = clamp((level - (ref[i] - DROP)) / (DROP + TOP), 0, 1);
    const reach = WHISPER[0] + (1 - WHISPER[0]) * sstep(ref[i], WHISPER[1], WHISPER[2]);
    const hum = body[i] * HUM * clamp((M[i] / Math.max(peak[i], 1e-6) - 0.2) / 0.5, 0, 1);
    const o = Math.max(gate[i] * reach * Math.pow(rel, 0.9), hum);
    prev += (o - prev) * (o > prev ? OPEN_RATE : CLOSE_RATE);
    env.push(prev < 0.02 ? 0 : prev);
  }
  return env;
}

function report(env) {
  console.log('one row per second, 0 = shut, f = wide open');
  const hex = env.map(v => Math.round(clamp(v, 0, 1) * 15).toString(16)).join('');
  for (let s = 0; s * FPS < env.length; s++) console.log(String(s).padStart(3), hex.slice(s * FPS, (s + 1) * FPS));
  const share = f => (env.filter(f).length / env.length * 100).toFixed(0) + '%';
  console.log('shut', share(x => x < 0.08), '| small', share(x => x >= 0.08 && x < 0.35), '| open', share(x => x >= 0.35 && x < 0.8), '| wide', share(x => x >= 0.8));
  return hex;
}

(async () => {
  const f = await features();
  const hex = report(envelope(f));
  const src = `/* Mouth openness for witch/song.mp3 (${f.dur.toFixed(2)} s): ${FPS} values per second, one hex digit each
   (0 = shut, f = wide open). Generated by tests/song-envelope.js; re-run it when the song changes. */
const SONG_ENV = { fps: ${FPS}, d: '${hex}' };
`;
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, src);
  console.log('wrote', path.relative(ROOT, OUT), `(${hex.length} values)`);
  const splice = path.join(ROOT, 'tools', 'splice.js');
  if (fs.existsSync(splice) && !process.argv.includes('--no-splice')) {
    const r = spawnSync(process.execPath, [splice, '--only', 'song-env'], { stdio: 'inherit' });
    process.exit(r.status || 0);
  }
})().catch(e => { console.error(e); process.exit(1); });
