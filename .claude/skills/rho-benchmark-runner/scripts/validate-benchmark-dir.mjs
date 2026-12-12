#!/usr/bin/env node
// Validate a completed container benchmark evidence directory for:
// 1. Required evidence structure (M5 single-task, BixBench A/B, or 7-Step Story Loop container layout)
// 2. Model pinning verification (observed transcript models match configured pinned model)
// 3. Zero external web-search leakage (no WebSearch / WebFetch tool invocations in transcripts)
// 4. Strict ablation isolation (no unblocked work-graph calls in bare-cli / claude-only / rho-b0 / rho-b1)
// 5. Zero reference notebook leakage (no *_executed.ipynb inside staged or exported project folders)
// 6. Hygiene: zero leaked tokens, credentials, private URLs, or host absolute home paths

import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const target = process.argv[2];
if (!target) {
  console.error('Usage: node validate-benchmark-dir.mjs <benchmark-output-dir>');
  process.exit(2);
}

const root = path.resolve(target);
const errors = [];
const warnings = [];
const hostHome = os.homedir();

async function exists(p) {
  return fs.stat(p).then(() => true, () => false);
}

async function scanAllFiles(dir) {
  const files = [];
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) files.push(...await scanAllFiles(p));
    else if (e.isFile()) files.push(p);
  }
  return files;
}

function checkModelMatch(pinnedModel, observed, label) {
  // Filter Claude Code's local zero-token `<synthetic>` stream-cut / interrupt notice banner.
  const realModels = (observed ?? []).filter(m => m && m !== '<synthetic>');
  if (!realModels.length) {
    warnings.push(`${label}: no model string recorded in transcript`);
    return;
  }
  if (!pinnedModel) return;
  const basePinned = pinnedModel.replace(/\[[^\]]+\]$/, '');
  const mismatched = realModels.filter(m => m !== pinnedModel && m !== basePinned && !m.startsWith(basePinned));
  if (mismatched.length) {
    errors.push(`${label}: model pinning mismatch — configured "${pinnedModel}", observed [${realModels.join(', ')}]`);
  }
}

async function auditTranscriptFile(filePath, relLabel, graphForbidden) {
  const raw = await fs.readFile(filePath, 'utf8').catch(() => '');
  const errorToolResultIds = new Set();
  const toolUses = [];

  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    for (const b of Array.isArray(entry.message?.content) ? entry.message.content : []) {
      if (b?.type === 'tool_result' && b.is_error === true && b.tool_use_id) {
        errorToolResultIds.add(b.tool_use_id);
      } else if (b?.type === 'tool_use') {
        toolUses.push(b);
      }
    }
  }

  const seenIds = new Set();
  for (const b of toolUses) {
    if (b.id && seenIds.has(b.id)) continue;
    if (b.id) seenIds.add(b.id);
    const blockedByHook = b.id && errorToolResultIds.has(b.id);

    if (b.name === 'WebSearch' || b.name === 'WebFetch') {
      errors.push(`${relLabel}: forbidden external web tool "${b.name}" invoked in transcript`);
    }
    if (graphForbidden && !blockedByHook) {
      const op = String(b.input?.operation ?? b.input?.method ?? '');
      const cmd = String(b.input?.command ?? '');
      if (
        b.name === 'mcp__rho__rho_graph_read' ||
        (b.name === 'mcp__rho__rho_call' && /(?:^|\.)graph\.(?:read|digest)$/i.test(op)) ||
        (b.name === 'Bash' && /\brho\s+graph\b/.test(cmd))
      ) {
        errors.push(`${relLabel}: ablation isolation breach — unblocked work-graph call (${b.name}) in graph-disabled arm`);
      }
    }
  }
}

let layoutKind = 'm5-single-task';
let manifest = null;

if (await exists(path.join(root, 'condition-manifest.json'))) {
  manifest = JSON.parse(await fs.readFile(path.join(root, 'condition-manifest.json'), 'utf8'));
  if (manifest.protocol === 'rho-story-loop-container-v1') {
    layoutKind = 'story-loop-container';
  } else if (manifest.protocol === 'rho-internal-revisability-v2') {
    layoutKind = 'revisability-v2-container';
  } else if (manifest.protocol === 'rho-e3-fault-recovery-v1') {
    layoutKind = 'e3-fault-matrix';
  }
} else if (await exists(path.join(root, 'trial.json'))) {
  manifest = JSON.parse(await fs.readFile(path.join(root, 'trial.json'), 'utf8'));
  layoutKind = 'legacy-host-trial';
  warnings.push('directory uses host-mode trial.json without container condition-manifest.json');
}

if (layoutKind === 'story-loop-container') {
  for (const rel of ['staging', 'gold', 'condition-manifest.json', 'summary.md', 'results.json', 'unresolved.md']) {
    if (!await exists(path.join(root, rel))) errors.push(`missing top-level evidence: ${rel}`);
  }
  const arms = manifest.arms ?? [];
  const runs = Number(manifest.runs ?? 0);
  const pinnedModel = manifest.pinnedModel ?? manifest.model;
  const suiteRoots = Array.isArray(manifest.suites) && manifest.suites.length
    ? manifest.suites.map(s => s.runsRel ?? '.')
    : ['.'];

  for (const runsRel of suiteRoots) {
    for (let b = 1; b <= runs; b++) {
      for (const arm of arms) {
        const runRel = runsRel === '.' ? `run-${b}-${arm}` : `${runsRel}/run-${b}-${arm}`;
        const runDir = path.join(root, runRel);
        for (const f of ['service.log', 'raw-episode.json', 'episode-result.json', 'project', 'transcripts']) {
          if (!await exists(path.join(runDir, f))) errors.push(`${runRel}: missing ${f}`);
        }
        const epPath = path.join(runDir, 'episode-result.json');
        if (await exists(epPath)) {
          const ep = JSON.parse(await fs.readFile(epPath, 'utf8'));
          checkModelMatch(pinnedModel, ep.modelsObservedInTranscript ?? [], runRel);
        }
      }
    }
  }
} else if (layoutKind === 'revisability-v2-container') {
  for (const rel of ['staging', 'gold', 'cells', 'condition-manifest.json', 'summary.md', 'results.json', 'ledger-report.json', 'unresolved.md']) {
    if (!await exists(path.join(root, rel))) errors.push(`missing top-level evidence: ${rel}`);
  }
  if (!manifest.swapVerification?.allPassed) {
    errors.push('revisability-v2 pre-flight swapVerification missing or failed');
  }
  if (manifest.conditionParity && manifest.conditionParity.passed === false) {
    errors.push(`revisability-v2 M5.1 condition parity failed: ${(manifest.conditionParity.mismatches ?? []).join('; ')}`);
  }
  const conds = manifest.conditions ?? [];
  const runs = Number(manifest.runs ?? 0);
  const pinnedModel = manifest.pinnedModel;
  for (const cell of manifest.cells ?? []) {
    for (let b = 1; b <= runs; b++) {
      for (const cond of conds) {
        const runRel = `${cell.runsRel}/run-${b}-${cond}`;
        const runDir = path.join(root, runRel);
        for (const f of ['service.log', 'condition-parity.json', 'raw-episode.json', 'episode-result.json', 'project', 'transcripts']) {
          if (!await exists(path.join(runDir, f))) errors.push(`${runRel}: missing ${f}`);
        }
        const epPath = path.join(runDir, 'episode-result.json');
        if (await exists(epPath)) {
          const ep = JSON.parse(await fs.readFile(epPath, 'utf8'));
          checkModelMatch(pinnedModel, ep.modelsObservedInTranscript ?? [], runRel);
        }
      }
    }
  }
} else if (layoutKind === 'e3-fault-matrix') {
  for (const rel of ['condition-manifest.json', 'summary.md', 'summary.json', 'runs']) {
    if (!await exists(path.join(root, rel))) errors.push(`missing top-level evidence: ${rel}`);
  }
  const arms = manifest.arms ?? [];
  const runs = Number(manifest.runs ?? 0);
  const pinnedModel = manifest.model;
  for (const faultClass of manifest.faults ?? []) {
    for (const taskId of manifest.tasks ?? []) {
      const cellId = `${faultClass}--${taskId}`;
      for (let b = 1; b <= runs; b++) {
        for (const arm of arms) {
          const runRel = `runs/${cellId}/run-${b}-${arm}`;
          const runDir = path.join(root, runRel);
          for (const f of ['service.log', 'fault-injection.json', 'condition-parity.json', 'raw-episode.json', 'grading/e3-grade.json', 'project', 'transcripts']) {
            if (!await exists(path.join(runDir, f))) errors.push(`${runRel}: missing ${f}`);
          }
          const rawPath = path.join(runDir, 'raw-episode.json');
          if (await exists(rawPath)) {
            const ep = JSON.parse(await fs.readFile(rawPath, 'utf8'));
            checkModelMatch(pinnedModel, ep.modelsObservedInTranscript ?? [], runRel);
          }
        }
      }
    }
  }
} else if (layoutKind === 'm5-single-task') {
  for (const rel of ['task-snapshot', 'condition-manifest.json', 'summary.md', 'summary.json', 'unresolved.md']) {
    if (!await exists(path.join(root, rel))) errors.push(`missing top-level evidence: ${rel}`);
  }
  if (manifest) {
    const conditions = manifest.conditions ?? [];
    const runsPerCondition = Number(manifest.runsPerCondition ?? 0);
    const pinnedModel = manifest.pinnedModel;
    for (const cond of conditions) {
      for (let i = 1; i <= runsPerCondition; i++) {
        const runRel = `${cond}/run-${i}`;
        const runDir = path.join(root, runRel);
        for (const f of ['service.log', 'fault-injection.json', 'result.json', 'domain-check.json', 'review.template.json', 'project']) {
          if (!await exists(path.join(runDir, f))) errors.push(`${runRel}: missing ${f}`);
        }
        const resPath = path.join(runDir, 'result.json');
        if (await exists(resPath)) {
          const res = JSON.parse(await fs.readFile(resPath, 'utf8'));
          checkModelMatch(pinnedModel, res.modelsObservedInTranscript ?? [], runRel);
        }
      }
    }
  }
}

const allFiles = await scanAllFiles(root);

// Reference notebook leak & transcript behavioral checks
for (const file of allFiles) {
  const rel = path.relative(root, file);
  if (/_executed\.ipynb$/i.test(rel) || (/\.ipynb$/i.test(rel) && /(?:^|\/)(?:staging|snapshots|project)\//.test(rel))) {
    errors.push(`reference notebook leak detected: ${rel}`);
  }
  if (
    rel.endsWith('.jsonl') &&
    !rel.endsWith('retally-history.jsonl') &&
    !rel.endsWith('.stream.jsonl') &&
    !rel.startsWith('observer/')
  ) {
    const graphForbidden =
      /(?:^|\/)run-\d+-(?:bare-cli|rho-b0|rho-b1|baseline)\//.test(rel) ||
      /(?:^|\/)(?:claude-only|ablation)\//.test(rel);
    await auditTranscriptFile(file, rel, graphForbidden);
  }
}

// Secret & host-path leak check
const tokenFromEnv = process.env.BENCH_ANTHROPIC_AUTH_TOKEN || '';
let tokenFromSettings = '';
let urlFromSettings = '';
try {
  const s = JSON.parse(await fs.readFile(path.join(hostHome, '.claude', 'settings.json'), 'utf8'));
  tokenFromSettings = s.env?.ANTHROPIC_AUTH_TOKEN || '';
  urlFromSettings = s.env?.ANTHROPIC_BASE_URL || '';
} catch {}

const escapeRegex = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const forbiddenChecks = [
  ...[tokenFromEnv, tokenFromSettings].filter(s => s && s.length >= 6).map(s => ({ label: 'gateway credential', re: new RegExp(escapeRegex(s)) })),
  ...(urlFromSettings && urlFromSettings.length >= 8 ? [{ label: 'gateway URL', re: new RegExp(escapeRegex(urlFromSettings.replace(/\/$/, '')) + '(?![0-9])') }] : []),
  ...(hostHome && hostHome.length >= 6 ? [{ label: 'host home absolute path', re: new RegExp(escapeRegex(hostHome)) }] : [])
];

const textFiles = allFiles.filter(p => /\.(json|jsonl|md|log|txt|r|py|csv)$/i.test(p));
for (const file of textFiles) {
  const content = await fs.readFile(file, 'utf8').catch(() => '');
  const rel = path.relative(root, file);
  for (const check of forbiddenChecks) {
    if (check.re.test(content)) {
      errors.push(`leak detected in ${rel}: contains ${check.label}`);
    }
  }
  if (/Bearer\s+[A-Za-z0-9._-]{16,}/.test(content)) {
    errors.push(`leak detected in ${rel}: contains raw Bearer token`);
  }
  if (/host\.docker\.internal:\d+/.test(content)) {
    errors.push(`leak detected in ${rel}: contains unredacted container gateway host:port`);
  }
}

const report = {
  directory: path.basename(root),
  layoutKind,
  passed: errors.length === 0,
  filesScanned: textFiles.length,
  errors,
  warnings
};
process.stdout.write(JSON.stringify(report, null, 2) + '\n');
if (!report.passed) process.exit(1);
