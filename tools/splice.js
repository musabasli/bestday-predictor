#!/usr/bin/env node
// Splice the blocks in parts/ into index.html.
//
// index.html stays the file that ships and the one you open in a browser.
// Some regions of it are fenced by markers:
//     <!-- @part NAME --> ... <!-- @end NAME -->        (HTML)
//     /* @part NAME */    ... /* @end NAME */           (CSS and JS)
// This tool replaces what is between a pair of markers with the matching file
// from parts/. Everything outside the markers is left byte for byte.
//
//   node tools/splice.js                    splice every part that exists into index.html
//   node tools/splice.js --only learn-js    splice just these (comma separated)
//   node tools/splice.js --base A --out B   read A, write B (for a scratch build)
//   node tools/splice.js --check            change nothing; exit 1 if index.html and parts/ differ
//   node tools/splice.js --list             show the parts and whether their markers and files exist
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
// name, file in parts/, marker style
const PARTS = [
  ['head',          'head.html',          'html'],
  ['fonts-css',     'fonts.css',          'css'],
  ['learn-css',     'learn.css',          'css'],
  ['shell-css',     'shell.css',          'css'],
  ['welcome-extra', 'learn-welcome.html', 'html'],
  ['done-extra',    'learn-done.html',    'html'],
  ['active-extra',  'learn-active.html',  'html'],
  ['learn-html',    'learn.html',         'html'],
  ['foot',          'foot.html',          'html'],
  ['song-env',      'song-env.js',        'js'],
  ['learn-facts',   'learn-facts.js',     'js'],
  ['learn-js',      'learn.js',           'js'],
];

function arg(name, dflt) {
  const i = process.argv.indexOf('--' + name);
  if (i < 0) return dflt;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : true;
}
const base = path.resolve(arg('base', path.join(ROOT, 'index.html')));
const out = path.resolve(arg('out', base));
const partsDir = path.resolve(arg('parts', path.join(ROOT, 'parts')));
const only = arg('only', null);
const check = !!arg('check', false);
const list = !!arg('list', false);

const rxEsc = s => s.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&');
function markers(name, style) {
  const open = style === 'html' ? `<!-- @part ${name} -->` : `/* @part ${name} */`;
  const close = style === 'html' ? `<!-- @end ${name} -->` : `/* @end ${name} */`;
  return { open, close, rx: new RegExp(rxEsc(open) + '[\\s\\S]*?' + rxEsc(close)) };
}

let html = fs.readFileSync(base, 'utf8');
const eol = html.includes('\r\n') ? '\r\n' : '\n';
const wanted = only && only !== true ? String(only).split(',').map(s => s.trim()) : null;
let changed = 0, problems = 0;

for (const [name, file, style] of PARTS) {
  if (wanted && !wanted.includes(name)) continue;
  const m = markers(name, style);
  const f = path.join(partsDir, file);
  const hasMarker = m.rx.test(html), hasFile = fs.existsSync(f);
  if (list) { console.log(name.padEnd(14), ('parts/' + file).padEnd(26), hasMarker ? 'markers ok' : 'NO MARKERS', hasFile ? 'file ok' : 'no file yet'); continue; }
  if (!hasMarker) { console.error(`splice: markers for "${name}" not found in ${path.basename(base)}`); problems++; continue; }
  if (!hasFile) continue;                       // nothing to splice yet: leave the region as it is
  const body = fs.readFileSync(f, 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n').replace(/\s+$/, '').replace(/\n/g, eol);
  if (body.includes(m.open) || body.includes(m.close)) { console.error(`splice: parts/${file} must not contain its own markers`); problems++; continue; }
  const block = m.open + eol + body + eol + m.close;
  const before = html.match(m.rx)[0];
  if (before === block) continue;
  if (check) { console.error(`splice: "${name}" in ${path.basename(base)} differs from parts/${file}`); problems++; continue; }
  html = html.replace(m.rx, () => block);
  changed++;
}

if (list) process.exit(0);
if (!check && (changed || out !== base)) fs.writeFileSync(out, html);
if (!check) console.log(`splice: ${changed} region${changed === 1 ? '' : 's'} updated -> ${path.relative(process.cwd(), out) || out}`);
if (check && !problems) console.log('splice: index.html matches parts/');
process.exit(problems ? 1 : 0);
