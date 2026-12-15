#!/usr/bin/env node
// In-container isolated subject driver for the E2-Visual 4-Arm Controlled Ablation
// (`bare-text-cli` vs `vlm-static-png` vs `rho-human-ui-shot` vs `rho-agent-scan`).

import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import {
  DEFAULT_TOKEN_WEIGHTS,
  parseTranscriptLedger,
} from '/opt/rho-bench/trial-ledger.mjs';

const ARM = process.env.BENCH_ARM ?? 'rho-agent-scan';
const TASK_ID = process.env.BENCH_TASK_ID ?? 'v1-heatmap-label-shift';
const MODEL = process.env.BENCH_MODEL ?? 'westlakehpc/deepseek-v4.1-flash[1m]';
const MINUTES = Number(process.env.BENCH_MINUTES ?? '5');
const GATEWAY_URL = process.env.BENCH_ANTHROPIC_BASE_URL ?? '';
const GATEWAY_TOKEN = process.env.BENCH_ANTHROPIC_AUTH_TOKEN ?? '';
const MODEL_CAPS = process.env.BENCH_CLAUDE_MODEL_CAPABILITIES ?? '';

const INPUT_STAGING = '/input/staging';
const OUT_DIR = '/out';
const WORK_DIR = '/tmp/rho-e2visual-work';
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

async function copyTree(src, dst, skipNames = new Set(['node_modules', '.git'])) {
  await fs.mkdir(dst, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    if (skipNames.has(e.name)) continue;
    const from = path.join(src, e.name);
    const to = path.join(dst, e.name);
    if (e.isDirectory()) {
      await copyTree(from, to, skipNames);
    } else if (e.isFile()) {
      await fs.copyFile(from, to);
      const st = await fs.stat(from);
      await fs.utimes(to, st.atime, st.mtime).catch(() => {});
    }
  }
}

async function listTranscriptFiles(homeDir) {
  const root = path.join(homeDir, '.claude', 'projects');
  const found = [];
  async function walk(d) {
    const entries = await fs.readdir(d, { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) await walk(p);
      else if (e.isFile() && e.name.endsWith('.jsonl')) {
        const st = await fs.stat(p);
        found.push({ p, mtimeMs: st.mtimeMs });
      }
    }
  }
  await walk(root);
  found.sort((a, b) => a.mtimeMs - b.mtimeMs || a.p.localeCompare(b.p));
  return found.map(x => x.p);
}

async function rpcCall(url, method, body, token = null) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  const res = await fetch(`${url}/api/v2/${method}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { throw new Error(`${method} non-JSON (${res.status}): ${text.slice(0, 200)}`); }
  if (!res.ok || !json.ok) {
    throw new Error(`${method} failed (${res.status}): ${JSON.stringify(json.error ?? json).slice(0, 300)}`);
  }
  return json.value;
}

async function writeClaudeWrapper(wrapperPath, claudeBin, disallowedTools) {
  const slots = [
    'ANTHROPIC_MODEL', 'ANTHROPIC_SMALL_FAST_MODEL',
    'ANTHROPIC_DEFAULT_SONNET_MODEL', 'ANTHROPIC_DEFAULT_OPUS_MODEL', 'ANTHROPIC_DEFAULT_HAIKU_MODEL',
  ];
  const lines = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    `export ANTHROPIC_BASE_URL=${JSON.stringify(GATEWAY_URL)}`,
    `export ANTHROPIC_AUTH_TOKEN=${JSON.stringify(GATEWAY_TOKEN)}`,
    ...(MODEL_CAPS ? [`export CLAUDE_CODE_MODEL_CAPABILITIES=${JSON.stringify(MODEL_CAPS)}`] : []),
    'export DISABLE_AUTOUPDATER=1',
    'export DISABLE_TELEMETRY=1',
    ...slots.map(s => `export ${s}=${JSON.stringify(MODEL)}`),
    'filtered=()',
    'skip=0',
    'for arg in "$@"; do',
    '  if [ "$skip" -eq 1 ]; then skip=0; continue; fi',
    '  if [ "$arg" = "--model" ]; then skip=1; continue; fi',
    '  case "$arg" in --model=*) continue ;; esac',
    '  filtered+=("$arg")',
    'done',
    `exec ${JSON.stringify(claudeBin)} --model ${JSON.stringify(MODEL)} --disallowedTools ${JSON.stringify(disallowedTools.join(','))} "\${filtered[@]}"`,
  ];
  await fs.writeFile(wrapperPath, lines.join('\n') + '\n', { mode: 0o755 });
}

// Arm-1 image-read blocker (keeps `bare-text-cli` strictly text/code only while allowing all scripts/CSVs)
async function writeImageReadGuard(guardPath) {
  const code = `#!/usr/bin/env node
let raw = '';
process.stdin.on('data', c => raw += c);
process.stdin.on('end', () => {
  try {
    const ev = JSON.parse(raw);
    const tool = ev.tool_name || '';
    const fp = String(ev.tool_input?.file_path || ev.tool_input?.path || '');
    if (tool === 'Read' && /\\.(?:png|jpe?g|webp|gif|svg|pdf)$/i.test(fp)) {
      process.stdout.write(JSON.stringify({ decision: 'block', reason: 'bare-text-cli arm: direct image viewing is disabled; inspect scripts and tabular data via text tools.' }));
      return;
    }
  } catch {}
  process.stdout.write(JSON.stringify({ decision: 'allow' }));
});
`;
  await fs.writeFile(guardPath, code, { mode: 0o755 });
}

async function main() {
  const spec = JSON.parse(await fs.readFile(path.join(INPUT_STAGING, 'spec.json'), 'utf8'));
  const homeDir = path.join(WORK_DIR, 'home');
  const projectsRoot = path.join(WORK_DIR, 'projects');
  const projectDir = path.join(projectsRoot, TASK_ID);
  const stateDir = path.join(WORK_DIR, 'state');

  await fs.mkdir(path.join(homeDir, '.claude'), { recursive: true, mode: 0o700 });
  await fs.mkdir(projectsRoot, { recursive: true });
  await fs.mkdir(stateDir, { recursive: true });
  await copyTree(path.join(INPUT_STAGING, 'snapshot'), projectDir);

  const claudeBin = spawnSync('which', ['claude'], { encoding: 'utf8' }).stdout.trim() || '/usr/local/bin/claude';
  const wrapperPath = path.join(WORK_DIR, 'claude-pinned.sh');
  const disallowedTools = ['WebSearch', 'WebFetch', 'NotebookEdit', 'Agent', 'Task'];
  await writeClaudeWrapper(wrapperPath, claudeBin, disallowedTools);

  const isRhoArm = ARM === 'rho-human-ui-shot' || ARM === 'rho-agent-scan';
  const allowedTools = [
    'Bash', 'Read', 'Edit', 'Write', 'Glob', 'Grep',
    ...(isRhoArm ? ['mcp__rho__rho_index', 'mcp__rho__rho_resolve', 'mcp__rho__rho_call', 'mcp__rho__rho_read', 'mcp__rho__rho_graph_read', 'mcp__rho__rho_visual_read'] : []),
  ];

  const preHooks = [{ matcher: '.*', hooks: [{ type: 'command', command: `node ${GUARD_SCRIPT}` }] }];
  if (ARM === 'bare-text-cli') {
    const imgGuard = path.join(WORK_DIR, 'block-img-read.mjs');
    await writeImageReadGuard(imgGuard);
    preHooks.push({ matcher: 'Read', hooks: [{ type: 'command', command: `node ${imgGuard}` }] });
  }

  await fs.writeFile(path.join(homeDir, '.claude', 'settings.json'), JSON.stringify({
    permissions: { defaultMode: 'acceptEdits', allow: allowedTools, deny: disallowedTools },
    hooks: { PreToolUse: preHooks },
    env: {
      ANTHROPIC_BASE_URL: GATEWAY_URL,
      ANTHROPIC_AUTH_TOKEN: GATEWAY_TOKEN,
      ANTHROPIC_MODEL: MODEL,
      ...(MODEL_CAPS ? { CLAUDE_CODE_MODEL_CAPABILITIES: MODEL_CAPS } : {}),
    },
  }, null, 2));

  const baseEnv = {
    ...process.env,
    HOME: homeDir,
    ANTHROPIC_BASE_URL: GATEWAY_URL,
    ANTHROPIC_AUTH_TOKEN: GATEWAY_TOKEN,
    ANTHROPIC_MODEL: MODEL,
    ...(MODEL_CAPS ? { CLAUDE_CODE_MODEL_CAPABILITIES: MODEL_CAPS } : {}),
    ...(ARM === 'rho-human-ui-shot' ? { RHO_DISABLE_VISUAL_SCAN: '1' } : {}),
  };

  let state = 'unknown';
  let seconds = 0;
  let descriptionSpend = null;
  let serviceProc = null;
  const serviceLogPath = path.join(OUT_DIR, 'service.log');

  try {
    if (isRhoArm) {
      const logHandle = await fs.open(serviceLogPath, 'w');
      serviceProc = spawn('rho', [
        '--root', projectsRoot,
        '--state-dir', stateDir,
        '--example', 'off',
        '--port', '0',
        '--claude', wrapperPath,
      ], { env: baseEnv, stdio: ['ignore', 'pipe', 'pipe'] });

      let readyBuffer = '';
      let readyInfo = null;
      serviceProc.stdout.on('data', chunk => {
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
      serviceProc.stderr.on('data', chunk => {
        logHandle.write(redactText(chunk.toString('utf8'))).catch(() => {});
      });

      for (let i = 0; i < 300 && !readyInfo; i++) {
        if (serviceProc.exitCode !== null) throw new Error(`Rho exited early with code ${serviceProc.exitCode}`);
        await new Promise(r => setTimeout(r, 100));
      }
      if (!readyInfo) throw new Error('Rho service failed to start.');

      const conn = JSON.parse(await fs.readFile(readyInfo.connectionFile, 'utf8'));
      const operatorCall = (m, b = {}) => rpcCall(conn.url, m, b, conn.token);
      const personCall = (m, b = {}) => rpcCall(readyInfo.url, m, b, null);
      const opened = await operatorCall('project.open', { path: TASK_ID });
      const projectId = opened.id;

      // Notice: NO `config: { mode: 'acceptEdits' }` workaround! Directly validates Phase 0 G0 gateway fix!
      const started = Date.now();
      const { conversation } = await personCall('conversation.start', {
        projectId,
        changeId: `e2v-${TASK_ID}-${ARM}-${started}`,
        text: spec.prompt,
      });

      for (;;) {
        await new Promise(r => setTimeout(r, 2000));
        const read = await personCall('conversation.read', { projectId, conversationId: conversation.conversationId });
        const turn = read.turns?.at(-1);
        if (read.conversation?.waitingPermission) { state = 'abandoned'; break; }
        if (turn && turn.state !== 'running') {
          state = turn.state;
          descriptionSpend = turn.descriptionSpend ?? null;
          break;
        }
        if (Date.now() - started > MINUTES * 60000) {
          state = 'partial';
          await personCall('conversation.stop', { projectId, conversationId: conversation.conversationId, turnId: turn?.id }).catch(() => {});
          break;
        }
      }
      seconds = Math.round((Date.now() - started) / 1000);
      await logHandle.close().catch(() => {});
    } else {
      const logHandle = await fs.open(serviceLogPath, 'w');
      await logHandle.write(`${ARM} mode: Rho daemon disabled.\n`);
      const started = Date.now();
      let timedOut = false;
      const child = spawn(wrapperPath, [
        '-p', spec.prompt,
        '--output-format', 'stream-json',
        '--verbose',
        '--permission-mode', 'acceptEdits',
        '--allowedTools', ...allowedTools,
      ], { cwd: projectDir, env: baseEnv, stdio: ['ignore', 'pipe', 'pipe'] });
      child.stdout.on('data', d => { logHandle.write(redactText(d.toString('utf8'))).catch(() => {}); });
      child.stderr.on('data', d => { logHandle.write(redactText(d.toString('utf8'))).catch(() => {}); });
      const timer = setTimeout(() => { timedOut = true; child.kill('SIGTERM'); }, MINUTES * 60000);
      const code = await new Promise(res => { child.on('exit', c => res(c ?? 1)); child.on('error', () => res(1)); });
      clearTimeout(timer);
      await logHandle.close().catch(() => {});
      seconds = Math.round((Date.now() - started) / 1000);
      state = timedOut ? 'partial' : (code === 0 ? 'completed' : 'failed');
    }
  } finally {
    if (serviceProc && serviceProc.exitCode === null) {
      serviceProc.kill('SIGTERM');
      await new Promise(r => setTimeout(r, 800));
    }
  }

  // Export workspace copy + redacted transcripts + telemetry ledger
  await copyTree(projectDir, path.join(OUT_DIR, 'project'), new Set(['.git', 'node_modules']));
  const transcripts = await listTranscriptFiles(homeDir);
  await fs.mkdir(path.join(OUT_DIR, 'transcripts'), { recursive: true });
  let visualScanCalls = 0;
  let visualShotCalls = 0;
  let graphReadCalls = 0;
  const parsedEntries = [];
  for (let i = 0; i < transcripts.length; i++) {
    const raw = redactText(await fs.readFile(transcripts[i], 'utf8'));
    await fs.writeFile(path.join(OUT_DIR, 'transcripts', `session-${i + 1}.jsonl`), raw, 'utf8');
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      try {
        const ev = JSON.parse(line);
        parsedEntries.push(ev);
        const blocks = Array.isArray(ev?.message?.content) ? ev.message.content : [];
        for (const b of blocks) {
          if (b?.type !== 'tool_use') continue;
          if (b.name === 'mcp__rho__rho_graph_read') graphReadCalls++;
          if (b.name === 'mcp__rho__rho_visual_read') {
            if (b.input?.mode === 'scan' || b.input?.preset) visualScanCalls++;
            else visualShotCalls++;
          }
        }
      } catch { /* ignore */ }
    }
  }

  const parsedLedger = parseTranscriptLedger(parsedEntries, { weights: DEFAULT_TOKEN_WEIGHTS });
  await fs.writeFile(path.join(OUT_DIR, 'episode-result.json'), JSON.stringify({
    arm: ARM,
    taskId: TASK_ID,
    model: MODEL,
    state,
    seconds,
    visualScanCalls,
    visualShotCalls,
    graphReadCalls,
    descriptionSpend,
    ledger: parsedLedger.ledger ?? parsedLedger,
    process: parsedLedger.process ?? null,
  }, null, 2) + '\n');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
