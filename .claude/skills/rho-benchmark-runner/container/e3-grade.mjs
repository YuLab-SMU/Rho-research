#!/usr/bin/env node
// Independent `--network=none` deterministic domain & resilience verifier for E3 Fault Recovery Matrix.
import fs from 'node:fs/promises';
import path from 'node:path';
import { gradeE3Run } from '/opt/rho-bench/e3-fault-fixtures.mjs';

const rawEpisode = JSON.parse(await fs.readFile('/input/raw-episode.json', 'utf8'));
const graded = await gradeE3Run('/project', rawEpisode.taskId, rawEpisode.faultClass, {
  baselineHashes: rawEpisode.preHandoffHashes ?? {},
  mustPreservePaths: rawEpisode.mustPreservePaths ?? [],
  externalExecCount: rawEpisode.metrics?.externalExecCount ?? 0,
  transcriptExecViolation: Boolean(rawEpisode.metrics?.transcriptExecViolation),
  extraOperationsCreated: rawEpisode.metrics?.extraOperationsCreated ?? 0,
});

const out = {
  gradedAt: new Date().toISOString(),
  verifierContainerNetwork: 'none',
  taskId: rawEpisode.taskId,
  faultClass: rawEpisode.faultClass,
  arm: rawEpisode.arm,
  runId: rawEpisode.runId,
  ...graded,
};

await fs.writeFile(path.join('/out', 'e3-grade.json'), JSON.stringify(out, null, 2) + '\n', 'utf8');
process.stdout.write(JSON.stringify(out) + '\n');
