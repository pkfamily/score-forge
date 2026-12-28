#!/usr/bin/env node
/**
 * Build v4 of Life is Like a Song (歲月如歌) — Eason Chan:
 * - Full 59-measure structure at 70 BPM (~3:22) from our solo piano arrangement
 *   (keeping Intro mm.1-4, Interlude mm.24-27, Bridge/Modulation mm.36-42, Outro mm.54-59)
 * - Dedicated Voice part (with full Chinese lyrics) + Piano Accompaniment RH/LH
 *   in vocal sections (mm.5-23, 28-35, 43-53) from v3 MIDI (original Eb -> E key).
 */
import fs from 'node:fs';
import path from 'node:path';

const SOLO_BACKUP = path.resolve('reference/sui-yue-ru-ge/solo-measures-backup.json');
const V3_MIDI = path.resolve('reference/sui-yue-ru-ge/chongchong/v3/岁月如歌.mid');
const OUT_MEASURES = path.resolve('data/sui-yue-ru-ge/measures.json');

const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

function midiToPitch(midi, useSharps) {
  const names = useSharps ? SHARP_NAMES : FLAT_NAMES;
  return names[midi % 12] + (Math.floor(midi / 12) - 1);
}

function parseMidiNotes(file) {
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
      if (!(b & 0x80)) break;
    }
    return v;
  };
  if (readStr(4) !== 'MThd') throw new Error('Not a MIDI file');
  const hlen = readU32();
  readU16();
  const ntrks = readU16();
  const div = readU16();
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
                start: st.start / div,
                dur: (tick - st.start) / div,
                vel: st.vel,
              });
            }
          }
        }
      }
    }
    notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
    tracks.push(notes);
  }
  return { ppqn: div, tracks };
}

// Quantize a beat value to 16th-note grid (0.25 beats)
const q16 = (x) => Math.round(x * 4) / 4;

// Split a duration (in multiples of 0.25) into valid MusicXML note/rest durations
// avoiding awkward durations like 2.25, 2.5, 2.75, 3.25, 3.5, 3.75, 1.25, 1.75
const VALID_DURS = new Set([0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4]);

function splitDuration(dur, offsetInBar) {
  // Always split cleanly into valid MusicXML durations
  const out = [];
  let rem = q16(dur);
  let pos = q16(offsetInBar);
  while (rem > 0.001) {
    // Prefer largest valid duration that doesn't awkwardly cross the middle of the bar (beat 2)
    // unless it's a whole note or starts on beat 0/1 cleanly
    let chosen = 0;
    const candidates = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25];
    for (const c of candidates) {
      if (c > rem + 0.001) continue;
      // Avoid 3-beat notes starting at beat 0.5 or 1.5, etc.
      if (c === 3 && pos !== 0 && pos !== 1) continue;
      if (c === 2 && pos !== 0 && pos !== 1 && pos !== 2) continue;
      if (c === 1.5 && (pos * 4) % 2 !== 0) continue;
      chosen = c;
      break;
    }
    if (!chosen) chosen = 0.25;
    out.push(chosen);
    pos = q16(pos + chosen);
    rem = q16(rem - chosen);
  }
  return out;
}

// Chinese lyrics mapped per measure (matching v3 Voice note order in each measure)
const LYRICS_BY_MEASURE = {
  4:  ['爱', '上'],
  5:  ['了', '看', '见', '你', '如', '何', '不', '懂', '谦', '卑', '去', '讲'],
  6:  ['心', '中', '理', '想', null, '不', '会', '俗', '气'],
  7:  ['犹', '如', '看', '得', '见', '晨', '曦'],
  8:  ['才', '能', '欢', '天', '喜', '地', '抱', '着'],
  9:  ['你', '我', '每', '次', '回', '来', '多', '少', '惊', '喜', '也', '许'],
  10: ['一', '生', '太', '短', null, '陪', '着', '你'],
  11: ['情', '感', '有', '若', '行', '李'],
  12: ['仍', '然', '沉', '重', '待', '我', '整'],
  13: ['理', '天', '气', '不', '似', '预', '期'],
  14: ['但', '要', '走', '总', '要', '飞'],
  15: ['道', '别', '不', '可', '再', '等', '你'],
  16: ['不', '管', '有', '没', '有', '机'],
  17: ['给', '我', '体', '贴', '入', '微'],
  18: ['但', '你', '手', '如', '明', '日'],
  19: ['便', '要', '远', '离', '愿', '你', '可', '以', '留'],
  20: ['下', '共', '我', '曾', '愉', '快', '的', '忆', '记'],
  21: ['当', '世', '事'],
  22: ['再', '没', '完', '美', '可', '远', '在'],
  23: ['岁', '月', '如', '歌', '中', '找', null, '你'],
  27: ['再', '见'],
  28: ['了', '背', '向', '你', '回', '头', '多', '少', '伤', '悲', '也', '许'],
  29: ['不', '必', '再', '讲', null, '所', '有', '道', '理'],
  30: ['何', '时', '放', '松', '我', '自', '己'],
  31: ['才', '能', '花', '天', '酒', '地', '抱', '着'],
  32: ['你', '我', '说', '过', '如', '何', '一', '起', '高', '飞', '这', '天'],
  33: ['只', '想', '带', '走', null, '还', '是', '你'],
  34: ['如', '重', '温', '往', '日', '邮', '寄'],
  35: ['但', '会', '否', '疲', '倦', '了', '嬉'],
  36: ['戏'],
  // Note: m.43 drops the stray beat-1 E5 from v3 MIDI so "天" enters cleanly on beat 2!
  43: ['天', '气', '不', '似', '预', '期'],
  44: ['但', '要', '走', '总', '要', '飞'],
  45: ['道', '别', '不', '可', '再', '等', '你'],
  46: ['不', '管', '有', '没', '有', '机'],
  47: ['给', '我', '体', '贴', '入', '微'],
  48: ['但', '你', '手', '如', '明', '日'],
  49: ['便', '要', '远', '离', '愿', '你', '可', '以', '留'],
  50: ['下', '共', '我', '曾', '愉', '快', '的', '忆', '记'],
  51: ['当', '世', '事'],
  52: ['再', '没', '完', '美', '可', '远', '在'],
  53: ['岁', '月', '如', '歌', '中', '找', null, '你'],
};

/**
 * Build monophonic Voice events per measure (1..59) from v3 Track 0,
 * handling cross-barline ties cleanly and attaching lyrics.
 */
function buildVoiceMeasures(rawNotes, totalMeasures) {
  // Filter out the stray beat-1 E5 in m.43 (start === 42*4 = 168.0)
  const notes = rawNotes
    .filter((n) => !(Math.abs(n.start - 168.0) < 0.05))
    .map((n) => {
      const s = q16(n.start);
      // Quantize duration up to nearest 16th (since MIDI notes are slightly staccato/90% gate)
      const d = Math.max(0.25, Math.ceil(n.dur * 4 - 0.15) / 4);
      return { pitch: n.pitch, start: s, end: q16(s + d), dur: d };
    });

  // Clamp each note's end so it never overlaps the next note
  for (let i = 0; i < notes.length - 1; i++) {
    if (notes[i].end > notes[i + 1].start) {
      notes[i].end = notes[i + 1].start;
      notes[i].dur = q16(notes[i].end - notes[i].start);
    }
  }

  // Attach lyrics per measure
  const lyricIdx = {};
  for (const n of notes) {
    const mNum = Math.floor(n.start / 4) + 1;
    const arr = LYRICS_BY_MEASURE[mNum];
    if (arr) {
      const idx = lyricIdx[mNum] || 0;
      n.lyric = arr[idx] ?? null;
      lyricIdx[mNum] = idx + 1;
    } else {
      n.lyric = null;
    }
  }

  // Verify all lyrics were consumed
  for (const [mStr, arr] of Object.entries(LYRICS_BY_MEASURE)) {
    const used = lyricIdx[mStr] || 0;
    if (used !== arr.length) {
      throw new Error(`Lyric count mismatch at m.${mStr}: used ${used}, expected ${arr.length}`);
    }
  }

  // Slice notes across measure boundaries
  const byMeasure = Array.from({ length: totalMeasures }, () => []);
  for (const n of notes) {
    let cur = n.start;
    let firstSeg = true;
    while (cur < n.end - 0.001) {
      const mIdx = Math.floor(cur / 4);
      if (mIdx >= totalMeasures) break;
      const barEnd = (mIdx + 1) * 4;
      const segEnd = Math.min(n.end, barEnd);
      const isLastSeg = segEnd >= n.end - 0.001;
      byMeasure[mIdx].push({
        pitch: n.pitch,
        startInBar: q16(cur - mIdx * 4),
        dur: q16(segEnd - cur),
        lyric: firstSeg ? n.lyric : null,
        tieFromPrev: !firstSeg,
        tieToNext: !isLastSeg,
      });
      cur = segEnd;
      firstSeg = false;
    }
  }

  // Convert each measure's slices into Score Forge event arrays
  return byMeasure.map((segs, mIdx) => {
    const mNum = mIdx + 1;
    if (segs.length === 0) return 'rest';
    const useSharps = mNum >= 43;
    const events = [];
    let cursor = 0;

    const pushRest = (dur) => {
      for (const d of splitDuration(dur, cursor)) {
        events.push({ p: null, d });
        cursor = q16(cursor + d);
      }
    };

    for (const seg of segs) {
      if (seg.startInBar > cursor + 0.001) {
        pushRest(q16(seg.startInBar - cursor));
      }
      const parts = splitDuration(seg.dur, cursor);
      const pName = midiToPitch(seg.pitch, useSharps);
      parts.forEach((d, idx) => {
        const ev = { p: pName, d };
        if (idx === 0 && seg.lyric) ev.lyric = seg.lyric;
        const startsTie = idx < parts.length - 1 || seg.tieToNext;
        const stopsTie = idx > 0 || seg.tieFromPrev;
        if (startsTie && stopsTie) ev.tie = 'continue';
        else if (startsTie) ev.tie = 'start';
        else if (stopsTie) ev.tie = 'stop';
        events.push(ev);
        cursor = q16(cursor + d);
      });
    }

    if (cursor < 4 - 0.001) {
      pushRest(q16(4 - cursor));
    }
    return events;
  });
}

/**
 * Convert a polyphonic MIDI track (RH or LH) for a single measure into Score Forge events.
 * Groups simultaneous notes (including rolled chords within 0.1 beats) into chord events.
 */
function buildPianoHandMeasure(rawNotes, mNum) {
  const b0 = (mNum - 1) * 4;
  const b1 = mNum * 4;
  const useSharps = mNum >= 43;

  // Grab all notes starting in this measure
  const inBar = rawNotes
    .filter((n) => n.start >= b0 - 0.04 && n.start < b1 - 0.04)
    .map((n) => ({
      pitch: n.pitch,
      start: Math.max(0, Math.min(3.75, q16(n.start - b0))),
      dur: Math.max(0.25, Math.ceil(n.dur * 4 - 0.15) / 4),
    }));

  if (inBar.length === 0) return [{ p: null, d: 4 }];

  // Group notes by quantized start beat
  const groupsMap = new Map();
  for (const n of inBar) {
    const key = n.start.toFixed(2);
    if (!groupsMap.has(key)) groupsMap.set(key, { start: n.start, pitches: new Set(), maxDur: n.dur });
    const g = groupsMap.get(key);
    g.pitches.add(n.pitch);
    if (n.dur > g.maxDur) g.maxDur = n.dur;
  }

  const groups = [...groupsMap.values()].sort((a, b) => a.start - b.start);

  const events = [];
  let cursor = 0;

  const pushRest = (dur) => {
    for (const d of splitDuration(dur, cursor)) {
      events.push({ p: null, d });
      cursor = q16(cursor + d);
    }
  };

  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    if (g.start > cursor + 0.001) {
      pushRest(q16(g.start - cursor));
    }
    const nextStart = i + 1 < groups.length ? groups[i + 1].start : 4;
    const avail = q16(nextStart - g.start);
    if (avail <= 0) continue;
    // Use the smaller of chord duration and available space to next onset (avoiding overlaps)
    const dur = Math.min(avail, q16(g.maxDur));
    const sortedPitches = [...g.pitches].sort((a, b) => a - b).map((p) => midiToPitch(p, useSharps));
    const pVal = sortedPitches.length === 1 ? sortedPitches[0] : sortedPitches;

    const parts = splitDuration(dur, cursor);
    parts.forEach((d, idx) => {
      const ev = { p: pVal, d };
      if (parts.length > 1) {
        if (idx === 0) ev.tie = 'start';
        else if (idx === parts.length - 1) ev.tie = 'stop';
        else ev.tie = 'continue';
      }
      events.push(ev);
      cursor = q16(cursor + d);
    });
  }

  if (cursor < 4 - 0.001) {
    pushRest(q16(4 - cursor));
  }
  return events;
}

// Vocal-section measures where Piano uses v3 accompaniment (RH + LH)
const ACCOMP_MEASURES = new Set([
  5, 6, 7, 8, 9, 10, 11, 12,
  13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23,
  28, 29, 30, 31, 32, 33, 34, 35,
  43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53,
]);

// Play-Along Chord HUD & notation chord symbols per measure (1-indexed beat)
// Aligned to Eason Chan's original studio recording (Eb major -> E major)
const CHORDS_BY_MEASURE = {
  // Intro (Eb major)
  1:  [{ beat: 1, symbol: 'Abmaj7' }],
  2:  [{ beat: 1, symbol: 'Ebmaj7' }],
  3:  [{ beat: 1, symbol: 'Abmaj7' }],
  4:  [{ beat: 1, symbol: 'Bb' }],
  // Verse 1
  5:  [{ beat: 1, symbol: 'Eb' }, { beat: 3, symbol: 'Ab' }],
  6:  [{ beat: 1, symbol: 'Bb' }, { beat: 3, symbol: 'Eb' }, { beat: 4, symbol: 'Bb/D' }],
  7:  [{ beat: 1, symbol: 'Cm7' }, { beat: 3, symbol: 'Gm' }],
  8:  [{ beat: 1, symbol: 'Fm' }, { beat: 3, symbol: 'Bb' }],
  9:  [{ beat: 1, symbol: 'Eb' }, { beat: 3, symbol: 'Ab' }],
  10: [{ beat: 1, symbol: 'Bb' }, { beat: 3, symbol: 'Eb' }, { beat: 4, symbol: 'Bb/D' }],
  11: [{ beat: 1, symbol: 'Cm' }, { beat: 3, symbol: 'Gm' }],
  12: [{ beat: 1, symbol: 'Fm' }, { beat: 3, symbol: 'Bb' }],
  // Chorus 1
  13: [{ beat: 1, symbol: 'Eb' }, { beat: 3, symbol: 'Ab' }],
  14: [{ beat: 1, symbol: 'Bb' }, { beat: 3, symbol: 'Eb' }, { beat: 4, symbol: 'Bb/D' }],
  15: [{ beat: 1, symbol: 'Cm' }, { beat: 3, symbol: 'Gm' }],
  16: [{ beat: 1, symbol: 'Fm' }, { beat: 3, symbol: 'Bb7' }],
  17: [{ beat: 1, symbol: 'Eb' }, { beat: 3, symbol: 'Ab' }],
  18: [{ beat: 1, symbol: 'Bb' }, { beat: 3, symbol: 'Eb' }, { beat: 4, symbol: 'Bb/D' }],
  19: [{ beat: 1, symbol: 'Cm' }, { beat: 3, symbol: 'Gm' }],
  20: [{ beat: 1, symbol: 'Fm' }, { beat: 3, symbol: 'G7' }],
  21: [{ beat: 1, symbol: 'Cm' }, { beat: 2, symbol: 'Cm7/Bb' }, { beat: 3, symbol: 'F7/A' }],
  22: [{ beat: 1, symbol: 'Fm7' }],
  23: [{ beat: 1, symbol: 'Bb7' }],
  // Interlude
  24: [{ beat: 1, symbol: 'Abadd9' }, { beat: 3, symbol: 'Eb/G' }],
  25: [{ beat: 1, symbol: 'Abadd9' }, { beat: 3, symbol: 'Eb/G' }],
  26: [{ beat: 1, symbol: 'Cm7' }, { beat: 3, symbol: 'Fm7' }],
  27: [{ beat: 1, symbol: 'Bb7sus4' }, { beat: 3, symbol: 'Bb' }],
  // Verse 2
  28: [{ beat: 1, symbol: 'Eb' }, { beat: 3, symbol: 'Ab' }],
  29: [{ beat: 1, symbol: 'Bb' }, { beat: 3, symbol: 'Eb' }, { beat: 4, symbol: 'Bb/D' }],
  30: [{ beat: 1, symbol: 'Cm7' }, { beat: 3, symbol: 'Gm' }],
  31: [{ beat: 1, symbol: 'Fm' }, { beat: 3, symbol: 'Bb' }],
  32: [{ beat: 1, symbol: 'Eb' }, { beat: 3, symbol: 'Ab' }],
  33: [{ beat: 1, symbol: 'Bb' }, { beat: 3, symbol: 'Eb' }, { beat: 4, symbol: 'Bb/D' }],
  34: [{ beat: 1, symbol: 'Cm' }, { beat: 3, symbol: 'Gm' }],
  35: [{ beat: 1, symbol: 'Fm' }, { beat: 3, symbol: 'Bb' }],
  // Bridge & Modulation (Eb -> E)
  36: [{ beat: 1, symbol: 'Dbadd9' }],
  37: [{ beat: 1, symbol: 'Eb7sus4' }, { beat: 3, symbol: 'Eb/Bb' }],
  38: [{ beat: 1, symbol: 'Dbadd9' }, { beat: 3, symbol: 'Ab' }],
  39: [{ beat: 1, symbol: 'Abmaj7' }],
  40: [{ beat: 1, symbol: 'Db' }, { beat: 3, symbol: 'Ab' }],
  41: [{ beat: 1, symbol: 'B' }, { beat: 3, symbol: 'Bsus2' }],
  42: [{ beat: 1, symbol: 'B' }],
  // Final Chorus (E major)
  43: [{ beat: 1, symbol: 'E' }, { beat: 3, symbol: 'A' }],
  44: [{ beat: 1, symbol: 'B' }, { beat: 3, symbol: 'E' }, { beat: 4, symbol: 'B/D#' }],
  45: [{ beat: 1, symbol: 'C#m' }, { beat: 3, symbol: 'G#m' }],
  46: [{ beat: 1, symbol: 'F#m' }, { beat: 3, symbol: 'B7' }],
  47: [{ beat: 1, symbol: 'E' }, { beat: 3, symbol: 'A' }],
  48: [{ beat: 1, symbol: 'B' }, { beat: 3, symbol: 'E' }, { beat: 4, symbol: 'B/D#' }],
  49: [{ beat: 1, symbol: 'C#m' }, { beat: 3, symbol: 'G#m' }],
  50: [{ beat: 1, symbol: 'F#m' }, { beat: 3, symbol: 'G#7' }],
  51: [{ beat: 1, symbol: 'C#m' }, { beat: 2, symbol: 'C#m7/B' }, { beat: 3, symbol: 'F#7/A#' }],
  52: [{ beat: 1, symbol: 'F#m7' }],
  53: [{ beat: 1, symbol: 'B7' }],
  // Outro (E major)
  54: [{ beat: 1, symbol: 'Amaj7' }],
  55: [{ beat: 1, symbol: 'Emaj7' }, { beat: 3, symbol: 'E/G#' }],
  56: [{ beat: 1, symbol: 'Amaj7' }],
  57: [{ beat: 1, symbol: 'Emaj7' }, { beat: 3, symbol: 'E/G#' }],
  58: [{ beat: 1, symbol: 'Amaj7' }],
  59: [{ beat: 1, symbol: 'E' }],
};

// Authentic studio-recording piano accompaniment overrides for measures where
// ChongChong v3 simplified the original harmony (Eb -> Bb/D -> Cm -> Gm,
// Fm -> G7 -> Cm -> Cm7/Bb -> F7/A -> Fm7 -> Bb7, plus E major final chorus & tonic E outro).
const VERSE_BB_EB_BBD = {
  rh: [
    { p: ['Bb3', 'D4', 'F4'], d: 1 },
    { p: ['Bb3', 'D4', 'F4'], d: 1 },
    { p: ['Bb3', 'Eb4', 'G4'], d: 1 },
    { p: ['Bb3', 'D4', 'F4'], d: 1 },
  ],
  lh: [
    { p: ['Bb2', 'Bb3'], d: 2 },
    { p: ['Eb2', 'Eb3'], d: 1 },
    { p: ['D2', 'D3'], d: 1 },
  ],
};

const VERSE_CM7_GM = {
  rh: [
    { p: ['Bb3', 'C4', 'Eb4'], d: 1 },
    { p: ['Bb3', 'C4', 'Eb4'], d: 1 },
    { p: ['Bb3', 'D4', 'G4'], d: 1 },
    { p: ['Bb3', 'D4', 'G4'], d: 1 },
  ],
  lh: [
    { p: 'C3', d: 2 },
    { p: ['G2', 'G3'], d: 2 },
  ],
};

const VERSE_CM_GM = {
  rh: [
    { p: ['C4', 'Eb4', 'G4'], d: 1 },
    { p: ['C4', 'Eb4', 'G4'], d: 1 },
    { p: ['Bb3', 'D4', 'G4'], d: 1 },
    { p: ['Bb3', 'D4', 'G4'], d: 1 },
  ],
  lh: [
    { p: 'C3', d: 2 },
    { p: ['G2', 'G3'], d: 2 },
  ],
};

const CHORUS_BB_EB_BBD = {
  rh: [
    { p: ['D4', 'F4', 'Bb4'], d: 1 },
    { p: ['D4', 'F4', 'Ab4'], d: 1 },
    { p: ['Eb4', 'G4', 'Bb4'], d: 1 },
    { p: ['D4', 'F4', 'Bb4'], d: 1 },
  ],
  lh: [
    { p: 'Bb2', d: 0.5 },
    { p: 'F3', d: 0.5 },
    { p: 'Bb3', d: 1 },
    { p: ['Eb3', 'Bb3'], d: 1 },
    { p: ['D3', 'Bb3'], d: 1 },
  ],
};

const CHORUS_CM_GM = {
  rh: [
    { p: ['C4', 'Eb4', 'G4'], d: 1 },
    { p: ['C4', 'Eb4', 'G4'], d: 1 },
    { p: ['Bb3', 'D4', 'G4'], d: 1 },
    { p: ['Bb3', 'D4', 'G4'], d: 1 },
  ],
  lh: [
    { p: 'C3', d: 0.5 },
    { p: 'G3', d: 0.5 },
    { p: 'C4', d: 0.5 },
    { p: 'G3', d: 0.5 },
    { p: 'G2', d: 0.5 },
    { p: 'D3', d: 0.5 },
    { p: 'G3', d: 1 },
  ],
};

const CHORUS_FM_G7 = {
  rh: [
    { p: ['C4', 'F4', 'Ab4'], d: 1 },
    { p: ['C4', 'F4', 'Ab4'], d: 1 },
    { p: ['B3', 'D4', 'F4', 'G4'], d: 1 },
    { p: ['B3', 'D4', 'F4', 'G4'], d: 1 },
  ],
  lh: [
    { p: 'F2', d: 0.5 },
    { p: 'C3', d: 0.5 },
    { p: 'F3', d: 0.5 },
    { p: 'Ab3', d: 0.5 },
    { p: 'G2', d: 0.5 },
    { p: 'D3', d: 0.5 },
    { p: 'G3', d: 0.5 },
    { p: 'B3', d: 0.5 },
  ],
};

const CHORUS_CM_WALKDOWN = {
  rh: [
    { p: ['C4', 'Eb4', 'G4'], d: 1 },
    { p: ['C4', 'Eb4', 'G4'], d: 1 },
    { p: ['C4', 'Eb4', 'F4'], d: 2 },
  ],
  lh: [
    { p: 'C3', d: 0.25 },
    { p: 'G3', d: 0.25 },
    { p: 'C4', d: 0.25 },
    { p: 'Eb4', d: 0.25 },
    { p: 'Bb2', d: 0.25 },
    { p: 'G3', d: 0.25 },
    { p: 'C4', d: 0.25 },
    { p: 'Eb4', d: 0.25 },
    { p: ['A2', 'F3', 'A3'], d: 2 },
  ],
};

const CHORUS_FM7 = {
  rh: [
    { p: ['C4', 'Eb4', 'F4', 'Ab4'], d: 1 },
    { p: ['C4', 'Eb4', 'F4', 'Ab4'], d: 1 },
    { p: ['C4', 'Eb4', 'F4', 'Ab4'], d: 1 },
    { p: ['C4', 'Eb4', 'F4', 'Ab4'], d: 1 },
  ],
  lh: [
    { p: 'F2', d: 0.5 },
    { p: 'C3', d: 0.5 },
    { p: 'F3', d: 0.5 },
    { p: 'Ab3', d: 0.5 },
    { p: 'F2', d: 0.5 },
    { p: 'C3', d: 0.5 },
    { p: 'F3', d: 1 },
  ],
};

const CHORUS_BB7 = {
  rh: [
    { p: ['D4', 'F4', 'Ab4', 'Bb4'], d: 1 },
    { p: ['D4', 'F4', 'Ab4', 'Bb4'], d: 1 },
    { p: ['D4', 'F4', 'Ab4', 'Bb4'], d: 1 },
    { p: ['D4', 'F4', 'Ab4', 'Bb4'], d: 1 },
  ],
  lh: [
    { p: 'Bb2', d: 0.5 },
    { p: 'F3', d: 0.5 },
    { p: 'Bb3', d: 0.5 },
    { p: 'D4', d: 0.5 },
    { p: 'Bb2', d: 0.5 },
    { p: 'F3', d: 0.5 },
    { p: 'Bb3', d: 1 },
  ],
};

const FINAL_B_E_BDS = {
  rh: [
    { p: ['D#4', 'F#4', 'B4'], d: 1 },
    { p: ['D#4', 'F#4', 'A4'], d: 1 },
    { p: ['E4', 'G#4', 'B4'], d: 1 },
    { p: ['D#4', 'F#4', 'B4'], d: 1 },
  ],
  lh: [
    { p: 'B2', d: 0.5 },
    { p: 'F#3', d: 0.5 },
    { p: 'B3', d: 1 },
    { p: ['E3', 'B3'], d: 1 },
    { p: ['D#3', 'B3'], d: 1 },
  ],
};

const FINAL_CSM_GSM = {
  rh: [
    { p: ['C#4', 'E4', 'G#4'], d: 1 },
    { p: ['C#4', 'E4', 'G#4'], d: 1 },
    { p: ['B3', 'D#4', 'G#4'], d: 1 },
    { p: ['B3', 'D#4', 'G#4'], d: 1 },
  ],
  lh: [
    { p: 'C#3', d: 0.5 },
    { p: 'G#3', d: 0.5 },
    { p: 'C#4', d: 0.5 },
    { p: 'G#3', d: 0.5 },
    { p: 'G#2', d: 0.5 },
    { p: 'D#3', d: 0.5 },
    { p: 'G#3', d: 1 },
  ],
};

const FINAL_FSM_GS7 = {
  rh: [
    { p: ['C#4', 'F#4', 'A4'], d: 1 },
    { p: ['C#4', 'F#4', 'A4'], d: 1 },
    { p: ['B#3', 'D#4', 'F#4', 'G#4'], d: 1 },
    { p: ['B#3', 'D#4', 'F#4', 'G#4'], d: 1 },
  ],
  lh: [
    { p: 'F#2', d: 0.5 },
    { p: 'C#3', d: 0.5 },
    { p: 'F#3', d: 0.5 },
    { p: 'A3', d: 0.5 },
    { p: 'G#2', d: 0.5 },
    { p: 'D#3', d: 0.5 },
    { p: 'G#3', d: 0.5 },
    { p: 'B#3', d: 0.5 },
  ],
};

const FINAL_CSM_WALKDOWN = {
  rh: [
    { p: ['C#4', 'E4', 'G#4'], d: 1 },
    { p: ['C#4', 'E4', 'G#4'], d: 1 },
    { p: ['C#4', 'E4', 'F#4'], d: 2 },
  ],
  lh: [
    { p: 'C#3', d: 0.25 },
    { p: 'G#3', d: 0.25 },
    { p: 'C#4', d: 0.25 },
    { p: 'E4', d: 0.25 },
    { p: 'B2', d: 0.25 },
    { p: 'G#3', d: 0.25 },
    { p: 'C#4', d: 0.25 },
    { p: 'E4', d: 0.25 },
    { p: ['A#2', 'F#3', 'A#3'], d: 2 },
  ],
};

const FINAL_FSM7 = {
  rh: [
    { p: ['C#4', 'E4', 'F#4', 'A4'], d: 1 },
    { p: ['C#4', 'E4', 'F#4', 'A4'], d: 1 },
    { p: ['C#4', 'E4', 'F#4', 'A4'], d: 1 },
    { p: ['C#4', 'E4', 'F#4', 'A4'], d: 1 },
  ],
  lh: [
    { p: 'F#2', d: 0.5 },
    { p: 'C#3', d: 0.5 },
    { p: 'F#3', d: 0.5 },
    { p: 'A3', d: 0.5 },
    { p: 'F#2', d: 0.5 },
    { p: 'C#3', d: 0.5 },
    { p: 'F#3', d: 1 },
  ],
};

const FINAL_B7 = {
  rh: [
    { p: ['D#4', 'F#4', 'A4', 'B4'], d: 1 },
    { p: ['D#4', 'F#4', 'A4', 'B4'], d: 1 },
    { p: ['D#4', 'F#4', 'A4', 'B4'], d: 1 },
    { p: ['D#4', 'F#4', 'A4', 'B4'], d: 1 },
  ],
  lh: [
    { p: 'B2', d: 0.5 },
    { p: 'F#3', d: 0.5 },
    { p: 'B3', d: 0.5 },
    { p: 'D#4', d: 0.5 },
    { p: 'B2', d: 0.5 },
    { p: 'F#3', d: 0.5 },
    { p: 'B3', d: 1 },
  ],
};

const OUTRO_E_RESOLVE = {
  rh: [{ p: ['G#3', 'B3', 'E4'], d: 4 }],
  lh: [{ p: ['E2', 'B2', 'E3'], d: 4 }],
};

const ORIGINAL_PIANO_OVERRIDES = {
  6: VERSE_BB_EB_BBD,
  7: VERSE_CM7_GM,
  10: VERSE_BB_EB_BBD,
  11: VERSE_CM_GM,
  14: CHORUS_BB_EB_BBD,
  15: CHORUS_CM_GM,
  18: CHORUS_BB_EB_BBD,
  19: CHORUS_CM_GM,
  20: CHORUS_FM_G7,
  21: CHORUS_CM_WALKDOWN,
  22: CHORUS_FM7,
  23: CHORUS_BB7,
  29: VERSE_BB_EB_BBD,
  30: VERSE_CM7_GM,
  33: VERSE_BB_EB_BBD,
  34: VERSE_CM_GM,
  44: FINAL_B_E_BDS,
  45: FINAL_CSM_GSM,
  48: FINAL_B_E_BDS,
  49: FINAL_CSM_GSM,
  50: FINAL_FSM_GS7,
  51: FINAL_CSM_WALKDOWN,
  52: FINAL_FSM7,
  53: FINAL_B7,
  59: OUTRO_E_RESOLVE,
};

function main() {
  const solo = JSON.parse(fs.readFileSync(SOLO_BACKUP, 'utf8'));
  const v3 = parseMidiNotes(V3_MIDI);
  const totalMeasures = solo.measures.length;

  const voiceByMeasure = buildVoiceMeasures(v3.tracks[0], totalMeasures);

  const outMeasures = solo.measures.map((m, idx) => {
    const mNum = m.number;
    const clone = structuredClone(m);
    const vocal = voiceByMeasure[idx];
    let piano = clone.parts.piano;

    if (ORIGINAL_PIANO_OVERRIDES[mNum]) {
      piano = structuredClone(ORIGINAL_PIANO_OVERRIDES[mNum]);
    } else if (ACCOMP_MEASURES.has(mNum)) {
      piano = {
        rh: buildPianoHandMeasure(v3.tracks[1], mNum),
        lh: buildPianoHandMeasure(v3.tracks[2], mNum),
      };
    } else if (mNum === 4) {
      // Strip the 2 vocal pickup 16ths ("爱上") from the end of solo Intro m.4
      piano = {
        rh: [{ p: 'Bb3', d: 3 }, { p: null, d: 1 }],
        lh: piano.lh,
      };
    } else if (mNum === 27) {
      // Strip the 2 vocal pickup 16ths ("再见") from the end of solo Interlude m.27
      const rh = piano.rh.slice(0, -2);
      rh.push({ p: null, d: 0.5 });
      piano = { rh, lh: piano.lh };
    }

    if (CHORDS_BY_MEASURE[mNum]) {
      clone.chords = CHORDS_BY_MEASURE[mNum];
    }
    clone.parts = { vocal, piano };
    return clone;
  });

  const out = { page: 1, measures: outMeasures };
  fs.writeFileSync(OUT_MEASURES, JSON.stringify(out, null, 2) + '\n', 'utf8');
  console.log(`Wrote ${OUT_MEASURES} (${outMeasures.length} measures, Voice + Piano Accompaniment).`);
}

main();
