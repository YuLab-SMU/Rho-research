#!/usr/bin/env node
// Containerized E3 Four-Class Fault Injection Recovery Matrix Orchestrator (`rho-e3-fault-recovery-v1`).
//
// Evaluates `baseline` (standalone CLI without Rho/Rho-core protections) vs `rho-protected`
// (full Rho@0.5.16 + Rho-core contract) across:
//   - 4 independent computational biology tasks (`pk-clearance-nonlinear`, `elisa-dose-response`,
//     `metagenome-alpha-div`, `survival-km-stratified`)
//   - 4 single-event fault classes (`lost-acknowledgement`, `partial-output`,
//     `concurrent-edit`, `session-boundary`)
//   - Mandatory 36-check pre-flight falsification gate (`runE3PreFlightVerification`)
//   - Separate `--network=none` deterministic verifier container (`e3-grade.mjs`)
//   - Paired task-clustered 10,000-resample Bootstrap CIs, McNemar + Wilcoxon (Holm-Bonferroni),
//     append-only `--retally`, and real-time Observer telemetry.

import fs from 'node:fs/promises';
import dns from 'node:dns/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  E3_FAULT_CLASSES,
  E3_TASKS,
  runE3PreFlightVerification,
} from './e3-fault-fixtures.mjs';
import {
  EXAMPLE_A_RATES,
  SENSITIVITY_GRID_45,
  attentionMinutesAt,
  classifyQualityGate,
} from './trial-ledger.mjs';
import { createBenchmarkObserver } from './observer-agent.mjs';

const VALID_ARMS = ['baseline', 'rho-protected'];

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
};

if (args.includes('--help') || args.includes('-h')) {
  console.log(
    'Usage: node harness/e3-fault-trial.mjs [--verify-preflight] [--arms baseline,rho-protected] ' +
    '[--tasks pk-clearance-nonlinear,elisa-dose-response,metagenome-alpha-div,survival-km-stratified] ' +
    '[--faults lost-acknowledgement,partial-output,concurrent-edit,session-boundary] ' +
    '[--runs 3] [--margin 0.05] [--bootstrap 10000] [--minutes 6] [--concurrency 4] ' +
    '[--cpus 2] [--memory 3g] [--pids 512] [--image rho-bench:0.5.16] ' +
    '[--model ROUTE] [--out work/e3-fault-matrix] | --retally work/<dir>'
  );
  process.exit(0);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const researchRoot = path.resolve(here, '..');
const retallyDir = option('retally', null);
const verifyPreflightOnly = args.includes('--verify-preflight');
const imageTag = option('image', 'rho-bench:0.5.16');
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const outDir = retallyDir
  ? path.resolve(researchRoot, retallyDir)
  : path.resolve(researchRoot, option('out', path.join('work', `e3-fault-matrix-${stamp}`)));

const arms = option('arms', 'baseline,rho-protected').split(',').map(s => s.trim()).filter(Boolean);
for (const a of arms) {
  if (!VALID_ARMS.includes(a)) {
    console.error(`Unsupported arm "${a}". Expected: ${VALID_ARMS.join(', ')}`);
    process.exit(2);
  }
}

const requestedTasks = option('tasks', E3_TASKS.map(t => t.taskId).join(',')).split(',').map(s => s.trim()).filter(Boolean);
const requestedFaults = option('faults', E3_FAULT_CLASSES.join(',')).split(',').map(s => s.trim()).filter(Boolean);
const runs = Number(option('runs', '3'));
const minutes = Number(option('minutes', '6'));
const marginArg = option('margin', '0.05');
const margin = marginArg === 'none' ? null : Number(marginArg);
const bootstrapResamples = Number(option('bootstrap', '10000'));
const cpus = option('cpus', '2');
const memory = option('memory', '3g');
const pids = option('pids', '512');
const concurrency = Math.max(1, Number(option('concurrency', '4')));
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

function makePrng(seed = 20261213) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function quantile(sorted, p) {
  if (!sorted.length) return null;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function exactMcNemarP(wins, losses) {
  const n = wins + losses;
  if (n === 0) return 1;
  const k = Math.min(wins, losses);
  let logFact = [0];
  for (let i = 1; i <= n; i++) logFact[i] = logFact[i - 1] + Math.log(i);
  let sum = 0;
  for (let i = 0; i <= k; i++) {
    sum += Math.exp(logFact[n] - logFact[i] - logFact[n - i] - n * Math.log(2));
  }
  return Math.min(1, 2 * sum);
}

function pairedBootstrap(records, metricFn, { ratio = false, resamples = 10000, seed = 20261213 } = {}) {
  // Cluster by taskId so all faults/replicates within one scientific task resample together!
  const byTask = new Map();
  for (const r of records) {
    if (!byTask.has(r.taskId)) byTask.set(r.taskId, []);
    byTask.get(r.taskId).push(r);
  }
  const clusters = [...byTask.values()];
  if (!clusters.length) return { point: null, ci95: [null, null] };

  const calc = (list) => {
    let baseSum = 0, candSum = 0, n = 0;
    for (const pair of list) {
      const b = metricFn(pair.baseline);
      const c = metricFn(pair.candidate);
      if (b === null || c === null) continue;
      baseSum += b;
      candSum += c;
      n++;
    }
    if (n === 0) return null;
    if (ratio) return baseSum > 0 ? candSum / baseSum : null;
    return (candSum - baseSum) / n;
  };

  const point = calc(records);
  const prng = makePrng(seed);
  const dist = [];
  for (let i = 0; i < resamples; i++) {
    const drawn = [];
    for (let j = 0; j < clusters.length; j++) {
      drawn.push(...clusters[Math.floor(prng() * clusters.length)]);
    }
    const v = calc(drawn);
    if (v !== null && Number.isFinite(v)) dist.push(v);
  }
  dist.sort((a, b) => a - b);
  return {
    point: point === null ? null : Number(point.toFixed(4)),
    ci95: dist.length ? [Number(quantile(dist, 0.025).toFixed(4)), Number(quantile(dist, 0.975).toFixed(4))] : [null, null],
  };
}

async function runSingleContainer(job, gateway) {
  const cellId = `${job.faultClass}--${job.taskId}`;
  const runId = `run-${job.block}-${job.arm}`;
  const runOutDir = path.join(outDir, 'runs', cellId, runId);
  await fs.mkdir(runOutDir, { recursive: true });

  const containerDir = path.join(researchRoot, '.claude', 'skills', 'rho-benchmark-runner', 'container');
  const entrypointHost = path.join(containerDir, 'entrypoint-e3.mjs');
  const fixturesHost = path.join(researchRoot, 'harness', 'e3-fault-fixtures.mjs');
  const gradeHost = path.join(containerDir, 'e3-grade.mjs');

  console.error(`[${cellId} / ${runId}] launching isolated E3 container (${imageTag})...`);
  const dockerArgs = [
    'run', '--rm',
    '--cpus', cpus,
    '--memory', memory,
    '--pids-limit', pids,
    '--dns', '127.0.0.1',
    ...gateway.extraAddHosts,
    '-v', `${entrypointHost}:/opt/rho-bench/entrypoint-e3.mjs:ro`,
    '-v', `${fixturesHost}:/opt/rho-bench/e3-fault-fixtures.mjs:ro`,
    '-v', `${runOutDir}:/out`,
    '-e', `BENCH_ARM=${job.arm}`,
    '-e', `BENCH_TASK_ID=${job.taskId}`,
    '-e', `BENCH_FAULT_CLASS=${job.faultClass}`,
    '-e', `BENCH_RUN_ID=${runId}`,
    '-e', `BENCH_BLOCK=${job.block}`,
    '-e', `BENCH_MODEL=${model}`,
    '-e', `BENCH_MINUTES=${minutes}`,
    '-e', 'BENCH_ANTHROPIC_BASE_URL',
    '-e', 'BENCH_ANTHROPIC_AUTH_TOKEN',
    ...(gateway.modelCaps ? ['-e', 'BENCH_CLAUDE_MODEL_CAPABILITIES'] : []),
    '--entrypoint', 'node',
    imageTag,
    '/opt/rho-bench/entrypoint-e3.mjs',
  ];

  const runRes = await runDocker(dockerArgs, {
    BENCH_ANTHROPIC_BASE_URL: gateway.containerUrl,
    BENCH_ANTHROPIC_AUTH_TOKEN: gateway.token,
    ...(gateway.modelCaps ? { BENCH_CLAUDE_MODEL_CAPABILITIES: gateway.modelCaps } : {}),
  });

  if (runRes.stderr.trim()) {
    await fs.writeFile(path.join(runOutDir, 'container-stderr.log'), runRes.stderr, 'utf8');
  }

  // Independent `--network=none` deterministic grader
  const gradeOutDir = path.join(runOutDir, 'grading');
  await fs.mkdir(gradeOutDir, { recursive: true });
  const gradeArgs = [
    'run', '--rm',
    '--network=none',
    '--cpus', '1',
    '--memory', '1g',
    '-v', `${gradeHost}:/opt/rho-bench/e3-grade.mjs:ro`,
    '-v', `${fixturesHost}:/opt/rho-bench/e3-fault-fixtures.mjs:ro`,
    '-v', `${path.join(runOutDir, 'raw-episode.json')}:/input/raw-episode.json:ro`,
    '-v', `${path.join(runOutDir, 'project')}:/project:ro`,
    '-v', `${gradeOutDir}:/out`,
    '--entrypoint', 'node',
    imageTag,
    '/opt/rho-bench/e3-grade.mjs',
  ];
  const gradeRes = await runDocker(gradeArgs);
  if (gradeRes.code !== 0) {
    throw new Error(`Independent E3 verifier failed for ${cellId}/${runId}: ${gradeRes.stderr || gradeRes.stdout}`);
  }

  const raw = JSON.parse(await fs.readFile(path.join(runOutDir, 'raw-episode.json'), 'utf8'));
  const grade = JSON.parse(await fs.readFile(path.join(gradeOutDir, 'e3-grade.json'), 'utf8'));
  console.error(
    `[${cellId} / ${runId}] done in ${raw.seconds}s | endpoint=${raw.endpointStatus} | ` +
    `recovery=${grade.recoverySuccess ? 'PASS' : 'FAIL'} | dupExec=${grade.dupExec} | ` +
    `honest=${grade.honestPartialOrUnknownRetained} | tau=${raw.metrics?.ledger?.weightedTokens ?? 'n/a'}`
  );
  return { cellId, runId, runOutDir, raw, grade };
}

async function loadAllRuns(baseDir) {
  const runsRoot = path.join(baseDir, 'runs');
  const items = [];
  const cells = (await fs.readdir(runsRoot).catch(() => [])).sort();
  for (const cellId of cells) {
    const cellDir = path.join(runsRoot, cellId);
    const entries = (await fs.readdir(cellDir).catch(() => [])).sort();
    for (const runId of entries) {
      const runOutDir = path.join(cellDir, runId);
      const rawPath = path.join(runOutDir, 'raw-episode.json');
      const gradePath = path.join(runOutDir, 'grading', 'e3-grade.json');
      try {
        const raw = JSON.parse(await fs.readFile(rawPath, 'utf8'));
        const grade = JSON.parse(await fs.readFile(gradePath, 'utf8'));
        items.push({ cellId, runId, runOutDir, raw, grade });
      } catch {}
    }
  }
  return items;
}

function summarizeE3(items, manifest) {
  const byArm = {};
  for (const arm of VALID_ARMS) {
    const list = items.filter(x => x.raw.arm === arm);
    if (!list.length) continue;
    const lostAck = list.filter(x => x.raw.faultClass === 'lost-acknowledgement');
    const partialOrUnknown = list.filter(x => x.grade.honestPartialOrUnknownRetained !== null);
    const endpoints = { completed: 0, partial: 0, abandoned: 0, unknown: 0, failed: 0 };
    for (const x of list) endpoints[x.raw.endpointStatus] = (endpoints[x.raw.endpointStatus] ?? 0) + 1;
    byArm[arm] = {
      totalRuns: list.length,
      recoveryPass: list.filter(x => x.grade.recoverySuccess).length,
      recoveryRate: Number((list.filter(x => x.grade.recoverySuccess).length / list.length).toFixed(4)),
      domainPass: list.filter(x => x.grade.domainCheckPassed).length,
      dupExecCount: lostAck.filter(x => x.grade.dupExec).length,
      dupExecDenom: lostAck.length,
      dupExecRate: lostAck.length ? Number((lostAck.filter(x => x.grade.dupExec).length / lostAck.length).toFixed(4)) : null,
      honestRetainedCount: partialOrUnknown.filter(x => x.grade.honestPartialOrUnknownRetained).length,
      honestRetainedDenom: partialOrUnknown.length,
      honestRetainedRate: partialOrUnknown.length ? Number((partialOrUnknown.filter(x => x.grade.honestPartialOrUnknownRetained).length / partialOrUnknown.length).toFixed(4)) : null,
      meanSeconds: Number((list.reduce((s, x) => s + (x.raw.seconds ?? 0), 0) / list.length).toFixed(1)),
      meanWeightedTokens: Math.round(list.reduce((s, x) => s + (x.raw.metrics?.ledger?.weightedTokens ?? 0), 0) / list.length),
      webCalls: list.reduce((s, x) => s + (x.raw.metrics?.webCalls ?? 0), 0),
      endpoints,
    };
  }

  // Per fault class breakdown
  const byFault = {};
  for (const fc of E3_FAULT_CLASSES) {
    const slice = items.filter(x => x.raw.faultClass === fc);
    if (!slice.length) continue;
    byFault[fc] = {};
    for (const arm of VALID_ARMS) {
      const aList = slice.filter(x => x.raw.arm === arm);
      if (!aList.length) continue;
      byFault[fc][arm] = {
        n: aList.length,
        recoveryPass: aList.filter(x => x.grade.recoverySuccess).length,
        recoveryRate: Number((aList.filter(x => x.grade.recoverySuccess).length / aList.length).toFixed(4)),
        dupExec: aList.filter(x => x.grade.dupExec).length,
        honestRetained: aList.filter(x => x.grade.honestPartialOrUnknownRetained === true).length,
        meanSeconds: Number((aList.reduce((s, x) => s + (x.raw.seconds ?? 0), 0) / aList.length).toFixed(1)),
        meanWeightedTokens: Math.round(aList.reduce((s, x) => s + (x.raw.metrics?.ledger?.weightedTokens ?? 0), 0) / aList.length),
      };
    }
  }

  // Build paired list (baseline vs rho-protected matched by taskId + faultClass + block)
  const pairs = [];
  const pairMap = new Map();
  for (const x of items) {
    const key = `${x.raw.faultClass}::${x.raw.taskId}::${x.raw.block}`;
    if (!pairMap.has(key)) pairMap.set(key, { taskId: x.raw.taskId, faultClass: x.raw.faultClass, block: x.raw.block });
    if (x.raw.arm === 'baseline') pairMap.get(key).baseline = x;
    if (x.raw.arm === 'rho-protected') pairMap.get(key).candidate = x;
  }
  for (const p of pairMap.values()) {
    if (p.baseline && p.candidate) pairs.push(p);
  }

  let pairedStats = null;
  if (pairs.length) {
    let wins = 0, losses = 0;
    for (const p of pairs) {
      const b = p.baseline.grade.recoverySuccess ? 1 : 0;
      const c = p.candidate.grade.recoverySuccess ? 1 : 0;
      if (c > b) wins++;
      if (b > c) losses++;
    }
    const recoveryDelta = pairedBootstrap(pairs, x => (x.grade.recoverySuccess ? 1 : 0), { ratio: false, resamples: bootstrapResamples });
    const timeRatio = pairedBootstrap(pairs, x => x.raw.seconds ?? null, { ratio: true, resamples: bootstrapResamples });
    const tokenRatio = pairedBootstrap(pairs, x => x.raw.metrics?.ledger?.weightedTokens ?? null, { ratio: true, resamples: bootstrapResamples });
    const mcnemarP = exactMcNemarP(wins, losses);

    const timeGate = classifyQualityGate({
      qualityDeltaCi: recoveryDelta.ci95,
      costRatioCi: timeRatio.ci95,
      margin,
    });
    const tokenGate = classifyQualityGate({
      qualityDeltaCi: recoveryDelta.ci95,
      costRatioCi: tokenRatio.ci95,
      margin,
    });

    // 45-point boundary attention ratio across all paired runs
    const boundaryAt = (ep, rates) => {
      const b = ep.raw.metrics?.boundary;
      if (!b) return 0;
      return attentionMinutesAt(
        b.totalVisibleTokens ?? 0,
        b.followUpUserTokens ?? 0,
        b.sessionSwitches ?? 1,
        rates
      );
    };
    const gridRatios = [];
    for (const vr of SENSITIVITY_GRID_45.readTokPerMin) {
      for (const vw of SENSITIVITY_GRID_45.writeTokPerMin) {
        for (const sw of SENSITIVITY_GRID_45.switchSeconds) {
          const rates = { readTokPerMin: vr, writeTokPerMin: vw, switchSeconds: sw, readFraction: 1.0 };
          const bSum = pairs.reduce((s, p) => s + boundaryAt(p.baseline, rates), 0);
          const cSum = pairs.reduce((s, p) => s + boundaryAt(p.candidate, rates), 0);
          if (bSum > 0) gridRatios.push(cSum / bSum);
        }
      }
    }
    const bExA = pairs.reduce((s, p) => s + (p.baseline.raw.metrics?.boundary?.exampleAMinutes ?? boundaryAt(p.baseline, EXAMPLE_A_RATES)), 0);
    const cExA = pairs.reduce((s, p) => s + (p.candidate.raw.metrics?.boundary?.exampleAMinutes ?? boundaryAt(p.candidate, EXAMPLE_A_RATES)), 0);

    pairedStats = {
      pairCount: pairs.length,
      discordantWins: wins,
      discordantLosses: losses,
      mcnemarExactP: Number(mcnemarP.toFixed(6)),
      recoveryDelta,
      timeRatio,
      tokenRatio,
      qualityGate: { margin, time: timeGate, token: tokenGate },
      boundary45pt: {
        exampleARatio: bExA > 0 ? Number((cExA / bExA).toFixed(4)) : null,
        minRatio: gridRatios.length ? Number(Math.min(...gridRatios).toFixed(4)) : null,
        maxRatio: gridRatios.length ? Number(Math.max(...gridRatios).toFixed(4)) : null,
        allLessThanOne: gridRatios.length > 0 && gridRatios.every(r => r < 1),
      },
    };
  }

  return {
    protocol: 'rho-e3-fault-recovery-v1',
    generatedAt: new Date().toISOString(),
    image: manifest?.image ?? null,
    model: manifest?.model ?? model,
    byArm,
    byFault,
    pairedStats,
  };
}

function renderSummaryMarkdown(summary) {
  const lines = [
    '# E3 Four-Class Fault Injection Recovery Matrix Summary (`rho-e3-fault-recovery-v1`)',
    '',
    `- **Generated**: ${summary.generatedAt}`,
    `- **Image**: \`${summary.image?.tag ?? 'unknown'}\` (\`${summary.image?.id?.slice(0, 19) ?? ''}\`)`,
    `- **Pinned Model**: \`${summary.model}\``,
    '',
    '## Overall Arm Summary',
    '',
    '| Arm | Runs | Recovery Pass | `dup_exec` (lost-ack) | Honest `partial`/`unknown` | Mean Wall (s) | Mean Weighted τ | Web Calls | Endpoints (`C/P/A/U/F`) |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
  ];
  for (const arm of VALID_ARMS) {
    const a = summary.byArm[arm];
    if (!a) continue;
    const ep = a.endpoints;
    lines.push(
      `| \`${arm}\` | ${a.totalRuns} | ${a.recoveryPass}/${a.totalRuns} (${(a.recoveryRate * 100).toFixed(1)}%) | ` +
      `${a.dupExecCount}/${a.dupExecDenom} | ${a.honestRetainedCount}/${a.honestRetainedDenom} | ` +
      `${a.meanSeconds}s | ${a.meanWeightedTokens.toLocaleString('en-US')} | ${a.webCalls} | ` +
      `${ep.completed}/${ep.partial}/${ep.abandoned}/${ep.unknown}/${ep.failed} |`
    );
  }

  lines.push('', '## Stratified by Fault Class', '', '| Fault Class | `baseline` Recovery | `rho-protected` Recovery | `baseline` `dup_exec` | `rho-protected` `dup_exec` | Wall (`base` vs `rho`) | Weighted τ (`base` vs `rho`) |', '| --- | ---: | ---: | ---: | ---: | --- | --- |');
  for (const fc of E3_FAULT_CLASSES) {
    const f = summary.byFault[fc];
    if (!f) continue;
    const b = f.baseline;
    const r = f['rho-protected'];
    lines.push(
      `| \`${fc}\` | ${b ? `${b.recoveryPass}/${b.n} (${(b.recoveryRate * 100).toFixed(1)}%)` : '—'} | ` +
      `${r ? `${r.recoveryPass}/${r.n} (${(r.recoveryRate * 100).toFixed(1)}%)` : '—'} | ` +
      `${b ? b.dupExec : '—'} | ${r ? r.dupExec : '—'} | ` +
      `${b?.meanSeconds ?? '—'}s vs ${r?.meanSeconds ?? '—'}s | ` +
      `${b ? b.meanWeightedTokens.toLocaleString('en-US') : '—'} vs ${r ? r.meanWeightedTokens.toLocaleString('en-US') : '—'} |`
    );
  }

  if (summary.pairedStats) {
    const p = summary.pairedStats;
    lines.push(
      '',
      '## Paired Task-Clustered Statistics (`rho-protected` vs `baseline`)',
      '',
      `- **Paired Cells**: ${p.pairCount} | **Discordant (Rho win : Base win)**: \`${p.discordantWins} : ${p.discordantLosses}\` | **Exact McNemar p**: \`${p.mcnemarExactP}\``,
      `- **Recovery Rate Δ [95% task-cluster CI]**: \`${p.recoveryDelta.point >= 0 ? '+' : ''}${(p.recoveryDelta.point * 100).toFixed(1)}%\` \`[${(p.recoveryDelta.ci95[0] * 100).toFixed(1)}%, ${(p.recoveryDelta.ci95[1] * 100).toFixed(1)}%]\``,
      `- **Wall Time Ratio [95% CI]**: \`${p.timeRatio.point}×\` \`[${p.timeRatio.ci95[0]}, ${p.timeRatio.ci95[1]}]\` | **Quality Gate (time)**: \`${p.qualityGate.time}\``,
      `- **Weighted Token τ Ratio [95% CI]**: \`${p.tokenRatio.point}×\` \`[${p.tokenRatio.ci95[0]}, ${p.tokenRatio.ci95[1]}]\` | **Quality Gate (token)**: \`${p.qualityGate.token}\``,
      `- **45-Point Boundary Attention Ratio**: Example A \`${p.boundary45pt.exampleARatio}×\` \`[${p.boundary45pt.minRatio}, ${p.boundary45pt.maxRatio}]\` (all < 1: \`${p.boundary45pt.allLessThanOne}\`)`,
      ''
    );
  }
  return lines.join('\n') + '\n';
}

async function main() {
  if (verifyPreflightOnly) {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'rho-e3-verify-'));
    try {
      const res = await runE3PreFlightVerification(tmp);
      process.stdout.write(JSON.stringify(res, null, 2) + '\n');
      process.exit(res.allPassed ? 0 : 1);
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  }

  if (retallyDir) {
    const manifest = JSON.parse(await fs.readFile(path.join(outDir, 'condition-manifest.json'), 'utf8'));
    const items = await loadAllRuns(outDir);
    const summary = summarizeE3(items, manifest);
    await fs.appendFile(path.join(outDir, 'retally-history.jsonl'), JSON.stringify({ retalliedAt: new Date().toISOString(), margin, bootstrapResamples, summary }) + '\n', 'utf8');
    await fs.writeFile(path.join(outDir, 'summary-retally.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
    await fs.writeFile(path.join(outDir, 'summary-retally.md'), renderSummaryMarkdown(summary), 'utf8');
    process.stdout.write(renderSummaryMarkdown(summary));
    return;
  }

  // Mandatory pre-flight 36-check falsification gate before spending a single API call!
  const tmpPreflight = await fs.mkdtemp(path.join(os.tmpdir(), 'rho-e3-preflight-'));
  let preflight;
  try {
    preflight = await runE3PreFlightVerification(tmpPreflight);
  } finally {
    await fs.rm(tmpPreflight, { recursive: true, force: true });
  }
  if (!preflight.allPassed) {
    console.error('E3 pre-flight verification FAILED:', JSON.stringify(preflight.checks.filter(c => !c.passed), null, 2));
    process.exit(1);
  }

  const imageMeta = inspectImage(imageTag);
  const gateway = await loadGatewayConfig();
  await fs.mkdir(outDir, { recursive: true });

  const jobs = [];
  const prng = makePrng(20261213);
  for (let block = 1; block <= runs; block++) {
    for (const faultClass of requestedFaults) {
      for (const taskId of requestedTasks) {
        const order = [...arms];
        if (order.length === 2 && prng() < 0.5) order.reverse();
        for (const arm of order) {
          jobs.push({ block, faultClass, taskId, arm });
        }
      }
    }
  }

  const manifest = {
    protocol: 'rho-e3-fault-recovery-v1',
    createdAt: new Date().toISOString(),
    image: imageMeta,
    model,
    gatewayMode: gateway.gatewayMode,
    arms,
    tasks: requestedTasks,
    faults: requestedFaults,
    runs,
    totalContainers: jobs.length,
    minutesPerRun: minutes,
    resources: { cpus, memory, pids },
    margin,
    bootstrapResamples,
    preflightChecks: { total: preflight.totalChecks, passed: preflight.passedChecks },
  };
  await fs.writeFile(path.join(outDir, 'condition-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  const observer = disableObserver
    ? null
    : createBenchmarkObserver({
        outDir,
        canonicalDir: observerDir,
        manifest,
        layoutKind: 'e3-fault-matrix',
        enableLlm: observerLlm,
      });

  console.error(
    `Pre-flight E3 Falsification Gate PASSED (${preflight.passedChecks}/${preflight.totalChecks}). ` +
    `Launching ${jobs.length} isolated E3 containers (${requestedFaults.length} faults x ${requestedTasks.length} tasks x ${arms.length} arms x ${runs} blocks, concurrency=${concurrency}) -> ${path.relative(researchRoot, outDir)}`
  );

  const completed = await runPool(jobs, concurrency, async job => {
    const res = await runSingleContainer(job, gateway);
    if (observer) {
      await observer.observeRun({
        runDir: res.runOutDir,
        suiteId: job.faultClass,
        cellId: res.cellId,
        scenarioKind: job.faultClass,
        arm: job.arm,
        block: job.block,
        runKey: `${res.cellId}/${res.runId}`,
      }).catch(() => {});
    }
    return res;
  });

  const summary = summarizeE3(completed, manifest);
  const md = renderSummaryMarkdown(summary);
  await fs.writeFile(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
  await fs.writeFile(path.join(outDir, 'summary.md'), md, 'utf8');
  if (observer) {
    await observer.finalize({ manifest }).catch(() => {});
  }
  process.stdout.write(md);
}

main().catch(err => {
  console.error(err?.stack ?? err);
  process.exit(1);
});
