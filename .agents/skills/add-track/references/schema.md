# Score Forge Data Schema Reference

Authoritative reference for `data/<slug>/track.json` and `data/<slug>/measures.json`
(or `page*.json`), derived from `scripts/build-score.mjs` and `scripts/render-wav.mjs`.

## `track.json` Top-Level Fields

| Field | Type | Notes |
| :---- | :--- | :---- |
| `slug` | `string` | Matches folder name `data/<slug>/` |
| `title`, `titleCn` | `string` | Display title (optional `titleCn`) |
| `subtitle`, `artist`, `arranger`, `rights`, `creditLine`, `description` | `string` | Landing page & score header metadata |
| `cover`, `coverAlt` | `string` | `/assets/<slug>-cover.jpg` and alt text |
| `defaultBpm` | `number` | Default playback tempo |
| `bpmRange` | `[min, max]` | Studio tempo slider bounds |
| `timeSig` | `string` | Default time signature, e.g. `"4/4"` |
| `keyLabel` | `string` | Human-readable key label |
| `keyFifths` | `number` | Circle-of-fifths key signature (`-6` = 6♭, `6` = 6♯) |
| `keyMode` | `"major" \| "minor"` | MusicXML key mode |
| `keyTransposeSemitones` | `number` | Optional whole-score pitch shift applied at build time (default `0`) |
| `spellingMode` | `"sharps" \| "eb-minor"` | Accidental spelling table when transposing |
| `tabTuningLabel` | `string` | Display label for Guitar TAB edition |
| `tabTuning` | `Array<TuningString>` | Ordered high-to-low (`string: 1..N`): `{ string, label, step, alter, octave, midi }` |
| `parts` | `Array<PartConfig>` | Ordered score parts |

## `parts[]` Fields

| Field | Type | Notes |
| :---- | :--- | :---- |
| `id` | `string` | MusicXML part ID (`"P1"`, `"P2"`, ...) |
| `key` | `string` | Key used inside `measures[].parts` |
| `name`, `label`, `shortLabel`, `abbr`, `role`, `desc` | `string` | UI & MusicXML labels |
| `clef` | `{ sign, line, octaveChange? }` | e.g. `{ sign: "G", line: 2, octaveChange: -1 }`, `{ sign: "F", line: 4, octaveChange: -1 }`, `{ sign: "percussion", line: 2 }` |
| `octaveShiftSound` | `number` | Octave delta from written to sounding pitch (`-1` for guitar/bass, `0` otherwise) |
| `grandStaff` | `boolean` | Optional; splits events across treble/bass staves at `splitMidi` |
| `splitMidi` | `number` | Split point for `grandStaff` (default `60` = C4) |
| `midiChannel` | `number` | `1..16` (`10` for drums) |
| `midiProgram` | `number` | General MIDI program (`1`-indexed) |
| `synth` | `string` | Synth engine preset (see below) |
| `defaultVol` | `number` | Mixer default volume (`0.0..1.0`, default `0.9`) |
| `homeFret` | `number` | Target fret position for auto-tab fingering solver (default `9`) |
| `showChords` | `boolean` | Render measure `chords` symbols above this part in Full Score |
| `showChordsInTab` | `boolean` | Optional override for rendering `chords` above this part in TAB edition (defaults to `showChords`) |
| `isPercussion` | `boolean` | Set `true` for drumkit part |

## Valid `synth` Presets (`scripts/render-wav.mjs`)

- `voice` — vocal / lead synth (basic pitched)
- `sax` — expressive sax/flute synth
- `piano` — acoustic grand piano synth
- `guitar-clean` — clean electric guitar synth
- `guitar-dist` — high-gain distorted guitar synth
- `bass` — standard electric pick/slap bass
- `bass-low` — low-tuned / B-standard bass
- `drums` — full percussion kit synthesizer

## `measures.json` / `page*.json` Format

```json
{
  "page": 1,
  "measures": [
    {
      "number": 1,
      "rehearsal": "Intro",
      "tempo": 156,
      "timeSig": { "beats": 4, "beatType": 4 },
      "chords": [{ "beat": 1, "symbol": "Ebm" }],
      "barline": { "left": "repeat", "right": "repeat" },
      "ending": { "number": 1, "type": "start" },
      "navigation": ["segno"],
      "parts": {
        "vocals": "rest",
        "piano": [{ "p": ["C4", "E4", "G4"], "d": 4, "dyn": "mp" }],
        "drums": [{ "hits": ["kick", "hihat"], "d": 1 }]
      }
    }
  ]
}
```

- **Part value**: `"rest"` (whole-measure rest), `Array<Event>` (single voice), or `{ "v1": [...], "v2": [...] }` (two voices).
- **Barline `right`**: `"repeat" | "double" | "final"`.
- **Ending `type`**: `"start" | "stop" | "discontinue" | "start-stop"`.
- **Navigation**: `"segno" | "coda" | "to-coda" | "ds-al-coda"`.
- **Pitched event**: `{ p: "F5" | ["D4","A4"] | null, d: <beats>, tie?, slur?, lyric?, dyn?, oct?, tech?, tab?, tabOct? }`
  - `dyn`: `"pp" | "p" | "mp" | "mf" | "f" | "ff"`
  - `oct`: `"8va-start" | "8va-stop"`
  - `tech`: `"T"` (slap thumb), `"P"` (slap pop), `"staccato"`, `"accent"`, `"fermata"`
  - `tie`: `"start" | "stop" | "continue"`
  - `tab`: explicit `[{ string, fret }]` override (otherwise solved automatically)
  - `tabOct`: optional octave shift in TAB edition
- **Drum event**: `{ hits: Array<DrumHit> | null, d: <beats> }`

## Valid `DRUM_DEFS` Hit Names (`scripts/build-score.mjs`)

| Hit Name | MIDI | Notation |
| :------- | :--- | :------- |
| `kick` | 36 | Bass Drum 1 |
| `snare` | 38 | Acoustic Snare |
| `sidestick` | 37 | Side Stick (`x`) |
| `rim` | 37 | Side Stick (`x`) |
| `hihat` | 42 | Closed Hi-Hat (`x`) |
| `hihat-open` | 46 | Open Hi-Hat (`circle-x`) |
| `hihat-pedal` | 44 | Pedal Hi-Hat (`x`) |
| `crash` | 49 | Crash Cymbal 1 (`x`) |
| `china` | 52 | Chinese Cymbal (`x`) |
| `splash` | 55 | Splash Cymbal (`circle-x`) |
| `ride` | 51 | Ride Cymbal 1 (`x`) |
| `tom-high` | 50 | High Tom |
| `tom-mid` | 47 | Low-Mid Tom |
| `tom-low` | 43 | High Floor Tom |

## Supported Chord Symbols (Play-Along Chord HUD & Mini Piano Keyboard)

Adding `chords: [{ beat, symbol }]` to measures automatically enables MusicXML
`<harmony>` symbols and Studio's Play-Along Chord HUD + 2-octave mini piano
keyboard (`C3`–`B4`, MIDI `48..71`, `web/app.js` `CHORD_INTERVALS`).

- **Format**: `<Root>[#|b]<Quality>[/<Bass>[#|b]]` using ASCII `#`/`b` (rendered as `♯`/`♭` in the UI).
- **Valid `<Quality>` suffixes**:
  - Triads & Power: `""` (major), `m` / `min`, `5`, `dim`, `aug`
  - Sevenths: `7`, `maj7` / `M7`, `m7` / `min7`, `dim7`, `m7b5`, `m(maj7)` / `mmaj7`
  - Ninths & Added: `9`, `maj9` / `M9`, `m9` / `min9`, `add9`, `add2` / `2`, `m(add9)` / `madd9`
  - Sixths & Suspensions: `6`, `m6`, `sus2`, `sus4` / `sus`, `7sus4`
  - Slash chords / inversions: append `/<Bass>` (e.g., `Eb/G`, `F#maj7/C#`, `B5/F#`)
