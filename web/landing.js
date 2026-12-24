const BASE_BPM = 135;
const BASE_SEC_PER_BEAT = 60 / BASE_BPM;

const audio = new Audio('/output/river-of-darkness.wav');
audio.preload = 'metadata';

const els = {
  playBtn: document.getElementById('qp-play'),
  scrubber: document.getElementById('qp-scrubber'),
  timeCurrent: document.getElementById('qp-current'),
  timeTotal: document.getElementById('qp-total'),
  sectionBadge: document.getElementById('qp-section'),
  coverFrame: document.getElementById('cover-frame'),
  heroMeasures: document.getElementById('hero-measures'),
  sectionsGrid: document.getElementById('landing-sections'),
};

let timeline = null;
let sectionEntries = [];
let rafId = null;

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
    return timeline.totalBeats * BASE_SEC_PER_BEAT;
  }
  return 320;
}

function updatePlayerUI() {
  const cur = audio.currentTime || 0;
  const total = getDurationSeconds();
  els.timeCurrent.textContent = formatTime(cur);
  els.timeTotal.textContent = formatTime(total);
  els.scrubber.value = total > 0 ? Math.round((cur / total) * 1000) : 0;

  if (timeline?.measureTimeline?.length) {
    const beat = cur / BASE_SEC_PER_BEAT;
    let currentMeasure = timeline.measureTimeline[0];
    let activeSection = sectionEntries[0] || null;

    for (const mt of timeline.measureTimeline) {
      if (mt.startBeat <= beat) {
        currentMeasure = mt;
      } else {
        break;
      }
    }

    for (const entry of sectionEntries) {
      if (entry.startBeat <= beat) {
        activeSection = entry;
      } else {
        break;
      }
    }

    const label = activeSection ? activeSection.label : 'Score';
    els.sectionBadge.textContent = `${label} · m. ${currentMeasure.measureNumber}`;

    for (const entry of sectionEntries) {
      entry.cardEl.classList.toggle('active', entry === activeSection && !audio.paused);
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
  audio.currentTime = Math.max(0, startBeat * BASE_SEC_PER_BEAT);
  updatePlayerUI();
  try {
    await audio.play();
  } catch (err) {
    console.error('Section preview failed:', err);
  }
}

function buildSectionCards() {
  if (!timeline?.measureTimeline) return;
  els.sectionsGrid.innerHTML = '';
  sectionEntries = [];

  const seen = new Set();
  for (const mt of timeline.measureTimeline) {
    if (!mt.rehearsal) continue;
    const key = `${mt.rehearsal}-${mt.startBeat}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const startSec = mt.startBeat * BASE_SEC_PER_BEAT;
    const card = document.createElement('article');
    card.className = 'section-card';
    card.innerHTML = `
      <div class="section-card-top">
        <span class="section-name">${mt.rehearsal}</span>
        <span class="section-time">${formatTime(startSec)}</span>
      </div>
      <div class="section-meta">Measure ${mt.measureNumber} · Beat ${mt.startBeat + 1}</div>
      <div class="section-card-actions">
        <a class="card-studio-link" href="/studio?beat=${mt.startBeat}">Open in Studio →</a>
        <button class="card-preview-btn" type="button">▶ Listen</button>
      </div>
    `;

    const previewBtn = card.querySelector('.card-preview-btn');
    previewBtn.addEventListener('click', () => previewFromBeat(mt.startBeat));

    els.sectionsGrid.appendChild(card);
    sectionEntries.push({
      label: mt.rehearsal,
      startBeat: mt.startBeat,
      measureNumber: mt.measureNumber,
      cardEl: card,
    });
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
    const res = await fetch('/output/timeline.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    timeline = await res.json();
    if (els.heroMeasures) {
      els.heroMeasures.textContent = `${timeline.totalMeasures} Measures (${timeline.measureTimeline.length} w/ repeats)`;
    }
    buildSectionCards();
    updatePlayerUI();
  } catch (err) {
    els.sectionsGrid.innerHTML = `<div class="loading-placeholder">Could not load song sections (${err.message}).</div>`;
    console.error(err);
  }
}

init();
