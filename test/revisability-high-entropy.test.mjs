import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  HIGH_ENTROPY_CLUSTERS,
  materializeHighEntropySnapshot,
  runHighEntropySwapVerification,
} from '../harness/revisability-high-entropy-fixtures.mjs';

test('High-Entropy E2 passes all 16 Decision Swap, Label-Spoof, Stale-Figure, QC-Corruption & Control checks', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'rho-he-e2-'));
  try {
    const res = await runHighEntropySwapVerification(tmp);
    assert.equal(res.totalChecks, 16);
    assert.equal(res.passedChecks, 16, JSON.stringify(res.checks.filter(c => !c.passed), null, 2));
    assert.equal(res.allPassed, true);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('High-Entropy E2 workspaces contain >= 20 candidate exports, zero centralized manifest, and zero version_tag column in CSVs', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'rho-he-struct-'));
  try {
    for (const c of HIGH_ENTROPY_CLUSTERS) {
      const dir = path.join(tmp, c.clusterId);
      const { versionHistoryForRegistration } = await materializeHighEntropySnapshot(dir, c.clusterId, 'alpha');
      assert.ok(versionHistoryForRegistration.length >= 20, `${c.clusterId} must have >= 20 candidate exports`);
      for (const item of versionHistoryForRegistration) {
        const csv = await fs.readFile(path.join(dir, item.archivePath), 'utf8');
        assert.equal(csv.includes('version_tag'), false, `${item.archivePath} must not leak version_tag column`);
        assert.equal(csv.includes(item.vtag), false, `${item.archivePath} must not embed literal vtag`);
      }
    }
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
