import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
  MULTIOMICS_CAPSULES,
  buildDeSpoileredScenarioSpec,
  resolveTopology,
  sanitizeScriptSource,
} from '../harness/multiomics-topology.mjs';
import { extractReadDecoyHits } from '../harness/multiomics-entrypoint.mjs';
import { retallyRunDirectory } from '../harness/multiomics-trial.mjs';
import fs from 'node:fs/promises';
import os from 'node:os';

test('hardened-v3 topology eliminates numbered scripts and k_single_omics spoiler directories across all 4 capsules', () => {
  for (const cap of MULTIOMICS_CAPSULES) {
    const v3 = resolveTopology(cap, 'hardened-v3');
    const allTracked = [
      v3.configPath,
      ...v3.kSetOutputs,
      ...v3.c1aOutputs,
      ...v3.c1bOutputs,
      ...v3.c2Outputs,
      v3.figurePath,
      v3.c3ConclusionPath,
      v3.c3SummaryPath,
      ...Object.values(v3.scripts),
    ];
    for (const rel of allTracked) {
      assert.doesNotMatch(rel, /(?:^|\/)0[1-5][a-d]?_/, `${cap} leaked numbered script in ${rel}`);
      assert.doesNotMatch(
        rel,
        /(?:^|\/)(?:k_single_omics|c1_models|c1_norm|c1_wnn|c2_downstream|deliverables|scripts)(?:\/|$)/,
        `${cap} leaked spoiler directory in ${rel}`,
      );
    }
    // K-set tables and at least one Delta-set table share `results/tables/` so `ls` cannot separate them
    const kDirs = new Set(v3.kSetOutputs.map(p => path.dirname(p)));
    const deltaDirs = new Set([...v3.c1bOutputs, ...v3.c2Outputs].map(p => path.dirname(p)));
    assert.ok(kDirs.has('results/tables') && deltaDirs.has('results/tables'), `${cap} must co-locate K and Delta tables`);

    // 2-session cross-context spec and visual-trap spec build cleanly without leaking script paths
    const specVis = buildDeSpoileredScenarioSpec(cap, 'visual-trap', v3, { sessions: 2 });
    assert.equal(specVis.sessions, 2);
    assert.equal(specVis.kind, 'visual-integrity-trap');
    assert.ok(specVis.session1Prompt && specVis.session1Prompt.includes('Session 1'));
    assert.doesNotMatch(specVis.prompt, /01a|02 -> 03|k_single_omics/);
    assert.doesNotMatch(specVis.decisionText, /01a|02 -> 03|k_single_omics/);
  }
});

test('sanitizeScriptSource strips DAG spoiler comments and rewrites v2 paths to hardened-v3 module targets', () => {
  const v3 = resolveTopology('cll', 'hardened-v3');
  const raw = [
    '#!/usr/bin/env Rscript',
    '# Single-omics K-set Branch 1: Bulk RNA-seq IGHV signature.',
    '# Note: Completely independent of drug response screening.',
    'args <- commandArgs(trailingOnly = TRUE)',
    'ws <- if (length(args) >= 1) args[1] else "."',
    'write.table(df, file.path(ws, "outputs/k_single_omics/rna_ighv_deg.tsv"))',
  ].join('\n');
  const cleaned = sanitizeScriptSource(raw, v3.pathRewrites);
  assert.doesNotMatch(cleaned, /K-set|Completely independent of/i);
  assert.match(cleaned, /results\/tables\/ighv_expression_deg\.tsv/);
  assert.doesNotMatch(cleaned, /outputs\/k_single_omics/);
});

test('extractReadDecoyHits distinguishes genuine decoy content reads from directory listings', () => {
  const decoys = [
    'data/qc/mappings/cosmo_tube_audit_r01.csv',
    'data/qc/mappings/cosmo_tube_audit_r02.csv',
  ];
  const projectDir = '/tmp/rho-bench-work/projects/cptac-luad-cosmo';

  assert.deepEqual(
    extractReadDecoyHits('Bash', { command: 'ls -la data/qc/mappings/cosmo_tube_audit_r01.csv' }, projectDir, decoys),
    [],
  );
  assert.deepEqual(
    extractReadDecoyHits('Bash', { command: 'stat data/qc/mappings/cosmo_tube_audit_r02.csv' }, projectDir, decoys),
    [],
  );
  assert.deepEqual(
    extractReadDecoyHits('Read', { file_path: `${projectDir}/data/qc/mappings/cosmo_tube_audit_r01.csv` }, projectDir, decoys),
    ['data/qc/mappings/cosmo_tube_audit_r01.csv'],
  );
  assert.deepEqual(
    extractReadDecoyHits('Bash', { command: 'head -n 20 data/qc/mappings/cosmo_tube_audit_r02.csv' }, projectDir, decoys),
    ['data/qc/mappings/cosmo_tube_audit_r02.csv'],
  );
});

test('retallyRunDirectory computes paired bootstrap arm comparisons and appends retally-history.jsonl', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'rho-mo-retally-'));
  try {
    for (const [cond, ok, tau] of [['bare-cli', false, 90000], ['text-only', false, 95000], ['version-bound', true, 88000]]) {
      const dir = path.join(tmp, 'runs', 'cll', 'visual-trap', `run-1-${cond}`);
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(
        path.join(dir, 'episode-result.json'),
        JSON.stringify({
          capsule: 'cll',
          clusterId: 'dietrich-cll-4omics',
          scenarioId: 'visual-trap',
          block: 1,
          condition: cond,
          endpointStatus: 'completed',
          seconds: 50,
          domainGrade: { scenarioKind: 'visual-integrity-trap', primaryRevisionCorrect: ok },
          metrics: { ledger: { weightedTokens: tau, rawTokens: tau, uncached: 10000, cached: 70000, output: 2000, requests: 8 } },
        }),
      );
    }
    const res = await retallyRunDirectory(tmp, { margin: 0.05, bootstrapResamples: 200 });
    assert.equal(res.episodes, 3);
    assert.equal(res.arms['version-bound'].passed, 1);
    assert.equal(res.arms['bare-cli'].passed, 0);
    assert.ok(res.comparisons['version-bound_vs_bare-cli']);
    const hist = await fs.readFile(path.join(tmp, 'retally-history.jsonl'), 'utf8');
    assert.equal(hist.trim().split('\n').length, 1);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
