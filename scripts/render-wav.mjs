import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '..', 'output');
const STEMS_DIR = path.join(OUT_DIR, 'stems');
fs.mkdirSync(STEMS_DIR, { recursive: true });

const timeline = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'timeline.json'), 'utf8'));

const SR = 22050;
const BPM = timeline.defaultBpm || 135;
const SEC_PER_BEAT = 60 / BPM;
const totalSec = timeline.totalBeats * SEC_PER_BEAT + 2.0;
const totalSamples = Math.ceil(totalSec * SR);

const stems = {
  voice: new Float32Array(totalSamples),
  flute: new Float32Array(totalSamples),
  guitar: new Float32Array(totalSamples),
  bass: new Float32Array(totalSamples),
  drums: new Float32Array(totalSamples),
};
const fullMix = new Float32Array(totalSamples);

function midiToFreq(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

let seed = 1234567;
function rand() {
  seed = (seed * 16807) % 2147483647;
  return (seed / 2147483647) * 2 - 1;
}

const SAX_HARMONICS = [1.0, 0.78, 0.62, 0.42, 0.30, 0.18, 0.11, 0.06, 0.03];

function addSax(buf, note) {
  const startIdx = Math.floor(note.startBeat * SEC_PER_BEAT * SR);
  const durSec = Math.max(0.06, note.durationBeats * SEC_PER_BEAT);
  const len = Math.floor((durSec + 0.11) * SR);
  const freq = midiToFreq(note.midi);
  const vel = Math.max(0.15, (note.velocity || 85) / 127);
  const gain = 0.25 * vel;
  const nyquistLimit = SR * 0.45;
  // Slightly warmer upper-harmonic rolloff in the high register so altissimo notes stay smooth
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

    // Subtle upward scoop on note onset + delayed vibrato
    const scoop = 1 - 0.011 * Math.exp(-t * 48);
    const vibRamp = Math.min(1, Math.max(0, (t - 0.14) / 0.22));
    const vibLfo = Math.sin(2 * Math.PI * 5.4 * t);
    const instFreq = freq * scoop * (1 + vibLfo * 0.0055 * vibRamp);
    phase += (2 * Math.PI * instFreq) / SR;

    // Dynamic brightness: slightly brighter on attack and louder velocities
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

    // Gentle reed warmth via soft saturation
    s = Math.tanh(s * 1.45) / Math.tanh(1.45);

    // Subtle high-passed reed/breath air noise (stronger on attack chiff)
    const n = rand();
    const hpNoise = n - prevNoise;
    prevNoise = n;
    const breathAmt = 0.018 + 0.055 * Math.exp(-t * 32);
    s += hpNoise * breathAmt;

    // Subtle amplitude vibrato synced with pitch vibrato
    const trem = 1 + vibLfo * 0.045 * vibRamp;
    const val = s * gain * env * trem;
    buf[idx] += val;
    fullMix[idx] += val;
  }
}

function addPitched(trackKey, note) {
  const buf = stems[trackKey];
  if (trackKey === 'flute') {
    addSax(buf, note);
    return;
  }
  const startIdx = Math.floor(note.startBeat * SEC_PER_BEAT * SR);
  const durSec = Math.max(0.06, note.durationBeats * SEC_PER_BEAT);
  const len = Math.floor((durSec + 0.1) * SR);
  const freq = midiToFreq(note.midi);
  const vel = Math.max(0.15, (note.velocity || 85) / 127);

  const w = (2 * Math.PI * freq) / SR;
  const gain =
    trackKey === 'bass' ? 0.34 * vel :
    trackKey === 'guitar' ? 0.22 * vel :
    0.28 * vel;

  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= totalSamples) continue;
    const t = i / SR;
    const att = Math.min(1, t / 0.012);
    const rel = t > durSec ? Math.max(0, 1 - (t - durSec) / 0.08) : 1;
    const decay = trackKey === 'guitar' || trackKey === 'bass' ? Math.exp(-t * 2.2) * 0.65 + 0.35 : 1;
    const env = att * rel * decay;

    let s = 0;
    if (trackKey === 'bass') {
      s = Math.sin(w * i) * 0.65 + Math.sin(2 * w * i) * 0.25 + Math.sin(3 * w * i) * 0.10;
    } else if (trackKey === 'guitar') {
      s = Math.sin(w * i) * 0.55 + Math.sin(2 * w * i) * 0.3 + Math.sin(3 * w * i) * 0.15;
    } else {
      s = Math.sin(w * i) * 0.6 + Math.sin(2 * w * i) * 0.25 + Math.sin(3 * w * i) * 0.15;
    }
    const val = s * gain * env;
    buf[idx] += val;
    fullMix[idx] += val;
  }
}

function addDrum(note) {
  const buf = stems.drums;
  const startIdx = Math.floor(note.startBeat * SEC_PER_BEAT * SR);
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
    const dur = d === 'crash' ? 0.65 : d === 'hihat-open' || d === 'ride' ? 0.22 : 0.045;
    const len = Math.floor(dur * SR);
    const amp = d === 'crash' ? 0.18 : 0.10;
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const idx = startIdx + i;
      if (idx >= totalSamples) break;
      const t = i / SR;
      const n = rand();
      const hp = n - prev;
      prev = n;
      const val = hp * amp * vel * Math.exp(-t * (4.5 / dur));
      buf[idx] += val;
      fullMix[idx] += val;
    }
  }
}

function writeWav(floatArr, outPath, normScale) {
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

for (const key of ['voice', 'flute', 'guitar', 'bass']) {
  for (const n of timeline.tracks[key] || []) addPitched(key, n);
}
for (const n of timeline.tracks.drums || []) addDrum(n);

let peak = 0;
for (let i = 0; i < totalSamples; i++) {
  const a = Math.abs(fullMix[i]);
  if (a > peak) peak = a;
}
const scale = peak > 0 ? 1.15 / peak : 1;

writeWav(fullMix, path.join(OUT_DIR, 'river-of-darkness.wav'), scale);
for (const [key, buf] of Object.entries(stems)) {
  writeWav(buf, path.join(STEMS_DIR, `${key}.wav`), scale);
}

console.log(`Rendered full mix + 5 stems (${totalSec.toFixed(1)}s @ ${SR}Hz)`);
