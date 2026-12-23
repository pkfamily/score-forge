# Score Forge — River of Darkness (Rock Band Cover)

Local recreation of **River of Darkness** (*The Midnight*, arr. Felix Parker, CC BY-NC 4.0) across all **6 pages / 140 measures** and all **5 parts**:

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

- **Sheet Music Rendering**: Renders `output/river-of-darkness.musicxml` in the browser via OpenSheetMusicDisplay with zoom control.
- **5-Stem HTML5 Audio Player**: Synchronized WAV stems (`voice`, `flute`, `guitar`, `bass`, `drums`) with:
  - Play / Pause / Stop / Test controls
  - Tempo slider (70–180 BPM, pitch-preserving)
  - Measure scrubber & section jump pills (`Prelude`, `Intro`, `Verse 1`, `Chorus 1+2`, `Verse 2+3`, `Chorus 3`, `Bridge`, `Duetto`, `Interlude`, `Postlude`, `Outro`)
  - Per-instrument Band Mixer (Volume, Mute, Solo)
- **Universal Exports**: Direct downloads for MusicXML (`.musicxml`), Standard MIDI (`.mid`), and full-mix WAV (`.wav`).

## Project Structure

```text
score-forge/
├── data/
│   └── page1.json .. page6.json      # Source transcription (mm. 1–140)
├── output/
│   ├── river-of-darkness.musicxml    # MusicXML 4.0 full score (opens in MuseScore, Guitar Pro, etc.)
│   ├── river-of-darkness.mid         # Standard MIDI File Type 1 (6 tracks, repeats expanded)
│   ├── river-of-darkness.wav         # Full-mix rendered WAV (5:22 @ 135 BPM)
│   ├── timeline.json                 # Expanded playback timeline (180 measures w/ repeats & D.S. al Coda)
│   └── stems/                        # Individual instrument WAV stems (voice, flute, guitar, bass, drums)
├── scripts/
│   ├── build-score.mjs               # Validates data/page*.json -> MusicXML, MIDI, timeline.json
│   └── render-wav.mjs                # Synthesizes full mix + 5 WAV stems from timeline.json
├── web/
│   ├── index.html                    # Score viewer & mixer UI
│   ├── styles.css                    # Dark studio theme
│   └── app.js                        # OSMD renderer + 5-stem HTML5 audio engine
├── server.mjs                        # Zero-dependency local HTTP server (with Range request support)
├── package.json
├── README.md
└── AGENTS.md
```

## Rebuilding After Edits

If you edit any measure in `data/page1.json`–`data/page6.json`:

```powershell
# 1. Validate beat counts and regenerate MusicXML, MIDI, and timeline.json
node scripts/build-score.mjs

# 2. Re-render the full WAV mix and 5 instrument stems
node scripts/render-wav.mjs
```

## Credits & License

- Original song: *River of Darkness* by **The Midnight** (ft. Timecop1983)
- Arrangement: **Felix Parker** (`felixhousemus` on MuseScore), licensed under **CC BY-NC 4.0**
