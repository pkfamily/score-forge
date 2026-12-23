import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const OUT_DIR = path.join(ROOT_DIR, 'output');

fs.mkdirSync(OUT_DIR, { recursive: true });

const DIVISIONS = 24; // 24 ticks per quarter note (cleanly handles 16ths=6, 8ths=12, triplets=8)
const PPQ = 480; // MIDI ticks per quarter note
// Source data/page*.json is transcribed in D minor (1 flat); transpose +1 semitone to Eb minor (6 flats)
// to match The Midnight's original studio recording and Standard Guitar Tuning (E A D G B E).
const KEY_TRANSPOSE_SEMITONES = 1;
const KEY_FIFTHS = -6; // Eb minor / Gb major (6 flats)

const PARTS = [
  {
    id: 'P1',
    key: 'voice',
    name: 'Voice',
    abbr: 'V.',
    clef: { sign: 'G', line: 2 },
    fifths: KEY_FIFTHS,
    octaveShiftSound: 0,
    midiChannel: 1,
    midiProgram: 54, // 1-based GM: Voice Oohs / Synth Voice
  },
  {
    id: 'P2',
    key: 'flute',
    name: 'Flute',
    abbr: 'Fl.',
    clef: { sign: 'G', line: 2 },
    fifths: KEY_FIFTHS,
    octaveShiftSound: 0,
    midiChannel: 2,
    midiProgram: 66, // 1-based GM: Alto Sax
  },
  {
    id: 'P3',
    key: 'guitar',
    name: 'Electric Guitar',
    abbr: 'G.',
    clef: { sign: 'G', line: 2, octaveChange: -1 },
    fifths: KEY_FIFTHS,
    octaveShiftSound: -1,
    midiChannel: 3,
    midiProgram: 28, // 1-based GM: Electric Guitar (clean)
  },
  {
    id: 'P4',
    key: 'bass',
    name: 'Electric Bass',
    abbr: 'B.',
    clef: { sign: 'F', line: 4, octaveChange: -1 },
    fifths: KEY_FIFTHS,
    octaveShiftSound: -1,
    midiChannel: 4,
    midiProgram: 35, // 1-based GM: Electric Bass (pick)
  },
  {
    id: 'P5',
    key: 'drums',
    name: 'Drumset',
    abbr: 'Dr.',
    clef: { sign: 'percussion', line: 2 },
    fifths: 0,
    octaveShiftSound: 0,
    midiChannel: 10,
    midiProgram: 1,
    isPercussion: true,
  },
];

const DRUM_MAP = {
  kick: { id: 'P5-I36', name: 'Bass Drum 1', midi: 36, step: 'F', octave: 4, notehead: 'normal' },
  snare: { id: 'P5-I38', name: 'Acoustic Snare', midi: 38, step: 'C', octave: 5, notehead: 'normal' },
  sidestick: { id: 'P5-I37', name: 'Side Stick', midi: 37, step: 'C', octave: 5, notehead: 'x' },
  rim: { id: 'P5-I37', name: 'Side Stick', midi: 37, step: 'C', octave: 5, notehead: 'x' },
  hihat: { id: 'P5-I42', name: 'Closed Hi-Hat', midi: 42, step: 'G', octave: 5, notehead: 'x' },
  'hihat-open': { id: 'P5-I46', name: 'Open Hi-Hat', midi: 46, step: 'G', octave: 5, notehead: 'circle-x' },
  'hihat-pedal': { id: 'P5-I44', name: 'Pedal Hi-Hat', midi: 44, step: 'D', octave: 4, notehead: 'x' },
  crash: { id: 'P5-I49', name: 'Crash Cymbal 1', midi: 49, step: 'A', octave: 5, notehead: 'x' },
  ride: { id: 'P5-I51', name: 'Ride Cymbal 1', midi: 51, step: 'F', octave: 5, notehead: 'x' },
  'tom-high': { id: 'P5-I50', name: 'High Tom', midi: 50, step: 'E', octave: 5, notehead: 'normal' },
  'tom-mid': { id: 'P5-I47', name: 'Low-Mid Tom', midi: 47, step: 'D', octave: 5, notehead: 'normal' },
  'tom-low': { id: 'P5-I43', name: 'High Floor Tom', midi: 43, step: 'A', octave: 4, notehead: 'normal' },
};

const NOTE_SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// Diatonic spelling table for Eb minor / Gb major (6 flats: Bb, Eb, Ab, Db, Gb, Cb)
// Maps pitch class (0..11) to { step, alter, octaveDelta }
const EB_MINOR_SPELLING = [
  { step: 'C', alter: 0, octaveDelta: 0 },   // 0: C
  { step: 'D', alter: -1, octaveDelta: 0 },  // 1: Db
  { step: 'D', alter: 0, octaveDelta: 0 },   // 2: D
  { step: 'E', alter: -1, octaveDelta: 0 },  // 3: Eb
  { step: 'E', alter: 0, octaveDelta: 0 },   // 4: E
  { step: 'F', alter: 0, octaveDelta: 0 },   // 5: F
  { step: 'G', alter: -1, octaveDelta: 0 },  // 6: Gb
  { step: 'G', alter: 0, octaveDelta: 0 },   // 7: G
  { step: 'A', alter: -1, octaveDelta: 0 },  // 8: Ab
  { step: 'A', alter: 0, octaveDelta: 0 },   // 9: A
  { step: 'B', alter: -1, octaveDelta: 0 },  // 10: Bb
  { step: 'C', alter: -1, octaveDelta: 1 },  // 11: Cb (diatonic b6 in Eb minor)
];

// Guitar-friendly chord root names for Eb minor (uses B instead of Cb for readability)
const CHORD_ROOT_SPELLING = [
  { step: 'C', alter: 0 },   // 0: C
  { step: 'D', alter: -1 },  // 1: Db
  { step: 'D', alter: 0 },   // 2: D
  { step: 'E', alter: -1 },  // 3: Eb
  { step: 'E', alter: 0 },   // 4: E
  { step: 'F', alter: 0 },   // 5: F
  { step: 'G', alter: -1 },  // 6: Gb
  { step: 'G', alter: 0 },   // 7: G
  { step: 'A', alter: -1 },  // 8: Ab
  { step: 'A', alter: 0 },   // 9: A
  { step: 'B', alter: -1 },  // 10: Bb
  { step: 'B', alter: 0 },   // 11: B
];

function transposePitch(p, semitones = KEY_TRANSPOSE_SEMITONES) {
  if (!p || semitones === 0) return p;
  const midi = p.midi + semitones;
  const pc = ((midi % 12) + 12) % 12;
  const sp = EB_MINOR_SPELLING[pc];
  const octave = Math.floor(midi / 12) - 1 + sp.octaveDelta;
  return { step: sp.step, alter: sp.alter, octave, midi };
}

function transposeChordRoot(step, alter, semitones = KEY_TRANSPOSE_SEMITONES) {
  if (semitones === 0) return { step, alter };
  const pc = ((NOTE_SEMITONES[step] + alter + semitones) % 12 + 12) % 12;
  return CHORD_ROOT_SPELLING[pc];
}

function formatChordRoot(step, alter) {
  return step + (alter === 1 ? '#' : alter === -1 ? 'b' : '');
}

function transposeChordSymbolString(sym, semitones = KEY_TRANSPOSE_SEMITONES) {
  if (semitones === 0) return sym;
  const m = String(sym).trim().match(/^([A-G])([#b]?)(.*)$/);
  if (!m) return sym;
  const r = transposeChordRoot(m[1], m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0, semitones);
  let rest = m[3] || '';
  const slashIdx = rest.indexOf('/');
  if (slashIdx >= 0) {
    const bassStr = rest.slice(slashIdx + 1);
    const bm = bassStr.match(/^([A-G])([#b]?)$/);
    if (bm) {
      const b = transposeChordRoot(bm[1], bm[2] === '#' ? 1 : bm[2] === 'b' ? -1 : 0, semitones);
      rest = rest.slice(0, slashIdx) + '/' + formatChordRoot(b.step, b.alter);
    }
  }
  return formatChordRoot(r.step, r.alter) + rest;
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
  // Fallback: pick closest standard type
  if (ticks >= 84) return { ticks, type: 'whole', dots: 0 };
  if (ticks >= 60) return { ticks, type: 'half', dots: 1 };
  if (ticks >= 42) return { ticks, type: 'half', dots: 0 };
  if (ticks >= 30) return { ticks, type: 'quarter', dots: 1 };
  if (ticks >= 21) return { ticks, type: 'quarter', dots: 0 };
  if (ticks >= 15) return { ticks, type: 'eighth', dots: 1 };
  if (ticks >= 10) return { ticks, type: 'eighth', dots: 0 };
  return { ticks: Math.max(1, ticks), type: '16th', dots: 0 };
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
  else if (rest === 'm7') kind = 'minor-seventh';
  else if (rest === 'maj7') kind = 'major-seventh';
  else if (rest === '7') kind = 'dominant';
  else if (rest === 'sus2') kind = 'suspended-second';
  else if (rest === 'sus4') kind = 'suspended-fourth';
  else if (rest === 'dim') kind = 'diminished';
  else if (rest === 'aug') kind = 'augmented';
  else if (rest === '5') kind = 'power';
  return { rootStep, rootAlter, kind, text, bassStep, bassAlter };
}

function loadAllMeasures() {
  const files = fs
    .readdirSync(DATA_DIR)
    .filter((f) => /^page\d+\.json$/i.test(f))
    .sort((a, b) => parseInt(a.match(/\d+/)[0], 10) - parseInt(b.match(/\d+/)[0], 10));

  if (files.length === 0) {
    throw new Error('No data/page*.json files found!');
  }

  const byNum = new Map();
  for (const file of files) {
    const raw = JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8'));
    for (const m of raw.measures || []) {
      if (byNum.has(m.number)) {
        console.warn(`Warning: duplicate measure ${m.number} in ${file}, keeping first`);
        continue;
      }
      byNum.set(m.number, m);
    }
  }

  const measures = [...byNum.values()].sort((a, b) => a.number - b.number);
  // Validate sequence and beat sums
  const warnings = [];
  for (let i = 0; i < measures.length; i++) {
    const m = measures[i];
    if (m.number !== i + 1) {
      warnings.push(`Measure sequence gap: expected ${i + 1}, got ${m.number}`);
    }
    const targetBeats = m.timeSig ? (m.timeSig.beats * 4) / m.timeSig.beatType : 4;
    for (const part of PARTS) {
      const pdata = m.parts?.[part.key];
      if (!pdata || pdata === 'rest') continue;
      const voices = Array.isArray(pdata) ? [pdata] : [pdata.v1, pdata.v2].filter(Boolean);
      voices.forEach((v, vi) => {
        const sum = v.reduce((acc, ev) => acc + (Number(ev.d) || 0), 0);
        if (Math.abs(sum - targetBeats) > 0.05) {
          warnings.push(`m.${m.number} ${part.key} v${vi + 1}: sum=${sum.toFixed(3)} (expected ${targetBeats})`);
        }
      });
    }
  }
  return { measures, warnings };
}

function renderVoiceEvents(events, part, voiceNum, measureChords, isFirstVoice, octState) {
  const lines = [];
  let currentBeat = 1;
  const chordMap = new Map();
  if (isFirstVoice && measureChords && (part.key === 'guitar' || part.key === 'bass')) {
    for (const c of measureChords) {
      chordMap.set(Number(c.beat), c.symbol);
    }
  }

  const stemDir = voiceNum === 1 ? 'up' : voiceNum === 2 ? 'down' : null;
  let lyricState = 'none'; // track syllabic continuity across notes if needed

  for (const ev of events) {
    // Emit chord symbol if matching current beat (within small epsilon)
    for (const [cBeat, cSym] of [...chordMap.entries()]) {
      if (Math.abs(cBeat - currentBeat) < 0.06) {
        const parsed = parseChordSymbol(cSym);
        if (parsed) {
          lines.push(`      <harmony>`);
          lines.push(`        <root>`);
          lines.push(`          <root-step>${parsed.rootStep}</root-step>`);
          if (parsed.rootAlter !== 0) lines.push(`          <root-alter>${parsed.rootAlter}</root-alter>`);
          lines.push(`        </root>`);
          lines.push(`        <kind text="${escapeXml(parsed.text)}">${parsed.kind}</kind>`);
          if (parsed.bassStep) {
            lines.push(`        <bass><bass-step>${parsed.bassStep}</bass-step>${parsed.bassAlter ? `<bass-alter>${parsed.bassAlter}</bass-alter>` : ''}</bass>`);
          }
          lines.push(`      </harmony>`);
        }
        chordMap.delete(cBeat);
      }
    }

    // Dynamics
    if (ev.dyn) {
      lines.push(`      <direction placement="below"><direction-type><dynamics><${ev.dyn}/></dynamics></direction-type></direction>`);
    }

    // 8va start (MusicXML octave-shift type="down" displays 8va above staff and expects sounding pitch)
    if (ev.oct === '8va-start' && !octState.active) {
      octState.active = true;
      lines.push(`      <direction placement="above"><direction-type><octave-shift type="down" size="8" number="1"/></direction-type></direction>`);
    }

    // Bass T/P technique text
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
        lines.push(`      </note>`);
      } else {
        hits.forEach((hitName, idx) => {
          const dm = DRUM_MAP[hitName] || DRUM_MAP.snare;
          lines.push(`      <note>`);
          if (idx > 0) lines.push(`        <chord/>`);
          lines.push(`        <unpitched><display-step>${dm.step}</display-step><display-octave>${dm.octave}</display-octave></unpitched>`);
          lines.push(`        <duration>${ticks}</duration>`);
          lines.push(`        <instrument id="${dm.id}"/>`);
          lines.push(`        <voice>${voiceNum}</voice>`);
          lines.push(`        <type>${type}</type>`);
          for (let d = 0; d < dots; d++) lines.push(`        <dot/>`);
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
        lines.push(`      </note>`);
      } else {
        pitches.forEach((pStr, idx) => {
          const p = parsePitch(pStr);
          // In MusicXML, <clef-octave-change> and <octave-shift> expect sounding pitch in <pitch>.
          const xmlOctave = p.octave + (part.clef.octaveChange || 0) + (octState.active ? 1 : 0);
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
          // Notations (ties, slurs, articulations)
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
          // Lyrics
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

function buildMusicXML(measures) {
  const out = [];
  out.push(`<?xml version="1.0" encoding="UTF-8"?>`);
  out.push(`<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">`);
  out.push(`<score-partwise version="4.0">`);
  out.push(`  <work><work-title>River of Darkness</work-title></work>`);
  out.push(`  <movement-title>Rock Band Cover</movement-title>`);
  out.push(`  <identification>`);
  out.push(`    <creator type="composer">The Midnight</creator>`);
  out.push(`    <creator type="arranger">Felix Parker</creator>`);
  out.push(`    <rights>CC BY-NC 4.0</rights>`);
  out.push(`    <encoding><software>Score Forge</software></encoding>`);
  out.push(`  </identification>`);
  out.push(`  <part-list>`);

  for (const part of PARTS) {
    out.push(`    <score-part id="${part.id}">`);
    out.push(`      <part-name>${escapeXml(part.name)}</part-name>`);
    out.push(`      <part-abbreviation>${escapeXml(part.abbr)}</part-abbreviation>`);
    if (part.isPercussion) {
      const seen = new Set();
      for (const dm of Object.values(DRUM_MAP)) {
        if (seen.has(dm.id)) continue;
        seen.add(dm.id);
        out.push(`      <score-instrument id="${dm.id}"><instrument-name>${escapeXml(dm.name)}</instrument-name></score-instrument>`);
      }
      const seenM = new Set();
      for (const dm of Object.values(DRUM_MAP)) {
        if (seenM.has(dm.id)) continue;
        seenM.add(dm.id);
        out.push(`      <midi-instrument id="${dm.id}"><midi-channel>10</midi-channel><midi-unpitched>${dm.midi}</midi-unpitched></midi-instrument>`);
      }
    } else {
      out.push(`      <score-instrument id="${part.id}-I1"><instrument-name>${escapeXml(part.name)}</instrument-name></score-instrument>`);
      out.push(`      <midi-instrument id="${part.id}-I1"><midi-channel>${part.midiChannel}</midi-channel><midi-program>${part.midiProgram}</midi-program></midi-instrument>`);
    }
    out.push(`    </score-part>`);
  }
  out.push(`  </part-list>`);

  for (let pIdx = 0; pIdx < PARTS.length; pIdx++) {
    const part = PARTS[pIdx];
    const octState = { active: false };
    out.push(`  <part id="${part.id}">`);

    for (let mIdx = 0; mIdx < measures.length; mIdx++) {
      const m = measures[mIdx];
      out.push(`    <measure number="${m.number}">`);

      // Left barline (repeat start / volta start)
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

      // Attributes on measure 1 (or if time signature changes)
      if (mIdx === 0 || m.timeSig) {
        const beats = m.timeSig?.beats || 4;
        const beatType = m.timeSig?.beatType || 4;
        out.push(`      <attributes>`);
        if (mIdx === 0) out.push(`        <divisions>${DIVISIONS}</divisions>`);
        if (mIdx === 0 && !part.isPercussion) {
          out.push(`        <key><fifths>${part.fifths}</fifths></key>`);
        }
        out.push(`        <time><beats>${beats}</beats><beat-type>${beatType}</beat-type></time>`);
        if (mIdx === 0) {
          out.push(`        <clef>`);
          out.push(`          <sign>${part.clef.sign}</sign>`);
          out.push(`          <line>${part.clef.line}</line>`);
          if (part.clef.octaveChange) {
            out.push(`          <clef-octave-change>${part.clef.octaveChange}</clef-octave-change>`);
          }
          out.push(`        </clef>`);
        }
        out.push(`      </attributes>`);
      }

      // Directions on top part (tempo, rehearsal, segno, coda)
      if (pIdx === 0) {
        if (mIdx === 0 || m.tempo) {
          const bpm = m.tempo || 135;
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

      // Notes
      const pdata = m.parts?.[part.key];
      const measureBeats = m.timeSig ? (m.timeSig.beats * 4) / m.timeSig.beatType : 4;
      const measureTicks = Math.round(measureBeats * DIVISIONS);

      if (!pdata || pdata === 'rest') {
        out.push(`      <note><rest measure="yes"/><duration>${measureTicks}</duration><voice>1</voice></note>`);
      } else if (Array.isArray(pdata)) {
        out.push(...renderVoiceEvents(pdata, part, 1, m.chords, true, octState));
      } else {
        if (pdata.v1) {
          out.push(...renderVoiceEvents(pdata.v1, part, 1, m.chords, true, octState));
        }
        if (pdata.v2) {
          out.push(`      <backup><duration>${measureTicks}</duration></backup>`);
          out.push(...renderVoiceEvents(pdata.v2, part, 2, null, false, octState));
        }
      }

      if (pIdx === 0 && m.navigation?.includes('ds-al-coda')) {
        out.push(`      <direction placement="above"><direction-type><words font-weight="bold">D.S. al Coda</words></direction-type><sound dalsegno="segno"/></direction>`);
      }

      // Right barline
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

// --- Playback sequence expansion (handles repeats, 1st/2nd voltas, D.S. al Coda) ---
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

  while (i < measures.length && safety++ < 600) {
    const m = measures[i];
    if (m.barline?.left === 'repeat') {
      repeatStart = i;
    }

    // Skip 1st ending on 2nd pass
    if (repeatPass === 2 && m.ending && String(m.ending.number).includes('1') && !String(m.ending.number).includes('2')) {
      i++;
      continue;
    }

    order.push(i);

    // Jump to Coda on second time through after D.S.
    if (takenDS && m.navigation?.includes('to-coda') && codaIdx >= 0) {
      i = codaIdx;
      continue;
    }

    // Backward repeat
    if (m.barline?.right === 'repeat' && !repeatDone.has(`${i}-${takenDS}`)) {
      repeatDone.add(`${i}-${takenDS}`);
      repeatPass = 2;
      i = repeatStart;
      continue;
    }

    // Reset repeatPass after passing 2nd ending
    if (repeatPass === 2 && m.ending && String(m.ending.number).includes('2') && (m.ending.type === 'stop' || m.ending.type === 'discontinue' || m.ending.type === 'start-stop')) {
      repeatPass = 1;
    }

    // D.S. al Coda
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

// --- Build playback timeline JSON (for Web Audio player AND MIDI export) ---
function buildTimeline(measures) {
  const order = expandPlaybackOrder(measures);
  const trackNotes = {
    voice: [],
    flute: [],
    guitar: [],
    bass: [],
    drums: [],
  };
  const measureTimeline = [];
  const tempoEvents = [];

  let cursorBeat = 0;
  let currentTempo = 135;

  // Track 8va state per part across measures
  const oct8va = { voice: false, flute: false, guitar: false, bass: false };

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
      chords: (m.chords || []).map((c) => ({ ...c, symbol: transposeChordSymbolString(c.symbol) })),
    });

    for (const part of PARTS) {
      const pdata = m.parts?.[part.key];
      if (!pdata || pdata === 'rest') continue;

      const voices = Array.isArray(pdata) ? [pdata] : [pdata.v1, pdata.v2].filter(Boolean);
      for (const voice of voices) {
        let localBeat = cursorBeat;
        for (const ev of voice) {
          const dur = Number(ev.d) || 0;
          if (ev.oct === '8va-start') oct8va[part.key] = true;

          if (part.isPercussion) {
            if (ev.hits && ev.hits.length > 0) {
              for (const hitName of ev.hits) {
                const dm = DRUM_MAP[hitName] || DRUM_MAP.snare;
                trackNotes.drums.push({
                  midi: dm.midi,
                  drum: hitName,
                  startBeat: localBeat,
                  durationBeats: Math.min(dur, 0.5),
                  velocity: hitName === 'hihat' ? 78 : hitName === 'crash' ? 105 : 96,
                  measureNumber: m.number,
                });
              }
            }
          } else {
            const pitches = ev.p == null ? [] : Array.isArray(ev.p) ? ev.p : [ev.p];
            const octOffset = (part.octaveShiftSound + (oct8va[part.key] ? 1 : 0)) * 12;
            const velocity =
              ev.dyn === 'ff' ? 112 : ev.dyn === 'f' ? 100 : ev.dyn === 'mf' ? 88 : ev.dyn === 'mp' ? 76 : ev.dyn === 'p' ? 66 : 86;

            for (const pStr of pitches) {
              const p = parsePitch(pStr);
              const midi = Math.max(0, Math.min(127, p.midi + octOffset));
              // Merge tied continuation onto previous matching note
              if (ev.tie === 'stop' || ev.tie === 'continue') {
                const prev = [...trackNotes[part.key]].reverse().find((n) => n.midi === midi && Math.abs(n.startBeat + n.durationBeats - localBeat) < 0.08);
                if (prev) {
                  prev.durationBeats += dur;
                  continue;
                }
              }
              trackNotes[part.key].push({
                midi,
                startBeat: localBeat,
                durationBeats: dur,
                velocity: ev.tech === 'P' ? Math.min(120, velocity + 16) : velocity,
                tech: ev.tech || null,
                lyric: ev.lyric || null,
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
    title: 'River of Darkness',
    subtitle: 'Rock Band Cover',
    composer: 'The Midnight',
    arranger: 'Felix Parker',
    defaultBpm: 135,
    totalBeats: cursorBeat,
    totalMeasures: measures.length,
    tempoEvents,
    measureTimeline,
    tracks: trackNotes,
  };
}

// --- Pure JS Standard MIDI File (Type 1) encoder ---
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
  // events: [{ tick, bytes }]
  events.sort((a, b) => a.tick - b.tick || (a.order || 0) - (b.order || 0));
  const data = [];
  let prevTick = 0;
  for (const ev of events) {
    const delta = Math.max(0, ev.tick - prevTick);
    prevTick = ev.tick;
    data.push(...writeVarLen(delta), ...ev.bytes);
  }
  // End of Track meta event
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

function buildMidi(timeline) {
  const chunks = [];

  // Track 0: Tempo, Time Sig, Key Sig, Markers
  const t0 = [];
  t0.push({ tick: 0, order: 0, bytes: metaText(0x03, 'River of Darkness - Rock Band Cover') });
  t0.push({ tick: 0, order: 1, bytes: [0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08] }); // 4/4
  t0.push({ tick: 0, order: 2, bytes: [0xff, 0x59, 0x02, KEY_FIFTHS & 0xff, 0x01] }); // 6 flats, minor (Eb minor)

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

  // Tracks 1..5: Parts
  for (const part of PARTS) {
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
  header.writeUInt16BE(1, 8); // Format 1
  header.writeUInt16BE(chunks.length, 10);
  header.writeUInt16BE(PPQ, 12);

  return Buffer.concat([header, ...chunks]);
}

// --- Guitar Tablature Engine ---
// E Standard Tuning: E4, B3, G3, D3, A2, E2 (strings 1..6, high e to low E).
// In Eb minor (matching The Midnight's original studio recording), E Standard produces
// the exact main theme fingerings (e 14-13, B 14, G 13-15).
const GUITAR_TAB_TUNING = [
  { string: 1, label: 'e', step: 'E', alter: 0, octave: 4, midi: 64 },
  { string: 2, label: 'B', step: 'B', alter: 0, octave: 3, midi: 59 },
  { string: 3, label: 'G', step: 'G', alter: 0, octave: 3, midi: 55 },
  { string: 4, label: 'D', step: 'D', alter: 0, octave: 3, midi: 50 },
  { string: 5, label: 'A', step: 'A', alter: 0, octave: 2, midi: 45 },
  { string: 6, label: 'E', step: 'E', alter: 0, octave: 2, midi: 40 },
];

const MAX_GUITAR_FRET = 24;
const TAB_PART_HOME_FRET = {
  voice: 11,
  flute: 14,
  guitar: 14,
  bass: 5,
};

function solveChordFingering(midiNotes, anchorFret, homeFret) {
  // Sort ascending so lower pitches map to thicker (higher-numbered) strings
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
    // Remaining notes need strings strictly less than this note's string
    const minStringNeeded = k - idx;
    for (let s = maxAllowedString; s >= minStringNeeded; s--) {
      const fret = midi - GUITAR_TAB_TUNING[s - 1].midi;
      if (fret < 0 || fret > MAX_GUITAR_FRET) continue;
      chosen.push({ string: s, fret, midi, origIdx });
      dfs(idx + 1, s - 1, chosen);
      chosen.pop();
    }
  }

  dfs(0, 6, []);
  if (!best) {
    // Fallback: independent per-note mapping
    return midiNotes.map((midi) => {
      let pick = { string: 1, fret: Math.max(0, Math.min(MAX_GUITAR_FRET, midi - GUITAR_TAB_TUNING[0].midi)) };
      for (const st of GUITAR_TAB_TUNING) {
        const f = midi - st.midi;
        if (f >= 0 && f <= MAX_GUITAR_FRET) {
          pick = { string: st.string, fret: f };
          break;
        }
      }
      return pick;
    });
  }

  // Restore original pitch order
  const result = new Array(k);
  for (const c of best) {
    result[c.origIdx] = { string: c.string, fret: c.fret };
  }
  return result;
}

function solveSingleNoteFingering(midi, prevFret, prevString, homeFret) {
  let best = null;
  let bestCost = Infinity;
  for (const st of GUITAR_TAB_TUNING) {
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
    return { string: 1, fret: Math.max(0, Math.min(MAX_GUITAR_FRET, midi - GUITAR_TAB_TUNING[0].midi)) };
  }
  return best;
}

function mapVoiceEventsToTab(events, state, homeFret) {
  const mapped = [];
  for (const ev of events) {
    const pitches = ev.p == null ? [] : Array.isArray(ev.p) ? ev.p : [ev.p];
    if (pitches.length === 0) {
      mapped.push({ ...ev, parsed: [], tab: [] });
      continue;
    }
    const parsed = pitches.map(parsePitch);
    const midis = parsed.map((p) => p.midi);
    let tabNotes;
    if (midis.length === 1) {
      const pick = solveSingleNoteFingering(midis[0], state.prevFret, state.prevString, homeFret);
      tabNotes = [pick];
      state.prevFret = pick.fret * 0.6 + homeFret * 0.4;
      state.prevString = pick.string;
    } else {
      tabNotes = solveChordFingering(midis, state.prevFret, homeFret);
      const avgF = tabNotes.reduce((a, t) => a + t.fret, 0) / tabNotes.length;
      state.prevFret = avgF * 0.65 + homeFret * 0.35;
      state.prevString = tabNotes[tabNotes.length - 1].string;
    }
    mapped.push({ ...ev, parsed, tab: tabNotes });
  }
  return mapped;
}

function assignAllTabData(measures) {
  const tabByPart = {};
  for (const part of PARTS) {
    if (part.isPercussion) continue;
    const homeFret = TAB_PART_HOME_FRET[part.key] ?? 12;
    const state = { prevFret: homeFret, prevString: part.key === 'bass' ? 5 : 1 };
    const byMeasure = new Map();

    for (const m of measures) {
      const pdata = m.parts?.[part.key];
      if (!pdata || pdata === 'rest') {
        byMeasure.set(m.number, null);
        continue;
      }
      if (Array.isArray(pdata)) {
        byMeasure.set(m.number, { v1: mapVoiceEventsToTab(pdata, state, homeFret), v2: null });
      } else {
        const v1 = pdata.v1 ? mapVoiceEventsToTab(pdata.v1, state, homeFret) : null;
        const v2 = pdata.v2 ? mapVoiceEventsToTab(pdata.v2, state, homeFret) : null;
        byMeasure.set(m.number, { v1, v2 });
      }
    }
    tabByPart[part.key] = byMeasure;
  }
  return tabByPart;
}

function renderTabVoiceEvents(mappedEvents, part, voiceNum, measureChords, isFirstVoice) {
  const lines = [];
  let currentBeat = 1;
  const chordMap = new Map();
  if (isFirstVoice && measureChords && (part.key === 'guitar' || part.key === 'bass')) {
    for (const c of measureChords) {
      chordMap.set(Number(c.beat), c.symbol);
    }
  }
  let lyricState = 'none';

  for (const ev of mappedEvents) {
    for (const [cBeat, cSym] of [...chordMap.entries()]) {
      if (Math.abs(cBeat - currentBeat) < 0.06) {
        const parsed = parseChordSymbol(cSym);
        if (parsed) {
          lines.push(`      <harmony>`);
          lines.push(`        <root>`);
          lines.push(`          <root-step>${parsed.rootStep}</root-step>`);
          if (parsed.rootAlter !== 0) lines.push(`          <root-alter>${parsed.rootAlter}</root-alter>`);
          lines.push(`        </root>`);
          lines.push(`        <kind text="${escapeXml(parsed.text)}">${parsed.kind}</kind>`);
          if (parsed.bassStep) {
            lines.push(`        <bass><bass-step>${parsed.bassStep}</bass-step>${parsed.bassAlter ? `<bass-alter>${parsed.bassAlter}</bass-alter>` : ''}</bass>`);
          }
          lines.push(`      </harmony>`);
        }
        chordMap.delete(cBeat);
      }
    }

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
        lines.push(`        <pitch>`);
        lines.push(`          <step>${p.step}</step>`);
        if (p.alter !== 0) lines.push(`          <alter>${p.alter}</alter>`);
        lines.push(`          <octave>${p.octave}</octave>`);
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
        lines.push(`      </note>`);
      });
    }

    currentBeat += Number(ev.d) || 0;
  }

  return lines;
}

function buildGuitarTabMusicXML(measures, tabByPart) {
  const out = [];
  out.push(`<?xml version="1.0" encoding="UTF-8"?>`);
  out.push(`<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">`);
  out.push(`<score-partwise version="4.0">`);
  out.push(`  <work><work-title>River of Darkness — Guitar Tab (All Voicings)</work-title></work>`);
  out.push(`  <movement-title>Rock Band Cover · Tuning: E A D G B E (Standard)</movement-title>`);
  out.push(`  <identification>`);
  out.push(`    <creator type="composer">The Midnight</creator>`);
  out.push(`    <creator type="arranger">Felix Parker (Tab by Score Forge)</creator>`);
  out.push(`    <rights>CC BY-NC 4.0</rights>`);
  out.push(`    <encoding><software>Score Forge</software></encoding>`);
  out.push(`  </identification>`);
  out.push(`  <part-list>`);

  for (const part of PARTS) {
    const partName = part.isPercussion ? part.name : `${part.name} (TAB)`;
    const partAbbr = part.isPercussion ? part.abbr : `${part.abbr} TAB`;
    out.push(`    <score-part id="${part.id}">`);
    out.push(`      <part-name>${escapeXml(partName)}</part-name>`);
    out.push(`      <part-abbreviation>${escapeXml(partAbbr)}</part-abbreviation>`);
    if (part.isPercussion) {
      const seen = new Set();
      for (const dm of Object.values(DRUM_MAP)) {
        if (seen.has(dm.id)) continue;
        seen.add(dm.id);
        out.push(`      <score-instrument id="${dm.id}"><instrument-name>${escapeXml(dm.name)}</instrument-name></score-instrument>`);
      }
      const seenM = new Set();
      for (const dm of Object.values(DRUM_MAP)) {
        if (seenM.has(dm.id)) continue;
        seenM.add(dm.id);
        out.push(`      <midi-instrument id="${dm.id}"><midi-channel>10</midi-channel><midi-unpitched>${dm.midi}</midi-unpitched></midi-instrument>`);
      }
    } else {
      out.push(`      <score-instrument id="${part.id}-I1"><instrument-name>${escapeXml(partName)}</instrument-name></score-instrument>`);
      out.push(`      <midi-instrument id="${part.id}-I1"><midi-channel>${part.midiChannel}</midi-channel><midi-program>${part.midiProgram}</midi-program></midi-instrument>`);
    }
    out.push(`    </score-part>`);
  }
  out.push(`  </part-list>`);

  for (let pIdx = 0; pIdx < PARTS.length; pIdx++) {
    const part = PARTS[pIdx];
    const octState = { active: false };
    out.push(`  <part id="${part.id}">`);

    for (let mIdx = 0; mIdx < measures.length; mIdx++) {
      const m = measures[mIdx];
      out.push(`    <measure number="${m.number}">`);

      // Left barline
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

      // Attributes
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
            out.push(`          <staff-lines>6</staff-lines>`);
            // MusicXML staff-tuning line="1" is bottom line (low E / string 6), line="6" is top line (high e / string 1)
            for (let line = 1; line <= 6; line++) {
              const st = GUITAR_TAB_TUNING[6 - line];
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

      // Directions on top part (tempo, rehearsal, segno, coda)
      if (pIdx === 0) {
        if (mIdx === 0 || m.tempo) {
          const bpm = m.tempo || 135;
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
          out.push(...renderVoiceEvents(pdata, part, 1, null, true, octState));
        } else {
          if (pdata.v1) out.push(...renderVoiceEvents(pdata.v1, part, 1, null, true, octState));
          if (pdata.v2) {
            out.push(`      <backup><duration>${measureTicks}</duration></backup>`);
            out.push(...renderVoiceEvents(pdata.v2, part, 2, null, false, octState));
          }
        }
      } else {
        const mapped = tabByPart[part.key].get(m.number);
        if (!mapped || (!mapped.v1 && !mapped.v2)) {
          const { ticks: restTicks, type: restType, dots: restDots } = durationToTypeAndDots(measureBeats);
          if (pIdx === 0) {
            // OSMD 1.8.9 skips rest tickables on TAB staves; if P1 (top staff) has 0 tickables in a measure,
            // VexFlow's Formatter leaves subsequent beats on all TAB staves unformatted.
            // A non-printing placeholder TabNote anchors P1's TickContext without drawing a fret number.
            out.push(`      <note print-object="no" color="#010203">`);
            out.push(`        <pitch><step>E</step><octave>4</octave></pitch>`);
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
          if (mapped.v1) {
            out.push(...renderTabVoiceEvents(mapped.v1, part, 1, m.chords, true));
          }
          if (mapped.v2) {
            out.push(`      <backup><duration>${measureTicks}</duration></backup>`);
            out.push(...renderTabVoiceEvents(mapped.v2, part, 2, null, false));
          }
        }
      }

      if (pIdx === 0 && m.navigation?.includes('ds-al-coda')) {
        out.push(`      <direction placement="above"><direction-type><words font-weight="bold">D.S. al Coda</words></direction-type><sound dalsegno="segno"/></direction>`);
      }

      // Right barline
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

function buildGuitarTabText(measures, tabByPart) {
  const lines = [];
  lines.push('==============================================================================');
  lines.push('  RIVER OF DARKNESS — Guitar Tablature (All Voicings)');
  lines.push('  The Midnight · Rock Band Cover (arr. Felix Parker)');
  lines.push('  Voicings: Voice, Flute (Sax Synth), Electric Guitar, Electric Bass');
  lines.push('  Tempo: 135 BPM | Time: 4/4 | Key: Eb minor / Gb major (Original Recording Key)');
  lines.push('  Tuning: E A D G B E (Standard Tuning)');
  lines.push('==============================================================================');
  lines.push('');

  const PITCHED_PARTS = PARTS.filter((p) => !p.isPercussion);
  const MEASURES_PER_ROW = 2;
  const SLOTS_PER_MEASURE = 32; // 2 chars per 16th-note so 2-digit frets never collide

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
      const chordStr = (m.chords || []).map((c) => transposeChordSymbolString(c.symbol)).join('/');
      const lbl = `m.${m.number}${chordStr ? ' ' + chordStr : ''}`;
      return lbl.padEnd(SLOTS_PER_MEASURE + 1, ' ');
    });
    lines.push('   ' + headerChunks.join(''));

    let anyActive = false;
    for (const part of PITCHED_PARTS) {
      const hasNotes = row.some((m) => {
        const mapped = tabByPart[part.key].get(m.number);
        if (!mapped) return false;
        const evs = [...(mapped.v1 || []), ...(mapped.v2 || [])];
        return evs.some((ev) => ev.tab && ev.tab.length > 0);
      });
      if (!hasNotes) continue;
      anyActive = true;

      lines.push(`  -- ${part.name} --`);
      const strRows = GUITAR_TAB_TUNING.map((st) => `${st.label.padEnd(2, ' ')}|`);

      for (const m of row) {
        const mapped = tabByPart[part.key].get(m.number);
        const grid = Array.from({ length: 6 }, () => Array(SLOTS_PER_MEASURE).fill('-'));

        if (mapped) {
          for (const voiceEvs of [mapped.v1, mapped.v2].filter(Boolean)) {
            let beat = 0;
            for (const ev of voiceEvs) {
              const slot = Math.min(SLOTS_PER_MEASURE - 2, Math.round(beat * 8));
              for (const t of ev.tab || []) {
                const sIdx = t.string - 1;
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

        for (let s = 0; s < 6; s++) {
          strRows[s] += grid[s].join('') + '|';
        }
      }

      for (const r of strRows) lines.push(r);
    }

    if (!anyActive) {
      lines.push('  (all pitched voicings rest)');
    }
    lines.push('');
  }

  return lines.join('\n');
}

// --- Main ---
const { measures, warnings } = loadAllMeasures();
console.log(`Loaded ${measures.length} measures from data/page*.json`);
if (warnings.length > 0) {
  console.warn(`Validation warnings (${warnings.length}):`);
  for (const w of warnings.slice(0, 30)) console.warn('  -', w);
  if (warnings.length > 30) console.warn(`  ...and ${warnings.length - 30} more`);
} else {
  console.log('All measures passed beat-count and sequence validation!');
}

const xml = buildMusicXML(measures);
const xmlPath = path.join(OUT_DIR, 'river-of-darkness.musicxml');
fs.writeFileSync(xmlPath, xml, 'utf8');
console.log(`Wrote ${xmlPath} (${(xml.length / 1024).toFixed(1)} KB)`);

const tabByPart = assignAllTabData(measures);
const tabXml = buildGuitarTabMusicXML(measures, tabByPart);
const tabXmlPath = path.join(OUT_DIR, 'river-of-darkness-tab.musicxml');
fs.writeFileSync(tabXmlPath, tabXml, 'utf8');
console.log(`Wrote ${tabXmlPath} (${(tabXml.length / 1024).toFixed(1)} KB)`);

const tabTxt = buildGuitarTabText(measures, tabByPart);
const tabTxtPath = path.join(OUT_DIR, 'river-of-darkness-tab.txt');
fs.writeFileSync(tabTxtPath, tabTxt, 'utf8');
console.log(`Wrote ${tabTxtPath} (${(tabTxt.length / 1024).toFixed(1)} KB)`);

const timeline = buildTimeline(measures);
const timelinePath = path.join(OUT_DIR, 'timeline.json');
fs.writeFileSync(timelinePath, JSON.stringify(timeline), 'utf8');
console.log(`Wrote ${timelinePath} (${timeline.measureTimeline.length} playback measures, ${(timeline.totalBeats / 135 * 60).toFixed(1)}s at 135 BPM)`);

const midiBuf = buildMidi(timeline);
const midiPath = path.join(OUT_DIR, 'river-of-darkness.mid');
fs.writeFileSync(midiPath, midiBuf);
console.log(`Wrote ${midiPath} (${(midiBuf.length / 1024).toFixed(1)} KB)`);
