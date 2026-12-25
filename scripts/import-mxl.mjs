import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const REHEARSALS = {
  1: 'Intro',
  5: 'Verse 1',
  13: 'Chorus 1',
  24: 'Interlude',
  28: 'Verse 2',
  36: 'Bridge',
  41: 'Modulation',
  43: 'Final Chorus',
  54: 'Outro',
};

const SECTION_DYNAMICS = {
  1: 'mp',
  5: 'mf',
  13: 'f',
  24: 'mf',
  28: 'mf',
  36: 'f',
  41: 'f',
  43: 'f',
  54: 'mp',
};

function formatPitch(step, alter, octave) {
  let acc = '';
  if (alter === 1) acc = '#';
  else if (alter === -1) acc = 'b';
  else if (alter === 2) acc = '##';
  else if (alter === -2) acc = 'bb';
  return `${step}${acc}${octave}`;
}

function parseVoiceNotes(noteBlocks, divisions) {
  const events = [];
  for (const nb of noteBlocks) {
    if (nb.includes('<grace')) continue;
    const isChord = nb.includes('<chord/>') || nb.includes('<chord ');
    const isRest = nb.includes('<rest');
    const durMatch = nb.match(/<duration>(\d+)<\/duration>/);
    const durTicks = durMatch ? parseInt(durMatch[1], 10) : 0;
    if (durTicks <= 0) continue;

    const d = Number((durTicks / divisions).toFixed(6));

    const hasTieStart = /<tie\s+type="start"/.test(nb);
    const hasTieStop = /<tie\s+type="stop"/.test(nb);
    const tie = hasTieStart && hasTieStop ? 'continue' : hasTieStart ? 'start' : hasTieStop ? 'stop' : null;

    if (isRest) {
      events.push({ p: null, d });
      continue;
    }

    const step = nb.match(/<step>([^<]+)<\/step>/)?.[1];
    const alterStr = nb.match(/<alter>(-?\d+)<\/alter>/)?.[1];
    const alter = alterStr ? parseInt(alterStr, 10) : 0;
    const octave = parseInt(nb.match(/<octave>(-?\d+)<\/octave>/)?.[1] || '4', 10);
    if (!step) continue;

    const pitchStr = formatPitch(step, alter, octave);

    if (isChord && events.length > 0) {
      const prev = events[events.length - 1];
      if (prev.p == null) {
        prev.p = pitchStr;
      } else if (Array.isArray(prev.p)) {
        if (!prev.p.includes(pitchStr)) prev.p.push(pitchStr);
      } else if (prev.p !== pitchStr) {
        prev.p = [prev.p, pitchStr];
      }
      // Preserve tie if any note in chord ties (only if prev didn't already have a stronger tie)
      if (tie && !prev.tie) prev.tie = tie;
      else if (tie && prev.tie && tie !== prev.tie) prev.tie = 'continue';
    } else {
      const ev = { p: pitchStr, d };
      if (tie) ev.tie = tie;
      events.push(ev);
    }
  }
  return events;
}

function importScoreXml(xmlPath, outPath) {
  const xml = fs.readFileSync(xmlPath, 'utf8');
  const measureMatches = [...xml.matchAll(/<measure number="([^"]+)"[^>]*>([\s\S]*?)<\/measure>/g)];

  let divisions = 24;
  const measures = [];

  for (let i = 0; i < measureMatches.length; i++) {
    const [, numStr, body] = measureMatches[i];
    const number = parseInt(numStr, 10);

    const divMatch = body.match(/<divisions>(\d+)<\/divisions>/);
    if (divMatch) divisions = parseInt(divMatch[1], 10);

    // Group notes by (staff, voice)
    const byStaffVoice = new Map();
    for (const nm of body.matchAll(/<note[^>]*>([\s\S]*?)<\/note>/g)) {
      const nb = nm[1];
      const staff = nb.match(/<staff>(\d+)<\/staff>/)?.[1] || '1';
      const voice = nb.match(/<voice>(\d+)<\/voice>/)?.[1] || '1';
      const key = `${staff}:${voice}`;
      if (!byStaffVoice.has(key)) byStaffVoice.set(key, []);
      byStaffVoice.get(key).push(nb);
    }

    const rhBlocks = byStaffVoice.get('1:1') || [];
    const rh2Blocks = byStaffVoice.get('1:2') || [];
    const lhBlocks = byStaffVoice.get('2:5') || byStaffVoice.get('2:2') || [];

    const rh = parseVoiceNotes(rhBlocks, divisions);
    const rh2 = rh2Blocks.length > 0 ? parseVoiceNotes(rh2Blocks, divisions) : null;
    const lh = parseVoiceNotes(lhBlocks, divisions);

    // Apply section dynamic to first pitched RH event
    const secDyn = SECTION_DYNAMICS[number];
    if (secDyn && rh.length > 0) {
      const firstNote = rh.find((ev) => ev.p != null);
      if (firstNote) firstNote.dyn = secDyn;
    }

    const m = { number };

    if (REHEARSALS[number]) {
      m.rehearsal = REHEARSALS[number];
    }

    if (number === 1) {
      m.tempo = 70;
    }

    // Mid-score key signature change
    if (number > 1) {
      const kfMatch = body.match(/<fifths>(-?\d+)<\/fifths>/);
      if (kfMatch) {
        m.keyFifths = parseInt(kfMatch[1], 10);
      }
    }

    if (i === measureMatches.length - 1) {
      m.barline = { right: 'final' };
    }

    const pianoPart = { rh, lh };
    if (rh2 && rh2.length > 0) pianoPart.rh2 = rh2;

    m.parts = { piano: pianoPart };
    measures.push(m);
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify({ page: 1, measures }, null, 2) + '\n', 'utf8');
  console.log(`Imported ${measures.length} measures -> ${path.relative(ROOT_DIR, outPath)}`);
}

const xmlPath = path.join(ROOT_DIR, 'reference', 'sui-yue-ru-ge', 'score.xml');
const outPath = path.join(ROOT_DIR, 'data', 'sui-yue-ru-ge', 'measures.json');
importScoreXml(xmlPath, outPath);
