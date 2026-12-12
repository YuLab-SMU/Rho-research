#!/usr/bin/env node
// Build the pinned isolated benchmark container image with @rho-workspace/rho
// (from npm registry or an explicit local `pack:local` tarball via --tarball),
// @anthropic-ai/claude-code, offline computational biology packages, and PreToolUse guards.

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const containerDir = path.resolve(here, '..', 'container');
const repoRoot = path.resolve(here, '..', '..', '..', '..');

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
};

const tarballOption = option('tarball', null);
const rhoVersion = option('rho-version', '0.5.14');
const claudeVersion = option('claude-version', '2.1.341');
const imageTag = option('tag', `rho-bench:${rhoVersion}`);
const noCache = args.includes('--no-cache');

// Stage canonical trial-ledger.mjs into container build context so in-container drivers
// compute identical U/R/O, cache-spike, and process ledgers.
const ledgerSrc = path.join(repoRoot, 'harness', 'trial-ledger.mjs');
const ledgerDst = path.join(containerDir, 'trial-ledger.mjs');
fs.copyFileSync(ledgerSrc, ledgerDst);

// Stage optional local pack:local tarball into container/.local-pkg/ (cleaned up in finally).
const localPkgDir = path.join(containerDir, '.local-pkg');
fs.rmSync(localPkgDir, { recursive: true, force: true });
fs.mkdirSync(localPkgDir, { recursive: true });
fs.writeFileSync(path.join(localPkgDir, '.keep'), '');

let localTarballMeta = null;
if (tarballOption) {
  const resolvedTarball = path.resolve(process.cwd(), tarballOption);
  if (!fs.existsSync(resolvedTarball)) {
    console.error(`Local tarball not found: ${resolvedTarball}`);
    process.exit(2);
  }
  const baseName = path.basename(resolvedTarball);
  const bytes = fs.readFileSync(resolvedTarball);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  fs.copyFileSync(resolvedTarball, path.join(localPkgDir, baseName));
  localTarballMeta = { filename: baseName, bytes: bytes.length, sha256 };
}

// Keep RHO_VERSION build-arg at 0.5.14 when overlaying a local tarball so Docker reuses
// 100% of the cached OS/Python/R/Bioconductor/KEGG layers for single-variable comparison.
const baseRhoBuildArg = localTarballMeta ? option('base-rho-version', '0.5.14') : rhoVersion;

const buildArgs = [
  'build',
  '--build-arg', `RHO_VERSION=${baseRhoBuildArg}`,
  '--build-arg', `CLAUDE_CODE_VERSION=${claudeVersion}`,
  '-t', imageTag,
  ...(noCache ? ['--no-cache'] : []),
  containerDir
];

console.error(
  `Building ${imageTag} (rho=${localTarballMeta ? `local:${localTarballMeta.filename}` : rhoVersion}, claude-code=${claudeVersion})...`
);

let built;
try {
  built = spawnSync('docker', buildArgs, { stdio: 'inherit' });
} finally {
  fs.rmSync(localPkgDir, { recursive: true, force: true });
}

if (built.status !== 0) {
  process.exit(built.status ?? 1);
}

const inspect = spawnSync(
  'docker',
  ['image', 'inspect', imageTag, '--format', '{{.Id}} {{.Architecture}} {{.Created}}'],
  { encoding: 'utf8' }
);
if (inspect.status !== 0) {
  process.stderr.write(inspect.stderr || 'Failed to inspect built image\n');
  process.exit(1);
}

const [id, architecture, created] = inspect.stdout.trim().split(/\s+/);
process.stdout.write(JSON.stringify({
  image: imageTag,
  id,
  architecture,
  created,
  rhoVersion,
  claudeCodeVersion: claudeVersion,
  ...(localTarballMeta ? { localTarball: localTarballMeta } : {}),
}, null, 2) + '\n');
