/**
 * Render extension icons from the single SVG brand mark.
 * Requires ImageMagick 7 ("magick" on PATH).
 */
import { execFileSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'scripts', 'assets', 'logo-icon.svg');
const outDir = path.join(root, 'src', 'icons');
const sizes = [16, 32, 48, 64, 128];

await mkdir(outDir, { recursive: true });

for (const size of sizes) {
  const target = path.join(outDir, 'icon' + size + '.png');
  execFileSync('magick', [
    '-background',
    'none',
    source,
    '-resize',
    size + 'x' + size,
    target,
  ], { stdio: 'inherit' });
  console.log('wrote', path.relative(root, target));
}
