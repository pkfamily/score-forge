---
name: add-lyric-glosses
description: >-
  Workflow for adding a Native / Romanization lyrics toggle (Jyutping, Pinyin,
  Romaja, Romaji) and interactive phrase-grouped hover tooltips (romanization +
  English translation) to any Score Forge song — authoring
  data/<slug>/lyrics-gloss.json, configuring lyricLabels in track.json,
  injecting per-note romanization into measures.json, and verifying MusicXML,
  timeline.json, and live SVG hover highlights. Use when the user asks to add
  pinyin, jyutping, romaja, romaji, romanized lyrics, or hover translations to
  a Cantonese, Mandarin, Korean, or Japanese track.
---

# Add Multi-Language Lyric Toggle & Hover Glosses

Score Forge Studio's **Native / Romanized** lyrics toggle (`#lyric-mode-switch`)
and **phrase-grouped hover tooltips** (`annotateLyricGlosses` in `web/app.js`)
activate **automatically** for any track whose vocal events have `lyricRoman`
(or `lyricPinyin`) and whose folder contains `data/<slug>/lyrics-gloss.json`.
No web UI code changes are needed for Cantonese, Mandarin, Korean, or Japanese.

## Language Presets (`track.json` → `lyricLabels`)

Add `lyricLabels` to `data/<slug>/track.json` so the toggle buttons display the
right labels for the track's language:

| Language | `native` | `roman` | Notes |
| --- | --- | --- | --- |
| **Cantonese** | `"中文"` | `"Jyutping"` | 1 char = 1 syllable (e.g. `oi3`, `soeng5`) |
| **Mandarin** | `"中文"` | `"Pinyin"` | 1 char = 1 syllable (e.g. `ài`, `shàng` or `ai4`) |
| **Korean** | `"한국어"` | `"Romaja"` | 1 Hangul syllable block = 1 note (e.g. `sa`, `rang`) |
| **Japanese** | `"日本語"` | `"Romaji"` | Use `tokens` array when a note holds multi-char kana (`きゃ`, `しょ`) or kanji |

Example in `data/<slug>/track.json`:

```json
"lyricLabels": {
  "native": "한국어",
  "roman": "Romaja"
}
```

## 1. Inspect Existing Vocal Lyrics by Measure

Dump the track's existing vocal lyrics so you can align phrases and romanization
1-to-1 against the score:

```powershell
node -e "
const fs = require('fs');
const slug = '<slug>';
const files = fs.existsSync('data/' + slug + '/measures.json')
  ? ['measures.json']
  : fs.readdirSync('data/' + slug).filter(f => /^page\d+\.json$/.test(f)).sort((a,b) => parseInt(a.slice(4)) - parseInt(b.slice(4)));
for (const f of files) {
  const data = JSON.parse(fs.readFileSync('data/' + slug + '/' + f, 'utf8'));
  for (const m of data.measures) {
    for (const [partKey, val] of Object.entries(m.parts || {})) {
      if (!val || val === 'rest') continue;
      const lists = Array.isArray(val) ? [val] : [val.v1, val.v2, val.rh, val.lh].filter(Array.isArray);
      const lyr = lists.flat().filter(e => e.lyric).map(e => e.lyric);
      if (lyr.length) console.log('m.' + m.number + ' [' + partKey + ']: ' + lyr.join(' '));
    }
  }
}
"
```

## 2. Author `data/<slug>/lyrics-gloss.json`

Create `data/<slug>/lyrics-gloss.json` with an ordered `phrases` array covering
every vocal lyric event in score order. **Group multi-character words, idioms,
and particles together** whenever the English meaning only makes sense as a
unit — phrases can freely span across measure barlines!

### Schema

```json
{
  "phrases": [
    { "native": "사랑해", "roman": "sa rang hae", "en": "I love you" },
    { "native": "오늘", "roman": "o neul", "en": "today" }
  ]
}
```

- `native` (or legacy `zh`): Combined display text shown in the hover tooltip.
- `roman` (or legacy `py`): Space-separated romanized syllables — **must have
  the exact same token count** as the note-level lyric events in that phrase.
- `en`: Concise, natural English translation for the combined phrase.
- `tokens` *(optional — mainly for Japanese or multi-character single notes)*:
  Explicit array of note-level strings matching each `ev.lyric` in `measures.json`
  when splitting `native` by Unicode codepoint wouldn't match note boundaries:
  ```json
  { "native": "今日", "tokens": ["きょ", "う"], "roman": "kyo u", "en": "today" }
  ```
  ```json
  { "native": "愛してる", "tokens": ["愛", "し", "て", "る"], "roman": "ai shi te ru", "en": "I love you" }
  ```

### Grouping Guidelines

- Combine 2–4 character words and idioms (`欢天喜地`, `体贴入微`, `사랑해`,
  `ありがとう`) so hovering any character highlights the entire phrase on the
  score and shows the full combined translation.
- Keep standalone pronouns or particles (`你`, `我`, `但`, `は`, `の`) as
  single-token entries unless they form a fixed expression (`爱上了`, `再见了`,
  `有没有`).
- Never skip repeated choruses — `phrases` must match every sung lyric event in
  measure order from measure 1 to the end.

## 3. Inject Romanization into `measures.json`

Run the bundled helper script to populate `lyricRoman` on every vocal event in
`data/<slug>/measures.json` (or `page*.json`) directly from `lyrics-gloss.json`,
avoiding duplicate manual entry:

```powershell
node .agents/skills/add-lyric-glosses/scripts/inject-romanization.mjs <slug>
```

The script aborts with the exact measure number and syllable index if any token
mismatches `measures.json`.

## 4. Rebuild & Verify

Run the standard Score Forge build and syntax checks:

```powershell
node --check scripts/build-score.mjs; node --check web/app.js; node scripts/build-dist.mjs
```

Confirm in the build output:
- `All measures passed beat-count and sequence validation!`
- `Validated lyrics-gloss.json (<N> phrases, <M> syllables)`
- `output/<slug>/timeline.json` contains `hasPinyinLyrics: true`, `lyricLabels`,
  and `lyricGlosses`.
- `output/<slug>/<slug>.musicxml` and `*-tab.musicxml` emit `<lyric number="2">`
  alongside `<lyric number="1">`.

## 5. Browser Verification Checklist

Open `http://127.0.0.1:3456/studio?track=<slug>` (and `?track=<slug>&lyrics=roman`):
1. Toggle button displays `<native> | <roman>` labels from `track.json`.
2. Switching to `<roman>` re-renders cleanly via OSMD with zero overlapping
   syllables, and switching back to `<native>` restores instantly from cache.
3. Hovering any character of a multi-character phrase highlights **all**
   characters in that phrase simultaneously (including across barlines) and
   shows the combined native text, romanization, and English translation.
4. Hovering a notehead still displays the normal pitch tooltip and clears lyric
   highlights.
