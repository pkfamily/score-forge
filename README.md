# Score Forge — River of Darkness (Rock Band Cover)

**Live App:** https://score-forge.pages.dev

Local and web recreation of **River of Darkness** (*The Midnight*, arr. Felix Parker, CC BY-NC 4.0) across all **6 pages / 140 measures** and all **5 parts**:

- **Voice (`V.`)** — treble clef, vocal melody + lyrics
- **Flute (`Fl.`)** — treble clef + `8va` passages
- **Electric Guitar (`G.`)** — treble-8vb clef, clean/distorted chords, arpeggios, ostinatos, chord symbols
- **Electric Bass (`B.`)** — bass-8vb clef, straight 8ths + `T`/`P` slap/pop grooves, chord symbols
- **Drumset (`Dr.`)** — percussion clef, full rock kit notation

## Quick Start (PowerShell)

On a fresh clone, generate the local WAV audio stems first (WAV files are gitignored):

```powershell
cd C:\Users\Victor\Projects\score-forge; node scripts/render-wav.mjs
```

Start the local web score viewer and 5-stem audio player:

```powershell
cd C:\Users\Victor\Projects\score-forge; node server.mjs
```

Then open **http://127.0.0.1:3456** in your browser (or launch it automatically):

```powershell
cd C:\Users\Victor\Projects\score-forge; Start-Process "http://127.0.0.1:3456"; node server.mjs
```

Press `Ctrl+C` to stop the server.

## Features

- **Full Score & Guitar Tab Views**: Renders both the standard 5-part score (`output/river-of-darkness.musicxml`) and a 6-string standard-tuning (`E A D G B E`) Guitar TAB edition (`output/river-of-darkness-tab.musicxml`) in the browser via OpenSheetMusicDisplay.
- **Instrument Visibility Filter**: Toggle individual parts on or off in both Full Score and Guitar Tab views (click to toggle, double-click to isolate, or **Show All**), backed by debounced updates and an LRU SVG render cache.
- **Interactive Score Display**:
  - Zoom control (50%–140%)
  - Live playhead line, measure highlight, and **Auto-Follow** scrolling
  - Toggleable **Time Markers** showing song timestamps directly on the score
  - **Midnight Dark** and **Classic Paper** sheet music themes
- **5-Stem HTML5 Audio Player**: Synchronized WAV stems (`voice`, `flute`, `guitar`, `bass`, `drums`) with:
  - Play / Pause / Stop / Test controls (plus `Space` shortcut for Play/Pause)
  - Tempo slider (70–180 BPM, pitch-preserving)
  - Measure scrubber & section jump pills (`Prelude`, `Intro`, `Verse 1`, `Chorus 1+2`, `Verse 2+3`, `Chorus 3`, `Bridge`, `Duetto`, `Interlude`, `Postlude`, `Outro`)
  - Per-instrument Band Mixer (Volume, Mute, Solo)
- **Universal Exports**: Direct downloads from the top bar for MusicXML (`.musicxml`), Guitar Tab MusicXML (`-tab.musicxml`), ASCII Tab (`-tab.txt`), and Standard MIDI (`.mid`), plus local full-mix WAV synthesis (`output/river-of-darkness.wav`).

## Project Structure

```text
score-forge/
├── data/
│   └── page1.json .. page6.json          # Source transcription (mm. 1–140)
├── output/
│   ├── river-of-darkness.musicxml        # MusicXML 4.0 full score (opens in MuseScore, Guitar Pro, etc.)
│   ├── river-of-darkness-tab.musicxml    # MusicXML 4.0 6-string Guitar TAB + Drums edition
│   ├── river-of-darkness-tab.txt         # Plain-text ASCII tablature
│   ├── river-of-darkness.mid             # Standard MIDI File Type 1 (6 tracks, repeats expanded)
│   ├── river-of-darkness.wav             # Full-mix rendered WAV (gitignored; generated locally)
│   ├── timeline.json                     # Expanded playback timeline (180 measures w/ repeats & D.S. al Coda)
│   └── stems/                            # Individual instrument WAV stems (gitignored; generated locally)
├── scripts/
│   ├── build-score.mjs                   # Validates data/page*.json -> MusicXML, Tab XML/TXT, MIDI, timeline.json
│   ├── render-wav.mjs                    # Synthesizes full mix + 5 WAV stems from timeline.json
│   └── build-dist.mjs                    # Builds static dist/ bundle for Cloudflare Pages (with _headers)
├── web/
│   ├── index.html                        # Score viewer & mixer UI
│   ├── styles.css                        # Midnight Dark & Classic Paper themes
│   └── app.js                            # OSMD renderer, instrument filter, playhead, & 5-stem audio engine
├── server.mjs                            # Zero-dependency local HTTP server (with Range request support)
├── package.json
├── README.md
└── AGENTS.md
```

## Rebuilding & Deployment

If you edit any measure in `data/page1.json`–`data/page6.json`:

```powershell
# 1. Validate beat counts and regenerate MusicXML, Tab XML/TXT, MIDI, and timeline.json
node scripts/build-score.mjs

# 2. Re-render the full WAV mix and 5 instrument stems
node scripts/render-wav.mjs
```

To build a static bundle in `dist/` for **Cloudflare Pages** (runs both build scripts, copies `web/` and `output/` assets excluding the unused full-mix WAV, and generates `_headers` for MusicXML/MIDI/WAV MIME types):

```powershell
node scripts/build-dist.mjs
```

## Credits & License

- Original song: *River of Darkness* by **The Midnight** (ft. Timecop1983)
- Arrangement: **Felix Parker** (`felixhousemus` on MuseScore), licensed under **CC BY-NC 4.0**
