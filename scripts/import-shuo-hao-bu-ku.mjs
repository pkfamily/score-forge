#!/usr/bin/env node
/**
 * Import 周杰伦 / 阿信 — 说好不哭 (Won't Cry) from MIDI into data/shuo-hao-bu-ku/measures.json.
 *
 * Structure (68 measures, Bb major, 80 BPM, 4/4 with 2/4 at m.63):
 *   mm. 1–8:   Intro (Piano solo)
 *   mm. 9–16:  Verse 1
 *   mm. 17–23: Verse 2
 *   mm. 24–31: Chorus 1
 *   mm. 32–36: Interlude (Piano solo)
 *   mm. 37–43: Verse 3
 *   mm. 44–51: Chorus 2
 *   mm. 52–55: Bridge (Piano solo, vocal pickup beat 4 of m.55)
 *   mm. 56–63: Final Chorus (m.63 is 2/4)
 *   mm. 64–68: Outro (Piano solo, rit. at m.66)
 */
import fs from 'node:fs';
import path from 'node:path';

const MIDI_PATH = path.resolve('reference/shuo-hao-bu-ku/shuo-hao-bu-ku.mid');
const OUT_PATH = path.resolve('data/shuo-hao-bu-ku/measures.json');

const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const DIV = 24; // ticks per quarter note (matches scripts/build-score.mjs)

function midiToPitch(midi) {
  return FLAT_NAMES[midi % 12] + (Math.floor(midi / 12) - 1);
}

function parseMidi(file) {
  const buf = fs.readFileSync(file);
  let pos = 0;
  const readStr = (n) => { const s = buf.toString('latin1', pos, pos + n); pos += n; return s; };
  const readU32 = () => { const v = buf.readUInt32BE(pos); pos += 4; return v; };
  const readU16 = () => { const v = buf.readUInt16BE(pos); pos += 2; return v; };
  const readVLQ = () => {
    let v = 0;
    while (true) {
      const b = buf[pos++];
      v = (v << 7) | (b & 0x7f);
      if (!(b & 0x80)) return v;
    }
  };
  if (readStr(4) !== 'MThd') throw new Error('Not a MIDI file');
  const hlen = readU32();
  readU16();
  const ntrks = readU16();
  const ppq = readU16();
  pos = 8 + hlen;

  const tracks = [];
  for (let t = 0; t < ntrks; t++) {
    readStr(4);
    const len = readU32();
    const end = pos + len;
    let tick = 0;
    let running = 0;
    const active = new Map();
    const notes = [];
    while (pos < end) {
      tick += readVLQ();
      let status = buf[pos];
      if (status < 0x80) {
        status = running;
      } else {
        pos++;
        if (status < 0xf0) running = status;
      }
      if (status === 0xff) {
        pos++;
        const mlen = readVLQ();
        pos += mlen;
      } else if (status === 0xf0 || status === 0xf7) {
        const slen = readVLQ();
        pos += slen;
      } else {
        const cmd = status & 0xf0;
        if (cmd === 0xc0 || cmd === 0xd0) {
          pos++;
        } else {
          const d1 = buf[pos++];
          const d2 = buf[pos++];
          if (cmd === 0x90 && d2 > 0) {
            if (!active.has(d1)) active.set(d1, []);
            active.get(d1).push({ start: tick, vel: d2 });
          } else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) {
            const arr = active.get(d1);
            if (arr && arr.length) {
              const st = arr.shift();
              notes.push({
                pitch: d1,
                startBeat: (st.start - 1920) / ppq,
                durBeat: (tick - st.start) / ppq,
                vel: st.vel,
              });
            }
          }
        }
      }
    }
    notes.sort((a, b) => a.startBeat - b.startBeat || a.pitch - b.pitch);
    tracks.push(notes);
  }
  return tracks;
}

// Measure grid: 68 measures total. Measure 63 is 2/4 (2 beats), all others 4/4 (4 beats).
const MEASURES_META = [];
{
  let cur = 0;
  for (let m = 1; m <= 68; m++) {
    const beats = m === 63 ? 2 : 4;
    MEASURES_META.push({ number: m, startTick: cur, beats, ticks: beats * DIV });
    cur += beats * DIV;
  }
}

// Snap a beat value to 24-tick grid, handling rolled chords and triplets cleanly.
function quantizeNoteStartTick(beat, trackIdx) {
  // Rolled chord on m.1 beat 1 (beat -0.0833 -> 0)
  if (beat < 0.05 && beat > -0.25) return 0;
  // Rolled chord on m.32 beat 1 (beat 123.8333 / 123.9167 -> 124)
  if (trackIdx === 1 && Math.abs(beat - 124) < 0.22) return 124 * DIV;
  // Grace note in m.54 (beat 213.875 -> snap to 213.75 or 214? In PDF it's an acciaccatura into beat 3 = 214)
  if (trackIdx === 1 && Math.abs(beat - 213.875) < 0.02) return Math.round(213.75 * DIV);
  // Rolled final chord on m.67 beat 3 (beat 263.8333 / 263.9167 -> 264)
  if (trackIdx === 1 && Math.abs(beat - 264) < 0.22) return 264 * DIV;

  // Check if it's an exact 16th-note (6 ticks)
  const rawTicks = beat * DIV;
  const near16 = Math.round(rawTicks / 6) * 6;
  if (Math.abs(rawTicks - near16) < 0.8) return near16;

  // Check if it's an 8th-triplet (8 ticks) or 16th-triplet (4 ticks)
  const nearTrip = Math.round(rawTicks / 4) * 4;
  if (Math.abs(rawTicks - nearTrip) < 0.8) return nearTrip;

  return Math.round(rawTicks);
}

// Quantize note duration in ticks (MIDI gate times are ~90% of written duration).
function quantizeDurationTicks(durBeat, startTick) {
  // Boost slightly to account for 90% MIDI gate length, then snap to grid
  const raw = durBeat * DIV;
  // Special case: triplets (8 ticks or 4 ticks)
  if (startTick % 6 !== 0) {
    if (raw < 6) return 4; // 16th triplet
    return 8; // 8th triplet
  }
  // If raw is around 6 (16th-note) or 4 (16th-triplet start on beat 2.5/3.0/3.5 in m.62)
  if (raw < 4.3) return 4;
  // Standard 16th-note multiples, compensating for ~90% gate
  const boosted = raw / 0.90;
  const snapped = Math.max(6, Math.round(boosted / 6) * 6);
  return snapped;
}

// Valid single-event durations in ticks (DIV = 24)
const VALID_TICKS = [96, 72, 48, 36, 24, 18, 12, 9, 8, 6, 4, 3];

// Split a span [offsetTick, offsetTick + durTick) within a measure into valid MusicXML durations
function splitTicksInMeasure(offsetTick, durTick, barTicks) {
  const out = [];
  let pos = offsetTick;
  let rem = durTick;
  while (rem > 0) {
    // Handle triplet subdivisions cleanly first
    if (pos % 6 !== 0 || (rem === 4) || (rem === 8 && pos % 24 === 0 && durTick === 8)) {
      if (rem >= 4 && pos % 4 === 0) {
        const step = (rem >= 8 && pos % 8 === 0 && (rem === 8 || rem === 16)) ? 8 : 4;
        out.push(step);
        pos += step;
        rem -= step;
        continue;
      }
    }
    let chosen = 0;
    for (const c of VALID_TICKS) {
      if (c > rem) continue;
      // Don't emit triplet durations on regular 16th spans
      if ((c === 8 || c === 4) && rem % 6 === 0 && pos % 6 === 0) continue;
      // Keep half-bar (beat 3 = tick 48) visually clean in 4/4 unless whole/dotted-half/starting on beat 1 or 2
      if (barTicks === 96 && pos < 48 && pos + c > 48) {
        if (!(pos === 0 && (c === 96 || c === 72)) && !(pos === 24 && c === 48)) {
          continue;
        }
      }
      // Avoid dotted-quarter starting on off-16th
      if (c === 36 && pos % 12 !== 0) continue;
      // Avoid quarter/half starting on 16th (e.g. tick 6 or 18)
      if ((c === 24 || c === 48) && pos % 12 !== 0) continue;
      chosen = c;
      break;
    }
    if (!chosen) {
      // Fallback: largest valid <= rem
      chosen = VALID_TICKS.find((c) => c <= rem) || rem;
    }
    out.push(chosen);
    pos += chosen;
    rem -= chosen;
  }
  return out;
}

// Convert a list of MIDI notes (one voice/hand) into per-measure event arrays.
function buildVoiceMeasures(rawNotes, trackIdx) {
  // 1. Group simultaneous note-ons (after quantizing startTick) into chords
  const groups = new Map();
  for (const n of rawNotes) {
    const st = quantizeNoteStartTick(n.startBeat, trackIdx);
    let dur = quantizeDurationTicks(n.durBeat, st);
    // Special fix for m.62 RH 16th-triplets starting on beat 2.5, 3.0, 3.5 (ticks 5916, 5928, 5940)
    if (trackIdx === 1 && st >= 61 * 96 + 60 && st < 62 * 96) {
      dur = 4;
    }
    // Special fix for Vocal triplets in m.21 & m.22 beat 4 (last beat of bar)
    if (trackIdx === 0 && (st === 20 * 96 + 72 || st === 21 * 96 + 72)) {
      dur = 8;
    }
    if (!groups.has(st)) groups.set(st, { startTick: st, pitches: [], maxDur: 0 });
    const g = groups.get(st);
    if (!g.pitches.includes(n.pitch)) g.pitches.push(n.pitch);
    if (dur > g.maxDur) g.maxDur = dur;
  }

  const events = [...groups.values()].sort((a, b) => a.startTick - b.startTick);
  for (const g of events) g.pitches.sort((a, b) => a - b);

  // 2. Clamp each event's duration so it doesn't overlap the next event's startTick
  const totalTicks = MEASURES_META[MEASURES_META.length - 1].startTick + MEASURES_META[MEASURES_META.length - 1].ticks;
  for (let i = 0; i < events.length; i++) {
    const cur = events[i];
    const nextStart = i + 1 < events.length ? events[i + 1].startTick : totalTicks;
    let endTick = Math.min(cur.startTick + cur.maxDur, nextStart);
    // For vocal & piano legato: if gap to next note is tiny (< 6 ticks) and both are on grid, close gap
    if (nextStart - endTick > 0 && nextStart - endTick < 6 && nextStart - cur.startTick <= 96) {
      endTick = nextStart;
    }
    cur.endTick = Math.min(endTick, totalTicks);
  }

  // 3. Slice across measures
  const byMeasure = new Map();
  for (const meta of MEASURES_META) byMeasure.set(meta.number, []);

  for (const meta of MEASURES_META) {
    const mStart = meta.startTick;
    const mEnd = mStart + meta.ticks;
    const mEvents = byMeasure.get(meta.number);

    // Find all events overlapping [mStart, mEnd)
    const overlapping = events.filter((e) => e.endTick > mStart && e.startTick < mEnd);
    if (overlapping.length === 0) {
      byMeasure.set(meta.number, 'rest');
      continue;
    }

    let cursor = mStart;
    for (const ev of overlapping) {
      const segStart = Math.max(ev.startTick, mStart);
      const segEnd = Math.min(ev.endTick, mEnd);

      // Fill leading rest if needed
      if (segStart > cursor) {
        const restParts = splitTicksInMeasure(cursor - mStart, segStart - cursor, meta.ticks);
        for (const rt of restParts) {
          mEvents.push({ p: null, d: rt / DIV });
        }
        cursor = segStart;
      }

      const pitchVal = ev.pitches.length === 1
        ? midiToPitch(ev.pitches[0])
        : ev.pitches.map(midiToPitch);

      const segParts = splitTicksInMeasure(segStart - mStart, segEnd - segStart, meta.ticks);
      const continuesFromPrev = ev.startTick < mStart;
      const continuesToNext = ev.endTick > mEnd;

      for (let k = 0; k < segParts.length; k++) {
        const piece = { p: pitchVal, d: segParts[k] / DIV };
        const hasTieIn = (k === 0 && continuesFromPrev) || k > 0;
        const hasTieOut = (k === segParts.length - 1 && continuesToNext) || k < segParts.length - 1;
        if (hasTieIn && hasTieOut) piece.tie = 'continue';
        else if (hasTieIn) piece.tie = 'stop';
        else if (hasTieOut) piece.tie = 'start';

        // Tag original event index on the very first attacked segment so lyrics attach cleanly
        if (!continuesFromPrev && k === 0) {
          piece._attackIdx = events.indexOf(ev);
        }
        mEvents.push(piece);
      }
      cursor = segEnd;
    }

    // Fill trailing rest
    if (cursor < mEnd) {
      const restParts = splitTicksInMeasure(cursor - mStart, mEnd - cursor, meta.ticks);
      for (const rt of restParts) {
        mEvents.push({ p: null, d: rt / DIV });
      }
    }
  }

  return { byMeasure, totalAttacks: events.length };
}

// Complete Simplified Chinese lyrics aligned 1-to-1 with the 296 vocal note attacks (null = melisma continuation).
const VOCAL_LYRICS = [
  // Verse 1 (mm. 9–16)
  '没', '有', '了', '联', '络', '后', '来', '的', '生',                         // m.9 (9)
  '活', '我', '都', '是', '听', '别', '人', '说', null,                        // m.10 (9, melisma on 说)
  '说', '你', '怎', '么', '了', '说', '你', '怎', '么',                         // m.11 (9)
  '过', '放', '不', '下', '的', '人', null, '是', '我', null,                   // m.12 (10, melismas on 人, 我)
  '人', '多', '的', '时', '候', '就', '待', '在', '角',                         // m.13 (9)
  '落', '就', '怕', '别', '人', '问', '起', '我', null,                         // m.14 (9, melisma on 我)
  '你', '们', '怎', '么', '了', '你', '低', '着', '头',                         // m.15 (9)
  '护', '着', '我', '连', '抱', '怨', '都', '没', '有',                         // m.16 (9)
  // Verse 2 (mm. 17–23)
  '电', '话', '开', '始', '躲', '从', '不', '对', '我',                         // m.17 (9)
  '说', '不', '习', '惯', '一', '个', '人', '生', '活',                         // m.18 (9)
  '离', '开', '我', '以', '后', '要', '我', '好', '好',                         // m.19 (9)
  '过', '怕', '打', '扰', '想', '自', '由', '的', '我', null,                   // m.20 (10, melisma on 我)
  '都', '这', '个', '时', '候', '你', '还', '在', '意', '着',                   // m.21 (10)
  '别', '人', '是', '怎', '么', '怎', '么', '看', '我', '的',                   // m.22 (10)
  '拼', '命', '解', '释', '着', '不', '是', '我', '的', '错',                   // m.23 (10)
  // Chorus 1 (mm. 24–31)
  '是', '你', '要', '走', '眼', '看',                                           // m.24 (6)
  '着', '你', '难', '过',                                                       // m.25 (4)
  '挽',                                                                         // m.26 (1)
  '留', '的', '话', '却', '没', '有', '说',                                     // m.27 (7)
  '你', '会',                                                                   // m.28 (2)
  '微', '笑', '放', '手',                                                       // m.29 (4)
  '说',                                                                         // m.30 (1)
  '好', '不', '哭', '让', '我', '走',                                           // m.31 (6)
  // Verse 3 (mm. 37–43)
  '电', '话', '开', '始', '躲', '从', '不', '对', '我',                         // m.37 (9)
  '说', '不', '习', '惯', '一', '个', '人', '生', '活',                         // m.38 (9)
  '离', '开', '我', '以', '后', '要', '我', '好', '好',                         // m.39 (9)
  '过', '怕', '打', '扰', '想', '自', '由', '的', '我', null,                   // m.40 (10, melisma on 我)
  '都', '这', '个', '时', '候', '你', '还', '在', '意', '着',                   // m.41 (10)
  '别', '人', '是', '怎', '么', '怎', '么', '看', '我', '的',                   // m.42 (10)
  '拼', '命', '解', '释', '着', '不', '是', '我', '的', '错',                   // m.43 (10)
  // Chorus 2 (mm. 44–51)
  '是', '你', '要', '走', '眼', '看',                                           // m.44 (6)
  '着', '你', '难', '过',                                                       // m.45 (4)
  '挽',                                                                         // m.46 (1)
  '留', '的', '话', '却', '没', '有', '说',                                     // m.47 (7)
  '你', '会',                                                                   // m.48 (2)
  '微', '笑', '放', '手',                                                       // m.49 (4)
  '说',                                                                         // m.50 (1)
  '好', '不', '哭', '让', '我', '走',                                           // m.51 (6)
  // Final Chorus (mm. 55–63)
  '你', '什',                                                                   // m.55 (2)
  '么', '都', '没', '有',                                                       // m.56 (4)
  '却',                                                                         // m.57 (1)
  '还', '为', '我', '的', '梦', '加', '油',                                     // m.58 (7)
  '心', '疼',                                                                   // m.59 (2)
  '过', '了', '多', '久',                                                       // m.60 (4)
  '还',                                                                         // m.61 (1)
  '在', '找', '理', '由',                                                       // m.62 (4)
  '等', '我',                                                                   // m.63 (2)
];

const REHEARSALS = {
  1: 'Intro',
  9: 'Verse 1',
  17: 'Verse 2',
  24: 'Chorus 1',
  32: 'Interlude',
  37: 'Verse 3',
  44: 'Chorus 2',
  52: 'Bridge',
  56: 'Final Chorus',
  64: 'Outro',
};

const TEMPOS = {
  1: 80,
  66: 68, // rit.
  67: 58,
};

const CHORDS_BY_MEASURE = {
  // Intro
  1: [{ beat: 1, symbol: 'Bb' }, { beat: 3, symbol: 'D7' }],
  2: [{ beat: 1, symbol: 'Gm' }, { beat: 3, symbol: 'Bb/F' }],
  3: [{ beat: 1, symbol: 'Eb' }, { beat: 3, symbol: 'F7sus4' }],
  4: [{ beat: 1, symbol: 'Bb' }, { beat: 3, symbol: 'Eb/Bb' }],
  5: [{ beat: 1, symbol: 'Bb' }, { beat: 3, symbol: 'D7sus4' }],
  6: [{ beat: 1, symbol: 'Gm7' }, { beat: 3, symbol: 'Bb/F' }],
  7: [{ beat: 1, symbol: 'Eb' }, { beat: 3, symbol: 'F7sus4' }],
  8: [{ beat: 1, symbol: 'Bb' }],
  // Verse 1
  9: [{ beat: 1, symbol: 'Bb' }],
  10: [{ beat: 1, symbol: 'D7sus4/A' }, { beat: 3, symbol: 'D7/A' }],
  11: [{ beat: 1, symbol: 'Gm7' }, { beat: 3, symbol: 'Bb/F' }],
  12: [{ beat: 1, symbol: 'Fm7/Ab' }, { beat: 3, symbol: 'Bb' }],
  13: [{ beat: 1, symbol: 'Ebadd9' }],
  14: [{ beat: 1, symbol: 'Bb/D' }, { beat: 3, symbol: 'F' }],
  15: [{ beat: 1, symbol: 'Cm7' }],
  16: [{ beat: 1, symbol: 'F7sus4' }],
  // Verse 2
  17: [{ beat: 1, symbol: 'Bb' }],
  18: [{ beat: 1, symbol: 'D7sus4/A' }, { beat: 3, symbol: 'D7/A' }],
  19: [{ beat: 1, symbol: 'Gm7' }, { beat: 3, symbol: 'Bb/F' }],
  20: [{ beat: 1, symbol: 'Fm7/Ab' }, { beat: 3, symbol: 'Bb' }],
  21: [{ beat: 1, symbol: 'Ebadd9' }],
  22: [{ beat: 1, symbol: 'Bb/D' }, { beat: 3, symbol: 'F' }],
  23: [{ beat: 1, symbol: 'Cm7' }],
  // Chorus 1
  24: [{ beat: 1, symbol: 'F7sus4' }],
  25: [{ beat: 1, symbol: 'Bb' }, { beat: 3, symbol: 'D7' }],
  26: [{ beat: 1, symbol: 'Gm7' }, { beat: 3, symbol: 'Bb/F' }],
  27: [{ beat: 1, symbol: 'Eb' }, { beat: 3, symbol: 'F' }],
  28: [{ beat: 1, symbol: 'Bb' }, { beat: 3, symbol: 'F7sus4' }],
  29: [{ beat: 1, symbol: 'Bb' }, { beat: 3, symbol: 'D7' }],
  30: [{ beat: 1, symbol: 'Gm7' }, { beat: 3, symbol: 'Bb/F' }],
  31: [{ beat: 1, symbol: 'Eb' }, { beat: 3, symbol: 'F' }],
  // Interlude
  32: [{ beat: 1, symbol: 'Bb' }, { beat: 3, symbol: 'Bb/C' }],
  33: [{ beat: 1, symbol: 'Ebmaj7' }, { beat: 3, symbol: 'F/Eb' }],
  34: [{ beat: 1, symbol: 'Bb/D' }, { beat: 3, symbol: 'Dbdim7' }],
  35: [{ beat: 1, symbol: 'Cm7' }],
  36: [{ beat: 1, symbol: 'F7sus4' }, { beat: 3, symbol: 'F' }],
  // Verse 3
  37: [{ beat: 1, symbol: 'Bb' }],
  38: [{ beat: 1, symbol: 'D7sus4/A' }, { beat: 3, symbol: 'D7' }],
  39: [{ beat: 1, symbol: 'Gm7' }, { beat: 3, symbol: 'Bb/F' }],
  40: [{ beat: 1, symbol: 'Fm7/Ab' }, { beat: 3, symbol: 'Bb' }],
  41: [{ beat: 1, symbol: 'Ebadd9' }],
  42: [{ beat: 1, symbol: 'Bb/D' }, { beat: 3, symbol: 'F' }],
  43: [{ beat: 1, symbol: 'Cm7' }],
  // Chorus 2
  44: [{ beat: 1, symbol: 'F7sus4' }],
  45: [{ beat: 1, symbol: 'Bb' }, { beat: 3, symbol: 'D7' }],
  46: [{ beat: 1, symbol: 'Gm7' }, { beat: 3, symbol: 'Bb/F' }],
  47: [{ beat: 1, symbol: 'Eb' }, { beat: 3, symbol: 'F' }],
  48: [{ beat: 1, symbol: 'Bb' }, { beat: 3, symbol: 'F7sus4' }],
  49: [{ beat: 1, symbol: 'Bb' }, { beat: 3, symbol: 'D7' }],
  50: [{ beat: 1, symbol: 'Gm7' }, { beat: 3, symbol: 'Bb/F' }],
  51: [{ beat: 1, symbol: 'Eb' }, { beat: 3, symbol: 'F' }],
  // Bridge
  52: [{ beat: 1, symbol: 'Bb' }, { beat: 3, symbol: 'Eb' }],
  53: [{ beat: 1, symbol: 'Bb' }, { beat: 3, symbol: 'D' }],
  54: [{ beat: 1, symbol: 'Gm7' }],
  55: [{ beat: 1, symbol: 'Eb' }, { beat: 3, symbol: 'F7sus4' }],
  // Final Chorus
  56: [{ beat: 1, symbol: 'Bb' }, { beat: 3, symbol: 'D7' }],
  57: [{ beat: 1, symbol: 'Gm7' }, { beat: 3, symbol: 'Bb7/F' }],
  58: [{ beat: 1, symbol: 'Eb' }, { beat: 3, symbol: 'F' }],
  59: [{ beat: 1, symbol: 'Bb' }],
  60: [{ beat: 1, symbol: 'Bb' }, { beat: 3, symbol: 'D7' }],
  61: [{ beat: 1, symbol: 'Gm7' }, { beat: 3, symbol: 'Bb/F' }],
  62: [{ beat: 1, symbol: 'Eb' }, { beat: 3, symbol: 'F' }],
  63: [{ beat: 1, symbol: 'F' }],
  // Outro
  64: [{ beat: 1, symbol: 'Bb' }, { beat: 3, symbol: 'D7' }],
  65: [{ beat: 1, symbol: 'Gm' }, { beat: 3, symbol: 'Bb/F' }],
  66: [{ beat: 1, symbol: 'Eb' }, { beat: 3, symbol: 'F7sus4' }],
  67: [{ beat: 1, symbol: 'Bbsus4' }, { beat: 3, symbol: 'Bb' }],
  68: [{ beat: 1, symbol: 'Bb' }],
};

function main() {
  const [trVoice, trRh, trLh] = parseMidi(MIDI_PATH);

  const voiceRes = buildVoiceMeasures(trVoice, 0);
  const rhRes = buildVoiceMeasures(trRh, 1);
  const lhRes = buildVoiceMeasures(trLh, 2);

  if (voiceRes.totalAttacks !== VOCAL_LYRICS.length) {
    throw new Error(`Vocal attack count mismatch: MIDI=${voiceRes.totalAttacks}, LYRICS=${VOCAL_LYRICS.length}`);
  }

  // Attach lyrics to vocal attacks and strip temporary _attackIdx
  for (const [, evs] of voiceRes.byMeasure) {
    if (!Array.isArray(evs)) continue;
    for (const ev of evs) {
      if (ev._attackIdx !== undefined) {
        const lyr = VOCAL_LYRICS[ev._attackIdx];
        if (lyr) ev.lyric = lyr;
        delete ev._attackIdx;
      }
    }
  }
  for (const res of [rhRes, lhRes]) {
    for (const [, evs] of res.byMeasure) {
      if (!Array.isArray(evs)) continue;
      for (const ev of evs) delete ev._attackIdx;
    }
  }

  const measures = MEASURES_META.map((meta) => {
    const m = { number: meta.number };
    if (REHEARSALS[meta.number]) m.rehearsal = REHEARSALS[meta.number];
    if (TEMPOS[meta.number]) m.tempo = TEMPOS[meta.number];
    if (meta.number === 63) m.timeSig = { beats: 2, beatType: 4 };
    if (meta.number === 64) m.timeSig = { beats: 4, beatType: 4 };
    if (CHORDS_BY_MEASURE[meta.number]) m.chords = CHORDS_BY_MEASURE[meta.number];
    if (meta.number === 68) m.barline = { right: 'final' };

    const vocal = voiceRes.byMeasure.get(meta.number);
    const rh = rhRes.byMeasure.get(meta.number);
    const lh = lhRes.byMeasure.get(meta.number);

    m.parts = {
      vocal,
      piano: (rh === 'rest' && lh === 'rest') ? 'rest' : {
        rh: rh === 'rest' ? [{ p: null, d: meta.beats }] : rh,
        lh: lh === 'rest' ? [{ p: null, d: meta.beats }] : lh,
      },
    };
    return m;
  });

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify({ page: 1, measures }, null, 2) + '\n', 'utf8');
  console.log(`Wrote ${measures.length} measures (${voiceRes.totalAttacks} vocal attacks, ${rhRes.totalAttacks} RH, ${lhRes.totalAttacks} LH) to ${OUT_PATH}`);
}

main();
