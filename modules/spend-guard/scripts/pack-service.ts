// Packs the module into the certification service, which deploys from its own directory
// (a `file:../../modules/...` dependency is outside that root and breaks the deploy).
//
//   npm run pack:service    rebuild dist/ and write services/certification/packages/<name>-<version>.tgz,
//                           and refresh the certification service's lockfile
//   npm run check:package   compare the rebuilt bytes and service lockfile integrity (exit 1 if stale)
//
// npm pack is reproducible (fixed mtimes, sorted entries), so the same sources give the same bytes, and the
// service's package-lock.json pins the tarball by sha512: a stale lock fails `npm ci`.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const service = resolve(root, '../../services/certification');
const target = join(service, 'packages');
const check = process.argv.includes('--check');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

// npm pack preserves the permissions of files emitted by tsc.
process.umask(0o022);
execFileSync(npm, ['run', 'build'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
const out = mkdtempSync(join(tmpdir(), 'spend-guard-pack-'));
try {
  const packed = JSON.parse(execFileSync(npm, ['pack', '--json', '--pack-destination', out], { cwd: root, encoding: 'utf8' })) as Array<{
    filename: string;
    integrity: string;
    files: Array<{ path: string }>;
  }>;
  const { filename, integrity, files } = packed[0]!;
  const fresh = join(out, filename);
  const committed = join(target, filename);
  const rel = relative(process.cwd(), committed);
  const dependency = `file:packages/${filename}`;
  if (check) {
    if (!existsSync(committed)) {
      throw new Error(`missing ${rel}: run npm run pack:service`);
    }
    if (!readFileSync(fresh).equals(readFileSync(committed))) {
      throw new Error(`${rel} is stale (fresh build ${integrity}): run npm run pack:service`);
    }
  } else {
    mkdirSync(target, { recursive: true });
    copyFileSync(fresh, committed);
    execFileSync(npm, ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund', `./packages/${filename}`], {
      cwd: service,
      stdio: 'inherit',
    });
    console.log(`wrote ${rel} (${files.length} files, ${integrity})`);
  }
  const lock = JSON.parse(readFileSync(join(service, 'package-lock.json'), 'utf8')) as {
    packages: Record<string, { resolved?: string; integrity?: string }>;
  };
  const entry = lock.packages['node_modules/@licensr/spend-guard'];
  if (entry?.resolved !== dependency || entry.integrity !== integrity) {
    throw new Error(`service package-lock.json does not pin ${dependency} at ${integrity}: run npm run pack:service`);
  }
  if (check) console.log(`${rel} matches the sources and service lockfile (${integrity})`);
} finally {
  rmSync(out, { recursive: true, force: true });
}
