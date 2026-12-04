#!/usr/bin/env node
// Builds the witch's sung mouth shapes, witch/sing.webp, with Playwright (real Chromium), so they can be made again:
//
//   node tools/make-sing.js              write witch/sing.webp, and docs/sing/built-from.json (what it was built from)
//   node tools/make-sing.js --look DIR   also write two pictures into DIR to judge the result by (enlarged, and at the page's sizes)
//   node tools/make-sing.js --check      change nothing (no browser needed); exit 1 unless witch/sing.webp is there with the
//                                        right pixel size and no colour profile, and it and the four files it is built
//                                        from are still the ones docs/sing/built-from.json records
//
// What the file is. Three pictures side by side (a small "ooh", a round "oh", a wide "ah"), each the size of
// witch/full.webp and clear everywhere except around her mouth. While she sings, the page lays one of them over her
// picture (THE WITCH'S SONG in index.html), so the mouth lies exactly on her face at every size of the page. Like her
// picture it carries no colour profile, so that every browser draws the two alike.
//
// Where the mouths come from. docs/sing/ooh.png, oh.png and ah.png are cut from three pictures made on
// 3 December 2026: docs/witch-full-reference.png, edited three
// times so that she sings (832 x 1248 each; the cuts are x 370 to 540, y 460 to 640). Those pictures drew her whole
// face again, a little differently each time, so only the mouth is taken from them:
//   1. her closed smile is found in witch/full.webp by its colour and painted out with the skin around it;
//   2. the mouth is found in each cut by its colour, brought to the size of her picture and laid on the clean face
//      (SHAPES below says how large and where);
//   3. each of the three pictures keeps only what changed, with a soft rim, so nothing else of her is touched;
//   4. each of the three must cover every pixel of her smile fully, or nothing is written.
// The record. docs/sing/built-from.json holds the SHA-256 of witch/full.webp, of the three cuts and of the
// witch/sing.webp written from them. "--check" and the release gate (tools/make-dist.js) refuse as soon as one of the
// five has changed. If witch/full.webp is replaced, set the numbers below again (where her smile is, where each mouth
// goes), then build.
// Needs Playwright, which lives in tests/node_modules (cd tests && npm install && npx playwright install chromium).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const BASE = path.join(ROOT, 'witch', 'full.webp');
const OUT = path.join(ROOT, 'witch', 'sing.webp');
const CUTS = path.join(ROOT, 'docs', 'sing');
const RECORD = path.join(CUTS, 'built-from.json');

/* seed: a point inside the mouth, in the cut. size: 1 keeps the mouth as large as it was drawn; the two larger ones are
   made smaller, because in her own picture the chin does not drop (the edit moved her nose and chin to make room).
   at: where the middle of the mouth goes in witch/full.webp, so that the three upper lips start at about the same height
   under her nose (y 230 to 231) and skin stays between each lower lip and her jaw line. */
const SHAPES = [
  { name: 'ooh', seed: [86, 81], size: 1.00, at: [205.0, 243.0] },
  { name: 'oh', seed: [84, 84], size: 0.82, at: [204.3, 244.8] },
  { name: 'ah', seed: [80, 89], size: 0.66, at: [203.0, 246.0] },
];
/* the five files the record holds, inside the project: her picture, the three cuts, and what was built from them */
const BUILT_FROM = ['witch/full.webp', ...SHAPES.map(s => 'docs/sing/' + s.name + '.png'), 'witch/sing.webp'];
const P = {
  shapes: SHAPES,
  scale: 374 / 832,                 // pixels of witch/full.webp per pixel of a cut
  face: [160, 205, 236, 262],       // witch/full.webp: the lower face, where the colour of her skin is read
  smile: { seed: [203, 239], window: [170, 224, 236, 256], grow: 3 },   // her closed smile in witch/full.webp
  cheek: [10, 60, 30, 100],         // each cut: a piece of her left cheek (the colour of her skin there)
  view: [150, 196, 262, 284],       // witch/full.webp: the part the work is done in
  notSkin: { page: 18, cut: 26 },   // how far from the skin colour (distance in RGB) a pixel counts as "not skin"
  quality: 0.9,                     // WebP quality of the result
};

/* the pixel size of a WebP file, or null */
function webpSize(file) {
  const b = fs.readFileSync(file);
  if (b.length < 30 || b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP') return null;
  const kind = b.toString('ascii', 12, 16);
  if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (kind === 'VP8L') { const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + (n >>> 14 & 0x3fff)]; }
  return null;
}
/* the chunks of a WebP file after its 12-byte header, as { id, start, end } */
function chunksOf(b) {
  const out = [];
  for (let p = 12; p + 8 <= b.length;) { const n = b.readUInt32LE(p + 4), end = Math.min(b.length, p + 8 + n + (n & 1)); out.push({ id: b.toString('ascii', p, p + 4), start: p, end }); p = end; }
  return out;
}
/* does a WebP file carry a colour profile: an ICCP chunk, or the flag of its VP8X chunk that says so? */
const hasProfile = b => chunksOf(b).some(c => c.id === 'ICCP' || (c.id === 'VP8X' && (b[c.start + 8] & 0x20) !== 0));
/* the same WebP file without its colour profile (Chromium's encoder adds one; her picture has none) */
function withoutProfile(b) {
  const keep = chunksOf(b).filter(c => c.id !== 'ICCP').map(c => Buffer.from(b.subarray(c.start, c.end)));
  for (const c of keep) if (c.toString('ascii', 0, 4) === 'VP8X') c[8] &= ~0x20;
  const body = Buffer.concat(keep), head = Buffer.alloc(12);
  head.write('RIFF', 0, 'ascii'); head.writeUInt32LE(4 + body.length, 4); head.write('WEBP', 8, 'ascii');
  return Buffer.concat([head, body]);
}
const sha256 = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
/* the SHA-256 of the five files the record holds, in the project at root (null for a file that is missing) */
function recordOf(root = ROOT) {
  return Object.fromEntries(BUILT_FROM.map(rel => [rel, fs.existsSync(path.join(root, rel)) ? sha256(path.join(root, rel)) : null]));
}
/* what is wrong with witch/sing.webp in the project at root, as a list (empty when it is right); needs no browser */
function problems(root = ROOT) {
  const bad = [], at = rel => path.join(root, rel), RUN = 'run node tools/make-sing.js';
  const base = fs.existsSync(at('witch/full.webp')) ? webpSize(at('witch/full.webp')) : null;
  if (!base) bad.push('witch/full.webp is missing or not a WebP file');
  const got = fs.existsSync(at('witch/sing.webp')) ? webpSize(at('witch/sing.webp')) : null;
  if (!got) bad.push(`witch/sing.webp is missing or not a WebP file: ${RUN}`);
  if (base && got && (got[0] !== SHAPES.length * base[0] || got[1] !== base[1])) bad.push(`witch/sing.webp is ${got.join('x')}, expected ${SHAPES.length * base[0]}x${base[1]} (${SHAPES.length} pictures the size of witch/full.webp): ${RUN}`);
  if (got && hasProfile(fs.readFileSync(at('witch/sing.webp')))) bad.push(`witch/sing.webp carries a colour profile and her picture does not, so some browsers would draw the two differently: ${RUN}`);
  let rec = null;
  try { rec = JSON.parse(fs.readFileSync(at('docs/sing/built-from.json'), 'utf8')).sha256; } catch (e) { rec = null; }
  if (!rec || typeof rec !== 'object') bad.push(`docs/sing/built-from.json is missing or unreadable: ${RUN}`);
  else for (const rel of BUILT_FROM) {
    if (!fs.existsSync(at(rel))) { if (rel.startsWith('docs/')) bad.push(`${rel} is missing, and witch/sing.webp is built from it: put it back`); continue; }
    if (rec[rel] === sha256(at(rel))) continue;
    if (rel === 'witch/sing.webp') bad.push(`witch/sing.webp is not the file tools/make-sing.js last wrote (docs/sing/built-from.json): ${RUN}`);
    else bad.push(`${rel} has changed since witch/sing.webp was built from it (docs/sing/built-from.json): ${rel === 'witch/full.webp' ? 'if her face moved, set the numbers at the top of tools/make-sing.js again, then ' : ''}${RUN}`);
  }
  return bad;
}
function check() {
  const bad = problems();
  for (const b of bad) console.log(b);
  console.log(bad.length ? `${bad.length} problem(s)` : 'witch/sing.webp is right: three of her pictures wide, no colour profile, and the files docs/sing/built-from.json records');
  process.exit(bad.length ? 1 : 0);
}

/* runs in the page: everything that touches pixels */
async function buildInPage({ urls, P, look }) {
  const loadImg = url => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error('a picture did not load')); i.src = url; });
  const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const pixels = img => { const c = canvasOf(img.naturalWidth || img.width, img.naturalHeight || img.height), x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(0, 0, c.width, c.height); };
  const dist3 = (d, i, c) => Math.hypot(d[i] - c[0], d[i + 1] - c[1], d[i + 2] - c[2]);
  const log = [];

  /* the commonest colour in a box, then the mean of what lies near it */
  function skinOf(d, w, [x0, y0, x1, y1]) {
    const bins = new Map();
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = (y * w + x) * 4; if (d[i + 3] < 250) continue;
      const key = (d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | (d[i + 2] >> 3);
      bins.set(key, (bins.get(key) || 0) + 1);
    }
    let best = 0, n = 0;
    for (const [k, c] of bins) if (c > n) { n = c; best = k; }
    const m = [(best >> 10 & 31) * 8 + 4, (best >> 5 & 31) * 8 + 4, (best & 31) * 8 + 4];
    const s = [0, 0, 0]; let c = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = (y * w + x) * 4;
      if (dist3(d, i, m) < 14) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; c++; }
    }
    if (!c) throw new Error('no skin colour found');
    return s.map(v => v / c);
  }
  /* the connected set of "not skin" pixels around a seed, inside a window, with its holes filled */
  function blob(d, w, skin, far, [x0, y0, x1, y1], [sx, sy], what) {
    const ww = x1 - x0, hh = y1 - y0, off = new Uint8Array(ww * hh), comp = new Uint8Array(ww * hh);
    for (let y = 0; y < hh; y++) for (let x = 0; x < ww; x++) off[y * ww + x] = dist3(d, ((y + y0) * w + x + x0) * 4, skin) > far ? 1 : 0;
    let seed = -1, near = 1e9;
    for (let y = 0; y < hh; y++) for (let x = 0; x < ww; x++) if (off[y * ww + x]) {
      const dd = Math.hypot(x + x0 - sx, y + y0 - sy); if (dd < near) { near = dd; seed = y * ww + x; }
    }
    if (seed < 0 || near > 6) throw new Error(what + ': nothing but skin near its seed');
    const q = [seed]; comp[seed] = 1;
    while (q.length) {
      const p = q.pop(), px = p % ww, py = (p - px) / ww;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = px + dx, ny = py + dy; if (nx < 0 || ny < 0 || nx >= ww || ny >= hh) continue;
        const n = ny * ww + nx; if (off[n] && !comp[n]) { comp[n] = 1; q.push(n); }
      }
    }
    const outside = new Uint8Array(ww * hh), q2 = [];           // what the rim of the window can reach without crossing the blob
    for (let x = 0; x < ww; x++) q2.push(x, (hh - 1) * ww + x);
    for (let y = 0; y < hh; y++) q2.push(y * ww, y * ww + ww - 1);
    while (q2.length) {
      const p = q2.pop(); if (outside[p] || comp[p]) continue; outside[p] = 1;
      const px = p % ww, py = (p - px) / ww;
      if (px > 0) q2.push(p - 1); if (px < ww - 1) q2.push(p + 1); if (py > 0) q2.push(p - ww); if (py < hh - 1) q2.push(p + ww);
    }
    const mask = new Uint8Array(ww * hh); let bx0 = 1e9, by0 = 1e9, bx1 = -1, by1 = -1, area = 0;
    for (let y = 0; y < hh; y++) for (let x = 0; x < ww; x++) if (!outside[y * ww + x]) {
      if (x === 0 || y === 0 || x === ww - 1 || y === hh - 1) throw new Error(what + ': it runs into the edge of its window, so it is joined to something else');
      mask[y * ww + x] = 1; area++;
      if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
    }
    return { mask, ww, hh, x0, y0, box: [bx0 + x0, by0 + y0, bx1 + x0 + 1, by1 + y0 + 1], area };
  }
  function grow(mask, ww, hh, r) {
    const out = new Uint8Array(ww * hh);
    for (let y = 0; y < hh; y++) for (let x = 0; x < ww; x++) {
      let on = 0;
      for (let dy = -r; dy <= r && !on; dy++) for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r + r) continue;
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= ww || ny >= hh) continue;
        if (mask[ny * ww + nx]) { on = 1; break; }
      }
      out[y * ww + x] = on;
    }
    return out;
  }

  const img = {};
  for (const k of Object.keys(urls)) img[k] = await loadImg(urls[k]);
  const base = pixels(img.base), W = base.width, H = base.height, B = base.data;
  const [vx0, vy0, vx1, vy1] = P.view, VW = vx1 - vx0, VH = vy1 - vy0;

  /* 1. her own picture: the colour of her skin, her closed smile, and the same face with the smile painted out */
  const skin = skinOf(B, W, P.face);
  const sm = blob(B, W, skin, P.notSkin.page, P.smile.window, P.smile.seed, 'her smile');
  log.push(`her skin is rgb ${skin.map(v => Math.round(v)).join(' ')}; her smile covers ${sm.area} pixels, x ${sm.box[0]} to ${sm.box[2]}, y ${sm.box[1]} to ${sm.box[3]}`);
  const smile0 = new Uint8Array(VW * VH);
  for (let y = 0; y < sm.hh; y++) for (let x = 0; x < sm.ww; x++) if (sm.mask[y * sm.ww + x]) {
    const X = x + sm.x0 - vx0, Y = y + sm.y0 - vy0;
    if (X < 1 || Y < 1 || X >= VW - 1 || Y >= VH - 1) throw new Error('her smile reaches the edge of the view');
    smile0[Y * VW + X] = 1;
  }
  const smile = grow(smile0, VW, VH, P.smile.grow);
  const face = new Float32Array(VW * VH * 3);
  for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) { const i = ((y + vy0) * W + x + vx0) * 4, o = (y * VW + x) * 3; face[o] = B[i]; face[o + 1] = B[i + 1]; face[o + 2] = B[i + 2]; }
  // every pixel of the smile becomes the mean of its four neighbours, again and again: the skin around it flows in
  const clean = face.slice();
  for (let p = 0; p < VW * VH; p++) if (smile[p]) { clean[p * 3] = skin[0]; clean[p * 3 + 1] = skin[1]; clean[p * 3 + 2] = skin[2]; }
  for (let it = 0; it < 900; it++) for (let y = 1; y < VH - 1; y++) for (let x = 1; x < VW - 1; x++) {
    const p = y * VW + x; if (!smile[p]) continue;
    for (let c = 0; c < 3; c++) {
      const m = (clean[(p - 1) * 3 + c] + clean[(p + 1) * 3 + c] + clean[(p - VW) * 3 + c] + clean[(p + VW) * 3 + c]) / 4;
      clean[p * 3 + c] += 1.85 * (m - clean[p * 3 + c]);
    }
  }

  /* 2. each sung shape: the mouth out of its cut, at the size of her picture, on the clean face */
  const cells = [];
  for (const sh of P.shapes) {
    const g = pixels(img[sh.name]), GW = g.width, GH = g.height, G = g.data;
    const gskin = skinOf(G, GW, P.cheek);
    const m = blob(G, GW, gskin, P.notSkin.cut, [0, 0, GW, GH], sh.seed, 'the mouth in ' + sh.name + '.png');
    const [gx0, gy0, gx1, gy1] = m.box, s = P.scale * sh.size;
    const ox = sh.at[0] - s * (gx0 + gx1) / 2, oy = sh.at[1] - s * (gy0 + gy1) / 2;
    const shift = [skin[0] - gskin[0], skin[1] - gskin[1], skin[2] - gskin[2]];   // so that its skin tone is hers
    // each pixel of her picture takes the mean of the pixels of the cut that it covers (colour times cover)
    const layer = new Float32Array(VW * VH * 4);
    for (let Y = 0; Y < VH; Y++) {
      const v0 = (Y + vy0 - oy) / s, v1 = (Y + vy0 + 1 - oy) / s;
      if (v1 < gy0 || v0 > gy1) continue;
      for (let X = 0; X < VW; X++) {
        const u0 = (X + vx0 - ox) / s, u1 = (X + vx0 + 1 - ox) / s;
        if (u1 < gx0 || u0 > gx1) continue;
        let r = 0, gg = 0, b = 0, a = 0;
        for (let y = Math.floor(v0); y < Math.ceil(v1); y++) {
          const wy = Math.min(v1, y + 1) - Math.max(v0, y); if (wy <= 0 || y < 0 || y >= GH) continue;
          for (let x = Math.floor(u0); x < Math.ceil(u1); x++) {
            const wx = Math.min(u1, x + 1) - Math.max(u0, x); if (wx <= 0 || x < 0 || x >= GW || !m.mask[y * GW + x]) continue;
            const i = (y * GW + x) * 4, wgt = wx * wy;
            r += wgt * (G[i] + shift[0]); gg += wgt * (G[i + 1] + shift[1]); b += wgt * (G[i + 2] + shift[2]); a += wgt;
          }
        }
        const area = (u1 - u0) * (v1 - v0), o = (Y * VW + X) * 4;
        layer[o] = r / area; layer[o + 1] = gg / area; layer[o + 2] = b / area; layer[o + 3] = a / area;
      }
    }
    const out = clean.slice(), changed = smile.slice();
    for (let p = 0; p < VW * VH; p++) {
      const a = layer[p * 4 + 3]; if (a <= 0.002) continue;
      changed[p] = 1;
      for (let c = 0; c < 3; c++) out[p * 3 + c] = layer[p * 4 + c] + out[p * 3 + c] * (1 - a);
    }
    /* 3. how far the picture reaches: what changed, two pixels more, with a soft rim */
    const reach = grow(changed, VW, VH, 2), alpha = new Float32Array(VW * VH), tmp = new Float32Array(VW * VH), kern = [0.06, 0.24, 0.4, 0.24, 0.06];
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) { let v = 0; for (let k = -2; k <= 2; k++) v += kern[k + 2] * reach[y * VW + Math.min(VW - 1, Math.max(0, x + k))]; tmp[y * VW + x] = v; }
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) { let v = 0; for (let k = -2; k <= 2; k++) v += kern[k + 2] * tmp[Math.min(VH - 1, Math.max(0, y + k)) * VW + x]; alpha[y * VW + x] = v; }
    let ax0 = 1e9, ay0 = 1e9, ax1 = -1, ay1 = -1;
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) if (alpha[y * VW + x] > 0.003) { if (x < ax0) ax0 = x; if (x > ax1) ax1 = x; if (y < ay0) ay0 = y; if (y > ay1) ay1 = y; }
    if (ax0 <= 0 || ay0 <= 0 || ax1 >= VW - 1 || ay1 >= VH - 1) throw new Error(sh.name + ': the picture reaches the edge of the view');
    log.push(`${sh.name}: the mouth is ${gx1 - gx0} x ${gy1 - gy0} pixels in its cut and ${(s * (gx1 - gx0)).toFixed(1)} x ${(s * (gy1 - gy0)).toFixed(1)} on her face (x ${(ox + s * gx0).toFixed(1)} to ${(ox + s * gx1).toFixed(1)}, y ${(oy + s * gy0).toFixed(1)} to ${(oy + s * gy1).toFixed(1)}); its picture covers x ${ax0 + vx0} to ${ax1 + vx0 + 1}, y ${ay0 + vy0} to ${ay1 + vy0 + 1}`);
    cells.push({ name: sh.name, out, alpha });
  }

  /* the three pictures side by side, each the size of her picture */
  const sprite = canvasOf(W * cells.length, H), sx = sprite.getContext('2d');
  cells.forEach((c, k) => {
    const id = sx.createImageData(VW, VH);
    for (let p = 0; p < VW * VH; p++) { id.data[p * 4] = Math.round(c.out[p * 3]); id.data[p * 4 + 1] = Math.round(c.out[p * 3 + 1]); id.data[p * 4 + 2] = Math.round(c.out[p * 3 + 2]); id.data[p * 4 + 3] = Math.round(255 * Math.min(1, c.alpha[p])); }
    sx.putImageData(id, k * W + vx0, vy0);
  });
  const webp = sprite.toDataURL('image/webp', P.quality);
  if (!webp.startsWith('data:image/webp')) throw new Error('this browser does not write WebP');
  // her picture with shape k laid over it (k < 0: nothing over it), from a canvas or from the written file
  const stage = (k, over) => { const c = canvasOf(W, H), x = c.getContext('2d'); x.drawImage(img.base, 0, 0); if (k >= 0) x.drawImage(over, k * W, 0, W, H, 0, 0, W, H); return c; };
  const written = await loadImg(webp);
  let worst = 0;
  cells.forEach((c, k) => {
    const want = stage(k, sprite).getContext('2d').getImageData(vx0, vy0, VW, VH).data, got = stage(k, written).getContext('2d').getImageData(vx0, vy0, VW, VH).data;
    for (let i = 0; i < want.length; i++) worst = Math.max(worst, Math.abs(want[i] - got[i]));
  });
  log.push(`written as WebP at quality ${P.quality}: the finished face is off by at most ${worst} of 255 levels from the uncompressed one`);
  /* 4. every pixel of her smile (step 1) must be fully opaque in each of the three, as the file is written */
  const wd = (() => { const c = canvasOf(sprite.width, H), x = c.getContext('2d'); x.drawImage(written, 0, 0); return x.getImageData(0, 0, c.width, H).data; })();
  cells.forEach((c, k) => {
    let open = 0;
    for (let y = 0; y < sm.hh; y++) for (let x = 0; x < sm.ww; x++) if (sm.mask[y * sm.ww + x] && wd[((y + sm.y0) * sprite.width + k * W + x + sm.x0) * 4 + 3] !== 255) open++;
    if (open) throw new Error(`${c.name}: ${open} of the ${sm.area} pixels of her own smile are not fully covered, so it would show through; nothing was written`);
  });
  log.push(`each of the three covers all ${sm.area} pixels of her own smile`);

  const res = { log, webp, size: [sprite.width, sprite.height] };
  if (look) {
    const Z = 6, names = ['her own smile', 'the smile painted out', ...cells.map(c => c.name)];
    const cleanStage = (() => { const c = stage(-1), x = c.getContext('2d'), id = x.getImageData(vx0, vy0, VW, VH); for (let p = 0; p < VW * VH; p++) { id.data[p * 4] = clean[p * 3]; id.data[p * 4 + 1] = clean[p * 3 + 1]; id.data[p * 4 + 2] = clean[p * 3 + 2]; } x.putImageData(id, vx0, vy0); return c; })();
    const big = canvasOf((VW * Z + 8) * names.length - 8, VH * Z + 22), bx = big.getContext('2d');
    bx.fillStyle = '#15181f'; bx.fillRect(0, 0, big.width, big.height); bx.imageSmoothingEnabled = false;
    [stage(-1), cleanStage, ...cells.map((c, k) => stage(k, written))].forEach((st, k) => {
      bx.drawImage(st, vx0, vy0, VW, VH, k * (VW * Z + 8), 22, VW * Z, VH * Z);
      bx.fillStyle = '#fff'; bx.font = '14px sans-serif'; bx.fillText(names[k], k * (VW * Z + 8) + 4, 15);
    });
    const widths = [340, 170, 120, 100], all = [stage(-1), ...cells.map((c, k) => stage(k, written))];
    const real = canvasOf(all.length * 360, widths.reduce((s, w) => s + Math.round(w * H / W) + 16, 16)), rx = real.getContext('2d');
    rx.fillStyle = '#15181f'; rx.fillRect(0, 0, real.width, real.height); rx.imageSmoothingQuality = 'high';
    let y = 16;
    for (const w of widths) { all.forEach((st, k) => rx.drawImage(st, k * 360 + (360 - w) / 2, y, w, w * H / W)); y += Math.round(w * H / W) + 16; }
    res.enlarged = big.toDataURL('image/png'); res.sizes = real.toDataURL('image/png');
  }
  return res;
}

async function main() {
  if (process.argv.includes('--check')) return check();
  const lookAt = process.argv.indexOf('--look');
  const lookDir = lookAt >= 0 ? process.argv[lookAt + 1] : null;
  if (lookAt >= 0 && !lookDir) { console.error('make-sing: --look needs a folder'); process.exit(1); }
  let playwright;
  try { playwright = require(path.join(ROOT, 'tests', 'node_modules', 'playwright')); }
  catch (e) { try { playwright = require('playwright'); } catch (e2) { console.error('make-sing: Playwright is not installed. Run: cd tests && npm install && npx playwright install chromium'); process.exit(1); } }
  const need = [BASE, ...SHAPES.map(s => path.join(CUTS, s.name + '.png'))];
  for (const f of need) if (!fs.existsSync(f)) { console.error('make-sing: ' + path.relative(ROOT, f).split(path.sep).join('/') + ' is missing'); process.exit(1); }
  const dataUrl = (f, type) => `data:${type};base64,${fs.readFileSync(f).toString('base64')}`;
  const urls = { base: dataUrl(BASE, 'image/webp') };
  for (const s of SHAPES) urls[s.name] = dataUrl(path.join(CUTS, s.name + '.png'), 'image/png');

  const browser = await playwright.chromium.launch();
  let res;
  try {
    const page = await browser.newPage({ deviceScaleFactor: 1 });
    await page.setContent('<!doctype html><meta charset="utf-8"><body></body>');
    res = await page.evaluate(buildInPage, { urls, P, look: !!lookDir });
  } finally { await browser.close(); }
  const bytes = url => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
  for (const l of res.log) console.log(l);
  fs.writeFileSync(OUT, withoutProfile(bytes(res.webp)));
  const about = 'SHA-256 of the files tools/make-sing.js built witch/sing.webp from, and of the witch/sing.webp it wrote; node tools/make-sing.js --check and tools/make-dist.js compare them';
  fs.writeFileSync(RECORD, JSON.stringify({ about, sha256: recordOf() }, null, 2) + '\n');
  console.log(`wrote witch/sing.webp (${res.size.join('x')}, ${fs.statSync(OUT).size} bytes, no colour profile) and docs/sing/built-from.json`);
  if (lookDir) {
    fs.mkdirSync(lookDir, { recursive: true });
    fs.writeFileSync(path.join(lookDir, 'sing-enlarged.png'), bytes(res.enlarged));
    fs.writeFileSync(path.join(lookDir, 'sing-sizes.png'), bytes(res.sizes));
    console.log('wrote sing-enlarged.png and sing-sizes.png to ' + lookDir);
  }
  check();
}

module.exports = { SHAPES, webpSize, problems, recordOf, hasProfile };
if (require.main === module) main().catch(e => { console.error(e.message || e); process.exit(1); });
