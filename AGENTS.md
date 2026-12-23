# AGENTS.md — Score Forge

Instructions and architectural reference for AI coding agents working in `score-forge`.

## Overview

`score-forge` is a zero-dependency Node.js (ESM, Node v24+) project that stores a structured JSON transcription of *River of Darkness* (Rock Band Cover, 140 measures, 5 parts) and compiles it into:
1. **MusicXML 4.0** (`output/river-of-darkness.musicxml`)
2. **Standard MIDI Type 1** (`output/river-of-darkness.mid`) with repeats, 1st/2nd voltas, and `D.S. al Coda` expanded (180 playback measures, ~5:20 at 135 BPM)
3. **Playback timeline** (`output/timeline.json`)
4. **Rendered WAV audio** (`output/river-of-darkness.wav` + 5 individual stems in `output/stems/`)
5. **Local interactive web viewer/player** (`web/` served by `server.mjs`)

## Source-of-Truth Pipeline

**Never hand-edit files in `output/`.** Always edit `data/page1.json`–`data/page6.json` (or the generator scripts) and rebuild:

```powershell
node scripts/build-score.mjs
node scripts/render-wav.mjs
```

- `scripts/build-score.mjs` loads `data/page*.json`, validates consecutive measure numbering and 4.0-beat sums across every active part/voice, and writes `output/river-of-darkness.musicxml`, `output/timeline.json`, and `output/river-of-darkness.mid`.
- `scripts/render-wav.mjs` reads `output/timeline.json` and synthesizes `output/river-of-darkness.wav` plus `output/stems/{voice,flute,guitar,bass,drums}.wav` (22050 Hz 16-bit PCM mono, soft-clipped and normalized).

## Data Schema (`data/page*.json`)

Each file has `{ "page": <n>, "measures": [ ... ] }`:

- **Measure fields**:
  - `number` (int, 1–140, consecutive across all files)
  - Optional: `rehearsal` (string), `tempo` (number), `chords` (`[{ beat, symbol }]`, 1-indexed beat), `barline` (`{ left?: "repeat", right?: "repeat" | "double" | "final" }`), `ending` (`{ number, type: "start" | "stop" | "discontinue" | "start-stop" }`), `navigation` (`["segno" | "coda" | "to-coda" | "ds-al-coda"]`), `timeSig` (`{ beats, beatType }`).
  - `parts`: object with keys `voice`, `flute`, `guitar`, `bass`, `drums`. Use `"rest"` for a whole-measure rest, an array of events for single-voice, or `{ "v1": [...], "v2": [...] }` for two-voice measures.
- **Pitch & Transposition Conventions**:
  - Always store **written** scientific pitches (`C4` = middle C) and **explicitly spell flats** (`Bb3`, not `B3`) even though the key signature is 1 flat (F major / D minor).
  - `guitar` (treble-8vb) and `bass` (bass-8vb) are automatically transposed `-12` semitones in MIDI/timeline output and tagged with `<clef-octave-change>-1</clef-octave-change>` + `<transpose><octave-change>-1</octave-change></transpose>` in MusicXML.
  - `flute` `8va` passages use `oct: "8va-start"` and `oct: "8va-stop"`, which emit `<octave-shift>` in MusicXML and transpose `+12` semitones in MIDI/timeline playback.
- **Pitched event**: `{ p: "F5" | ["D4","A4"] | null, d: <beats>, tie?, slur?, lyric?, dyn?, oct?, tech? }`.
  - Valid `dyn` values must be standard MusicXML dynamic tags (`pp`, `p`, `mp`, `mf`, `f`, `ff`).
- **Drum event**: `{ hits: ["kick", "snare", ...] | null, d: <beats> }`.
  - Allowed hit names (mapped in `DRUM_MAP` in `scripts/build-score.mjs`): `kick`, `snare`, `sidestick`, `rim`, `hihat`, `hihat-open`, `hihat-pedal`, `crash`, `ride`, `tom-high`, `tom-mid`, `tom-low`.

## Web Viewer & Audio Architecture (`web/` & `server.mjs`)

- **Why 5 synchronized HTML5 `<audio>` stems instead of Web Audio `AudioContext`?**
  On Windows (especially inside embedded Chromium/Electron webviews and with Bluetooth/HDMI audio endpoints), raw `AudioContext.destination` and `MediaStreamAudioDestinationNode` can fail to wake the OS audio endpoint unless another media stream is active. Using 5 native HTML5 `<audio>` elements backed by pre-rendered WAV stems works reliably everywhere while still supporting tempo scaling (`playbackRate` with `preservesPitch = true`), scrubbing, section jumps, and per-instrument Volume / Mute / Solo.
- **HTTP Range Requests**: `server.mjs` implements `206 Partial Content` (`Accept-Ranges: bytes`) so seeking and section-jumping in HTML5 `<audio>` are instant. Keep Range support intact when modifying `server.mjs`.
- **Sheet Music Rendering**: `web/index.html` loads OpenSheetMusicDisplay (OSMD) from CDN to render `/output/river-of-darkness.musicxml`.

## Windows / PowerShell Notes

- Use `;` (not `&&`) in Windows PowerShell 5.1 command chains.
- `npm.ps1` may be blocked by PowerShell execution policy; prefer invoking `node` directly (`node scripts/build-score.mjs`, `node scripts/render-wav.mjs`, `node server.mjs`).
- This project intentionally has **zero npm dependencies** — keep it dependency-free unless there is a compelling reason to add a package.

## Verification Checklist

After modifying data, scripts, or web files:
1. `node scripts/build-score.mjs` — confirm `Loaded 140 measures` and `All measures passed beat-count and sequence validation!`
2. `node scripts/render-wav.mjs` — confirm full mix + 5 stems render cleanly.
3. `node --check server.mjs; node --check web/app.js` — confirm zero syntax errors.
