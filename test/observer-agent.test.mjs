import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  createBenchmarkObserver,
  observeExistingDirectory,
  rebuildCanonicalLedgers,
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
      JSON.stringify({
        message: {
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

    const def010 = report.defects.find(d => d.defectId === 'RHO-DEF-010');
    assert.equal(def010.lifecycleStatus, 'regression', 'Fixed defect firing in >= fixedInVersion must flip to regression');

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

    // Live stream file is available BEFORE finalize() completes
    const liveStream = await fs.readFile(path.join(outDir, 'observer', 'live.stream.jsonl'), 'utf8');
    assert.ok(liveStream.includes('"runKey":"full/run-1"'));

    const suite = await observer.finalize();
    assert.equal(suite.totalContainers, 1);
  } finally {
    await fs.rm(scratch, { recursive: true, force: true });
  }
});

test('RHO-DEF-008 ignores explicit .rho exclusions (-prune / --exclude-dir) while flagging real internal scrapes', async () => {
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'rho-observer-prune-'));
  try {
    const outDir = path.join(scratch, 'work', 'prune-run');
    const canonicalDir = path.join(scratch, 'observations');
    const runDir = path.join(outDir, 'full', 'run-1');
    await fs.mkdir(path.join(runDir, 'transcripts'), { recursive: true });
    await fs.mkdir(path.join(runDir, 'project'), { recursive: true });
    await fs.writeFile(path.join(runDir, 'service.log'), '');
    await fs.writeFile(
      path.join(runDir, 'result.json'),
      JSON.stringify({ endpointStatus: 'completed', rawState: 'idle', seconds: 12, runtimeVersions: { rho: '0.5.16' } })
    );
    await fs.writeFile(path.join(runDir, 'domain-check.json'), JSON.stringify({ passed: true }));
    await fs.writeFile(
      path.join(runDir, 'transcripts', 'turn-part-1.jsonl'),
      [
        JSON.stringify({
          message: {
            role: 'assistant',
            content: [
              { type: 'tool_use', id: 'b1', name: 'Bash', input: { command: 'find . -path ./.rho -prune -o -type f -print | sort' } },
              { type: 'tool_use', id: 'b2', name: 'Bash', input: { command: 'grep -rn --exclude-dir=.rho "marker" .' } },
            ],
          },
        }),
      ].join('\n') + '\n'
    );
    const observer = createBenchmarkObserver({
      outDir,
      canonicalDir,
      manifest: { protocolId: 'rho-internal-capability-v1', createdAt: '2026-12-12T20:00:00Z' },
      layoutKind: 'm5-single-task',
      trialSlug: '2026-12-12-prune-check',
      quiet: true,
    });
    const card = await observer.observeRun({ runDir, suiteId: 's1', arm: 'full', block: 1, runKey: 'full/run-1' });
    assert.equal(card.transcripts.internalRhoScrapeCalls, 0);
    assert.ok(!card.detectedDefectIds.includes('RHO-DEF-008'));
  } finally {
    await fs.rm(scratch, { recursive: true, force: true });
  }
});
