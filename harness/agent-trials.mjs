// Real Agent trials. Supports both Rho-backed arms (B0–B3, via conversation.start) and a true
// bare-CLI Arm A (`native`, launching Claude Code CLI directly in a clean isolated project copy
// with NO Rho service, NO conversation.start, and NO MCP servers).
//
//   node harness/agent-trials.mjs <case.json> [--runs 3] [--arm B0|B1|B2|B3|native|all|native,B0,B3] [--model ROUTE] [--rho-root ../Rho] [--margin 0.05] [--weights 1,0.2,4] [--bootstrap 5000] [--eval-rubric RUBRIC.json] [--preflight] [--out DIR]
//   node harness/agent-trials.mjs --retally DIR [--rho-root ../Rho] [--margin 0.05] [--weights 1,0.2,4] [--bootstrap 5000] [--eval-rubric RUBRIC.json]
//
// A case is JSON: { "name", "prompt", "files": { "project/path": "/absolute/source", ... },
// "readme": "text of the project's README.md", "path": ["/dir/first/on/PATH"], "minutes": 25 }.
// Claude Code runs with its own HOME in the run folder, refusing unauthorized tools instead of
// asking. Gateway settings in ~/.claude/settings.json are read by a wrapper at each Claude start
// and never written into a run; MODEL (or --model) names the route set into every model slot.
// R_LIBS_USER is passed through. The protected resources are this machine's processor and the run
// folders: runs share the machine, and each run folder is kept for inspection.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  DEFAULT_TOKEN_WEIGHTS,
  collectDeliverableTexts,
  computeBoundaryAttention,
  evaluateArmComparison,
  parseTranscriptLedger,
} from './trial-ledger.mjs';
import { scoreBlindEvalBatch } from '../experiments/deliverable-continuity-blind-eval/score-blind-eval.mjs';

export const VALID_ARMS = ['native', 'B0', 'B1', 'B2', 'B3'];
export const LEDGER_VERSION = '2026-12-29.v3';

const USAGE = 'usage: node harness/agent-trials.mjs <case.json> [--runs N] [--arm B0|B1|B2|B3|native|all] [--model ROUTE] [--rho-root DIR] [--margin EPS] [--weights u,c,o] [--bootstrap N] [--eval-rubric FILE] [--preflight] [--out DIR] | --retally DIR';

export function parseArmSelection(armOption, fallbackArms = ['B3']) {
  if (!armOption) return Array.isArray(fallbackArms) && fallbackArms.length ? [...fallbackArms] : ['B3'];
  if (armOption === 'all') return [...VALID_ARMS];
  const parts = String(armOption).split(',').map(s => s.trim()).filter(Boolean);
  if (!parts.length || !parts.every(a => VALID_ARMS.includes(a))) {
    throw new Error(`Choose --arm from ${VALID_ARMS.join(', ')}, comma-separated list, or all.`);
  }
  return [...new Set(parts)];
}

export function parseTrialCliArgs(argv, env = process.env) {
  const option = (name, fallback) => {
    const i = argv.indexOf('--' + name);
    return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
  };
  const hasFlag = (name) => argv.includes('--' + name);
  const valueFlags = new Set(['--runs', '--arm', '--model', '--rho-root', '--margin', '--weights', '--bootstrap', '--out', '--retally', '--eval-rubric']);
  let casePath = null;
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (valueFlags.has(tok)) { i++; continue; }
    if (tok.startsWith('--')) continue;
    if (tok.endsWith('.json') && !casePath) casePath = tok;
  }
  const retally = option('retally');
  const preflight = hasFlag('preflight');
  if (!casePath && !retally) {
    throw new Error(USAGE);
  }
  const runs = Number(option('runs', '3'));
  if (!Number.isInteger(runs) || runs < 1) {
    throw new Error('--runs must be a positive integer.');
  }
  const armOption = option('arm');
  const marginArg = option('margin');
  const margin = marginArg !== undefined ? Number(marginArg) : null;
  if (margin !== null && (!Number.isFinite(margin) || margin <= 0 || margin >= 1)) {
    throw new Error('--margin must be a finite number in (0, 1), e.g. 0.05.');
  }
  const weightsArg = option('weights');
  let tokenWeights = null;
  if (weightsArg) {
    const parts = weightsArg.split(',').map(Number);
    if (parts.length !== 3 || parts.some(v => !Number.isFinite(v) || v < 0)) {
      throw new Error('--weights must be three non-negative numbers: alphaU,alphaC,alphaO');
    }
    tokenWeights = { alphaU: parts[0], alphaC: parts[1], alphaO: parts[2] };
  }
  const bootstrapResamples = Number(option('bootstrap', '5000'));
  const evalRubricPath = option('eval-rubric');
  const rhoRootOption = option('rho-root', env.RHO_ROOT);
  const modelOption = option('model', env.MODEL ?? 'westlakehpc/glm-5.3-flash');
  const outOption = option('out');
  const forceHeuristicTokens = hasFlag('heuristic-tokens');

  return {
    casePath,
    retally,
    preflight,
    runs,
    armOption,
    margin,
    tokenWeights,
    bootstrapResamples,
    evalRubricPath,
    rhoRootOption,
    modelOption,
    outOption,
    forceHeuristicTokens,
  };
}

/**
 * Build the exact bare-CLI Arm A (`native`) invocation specification.
 * Guarantees ZERO Rho service, ZERO `conversation.start`, and ZERO MCP servers.
 */
export function buildNativeInvocation({ wrapperPath, emptyMcpConfigPath, projectDir, prompt }) {
  const disallowedTools = ['WebSearch', 'WebFetch'];
  const allowedTools = ['Read', 'Glob', 'Grep', 'Bash', 'Edit', 'Write'];
  return {
    runner: 'bare-claude-cli',
    usesRhoService: false,
    usesConversationStart: false,
    mcpServerCount: 0,
    command: wrapperPath,
    cwd: projectDir,
    allowedTools,
    disallowedTools,
    args: [
      '-p', String(prompt ?? ''),
      '--output-format', 'stream-json',
      '--verbose',
      '--permission-mode', 'dontAsk',
      '--strict-mcp-config',
      '--mcp-config', emptyMcpConfigPath,
      '--allowedTools', allowedTools.join(','),
      '--disallowedTools', disallowedTools.join(','),
    ],
  };
}

// Paired two-sided McNemar p-value (exact binomial on discordant pairs b + c) & Wilcoxon signed-rank with Holm-Bonferroni correction.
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
function wilcoxonSignedRankP(diffs) {
  const nz = diffs.filter(d => d !== 0).map(d => ({ abs: Math.abs(d), sign: Math.sign(d) })).sort((a, b) => a.abs - b.abs);
  const n = nz.length;
  if (n === 0) return 1.0;
  let wPlus = 0;
  for (let i = 0; i < n; i++) if (nz[i].sign > 0) wPlus += i + 1;
  const mean = (n * (n + 1)) / 4;
  const sd = Math.sqrt((n * (n + 1) * (2 * n + 1)) / 24);
  if (sd === 0) return 1.0;
  const z = (Math.abs(wPlus - mean) - 0.5) / sd;
  const t = 1 / (1 + 0.2316419 * Math.max(0, z));
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  return Math.min(1.0, Math.max(0, 2 * pdf * poly));
}
function holmBonferroni(pValues) {
  const m = pValues.length;
  const indexed = pValues.map((p, idx) => ({ p, idx })).sort((a, b) => a.p - b.p);
  const adjusted = new Array(m).fill(1.0);
  let runningMax = 0;
  indexed.forEach(({ p, idx }, rank) => {
    runningMax = Math.max(runningMax, Math.min(1.0, p * (m - rank)));
    adjusted[idx] = Number(runningMax.toFixed(4));
  });
  return adjusted;
}

async function prepareIsolatedWorkspace(run, projectName, trial) {
  const home = path.join(run, 'home');
  const project = path.join(run, 'projects', projectName);
  await fs.mkdir(path.join(home, '.claude'), { recursive: true, mode: 0o700 });
  await fs.mkdir(project, { recursive: true });
  const baselineFileHashes = [];
  for (const [to, from] of Object.entries(trial.files ?? {})) {
    const dest = path.join(project, to);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.copyFile(from, dest);
    baselineFileHashes.push(createHash('sha256').update(await fs.readFile(dest)).digest('hex'));
  }
  if (trial.readme) await fs.writeFile(path.join(project, 'README.md'), trial.readme);
  return { home, project, baselineFileHashes };
}

async function writeModelWrapper({ wrapperPath, settingsFile, claudeBin, model, extraDisallowed = [] }) {
  const slots = [
    'ANTHROPIC_MODEL', 'ANTHROPIC_DEFAULT_OPUS_MODEL', 'ANTHROPIC_DEFAULT_SONNET_MODEL',
    'ANTHROPIC_DEFAULT_HAIKU_MODEL', 'ANTHROPIC_SMALL_FAST_MODEL', 'ANTHROPIC_DEFAULT_FABLE_MODEL',
  ];
  const extraArgsBlock = extraDisallowed.length
    ? `const argv = [...process.argv.slice(2), '--disallowedTools', ${JSON.stringify(extraDisallowed.join(','))}];`
    : 'const argv = process.argv.slice(2);';
  await fs.writeFile(wrapperPath, `#!${process.execPath}
import { spawn } from 'node:child_process'; import fs from 'node:fs';
let s = {};
try { s = JSON.parse(fs.readFileSync(${JSON.stringify(settingsFile)}, 'utf8')); } catch {}
const models = Object.fromEntries(${JSON.stringify(slots)}.map(k => [k, ${JSON.stringify(model)}]));
const env = { ...process.env, ...(s.env ?? {}), ...models };
delete env.CLAUDE_CODE_AUTO_MODE_SERVER;
${extraArgsBlock}
const child = spawn(${JSON.stringify(claudeBin)}, argv, { stdio: 'inherit', env });
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, () => child.kill(signal));
child.on('exit', code => process.exit(code ?? 1));
`, { mode: 0o700 });
}

function extractReportedModels(entries) {
  const models = new Set();
  for (const e of entries) {
    const m = e?.message?.model ?? e?.model;
    if (typeof m === 'string' && m.trim()) models.add(m.trim());
  }
  return [...models].sort();
}

export async function runBlindEvalScoring({ results, outDir, trial, rubricSpec }) {
  const rubricsByTask = rubricSpec?.rubrics ?? (rubricSpec?.taskId ? { [rubricSpec.taskId]: rubricSpec } : { default: rubricSpec ?? {} });
  const taskId = trial?.taskId ?? trial?.name ?? 'default-task';
  const defaultRubric = rubricsByTask[taskId] ?? rubricsByTask.default ?? {};
  const enrichedRuns = [];

  for (const r of results) {
    const runDir = path.join(outDir, `run-${r.run}`);
    const projectDir = path.join(runDir, 'projects', trial?.project ?? 'trial');
    let deliverableText = r.deliverableText ?? '';
    let deliverableMissing = Boolean(r.deliverableMissing);

    if (!deliverableText && !deliverableMissing) {
      const targetRel = r.deliverablePath ?? defaultRubric.deliverablePath ?? trial?.deliverablePath ?? null;
      if (targetRel) {
        try {
          deliverableText = await fs.readFile(path.join(projectDir, targetRel), 'utf8');
        } catch {
          deliverableMissing = true;
        }
      } else {
        const collected = await collectDeliverableTexts(projectDir, {
          fileQuota: trial?.deliverableQuota ?? 4,
          baselineHashes: r.baselineFileHashes ?? [],
        });
        if (collected.length > 0) {
          deliverableText = collected.map(c => c.text).join('\n\n');
        } else {
          deliverableMissing = true;
        }
      }
    }

    enrichedRuns.push({
      ...r,
      taskId: r.taskId ?? taskId,
      chatText: r.chatText ?? r.fullAnswer ?? r.answer ?? '',
      deliverableText,
      deliverableMissing,
    });
  }

  return scoreBlindEvalBatch(enrichedRuns, rubricsByTask, rubricSpec?.expansionOptions ?? {});
}

async function main() {
  let cli;
  try {
    cli = parseTrialCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }

  const {
    casePath, retally, preflight, runs, armOption, bootstrapResamples,
    evalRubricPath, rhoRootOption, modelOption, outOption, forceHeuristicTokens,
  } = cli;

  const trial = retally
    ? JSON.parse(await fs.readFile(path.join(retally, 'trial.json'), 'utf8'))
    : JSON.parse(await fs.readFile(casePath, 'utf8'));

  let selectedArms;
  try {
    selectedArms = parseArmSelection(armOption, trial.arms ?? ['B3']);
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }

  const model = retally ? trial.model : modelOption;
  const out = retally
    ? path.resolve(retally)
    : path.resolve(outOption ?? path.join(os.tmpdir(), 'rho-trials', `${trial.name}-${new Date().toISOString().replace(/[:.]/g, '-')}`));
  const margin = cli.margin !== null
    ? cli.margin
    : (trial.margin !== undefined ? Number(trial.margin) : null);
  const tokenWeights = cli.tokenWeights ?? trial.weights ?? DEFAULT_TOKEN_WEIGHTS;
  const minutes = Number(trial.minutes ?? 25);
  const claude = process.env.RHO_TRIAL_CLAUDE ?? path.join(os.homedir(), '.local/bin/claude');
  const settingsFile = path.join(os.homedir(), '.claude/settings.json');
  const researchRepo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const repo = path.resolve(rhoRootOption ?? path.join(researchRepo, '..', 'Rho'));
  const projectName = trial.project ?? 'trial';
  const images = /\.(png|jpe?g|svg|pdf|tiff?|bmp)$/i;
  const rubricSpec = evalRubricPath ? JSON.parse(await fs.readFile(evalRubricPath, 'utf8')) : null;

  if (preflight) {
    const preview = {
      ok: true,
      mode: retally ? 'retally' : 'live',
      trialName: trial.name,
      runs,
      selectedArms,
      model,
      margin,
      weights: tokenWeights,
      usesRhoArms: selectedArms.some(a => a !== 'native'),
      includesTrueNativeArmA: selectedArms.includes('native'),
      evalRubricLoaded: Boolean(rubricSpec),
      nativeInvocationPreview: selectedArms.includes('native')
        ? buildNativeInvocation({
            wrapperPath: '<RUN>/claude',
            emptyMcpConfigPath: '<RUN>/empty-mcp.json',
            projectDir: `<RUN>/projects/${projectName}`,
            prompt: trial.prompt ?? '',
          })
        : null,
    };
    console.log(JSON.stringify(preview, null, 2));
    return;
  }

  const needsRhoClient = !retally && selectedArms.some(a => a !== 'native');
  const { RhoClient } = needsRhoClient
    ? await import(pathToFileURL(path.join(repo, 'dist/client.js')).href)
    : { RhoClient: null };

  // Arm A (`native`): True bare Claude Code CLI runner — ZERO Rho service, ZERO conversation.start, ZERO MCP.
  async function oneRunNative(n) {
    const runId = selectedArms.length > 1 ? `${n}-native` : `${n}`;
    const run = path.join(out, `run-${runId}`);
    const { home, project, baselineFileHashes } = await prepareIsolatedWorkspace(run, projectName, trial);
    const emptyMcpConfigPath = path.join(run, 'empty-mcp.json');
    await fs.writeFile(emptyMcpConfigPath, JSON.stringify({ mcpServers: {} }, null, 2), { mode: 0o600 });

    const guardPath = path.resolve(researchRepo, '.claude/skills/rho-benchmark-runner/container/pretool-guard.mjs');
    const nativeTools = ['Read', 'Glob', 'Grep', 'Bash', 'Edit', 'Write'];
    const nativeDenied = ['WebSearch', 'WebFetch'];
    await fs.writeFile(
      path.join(home, '.claude/settings.json'),
      JSON.stringify({
        permissions: { defaultMode: 'dontAsk', allow: nativeTools, deny: nativeDenied },
        hooks: {
          PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: `${JSON.stringify(process.execPath)} ${JSON.stringify(guardPath)}`, timeout: 10 }] }],
        },
      }),
      { mode: 0o600 },
    );

    const wrapper = path.join(run, 'claude');
    await writeModelWrapper({ wrapperPath: wrapper, settingsFile, claudeBin: claude, model });

    const inv = buildNativeInvocation({
      wrapperPath: wrapper,
      emptyMcpConfigPath,
      projectDir: project,
      prompt: trial.prompt,
    });
    const env = {
      PATH: [...(trial.path ?? []), '/usr/local/bin', '/opt/homebrew/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin', path.dirname(process.execPath)].join(':'),
      HOME: home,
      TMPDIR: process.env.TMPDIR ?? '/tmp',
      LANG: 'en_US.UTF-8',
      MPLCONFIGDIR: path.join(run, 'mpl'),
      BENCH_DISABLE_GRAPH_TOOL: '1',
      ...(process.env.R_LIBS_USER ? { R_LIBS_USER: process.env.R_LIBS_USER } : {}),
    };

    const result = {
      run: runId,
      block: n,
      arm: 'native',
      runner: inv.runner,
      usesRhoService: false,
      usesConversationStart: false,
      mcpServerCount: 0,
      state: 'not started',
    };
    const stdoutLog = await fs.open(path.join(run, 'native-claude.jsonl'), 'w');
    const stderrLog = await fs.open(path.join(run, 'native-claude.stderr.log'), 'w');
    const started = Date.now();
    try {
      const exitInfo = await new Promise((resolve, reject) => {
        const child = spawn(inv.command, inv.args, { cwd: inv.cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
        let timedOut = false;
        const timer = setTimeout(() => {
          timedOut = true;
          child.kill('SIGTERM');
          setTimeout(() => { if (child.exitCode === null) child.kill('SIGKILL'); }, 2000).unref();
        }, minutes * 60000);
        child.stdout.on('data', chunk => { stdoutLog.write(chunk); });
        child.stderr.on('data', chunk => { stderrLog.write(chunk); });
        child.on('error', err => { clearTimeout(timer); reject(err); });
        child.on('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal, timedOut }); });
      });
      result.seconds = Math.round((Date.now() - started) / 1000);
      result.exitCode = exitInfo.code;
      result.state = exitInfo.timedOut ? 'timed out' : (exitInfo.code === 0 ? 'completed' : 'failed');
      result.baselineFileHashes = baselineFileHashes;

      const checkCsvFallback = async (rel) => {
        const raw = await fs.readFile(path.join(project, rel), 'utf8');
        if (!raw.trim()) throw new Error('empty CSV');
        return { fallback: true };
      };
      const counted = await tally(run, project, checkCsvFallback, { arm: 'native', baselineFileHashes });
      Object.assign(result, counted);
      result.answer = (counted.fullAnswer ?? '').slice(-600);
    } catch (error) {
      result.seconds = Math.round((Date.now() - started) / 1000);
      result.state = 'failed';
      result.error = String(error?.message ?? error).slice(0, 300);
    } finally {
      await stdoutLog.close();
      await stderrLog.close();
    }
    await fs.writeFile(path.join(run, 'result.json'), JSON.stringify(result, null, 2));
    return result;
  }

  async function oneRunRho(n, arm = 'B3') {
    const runId = selectedArms.length > 1 ? `${n}-${arm}` : `${n}`;
    const run = path.join(out, `run-${runId}`);
    const { home, project, baselineFileHashes } = await prepareIsolatedWorkspace(run, projectName, trial);
    // 4-Arm Paired Blocked Ablation configuration:
    // B0: bare workspace (no HANDOFF.md, no SessionStart digest, no rho_graph_read)
    // B1: static HANDOFF.md baseline (writes HANDOFF.md, no SessionStart digest, no rho_graph_read)
    // B2: pull-only work graph (no SessionStart digest, exposes rho_graph_read)
    // B3: full symmetric v2.0 (<rho_work_state_digest> push + rho_graph_read pull)
    if (arm === 'B1' && trial.handoff) await fs.writeFile(path.join(project, 'HANDOFF.md'), trial.handoff);
    const allowGraphTool = arm === 'B2' || arm === 'B3';
    const enablePushDigest = arm === 'B3';
    const guardPath = path.resolve(researchRepo, '.claude/skills/rho-benchmark-runner/container/pretool-guard.mjs');
    const disallowedTools = ['WebSearch', 'WebFetch', ...(!allowGraphTool ? ['mcp__rho__rho_graph_read'] : [])];
    const tools = [
      'mcp__rho__rho_index', 'mcp__rho__rho_resolve', 'mcp__rho__rho_call', 'mcp__rho__rho_read',
      ...(allowGraphTool ? ['mcp__rho__rho_graph_read'] : []),
      'Read', 'Glob', 'Grep',
    ];
    await fs.writeFile(
      path.join(home, '.claude/settings.json'),
      JSON.stringify({
        permissions: { defaultMode: 'dontAsk', allow: tools, deny: disallowedTools },
        hooks: {
          PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: `${JSON.stringify(process.execPath)} ${JSON.stringify(guardPath)}`, timeout: 10 }] }],
        },
      }),
      { mode: 0o600 }
    );
    const wrapper = path.join(run, 'claude');
    await writeModelWrapper({ wrapperPath: wrapper, settingsFile, claudeBin: claude, model, extraDisallowed: disallowedTools });
    const env = { PATH: [...(trial.path ?? []), '/usr/local/bin', '/opt/homebrew/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin', path.dirname(process.execPath)].join(':'), HOME: home, TMPDIR: process.env.TMPDIR ?? '/tmp', LANG: 'en_US.UTF-8', RHO_CLAUDE: wrapper, MPLCONFIGDIR: path.join(run, 'mpl'), ...(!enablePushDigest ? { RHO_DISABLE_WORK_DIGEST: '1' } : {}), ...(!allowGraphTool ? { BENCH_DISABLE_GRAPH_TOOL: '1' } : {}), ...(process.env.R_LIBS_USER ? { R_LIBS_USER: process.env.R_LIBS_USER } : {}) };
    const service = spawn(process.execPath, [path.join(repo, 'dist/cli.js'), '--root', path.join(run, 'projects'), '--state-dir', path.join(run, 'state'), '--example', 'off', '--port', '0'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    const log = await fs.open(path.join(run, 'service.log'), 'w');
    let printed = ''; service.stdout.on('data', c => { printed += c; log.write(c); }); service.stderr.on('data', c => log.write(c));
    const result = { run: runId, block: n, arm, runner: 'rho-conversation-start', usesRhoService: true, usesConversationStart: true, state: 'not started' };
    try {
      for (let i = 0; i < 300 && !printed.includes('\n'); i++) await new Promise(r => setTimeout(r, 100));
      const ready = JSON.parse(printed.split('\n')[0]).ready;
      const person = { call: async (method, body) => {
        const r = await (await fetch(new URL('/api/v2/' + method, ready.url), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
        if (!r.ok) throw Object.assign(new Error(r.error?.message ?? method + ' failed'), { error: r.error });
        return r.value;
      } };
      const operator = await RhoClient.fromFile(ready.connectionFile);
      const { id: projectId } = await operator.call('project.open', { path: projectName });
      const client = person;
      await fs.writeFile(path.join(run, 'service.json'), JSON.stringify({ url: ready.url, projectId }, null, 2));
      const started = Date.now();
      const { conversation } = await client.call('conversation.start', { projectId, changeId: `trial-${n}-${started}`, text: trial.prompt });
      let read;
      for (;;) {
        await new Promise(r => setTimeout(r, 5000));
        read = await client.call('conversation.read', { projectId, conversationId: conversation.conversationId });
        const turn = read.turns.at(-1);
        if (read.conversation.waitingPermission) { result.state = 'permission pending'; break; }
        if (turn && turn.state !== 'running') { result.state = turn.state; break; }
        if (Date.now() - started > minutes * 60000) { result.state = 'timed out'; await client.call('conversation.stop', { projectId, conversationId: conversation.conversationId, turnId: read.turns.at(-1)?.id }).catch(() => {}); break; }
      }
      result.seconds = Math.round((Date.now() - started) / 1000);
      const turn = read.turns.at(-1);
      const words = (turn?.steps ?? []).filter(s => s.kind === 'text').map(s => s.text ?? '').join('\n').trim();
      result.answer = words.slice(-600);
      result.baselineFileHashes = baselineFileHashes;
      Object.assign(result, await tally(run, project, rel => client.call('agent.activity.capture', { projectId, path: rel }), { arm, baselineFileHashes }));
    } catch (error) { result.error = String(error?.message ?? error).slice(0, 300); }
    finally {
      service.kill('SIGTERM'); await new Promise(r => setTimeout(r, 1500)); if (service.exitCode === null) service.kill('SIGKILL');
      await log.close();
    }
    await fs.writeFile(path.join(run, 'result.json'), JSON.stringify(result, null, 2));
    return result;
  }

  async function oneRun(n, arm = 'B3') {
    return arm === 'native' ? oneRunNative(n) : oneRunRho(n, arm);
  }

  // What the run's transcript and project hold.
  async function tally(run, project, capture, opts = {}) {
    const shell = { scripts: [], probes: 0, other: 0 }, session = { scripts: [], cells: 0 };
    const transcripts = [];
    for (const dir of (await fs.readdir(path.join(run, 'home/.claude/projects')).catch(() => [])).sort()) {
      for (const f of (await fs.readdir(path.join(run, 'home/.claude/projects', dir)).catch(() => [])).sort()) {
        if (f.endsWith('.jsonl')) transcripts.push(path.join(run, 'home/.claude/projects', dir, f));
      }
    }
    if (transcripts.length === 0) {
      const nativeStream = path.join(run, 'native-claude.jsonl');
      const hasNative = await fs.stat(nativeStream).then(() => true, () => false);
      if (hasNative) transcripts.push(nativeStream);
    }

    const entries = [];
    const seen = new Set();
    for (const file of transcripts) for (const line of (await fs.readFile(file, 'utf8')).split('\n')) {
      if (!line) continue;
      let entry; try { entry = JSON.parse(line); } catch { continue; }
      entries.push(entry);
      for (const b of Array.isArray(entry.message?.content) ? entry.message.content : []) {
        if (b.type !== 'tool_use' || seen.has(b.id)) continue; seen.add(b.id);
        const input = b.input ?? {};
        if (b.name === 'Bash') {
          const cmd = String(input.command ?? '');
          const script = cmd.match(/(?:^|[\s;&|(])(Rscript|python3?|\S*\/python3?)((?:\s+-[A-Za-z]+)*)\s+([^\s'"-]\S*\.(?:R|r|py))(?=\s|$|[;&|)])/);
          if (script) shell.scripts.push(`${path.basename(script[1])}${script[2]} ${script[3]}`);
          else if (/^\s*(\S*\/)?(python3?|Rscript)\b/.test(cmd) || /\bRscript -e\b|\bpython3? -c\b/.test(cmd)) shell.probes++;
          else shell.other++;
        } else if (JSON.stringify(input).includes('kernel.run')) {
          session.cells++;
          const code = String(input.input?.code ?? '');
          const ran = code.match(/source\(\s*["']([^"']+)["']|exec\((?:compile\()?open\(\s*["']([^"']+)["']|%run\s+(\S+)|runpy\.run_path\(\s*["']([^"']+)["']/);
          if (ran) session.scripts.push(ran.slice(1).find(Boolean));
        }
      }
    }

    const parsed = parseTranscriptLedger(entries, {
      weights: tokenWeights,
      target: trial.target,
      stalePaths: trial.stalePaths,
    });
    const deliverables = await collectDeliverableTexts(project, {
      fileQuota: trial.deliverableQuota ?? 4,
      baselineHashes: opts.baselineFileHashes ?? [],
    });
    const sessionSwitches = typeof trial.switches === 'number'
      ? trial.switches
      : (trial.switches && typeof trial.switches === 'object' ? Number(trial.switches[opts.arm] ?? 0) : 0);
    const boundary = computeBoundaryAttention({
      assistantTexts: parsed.boundaryTexts.assistantTexts,
      deliverables,
      followUpUserTexts: parsed.boundaryTexts.followUpUserTexts,
      sessionSwitches,
      tokenOptions: { forceHeuristic: forceHeuristicTokens },
    });

    const state = JSON.parse(await fs.readFile(path.join(project, '.rho/plugins/kernel/state.json'), 'utf8').catch(() => '{"cells":[]}'));
    const saved = new Map();
    for (const cell of state.cells ?? []) for (const s of cell.saved ?? []) saved.set(s.sha256, { cell: cell.number, figure: s.figure, problem: s.figureProblem });
    const files = [], csv = [];
    async function walk(dir) {
      for (const e of await fs.readdir(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name), rel = path.relative(project, p);
        if (e.isDirectory()) { if (!['.rho', '.venv', 'node_modules', '.git'].includes(e.name)) await walk(p); continue; }
        if (images.test(e.name)) {
          const hit = saved.get(createHash('sha256').update(await fs.readFile(p)).digest('hex'));
          files.push({ path: rel, as: hit?.figure ? 'figure' : hit ? 'saved, not a figure' : 'picture', ...(hit?.figure ? { marks: hit.figure.marks, bound: hit.figure.bound } : {}), ...(hit?.problem ? { problem: hit.problem } : {}) });
        } else if (/\.csv$/i.test(e.name) && !rel.startsWith('data/')) {
          const r = await capture(rel).then(() => 'previews', error => `refused: ${error?.error?.message ?? error?.message ?? error}`);
          csv.push({ path: rel, preview: r });
        }
      }
    }
    await walk(project);
    const reportedModels = extractReportedModels(entries);
    const fullAnswer = parsed.boundaryTexts.assistantTexts.join('\n').trim();
    return { shell, session, files, csv, ledger: parsed.ledger, process: parsed.process, boundary, reportedModels, fullAnswer };
  }

  let results;
  if (retally) {
    let lexicalCsvDeclaration = null;
    try {
      ({ lexicalCsvDeclaration } = await import(pathToFileURL(path.join(repo, 'node_modules/@rho-workspace/plugin-tables/dist/index.js')).href));
    } catch {
      lexicalCsvDeclaration = null;
    }
    results = [];
    for (const dir of (await fs.readdir(out)).filter(d => /^run-\d+(?:-[A-Za-z0-9_-]+)?$/.test(d)).sort()) {
      const before = JSON.parse(await fs.readFile(path.join(out, dir, 'result.json'), 'utf8'));
      const project = path.join(out, dir, 'projects', trial.project ?? 'trial');
      const priorCsv = new Map((before.csv ?? []).map(c => [c.path, c.preview]));
      const checkCsv = async rel => {
        if (lexicalCsvDeclaration) return lexicalCsvDeclaration(await fs.readFile(path.join(project, rel)), rel);
        const prev = priorCsv.get(rel);
        if (prev && prev.startsWith('refused:')) throw new Error(prev.replace(/^refused:\s*/, ''));
        const raw = await fs.readFile(path.join(project, rel), 'utf8');
        if (!raw.trim()) throw new Error('empty CSV');
        return { fallback: true };
      };
      const counted = await tally(path.join(out, dir), project, checkCsv, {
        arm: before.arm ?? 'B3',
        baselineFileHashes: before.baselineFileHashes ?? [],
      });
      const { fullAnswer: _omitFull, ...countedSaved } = counted;
      results.push({ ...before, ...countedSaved, ...(counted.fullAnswer ? { fullAnswer: counted.fullAnswer } : {}) });
      await fs.writeFile(path.join(out, dir, 'result.json'), JSON.stringify({ ...before, ...countedSaved }, null, 2));
    }
  } else {
    await fs.mkdir(out, { recursive: true });
    await fs.writeFile(path.join(out, 'trial.json'), JSON.stringify({ ...trial, model, arms: selectedArms, weights: tokenWeights, ...(margin !== null ? { margin } : {}) }, null, 2));
    console.log(`${trial.name}: ${runs} blocks x [${selectedArms.join(', ')}] on ${model} in ${out}`);
    const jobs = [];
    for (let i = 1; i <= runs; i++) for (const arm of selectedArms) jobs.push(oneRun(i, arm));
    results = await Promise.all(jobs);
  }

  const fmtNum = (v) => (typeof v === 'number' && Number.isFinite(v) ? v.toLocaleString('en-US') : '–');
  const fmtPct = (v) => (typeof v === 'number' && Number.isFinite(v) ? `${(v * 100).toFixed(1)}%` : '–');
  const fmtCi = (ci) => (Array.isArray(ci) ? `[${ci[0]}, ${ci[1]}]` : '–');

  const rows = results.map(r => {
    const l = r.ledger, p = r.process, b = r.boundary;
    const uro = l ? `${fmtNum(l.uncached)} / ${fmtNum(l.cached)} / ${fmtNum(l.output)}` : '–';
    const recon = p ? `${p.reconstructionActions} (t→tgt:${p.turnToTarget ?? '–'}, stale:${p.staleReads})` : '–';
    return `| ${r.run} | ${r.arm ?? 'B3'} | ${r.state}${r.error ? ` (${r.error})` : ''} | ${r.seconds ?? '–'} | ${l?.requests ?? '–'} | ${uro} | ${fmtPct(l?.warmCacheHitRate ?? l?.cacheHitRate)} (${l?.prefixMissSpikes ?? 0}) | ${l ? fmtNum(Math.round(l.weightedTokens)) : '–'} | ${recon} | ${b ? `${b.exampleAMinutes.toFixed(2)}m` : '–'} | ${r.session?.scripts.length ?? '–'} | ${r.shell?.scripts.join(', ') || (r.shell ? '–' : '?')} | ${(r.files ?? []).map(f => `${f.path}: ${f.as}${f.marks !== undefined ? ` (${f.bound}/${f.marks})` : ''}`).join('<br>') || '–'} | ${(r.csv ?? []).map(c => `${c.path}: ${c.preview}`).join('<br>') || '–'} |`;
  });

  const ablationLines = [];
  const comparisonsReport = [];
  if (selectedArms.length > 1) {
    const byBlock = new Map();
    for (const r of results) {
      const b = r.block ?? 1;
      byBlock.set(b, { ...(byBlock.get(b) ?? {}), [r.arm]: r });
    }
    const comparisons = [['native', 'B3'], ['native', 'B0'], ['B0', 'B3'], ['B1', 'B3'], ['B2', 'B3']]
      .filter(([a, b]) => selectedArms.includes(a) && selectedArms.includes(b));
    const rawMcNemar = [], rawWilcoxon = [], statsRows = [];
    for (const [baseArm, treatArm] of comparisons) {
      let bOnly = 0, cOnly = 0;
      const secDiffs = [];
      const pairs = [];
      for (const pair of byBlock.values()) {
        const ra = pair[baseArm], rb = pair[treatArm];
        if (!ra || !rb) continue;
        pairs.push({ base: ra, cand: rb });
        const okA = ra.state === 'completed', okB = rb.state === 'completed';
        if (okA && !okB) bOnly++;
        else if (!okA && okB) cOnly++;
        if (typeof ra.seconds === 'number' && typeof rb.seconds === 'number') secDiffs.push(ra.seconds - rb.seconds);
      }
      rawMcNemar.push(binomialTwoSidedP(Math.min(bOnly, cOnly), bOnly + cOnly));
      rawWilcoxon.push(wilcoxonSignedRankP(secDiffs));
      const evalRes = evaluateArmComparison(pairs, { resamples: bootstrapResamples, margin });
      comparisonsReport.push({ label: `${treatArm} vs ${baseArm}`, baseArm, treatArm, ...evalRes });
      statsRows.push({
        label: `${treatArm} vs ${baseArm}`,
        discordant: `${cOnly}:${bOnly}`,
        medianDeltaS: secDiffs.length ? secDiffs.sort((x, y) => x - y)[Math.floor(secDiffs.length / 2)] : 0,
        evalRes,
      });
    }
    const adjMc = holmBonferroni(rawMcNemar), adjWx = holmBonferroni(rawWilcoxon);
    ablationLines.push(
      '',
      '## Paired Blocked Ablation (Quality-Gated Ratio-of-Totals, Bootstrap & 45-Point Boundary Sensitivity)',
      '',
      `Weights: \`alphaU=${tokenWeights.alphaU}, alphaC=${tokenWeights.alphaC}, alphaO=${tokenWeights.alphaO}\` · Non-inferiority margin \`epsilon=${margin ?? 'unregistered'}\` · Bootstrap resamples: \`${bootstrapResamples}\``,
      '',
      '| Comparison | Discordant (win:loss) | McNemar p (Holm) | Median Δs | Wilcoxon p (Holm) | ΔQ [95% CI] | τ ratio [95% CI] | G_tok [95% CI] | Boundary A ratio (45-pt range) | Gate verdict |',
      '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    );
    statsRows.forEach((sr, idx) => {
      const e = sr.evalRes;
      const bs = e.boundarySensitivity;
      const bText = bs.exampleARatio !== null
        ? `${bs.exampleARatio} ([${bs.minRatio}, ${bs.maxRatio}]${bs.directionStableBelow1 ? ', stable <1' : ''})`
        : '–';
      ablationLines.push(
        `| ${sr.label} | ${sr.discordant} | ${adjMc[idx]} | ${sr.medianDeltaS} | ${adjWx[idx]} | ${e.deltaQ} ${fmtCi(e.deltaQCi)} | ${e.weightedTokenRatio ?? '–'} ${fmtCi(e.weightedTokenRatioCi)} | ${e.tokenGainG ?? '–'} ${fmtCi(e.tokenGainGCi)} | ${bText} | \`${e.verdict}\` |`,
      );
    });
  }

  let blindEvalReport = null;
  const blindEvalLines = [];
  if (rubricSpec) {
    blindEvalReport = await runBlindEvalScoring({ results, outDir: out, trial, rubricSpec });
    await fs.writeFile(path.join(out, 'blind-eval-report.json'), JSON.stringify(blindEvalReport, null, 2));
    blindEvalLines.push(
      '',
      '## Blind Deliverable & Continuity Score (7 Dimensions, Failures Retained in Denominator)',
      '',
      '| Arm | N (fail/timeout) | Discovery All-Hit | Minimal Unit Self-Contained | Chat Dup % | Evidence Reachable | `.rho.html` | Split/Rerun Continuity | Expansion 3→5 |',
      '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    );
    for (const [arm, stats] of Object.entries(blindEvalReport.byArm)) {
      blindEvalLines.push(
        `| ${arm} | ${stats.denominatorCount} (${stats.failedOrTimedOutCount}) | ${fmtPct(stats.discoveryAllHitRate)} | ${fmtPct(stats.minimalUnitSelfContainedRate)} | ${fmtPct(stats.chatDuplicationRate)} | ${fmtPct(stats.sourceReachabilityRate)} | ${stats.interactiveHtml.status} | ${stats.splitRerunContinuity.passRate !== null ? fmtPct(stats.splitRerunContinuity.passRate) : 'N/A'} | ${blindEvalReport.sampleExpansion.anyExpanded ? 'EXPAND → 5' : 'HOLD 3'} |`,
      );
    }
  }

  const ledgerReport = {
    ledgerVersion: LEDGER_VERSION,
    generatedAt: new Date().toISOString(),
    trialName: trial.name,
    model,
    arms: selectedArms,
    weights: tokenWeights,
    margin,
    bootstrapResamples,
    retally: Boolean(retally),
    comparisons: comparisonsReport,
    ...(blindEvalReport ? { blindEvalSummary: { overall: blindEvalReport.overall, sampleExpansion: blindEvalReport.sampleExpansion } } : {}),
  };
  await fs.writeFile(path.join(out, 'ledger-report.json'), JSON.stringify(ledgerReport, null, 2));
  if (retally) {
    await fs.appendFile(path.join(out, 'retally-history.jsonl'), JSON.stringify(ledgerReport) + '\n');
  }

  const summary = [`# ${trial.name}`, '', `${results.length} runs, model \`${model}\`, ${ledgerReport.generatedAt}`, '',
    '| Run | Arm | Ended | Seconds | Req N | U / R / O tokens | Warm cache % (miss spikes) | Weighted τ | Recon (t→tgt, stale) | Boundary A (Ex.A) | Session scripts | Shell scripts | Saved images (bound/marks) | CSV previews |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |', ...rows, ...ablationLines, ...blindEvalLines, ''].join('\n');
  await fs.writeFile(path.join(out, 'summary.md'), summary);
  await fs.writeFile(path.join(out, 'results.json'), JSON.stringify(results.map(({ fullAnswer: _omit, ...rest }) => rest), null, 2));
  console.log(summary);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await main();
}
