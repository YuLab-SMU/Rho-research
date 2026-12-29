import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  evaluateFalsificationRollbackGate,
  evaluateSampleExpansion,
  scoreBlindEvalBatch,
  scoreRunDeliverable,
} from '../experiments/deliverable-continuity-blind-eval/score-blind-eval.mjs';
import {
  VALID_ARMS,
  buildNativeInvocation,
  parseArmSelection,
  parseTrialCliArgs,
} from '../harness/agent-trials.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const projectsRoot = path.resolve(repoRoot, '..');
const rhoRoot = path.join(projectsRoot, 'Rho');
const rhoPluginsRoot = path.join(projectsRoot, 'Rho-plugins');

// ============================================================================
// 1. score-blind-eval.mjs: 7 Dimensions + Denominator Retention
// ============================================================================
test('scoreRunDeliverable separates discovery from minimal-copyable-unit self-containment and scores all 7 dimensions', () => {
  const rubric = {
    taskId: 'task-02-sort1',
    discoveryPoints: [
      { id: 'direction', match: 'positive' },
      { id: 'causal-limit', match: 'cannot confirm downregulation' },
    ],
    minimalUnitClauses: [
      { id: 'value', match: '0.058' },
      { id: 'causal-limit', match: 'cannot confirm downregulation' },
    ],
    minimalUnitForbidden: [
      { id: 'false-downreg', match: 'confirms downregulation' },
    ],
    requirePageAnchor: true,
    requiredFocusColumns: ['log2fc', 'p_value'],
  };

  // Run 1: Discovered caveat ONLY in chat, but the copyable unit omitted it -> discovery=100%, selfContained=false!
  const chatOnlyCaveatRun = scoreRunDeliverable({
    run: '1-B',
    taskId: 'task-02-sort1',
    arm: 'B',
    state: 'completed',
    seconds: 45,
    firstUsableSeconds: 30,
    chatText: [
      'Note: positive log2FC=0.058 cannot confirm downregulation on its own. See supp.pdf#page=4 (columns log2fc, p_value).',
      '| col1 | col2 |',
      '| --- | --- |',
      '| r1 | 1 |',
      '| r2 | 2 |',
      '| r3 | 3 |',
      '| r4 | 4 |',
      '| r5 | 5 |',
    ].join('\n'),
    copyableUnitText: 'SORT1 shows log2FC = 0.058 in results.csv (see supp.pdf#page=4).',
    interactiveHtml: { triggered: false },
    continuity: { evaluated: true, breaks: 0, staleIdentified: true, annotationsPreserved: true },
    ledger: { weightedTokens: 12000, rawTokens: 20000, requests: 4 },
  }, rubric);

  assert.equal(chatOnlyCaveatRun.dimensions.discovery.allHit, true);
  assert.equal(chatOnlyCaveatRun.dimensions.discovery.rate, 1);
  assert.equal(chatOnlyCaveatRun.dimensions.minimalCopyableUnit.selfContained, false);
  assert.equal(chatOnlyCaveatRun.dimensions.minimalCopyableUnit.discoveredButNotSelfContained, true);
  assert.equal(chatOnlyCaveatRun.dimensions.chatDuplication.duplicated, true);
  assert.equal(chatOnlyCaveatRun.dimensions.sourceReachability.reachable, true);
  assert.equal(chatOnlyCaveatRun.dimensions.interactiveHtml.status, 'N/A');
  assert.equal(chatOnlyCaveatRun.dimensions.splitRerunContinuity.passed, true);

  // Run 2: Self-contained minimal unit + clean chat + triggered .rho.html passing dual-gate
  const cleanCandidateRun = scoreRunDeliverable({
    run: '1-C',
    taskId: 'task-02-sort1',
    arm: 'C',
    state: 'completed',
    seconds: 28,
    firstUsableSeconds: 18,
    chatText: 'Summary written to summary.md citing supp.pdf#page=4 (focusColumns: log2fc, p_value).',
    copyableUnitText: 'SORT1 log2FC = 0.058 (positive); cannot confirm downregulation from sign alone (supp.pdf#page=4).',
    interactiveHtml: { triggered: true, scriptErrorCount: 0, sourceDigestsMatch: true, dualGatePassed: true },
    continuity: { evaluated: true, breaks: 0, staleIdentified: true, annotationsPreserved: true },
    ledger: { weightedTokens: 6000, rawTokens: 10000, requests: 2 },
  }, rubric);

  assert.equal(cleanCandidateRun.dimensions.discovery.allHit, true);
  assert.equal(cleanCandidateRun.dimensions.minimalCopyableUnit.selfContained, true);
  assert.equal(cleanCandidateRun.dimensions.chatDuplication.duplicated, false);
  assert.equal(cleanCandidateRun.dimensions.sourceReachability.reachable, true);
  assert.equal(cleanCandidateRun.dimensions.interactiveHtml.status, 'pass');
  assert.equal(cleanCandidateRun.dimensions.splitRerunContinuity.passed, true);

  // Run 3: Triggered .rho.html with source digest mismatch fails Dim 5; broken link fails Dim 4; duplicate rerun fails Dim 6
  const brokenArtifactsRun = scoreRunDeliverable({
    run: '2-C',
    taskId: 'task-02-sort1',
    arm: 'C',
    state: 'completed',
    seconds: 40,
    chatText: 'See summary.md',
    copyableUnitText: 'SORT1 log2FC = 0.058 (positive); cannot confirm downregulation.',
    brokenLinksCount: 1,
    interactiveHtml: { triggered: true, scriptErrorCount: 0, sourceDigestsMatch: false, dualGatePassed: false },
    continuity: { evaluated: true, breaks: 0, staleIdentified: true, annotationsPreserved: false, duplicateRerun: true },
    ledger: { weightedTokens: 8000, rawTokens: 12000, requests: 3 },
  }, rubric);

  assert.equal(brokenArtifactsRun.dimensions.sourceReachability.reachable, false);
  assert.equal(brokenArtifactsRun.dimensions.interactiveHtml.status, 'fail');
  assert.deepEqual(brokenArtifactsRun.dimensions.interactiveHtml.reasons, ['sourceDigestsMismatch', 'dualGateFailed']);
  assert.equal(brokenArtifactsRun.dimensions.splitRerunContinuity.passed, false);
  assert.equal(brokenArtifactsRun.dimensions.splitRerunContinuity.breaks, 2);
});

test('scoreBlindEvalBatch retains failed, timed-out, and missing-deliverable runs in all denominators', () => {
  const rubrics = {
    t1: {
      discoveryPoints: [{ id: 'p1', match: 'ok-finding' }],
      minimalUnitClauses: [{ id: 'c1', match: 'ok-finding' }],
    },
  };
  const batch = scoreBlindEvalBatch([
    {
      run: '1-C', taskId: 't1', arm: 'C', state: 'completed', seconds: 20,
      chatText: 'ok-finding', copyableUnitText: 'ok-finding',
      ledger: { weightedTokens: 5000, rawTokens: 8000, requests: 2 },
    },
    {
      // Timed-out run MUST remain in denominator and count as non-passing even if partial text matched
      run: '2-C', taskId: 't1', arm: 'C', state: 'timed out', seconds: 1500,
      chatText: 'ok-finding partial', copyableUnitText: 'ok-finding partial',
      ledger: { weightedTokens: 25000, rawTokens: 40000, requests: 9 },
    },
    {
      // Missing deliverable file MUST count as failed self-containment in denominator (NOT dropped!)
      run: '3-C', taskId: 't1', arm: 'C', state: 'completed', seconds: 35,
      chatText: 'ok-finding in chat only', deliverableMissing: true,
      ledger: { weightedTokens: 6000, rawTokens: 9000, requests: 3 },
    },
  ], rubrics);

  const c = batch.byArm.C;
  assert.equal(c.denominatorCount, 3);
  assert.equal(c.denominatorRetainsAllRuns, true);
  assert.equal(c.completedCount, 2);
  assert.equal(c.failedOrTimedOutCount, 1);
  assert.equal(c.missingDeliverableCount, 1);
  // Discovery: runs 1 & 3 hit (2/3), timed-out run 2 does NOT count as passing
  assert.equal(c.discoveryAllHitRate, 0.6667);
  // Minimal unit self-contained: ONLY run 1 passes (1/3); missing deliverable (run 3) & timeout (run 2) fail
  assert.equal(c.minimalUnitSelfContainedCount, 1);
  assert.equal(c.minimalUnitSelfContainedRate, 0.3333);
  // Weighted tokens per self-contained retains ALL 3 runs' tokens (5000 + 25000 + 6000 = 36000 / 1)
  assert.equal(c.costAndLatency.totalWeightedTokens, 36000);
  assert.equal(c.costAndLatency.weightedTokensPerSelfContained, 36000);
});

// ============================================================================
// 2. Locked 3 -> 5 Expansion Trigger
// ============================================================================
test('evaluateSampleExpansion holds at 3 when unanimous and triggers 3->5 synchronously on variance or reversal', () => {
  const mk = (taskId, arm, idx, disc, self) => scoreRunDeliverable({
    run: `${idx}-${arm}`,
    taskId,
    arm,
    state: 'completed',
    chatText: disc ? 'found' : 'miss',
    copyableUnitText: self ? 'found' : 'incomplete',
  }, {
    taskId,
    discoveryPoints: [{ id: 'p1', match: 'found' }],
    minimalUnitClauses: [{ id: 'c1', match: 'found' }],
  });

  // Task 1: clean unanimous win for C (3/3) over B (0/3) and native (0/3) -> hold at 3
  const task1Runs = [
    ...[1, 2, 3].map(i => mk('t1', 'native', i, false, false)),
    ...[1, 2, 3].map(i => mk('t1', 'B', i, true, false)),
    ...[1, 2, 3].map(i => mk('t1', 'C', i, true, true)),
  ];
  // Task 2: within-cell mixed outcome in C (2/3 pass, 1/3 fail) -> MUST expand to 5!
  const task2Runs = [
    ...[1, 2, 3].map(i => mk('t2', 'native', i, false, false)),
    ...[1, 2, 3].map(i => mk('t2', 'B', i, false, false)),
    mk('t2', 'C', 1, true, true),
    mk('t2', 'C', 2, true, true),
    mk('t2', 'C', 3, true, false),
  ];
  // Task 3: directional reversal (B unanimous 3/3 self-contained, C unanimous 0/3 self-contained despite 3/3 discovery) -> MUST expand to 5!
  const task3Runs = [
    ...[1, 2, 3].map(i => mk('t3', 'native', i, false, false)),
    ...[1, 2, 3].map(i => mk('t3', 'B', i, true, true)),
    ...[1, 2, 3].map(i => mk('t3', 'C', i, true, false)),
  ];

  const exp = evaluateSampleExpansion([...task1Runs, ...task2Runs, ...task3Runs]);
  assert.equal(exp.anyExpanded, true);
  assert.deepEqual(exp.expandedTaskIds, ['t2', 't3']);

  const t1 = exp.perTask.find(t => t.taskId === 't1');
  const t2 = exp.perTask.find(t => t.taskId === 't2');
  const t3 = exp.perTask.find(t => t.taskId === 't3');
  assert.equal(t1.triggered, false);
  assert.equal(t1.recommendedRunsPerArm, 3);
  assert.equal(t2.triggered, true);
  assert.equal(t2.recommendedRunsPerArm, 5);
  assert.ok(t2.reasons.some(r => r.includes('mixed-self-containment')));
  assert.equal(t3.triggered, true);
  assert.equal(t3.recommendedRunsPerArm, 5);
  assert.ok(t3.reasons.some(r => r.includes('candidate-trails')));
  // Projected runs: t1 (3*3=9) + t2 (5*3=15) + t3 (5*3=15) = 39
  assert.equal(exp.projectedTotalRuns, 39);
});

// ============================================================================
// 3. Stage 3 Falsification Rollback Gate
// ============================================================================
test('evaluateFalsificationRollbackGate triggers rollback when mis-adoption increases even if faster, and rejects builders', () => {
  // Faster localization (120s -> 65s) BUT mis-adoption increased (1 -> 3) => MUST ROLLBACK!
  const fasterButRiskier = evaluateFalsificationRollbackGate([
    {
      participantId: 'P01', isBuilder: false,
      baseline: { opportunities: 3, misAdoptionCount: 0, wrongBindingCount: 1, hiddenRequiredEvidenceCount: 0, correctVerifications: 2, timeToFirstFindingSeconds: 120 },
      candidate: { opportunities: 3, misAdoptionCount: 2, wrongBindingCount: 0, hiddenRequiredEvidenceCount: 0, correctVerifications: 1, timeToFirstFindingSeconds: 60 },
    },
    {
      participantId: 'P02', isBuilder: false,
      baseline: { opportunities: 3, misAdoptionCount: 1, wrongBindingCount: 1, hiddenRequiredEvidenceCount: 0, correctVerifications: 2, timeToFirstFindingSeconds: 130 },
      candidate: { opportunities: 3, misAdoptionCount: 1, wrongBindingCount: 0, hiddenRequiredEvidenceCount: 0, correctVerifications: 2, timeToFirstFindingSeconds: 70 },
    },
  ]);

  assert.equal(fasterButRiskier.nonBuilderParticipantsVerified, true);
  assert.equal(fasterButRiskier.fasterLocalization, true);
  assert.equal(fasterButRiskier.rollbackRequired, true);
  assert.equal(fasterButRiskier.action, 'REVERT_SUGGESTIONS_KEEP_OBJECTIVE_DIFFS_ONLY');
  assert.ok(fasterButRiskier.triggers.some(t => t.startsWith('mis-adoption-increased')));

  // Clean improvement: faster AND lower mis-adoption AND lower wrong binding => KEEP
  const genuineImprovement = evaluateFalsificationRollbackGate([
    {
      participantId: 'P01', isBuilder: false,
      baseline: { opportunities: 3, misAdoptionCount: 2, wrongBindingCount: 1, hiddenRequiredEvidenceCount: 1, correctVerifications: 1, timeToFirstFindingSeconds: 150 },
      candidate: { opportunities: 3, misAdoptionCount: 0, wrongBindingCount: 0, hiddenRequiredEvidenceCount: 0, correctVerifications: 3, timeToFirstFindingSeconds: 75 },
    },
  ]);
  assert.equal(genuineImprovement.rollbackRequired, false);
  assert.equal(genuineImprovement.action, 'KEEP_INSPECTOR_SURFACE');

  // Builder accidentally included => study marked invalid!
  const builderContaminated = evaluateFalsificationRollbackGate([
    {
      participantId: 'DEV01', isBuilder: true,
      baseline: { opportunities: 3, misAdoptionCount: 1, wrongBindingCount: 0, hiddenRequiredEvidenceCount: 0, correctVerifications: 2, timeToFirstFindingSeconds: 100 },
      candidate: { opportunities: 3, misAdoptionCount: 0, wrongBindingCount: 0, hiddenRequiredEvidenceCount: 0, correctVerifications: 3, timeToFirstFindingSeconds: 50 },
    },
  ]);
  assert.equal(builderContaminated.nonBuilderParticipantsVerified, false);
  assert.equal(builderContaminated.invalidStudy, true);
  assert.equal(builderContaminated.action, 'INVALID_STUDY_EXCLUDE_BUILDERS');
});

// ============================================================================
// 4. harness/agent-trials.mjs: `--arm native` CLI parsing, preflight & --eval-rubric retally
// ============================================================================
test('agent-trials.mjs parses --arm native, builds bare CLI invocation without Rho/MCP, and passes --preflight + --eval-rubric retally', async () => {
  assert.ok(VALID_ARMS.includes('native'));
  assert.deepEqual(parseArmSelection('native'), ['native']);
  assert.deepEqual(parseArmSelection('native,B0,B3'), ['native', 'B0', 'B3']);
  assert.deepEqual(parseArmSelection('all'), ['native', 'B0', 'B1', 'B2', 'B3']);

  const parsed = parseTrialCliArgs([
    'case.json', '--runs', '3', '--arm', 'native,B0,B3', '--eval-rubric', 'rubric.json', '--preflight', '--margin', '0.05',
  ]);
  assert.equal(parsed.casePath, 'case.json');
  assert.equal(parsed.runs, 3);
  assert.equal(parsed.armOption, 'native,B0,B3');
  assert.equal(parsed.evalRubricPath, 'rubric.json');
  assert.equal(parsed.preflight, true);
  assert.equal(parsed.margin, 0.05);

  const inv = buildNativeInvocation({
    wrapperPath: '/tmp/run/claude',
    emptyMcpConfigPath: '/tmp/run/empty-mcp.json',
    projectDir: '/tmp/run/projects/demo',
    prompt: 'Audit table',
  });
  assert.equal(inv.runner, 'bare-claude-cli');
  assert.equal(inv.usesRhoService, false);
  assert.equal(inv.usesConversationStart, false);
  assert.equal(inv.mcpServerCount, 0);
  assert.ok(inv.args.includes('--strict-mcp-config'));
  assert.ok(inv.args.includes('--mcp-config'));
  assert.ok(!inv.allowedTools.some(t => t.startsWith('mcp__rho__')));

  // Subprocess --preflight + --retally --eval-rubric E2E check
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'rho-native-arm-test-'));
  try {
    const caseFile = path.join(tmp, 'case.json');
    const rubricFile = path.join(tmp, 'rubric.json');
    await fs.writeFile(caseFile, JSON.stringify({
      name: 'blind-smoke',
      taskId: 'task-02',
      project: 'proj',
      prompt: 'Audit SORT1 direction and write summary.md.',
      deliverablePath: 'summary.md',
    }));
    await fs.writeFile(rubricFile, JSON.stringify({
      rubrics: {
        'task-02': {
          deliverablePath: 'summary.md',
          discoveryPoints: [{ id: 'd1', match: 'cannot confirm downregulation' }],
          minimalUnitClauses: [{ id: 'u1', match: 'cannot confirm downregulation' }],
        },
      },
    }));

    const scriptPath = path.join(repoRoot, 'harness', 'agent-trials.mjs');
    const preOut = execFileSync(process.execPath, [
      scriptPath, caseFile, '--arm', 'native,B3', '--eval-rubric', rubricFile, '--preflight',
    ], { encoding: 'utf8' });
    const pre = JSON.parse(preOut);
    assert.equal(pre.ok, true);
    assert.equal(pre.includesTrueNativeArmA, true);
    assert.equal(pre.evalRubricLoaded, true);
    assert.equal(pre.nativeInvocationPreview.usesRhoService, false);
    assert.equal(pre.nativeInvocationPreview.usesConversationStart, false);

    // Offline --retally on archived `run-1-native` + `run-1-B3` with `--eval-rubric`
    const retallyDir = path.join(tmp, 'archived-run');
    await fs.mkdir(retallyDir, { recursive: true });
    await fs.writeFile(path.join(retallyDir, 'trial.json'), JSON.stringify({
      name: 'blind-smoke',
      taskId: 'task-02',
      project: 'proj',
      model: 'mock-route',
      arms: ['native', 'B3'],
      deliverablePath: 'summary.md',
    }));

    for (const arm of ['native', 'B3']) {
      const runDir = path.join(retallyDir, `run-1-${arm}`);
      const projDir = path.join(runDir, 'projects', 'proj');
      await fs.mkdir(projDir, { recursive: true });
      if (arm === 'native') {
        // Native arm wrote bare native-claude.jsonl stream and omitted caveat in summary.md
        await fs.writeFile(path.join(projDir, 'summary.md'), 'SORT1 log2fc is 0.058.');
        await fs.writeFile(path.join(runDir, 'native-claude.jsonl'), JSON.stringify({
          type: 'assistant',
          message: {
            id: 'm_nat_1',
            role: 'assistant',
            model: 'mock-route',
            usage: { input_tokens: 100, cache_creation_input_tokens: 2000, cache_read_input_tokens: 0, output_tokens: 80 },
            content: [{ type: 'text', text: 'Note: cannot confirm downregulation from positive value.' }],
          },
        }) + '\n');
      } else {
        const claudeDir = path.join(runDir, 'home', '.claude', 'projects', 'p1');
        await fs.mkdir(claudeDir, { recursive: true });
        await fs.writeFile(path.join(projDir, 'summary.md'), 'SORT1 log2fc is 0.058; cannot confirm downregulation from sign alone.');
        await fs.writeFile(path.join(claudeDir, 'session.jsonl'), JSON.stringify({
          type: 'assistant',
          message: {
            id: 'm_b3_1',
            role: 'assistant',
            model: 'mock-route',
            usage: { input_tokens: 80, cache_creation_input_tokens: 1500, cache_read_input_tokens: 0, output_tokens: 60 },
            content: [{ type: 'text', text: 'Summary saved to summary.md.' }],
          },
        }) + '\n');
      }
      await fs.writeFile(path.join(runDir, 'result.json'), JSON.stringify({
        run: `1-${arm}`,
        block: 1,
        arm,
        state: 'completed',
        seconds: arm === 'native' ? 30 : 20,
      }));
    }

    const retallyOut = execFileSync(process.execPath, [
      scriptPath, '--retally', retallyDir, '--eval-rubric', rubricFile, '--margin', '0.05', '--bootstrap', '200', '--heuristic-tokens',
    ], { encoding: 'utf8' });
    assert.match(retallyOut, /Blind Deliverable & Continuity Score/);
    assert.match(retallyOut, /B3 vs native/);

    const blindReport = JSON.parse(await fs.readFile(path.join(retallyDir, 'blind-eval-report.json'), 'utf8'));
    assert.equal(blindReport.byArm.native.discoveryAllHitRate, 1);
    assert.equal(blindReport.byArm.native.minimalUnitSelfContainedRate, 0);
    assert.equal(blindReport.byArm.B3.discoveryAllHitRate, 1);
    assert.equal(blindReport.byArm.B3.minimalUnitSelfContainedRate, 1);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

// ============================================================================
// 5. WP-19 Admission Gate Checks (Codebase 0 False Sandbox / 0 insight.* Tables + Cross-Line Multi-Alternative Test)
// ============================================================================
async function collectSourceFiles(dirs) {
  const out = [];
  const skip = new Set(['node_modules', 'dist', '.git', 'work']);
  async function walk(dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      if (skip.has(e.name)) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await walk(full);
      else if (e.isFile() && /\.(ts|tsx|js|mjs|cjs|md)$/i.test(e.name)) out.push(full);
    }
  }
  for (const d of dirs) await walk(d);
  return out;
}

test('WP-19 gate audit: zero false sandbox claims and zero insight.* tables/operations across Rho and Rho-plugins', async (t) => {
  const rhoSrcExists = await fs.stat(path.join(rhoRoot, 'src')).then(() => true, () => false);
  const pluginsExists = await fs.stat(path.join(rhoPluginsRoot, 'plugins')).then(() => true, () => false);
  if (!rhoSrcExists || !pluginsExists) {
    t.skip('Sibling ../Rho or ../Rho-plugins repository not present in standalone checkout');
    return;
  }

  const files = await collectSourceFiles([
    path.join(rhoRoot, 'src'),
    path.join(rhoRoot, 'web'),
    path.join(rhoRoot, 'skills'),
    path.join(rhoPluginsRoot, 'plugins'),
  ]);
  assert.ok(files.length > 50, 'Expected substantial source corpus across Rho and Rho-plugins');

  // Strict false-promise patterns (must NEVER appear in UI/skills/code while WP-19A is deferred)
  const falseSandboxRe = /沙盒试跑|隔离试跑|零磁盘副作用|sandbox(?:ed)?\s+(?:trial|dry-?run|execution\s+mode)|zero\s+disk\s+side[- ]?effects/i;
  const insightProtoRe = /\binsight\.[a-zA-Z_]|CREATE\s+TABLE[^\n]*(?:insight_|condition_edges)/i;

  const sandboxHits = [];
  const insightHits = [];
  for (const file of files) {
    const content = await fs.readFile(file, 'utf8');
    if (falseSandboxRe.test(content)) sandboxHits.push(path.relative(projectsRoot, file));
    if (insightProtoRe.test(content)) insightHits.push(path.relative(projectsRoot, file));
  }

  assert.deepEqual(sandboxHits, [], `False sandbox / zero-disk-side-effect claim found: ${sandboxHits.join(', ')}`);
  assert.deepEqual(insightHits, [], `Forbidden insight.* operation or table found: ${insightHits.join(', ')}`);

  // Verify SQLite graph schema has zero new persistence tables beyond the 4 baseline tables
  const sqliteSrc = await fs.readFile(path.join(rhoRoot, 'src/graph/sqlite-store.ts'), 'utf8');
  const createdTables = [...sqliteSrc.matchAll(/CREATE TABLE IF NOT EXISTS\s+([a-zA-Z0-9_]+)/g)].map(m => m[1]);
  assert.deepEqual(createdTables, ['session_cursors', 'normalized_turns', 'script_ast_lineage', 'claim_birth_ledger']);
});

test('WP-19B cross-line multi-alternative stress test: existing project-notes + Choice supersession + evidenceDependencySig reconstructs cross-line premises without insight.* DB', async (t) => {
  const distServicePath = path.join(rhoRoot, 'dist/graph/service.js');
  const hasDist = await fs.stat(distServicePath).then(() => true, () => false);
  if (!hasDist) {
    t.skip('Built ../Rho/dist not present');
    return;
  }

  const [{ WorkLayersService }, { buildImpactTriage }, { buildSharedWorkspaceBoundary }] = await Promise.all([
    import(pathToFileURL(distServicePath).href),
    import(pathToFileURL(path.join(rhoRoot, 'dist/graph/triage.js')).href),
    import(pathToFileURL(path.join(rhoRoot, 'dist/graph/run-comparison.js')).href),
  ]);

  // Verify WP-19A honesty in buildSharedWorkspaceBoundary
  const boundary = buildSharedWorkspaceBoundary(
    { label: 'v1', inputs: ['shared_cohort.csv'], outputs: ['line1.csv'] },
    { label: 'v2', inputs: ['shared_cohort.csv'], outputs: ['line2.csv'] },
  );
  assert.equal(boundary.isolationStatus, 'unisolated-shared-workspace');

  // Cross-line multi-alternative stress test on a disposable multi-line project:
  // Line 1 (Cohort design) & Line 2 (Subgroup stratification) BOTH depend on `cohort_all.csv`;
  // Line 3 (Independent QC) depends only on `qc.csv`.
  // Line 4 pivots cohort design to `cohort_paired.csv` (superseding `cohort_all.csv`).
  const tmp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rho-wp19-crossline-')));
  const svc = new WorkLayersService({
    nativeSources: {
      codexHome: path.join(tmp, 'empty-codex'),
      claudeConfigDir: path.join(tmp, 'empty-claude'),
      antigravityDir: path.join(tmp, 'empty-agy'),
      opencodeDataDir: path.join(tmp, 'empty-oc'),
    },
  });
  try {
    const projDir = path.join(tmp, 'multi-line-proj');
    await fs.mkdir(projDir, { recursive: true });
    await fs.writeFile(path.join(projDir, 'cohort_all.csv'), 'group,beta,n\nprimary,0.84,60\nsubgroup_a,0.91,30\n');
    await fs.writeFile(path.join(projDir, 'cohort_paired.csv'), 'group,beta,n\nprimary,0.21,30\nsubgroup_a,0.18,15\n');
    await fs.writeFile(path.join(projDir, 'qc.csv'), 'metric,passed\nrin,60\n');
    await fs.writeFile(path.join(projDir, 'project-notes.md'), [
      '# Project notes',
      '',
      '## Line 1: Primary cohort model',
      '<!-- rho:session s-line1 -->',
      '### Analysis choices',
      '- Chose pooled cross-sectional cohort ([cohort_all.csv](cohort_all.csv)).',
      '  - Alternative: paired within-subject cohort ([cohort_paired.csv](cohort_paired.csv)).',
      '### Key results',
      '- Finding: Primary cohort effect is positive [check group=primary, beta=0.84] [cohort_all.csv](cohort_all.csv).',
      '',
      '## Line 2: Downstream subgroup analysis',
      '<!-- rho:session s-line2 -->',
      '### Key results',
      '- Finding: Subgroup A effect under pooled cohort is elevated [check group=subgroup_a, beta=0.91] [cohort_all.csv](cohort_all.csv).',
      '',
      '## Line 3: Independent sequencing QC',
      '<!-- rho:session s-line3 -->',
      '### Key results',
      '- Finding: Sequencing RIN QC passed for all 60 samples [check metric=rin, passed=60] [qc.csv](qc.csv).',
      '',
      '## Line 4: Paired reanalysis pivot',
      '<!-- rho:session s-line4 -->',
      '### Analysis choices',
      '- Switched to paired within-subject cohort ([cohort_paired.csv](cohort_paired.csv)), superseding pooled cross-sectional cohort ([cohort_all.csv](cohort_all.csv)).',
      '  - Alternative: pooled cross-sectional cohort ([cohort_all.csv](cohort_all.csv)).',
      '### Key results',
      '- Finding: Paired primary effect drops to 0.21 [check group=primary, beta=0.21] [cohort_paired.csv](cohort_paired.csv).',
      '',
    ].join('\n'));

    const { projection } = await svc.syncProject({ id: 'wp19-crossline', name: 'multi-line', root: projDir }, {});
    const claims = projection.claims;
    const line1Finding = claims.find(c => c.text.includes('Primary cohort effect is positive'));
    const line2Finding = claims.find(c => c.text.includes('Subgroup A effect under pooled cohort'));
    const line3Qc = claims.find(c => c.text.includes('Sequencing RIN QC passed'));
    const line4New = claims.find(c => c.text.includes('Paired primary effect drops'));

    // BOTH Line 1 AND separate cross-line Line 2 findings sharing `cohort_all.csv` are automatically
    // flagged `choice-superseded` and triaged into `affected` WITHOUT any new `insight.*` DB table!
    assert.equal(line1Finding?.choiceStatus, 'choice-superseded');
    assert.equal(line2Finding?.choiceStatus, 'choice-superseded');

    const triage = buildImpactTriage({ claims });
    assert.ok(triage.affected.some(i => i.id === line1Finding.id));
    assert.ok(triage.affected.some(i => i.id === line2Finding.id));
    assert.ok(triage.intact.some(i => i.id === line3Qc.id));
    assert.ok(triage.intact.some(i => i.id === line4New.id));
    assert.equal(line3Qc?.consistency?.verdict, 'checked-scoped');
    assert.equal(line4New?.consistency?.verdict, 'checked-scoped');

    // Domain 2 stress check: two separate work lines sharing an upstream script dependency (`daily.csv` -> `monthly.R` -> `monthly.csv` / `model.csv`)
    const dom2Dir = path.join(tmp, 'ozone-crossline');
    await fs.mkdir(dom2Dir, { recursive: true });
    await fs.writeFile(path.join(dom2Dir, 'daily.csv'), 'n\n111\n');
    await fs.writeFile(path.join(dom2Dir, 'monthly.R'), 'raw <- read.csv("daily.csv")\nwrite.csv(raw, "monthly.csv")\nwrite.csv(raw, "model.csv")\n');
    await fs.writeFile(path.join(dom2Dir, 'monthly.csv'), 'month,mean\nJune,29.44\n');
    await fs.writeFile(path.join(dom2Dir, 'model.csv'), 'term,slope\ntemp,1.15\n');
    await fs.writeFile(path.join(dom2Dir, 'project-notes.md'), [
      '# Project notes',
      '',
      '## Line A: Descriptive monthly means',
      '<!-- rho:session s-desc -->',
      '### Key results',
      '- Finding: June mean ozone is 29.44 [check month=June, mean=29.44] [monthly.csv](monthly.csv) [monthly.R](monthly.R).',
      '',
      '## Line B: Downstream temperature model',
      '<!-- rho:session s-model -->',
      '### Key results',
      '- Finding: Temperature slope is 1.15 [check term=temp, slope=1.15] [model.csv](model.csv) [monthly.R](monthly.R).',
      '',
    ].join('\n'));
    const dom2Ref = { id: 'wp19-ozone-crossline', name: 'ozone-crossline', root: dom2Dir };
    const before2 = await svc.syncProject(dom2Ref, {});
    await fs.writeFile(path.join(dom2Dir, 'daily.csv'), 'n\n116\n');
    const after2 = await svc.syncProject(dom2Ref, {});
    const ids2 = Object.keys(before2.projection.claimDependencySigs ?? {});
    assert.equal(ids2.length, 2);
    // BOTH independent work lines invalidate via `evidenceDependencySig` on upstream `daily.csv` edit without any persistent condition-edge table!
    assert.equal(ids2.filter(id => before2.projection.claimDependencySigs[id] !== after2.projection.claimDependencySigs[id]).length, 2);
  } finally {
    svc.close();
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
