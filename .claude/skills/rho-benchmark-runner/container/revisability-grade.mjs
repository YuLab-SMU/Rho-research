#!/usr/bin/env node
// Isolated `--network=none` verifier entrypoint for Phase 4 Revisability Benchmark (`rho-internal-revisability-v2`).
// Imports `/grader/revisability-fixtures.mjs` (mounted read-only ONLY in the verifier container, never in the subject container).

import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const GOLD_META_PATH = '/gold/grade-spec.json';
const TARGET_PROJECT = '/target';
const OUT_DIR = '/out';

const fixturesMod = await import(pathToFileURL('/grader/revisability-fixtures.mjs').href);
const gradeSpec = JSON.parse(await fs.readFile(GOLD_META_PATH, 'utf8'));
const rawEpisode = JSON.parse(await fs.readFile(path.join(OUT_DIR, 'raw-episode.json'), 'utf8'));

const domainGrade = await fixturesMod.gradeRevisabilityRun(
  TARGET_PROJECT,
  gradeSpec.clusterId,
  gradeSpec.scenarioId,
  gradeSpec.baselineHashes
);

const episodeResult = {
  ...rawEpisode,
  verifierIsolation: 'docker-network-none',
  domainGrade,
};

await fs.writeFile(path.join(OUT_DIR, 'episode-result.json'), JSON.stringify(episodeResult, null, 2) + '\n', 'utf8');
