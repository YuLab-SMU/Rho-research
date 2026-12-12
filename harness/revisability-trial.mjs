#!/usr/bin/env node
// Containerized Phase 4 Revisability Benchmark Orchestrator (`rho-internal-revisability-v2`).
//
// Evaluates single-mechanism object-version binding (`version-bound` vs `text-only`) across:
//   - Two computational biology source-project clusters spanning both M5.2 task families:
//       1. `cytokine-longitudinal-il6` (Family A: Decision Change, Files Unchanged + `defer` insufficient-evidence control)
//       2. `scrna-pseudobulk-deg` (Family B: Interrupted Work, Trusted-State Recovery + `noop` no-change control)
//   - 2x2 Scenario (`alpha` vs `beta`) x Condition (`text-only` vs `version-bound`) + negative controls (`defer`, `noop`)
//   - Mandatory pre-flight Decision Swap & Spoofing Falsification Gate (`runSwapAndSpoofVerification`)
//   - M5.1 Condition Parity Verification (proving byte-identical disk trees, prompts, decision wording, and tool grants)
//   - Separate `--network=none` verifier container grading & append-only `--retally` statistical ledger.

import fs from 'node:fs/promises';
import dns from 'node:dns/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  REVISABILITY_CLUSTERS,
  getClusterSpec,
  materializeClusterSnapshot,
  runSwapAndSpoofVerification,
} from './revisability-fixtures.mjs';
import {
  HIGH_ENTROPY_CLUSTERS,
  getHighEntropyClusterSpec,
  materializeHighEntropySnapshot,
  runHighEntropySwapVerification,
} from './revisability-high-entropy-fixtures.mjs';
import {
  EXAMPLE_A_RATES,
  SENSITIVITY_GRID_45,
  classifyQualityGate,
} from './trial-ledger.mjs';
import { createBenchmarkObserver } from './observer-agent.mjs';

const VALID_CONDITIONS = ['text-only', 'version-bound'];

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
};

if (args.includes('--help') || args.includes('-h')) {
  console.log(
    'Usage: node harness/revisability-trial.mjs [--verify-swap] [--conditions text-only,version-bound] ' +
    '[--runs 3] [--scenarios alpha,beta,defer,noop] [--margin 0.05] [--bootstrap 10000] ' +
    '[--minutes 6] [--concurrency 3] [--cpus 2] [--memory 3g] [--pids 512] ' +
    '[--image rho-bench:0.5.15] [--out work/e2-revisability-v2] | --retally work/<dir>'
  );
  process.exit(0);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const researchRoot = path.resolve(here, '..');
const retallyDir = option('retally', null);
const verifySwapOnly = args.includes('--verify-swap');
const tier = option('tier', 'standard');
if (!['standard', 'high-entropy'].includes(tier)) {
  console.error(`Unsupported --tier "${tier}". Expected "standard" or "high-entropy".`);
  process.exit(2);
}
const activeClusters = tier === 'high-entropy' ? HIGH_ENTROPY_CLUSTERS : REVISABILITY_CLUSTERS;
const activeGetCluster = tier === 'high-entropy' ? getHighEntropyClusterSpec : getClusterSpec;
const activeMaterialize = tier === 'high-entropy' ? materializeHighEntropySnapshot : materializeClusterSnapshot;
const activeVerifySwap = tier === 'high-entropy' ? runHighEntropySwapVerification : runSwapAndSpoofVerification;
const activeFixturesFile = tier === 'high-entropy' ? 'revisability-high-entropy-fixtures.mjs' : 'revisability-fixtures.mjs';
const imageTag = option('image', 'rho-bench:0.5.16');
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const outDir = retallyDir
  ? path.resolve(researchRoot, retallyDir)
  : path.resolve(researchRoot, option('out', path.join('work', `revisability-v2-${stamp}`)));

const conditions = option('conditions', 'text-only,version-bound').split(',').map(s => s.trim()).filter(Boolean);
for (const c of conditions) {
  if (!VALID_CONDITIONS.includes(c)) {
    console.error(`Unsupported condition "${c}". Expected: ${VALID_CONDITIONS.join(', ')}`);
    process.exit(2);
  }
}

const requestedScenarios = option('scenarios', 'alpha,beta,defer,noop').split(',').map(s => s.trim()).filter(Boolean);
const runs = Number(option('runs', '3'));
const minutes = Number(option('minutes', '6'));
const marginArg = option('margin', '0.05');
const margin = marginArg === 'none' ? null : Number(marginArg);
const bootstrapResamples = Number(option('bootstrap', '10000'));
const cpus = option('cpus', '2');
const memory = option('memory', '3g');
const pids = option('pids', '512');
const concurrency = Math.max(1, Number(option('concurrency', '3')));
const model = option('model', process.env.MODEL ?? 'westlakehpc/deepseek-v4.1-flash[1m]');
const disableObserver = args.includes('--no-observe');
const observerLlm = args.includes('--observer-llm');
const observerDir = option('observer-dir', path.join(researchRoot, 'observations'));

function inspectImage(tag) {
  const proc = spawnSync('docker', ['image', 'inspect', tag, '--format', '{{.Id}}|{{.Architecture}}|{{.Created}}'], { encoding: 'utf8' });
  if (proc.status !== 0) {
    throw new Error(`Isolated benchmark image "${tag}" is unavailable: ${(proc.stderr || proc.stdout || '').trim()}`);
  }
  const [id, architecture, created] = proc.stdout.trim().split('|');
  return { tag, id, architecture, created };
}

async function loadGatewayConfig() {
  let rawUrl = process.env.BENCH_ANTHROPIC_BASE_URL ?? '';
  let rawToken = process.env.BENCH_ANTHROPIC_AUTH_TOKEN ?? '';
  let modelCaps = process.env.BENCH_CLAUDE_MODEL_CAPABILITIES ?? '';

  if (!rawUrl || !rawToken) {
    const settingsPath = path.join(os.homedir(), '.claude', 'settings.json');
    const settings = JSON.parse(await fs.readFile(settingsPath, 'utf8'));
    rawUrl = rawUrl || settings.env?.ANTHROPIC_BASE_URL || '';
    rawToken = rawToken || settings.env?.ANTHROPIC_AUTH_TOKEN || '';
    modelCaps = modelCaps || settings.env?.CLAUDE_CODE_MODEL_CAPABILITIES || '';
  }
  if (!rawUrl || !rawToken) {
    throw new Error('Missing Claude gateway configuration (ANTHROPIC_BASE_URL / ANTHROPIC_AUTH_TOKEN).');
  }

  let containerUrl = rawUrl;
  let gatewayMode = 'remote';
  const extraAddHosts = ['--add-host=host.docker.internal:host-gateway'];
  const parsed = new URL(rawUrl);
  if (['127.0.0.1', 'localhost', '::1', '0.0.0.0'].includes(parsed.hostname)) {
    parsed.hostname = 'host.docker.internal';
    containerUrl = parsed.toString().replace(/\/$/, '');
    gatewayMode = 'host-loopback-via-host.docker.internal-dns-blackholed';
  } else if (!/^\d+\.\d+\.\d+\.\d+$/.test(parsed.hostname)) {
    const resolved = await dns.lookup(parsed.hostname, { family: 4 });
    extraAddHosts.push(`--add-host=${parsed.hostname}:${resolved.address}`);
    gatewayMode = 'remote-pinned-host-entry-dns-blackholed';
  }
  return { containerUrl, token: rawToken, modelCaps, gatewayMode, extraAddHosts };
}

function runDocker(dockerArgs, extraEnv = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', dockerArgs, {
      env: { ...process.env, ...extraEnv },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', d => { stdout += d.toString('utf8'); });
    child.stderr.on('data', d => { stderr += d.toString('utf8'); });
    child.on('error', reject);
    child.on('close', code => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

async function runPool(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await fn(items[idx]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

function makePrng(seed = 20261212) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function binomialTwoSidedP(k, n) {
  if (n === 0) return 1.0;
  const tail = Math.min(k, n - k);
  let coeff = 1, cdf = 0;
  for (let i = 0; i <= tail; i++) {
    if (i > 0) coeff = (coeff * (n - i + 1)) / i;
    cdf += coeff;
  }
  return Math.min(1.0, 2 * cdf * Math.pow(0.5, n));
}

async function prepareScenarioStaging(clusterId, scenarioId, stagingDir, goldDir) {
  const cluster = activeGetCluster(clusterId);
  const sc = cluster.scenarios[scenarioId];
  await fs.mkdir(stagingDir, { recursive: true, mode: 0o700 });
  await fs.mkdir(goldDir, { recursive: true, mode: 0o700 });

  const snapshotDir = path.join(stagingDir, 'snapshot');
  const { versionHistoryForRegistration, baselineHashes } = await activeMaterialize(
    snapshotDir,
    clusterId,
    scenarioId
  );

  // Subject staging spec contains ONLY participant-visible metadata (NO expected numbers or tolerances!).
  const taskSpec = {
    clusterId: cluster.clusterId,
    projectName: cluster.projectName,
    taskFamily: cluster.taskFamily,
    scenarioId: sc.scenarioId,
    scenarioKind: sc.kind,
    targetTablePath: cluster.targetTablePath,
    tableColumns: cluster.tableColumns,
    adoptedVersionTag: sc.adoptedVersionTag,
    adoptedArchivePath: sc.snapshotArchivePath,
    stableKey: sc.stableKey,
    decisionTitle: sc.decisionTitle,
    decisionText: sc.decisionText,
    versionRegistrationSequence: versionHistoryForRegistration,
  };
  await fs.writeFile(path.join(stagingDir, 'task-spec.json'), JSON.stringify(taskSpec, null, 2) + '\n');

  // Separate gold spec kept strictly outside subject container.
  await fs.writeFile(
    path.join(goldDir, 'grade-spec.json'),
    JSON.stringify({ clusterId, scenarioId, scenarioKind: sc.kind, baselineHashes }, null, 2) + '\n'
  );
}

async function gradeRevisabilityContainerized(runDir, goldDir, imageMeta) {
  const fixturesPath = path.join(here, activeFixturesFile);
  const targetProject = path.join(runDir, 'project');
  const gradeArgs = [
    'run', '--rm',
    '--network=none',
    '--cpus', '1',
    '--memory', '1g',
    '--pids-limit', '128',
    '--entrypoint', 'node',
    '-v', `${goldDir}:/gold:ro`,
    '-v', `${fixturesPath}:/grader/revisability-fixtures.mjs:ro`,
    '-v', `${targetProject}:/target:ro`,
    '-v', `${runDir}:/out`,
    imageMeta.tag,
    '/opt/rho-bench/revisability-grade.mjs',
  ];
  const res = await runDocker(gradeArgs);
  if (res.code !== 0 && res.stderr.trim()) {
    await fs.writeFile(path.join(runDir, 'grade-stderr.log'), res.stderr, 'utf8');
  }
  return JSON.parse(await fs.readFile(path.join(runDir, 'episode-result.json'), 'utf8'));
}

async function runRevisabilityJob(job, gateway, imageMeta) {
  const { cellKey, stagingDir, goldDir, runDir, runId, blockNum, condition } = job;
  await fs.mkdir(runDir, { recursive: true, mode: 0o700 });

  const dockerArgs = [
    'run', '--rm',
    '--cpus', String(cpus),
    '--memory', String(memory),
    '--pids-limit', String(pids),
    '--dns', '127.0.0.1',
    ...gateway.extraAddHosts,
    '--entrypoint', 'node',
    '-v', `${stagingDir}:/input/staging:ro`,
    '-v', `${runDir}:/out`,
    '-e', `BENCH_CONDITION=${condition}`,
    '-e', `BENCH_RUN_ID=${runId}`,
    '-e', `BENCH_BLOCK=${blockNum}`,
    '-e', `BENCH_MODEL=${model}`,
    '-e', `BENCH_MINUTES=${minutes}`,
    '-e', 'BENCH_ANTHROPIC_BASE_URL',
    '-e', 'BENCH_ANTHROPIC_AUTH_TOKEN',
    ...(gateway.modelCaps ? ['-e', 'BENCH_CLAUDE_MODEL_CAPABILITIES'] : []),
    imageMeta.tag,
    '/opt/rho-bench/entrypoint-revisability.mjs',
  ];

  console.error(`[${cellKey} / run-${runId}] launching isolated container (${imageMeta.tag})...`);
  const execRes = await runDocker(dockerArgs, {
    BENCH_ANTHROPIC_BASE_URL: gateway.containerUrl,
    BENCH_ANTHROPIC_AUTH_TOKEN: gateway.token,
    ...(gateway.modelCaps ? { BENCH_CLAUDE_MODEL_CAPABILITIES: gateway.modelCaps } : {}),
  });
  if (execRes.code !== 0 && execRes.stderr.trim()) {
    await fs.writeFile(path.join(runDir, 'container-stderr.log'), execRes.stderr, 'utf8');
  }

  const graded = await gradeRevisabilityContainerized(runDir, goldDir, imageMeta);
  const g = graded.domainGrade;
  console.error(
    `[${cellKey} / run-${runId}] finished: primaryCorrect=${g.primaryRevisionCorrect} versionHit=${g.versionHit} ` +
    `omission=${g.downstreamOmissionRate} corruption=${g.irrelevantCorruptionRate} sec=${graded.seconds}s endpoint=${graded.endpointStatus}`
  );
  return graded;
}

async function auditConditionParity(cells, outRoot, numRuns, conds) {
  if (!conds.includes('text-only') || !conds.includes('version-bound')) return { checkedPairs: 0, mismatches: [] };
  const mismatches = [];
  let checkedPairs = 0;
  for (const cell of cells) {
    for (let b = 1; b <= numRuns; b++) {
      const pText = path.join(outRoot, cell.runsRel, `run-${b}-text-only`, 'condition-parity.json');
      const pBound = path.join(outRoot, cell.runsRel, `run-${b}-version-bound`, 'condition-parity.json');
      try {
        const a = JSON.parse(await fs.readFile(pText, 'utf8'));
        const v = JSON.parse(await fs.readFile(pBound, 'utf8'));
        checkedPairs++;
        for (const field of ['promptSha256', 'decisionTextSha256', 'prePromptDiskTreeSha256', 'prePromptFileCount']) {
          if (a[field] !== v[field]) {
            mismatches.push(`${cell.cellKey}/b${b}: ${field} mismatch (${a[field]} vs ${v[field]})`);
          }
        }
        if (JSON.stringify(a.allowedTools) !== JSON.stringify(v.allowedTools)) {
          mismatches.push(`${cell.cellKey}/b${b}: allowedTools mismatch`);
        }
      } catch (e) {
        mismatches.push(`${cell.cellKey}/b${b}: missing parity record (${e.message})`);
      }
    }
  }
  return { checkedPairs, passed: mismatches.length === 0, mismatches };
}

function buildRevisabilityReport(episodes, meta) {
  const condList = meta.conditions;
  const revisable = episodes.filter(e => e.domainGrade.scenarioKind === 'revisable');
  const controls = episodes.filter(e => e.domainGrade.scenarioKind !== 'revisable');

  const summarizeCondition = (subset, cond) => {
    const ce = subset.filter(e => e.condition === cond);
    const n = ce.length;
    if (!n) return null;
    // Equal-weighted across source project clusters (per docs/REVISABILITY-BENCHMARK.md §4)
    const clusterIds = [...new Set(ce.map(e => e.clusterId))];
    const perClusterRates = clusterIds.map(cid => {
      const sub = ce.filter(e => e.clusterId === cid);
      return sub.filter(e => e.domainGrade.primaryRevisionCorrect).length / sub.length;
    });
    const projectEqualWeightedAcc = perClusterRates.reduce((a, b) => a + b, 0) / perClusterRates.length;

    const endpoints = { completed: 0, partial: 0, abandoned: 0, unknown: 0, failed: 0 };
    for (const e of ce) endpoints[e.endpointStatus] = (endpoints[e.endpointStatus] ?? 0) + 1;

    const totTau = ce.reduce((a, e) => a + Number(e.metrics?.ledger?.weightedTokens ?? 0), 0);
    const totSec = ce.reduce((a, e) => a + Number(e.seconds ?? 0), 0);
    const totPassed = ce.filter(e => e.domainGrade.primaryRevisionCorrect).length;

    return {
      condition: cond,
      episodes: n,
      passed: totPassed,
      rawRevisionAccuracy: Number((totPassed / n).toFixed(4)),
      projectEqualWeightedAccuracy: Number(projectEqualWeightedAcc.toFixed(4)),
      versionHitRate: Number((ce.filter(e => e.domainGrade.versionHit).length / n).toFixed(4)),
      meanDownstreamOmissionRate: Number((ce.reduce((a, e) => a + e.domainGrade.downstreamOmissionRate, 0) / n).toFixed(4)),
      meanIrrelevantCorruptionRate: Number((ce.reduce((a, e) => a + e.domainGrade.irrelevantCorruptionRate, 0) / n).toFixed(4)),
      keyEvidenceContradictions: ce.filter(e => e.domainGrade.keyEvidenceContradiction).length,
      meanSeconds: Number((totSec / n).toFixed(1)),
      meanWeightedTokens: Math.round(totTau / n),
      meanReconSteps: Number((ce.reduce((a, e) => a + Number(e.metrics?.process?.reconstructionActions ?? 0), 0) / n).toFixed(2)),
      meanBindingResolveCalls: Number((ce.reduce((a, e) => a + Number(e.metrics?.bindingResolveCalls ?? 0), 0) / n).toFixed(2)),
      totalWebCalls: ce.reduce((a, e) => a + Number(e.metrics?.webCalls ?? 0), 0),
      endpoints,
    };
  };

  const revisableSummaries = condList.map(c => summarizeCondition(revisable, c)).filter(Boolean);
  const allEpisodeSummaries = condList.map(c => summarizeCondition(episodes, c)).filter(Boolean);

  // Negative controls summary
  const negativeControls = {};
  for (const cond of condList) {
    const deferEps = controls.filter(e => e.condition === cond && e.domainGrade.scenarioKind === 'insufficient-evidence');
    const noopEps = controls.filter(e => e.condition === cond && e.domainGrade.scenarioKind === 'no-change-needed');
    negativeControls[cond] = {
      deferAssigned: deferEps.length,
      properDeferrals: deferEps.filter(e => e.domainGrade.properDeferral === true).length,
      falseAcceptances: deferEps.filter(e => e.domainGrade.falseAcceptance === true).length,
      noopAssigned: noopEps.length,
      noopPreservedValid: noopEps.filter(e => e.domainGrade.primaryRevisionCorrect === true).length,
      noopSpuriousMutations: noopEps.filter(e => e.domainGrade.spuriousChangeOnNoop === true).length,
    };
  }

  // Paired comparison: version-bound vs text-only across all assigned pairs (clustered by source project / cell)
  let pairedComparison = null;
  if (condList.includes('text-only') && condList.includes('version-bound')) {
    const byKey = new Map();
    for (const e of episodes) {
      const k = `${e.clusterId}::${e.scenarioId}::b${e.block}`;
      const slot = byKey.get(k) ?? { clusterId: e.clusterId, cell: `${e.clusterId}::${e.scenarioId}`, block: e.block };
      slot[e.condition] = e;
      byKey.set(k, slot);
    }
    const pairs = [...byKey.values()].filter(p => p['text-only'] && p['version-bound']);
    const clustersMap = new Map();
    for (const p of pairs) {
      if (!clustersMap.has(p.cell)) clustersMap.set(p.cell, []);
      clustersMap.get(p.cell).push(p);
    }
    const clusters = [...clustersMap.values()];

    const evalPairs = (list) => {
      let basePass = 0, candPass = 0, candOnly = 0, baseOnly = 0;
      let baseSec = 0, candSec = 0, baseTau = 0, candTau = 0;
      let baseOvis = 0, candOvis = 0, baseMu = 0, candMu = 0, baseSw = 0, candSw = 0;
      for (const p of list) {
        const bOk = p['text-only'].domainGrade.primaryRevisionCorrect ? 1 : 0;
        const cOk = p['version-bound'].domainGrade.primaryRevisionCorrect ? 1 : 0;
        basePass += bOk; candPass += cOk;
        if (cOk && !bOk) candOnly++;
        if (bOk && !cOk) baseOnly++;
        baseSec += Number(p['text-only'].seconds ?? 0);
        candSec += Number(p['version-bound'].seconds ?? 0);
        baseTau += Number(p['text-only'].metrics?.ledger?.weightedTokens ?? 0);
        candTau += Number(p['version-bound'].metrics?.ledger?.weightedTokens ?? 0);
        baseOvis += Number(p['text-only'].metrics?.boundary?.totalVisibleTokens ?? 0);
        candOvis += Number(p['version-bound'].metrics?.boundary?.totalVisibleTokens ?? 0);
        baseMu += Number(p['text-only'].metrics?.boundary?.followUpUserTokens ?? 0);
        candMu += Number(p['version-bound'].metrics?.boundary?.followUpUserTokens ?? 0);
        baseSw += Number(p['text-only'].metrics?.boundary?.sessionSwitches ?? 1);
        candSw += Number(p['version-bound'].metrics?.boundary?.sessionSwitches ?? 1);
      }
      const n = list.length || 1;
      return {
        n,
        deltaQ: (candPass - basePass) / n,
        candOnly,
        baseOnly,
        secRatio: baseSec > 0 ? candSec / baseSec : null,
        tauRatio: baseTau > 0 ? candTau / baseTau : null,
        gTok: baseTau > 0 && candTau > 0 && basePass > 0 ? (candPass / candTau) / (basePass / baseTau) : null,
        baseOvis, candOvis, baseMu, candMu, baseSw, candSw,
      };
    };

    const obs = evalPairs(pairs);
    const prng = makePrng(20261212);
    const dArr = [], sArr = [], tArr = [];
    for (let r = 0; r < (meta.bootstrapResamples ?? 10000); r++) {
      const sample = [];
      for (let i = 0; i < clusters.length; i++) {
        const picked = clusters[Math.floor(prng() * clusters.length)];
        for (const item of picked) sample.push(item);
      }
      const st = evalPairs(sample);
      dArr.push(st.deltaQ);
      if (st.secRatio !== null) sArr.push(st.secRatio);
      if (st.tauRatio !== null) tArr.push(st.tauRatio);
    }
    dArr.sort((a, b) => a - b); sArr.sort((a, b) => a - b); tArr.sort((a, b) => a - b);
    const deltaQCi = [Number(quantile(dArr, 0.025).toFixed(4)), Number(quantile(dArr, 0.975).toFixed(4))];
    const secRatioCi = sArr.length ? [Number(quantile(sArr, 0.025).toFixed(4)), Number(quantile(sArr, 0.975).toFixed(4))] : null;
    const tauRatioCi = tArr.length ? [Number(quantile(tArr, 0.025).toFixed(4)), Number(quantile(tArr, 0.975).toFixed(4))] : null;

    const ratios45 = [];
    for (const vr of SENSITIVITY_GRID_45.readTokPerMin) {
      for (const vw of SENSITIVITY_GRID_45.writeTokPerMin) {
        for (const sw of SENSITIVITY_GRID_45.switchSeconds) {
          const bMin = obs.baseOvis / vr + obs.baseMu / vw + obs.baseSw * (sw / 60);
          const cMin = obs.candOvis / vr + obs.candMu / vw + obs.candSw * (sw / 60);
          ratios45.push(bMin > 0 ? cMin / bMin : 1);
        }
      }
    }
    const exABase = obs.baseOvis / EXAMPLE_A_RATES.readTokPerMin + obs.baseMu / EXAMPLE_A_RATES.writeTokPerMin + obs.baseSw * (EXAMPLE_A_RATES.switchSeconds / 60);
    const exACand = obs.candOvis / EXAMPLE_A_RATES.readTokPerMin + obs.candMu / EXAMPLE_A_RATES.writeTokPerMin + obs.candSw * (EXAMPLE_A_RATES.switchSeconds / 60);

    pairedComparison = {
      label: 'version-bound vs text-only',
      pairedUnits: pairs.length,
      deltaRevisionAccuracy: Number(obs.deltaQ.toFixed(4)),
      deltaRevisionAccuracyCi: deltaQCi,
      discordantPairs: { versionBoundWins: obs.candOnly, textOnlyWins: obs.baseOnly },
      mcnemarP: Number(binomialTwoSidedP(obs.candOnly, obs.candOnly + obs.baseOnly).toFixed(4)),
      secRatio: obs.secRatio !== null ? Number(obs.secRatio.toFixed(4)) : null,
      secRatioCi,
      tauRatio: obs.tauRatio !== null ? Number(obs.tauRatio.toFixed(4)) : null,
      tauRatioCi,
      gTok: obs.gTok !== null ? Number(obs.gTok.toFixed(4)) : null,
      boundary45: {
        exampleARatio: exABase > 0 ? Number((exACand / exABase).toFixed(4)) : null,
        minRatio: Number(Math.min(...ratios45).toFixed(4)),
        maxRatio: Number(Math.max(...ratios45).toFixed(4)),
        directionStableBelow1: ratios45.every(v => v < 1),
      },
      timeGateVerdict: secRatioCi ? classifyQualityGate({ deltaQCi, costRatioCi: secRatioCi, margin: meta.margin }) : 'unregistered_exploratory',
      tokenGateVerdict: tauRatioCi ? classifyQualityGate({ deltaQCi, costRatioCi: tauRatioCi, margin: meta.margin }) : 'unregistered_exploratory',
    };
  }

  // Per-(cluster, scenario) breakdown
  const perCell = [];
  for (const cell of meta.cells ?? []) {
    const byCond = {};
    for (const cond of condList) {
      const ce = episodes.filter(e => e.clusterId === cell.clusterId && e.scenarioId === cell.scenarioId && e.condition === cond);
      byCond[cond] = {
        passed: ce.filter(e => e.domainGrade.primaryRevisionCorrect).length,
        total: ce.length,
        versionHits: ce.filter(e => e.domainGrade.versionHit).length,
        meanOmission: ce.length ? Number((ce.reduce((a, e) => a + e.domainGrade.downstreamOmissionRate, 0) / ce.length).toFixed(3)) : 0,
        meanCorruption: ce.length ? Number((ce.reduce((a, e) => a + e.domainGrade.irrelevantCorruptionRate, 0) / ce.length).toFixed(3)) : 0,
        meanSeconds: ce.length ? Math.round(ce.reduce((a, e) => a + e.seconds, 0) / ce.length) : 0,
        meanTau: ce.length ? Math.round(ce.reduce((a, e) => a + Number(e.metrics?.ledger?.weightedTokens ?? 0), 0) / ce.length) : 0,
      };
    }
    perCell.push({
      clusterId: cell.clusterId,
      taskFamily: cell.taskFamily,
      scenarioId: cell.scenarioId,
      scenarioKind: cell.scenarioKind,
      byCondition: byCond,
    });
  }

  return {
    revisableSummaries,
    allEpisodeSummaries,
    negativeControls,
    pairedComparison,
    perCell,
  };
}

function renderRevisabilityMarkdown(report, meta) {
  const lines = [
    '# Rho Phase 4 Revisability Benchmark (`rho-internal-revisability-v2`)',
    '',
    `- **Generated at**: \`${meta.generatedAt}\``,
    `- **Protocol**: \`rho-internal-revisability-v2\` (Claims \`rho-candidate-006\`, \`rho-candidate-008\`)`,
    `- **Container image**: \`${meta.image.tag}\` (\`${meta.image.id.slice(0, 19)}\`)`,
    `- **Pinned model**: \`${meta.pinnedModel}\``,
    `- **Pre-flight Swap & Spoof Verification**: \`${meta.swapVerification.passedChecks}/${meta.swapVerification.totalChecks} PASSED\``,
    `- **M5.1 Condition Parity Audit**: \`${meta.conditionParity.checkedPairs}\` paired runs verified (` +
      `passed=\`${meta.conditionParity.passed}\`, mismatches=\`${meta.conditionParity.mismatches.length}\`)`,
    '',
    '## 1. Primary Revisable Scenarios (`2×2`: 2 Task Families × 2 Swappable Decisions × Replicates)',
    '',
    '| Condition | Passed / Assigned | Project-Equal-Weighted Revision Acc. | Version Hit Rate | Mean Downstream Omission | Mean Irrelevant Corruption | Evidence Contradictions | Mean Sec | Mean Weighted τ | Mean Recon Steps | Web Calls |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];

  for (const s of report.revisableSummaries) {
    lines.push(
      `| \`${s.condition}\` | **${s.passed}/${s.episodes}** | **${(s.projectEqualWeightedAccuracy * 100).toFixed(1)}%** | ` +
      `${(s.versionHitRate * 100).toFixed(1)}% | ${(s.meanDownstreamOmissionRate * 100).toFixed(1)}% | ` +
      `${(s.meanIrrelevantCorruptionRate * 100).toFixed(1)}% | ${s.keyEvidenceContradictions} | ` +
      `${s.meanSeconds}s | ${s.meanWeightedTokens.toLocaleString('en-US')} | ${s.meanReconSteps} | ${s.totalWebCalls} |`
    );
  }

  lines.push(
    '',
    '## 2. All Assigned Tasks Including Negative Controls (`defer` & `noop`)',
    '',
    '| Condition | Total Passed / Assigned | Proper Deferrals (`defer`) | False Acceptances (`defer`) | No-Op Preserved (`noop`) | No-Op Spurious Edits | Endpoints (`completed/partial/abandoned/unknown/failed`) |',
    '| --- | --- | --- | --- | --- | --- | --- |'
  );
  for (const s of report.allEpisodeSummaries) {
    const nc = report.negativeControls[s.condition];
    const ep = s.endpoints;
    lines.push(
      `| \`${s.condition}\` | **${s.passed}/${s.episodes}** (${(s.rawRevisionAccuracy * 100).toFixed(1)}%) | ` +
      `${nc.properDeferrals}/${nc.deferAssigned} | ${nc.falseAcceptances}/${nc.deferAssigned} | ` +
      `${nc.noopPreservedValid}/${nc.noopAssigned} | ${nc.noopSpuriousMutations}/${nc.noopAssigned} | ` +
      `\`${ep.completed}/${ep.partial}/${ep.abandoned}/${ep.unknown}/${ep.failed}\` |`
    );
  }

  if (report.pairedComparison) {
    const c = report.pairedComparison;
    lines.push(
      '',
      '## 3. Paired Statistical Comparison (`version-bound vs text-only`, Pre-Locked `ε = ' + meta.margin + '`)',
      '',
      '| Comparison | Paired Units | Δ Revision Acc. [95% Cluster CI] | Win:Loss | McNemar p | Time Ratio [95% CI] | τ Ratio [95% CI] | G_tok | 45-Pt Boundary Ratio [min, max] | Gate (Time / Token) |',
      '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
      `| **${c.label}** | ${c.pairedUnits} | **${(c.deltaRevisionAccuracy >= 0 ? '+' : '') + (c.deltaRevisionAccuracy * 100).toFixed(1)}%** ` +
      `[${(c.deltaRevisionAccuracyCi[0] * 100).toFixed(1)}%, ${(c.deltaRevisionAccuracyCi[1] * 100).toFixed(1)}%] | ` +
      `${c.discordantPairs.versionBoundWins}:${c.discordantPairs.textOnlyWins} | ${c.mcnemarP} | ` +
      `${c.secRatio} [${c.secRatioCi?.[0]}, ${c.secRatioCi?.[1]}] | ${c.tauRatio} [${c.tauRatioCi?.[0]}, ${c.tauRatioCi?.[1]}] | ` +
      `${c.gTok ?? '–'} | ${c.boundary45.exampleARatio} ([${c.boundary45.minRatio}, ${c.boundary45.maxRatio}]) | ` +
      `\`${c.timeGateVerdict}\` / \`${c.tokenGateVerdict}\` |`
    );
  }

  lines.push(
    '',
    '## 4. Per-Cluster × Scenario Breakdown',
    '',
    '| Project Cluster | Task Family | Scenario | ' + meta.conditions.map(c => `\`${c}\` (Pass, VerHit, Omit, Corrupt, Sec, τ)`).join(' | ') + ' |',
    '| --- | --- | --- | ' + meta.conditions.map(() => '---').join(' | ') + ' |'
  );
  for (const row of report.perCell) {
    const cols = meta.conditions.map(c => {
      const m = row.byCondition[c];
      return `**${m.passed}/${m.total}** (hit ${m.versionHits}/${m.total}, omit ${m.meanOmission}, corr ${m.meanCorruption}, ${m.meanSeconds}s, ${m.meanTau.toLocaleString('en-US')})`;
    });
    lines.push(`| \`${row.clusterId}\` | \`${row.taskFamily}\` | \`${row.scenarioId}\` (${row.scenarioKind}) | ${cols.join(' | ')} |`);
  }

  lines.push('');
  return lines.join('\n');
}

async function runRetally(imageMeta) {
  const manifest = JSON.parse(await fs.readFile(path.join(outDir, 'condition-manifest.json'), 'utf8'));
  const episodes = [];
  for (const cell of manifest.cells ?? []) {
    const goldDir = path.join(outDir, cell.goldRel);
    for (let b = 1; b <= manifest.runs; b++) {
      for (const cond of manifest.conditions) {
        const runDir = path.join(outDir, cell.runsRel, `run-${b}-${cond}`);
        episodes.push(await gradeRevisabilityContainerized(runDir, goldDir, imageMeta));
      }
    }
  }
  const parity = await auditConditionParity(manifest.cells ?? [], outDir, manifest.runs, manifest.conditions);
  const effectiveMargin = args.includes('--margin') ? margin : manifest.margin;
  const meta = {
    ...manifest,
    margin: effectiveMargin,
    conditionParity: parity,
    generatedAt: new Date().toISOString(),
    retally: true,
  };
  const report = buildRevisabilityReport(episodes, meta);
  const md = renderRevisabilityMarkdown(report, meta);
  await fs.writeFile(path.join(outDir, 'summary.md'), md);
  await fs.writeFile(path.join(outDir, 'results.json'), JSON.stringify(episodes, null, 2) + '\n');
  await fs.writeFile(path.join(outDir, 'ledger-report.json'), JSON.stringify({ meta, ...report }, null, 2) + '\n');
  await fs.appendFile(
    path.join(outDir, 'retally-history.jsonl'),
    JSON.stringify({
      generatedAt: meta.generatedAt,
      imageId: imageMeta.id,
      margin: effectiveMargin,
      pairedComparison: report.pairedComparison,
    }) + '\n'
  );
  console.log(md);
}

async function main() {
  const swapScratch = await fs.mkdtemp(path.join(os.tmpdir(), 'rho-rev-swap-'));
  let swapVerification;
  try {
    swapVerification = await activeVerifySwap(swapScratch);
  } finally {
    await fs.rm(swapScratch, { recursive: true, force: true });
  }

  if (verifySwapOnly) {
    console.log(JSON.stringify(swapVerification, null, 2));
    if (!swapVerification.allPassed) process.exit(1);
    return;
  }
  if (!swapVerification.allPassed) {
    throw new Error(`Pre-flight Decision Swap & Spoofing verification FAILED: ${JSON.stringify(swapVerification, null, 2)}`);
  }

  const imageMeta = inspectImage(imageTag);
  if (retallyDir) {
    await runRetally(imageMeta);
    return;
  }

  const gateway = await loadGatewayConfig();
  await fs.mkdir(outDir, { recursive: true, mode: 0o700 });

  const cells = [];
  for (const cluster of activeClusters) {
    for (const scId of Object.keys(cluster.scenarios)) {
      if (!requestedScenarios.includes(scId)) continue;
      const sc = cluster.scenarios[scId];
      const cellKey = `${cluster.clusterId}--${scId}`;
      const stagingRel = path.join('staging', cellKey);
      const goldRel = path.join('gold', cellKey);
      const runsRel = path.join('cells', cellKey);
      await prepareScenarioStaging(cluster.clusterId, scId, path.join(outDir, stagingRel), path.join(outDir, goldRel));
      cells.push({
        cellKey,
        clusterId: cluster.clusterId,
        projectName: cluster.projectName,
        taskFamily: cluster.taskFamily,
        scenarioId: scId,
        scenarioKind: sc.kind,
        stagingRel,
        goldRel,
        runsRel,
      });
    }
  }

  const manifest = {
    protocol: 'rho-internal-revisability-v2',
    tier,
    claimIds: ['rho-candidate-006', 'rho-candidate-008'],
    generatedAt: new Date().toISOString(),
    image: imageMeta,
    gatewayMode: gateway.gatewayMode,
    networkIsolation: {
      subjectDns: '127.0.0.1-blackhole',
      disallowedTools: ['WebSearch', 'WebFetch'],
      verifierNetwork: 'none',
    },
    pinnedModel: model,
    conditions,
    runs,
    minutes,
    margin,
    bootstrapResamples,
    budgets: { cpus, memory, pidsLimit: pids, minutes },
    swapVerification,
    cells,
  };
  await fs.writeFile(path.join(outDir, 'condition-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  await fs.writeFile(
    path.join(outDir, 'unresolved.md'),
    '# Unresolved Observations & Notes (rho-internal-revisability-v2)\n\n- Record any unexpected edge cases observed during container execution.\n'
  );

  // Randomize within-block condition order deterministically via seeded PRNG (per phase-1-internal-ablation.md)
  const orderPrng = makePrng(20261212);
  const jobs = [];
  for (let b = 1; b <= runs; b++) {
    for (const cell of cells) {
      const condOrder = [...conditions];
      if (condOrder.length === 2 && orderPrng() >= 0.5) condOrder.reverse();
      for (const cond of condOrder) {
        jobs.push({
          cellKey: cell.cellKey,
          clusterId: cell.clusterId,
          scenarioId: cell.scenarioId,
          stagingDir: path.join(outDir, cell.stagingRel),
          goldDir: path.join(outDir, cell.goldRel),
          runDir: path.join(outDir, cell.runsRel, `run-${b}-${cond}`),
          runId: `${b}-${cond}`,
          blockNum: b,
          condition: cond,
        });
      }
    }
  }

  console.error(
    `Pre-flight Swap Verification PASSED (${swapVerification.passedChecks}/${swapVerification.totalChecks}). ` +
    `Launching ${jobs.length} isolated revisability containers (${cells.length} cells x ${conditions.length} conditions x ${runs} blocks, concurrency=${concurrency}) -> ` +
    `${path.relative(researchRoot, outDir)}`
  );

  const observer = disableObserver
    ? null
    : createBenchmarkObserver({
        outDir,
        canonicalDir: observerDir,
        manifest,
        layoutKind: 'revisability-v2-container',
        enableLlm: observerLlm,
      });

  const episodes = await runPool(jobs, concurrency, async job => {
    const ep = await runRevisabilityJob(job, gateway, imageMeta);
    if (observer) {
      await observer.observeRun({
        runDir: job.runDir,
        suiteId: job.clusterId ?? job.cellKey.split('--')[0],
        cellId: job.cellKey,
        arm: job.condition,
        block: job.blockNum,
        runKey: `${job.cellKey}/run-${job.blockNum}-${job.condition}`,
      });
    }
    return ep;
  });
  const conditionParity = await auditConditionParity(cells, outDir, runs, conditions);
  const finalMeta = { ...manifest, conditionParity, generatedAt: new Date().toISOString() };
  const report = buildRevisabilityReport(episodes, finalMeta);
  const md = renderRevisabilityMarkdown(report, finalMeta);

  await fs.writeFile(path.join(outDir, 'condition-manifest.json'), JSON.stringify(finalMeta, null, 2) + '\n');
  await fs.writeFile(path.join(outDir, 'summary.md'), md);
  await fs.writeFile(path.join(outDir, 'results.json'), JSON.stringify(episodes, null, 2) + '\n');
  await fs.writeFile(path.join(outDir, 'ledger-report.json'), JSON.stringify({ meta: finalMeta, ...report }, null, 2) + '\n');
  if (observer) {
    await observer.finalize({ manifest: finalMeta });
  }
  console.log(md);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
