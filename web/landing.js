const audio = new Audio();
audio.preload = 'metadata';

const els = {
  favicon: document.getElementById('favicon-link'),
  navBrandThumb: document.getElementById('nav-brand-thumb'),
  navBrandCn: document.getElementById('nav-brand-cn'),
  navStemsLink: document.getElementById('nav-stems-link'),
  navStudioCta: document.getElementById('nav-studio-cta'),
  trackCards: document.getElementById('track-cards'),
  heroCn: document.getElementById('hero-cn'),
  heroTitle: document.getElementById('hero-title'),
  heroCredit: document.getElementById('hero-credit'),
  heroLead: document.getElementById('hero-lead'),
  heroKey: document.getElementById('hero-key'),
  heroBpm: document.getElementById('hero-bpm'),
  heroMeasures: document.getElementById('hero-measures'),
  heroStemsPill: document.getElementById('hero-stems-pill'),
  heroStudioBtn: document.getElementById('hero-studio-btn'),
  heroTabBtn: document.getElementById('hero-tab-btn'),
  heroCoverImg: document.getElementById('hero-cover-img'),
  heroCaptionTitle: document.getElementById('hero-caption-title'),
  heroCaptionSub: document.getElementById('hero-caption-sub'),
  playBtn: document.getElementById('qp-play'),
  scrubber: document.getElementById('qp-scrubber'),
  timeCurrent: document.getElementById('qp-current'),
  timeTotal: document.getElementById('qp-total'),
  sectionBadge: document.getElementById('qp-section'),
  coverFrame: document.getElementById('cover-frame'),
  sectionsGrid: document.getElementById('landing-sections'),
  stemsHeading: document.getElementById('stems-heading'),
  stemsGrid: document.getElementById('stems-grid'),
  downloadsGrid: document.getElementById('downloads-grid'),
  footerCredit: document.getElementById('footer-credit'),
  footerStudioLink: document.getElementById('footer-studio-link'),
};

let catalog = null;
let activeTrack = null;
let timeline = null;
let sectionEntries = [];
let rafId = null;
const uiCache = {
  timeCurrent: '',
  timeTotal: '',
  scrubberVal: -1,
  sectionBadge: '',
  activeSectionIdx: -1,
};

function findMeasureAtBeat(mt, beat) {
  let lo = 0;
  let hi = mt.length - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (mt[mid].startBeat <= beat) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return mt[ans];
}

function getSecPerBeat() {
  const bpm = activeTrack?.defaultBpm || timeline?.defaultBpm || 135;
  return 60 / bpm;
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function getDurationSeconds() {
  if (Number.isFinite(audio.duration) && audio.duration > 0) {
    return audio.duration;
  }
  if (timeline?.totalBeats) {
    return timeline.totalBeats * getSecPerBeat();
  }
  return activeTrack?.durationSec || 260;
}

function updatePlayerUI() {
  const cur = audio.currentTime || 0;
  const total = getDurationSeconds();

  const curText = formatTime(cur);
  if (uiCache.timeCurrent !== curText) {
    uiCache.timeCurrent = curText;
    els.timeCurrent.textContent = curText;
  }

  const totalText = formatTime(total);
  if (uiCache.timeTotal !== totalText) {
    uiCache.timeTotal = totalText;
    els.timeTotal.textContent = totalText;
  }

  const scrubVal = total > 0 ? Math.round((cur / total) * 1000) : 0;
  if (uiCache.scrubberVal !== scrubVal) {
    uiCache.scrubberVal = scrubVal;
    els.scrubber.value = scrubVal;
  }

  if (timeline?.measureTimeline?.length) {
    const beat = cur / getSecPerBeat();
    const currentMeasure = findMeasureAtBeat(timeline.measureTimeline, beat);

    let activeIdx = -1;
    for (let i = 0; i < sectionEntries.length; i++) {
      if (sectionEntries[i].startBeat <= beat) activeIdx = i;
      else break;
    }

    const label = activeIdx >= 0 ? sectionEntries[activeIdx].label : 'Intro';
    const badgeText = `${label} · m. ${currentMeasure.measureNumber}`;
    if (uiCache.sectionBadge !== badgeText) {
      uiCache.sectionBadge = badgeText;
      els.sectionBadge.textContent = badgeText;
    }

    const highlightedIdx = !audio.paused ? activeIdx : -1;
    if (uiCache.activeSectionIdx !== highlightedIdx) {
      if (uiCache.activeSectionIdx >= 0 && sectionEntries[uiCache.activeSectionIdx]) {
        sectionEntries[uiCache.activeSectionIdx].cardEl.classList.remove('active');
      }
      if (highlightedIdx >= 0 && sectionEntries[highlightedIdx]) {
        sectionEntries[highlightedIdx].cardEl.classList.add('active');
      }
      uiCache.activeSectionIdx = highlightedIdx;
    }
  }
}

function tick() {
  updatePlayerUI();
  if (!audio.paused) {
    rafId = requestAnimationFrame(tick);
  }
}

function syncPlayState() {
  const playing = !audio.paused;
  els.playBtn.textContent = playing ? '⏸' : '▶';
  els.playBtn.setAttribute('aria-label', playing ? 'Pause preview' : 'Play full mix preview');
  els.coverFrame.classList.toggle('is-playing', playing);
  if (playing) {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(tick);
  } else {
    if (rafId) cancelAnimationFrame(rafId);
    updatePlayerUI();
  }
}

async function togglePlay() {
  if (audio.paused) {
    try {
      await audio.play();
    } catch (err) {
      console.error('Preview playback failed:', err);
    }
  } else {
    audio.pause();
  }
}

async function previewFromBeat(startBeat) {
  audio.currentTime = Math.max(0, startBeat * getSecPerBeat());
  updatePlayerUI();
  try {
    await audio.play();
  } catch (err) {
    console.error('Section preview failed:', err);
  }
}

function buildSectionCards(track) {
  if (!timeline?.measureTimeline) return;
  els.sectionsGrid.innerHTML = '';
  sectionEntries = [];
  uiCache.activeSectionIdx = -1;
  uiCache.sectionBadge = '';

  const secPerBeat = getSecPerBeat();
  const seen = new Set();
  for (const mt of timeline.measureTimeline) {
    if (!mt.rehearsal) continue;
    const key = `${mt.rehearsal}-${mt.startBeat}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const startSec = mt.startBeat * secPerBeat;
    const card = document.createElement('article');
    card.className = 'section-card';
    card.innerHTML = `
      <div class="section-card-top">
        <span class="section-name">${mt.rehearsal}</span>
        <span class="section-time">${formatTime(startSec)}</span>
      </div>
      <div class="section-meta">Measure ${mt.measureNumber} · Beat ${mt.startBeat + 1}</div>
      <div class="section-card-actions">
        <a class="card-studio-link" href="/studio?track=${encodeURIComponent(track.slug)}&beat=${mt.startBeat}">Open in Studio →</a>
        <button class="card-preview-btn" type="button">▶ Listen</button>
      </div>
    `;

    card.querySelector('.card-preview-btn').addEventListener('click', () => previewFromBeat(mt.startBeat));
    els.sectionsGrid.appendChild(card);
    sectionEntries.push({
      label: mt.rehearsal,
      startBeat: mt.startBeat,
      measureNumber: mt.measureNumber,
      cardEl: card,
    });
  }
}

function buildStemCards(track) {
  const audioExt = track.files.audioExt || 'mp3';
  const audioLabel = audioExt.toUpperCase();
  els.stemsHeading.textContent =
    track.partCount === 1
      ? '1 Synchronized Instrument Stem'
      : `${track.partCount} Synchronized Instrument Stems`;
  els.stemsGrid.innerHTML = '';
  for (const part of track.parts) {
    const card = document.createElement('article');
    card.className = 'stem-card';
    const isGuitar = part.key.toLowerCase().includes('guitar');
    const studioHref = isGuitar
      ? `/studio?track=${encodeURIComponent(track.slug)}&mode=tab&isolate=${encodeURIComponent(part.key)}`
      : `/studio?track=${encodeURIComponent(track.slug)}&isolate=${encodeURIComponent(part.key)}`;
    const linkLabel = isGuitar ? 'Open in Guitar Tab →' : 'Isolate in Studio →';
    card.innerHTML = `
      <div class="stem-top">
        <span class="stem-badge">${part.id}</span>
        <h3>${part.label}</h3>
      </div>
      <p>${part.desc || part.role || ''}</p>
      <div class="stem-actions">
        <a class="link-pill" href="${studioHref}">${linkLabel}</a>
        <a class="link-subtle" href="${track.files.stemsDir}/${part.key}.${audioExt}" download>${audioLabel} Stem</a>
      </div>
    `;
    els.stemsGrid.appendChild(card);
  }
}

function buildDownloadCards(track) {
  const audioUrl = track.files.audio || track.files.wav;
  const audioExt = (track.files.audioExt || 'm4a').toUpperCase();
  const audioDesc =
    audioExt === 'M4A'
      ? `Pre-rendered 64 kbps AAC mix of all ${track.partCount} synthesized stems.`
      : audioExt === 'MP3'
        ? `Pre-rendered 64 kbps MP3 mix of all ${track.partCount} synthesized stems.`
        : `Pre-rendered 16-bit PCM mix of all ${track.partCount} synthesized stems.`;
  const repeatNote =
    track.playbackMeasures !== track.totalMeasures
      ? `All repeats and voltas expanded (${track.playbackMeasures} bars).`
      : `Full linear arrangement (${track.totalMeasures} bars at ${track.defaultBpm} BPM).`;

  els.downloadsGrid.innerHTML = `
    <a class="dl-card" href="${track.files.musicxml}" download>
      <span class="dl-ext">MusicXML</span>
      <strong>Full ${track.partCount}-Part Score</strong>
      <span>Import into MuseScore, Finale, Dorico, or Sibelius.</span>
    </a>
    <a class="dl-card" href="${track.files.tabXml}" download>
      <span class="dl-ext">Tab XML</span>
      <strong>Guitar TAB Score</strong>
      <span>${track.tabTuningLabel} tablature for pitched parts + drums.</span>
    </a>
    <a class="dl-card" href="${track.files.tabTxt}" download>
      <span class="dl-ext">TXT</span>
      <strong>ASCII Guitar Tab</strong>
      <span>Plain-text printable tablature for quick reference.</span>
    </a>
    <a class="dl-card" href="${track.files.midi}" download>
      <span class="dl-ext">MIDI</span>
      <strong>Type 1 Multi-Track MIDI</strong>
      <span>${repeatNote}</span>
    </a>
    <a class="dl-card" href="${audioUrl}" download>
      <span class="dl-ext">${audioExt}</span>
      <strong>Full Mix Audio</strong>
      <span>${audioDesc}</span>
    </a>
  `;
}

function buildTrackSwitcher() {
  els.trackCards.innerHTML = '';
  for (const track of catalog.tracks) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'track-card-btn' + (track.slug === activeTrack?.slug ? ' active' : '');
    btn.dataset.slug = track.slug;
    btn.innerHTML = `
      <img class="track-card-thumb" src="${track.cover}" alt="${track.title} cover" />
      <span class="track-card-meta">
        <strong>${track.title} <span class="track-card-cn">${track.titleCn || ''}</span></strong>
        <span>${track.artist} · ${track.defaultBpm} BPM · ${track.partCount} ${track.partCount === 1 ? 'Stem' : 'Stems'}</span>
      </span>
    `;
    btn.addEventListener('click', () => selectTrack(track.slug, true));
    els.trackCards.appendChild(btn);
  }
}

async function selectTrack(slug, updateUrl = false) {
  const track = catalog.tracks.find((t) => t.slug === slug) || catalog.tracks[0];
  activeTrack = track;

  if (updateUrl) {
    const url = new URL(window.location.href);
    url.searchParams.set('track', track.slug);
    window.history.replaceState({}, '', url);
  }

  audio.pause();
  audio.src = track.files.audio || track.files.wav;
  audio.currentTime = 0;
  syncPlayState();

  document.title = `${track.title}${track.titleCn ? ` (${track.titleCn})` : ''} — Score Forge`;
  if (els.favicon) els.favicon.href = track.cover;
  els.navBrandThumb.src = track.cover;
  els.navBrandCn.textContent = track.titleCn || track.title;
  els.navStemsLink.textContent = `${track.partCount} Stems`;
  const studioHref = `/studio?track=${encodeURIComponent(track.slug)}`;
  els.navStudioCta.href = studioHref;
  els.heroStudioBtn.href = studioHref;
  els.heroTabBtn.href = `${studioHref}&mode=tab`;
  els.footerStudioLink.href = studioHref;

  els.heroCn.textContent = track.titleCn || track.artist;
  els.heroTitle.textContent = track.title;
  els.heroCredit.textContent = track.creditLine;
  els.heroLead.textContent = track.description;
  els.heroKey.textContent = track.keyLabel;
  els.heroBpm.textContent = `${track.defaultBpm} BPM · ${track.timeSig}`;
  const repeatText =
    track.playbackMeasures !== track.totalMeasures
      ? ` (${track.playbackMeasures} w/ repeats)`
      : '';
  els.heroMeasures.textContent = `${track.totalMeasures} Measures${repeatText}`;
  els.heroStemsPill.textContent = `${track.partCount} Synced Stems`;

  els.heroCoverImg.src = track.cover;
  els.heroCoverImg.alt = track.coverAlt || track.title;
  els.heroCaptionTitle.textContent = track.titleCn ? `${track.titleCn} · ${track.title}` : track.title;
  els.heroCaptionSub.textContent = `${track.artist} · ${track.subtitle}`;

  els.footerCredit.innerHTML = `<strong>${track.title}</strong>${track.titleCn ? ` (${track.titleCn})` : ''} · ${track.creditLine}`;

  for (const btn of els.trackCards.querySelectorAll('.track-card-btn')) {
    btn.classList.toggle('active', btn.dataset.slug === track.slug);
  }

  buildStemCards(track);
  buildDownloadCards(track);

  els.sectionsGrid.innerHTML = '<div class="loading-placeholder">Loading song sections...</div>';
  try {
    const res = await fetch(track.files.timeline);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    timeline = await res.json();
    buildSectionCards(track);
    updatePlayerUI();
  } catch (err) {
    els.sectionsGrid.innerHTML = `<div class="loading-placeholder">Could not load song sections (${err.message}).</div>`;
    console.error(err);
  }
}

els.playBtn.addEventListener('click', togglePlay);
els.scrubber.addEventListener('input', (e) => {
  const total = getDurationSeconds();
  audio.currentTime = (Number(e.target.value) / 1000) * total;
  updatePlayerUI();
});

audio.addEventListener('play', syncPlayState);
audio.addEventListener('pause', syncPlayState);
audio.addEventListener('ended', syncPlayState);
audio.addEventListener('loadedmetadata', updatePlayerUI);

async function init() {
  try {
    const res = await fetch('/output/catalog.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    catalog = await res.json();
    const params = new URLSearchParams(window.location.search);
    const initialSlug = params.get('track') || catalog.tracks[0].slug;
    activeTrack = catalog.tracks.find((t) => t.slug === initialSlug) || catalog.tracks[0];
    buildTrackSwitcher();
    await selectTrack(activeTrack.slug, false);
  } catch (err) {
    els.sectionsGrid.innerHTML = `<div class="loading-placeholder">Could not load track catalog (${err.message}).</div>`;
    console.error(err);
  }
}

init();
