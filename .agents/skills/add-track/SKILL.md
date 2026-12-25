---
name: add-track
description: >-
  End-to-end runbook for adding a new multi-track song to Score Forge — from a
  Guitar Pro (.gp) file or sheet-music reference images through data/<slug>/
  authoring, cover art, MusicXML/MIDI/tab compilation, M4A stem synthesis, and
  dist/ verification. Use when the user asks to add, import, or transcribe a
  new song or track.
---

# Add a Track to Score Forge

Follow this procedure when adding a new track under `data/<slug>/`.
For the complete `track.json` and `measures.json` field reference, valid synth
presets, and drum hit names, read [references/schema.md](./references/schema.md).

## 1. Choose a Slug and Stage References

1. Pick a lowercase hyphenated `<slug>` (e.g., `river-of-darkness`, `damocles`).
2. Place source material (`.gp`, `.mid`, sheet-music PNGs/PDFs) under
   `reference/<slug>/` (gitignored).

## 2. Extract or Author Measure Data

### Option A: Importing from Guitar Pro (`.gp` / GP8)
1. Inspect the archive's tracks, tunings, tempo, and drum articulations first:
   ```powershell
   node scripts/import-gp.mjs --inspect reference/<slug>/<file>.gp
   ```
2. Adapt or extend `scripts/import-gp.mjs` (or write a track-specific importer)
   to emit `data/<slug>/measures.json`.
3. Watch for these common GP8 pitfalls:
   - **Octave transposition**: Guitar (`treble-8vb`) and Bass (`bass-8vb`) must
     store **written** pitches (+1 octave above sounding pitch) when
     `octaveShiftSound: -1` is set in `track.json`.
   - **Capo / detuned tracks**: Verify each guitar/bass track's sounding key
     against the rest of the band before finalizing `tab` / `transposeSemitones`.
   - **Unmapped drum articulations**: Check the drum mapping report and make
     sure every hit maps to a valid `DRUM_DEFS` key (see
     [references/schema.md](./references/schema.md)).

### Option B: Transcribing from Sheet Music Images
1. Split long scores into `data/<slug>/page1.json`, `page2.json`, ... (each
   with `{ "page": <n>, "measures": [...] }`) or a single `measures.json`.
2. Store **written** scientific pitches (`C4` = middle C) with **explicit
   accidentals** (`Bb3`, `F#4`), consecutive `number` values starting at `1`,
   and exact beat sums per part/voice.

## 3. Author `data/<slug>/track.json`

Create `data/<slug>/track.json` using an existing track
(`data/river-of-darkness/track.json` or `data/damocles/track.json`) and
[references/schema.md](./references/schema.md) as a template:
- Set `slug`, `title`, `artist`, `defaultBpm`, `bpmRange`, `timeSig`,
  `keyLabel`, `keyFifths`, `keyMode`, `spellingMode`, `tabTuningLabel`, and
  `tabTuning` (6- or 7-string, ordered string `1` high to `N` low).
- Define each instrument in `parts` with unique `id` (`P1`, `P2`, ...), `key`
  matching `measures[].parts`, `clef`, `octaveShiftSound`, `midiChannel` (`10`
  for drums), `midiProgram`, `synth`, and `defaultVol`.
- Add `"grandStaff": true` + `"splitMidi": 60` for piano grand staff, and
  `"isPercussion": true` for drums.

## 4. Add Play-Along Chord HUD & Chord Symbols

Populate `chords: [{ beat, symbol }]` on measures in `data/<slug>/measures.json`
(or in the track's importer script) and set `"showChords": true` on the primary
part in `track.json`. This automatically enables both MusicXML `<harmony>`
chord symbols and Score Forge Studio's **Play-Along Chord HUD & 2-octave Mini
Piano Keyboard**.
- Follow [add-chord-hud](../add-chord-hud/SKILL.md) for the harmony-analysis
  script and verification steps.
- Use only chord qualities supported by both `scripts/build-score.mjs` and
  `web/app.js` (listed in [references/schema.md](./references/schema.md)).

## 5. Add Cover Artwork

- **Always ask the user before generating cover art**: propose the image
  generation prompt (scene, mood, style, aspect ratio) and wait for the user to
  approve or revise it before invoking the image generator.
- Once approved and generated, optimize the image (e.g., 800×800 JPEG ~100–150 KB),
  save it to `web/assets/<slug>-cover.jpg`, and set `"cover": "/assets/<slug>-cover.jpg"`
  and `"coverAlt"` in `track.json`.

## 6. Build, Render, and Verify

Run the full pipeline from the repository root (PowerShell):

```powershell
node scripts/build-score.mjs
node scripts/render-wav.mjs --track <slug>
node scripts/build-dist.mjs
```

### Verification Checklist
1. `build-score.mjs` prints `All measures passed beat-count and sequence validation!`
   and updates `output/catalog.json`.
2. `render-wav.mjs` produces `output/<slug>/<slug>.m4a` and per-part stems in
   `output/<slug>/stems/*.m4a` (not `.wav`, unless `--wav` was intentionally
   requested).
3. `build-dist.mjs` syncs `dist/` cleanly with zero errors.
4. Start `node server.mjs` and spot-check `http://127.0.0.1:3456/` (landing card
   + quick preview) and `http://127.0.0.1:3456/studio?track=<slug>` (Full Score,
   Guitar TAB view, instrument filter, and stem playback/seeking).
