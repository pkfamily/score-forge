import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const OUT_DIR = path.join(ROOT_DIR, 'output');

fs.mkdirSync(OUT_DIR, { recursive: true });

const DIVISIONS = 24; // 24 ticks per quarter note (16ths=6, 8ths=12, 8th-triplets=8, 16th-triplets/sextuplets=4, 32nds=3)
const PPQ = 480; // MIDI ticks per quarter note

const NOTE_SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const DRUM_DEFS = {
  kick: { code: 'I36', name: 'Bass Drum 1', midi: 36, step: 'F', octave: 4, notehead: 'normal' },
  snare: { code: 'I38', name: 'Acoustic Snare', midi: 38, step: 'C', octave: 5, notehead: 'normal' },
  sidestick: { code: 'I37', name: 'Side Stick', midi: 37, step: 'C', octave: 5, notehead: 'x' },
  rim: { code: 'I37', name: 'Side Stick', midi: 37, step: 'C', octave: 5, notehead: 'x' },
  hihat: { code: 'I42', name: 'Closed Hi-Hat', midi: 42, step: 'G', octave: 5, notehead: 'x' },
  'hihat-open': { code: 'I46', name: 'Open Hi-Hat', midi: 46, step: 'G', octave: 5, notehead: 'circle-x' },
  'hihat-pedal': { code: 'I44', name: 'Pedal Hi-Hat', midi: 44, step: 'D', octave: 4, notehead: 'x' },
  crash: { code: 'I49', name: 'Crash Cymbal 1', midi: 49, step: 'A', octave: 5, notehead: 'x' },
  china: { code: 'I52', name: 'Chinese Cymbal', midi: 52, step: 'B', octave: 5, notehead: 'x' },
  splash: { code: 'I55', name: 'Splash Cymbal', midi: 55, step: 'B', octave: 5, notehead: 'circle-x' },
  ride: { code: 'I51', name: 'Ride Cymbal 1', midi: 51, step: 'F', octave: 5, notehead: 'x' },
  'tom-high': { code: 'I50', name: 'High Tom', midi: 50, step: 'E', octave: 5, notehead: 'normal' },
  'tom-mid': { code: 'I47', name: 'Low-Mid Tom', midi: 47, step: 'D', octave: 5, notehead: 'normal' },
  'tom-low': { code: 'I43', name: 'High Floor Tom', midi: 43, step: 'A', octave: 4, notehead: 'normal' },
};

// Diatonic spelling table for Eb minor / Gb major (6 flats: Bb, Eb, Ab, Db, Gb, Cb)
const EB_MINOR_SPELLING = [
  { step: 'C', alter: 0, octaveDelta: 0 },
  { step: 'D', alter: -1, octaveDelta: 0 },
  { step: 'D', alter: 0, octaveDelta: 0 },
  { step: 'E', alter: -1, octaveDelta: 0 },
  { step: 'E', alter: 0, octaveDelta: 0 },
  { step: 'F', alter: 0, octaveDelta: 0 },
  { step: 'G', alter: -1, octaveDelta: 0 },
  { step: 'G', alter: 0, octaveDelta: 0 },
  { step: 'A', alter: -1, octaveDelta: 0 },
  { step: 'A', alter: 0, octaveDelta: 0 },
  { step: 'B', alter: -1, octaveDelta: 0 },
  { step: 'C', alter: -1, octaveDelta: 1 },
];

const SHARP_SPELLING = [
  { step: 'C', alter: 0, octaveDelta: 0 },
  { step: 'C', alter: 1, octaveDelta: 0 },
  { step: 'D', alter: 0, octaveDelta: 0 },
  { step: 'D', alter: 1, octaveDelta: 0 },
  { step: 'E', alter: 0, octaveDelta: 0 },
  { step: 'F', alter: 0, octaveDelta: 0 },
  { step: 'F', alter: 1, octaveDelta: 0 },
  { step: 'G', alter: 0, octaveDelta: 0 },
  { step: 'G', alter: 1, octaveDelta: 0 },
  { step: 'A', alter: 0, octaveDelta: 0 },
  { step: 'A', alter: 1, octaveDelta: 0 },
  { step: 'B', alter: 0, octaveDelta: 0 },
];

const CHORD_ROOT_SPELLING_FLATS = [
  { step: 'C', alter: 0 },
  { step: 'D', alter: -1 },
  { step: 'D', alter: 0 },
  { step: 'E', alter: -1 },
  { step: 'E', alter: 0 },
  { step: 'F', alter: 0 },
  { step: 'G', alter: -1 },
  { step: 'G', alter: 0 },
  { step: 'A', alter: -1 },
  { step: 'A', alter: 0 },
  { step: 'B', alter: -1 },
  { step: 'B', alter: 0 },
];

const CHORD_ROOT_SPELLING_SHARPS = [
  { step: 'C', alter: 0 },
  { step: 'C', alter: 1 },
  { step: 'D', alter: 0 },
  { step: 'D', alter: 1 },
  { step: 'E', alter: 0 },
  { step: 'F', alter: 0 },
  { step: 'F', alter: 1 },
  { step: 'G', alter: 0 },
  { step: 'G', alter: 1 },
  { step: 'A', alter: 0 },
  { step: 'A', alter: 1 },
  { step: 'B', alter: 0 },
];

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function durationToTypeAndDots(beats) {
  const ticks = Math.round(beats * DIVISIONS);
  const table = [
    [96, 'whole', 0],
    [72, 'half', 1],
    [48, 'half', 0],
    [36, 'quarter', 1],
    [24, 'quarter', 0],
    [18, 'eighth', 1],
    [12, 'eighth', 0],
    [9, '16th', 1],
    [8, 'eighth', 0, { actual: 3, normal: 2 }],
    [6, '16th', 0],
    [4, '16th', 0, { actual: 3, normal: 2 }],
    [3, '32nd', 0],
  ];
  for (const [t, type, dots, tuplet] of table) {
    if (ticks === t) return { ticks, type, dots, tuplet };
  }
  if (ticks >= 84) return { ticks, type: 'whole', dots: 0 };
  if (ticks >= 60) return { ticks, type: 'half', dots: 1 };
  if (ticks >= 42) return { ticks, type: 'half', dots: 0 };
  if (ticks >= 30) return { ticks, type: 'quarter', dots: 1 };
  if (ticks >= 21) return { ticks, type: 'quarter', dots: 0 };
  if (ticks >= 15) return { ticks, type: 'eighth', dots: 1 };
  if (ticks >= 10) return { ticks, type: 'eighth', dots: 0 };
  if (ticks >= 5) return { ticks, type: '16th', dots: 0 };
  return { ticks: Math.max(1, ticks), type: '32nd', dots: 0 };
}

function makeTrackHelpers(track) {
  const transposeSemitones = track.keyTransposeSemitones || 0;
  const spellingTable = track.spellingMode === 'eb-minor' ? EB_MINOR_SPELLING : SHARP_SPELLING;

  function transposePitch(p) {
    if (!p || transposeSemitones === 0) return p;
    const midi = p.midi + transposeSemitones;
    const pc = ((midi % 12) + 12) % 12;
    const sp = spellingTable[pc];
    const octave = Math.floor(midi / 12) - 1 + sp.octaveDelta;
    return { step: sp.step, alter: sp.alter, octave, midi };
  }

  function parsePitch(str) {
    if (!str || typeof str !== 'string') return null;
    const m = str.trim().match(/^([A-Ga-g])([#b]?)(-?\d+)$/);
    if (!m) throw new Error(`Invalid pitch string: "${str}"`);
    const step = m[1].toUpperCase();
    const alter = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
    const octave = parseInt(m[3], 10);
    const midi = (octave + 1) * 12 + NOTE_SEMITONES[step] + alter;
    return transposePitch({ step, alter, octave, midi });
  }

  const chordRootTable = track.spellingMode === 'sharps' ? CHORD_ROOT_SPELLING_SHARPS : CHORD_ROOT_SPELLING_FLATS;

  function transposeChordRoot(step, alter) {
    if (transposeSemitones === 0) return { step, alter };
    const pc = (((NOTE_SEMITONES[step] + alter + transposeSemitones) % 12) + 12) % 12;
    return chordRootTable[pc];
  }

  function formatChordRoot(step, alter) {
    return step + (alter === 1 ? '#' : alter === -1 ? 'b' : '');
  }

  function transposeChordSymbolString(sym) {
    if (transposeSemitones === 0) return sym;
    const m = String(sym).trim().match(/^([A-G])([#b]?)(.*)$/);
    if (!m) return sym;
    const r = transposeChordRoot(m[1], m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    let rest = m[3] || '';
    const slashIdx = rest.indexOf('/');
    if (slashIdx >= 0) {
      const bassStr = rest.slice(slashIdx + 1);
      const bm = bassStr.match(/^([A-G])([#b]?)$/);
      if (bm) {
        const b = transposeChordRoot(bm[1], bm[2] === '#' ? 1 : bm[2] === 'b' ? -1 : 0);
        rest = rest.slice(0, slashIdx) + '/' + formatChordRoot(b.step, b.alter);
      }
    }
    return formatChordRoot(r.step, r.alter) + rest;
  }

  function parseChordSymbol(sym) {
    const transposed = transposeChordSymbolString(sym);
    const m = String(transposed).trim().match(/^([A-G])([#b]?)(.*)$/);
    if (!m) return null;
    const rootStep = m[1];
    const rootAlter = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
    let rest = m[3] || '';
    let bassStep = null;
    let bassAlter = 0;
    const slashIdx = rest.indexOf('/');
    if (slashIdx >= 0) {
      const bassStr = rest.slice(slashIdx + 1);
      rest = rest.slice(0, slashIdx);
      const bm = bassStr.match(/^([A-G])([#b]?)$/);
      if (bm) {
        bassStep = bm[1];
        bassAlter = bm[2] === '#' ? 1 : bm[2] === 'b' ? -1 : 0;
      }
    }
    let kind = 'major';
    let text = rest;
    if (rest === 'm' || rest === 'min') kind = 'minor';
    else if (rest === 'm7' || rest === 'min7') kind = 'minor-seventh';
    else if (rest === 'maj7' || rest === 'M7') kind = 'major-seventh';
    else if (rest === 'maj9' || rest === 'M9') kind = 'major-ninth';
    else if (rest === 'm9' || rest === 'min9') kind = 'minor-ninth';
    else if (rest === '9') kind = 'dominant-ninth';
    else if (rest === '7') kind = 'dominant';
    else if (rest === 'add9' || rest === 'add2' || rest === '2') kind = 'major';
    else if (rest === 'm(add9)' || rest === 'madd9') kind = 'minor';
    else if (rest === '6') kind = 'major-sixth';
    else if (rest === 'm6') kind = 'minor-sixth';
    else if (rest === 'sus2') kind = 'suspended-second';
    else if (rest === 'sus4' || rest === 'sus' || rest === '7sus4') kind = 'suspended-fourth';
    else if (rest === 'dim') kind = 'diminished';
    else if (rest === 'dim7') kind = 'diminished-seventh';
    else if (rest === 'm7b5') kind = 'half-diminished';
    else if (rest === 'aug' || rest === '+') kind = 'augmented';
    else if (rest === 'm(maj7)' || rest === 'mmaj7') kind = 'major-minor';
    else if (rest === '5') kind = 'power';
    return { rootStep, rootAlter, kind, text, bassStep, bassAlter };
  }

  return { parsePitch, transposeChordSymbolString, parseChordSymbol };
}

function getPartVoices(pdata) {
  if (!pdata || pdata === 'rest') return [];
  if (Array.isArray(pdata)) return [pdata];
  if (pdata.rh !== undefined || pdata.lh !== undefined) {
    return [pdata.rh, pdata.rh2, pdata.lh].filter((v) => Array.isArray(v));
  }
  return [pdata.v1, pdata.v2].filter((v) => Array.isArray(v));
}

function loadTrackMeasures(trackDir, track) {
  const entries = fs.readdirSync(trackDir);
  let files = entries
    .filter((f) => /^page\d+\.json$/i.test(f))
    .sort((a, b) => parseInt(a.match(/\d+/)[0], 10) - parseInt(b.match(/\d+/)[0], 10));

  if (files.length === 0 && entries.includes('measures.json')) {
    files = ['measures.json'];
  }
  if (files.length === 0) {
    throw new Error(`No page*.json or measures.json found in ${trackDir}`);
  }

  const byNum = new Map();
  for (const file of files) {
    const raw = JSON.parse(fs.readFileSync(path.join(trackDir, file), 'utf8'));
    for (const m of raw.measures || []) {
      if (byNum.has(m.number)) continue;
      byNum.set(m.number, m);
    }
  }

  const measures = [...byNum.values()].sort((a, b) => a.number - b.number);
  const warnings = [];
  for (let i = 0; i < measures.length; i++) {
    const m = measures[i];
    if (m.number !== i + 1) {
      warnings.push(`Measure sequence gap: expected ${i + 1}, got ${m.number}`);
    }
    const targetBeats = m.timeSig ? (m.timeSig.beats * 4) / m.timeSig.beatType : 4;
    for (const part of track.parts) {
      const pdata = m.parts?.[part.key];
      if (!pdata || pdata === 'rest') continue;
      const voices = getPartVoices(pdata);
      voices.forEach((v, vi) => {
        const sum = v.reduce((acc, ev) => acc + (Number(ev.d) || 0), 0);
        if (Math.abs(sum - targetBeats) > 0.05) {
          warnings.push(`m.${m.number} ${part.key} v${vi + 1}: sum=${sum.toFixed(3)} (expected ${targetBeats})`);
        }
      });
    }
  }
  return { measures, warnings, files };
}

function pushHarmonyXml(lines, parsed, offsetTicks = 0) {
  if (!parsed) return;
  lines.push(`      <harmony>`);
  lines.push(`        <root>`);
  lines.push(`          <root-step>${parsed.rootStep}</root-step>`);
  if (parsed.rootAlter !== 0) lines.push(`          <root-alter>${parsed.rootAlter}</root-alter>`);
  lines.push(`        </root>`);
  lines.push(`        <kind text="${escapeXml(parsed.text)}">${parsed.kind}</kind>`);
  if (parsed.bassStep) {
    lines.push(`        <bass><bass-step>${parsed.bassStep}</bass-step>${parsed.bassAlter ? `<bass-alter>${parsed.bassAlter}</bass-alter>` : ''}</bass>`);
  }
  if (offsetTicks > 0) {
    lines.push(`        <offset>${offsetTicks}</offset>`);
  }
  lines.push(`      </harmony>`);
}

function buildChordMap(measureChords, enabled) {
  const chordMap = new Map();
  if (enabled && measureChords && measureChords.length) {
    for (const c of measureChords) {
      chordMap.set(Number(c.beat), c.symbol);
    }
  }
  return chordMap;
}

function emitChordsForSpan(lines, chordMap, spanStartBeat, spanEndBeat, helpers) {
  if (!chordMap || chordMap.size === 0) return;
  const due = [...chordMap.entries()]
    .filter(([cBeat]) => cBeat >= spanStartBeat - 0.06 && cBeat < spanEndBeat - 0.06)
    .sort((a, b) => a[0] - b[0]);
  for (const [cBeat, cSym] of due) {
    const parsed = helpers.parseChordSymbol(cSym);
    const offsetTicks = Math.max(0, Math.round((cBeat - spanStartBeat) * DIVISIONS));
    pushHarmonyXml(lines, parsed, offsetTicks);
    chordMap.delete(cBeat);
  }
}

function renderVoiceEvents(events, part, voiceNum, measureChords, isFirstVoice, octState, helpers, staffNum = null) {
  const lines = [];
  let currentBeat = 1;
  const chordMap = buildChordMap(measureChords, isFirstVoice && Boolean(part.showChords));

  const stemDir = staffNum == null ? (voiceNum === 1 ? 'up' : voiceNum === 2 ? 'down' : null) : null;
  let lyricState = 'none';

  for (const ev of events) {
    const evDur = Number(ev.d) || 0;
    emitChordsForSpan(lines, chordMap, currentBeat, currentBeat + Math.max(evDur, 0.1), helpers);

    if (ev.dyn && (staffNum == null || staffNum === 1)) {
      lines.push(`      <direction placement="below"><direction-type><dynamics><${ev.dyn}/></dynamics></direction-type></direction>`);
    }

    if (ev.oct === '8va-start' && !octState.active) {
      octState.active = true;
      lines.push(`      <direction placement="above"><direction-type><octave-shift type="down" size="8" number="1"/></direction-type></direction>`);
    }

    if (ev.tech === 'T' || ev.tech === 'P') {
      lines.push(`      <direction placement="below"><direction-type><words font-weight="bold" font-size="9">${ev.tech}</words></direction-type></direction>`);
    }

    const { ticks, type, dots, tuplet } = durationToTypeAndDots(ev.d);

    if (part.isPercussion) {
      const hits = ev.hits;
      if (!hits || hits.length === 0) {
        lines.push(`      <note>`);
        lines.push(`        <rest/>`);
        lines.push(`        <duration>${ticks}</duration>`);
        lines.push(`        <voice>${voiceNum}</voice>`);
        lines.push(`        <type>${type}</type>`);
        for (let d = 0; d < dots; d++) lines.push(`        <dot/>`);
        if (tuplet) {
          lines.push(`        <time-modification><actual-notes>${tuplet.actual}</actual-notes><normal-notes>${tuplet.normal}</normal-notes></time-modification>`);
        }
        lines.push(`      </note>`);
      } else {
        hits.forEach((hitName, idx) => {
          const dm = DRUM_DEFS[hitName] || DRUM_DEFS.snare;
          lines.push(`      <note>`);
          if (idx > 0) lines.push(`        <chord/>`);
          lines.push(`        <unpitched><display-step>${dm.step}</display-step><display-octave>${dm.octave}</display-octave></unpitched>`);
          lines.push(`        <duration>${ticks}</duration>`);
          lines.push(`        <instrument id="${part.id}-${dm.code}"/>`);
          lines.push(`        <voice>${voiceNum}</voice>`);
          lines.push(`        <type>${type}</type>`);
          for (let d = 0; d < dots; d++) lines.push(`        <dot/>`);
          if (tuplet) {
            lines.push(`        <time-modification><actual-notes>${tuplet.actual}</actual-notes><normal-notes>${tuplet.normal}</normal-notes></time-modification>`);
          }
          if (stemDir) lines.push(`        <stem>${stemDir}</stem>`);
          if (dm.notehead !== 'normal') lines.push(`        <notehead>${dm.notehead}</notehead>`);
          lines.push(`      </note>`);
        });
      }
    } else {
      const pitches = ev.p == null ? [] : Array.isArray(ev.p) ? ev.p : [ev.p];
      if (pitches.length === 0) {
        lines.push(`      <note>`);
        lines.push(`        <rest/>`);
        lines.push(`        <duration>${ticks}</duration>`);
        lines.push(`        <voice>${voiceNum}</voice>`);
        lines.push(`        <type>${type}</type>`);
        for (let d = 0; d < dots; d++) lines.push(`        <dot/>`);
        if (tuplet) {
          lines.push(`        <time-modification><actual-notes>${tuplet.actual}</actual-notes><normal-notes>${tuplet.normal}</normal-notes></time-modification>`);
        }
        if (staffNum != null) lines.push(`        <staff>${staffNum}</staff>`);
        lines.push(`      </note>`);
      } else {
        pitches.forEach((pStr, idx) => {
          const p = helpers.parsePitch(pStr);
          const xmlOctave = p.octave + (part.clef?.octaveChange || 0) + (octState.active ? 1 : 0);
          lines.push(`      <note>`);
          if (idx > 0) lines.push(`        <chord/>`);
          lines.push(`        <pitch>`);
          lines.push(`          <step>${p.step}</step>`);
          if (p.alter !== 0) lines.push(`          <alter>${p.alter}</alter>`);
          lines.push(`          <octave>${xmlOctave}</octave>`);
          lines.push(`        </pitch>`);
          lines.push(`        <duration>${ticks}</duration>`);
          if (ev.tie === 'stop' || ev.tie === 'continue') lines.push(`        <tie type="stop"/>`);
          if (ev.tie === 'start' || ev.tie === 'continue') lines.push(`        <tie type="start"/>`);
          lines.push(`        <voice>${voiceNum}</voice>`);
          lines.push(`        <type>${type}</type>`);
          for (let d = 0; d < dots; d++) lines.push(`        <dot/>`);
          if (tuplet) {
            lines.push(`        <time-modification><actual-notes>${tuplet.actual}</actual-notes><normal-notes>${tuplet.normal}</normal-notes></time-modification>`);
          }
          if (staffNum != null) lines.push(`        <staff>${staffNum}</staff>`);
          const notations = [];
          if (ev.tie === 'stop' || ev.tie === 'continue') notations.push(`<tied type="stop"/>`);
          if (ev.tie === 'start' || ev.tie === 'continue') notations.push(`<tied type="start"/>`);
          if (idx === 0 && ev.slur === 'start') notations.push(`<slur type="start" number="1"/>`);
          if (idx === 0 && ev.slur === 'stop') notations.push(`<slur type="stop" number="1"/>`);
          if (idx === 0 && ev.tech === 'staccato') notations.push(`<articulations><staccato/></articulations>`);
          if (idx === 0 && ev.tech === 'accent') notations.push(`<articulations><accent/></articulations>`);
          if (idx === 0 && ev.tech === 'fermata') notations.push(`<fermata/>`);
          if (notations.length > 0) {
            lines.push(`        <notations>${notations.join('')}</notations>`);
          }
          if (idx === 0 && ev.lyric) {
            let text = String(ev.lyric).trim();
            const startsDash = text.startsWith('-');
            const endsDash = text.endsWith('-');
            text = text.replace(/^-+|-+$/g, '');
            if (text.length > 0) {
              let syllabic = 'single';
              if (startsDash && endsDash) syllabic = 'middle';
              else if (endsDash) syllabic = 'begin';
              else if (startsDash || lyricState === 'begin' || lyricState === 'middle') syllabic = 'end';
              lyricState = syllabic;
              lines.push(`        <lyric number="1"><syllabic>${syllabic}</syllabic><text>${escapeXml(text)}</text></lyric>`);
            }
          }
          const romanLyric = ev.lyricRoman || ev.lyricPinyin;
          if (idx === 0 && romanLyric) {
            const pinyinText = String(romanLyric).trim();
            if (pinyinText.length > 0) {
              lines.push(`        <lyric number="2"><syllabic>single</syllabic><text>${escapeXml(pinyinText)}</text></lyric>`);
            }
          }
          lines.push(`      </note>`);
        });
      }
    }

    if (ev.oct === '8va-stop' && octState.active) {
      octState.active = false;
      lines.push(`      <direction placement="above"><direction-type><octave-shift type="stop" size="8" number="1"/></direction-type></direction>`);
    }

    currentBeat += Number(ev.d) || 0;
  }

  return lines;
}

function splitGrandStaffEvents(events, splitMidi, helpers) {
  const treble = [];
  const bass = [];
  for (const ev of events) {
    const pitches = ev.p == null ? [] : Array.isArray(ev.p) ? ev.p : [ev.p];
    const hi = [];
    const lo = [];
    for (const pStr of pitches) {
      const p = helpers.parsePitch(pStr);
      if (p.midi >= splitMidi) hi.push(pStr);
      else lo.push(pStr);
    }
    treble.push({
      ...ev,
      p: hi.length === 0 ? null : hi.length === 1 ? hi[0] : hi,
    });
    bass.push({
      ...ev,
      p: lo.length === 0 ? null : lo.length === 1 ? lo[0] : lo,
      dyn: null,
    });
  }
  return { treble, bass };
}

function buildMusicXML(track, measures, helpers) {
  const out = [];
  out.push(`<?xml version="1.0" encoding="UTF-8"?>`);
  out.push(`<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">`);
  out.push(`<score-partwise version="4.0">`);
  out.push(`  <work><work-title>${escapeXml(track.title)}</work-title></work>`);
  out.push(`  <movement-title>${escapeXml(track.subtitle)}</movement-title>`);
  out.push(`  <identification>`);
  out.push(`    <creator type="composer">${escapeXml(track.artist)}</creator>`);
  out.push(`    <creator type="arranger">${escapeXml(track.arranger)}</creator>`);
  out.push(`    <rights>${escapeXml(track.rights)}</rights>`);
  out.push(`    <encoding><software>Score Forge</software></encoding>`);
  out.push(`  </identification>`);
  out.push(`  <part-list>`);

  for (const part of track.parts) {
    out.push(`    <score-part id="${part.id}">`);
    out.push(`      <part-name>${escapeXml(part.name)}</part-name>`);
    out.push(`      <part-abbreviation>${escapeXml(part.abbr)}</part-abbreviation>`);
    if (part.isPercussion) {
      const seen = new Set();
      for (const dm of Object.values(DRUM_DEFS)) {
        if (seen.has(dm.code)) continue;
        seen.add(dm.code);
        out.push(`      <score-instrument id="${part.id}-${dm.code}"><instrument-name>${escapeXml(dm.name)}</instrument-name></score-instrument>`);
      }
      const seenM = new Set();
      for (const dm of Object.values(DRUM_DEFS)) {
        if (seenM.has(dm.code)) continue;
        seenM.add(dm.code);
        out.push(`      <midi-instrument id="${part.id}-${dm.code}"><midi-channel>10</midi-channel><midi-unpitched>${dm.midi}</midi-unpitched></midi-instrument>`);
      }
    } else {
      out.push(`      <score-instrument id="${part.id}-I1"><instrument-name>${escapeXml(part.name)}</instrument-name></score-instrument>`);
      out.push(`      <midi-instrument id="${part.id}-I1"><midi-channel>${part.midiChannel}</midi-channel><midi-program>${part.midiProgram}</midi-program></midi-instrument>`);
    }
    out.push(`    </score-part>`);
  }
  out.push(`  </part-list>`);

  for (let pIdx = 0; pIdx < track.parts.length; pIdx++) {
    const part = track.parts[pIdx];
    const octState = { active: false };
    out.push(`  <part id="${part.id}">`);

    for (let mIdx = 0; mIdx < measures.length; mIdx++) {
      const m = measures[mIdx];
      out.push(`    <measure number="${m.number}">`);

      if (m.barline?.left === 'repeat' || m.ending?.type === 'start' || m.ending?.type === 'start-stop') {
        out.push(`      <barline location="left">`);
        if (m.barline?.left === 'repeat') {
          out.push(`        <bar-style>heavy-light</bar-style>`);
          out.push(`        <repeat direction="forward"/>`);
        }
        if (m.ending && (m.ending.type === 'start' || m.ending.type === 'start-stop')) {
          out.push(`        <ending number="${escapeXml(m.ending.number)}" type="start"/>`);
        }
        out.push(`      </barline>`);
      }

      const hasKeyChange = m.keyFifths !== undefined && !part.isPercussion;
      if (mIdx === 0 || m.timeSig || hasKeyChange) {
        const beats = m.timeSig?.beats || 4;
        const beatType = m.timeSig?.beatType || 4;
        out.push(`      <attributes>`);
        if (mIdx === 0) out.push(`        <divisions>${DIVISIONS}</divisions>`);
        if ((mIdx === 0 || hasKeyChange) && !part.isPercussion) {
          const fifths = hasKeyChange ? m.keyFifths : (track.keyFifths ?? 0);
          out.push(`        <key><fifths>${fifths}</fifths></key>`);
        }
        if (mIdx === 0 || m.timeSig) {
          out.push(`        <time><beats>${beats}</beats><beat-type>${beatType}</beat-type></time>`);
        }
        if (mIdx === 0) {
          if (part.grandStaff) {
            out.push(`        <staves>2</staves>`);
            out.push(`        <clef number="1"><sign>G</sign><line>2</line></clef>`);
            out.push(`        <clef number="2"><sign>F</sign><line>4</line></clef>`);
          } else {
            out.push(`        <clef>`);
            out.push(`          <sign>${part.clef.sign}</sign>`);
            out.push(`          <line>${part.clef.line}</line>`);
            if (part.clef.octaveChange) {
              out.push(`          <clef-octave-change>${part.clef.octaveChange}</clef-octave-change>`);
            }
            out.push(`        </clef>`);
          }
        }
        out.push(`      </attributes>`);
      }

      if (pIdx === 0) {
        if (mIdx === 0 || m.tempo) {
          const bpm = m.tempo || track.defaultBpm;
          out.push(`      <direction placement="above">`);
          out.push(`        <direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type>`);
          out.push(`        <sound tempo="${bpm}"/>`);
          out.push(`      </direction>`);
        }
        if (m.rehearsal) {
          out.push(`      <direction placement="above"><direction-type><rehearsal enclosure="rectangle">${escapeXml(m.rehearsal)}</rehearsal></direction-type></direction>`);
        }
        if (m.navigation?.includes('segno')) {
          out.push(`      <direction placement="above"><direction-type><segno/></direction-type><sound segno="segno"/></direction>`);
        }
        if (m.navigation?.includes('coda')) {
          out.push(`      <direction placement="above"><direction-type><coda/></direction-type><sound coda="coda"/></direction>`);
        }
        if (m.navigation?.includes('to-coda')) {
          out.push(`      <direction placement="above"><direction-type><words font-weight="bold">To Coda</words></direction-type><sound tocoda="coda"/></direction>`);
        }
      }

      const pdata = m.parts?.[part.key];
      const measureBeats = m.timeSig ? (m.timeSig.beats * 4) / m.timeSig.beatType : 4;
      const measureTicks = Math.round(measureBeats * DIVISIONS);

      if (part.grandStaff) {
        if (!pdata || pdata === 'rest') {
          const restChords = buildChordMap(m.chords, Boolean(part.showChords));
          emitChordsForSpan(out, restChords, 1, 1 + measureBeats, helpers);
          out.push(`      <note><rest measure="yes"/><duration>${measureTicks}</duration><voice>1</voice><staff>1</staff></note>`);
          out.push(`      <backup><duration>${measureTicks}</duration></backup>`);
          out.push(`      <note><rest measure="yes"/><duration>${measureTicks}</duration><voice>2</voice><staff>2</staff></note>`);
        } else if (!Array.isArray(pdata) && (pdata.rh !== undefined || pdata.lh !== undefined)) {
          if (Array.isArray(pdata.rh) && pdata.rh.length > 0) {
            out.push(...renderVoiceEvents(pdata.rh, part, 1, m.chords, true, octState, helpers, 1));
          } else {
            const restChords = buildChordMap(m.chords, Boolean(part.showChords));
            emitChordsForSpan(out, restChords, 1, 1 + measureBeats, helpers);
            out.push(`      <note><rest measure="yes"/><duration>${measureTicks}</duration><voice>1</voice><staff>1</staff></note>`);
          }
          if (Array.isArray(pdata.rh2) && pdata.rh2.length > 0) {
            out.push(`      <backup><duration>${measureTicks}</duration></backup>`);
            out.push(...renderVoiceEvents(pdata.rh2, part, 2, null, false, octState, helpers, 1));
          }
          out.push(`      <backup><duration>${measureTicks}</duration></backup>`);
          if (Array.isArray(pdata.lh) && pdata.lh.length > 0) {
            out.push(...renderVoiceEvents(pdata.lh, part, 5, null, false, octState, helpers, 2));
          } else {
            out.push(`      <note><rest measure="yes"/><duration>${measureTicks}</duration><voice>5</voice><staff>2</staff></note>`);
          }
        } else {
          const evs = Array.isArray(pdata) ? pdata : pdata.v1 || [];
          const { treble, bass } = splitGrandStaffEvents(evs, part.splitMidi ?? 60, helpers);
          out.push(...renderVoiceEvents(treble, part, 1, m.chords, true, octState, helpers, 1));
          out.push(`      <backup><duration>${measureTicks}</duration></backup>`);
          out.push(...renderVoiceEvents(bass, part, 2, null, false, octState, helpers, 2));
        }
      } else if (!pdata || pdata === 'rest') {
        const restChords = buildChordMap(m.chords, Boolean(part.showChords));
        emitChordsForSpan(out, restChords, 1, 1 + measureBeats, helpers);
        out.push(`      <note><rest measure="yes"/><duration>${measureTicks}</duration><voice>1</voice></note>`);
      } else if (Array.isArray(pdata)) {
        out.push(...renderVoiceEvents(pdata, part, 1, m.chords, true, octState, helpers));
      } else {
        if (pdata.v1) {
          out.push(...renderVoiceEvents(pdata.v1, part, 1, m.chords, true, octState, helpers));
        }
        if (pdata.v2) {
          out.push(`      <backup><duration>${measureTicks}</duration></backup>`);
          out.push(...renderVoiceEvents(pdata.v2, part, 2, null, false, octState, helpers));
        }
      }

      if (pIdx === 0 && m.navigation?.includes('ds-al-coda')) {
        out.push(`      <direction placement="above"><direction-type><words font-weight="bold">D.S. al Coda</words></direction-type><sound dalsegno="segno"/></direction>`);
      }

      const hasRightBar =
        m.barline?.right ||
        m.ending?.type === 'stop' ||
        m.ending?.type === 'discontinue' ||
        m.ending?.type === 'start-stop' ||
        mIdx === measures.length - 1;

      if (hasRightBar) {
        out.push(`      <barline location="right">`);
        if (m.barline?.right === 'repeat') {
          out.push(`        <bar-style>light-heavy</bar-style>`);
          out.push(`        <repeat direction="backward"/>`);
        } else if (m.barline?.right === 'double') {
          out.push(`        <bar-style>light-light</bar-style>`);
        } else if (m.barline?.right === 'final' || mIdx === measures.length - 1) {
          out.push(`        <bar-style>light-heavy</bar-style>`);
        }
        if (m.ending && (m.ending.type === 'stop' || m.ending.type === 'discontinue' || m.ending.type === 'start-stop')) {
          const t = m.ending.type === 'start-stop' ? 'stop' : m.ending.type;
          out.push(`        <ending number="${escapeXml(m.ending.number)}" type="${t}"/>`);
        }
        out.push(`      </barline>`);
      }

      out.push(`    </measure>`);
    }

    out.push(`  </part>`);
  }

  out.push(`</score-partwise>`);
  return out.join('\n') + '\n';
}

function expandPlaybackOrder(measures) {
  const order = [];
  const segnoIdx = measures.findIndex((m) => m.navigation?.includes('segno'));
  const codaIdx = measures.findIndex((m) => m.navigation?.includes('coda'));

  let i = 0;
  let repeatStart = 0;
  let repeatPass = 1;
  let takenDS = false;
  const repeatDone = new Set();
  let safety = 0;

  while (i < measures.length && safety++ < 800) {
    const m = measures[i];
    if (m.barline?.left === 'repeat') repeatStart = i;

    if (repeatPass === 2 && m.ending && String(m.ending.number).includes('1') && !String(m.ending.number).includes('2')) {
      i++;
      continue;
    }

    order.push(i);

    if (takenDS && m.navigation?.includes('to-coda') && codaIdx >= 0) {
      i = codaIdx;
      continue;
    }

    if (m.barline?.right === 'repeat' && !repeatDone.has(`${i}-${takenDS}`)) {
      repeatDone.add(`${i}-${takenDS}`);
      repeatPass = 2;
      i = repeatStart;
      continue;
    }

    if (repeatPass === 2 && m.ending && String(m.ending.number).includes('2') && (m.ending.type === 'stop' || m.ending.type === 'discontinue' || m.ending.type === 'start-stop')) {
      repeatPass = 1;
    }

    if (m.navigation?.includes('ds-al-coda') && !takenDS && segnoIdx >= 0) {
      takenDS = true;
      repeatPass = 1;
      i = segnoIdx;
      continue;
    }

    i++;
  }
  return order;
}

function buildTimeline(track, measures, helpers) {
  const order = expandPlaybackOrder(measures);
  const trackNotes = Object.fromEntries(track.parts.map((p) => [p.key, []]));
  const measureTimeline = [];
  const tempoEvents = [];

  let cursorBeat = 0;
  let currentTempo = track.defaultBpm;
  const oct8va = Object.fromEntries(track.parts.map((p) => [p.key, false]));

  for (let stepIdx = 0; stepIdx < order.length; stepIdx++) {
    const mIdx = order[stepIdx];
    const m = measures[mIdx];
    const measureBeats = m.timeSig ? (m.timeSig.beats * 4) / m.timeSig.beatType : 4;

    if (stepIdx === 0 || (m.tempo && m.tempo !== currentTempo)) {
      currentTempo = m.tempo || currentTempo;
      tempoEvents.push({ beat: cursorBeat, bpm: currentTempo });
    }

    measureTimeline.push({
      step: stepIdx,
      measureNumber: m.number,
      startBeat: cursorBeat,
      beats: measureBeats,
      rehearsal: m.rehearsal || null,
      chords: (m.chords || []).map((c) => ({ ...c, symbol: helpers.transposeChordSymbolString(c.symbol) })),
    });

    for (const part of track.parts) {
      const pdata = m.parts?.[part.key];
      if (!pdata || pdata === 'rest') continue;

      const voices = getPartVoices(pdata);
      for (const voice of voices) {
        let localBeat = cursorBeat;
        for (const ev of voice) {
          const dur = Number(ev.d) || 0;
          if (ev.oct === '8va-start') oct8va[part.key] = true;

          if (part.isPercussion) {
            if (ev.hits && ev.hits.length > 0) {
              for (const hitName of ev.hits) {
                const dm = DRUM_DEFS[hitName] || DRUM_DEFS.snare;
                trackNotes[part.key].push({
                  midi: dm.midi,
                  drum: hitName,
                  startBeat: localBeat,
                  durationBeats: Math.min(dur, 0.5),
                  velocity: hitName === 'hihat' ? 78 : hitName === 'crash' || hitName === 'china' ? 105 : 96,
                  measureNumber: m.number,
                });
              }
            }
          } else {
            const pitches = ev.p == null ? [] : Array.isArray(ev.p) ? ev.p : [ev.p];
            const octOffset = ((part.octaveShiftSound || 0) + (oct8va[part.key] ? 1 : 0)) * 12;
            const velocity =
              ev.dyn === 'ff' ? 112 : ev.dyn === 'f' ? 100 : ev.dyn === 'mf' ? 88 : ev.dyn === 'mp' ? 76 : ev.dyn === 'p' ? 66 : 86;

            for (const pStr of pitches) {
              const p = helpers.parsePitch(pStr);
              const midi = Math.max(0, Math.min(127, p.midi + octOffset));
              if (ev.tie === 'stop' || ev.tie === 'continue') {
                const prev = [...trackNotes[part.key]]
                  .reverse()
                  .find((n) => n.midi === midi && Math.abs(n.startBeat + n.durationBeats - localBeat) < 0.08);
                if (prev) {
                  prev.durationBeats += dur;
                  continue;
                }
              }
              const romanLyric = ev.lyricRoman || ev.lyricPinyin || null;
              trackNotes[part.key].push({
                midi,
                startBeat: localBeat,
                durationBeats: dur,
                velocity: ev.tech === 'P' ? Math.min(120, velocity + 16) : velocity,
                tech: ev.tech || null,
                lyric: ev.lyric || null,
                ...(romanLyric ? { lyricPinyin: romanLyric } : {}),
                measureNumber: m.number,
              });
            }
          }

          if (ev.oct === '8va-stop') oct8va[part.key] = false;
          localBeat += dur;
        }
      }
    }

    cursorBeat += measureBeats;
  }

  return {
    slug: track.slug,
    title: track.title,
    titleCn: track.titleCn || '',
    subtitle: track.subtitle,
    artist: track.artist,
    composer: track.artist,
    arranger: track.arranger,
    creditLine: track.creditLine,
    description: track.description,
    cover: track.cover,
    coverAlt: track.coverAlt,
    defaultBpm: track.defaultBpm,
    bpmRange: track.bpmRange || [70, 180],
    defaultNoteNames: Boolean(track.defaultNoteNames),
    hasPinyinLyrics: Object.values(trackNotes).some((notes) => notes.some((n) => Boolean(n.lyricPinyin))),
    lyricLabels: track.lyricLabels || null,
    timeSig: track.timeSig || '4/4',
    keyLabel: track.keyLabel,
    tabTuningLabel: track.tabTuningLabel,
    totalBeats: cursorBeat,
    totalMeasures: measures.length,
    playbackMeasures: order.length,
    parts: track.parts.map((p) => ({
      id: p.id,
      key: p.key,
      name: p.name,
      label: p.label,
      shortLabel: p.shortLabel,
      role: p.role || '',
      desc: p.desc || '',
      synth: p.synth,
      defaultVol: p.defaultVol ?? 0.9,
      homeFret: p.homeFret ?? 9,
      isPercussion: !!p.isPercussion,
    })),
    tempoEvents,
    measureTimeline,
    tracks: trackNotes,
  };
}

// --- Standard MIDI Type 1 encoder ---
function writeVarLen(val) {
  let v = Math.max(0, Math.round(val));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function makeTrackChunk(events) {
  events.sort((a, b) => a.tick - b.tick || (a.order || 0) - (b.order || 0));
  const data = [];
  let prevTick = 0;
  for (const ev of events) {
    const delta = Math.max(0, ev.tick - prevTick);
    prevTick = ev.tick;
    data.push(...writeVarLen(delta), ...ev.bytes);
  }
  data.push(0x00, 0xff, 0x2f, 0x00);
  const header = Buffer.alloc(8);
  header.write('MTrk', 0, 'ascii');
  header.writeUInt32BE(data.length, 4);
  return Buffer.concat([header, Buffer.from(data)]);
}

function metaText(type, text) {
  const buf = Buffer.from(text, 'utf8');
  return [0xff, type, ...writeVarLen(buf.length), ...buf];
}

function buildMidi(track, timeline) {
  const chunks = [];
  const t0 = [];
  t0.push({ tick: 0, order: 0, bytes: metaText(0x03, `${track.title} - ${track.artist}`) });
  t0.push({ tick: 0, order: 1, bytes: [0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08] });
  const keyModeByte = track.keyMode === 'minor' ? 0x01 : 0x00;
  t0.push({ tick: 0, order: 2, bytes: [0xff, 0x59, 0x02, (track.keyFifths ?? 0) & 0xff, keyModeByte] });

  for (const te of timeline.tempoEvents) {
    const usPerQuarter = Math.round(60000000 / te.bpm);
    t0.push({
      tick: Math.round(te.beat * PPQ),
      order: 3,
      bytes: [0xff, 0x51, 0x03, (usPerQuarter >> 16) & 0xff, (usPerQuarter >> 8) & 0xff, usPerQuarter & 0xff],
    });
  }
  for (const mt of timeline.measureTimeline) {
    if (mt.rehearsal) {
      t0.push({ tick: Math.round(mt.startBeat * PPQ), order: 4, bytes: metaText(0x06, mt.rehearsal) });
    }
  }
  chunks.push(makeTrackChunk(t0));

  for (const part of track.parts) {
    const ch = part.midiChannel - 1;
    const evs = [];
    evs.push({ tick: 0, order: 0, bytes: metaText(0x03, part.name) });
    if (!part.isPercussion) {
      evs.push({ tick: 0, order: 1, bytes: [0xc0 | ch, (part.midiProgram - 1) & 0x7f] });
    }
    for (const n of timeline.tracks[part.key]) {
      const startTick = Math.round(n.startBeat * PPQ);
      const endTick = Math.max(startTick + 10, Math.round((n.startBeat + n.durationBeats) * PPQ) - 4);
      evs.push({ tick: startTick, order: 2, bytes: [0x90 | ch, n.midi & 0x7f, n.velocity & 0x7f] });
      evs.push({ tick: endTick, order: 1, bytes: [0x80 | ch, n.midi & 0x7f, 0x00] });
    }
    chunks.push(makeTrackChunk(evs));
  }

  const header = Buffer.alloc(14);
  header.write('MThd', 0, 'ascii');
  header.writeUInt32BE(6, 4);
  header.writeUInt16BE(1, 8);
  header.writeUInt16BE(chunks.length, 10);
  header.writeUInt16BE(PPQ, 12);
  return Buffer.concat([header, ...chunks]);
}

// --- Dynamic 6-string / 7-string Guitar Tablature Engine ---
const MAX_GUITAR_FRET = 24;

function solveChordFingering(midiNotes, anchorFret, homeFret, tuning) {
  const numStrings = tuning.length;
  const sorted = midiNotes.map((midi, origIdx) => ({ midi, origIdx })).sort((a, b) => a.midi - b.midi);
  const k = sorted.length;
  let best = null;
  let bestCost = Infinity;

  function dfs(idx, maxAllowedString, chosen) {
    if (idx === k) {
      const frets = chosen.map((c) => c.fret);
      const nonOpen = frets.filter((f) => f > 0);
      const minF = nonOpen.length ? Math.min(...nonOpen) : 0;
      const maxF = nonOpen.length ? Math.max(...nonOpen) : 0;
      const span = maxF - minF;
      const avgF = frets.reduce((a, b) => a + b, 0) / frets.length;
      let gapPenalty = 0;
      for (let i = 0; i < chosen.length - 1; i++) {
        gapPenalty += Math.max(0, chosen[i].string - chosen[i + 1].string - 1) * 1.4;
      }
      const spanPenalty = span > 4 ? span * 6 : span * 2.5;
      const anchorPenalty = Math.abs(avgF - anchorFret) * 0.55 + Math.abs(avgF - homeFret) * 0.25;
      const stringPenalty = chosen.reduce((a, c) => a + (c.string - 1) * 0.15, 0);
      const cost = spanPenalty + gapPenalty + anchorPenalty + stringPenalty;
      if (cost < bestCost) {
        bestCost = cost;
        best = chosen.slice();
      }
      return;
    }

    const { midi, origIdx } = sorted[idx];
    const minStringNeeded = k - idx;
    for (let s = maxAllowedString; s >= minStringNeeded; s--) {
      const fret = midi - tuning[s - 1].midi;
      if (fret < 0 || fret > MAX_GUITAR_FRET) continue;
      chosen.push({ string: s, fret, midi, origIdx });
      dfs(idx + 1, s - 1, chosen);
      chosen.pop();
    }
  }

  if (k <= numStrings) dfs(0, numStrings, []);
  if (!best) {
    return midiNotes.map((midi) => {
      let pick = { string: 1, fret: Math.max(0, Math.min(MAX_GUITAR_FRET, midi - tuning[0].midi)) };
      for (const st of tuning) {
        const f = midi - st.midi;
        if (f >= 0 && f <= MAX_GUITAR_FRET) {
          pick = { string: st.string, fret: f };
          break;
        }
      }
      return pick;
    });
  }

  const result = new Array(k);
  for (const c of best) {
    result[c.origIdx] = { string: c.string, fret: c.fret };
  }
  return result;
}

function solveSingleNoteFingering(midi, prevFret, prevString, homeFret, tuning) {
  let best = null;
  let bestCost = Infinity;
  for (const st of tuning) {
    const fret = midi - st.midi;
    if (fret < 0 || fret > MAX_GUITAR_FRET) continue;
    const distHome = Math.abs(fret - homeFret);
    const distPrev = prevFret != null ? Math.abs(fret - prevFret) : distHome;
    const stringChange = prevString != null && prevString !== st.string ? 0.4 : 0;
    const highFretPenalty = fret > 18 ? (fret - 18) * 1.5 : 0;
    const lowStringPenalty = (st.string - 1) * 0.2;
    const cost = distHome * 1.05 + distPrev * 0.55 + stringChange + highFretPenalty + lowStringPenalty;
    if (cost < bestCost) {
      bestCost = cost;
      best = { string: st.string, fret };
    }
  }
  if (!best) {
    return { string: 1, fret: Math.max(0, Math.min(MAX_GUITAR_FRET, midi - tuning[0].midi)) };
  }
  return best;
}

function mapVoiceEventsToTab(events, state, homeFret, tuning, part, helpers, { ignoreSourceTab = false } = {}) {
  const mapped = [];
  const numStrings = tuning.length;
  const lowestOpen = tuning[numStrings - 1].midi;
  for (const ev of events) {
    const pitches = ev.p == null ? [] : Array.isArray(ev.p) ? ev.p : [ev.p];
    if (pitches.length === 0) {
      mapped.push({ ...ev, parsed: [], tab: [] });
      continue;
    }
    const parsed = pitches.map(helpers.parsePitch);

    const partTabOct = part.tabOctaveShift || 0;

    // Preserve exact GP fret/string coordinates when present and compatible with the track's primary TAB tuning
    if (
      !ignoreSourceTab &&
      partTabOct === 0 &&
      Array.isArray(ev.tab) &&
      ev.tab.length === parsed.length &&
      part.key !== 'bass' &&
      ev.tab.every((t) => t.string >= 1 && t.string <= numStrings && t.fret >= 0 && t.fret <= MAX_GUITAR_FRET)
    ) {
      mapped.push({ ...ev, parsed, tab: ev.tab });
      continue;
    }

    const octOffset = ((part.octaveShiftSound || 0) + partTabOct + (ev.tabOct || 0)) * 12;
    const rawSounding = parsed.map((p) => p.midi + octOffset);
    const minSounding = Math.min(...rawSounding);
    const chordOctShift = minSounding < lowestOpen ? Math.ceil((lowestOpen - minSounding) / 12) : 0;
    const midis = rawSounding.map((m) => m + chordOctShift * 12);

    let tabNotes;
    if (midis.length === 1) {
      const pick = solveSingleNoteFingering(midis[0], state.prevFret, state.prevString, homeFret, tuning);
      tabNotes = [pick];
      state.prevFret = pick.fret * 0.6 + homeFret * 0.4;
      state.prevString = pick.string;
    } else {
      tabNotes = solveChordFingering(midis, state.prevFret, homeFret, tuning);
      const avgF = tabNotes.reduce((a, t) => a + t.fret, 0) / tabNotes.length;
      state.prevFret = avgF * 0.65 + homeFret * 0.35;
      state.prevString = tabNotes[tabNotes.length - 1].string;
    }
    mapped.push({ ...ev, parsed, tab: tabNotes, tabChordOctShift: chordOctShift });
  }
  return mapped;
}

function assignAllTabData(track, measures, helpers, tuningOverride = null) {
  const tabByPart = {};
  const tuning = tuningOverride?.tuning || track.tabTuning;
  const ignoreSourceTab = Boolean(tuningOverride);
  for (const part of track.parts) {
    if (part.isPercussion) continue;
    const homeFret = part.homeFret ?? 9;
    const state = { prevFret: homeFret, prevString: part.key === 'bass' ? tuning.length - 1 : 1 };
    const byMeasure = new Map();

    for (const m of measures) {
      const pdata = m.parts?.[part.key];
      if (!pdata || pdata === 'rest') {
        byMeasure.set(m.number, null);
        continue;
      }
      if (Array.isArray(pdata)) {
        byMeasure.set(
          m.number,
          { v1: mapVoiceEventsToTab(pdata, state, homeFret, tuning, part, helpers, { ignoreSourceTab }), v2: null }
        );
      } else if (pdata.rh !== undefined || pdata.lh !== undefined) {
        const v1 = Array.isArray(pdata.rh) ? mapVoiceEventsToTab(pdata.rh, state, homeFret, tuning, part, helpers, { ignoreSourceTab }) : null;
        const v2 = Array.isArray(pdata.lh) ? mapVoiceEventsToTab(pdata.lh, state, homeFret, tuning, part, helpers, { ignoreSourceTab }) : null;
        byMeasure.set(m.number, { v1, v2 });
      } else {
        const v1 = pdata.v1 ? mapVoiceEventsToTab(pdata.v1, state, homeFret, tuning, part, helpers, { ignoreSourceTab }) : null;
        const v2 = pdata.v2 ? mapVoiceEventsToTab(pdata.v2, state, homeFret, tuning, part, helpers, { ignoreSourceTab }) : null;
        byMeasure.set(m.number, { v1, v2 });
      }
    }
    tabByPart[part.key] = byMeasure;
  }
  return tabByPart;
}

function shouldShowTabChords(part) {
  return part.showChordsInTab !== undefined ? Boolean(part.showChordsInTab) : Boolean(part.showChords);
}

function renderTabVoiceEvents(mappedEvents, part, voiceNum, measureChords, isFirstVoice, helpers) {
  const lines = [];
  let currentBeat = 1;
  const chordMap = buildChordMap(measureChords, isFirstVoice && shouldShowTabChords(part));
  let lyricState = 'none';

  for (const ev of mappedEvents) {
    const evDur = Number(ev.d) || 0;
    emitChordsForSpan(lines, chordMap, currentBeat, currentBeat + Math.max(evDur, 0.1), helpers);

    if (ev.dyn) {
      lines.push(`      <direction placement="below"><direction-type><dynamics><${ev.dyn}/></dynamics></direction-type></direction>`);
    }
    if (ev.tech === 'T' || ev.tech === 'P') {
      lines.push(`      <direction placement="below"><direction-type><words font-weight="bold" font-size="9">${ev.tech}</words></direction-type></direction>`);
    }

    const { ticks, type, dots, tuplet } = durationToTypeAndDots(ev.d);
    const parsed = ev.parsed || [];
    const tab = ev.tab || [];

    if (parsed.length === 0) {
      lines.push(`      <note>`);
      lines.push(`        <rest/>`);
      lines.push(`        <duration>${ticks}</duration>`);
      lines.push(`        <voice>${voiceNum}</voice>`);
      lines.push(`        <type>${type}</type>`);
      for (let d = 0; d < dots; d++) lines.push(`        <dot/>`);
      if (tuplet) {
        lines.push(`        <time-modification><actual-notes>${tuplet.actual}</actual-notes><normal-notes>${tuplet.normal}</normal-notes></time-modification>`);
      }
      lines.push(`      </note>`);
    } else {
      parsed.forEach((p, idx) => {
        lines.push(`      <note>`);
        if (idx > 0) lines.push(`        <chord/>`);
        lines.push(`        <pitch><step>${p.step}</step>${p.alter !== 0 ? `<alter>${p.alter}</alter>` : ''}<octave>${p.octave + (part.tabOctaveShift || 0) + (ev.tabOct || 0) + (ev.tabChordOctShift || 0)}</octave></pitch>`);
        lines.push(`        <duration>${ticks}</duration>`);
        if (ev.tie === 'stop' || ev.tie === 'continue') lines.push(`        <tie type="stop"/>`);
        if (ev.tie === 'start' || ev.tie === 'continue') lines.push(`        <tie type="start"/>`);
        lines.push(`        <voice>${voiceNum}</voice>`);
        lines.push(`        <type>${type}</type>`);
        for (let d = 0; d < dots; d++) lines.push(`        <dot/>`);
        if (tuplet) {
          lines.push(`        <time-modification><actual-notes>${tuplet.actual}</actual-notes><normal-notes>${tuplet.normal}</normal-notes></time-modification>`);
        }

        const notations = [];
        if (ev.tie === 'stop' || ev.tie === 'continue') notations.push(`<tied type="stop"/>`);
        if (ev.tie === 'start' || ev.tie === 'continue') notations.push(`<tied type="start"/>`);
        if (tab[idx]) {
          notations.push(`<technical><string>${tab[idx].string}</string><fret>${tab[idx].fret}</fret></technical>`);
        }
        if (notations.length > 0) {
          lines.push(`        <notations>${notations.join('')}</notations>`);
        }

        if (idx === 0 && ev.lyric) {
          let text = String(ev.lyric).trim();
          const startsDash = text.startsWith('-');
          const endsDash = text.endsWith('-');
          text = text.replace(/^-+|-+$/g, '');
          if (text.length > 0) {
            let syllabic = 'single';
            if (startsDash && endsDash) syllabic = 'middle';
            else if (endsDash) syllabic = 'begin';
            else if (startsDash || lyricState === 'begin' || lyricState === 'middle') syllabic = 'end';
            lyricState = syllabic;
            lines.push(`        <lyric number="1"><syllabic>${syllabic}</syllabic><text>${escapeXml(text)}</text></lyric>`);
          }
        }
        const romanLyric = ev.lyricRoman || ev.lyricPinyin;
        if (idx === 0 && romanLyric) {
          const pinyinText = String(romanLyric).trim();
          if (pinyinText.length > 0) {
            lines.push(`        <lyric number="2"><syllabic>single</syllabic><text>${escapeXml(pinyinText)}</text></lyric>`);
          }
        }
        lines.push(`      </note>`);
      });
    }

    currentBeat += Number(ev.d) || 0;
  }

  return lines;
}

function buildGuitarTabMusicXML(track, measures, tabByPart, helpers, tuningOverride = null) {
  const tuning = tuningOverride?.tuning || track.tabTuning;
  const tuningLabel = tuningOverride?.label || track.tabTuningLabel;
  const numStrings = tuning.length;
  const out = [];
  out.push(`<?xml version="1.0" encoding="UTF-8"?>`);
  out.push(`<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">`);
  out.push(`<score-partwise version="4.0">`);
  out.push(`  <work><work-title>${escapeXml(track.title)} — Guitar Tab (All Voicings)</work-title></work>`);
  out.push(`  <movement-title>${escapeXml(track.subtitle)} · Tuning: ${escapeXml(tuningLabel)}</movement-title>`);
  out.push(`  <identification>`);
  out.push(`    <creator type="composer">${escapeXml(track.artist)}</creator>`);
  out.push(`    <creator type="arranger">${escapeXml(track.arranger)} (Tab by Score Forge)</creator>`);
  out.push(`    <rights>${escapeXml(track.rights)}</rights>`);
  out.push(`    <encoding><software>Score Forge</software></encoding>`);
  out.push(`  </identification>`);
  out.push(`  <part-list>`);

  for (const part of track.parts) {
    const partName = part.isPercussion ? part.name : `${part.name} (TAB)`;
    const partAbbr = part.isPercussion ? part.abbr : `${part.abbr} TAB`;
    out.push(`    <score-part id="${part.id}">`);
    out.push(`      <part-name>${escapeXml(partName)}</part-name>`);
    out.push(`      <part-abbreviation>${escapeXml(partAbbr)}</part-abbreviation>`);
    if (part.isPercussion) {
      const seen = new Set();
      for (const dm of Object.values(DRUM_DEFS)) {
        if (seen.has(dm.code)) continue;
        seen.add(dm.code);
        out.push(`      <score-instrument id="${part.id}-${dm.code}"><instrument-name>${escapeXml(dm.name)}</instrument-name></score-instrument>`);
      }
      const seenM = new Set();
      for (const dm of Object.values(DRUM_DEFS)) {
        if (seenM.has(dm.code)) continue;
        seenM.add(dm.code);
        out.push(`      <midi-instrument id="${part.id}-${dm.code}"><midi-channel>10</midi-channel><midi-unpitched>${dm.midi}</midi-unpitched></midi-instrument>`);
      }
    } else {
      out.push(`      <score-instrument id="${part.id}-I1"><instrument-name>${escapeXml(partName)}</instrument-name></score-instrument>`);
      out.push(`      <midi-instrument id="${part.id}-I1"><midi-channel>${part.midiChannel}</midi-channel><midi-program>${part.midiProgram}</midi-program></midi-instrument>`);
    }
    out.push(`    </score-part>`);
  }
  out.push(`  </part-list>`);

  for (let pIdx = 0; pIdx < track.parts.length; pIdx++) {
    const part = track.parts[pIdx];
    const octState = { active: false };
    out.push(`  <part id="${part.id}">`);

    for (let mIdx = 0; mIdx < measures.length; mIdx++) {
      const m = measures[mIdx];
      out.push(`    <measure number="${m.number}">`);

      if (m.barline?.left === 'repeat' || m.ending?.type === 'start' || m.ending?.type === 'start-stop') {
        out.push(`      <barline location="left">`);
        if (m.barline?.left === 'repeat') {
          out.push(`        <bar-style>heavy-light</bar-style>`);
          out.push(`        <repeat direction="forward"/>`);
        }
        if (m.ending && (m.ending.type === 'start' || m.ending.type === 'start-stop')) {
          out.push(`        <ending number="${escapeXml(m.ending.number)}" type="start"/>`);
        }
        out.push(`      </barline>`);
      }

      if (mIdx === 0 || m.timeSig) {
        const beats = m.timeSig?.beats || 4;
        const beatType = m.timeSig?.beatType || 4;
        out.push(`      <attributes>`);
        if (mIdx === 0) out.push(`        <divisions>${DIVISIONS}</divisions>`);
        out.push(`        <time><beats>${beats}</beats><beat-type>${beatType}</beat-type></time>`);
        if (mIdx === 0) {
          if (part.isPercussion) {
            out.push(`        <clef><sign>percussion</sign><line>2</line></clef>`);
          } else {
            out.push(`        <clef><sign>TAB</sign><line>5</line></clef>`);
            out.push(`        <staff-details>`);
            out.push(`          <staff-lines>${numStrings}</staff-lines>`);
            for (let line = 1; line <= numStrings; line++) {
              const st = tuning[numStrings - line];
              out.push(`          <staff-tuning line="${line}">`);
              out.push(`            <tuning-step>${st.step}</tuning-step>`);
              if (st.alter !== 0) out.push(`            <tuning-alter>${st.alter}</tuning-alter>`);
              out.push(`            <tuning-octave>${st.octave}</tuning-octave>`);
              out.push(`          </staff-tuning>`);
            }
            out.push(`        </staff-details>`);
          }
        }
        out.push(`      </attributes>`);
      }

      if (pIdx === 0) {
        if (mIdx === 0 || m.tempo) {
          const bpm = m.tempo || track.defaultBpm;
          out.push(`      <direction placement="above">`);
          out.push(`        <direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type>`);
          out.push(`        <sound tempo="${bpm}"/>`);
          out.push(`      </direction>`);
        }
        if (m.rehearsal) {
          out.push(`      <direction placement="above"><direction-type><rehearsal enclosure="rectangle">${escapeXml(m.rehearsal)}</rehearsal></direction-type></direction>`);
        }
        if (m.navigation?.includes('segno')) {
          out.push(`      <direction placement="above"><direction-type><segno/></direction-type><sound segno="segno"/></direction>`);
        }
        if (m.navigation?.includes('coda')) {
          out.push(`      <direction placement="above"><direction-type><coda/></direction-type><sound coda="coda"/></direction>`);
        }
        if (m.navigation?.includes('to-coda')) {
          out.push(`      <direction placement="above"><direction-type><words font-weight="bold">To Coda</words></direction-type><sound tocoda="coda"/></direction>`);
        }
      }

      const measureBeats = m.timeSig ? (m.timeSig.beats * 4) / m.timeSig.beatType : 4;
      const measureTicks = Math.round(measureBeats * DIVISIONS);

      if (part.isPercussion) {
        const pdata = m.parts?.[part.key];
        if (!pdata || pdata === 'rest') {
          out.push(`      <note><rest measure="yes"/><duration>${measureTicks}</duration><voice>1</voice></note>`);
        } else if (Array.isArray(pdata)) {
          out.push(...renderVoiceEvents(pdata, part, 1, null, true, octState, helpers));
        } else {
          if (pdata.v1) out.push(...renderVoiceEvents(pdata.v1, part, 1, null, true, octState, helpers));
          if (pdata.v2) {
            out.push(`      <backup><duration>${measureTicks}</duration></backup>`);
            out.push(...renderVoiceEvents(pdata.v2, part, 2, null, false, octState, helpers));
          }
        }
      } else {
        const mapped = tabByPart[part.key].get(m.number);
        if (!mapped || (!mapped.v1 && !mapped.v2)) {
          const restChords = buildChordMap(m.chords, shouldShowTabChords(part));
          emitChordsForSpan(out, restChords, 1, 1 + measureBeats, helpers);
          const { ticks: restTicks, type: restType, dots: restDots } = durationToTypeAndDots(measureBeats);
          if (pIdx === 0) {
            const topSt = tuning[0];
            out.push(`      <note print-object="no" color="#010203">`);
            out.push(`        <pitch><step>${topSt.step}</step>${topSt.alter ? `<alter>${topSt.alter}</alter>` : ''}<octave>${topSt.octave}</octave></pitch>`);
            out.push(`        <duration>${restTicks}</duration>`);
            out.push(`        <voice>1</voice>`);
            out.push(`        <type>${restType}</type>`);
            for (let d = 0; d < restDots; d++) out.push(`        <dot/>`);
            out.push(`        <notations><technical><string>1</string><fret>0</fret></technical></notations>`);
            out.push(`      </note>`);
          } else {
            out.push(`      <note>`);
            out.push(`        <rest/>`);
            out.push(`        <duration>${restTicks}</duration>`);
            out.push(`        <voice>1</voice>`);
            out.push(`        <type>${restType}</type>`);
            for (let d = 0; d < restDots; d++) out.push(`        <dot/>`);
            out.push(`      </note>`);
          }
        } else {
          if (mapped.v1) out.push(...renderTabVoiceEvents(mapped.v1, part, 1, m.chords, true, helpers));
          if (mapped.v2) {
            out.push(`      <backup><duration>${measureTicks}</duration></backup>`);
            out.push(...renderTabVoiceEvents(mapped.v2, part, 2, null, false, helpers));
          }
        }
      }

      if (pIdx === 0 && m.navigation?.includes('ds-al-coda')) {
        out.push(`      <direction placement="above"><direction-type><words font-weight="bold">D.S. al Coda</words></direction-type><sound dalsegno="segno"/></direction>`);
      }

      const hasRightBar =
        m.barline?.right ||
        m.ending?.type === 'stop' ||
        m.ending?.type === 'discontinue' ||
        m.ending?.type === 'start-stop' ||
        mIdx === measures.length - 1;

      if (hasRightBar) {
        out.push(`      <barline location="right">`);
        if (m.barline?.right === 'repeat') {
          out.push(`        <bar-style>light-heavy</bar-style>`);
          out.push(`        <repeat direction="backward"/>`);
        } else if (m.barline?.right === 'double') {
          out.push(`        <bar-style>light-light</bar-style>`);
        } else if (m.barline?.right === 'final' || mIdx === measures.length - 1) {
          out.push(`        <bar-style>light-heavy</bar-style>`);
        }
        if (m.ending && (m.ending.type === 'stop' || m.ending.type === 'discontinue' || m.ending.type === 'start-stop')) {
          const t = m.ending.type === 'start-stop' ? 'stop' : m.ending.type;
          out.push(`        <ending number="${escapeXml(m.ending.number)}" type="${t}"/>`);
        }
        out.push(`      </barline>`);
      }

      out.push(`    </measure>`);
    }
    out.push(`  </part>`);
  }

  out.push(`</score-partwise>`);
  return out.join('\n') + '\n';
}

function buildGuitarTabText(track, measures, tabByPart, helpers, tuningOverride = null) {
  const tuning = tuningOverride?.tuning || track.tabTuning;
  const tuningLabel = tuningOverride?.label || track.tabTuningLabel;
  const numStrings = tuning.length;
  const pitchedParts = track.parts.filter((p) => !p.isPercussion);
  const lines = [];
  lines.push('==============================================================================');
  lines.push(`  ${track.title.toUpperCase()} — Guitar Tablature (All Voicings)`);
  lines.push(`  ${track.artist} · ${track.subtitle} (${track.arranger})`);
  lines.push(`  Voicings: ${pitchedParts.map((p) => p.label).join(', ')}`);
  lines.push(`  Tempo: ${track.defaultBpm} BPM | Time: ${track.timeSig || '4/4'} | Key: ${track.keyLabel}`);
  lines.push(`  Tuning: ${tuningLabel}`);
  lines.push('==============================================================================');
  lines.push('');

  const MEASURES_PER_ROW = 2;
  const SLOTS_PER_MEASURE = 32;

  let i = 0;
  while (i < measures.length) {
    const startM = measures[i];
    if (startM.rehearsal) {
      lines.push(`==================== [${startM.rehearsal}] (m. ${startM.number}) ====================`);
    }

    const row = [startM];
    let j = i + 1;
    while (j < measures.length && row.length < MEASURES_PER_ROW && !measures[j].rehearsal) {
      row.push(measures[j]);
      j++;
    }
    i = j;

    const headerChunks = row.map((m) => {
      const chordStr = (m.chords || []).map((c) => helpers.transposeChordSymbolString(c.symbol)).join('/');
      const lbl = `m.${m.number}${chordStr ? ' ' + chordStr : ''}`;
      return lbl.padEnd(SLOTS_PER_MEASURE + 1, ' ');
    });
    lines.push('   ' + headerChunks.join(''));

    let anyActive = false;
    for (const part of pitchedParts) {
      const hasNotes = row.some((m) => {
        const mapped = tabByPart[part.key].get(m.number);
        if (!mapped) return false;
        const evs = [...(mapped.v1 || []), ...(mapped.v2 || [])];
        return evs.some((ev) => ev.tab && ev.tab.length > 0);
      });
      if (!hasNotes) continue;
      anyActive = true;

      lines.push(`  -- ${part.name} --`);
      const strRows = tuning.map((st) => `${st.label.padEnd(2, ' ')}|`);

      for (const m of row) {
        const mapped = tabByPart[part.key].get(m.number);
        const grid = Array.from({ length: numStrings }, () => Array(SLOTS_PER_MEASURE).fill('-'));

        if (mapped) {
          for (const voiceEvs of [mapped.v1, mapped.v2].filter(Boolean)) {
            let beat = 0;
            for (const ev of voiceEvs) {
              const slot = Math.min(SLOTS_PER_MEASURE - 2, Math.round(beat * 8));
              for (const t of ev.tab || []) {
                const sIdx = t.string - 1;
                if (sIdx < 0 || sIdx >= numStrings) continue;
                const txt = String(t.fret);
                if (txt.length === 1) {
                  grid[sIdx][slot] = txt;
                } else {
                  grid[sIdx][slot] = txt[0];
                  if (slot + 1 < SLOTS_PER_MEASURE) grid[sIdx][slot + 1] = txt[1];
                }
              }
              beat += Number(ev.d) || 0;
            }
          }
        }

        for (let s = 0; s < numStrings; s++) {
          strRows[s] += grid[s].join('') + '|';
        }
      }

      for (const r of strRows) lines.push(r);
    }

    if (!anyActive) lines.push('  (all pitched voicings rest)');
    lines.push('');
  }

  return lines.join('\n');
}

function discoverTracks(filterSlug) {
  const dirs = fs
    .readdirSync(DATA_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(DATA_DIR, d.name, 'track.json')))
    .map((d) => d.name);

  // Preferred display order: river-of-darkness first, damocles second, then alphabetical
  const preferred = ['river-of-darkness', 'damocles'];
  dirs.sort((a, b) => {
    const ia = preferred.indexOf(a);
    const ib = preferred.indexOf(b);
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    return a.localeCompare(b);
  });

  if (filterSlug) {
    if (!dirs.includes(filterSlug)) {
      throw new Error(`Unknown track "${filterSlug}". Available: ${dirs.join(', ')}`);
    }
    return [filterSlug];
  }
  return dirs;
}

function writeIfChanged(filePath, content) {
  const nextBuf = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
  if (fs.existsSync(filePath)) {
    const prevBuf = fs.readFileSync(filePath);
    if (prevBuf.length === nextBuf.length && prevBuf.equals(nextBuf)) {
      return false;
    }
  }
  fs.writeFileSync(filePath, nextBuf);
  return true;
}

function loadLyricGlosses(trackDir, track, measures) {
  const glossPath = path.join(trackDir, 'lyrics-gloss.json');
  if (!fs.existsSync(glossPath)) return null;
  const raw = JSON.parse(fs.readFileSync(glossPath, 'utf8'));
  const phrasesIn = Array.isArray(raw?.phrases) ? raw.phrases : [];
  if (!phrasesIn.length) return null;

  const expected = [];
  for (const m of measures) {
    for (const part of track.parts) {
      const partData = m.parts?.[part.key];
      if (!partData || partData === 'rest') continue;
      const evLists = Array.isArray(partData)
        ? [partData]
        : [partData.v1, partData.v2, partData.rh, partData.lh].filter(Array.isArray);
      for (const evs of evLists) {
        for (const ev of evs) {
          if (ev.lyric) {
            const romanVal = ev.lyricRoman || ev.lyricPinyin;
            expected.push({
              measure: m.number,
              zh: String(ev.lyric).trim(),
              py: romanVal ? String(romanVal).trim() : '',
            });
          }
        }
      }
    }
  }

  const phrases = [];
  const syllables = [];
  let idx = 0;

  for (let g = 0; g < phrasesIn.length; g++) {
    const p = phrasesIn[g];
    const nativeText = String(p.native ?? p.zh ?? '');
    const tokens = Array.isArray(p.tokens)
      ? p.tokens.map((t) => String(t).trim()).filter(Boolean)
      : [...nativeText];
    const pys = String(p.roman ?? p.py ?? '').trim().split(/\s+/).filter(Boolean);
    if (tokens.length !== pys.length) {
      throw new Error(
        `lyrics-gloss.json phrase #${g} ("${nativeText}") has ${tokens.length} tokens vs ${pys.length} romanized syllables`
      );
    }
    phrases.push({
      zh: nativeText,
      py: pys.join(' '),
      en: String(p.en || '').trim(),
    });
    for (let i = 0; i < tokens.length; i++) {
      if (idx >= expected.length) {
        throw new Error(`lyrics-gloss.json has more syllables than measures.json (at phrase "${nativeText}")`);
      }
      const exp = expected[idx];
      if (exp.zh !== tokens[i]) {
        throw new Error(
          `lyrics-gloss.json mismatch at syllable #${idx} (m.${exp.measure}): expected "${exp.zh}", got "${tokens[i]}" in "${nativeText}"`
        );
      }
      if (exp.py && exp.py !== pys[i]) {
        throw new Error(
          `lyrics-gloss.json romanization mismatch at syllable #${idx} (m.${exp.measure}, "${exp.zh}"): expected "${exp.py}", got "${pys[i]}"`
        );
      }
      syllables.push({ zh: tokens[i], py: pys[i], g });
      idx++;
    }
  }

  if (idx !== expected.length) {
    throw new Error(`lyrics-gloss.json covered ${idx} syllables, expected ${expected.length}`);
  }

  return { phrases, syllables };
}

function buildTrack(slug) {
  const trackDir = path.join(DATA_DIR, slug);
  const track = JSON.parse(fs.readFileSync(path.join(trackDir, 'track.json'), 'utf8'));
  const trackOutDir = path.join(OUT_DIR, slug);
  fs.mkdirSync(trackOutDir, { recursive: true });

  const helpers = makeTrackHelpers(track);
  const { measures, warnings } = loadTrackMeasures(trackDir, track);

  console.log(`\n=== [${slug}] ${track.title} (${track.artist}) ===`);
  console.log(`Loaded ${measures.length} measures from data/${slug}/`);
  if (warnings.length > 0) {
    console.warn(`Validation warnings (${warnings.length}):`);
    for (const w of warnings.slice(0, 20)) console.warn('  -', w);
    if (warnings.length > 20) console.warn(`  ...and ${warnings.length - 20} more`);
  } else {
    console.log('All measures passed beat-count and sequence validation!');
  }

  const xml = buildMusicXML(track, measures, helpers);
  const xmlPath = path.join(trackOutDir, `${slug}.musicxml`);
  writeIfChanged(xmlPath, xml);
  console.log(`Wrote ${path.relative(ROOT_DIR, xmlPath)} (${(xml.length / 1024).toFixed(1)} KB)`);

  const tabByPart = assignAllTabData(track, measures, helpers);
  const tabXml = buildGuitarTabMusicXML(track, measures, tabByPart, helpers);
  const tabXmlPath = path.join(trackOutDir, `${slug}-tab.musicxml`);
  writeIfChanged(tabXmlPath, tabXml);
  console.log(`Wrote ${path.relative(ROOT_DIR, tabXmlPath)} (${(tabXml.length / 1024).toFixed(1)} KB)`);

  const tabTxt = buildGuitarTabText(track, measures, tabByPart, helpers);
  const tabTxtPath = path.join(trackOutDir, `${slug}-tab.txt`);
  writeIfChanged(tabTxtPath, tabTxt);
  console.log(`Wrote ${path.relative(ROOT_DIR, tabTxtPath)} (${(tabTxt.length / 1024).toFixed(1)} KB)`);

  const tabTunings = [
    {
      id: 'default',
      shortLabel: track.tabTuningShortLabel || `${track.tabTuning.length}-Str Original`,
      label: track.tabTuningLabel,
      strings: track.tabTuning.length,
      tabXml: `/output/${slug}/${slug}-tab.musicxml`,
      tabTxt: `/output/${slug}/${slug}-tab.txt`,
    },
  ];

  for (const alt of track.altTabTunings || []) {
    const altTabByPart = assignAllTabData(track, measures, helpers, alt);
    const altTabXml = buildGuitarTabMusicXML(track, measures, altTabByPart, helpers, alt);
    const altTabXmlPath = path.join(trackOutDir, `${slug}-tab-${alt.id}.musicxml`);
    writeIfChanged(altTabXmlPath, altTabXml);
    console.log(`Wrote ${path.relative(ROOT_DIR, altTabXmlPath)} (${(altTabXml.length / 1024).toFixed(1)} KB)`);

    const altTabTxt = buildGuitarTabText(track, measures, altTabByPart, helpers, alt);
    const altTabTxtPath = path.join(trackOutDir, `${slug}-tab-${alt.id}.txt`);
    writeIfChanged(altTabTxtPath, altTabTxt);
    console.log(`Wrote ${path.relative(ROOT_DIR, altTabTxtPath)} (${(altTabTxt.length / 1024).toFixed(1)} KB)`);

    tabTunings.push({
      id: alt.id,
      shortLabel: alt.shortLabel || alt.id,
      label: alt.label,
      strings: alt.tuning.length,
      tabXml: `/output/${slug}/${slug}-tab-${alt.id}.musicxml`,
      tabTxt: `/output/${slug}/${slug}-tab-${alt.id}.txt`,
    });
  }

  const timeline = buildTimeline(track, measures, helpers);
  const lyricGlosses = loadLyricGlosses(trackDir, track, measures);
  if (lyricGlosses) {
    timeline.lyricGlosses = lyricGlosses;
    console.log(
      `Validated lyrics-gloss.json (${lyricGlosses.phrases.length} phrases, ${lyricGlosses.syllables.length} syllables)`
    );
  }
  const timelinePath = path.join(trackOutDir, 'timeline.json');
  writeIfChanged(timelinePath, JSON.stringify(timeline));
  const durationSec = (timeline.totalBeats / track.defaultBpm) * 60;
  console.log(
    `Wrote ${path.relative(ROOT_DIR, timelinePath)} (${timeline.measureTimeline.length} playback measures, ${durationSec.toFixed(1)}s at ${track.defaultBpm} BPM)`
  );

  const midiBuf = buildMidi(track, timeline);
  const midiPath = path.join(trackOutDir, `${slug}.mid`);
  writeIfChanged(midiPath, midiBuf);
  console.log(`Wrote ${path.relative(ROOT_DIR, midiPath)} (${(midiBuf.length / 1024).toFixed(1)} KB)`);

  const audioExt = fs.existsSync(path.join(trackOutDir, `${slug}.m4a`))
    ? 'm4a'
    : fs.existsSync(path.join(trackOutDir, `${slug}.wav`))
      ? 'wav'
      : 'm4a';

  return {
    slug: track.slug,
    title: track.title,
    titleCn: track.titleCn || '',
    subtitle: track.subtitle,
    artist: track.artist,
    creditLine: track.creditLine,
    description: track.description,
    cover: track.cover,
    coverAlt: track.coverAlt,
    defaultBpm: track.defaultBpm,
    bpmRange: track.bpmRange || [70, 180],
    defaultNoteNames: Boolean(track.defaultNoteNames),
    hasPinyinLyrics: Boolean(timeline.hasPinyinLyrics),
    lyricLabels: track.lyricLabels || null,
    timeSig: track.timeSig || '4/4',
    keyLabel: track.keyLabel,
    tabTuningLabel: track.tabTuningLabel,
    tabTunings,
    totalMeasures: timeline.totalMeasures,
    playbackMeasures: timeline.playbackMeasures,
    totalBeats: timeline.totalBeats,
    durationSec: Math.round(durationSec),
    partCount: track.parts.length,
    parts: timeline.parts,
    files: {
      musicxml: `/output/${slug}/${slug}.musicxml`,
      tabXml: `/output/${slug}/${slug}-tab.musicxml`,
      tabTxt: `/output/${slug}/${slug}-tab.txt`,
      midi: `/output/${slug}/${slug}.mid`,
      audio: `/output/${slug}/${slug}.${audioExt}`,
      audioExt,
      wav: `/output/${slug}/${slug}.${audioExt}`,
      timeline: `/output/${slug}/timeline.json`,
      stemsDir: `/output/${slug}/stems`,
    },
  };
}

// --- Main ---
const trackArgIdx = process.argv.indexOf('--track');
const filterSlug = trackArgIdx >= 0 ? process.argv[trackArgIdx + 1] : null;
const slugs = discoverTracks(filterSlug);

const catalogEntries = [];
for (const slug of slugs) {
  catalogEntries.push(buildTrack(slug));
}

// Write/update output/catalog.json with all tracks
if (!filterSlug) {
  const catalogPath = path.join(OUT_DIR, 'catalog.json');
  writeIfChanged(catalogPath, JSON.stringify({ tracks: catalogEntries }, null, 2));
  console.log(`\nWrote ${path.relative(ROOT_DIR, catalogPath)} (${catalogEntries.length} tracks)`);
}
