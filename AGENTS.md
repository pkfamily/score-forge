# AGENTS.md — Score Forge

Instructions and architectural reference for AI coding agents working in `score-forge`.

## Overview

`score-forge` is a zero-dependency Node.js (ESM, Node v24+) multi-track score compiler and interactive web studio (`river-of-darkness` and `damocles`). Each track lives under `data/<slug>/` and compiles into:
1. **MusicXML 4.0** (`output/<slug>/<slug>.musicxml` and Guitar TAB edition `output/<slug>/<slug>-tab.musicxml`)
2. **ASCII Guitar Tab** (`output/<slug>/<slug>-tab.txt`)
3. **Standard MIDI Type 1** (`output/<slug>/<slug>.mid`) with repeats, 1st/2nd voltas, and `D.S. al Coda` expanded
4. **Playback timeline & catalog** (`output/<slug>/timeline.json` and `output/catalog.json`)
5. **Rendered multi-stem audio** (`output/<slug>/<slug>.m4a` + per-part stems in `output/<slug>/stems/*.m4a`, or `.wav` fallback)
6. **Interactive web app & Cloudflare Pages bundle** (`web/` served locally by `server.mjs`, or assembled into `dist/` by `scripts/build-dist.mjs`)

## Source-of-Truth Pipeline

**Never hand-edit files in `output/` or `dist/`.** Always edit `data/<slug>/*.json` (or the generator scripts) and rebuild:

```powershell
node scripts/build-score.mjs
node scripts/render-wav.mjs
node scripts/build-dist.mjs
```

- `scripts/build-score.mjs` discovers `data/<slug>/track.json`, loads `page*.json` (or `measures.json`), validates consecutive measure numbering and beat sums across every active part/voice, and writes MusicXML, Tab XML/TXT, MIDI, `timeline.json`, and `output/catalog.json` (skipping writes when file bytes are unchanged).
- `scripts/render-wav.mjs` reads `output/<slug>/timeline.json` and synthesizes the full mix + per-part stems using a 4096-point sine LUT, multiplicative envelopes, `node:worker_threads` parallelism, and SHA-256 content caching (`.wav-cache.json`).
  - When `ffmpeg` is available (auto-detected on `PATH` and WinGet install paths), it pipes raw 16-bit PCM into **64 kbps `faststart` M4A (AAC-LC)** at `22050 Hz` (`-movflags +faststart`) for sample-accurate HTML5 `<audio>` seeking and ~2 MiB stems.
  - Pass `--wav` (or run without `ffmpeg`) to fall back to `16000 Hz` 16-bit PCM WAV. Useful flags: `--force`, `--track <slug>`, `--sr <rate>`, `--wav`.
- `scripts/build-dist.mjs` runs both build scripts and incrementally syncs `web/` + `output/` (excluding `.wav-cache.json`) into `dist/` with Cloudflare Pages `_headers`.

## Data Schema (`data/<slug>/`)

Each track folder has `track.json` (metadata, parts, clef/transposition/synth config) plus `page*.json` or `measures.json` (`{ "page": <n>, "measures": [ ... ] }`):

- **Measure fields**:
  - `number` (int, consecutive from 1)
  - Optional: `rehearsal` (string), `tempo` (number), `chords` (`[{ beat, symbol }]`, 1-indexed beat), `barline` (`{ left?: "repeat", right?: "repeat" | "double" | "final" }`), `ending` (`{ number, type: "start" | "stop" | "discontinue" | "start-stop" }`), `navigation` (`["segno" | "coda" | "to-coda" | "ds-al-coda"]`), `timeSig` (`{ beats, beatType }`).
  - `parts`: object keyed by part key (defined in `track.json`). Use `"rest"` for a whole-measure rest, an array of events for single-voice, or `{ "v1": [...], "v2": [...] }` for two-voice measures.
- **Pitch & Transposition Conventions**:
  - Store **written** scientific pitches (`C4` = middle C) and **explicitly spell accidentals** (`Bb3`, not `B3`).
  - Octave-transposing parts (`octaveShiftSound` / `clef.octaveChange` in `track.json`, e.g. guitar/bass `-1`) and `flute` `8va` passages (`oct: "8va-start"` / `"8va-stop"`) are transposed automatically in MIDI/timeline output and tagged appropriately in MusicXML.
- **Pitched event**: `{ p: "F5" | ["D4","A4"] | null, d: <beats>, tie?, slur?, lyric?, dyn?, oct?, tech?, tab?, tabOct? }`.
  - Valid `dyn` values must be standard MusicXML dynamic tags (`pp`, `p`, `mp`, `mf`, `f`, `ff`).
- **Drum event**: `{ hits: ["kick", "snare", ...] | null, d: <beats> }`.
  - Allowed hit names (mapped in `DRUM_DEFS` in `scripts/build-score.mjs`): `kick`, `snare`, `sidestick`, `rim`, `hihat`, `hihat-open`, `hihat-pedal`, `crash`, `china`, `splash`, `ride`, `tom-high`, `tom-mid`, `tom-low`.

## Web Viewer & Audio Architecture (`web/` & `server.mjs`)

- **Why synchronized HTML5 `<audio>` stems instead of Web Audio `AudioContext`?**
  On Windows (especially inside embedded Chromium/Electron webviews and with Bluetooth/HDMI audio endpoints), raw `AudioContext.destination` and `MediaStreamAudioDestinationNode` can fail to wake the OS audio endpoint unless another media stream is active. Using native HTML5 `<audio>` elements backed by pre-rendered `faststart` M4A stems works reliably everywhere while supporting pitch-preserving `playbackRate`, instant sample-accurate seeking, section jumps, and per-instrument Volume / Mute / Solo.
- **Multi-Stem Sync Invariants (`web/app.js`)**:
  - `getMasterStem()` follows the first audible (unmuted/soloed) stem so the playhead tracks what the user hears.
  - `startPlayback()` and `seekToSeconds()` wait for all stems to finish seeking/buffering (`syncAllStemsTo()`) before starting/resuming together, and `uiLoop()` re-syncs any stem that drifts `> 55ms` from the master stem.
  - Stems initialize with `preload = 'metadata'` and warm to `'auto'` after OSMD finishes rendering (or on Play).
- **OSMD Rendering & Caching Invariants (`web/app.js` & `web/styles.css`)**:
  - `web/index.html` loads OSMD with `defer` + `preconnect` so the UI paints immediately.
  - Keep `autoResize: false` in `OpenSheetMusicDisplay` options (window resize is handled via a single debounced listener in `web/app.js`); leaving `autoResize: true` leaks resize listeners across mode switches and lets OSMD clear cached `<svg>` nodes.
  - OSMD always renders with neutral `OSMD_BASE_COLORS`; **Midnight Dark** vs **Classic Paper** theme switching is pure CSS (0ms, no OSMD re-render) via `.sf-*` classes stamped in `annotateRenderedSvg()`.
  - `saveToRenderCache()` clones rendered DOM once on save so OSMD's internal backend references cannot wipe cached nodes; `restoreFromRenderCache()` swaps those detached clones directly with zero cloning on cache hits.
  - `.playhead-line` moves via GPU-composited `transform: translate3d(...)`, and `updateUI()` uses binary search + dirty-checking at 60fps. `computeMeasureBoxes()` builds per-measure `beatAnchors` from rendered notehead positions (`getStaffEntryCenterX()` / `buildMeasureBeatAnchors()`), and `updatePlayhead()` interpolates piecewise-linearly via `getPlayheadXForBeat()` — do not revert to linear measure-width interpolation (non-uniform rhythm/lyric spacing causes visible playhead drift).
- **Local Server (`server.mjs`)**:
  - Implements `206 Partial Content` (`Accept-Ranges: bytes`) for audio seeking, `ETag` / `304 Not Modified` caching, and `node:zlib` Brotli/Gzip compression for text/JSON/MusicXML/JS/CSS/HTML assets. Keep Range support intact when modifying `server.mjs`.

## Windows / PowerShell Notes

- Use `;` (not `&&`) in Windows PowerShell 5.1 command chains.
- `npm.ps1` may be blocked by PowerShell execution policy; prefer invoking `node` directly (`node scripts/build-score.mjs`, `node scripts/render-wav.mjs`, `node scripts/build-dist.mjs`, `node server.mjs`).
- This project intentionally has **zero npm dependencies** — keep it dependency-free unless there is a compelling reason to add a package.

## Verification Checklist

After modifying data, scripts, or web files:
1. `node scripts/build-score.mjs` — confirm all tracks load and `All measures passed beat-count and sequence validation!`
2. `node scripts/render-wav.mjs` — confirm full mix + stems render cleanly (or report cached up to date).
3. `node --check scripts/build-score.mjs; node --check scripts/render-wav.mjs; node --check scripts/build-dist.mjs; node --check server.mjs; node --check web/app.js; node --check web/landing.js` — confirm zero syntax errors.
4. `node scripts/build-dist.mjs` — confirm `dist/` syncs cleanly.
