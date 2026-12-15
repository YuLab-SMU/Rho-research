#!/usr/bin/env node
// Host Orchestrator for the E2-Visual 4-Arm Controlled Ablation (`rho-bench:0.5.21-rc1`).
// Runs isolated DNS-blackholed containers across `bare-text-cli`, `vlm-static-png`,
// `rho-human-ui-shot`, and `rho-agent-scan`, and independently grades each workspace offline.

import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import dns from 'node:dns/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  E2_VISUAL_ARMS,
  E2_VISUAL_SPECS,
  E2_VISUAL_TASKS,
  gradeE2VisualWorkspace,
  stageE2VisualWorkspace,
} from './e2-visual-fixtures.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
};

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const imageTag = option('image', 'rho-bench:0.5.21-rc1');
const arms = option('arms', E2_VISUAL_ARMS.join(',')).split(',').map(s => s.trim()).filter(Boolean);
const tasks = option('tasks', E2_VISUAL_TASKS.join(',')).split(',').map(s => s.trim()).filter(Boolean);
const runs = Math.max(1, Number(option('runs', '1')));
const minutes = Math.max(2, Number(option('minutes', '5')));
const concurrency = Math.max(1, Number(option('concurrency', '2')));
const model = option('model', process.env.MODEL ?? 'westlakehpc/deepseek-v4.1-flash[1m]');
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const outDir = path.resolve(repoRoot, option('out', path.join('work', `e2-visual-4arm-${stamp}`)));

for (const a of arms) if (!E2_VISUAL_ARMS.includes(a)) throw new Error(`Invalid arm: ${a}`);
for (const t of tasks) if (!E2_VISUAL_TASKS.includes(t)) throw new Error(`Invalid task: ${t}`);

async function loadGatewayConfig() {
  let rawUrl = process.env.BENCH_ANTHROPIC_BASE_URL ?? '';
  let rawToken = process.env.BENCH_ANTHROPIC_AUTH_TOKEN ?? '';
  let modelCaps = process.env.BENCH_CLAUDE_MODEL_CAPABILITIES ?? '';
  if (!rawUrl || !rawToken) {
    const settings = JSON.parse(await fs.readFile(path.join(os.homedir(), '.claude', 'settings.json'), 'utf8'));
    rawUrl = rawUrl || settings.env?.ANTHROPIC_BASE_URL || '';
    rawToken = rawToken || settings.env?.ANTHROPIC_AUTH_TOKEN || '';
    modelCaps = modelCaps || settings.env?.CLAUDE_CODE_MODEL_CAPABILITIES || '';
  }
  if (!rawUrl || !rawToken) throw new Error('Missing Claude gateway configuration.');
  let containerUrl = rawUrl;
  const extraAddHosts = ['--add-host=host.docker.internal:host-gateway'];
  const parsed = new URL(rawUrl);
  if (['127.0.0.1', 'localhost', '::1', '0.0.0.0'].includes(parsed.hostname)) {
    parsed.hostname = 'host.docker.internal';
    containerUrl = parsed.toString().replace(/\/$/, '');
  } else if (!/^\d+\.\d+\.\d+\.\d+$/.test(parsed.hostname)) {
    const resolved = await dns.lookup(parsed.hostname, { family: 4 });
    extraAddHosts.push(`--add-host=${parsed.hostname}:${resolved.address}`);
  }
  return { containerUrl, token: rawToken, modelCaps, extraAddHosts };
}

function runDocker(dockerArgs) {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', dockerArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.on('data', d => { stdout += d.toString('utf8'); });
    child.stderr.on('data', d => { stderr += d.toString('utf8'); });
    child.on('error', reject);
    child.on('close', code => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

async function runPool(items, limit, fn) {
  const results = new Array(items.length);
  let idx = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) {
      const i = idx++;
      results[i] = await fn(items[i]);
    }
  }));
  return results;
}

async function main() {
  if (existsSync(outDir)) throw new Error(`Output directory exists: ${outDir}`);
  await fs.mkdir(path.join(outDir, 'staging'), { recursive: true });
  await fs.mkdir(path.join(outDir, 'runs'), { recursive: true });

  const gateway = await loadGatewayConfig();
  const stagedByTask = new Map();
  for (const taskId of tasks) {
    const stageDir = path.join(outDir, 'staging', taskId);
    const snapDir = path.join(stageDir, 'snapshot');
    const staged = await stageE2VisualWorkspace(taskId, snapDir);
    await fs.writeFile(path.join(stageDir, 'spec.json'), JSON.stringify(staged.spec, null, 2) + '\n');
    stagedByTask.set(taskId, { stageDir, baselineHashes: staged.baselineHashes });
  }

  const jobs = [];
  for (let b = 1; b <= runs; b++) {
    for (const taskId of tasks) {
      for (const arm of arms) {
        jobs.push({ block: b, taskId, arm });
      }
    }
  }

  const results = await runPool(jobs, concurrency, async job => {
    const runKey = `${job.taskId}--${job.arm}--b${job.block}`;
    const runOut = path.join(outDir, 'runs', runKey);
    await fs.mkdir(runOut, { recursive: true });
    const { stageDir, baselineHashes } = stagedByTask.get(job.taskId);

    const dockerArgs = [
      'run', '--rm',
      '--dns', '127.0.0.1',
      ...gateway.extraAddHosts,
      '--cpus', '2', '--memory', '3g', '--pids-limit', '512',
      '-v', `${stageDir}:/input/staging:ro`,
      '-v', `${here}:/input/harness:ro`,
      '-v', `${runOut}:/out:rw`,
      '-e', `BENCH_ARM=${job.arm}`,
      '-e', `BENCH_TASK_ID=${job.taskId}`,
      '-e', `BENCH_MODEL=${model}`,
      '-e', `BENCH_MINUTES=${minutes}`,
      '-e', `BENCH_ANTHROPIC_BASE_URL=${gateway.containerUrl}`,
      '-e', `BENCH_ANTHROPIC_AUTH_TOKEN=${gateway.token}`,
      ...(gateway.modelCaps ? ['-e', `BENCH_CLAUDE_MODEL_CAPABILITIES=${gateway.modelCaps}`] : []),
      '--entrypoint', 'node',
      imageTag,
      '/input/harness/e2-visual-entrypoint.mjs',
    ];
    console.error(`[E2-Visual] Starting ${runKey}...`);
    const exec = await runDocker(dockerArgs);
    const ep = JSON.parse(await fs.readFile(path.join(runOut, 'episode-result.json'), 'utf8').catch(() => '{}'));
    const graded = await gradeE2VisualWorkspace(job.taskId, path.join(runOut, 'project'), baselineHashes);
    await fs.writeFile(path.join(runOut, 'domain-check.json'), JSON.stringify(graded, null, 2) + '\n');
    const row = {
      ...job,
      runKey,
      dockerExit: exec.code,
      state: ep.state ?? 'failed',
      domainPassed: graded.passed,
      accepted: ep.state === 'completed' && graded.passed,
      seconds: ep.seconds ?? null,
      weightedTokens: ep.ledger?.weightedTokens ?? null,
      cacheMissSpikes: ep.ledger?.prefixCache?.missSpikes ?? 0,
      visualScanCalls: ep.visualScanCalls ?? 0,
      visualShotCalls: ep.visualShotCalls ?? 0,
      graphReadCalls: ep.graphReadCalls ?? 0,
      backgroundDescriptionCalls: ep.descriptionSpend?.calls ?? 0,
      failedChecks: graded.checks.filter(c => !c.ok).map(c => `${c.name}(${c.detail})`),
    };
    console.error(`[E2-Visual] Done ${runKey}: state=${row.state} domain=${row.domainPassed} ${row.seconds}s tau=${row.weightedTokens} scan=${row.visualScanCalls} bgDesc=${row.backgroundDescriptionCalls}`);
    return row;
  });

  const byArm = {};
  for (const arm of arms) {
    const subset = results.filter(r => r.arm === arm);
    const passed = subset.filter(r => r.accepted).length;
    const meanSec = subset.length ? subset.reduce((s, r) => s + (r.seconds ?? 0), 0) / subset.length : 0;
    const meanTau = subset.length ? subset.reduce((s, r) => s + (r.weightedTokens ?? 0), 0) / subset.length : 0;
    const bgCalls = subset.reduce((s, r) => s + r.backgroundDescriptionCalls, 0);
    const scanCalls = subset.reduce((s, r) => s + r.visualScanCalls, 0);
    byArm[arm] = {
      n: subset.length,
      accepted: passed,
      rate: subset.length ? Number((passed / subset.length).toFixed(4)) : 0,
      meanSeconds: Number(meanSec.toFixed(1)),
      meanWeightedTokens: Math.round(meanTau),
      visualScanCalls: scanCalls,
      backgroundDescriptionCalls: bgCalls,
    };
  }

  await fs.writeFile(path.join(outDir, 'summary.json'), JSON.stringify({ imageTag, model, arms, tasks, runs, byArm, results }, null, 2) + '\n');
  const md = [
    `# E2-Visual 4-Arm Controlled Ablation Summary (${imageTag})`,
    '',
    `- Model: \`${model}\` · Tasks: \`${tasks.join(', ')}\` · Runs/cell: \`${runs}\``,
    '',
    '| Arm | Accepted | Mean Seconds | Mean τ | Visual Scan Calls | Hidden BG Desc Calls |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
    ...arms.map(a => `| \`${a}\` | ${byArm[a].accepted}/${byArm[a].n} (${(byArm[a].rate * 100).toFixed(1)}%) | ${byArm[a].meanSeconds}s | ${byArm[a].meanWeightedTokens} | ${byArm[a].visualScanCalls} | ${byArm[a].backgroundDescriptionCalls} |`),
    '',
    '## Per-Container Results',
    '',
    '| Run | State | Domain | Seconds | τ | Scan / Shot / Graph | Failed Checks |',
    '| --- | --- | --- | ---: | ---: | --- | --- |',
    ...results.map(r => `| \`${r.runKey}\` | ${r.state} | ${r.domainPassed ? 'PASS' : 'FAIL'} | ${r.seconds}s | ${r.weightedTokens} | ${r.visualScanCalls} / ${r.visualShotCalls} / ${r.graphReadCalls} | ${r.failedChecks.join('; ') || '—'} |`),
    '',
  ].join('\n');
  await fs.writeFile(path.join(outDir, 'summary.md'), md, 'utf8');
  console.log(md);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
