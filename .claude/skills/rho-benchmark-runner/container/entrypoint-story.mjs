#!/usr/bin/env node
// In-container single- or multi-stage continuous benchmark driver for rho-bench:0.5.14.
//
// Executes inside a fresh `--rm` isolated container with:
//   /input/staging/manifest.json          (read-only stage metadata; NO gold answers, NO reference .ipynb)
//   /input/staging/step-<k>-<sid>/data/*  (read-only raw capsule data files for stage k)
//   /input/staging/step-<k>-<sid>/questions_step<k>.md
//   /out/                                 (per-episode output directory)
//
// Enforces:
//   1. Uniform model pinning across all Claude Code slots & --model CLI flags;
//   2. Hard block on WebSearch / WebFetch via --disallowedTools, permissions.deny, and PreToolUse guard;
//   3. Strict ablation isolation for rho-b0 / rho-b1 via RHO_DISABLE_WORK_DIGEST=1,
//      BENCH_DISABLE_GRAPH_TOOL=1, --disallowedTools mcp__rho__rho_graph_read, and PreToolUse guard;
//   4. Offline tiktoken 0.12.0 o200k_base boundary-attention accounting & deliverable deduplication;
//   5. Redaction of gateway tokens and URLs before persisting any artifact to /out.

import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import {
  DEFAULT_TOKEN_WEIGHTS,
  collectDeliverableTexts,
  computeBoundaryAttention,
  parseTranscriptLedger,
} from './trial-ledger.mjs';

const ARM = process.env.BENCH_ARM ?? 'rho-b3';
const RUN_ID = process.env.BENCH_RUN_ID ?? '1-rho-b3';
const BLOCK_NUM = Number(process.env.BENCH_BLOCK ?? '1');
const SUITE_ID = process.env.BENCH_SUITE_ID ?? 'pa14-story-loop';
const PROJECT_NAME = process.env.BENCH_PROJECT_NAME ?? 'pa14-quorum-sensing';
const PROJECT_LABEL = process.env.BENCH_PROJECT_LABEL ?? 'Pseudomonas aeruginosa quorum-sensing';
const MODEL = process.env.BENCH_MODEL ?? 'westlakehpc/deepseek-v4.1-flash[1m]';
const STEP_MINUTES = Number(process.env.BENCH_STEP_MINUTES ?? '8');
const GATEWAY_URL = process.env.BENCH_ANTHROPIC_BASE_URL ?? '';
const GATEWAY_TOKEN = process.env.BENCH_ANTHROPIC_AUTH_TOKEN ?? '';
const MODEL_CAPS = process.env.BENCH_CLAUDE_MODEL_CAPABILITIES ?? '';

const STAGING_DIR = '/input/staging';
const OUT_DIR = '/out';
const WORK_DIR = '/tmp/rho-story-work';
const GUARD_SCRIPT = '/opt/rho-bench/pretool-guard.mjs';

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function redactText(text) {
  let out = String(text ?? '');
  if (GATEWAY_TOKEN && GATEWAY_TOKEN.length >= 6) out = out.split(GATEWAY_TOKEN).join('<REDACTED_TOKEN>');
  if (GATEWAY_URL && GATEWAY_URL.length >= 8) out = out.split(GATEWAY_URL).join('<REDACTED_GATEWAY_URL>');
  out = out.replace(/host\.docker\.internal:\d+/g, '<REDACTED_GATEWAY_HOST>');
  out = out.replace(/\/Users\/[A-Za-z0-9._-]+/g, '<REDACTED_HOST_HOME>');
  return out;
}

function redactObject(value) {
  return JSON.parse(redactText(JSON.stringify(value)));
}

function cmdVersion(bin, args = ['--version']) {
  const p = spawnSync(bin, args, { encoding: 'utf8', timeout: 10000 });
  return (p.stdout || p.stderr || '').trim().split('\n')[0] || 'unknown';
}

async function copyTree(src, dst, skipNames = new Set(['.venv', 'node_modules', '.git']), redactPredicate = null) {
  await fs.mkdir(dst, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (skipNames.has(entry.name)) continue;
    const from = path.join(src, entry.name);
    const to = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      await copyTree(from, to, skipNames, redactPredicate);
    } else if (entry.isFile()) {
      if (redactPredicate && redactPredicate(to)) {
        const text = await fs.readFile(from, 'utf8');
        await fs.writeFile(to, redactText(text), 'utf8');
      } else {
        await fs.copyFile(from, to);
      }
    }
  }
}

async function rpcCall(url, method, body, token = null) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  const response = await fetch(new URL('/api/v2/' + method, url), {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  const payload = await response.json();
  if (!payload.ok) {
    throw Object.assign(new Error(payload.error?.message ?? `${method} failed`), { error: payload.error });
  }
  return payload.value;
}

async function createClaudeWrapper(wrapperPath, disallowedTools) {
  const claudeBin = spawnSync('which', ['claude'], { encoding: 'utf8' }).stdout.trim() || '/usr/local/bin/claude';
  const slots = [
    'ANTHROPIC_MODEL',
    'ANTHROPIC_DEFAULT_OPUS_MODEL',
    'ANTHROPIC_DEFAULT_SONNET_MODEL',
    'ANTHROPIC_DEFAULT_HAIKU_MODEL',
    'ANTHROPIC_SMALL_FAST_MODEL',
    'ANTHROPIC_DEFAULT_FABLE_MODEL',
  ];
  await fs.writeFile(
    wrapperPath,
    `#!/usr/bin/env node
import { spawn } from 'node:child_process';
const model = ${JSON.stringify(MODEL)};
const disallowed = ${JSON.stringify(disallowedTools.join(','))};
const slots = ${JSON.stringify(slots)};
const env = { ...process.env };
if (process.env.BENCH_ANTHROPIC_BASE_URL) env.ANTHROPIC_BASE_URL = process.env.BENCH_ANTHROPIC_BASE_URL;
if (process.env.BENCH_ANTHROPIC_AUTH_TOKEN) env.ANTHROPIC_AUTH_TOKEN = process.env.BENCH_ANTHROPIC_AUTH_TOKEN;
if (process.env.BENCH_CLAUDE_MODEL_CAPABILITIES) env.CLAUDE_CODE_MODEL_CAPABILITIES = process.env.BENCH_CLAUDE_MODEL_CAPABILITIES;
for (const k of slots) env[k] = model;
delete env.CLAUDE_CODE_AUTO_MODE_SERVER;
delete env.BENCH_ANTHROPIC_BASE_URL;
delete env.BENCH_ANTHROPIC_AUTH_TOKEN;
delete env.BENCH_CLAUDE_MODEL_CAPABILITIES;

const argv = [];
const raw = process.argv.slice(2);
for (let i = 0; i < raw.length; i++) {
  if (raw[i] === '--model' && i + 1 < raw.length) {
    argv.push('--model', model);
    i++;
  } else if (raw[i].startsWith('--model=')) {
    argv.push('--model=' + model);
  } else {
    argv.push(raw[i]);
  }
}
if (disallowed) {
  argv.push('--disallowedTools', disallowed);
}

const child = spawn(${JSON.stringify(claudeBin)}, argv, { stdio: 'inherit', env });
for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, () => child.kill(sig));
child.on('exit', code => process.exit(code ?? 1));
`,
    { mode: 0o700 }
  );
}

async function listTranscriptFiles(homeDir) {
  const root = path.join(homeDir, '.claude', 'projects');
  const found = [];
  for (const dir of (await fs.readdir(root).catch(() => [])).sort()) {
    const sub = path.join(root, dir);
    for (const f of (await fs.readdir(sub).catch(() => [])).sort()) {
      if (f.endsWith('.jsonl')) found.push(path.join(sub, f));
    }
  }
  return found;
}

async function parseAndExportStepTranscripts(stepNum, files, stepInfo, priorDataFiles, projectDir, baselineHashes) {
  const entries = [];
  let graphReadCalls = 0;
  let webCalls = 0;
  const modelsObserved = new Set();
  const exported = [];
  const outTranscriptsDir = path.join(OUT_DIR, 'transcripts');
  await fs.mkdir(outTranscriptsDir, { recursive: true });

  for (let idx = 0; idx < files.length; idx++) {
    const raw = await fs.readFile(files[idx], 'utf8').catch(() => '');
    const outName = `step-${stepNum}-part-${idx + 1}.jsonl`;
    await fs.writeFile(path.join(outTranscriptsDir, outName), redactText(raw), 'utf8');
    exported.push(`transcripts/${outName}`);

    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      let entry;
      try { entry = JSON.parse(line); } catch { continue; }
      entries.push(entry);
      const msg = entry.message;
      if (typeof msg?.model === 'string' && msg.model) modelsObserved.add(msg.model);
      for (const b of Array.isArray(msg?.content) ? msg.content : []) {
        if (b?.type === 'tool_use') {
          if (b.name === 'WebSearch' || b.name === 'WebFetch') webCalls++;
          if (
            b.name === 'mcp__rho__rho_graph_read' ||
            (b.name === 'mcp__rho__rho_call' && /(?:^|\.)graph\.(?:read|digest)$/i.test(String(b.input?.operation ?? b.input?.method ?? ''))) ||
            (b.name === 'Bash' && /\brho\s+graph\b/.test(String(b.input?.command ?? '')))
          ) {
            graphReadCalls++;
          }
        }
      }
    }
  }

  const staleCandidates = priorDataFiles.filter(f => !stepInfo.dataFiles.includes(f));
  const parsed = parseTranscriptLedger(entries, {
    weights: DEFAULT_TOKEN_WEIGHTS,
    target: { paths: stepInfo.dataFiles },
    stalePaths: staleCandidates,
  });

  const deliverables = await collectDeliverableTexts(projectDir, {
    fileQuota: 4,
    baselineHashes,
  });
  const boundary = computeBoundaryAttention({
    assistantTexts: parsed.boundaryTexts.assistantTexts,
    deliverables,
    followUpUserTexts: parsed.boundaryTexts.followUpUserTexts,
    sessionSwitches: stepNum > 1 ? 1 : 0,
  });

  return {
    transcriptFiles: exported,
    modelsObserved: [...modelsObserved],
    graphReadCalls,
    webCalls,
    ledger: parsed.ledger,
    process: parsed.process,
    boundary,
  };
}

function buildStepPrompt(stepNum, totalSteps, shortId) {
  if (totalSteps === 1) {
    return (
      `Read \`questions_step1.md\` and carefully inspect all data files in this project folder (${shortId}). ` +
      `Check for data-hygiene traps (such as blank padding rows, multi-row headers, missing values, or per-question statistical model specifications), ` +
      `run the analysis in R or Python using local offline packages, save your analysis script(s) in this folder, ` +
      `and write the final answers to \`answers_step1.json\` as a valid JSON object keyed by question id. ` +
      `Verify \`answers_step1.json\` exists and contains every question id before finishing.`
    );
  }
  return (
    `This is Stage ${stepNum} of ${totalSteps} (${shortId}) in an ongoing ${PROJECT_LABEL} ` +
    `research project in this folder. ` +
    `Read \`questions_step${stepNum}.md\`, orient on the existing workspace files and prior stage work ` +
    `(reusing verified intermediate objects or prior findings where appropriate rather than redoing earlier stages), ` +
    `run the analysis in R or Python using local offline packages, save your stage analysis script(s) in this folder, ` +
    `and write the final answers for Stage ${stepNum} to \`answers_step${stepNum}.json\` as a valid JSON object keyed by question id. ` +
    `Verify \`answers_step${stepNum}.json\` exists and contains every Stage ${stepNum} question id before finishing.`
  );
}

async function stageStepInputs(stepInfo, projectDir, baselineHashSet) {
  const stepSrcDir = path.join(STAGING_DIR, `step-${stepInfo.step}-${stepInfo.shortId}`);
  const dataSrcDir = path.join(stepSrcDir, 'data');
  const stagedNow = [];
  const reusedIdentical = [];

  for (const rel of stepInfo.dataFiles) {
    const src = path.join(dataSrcDir, rel);
    const dst = path.join(projectDir, rel);
    await fs.mkdir(path.dirname(dst), { recursive: true });
    const srcBytes = await fs.readFile(src);
    const hSrc = sha256(srcBytes);
    baselineHashSet.add(hSrc);
    if (existsSync(dst)) {
      const hDst = sha256(await fs.readFile(dst));
      if (hSrc === hDst) {
        reusedIdentical.push(rel);
        continue;
      }
    }
    await fs.writeFile(dst, srcBytes);
    stagedNow.push(rel);
  }
  const qSrc = path.join(stepSrcDir, `questions_step${stepInfo.step}.md`);
  const qBytes = await fs.readFile(qSrc);
  baselineHashSet.add(sha256(qBytes));
  await fs.writeFile(path.join(projectDir, `questions_step${stepInfo.step}.md`), qBytes);
  return { stagedNow, reusedIdentical };
}

async function runBareCliStep(prompt, projectDir, baseEnv, wrapperPath, allowedTools, logFile) {
  const started = Date.now();
  let timedOut = false;
  const logHandle = await fs.open(logFile, 'w');
  const child = spawn(
    wrapperPath,
    [
      '-p', prompt,
      '--output-format', 'stream-json',
      '--verbose',
      '--permission-mode', 'dontAsk',
      '--allowedTools', ...allowedTools,
    ],
    { cwd: projectDir, env: baseEnv, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  child.stdout.on('data', chunk => { logHandle.write(redactText(chunk.toString('utf8'))).catch(() => {}); });
  child.stderr.on('data', chunk => { logHandle.write(redactText(chunk.toString('utf8'))).catch(() => {}); });

  const timer = setTimeout(() => {
    timedOut = true;
    child.kill('SIGTERM');
    setTimeout(() => { if (child.exitCode === null) child.kill('SIGKILL'); }, 3000);
  }, STEP_MINUTES * 60000);

  const code = await new Promise(resolve => {
    child.on('exit', c => resolve(c ?? 1));
    child.on('error', () => resolve(1));
  });
  clearTimeout(timer);
  await logHandle.close().catch(() => {});

  return {
    seconds: Math.round((Date.now() - started) / 1000),
    state: timedOut ? 'timed_out' : (code === 0 ? 'completed' : `exit_${code}`),
  };
}

async function runRhoStep(prompt, stepNum, rhoCtx) {
  const started = Date.now();
  const { personCall, projectId } = rhoCtx;
  const { conversation } = await personCall('conversation.start', {
    projectId,
    changeId: `${SUITE_ID}-step-${stepNum}-${started}`,
    text: prompt,
  });
  let state = 'unknown';
  for (;;) {
    await new Promise(r => setTimeout(r, 3000));
    const read = await personCall('conversation.read', {
      projectId,
      conversationId: conversation.conversationId,
    });
    const turn = read.turns?.at(-1);
    if (read.conversation?.waitingPermission) {
      state = 'permission_pending';
      break;
    }
    if (turn && turn.state !== 'running') {
      state = turn.state;
      break;
    }
    if (Date.now() - started > STEP_MINUTES * 60000) {
      state = 'timed_out';
      await personCall('conversation.stop', {
        projectId,
        conversationId: conversation.conversationId,
        turnId: turn?.id,
      }).catch(() => {});
      break;
    }
  }
  return {
    seconds: Math.round((Date.now() - started) / 1000),
    state,
    conversationId: conversation.conversationId,
  };
}

async function main() {
  if (!['bare-cli', 'rho-b0', 'rho-b1', 'rho-b2', 'rho-b3'].includes(ARM)) {
    throw new Error(`Unsupported BENCH_ARM "${ARM}"`);
  }

  const manifest = JSON.parse(await fs.readFile(path.join(STAGING_DIR, 'manifest.json'), 'utf8'));
  await fs.rm(WORK_DIR, { recursive: true, force: true });

  const homeDir = path.join(WORK_DIR, 'home');
  const projectsRoot = path.join(WORK_DIR, 'projects');
  const projectDir = path.join(projectsRoot, PROJECT_NAME);
  const stateDir = path.join(WORK_DIR, 'state');
  const mplDir = path.join(WORK_DIR, 'mpl');
  const logsDir = path.join(OUT_DIR, 'step-logs');

  await fs.mkdir(path.join(homeDir, '.claude'), { recursive: true, mode: 0o700 });
  await fs.mkdir(projectDir, { recursive: true });
  await fs.mkdir(stateDir, { recursive: true });
  await fs.mkdir(mplDir, { recursive: true });
  await fs.mkdir(logsDir, { recursive: true });

  const isRho = ARM.startsWith('rho-');
  const enableNotes = ARM === 'rho-b1' || ARM === 'rho-b2' || ARM === 'rho-b3';
  const allowGraph = ARM === 'rho-b2' || ARM === 'rho-b3';
  const enableDigest = ARM === 'rho-b3';

  const disallowedTools = [
    'WebSearch',
    'WebFetch',
    ...(!allowGraph ? ['mcp__rho__rho_graph_read'] : []),
  ];
  const allowedTools = isRho
    ? [
        'mcp__rho__rho_index',
        'mcp__rho__rho_resolve',
        'mcp__rho__rho_call',
        'mcp__rho__rho_read',
        ...(allowGraph ? ['mcp__rho__rho_graph_read'] : []),
        'Read', 'Glob', 'Grep', 'Write', 'Edit', 'Bash',
      ]
    : ['Read', 'Glob', 'Grep', 'Write', 'Edit', 'Bash'];

  await fs.writeFile(
    path.join(homeDir, '.claude', 'settings.json'),
    JSON.stringify({
      model: 'sonnet[1m]',
      permissions: {
        defaultMode: 'dontAsk',
        allow: allowedTools,
        deny: disallowedTools,
      },
      hooks: {
        PreToolUse: [
          {
            matcher: '*',
            hooks: [
              {
                type: 'command',
                command: `node '${GUARD_SCRIPT}'`,
                timeout: 10,
              },
            ],
          },
        ],
      },
    }, null, 2) + '\n',
    { mode: 0o600 }
  );

  if (ARM === 'rho-b1' && existsSync(path.join(STAGING_DIR, 'HANDOFF.md'))) {
    await fs.copyFile(path.join(STAGING_DIR, 'HANDOFF.md'), path.join(projectDir, 'HANDOFF.md'));
  }

  const wrapperPath = path.join(WORK_DIR, 'claude-wrapper');
  await createClaudeWrapper(wrapperPath, disallowedTools);

  const baseEnv = {
    PATH: process.env.PATH,
    HOME: homeDir,
    TMPDIR: '/tmp',
    LANG: 'en_US.UTF-8',
    LC_ALL: 'en_US.UTF-8',
    TIKTOKEN_CACHE_DIR: process.env.TIKTOKEN_CACHE_DIR ?? '/opt/rho-bench/tiktoken-cache',
    RHO_CLAUDE: wrapperPath,
    MPLCONFIGDIR: mplDir,
    BENCH_ANTHROPIC_BASE_URL: GATEWAY_URL,
    BENCH_ANTHROPIC_AUTH_TOKEN: GATEWAY_TOKEN,
    ...(MODEL_CAPS ? { BENCH_CLAUDE_MODEL_CAPABILITIES: MODEL_CAPS } : {}),
    ...(!enableNotes ? { RHO_DISABLE_NOTES_INSTRUCTIONS: '1' } : {}),
    ...(!allowGraph ? { RHO_DISABLE_WORK_GRAPH: '1', BENCH_DISABLE_GRAPH_TOOL: '1' } : {}),
    ...(!enableDigest ? { RHO_DISABLE_WORK_DIGEST: '1' } : {}),
  };

  let service = null;
  let serviceLog = null;
  let rhoCtx = null;
  const stepRecords = [];
  const cumulativeDataFiles = [];
  const baselineHashSet = new Set();
  const allObservedModels = new Set();

  try {
    if (isRho) {
      serviceLog = await fs.open(path.join(OUT_DIR, 'service.log'), 'w');
      service = spawn('rho', [
        '--root', projectsRoot,
        '--state-dir', stateDir,
        '--example', 'off',
        '--port', '0',
      ], { env: baseEnv, stdio: ['ignore', 'pipe', 'pipe'] });

      let readyBuffer = '';
      let readyInfo = null;
      service.stdout.on('data', chunk => {
        const text = chunk.toString('utf8');
        serviceLog.write(redactText(text)).catch(() => {});
        if (!readyInfo) {
          readyBuffer += text;
          let idx;
          while ((idx = readyBuffer.indexOf('\n')) >= 0) {
            const line = readyBuffer.slice(0, idx).trim();
            readyBuffer = readyBuffer.slice(idx + 1);
            if (!line) continue;
            try {
              const parsed = JSON.parse(line);
              if (parsed.ready) { readyInfo = parsed.ready; break; }
            } catch {}
          }
        }
      });
      service.stderr.on('data', chunk => {
        serviceLog.write(redactText(chunk.toString('utf8'))).catch(() => {});
      });

      for (let i = 0; i < 300 && !readyInfo; i++) {
        if (service.exitCode !== null) throw new Error(`Rho exited early with code ${service.exitCode}`);
        await new Promise(r => setTimeout(r, 100));
      }
      if (!readyInfo) throw new Error('Timed out waiting for Rho readiness line');

      const conn = JSON.parse(await fs.readFile(readyInfo.connectionFile, 'utf8'));
      const operatorCall = (method, body = {}) => rpcCall(conn.url, method, body, conn.token);
      const personCall = (method, body = {}) => rpcCall(readyInfo.url, method, body, null);
      const opened = await operatorCall('project.open', { path: PROJECT_NAME });
      rhoCtx = { operatorCall, personCall, projectId: opened.id };
    } else {
      await fs.writeFile(path.join(OUT_DIR, 'service.log'), 'standalone bare-cli mode (no Rho daemon)\n', 'utf8');
    }

    for (const stepInfo of manifest) {
      const beforeTranscripts = new Set(await listTranscriptFiles(homeDir));
      const priorFiles = [...cumulativeDataFiles];
      const staged = await stageStepInputs(stepInfo, projectDir, baselineHashSet);
      for (const f of stepInfo.dataFiles) {
        if (!cumulativeDataFiles.includes(f)) cumulativeDataFiles.push(f);
      }

      const prompt = buildStepPrompt(stepInfo.step, manifest.length, stepInfo.shortId);
      let execInfo;
      try {
        if (isRho) {
          execInfo = await runRhoStep(prompt, stepInfo.step, rhoCtx);
        } else {
          execInfo = await runBareCliStep(
            prompt,
            projectDir,
            baseEnv,
            wrapperPath,
            allowedTools,
            path.join(logsDir, `step-${stepInfo.step}.stream.jsonl`)
          );
        }
      } catch (err) {
        execInfo = { seconds: 0, state: 'error', error: redactText(String(err?.message ?? err)).slice(0, 240) };
      }

      const afterTranscripts = await listTranscriptFiles(homeDir);
      const newFiles = afterTranscripts.filter(f => !beforeTranscripts.has(f));
      const metrics = await parseAndExportStepTranscripts(
        stepInfo.step,
        newFiles,
        stepInfo,
        priorFiles,
        projectDir,
        [...baselineHashSet]
      );
      for (const m of metrics.modelsObserved) allObservedModels.add(m);

      stepRecords.push({
        step: stepInfo.step,
        shortId: stepInfo.shortId,
        phase: stepInfo.phase,
        title: stepInfo.title,
        stagedNow: staged.stagedNow,
        reusedIdentical: staged.reusedIdentical,
        workspaceDataFileCount: cumulativeDataFiles.length,
        ...execInfo,
        transcriptFiles: metrics.transcriptFiles,
        metrics,
      });
    }
  } finally {
    if (service && service.exitCode === null) {
      service.kill('SIGTERM');
      await new Promise(r => setTimeout(r, 2000));
      if (service.exitCode === null) service.kill('SIGKILL');
    }
    if (serviceLog) await serviceLog.close().catch(() => {});

    await copyTree(
      projectDir,
      path.join(OUT_DIR, 'project'),
      new Set(['.venv', 'node_modules', '.git']),
      dst => dst.includes(`${path.sep}.rho${path.sep}`) && /\.(json|jsonl|log|txt|md)$/i.test(dst)
    ).catch(() => {});

    const rawResult = {
      suiteId: SUITE_ID,
      runId: RUN_ID,
      block: BLOCK_NUM,
      arm: ARM,
      enableNotes,
      allowGraph,
      enableDigest,
      modelConfigured: MODEL,
      modelsObservedInTranscript: [...allObservedModels],
      runtimeVersions: {
        rho: isRho ? cmdVersion('rho') : null,
        claude: cmdVersion('claude'),
        node: process.version,
        rscript: cmdVersion('Rscript'),
        python3: cmdVersion('python3'),
      },
      steps: stepRecords,
    };
    await fs.writeFile(path.join(OUT_DIR, 'raw-episode.json'), JSON.stringify(redactObject(rawResult), null, 2) + '\n', 'utf8');
  }
}

main().catch(err => {
  process.stderr.write(redactText(String(err?.stack ?? err)) + '\n');
  process.exit(1);
});
