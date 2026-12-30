let INSTRUMENTS = [];
let PART_ID_TO_KEY = {};
let BASE_BPM = 135;
let SCORE_URLS = {
  full: '/output/river-of-darkness/river-of-darkness.musicxml',
  tab: '/output/river-of-darkness/river-of-darkness-tab.musicxml',
};
let STEMS_DIR = '/output/river-of-darkness/stems';
let AUDIO_EXT = 'm4a';
let CURRENT_TRACK = null;

// Render OSMD once with neutral black-on-transparent colors; Midnight Dark theme is applied via pure CSS
const OSMD_BASE_COLORS = {
  defaultColorMusic: '#000000',
  defaultColorTitle: '#000000',
  defaultColorLabel: '#000000',
  defaultColorRest: '#000000',
  defaultColorStem: '#000000',
  defaultColorNotehead: '#000000',
  pageBackgroundColor: 'transparent',
};

const state = {
  timeline: null,
  osmd: null,
  stems: {},
  muted: {},
  soloed: {},
  visibleParts: {},
  volumes: {},
  bpm: BASE_BPM,
  zoom: 1.0,
  userSetZoom: false,
  isPlaying: false,
  rafId: null,
  theme: 'dark',
  scoreMode: 'full',
  lyricMode: 'zh',
  tabTuningId: 'default',
  tabOctaveShift: 0,
  osmdLoadedMode: 'full',
  xmlCache: {},
  renderCache: new Map(),
  activeCacheKey: null,
  filterRenderTimer: null,
  followScore: true,
  showTimeMarkers: true,
  showChordHud: true,
  showNoteNames: false,
  hoveredNoteHit: null,
  hoveredLyricGroup: null,
  hoveredLyricEls: [],
  measureBoxes: new Map(),
  timeMarkerEntries: [],
  chordEvents: [],
  pianoKeyEls: new Map(),
  nextChordBeat: null,
  lastHighlightedMeasure: null,
  lastScrolledSystemY: null,
  sectionPillEntries: [],
  stemsWarmed: false,
  uiCache: {
    timeCurrent: '',
    timeTotal: '',
    progressVal: -1,
    measureBadge: '',
    playheadTag: '',
    playheadHeight: -1,
    activeMarkerStep: -1,
    activeSectionIdx: -1,
    activeChordIdx: -2,
    nextCountdown: '',
    nextProgressPct: -1,
  },
};

const els = {
  trackSelect: document.getElementById('track-select'),
  topbarHomeLink: document.getElementById('topbar-home-link'),
  btnHomeLink: document.getElementById('btn-home-link'),
  sidebarCoverLink: document.getElementById('sidebar-cover-link'),
  studioCoverImg: document.getElementById('studio-cover-img'),
  studioTitle: document.getElementById('studio-title'),
  studioTitleCn: document.getElementById('studio-title-cn'),
  studioSubtitle: document.getElementById('studio-subtitle'),
  sidebarCoverImg: document.getElementById('sidebar-cover-img'),
  sidebarTitleCn: document.getElementById('sidebar-title-cn'),
  sidebarTitle: document.getElementById('sidebar-title'),
  dlMusicxml: document.getElementById('dl-musicxml'),
  dlTabxml: document.getElementById('dl-tabxml'),
  dlTabtxt: document.getElementById('dl-tabtxt'),
  dlMidi: document.getElementById('dl-midi'),
  infoKey: document.getElementById('info-key'),
  infoTime: document.getElementById('info-time'),
  infoTempo: document.getElementById('info-tempo'),
  infoTuning: document.getElementById('info-tuning'),
  btnPlay: document.getElementById('btn-play'),
  btnPause: document.getElementById('btn-pause'),
  btnStop: document.getElementById('btn-stop'),
  btnTestAudio: document.getElementById('btn-test-audio'),
  btnModeFull: document.getElementById('btn-mode-full'),
  btnModeTab: document.getElementById('btn-mode-tab'),
  btnMobileMixer: document.getElementById('btn-mobile-mixer'),
  btnMobileOptions: document.getElementById('btn-mobile-options'),
  btnCloseMixer: document.getElementById('btn-close-mixer'),
  drawerBackdrop: document.getElementById('drawer-backdrop'),
  mixerPanel: document.getElementById('mixer-panel'),
  tabTuningSelect: document.getElementById('tab-tuning-select'),
  tabOctaveControl: document.getElementById('tab-octave-control'),
  btnTabOctDown: document.getElementById('btn-tab-oct-down'),
  btnTabOctReset: document.getElementById('btn-tab-oct-reset'),
  btnTabOctUp: document.getElementById('btn-tab-oct-up'),
  lyricModeSwitch: document.getElementById('lyric-mode-switch'),
  btnLyricsZh: document.getElementById('btn-lyrics-zh'),
  btnLyricsPinyin: document.getElementById('btn-lyrics-pinyin'),
  btnFollow: document.getElementById('btn-follow'),
  btnTimeMarkers: document.getElementById('btn-time-markers'),
  btnChordHud: document.getElementById('btn-chord-hud'),
  btnNoteNames: document.getElementById('btn-note-names'),
  btnTheme: document.getElementById('btn-theme'),
  noteTooltip: document.getElementById('note-tooltip'),
  chordHud: document.getElementById('chord-hud'),
  chordNowSymbol: document.getElementById('chord-now-symbol'),
  chordNowNotes: document.getElementById('chord-now-notes'),
  chordPianoSvg: document.getElementById('chord-piano-svg'),
  chordHudNext: document.getElementById('chord-hud-next'),
  chordNextCountdown: document.getElementById('chord-next-countdown'),
  chordNextSymbol: document.getElementById('chord-next-symbol'),
  chordNextFill: document.getElementById('chord-next-fill'),
  timeCurrent: document.getElementById('time-current'),
  timeTotal: document.getElementById('time-total'),
  measureBadge: document.getElementById('measure-badge'),
  audioState: document.getElementById('audio-state'),
  tempoSlider: document.getElementById('tempo-slider'),
  tempoVal: document.getElementById('tempo-val'),
  zoomSlider: document.getElementById('zoom-slider'),
  zoomVal: document.getElementById('zoom-val'),
  progressSlider: document.getElementById('progress-slider'),
  sectionPills: document.getElementById('section-pills'),
  mixerChannels: document.getElementById('mixer-channels'),
  instrumentFilterPills: document.getElementById('instrument-filter-pills'),
  btnFilterAll: document.getElementById('btn-filter-all'),
  filterStatus: document.getElementById('filter-status'),
  infoMeasures: document.getElementById('info-measures'),
  infoParts: document.getElementById('info-parts'),
  scoreStatus: document.getElementById('score-status'),
  scoreViewport: document.getElementById('score-viewport'),
  scoreStage: document.getElementById('score-stage'),
  osmdContainer: document.getElementById('osmd-container'),
  timeMarkersOverlay: document.getElementById('time-markers-overlay'),
  measureHighlight: document.getElementById('measure-highlight'),
  playheadLine: document.getElementById('playhead-line'),
  playheadTag: document.getElementById('playhead-tag'),
};

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function getMasterStem() {
  if (!INSTRUMENTS.length) return null;
  const anySolo = Object.values(state.soloed).some(Boolean);
  for (const inst of INSTRUMENTS) {
    const active = anySolo ? Boolean(state.soloed[inst.key]) : !state.muted[inst.key];
    if (active && state.stems[inst.key]) return state.stems[inst.key];
  }
  return state.stems[INSTRUMENTS[0].key] || null;
}

function initStems() {
  state.stemsWarmed = false;
  for (const inst of INSTRUMENTS) {
    const audio = new Audio(`${STEMS_DIR}/${inst.key}.${AUDIO_EXT}`);
    audio.preload = 'metadata';
    audio.volume = state.volumes[inst.key];
    audio.playbackRate = state.bpm / BASE_BPM;
    if ('preservesPitch' in audio) audio.preservesPitch = true;
    state.stems[inst.key] = audio;
  }
  const first = INSTRUMENTS.length ? state.stems[INSTRUMENTS[0].key] : null;
  if (first) first.addEventListener('ended', stopPlayback);
  updateAudioBadge('HTML5 Audio ready');
}

function waitForStemReady(audio, timeoutMs = 1500) {
  if (!audio) return Promise.resolve();
  if (!audio.seeking && audio.readyState >= 3) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      audio.removeEventListener('seeked', onEvent);
      audio.removeEventListener('canplay', onEvent);
      audio.removeEventListener('error', done);
      resolve();
    };
    const onEvent = () => {
      if (!audio.seeking && audio.readyState >= 3) done();
    };
    const timer = setTimeout(done, timeoutMs);
    audio.addEventListener('seeked', onEvent);
    audio.addEventListener('canplay', onEvent);
    audio.addEventListener('error', done);
  });
}

async function syncAllStemsTo(targetTime) {
  const clamped = Math.max(0, targetTime);
  const waits = [];
  for (const inst of INSTRUMENTS) {
    const a = state.stems[inst.key];
    if (!a) continue;
    if (a.preload !== 'auto') a.preload = 'auto';
    if (Math.abs(a.currentTime - clamped) > 0.02 || a.readyState < 3) {
      a.currentTime = clamped;
    }
    waits.push(waitForStemReady(a));
  }
  await Promise.all(waits);
}

let seekSeq = 0;

function warmStems() {
  if (state.stemsWarmed) return;
  state.stemsWarmed = true;
  for (const inst of INSTRUMENTS) {
    const audio = state.stems[inst.key];
    if (audio && audio.preload !== 'auto') {
      audio.preload = 'auto';
    }
  }
}

function updateAudioBadge(text) {
  if (els.audioState) els.audioState.textContent = text;
}

function applyMixer() {
  const anySolo = Object.values(state.soloed).some(Boolean);
  for (const inst of INSTRUMENTS) {
    const audio = state.stems[inst.key];
    if (!audio) continue;
    const active = anySolo ? Boolean(state.soloed[inst.key]) : !state.muted[inst.key];
    audio.muted = !active;
    audio.volume = state.volumes[inst.key];
  }
}

function applyTempo() {
  const rate = state.bpm / BASE_BPM;
  for (const inst of INSTRUMENTS) {
    const audio = state.stems[inst.key];
    if (audio) audio.playbackRate = rate;
  }
  smoothClock.lastRate = rate;
}

async function seekToSeconds(sec, forceScroll = true) {
  const clamped = Math.max(0, sec);
  const seq = ++seekSeq;
  const wasPlaying = state.isPlaying;

  if (wasPlaying) {
    for (const inst of INSTRUMENTS) {
      if (state.stems[inst.key]) state.stems[inst.key].pause();
    }
  }

  for (const inst of INSTRUMENTS) {
    const audio = state.stems[inst.key];
    if (audio) audio.currentTime = clamped;
  }
  resetSmoothClock(clamped);
  if (forceScroll) {
    state.lastScrolledSystemY = null;
  }
  updateUI({ forceScroll });

  if (wasPlaying) {
    await syncAllStemsTo(clamped);
    if (seq !== seekSeq || !state.isPlaying) return;
    try {
      await Promise.all(INSTRUMENTS.map((inst) => state.stems[inst.key].play()));
      resetSmoothClock(clamped);
    } catch (err) {
      console.error('Resume after seek failed:', err);
    }
  }
}

// High-resolution playback clock interpolator:
// HTML5 <audio>.currentTime updates in coarse steps (~50-250ms on Chromium/Windows).
// Between audio clock ticks we advance smoothly using performance.now() * playbackRate,
// and gently phase-lock whenever master.currentTime advances (or snap on seeks/jumps).
const smoothClock = {
  lastMediaTime: -1,
  lastPerfMs: 0,
  lastRate: 1,
  masterRef: null,
  smoothedTime: 0,
};

function resetSmoothClock(mediaTime = null) {
  const master = getMasterStem();
  const t = mediaTime !== null ? mediaTime : (master ? master.currentTime : 0);
  smoothClock.lastMediaTime = t;
  smoothClock.lastPerfMs = performance.now();
  smoothClock.lastRate = state.bpm / BASE_BPM;
  smoothClock.masterRef = master;
  smoothClock.smoothedTime = t;
}

function getCurrentSeconds(nowMs) {
  const master = getMasterStem();
  if (!master) return 0;
  const raw = master.currentTime;

  if (!state.isPlaying || master.paused || master.seeking || master.ended || master.readyState < 3) {
    smoothClock.lastMediaTime = raw;
    smoothClock.lastPerfMs = nowMs ?? performance.now();
    smoothClock.lastRate = state.bpm / BASE_BPM;
    smoothClock.masterRef = master;
    smoothClock.smoothedTime = raw;
    return raw;
  }

  const now = nowMs ?? performance.now();
  const rate = master.playbackRate || (state.bpm / BASE_BPM);

  if (
    smoothClock.masterRef !== master ||
    smoothClock.lastMediaTime < 0 ||
    Math.abs(raw - smoothClock.smoothedTime) > 0.25
  ) {
    smoothClock.masterRef = master;
    smoothClock.lastMediaTime = raw;
    smoothClock.lastPerfMs = now;
    smoothClock.lastRate = rate;
    smoothClock.smoothedTime = raw;
    return raw;
  }

  const dtSec = Math.max(0, Math.min(0.1, (now - smoothClock.lastPerfMs) / 1000));
  let predicted = smoothClock.smoothedTime + dtSec * rate;

  if (raw !== smoothClock.lastMediaTime) {
    // Audio clock just ticked: softly phase-lock without visible micro-stutter
    const err = raw - predicted;
    predicted += err * 0.35;
    smoothClock.lastMediaTime = raw;
  } else {
    // Cap extrapolation if audio stalls while buffering (allow up to 350ms for coarse WASAPI ticks)
    const maxAhead = smoothClock.lastMediaTime + 0.35 * rate;
    if (predicted > maxAhead) predicted = maxAhead;
  }

  if (predicted < smoothClock.smoothedTime) {
    predicted = smoothClock.smoothedTime;
  }

  smoothClock.lastPerfMs = now;
  smoothClock.lastRate = rate;
  smoothClock.smoothedTime = predicted;
  return predicted;
}

function isMobileViewport() {
  return window.innerWidth <= 640;
}

function getDefaultZoomForViewport() {
  if (window.innerWidth <= 640) return 0.55;
  if (window.innerWidth <= 900) return 0.85;
  return 1.0;
}

function getOsmdOptions() {
  const isMobile = isMobileViewport();
  return {
    autoResize: false,
    autoGenerateMultipleRestMeasuresFromRestMeasures: false,
    drawTitle: !isMobile,
    drawSubtitle: !isMobile,
    drawComposer: !isMobile,
    drawCredits: !isMobile,
    drawPartNames: !isMobile,
    drawMeasureNumbers: true,
    ...OSMD_BASE_COLORS,
  };
}

function syncZoomControlsUI(zoomVal = state.zoom) {
  const pct = Math.round(zoomVal * 100);
  if (els.zoomSlider) els.zoomSlider.value = String(pct);
  if (els.zoomVal) els.zoomVal.textContent = `${pct}%`;
}

function applyBaseRulesToOSMD() {
  if (!state.osmd) return;
  const isMobile = isMobileViewport();
  state.osmd.setOptions(getOsmdOptions());
  if (state.osmd.EngravingRules) {
    const r = state.osmd.EngravingRules;
    r.DefaultColorMusic = OSMD_BASE_COLORS.defaultColorMusic;
    r.DefaultColorTitle = OSMD_BASE_COLORS.defaultColorTitle;
    r.DefaultColorLabel = OSMD_BASE_COLORS.defaultColorLabel;
    r.DefaultColorRest = OSMD_BASE_COLORS.defaultColorRest;
    r.DefaultColorStem = OSMD_BASE_COLORS.defaultColorStem;
    r.DefaultColorNotehead = OSMD_BASE_COLORS.defaultColorNotehead;
    r.PageBackgroundColor = OSMD_BASE_COLORS.pageBackgroundColor;
    r.RenderMultipleRestMeasures = false;
    const isRomanLyrics = state.lyricMode === 'pinyin' && Boolean(CURRENT_TRACK?.hasPinyinLyrics);
    if (isMobile) {
      r.PageLeftMargin = isRomanLyrics ? 1.2 : 0.8;
      r.PageRightMargin = isRomanLyrics ? 1.6 : 0.8;
      r.PageTopMargin = 2.2;
      r.SystemLeftMargin = 0.0;
      r.SystemRightMargin = 0.0;
      r.MinimumDistanceBetweenSystems = 7.5;
      r.MinNoteDistance = isRomanLyrics ? 2.6 : 2.4;
      r.VoiceSpacingMultiplierVexflow = isRomanLyrics ? 1.0 : 0.9;
      r.VoiceSpacingAddendVexflow = isRomanLyrics ? 3.8 : 3.2;
      r.LyricsHeight = isRomanLyrics ? 1.38 : 2.0;
      r.HorizontalBetweenLyricsDistance = isRomanLyrics ? 0.7 : 0.25;
    } else {
      r.PageLeftMargin = 5.0;
      r.PageRightMargin = 5.0;
      r.PageTopMargin = 5.0;
      r.SystemLeftMargin = 0.0;
      r.SystemRightMargin = 0.0;
      r.MinimumDistanceBetweenSystems = 7.0;
      r.MinNoteDistance = 2.4;
      r.VoiceSpacingMultiplierVexflow = 1.0;
      r.VoiceSpacingAddendVexflow = 3.8;
      r.LyricsHeight = isRomanLyrics ? 1.75 : 2.0;
      r.HorizontalBetweenLyricsDistance = isRomanLyrics ? 0.5 : 0.25;
    }
  }
}

function hideTabAnchorNotes() {
  if (state.scoreMode !== 'tab') return;
  const svgs = els.osmdContainer.querySelectorAll('svg');
  for (const svg of svgs) {
    const tabNotes = svg.querySelectorAll('.vf-tabnote');
    for (const tn of tabNotes) {
      const texts = tn.querySelectorAll('text');
      if (texts.length !== 1) continue;
      const t = texts[0];
      const fill = (t.getAttribute('fill') || '').toLowerCase();
      const val = (t.textContent || '').trim();
      const isAnchorColor = fill === '#010203' || fill === 'rgb(1, 2, 3)' || fill === 'rgb(1,2,3)';
      const staffline = tn.closest('g.staffline');
      const isVoiceZero = val === '0' && staffline && (staffline.id || '').includes('Voice');
      if (isAnchorColor || isVoiceZero) {
        tn.style.display = 'none';
      }
    }
  }
}

const CHORD_TEXT_RE = /^[A-G][#♯b♭]?(?:maj9|maj7|M9|M7|m\(maj7\)|m\(add9\)|madd9|m9|m7b5|m7|m6|min7|min|m|dim7|dim|aug|7sus4|sus2|sus4|sus|add9|add2|9|7|6|5|2)?(?:\/[A-G][#♯b♭]?)?$/;
const OSMD_NOTE_ENUM_TO_STEP = { 0: 'C', 2: 'D', 4: 'E', 5: 'F', 7: 'G', 9: 'A', 11: 'B' };
const SVG_NS = 'http://www.w3.org/2000/svg';

function formatOsmdPitch(pitch) {
  if (!pitch) return null;
  const step = OSMD_NOTE_ENUM_TO_STEP[pitch.FundamentalNote];
  if (!step) return null;

  let halfTones = 0;
  if (typeof pitch.AccidentalHalfTones === 'number') {
    halfTones = pitch.AccidentalHalfTones;
  } else if (typeof pitch.accidentalHalfTones === 'number') {
    halfTones = pitch.accidentalHalfTones;
  } else if (typeof pitch.Accidental === 'number') {
    // OSMD AccidentalEnum: 0=SHARP, 1=FLAT, 2=NONE, 3=NATURAL, 4=DOUBLESHARP, 5=DOUBLEFLAT
    if (pitch.Accidental === 0) halfTones = 1;
    else if (pitch.Accidental === 1) halfTones = -1;
    else if (pitch.Accidental === 4) halfTones = 2;
    else if (pitch.Accidental === 5) halfTones = -2;
  }

  const acc =
    halfTones === -2 ? '𝄫' :
    halfTones === -1 ? '♭' :
    halfTones === 1 ? '♯' :
    halfTones === 2 ? '𝄪' : '';

  const octaveOffset = typeof pitch.constructor?.octaveOffset === 'number' ? pitch.constructor.octaveOffset : 3;
  const octave = Number.isFinite(pitch.Octave) ? pitch.Octave + octaveOffset : null;
  const shortLabel = `${step}${acc}`;
  return {
    shortLabel,
    fullLabel: octave !== null ? `${shortLabel}${octave}` : shortLabel,
    hasAccidental: acc.length > 0,
  };
}

function getNoteheadSvgElement(gNote) {
  if (!gNote) return null;
  if (typeof gNote.getNoteheadSVGGElement === 'function') {
    const el = gNote.getNoteheadSVGGElement();
    if (el) return el.querySelector?.('path') || el;
  }

  const noteIdx = Array.isArray(gNote.vfnote) && typeof gNote.vfnote[1] === 'number' ? gNote.vfnote[1] : 0;

  if (Array.isArray(gNote.vfnote) && gNote.vfnote[0]) {
    const vfStaveNote = gNote.vfnote[0];
    const nh = vfStaveNote.noteHeads?.[noteIdx] || vfStaveNote.note_heads?.[noteIdx];
    const nhEl = (nh && typeof nh.getSVGElement === 'function' ? nh.getSVGElement() : null) || nh?.attrs?.el || null;
    if (nhEl) return nhEl.querySelector?.('path') || nhEl;

    const staveNoteSvg =
      (typeof vfStaveNote.getSVGElement === 'function' ? vfStaveNote.getSVGElement() : null) ||
      vfStaveNote.attrs?.el ||
      null;
    if (staveNoteSvg) {
      const heads = staveNoteSvg.querySelectorAll('.vf-notehead');
      const chosen = heads[noteIdx] || heads[0];
      if (chosen) return chosen.querySelector?.('path') || chosen;
    }
  }

  if (typeof gNote.getSVGGElement === 'function') {
    const el = gNote.getSVGGElement();
    if (el) {
      if (el.classList?.contains('vf-notehead')) return el.querySelector?.('path') || el;
      const heads = el.querySelectorAll?.('.vf-notehead');
      if (heads && heads.length) {
        const chosen = heads[noteIdx] || heads[0];
        return chosen.querySelector?.('path') || chosen;
      }
    }
  }

  return null;
}

function getSvgBoxInRoot(svg, el) {
  if (!svg || !el || typeof el.getBBox !== 'function') return null;
  const bb = el.getBBox();
  if (!bb || bb.width <= 0 || bb.height <= 0) return null;
  const elCtm = typeof el.getCTM === 'function' ? el.getCTM() : null;
  const svgCtm = typeof svg.getCTM === 'function' ? svg.getCTM() : null;
  if (elCtm && svgCtm) {
    try {
      const rel = svgCtm.inverse().multiply(elCtm);
      const x1 = rel.a * bb.x + rel.c * bb.y + rel.e;
      const y1 = rel.b * bb.x + rel.d * bb.y + rel.f;
      const x2 = rel.a * (bb.x + bb.width) + rel.c * (bb.y + bb.height) + rel.e;
      const y2 = rel.b * (bb.x + bb.width) + rel.d * (bb.y + bb.height) + rel.f;
      const minX = Math.min(x1, x2);
      const minY = Math.min(y1, y2);
      const width = Math.abs(x2 - x1);
      const height = Math.abs(y2 - y1);
      if (width > 0 && height > 0) {
        return { x: minX, y: minY, width, height };
      }
    } catch {
      // fall through to raw getBBox
    }
  }
  return { x: bb.x, y: bb.y, width: bb.width, height: bb.height };
}

function getPartLabelForStaffMeasure(staffMeasure) {
  const parentInst = staffMeasure?.ParentStaff?.ParentInstrument;
  const partId = parentInst?.IdString || parentInst?.idString;
  const inst = INSTRUMENTS.find((i) => i.partId === partId);
  let label = inst?.shortLabel || parentInst?.Name || '';
  const staves = parentInst?.Staves;
  if (Array.isArray(staves) && staves.length > 1) {
    const staffIdx = staves.indexOf(staffMeasure.ParentStaff);
    if (staffIdx === 0) label = label ? `${label} RH` : 'RH';
    else if (staffIdx === 1) label = label ? `${label} LH` : 'LH';
  }
  return label;
}

function annotateNoteNames() {
  if (state.scoreMode === 'tab') return;
  if (!state.osmd?.graphic?.measureList) return;

  const svgs = Array.from(els.osmdContainer.querySelectorAll('svg'));
  if (!svgs.length) return;

  const layersBySvg = new Map();
  const getLayers = (svg) => {
    let entry = layersBySvg.get(svg);
    if (!entry) {
      svg.querySelectorAll('g.sf-note-names-layer, g.sf-note-hits-layer').forEach((n) => n.remove());
      const namesGroup = document.createElementNS(SVG_NS, 'g');
      namesGroup.setAttribute('class', 'sf-note-names-layer');
      namesGroup.setAttribute('aria-hidden', 'true');
      const hitsGroup = document.createElementNS(SVG_NS, 'g');
      hitsGroup.setAttribute('class', 'sf-note-hits-layer');
      svg.appendChild(namesGroup);
      svg.appendChild(hitsGroup);
      entry = { namesGroup, hitsGroup };
      layersBySvg.set(svg, entry);
    }
    return entry;
  };

  const measureList = state.osmd.graphic.measureList;
  for (let mIdx = 0; mIdx < measureList.length; mIdx++) {
    const staffMeasures = measureList[mIdx];
    if (!staffMeasures || !staffMeasures.length) continue;

    for (const staffMeasure of staffMeasures) {
      if (!staffMeasure || !staffMeasure.PositionAndShape || !staffMeasure.parentStaffLine) continue;
      if (typeof staffMeasure.isVisible === 'function' && !staffMeasure.isVisible()) continue;
      const parentInst = staffMeasure.ParentStaff?.ParentInstrument;
      if (parentInst && parentInst.Visible === false) continue;
      if (parentInst?.HasPercussion) continue;
      if (staffMeasure.isTabMeasure || staffMeasure.ParentStaff?.isTab) continue;

      let pageIdx = 0;
      const parentPage = staffMeasure.parentStaffLine?.ParentMusicSystem?.Parent;
      if (parentPage && typeof parentPage.PageNumber === 'number') {
        pageIdx = Math.max(0, Math.min(svgs.length - 1, parentPage.PageNumber - 1));
      }
      const svg = svgs[pageIdx] || svgs[0];
      if (!svg) continue;

      const { namesGroup, hitsGroup } = getLayers(svg);
      const measureNumber = staffMeasure.measureNumber || mIdx + 1;
      const partLabel = getPartLabelForStaffMeasure(staffMeasure);

      const staffEntries = staffMeasure.staffEntries || [];
      for (const entry of staffEntries) {
        const gves = entry?.graphicalVoiceEntries || [];
        for (const gve of gves) {
          const notes = gve?.notes || [];
          for (const gNote of notes) {
            const sourceNote = gNote?.sourceNote;
            if (!sourceNote || sourceNote.PrintObject === false) continue;
            if (typeof sourceNote.isRest === 'function' && sourceNote.isRest()) continue;
            if (!sourceNote.Pitch) continue;

            const pitchInfo = formatOsmdPitch(sourceNote.Pitch);
            if (!pitchInfo) continue;

            let cx = null;
            let cy = null;
            let headW = 11;
            let headH = 8.5;

            const noteheadEl = getNoteheadSvgElement(gNote);
            if (noteheadEl) {
              try {
                const bb = getSvgBoxInRoot(svg, noteheadEl);
                if (bb) {
                  cx = bb.x + bb.width / 2;
                  cy = bb.y + bb.height / 2;
                  headW = bb.width;
                  headH = bb.height;
                }
              } catch {
                // fallback to PositionAndShape below
              }
            }

            if (cx === null || cy === null) {
              const absPos = gNote.PositionAndShape?.AbsolutePosition;
              if (!absPos) continue;
              const zoom = state.osmd?.zoom || 1;
              cx = (absPos.x + 0.55) * 10 * zoom;
              cy = absPos.y * 10 * zoom;
            }

            const realVal = sourceNote.Length?.RealValue ?? 0.25;
            const isHollow = realVal >= 0.5;
            const fontSize = pitchInfo.hasAccidental
              ? Math.max(4.6, headH * 0.62)
              : Math.max(5.4, headH * 0.74);

            const text = document.createElementNS(SVG_NS, 'text');
            text.setAttribute('x', cx.toFixed(2));
            text.setAttribute('y', (cy + headH * 0.03).toFixed(2));
            text.setAttribute('text-anchor', 'middle');
            text.setAttribute('dominant-baseline', 'central');
            text.setAttribute('font-size', fontSize.toFixed(2));
            if (pitchInfo.hasAccidental && headW > 0) {
              text.setAttribute('textLength', (headW * 0.84).toFixed(2));
              text.setAttribute('lengthAdjust', 'spacingAndGlyphs');
            }
            text.setAttribute(
              'class',
              `sf-note-name ${isHollow ? 'sf-note-hollow' : 'sf-note-filled'}${pitchInfo.hasAccidental ? ' sf-note-acc' : ''}`
            );
            text.textContent = pitchInfo.shortLabel;
            namesGroup.appendChild(text);

            const hit = document.createElementNS(SVG_NS, 'circle');
            hit.setAttribute('cx', cx.toFixed(2));
            hit.setAttribute('cy', cy.toFixed(2));
            hit.setAttribute('r', Math.max(5.5, Math.max(headW, headH) * 0.62).toFixed(2));
            hit.setAttribute('class', 'sf-note-hit');
            hit.dataset.pitch = pitchInfo.fullLabel;
            hit.dataset.short = pitchInfo.shortLabel;
            hit.dataset.part = partLabel;
            hit.dataset.measure = String(measureNumber);
            hitsGroup.appendChild(hit);
          }
        }
      }
    }
  }
}

function setShowNoteNames(show) {
  state.showNoteNames = Boolean(show);
  if (els.btnNoteNames) {
    els.btnNoteNames.classList.toggle('active', state.showNoteNames);
  }
  if (els.scoreStage) {
    els.scoreStage.classList.toggle('show-note-names', state.showNoteNames);
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function annotateLyricGlosses() {
  const glossData = state.timeline?.lyricGlosses;
  if (!glossData || !Array.isArray(glossData.syllables) || !glossData.syllables.length) return;

  const svgs = Array.from(els.osmdContainer.querySelectorAll('svg'));
  if (!svgs.length) return;

  const syllables = glossData.syllables;
  const usePinyin = state.lyricMode === 'pinyin';
  let sylIdx = 0;

  for (const svg of svgs) {
    svg.querySelectorAll('g.sf-lyric-hits-layer').forEach((n) => n.remove());
    const hitsGroup = document.createElementNS(SVG_NS, 'g');
    hitsGroup.setAttribute('class', 'sf-lyric-hits-layer');
    svg.appendChild(hitsGroup);

    const texts = svg.querySelectorAll('text');
    for (const t of texts) {
      if (sylIdx >= syllables.length) break;
      if (
        t.classList.contains('sf-title') ||
        t.classList.contains('sf-chord') ||
        t.classList.contains('sf-note-name')
      ) {
        continue;
      }
      const fontSize = parseFloat(t.getAttribute('font-size') || '0');
      if (fontSize >= 22) continue;

      const content = (t.textContent || '').trim();
      const syl = syllables[sylIdx];
      const expected = usePinyin ? syl.py : syl.zh;
      if (content !== expected) continue;

      t.classList.add('sf-lyric-gloss');
      t.dataset.lyricGroup = String(syl.g);
      t.dataset.lyricIdx = String(sylIdx);

      const bb = getSvgBoxInRoot(svg, t);
      if (bb && bb.width > 0 && bb.height > 0) {
        const hit = document.createElementNS(SVG_NS, 'rect');
        hit.setAttribute('x', (bb.x - 4).toFixed(2));
        hit.setAttribute('y', (bb.y - 3).toFixed(2));
        hit.setAttribute('width', (bb.width + 8).toFixed(2));
        hit.setAttribute('height', (bb.height + 6).toFixed(2));
        hit.setAttribute('rx', '4');
        hit.setAttribute('ry', '4');
        hit.setAttribute('class', 'sf-lyric-hit');
        hit.dataset.lyricGroup = String(syl.g);
        hit.dataset.lyricIdx = String(sylIdx);
        hitsGroup.appendChild(hit);
      }
      sylIdx++;
    }
  }
}

function clearHoveredLyricGroup() {
  if (state.hoveredLyricEls.length) {
    for (const el of state.hoveredLyricEls) {
      el.classList.remove('is-hovered');
    }
    state.hoveredLyricEls = [];
  }
  state.hoveredLyricGroup = null;
}

function hideNoteTooltip() {
  if (state.hoveredNoteHit) {
    state.hoveredNoteHit.classList.remove('is-hovered');
    state.hoveredNoteHit = null;
  }
  clearHoveredLyricGroup();
  if (els.noteTooltip) {
    els.noteTooltip.classList.add('hidden');
    els.noteTooltip.classList.remove('is-lyric-gloss');
    els.noteTooltip.setAttribute('aria-hidden', 'true');
  }
}

function handleNoteHover(e) {
  const target = e.target;
  if (!(target instanceof Element)) {
    if (state.hoveredNoteHit || state.hoveredLyricGroup !== null) hideNoteTooltip();
    return;
  }

  if (target.classList.contains('sf-lyric-hit')) {
    if (state.hoveredNoteHit) {
      state.hoveredNoteHit.classList.remove('is-hovered');
      state.hoveredNoteHit = null;
    }
    const groupId = Number(target.dataset.lyricGroup);
    const phrase = state.timeline?.lyricGlosses?.phrases?.[groupId];
    if (!phrase) {
      hideNoteTooltip();
      return;
    }

    if (state.hoveredLyricGroup !== groupId) {
      clearHoveredLyricGroup();
      state.hoveredLyricGroup = groupId;
      const groupEls = els.osmdContainer.querySelectorAll(
        `.sf-lyric-hit[data-lyric-group="${groupId}"], .sf-lyric-gloss[data-lyric-group="${groupId}"]`
      );
      state.hoveredLyricEls = Array.from(groupEls);
      for (const el of state.hoveredLyricEls) {
        el.classList.add('is-hovered');
      }

      if (els.noteTooltip) {
        els.noteTooltip.classList.add('is-lyric-gloss');
        els.noteTooltip.innerHTML =
          `<div class="lyric-tip-top">` +
          `<span class="lyric-tip-zh">${escapeHtml(phrase.zh)}</span>` +
          `<span class="lyric-tip-py">${escapeHtml(phrase.py)}</span>` +
          `</div>` +
          `<div class="lyric-tip-en">${escapeHtml(phrase.en)}</div>`;
        els.noteTooltip.classList.remove('hidden');
        els.noteTooltip.setAttribute('aria-hidden', 'false');
      }
    }

    if (els.noteTooltip && els.scoreStage) {
      const stageRect = els.scoreStage.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const hitRects = state.hoveredLyricEls
        .filter((el) => el.classList.contains('sf-lyric-hit'))
        .map((el) => el.getBoundingClientRect());
      const sameRowRects = hitRects.filter((r) => Math.abs(r.top - targetRect.top) < 18);
      const anchorLeft = sameRowRects.length
        ? Math.min(...sameRowRects.map((r) => r.left))
        : targetRect.left;
      const anchorRight = sameRowRects.length
        ? Math.max(...sameRowRects.map((r) => r.right))
        : targetRect.right;
      const anchorTop = sameRowRects.length
        ? Math.min(...sameRowRects.map((r) => r.top))
        : targetRect.top;

      let left = (anchorLeft + anchorRight) / 2 - stageRect.left;
      const tipHalfW = Math.max(80, els.noteTooltip.offsetWidth / 2);
      left = Math.max(tipHalfW + 8, Math.min(stageRect.width - tipHalfW - 8, left));
      const top = anchorTop - stageRect.top - 8;
      els.noteTooltip.style.left = `${left.toFixed(1)}px`;
      els.noteTooltip.style.top = `${top.toFixed(1)}px`;
    }
    return;
  }

  if (!target.classList.contains('sf-note-hit')) {
    if (state.hoveredNoteHit || state.hoveredLyricGroup !== null) hideNoteTooltip();
    return;
  }

  clearHoveredLyricGroup();

  if (state.hoveredNoteHit !== target) {
    if (state.hoveredNoteHit) state.hoveredNoteHit.classList.remove('is-hovered');
    state.hoveredNoteHit = target;
    target.classList.add('is-hovered');

    if (els.noteTooltip) {
      els.noteTooltip.classList.remove('is-lyric-gloss');
      const pitch = target.dataset.pitch || '';
      const part = target.dataset.part || '';
      const measure = target.dataset.measure || '';
      els.noteTooltip.innerHTML =
        `<span class="note-tip-pitch">${pitch}</span>` +
        (part ? `<span class="note-tip-meta">${part}</span>` : '') +
        (measure ? `<span class="note-tip-meta">m.${measure}</span>` : '');
      els.noteTooltip.classList.remove('hidden');
      els.noteTooltip.setAttribute('aria-hidden', 'false');
    }
  }

  if (els.noteTooltip && els.scoreStage) {
    const hitRect = target.getBoundingClientRect();
    const stageRect = els.scoreStage.getBoundingClientRect();
    const left = hitRect.left - stageRect.left + hitRect.width / 2;
    const top = hitRect.top - stageRect.top - 8;
    els.noteTooltip.style.left = `${left.toFixed(1)}px`;
    els.noteTooltip.style.top = `${top.toFixed(1)}px`;
  }
}

function annotateRenderedSvg() {
  hideTabAnchorNotes();
  const svgs = els.osmdContainer.querySelectorAll('svg');
  for (const svg of svgs) {
    const texts = svg.querySelectorAll('text');
    for (const t of texts) {
      const fontSize = parseFloat(t.getAttribute('font-size') || '0');
      if (fontSize >= 26) {
        t.classList.add('sf-title');
      } else if (CHORD_TEXT_RE.test((t.textContent || '').trim())) {
        t.classList.add('sf-chord');
      }
    }
    if (state.scoreMode === 'tab') {
      const tabRects = svg.querySelectorAll('.vf-tabnote rect');
      for (const r of tabRects) {
        r.classList.add('sf-tab-mask');
      }
    }
    const rects = svg.querySelectorAll('rect');
    for (const r of rects) {
      if (r.classList.contains('sf-tab-mask')) continue;
      const fill = (r.getAttribute('fill') || '').toLowerCase();
      const stroke = (r.getAttribute('stroke') || '').toLowerCase();
      if ((fill === 'none' || fill === 'transparent') && (stroke === '#000000' || stroke === 'black')) {
        r.classList.add('sf-rehearsal-box');
      } else if (fill === '#ffffff' || fill === '#fff' || fill === 'white' || fill === 'rgb(255,255,255)') {
        r.classList.add('sf-white-mask');
      }
    }
  }
  annotateNoteNames();
  annotateLyricGlosses();
}

function getStaffEntryCenterX(entry, stageRect, offsetX, unitPx, minX, maxX) {
  const noteXs = [];
  let hasVisibleNote = false;
  let hasVisibleRest = false;

  const gves = entry?.graphicalVoiceEntries || [];
  for (const gve of gves) {
    const notes = gve?.notes || [];
    for (const gNote of notes) {
      const sourceNote = gNote?.sourceNote;
      if (!sourceNote || sourceNote.PrintObject === false) continue;
      if (sourceNote.IsGraceNote) continue;
      const isRest = typeof sourceNote.isRest === 'function' && sourceNote.isRest();
      if (isRest) {
        hasVisibleRest = true;
        continue;
      }

      const vfNote = Array.isArray(gNote.vfnote) ? gNote.vfnote[0] : null;
      const tabEl =
        (vfNote && typeof vfNote.getSVGElement === 'function' ? vfNote.getSVGElement() : null) ||
        vfNote?.attrs?.el ||
        null;
      if (tabEl && tabEl.style?.display === 'none') continue;

      hasVisibleNote = true;
      const nhEl = getNoteheadSvgElement(gNote);
      if (nhEl && typeof nhEl.getBoundingClientRect === 'function') {
        const r = nhEl.getBoundingClientRect();
        if (r && r.width > 0 && r.height > 0) {
          const cx = r.left + r.width / 2 - stageRect.left;
          if (cx >= minX - 4 && cx <= maxX + 4) {
            noteXs.push(cx);
            continue;
          }
        }
      }

      if (tabEl && typeof tabEl.getBoundingClientRect === 'function') {
        const r = tabEl.getBoundingClientRect();
        if (r && r.width > 0 && r.height > 0) {
          const cx = r.left + r.width / 2 - stageRect.left;
          if (cx >= minX - 4 && cx <= maxX + 4) {
            noteXs.push(cx);
            continue;
          }
        }
      }

      const gAbs = gNote.PositionAndShape?.AbsolutePosition;
      if (gAbs && Number.isFinite(gAbs.x)) {
        const cx = offsetX + (gAbs.x + 0.55) * unitPx;
        if (cx >= minX - 4 && cx <= maxX + 4) noteXs.push(cx);
      }
    }
  }

  if (noteXs.length) {
    // Use the leftmost simultaneous notehead so displaced chord seconds don't skew right
    return { x: Math.min(...noteXs), isNote: true };
  }

  if (hasVisibleNote || hasVisibleRest) {
    const absPos = entry?.PositionAndShape?.AbsolutePosition;
    if (absPos && Number.isFinite(absPos.x)) {
      const cx = offsetX + (absPos.x + 0.55) * unitPx;
      if (cx >= minX - 4 && cx <= maxX + 4) {
        return { x: cx, isNote: hasVisibleNote };
      }
    }
  }

  return null;
}

function buildMeasureBeatAnchors(validMeasures, stageRect, offsetX, unitPx, boxLeft, boxRight, noteStartX, noteEndX, measureBeats) {
  const byBeat = new Map();

  for (const staffMeasure of validMeasures) {
    const staffEntries = staffMeasure.staffEntries || [];
    for (const entry of staffEntries) {
      const ts = entry?.relInMeasureTimestamp || entry?.sourceStaffEntry?.Timestamp;
      const realVal = ts?.RealValue;
      if (!Number.isFinite(realVal) || realVal < 0) continue;
      const beat = Math.round(realVal * 4000) / 1000;
      if (beat >= measureBeats - 0.001) continue;

      const info = getStaffEntryCenterX(entry, stageRect, offsetX, unitPx, boxLeft, boxRight);
      if (!info) continue;

      // Skip centered whole-measure rests so empty measures sweep smoothly from noteStartX to noteEndX
      if (!info.isNote && staffEntries.length === 1 && beat < 0.001) continue;

      let bucket = byBeat.get(beat);
      if (!bucket) {
        bucket = { noteXs: [], restXs: [] };
        byBeat.set(beat, bucket);
      }
      if (info.isNote) bucket.noteXs.push(info.x);
      else bucket.restXs.push(info.x);
    }
  }

  if (!byBeat.size) {
    return [
      { beat: 0, x: noteStartX },
      { beat: measureBeats, x: Math.max(noteStartX, noteEndX) },
    ];
  }

  const raw = [];
  for (const [beat, bucket] of byBeat.entries()) {
    const xs = bucket.noteXs.length ? bucket.noteXs : bucket.restXs;
    if (!xs.length) continue;
    const avgX = xs.reduce((a, b) => a + b, 0) / xs.length;
    raw.push({
      beat,
      x: Math.max(boxLeft, Math.min(boxRight, avgX)),
    });
  }

  raw.sort((a, b) => a.beat - b.beat);
  if (!raw.length) {
    return [
      { beat: 0, x: noteStartX },
      { beat: measureBeats, x: Math.max(noteStartX, noteEndX) },
    ];
  }

  const anchors = [];
  if (raw[0].beat > 0.001) {
    anchors.push({ beat: 0, x: Math.min(noteStartX, raw[0].x) });
  }
  for (const pt of raw) {
    const prev = anchors[anchors.length - 1];
    const monoX = prev ? Math.max(prev.x, pt.x) : pt.x;
    anchors.push({ beat: pt.beat, x: monoX });
  }
  const last = anchors[anchors.length - 1];
  if (last.beat < measureBeats - 0.001) {
    anchors.push({ beat: measureBeats, x: Math.max(last.x, noteEndX) });
  }

  // Precompute PCHIP (monotone cubic Hermite) tangents so velocity eases smoothly
  // across uneven rhythm spacing while hitting every notehead at its exact beat.
  const n = anchors.length;
  if (n >= 2) {
    const h = new Array(n - 1);
    const d = new Array(n - 1);
    for (let i = 0; i < n - 1; i++) {
      h[i] = Math.max(1e-6, anchors[i + 1].beat - anchors[i].beat);
      d[i] = Math.max(0, (anchors[i + 1].x - anchors[i].x) / h[i]);
    }
    anchors[0].m = d[0];
    anchors[n - 1].m = d[n - 2];
    for (let i = 1; i < n - 1; i++) {
      if (d[i - 1] <= 0 || d[i] <= 0) {
        anchors[i].m = 0;
      } else {
        const w1 = 2 * h[i] + h[i - 1];
        const w2 = h[i] + 2 * h[i - 1];
        anchors[i].m = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
      }
    }
  }

  return anchors;
}

function getPlayheadXForBeat(box, beatInMeasure, totalBeats) {
  const anchors = box.beatAnchors;
  if (!anchors || anchors.length < 2) {
    const frac = Math.max(0, Math.min(1, beatInMeasure / (totalBeats || 4)));
    return box.noteStartX + (box.noteEndX - box.noteStartX) * frac;
  }

  const maxBeat = anchors[anchors.length - 1].beat;
  const b = Math.max(0, Math.min(maxBeat, beatInMeasure));
  let lo = 0;
  let hi = anchors.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (anchors[mid].beat <= b) lo = mid;
    else hi = mid - 1;
  }
  const a = anchors[lo];
  const c = anchors[lo + 1];
  const span = c.beat - a.beat;
  if (span <= 0.0001) return a.x;
  const t = Math.max(0, Math.min(1, (b - a.beat) / span));
  if (a.m === undefined || c.m === undefined) {
    return a.x + (c.x - a.x) * t;
  }
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  const x = h00 * a.x + h10 * span * a.m + h01 * c.x + h11 * span * c.m;
  return Math.max(a.x, Math.min(c.x, x));
}

function computeMeasureBoxes() {
  state.measureBoxes.clear();
  if (!state.osmd || !state.osmd.graphic || !state.osmd.graphic.measureList) return;

  const stageRect = els.scoreStage.getBoundingClientRect();
  const svgs = Array.from(els.osmdContainer.querySelectorAll('svg'));
  if (!svgs.length) return;

  const unitPx = 10 * state.osmd.zoom;
  const measureList = state.osmd.graphic.measureList;
  const systemMap = new Map();
  let nextSystemId = 0;

  for (let mIdx = 0; mIdx < measureList.length; mIdx++) {
    const staffMeasures = measureList[mIdx];
    if (!staffMeasures || !staffMeasures.length) continue;

    const valid = staffMeasures.filter((m) => {
      if (!m || !m.PositionAndShape || !m.parentStaffLine) return false;
      if (typeof m.isVisible === 'function' && !m.isVisible()) return false;
      if (m.ParentStaff?.ParentInstrument && m.ParentStaff.ParentInstrument.Visible === false) return false;
      return true;
    });
    if (!valid.length) continue;

    const topMeasure = valid[0];
    const bottomMeasure = valid[valid.length - 1];
    const measureNumber = topMeasure.measureNumber || mIdx + 1;

    // Determine which page SVG this measure belongs to
    let pageIdx = 0;
    const parentSystem = topMeasure.parentStaffLine?.ParentMusicSystem;
    const parentPage = parentSystem?.Parent;
    if (parentPage && typeof parentPage.PageNumber === 'number') {
      pageIdx = Math.max(0, Math.min(svgs.length - 1, parentPage.PageNumber - 1));
    }
    const svg = svgs[pageIdx] || svgs[0];
    const svgRect = svg.getBoundingClientRect();
    const offsetX = svgRect.left - stageRect.left;
    const offsetY = svgRect.top - stageRect.top;

    const topBox = topMeasure.PositionAndShape;
    const bottomBox = bottomMeasure.PositionAndShape;
    if (!topBox || !bottomBox) continue;

    const x = offsetX + (topBox.AbsolutePosition.x + topBox.BorderLeft) * unitPx;
    const width = Math.max(12, (topBox.BorderRight - topBox.BorderLeft) * unitPx);

    // Span vertically from top staff line to bottom staff line across all 5 parts
    const topY = offsetY + (topBox.AbsolutePosition.y + Math.min(topBox.BorderTop, 0)) * unitPx;
    const bottomY = offsetY + (bottomBox.AbsolutePosition.y + Math.max(bottomBox.BorderBottom, 4)) * unitPx;
    const height = Math.max(40, bottomY - topY);

    let systemId;
    if (parentSystem) {
      if (!systemMap.has(parentSystem)) systemMap.set(parentSystem, nextSystemId++);
      systemId = systemMap.get(parentSystem);
    } else {
      systemId = `y-${Math.round(topY / 20)}`;
    }

    // Use VexFlow stave noteStartX / noteEndX ratios so the playhead skips clefs/key/time signatures
    let noteStartRatio = 0.04;
    let noteEndRatio = 0.96;
    const stave = topMeasure.stave;
    if (stave && typeof stave.getX === 'function' && typeof stave.getWidth === 'function') {
      const sx = stave.getX();
      const sw = stave.getWidth();
      if (sw > 0) {
        const startR = (stave.getNoteStartX() - sx) / sw;
        const endR = (stave.getNoteEndX() - sx) / sw;
        if (Number.isFinite(startR) && startR >= 0 && startR < 0.85) noteStartRatio = startR;
        if (Number.isFinite(endR) && endR > noteStartRatio && endR <= 1.05) noteEndRatio = Math.min(1, endR);
      }
    }

    const noteStartX = x + width * noteStartRatio;
    const noteEndX = x + width * noteEndRatio;
    const sourceDur = topMeasure.parentSourceMeasure?.Duration?.RealValue;
    const measureBeats = Number.isFinite(sourceDur) && sourceDur > 0 ? sourceDur * 4 : 4;
    const beatAnchors = buildMeasureBeatAnchors(
      valid,
      stageRect,
      offsetX,
      unitPx,
      x,
      x + width,
      noteStartX,
      noteEndX,
      measureBeats
    );

    state.measureBoxes.set(measureNumber, {
      measureNumber,
      systemId,
      isFirstInSystem: false,
      x,
      y: topY,
      width,
      height,
      noteStartX,
      noteEndX,
      beatAnchors,
    });
  }

  // Identify the leftmost measure in each system
  const firstBySystem = new Map();
  for (const box of state.measureBoxes.values()) {
    const existing = firstBySystem.get(box.systemId);
    if (!existing || box.x < existing.x) {
      firstBySystem.set(box.systemId, box);
    }
  }
  for (const box of firstBySystem.values()) {
    box.isFirstInSystem = true;
  }
}

function buildTimeMarkers() {
  if (!els.timeMarkersOverlay) return;
  els.timeMarkersOverlay.innerHTML = '';
  state.timeMarkerEntries = [];
  if (!state.timeline || !state.measureBoxes.size) return;

  const baseSecPerBeat = 60 / BASE_BPM;
  const occurrencesByMeasure = new Map();
  for (const mt of state.timeline.measureTimeline) {
    if (!occurrencesByMeasure.has(mt.measureNumber)) {
      occurrencesByMeasure.set(mt.measureNumber, []);
    }
    occurrencesByMeasure.get(mt.measureNumber).push(mt);
  }

  const fragment = document.createDocumentFragment();
  for (const box of state.measureBoxes.values()) {
    const occs = occurrencesByMeasure.get(box.measureNumber);
    if (!occs || !occs.length) continue;

    const hasRehearsal = occs.some((o) => Boolean(o.rehearsal));
    if (!box.isFirstInSystem && !hasRehearsal) continue;

    const marker = document.createElement('div');
    marker.className = 'time-marker';
    if (hasRehearsal) marker.classList.add('rehearsal');

    const isMobile = isMobileViewport();
    const top = Math.max(2, box.y - (isMobile ? 20 : 24));
    const leftOffset = isMobile && box.isFirstInSystem ? 22 : 0;
    marker.style.left = `${Math.max(4, box.x + leftOffset)}px`;
    marker.style.top = `${top}px`;

    const buttons = [];
    occs.forEach((occ, idx) => {
      if (idx > 0) {
        const sep = document.createElement('span');
        sep.className = 'time-marker-sep';
        sep.textContent = '/';
        marker.appendChild(sep);
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'time-marker-btn';
      const passLabel = occs.length > 1 ? ` (pass ${idx + 1})` : '';
      const secLabel = occ.rehearsal ? ` · ${occ.rehearsal}` : '';
      btn.title = `Jump to m. ${box.measureNumber}${secLabel}${passLabel}`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        seekToSeconds(occ.startBeat * baseSecPerBeat, true);
      });
      marker.appendChild(btn);
      buttons.push({ step: occ.step, startBeat: occ.startBeat, btn });
    });

    fragment.appendChild(marker);
    state.timeMarkerEntries.push({
      measureNumber: box.measureNumber,
      systemId: box.systemId,
      el: marker,
      buttons,
    });
  }

  els.timeMarkersOverlay.appendChild(fragment);
  els.timeMarkersOverlay.classList.toggle('hidden', !state.showTimeMarkers);
  updateTimeMarkerLabels();
}

function updateTimeMarkerLabels() {
  const secPerBeat = 60 / state.bpm;
  for (const entry of state.timeMarkerEntries) {
    for (const item of entry.buttons) {
      item.btn.textContent = formatTime(item.startBeat * secPerBeat);
    }
  }
}

function updateActiveTimeMarker(currentM) {
  if (!state.timeMarkerEntries.length || !currentM) return;
  const currentBox = state.measureBoxes.get(currentM.measureNumber);
  const currentSystemId = currentBox ? currentBox.systemId : null;

  // Find the latest marker entry in the current system at or before the current step
  let activeEntry = null;
  let activeBtn = null;
  for (const entry of state.timeMarkerEntries) {
    if (entry.systemId !== currentSystemId) continue;
    for (const item of entry.buttons) {
      if (item.step <= currentM.step) {
        if (!activeBtn || item.step > activeBtn.step) {
          activeEntry = entry;
          activeBtn = item;
        }
      }
    }
  }

  for (const entry of state.timeMarkerEntries) {
    const isEntryActive = entry === activeEntry;
    entry.el.classList.toggle('active', isEntryActive);
    for (const item of entry.buttons) {
      item.btn.classList.toggle('active', isEntryActive && item === activeBtn);
    }
  }
}

function scrollScoreToBox(box, force = false) {
  if (!box || (!state.followScore && !force)) return;
  const viewport = els.scoreViewport;
  if (!viewport) return;

  // Avoid re-scrolling continuously on the same system row
  const systemKey = Math.round(box.y / 20);
  if (!force && state.lastScrolledSystemY === systemKey) return;

  const vpRect = viewport.getBoundingClientRect();
  const stageRect = els.scoreStage.getBoundingClientRect();
  const boxTopInViewport = (stageRect.top - vpRect.top) + viewport.scrollTop + box.y;
  const boxBottomInViewport = boxTopInViewport + box.height;
  const viewTop = viewport.scrollTop;
  const viewHeight = viewport.clientHeight;
  const viewBottom = viewTop + viewHeight;

  const marginTop = Math.max(40, viewHeight * 0.12);
  const marginBottom = Math.max(30, viewHeight * 0.12);
  const outOfView =
    boxTopInViewport < viewTop + marginTop ||
    boxBottomInViewport > viewBottom - marginBottom;

  if (force || outOfView) {
    state.lastScrolledSystemY = systemKey;
    const targetScroll = Math.max(0, boxTopInViewport - Math.max(48, viewHeight * 0.14));
    viewport.scrollTo({ top: targetScroll, behavior: 'smooth' });
  }
}

function resetUiDirtyCache() {
  state.lastHighlightedMeasure = null;
  state.uiCache.playheadHeight = -1;
  state.uiCache.activeMarkerStep = -1;
  state.uiCache.activeSectionIdx = -1;
}

function findMeasureAtBeat(mt, beat) {
  let lo = 0;
  let hi = mt.length - 1;
  let ans = 0;
  const target = beat + 0.005;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (mt[mid].startBeat <= target) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return mt[ans];
}

function updatePlayhead(currentM, beatInMeasure, { forceScroll = false, currentTimeText = '' } = {}) {
  if (!currentM || !state.measureBoxes.size) return;
  const box = state.measureBoxes.get(currentM.measureNumber);
  if (!box) return;

  const playheadX = getPlayheadXForBeat(box, beatInMeasure, currentM.beats || 4);

  const padY = 6;
  const top = Math.max(24, box.y - padY);
  const height = box.height + padY * 2;

  const measureChanged = state.lastHighlightedMeasure !== currentM.measureNumber;
  if (measureChanged || forceScroll) {
    els.measureHighlight.style.transform = `translate3d(${box.x}px, ${top}px, 0)`;
    els.measureHighlight.style.width = `${box.width}px`;
    els.measureHighlight.style.height = `${height}px`;
    els.measureHighlight.classList.add('visible');
  }

  const timePrefix = currentTimeText ? `${currentTimeText} · ` : '';
  const sectionLabel = currentM.rehearsal ? `${currentM.rehearsal} · ` : '';
  const tagText = `${timePrefix}${sectionLabel}m. ${currentM.measureNumber}`;
  if (state.uiCache.playheadTag !== tagText) {
    state.uiCache.playheadTag = tagText;
    els.playheadTag.textContent = tagText;
  }

  els.playheadLine.style.transform = `translate3d(${playheadX}px, ${top}px, 0)`;
  if (state.uiCache.playheadHeight !== height) {
    state.uiCache.playheadHeight = height;
    els.playheadLine.style.height = `${height}px`;
  }
  els.playheadLine.classList.add('visible');

  if (state.uiCache.activeMarkerStep !== currentM.step) {
    state.uiCache.activeMarkerStep = currentM.step;
    updateActiveTimeMarker(currentM);
  }

  if (measureChanged || forceScroll) {
    state.lastHighlightedMeasure = currentM.measureNumber;
    scrollScoreToBox(box, forceScroll);
  }
}

const NOTE_PC_MAP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const PC_SHARP_LABELS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const PC_FLAT_LABELS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

const CHORD_INTERVALS = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  min: [0, 3, 7],
  '5': [0, 7],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  M7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  min7: [0, 3, 7, 10],
  maj9: [0, 4, 7, 11, 14],
  M9: [0, 4, 7, 11, 14],
  m9: [0, 3, 7, 10, 14],
  min9: [0, 3, 7, 10, 14],
  '9': [0, 4, 7, 10, 14],
  add9: [0, 4, 7, 14],
  add2: [0, 2, 4, 7],
  '2': [0, 2, 4, 7],
  'm(add9)': [0, 3, 7, 14],
  madd9: [0, 3, 7, 14],
  '6': [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  sus: [0, 5, 7],
  '7sus4': [0, 5, 7, 10],
  dim: [0, 3, 6],
  dim7: [0, 3, 6, 9],
  m7b5: [0, 3, 6, 10],
  aug: [0, 4, 8],
  'm(maj7)': [0, 3, 7, 11],
  mmaj7: [0, 3, 7, 11],
};

function formatPrettyChordSymbol(sym) {
  return String(sym || '')
    .replace(/#/g, '♯')
    .replace(/(?<=^[A-G]|\/[A-G])b/g, '♭');
}

function parseChordForPiano(sym, useSharps = false) {
  const raw = String(sym || '').trim();
  const m = raw.match(/^([A-G])([#♯b♭]?)(.*)$/);
  if (!m) return null;
  const rootAlter = m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0;
  const rootPc = (((NOTE_PC_MAP[m[1]] + rootAlter) % 12) + 12) % 12;

  let rest = m[3] || '';
  let bassPc = rootPc;
  const slashIdx = rest.indexOf('/');
  if (slashIdx >= 0) {
    const bassStr = rest.slice(slashIdx + 1);
    rest = rest.slice(0, slashIdx);
    const bm = bassStr.match(/^([A-G])([#♯b♭]?)$/);
    if (bm) {
      const bAlt = bm[2] === '#' || bm[2] === '♯' ? 1 : bm[2] === 'b' || bm[2] === '♭' ? -1 : 0;
      bassPc = (((NOTE_PC_MAP[bm[1]] + bAlt) % 12) + 12) % 12;
    }
  }

  const intervals = CHORD_INTERVALS[rest] || CHORD_INTERVALS[''];
  const labels = useSharps ? PC_SHARP_LABELS : PC_FLAT_LABELS;

  // Build ergonomic 2-octave keyboard voicing within MIDI 48 (C3) .. 71 (B4)
  const bassMidi = 48 + bassPc;
  const toneMidis = new Set();
  const rootStart = 48 + rootPc;
  for (const iv of intervals) {
    let midi = rootStart + iv;
    while (midi > 71) midi -= 12;
    while (midi < 48) midi += 12;
    // Keep upper chord tones above the bass when inverted so it reads cleanly left-to-right
    if (bassPc !== rootPc && midi <= bassMidi && midi + 12 <= 71) {
      midi += 12;
    }
    toneMidis.add(midi);
  }

  const uniquePcs = [];
  if (bassPc !== rootPc) uniquePcs.push(bassPc);
  for (const iv of intervals) {
    const pc = (rootPc + iv) % 12;
    if (!uniquePcs.includes(pc)) uniquePcs.push(pc);
  }

  return {
    raw,
    display: formatPrettyChordSymbol(raw),
    rootPc,
    bassPc,
    bassMidi,
    toneMidis: [...toneMidis],
    noteNames: uniquePcs.map((pc) => labels[pc]).join(' · '),
  };
}

function initMiniPianoSvg() {
  if (!els.chordPianoSvg) return;
  const whitePcs = new Set([0, 2, 4, 5, 7, 9, 11]);
  const whiteNames = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const whiteW = 19;
  const whiteH = 56;
  const blackW = 12;
  const blackH = 34;
  const totalW = whiteW * 14;

  const whiteNodes = [];
  const blackNodes = [];
  let whiteIdx = 0;

  for (let midi = 48; midi <= 71; midi++) {
    const pc = midi % 12;
    if (whitePcs.has(pc)) {
      const x = whiteIdx * whiteW;
      const lbl = whiteNames[whiteIdx % 7];
      whiteNodes.push(
        `<rect class="pk-white" data-midi="${midi}" x="${x}" y="0" width="${whiteW}" height="${whiteH}" rx="1.5" />` +
          `<text class="pk-label" data-midi-lbl="${midi}" x="${x + whiteW / 2}" y="${whiteH - 5}" text-anchor="middle">${lbl}</text>`
      );
      whiteIdx++;
    } else {
      const x = whiteIdx * whiteW - blackW / 2;
      blackNodes.push(
        `<rect class="pk-black" data-midi="${midi}" x="${x}" y="0" width="${blackW}" height="${blackH}" rx="1.5" />`
      );
    }
  }

  els.chordPianoSvg.innerHTML = `<svg viewBox="0 0 ${totalW} ${whiteH}" width="${totalW}" height="${whiteH}" role="img" aria-label="2-octave piano chord diagram">${whiteNodes.join('')}${blackNodes.join('')}</svg>`;

  state.pianoKeyEls.clear();
  for (const rect of els.chordPianoSvg.querySelectorAll('rect[data-midi]')) {
    const midi = Number(rect.dataset.midi);
    const lbl = els.chordPianoSvg.querySelector(`text[data-midi-lbl="${midi}"]`);
    state.pianoKeyEls.set(midi, { rect, lbl });
  }
}

function renderPianoVoicing(parsed) {
  for (const { rect, lbl } of state.pianoKeyEls.values()) {
    rect.classList.remove('key-root', 'key-tone');
    if (lbl) lbl.classList.remove('active-key');
  }
  if (!parsed) return;
  for (const midi of parsed.toneMidis) {
    const entry = state.pianoKeyEls.get(midi);
    if (!entry) continue;
    entry.rect.classList.add('key-tone');
    if (entry.lbl) entry.lbl.classList.add('active-key');
  }
  const bassEntry = state.pianoKeyEls.get(parsed.bassMidi);
  if (bassEntry) {
    bassEntry.rect.classList.remove('key-tone');
    bassEntry.rect.classList.add('key-root');
    if (bassEntry.lbl) bassEntry.lbl.classList.add('active-key');
  }
}

function buildChordTimeline() {
  state.chordEvents = [];
  state.nextChordBeat = null;
  state.uiCache.activeChordIdx = -2;
  state.uiCache.nextCountdown = '';
  state.uiCache.nextProgressPct = -1;

  if (!state.timeline || !state.timeline.measureTimeline) return;
  const useSharps = CURRENT_TRACK?.spellingMode === 'sharps';
  const rawEvents = [];

  for (const mt of state.timeline.measureTimeline) {
    if (!mt.chords || !mt.chords.length) continue;
    for (const c of mt.chords) {
      const beatOffset = Math.max(0, (Number(c.beat) || 1) - 1);
      const startBeat = mt.startBeat + beatOffset;
      const parsed = parseChordForPiano(c.symbol, useSharps);
      if (!parsed) continue;
      rawEvents.push({
        startBeat,
        measureNumber: mt.measureNumber,
        beat: Number(c.beat) || 1,
        symbol: c.symbol,
        parsed,
      });
    }
  }

  rawEvents.sort((a, b) => a.startBeat - b.startBeat);
  // Deduplicate consecutive identical chords so Next Chord always previews the next harmonic change
  for (const ev of rawEvents) {
    const prev = state.chordEvents[state.chordEvents.length - 1];
    if (prev && prev.parsed.display === ev.parsed.display) continue;
    state.chordEvents.push(ev);
  }

  const hasChords = state.chordEvents.length > 0;
  if (els.chordHud) {
    els.chordHud.classList.toggle('hidden', !hasChords || !state.showChordHud);
  }
  if (els.btnChordHud) {
    els.btnChordHud.disabled = !hasChords;
    els.btnChordHud.classList.toggle('active', hasChords && state.showChordHud);
  }
}

function findChordIndexAtBeat(events, beat) {
  if (!events.length || beat + 0.02 < events[0].startBeat) return -1;
  let lo = 0;
  let hi = events.length - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid].startBeat <= beat + 0.02) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

function updateChordHud(currentBeat) {
  if (!els.chordHud || !state.chordEvents.length || !state.showChordHud) return;
  const idx = findChordIndexAtBeat(state.chordEvents, currentBeat);
  const cur = idx >= 0 ? state.chordEvents[idx] : null;
  const next = idx + 1 < state.chordEvents.length ? state.chordEvents[idx + 1] : null;

  if (state.uiCache.activeChordIdx !== idx) {
    state.uiCache.activeChordIdx = idx;
    if (cur) {
      els.chordNowSymbol.textContent = cur.parsed.display;
      els.chordNowNotes.textContent = cur.parsed.noteNames;
      renderPianoVoicing(cur.parsed);
    } else {
      els.chordNowSymbol.textContent = 'Intro';
      els.chordNowNotes.textContent = next ? `First chord: ${next.parsed.display}` : '—';
      renderPianoVoicing(null);
    }

    if (next) {
      els.chordNextSymbol.textContent = next.parsed.display;
      state.nextChordBeat = next.startBeat;
      els.chordHudNext.disabled = false;
    } else {
      els.chordNextSymbol.textContent = 'End';
      state.nextChordBeat = null;
      els.chordHudNext.disabled = true;
    }
  }

  if (next) {
    const beatsLeft = Math.max(0, next.startBeat - currentBeat);
    const spanStart = cur ? cur.startBeat : 0;
    const spanBeats = Math.max(0.25, next.startBeat - spanStart);
    const frac = Math.max(0, Math.min(1, (currentBeat - spanStart) / spanBeats));
    const pctKey = Math.round(frac * 200);
    const roundedBeats = Math.ceil(beatsLeft);
    const countdownText =
      beatsLeft <= 0.6
        ? 'NOW →'
        : roundedBeats === 1
          ? 'in 1 beat'
          : `in ${roundedBeats} beats`;

    if (state.uiCache.nextCountdown !== countdownText) {
      state.uiCache.nextCountdown = countdownText;
      els.chordNextCountdown.textContent = countdownText;
    }
    if (state.uiCache.nextProgressPct !== pctKey) {
      state.uiCache.nextProgressPct = pctKey;
      els.chordNextFill.style.transform = `scaleX(${frac.toFixed(4)})`;
    }
  } else {
    if (state.uiCache.nextCountdown !== '—') {
      state.uiCache.nextCountdown = '—';
      els.chordNextCountdown.textContent = '—';
    }
    if (state.uiCache.nextProgressPct !== 200) {
      state.uiCache.nextProgressPct = 200;
      els.chordNextFill.style.transform = 'scaleX(1)';
    }
  }
}

function updateActiveSectionPill(currentBeat) {
  if (!state.sectionPillEntries.length) return;
  let activeIdx = 0;
  for (let i = 0; i < state.sectionPillEntries.length; i++) {
    if (state.sectionPillEntries[i].startBeat <= currentBeat + 0.01) {
      activeIdx = i;
    } else {
      break;
    }
  }
  if (state.uiCache.activeSectionIdx === activeIdx) return;
  state.uiCache.activeSectionIdx = activeIdx;
  for (let i = 0; i < state.sectionPillEntries.length; i++) {
    state.sectionPillEntries[i].el.classList.toggle('active', i === activeIdx);
  }
}

function updateUI(options = {}) {
  if (!state.timeline) return;
  const baseSecPerBeat = 60 / BASE_BPM;
  const totalBaseSec = state.timeline.totalBeats * baseSecPerBeat;
  const curBaseSec = getCurrentSeconds(options.nowMs);
  const currentBeat = curBaseSec / baseSecPerBeat;

  const rate = state.bpm / BASE_BPM;
  const currentTimeText = formatTime(curBaseSec / rate);
  if (state.uiCache.timeCurrent !== currentTimeText) {
    state.uiCache.timeCurrent = currentTimeText;
    els.timeCurrent.textContent = currentTimeText;
  }

  const totalTimeText = formatTime(totalBaseSec / rate);
  if (state.uiCache.timeTotal !== totalTimeText) {
    state.uiCache.timeTotal = totalTimeText;
    els.timeTotal.textContent = totalTimeText;
  }

  const progressVal = Math.min(10000, Math.round((curBaseSec / totalBaseSec) * 10000));
  if (state.uiCache.progressVal !== progressVal) {
    state.uiCache.progressVal = progressVal;
    els.progressSlider.value = progressVal;
  }

  const mt = state.timeline.measureTimeline;
  const currentM = mt.length ? findMeasureAtBeat(mt, currentBeat) : null;
  if (currentM) {
    const badgeText = `m. ${currentM.measureNumber}`;
    if (state.uiCache.measureBadge !== badgeText) {
      state.uiCache.measureBadge = badgeText;
      els.measureBadge.textContent = badgeText;
    }
    const beatInMeasure = Math.max(0, currentBeat - currentM.startBeat);
    updatePlayhead(currentM, beatInMeasure, { ...options, currentTimeText });
  }
  updateActiveSectionPill(currentBeat);
  updateChordHud(currentBeat);
}

let lastDriftCheckMs = 0;

function syncStemDrift(nowMs) {
  if (nowMs - lastDriftCheckMs < 400) return;
  lastDriftCheckMs = nowMs;
  const master = getMasterStem();
  if (!master || master.paused || master.seeking) return;
  const target = master.currentTime;
  for (const inst of INSTRUMENTS) {
    const a = state.stems[inst.key];
    if (!a || a === master || a.paused || a.seeking) continue;
    if (Math.abs(a.currentTime - target) > 0.055) {
      a.currentTime = target;
    }
  }
}

function uiLoop(nowMs) {
  if (!state.isPlaying) return;
  const now = nowMs || performance.now();
  syncStemDrift(now);
  updateUI({ nowMs: now });
  state.rafId = requestAnimationFrame(uiLoop);
}

async function startPlayback() {
  const seq = ++seekSeq;
  warmStems();
  applyMixer();
  applyTempo();
  const t = getCurrentSeconds();
  updateAudioBadge('Audio: syncing...');
  await syncAllStemsTo(t);
  if (seq !== seekSeq) return;
  try {
    await Promise.all(INSTRUMENTS.map((inst) => state.stems[inst.key].play()));
    state.isPlaying = true;
    resetSmoothClock(t);
    lastDriftCheckMs = performance.now();
    document.body.classList.add('is-playing');
    els.btnPlay.disabled = true;
    els.btnPause.disabled = false;
    els.btnStop.disabled = false;
    updateAudioBadge('Audio: playing');
    state.rafId = requestAnimationFrame(uiLoop);
  } catch (err) {
    updateAudioBadge(`Audio error: ${err.message}`);
    console.error(err);
  }
}

function pausePlayback() {
  state.isPlaying = false;
  document.body.classList.remove('is-playing');
  if (state.rafId) cancelAnimationFrame(state.rafId);
  for (const inst of INSTRUMENTS) {
    if (state.stems[inst.key]) state.stems[inst.key].pause();
  }
  resetSmoothClock();
  els.btnPlay.disabled = false;
  els.btnPause.disabled = true;
  updateAudioBadge('Audio: paused');
}

function stopPlayback() {
  pausePlayback();
  seekToSeconds(0, true);
  els.btnStop.disabled = true;
  updateAudioBadge('Audio: stopped');
}

function togglePlayback() {
  if (state.isPlaying) {
    pausePlayback();
  } else {
    startPlayback();
  }
}

function playTestClip() {
  seekToSeconds(0, true);
  startPlayback();
  setTimeout(() => {
    if (state.isPlaying && getCurrentSeconds() < 2.2) pausePlayback();
  }, 1800);
}

function getVisibleInstrumentKeys() {
  return INSTRUMENTS.filter((i) => state.visibleParts[i.key]).map((i) => i.key);
}

function getActiveTabTuning() {
  const list = CURRENT_TRACK?.tabTunings;
  if (Array.isArray(list) && list.length) {
    return list.find((t) => t.id === state.tabTuningId) || list[0];
  }
  return {
    id: 'default',
    shortLabel: CURRENT_TRACK?.tabTuningLabel || '6-Str Standard',
    label: CURRENT_TRACK?.tabTuningLabel || 'E A D G B E (Standard)',
    strings: 6,
    tabXml: CURRENT_TRACK?.files?.tabXml || SCORE_URLS.tab,
    tabTxt: CURRENT_TRACK?.files?.tabTxt || '',
  };
}

const TAB_OCTAVE_MIN = -2;
const TAB_OCTAVE_MAX = 2;
const TAB_MAX_FRET = 24;
const TAB_NOTE_SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function getRawTabCacheKey(tuningId = state.tabTuningId) {
  return `rawTab:${tuningId || 'default'}`;
}

function applyLyricModeToXml(xml, lyricMode = state.lyricMode) {
  if (!xml || !xml.includes('<lyric number="2">')) return xml;
  if (lyricMode === 'pinyin') {
    return xml.replace(/<lyric number="1">[\s\S]*?<\/lyric>\s*<lyric number="2">/g, '<lyric number="1">');
  }
  return xml.replace(/\s*<lyric number="2">[\s\S]*?<\/lyric>/g, '');
}

function getScoreKey(
  mode = state.scoreMode,
  tuningId = state.tabTuningId,
  tabOct = state.tabOctaveShift,
  lyricMode = state.lyricMode
) {
  const lyrSuffix = CURRENT_TRACK?.hasPinyinLyrics ? `:lyr-${lyricMode || 'zh'}` : '';
  if (mode !== 'tab') return `full${lyrSuffix}`;
  const oct = Math.max(TAB_OCTAVE_MIN, Math.min(TAB_OCTAVE_MAX, Number(tabOct) || 0));
  return `tab:${tuningId || 'default'}:oct${oct}${lyrSuffix}`;
}

function solveTabChordFingering(midiNotes, anchorFret, homeFret, tuning) {
  const numStrings = tuning.length;
  const sorted = midiNotes.map((midi, origIdx) => ({ midi, origIdx })).sort((a, b) => a.midi - b.midi);
  const k = sorted.length;
  let best = null;
  let bestCost = Infinity;

  function dfs(idx, maxAllowedString, chosen) {
    if (idx === k) {
      const frets = chosen.map((c) => c.fret);
      const nonOpen = frets.filter((f) => f > 0);
      const minF = nonOpen.length ? Math.min(...nonOpen) : 0;
      const maxF = nonOpen.length ? Math.max(...nonOpen) : 0;
      const span = maxF - minF;
      const avgF = frets.reduce((a, b) => a + b, 0) / frets.length;
      let gapPenalty = 0;
      for (let i = 0; i < chosen.length - 1; i++) {
        gapPenalty += Math.max(0, chosen[i].string - chosen[i + 1].string - 1) * 1.4;
      }
      const spanPenalty = span > 4 ? span * 6 : span * 2.5;
      const anchorPenalty = Math.abs(avgF - anchorFret) * 0.55 + Math.abs(avgF - homeFret) * 0.25;
      const stringPenalty = chosen.reduce((a, c) => a + (c.string - 1) * 0.15, 0);
      const cost = spanPenalty + gapPenalty + anchorPenalty + stringPenalty;
      if (cost < bestCost) {
        bestCost = cost;
        best = chosen.slice();
      }
      return;
    }

    const { midi, origIdx } = sorted[idx];
    const minStringNeeded = k - idx;
    for (let s = maxAllowedString; s >= minStringNeeded; s--) {
      const fret = midi - tuning[s - 1].midi;
      if (fret < 0 || fret > TAB_MAX_FRET) continue;
      chosen.push({ string: s, fret, midi, origIdx });
      dfs(idx + 1, s - 1, chosen);
      chosen.pop();
    }
  }

  if (k <= numStrings) dfs(0, numStrings, []);
  if (!best) {
    return midiNotes.map((midi) => {
      let pick = { string: 1, fret: Math.max(0, Math.min(TAB_MAX_FRET, midi - tuning[0].midi)) };
      for (const st of tuning) {
        const f = midi - st.midi;
        if (f >= 0 && f <= TAB_MAX_FRET) {
          pick = { string: st.string, fret: f };
          break;
        }
      }
      return pick;
    });
  }

  const result = new Array(k);
  for (const c of best) {
    result[c.origIdx] = { string: c.string, fret: c.fret };
  }
  return result;
}

function solveTabSingleNoteFingering(midi, prevFret, prevString, homeFret, tuning) {
  let best = null;
  let bestCost = Infinity;
  for (const st of tuning) {
    const fret = midi - st.midi;
    if (fret < 0 || fret > TAB_MAX_FRET) continue;
    const distHome = Math.abs(fret - homeFret);
    const distPrev = prevFret != null ? Math.abs(fret - prevFret) : distHome;
    const stringChange = prevString != null && prevString !== st.string ? 0.4 : 0;
    const highFretPenalty = fret > 18 ? (fret - 18) * 1.5 : 0;
    const lowStringPenalty = (st.string - 1) * 0.2;
    const cost = distHome * 1.05 + distPrev * 0.55 + stringChange + highFretPenalty + lowStringPenalty;
    if (cost < bestCost) {
      bestCost = cost;
      best = { string: st.string, fret };
    }
  }
  if (!best) {
    return { string: 1, fret: Math.max(0, Math.min(TAB_MAX_FRET, midi - tuning[0].midi)) };
  }
  return best;
}

function transposeTabMusicXml(xmlText, deltaOctaves) {
  const shift = Number(deltaOctaves) || 0;
  if (!shift || !xmlText) return xmlText;

  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) return xmlText;

  const parts = doc.querySelectorAll('score-partwise > part');
  for (const partEl of parts) {
    const tuningEls = Array.from(partEl.querySelectorAll('staff-details > staff-tuning'));
    if (!tuningEls.length) continue;

    tuningEls.sort((a, b) => Number(b.getAttribute('line') || 0) - Number(a.getAttribute('line') || 0));
    const tuning = tuningEls.map((el, idx) => {
      const step = (el.querySelector('tuning-step')?.textContent || 'E').trim().toUpperCase();
      const alter = parseInt(el.querySelector('tuning-alter')?.textContent || '0', 10) || 0;
      const octave = parseInt(el.querySelector('tuning-octave')?.textContent || '2', 10);
      const midi = (octave + 1) * 12 + (TAB_NOTE_SEMITONES[step] ?? 0) + alter;
      return { string: idx + 1, midi };
    });

    const lowestOpen = tuning[tuning.length - 1].midi;
    const highestPlayable = tuning[0].midi + TAB_MAX_FRET;
    const partId = partEl.getAttribute('id') || '';
    const partKey = PART_ID_TO_KEY[partId];
    const inst = INSTRUMENTS.find((i) => i.key === partKey);
    const homeFret = inst?.homeFret ?? 9;
    const tabState = { prevFret: homeFret, prevString: partKey === 'bass' ? tuning.length - 1 : 1 };

    const flushGroup = (group) => {
      if (!group.length) return;
      const rawMidis = group.map((n) => {
        const st = tuning[n.string - 1] || tuning[0];
        return st.midi + n.fret + shift * 12;
      });
      const minM = Math.min(...rawMidis);
      const maxM = Math.max(...rawMidis);
      let clampOct = 0;
      if (minM < lowestOpen) {
        clampOct = Math.ceil((lowestOpen - minM) / 12);
      } else if (maxM > highestPlayable) {
        clampOct = -Math.ceil((maxM - highestPlayable) / 12);
      }
      const midis = rawMidis.map((m) => m + clampOct * 12);
      let picks;
      if (midis.length === 1) {
        const pick = solveTabSingleNoteFingering(midis[0], tabState.prevFret, tabState.prevString, homeFret, tuning);
        picks = [pick];
        tabState.prevFret = pick.fret * 0.6 + homeFret * 0.4;
        tabState.prevString = pick.string;
      } else {
        picks = solveTabChordFingering(midis, tabState.prevFret, homeFret, tuning);
        const avgF = picks.reduce((a, t) => a + t.fret, 0) / picks.length;
        tabState.prevFret = avgF * 0.65 + homeFret * 0.35;
        tabState.prevString = picks[picks.length - 1].string;
      }

      const appliedOctDelta = shift + clampOct;
      group.forEach((n, idx) => {
        const pick = picks[idx];
        if (!pick) return;
        n.strEl.textContent = String(pick.string);
        n.fretEl.textContent = String(pick.fret);
        if (n.octEl && appliedOctDelta !== 0) {
          const prevOct = parseInt(n.octEl.textContent || '4', 10);
          if (Number.isFinite(prevOct)) {
            n.octEl.textContent = String(prevOct + appliedOctDelta);
          }
        }
      });
    };

    const measures = partEl.querySelectorAll('measure');
    for (const measureEl of measures) {
      let group = [];
      for (const child of measureEl.children) {
        const tag = child.tagName;
        if (tag === 'backup' || tag === 'forward') {
          flushGroup(group);
          group = [];
          continue;
        }
        if (tag !== 'note') continue;
        if (child.getAttribute('print-object') === 'no' || child.querySelector('rest')) {
          flushGroup(group);
          group = [];
          continue;
        }
        const strEl = child.querySelector('notations > technical > string');
        const fretEl = child.querySelector('notations > technical > fret');
        if (!strEl || !fretEl) {
          flushGroup(group);
          group = [];
          continue;
        }
        const isChord = Boolean(child.querySelector('chord'));
        if (!isChord && group.length) {
          flushGroup(group);
          group = [];
        }
        const strNum = parseInt(strEl.textContent || '1', 10);
        const fretNum = parseInt(fretEl.textContent || '0', 10);
        if (!Number.isFinite(strNum) || !Number.isFinite(fretNum)) continue;
        group.push({
          strEl,
          fretEl,
          octEl: child.querySelector('pitch > octave'),
          string: strNum,
          fret: fretNum,
        });
      }
      flushGroup(group);
    }
  }

  return new XMLSerializer().serializeToString(doc);
}

function syncTabOctaveUI() {
  if (!els.tabOctaveControl) return;
  const isTab = state.scoreMode === 'tab';
  els.tabOctaveControl.classList.toggle('hidden', !isTab);
  const oct = state.tabOctaveShift || 0;
  els.tabOctaveControl.classList.toggle('active', oct !== 0);
  if (els.btnTabOctReset) {
    els.btnTabOctReset.textContent = oct > 0 ? `+${oct}` : String(oct);
    els.btnTabOctReset.title = oct === 0 ? 'Guitar Tab octave shift: 0' : 'Click to reset Guitar Tab octave shift to 0';
  }
  if (els.btnTabOctDown) els.btnTabOctDown.disabled = oct <= TAB_OCTAVE_MIN;
  if (els.btnTabOctUp) els.btnTabOctUp.disabled = oct >= TAB_OCTAVE_MAX;
}

function setTabOctaveShift(nextOct) {
  const clamped = Math.max(TAB_OCTAVE_MIN, Math.min(TAB_OCTAVE_MAX, Number(nextOct) || 0));
  if (clamped === state.tabOctaveShift) return;
  state.tabOctaveShift = clamped;
  syncTabOctaveUI();
  updateInfoParts();
  if (state.scoreMode === 'tab') {
    switchScoreMode('tab');
  }
}

async function getXmlForScoreMode(
  mode,
  tuningId = state.tabTuningId,
  tabOct = state.tabOctaveShift,
  lyricMode = state.lyricMode
) {
  const targetKey = getScoreKey(mode, tuningId, tabOct, lyricMode);
  if (state.xmlCache[targetKey]) return state.xmlCache[targetKey];

  if (mode !== 'tab') {
    if (!state.xmlCache['raw:full']) {
      const res = await fetch(SCORE_URLS.full);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state.xmlCache['raw:full'] = await res.text();
    }
    const text = applyLyricModeToXml(state.xmlCache['raw:full'], lyricMode);
    state.xmlCache[targetKey] = text;
    return text;
  }

  const rawKey = getRawTabCacheKey(tuningId);
  if (!state.xmlCache[rawKey]) {
    const res = await fetch(SCORE_URLS.tab);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.xmlCache[rawKey] = await res.text();
  }

  const oct = Math.max(TAB_OCTAVE_MIN, Math.min(TAB_OCTAVE_MAX, Number(tabOct) || 0));
  const transposed = oct === 0 ? state.xmlCache[rawKey] : transposeTabMusicXml(state.xmlCache[rawKey], oct);
  const xml = applyLyricModeToXml(transposed, lyricMode);
  state.xmlCache[targetKey] = xml;
  return xml;
}

function applyTabTuningSelection(tuningId) {
  const list = CURRENT_TRACK?.tabTunings || [];
  const chosen = list.find((t) => t.id === tuningId) || list[0];
  if (!chosen) return;
  state.tabTuningId = chosen.id;
  SCORE_URLS.tab = chosen.tabXml;
  if (els.dlTabxml) els.dlTabxml.href = chosen.tabXml;
  if (els.dlTabtxt) els.dlTabtxt.href = chosen.tabTxt;
  if (els.infoTuning) els.infoTuning.textContent = chosen.label;
  if (els.tabTuningSelect && els.tabTuningSelect.value !== chosen.id) {
    els.tabTuningSelect.value = chosen.id;
  }
  updateInfoParts();
}

function updateInfoParts() {
  if (!els.infoParts) return;
  const visible = INSTRUMENTS.filter((i) => state.visibleParts[i.key]);
  if (state.scoreMode === 'tab') {
    const tabParts = visible.filter((i) => i.key !== 'drums').map((i) => i.shortLabel);
    const hasDrums = visible.some((i) => i.key === 'drums');
    const segments = [];
    const activeTuning = getActiveTabTuning();
    const strMatch = (activeTuning?.label || '').match(/(\d)-String/i);
    const numStr = activeTuning?.strings || (strMatch ? Number(strMatch[1]) : 6);
    const octSuffix = state.tabOctaveShift ? `, Oct ${state.tabOctaveShift > 0 ? '+' : ''}${state.tabOctaveShift}` : '';
    const tabLabel = `${numStr}-String TAB${octSuffix}`;
    if (tabParts.length) segments.push(`${tabParts.join(', ')} (${tabLabel})`);
    if (hasDrums) segments.push('Drums');
    els.infoParts.textContent = segments.join(' + ') || 'None';
  } else {
    els.infoParts.textContent = visible.map((i) => i.shortLabel).join(', ') || 'None';
  }
}

function applyVisiblePartsToOSMD() {
  if (!state.osmd || !state.osmd.Sheet || !state.osmd.Sheet.Instruments) return false;
  let changed = false;
  const osmdInstruments = state.osmd.Sheet.Instruments;
  osmdInstruments.forEach((osmdInst, idx) => {
    const key = PART_ID_TO_KEY[osmdInst.IdString] || INSTRUMENTS[idx]?.key;
    if (!key) return;
    const nextVisible = Boolean(state.visibleParts[key]);
    if (osmdInst.Visible !== nextVisible) {
      osmdInst.Visible = nextVisible;
      changed = true;
    }
  });
  return changed;
}

function syncInstrumentVisibilityUI() {
  const visibleKeys = getVisibleInstrumentKeys();
  const allVisible = visibleKeys.length === INSTRUMENTS.length;
  const onlyOneVisible = visibleKeys.length === 1;

  if (els.instrumentFilterPills) {
    const pills = els.instrumentFilterPills.querySelectorAll('button[data-filter-key]');
    for (const pill of pills) {
      const key = pill.dataset.filterKey;
      const isVisible = Boolean(state.visibleParts[key]);
      const isLast = isVisible && onlyOneVisible;
      pill.classList.toggle('active', isVisible);
      pill.classList.toggle('last-visible', isLast);
      pill.setAttribute('aria-pressed', String(isVisible));
      pill.title = isLast
        ? 'At least one instrument must remain visible (double-click to show all)'
        : 'Click to toggle · Double-click to isolate';
    }
  }

  if (els.btnFilterAll) {
    els.btnFilterAll.disabled = allVisible;
  }

  if (els.mixerChannels) {
    for (const inst of INSTRUMENTS) {
      const isVisible = Boolean(state.visibleParts[inst.key]);
      const btn = els.mixerChannels.querySelector(`button[data-action="visible"][data-key="${inst.key}"]`);
      if (btn) {
        btn.classList.toggle('visible-on', isVisible);
        btn.classList.toggle('visible-off', !isVisible);
        btn.setAttribute('aria-pressed', String(isVisible));
        btn.title = isVisible
          ? 'Hide in score (Shift+click to isolate)'
          : 'Show in score (Shift+click to isolate)';
      }
      const channel = btn?.closest('.mixer-channel');
      if (channel) {
        channel.classList.toggle('part-hidden', !isVisible);
      }
    }
  }

  updateInfoParts();
}

const MAX_RENDER_CACHE = 12;

function getVisibilityMask() {
  return INSTRUMENTS.map((i) => (state.visibleParts[i.key] ? '1' : '0')).join('');
}

function getRenderCacheKey() {
  const zoomPct = Math.round((state.zoom || 0.85) * 100);
  const width = Math.round(els.osmdContainer?.clientWidth || 0);
  const mobileFlag = isMobileViewport() ? 'm' : 'd';
  return `${getScoreKey()}|${mobileFlag}|${zoomPct}|${width}|${getVisibilityMask()}`;
}

function saveToRenderCache(key) {
  // Clone once on save so OSMD's internal backend references can never clear cached nodes;
  // restoreFromRenderCache() swaps these detached clones directly with zero cloning on cache hits.
  const nodes = Array.from(els.osmdContainer.children, (el) => el.cloneNode(true));
  if (state.renderCache.has(key)) {
    state.renderCache.delete(key);
  }
  state.renderCache.set(key, {
    nodes,
    measureBoxes: new Map(state.measureBoxes),
  });
  state.activeCacheKey = null;

  while (state.renderCache.size > MAX_RENDER_CACHE) {
    const oldestKey = state.renderCache.keys().next().value;
    if (oldestKey === state.activeCacheKey) break;
    state.renderCache.delete(oldestKey);
  }
}

function restoreFromRenderCache(key) {
  const entry = state.renderCache.get(key);
  if (!entry) return false;

  if (state.activeCacheKey !== key) {
    els.osmdContainer.replaceChildren(...entry.nodes);
    state.activeCacheKey = key;
  }

  // Refresh LRU recency
  state.renderCache.delete(key);
  state.renderCache.set(key, entry);

  state.measureBoxes = new Map(entry.measureBoxes);
  hideNoteTooltip();
  resetUiDirtyCache();
  buildTimeMarkers();
  updateUI();
  return true;
}

function setFilterRenderingState(isRendering, label = 'Updating score...') {
  if (els.filterStatus) {
    els.filterStatus.textContent = isRendering ? label : '';
  }
  if (els.scoreStage) {
    els.scoreStage.classList.toggle('is-rendering', isRendering);
  }
}

function commitVisibilityChange({ immediate = false } = {}) {
  syncInstrumentVisibilityUI();
  state.lastScrolledSystemY = null;
  state.lastHighlightedMeasure = null;

  if (state.filterRenderTimer) {
    clearTimeout(state.filterRenderTimer);
    state.filterRenderTimer = null;
  }

  const runRender = () => {
    state.filterRenderTimer = null;
    const cacheKey = getRenderCacheKey();
    if (state.renderCache.has(cacheKey)) {
      restoreFromRenderCache(cacheKey);
      setFilterRenderingState(false);
      return;
    }

    setFilterRenderingState(true);
    // Yield a frame so pill state and indicator paint before OSMD blocks main thread
    requestAnimationFrame(() => {
      setTimeout(async () => {
        try {
          await renderScore({ updateGraphic: true });
        } finally {
          setFilterRenderingState(false);
        }
      }, 0);
    });
  };

  if (immediate) {
    runRender();
  } else {
    // Coalesce rapid multi-instrument toggles and prevent dblclick from triggering 3 renders
    const delay = state.renderCache.has(getRenderCacheKey()) ? 160 : 200;
    setFilterRenderingState(true, 'Updating...');
    state.filterRenderTimer = setTimeout(runRender, delay);
  }
}

function toggleInstrumentVisibility(key) {
  const currentlyVisible = Boolean(state.visibleParts[key]);
  if (currentlyVisible && getVisibleInstrumentKeys().length <= 1) {
    return;
  }
  state.visibleParts[key] = !currentlyVisible;
  commitVisibilityChange({ immediate: false });
}

function isolateInstrument(key) {
  const visibleKeys = getVisibleInstrumentKeys();
  if (visibleKeys.length === 1 && visibleKeys[0] === key) {
    showAllInstruments();
    return;
  }
  for (const inst of INSTRUMENTS) {
    state.visibleParts[inst.key] = inst.key === key;
  }
  commitVisibilityChange({ immediate: true });
}

function showAllInstruments() {
  for (const inst of INSTRUMENTS) {
    state.visibleParts[inst.key] = true;
  }
  commitVisibilityChange({ immediate: true });
}

function buildInstrumentFilterUI() {
  if (!els.instrumentFilterPills) return;
  els.instrumentFilterPills.innerHTML = '';
  for (const inst of INSTRUMENTS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'filter-pill active';
    btn.dataset.filterKey = inst.key;
    btn.textContent = inst.shortLabel;
    btn.setAttribute('aria-pressed', 'true');
    btn.addEventListener('click', (e) => {
      if (e.shiftKey) {
        isolateInstrument(inst.key);
      } else {
        toggleInstrumentVisibility(inst.key);
      }
    });
    btn.addEventListener('dblclick', (e) => {
      e.preventDefault();
      isolateInstrument(inst.key);
    });
    els.instrumentFilterPills.appendChild(btn);
  }

  if (els.btnFilterAll) {
    els.btnFilterAll.addEventListener('click', showAllInstruments);
  }

  syncInstrumentVisibilityUI();
}

function buildMixerUI() {
  els.mixerChannels.innerHTML = '';
  for (const inst of INSTRUMENTS) {
    const div = document.createElement('div');
    div.className = 'mixer-channel';
    div.innerHTML = `
      <div class="mixer-header">
        <span>${inst.label}</span>
        <div class="mixer-btns">
          <button class="mini-btn visible-on" data-action="visible" data-key="${inst.key}" title="Hide in score (Shift+click to isolate)" aria-pressed="true">👁</button>
          <button class="mini-btn" data-action="mute" data-key="${inst.key}">M</button>
          <button class="mini-btn" data-action="solo" data-key="${inst.key}">S</button>
        </div>
      </div>
      <input type="range" min="0" max="100" value="${Math.round(inst.vol * 100)}" data-vol="${inst.key}" />
    `;
    els.mixerChannels.appendChild(div);
  }

  els.mixerChannels.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const { action, key } = btn.dataset;
    if (action === 'visible') {
      if (e.shiftKey) {
        isolateInstrument(key);
      } else {
        toggleInstrumentVisibility(key);
      }
      return;
    }
    if (action === 'mute') {
      state.muted[key] = !state.muted[key];
      btn.classList.toggle('muted', state.muted[key]);
    } else if (action === 'solo') {
      state.soloed[key] = !state.soloed[key];
      btn.classList.toggle('soloed', state.soloed[key]);
    }
    applyMixer();
  });

  els.mixerChannels.addEventListener('input', (e) => {
    const key = e.target.dataset.vol;
    if (!key) return;
    state.volumes[key] = Number(e.target.value) / 100;
    applyMixer();
  });
}

function buildSectionPills() {
  els.sectionPills.innerHTML = '';
  state.sectionPillEntries = [];
  const seen = new Set();
  const baseSecPerBeat = 60 / BASE_BPM;
  for (const mt of state.timeline.measureTimeline) {
    if (!mt.rehearsal) continue;
    const id = `${mt.rehearsal}-${mt.startBeat}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const pill = document.createElement('button');
    pill.className = 'pill';
    pill.textContent = `${mt.rehearsal} (m.${mt.measureNumber})`;
    pill.addEventListener('click', () => {
      seekToSeconds(mt.startBeat * baseSecPerBeat, true);
    });
    els.sectionPills.appendChild(pill);
    state.sectionPillEntries.push({ el: pill, startBeat: mt.startBeat });
  }
}

function createOSMDInstance() {
  els.osmdContainer.replaceChildren();
  state.osmd = new window.opensheetmusicdisplay.OpenSheetMusicDisplay(
    els.osmdContainer,
    getOsmdOptions()
  );
  applyBaseRulesToOSMD();
  state.osmd.zoom = state.zoom;
  state.osmdLoadedMode = null;
  return state.osmd;
}

function isOsmdAttachedToContainer() {
  const backends = state.osmd?.drawer?.Backends;
  // Freshly loaded OSMD instance hasn't created backends yet; it's ready to render into the container
  if (!backends || !backends.length) return Boolean(state.osmd?.Sheet);
  const inner = typeof backends[0].getInnerElement === 'function' ? backends[0].getInnerElement() : backends[0].inner;
  return Boolean(inner && els.osmdContainer.contains(inner));
}

async function renderScore({ updateGraphic = false, skipCache = false } = {}) {
  if (!state.osmd) return;

  const cacheKey = getRenderCacheKey();
  if (!skipCache && state.renderCache.has(cacheKey)) {
    restoreFromRenderCache(cacheKey);
    return;
  }

  // Safely detach currently mounted cached nodes before OSMD touches the container
  if (state.activeCacheKey !== null) {
    els.osmdContainer.replaceChildren();
    state.activeCacheKey = null;
  }

  const scoreKey = getScoreKey();
  const needsReload =
    state.osmdLoadedMode !== scoreKey ||
    !state.osmd.Sheet ||
    !isOsmdAttachedToContainer();

  if (needsReload && state.xmlCache[scoreKey]) {
    createOSMDInstance();
    await state.osmd.load(state.xmlCache[scoreKey]);
    state.osmdLoadedMode = scoreKey;
  }

  applyBaseRulesToOSMD();
  // Always apply zoom after load(), since osmd.load() resets osmd.zoom to 1.0
  state.osmd.zoom = state.zoom;
  const visibilityChanged = applyVisiblePartsToOSMD();
  if ((updateGraphic || visibilityChanged) && typeof state.osmd.updateGraphic === 'function') {
    state.osmd.updateGraphic();
  }
  state.osmd.render();
  annotateRenderedSvg();
  computeMeasureBoxes();
  saveToRenderCache(getRenderCacheKey());
  hideNoteTooltip();
  resetUiDirtyCache();
  buildTimeMarkers();
  updateUI();
}

function setTheme(theme) {
  state.theme = theme;
  document.body.classList.toggle('theme-light-mode', theme === 'light');
  els.scoreStage.classList.toggle('theme-dark', theme === 'dark');
  els.scoreStage.classList.toggle('theme-light', theme === 'light');
  if (els.btnTheme) {
    els.btnTheme.textContent = theme === 'dark' ? 'Theme: Midnight' : 'Theme: Paper';
  }
}

let modeSwitchSeq = 0;

async function switchScoreMode(mode) {
  if (mode !== 'full' && mode !== 'tab') return;
  const targetScoreKey = getScoreKey(mode, state.tabTuningId, state.tabOctaveShift);
  if (state.scoreMode === mode && state.osmd && state.osmd.Sheet && state.osmdLoadedMode === targetScoreKey) return;
  const seq = ++modeSwitchSeq;
  state.scoreMode = mode;
  if (els.btnModeFull) els.btnModeFull.classList.toggle('active', mode === 'full');
  if (els.btnModeTab) els.btnModeTab.classList.toggle('active', mode === 'tab');
  syncTabOctaveUI();
  updateInfoParts();
  if (!state.osmd) return;

  // Fast path: restore immediately from render cache if already rendered at this zoom/theme/filter
  const cacheKey = getRenderCacheKey();
  if (state.renderCache.has(cacheKey)) {
    state.lastScrolledSystemY = null;
    state.lastHighlightedMeasure = null;
    restoreFromRenderCache(cacheKey);
    return;
  }

  try {
    const activeTuning = getActiveTabTuning();
    const octLabel = state.tabOctaveShift ? `, Oct ${state.tabOctaveShift > 0 ? '+' : ''}${state.tabOctaveShift}` : '';
    els.scoreStatus.textContent =
      mode === 'tab' ? `Loading Guitar Tab (${activeTuning.shortLabel}${octLabel})...` : 'Loading Full Score...';
    els.scoreStatus.style.display = 'block';
    const xmlText = await getXmlForScoreMode(mode, state.tabTuningId, state.tabOctaveShift);
    if (seq !== modeSwitchSeq) return;
    state.lastScrolledSystemY = null;
    state.lastHighlightedMeasure = null;
    state.activeCacheKey = null;
    createOSMDInstance();
    await state.osmd.load(xmlText);
    if (seq !== modeSwitchSeq) return;
    state.osmdLoadedMode = targetScoreKey;
    els.scoreStatus.style.display = 'none';
    await renderScore({ skipCache: true });
  } catch (err) {
    els.scoreStatus.textContent = `Error loading ${mode === 'tab' ? 'Guitar Tab' : 'Full Score'}: ${err.message}`;
    console.error(err);
  }
}

function syncLyricModeUI() {
  const hasPinyin = Boolean(CURRENT_TRACK?.hasPinyinLyrics);
  const nativeLabel = CURRENT_TRACK?.lyricLabels?.native || '中文';
  const romanLabel = CURRENT_TRACK?.lyricLabels?.roman || 'Pinyin';
  if (els.lyricModeSwitch) {
    els.lyricModeSwitch.classList.toggle('hidden', !hasPinyin);
  }
  if (els.btnLyricsZh) {
    els.btnLyricsZh.textContent = nativeLabel;
    els.btnLyricsZh.title = `Show ${nativeLabel} lyrics`;
    els.btnLyricsZh.classList.toggle('active', state.lyricMode !== 'pinyin');
  }
  if (els.btnLyricsPinyin) {
    els.btnLyricsPinyin.textContent = romanLabel;
    els.btnLyricsPinyin.title = `Show ${romanLabel} lyrics`;
    els.btnLyricsPinyin.classList.toggle('active', state.lyricMode === 'pinyin');
  }
  if (els.scoreStage) {
    els.scoreStage.classList.toggle('lyric-mode-roman', hasPinyin && state.lyricMode === 'pinyin');
  }
}

async function switchLyricMode(nextMode) {
  if (nextMode !== 'zh' && nextMode !== 'pinyin') return;
  if (!CURRENT_TRACK?.hasPinyinLyrics) return;
  if (state.lyricMode === nextMode) return;
  const seq = ++modeSwitchSeq;
  state.lyricMode = nextMode;
  syncLyricModeUI();
  if (!state.osmd) return;

  const cacheKey = getRenderCacheKey();
  if (state.renderCache.has(cacheKey)) {
    state.lastScrolledSystemY = null;
    state.lastHighlightedMeasure = null;
    restoreFromRenderCache(cacheKey);
    return;
  }

  try {
    const targetScoreKey = getScoreKey(state.scoreMode, state.tabTuningId, state.tabOctaveShift, nextMode);
    els.scoreStatus.textContent =
      nextMode === 'pinyin' ? 'Switching to Pinyin lyrics...' : 'Switching to Chinese lyrics...';
    els.scoreStatus.style.display = 'block';
    const xmlText = await getXmlForScoreMode(state.scoreMode, state.tabTuningId, state.tabOctaveShift, nextMode);
    if (seq !== modeSwitchSeq) return;
    state.lastScrolledSystemY = null;
    state.lastHighlightedMeasure = null;
    state.activeCacheKey = null;
    createOSMDInstance();
    await state.osmd.load(xmlText);
    if (seq !== modeSwitchSeq) return;
    state.osmdLoadedMode = targetScoreKey;
    els.scoreStatus.style.display = 'none';
    await renderScore({ skipCache: true });
  } catch (err) {
    els.scoreStatus.textContent = `Error switching lyrics: ${err.message}`;
    console.error(err);
  }
}

function handleScoreClick(e) {
  if (!state.timeline || !state.measureBoxes.size) return;
  const stageRect = els.scoreStage.getBoundingClientRect();
  const clickX = e.clientX - stageRect.left;
  const clickY = e.clientY - stageRect.top;

  let hitBox = null;
  for (const box of state.measureBoxes.values()) {
    if (
      clickX >= box.x &&
      clickX <= box.x + box.width &&
      clickY >= box.y - 10 &&
      clickY <= box.y + box.height + 10
    ) {
      hitBox = box;
      break;
    }
  }
  if (!hitBox) return;

  const baseSecPerBeat = 60 / BASE_BPM;
  const currentBeat = getCurrentSeconds() / baseSecPerBeat;
  const matches = state.timeline.measureTimeline.filter(
    (m) => m.measureNumber === hitBox.measureNumber
  );
  if (!matches.length) return;

  // Prefer the occurrence closest to the current playback position
  let chosen = matches[0];
  let bestDist = Math.abs(chosen.startBeat - currentBeat);
  for (let i = 1; i < matches.length; i++) {
    const dist = Math.abs(matches[i].startBeat - currentBeat);
    if (dist < bestDist) {
      bestDist = dist;
      chosen = matches[i];
    }
  }
  seekToSeconds(chosen.startBeat * baseSecPerBeat, false);
}

function applyTrackMetadataToDOM(track, catalogTracks) {
  CURRENT_TRACK = track;
  INSTRUMENTS = track.parts.map((p) => ({
    key: p.key,
    label: p.label,
    shortLabel: p.shortLabel,
    partId: p.id,
    vol: p.defaultVol ?? 0.9,
    homeFret: p.homeFret ?? 9,
  }));
  PART_ID_TO_KEY = Object.fromEntries(INSTRUMENTS.map((i) => [i.partId, i.key]));
  BASE_BPM = track.defaultBpm || 135;
  SCORE_URLS = {
    full: track.files.musicxml,
    tab: track.files.tabXml,
  };
  STEMS_DIR = track.files.stemsDir;
  AUDIO_EXT = track.files.audioExt || 'm4a';

  state.visibleParts = Object.fromEntries(INSTRUMENTS.map((i) => [i.key, true]));
  state.volumes = Object.fromEntries(INSTRUMENTS.map((i) => [i.key, i.vol]));
  state.bpm = BASE_BPM;
  state.lyricMode = 'zh';
  syncLyricModeUI();
  setShowNoteNames(Boolean(track.defaultNoteNames));

  document.title = `${track.title} — Score Forge Studio`;
  if (els.studioTitle) els.studioTitle.textContent = track.title;
  if (els.studioTitleCn) els.studioTitleCn.textContent = track.titleCn || '';
  if (els.studioSubtitle) els.studioSubtitle.textContent = track.creditLine || `${track.subtitle} · ${track.artist}`;
  if (els.studioCoverImg) {
    els.studioCoverImg.src = track.cover;
    els.studioCoverImg.alt = `${track.title} cover`;
  }
  if (els.sidebarCoverImg) {
    els.sidebarCoverImg.src = track.cover;
    els.sidebarCoverImg.alt = `${track.title} artwork`;
  }
  if (els.sidebarTitleCn) els.sidebarTitleCn.textContent = track.titleCn || track.title;
  if (els.sidebarTitle) els.sidebarTitle.textContent = track.title;

  const homeHref = `/?track=${encodeURIComponent(track.slug)}`;
  if (els.topbarHomeLink) els.topbarHomeLink.href = homeHref;
  if (els.btnHomeLink) els.btnHomeLink.href = homeHref;
  if (els.sidebarCoverLink) els.sidebarCoverLink.href = homeHref;

  if (els.dlMusicxml) els.dlMusicxml.href = track.files.musicxml;
  if (els.dlTabxml) els.dlTabxml.href = track.files.tabXml;
  if (els.dlTabtxt) els.dlTabtxt.href = track.files.tabTxt;
  if (els.dlMidi) els.dlMidi.href = track.files.midi;

  if (els.infoKey) els.infoKey.textContent = track.keyLabel;
  if (els.infoTime) els.infoTime.textContent = track.timeSig || '4/4';
  if (els.infoTempo) els.infoTempo.textContent = `${BASE_BPM} BPM`;
  if (els.infoTuning) els.infoTuning.textContent = track.tabTuningLabel;

  const tunings = Array.isArray(track.tabTunings) && track.tabTunings.length ? track.tabTunings : [];
  state.tabTuningId = tunings[0]?.id || 'default';
  if (els.tabTuningSelect) {
    els.tabTuningSelect.innerHTML = '';
    if (tunings.length > 1) {
      for (const tn of tunings) {
        const opt = document.createElement('option');
        opt.value = tn.id;
        opt.textContent = `Tab: ${tn.shortLabel}`;
        els.tabTuningSelect.appendChild(opt);
      }
      els.tabTuningSelect.value = state.tabTuningId;
      els.tabTuningSelect.classList.remove('hidden');
      els.tabTuningSelect.onchange = () => {
        applyTabTuningSelection(els.tabTuningSelect.value);
        switchScoreMode('tab');
      };
    } else {
      els.tabTuningSelect.classList.add('hidden');
      els.tabTuningSelect.onchange = null;
    }
  }

  const [minBpm, maxBpm] = track.bpmRange || [70, 180];
  if (els.tempoSlider) {
    els.tempoSlider.min = String(minBpm);
    els.tempoSlider.max = String(maxBpm);
    els.tempoSlider.value = String(BASE_BPM);
  }
  if (els.tempoVal) els.tempoVal.textContent = String(BASE_BPM);

  if (els.trackSelect && catalogTracks?.length) {
    els.trackSelect.innerHTML = '';
    for (const t of catalogTracks) {
      const opt = document.createElement('option');
      opt.value = t.slug;
      opt.textContent = t.titleCn ? `${t.title} (${t.titleCn})` : t.title;
      if (t.slug === track.slug) opt.selected = true;
      els.trackSelect.appendChild(opt);
    }
    els.trackSelect.onchange = () => {
      const nextSlug = els.trackSelect.value;
      if (nextSlug && nextSlug !== track.slug) {
        window.location.href = `/studio?track=${encodeURIComponent(nextSlug)}`;
      }
    };
  }
}

async function init() {
  const params = new URLSearchParams(window.location.search);
  const requestedSlug = params.get('track');

  let catalog;
  try {
    const catRes = await fetch('/output/catalog.json');
    if (!catRes.ok) throw new Error(`HTTP ${catRes.status}`);
    catalog = await catRes.json();
  } catch (err) {
    els.scoreStatus.textContent = `Error loading track catalog: ${err.message}`;
    console.error(err);
    return;
  }

  const track =
    catalog.tracks.find((t) => t.slug === requestedSlug) || catalog.tracks[0];
  applyTrackMetadataToDOM(track, catalog.tracks);

  buildMixerUI();
  buildInstrumentFilterUI();
  initStems();

  els.btnPlay.addEventListener('click', startPlayback);
  els.btnPause.addEventListener('click', pausePlayback);
  els.btnStop.addEventListener('click', stopPlayback);
  if (els.btnTestAudio) els.btnTestAudio.addEventListener('click', playTestClip);

  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' && e.key !== ' ') return;
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;

    const target = e.target;
    if (target instanceof HTMLElement) {
      const tag = target.tagName;
      if (
        target.isContentEditable ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        (tag === 'INPUT' &&
          target.type !== 'range' &&
          target.type !== 'button' &&
          target.type !== 'checkbox' &&
          target.type !== 'radio')
      ) {
        return;
      }
    }

    e.preventDefault();
    togglePlayback();
  });

  if (els.btnModeFull) {
    els.btnModeFull.addEventListener('click', () => switchScoreMode('full'));
  }
  if (els.btnModeTab) {
    els.btnModeTab.addEventListener('click', () => switchScoreMode('tab'));
  }
  if (els.btnTabOctDown) {
    els.btnTabOctDown.addEventListener('click', () => setTabOctaveShift(state.tabOctaveShift - 1));
  }
  if (els.btnTabOctReset) {
    els.btnTabOctReset.addEventListener('click', () => setTabOctaveShift(0));
  }
  if (els.btnTabOctUp) {
    els.btnTabOctUp.addEventListener('click', () => setTabOctaveShift(state.tabOctaveShift + 1));
  }

  if (els.btnFollow) {
    els.btnFollow.addEventListener('click', () => {
      state.followScore = !state.followScore;
      els.btnFollow.classList.toggle('active', state.followScore);
      if (state.followScore) {
        state.lastScrolledSystemY = null;
        updateUI({ forceScroll: true });
      }
    });
  }

  if (els.btnTimeMarkers) {
    els.btnTimeMarkers.addEventListener('click', () => {
      state.showTimeMarkers = !state.showTimeMarkers;
      els.btnTimeMarkers.classList.toggle('active', state.showTimeMarkers);
      if (els.timeMarkersOverlay) {
        els.timeMarkersOverlay.classList.toggle('hidden', !state.showTimeMarkers);
      }
    });
  }

  if (els.btnChordHud) {
    els.btnChordHud.addEventListener('click', () => {
      state.showChordHud = !state.showChordHud;
      els.btnChordHud.classList.toggle('active', state.showChordHud);
      if (els.chordHud) {
        els.chordHud.classList.toggle('hidden', !state.showChordHud || !state.chordEvents.length);
      }
      if (state.showChordHud) {
        state.uiCache.activeChordIdx = -2;
        updateUI();
      }
    });
  }

  if (els.btnNoteNames) {
    els.btnNoteNames.addEventListener('click', () => {
      setShowNoteNames(!state.showNoteNames);
    });
  }

  if (els.btnLyricsZh) {
    els.btnLyricsZh.addEventListener('click', () => {
      switchLyricMode('zh');
    });
  }
  if (els.btnLyricsPinyin) {
    els.btnLyricsPinyin.addEventListener('click', () => {
      switchLyricMode('pinyin');
    });
  }

  if (els.chordHudNext) {
    els.chordHudNext.addEventListener('click', () => {
      if (state.nextChordBeat == null) return;
      seekToSeconds(state.nextChordBeat * (60 / BASE_BPM), true);
    });
  }

  initMiniPianoSvg();

  if (els.btnTheme) {
    els.btnTheme.addEventListener('click', () => {
      setTheme(state.theme === 'dark' ? 'light' : 'dark');
    });
  }

  const setMobileMixerOpen = (open) => {
    document.body.classList.toggle('mobile-mixer-open', open);
    if (els.btnMobileMixer) {
      els.btnMobileMixer.setAttribute('aria-expanded', String(open));
      els.btnMobileMixer.classList.toggle('active', open);
    }
    if (open) setMobileOptionsOpen(false);
  };

  const setMobileOptionsOpen = (open) => {
    document.body.classList.toggle('mobile-options-open', open);
    if (els.btnMobileOptions) {
      els.btnMobileOptions.setAttribute('aria-expanded', String(open));
      els.btnMobileOptions.classList.toggle('active', open);
    }
    if (open && document.body.classList.contains('mobile-mixer-open')) {
      document.body.classList.remove('mobile-mixer-open');
      if (els.btnMobileMixer) {
        els.btnMobileMixer.setAttribute('aria-expanded', 'false');
        els.btnMobileMixer.classList.remove('active');
      }
    }
  };

  if (els.btnMobileMixer) {
    els.btnMobileMixer.addEventListener('click', () => {
      setMobileMixerOpen(!document.body.classList.contains('mobile-mixer-open'));
    });
  }
  if (els.btnMobileOptions) {
    els.btnMobileOptions.addEventListener('click', () => {
      setMobileOptionsOpen(!document.body.classList.contains('mobile-options-open'));
    });
  }
  if (els.btnCloseMixer) {
    els.btnCloseMixer.addEventListener('click', () => setMobileMixerOpen(false));
  }
  if (els.drawerBackdrop) {
    els.drawerBackdrop.addEventListener('click', () => {
      setMobileMixerOpen(false);
      setMobileOptionsOpen(false);
    });
  }
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      setMobileMixerOpen(false);
      setMobileOptionsOpen(false);
    }
  });

  els.osmdContainer.addEventListener('click', handleScoreClick);
  els.osmdContainer.addEventListener('pointermove', handleNoteHover);
  els.osmdContainer.addEventListener('pointerleave', hideNoteTooltip);
  if (els.scoreViewport) {
    els.scoreViewport.addEventListener('scroll', hideNoteTooltip, { passive: true });
  }

  els.tempoSlider.addEventListener('input', (e) => {
    state.bpm = Number(e.target.value);
    els.tempoVal.textContent = state.bpm;
    applyTempo();
    updateTimeMarkerLabels();
    updateUI();
  });

  els.progressSlider.addEventListener('input', (e) => {
    if (!state.timeline) return;
    const totalBaseSec = state.timeline.totalBeats * (60 / BASE_BPM);
    seekToSeconds((Number(e.target.value) / 10000) * totalBaseSec, true);
  });

  let zoomTimer = null;
  els.zoomSlider.addEventListener('input', (e) => {
    const pct = Number(e.target.value);
    els.zoomVal.textContent = `${pct}%`;
    state.zoom = pct / 100;
    state.userSetZoom = true;
    if (state.osmd) {
      clearTimeout(zoomTimer);
      zoomTimer = setTimeout(() => {
        state.osmd.zoom = state.zoom;
        renderScore();
      }, 60);
    }
  });

  let resizeTimer = null;
  let lastContainerWidth = Math.round(els.osmdContainer?.clientWidth || 0);
  let lastIsMobile = isMobileViewport();
  window.addEventListener('resize', () => {
    if (window.innerWidth > 1024) {
      setMobileMixerOpen(false);
      setMobileOptionsOpen(false);
    } else if (window.innerWidth > 768) {
      setMobileOptionsOpen(false);
    }
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!state.osmd) return;
      const nextWidth = Math.round(els.osmdContainer?.clientWidth || 0);
      const nextIsMobile = isMobileViewport();
      const crossedBreakpoint = nextIsMobile !== lastIsMobile;
      if (crossedBreakpoint || (nextWidth > 0 && Math.abs(nextWidth - lastContainerWidth) > 8)) {
        lastContainerWidth = nextWidth;
        lastIsMobile = nextIsMobile;
        if (!state.userSetZoom) {
          state.zoom = getDefaultZoomForViewport();
          syncZoomControlsUI(state.zoom);
        }
        state.renderCache.clear();
        state.activeCacheKey = null;
        renderScore({ updateGraphic: crossedBreakpoint, skipCache: true });
      }
    }, 250);
  });

  const requestedTuning = params.get('tuning');
  if (requestedTuning && CURRENT_TRACK?.tabTunings?.some((t) => t.id === requestedTuning)) {
    applyTabTuningSelection(requestedTuning);
  }

  const requestedTabOct = params.get('tabOct');
  if (requestedTabOct !== null && Number.isFinite(Number(requestedTabOct))) {
    state.tabOctaveShift = Math.max(TAB_OCTAVE_MIN, Math.min(TAB_OCTAVE_MAX, Math.round(Number(requestedTabOct))));
  }

  const requestedNotes = params.get('notes');
  if (requestedNotes === '1' || requestedNotes === 'true') {
    setShowNoteNames(true);
  } else if (requestedNotes === '0' || requestedNotes === 'false') {
    setShowNoteNames(false);
  }

  const requestedLyrics = params.get('lyrics');
  if (CURRENT_TRACK?.hasPinyinLyrics) {
    if (requestedLyrics === 'pinyin' || requestedLyrics === 'roman') {
      state.lyricMode = 'pinyin';
      syncLyricModeUI();
    } else if (requestedLyrics === 'zh' || requestedLyrics === 'native') {
      state.lyricMode = 'zh';
      syncLyricModeUI();
    }
  }

  const initialMode = params.get('mode') === 'tab' || requestedTuning || requestedTabOct !== null ? 'tab' : 'full';
  const isolateKey = params.get('isolate');
  const initialBeatParam = params.get('beat');
  const initialBeat = initialBeatParam !== null ? Number(initialBeatParam) : null;

  if (isolateKey && INSTRUMENTS.some((i) => i.key === isolateKey)) {
    for (const inst of INSTRUMENTS) {
      state.visibleParts[inst.key] = inst.key === isolateKey;
    }
    syncInstrumentVisibilityUI();
  }

  if (initialMode === 'tab') {
    state.scoreMode = 'tab';
    if (els.btnModeFull) els.btnModeFull.classList.remove('active');
    if (els.btnModeTab) els.btnModeTab.classList.add('active');
    updateInfoParts();
  }
  syncTabOctaveUI();

  const initialScoreKey = getScoreKey(initialMode, state.tabTuningId, state.tabOctaveShift);

  try {
    const [tlRes, xmlRes] = await Promise.all([
      fetch(track.files.timeline),
      fetch(SCORE_URLS[initialMode]),
    ]);
    state.timeline = await tlRes.json();
    const repeatSuffix =
      state.timeline.measureTimeline.length !== state.timeline.totalMeasures
        ? ` (${state.timeline.measureTimeline.length} w/ repeats)`
        : '';
    els.infoMeasures.textContent = `${state.timeline.totalMeasures}${repeatSuffix}`;
    buildSectionPills();
    buildChordTimeline();
    updateUI();

    const rawXmlText = await xmlRes.text();
    let xmlText = rawXmlText;
    if (initialMode === 'tab') {
      state.xmlCache[getRawTabCacheKey(state.tabTuningId)] = rawXmlText;
      if (state.tabOctaveShift !== 0) {
        xmlText = transposeTabMusicXml(rawXmlText, state.tabOctaveShift);
      }
    } else {
      state.xmlCache['raw:full'] = rawXmlText;
    }
    xmlText = applyLyricModeToXml(xmlText, state.lyricMode);
    state.xmlCache[initialScoreKey] = xmlText;
    if (window.opensheetmusicdisplay) {
      state.zoom = getDefaultZoomForViewport();
      syncZoomControlsUI(state.zoom);
      createOSMDInstance();
      await state.osmd.load(xmlText);
      state.osmdLoadedMode = initialScoreKey;
      els.scoreStatus.style.display = 'none';
      await renderScore({ skipCache: true });
      if (Number.isFinite(initialBeat) && initialBeat > 0) {
        seekToSeconds(initialBeat * (60 / BASE_BPM), true);
      }
      if ('requestIdleCallback' in window) {
        window.requestIdleCallback(() => warmStems(), { timeout: 2000 });
      } else {
        setTimeout(warmStems, 300);
      }
    } else {
      els.scoreStatus.textContent = 'OpenSheetMusicDisplay CDN unavailable (offline?). Audio playback and MusicXML/MIDI downloads still work!';
    }
  } catch (err) {
    els.scoreStatus.textContent = `Error loading score: ${err.message}`;
    console.error(err);
  }
}

init();
