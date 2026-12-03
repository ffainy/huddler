/**
 * build.js — assemble dist/<browser> and package a zip.
 *
 * Zero bundling: the extension ships native ES modules, so "build" is
 * copy + merge manifest + zip. Keep it that way (ADR-001, revised).
 *
 * Usage: node scripts/build.js [--browser=chrome|firefox|all] [--version=x.y.z]
 */
import { cp, mkdir, readFile, rm, writeFile, access, rename } from 'node:fs/promises';
import { createWriteStream, watch } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZipArchive } from 'archiver';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distRoot = path.join(root, 'dist');

const COPY = ['background', 'core', 'strategies', 'util', 'ui', 'css', '_locales', 'icons'];

function arg(name, fallback) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
}

async function exists(p) {
  try { await access(p); return true; } catch { return false; }
}

function merge(base, override) {
  const out = { ...base };
  for (const [key, value] of Object.entries(override)) {
    // background is mutually exclusive between browsers: replace, never merge.
    if (key === 'background' || !value || typeof value !== 'object' || Array.isArray(value)) {
      out[key] = value;
      continue;
    }
    out[key] = merge(base[key] && typeof base[key] === 'object' ? base[key] : {}, value);
  }
  return out;
}

async function build(browser, version) {
  const outDir = path.join(distRoot, browser);
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  for (const dir of COPY) {
    const from = path.join(root, 'src', dir);
    if (await exists(from)) await cp(from, path.join(outDir, dir), { recursive: true });
  }

  const base = JSON.parse(await readFile(path.join(root, 'src', 'manifest.json'), 'utf8'));
  const override = JSON.parse(await readFile(path.join(root, 'src', `manifest.${browser}.json`), 'utf8'));
  const out = merge(merge(base, override), { version });
  // Chrome rejects unknown browser_specific_settings; Firefox ignores minimum_chrome_version.
  if (browser === 'chrome') delete out.browser_specific_settings;
  if (browser === 'firefox') delete out.minimum_chrome_version;
  await writeFile(path.join(outDir, 'manifest.json'), JSON.stringify(out, null, 2) + '\n');

  const zipPath = path.join(distRoot, `huddler-${version}-${browser}.zip`);
  const tempPath = `${zipPath}.tmp`;
  // Windows can hold a lock on an existing zip (indexer/AV); write to a temp
  // file and rename over it, retrying briefly instead of crashing mid-build.
  await new Promise((resolve, reject) => {
    const output = createWriteStream(tempPath);
    const archive = new ZipArchive({ zlib: { level: 9 } });
    output.on('close', resolve);
    output.on('error', reject);
    archive.on('error', reject);
    archive.pipe(output);
    archive.directory(outDir, false);
    archive.finalize();
  });
  for (let attempt = 0; ; attempt += 1) {
    try {
      await rm(zipPath, { force: true });
      await rename(tempPath, zipPath);
      break;
    } catch (error) {
      if (attempt >= 4) throw error;
      await new Promise((done) => setTimeout(done, 200 * (attempt + 1)));
    }
  }

  console.log(`built ${browser} -> dist/${browser} (${version}), zip: ${path.basename(zipPath)}`);
}

const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const version = arg('version', process.env.VERSION || pkg.version);
const target = arg('browser', 'all');
const browsers = target === 'all' ? ['chrome', 'firefox'] : [target];

async function buildAll() {
  for (const b of browsers) await build(b, version);
}

await buildAll();

if (process.argv.includes('--watch')) {
  const srcRoot = path.join(root, 'src');
  let pending = null;
  watch(srcRoot, { recursive: true }, (_event, file) => {
    if (pending) clearTimeout(pending);
    pending = setTimeout(() => {
      pending = null;
      buildAll().then(
        () => console.log('rebuilt after ' + (file || 'change')),
        (error) => console.warn('rebuild failed:', error.message),
      );
    }, 150);
  });
  console.log('watching src/ for changes (Ctrl+C to stop)');
}
