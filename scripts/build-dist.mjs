import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const extraArgs = process.argv.slice(2);

function runScript(scriptName, args = []) {
  console.log(`\n==> Running scripts/${scriptName}...`);
  execFileSync(process.execPath, [path.join(__dirname, scriptName), ...args], {
    cwd: ROOT,
    stdio: 'inherit',
  });
}

function copyFileIfChanged(srcPath, destPath, stats) {
  const srcStat = fs.statSync(srcPath);
  if (fs.existsSync(destPath)) {
    const destStat = fs.statSync(destPath);
    if (destStat.size === srcStat.size && Math.abs(destStat.mtimeMs - srcStat.mtimeMs) < 5) {
      stats.skipped++;
      return false;
    }
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.copyFileSync(srcPath, destPath);
  fs.utimesSync(destPath, srcStat.atime, srcStat.mtime);
  stats.copied++;
  return true;
}

function writeFileIfChanged(destPath, content, stats) {
  const nextBuf = Buffer.from(content, 'utf8');
  if (fs.existsSync(destPath)) {
    const prevBuf = fs.readFileSync(destPath);
    if (prevBuf.length === nextBuf.length && prevBuf.equals(nextBuf)) {
      stats.skipped++;
      return false;
    }
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, nextBuf);
  stats.copied++;
  return true;
}

function syncDir(src, dest, { exclude = new Set(), keepExtra = new Set(), stats }) {
  fs.mkdirSync(dest, { recursive: true });
  const srcEntries = fs.readdirSync(src, { withFileTypes: true });
  const expectedNames = new Set(keepExtra);

  for (const entry of srcEntries) {
    if (exclude.has(entry.name)) continue;
    expectedNames.add(entry.name);
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      syncDir(srcPath, destPath, { exclude, stats });
    } else if (entry.isFile()) {
      copyFileIfChanged(srcPath, destPath, stats);
    }
  }

  for (const existing of fs.readdirSync(dest, { withFileTypes: true })) {
    if (!expectedNames.has(existing.name)) {
      fs.rmSync(path.join(dest, existing.name), { recursive: true, force: true });
      stats.removed++;
    }
  }
}

const t0 = performance.now();
runScript('build-score.mjs');
runScript('render-wav.mjs', extraArgs);

console.log('\n==> Syncing dist/ for Cloudflare Pages...');
fs.mkdirSync(DIST, { recursive: true });

const stats = { copied: 0, skipped: 0, removed: 0 };

// Sync static web app files to dist/ (landing.html -> index.html, index.html -> studio.html)
syncDir(path.join(ROOT, 'web'), DIST, {
  exclude: new Set(['index.html', 'landing.html']),
  keepExtra: new Set(['index.html', 'studio.html', 'output', '_headers']),
  stats,
});
copyFileIfChanged(path.join(ROOT, 'web', 'landing.html'), path.join(DIST, 'index.html'), stats);
copyFileIfChanged(path.join(ROOT, 'web', 'index.html'), path.join(DIST, 'studio.html'), stats);

// Sync generated score & audio assets to dist/output/ (skip internal .wav-cache.json)
syncDir(path.join(ROOT, 'output'), path.join(DIST, 'output'), {
  exclude: new Set(['.wav-cache.json']),
  stats,
});

// Cloudflare Pages _headers for explicit MusicXML/MIDI/M4A/MP3/WAV MIME types
const headers = `/output/*/*.musicxml
  Content-Type: application/vnd.recordare.musicxml+xml; charset=utf-8

/output/*/*.mid
  Content-Type: audio/midi

/output/*/*.m4a
  Content-Type: audio/mp4
  Cache-Control: public, max-age=86400

/output/*/stems/*.m4a
  Content-Type: audio/mp4
  Cache-Control: public, max-age=86400

/output/*/*.mp3
  Content-Type: audio/mpeg
  Cache-Control: public, max-age=86400

/output/*/stems/*.mp3
  Content-Type: audio/mpeg
  Cache-Control: public, max-age=86400

/output/*/*.wav
  Content-Type: audio/wav
  Cache-Control: public, max-age=86400

/output/*/stems/*.wav
  Content-Type: audio/wav
  Cache-Control: public, max-age=86400
`;
writeFileIfChanged(path.join(DIST, '_headers'), headers, stats);

// Report total size
let totalBytes = 0;
let fileCount = 0;
function tally(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) tally(p);
    else if (entry.isFile()) {
      fileCount++;
      totalBytes += fs.statSync(p).size;
    }
  }
}
tally(DIST);

const elapsed = ((performance.now() - t0) / 1000).toFixed(2);
console.log(
  `Synced dist/ (${fileCount} files, ${(totalBytes / (1024 * 1024)).toFixed(2)} MiB total; ${stats.copied} copied, ${stats.skipped} unchanged, ${stats.removed} removed) in ${elapsed}s.`
);
