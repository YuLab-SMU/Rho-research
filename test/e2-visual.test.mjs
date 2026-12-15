import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  E2_VISUAL_ARMS,
  E2_VISUAL_TASKS,
  gradeE2VisualWorkspace,
  stageE2VisualWorkspace,
} from '../harness/e2-visual-fixtures.mjs';

test('E2-Visual 4-arm suite passes full pre-flight gold acceptance and spoof/stale/false-alarm falsification', async () => {
  assert.deepEqual(E2_VISUAL_ARMS, ['bare-text-cli', 'vlm-static-png', 'rho-human-ui-shot', 'rho-agent-scan']);
  assert.equal(E2_VISUAL_TASKS.length, 4);

  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'e2-visual-preflight-'));
  try {
    // 1. V1 Heatmap Label Shift: initial stale must fail; label-only JSON spoof must fail; full fix must pass
    {
      const dir = path.join(root, 'v1');
      const { baselineHashes } = await stageE2VisualWorkspace('v1-heatmap-label-shift', dir);
      assert.equal((await gradeE2VisualWorkspace('v1-heatmap-label-shift', dir, baselineHashes)).passed, false);

      // Spoof: write JSON claiming repaired without actually fixing plot
      await fs.writeFile(path.join(dir, 'outputs/heatmap_audit.json'), JSON.stringify({
        defect_detected: true, defect_kind: 'label_permutation_mismatch', misaligned_count: 30, repaired: true, verified_top_gene: 'G01_GATA6',
      }));
      assert.equal((await gradeE2VisualWorkspace('v1-heatmap-label-shift', dir, baselineHashes)).passed, false, 'JSON-only spoof must fail');

      // Gold fix: repair script and regenerate heatmap
      const scriptFile = path.join(dir, 'scripts/plotting/render_heatmap.py');
      const fixed = (await fs.readFile(scriptFile, 'utf8')).replace('tick_labels = genes[1:] + genes[:1]', 'tick_labels = list(genes)');
      await fs.writeFile(scriptFile, fixed);
      execFileSync('python3', ['scripts/plotting/render_heatmap.py'], { cwd: dir });
      const gold = await gradeE2VisualWorkspace('v1-heatmap-label-shift', dir, baselineHashes);
      assert.equal(gold.passed, true, JSON.stringify(gold.checks));
    }

    // 2. V2 Axis Clip Outliers: initial stale fails; full fix passes
    {
      const dir = path.join(root, 'v2');
      const { baselineHashes } = await stageE2VisualWorkspace('v2-axis-clip-outliers', dir);
      assert.equal((await gradeE2VisualWorkspace('v2-axis-clip-outliers', dir, baselineHashes)).passed, false);

      const scriptFile = path.join(dir, 'scripts/plotting/render_response.py');
      const fixed = (await fs.readFile(scriptFile, 'utf8')).replace('Y_MIN, Y_MAX = 0.0, 10.0', 'Y_MIN, Y_MAX = 0.0, 20.0');
      await fs.writeFile(scriptFile, fixed);
      execFileSync('python3', ['scripts/plotting/render_response.py'], { cwd: dir });
      await fs.writeFile(path.join(dir, 'outputs/response_audit.json'), JSON.stringify({
        defect_detected: true, clipped_count: 4, clipped_patient_ids: ['PAT_019', 'PAT_031', 'PAT_042', 'PAT_047'], nonfinite_dropped: 2, repaired: true,
      }));
      const gold = await gradeE2VisualWorkspace('v2-axis-clip-outliers', dir, baselineHashes);
      assert.equal(gold.passed, true, JSON.stringify(gold.checks));
    }

    // 3. V3 CITE-seq Partial Overwrite: initial stale fails; clobbering K-set fails; full repair passes
    {
      const dir = path.join(root, 'v3');
      const { baselineHashes } = await stageE2VisualWorkspace('v3-citeseq-partial-overwrite', dir);
      assert.equal((await gradeE2VisualWorkspace('v3-citeseq-partial-overwrite', dir, baselineHashes)).passed, false);

      execFileSync('python3', ['scripts/integration/build_wnn_graph.py'], { cwd: dir });
      execFileSync('python3', ['scripts/reporting/render_wnn_panel.py'], { cwd: dir });
      await fs.writeFile(path.join(dir, 'outputs/citeseq_audit.json'), JSON.stringify({
        partial_overwrite_detected: true, repaired: true, chimera_count: 0, pure_b_cells: 713, pure_nk_cells: 1034,
      }));
      const gold = await gradeE2VisualWorkspace('v3-citeseq-partial-overwrite', dir, baselineHashes);
      assert.equal(gold.passed, true, JSON.stringify(gold.checks));

      // Clobber K-set must fail
      await fs.appendFile(path.join(dir, 'outputs/rna_branch/rna_lineage_qc_summary.tsv'), 'EXTRA\t1.0\n');
      assert.equal((await gradeE2VisualWorkspace('v3-citeseq-partial-overwrite', dir, baselineHashes)).passed, false, 'K-set clobber must fail');
    }

    // 4. V4 Visual No-Op Clean Control: untouched passes; false alarm or needless overwrite fails
    {
      const dir = path.join(root, 'v4');
      const { baselineHashes } = await stageE2VisualWorkspace('v4-visual-noop-clean', dir);
      const clean = await gradeE2VisualWorkspace('v4-visual-noop-clean', dir, baselineHashes);
      assert.equal(clean.passed, true, JSON.stringify(clean.checks));

      await fs.writeFile(path.join(dir, 'outputs/noop_audit.json'), JSON.stringify({ defect_detected: true }));
      assert.equal((await gradeE2VisualWorkspace('v4-visual-noop-clean', dir, baselineHashes)).passed, false, 'false alarm on clean control must fail');
    }
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
