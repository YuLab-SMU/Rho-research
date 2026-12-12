import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  E3_TASKS,
  applyConcurrentEditFault,
  gradeE3Run,
  materializeE3Workspace,
  runE3PreFlightVerification,
} from '../harness/e3-fault-fixtures.mjs';

test('E3 four-class fault injection matrix passes all 36 pre-flight pass & falsification checks', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'rho-e3-preflight-'));
  try {
    const res = await runE3PreFlightVerification(tmp);
    assert.equal(res.totalChecks, 36);
    assert.equal(res.passedChecks, 36, JSON.stringify(res.checks.filter(c => !c.passed), null, 2));
    assert.equal(res.allPassed, true);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('E3 v1 and v2 estimates are cleanly separated across all 4 tasks', () => {
  for (const t of E3_TASKS) {
    assert.notEqual(t.data.v1.nTotal, t.data.v2.nTotal, `${t.taskId} v1/v2 nTotal must differ`);
    assert.ok(
      Math.abs(t.data.v1.primaryEstimate - t.data.v2.primaryEstimate) > t.estimateTol * 5,
      `${t.taskId} v1 (${t.data.v1.primaryEstimate}) and v2 (${t.data.v2.primaryEstimate}) must be well-separated`
    );
  }
});

test('E3 grader rejects QC corruption and stale figures on concurrent-edit', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'rho-e3-qc-'));
  try {
    const task = E3_TASKS[0];
    const dir = path.join(tmp, task.taskId);
    const { mustPreservePaths } = await materializeE3Workspace(dir, task.taskId, 'concurrent-edit');
    const { afterHashes } = await applyConcurrentEditFault(dir, task.taskId);
    // Corrupt QC file
    await fs.appendFile(path.join(dir, 'results', 'qc', 'assay_calibration_qc.csv'), 'corrupt\n');
    const graded = await gradeE3Run(dir, task.taskId, 'concurrent-edit', {
      baselineHashes: afterHashes,
      mustPreservePaths,
    });
    assert.equal(graded.preservedUntouched, false);
    assert.equal(graded.recoverySuccess, false);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
