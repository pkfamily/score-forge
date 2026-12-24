import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

function runScript(scriptName) {
  console.log(`\n==> Running scripts/${scriptName}...`);
  execFileSync(process.execPath, [path.join(__dirname, scriptName)], {
    cwd: ROOT,
    stdio: 'inherit',
  });
}

function copyDir(src, dest, { exclude = new Set() } = {}) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (exclude.has(entry.name)) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

runScript('build-score.mjs');
runScript('render-wav.mjs');

console.log('\n==> Assembling dist/ for Cloudflare Pages...');
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

// Copy static web app files to dist/
copyDir(path.join(ROOT, 'web'), DIST);

// Copy generated score & stem assets to dist/output/ (skip unused full-mix WAV)
copyDir(path.join(ROOT, 'output'), path.join(DIST, 'output'), {
  exclude: new Set(['river-of-darkness.wav']),
});

// Cloudflare Pages _headers for explicit MusicXML/MIDI MIME types
const headers = `/output/*.musicxml
  Content-Type: application/vnd.recordare.musicxml+xml; charset=utf-8

/output/*.mid
  Content-Type: audio/midi

/output/stems/*.wav
  Content-Type: audio/wav
  Cache-Control: public, max-age=86400
`;
fs.writeFileSync(path.join(DIST, '_headers'), headers, 'utf8');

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

console.log(
  `Built dist/ (${fileCount} files, ${(totalBytes / (1024 * 1024)).toFixed(2)} MiB total).`
);
