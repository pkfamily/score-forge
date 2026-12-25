import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

function extractGpifFromZip(gpPath) {
  const buf = fs.readFileSync(gpPath);
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error(`Invalid .gp ZIP archive: ${gpPath}`);
  const cdCount = buf.readUInt16LE(eocd + 10);
  let cdOff = buf.readUInt32LE(eocd + 16);

  for (let i = 0; i < cdCount; i++) {
    const sig = buf.readUInt32LE(cdOff);
    if (sig !== 0x02014b50) break;
    const method = buf.readUInt16LE(cdOff + 10);
    const compSize = buf.readUInt32LE(cdOff + 20);
    const nameLen = buf.readUInt16LE(cdOff + 28);
    const extraLen = buf.readUInt16LE(cdOff + 30);
    const commentLen = buf.readUInt16LE(cdOff + 32);
    const lfhOff = buf.readUInt32LE(cdOff + 42);
    const name = buf.toString('utf8', cdOff + 46, cdOff + 46 + nameLen);
    cdOff += 46 + nameLen + extraLen + commentLen;

    if (name === 'Content/score.gpif') {
      const lNameLen = buf.readUInt16LE(lfhOff + 26);
      const lExtraLen = buf.readUInt16LE(lfhOff + 28);
      const dataStart = lfhOff + 30 + lNameLen + lExtraLen;
      const comp = buf.subarray(dataStart, dataStart + compSize);
      return (method === 8 ? zlib.inflateRawSync(comp) : comp).toString('utf8');
    }
  }
  throw new Error(`Content/score.gpif not found in ${gpPath}`);
}

function getSection(xml, tag, childTag) {
  const startMarker = `<${tag}><${childTag}`;
  const s = xml.indexOf(startMarker);
  if (s < 0) return '';
  const e = xml.indexOf(`</${tag}>`, s);
  return xml.slice(s, e + tag.length + 3);
}

function unCdata(str) {
  if (!str) return '';
  return str.replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, '').trim();
}

const SHARP_SPELLING = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_SPELLING = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

function midiToPitchStr(midi, preferFlats = false) {
  const pc = ((midi % 12) + 12) % 12;
  const oct = Math.floor(midi / 12) - 1;
  return (preferFlats ? FLAT_SPELLING[pc] : SHARP_SPELLING[pc]) + oct;
}

const NOTE_VALUE_BEATS = {
  Whole: 4,
  Half: 2,
  Quarter: 1,
  Eighth: 0.5,
  '16th': 0.25,
  '32nd': 0.125,
  '64th': 0.0625,
};

function mapDrumArticulation(artName, artMidi) {
  const n = (artName || '').toLowerCase();
  if (n.includes('kick') || artMidi === 35 || artMidi === 36) return 'kick';
  if (n.includes('side stick') || artMidi === 37) return 'sidestick';
  if (n.includes('rim')) return 'rim';
  if (n.includes('snare') || artMidi === 38 || artMidi === 40) return 'snare';
  if (n.includes('pedal hi-hat') || artMidi === 44) return 'hihat-pedal';
  if (n.includes('hi-hat (open)') || n.includes('hi-hat (half)') || artMidi === 46 || artMidi === 92) return 'hihat-open';
  if (n.includes('hi-hat') || artMidi === 42) return 'hihat';
  if (n.includes('china') || artMidi === 52) return 'china';
  if (n.includes('splash') || artMidi === 55) return 'splash';
  if (n.includes('crash') || artMidi === 49 || artMidi === 57) return 'crash';
  if (n.includes('ride') || artMidi === 51 || artMidi === 53 || artMidi === 59) return 'ride';
  if (n.includes('high tom') || n.includes('high floor tom') && artMidi === 50 || artMidi === 48 || artMidi === 50) return 'tom-high';
  if (n.includes('mid tom') || artMidi === 47 || artMidi === 45) return 'tom-mid';
  if (n.includes('low') && n.includes('tom') || artMidi === 43 || artMidi === 41) return 'tom-low';
  if (n.includes('surdo') || artMidi === 86 || artMidi === 87) return 'tom-low';
  return 'snare';
}

function mapDynamic(dyn) {
  if (!dyn) return null;
  const d = dyn.toLowerCase();
  if (['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff'].includes(d)) {
    if (d === 'ppp') return 'pp';
    if (d === 'fff') return 'ff';
    return d;
  }
  return null;
}

function parseGpif(xml) {
  // 1. Tracks
  const tracksSec = getSection(xml, 'Tracks', 'Track');
  const trackMatches = tracksSec.match(/<Track id="\d+">[\s\S]*?<\/Track>/g) || [];
  const tracks = new Map();
  for (const tm of trackMatches) {
    const id = Number(tm.match(/<Track id="(\d+)">/)[1]);
    const nameM = tm.match(/<Name>([\s\S]*?)<\/Name>/);
    const name = nameM ? unCdata(nameM[1]) : `Track ${id}`;
    const tuningM = tm.match(/name="Tuning">[\s\S]*?<Pitches>([\d\s]+)<\/Pitches>/);
    const tuning = tuningM ? tuningM[1].trim().split(/\s+/).map(Number) : [];
    const arts = [];
    const artMatches = tm.match(/<Articulation>[\s\S]*?<\/Articulation>/g) || [];
    for (const am of artMatches) {
      const aNameM = am.match(/<Name>([\s\S]*?)<\/Name>/);
      const aMidiM = am.match(/<InputMidiNumbers>(\d+)/);
      arts.push({
        name: aNameM ? unCdata(aNameM[1]) : '',
        midi: aMidiM ? Number(aMidiM[1]) : 0,
      });
    }
    tracks.set(id, { id, name, tuning, arts });
  }

  // 2. Rhythms
  const rhythmsSec = getSection(xml, 'Rhythms', 'Rhythm');
  const rhythms = new Map();
  for (const rm of rhythmsSec.match(/<Rhythm id="\d+">[\s\S]*?<\/Rhythm>/g) || []) {
    const id = Number(rm.match(/<Rhythm id="(\d+)">/)[1]);
    const nv = (rm.match(/<NoteValue>([^<]+)<\/NoteValue>/) || [])[1] || 'Quarter';
    const dotM = rm.match(/<AugmentationDot count="(\d+)"\/>/);
    const dots = dotM ? Number(dotM[1]) : 0;
    const tupM = rm.match(/<PrimaryTuplet num="(\d+)" den="(\d+)"\/>/);
    let beats = NOTE_VALUE_BEATS[nv] ?? 1;
    if (dots === 1) beats *= 1.5;
    else if (dots === 2) beats *= 1.75;
    if (tupM) {
      beats = (beats * Number(tupM[2])) / Number(tupM[1]);
    }
    rhythms.set(id, { id, nv, dots, beats });
  }

  // 3. Notes
  const notesSec = getSection(xml, 'Notes', 'Note');
  const notes = new Map();
  for (const nm of notesSec.match(/<Note id="\d+">[\s\S]*?<\/Note>/g) || []) {
    const id = Number(nm.match(/<Note id="(\d+)">/)[1]);
    const midiM = nm.match(/name="Midi"><Number>(\d+)<\/Number>/);
    const strM = nm.match(/name="String"><String>(\d+)<\/String>/);
    const fretM = nm.match(/name="Fret"><Fret>(\d+)<\/Fret>/);
    const artM = nm.match(/<InstrumentArticulation>(\d+)<\/InstrumentArticulation>/);
    const tieM = nm.match(/<Tie origin="(true|false)" destination="(true|false)"\/>/);
    const ghostM = nm.includes('<AntiAccent>') || nm.includes('name="Muted"');
    const pmM = nm.includes('name="PalmMuted"');
    const tieOrigin = tieM ? tieM[1] === 'true' : false;
    const tieDest = tieM ? tieM[2] === 'true' : false;
    let tie = null;
    if (tieOrigin && tieDest) tie = 'continue';
    else if (tieOrigin) tie = 'start';
    else if (tieDest) tie = 'stop';

    notes.set(id, {
      id,
      midi: midiM ? Number(midiM[1]) : null,
      gpString: strM ? Number(strM[1]) : null,
      fret: fretM ? Number(fretM[1]) : null,
      art: artM ? Number(artM[1]) : 0,
      tie,
      muted: ghostM,
      palmMuted: pmM,
    });
  }

  // 4. Beats
  const beatsSec = getSection(xml, 'Beats', 'Beat');
  const beats = new Map();
  for (const bm of beatsSec.match(/<Beat id="\d+">[\s\S]*?<\/Beat>/g) || []) {
    const id = Number(bm.match(/<Beat id="(\d+)">/)[1]);
    const rRef = Number((bm.match(/<Rhythm ref="(\d+)"\/>/) || [])[1]);
    const dynM = bm.match(/<Dynamic>([^<]+)<\/Dynamic>/);
    const notesM = bm.match(/<Notes>([\d\s]+)<\/Notes>/);
    const noteIds = notesM ? notesM[1].trim().split(/\s+/).map(Number) : [];
    const grace = bm.includes('<GraceNotes>');
    beats.set(id, {
      id,
      rhythmId: rRef,
      dyn: dynM ? mapDynamic(dynM[1]) : null,
      noteIds,
      grace,
    });
  }

  // 5. Voices
  const voicesSec = getSection(xml, 'Voices', 'Voice');
  const voices = new Map();
  for (const vm of voicesSec.match(/<Voice id="\d+">[\s\S]*?<\/Voice>/g) || []) {
    const id = Number(vm.match(/<Voice id="(\d+)">/)[1]);
    const beatsM = vm.match(/<Beats>([\d\s]+)<\/Beats>/);
    const beatIds = beatsM ? beatsM[1].trim().split(/\s+/).map(Number) : [];
    voices.set(id, { id, beatIds });
  }

  // 6. Bars
  const barsSec = getSection(xml, 'Bars', 'Bar');
  const bars = new Map();
  for (const brm of barsSec.match(/<Bar id="\d+">[\s\S]*?<\/Bar>/g) || []) {
    const id = Number(brm.match(/<Bar id="(\d+)">/)[1]);
    const vM = brm.match(/<Voices>([^<]+)<\/Voices>/);
    const voiceIds = vM
      ? vM[1].trim().split(/\s+/).map(Number).filter((v) => v >= 0)
      : [];
    bars.set(id, { id, voiceIds });
  }

  // 7. MasterBars
  const mbSec = getSection(xml, 'MasterBars', 'MasterBar');
  const masterBars = [];
  for (const mbm of mbSec.match(/<MasterBar>[\s\S]*?<\/MasterBar>/g) || []) {
    const timeM = mbm.match(/<Time>(\d+)\/(\d+)<\/Time>/);
    const barsM = mbm.match(/<Bars>([\d\s-]+)<\/Bars>/);
    const secTextM = mbm.match(/<Section>[\s\S]*?<Text>([\s\S]*?)<\/Text>/);
    const secLetM = mbm.match(/<Section>[\s\S]*?<Letter>([\s\S]*?)<\/Letter>/);
    const rehearsal = secTextM ? unCdata(secTextM[1]) : secLetM ? unCdata(secLetM[1]) : null;
    masterBars.push({
      beats: timeM ? Number(timeM[1]) : 4,
      beatType: timeM ? Number(timeM[2]) : 4,
      barIds: barsM ? barsM[1].trim().split(/\s+/).map(Number) : [],
      rehearsal: rehearsal || null,
    });
  }

  return { tracks, rhythms, notes, beats, voices, bars, masterBars };
}

function roundBeats(val) {
  return Math.round(val * 10000) / 10000;
}

function extractVoiceEvents(gp, barId, track, { isPercussion, preferFlats, keepTab, octaveShiftWritten = 0, transposeSemitones = 0 }) {
  if (barId == null || barId < 0) return null;
  const bar = gp.bars.get(barId);
  if (!bar || bar.voiceIds.length === 0) return null;
  const voice = gp.voices.get(bar.voiceIds[0]);
  if (!voice || voice.beatIds.length === 0) return null;

  const events = [];
  let hasAnySound = false;
  let sumBeats = 0;

  for (const bId of voice.beatIds) {
    const beat = gp.beats.get(bId);
    if (!beat || beat.grace) continue;
    const rhy = gp.rhythms.get(beat.rhythmId);
    const d = roundBeats(rhy ? rhy.beats : 1);
    sumBeats += d;

    if (beat.noteIds.length === 0) {
      if (isPercussion) events.push({ hits: null, d });
      else events.push({ p: null, d });
      continue;
    }

    if (isPercussion) {
      const hits = [];
      for (const nId of beat.noteIds) {
        const n = gp.notes.get(nId);
        if (!n) continue;
        const artObj = track.arts[n.art] || { name: '', midi: 0 };
        const mapped = mapDrumArticulation(artObj.name, artObj.midi);
        if (!hits.includes(mapped)) hits.push(mapped);
      }
      if (hits.length > 0) hasAnySound = true;
      events.push({ hits: hits.length > 0 ? hits : null, d });
    } else {
      const pitchItems = [];
      let tieVal = null;
      let palmMuted = false;

      for (const nId of beat.noteIds) {
        const n = gp.notes.get(nId);
        if (!n || n.midi == null) continue;
        const writtenMidi = n.midi + transposeSemitones + octaveShiftWritten * 12;
        const pStr = midiToPitchStr(writtenMidi, preferFlats);
        const tabEntry =
          keepTab && n.gpString != null && n.fret != null && track.tuning.length > 0
            ? { string: track.tuning.length - n.gpString, fret: n.fret }
            : null;
        pitchItems.push({ midi: writtenMidi, pStr, tab: tabEntry });
        if (n.tie) {
          if (tieVal == null) tieVal = n.tie;
          else if (tieVal !== n.tie) tieVal = 'continue';
        }
        if (n.palmMuted) palmMuted = true;
      }

      if (pitchItems.length === 0) {
        events.push({ p: null, d });
        continue;
      }

      hasAnySound = true;
      // Deduplicate identical pitches in a chord, sorted low-to-high
      pitchItems.sort((a, b) => a.midi - b.midi);
      const unique = [];
      for (const item of pitchItems) {
        if (!unique.some((u) => u.midi === item.midi)) unique.push(item);
      }

      const ev = {
        p: unique.length === 1 ? unique[0].pStr : unique.map((u) => u.pStr),
        d,
      };
      if (tieVal) ev.tie = tieVal;
      if (palmMuted) ev.tech = 'pm';
      if (keepTab && unique.every((u) => u.tab != null)) {
        ev.tab = unique.map((u) => u.tab);
      }
      events.push(ev);
    }
  }

  if (!hasAnySound) return 'rest';

  // Normalize measure beat sum to 4.0 if slightly short (GP trailing implicit rest)
  const diff = roundBeats(4 - sumBeats);
  if (diff > 0.02) {
    if (isPercussion) events.push({ hits: null, d: diff });
    else events.push({ p: null, d: diff });
  } else if (diff < -0.02) {
    // Trim excess from last event if GP beat overflowed slightly
    const last = events[events.length - 1];
    if (last && last.d + diff > 0.05) {
      last.d = roundBeats(last.d + diff);
    }
  }

  return events;
}

function inspectGp(gpPath) {
  const xml = extractGpifFromZip(gpPath);
  const gp = parseGpif(xml);

  console.log(`Inspecting: ${gpPath}`);
  console.log(`MasterBars: ${gp.masterBars.length}`);
  console.log('\nTracks:');
  for (const [id, t] of gp.tracks.entries()) {
    const tuningStr = t.tuning.length
      ? `tuning=[${t.tuning.map((m) => midiToPitchStr(m)).join(' ')}]`
      : 'no tuning';
    const artStr = t.arts.length ? `, articulations=${t.arts.length}` : '';
    console.log(`  [${id}] ${t.name} (${tuningStr}${artStr})`);
  }

  const pcCounts = Array(12).fill(0);
  for (const n of gp.notes.values()) {
    if (n.midi != null) pcCounts[n.midi % 12]++;
  }
  console.log('\nPitch-class histogram (C..B):');
  console.log('  ' + SHARP_SPELLING.map((name, i) => `${name}:${pcCounts[i]}`).join('  '));

  for (const [id, t] of gp.tracks.entries()) {
    if (t.arts.length <= 1) continue;
    const used = new Map();
    for (const mb of gp.masterBars) {
      const bar = gp.bars.get(mb.barIds[id]);
      if (!bar) continue;
      for (const vId of bar.voiceIds) {
        const v = gp.voices.get(vId);
        if (!v) continue;
        for (const bId of v.beatIds) {
          const b = gp.beats.get(bId);
          if (!b) continue;
          for (const nId of b.noteIds) {
            const n = gp.notes.get(nId);
            if (!n || n.art == null) continue;
            const art = t.arts[n.art] || { name: `art#${n.art}`, midi: 0 };
            const key = `[${n.art}] ${art.name} (midi ${art.midi}) -> ${mapDrumArticulation(art.name, art.midi)}`;
            used.set(key, (used.get(key) || 0) + 1);
          }
        }
      }
    }
    if (used.size > 0) {
      console.log(`\nDrum articulations used in Track ${id} (${t.name}):`);
      for (const [k, v] of used.entries()) console.log(`  ${k}: ${v}`);
    }
  }
}

function main() {
  const args = process.argv.slice(2);
  const inspectIdx = args.indexOf('--inspect');
  if (inspectIdx >= 0) {
    const target = args[inspectIdx + 1];
    if (!target) {
      console.error('Usage: node scripts/import-gp.mjs --inspect <path-to-file.gp>');
      process.exit(1);
    }
    inspectGp(path.resolve(process.cwd(), target));
    return;
  }

  const gpPath = path.join(ROOT_DIR, 'reference', 'damocles', 'damocles.gp');
  const outDir = path.join(ROOT_DIR, 'data', 'damocles');
  fs.mkdirSync(outDir, { recursive: true });

  const xml = extractGpifFromZip(gpPath);
  const gp = parseGpif(xml);

  // Inspect pitch-class histogram to confirm true key
  const pcCounts = Array(12).fill(0);
  for (const n of gp.notes.values()) {
    if (n.midi != null) pcCounts[n.midi % 12]++;
  }
  console.log('Pitch-class histogram (C..B):');
  console.log(
    SHARP_SPELLING.map((name, i) => `${name}:${pcCounts[i]}`).join('  ')
  );

  // Inspect drum articulations actually used in Track 6
  const t6 = gp.tracks.get(6);
  const usedDrums = new Map();
  for (const mb of gp.masterBars) {
    const bar = gp.bars.get(mb.barIds[6]);
    if (!bar) continue;
    for (const vId of bar.voiceIds) {
      const v = gp.voices.get(vId);
      if (!v) continue;
      for (const bId of v.beatIds) {
        const b = gp.beats.get(bId);
        if (!b) continue;
        for (const nId of b.noteIds) {
          const n = gp.notes.get(nId);
          if (!n) continue;
          const art = t6.arts[n.art] || { name: `art#${n.art}`, midi: 0 };
          const key = `[${n.art}] ${art.name} (midi ${art.midi}) -> ${mapDrumArticulation(art.name, art.midi)}`;
          usedDrums.set(key, (usedDrums.get(key) || 0) + 1);
        }
      }
    }
  }
  console.log('\nDrum articulations used in Damocles:');
  for (const [k, v] of usedDrums.entries()) console.log(`  ${k}: ${v}`);

  // B major / G# minor uses sharps (5 sharps: F#, C#, G#, D#, A#)
  const preferFlats = false;

  const measures = [];
  for (let i = 0; i < gp.masterBars.length; i++) {
    const mb = gp.masterBars[i];
    const mNum = i + 1;

    const leadVox = extractVoiceEvents(gp, mb.barIds[0], gp.tracks.get(0), {
      isPercussion: false,
      preferFlats,
      keepTab: false,
    });
    const backVox = extractVoiceEvents(gp, mb.barIds[1], gp.tracks.get(1), {
      isPercussion: false,
      preferFlats,
      keepTab: false,
    });

    let vocals;
    if (leadVox === 'rest' && (backVox === 'rest' || !backVox)) {
      vocals = 'rest';
    } else if (backVox && backVox !== 'rest') {
      vocals = {
        v1: leadVox === 'rest' || !leadVox ? [{ p: null, d: 4 }] : leadVox,
        v2: backVox,
      };
    } else {
      vocals = leadVox || 'rest';
    }

    const piano = extractVoiceEvents(gp, mb.barIds[5], gp.tracks.get(5), {
      isPercussion: false,
      preferFlats,
      keepTab: false,
    }) || 'rest';

    // Guitar written pitch is +1 octave above sounding pitch (treble-8vb).
    // Source GP8 Track 3 (Clean Guitar) was tabbed 3 semitones flat (Eb major instead of F# major,
    // missing Capo 3 / +3 shift), so transpose +3 semitones and let build-score.mjs solve playable
    // 7-string Drop G# tab fingerings.
    const guitarClean = extractVoiceEvents(gp, mb.barIds[3], gp.tracks.get(3), {
      isPercussion: false,
      preferFlats,
      keepTab: false,
      octaveShiftWritten: 1,
      transposeSemitones: 3,
    }) || 'rest';

    const guitarDist = extractVoiceEvents(gp, mb.barIds[2], gp.tracks.get(2), {
      isPercussion: false,
      preferFlats,
      keepTab: true,
      octaveShiftWritten: 1,
    }) || 'rest';

    // Bass written pitch is +1 octave above sounding pitch (bass-8vb)
    const bass = extractVoiceEvents(gp, mb.barIds[4], gp.tracks.get(4), {
      isPercussion: false,
      preferFlats,
      keepTab: true,
      octaveShiftWritten: 1,
    }) || 'rest';

    const drums = extractVoiceEvents(gp, mb.barIds[6], gp.tracks.get(6), {
      isPercussion: true,
      preferFlats,
      keepTab: false,
    }) || 'rest';

    const mObj = {
      number: mNum,
      parts: {
        vocals,
        piano,
        guitarClean,
        guitarDist,
        bass,
        drums,
      },
    };
    if (mb.rehearsal) mObj.rehearsal = mb.rehearsal;
    if (mNum === 1) mObj.tempo = 156;
    measures.push(mObj);
  }

  const outPath = path.join(outDir, 'measures.json');
  fs.writeFileSync(outPath, JSON.stringify({ page: 1, measures }, null, 2), 'utf8');
  console.log(`\nWrote ${measures.length} measures to ${outPath}`);
}

main();
