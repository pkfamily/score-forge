# Score Forge — Interactive Full-Band Scores

**Live App:** https://score-forge.pages.dev

Zero-dependency Node.js (ESM) score compiler and interactive multi-stem web studio. Compiles structured JSON transcriptions into **MusicXML 4.0** (full score + Guitar TAB), **ASCII Tab**, **Standard MIDI Type 1**, **playback timelines**, and **synchronized multi-stem audio** (`faststart` M4A/AAC via `ffmpeg`, with zero-dependency WAV fallback).

## Included Scores

### 1. River of Darkness (黑暗之河) — *The Midnight* (arr. Felix Parker, CC BY-NC 4.0)
140 measures (180 playback measures with repeats & `D.S. al Coda`), 135 BPM, E♭ minor / G♭ major, **5 parts**:
- **Voice (`V.`)** — treble clef, vocal melody + lyrics
- **Flute / Sax Synth (`Fl.`)** — treble clef + `8va` passages
- **Electric Guitar (`G.`)** — treble-8vb clef, chords, arpeggios, ostinatos, chord symbols
- **Electric Bass (`B.`)** — bass-8vb clef, straight 8ths + `T`/`P` slap/pop grooves, chord symbols
- **Drumset (`Dr.`)** — percussion clef, full rock kit notation

### 2. Damocles — *Sleep Token*
172 measures, 156 BPM, **6 parts**:
- **Vocals**, **Piano (Grand Staff)**, **Clean Guitar**, **Distorted Guitar**, **Bass**, **Drums**

## Quick Start (PowerShell)

On a fresh clone, generate the local audio stems first (audio files are gitignored):

```powershell
cd C:\Users\Victor\Projects\score-forge; node scripts/render-wav.mjs
```

> **Note:** If `ffmpeg` is installed (e.g. `winget install Gyan.FFmpeg`), `render-wav.mjs` automatically encodes sample-accurate **64 kbps `faststart` M4A (AAC-LC)** stems (~2 MiB each). Otherwise—or if you pass `--wav`—it falls back to 16 kHz 16-bit PCM WAV with zero external dependencies.

Start the local web server:

```powershell
cd C:\Users\Victor\Projects\score-forge; node server.mjs
```

Then open **http://127.0.0.1:3456** (Landing Page) or **http://127.0.0.1:3456/studio** (Score Studio):

```powershell
cd C:\Users\Victor\Projects\score-forge; Start-Process "http://127.0.0.1:3456"; node server.mjs
```

Press `Ctrl+C` to stop the server.

## Features

- **Landing Page & Track Library (`/`)**: Track switcher, quick-listen full-mix preview with live section badge, clickable song-map cards, stem cards, and direct downloads.
- **Full Score & Guitar Tab Studio (`/studio`)**: Renders both the full band score and a Guitar TAB edition in the browser via OpenSheetMusicDisplay (deferred load so the UI paints immediately).
- **Instrument Visibility Filter**: Toggle individual parts on or off in both Full Score and Guitar Tab views (click to toggle, double-click or Shift+click to isolate, or **Show All**), backed by a fast LRU SVG render cache.
- **Interactive Score Display**:
  - Zoom control (50%–140%)
  - GPU-composited playhead line (`translate3d`), measure highlight, and **Auto-Follow** scrolling
  - Toggleable **Time Markers** showing song timestamps directly on the score
  - Instant (CSS-only) **Midnight Dark** and **Classic Paper** sheet music themes
- **Synchronized Multi-Stem HTML5 Audio Player**:
  - Sample-accurate `faststart` M4A stems with synchronized start/seek buffering and periodic drift correction
  - Playhead clock automatically follows the active audible (unmuted/soloed) stem
  - Play / Pause / Stop / Test controls (plus `Space` shortcut for Play/Pause)
  - Pitch-preserving Tempo slider, measure scrubber, and rehearsal section jump pills
  - Per-instrument Band Mixer (Visibility, Volume, Mute, Solo)
- **Universal Exports**: Direct downloads for MusicXML (`.musicxml`), Guitar Tab MusicXML (`-tab.musicxml`), ASCII Tab (`-tab.txt`), Standard MIDI (`.mid`), full-mix audio, and individual instrument stems.

## Project Structure

```text
score-forge/
├── data/
│   ├── river-of-darkness/                # track.json + page1.json .. page6.json (mm. 1–140)
│   └── damocles/                         # track.json + measures.json (mm. 1–172)
├── output/
│   ├── catalog.json                      # Multi-track metadata & file manifest
│   └── <slug>/
│       ├── <slug>.musicxml               # MusicXML 4.0 full score
│       ├── <slug>-tab.musicxml           # MusicXML 4.0 Guitar TAB + Drums edition
│       ├── <slug>-tab.txt                # Plain-text ASCII tablature
│       ├── <slug>.mid                    # Standard MIDI File Type 1 (repeats expanded)
│       ├── <slug>.m4a                    # Full-mix audio (gitignored; generated locally)
│       ├── timeline.json                 # Expanded playback timeline
│       └── stems/                        # Individual instrument stems (gitignored; generated locally)
├── scripts/
│   ├── build-score.mjs                   # Validates data/ -> MusicXML, Tab XML/TXT, MIDI, timeline.json, catalog.json
│   ├── render-wav.mjs                    # Parallel LUT synth + SHA-256 cache -> faststart M4A (or --wav)
│   ├── build-dist.mjs                    # Incremental static dist/ sync for Cloudflare Pages (with _headers)
│   └── import-gp.mjs                     # Guitar Pro importer helper
├── web/
│   ├── landing.html / landing.css / landing.js   # Track library & quick-preview landing page
│   ├── index.html / styles.css / app.js          # OSMD Studio, mixer, filter, playhead, & synced audio engine
│   └── assets/                                   # Optimized cover artwork
├── server.mjs                            # Zero-dependency local HTTP server (Brotli/Gzip, ETag/304, 206 Range)
├── package.json
├── README.md
└── AGENTS.md
```

## Rebuilding & Deployment

All build scripts are incremental—unchanged score files aren't rewritten, unchanged tracks skip audio rendering via SHA-256 caching, and `build-dist.mjs` only copies modified files into `dist/` (~0.4s cached):

```powershell
# 1. Validate beat counts and regenerate MusicXML, Tab XML/TXT, MIDI, timeline.json, catalog.json
node scripts/build-score.mjs

# 2. Render full mix and instrument stems (cached; pass --force to re-render or --wav for PCM WAV)
node scripts/render-wav.mjs

# 3. Build/sync static dist/ bundle for Cloudflare Pages (~25 MiB total with M4A)
node scripts/build-dist.mjs
```

You can also target a single track with `--track <slug>` (e.g. `node scripts/render-wav.mjs --track river-of-darkness --force`).

## Credits & License

- *River of Darkness* by **The Midnight** (ft. Timecop1983); arrangement by **Felix Parker** (`felixhousemus` on MuseScore), licensed under **CC BY-NC 4.0**.
- *Damocles* by **Sleep Token**.
