import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, workerData } from 'node:worker_threads';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUT_DIR = path.resolve(__dirname, '..', 'output');

const SYNTH_VERSION = 4;
const AUDIO_BITRATE = '64k';

function findFfmpeg() {
  const candidates = ['ffmpeg'];
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    candidates.push(path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe'));
    const wingetPkgs = path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Packages');
    if (fs.existsSync(wingetPkgs)) {
      for (const dir of fs.readdirSync(wingetPkgs)) {
        if (!dir.toLowerCase().includes('ffmpeg')) continue;
        const pkgDir = path.join(wingetPkgs, dir);
        for (const sub of fs.readdirSync(pkgDir, { withFileTypes: true })) {
          if (!sub.isDirectory()) continue;
          const exe = path.join(pkgDir, sub.name, 'bin', 'ffmpeg.exe');
          if (fs.existsSync(exe)) candidates.push(exe);
        }
      }
    }
  }
  for (const bin of candidates) {
    const res = spawnSync(bin, ['-version'], { stdio: 'ignore' });
    if (res.status === 0) return bin;
  }
  return null;
}

const forceWav = process.argv.includes('--wav');
const FFMPEG_BIN = isMainThread ? (forceWav ? null : findFfmpeg()) : workerData.ffmpegBin;
const FORMAT = isMainThread ? (FFMPEG_BIN ? 'm4a' : 'wav') : workerData.format;

const srArgIdx = process.argv.indexOf('--sr');
const DEFAULT_SR =
  srArgIdx >= 0 && Number(process.argv[srArgIdx + 1]) >= 8000
    ? Math.round(Number(process.argv[srArgIdx + 1]))
    : FORMAT === 'm4a'
      ? 22050
      : 16000;

const SR = isMainThread ? DEFAULT_SR : workerData.sr;
const INV_SR = 1 / SR;
const NYQUIST_LIMIT = SR * 0.45;

// 4096-point Sine LUT (~72 dB SNR, eliminates millions of Math.sin() calls)
const SIN_BITS = 12;
const SIN_SIZE = 1 << SIN_BITS;
const SIN_MASK = SIN_SIZE - 1;
const SIN_TABLE = new Float32Array(SIN_SIZE);
for (let i = 0; i < SIN_SIZE; i++) {
  SIN_TABLE[i] = Math.sin((i / SIN_SIZE) * Math.PI * 2);
}
const LUT_SCALE = SIN_SIZE * INV_SR;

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

const INV_TANH_145 = 1 / Math.tanh(1.45);
const INV_TANH_135 = 1 / Math.tanh(1.35);
const INV_TANH_115 = 1 / Math.tanh(1.15);

// Reusable scratch arrays for per-note harmonic loops (avoids GC churn)
const hPhase = new Float64Array(10);
const hStep = new Float64Array(10);
const hEnv = new Float64Array(10);
const hDecayMul = new Float64Array(10);

function addSax(buf, fullMix, totalSamples, secPerBeat, note) {
  const startIdx = Math.floor(note.startBeat * secPerBeat * SR);
  const durSec = Math.max(0.06, note.durationBeats * secPerBeat);
  const durSamples = Math.floor(durSec * SR);
  const len = Math.floor((durSec + 0.11) * SR);
  const freq = midiToFreq(note.midi);
  const vel = Math.max(0.15, (note.velocity || 85) / 127);
  const gain = 0.25 * vel;
  const regRoll = freq > 700 ? Math.max(0.45, 700 / freq) : 1.0;

  const baseBright = (0.58 + 0.42 * vel) * regRoll;
  const invAtt = 1 / (0.028 * SR);
  const invRel = 1 / (0.09 * SR);
  const vibStart = 0.14 * SR;
  const invVibRamp = 1 / (0.22 * SR);
  const vibStep = 5.4 * LUT_SCALE;

  const scoopMul = Math.exp(-48 * INV_SR);
  const brightMul = Math.exp(-9 * INV_SR);
  const breathMul = Math.exp(-32 * INV_SR);

  let maxH = 0;
  for (let h = 1; h <= SAX_HARMONICS.length; h++) {
    if (freq * h >= NYQUIST_LIMIT) break;
    maxH = h;
  }
  if (maxH === 0) return;

  let phase = 0;
  let vibPhase = 0;
  let scoopExp = 1;
  let brightExp = 1;
  let breathExp = 1;
  let prevNoise = 0;

  const iStart = startIdx < 0 ? -startIdx : 0;
  const iEnd = startIdx + len > totalSamples ? totalSamples - startIdx : len;

  for (let i = iStart; i < iEnd; i++) {
    const idx = startIdx + i;

    const att = i * invAtt < 1 ? i * invAtt : 1;
    const rel = i > durSamples ? Math.max(0, 1 - (i - durSamples) * invRel) : 1;
    const env = att * rel;

    const scoop = 1 - 0.011 * scoopExp;
    scoopExp *= scoopMul;

    const vibRamp = i > vibStart ? Math.min(1, (i - vibStart) * invVibRamp) : 0;
    const vibLfo = SIN_TABLE[(vibPhase | 0) & SIN_MASK];
    vibPhase += vibStep;

    const instFreq = freq * scoop * (1 + vibLfo * 0.0055 * vibRamp);
    phase += instFreq * LUT_SCALE;

    const bright = baseBright * (0.88 + 0.24 * brightExp);
    brightExp *= brightMul;

    const tiltStep = Math.pow(bright, 0.35);
    let tilt = 1;
    let sum = 0;
    let norm = 0;
    for (let h = 1; h <= maxH; h++) {
      const amp = SAX_HARMONICS[h - 1] * tilt;
      sum += SIN_TABLE[((phase * h) | 0) & SIN_MASK] * amp;
      norm += amp;
      tilt *= tiltStep;
    }

    let s = norm > 0 ? sum / (norm * 0.72) : 0;
    s = Math.tanh(s * 1.45) * INV_TANH_145;

    const n = rand();
    const hpNoise = n - prevNoise;
    prevNoise = n;
    s += hpNoise * (0.018 + 0.055 * breathExp);
    breathExp *= breathMul;

    const val = s * gain * env * (1 + vibLfo * 0.045 * vibRamp);
    buf[idx] += val;
    fullMix[idx] += val;
  }
}

function addPiano(buf, fullMix, totalSamples, secPerBeat, note) {
  const startIdx = Math.floor(note.startBeat * secPerBeat * SR);
  const durSec = Math.max(0.08, note.durationBeats * secPerBeat);
  const tailSec = Math.min(0.45, Math.max(0.16, 0.38 - (note.midi - 40) * 0.004));
  const durSamples = Math.floor(durSec * SR);
  const len = Math.floor((durSec + tailSec) * SR);
  const freq = midiToFreq(note.midi);
  const vel = Math.max(0.18, (note.velocity || 86) / 127);
  const regGain = note.midi < 48 ? 0.24 : note.midi > 76 ? 0.16 : 0.20;
  const gain = regGain * vel;
  const baseDecay = 1.15 + Math.max(0, (note.midi - 48) * 0.045);
  const inharm = 0.00022;

  let numH = 0;
  let norm = 0;
  for (let h = 1; h <= PIANO_HARMONICS.length; h++) {
    if (freq * h >= NYQUIST_LIMIT) break;
    const stretch = Math.sqrt(1 + inharm * h * h);
    hPhase[numH] = 0;
    hStep[numH] = freq * h * stretch * LUT_SCALE;
    hEnv[numH] = PIANO_HARMONICS[h - 1];
    hDecayMul[numH] = Math.exp(-baseDecay * (0.7 + h * 0.42) * INV_SR);
    norm += PIANO_HARMONICS[h - 1];
    numH++;
  }
  if (numH === 0) return;

  const invNorm = 1 / (norm * 0.78);
  for (let k = 0; k < numH; k++) hEnv[k] *= invNorm;

  const invAtt = 1 / (0.006 * SR);
  const relMul = Math.exp(-INV_SR / (tailSec * 0.36));
  const hammerSamples = Math.floor(0.015 * SR);
  const hammerMul = Math.exp(-240 * INV_SR);

  let rel = 1;
  let hammerExp = 0.055;

  const iStart = startIdx < 0 ? -startIdx : 0;
  const iEnd = startIdx + len > totalSamples ? totalSamples - startIdx : len;

  for (let i = iStart; i < iEnd; i++) {
    const idx = startIdx + i;
    const att = i * invAtt < 1 ? i * invAtt : 1;
    if (i > durSamples) rel *= relMul;

    let sum = 0;
    for (let k = 0; k < numH; k++) {
      sum += SIN_TABLE[(hPhase[k] | 0) & SIN_MASK] * hEnv[k];
      hPhase[k] += hStep[k];
      hEnv[k] *= hDecayMul[k];
    }

    if (i < hammerSamples) {
      sum += rand() * hammerExp;
      hammerExp *= hammerMul;
    }

    const val = sum * gain * att * rel;
    buf[idx] += val;
    fullMix[idx] += val;
  }
}

function addCleanGuitar(buf, fullMix, totalSamples, secPerBeat, note) {
  const startIdx = Math.floor(note.startBeat * secPerBeat * SR);
  const durSec = Math.max(0.06, note.durationBeats * secPerBeat);
  const tailSec = Math.min(0.40, Math.max(0.18, 0.36 - (note.midi - 45) * 0.004));
  const durSamples = Math.floor(durSec * SR);
  const len = Math.floor((durSec + tailSec) * SR);
  const freq = midiToFreq(note.midi);
  const vel = Math.max(0.18, (note.velocity || 86) / 127);
  const regGain = note.midi > 74 ? 0.19 : 0.23;
  const gain = regGain * vel;
  const baseDecay = 0.85 + Math.max(0, (note.midi - 48) * 0.035);

  let numH = 0;
  let norm = 0;
  for (let h = 1; h <= CLEAN_GUITAR_HARMONICS.length; h++) {
    if (freq * h >= NYQUIST_LIMIT) break;
    hPhase[numH] = 0;
    hStep[numH] = freq * h * LUT_SCALE;
    hEnv[numH] = CLEAN_GUITAR_HARMONICS[h - 1];
    hDecayMul[numH] = Math.exp(-baseDecay * (0.62 + h * 0.42) * INV_SR);
    norm += CLEAN_GUITAR_HARMONICS[h - 1];
    numH++;
  }
  if (numH === 0) return;

  const invNorm = 1 / (norm * 0.72);
  for (let k = 0; k < numH; k++) hEnv[k] *= invNorm;

  const shimmerStep = freq * 1.0016 * LUT_SCALE;
  const shimmerMul = Math.exp(-baseDecay * 1.05 * INV_SR);
  let shimmerPhase = 0;
  let shimmerEnv = 0.14;

  const invAtt = 1 / (0.0045 * SR);
  const relMul = Math.exp(-INV_SR / (tailSec * 0.35));
  const pickSamples = Math.floor(0.014 * SR);
  const pickMul = Math.exp(-280 * INV_SR);

  let rel = 1;
  let pickEnv = 0.065;
  let prevNoise = 0;

  const iStart = startIdx < 0 ? -startIdx : 0;
  const iEnd = startIdx + len > totalSamples ? totalSamples - startIdx : len;

  for (let i = iStart; i < iEnd; i++) {
    const idx = startIdx + i;
    const att = i * invAtt < 1 ? i * invAtt : 1;
    if (i > durSamples) rel *= relMul;

    let sum = 0;
    for (let k = 0; k < numH; k++) {
      sum += SIN_TABLE[(hPhase[k] | 0) & SIN_MASK] * hEnv[k];
      hPhase[k] += hStep[k];
      hEnv[k] *= hDecayMul[k];
    }

    sum += SIN_TABLE[(shimmerPhase | 0) & SIN_MASK] * shimmerEnv;
    shimmerPhase += shimmerStep;
    shimmerEnv *= shimmerMul;

    if (i < pickSamples) {
      const n = rand();
      sum += (n - prevNoise) * pickEnv;
      prevNoise = n;
      pickEnv *= pickMul;
    }

    const s = Math.tanh(sum * 1.15) * INV_TANH_115;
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
  const durSamples = Math.floor(durSec * SR);
  const len = Math.floor((durSec + 0.09) * SR);
  const freq = midiToFreq(note.midi);
  const vel = Math.max(0.2, (note.velocity || 92) / 127);
  const gain = (isPm ? 0.20 : 0.23) * vel;

  const cutoff = isPm ? 1850 : 2900;
  const rc = 1 / (2 * Math.PI * cutoff);
  const alpha = INV_SR / (rc + INV_SR);
  const drive = isPm ? 3.8 : 4.6;
  const biasOffset = Math.tanh(0.08 * drive) * 0.4;

  const wStep = freq * LUT_SCALE;
  const hasH2 = freq * 2 < NYQUIST_LIMIT;
  const hasH3 = freq * 3 < NYQUIST_LIMIT;
  const hasH4 = freq * 4 < NYQUIST_LIMIT;
  const hasH5 = freq * 5 < NYQUIST_LIMIT;

  const invAtt = 1 / (0.005 * SR);
  const invRel = 1 / (0.07 * SR);
  const decayMul = Math.exp(-(isPm ? 14 : 1.6) * INV_SR);

  let phase = 0;
  let decayExp = 1;
  let lp = 0;

  const iStart = startIdx < 0 ? -startIdx : 0;
  const iEnd = startIdx + len > totalSamples ? totalSamples - startIdx : len;

  for (let i = iStart; i < iEnd; i++) {
    const idx = startIdx + i;
    const att = i * invAtt < 1 ? i * invAtt : 1;
    const rel = i > durSamples ? Math.max(0, 1 - (i - durSamples) * invRel) : 1;
    const decay = isPm ? decayExp : decayExp * 0.55 + 0.45;
    decayExp *= decayMul;

    const p = phase;
    phase += wStep;

    let raw = SIN_TABLE[(p | 0) & SIN_MASK] * 0.62;
    if (hasH2) raw += SIN_TABLE[((p * 2) | 0) & SIN_MASK] * 0.48;
    if (hasH3) raw += SIN_TABLE[((p * 3) | 0) & SIN_MASK] * 0.34;
    if (hasH4) raw += SIN_TABLE[((p * 4) | 0) & SIN_MASK] * 0.22;
    if (hasH5) raw += SIN_TABLE[((p * 5) | 0) & SIN_MASK] * 0.14;

    const sat = Math.tanh((raw + 0.08) * drive) - biasOffset;
    lp += alpha * (sat - lp);

    const val = lp * gain * att * rel * decay;
    buf[idx] += val;
    fullMix[idx] += val;
  }
}

function addLowBass(buf, fullMix, totalSamples, secPerBeat, note) {
  const startIdx = Math.floor(note.startBeat * secPerBeat * SR);
  const durSec = Math.max(0.06, note.durationBeats * secPerBeat);
  const durSamples = Math.floor(durSec * SR);
  const len = Math.floor((durSec + 0.09) * SR);
  const freq = midiToFreq(note.midi);
  const vel = Math.max(0.2, (note.velocity || 92) / 127);
  const gain = 0.34 * vel;
  const wStep = freq * LUT_SCALE;

  const invAtt = 1 / (0.008 * SR);
  const invRel = 1 / (0.07 * SR);
  const decayMul = Math.exp(-2.0 * INV_SR);
  const pickMul = Math.exp(-22 * INV_SR);

  let phase = 0;
  let decayExp = 1;
  let pickBite = 1;

  const iStart = startIdx < 0 ? -startIdx : 0;
  const iEnd = startIdx + len > totalSamples ? totalSamples - startIdx : len;

  for (let i = iStart; i < iEnd; i++) {
    const idx = startIdx + i;
    const att = i * invAtt < 1 ? i * invAtt : 1;
    const rel = i > durSamples ? Math.max(0, 1 - (i - durSamples) * invRel) : 1;
    const decay = decayExp * 0.55 + 0.45;
    decayExp *= decayMul;

    const p = phase;
    phase += wStep;

    let s =
      SIN_TABLE[(p | 0) & SIN_MASK] * 0.52 +
      SIN_TABLE[((p * 2) | 0) & SIN_MASK] * (0.34 + 0.12 * pickBite) +
      SIN_TABLE[((p * 3) | 0) & SIN_MASK] * (0.16 + 0.10 * pickBite) +
      SIN_TABLE[((p * 4) | 0) & SIN_MASK] * (0.08 * pickBite);
    pickBite *= pickMul;

    s = Math.tanh(s * 1.35) * INV_TANH_135;
    const val = s * gain * att * rel * decay;
    buf[idx] += val;
    fullMix[idx] += val;
  }
}

function addBasicPitched(synth, buf, fullMix, totalSamples, secPerBeat, note) {
  const startIdx = Math.floor(note.startBeat * secPerBeat * SR);
  const durSec = Math.max(0.06, note.durationBeats * secPerBeat);
  const durSamples = Math.floor(durSec * SR);
  const len = Math.floor((durSec + 0.1) * SR);
  const freq = midiToFreq(note.midi);
  const vel = Math.max(0.15, (note.velocity || 85) / 127);

  const wStep = freq * LUT_SCALE;
  const gain =
    synth === 'bass' ? 0.34 * vel :
    synth === 'guitar-clean' ? 0.22 * vel :
    0.26 * vel;

  const h1 = synth === 'bass' ? 0.65 : synth === 'guitar-clean' ? 0.55 : 0.60;
  const h2 = synth === 'bass' ? 0.25 : synth === 'guitar-clean' ? 0.30 : 0.25;
  const h3 = synth === 'bass' ? 0.10 : 0.15;
  const useDecay = synth === 'guitar-clean' || synth === 'bass';

  const invAtt = 1 / (0.012 * SR);
  const invRel = 1 / (0.08 * SR);
  const decayMul = Math.exp(-2.2 * INV_SR);

  let phase = 0;
  let decayExp = 1;

  const iStart = startIdx < 0 ? -startIdx : 0;
  const iEnd = startIdx + len > totalSamples ? totalSamples - startIdx : len;

  for (let i = iStart; i < iEnd; i++) {
    const idx = startIdx + i;
    const att = i * invAtt < 1 ? i * invAtt : 1;
    const rel = i > durSamples ? Math.max(0, 1 - (i - durSamples) * invRel) : 1;
    const decay = useDecay ? decayExp * 0.65 + 0.35 : 1;
    if (useDecay) decayExp *= decayMul;

    const p = phase;
    phase += wStep;
    const s =
      SIN_TABLE[(p | 0) & SIN_MASK] * h1 +
      SIN_TABLE[((p * 2) | 0) & SIN_MASK] * h2 +
      SIN_TABLE[((p * 3) | 0) & SIN_MASK] * h3;
    const val = s * gain * att * rel * decay;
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
    const fMul = Math.exp(-28 * INV_SR);
    const eMul = Math.exp(-16 * INV_SR);
    let phase = 0;
    let fExp = 105;
    let env = 0.5 * vel;
    const end = Math.min(len, totalSamples - startIdx);
    for (let i = 0; i < end; i++) {
      const idx = startIdx + i;
      phase += (45 + fExp) * LUT_SCALE;
      fExp *= fMul;
      const val = SIN_TABLE[(phase | 0) & SIN_MASK] * env;
      env *= eMul;
      buf[idx] += val;
      fullMix[idx] += val;
    }
  } else if (d === 'snare' || d === 'sidestick' || d === 'rim') {
    const dur = d === 'snare' ? 0.15 : 0.05;
    const len = Math.floor(dur * SR);
    const step = 190 * LUT_SCALE;
    const eMul = Math.exp(-(d === 'snare' ? 22 : 60) * INV_SR);
    let phase = 0;
    let env = 0.28 * vel;
    const end = Math.min(len, totalSamples - startIdx);
    for (let i = 0; i < end; i++) {
      const idx = startIdx + i;
      const body = SIN_TABLE[(phase | 0) & SIN_MASK] * 0.3;
      phase += step;
      const val = (body + rand() * 0.7) * env;
      env *= eMul;
      buf[idx] += val;
      fullMix[idx] += val;
    }
  } else if (d.startsWith('tom')) {
    const base = d === 'tom-high' ? 190 : d === 'tom-mid' ? 140 : 100;
    const len = Math.floor(0.2 * SR);
    const fMul = Math.exp(-14 * INV_SR);
    const eMul = Math.exp(-12 * INV_SR);
    let phase = 0;
    let fExp = 0.35;
    let env = 0.32 * vel;
    const end = Math.min(len, totalSamples - startIdx);
    for (let i = 0; i < end; i++) {
      const idx = startIdx + i;
      phase += base * (0.65 + fExp) * LUT_SCALE;
      fExp *= fMul;
      const val = SIN_TABLE[(phase | 0) & SIN_MASK] * env;
      env *= eMul;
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
    const isChina = d === 'china';
    const chinaStep = 410 * LUT_SCALE;
    const eMul = Math.exp(-(4.5 / dur) * INV_SR);
    let prev = 0;
    let chinaPhase = 0;
    let env = amp * vel;
    const end = Math.min(len, totalSamples - startIdx);
    for (let i = 0; i < end; i++) {
      const idx = startIdx + i;
      const n = rand();
      const hp = n - prev;
      prev = n;
      let s = hp;
      if (isChina) {
        s += SIN_TABLE[(chinaPhase | 0) & SIN_MASK] * 0.22;
        chinaPhase += chinaStep;
      }
      const val = s * env;
      env *= eMul;
      buf[idx] += val;
      fullMix[idx] += val;
    }
  }
}

function floatToPcm16Buffer(floatArr, totalSamples, normScale) {
  const buf = Buffer.allocUnsafe(totalSamples * 2);
  const pcm = new Int16Array(buf.buffer, buf.byteOffset, totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    const s = Math.tanh(floatArr[i] * normScale);
    pcm[i] = Math.round(s * 32767);
  }
  return buf;
}

function writeAudio(floatArr, totalSamples, outPath, normScale) {
  const pcmBuf = floatToPcm16Buffer(floatArr, totalSamples, normScale);
  if (FORMAT === 'm4a' && FFMPEG_BIN) {
    // AAC-LC in MP4 with +faststart writes a sample-accurate moov seek table at the start of the file
    const res = spawnSync(
      FFMPEG_BIN,
      [
        '-y',
        '-hide_banner',
        '-loglevel', 'error',
        '-f', 's16le',
        '-ar', String(SR),
        '-ac', '1',
        '-i', 'pipe:0',
        '-codec:a', 'aac',
        '-b:a', AUDIO_BITRATE,
        '-movflags', '+faststart',
        outPath,
      ],
      { input: pcmBuf }
    );
    if (res.status !== 0) {
      throw new Error(`ffmpeg failed encoding ${outPath}: ${res.stderr?.toString('utf8') || res.status}`);
    }
    return;
  }

  const byteLen = pcmBuf.length;
  const header = Buffer.allocUnsafe(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + byteLen, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SR, 24);
  header.writeUInt32LE(SR * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(byteLen, 40);
  fs.writeFileSync(outPath, Buffer.concat([header, pcmBuf]));
}

function removeStaleAudio(dir, keepExt) {
  if (!fs.existsSync(dir)) return;
  const audioExts = ['wav', 'mp3', 'm4a'];
  for (const entry of fs.readdirSync(dir)) {
    for (const ext of audioExts) {
      if (ext !== keepExt && entry.endsWith(`.${ext}`)) {
        fs.rmSync(path.join(dir, entry), { force: true });
      }
    }
  }
}

function computeTrackHash(timelineRaw) {
  return crypto
    .createHash('sha256')
    .update(`v${SYNTH_VERSION}|fmt=${FORMAT}|br=${AUDIO_BITRATE}|sr=${SR}|`)
    .update(timelineRaw)
    .digest('hex')
    .slice(0, 16);
}

function isTrackCached(trackOutDir, slug, timeline, hash) {
  const cachePath = path.join(trackOutDir, '.wav-cache.json');
  if (!fs.existsSync(cachePath)) return false;
  try {
    const cached = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    if (cached.hash !== hash || cached.sr !== SR || cached.format !== FORMAT) return false;
  } catch {
    return false;
  }
  if (!fs.existsSync(path.join(trackOutDir, `${slug}.${FORMAT}`))) return false;
  const stemsDir = path.join(trackOutDir, 'stems');
  for (const part of timeline.parts) {
    if (!fs.existsSync(path.join(stemsDir, `${part.key}.${FORMAT}`))) return false;
  }
  return true;
}

function renderTrack(slug, force = false) {
  const trackOutDir = path.join(OUT_DIR, slug);
  const stemsDir = path.join(trackOutDir, 'stems');
  fs.mkdirSync(stemsDir, { recursive: true });

  const timelineRaw = fs.readFileSync(path.join(trackOutDir, 'timeline.json'), 'utf8');
  const timeline = JSON.parse(timelineRaw);
  const hash = computeTrackHash(timelineRaw);

  if (!force && isTrackCached(trackOutDir, slug, timeline, hash)) {
    console.log(`[${slug}] Audio up to date (cached ${FORMAT.toUpperCase()} @ ${SR}Hz)`);
    return;
  }

  const t0 = performance.now();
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

  removeStaleAudio(trackOutDir, FORMAT);
  removeStaleAudio(stemsDir, FORMAT);

  const mixPath = path.join(trackOutDir, `${slug}.${FORMAT}`);
  writeAudio(fullMix, totalSamples, mixPath, scale);
  for (const [key, buf] of Object.entries(stems)) {
    writeAudio(buf, totalSamples, path.join(stemsDir, `${key}.${FORMAT}`), scale);
  }

  fs.writeFileSync(
    path.join(trackOutDir, '.wav-cache.json'),
    JSON.stringify({ hash, sr: SR, format: FORMAT, bitrate: FORMAT === 'm4a' ? AUDIO_BITRATE : null, version: SYNTH_VERSION }),
    'utf8'
  );

  const mixMb = (fs.statSync(mixPath).size / (1024 * 1024)).toFixed(2);
  const elapsed = ((performance.now() - t0) / 1000).toFixed(2);
  console.log(
    `[${slug}] Rendered full mix + ${timeline.parts.length} stems (${totalSec.toFixed(1)}s @ ${SR}Hz, ${mixMb} MiB/${FORMAT}) in ${elapsed}s`
  );
}

function syncCatalogAudioFormat(catalogPath, catalog) {
  let changed = false;
  for (const track of catalog.tracks) {
    const audioPath = `/output/${track.slug}/${track.slug}.${FORMAT}`;
    if (track.files.audio !== audioPath || track.files.audioExt !== FORMAT || track.files.wav !== audioPath) {
      track.files.audio = audioPath;
      track.files.audioExt = FORMAT;
      track.files.wav = audioPath;
      changed = true;
    }
  }
  if (changed) {
    fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2), 'utf8');
  }
}

// --- Main / Worker entrypoint ---
if (!isMainThread) {
  renderTrack(workerData.slug, workerData.force);
} else {
  const trackArgIdx = process.argv.indexOf('--track');
  const filterSlug = trackArgIdx >= 0 ? process.argv[trackArgIdx + 1] : null;
  const force = process.argv.includes('--force');
  const catalogPath = path.join(OUT_DIR, 'catalog.json');
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const slugs = filterSlug ? [filterSlug] : catalog.tracks.map((t) => t.slug);

  if (slugs.length <= 1) {
    for (const slug of slugs) renderTrack(slug, force);
  } else {
    const toRender = [];
    for (const slug of slugs) {
      const trackOutDir = path.join(OUT_DIR, slug);
      const timelineRaw = fs.readFileSync(path.join(trackOutDir, 'timeline.json'), 'utf8');
      const timeline = JSON.parse(timelineRaw);
      const hash = computeTrackHash(timelineRaw);
      if (!force && isTrackCached(trackOutDir, slug, timeline, hash)) {
        console.log(`[${slug}] Audio up to date (cached ${FORMAT.toUpperCase()} @ ${SR}Hz)`);
      } else {
        toRender.push(slug);
      }
    }

    if (toRender.length === 1) {
      renderTrack(toRender[0], force);
    } else if (toRender.length > 1) {
      await Promise.all(
        toRender.map(
          (slug) =>
            new Promise((resolve, reject) => {
              const w = new Worker(__filename, {
                workerData: { slug, sr: SR, force, format: FORMAT, ffmpegBin: FFMPEG_BIN },
              });
              w.on('error', reject);
              w.on('exit', (code) => {
                if (code === 0) resolve();
                else reject(new Error(`Worker for ${slug} exited with code ${code}`));
              });
            })
        )
      );
    }
  }

  syncCatalogAudioFormat(catalogPath, catalog);
}
