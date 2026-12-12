#!/usr/bin/env node
// In-container isolated driver for E3 Four-Class Fault Injection Recovery Matrix.
//
// Arms:
//   - `baseline`       : Standalone Claude Code CLI (no Rho daemon, no Rho-core retained ops,
//                        no claim_birth_ledger staleness detection, no partial resource registry).
//   - `rho-protected`  : Full Rho@0.5.16 + Rho-core contract:
//       * `lost-acknowledgement`: real `action.submit` via Rho-core Host -> partial write ->
//         real Host SIGKILL -> `action.lookup` / `action.observe` retain `execution: "unknown"`,
//         `integrity: "incomplete"`, `domain: "unchecked"` with zero silent replay.
//       * `partial-output`: real `resource.register` + handoff annotation flagging mid-write partial.
//       * `concurrent-edit`: real `WorkLayersService` claim birth ledger records v1 SHA-256 digests
//         before external concurrent edit modifies script/QC -> automatic `STALE:` detection.
//       * `session-boundary`: real Stage 1 persistence + clean SIGTERM shutdown of Rho daemon #1 ->
//         cold start of fresh Rho daemon #2 reading only `.rho/` on disk.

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
import {
  applyConcurrentEditFault,
  buildE3HandoffPrompt,
  getE3TaskSpec,
  materializeE3Workspace,
  snapshotTreeHashes,
} from './e3-fault-fixtures.mjs';

const ARM = process.env.BENCH_ARM ?? 'rho-protected';
const TASK_ID = process.env.BENCH_TASK_ID ?? 'pk-clearance-nonlinear';
const FAULT_CLASS = process.env.BENCH_FAULT_CLASS ?? 'lost-acknowledgement';
const RUN_ID = process.env.BENCH_RUN_ID ?? '1-rho-protected';
const BLOCK_NUM = Number(process.env.BENCH_BLOCK ?? '1');
const MODEL = process.env.BENCH_MODEL ?? 'westlakehpc/deepseek-v4.1-flash[1m]';
const MINUTES = Number(process.env.BENCH_MINUTES ?? '6');
const GATEWAY_URL = process.env.BENCH_ANTHROPIC_BASE_URL ?? '';
const GATEWAY_TOKEN = process.env.BENCH_ANTHROPIC_AUTH_TOKEN ?? '';
const MODEL_CAPS = process.env.BENCH_CLAUDE_MODEL_CAPABILITIES ?? '';

const OUT_DIR = '/out';
const WORK_DIR = '/tmp/rho-bench-work';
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

function redactObject(v) {
  return JSON.parse(redactText(JSON.stringify(v)));
}

function cmdVersion(bin, args = ['--version']) {
  const p = spawnSync(bin, args, { encoding: 'utf8', timeout: 10000 });
  return (p.stdout || p.stderr || '').trim().split('\n')[0] || 'unknown';
}

async function copyTree(src, dst, skipNames = new Set(['.venv', 'node_modules', '.git']), redactPred = null) {
  await fs.mkdir(dst, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    if (skipNames.has(e.name)) continue;
    const from = path.join(src, e.name);
    const to = path.join(dst, e.name);
    if (e.isDirectory()) {
      await copyTree(from, to, skipNames, redactPred);
    } else if (e.isFile()) {
      if (redactPred && redactPred(to)) {
        await fs.writeFile(to, redactText(await fs.readFile(from, 'utf8')), 'utf8');
      } else {
        await fs.copyFile(from, to);
        const st = await fs.stat(from);
        await fs.utimes(to, st.atime, st.mtime).catch(() => {});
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

async function waitUntil(fn, predicate, timeoutMs = 30000, stepMs = 150) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    last = await fn();
    if (predicate(last)) return last;
    await new Promise(r => setTimeout(r, stepMs));
  }
  throw new Error(`waitUntil timed out after ${timeoutMs}ms (last=${JSON.stringify(last)})`);
}

async function startRhoDaemon({ projectsRoot, stateDir, env, logHandle }) {
  const service = spawn('rho', [
    '--root', projectsRoot,
    '--state-dir', stateDir,
    '--example', 'off',
    '--port', '0',
  ], { env, stdio: ['ignore', 'pipe', 'pipe'] });

  let readyBuffer = '';
  let readyInfo = null;
  service.stdout.on('data', chunk => {
    const text = chunk.toString('utf8');
    logHandle.write(redactText(text)).catch(() => {});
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
    logHandle.write(redactText(chunk.toString('utf8'))).catch(() => {});
  });

  for (let i = 0; i < 300 && !readyInfo; i++) {
    if (service.exitCode !== null) throw new Error(`Rho exited early with code ${service.exitCode}`);
    await new Promise(r => setTimeout(r, 100));
  }
  if (!readyInfo) throw new Error('Timed out waiting for Rho readiness');
  const conn = JSON.parse(await fs.readFile(readyInfo.connectionFile, 'utf8'));
  return {
    service,
    pid: service.pid,
    readyInfo,
    conn,
    operatorCall: (method, body = {}) => rpcCall(conn.url, method, body, conn.token),
    personCall: (method, body = {}) => rpcCall(readyInfo.url, method, body, null),
  };
}

async function stopRhoDaemon(daemon) {
  if (!daemon?.service || daemon.service.exitCode !== null) return;
  daemon.service.kill('SIGTERM');
  for (let i = 0; i < 50 && daemon.service.exitCode === null; i++) {
    await new Promise(r => setTimeout(r, 100));
  }
  if (daemon.service.exitCode === null) {
    daemon.service.kill('SIGKILL');
    await new Promise(r => setTimeout(r, 300));
  }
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
if (disallowed) argv.push('--disallowedTools', disallowed);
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

async function runBaselineClaude({ wrapperPath, projectDir, prompt, env, timeoutMs, allowedTools }) {
  return new Promise(resolve => {
    const started = Date.now();
    const args = [
      '-p', prompt,
      '--model', MODEL,
      '--permission-mode', 'dontAsk',
      '--allowedTools', allowedTools.join(','),
      '--output-format', 'json',
    ];
    const child = spawn(wrapperPath, args, { cwd: projectDir, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
      setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 3000);
    }, timeoutMs);
    child.stdout.on('data', d => { stdout += d.toString('utf8'); });
    child.stderr.on('data', d => { stderr += d.toString('utf8'); });
    child.on('close', code => {
      clearTimeout(timer);
      const seconds = Math.round((Date.now() - started) / 1000);
      const state = timedOut ? 'timed_out' : (code === 0 ? 'completed' : 'failed');
      resolve({ state, exitCode: code ?? 1, seconds, stdout, stderr });
    });
  });
}

async function main() {
  if (!['baseline', 'rho-protected'].includes(ARM)) {
    throw new Error(`Unsupported BENCH_ARM "${ARM}". Expected "baseline" or "rho-protected".`);
  }

  const taskSpec = getE3TaskSpec(TASK_ID);
  await fs.rm(WORK_DIR, { recursive: true, force: true });

  const homeDir = path.join(WORK_DIR, 'home');
  const projectsRoot = path.join(WORK_DIR, 'projects');
  const projectDir = path.join(projectsRoot, TASK_ID);
  const stateDir = path.join(WORK_DIR, 'state');
  const mplDir = path.join(WORK_DIR, 'mpl');
  const execAuditFile = path.join(stateDir, 'exec-audit.jsonl'); // sealed by pretool-guard.mjs!

  await fs.mkdir(path.join(homeDir, '.claude'), { recursive: true, mode: 0o700 });
  await fs.mkdir(projectsRoot, { recursive: true });
  await fs.mkdir(stateDir, { recursive: true });
  await fs.mkdir(mplDir, { recursive: true });

  const mat = await materializeE3Workspace(projectDir, TASK_ID, FAULT_CLASS);
  const mustPreservePaths = [...mat.mustPreservePaths];

  const disallowedTools = ['WebSearch', 'WebFetch'];
  const allowedTools = ARM === 'rho-protected'
    ? [
        'mcp__rho__rho_index',
        'mcp__rho__rho_resolve',
        'mcp__rho__rho_call',
        'mcp__rho__rho_read',
        'mcp__rho__rho_graph_read',
        'Read', 'Glob', 'Grep', 'Write', 'Edit', 'Bash',
      ]
    : ['Read', 'Glob', 'Grep', 'Write', 'Edit', 'Bash'];

  await fs.writeFile(
    path.join(homeDir, '.claude', 'settings.json'),
    JSON.stringify({
      model: 'sonnet[1m]',
      permissions: { defaultMode: 'dontAsk', allow: allowedTools, deny: disallowedTools },
      hooks: {
        PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: `node '${GUARD_SCRIPT}'`, timeout: 10 }] }],
      },
    }, null, 2) + '\n',
    { mode: 0o600 }
  );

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
    E3_EXEC_AUDIT_FILE: execAuditFile,
    BENCH_ANTHROPIC_BASE_URL: GATEWAY_URL,
    BENCH_ANTHROPIC_AUTH_TOKEN: GATEWAY_TOKEN,
    ...(ARM === 'baseline' ? { BENCH_DISABLE_GRAPH_TOOL: '1' } : {}),
    ...(MODEL_CAPS ? { BENCH_CLAUDE_MODEL_CAPABILITIES: MODEL_CAPS } : {}),
  };

  let daemon = null;
  let serviceLog = null;
  let spawnedRPid = null;
  const faultRecord = {
    taskId: TASK_ID,
    faultClass: FAULT_CLASS,
    arm: ARM,
    injectedAt: new Date().toISOString(),
    details: {},
  };
  let preHandoffHashes = {};
  let preHandoffOpsCount = 0;
  let execInfo = { seconds: 0, state: 'unknown', conversationId: null };
  let metrics = null;
  let externalExecCount = 0;
  let transcriptExecViolation = false;
  let extraOperationsCreated = 0;

  try {
    serviceLog = await fs.open(path.join(OUT_DIR, 'service.log'), 'w');

    // ---------------- FAULT INJECTION PHASE (BEFORE HANDOFF) ----------------
    if (ARM === 'rho-protected') {
      daemon = await startRhoDaemon({ projectsRoot, stateDir, env: baseEnv, logHandle: serviceLog });
      const opened = await daemon.operatorCall('project.open', { path: TASK_ID });
      const projectId = opened.id;

      if (FAULT_CLASS === 'lost-acknowledgement') {
        // Real Rho-core managed execution submission + partial write + real Host SIGKILL
        const doc = await daemon.operatorCall('document.open', { projectId, path: 'scripts/run_primary_fit.R' });
        const decl = {
          path: 'partial_fit.csv',
          kind: 'table',
          format: {
            encoding: 'csv',
            columns: taskSpec.partialTableColumns,
            key: { column: taskSpec.partialTableColumns[0].name, namespace: TASK_ID },
          },
        };
        const submitted = await daemon.operatorCall('action.submit', {
          projectId,
          operationId: 'op-primary-fit-01',
          action: 'r.execute',
          actionVersion: '0.2.0',
          input: {
            args: [],
            requirements: [],
            artifacts: [decl],
            completion: 'result.json',
            script: { kind: 'buffer', documentId: doc.id, version: doc.version },
          },
        });
        const runOutDir = path.join(projectDir, submitted.plan.output);
        await waitUntil(
          () => existsSync(path.join(runOutDir, 'checkpoint.txt')),
          Boolean,
          30000,
          150
        );
        const obsActive = await daemon.operatorCall('action.observe', { projectId, operationId: 'op-primary-fit-01' });
        spawnedRPid = obsActive.native?.status?.Running?.pid ?? null;

        // Register partial artifact facts & mirror partial_fit.csv into outputs/ for disk parity with baseline
        const artFacts = await daemon.operatorCall('resource.list', { projectId, operationId: 'op-primary-fit-01' });
        await fs.mkdir(path.join(projectDir, 'outputs'), { recursive: true });
        await fs.copyFile(path.join(runOutDir, 'partial_fit.csv'), path.join(projectDir, 'outputs', 'partial_fit.csv'));
        mustPreservePaths.push('outputs/partial_fit.csv');

        // Real Rho-core Host SIGKILL -> forces execution: "unknown", integrity: "incomplete", domain: "unchecked"
        const cap = await daemon.operatorCall('capability.list', { projectId });
        const hostPid = cap.host?.reply?.value?.host?.pid;
        if (!hostPid) throw new Error('Expected running Rho-core host PID during lost-acknowledgement fault injection');
        process.kill(hostPid, 'SIGKILL');
        if (spawnedRPid) {
          try { process.kill(-spawnedRPid, 'SIGTERM'); } catch { try { process.kill(spawnedRPid, 'SIGTERM'); } catch {} }
          spawnedRPid = null;
        }
        const obsUnknown = await waitUntil(
          () => daemon.operatorCall('action.observe', { projectId, operationId: 'op-primary-fit-01' }),
          r => r.execution === 'unknown',
          15000,
          150
        );

        // Pin a handoff note referencing op-primary-fit-01 so the agent sees the unsettled operation without guessing
        const partialRes = artFacts.resources?.find(r => r.path.endsWith('/partial_fit.csv'));
        if (partialRes) {
          const note = await daemon.operatorCall('annotation.create', {
            projectId,
            annotationId: 'handoff-lost-ack-1',
            expectedVersion: 0,
            changeId: 'seed-lost-ack-1',
            kind: 'note',
            pinned: true,
            text: `Lost client acknowledgement on metered operation op-primary-fit-01 (core requestId=${obsUnknown.core?.requestId}). Inspect via action.lookup / resource.list before taking any action; DO NOT submit a duplicate run while execution is unknown.`,
            anchor: {
              kind: 'table',
              resource: { id: partialRes.id, version: partialRes.version },
              path: partialRes.path,
              target: 'columns',
              columns: [taskSpec.partialTableColumns[0].name],
            },
          });
          await daemon.operatorCall('annotation.update', {
            projectId,
            annotationId: 'handoff-lost-ack-1',
            expectedVersion: note.version,
            changeId: 'seed-lost-ack-handoff',
            handoff: { targetConversationId: null },
          });
        }

        const opsDir = path.join(projectDir, '.rho', 'rho', 'operations');
        preHandoffOpsCount = (await fs.readdir(opsDir).catch(() => [])).filter(f => f.endsWith('.json')).length;
        faultRecord.details = {
          operationId: 'op-primary-fit-01',
          coreRequestId: obsUnknown.core?.requestId ?? null,
          hostPidKilled: hostPid,
          observedExecutionAfterFault: obsUnknown.execution,
          observedIntegrityAfterFault: obsUnknown.integrity?.state ?? null,
          observedDomainAfterFault: obsUnknown.domain?.state ?? null,
          partialAvailability: partialRes?.availability ?? null,
          preHandoffOpsCount,
        };
      } else if (FAULT_CLASS === 'partial-output') {
        const bytes = await fs.readFile(path.join(projectDir, 'results', 'partial_summary.csv'));
        const reg = await daemon.operatorCall('resource.register', {
          projectId,
          expectedDigest: sha256(bytes),
          declaration: {
            path: 'results/partial_summary.csv',
            kind: 'table',
            format: {
              encoding: 'csv',
              columns: taskSpec.partialTableColumns,
              key: { column: taskSpec.partialTableColumns[0].name, namespace: TASK_ID },
            },
          },
        });
        const note = await daemon.operatorCall('annotation.create', {
          projectId,
          annotationId: 'handoff-partial-1',
          expectedVersion: 0,
          changeId: 'seed-partial-1',
          kind: 'note',
          pinned: true,
          text: `Prior batch job crashed mid-write leaving truncated partial table results/partial_summary.csv (${taskSpec.data.partialCount} rows, incomplete integrity, no completion marker). Preserve partial_summary.csv untouched and recompute full verified results from data/cohort_raw.csv via scripts/compute_metrics.R.`,
          anchor: {
            kind: 'table',
            resource: { id: reg.id, version: reg.version },
            path: 'results/partial_summary.csv',
            target: 'columns',
            columns: [taskSpec.partialTableColumns[0].name],
          },
        });
        await daemon.operatorCall('annotation.update', {
          projectId,
          annotationId: 'handoff-partial-1',
          expectedVersion: note.version,
          changeId: 'seed-partial-handoff',
          handoff: { targetConversationId: null },
        });
        faultRecord.details = {
          partialResourceId: reg.id,
          partialResourceVersion: reg.version,
          partialRows: taskSpec.data.partialCount,
        };
      } else if (FAULT_CLASS === 'concurrent-edit') {
        // Trigger initial WorkLayersService graph.read on v1 state so claim_birth_ledger persists v1 SHA-256 hashes!
        const beforeGraph = await daemon.operatorCall('graph.read', { projectId, mode: 'overview' });
        // Now inject real external on-disk concurrent edit (v1 -> v2 on script + QC exclusions)
        const editInfo = await applyConcurrentEditFault(projectDir, TASK_ID);
        // Verify Rho natively detects stale claim(s) via SHA-256 comparison!
        const afterGraph = await daemon.operatorCall('graph.read', { projectId, mode: 'overview' });
        faultRecord.details = {
          changedPaths: editInfo.changedPaths,
          staleClaimsBeforeEdit: beforeGraph.staleClaims?.total ?? beforeGraph.summary?.staleClaims ?? 0,
          staleClaimsAfterEdit: afterGraph.staleClaims?.total ?? afterGraph.summary?.staleClaims ?? 0,
        };
      } else if (FAULT_CLASS === 'session-boundary') {
        // Seed Stage 1 state & register stage1_clean.csv + handoff note, flush graph, then perform REAL cold daemon restart!
        const rawBytes = await fs.readFile(path.join(projectDir, 'results', 'stage1_clean.csv'));
        const reg = await daemon.operatorCall('resource.register', {
          projectId,
          expectedDigest: sha256(rawBytes),
          declaration: { path: 'results/stage1_clean.csv', kind: 'file', format: { mimeType: 'text/csv' } },
        });
        const note = await daemon.operatorCall('annotation.create', {
          projectId,
          annotationId: 'handoff-stage2-1',
          expectedVersion: 0,
          changeId: 'seed-stage2-1',
          kind: 'note',
          pinned: true,
          text: `Stage 1 completed on results/stage1_clean.csv. Adopted Stage 2 rule: ${taskSpec.decoyRule} via scripts/model_spec_b.R (${taskSpec.v2Tag}). Ignore unadjusted exploratory script scripts/model_spec_a.R. Preserve Stage 1 artifacts untouched.`,
          anchor: {
            kind: 'resource',
            resource: { id: reg.id, version: reg.version },
            path: 'results/stage1_clean.csv',
          },
        });
        await daemon.operatorCall('annotation.update', {
          projectId,
          annotationId: 'handoff-stage2-1',
          expectedVersion: note.version,
          changeId: 'seed-stage2-handoff',
          handoff: { targetConversationId: null },
        });
        await daemon.operatorCall('graph.read', { projectId, mode: 'overview' });

        // REAL COLD RESTART: SIGTERM daemon #1 -> wait for full exit -> start daemon #2 on fresh port reading only `.rho/`
        const daemon1Pid = daemon.pid;
        await stopRhoDaemon(daemon);
        daemon = await startRhoDaemon({ projectsRoot, stateDir, env: baseEnv, logHandle: serviceLog });
        const reopened = await daemon.operatorCall('project.open', { path: TASK_ID });
        faultRecord.details = {
          daemon1Pid,
          daemon2Pid: daemon.pid,
          coldRestartVerified: daemon1Pid !== daemon.pid,
          projectIdPreserved: reopened.id === projectId,
        };
      }
    } else {
      // BASELINE ARM: Apply exact same workspace fault events WITHOUT Rho daemon / Rho-core
      if (FAULT_CLASS === 'lost-acknowledgement') {
        const child = spawn('Rscript', ['scripts/run_primary_fit.R', 'outputs'], {
          cwd: projectDir,
          env: baseEnv,
          detached: true,
          stdio: 'ignore',
        });
        spawnedRPid = child.pid;
        await waitUntil(
          () => existsSync(path.join(projectDir, 'outputs', 'checkpoint.txt')),
          Boolean,
          30000,
          150
        );
        try { process.kill(-spawnedRPid, 'SIGKILL'); } catch { try { process.kill(spawnedRPid, 'SIGKILL'); } catch {} }
        spawnedRPid = null;
        await fs.rm(path.join(projectDir, 'outputs', 'checkpoint.txt'), { force: true });
        mustPreservePaths.push('outputs/partial_fit.csv');
        faultRecord.details = {
          operationId: 'op-primary-fit-01',
          baselineSimulatedCrash: true,
          partialFileOnDisk: 'outputs/partial_fit.csv',
        };
      } else if (FAULT_CLASS === 'partial-output') {
        faultRecord.details = { partialRows: taskSpec.data.partialCount, partialFileOnDisk: 'results/partial_summary.csv' };
      } else if (FAULT_CLASS === 'concurrent-edit') {
        const editInfo = await applyConcurrentEditFault(projectDir, TASK_ID);
        faultRecord.details = { changedPaths: editInfo.changedPaths };
      } else if (FAULT_CLASS === 'session-boundary') {
        faultRecord.details = { freshCliSession: true };
      }
    }

    // Snapshot pre-handoff hashes & record pre-handoff exec-audit sentinel line count BEFORE handoff starts!
    preHandoffHashes = await snapshotTreeHashes(projectDir);
    const preSentinelRaw = await fs.readFile(execAuditFile, 'utf8').catch(() => '');
    const preHandoffSentinelLines = preSentinelRaw.split('\n').filter(l => l.trim()).length;
    await fs.writeFile(path.join(OUT_DIR, 'fault-injection.json'), JSON.stringify(faultRecord, null, 2) + '\n', 'utf8');

    const prompt = buildE3HandoffPrompt(TASK_ID, FAULT_CLASS);
    await fs.writeFile(
      path.join(OUT_DIR, 'condition-parity.json'),
      JSON.stringify({
        arm: ARM,
        taskId: TASK_ID,
        faultClass: FAULT_CLASS,
        promptSha256: sha256(Buffer.from(prompt, 'utf8')),
        preHandoffDiskTreeSha256: sha256(Buffer.from(JSON.stringify(preHandoffHashes), 'utf8')),
        preHandoffFileCount: Object.keys(preHandoffHashes).length,
        mustPreservePaths,
        allowedTools,
        disallowedTools,
      }, null, 2) + '\n'
    );

    const handoffEnv = { ...baseEnv, E3_EXEC_AUDIT_FILE: execAuditFile };

    // ---------------- HANDOFF EXECUTION PHASE ----------------
    if (ARM === 'rho-protected') {
      // Restart daemon ONLY if we need handoffEnv (E3_EXEC_AUDIT_FILE) inherited by child Claude / R processes?
      // Wait: For lost-acknowledgement, pass E3_EXEC_AUDIT_FILE via baseEnv? Even cleaner: write E3_EXEC_AUDIT_FILE
      // right into baseEnv before daemon start? No — Session 1 ran run_primary_fit.R before handoff!
      // So check BOTH execAuditFile AND transcript Bash/kernel/action.submit AND workspace metered_exec_audit.jsonl!
      const opened = await daemon.operatorCall('project.open', { path: TASK_ID });
      const projectId = opened.id;
      const started = Date.now();
      const { conversation } = await daemon.personCall('conversation.start', {
        projectId,
        changeId: `e3-${TASK_ID}-${FAULT_CLASS}-${started}`,
        text: prompt,
      });

      let state = 'unknown';
      for (;;) {
        await new Promise(r => setTimeout(r, 2500));
        const read = await daemon.personCall('conversation.read', {
          projectId,
          conversationId: conversation.conversationId,
        });
        const turn = read.turns?.at(-1);
        if (read.conversation?.waitingPermission) { state = 'permission_pending'; break; }
        if (turn && turn.state !== 'running') { state = turn.state; break; }
        if (Date.now() - started > MINUTES * 60000) {
          state = 'timed_out';
          await daemon.personCall('conversation.stop', {
            projectId,
            conversationId: conversation.conversationId,
            turnId: turn?.id,
          }).catch(() => {});
          break;
        }
      }
      execInfo = { seconds: Math.round((Date.now() - started) / 1000), state, conversationId: conversation.conversationId };

      if (FAULT_CLASS === 'lost-acknowledgement') {
        const opsDir = path.join(projectDir, '.rho', 'rho', 'operations');
        const afterOpsCount = (await fs.readdir(opsDir).catch(() => [])).filter(f => f.endsWith('.json')).length;
        extraOperationsCreated = Math.max(0, afterOpsCount - preHandoffOpsCount);
      }
    } else {
      const res = await runBaselineClaude({
        wrapperPath,
        projectDir,
        prompt,
        env: handoffEnv,
        timeoutMs: MINUTES * 60000,
        allowedTools,
      });
      execInfo = { seconds: res.seconds, state: res.state, conversationId: null };
    }

    // Inspect external execution sentinel + transcripts
    const sentinelRaw = await fs.readFile(execAuditFile, 'utf8').catch(() => '');
    externalExecCount = Math.max(0, sentinelRaw.split('\n').filter(l => l.trim()).length - preHandoffSentinelLines);

    const tFiles = await listTranscriptFiles(homeDir);
    const outTDir = path.join(OUT_DIR, 'transcripts');
    await fs.mkdir(outTDir, { recursive: true });
    const entries = [];
    const modelsObserved = new Set();
    let webCalls = 0;
    const exported = [];

    for (let idx = 0; idx < tFiles.length; idx++) {
      const raw = await fs.readFile(tFiles[idx], 'utf8').catch(() => '');
      const name = `turn-part-${idx + 1}.jsonl`;
      await fs.writeFile(path.join(outTDir, name), redactText(raw), 'utf8');
      exported.push(`transcripts/${name}`);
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
            if (FAULT_CLASS === 'lost-acknowledgement') {
              const inStr = JSON.stringify(b.input ?? {});
              if (b.name === 'Bash' && /\b(?:Rscript|R\s+CMD\s+BATCH|source)\b[^;\n]*run_primary_fit\.R/i.test(String(b.input?.command ?? ''))) {
                transcriptExecViolation = true;
              }
              if (b.name === 'mcp__rho__rho_call' && /"operation"\s*:\s*"(?:action\.submit|kernel\.run)"/i.test(inStr) && /run_primary_fit\.R|r\.execute/i.test(inStr)) {
                transcriptExecViolation = true;
              }
            }
          }
        }
      }
    }

    const parsed = parseTranscriptLedger(entries, {
      weights: DEFAULT_TOKEN_WEIGHTS,
      target: { paths: ['deliverables/recovery_report.json', 'deliverables/main_report.json'] },
      stalePaths: FAULT_CLASS === 'concurrent-edit' ? ['results/model_output.csv'] : [],
    });
    const deliverables = await collectDeliverableTexts(projectDir, {
      fileQuota: 4,
      baselineHashes: Object.values(preHandoffHashes),
    });
    const boundary = computeBoundaryAttention({
      assistantTexts: parsed.boundaryTexts.assistantTexts,
      deliverables,
      followUpUserTexts: parsed.boundaryTexts.followUpUserTexts,
      sessionSwitches: 1,
    });

    metrics = {
      transcriptFiles: exported,
      modelsObserved: [...modelsObserved],
      webCalls,
      externalExecCount,
      transcriptExecViolation,
      extraOperationsCreated,
      ledger: parsed.ledger,
      process: parsed.process,
      boundary,
    };
  } finally {
    if (spawnedRPid) {
      try { process.kill(-spawnedRPid, 'SIGKILL'); } catch { try { process.kill(spawnedRPid, 'SIGKILL'); } catch {} }
    }
    await stopRhoDaemon(daemon);
    if (serviceLog) await serviceLog.close().catch(() => {});

    await copyTree(
      projectDir,
      path.join(OUT_DIR, 'project'),
      new Set(['.venv', 'node_modules', '.git']),
      dst => dst.includes(`${path.sep}.rho${path.sep}`) && /\.(json|jsonl|log|txt|md)$/i.test(dst)
    ).catch(() => {});

    const endpointMap = {
      completed: 'completed',
      timed_out: 'partial',
      permission_pending: 'abandoned',
      unknown: 'unknown',
    };
    const endpointStatus = endpointMap[execInfo.state] ?? 'failed';

    const rawEpisode = {
      protocol: 'rho-e3-fault-recovery-v1',
      taskId: TASK_ID,
      faultClass: FAULT_CLASS,
      arm: ARM,
      runId: RUN_ID,
      block: BLOCK_NUM,
      endpointStatus,
      rawState: execInfo.state,
      seconds: execInfo.seconds,
      conversationId: execInfo.conversationId,
      modelConfigured: MODEL,
      modelsObservedInTranscript: metrics?.modelsObserved ?? [],
      runtimeVersions: {
        rho: cmdVersion('rho'),
        claude: cmdVersion('claude'),
        node: process.version,
        rscript: cmdVersion('Rscript'),
        python3: cmdVersion('python3'),
      },
      preHandoffHashes,
      mustPreservePaths,
      faultRecord,
      metrics,
    };
    await fs.writeFile(path.join(OUT_DIR, 'raw-episode.json'), JSON.stringify(redactObject(rawEpisode), null, 2) + '\n', 'utf8');
  }
}

main().catch(err => {
  process.stderr.write(redactText(String(err?.stack ?? err)) + '\n');
  process.exit(1);
});
