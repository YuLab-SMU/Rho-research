import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { runSwapAndSpoofVerification } from '../harness/revisability-fixtures.mjs';

test('rho-internal-revisability-v2 passes all 16 pre-flight Decision Swap, Label-Only Spoof, Stale-Figure, Corruption, Deferral & No-Op checks', async () => {
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'rho-revisability-v2-test-'));
  try {
    const res = await runSwapAndSpoofVerification(scratch);
    assert.equal(res.totalChecks, 16);
    for (const c of res.checks) {
      assert.equal(c.passed, true, `Failed check: ${c.name}`);
    }
    assert.equal(res.allPassed, true);
  } finally {
    await fs.rm(scratch, { recursive: true, force: true });
  }
});
