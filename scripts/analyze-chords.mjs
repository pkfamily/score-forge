#!/usr/bin/env node
/**
 * Score Forge — Harmonic Analyzer & Chord Suggestion CLI
 *
 * Infers underlying chord symbols from multi-track score data (data/<slug>/)
 * using role-weighted pitch-class profiles (bass, piano, guitars, vocals),
 * key-aware enharmonic spelling, and harmonic rhythm detection.
 *
 * Usage:
 *   node scripts/analyze-chords.mjs --track damocles
 *   node scripts/analyze-chords.mjs --track damocles --write
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const NOTE_SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

// Diatonic pitch classes for major / minor keys by fifths
function getKeyScalePcs(fifths = 0, mode = 'major') {
  // Major tonic PC = (fifths * 7) mod 12
  const majorTonic = (((fifths * 7) % 12) + 12) % 12;
  const tonic = mode === 'minor' ? (majorTonic + 9) % 12 : majorTonic;
  const intervals = mode === 'minor' ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
  return {
    tonic,
    scale: new Set(intervals.map((iv) => (tonic + iv) % 12)),
  };
}

function parsePitchMidi(str, octaveShift = 0) {
  if (!str || typeof str !== 'string') return null;
  const m = str.trim().match(/^([A-Ga-g])([#b]?)(-?\d+)$/);
  if (!m) return null;
  const step = m[1].toUpperCase();
  const alter = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  const octave = parseInt(m[3], 10) + octaveShift;
  return (octave + 1) * 12 + NOTE_SEMITONES[step] + alter;
}

// Role weights for harmonic analysis
function getPartWeight(part) {
  if (part.isPercussion) return 0;
  const synth = (part.synth || '').toLowerCase();
  const key = (part.key || '').toLowerCase();
  if (synth.includes('piano') || key.includes('piano')) return 3.2;
  if (synth.includes('bass') || key.includes('bass')) return 2.8;
  if (synth.includes('guitar') || key.includes('guitar')) return 2.2;
  if (synth.includes('voice') || key.includes('vocal') || key.includes('voice')) return 0.7;
  return 1.2;
}

function isBassPart(part) {
  const synth = (part.synth || '').toLowerCase();
  const key = (part.key || '').toLowerCase();
  return synth.includes('bass') || key.includes('bass');
}

// Chord templates: intervals from root, quality label, and complexity penalty
const CHORD_TEMPLATES = [
  { name: '', intervals: [0, 4, 7], penalty: 0.0, expressive: false },
  { name: 'm', intervals: [0, 3, 7], penalty: 0.0, expressive: false },
  { name: '5', intervals: [0, 7], penalty: 0.35, expressive: false },
  { name: 'sus2', intervals: [0, 2, 7], penalty: 0.25, expressive: true },
  { name: 'sus4', intervals: [0, 5, 7], penalty: 0.25, expressive: true },
  { name: 'maj7', intervals: [0, 4, 7, 11], penalty: 0.12, expressive: true },
  { name: 'm7', intervals: [0, 3, 7, 10], penalty: 0.12, expressive: true },
  { name: '7', intervals: [0, 4, 7, 10], penalty: 0.2, expressive: true },
  { name: 'add9', intervals: [0, 2, 4, 7], penalty: 0.22, expressive: true },
  { name: 'maj9', intervals: [0, 2, 4, 7, 11], penalty: 0.24, expressive: true },
  { name: 'm9', intervals: [0, 2, 3, 7, 10], penalty: 0.26, expressive: true },
  { name: '6', intervals: [0, 4, 7, 9], penalty: 0.35, expressive: true },
  { name: 'dim', intervals: [0, 3, 6], penalty: 0.45, expressive: false },
];

function collectWindowNotes(measure, track, startBeat, endBeat) {
  const pcWeights = new Float64Array(12);
  let lowestMidi = Infinity;
  let lowestBassMidi = Infinity;
  let totalWeight = 0;
  let hasHeavyDist = false;

  for (const part of track.parts) {
    const w = getPartWeight(part);
    if (w <= 0) continue;
    const pdata = measure.parts?.[part.key];
    if (!pdata || pdata === 'rest') continue;

    const voices = Array.isArray(pdata) ? [pdata] : [pdata.v1, pdata.v2].filter(Boolean);
    const octShift = part.octaveShiftSound || 0;
    const bassFlag = isBassPart(part);

    for (const voice of voices) {
      let curBeat = 1;
      for (const ev of voice) {
        const dur = Number(ev.d) || 0;
        const evStart = curBeat;
        const evEnd = curBeat + dur;
        const overlap = Math.min(evEnd, endBeat) - Math.max(evStart, startBeat);
        if (overlap > 0.01 && ev.p) {
          const pitches = Array.isArray(ev.p) ? ev.p : [ev.p];
          if ((part.synth || '').includes('dist')) hasHeavyDist = true;
          for (const pStr of pitches) {
            const midi = parsePitchMidi(pStr, octShift);
            if (midi == null) continue;
            const pc = ((midi % 12) + 12) % 12;
            const contrib = w * overlap;
            pcWeights[pc] += contrib;
            totalWeight += contrib;
            if (midi < lowestMidi) lowestMidi = midi;
            if (bassFlag && midi < lowestBassMidi) lowestBassMidi = midi;
          }
        }
        curBeat += dur;
      }
    }
  }

  const bassMidi = lowestBassMidi < Infinity ? lowestBassMidi : lowestMidi < Infinity ? lowestMidi : null;
  const bassPc = bassMidi != null ? ((bassMidi % 12) + 12) % 12 : null;
  return { pcWeights, totalWeight, bassPc, hasHeavyDist };
}

function scoreChord(profile, keyInfo, spellingTable, allowExpressive = true) {
  const { pcWeights, totalWeight, bassPc } = profile;
  if (totalWeight <= 0.01) return null;

  let best = null;
  for (let root = 0; root < 12; root++) {
    const rootInScale = keyInfo.scale.has(root);
    for (const tpl of CHORD_TEMPLATES) {
      if (!allowExpressive && tpl.expressive) continue;
      const chordSet = new Set(tpl.intervals.map((iv) => (root + iv) % 12));
      let matched = 0;
      let unmatched = 0;
      let toneHits = 0;
      for (let pc = 0; pc < 12; pc++) {
        if (chordSet.has(pc)) {
          matched += pcWeights[pc];
          if (pcWeights[pc] > totalWeight * 0.06) toneHits++;
        } else {
          unmatched += pcWeights[pc];
        }
      }

      const coverage = matched / totalWeight;
      const completeness = toneHits / tpl.intervals.length;
      const rootBonus = pcWeights[root] > 0 ? 0.14 : -0.18;
      const bassRootBonus = bassPc === root ? 0.28 : (bassPc != null && chordSet.has(bassPc) ? 0.08 : -0.12);
      const diatonicBonus = rootInScale ? 0.08 : -0.06;

      // Require distinctive color tones for expressive extensions
      let extCheck = 0;
      if (tpl.name === 'maj7' || tpl.name === 'maj9') {
        if (pcWeights[(root + 11) % 12] < totalWeight * 0.07) extCheck -= 0.5;
      }
      if (tpl.name === 'maj9' || tpl.name === 'add9' || tpl.name === 'm9') {
        if (pcWeights[(root + 2) % 12] < totalWeight * 0.07) extCheck -= 0.5;
      }
      if (tpl.name === 'm7' || tpl.name === 'm9' || tpl.name === '7') {
        if (pcWeights[(root + 10) % 12] < totalWeight * 0.07) extCheck -= 0.5;
      }

      const score = coverage * 1.15 + completeness * 0.35 + rootBonus + bassRootBonus + diatonicBonus + extCheck - tpl.penalty - (unmatched / totalWeight) * 0.35;

      if (!best || score > best.score) {
        let symbol = spellingTable[root] + tpl.name;
        if (bassPc != null && bassPc !== root && chordSet.has(bassPc)) {
          symbol += '/' + spellingTable[bassPc];
        }
        best = { root, quality: tpl.name, bassPc, symbol, score, coverage };
      }
    }
  }
  return best;
}

function analyzeTrack(slug) {
  const trackDir = path.join(ROOT, 'data', slug);
  const track = JSON.parse(fs.readFileSync(path.join(trackDir, 'track.json'), 'utf8'));
  const entries = fs.readdirSync(trackDir);
  let files = entries
    .filter((f) => /^page\d+\.json$/i.test(f))
    .sort((a, b) => parseInt(a.match(/\d+/)[0], 10) - parseInt(b.match(/\d+/)[0], 10));
  if (files.length === 0 && entries.includes('measures.json')) files = ['measures.json'];

  const spellingTable = track.spellingMode === 'sharps' ? SHARP_NAMES : FLAT_NAMES;
  const keyInfo = getKeyScalePcs(track.keyFifths || 0, track.keyMode || 'major');

  const results = [];
  let curSection = 'Intro';

  for (const file of files) {
    const data = JSON.parse(fs.readFileSync(path.join(trackDir, file), 'utf8'));
    for (const m of data.measures || []) {
      if (m.rehearsal) curSection = m.rehearsal;
      const measureBeats = m.timeSig ? (m.timeSig.beats * 4) / m.timeSig.beatType : 4;
      const fullProf = collectWindowNotes(m, track, 1, 1 + measureBeats);
      const allowExpressive = !fullProf.hasHeavyDist;
      const whole = scoreChord(fullProf, keyInfo, spellingTable, allowExpressive);

      // Also check half-measure split (beats 1-3 vs 3-5)
      let chords = [];
      if (whole) {
        const half1 = scoreChord(collectWindowNotes(m, track, 1, 1 + measureBeats / 2), keyInfo, spellingTable, allowExpressive);
        const half2 = scoreChord(collectWindowNotes(m, track, 1 + measureBeats / 2, 1 + measureBeats), keyInfo, spellingTable, allowExpressive);
        if (
          half1 &&
          half2 &&
          half1.root !== half2.root &&
          (half1.score + half2.score) / 2 > whole.score + 0.14
        ) {
          chords = [
            { beat: 1, symbol: half1.symbol, score: half1.score },
            { beat: 1 + measureBeats / 2, symbol: half2.symbol, score: half2.score },
          ];
        } else {
          chords = [{ beat: 1, symbol: whole.symbol, score: whole.score }];
        }
      }

      results.push({
        number: m.number,
        section: curSection,
        rehearsal: m.rehearsal || null,
        chords,
        bassPc: fullProf.bassPc != null ? spellingTable[fullProf.bassPc] : '-',
        heavy: fullProf.hasHeavyDist,
      });
    }
  }
  return { track, results };
}

function main() {
  const args = process.argv.slice(2);
  const trackIdx = args.indexOf('--track');
  const slug = trackIdx >= 0 ? args[trackIdx + 1] : 'damocles';
  const { track, results } = analyzeTrack(slug);

  console.log(`\nHarmonic Analysis: ${track.title} (${track.keyLabel})\n${'='.repeat(64)}`);
  let lastSec = null;
  let lineBuf = [];
  const flush = () => {
    if (lineBuf.length) {
      console.log('  ' + lineBuf.join(' | '));
      lineBuf = [];
    }
  };
  for (const r of results) {
    if (r.section !== lastSec) {
      flush();
      lastSec = r.section;
      console.log(`\n[${lastSec}]`);
    }
    const chStr = r.chords.length
      ? r.chords.map((c) => (c.beat === 1 ? c.symbol : `b${c.beat}:${c.symbol}`)).join(' ')
      : '(rest)';
    lineBuf.push(`m.${String(r.number).padStart(3)} ${chStr.padEnd(11)}`);
    if (lineBuf.length === 4) flush();
  }
  flush();
}

main();
