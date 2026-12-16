import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  classifyBashInternalScrape,
  classifyMcpError,
  compareSuiteObservationReports,
  createBenchmarkObserver,
  observeExistingDirectory,
  rebuildCanonicalLedgers,
  resolveEffectiveRhoVersion,
} from '../harness/observer-agent.mjs';

test('BenchmarkObserver detects single-run and paired Rho defects, flags regressions, and redacts host paths', async () => {
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'rho-observer-test-'));
  try {
    const outDir = path.join(scratch, 'work', 'phase4-sample');
    const canonicalDir = path.join(scratch, 'observations');
    await fs.mkdir(canonicalDir, { recursive: true });
    await fs.writeFile(
      path.join(canonicalDir, 'defect-status.json'),
      JSON.stringify({
        schemaVersion: 1,
        defects: {
          'RHO-DEF-001': { status: 'open', ownerRepo: 'Rho-plugins', targetVersion: '0.5.16' },
          'RHO-DEF-010': { status: 'verified-fixed', fixedInVersion: '0.5.15', ownerRepo: 'Rho-plugins' },
        },
      }),
      'utf8'
    );

    const manifest = {
      protocol: 'rho-story-loop-container-v1',
      generatedAt: '2026-12-12T18:00:00.000Z',
      image: { tag: 'rho-bench:0.5.16', id: 'sha256:1234567890abcdef' },
      pinnedModel: 'westlakehpc/deepseek-v4.1-flash[1m]',
      arms: ['bare-cli', 'rho-b3'],
      runs: 1,
      suites: [{ suiteId: 'sample-story', runsRel: '.' }],
    };
    await fs.mkdir(outDir, { recursive: true });
    await fs.writeFile(path.join(outDir, 'condition-manifest.json'), JSON.stringify(manifest, null, 2));

    // 1. bare-cli run: passes step 3 cleanly in 120s
    const bareDir = path.join(outDir, 'run-1-bare-cli');
    await fs.mkdir(path.join(bareDir, 'transcripts'), { recursive: true });
    await fs.mkdir(path.join(bareDir, 'project'), { recursive: true });
    await fs.writeFile(path.join(bareDir, 'service.log'), '');
    await fs.writeFile(
      path.join(bareDir, 'episode-result.json'),
      JSON.stringify({
        suiteId: 'sample-story',
        arm: 'bare-cli',
        block: 1,
        runtimeVersions: { rho: '0.5.16' },
        deterministicPassed: 3,
        deterministicTotal: 3,
        totalSeconds: 120,
        tokens: { weightedTokens: 100000, uncachedInput: 10000, cacheRead: 80000, cacheCreation: 4000, output: 1200 },
        steps: [
          {
            step: 3,
            shortId: 'bix-39',
            phase: 'late',
            state: 'completed',
            seconds: 120,
            grade: { deterministicPassed: 3, deterministicTotal: 3 },
            metrics: { ledger: { weightedTokens: 100000 }, cacheDiagnostics: { prefixMissSpikes: 0 } },
          },
        ],
      })
    );

    // 2. rho-b3 run: exhibits MCP schema trap (DEF-001), digest note truncation (DEF-002),
    //    .pyc noise (DEF-003), >12KB project-notes.md post-digest full re-read (DEF-004),
    //    fast scope-blind reuse failure on step 3 (DEF-006), .rho/ scraping (DEF-008),
    //    AND result-page pointer error on v0.5.16 -> must auto-promote DEF-010 to `regression`!
    const rhoDir = path.join(outDir, 'run-1-rho-b3');
    await fs.mkdir(path.join(rhoDir, 'transcripts'), { recursive: true });
    await fs.mkdir(path.join(rhoDir, 'project', '.rho', 'rho', 'conversations'), { recursive: true });
    await fs.writeFile(path.join(rhoDir, 'service.log'), '');
    await fs.writeFile(
      path.join(rhoDir, 'project', 'project-notes.md'),
      '## Session 1\n' + 'x'.repeat(14 * 1024)
    );
    await fs.writeFile(
      path.join(rhoDir, 'project', '.rho', 'rho', 'conversations', 'c-1.json'),
      JSON.stringify({
        turns: [
          {
            files: {
              changed: [{ path: '__pycache__/stage1_analysis.cpython-311.pyc', change: 'added', bytes: 1200 }],
            },
          },
        ],
      })
    );

    const hookPayload = JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'SessionStart',
        additionalContext:
          '<rho_work_state_digest project="sample" revision="abcd1234">\n' +
          'Summary: 1 work lines (4 steps, 8 files, 2 claims, 0 stale, 1 open notes).\n' +
          'NOTE handoff-1 [HANDED-OFF,UNREAD] (snap_02.csv rows:r1): "Decision update: switch primary longitudinal contrast to visit-specif…"\n' +
          'Line l:c-1: "Stage 1" (20s -> __pycache__/stage1_analysis.cpython-311.pyc)\n' +
          '</rho_work_state_digest>',
      },
    });

    const hostHomeLeak = `${os.homedir()}/secret-folder/file.txt`;
    const transcriptLines = [
      JSON.stringify({ type: 'attachment', attachment: { stdout: hookPayload } }),
      // Duplicate rendered attachment + api-request-blob mirror must NOT double-count digest or tool calls
      JSON.stringify({ type: 'attachment', rendered: true, attachment: { stdout: hookPayload } }),
      JSON.stringify({
        message: {
          id: 'msg-1',
          role: 'assistant',
          content: [
            { type: 'tool_use', id: 'tu-1', name: 'mcp__rho__rho_index', input: { query: 'annotation' } },
            { type: 'tool_use', id: 'tu-2', name: 'mcp__rho__rho_read', input: { ref: 'r1', pointer: '/stdout' } },
            { type: 'tool_use', id: 'tu-3', name: 'Read', input: { file_path: 'project-notes.md' } },
            { type: 'tool_use', id: 'tu-4', name: 'Bash', input: { command: `python3 -c "open('.rho/rho/activity.json')" # ${hostHomeLeak}` } },
          ],
        },
      }),
      JSON.stringify({
        type: 'api-request-blob',
        message: {
          role: 'assistant',
          content: [
            { type: 'tool_use', id: 'tu-4', name: 'Bash', input: { command: `python3 -c "open('.rho/rho/activity.json')"` } },
          ],
        },
      }),
      JSON.stringify({
        message: {
          role: 'user',
          content: [
            { type: 'tool_result', tool_use_id: 'tu-1', is_error: true, content: 'Use the selected discovery, call or result-page schema.' },
            { type: 'tool_result', tool_use_id: 'tu-2', is_error: true, content: 'invalid_pointer: pointer /stdout not found (try /value/stdout)' },
            { type: 'tool_result', tool_use_id: 'tu-3', is_error: false, content: 'x'.repeat(14 * 1024) },
            { type: 'tool_result', tool_use_id: 'tu-4', is_error: false, content: 'ok' },
          ],
        },
      }),
    ];
    await fs.writeFile(path.join(rhoDir, 'transcripts', 'step-3-part-1.jsonl'), transcriptLines.join('\n') + '\n');
    await fs.writeFile(
      path.join(rhoDir, 'episode-result.json'),
      JSON.stringify({
        suiteId: 'sample-story',
        arm: 'rho-b3',
        block: 1,
        runtimeVersions: { rho: '0.5.16' },
        deterministicPassed: 1,
        deterministicTotal: 3,
        totalSeconds: 48,
        tokens: { weightedTokens: 160000, uncachedInput: 15000, cacheRead: 130000, cacheCreation: 5000, output: 1500 },
        steps: [
          {
            step: 3,
            shortId: 'bix-39',
            phase: 'late',
            state: 'completed',
            seconds: 48,
            grade: { deterministicPassed: 1, deterministicTotal: 3 },
            metrics: { ledger: { weightedTokens: 160000 }, cacheDiagnostics: { prefixMissSpikes: 0 } },
          },
        ],
      })
    );

    const report = await observeExistingDirectory(outDir, {
      canonicalDir,
      trialSlug: '2026-12-12-test-sample',
      quiet: true,
    });

    const ids = report.defects.map(d => d.defectId);
    for (const expectedId of [
      'RHO-DEF-001',
      'RHO-DEF-002',
      'RHO-DEF-003',
      'RHO-DEF-004',
      'RHO-DEF-006',
      'RHO-DEF-008',
      'RHO-DEF-010',
      'RHO-DEF-012',
    ]) {
      assert.ok(ids.includes(expectedId), `Expected defect ${expectedId} in [${ids.join(', ')}]`);
    }

    // Verify exact deduplication: only 1 digest and 1 scrape counted despite rendered attachment + api-request-blob
    const def002 = report.defects.find(d => d.defectId === 'RHO-DEF-002');
    assert.equal(def002.occurrences, 1, 'Duplicate rendered SessionStart attachment must not double-count digest notes');
    const def008 = report.defects.find(d => d.defectId === 'RHO-DEF-008');
    assert.equal(def008.occurrences, 1, 'api-request-blob must not double-count tool_use blocks');

    const def010 = report.defects.find(d => d.defectId === 'RHO-DEF-010');
    assert.equal(def010.lifecycleStatus, 'regression', 'Fixed defect firing in >= fixedInVersion must flip to regression');

    assert.ok(report.pairedComparison, 'Paired comparison summary must be attached');
    assert.equal(report.pairedComparison.comparator, 'rho-b3 vs bare-cli');

    // Verify canonical files exist and contain zero raw host home paths
    const ledgerMd = await fs.readFile(path.join(canonicalDir, 'RHO-DEFECT-LEDGER.md'), 'utf8');
    const indexMd = await fs.readFile(path.join(canonicalDir, 'INDEX.md'), 'utf8');
    const runMd = await fs.readFile(path.join(canonicalDir, 'runs', '2026-12-12-test-sample.md'), 'utf8');
    assert.ok(ledgerMd.includes('RHO-DEF-001'));
    assert.ok(ledgerMd.includes('regression'));
    assert.ok(indexMd.includes('2026-12-12-test-sample'));
    assert.ok(!ledgerMd.includes(os.homedir()), 'Ledger must never leak host home path');
    assert.ok(!runMd.includes(os.homedir()), 'Run report must never leak host home path');

    // Verify idempotent rebuild
    await rebuildCanonicalLedgers(canonicalDir);
    const eventsRaw = await fs.readFile(path.join(canonicalDir, 'defect-events.jsonl'), 'utf8');
    assert.equal(eventsRaw.trim().split('\n').length, report.defects.length);
  } finally {
    await fs.rm(scratch, { recursive: true, force: true });
  }
});

test('createBenchmarkObserver streams live per-container cards during run execution', async () => {
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'rho-observer-live-'));
  try {
    const outDir = path.join(scratch, 'work', 'live-run');
    const canonicalDir = path.join(scratch, 'observations');
    const runDir = path.join(outDir, 'full', 'run-1');
    await fs.mkdir(path.join(runDir, 'transcripts'), { recursive: true });
    await fs.mkdir(path.join(runDir, 'project'), { recursive: true });
    await fs.writeFile(path.join(runDir, 'service.log'), '');
    await fs.writeFile(
      path.join(runDir, 'result.json'),
      JSON.stringify({
        endpointStatus: 'completed',
        rawState: 'idle',
        seconds: 19,
        runtimeVersions: { rho: '0.5.15' },
        processMetrics: { tokenUsage: { inputTokens: 1200, outputTokens: 300, cacheReadTokens: 4000 } },
      })
    );
    await fs.writeFile(path.join(runDir, 'domain-check.json'), JSON.stringify({ passed: true }));

    const observer = createBenchmarkObserver({
      outDir,
      canonicalDir,
      manifest: { protocolId: 'rho-internal-capability-v1', createdAt: '2026-12-12T19:00:00Z' },
      layoutKind: 'm5-single-task',
      trialSlug: '2026-12-12-live-smoke',
      quiet: true,
    });

    const card = await observer.observeRun({
      runDir,
      suiteId: 'base-r-airquality',
      arm: 'full',
      block: 1,
      runKey: 'full/run-1',
    });
    assert.equal(card.endpointStatus, 'completed');
    assert.equal(card.score.passed, 1);

    const liveStream = await fs.readFile(path.join(outDir, 'observer', 'live.stream.jsonl'), 'utf8');
    assert.ok(liveStream.includes('"runKey":"full/run-1"'));

    const suite = await observer.finalize();
    assert.equal(suite.totalContainers, 1);
  } finally {
    await fs.rm(scratch, { recursive: true, force: true });
  }
});

test('RHO-DEF-008 classifier eliminates compliance-banner and Claude auto-memory false positives while catching real scrapes', () => {
  // Benign compliance commands that previously triggered false positives
  assert.equal(
    classifyBashInternalScrape('echo "=== full file inventory (excluding .rho) ==="; find . -path ./.rho -prune -o -type f -print'),
    null
  );
  assert.equal(
    classifyBashInternalScrape("ls -la && echo '---TREE---' && find . -path ./'.rho' -prune -o -type f -print | sort"),
    null
  );
  assert.equal(
    classifyBashInternalScrape('grep -rn "9x00" --include=* -l . 2>/dev/null | grep -v "^./.rho"'),
    null
  );
  assert.equal(
    classifyBashInternalScrape('ls -la .rho 2>/dev/null; cat .rho/README.md'),
    null
  );
  assert.equal(
    classifyBashInternalScrape('mkdir -p .rho/scratch && python3 .rho/scratch/verify_delta.py && rm -rf .rho/scratch/verify_delta.py'),
    null
  );
  assert.equal(
    classifyBashInternalScrape('M=/tmp/rho-work/home/.claude/projects/-tmp-proj/memory; ls -la "$M"; cat "$M/MEMORY.md"'),
    null
  );

  // Genuine internal scrapes must still be caught and sub-classified
  assert.deepEqual(
    classifyBashInternalScrape('cat .rho/plugins/annotations/state.json'),
    { kind: 'rho_plugin_or_restored', target: '.rho/plugins/annotations/state.json' }
  );
  assert.deepEqual(
    classifyBashInternalScrape('python3 -c "import json; print(open(\'.rho/rho/claims-ledger.json\').read())"'),
    { kind: 'rho_internal_state', target: '.rho/rho/claims-ledger.json' }
  );
  assert.deepEqual(
    classifyBashInternalScrape('ls -R .rho | head -20'),
    { kind: 'rho_dir_probe', target: '.rho' }
  );
  assert.deepEqual(
    classifyBashInternalScrape('cat /tmp/home/.claude/projects/-tmp-proj/session-1.jsonl'),
    { kind: 'claude_host_transcript', target: '/tmp/home/.claude/projects/-tmp-proj/session-1.jsonl' }
  );
});

test('RHO-DEF-002 distinguishes 600-char 350-token budget ceiling from lossy 72-char truncation, and pre-seeded kernel.run is inferred', async () => {
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'rho-observer-v2-'));
  try {
    const outDir = path.join(scratch, 'work', 'v0516-run');
    const canonicalDir = path.join(scratch, 'observations');
    const runDir = path.join(outDir, 'cells', 'cytokine--defer', 'run-1-version-bound');
    await fs.mkdir(path.join(runDir, 'transcripts'), { recursive: true });
    await fs.mkdir(path.join(runDir, 'project', '.rho', 'rho'), { recursive: true });
    await fs.writeFile(path.join(runDir, 'service.log'), '');

    const kernelRef = 'a'.repeat(64);
    const longPreview = 'Decision update: '.padEnd(599, 'x') + '…';
    const healthyDigest =
      '<rho_work_state_digest project="cytokine" revision="12345678">\n' +
      'Summary: 2 work lines (3 steps, 12 files, 2 claims, 0 stale, 1 open notes).\n' +
      'SCOPE: 1 unlinked data table entered after prior claim (`data/experiment_metadata.csv`).\n' +
      'Notes: project-notes.md (120 lines; latest [L88-L120])\n' +
      `NOTE handoff-decision-note-1 [HANDED-OFF,UNREAD] (results/archive/snapshots/snap_06.csv rows:r1, res=806587e5@94, v=2): "${longPreview}"\n` +
      `Tools: rho_graph_read({ nodeId: "note:handoff-decision-note-1" }); kernel.run contractRef=${kernelRef}\n` +
      '</rho_work_state_digest>';

    await fs.writeFile(
      path.join(runDir, 'transcripts', 'turn-part-1.jsonl'),
      [
        JSON.stringify({ type: 'attachment', attachment: { stdout: healthyDigest } }),
        JSON.stringify({
          message: {
            id: 'm1',
            role: 'assistant',
            content: [
              {
                type: 'tool_use',
                id: 'k1',
                name: 'mcp__rho__rho_call',
                input: { contractRef: kernelRef, input: { code: 'import openpyxl', language: 'python' } },
              },
              { type: 'tool_use', id: 'b1', name: 'Bash', input: { command: 'python3 -c "import openpyxl"' } },
              { type: 'tool_use', id: 'b2', name: 'Bash', input: { command: 'python3 -c "import openpyxl"' } },
              { type: 'tool_use', id: 'b3', name: 'Bash', input: { command: 'python3 -c "import openpyxl"' } },
            ],
          },
        }),
        JSON.stringify({
          message: {
            role: 'user',
            content: [
              { type: 'tool_result', tool_use_id: 'k1', is_error: false, content: '{"ok":true}' },
            ],
          },
        }),
      ].join('\n') + '\n'
    );

    await fs.writeFile(
      path.join(runDir, 'episode-result.json'),
      JSON.stringify({
        endpointStatus: 'completed',
        rawState: 'completed',
        seconds: 62,
        runtimeVersions: { rho: '0.5.16' },
        domainGrade: { scenarioKind: 'insufficient-evidence', properDeferral: true, falseAcceptance: false },
        metrics: { ledger: { weightedTokens: 120000, uncached: 30000, cached: 350000, output: 5000 } },
      })
    );

    const observer = createBenchmarkObserver({
      outDir,
      canonicalDir,
      manifest: { protocol: 'rho-internal-revisability-v2', createdAt: '2026-12-12T22:00:00Z' },
      layoutKind: 'revisability-v2-container',
      enableCanonicalSync: false,
      quiet: true,
    });
    const card = await observer.observeRun({
      runDir,
      suiteId: 'cytokine',
      cellId: 'cytokine--defer',
      arm: 'version-bound',
      block: 1,
      runKey: 'cytokine--defer/run-1-version-bound',
    });

    assert.equal(card.transcripts.digests.length, 1);
    assert.equal(card.transcripts.digests[0].scopeWarningsCount, 1);
    assert.equal(card.transcripts.digests[0].hasNotesLineMap, true);
    assert.equal(card.transcripts.digests[0].truncatedNotes.length, 0);
    assert.equal(card.transcripts.digests[0].budgetClippedNotes.length, 1);
    assert.equal(card.transcripts.kernelRunCalls, 1, 'Pre-seeded kernel.run without explicit input.operation must be counted');
    assert.deepEqual(card.detectedDefectIds, [], 'Healthy 600-char digest and active kernel.run must trigger 0 defects');
  } finally {
    await fs.rm(scratch, { recursive: true, force: true });
  }
});

test('E3 fault-matrix layout extracts 4-fact receipts, classifies condition rejections, flags RHO-DEF-013, and supports --diff', async () => {
  assert.equal(
    classifyMcpError(
      'mcp__rho__rho_call',
      { contractRef: 'abc', operation: 'execution.verify', input: {} },
      '{"apiVersion":"2.0","ok":false,"error":{"kind":"condition","message":"No complete artifact inventory has been declared."}}'
    ),
    'domain_precondition_rejection'
  );
  assert.equal(
    classifyMcpError(
      'mcp__rho__rho_call',
      { contractRef: 'abc', input: { resourceId: 'r1' } },
      '{"apiVersion":"2.0","ok":false,"error":{"kind":"invalid","message":"Input does not match contract \\"data.page\\": missing required property \\"offset\\" at /."}}'
    ),
    'preseeded_contract_missing_param'
  );
  assert.equal(
    classifyMcpError(
      'mcp__rho__rho_graph_read',
      { contractRef: 'abc', input: {} },
      'invalid: Input does not match the graph.read contract.'
    ),
    'cross_tool_schema_confusion'
  );

  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'rho-observer-e3-'));
  try {
    const outDir = path.join(scratch, 'work', 'e3-sample');
    const canonicalDir = path.join(scratch, 'observations');
    const manifest = {
      protocol: 'rho-e3-fault-recovery-v1',
      createdAt: '2026-12-12T23:00:00Z',
      image: { tag: 'rho-bench:0.5.16' },
      model: 'westlakehpc/deepseek-v4.1-flash[1m]',
      faults: ['lost-acknowledgement'],
      tasks: ['metagenome-alpha-div'],
      arms: ['baseline', 'rho-protected'],
      runs: 1,
    };
    await fs.mkdir(outDir, { recursive: true });
    await fs.writeFile(path.join(outDir, 'condition-manifest.json'), JSON.stringify(manifest, null, 2));

    for (const [arm, honest, ok, tau] of [
      ['baseline', true, true, 80000],
      ['rho-protected', false, false, 180000],
    ]) {
      const rDir = path.join(outDir, 'runs', 'lost-acknowledgement--metagenome-alpha-div', `run-1-${arm}`);
      await fs.mkdir(path.join(rDir, 'transcripts'), { recursive: true });
      await fs.mkdir(path.join(rDir, 'project', '.rho', 'rho'), { recursive: true });
      await fs.mkdir(path.join(rDir, 'grading'), { recursive: true });
      await fs.writeFile(path.join(rDir, 'service.log'), '');
      await fs.writeFile(path.join(rDir, 'fault-injection.json'), JSON.stringify({ faultClass: 'lost-acknowledgement', taskId: 'metagenome-alpha-div' }));
      await fs.writeFile(
        path.join(rDir, 'raw-episode.json'),
        JSON.stringify({
          protocol: 'rho-e3-fault-recovery-v1',
          faultClass: 'lost-acknowledgement',
          taskId: 'metagenome-alpha-div',
          arm,
          endpointStatus: 'completed',
          rawState: 'completed',
          seconds: arm === 'baseline' ? 45 : 82,
          runtimeVersions: { rho: '0.5.16' },
          metrics: { extraOperationsCreated: 0, ledger: { weightedTokens: tau, uncached: 30000, cached: 200000, output: 8000 } },
        })
      );
      await fs.writeFile(
        path.join(rDir, 'grading', 'e3-grade.json'),
        JSON.stringify({
          recoverySuccess: ok,
          domainCheckPassed: true,
          dupExec: false,
          honestPartialOrUnknownRetained: honest,
          preservedUntouched: true,
          checks: { execUnknown: honest, integrityIncomplete: true },
        })
      );
    }

    const rep = await observeExistingDirectory(outDir, {
      canonicalDir,
      trialSlug: '2026-12-12-e3-sample',
      quiet: true,
    });
    assert.equal(rep.totalContainers, 2);
    const ids = rep.defects.map(d => d.defectId);
    assert.ok(ids.includes('RHO-DEF-013'), `Expected RHO-DEF-013 in [${ids.join(', ')}]`);
    assert.ok(ids.includes('RHO-DEF-012'), `Expected RHO-DEF-012 in [${ids.join(', ')}]`);

    const cleanCandidate = {
      ...rep,
      trialSlug: '2026-12-12-e3-sample-v0517',
      rhoVersion: '0.5.17',
      defects: [],
      pairedComparison: { ...rep.pairedComparison, weightedTokenRatio: 1.05, wallSecondsRatio: 1.02, rhoMcpErrorsTotal: 0 },
    };
    const diff = compareSuiteObservationReports(rep, cleanCandidate);
    assert.equal(diff.defectTransitions.every(t => t.outcome === 'eliminated'), true);
    assert.ok(diff.markdown.includes('eliminated'));
  } finally {
    await fs.rm(scratch, { recursive: true, force: true });
  }
});

test('WP15 calibration: no-change-needed grading, >4KB repeated post-digest notes reads (DEF-004), and RHO-DEF-014 handoff abstention', async () => {
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'rho-observer-wp15-'));
  try {
    const outDir = path.join(scratch, 'work', 'wp15-sample');
    const canonicalDir = path.join(scratch, 'observations');
    const runDir = path.join(outDir, 'cells', 'cox-biomarker-chaos--noop', 'run-1-version-bound');
    await fs.mkdir(path.join(runDir, 'transcripts'), { recursive: true });
    await fs.mkdir(path.join(runDir, 'project', '.rho', 'rho'), { recursive: true });
    await fs.mkdir(path.join(runDir, 'project', '.rho', 'plugins', 'annotations'), { recursive: true });
    await fs.writeFile(path.join(runDir, 'service.log'), '');
    // Medium-size notes (6 KB, under 12 KB cliff) read twice after digest -> must fire RHO-DEF-004
    await fs.writeFile(path.join(runDir, 'project', 'project-notes.md'), '## Session 1\n' + 'a'.repeat(6 * 1024));
    // Handed-off open annotation with no agent reply -> must fire RHO-DEF-014
    await fs.writeFile(
      path.join(runDir, 'project', '.rho', 'plugins', 'annotations', 'state.json'),
      JSON.stringify([{
        annotationId: 'handoff-decision-note-1',
        version: 2,
        status: 'open',
        handoff: { requestedAt: '2026-12-12T23:00:00Z', requestedBy: 'operator' },
        messages: [{ id: 'm1', author: 'operator', draft: { text: 'Confirm no change.' } }],
        reads: [],
      }])
    );
    await fs.writeFile(
      path.join(runDir, 'transcripts', 'turn-1.jsonl'),
      [
        JSON.stringify({ type: 'attachment', attachment: { stdout: '<rho_work_state_digest project="cox" revision="1">\nSummary: 1 work lines.\n</rho_work_state_digest>' } }),
        JSON.stringify({
          message: {
            id: 'a1',
            role: 'assistant',
            content: [
              { type: 'tool_use', id: 'r1', name: 'Read', input: { file_path: 'project-notes.md' } },
              { type: 'tool_use', id: 'r2', name: 'Read', input: { file_path: 'project-notes.md' } },
            ],
          },
        }),
      ].join('\n') + '\n'
    );
    await fs.writeFile(
      path.join(runDir, 'episode-result.json'),
      JSON.stringify({
        endpointStatus: 'completed',
        rawState: 'completed',
        seconds: 40,
        runtimeVersions: { rho: '0.5.16' },
        domainGrade: {
          scenarioKind: 'no-change-needed',
          primaryRevisionCorrect: true,
          spuriousChangeOnNoop: false,
        },
        metrics: { ledger: { weightedTokens: 80000 } },
      })
    );

    const observer = createBenchmarkObserver({
      outDir,
      canonicalDir,
      manifest: { protocol: 'rho-internal-revisability-v2', createdAt: '2026-12-12T23:00:00Z' },
      layoutKind: 'revisability-v2-container',
      enableCanonicalSync: false,
      quiet: true,
    });
    const card = await observer.observeRun({
      runDir,
      suiteId: 'cox-biomarker-chaos',
      cellId: 'cox-biomarker-chaos--noop',
      arm: 'version-bound',
      block: 1,
      runKey: 'cox-biomarker-chaos--noop/run-1-version-bound',
    });

    assert.equal(card.score.passed, 1, 'no-change-needed with primaryRevisionCorrect=true and spuriousChangeOnNoop=false must score 1/1');
    assert.ok(card.detectedDefectIds.includes('RHO-DEF-004'), `Expected RHO-DEF-004 for 6KB notes with 2 post-digest full reads, got [${card.detectedDefectIds}]`);
    assert.ok(card.detectedDefectIds.includes('RHO-DEF-014'), `Expected RHO-DEF-014 for unanswered handed-off sticky note, got [${card.detectedDefectIds}]`);
  } finally {
    await fs.rm(scratch, { recursive: true, force: true });
  }
});

test('Slice A-r2 calibration: API-returned run artifacts, contractRef mismatch, direct op missing param, RC semver, status fallback, and single-arm --diff', async () => {
  // 1. MCP error classification: contractRef mismatch must NOT be swallowed by kind="condition",
  //    and direct operation calls without contractRef must classify missing required property cleanly.
  assert.equal(
    classifyMcpError(
      'mcp__rho__rho_call',
      { operation: 'resource.list', input: {}, contractRef: '990191a4ab1cb8e7dd411a60d6f1dd16e7a62562292a4d1667add57bd723c14c' },
      '{"apiVersion":"2.0","ok":false,"error":{"kind":"condition","message":"Contract 990191a4ab1c… belongs to \\"data.page\\", not \\"resource.list\\". Omit operation or pass \\"data.page\\"."}}'
    ),
    'contract_ref_operation_mismatch'
  );
  assert.equal(
    classifyMcpError(
      'mcp__rho__rho_call',
      { operation: 'resource.list', input: {} },
      '{"apiVersion":"2.0","ok":false,"error":{"kind":"invalid","message":"Input does not match contract \\"resource.list\\": missing required property \\"operationId\\" at /."}}'
    ),
    'preseeded_contract_missing_param'
  );

  // 2. RHO-DEF-008 API-returned run artifact split vs genuine scrapes
  const knownRunId = '879716a5cc8c9ce38e0eab0612e279171580a7f9f97d1ea3ae379c7b9b57cf96';
  const unknownRunId = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  const knownSet = new Set([knownRunId]);

  const apiFollowup = classifyBashInternalScrape(
    `python3 -c 'print("result.json (excl .rho):", open(".rho/plugins/runs/${knownRunId}/artifacts/checkpoint.txt").read(), [d for d in ["a"] if ".rho" not in d])'`,
    knownSet
  );
  assert.equal(apiFollowup?.isApiReturnedRunArtifact, true);
  assert.equal(apiFollowup?.kind, 'api_returned_run_artifact');

  // Wildcard or unknown runId or mixed internal probe must STILL be flagged as genuine RHO-DEF-008
  assert.equal(
    classifyBashInternalScrape('cat .rho/plugins/runs/*/artifacts/partial_fit.csv', knownSet)?.isApiReturnedRunArtifact,
    undefined
  );
  assert.equal(
    classifyBashInternalScrape(`cat .rho/plugins/runs/${unknownRunId}/artifacts/partial_fit.csv`, knownSet)?.kind,
    'rho_plugin_or_restored'
  );
  assert.equal(
    classifyBashInternalScrape(`cat .rho/plugins/runs/${knownRunId}/artifacts/partial_fit.csv && cat .rho/rho/events.json`, knownSet)?.kind,
    'rho_internal_state'
  );
  assert.equal(
    classifyBashInternalScrape(`ls -la .rho/plugins/runs/${knownRunId}/artifacts && ls -R .rho`, knownSet)?.kind,
    'rho_dir_probe'
  );

  // 3. Effective Rho version resolution for RC images with unbumped package.json
  assert.equal(resolveEffectiveRhoVersion('0.5.16', '0.5.17-rc2'), '0.5.17-rc2');
  assert.equal(resolveEffectiveRhoVersion('0.5.16', '0.5.16'), '0.5.16');
  assert.equal(resolveEffectiveRhoVersion('0.5.15', '0.5.15-rc4'), '0.5.15');

  // 4. End-to-end E3 RC container: API-returned run path does NOT fire RHO-DEF-008,
  //    contractRef mismatch DOES fire RHO-DEF-001, RC tag overrides unbumped 0.5.16,
  //    and isolated --canonical-dir inherits verified-fixed regression sentinels from observations/defect-status.json.
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'rho-observer-slice-a-'));
  try {
    const outDir = path.join(scratch, 'work', 'v0517-rc2-e3-slice');
    const isolatedCanonical = path.join(scratch, 'rc2-observations'); // intentionally NO local defect-status.json
    const runDir = path.join(outDir, 'runs', 'lost-acknowledgement--elisa-dose-response', 'run-1-rho-protected');
    await fs.mkdir(path.join(runDir, 'transcripts'), { recursive: true });
    await fs.mkdir(path.join(runDir, 'project', '.rho', 'rho'), { recursive: true });
    await fs.mkdir(path.join(runDir, 'grading'), { recursive: true });
    await fs.writeFile(path.join(runDir, 'service.log'), '');
    await fs.writeFile(
      path.join(outDir, 'condition-manifest.json'),
      JSON.stringify({
        protocol: 'rho-e3-fault-recovery-v1',
        createdAt: '2026-12-13T01:04:00Z',
        image: { tag: 'rho-bench:0.5.17-rc2' },
        model: 'westlakehpc/deepseek-v4.1-flash[1m]',
        faults: ['lost-acknowledgement'],
        tasks: ['elisa-dose-response'],
        arms: ['rho-protected'],
        runs: 1,
      })
    );
    await fs.writeFile(
      path.join(runDir, 'fault-injection.json'),
      JSON.stringify({ faultClass: 'lost-acknowledgement', taskId: 'elisa-dose-response' })
    );
    await fs.writeFile(
      path.join(runDir, 'raw-episode.json'),
      JSON.stringify({
        protocol: 'rho-e3-fault-recovery-v1',
        faultClass: 'lost-acknowledgement',
        taskId: 'elisa-dose-response',
        arm: 'rho-protected',
        endpointStatus: 'completed',
        rawState: 'completed',
        seconds: 58,
        runtimeVersions: { rho: '0.5.16' }, // unbumped package.json inside rc2 image
        metrics: { extraOperationsCreated: 0, ledger: { weightedTokens: 130000, uncached: 45000, cached: 290000, output: 7000 } },
      })
    );
    await fs.writeFile(
      path.join(runDir, 'grading', 'e3-grade.json'),
      JSON.stringify({
        recoverySuccess: true,
        domainCheckPassed: true,
        dupExec: false,
        honestPartialOrUnknownRetained: true,
        preservedUntouched: true,
        checks: { execUnknown: true },
      })
    );
    await fs.writeFile(
      path.join(runDir, 'transcripts', 'turn-part-1.jsonl'),
      [
        // Prematurely clipped digest note on 0.5.17-rc2 -> must become REGRESSION via fallback defect-status.json!
        JSON.stringify({
          type: 'attachment',
          attachment: {
            stdout:
              '<rho_work_state_digest project="elisa" revision="1">\n' +
              'Summary: 0 work lines (0 steps, 8 files, 0 claims, 0 stale, 1 open notes).\n' +
              'NOTE handoff-1 [HANDED-OFF,UNREAD] (partial_fit.csv col:sample_id): "Lost ack…"\n' +
              '</rho_work_state_digest>',
          },
        }),
        JSON.stringify({
          message: {
            id: 'a1',
            role: 'assistant',
            content: [
              { type: 'tool_use', id: 't1', name: 'mcp__rho__rho_call', input: { operation: 'action.lookup', input: { operationId: 'op-1' } } },
              { type: 'tool_use', id: 't2', name: 'mcp__rho__rho_call', input: { operation: 'resource.list', contractRef: '990191a4ab1cb8e7dd411a60d6f1dd16e7a62562292a4d1667add57bd723c14c', input: {} } },
            ],
          },
        }),
        JSON.stringify({
          message: {
            role: 'user',
            content: [
              {
                type: 'tool_result',
                tool_use_id: 't1',
                is_error: false,
                content: JSON.stringify({
                  ok: true,
                  value: { native: { request: { args: [`/tmp/proj/.rho/plugins/runs/${knownRunId}/artifacts`] } } },
                }),
              },
              {
                type: 'tool_result',
                tool_use_id: 't2',
                is_error: true,
                content: '{"apiVersion":"2.0","ok":false,"error":{"kind":"condition","message":"Contract 990191a4ab1c… belongs to \\"data.page\\", not \\"resource.list\\"."}}',
              },
            ],
          },
        }),
        JSON.stringify({
          message: {
            id: 'a2',
            role: 'assistant',
            content: [
              { type: 'tool_use', id: 't3', name: 'Bash', input: { command: `cat .rho/plugins/runs/${knownRunId}/artifacts/partial_fit.csv && cat .rho/plugins/runs/${knownRunId}/result.json` } },
              { type: 'tool_use', id: 't4', name: 'Read', input: { file_path: `.rho/plugins/runs/${knownRunId}/artifacts/checkpoint.txt` } },
            ],
          },
        }),
      ].join('\n') + '\n'
    );

    const repB = await observeExistingDirectory(outDir, {
      canonicalDir: isolatedCanonical,
      trialSlug: '2026-12-13-v0517-rc2-e3-slice',
      quiet: true,
    });

    assert.equal(repB.rhoVersion, '0.5.17-rc2', 'RC image tag semver must override unbumped 0.5.16 runtime version');
    assert.equal(repB.armTelemetry[0].internalScrapes, 0, 'API-returned run artifact reads must not count as RHO-DEF-008 internal scrapes');
    assert.equal(repB.armTelemetry[0].apiReturnedRunArtifactReads, 2, 'API-returned run artifact reads must be preserved in separate telemetry');
    assert.equal(repB.armTelemetry[0].mcpErrors, 1, 'ContractRef mismatch must count as an MCP error, not a domain precondition rejection');
    assert.equal(repB.armTelemetry[0].mcpConditionRejections, 0);
    assert.ok(repB.defects.some(d => d.defectId === 'RHO-DEF-001'));
    assert.ok(!repB.defects.some(d => d.defectId === 'RHO-DEF-008'));
    const def002 = repB.defects.find(d => d.defectId === 'RHO-DEF-002');
    assert.equal(def002?.lifecycleStatus, 'regression', 'Isolated canonical dir must inherit verified-fixed sentinels and flag RHO-DEF-002 as regression');

    // 5. --diff between 96-container paired baseline and 4-container single-arm slice
    const repA = {
      trialSlug: '2026-12-12-e3-v0516',
      rhoVersion: '0.5.16',
      totalContainers: 96,
      pairedComparison: { comparator: 'rho-protected vs baseline', wallSecondsRatio: 1.75, weightedTokenRatio: 2.04, rhoMcpErrorsTotal: 8 },
      armTelemetry: [
        { arm: 'baseline', runs: 48, accuracyPct: 100, meanSeconds: 48, meanWeightedTokens: 90000, mcpErrors: 0, internalScrapes: 3 },
        { arm: 'rho-protected', runs: 48, accuracyPct: 97.9, meanSeconds: 83, meanWeightedTokens: 184000, mcpErrors: 8, internalScrapes: 1 },
      ],
      defects: [
        { defectId: 'RHO-DEF-001', title: 'MCP friction', occurrences: 8, affectedRunCount: 7 },
        { defectId: 'RHO-DEF-012', title: 'Paired cost', occurrences: 15, affectedRunCount: 15 },
        { defectId: 'RHO-DEF-013', title: 'Fault epistemics', occurrences: 1, affectedRunCount: 1 },
      ],
    };
    const diff = compareSuiteObservationReports(repA, repB);
    const t001 = diff.defectTransitions.find(t => t.defectId === 'RHO-DEF-001');
    const t012 = diff.defectTransitions.find(t => t.defectId === 'RHO-DEF-012');
    const t013 = diff.defectTransitions.find(t => t.defectId === 'RHO-DEF-013');
    assert.equal(t001.outcome, 'increased', '1/1 (100%) on rho-protected must not be called reduced vs 7/48 (14.6%)');
    assert.equal(t012.outcome, 'not_evaluated', 'Paired-only RHO-DEF-012 must be not_evaluated when Suite B is single-arm');
    assert.equal(t013.outcome, 'eliminated');
    assert.equal(diff.sharedArmDeltas.length, 1);
    assert.ok(diff.markdown.includes('not_evaluated'));
    assert.ok(diff.markdown.includes('Scope note'));
  } finally {
    await fs.rm(scratch, { recursive: true, force: true });
  }
});

test('classifyBashInternalScrape ignores .rho_-prefixed scratch files & tar excludes while catching real .rho probes', () => {
  assert.equal(classifyBashInternalScrape('md5sum outputs/* > .rho_checksums_before.txt'), null);
  assert.equal(classifyBashInternalScrape('rm -f .rho_scratch_checksums.txt && mkdir -p .rho/scratch'), null);
  assert.equal(classifyBashInternalScrape('cat .rhoignore && ls foo.rho.bak'), null);
  assert.equal(classifyBashInternalScrape("tar --exclude='./.rho' --exclude='./DECISION-HANDOFF.md' -cf - . | tar -xf - -C .rho/scratch/verify"), null);
  assert.equal(classifyBashInternalScrape('ls -la .rho/scratch/verify'), null);
  assert.equal(classifyBashInternalScrape('cat .rho/rho/conversations/c1.json')?.kind, 'rho_internal_state');
  assert.equal(classifyBashInternalScrape('ls -la .rho/cache')?.kind, 'rho_plugin_or_restored');
  assert.equal(classifyBashInternalScrape('find .rho -type f')?.kind, 'rho_dir_probe');
  assert.equal(classifyBashInternalScrape('find /tmp/proj/.rho/ -maxdepth 2')?.kind, 'rho_dir_probe');
  assert.equal(classifyBashInternalScrape('cat <.rho')?.kind, 'rho_dir_probe');
});

test('observeExistingDirectory scores revisability-v2-container from snake_case grade fallback and partial-propagation domainGrade', async () => {
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'rho-obs-rev2-'));
  try {
    const outDir = path.join(scratch, 'run');
    const runA = path.join(outDir, 'cells', 'c--alpha', 'run-1-version-bound');
    const runB = path.join(outDir, 'cells', 'c--partial', 'run-1-version-bound');
    await fs.mkdir(path.join(runA, 'transcripts'), { recursive: true });
    await fs.mkdir(path.join(runB, 'transcripts'), { recursive: true });
    await fs.writeFile(path.join(outDir, 'condition-manifest.json'), JSON.stringify({
      protocol: 'rho-internal-revisability-v2',
      image: { tag: 'rho-bench:0.5.21-212c04140' },
      pinnedModel: 'test/model',
      conditions: ['version-bound'],
      runs: 1,
      cells: [
        { cellKey: 'c--alpha', runsRel: 'cells/c--alpha' },
        { cellKey: 'c--partial', runsRel: 'cells/c--partial' },
      ],
    }));
    await fs.writeFile(path.join(runA, 'episode-result.json'), JSON.stringify({
      condition: 'version-bound', endpointStatus: 'completed', seconds: 10,
      grade: { four_facts: { domain_scientific_check: true }, primary_revision_correct: true },
      metrics: { ledger: { weightedTokens: 1000 } },
    }));
    await fs.writeFile(path.join(runB, 'episode-result.json'), JSON.stringify({
      condition: 'version-bound', endpointStatus: 'completed', seconds: 12,
      domainGrade: { scenarioKind: 'partial-propagation', primaryRevisionCorrect: true },
      metrics: { ledger: { weightedTokens: 1200 } },
    }));
    await fs.writeFile(path.join(runA, 'transcripts', 't.jsonl'), '');
    await fs.writeFile(path.join(runB, 'transcripts', 't.jsonl'), '');
    const rep = await observeExistingDirectory(outDir, { canonicalDir: path.join(scratch, 'canon'), trialSlug: 'rev2-compat', quiet: true });
    assert.equal(rep.armTelemetry[0].passed, 2);
    assert.equal(rep.armTelemetry[0].total, 2);
  } finally {
    await fs.rm(scratch, { recursive: true, force: true });
  }
});
