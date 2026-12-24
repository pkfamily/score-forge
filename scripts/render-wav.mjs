import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '..', 'output');

const SR = 22050;

function midiToFreq(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

let seed = 1234567;
function rand() {
  seed = (seed * 16807) % 2147483647;
  return (seed / 2147483647) * 2 - 1;
}

const SAX_HARMONICS = [1.0, 0.78, 0.62, 0.42, 0.30, 0.18, 0.11, 0.06, 0.03];
const PIANO_HARMONICS = [1.0, 0.56, 0.32, 0.19, 0.11, 0.06, 0.035];
const CLEAN_GUITAR_HARMONICS = [1.0, 0.64, 0.40, 0.24, 0.14, 0.075, 0.035];

function addSax(buf, fullMix, totalSamples, secPerBeat, note) {
  const startIdx = Math.floor(note.startBeat * secPerBeat * SR);
  const durSec = Math.max(0.06, note.durationBeats * secPerBeat);
  const len = Math.floor((durSec + 0.11) * SR);
  const freq = midiToFreq(note.midi);
  const vel = Math.max(0.15, (note.velocity || 85) / 127);
  const gain = 0.25 * vel;
  const nyquistLimit = SR * 0.45;
  const regRoll = freq > 700 ? Math.max(0.45, 700 / freq) : 1.0;

  let phase = 0;
  let prevNoise = 0;

  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= totalSamples) continue;
    const t = i / SR;

    const att = Math.min(1, t / 0.028);
    const rel = t > durSec ? Math.max(0, 1 - (t - durSec) / 0.09) : 1;
    const env = att * rel;

    const scoop = 1 - 0.011 * Math.exp(-t * 48);
    const vibRamp = Math.min(1, Math.max(0, (t - 0.14) / 0.22));
    const vibLfo = Math.sin(2 * Math.PI * 5.4 * t);
    const instFreq = freq * scoop * (1 + vibLfo * 0.0055 * vibRamp);
    phase += (2 * Math.PI * instFreq) / SR;

    const bright = (0.58 + 0.42 * vel) * (0.88 + 0.24 * Math.exp(-t * 9)) * regRoll;

    let sum = 0;
    let norm = 0;
    for (let h = 1; h <= SAX_HARMONICS.length; h++) {
      if (instFreq * h >= nyquistLimit) break;
      const tilt = h === 1 ? 1 : Math.pow(bright, (h - 1) * 0.35);
      const amp = SAX_HARMONICS[h - 1] * tilt;
      sum += Math.sin(phase * h) * amp;
      norm += amp;
    }
    let s = norm > 0 ? sum / (norm * 0.72) : 0;
    s = Math.tanh(s * 1.45) / Math.tanh(1.45);

    const n = rand();
    const hpNoise = n - prevNoise;
    prevNoise = n;
    const breathAmt = 0.018 + 0.055 * Math.exp(-t * 32);
    s += hpNoise * breathAmt;

    const trem = 1 + vibLfo * 0.045 * vibRamp;
    const val = s * gain * env * trem;
    buf[idx] += val;
    fullMix[idx] += val;
  }
}

function addPiano(buf, fullMix, totalSamples, secPerBeat, note) {
  const startIdx = Math.floor(note.startBeat * secPerBeat * SR);
  const durSec = Math.max(0.08, note.durationBeats * secPerBeat);
  const tailSec = Math.min(0.45, Math.max(0.16, 0.38 - (note.midi - 40) * 0.004));
  const len = Math.floor((durSec + tailSec) * SR);
  const freq = midiToFreq(note.midi);
  const vel = Math.max(0.18, (note.velocity || 86) / 127);
  const nyquistLimit = SR * 0.45;
  // Slightly gentler gain on dense chords + warm register balance
  const regGain = note.midi < 48 ? 0.24 : note.midi > 76 ? 0.16 : 0.20;
  const gain = regGain * vel;
  const baseDecay = 1.15 + Math.max(0, (note.midi - 48) * 0.045);

  const w0 = (2 * Math.PI * freq) / SR;
  const inharm = 0.00022;

  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= totalSamples) continue;
    const t = i / SR;

    const att = Math.min(1, t / 0.006);
    const rel = t > durSec ? Math.exp(-(t - durSec) / (tailSec * 0.36)) : 1;

    let sum = 0;
    let norm = 0;
    for (let h = 1; h <= PIANO_HARMONICS.length; h++) {
      if (freq * h >= nyquistLimit) break;
      const stretch = Math.sqrt(1 + inharm * h * h);
      const hDecay = Math.exp(-t * baseDecay * (0.7 + h * 0.42));
      const amp = PIANO_HARMONICS[h - 1] * hDecay;
      sum += Math.sin(w0 * h * stretch * i) * amp;
      norm += PIANO_HARMONICS[h - 1];
    }

    // Subtle soft-felt hammer transient on note onset
    const hammer = t < 0.015 ? rand() * 0.055 * Math.exp(-t * 240) : 0;
    const s = (norm > 0 ? sum / (norm * 0.78) : 0) + hammer;
    const val = s * gain * att * rel;
    buf[idx] += val;
    fullMix[idx] += val;
  }
}

function addCleanGuitar(buf, fullMix, totalSamples, secPerBeat, note) {
  const startIdx = Math.floor(note.startBeat * secPerBeat * SR);
  const durSec = Math.max(0.06, note.durationBeats * secPerBeat);
  const tailSec = Math.min(0.40, Math.max(0.18, 0.36 - (note.midi - 45) * 0.004));
  const len = Math.floor((durSec + tailSec) * SR);
  const freq = midiToFreq(note.midi);
  const vel = Math.max(0.18, (note.velocity || 86) / 127);
  const nyquistLimit = SR * 0.45;
  const regGain = note.midi > 74 ? 0.19 : 0.23;
  const gain = regGain * vel;
  const baseDecay = 0.85 + Math.max(0, (note.midi - 48) * 0.035);
  const w0 = (2 * Math.PI * freq) / SR;
  const wShimmer = w0 * 1.0016; // subtle chorus shimmer

  let prevNoise = 0;

  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= totalSamples) continue;
    const t = i / SR;

    const att = Math.min(1, t / 0.0045);
    const rel = t > durSec ? Math.exp(-(t - durSec) / (tailSec * 0.35)) : 1;

    let sum = 0;
    let norm = 0;
    for (let h = 1; h <= CLEAN_GUITAR_HARMONICS.length; h++) {
      if (freq * h >= nyquistLimit) break;
      const hDecay = Math.exp(-t * baseDecay * (0.62 + h * 0.42));
      const amp = CLEAN_GUITAR_HARMONICS[h - 1] * hDecay;
      sum += Math.sin(w0 * h * i) * amp;
      norm += CLEAN_GUITAR_HARMONICS[h - 1];
    }

    // Subtle detuned shimmer on fundamental for ambient clean-guitar depth
    const shimmer = Math.sin(wShimmer * i) * 0.14 * Math.exp(-t * baseDecay * 1.05);

    // Crisp pick transient on onset
    let pick = 0;
    if (t < 0.014) {
      const n = rand();
      pick = (n - prevNoise) * 0.065 * Math.exp(-t * 280);
      prevNoise = n;
    }

    let s = (norm > 0 ? sum / (norm * 0.72) : 0) + shimmer + pick;
    s = Math.tanh(s * 1.15) / Math.tanh(1.15);
    const val = s * gain * att * rel;
    buf[idx] += val;
    fullMix[idx] += val;
  }
}

function addDistGuitar(buf, fullMix, totalSamples, secPerBeat, note) {
  const startIdx = Math.floor(note.startBeat * secPerBeat * SR);
  const isPm = note.tech === 'pm';
  const durSec = isPm
    ? Math.min(0.14, Math.max(0.05, note.durationBeats * secPerBeat * 0.65))
    : Math.max(0.07, note.durationBeats * secPerBeat);
  const len = Math.floor((durSec + 0.09) * SR);
  const freq = midiToFreq(note.midi);
  const vel = Math.max(0.2, (note.velocity || 92) / 127);
  const gain = (isPm ? 0.20 : 0.23) * vel;
  const w = (2 * Math.PI * freq) / SR;
  const nyquistLimit = SR * 0.45;

  // 1-pole cabinet low-pass filter (~2.8 kHz) to tame harsh upper fizz
  const cutoff = isPm ? 1850 : 2900;
  const rc = 1 / (2 * Math.PI * cutoff);
  const alpha = (1 / SR) / (rc + 1 / SR);
  let lp = 0;

  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= totalSamples) continue;
    const t = i / SR;

    const att = Math.min(1, t / 0.005);
    const rel = t > durSec ? Math.max(0, 1 - (t - durSec) / 0.07) : 1;
    const decay = isPm ? Math.exp(-t * 14) : Math.exp(-t * 1.6) * 0.55 + 0.45;
    const env = att * rel * decay;

    // Rich harmonic guitar string core
    let raw = Math.sin(w * i) * 0.62;
    if (freq * 2 < nyquistLimit) raw += Math.sin(2 * w * i) * 0.48;
    if (freq * 3 < nyquistLimit) raw += Math.sin(3 * w * i) * 0.34;
    if (freq * 4 < nyquistLimit) raw += Math.sin(4 * w * i) * 0.22;
    if (freq * 5 < nyquistLimit) raw += Math.sin(5 * w * i) * 0.14;

    // Dual-stage asymmetric high-gain overdrive
    const drive = isPm ? 3.8 : 4.6;
    const sat = Math.tanh((raw + 0.08) * drive) - Math.tanh(0.08 * drive) * 0.4;
    lp += alpha * (sat - lp);

    const val = lp * gain * env;
    buf[idx] += val;
    fullMix[idx] += val;
  }
}

function addLowBass(buf, fullMix, totalSamples, secPerBeat, note) {
  const startIdx = Math.floor(note.startBeat * secPerBeat * SR);
  const durSec = Math.max(0.06, note.durationBeats * secPerBeat);
  const len = Math.floor((durSec + 0.09) * SR);
  const freq = midiToFreq(note.midi);
  const vel = Math.max(0.2, (note.velocity || 92) / 127);
  const gain = 0.34 * vel;
  const w = (2 * Math.PI * freq) / SR;

  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= totalSamples) continue;
    const t = i / SR;
    const att = Math.min(1, t / 0.008);
    const rel = t > durSec ? Math.max(0, 1 - (t - durSec) / 0.07) : 1;
    const decay = Math.exp(-t * 2.0) * 0.55 + 0.45;
    const pickBite = Math.exp(-t * 22);
    // Boost 2nd & 3rd harmonics so ultra-low B0 / G#1 translates clearly on all speakers
    let s =
      Math.sin(w * i) * 0.52 +
      Math.sin(2 * w * i) * (0.34 + 0.12 * pickBite) +
      Math.sin(3 * w * i) * (0.16 + 0.10 * pickBite) +
      Math.sin(4 * w * i) * 0.08 * pickBite;
    s = Math.tanh(s * 1.35) / Math.tanh(1.35);
    const val = s * gain * att * rel * decay;
    buf[idx] += val;
    fullMix[idx] += val;
  }
}

function addBasicPitched(synth, buf, fullMix, totalSamples, secPerBeat, note) {
  const startIdx = Math.floor(note.startBeat * secPerBeat * SR);
  const durSec = Math.max(0.06, note.durationBeats * secPerBeat);
  const len = Math.floor((durSec + 0.1) * SR);
  const freq = midiToFreq(note.midi);
  const vel = Math.max(0.15, (note.velocity || 85) / 127);

  const w = (2 * Math.PI * freq) / SR;
  const gain =
    synth === 'bass' ? 0.34 * vel :
    synth === 'guitar-clean' ? 0.22 * vel :
    0.26 * vel;

  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= totalSamples) continue;
    const t = i / SR;
    const att = Math.min(1, t / 0.012);
    const rel = t > durSec ? Math.max(0, 1 - (t - durSec) / 0.08) : 1;
    const decay = synth === 'guitar-clean' || synth === 'bass' ? Math.exp(-t * 2.2) * 0.65 + 0.35 : 1;
    const env = att * rel * decay;

    let s = 0;
    if (synth === 'bass') {
      s = Math.sin(w * i) * 0.65 + Math.sin(2 * w * i) * 0.25 + Math.sin(3 * w * i) * 0.10;
    } else if (synth === 'guitar-clean') {
      s = Math.sin(w * i) * 0.55 + Math.sin(2 * w * i) * 0.3 + Math.sin(3 * w * i) * 0.15;
    } else {
      s = Math.sin(w * i) * 0.6 + Math.sin(2 * w * i) * 0.25 + Math.sin(3 * w * i) * 0.15;
    }
    const val = s * gain * env;
    buf[idx] += val;
    fullMix[idx] += val;
  }
}

function addDrum(buf, fullMix, totalSamples, secPerBeat, note) {
  const startIdx = Math.floor(note.startBeat * secPerBeat * SR);
  const vel = Math.max(0.2, (note.velocity || 90) / 127);
  const d = note.drum;

  if (d === 'kick') {
    const len = Math.floor(0.18 * SR);
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const idx = startIdx + i;
      if (idx >= totalSamples) break;
      const t = i / SR;
      const f = 45 + 105 * Math.exp(-t * 28);
      phase += (2 * Math.PI * f) / SR;
      const val = Math.sin(phase) * 0.5 * vel * Math.exp(-t * 16);
      buf[idx] += val;
      fullMix[idx] += val;
    }
  } else if (d === 'snare' || d === 'sidestick' || d === 'rim') {
    const dur = d === 'snare' ? 0.15 : 0.05;
    const len = Math.floor(dur * SR);
    for (let i = 0; i < len; i++) {
      const idx = startIdx + i;
      if (idx >= totalSamples) break;
      const t = i / SR;
      const body = Math.sin((2 * Math.PI * 190 * i) / SR) * 0.3;
      const noise = rand() * 0.7;
      const val = (body + noise) * 0.28 * vel * Math.exp(-t * (d === 'snare' ? 22 : 60));
      buf[idx] += val;
      fullMix[idx] += val;
    }
  } else if (d.startsWith('tom')) {
    const base = d === 'tom-high' ? 190 : d === 'tom-mid' ? 140 : 100;
    const len = Math.floor(0.2 * SR);
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const idx = startIdx + i;
      if (idx >= totalSamples) break;
      const t = i / SR;
      const f = base * (0.65 + 0.35 * Math.exp(-t * 14));
      phase += (2 * Math.PI * f) / SR;
      const val = Math.sin(phase) * 0.32 * vel * Math.exp(-t * 12);
      buf[idx] += val;
      fullMix[idx] += val;
    }
  } else {
    const dur =
      d === 'crash' ? 0.65 :
      d === 'china' ? 0.42 :
      d === 'splash' ? 0.25 :
      d === 'hihat-open' || d === 'ride' ? 0.22 :
      0.045;
    const len = Math.floor(dur * SR);
    const amp = d === 'crash' || d === 'china' ? 0.17 : d === 'splash' ? 0.14 : 0.10;
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const idx = startIdx + i;
      if (idx >= totalSamples) break;
      const t = i / SR;
      const n = rand();
      const hp = n - prev;
      prev = n;
      const metallic = d === 'china' ? Math.sin((2 * Math.PI * 410 * i) / SR) * 0.22 : 0;
      const val = (hp + metallic) * amp * vel * Math.exp(-t * (4.5 / dur));
      buf[idx] += val;
      fullMix[idx] += val;
    }
  }
}

function writeWav(floatArr, totalSamples, outPath, normScale) {
  const wav = Buffer.alloc(44 + totalSamples * 2);
  wav.write('RIFF', 0, 'ascii');
  wav.writeUInt32LE(36 + totalSamples * 2, 4);
  wav.write('WAVE', 8, 'ascii');
  wav.write('fmt ', 12, 'ascii');
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(SR, 24);
  wav.writeUInt32LE(SR * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36, 'ascii');
  wav.writeUInt32LE(totalSamples * 2, 40);

  for (let i = 0; i < totalSamples; i++) {
    const s = Math.max(-1, Math.min(1, Math.tanh(floatArr[i] * normScale)));
    wav.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  fs.writeFileSync(outPath, wav);
}

function renderTrack(slug) {
  const trackOutDir = path.join(OUT_DIR, slug);
  const stemsDir = path.join(trackOutDir, 'stems');
  fs.mkdirSync(stemsDir, { recursive: true });

  const timeline = JSON.parse(fs.readFileSync(path.join(trackOutDir, 'timeline.json'), 'utf8'));
  const bpm = timeline.defaultBpm || 135;
  const secPerBeat = 60 / bpm;
  const totalSec = timeline.totalBeats * secPerBeat + 2.0;
  const totalSamples = Math.ceil(totalSec * SR);

  const stems = {};
  for (const part of timeline.parts) {
    stems[part.key] = new Float32Array(totalSamples);
  }
  const fullMix = new Float32Array(totalSamples);

  for (const part of timeline.parts) {
    const notes = timeline.tracks[part.key] || [];
    const buf = stems[part.key];
    if (part.isPercussion || part.synth === 'drums') {
      for (const n of notes) addDrum(buf, fullMix, totalSamples, secPerBeat, n);
    } else if (part.synth === 'sax') {
      for (const n of notes) addSax(buf, fullMix, totalSamples, secPerBeat, n);
    } else if (part.synth === 'piano') {
      for (const n of notes) addPiano(buf, fullMix, totalSamples, secPerBeat, n);
    } else if (part.synth === 'guitar-clean') {
      for (const n of notes) addCleanGuitar(buf, fullMix, totalSamples, secPerBeat, n);
    } else if (part.synth === 'guitar-dist') {
      for (const n of notes) addDistGuitar(buf, fullMix, totalSamples, secPerBeat, n);
    } else if (part.synth === 'bass-low') {
      for (const n of notes) addLowBass(buf, fullMix, totalSamples, secPerBeat, n);
    } else {
      for (const n of notes) addBasicPitched(part.synth, buf, fullMix, totalSamples, secPerBeat, n);
    }
  }

  let peak = 0;
  for (let i = 0; i < totalSamples; i++) {
    const a = Math.abs(fullMix[i]);
    if (a > peak) peak = a;
  }
  const scale = peak > 0 ? 1.15 / peak : 1;

  const mixPath = path.join(trackOutDir, `${slug}.wav`);
  writeWav(fullMix, totalSamples, mixPath, scale);
  for (const [key, buf] of Object.entries(stems)) {
    writeWav(buf, totalSamples, path.join(stemsDir, `${key}.wav`), scale);
  }

  const mixMb = (fs.statSync(mixPath).size / (1024 * 1024)).toFixed(2);
  console.log(`[${slug}] Rendered full mix + ${timeline.parts.length} stems (${totalSec.toFixed(1)}s @ ${SR}Hz, ${mixMb} MiB/wav)`);
}

// --- Main ---
const trackArgIdx = process.argv.indexOf('--track');
const filterSlug = trackArgIdx >= 0 ? process.argv[trackArgIdx + 1] : null;
const catalog = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'catalog.json'), 'utf8'));
const slugs = filterSlug ? [filterSlug] : catalog.tracks.map((t) => t.slug);

for (const slug of slugs) {
  renderTrack(slug);
}
