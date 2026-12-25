import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');

function allow() {
  process.stdout.write(JSON.stringify({ decision: 'allow' }));
}

function deny(reason) {
  process.stdout.write(JSON.stringify({ decision: 'deny', reason }));
}

let raw = '';
try {
  raw = fs.readFileSync(0, 'utf8');
} catch {
  allow();
  process.exit(0);
}

let payload;
try {
  payload = JSON.parse(raw);
} catch {
  allow();
  process.exit(0);
}

const targetPath = payload?.toolCall?.args?.Path || payload?.toolCall?.args?.path;
if (!targetPath || typeof targetPath !== 'string') {
  allow();
  process.exit(0);
}

const baseDir = payload?.cwd || REPO_ROOT;
const resolvedTarget = path.resolve(baseDir, targetPath);
const rel = path.relative(REPO_ROOT, resolvedTarget).replace(/\\/g, '/');
const relLower = rel.toLowerCase();

if (
  relLower === 'output' ||
  relLower.startsWith('output/') ||
  relLower === 'dist' ||
  relLower.startsWith('dist/')
) {
  deny(
    `Blocked edit to generated path "${rel}". Never hand-edit files in output/ or dist/ — edit data/<slug>/ or scripts/ and rebuild with: node scripts/build-score.mjs; node scripts/render-wav.mjs; node scripts/build-dist.mjs`
  );
  process.exit(0);
}

allow();
