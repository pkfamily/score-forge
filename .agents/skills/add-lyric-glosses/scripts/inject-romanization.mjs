#!/usr/bin/env node
/**
 * Inject per-note romanized lyrics (lyricRoman) into data/<slug>/measures.json
 * (or page*.json) directly from data/<slug>/lyrics-gloss.json with strict 1-to-1
 * token validation.
 *
 * Usage:
 *   node .agents/skills/add-lyric-glosses/scripts/inject-romanization.mjs <slug> [--dry-run]
 */

import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const slug = args.find((a) => !a.startsWith('--'));

if (!slug) {
  console.error('Usage: node inject-romanization.mjs <slug> [--dry-run]');
  process.exit(1);
}

const trackDir = path.resolve('data', slug);
const trackPath = path.join(trackDir, 'track.json');
const glossPath = path.join(trackDir, 'lyrics-gloss.json');

if (!fs.existsSync(trackPath)) {
  console.error(`Missing track.json: ${trackPath}`);
  process.exit(1);
}
if (!fs.existsSync(glossPath)) {
  console.error(`Missing lyrics-gloss.json: ${glossPath}`);
  process.exit(1);
}

const track = JSON.parse(fs.readFileSync(trackPath, 'utf8'));
const glossRaw = JSON.parse(fs.readFileSync(glossPath, 'utf8'));
const phrases = Array.isArray(glossRaw?.phrases) ? glossRaw.phrases : [];

if (!phrases.length) {
  console.error('lyrics-gloss.json has no phrases.');
  process.exit(1);
}

const pairs = [];
for (let g = 0; g < phrases.length; g++) {
  const p = phrases[g];
  const nativeText = String(p.native ?? p.zh ?? '');
  const tokens = Array.isArray(p.tokens)
    ? p.tokens.map((t) => String(t).trim()).filter(Boolean)
    : [...nativeText];
  const romans = String(p.roman ?? p.py ?? '').trim().split(/\s+/).filter(Boolean);
  if (tokens.length !== romans.length) {
    console.error(
      `Phrase #${g} ("${nativeText}") has ${tokens.length} native tokens vs ${romans.length} romanized syllables.`
    );
    process.exit(1);
  }
  for (let i = 0; i < tokens.length; i++) {
    pairs.push({ native: tokens[i], roman: romans[i], phrase: nativeText });
  }
}

const measuresFile = path.join(trackDir, 'measures.json');
const targetFiles = fs.existsSync(measuresFile)
  ? [measuresFile]
  : fs
      .readdirSync(trackDir)
      .filter((f) => /^page\d+\.json$/i.test(f))
      .sort((a, b) => parseInt(a.replace(/\D+/g, ''), 10) - parseInt(b.replace(/\D+/g, ''), 10))
      .map((f) => path.join(trackDir, f));

if (!targetFiles.length) {
  console.error(`No measures.json or page*.json found in ${trackDir}`);
  process.exit(1);
}

const loaded = targetFiles.map((filePath) => ({
  filePath,
  data: JSON.parse(fs.readFileSync(filePath, 'utf8')),
}));

let idx = 0;
for (const { data } of loaded) {
  for (const m of data.measures || []) {
    for (const part of track.parts || []) {
      const partData = m.parts?.[part.key];
      if (!partData || partData === 'rest') continue;
      const evLists = Array.isArray(partData)
        ? [partData]
        : [partData.v1, partData.v2, partData.rh, partData.lh].filter(Array.isArray);
      for (const evs of evLists) {
        for (const ev of evs) {
          if (!ev.lyric) continue;
          const lyricText = String(ev.lyric).trim();
          if (idx >= pairs.length) {
            console.error(
              `Too many lyric events in measures (at m.${m.number} "${lyricText}"); lyrics-gloss.json only has ${pairs.length}.`
            );
            process.exit(1);
          }
          const expected = pairs[idx];
          if (lyricText !== expected.native) {
            console.error(
              `Mismatch at syllable #${idx} (m.${m.number}): measures has "${lyricText}", lyrics-gloss.json has "${expected.native}" (in "${expected.phrase}").`
            );
            process.exit(1);
          }
          if ('lyricPinyin' in ev) {
            ev.lyricPinyin = expected.roman;
          } else {
            ev.lyricRoman = expected.roman;
          }
          idx++;
        }
      }
    }
  }
}

if (idx !== pairs.length) {
  console.error(
    `Count mismatch: measures had ${idx} lyric events, but lyrics-gloss.json had ${pairs.length} tokens.`
  );
  process.exit(1);
}

if (dryRun) {
  console.log(`[dry-run] Verified ${idx} lyric tokens across ${phrases.length} phrases for "${slug}".`);
} else {
  for (const { filePath, data } of loaded) {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  }
  console.log(
    `Injected ${idx} romanized syllables (${phrases.length} phrases) into ${loaded.length} file(s) for "${slug}".`
  );
}
