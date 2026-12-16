#!/usr/bin/env node
// Unified In-Container Isolated Subject Driver for Multi-Omics Revisability v3
// (`cll`, `luad`, `pdac`, `pbmc` across `hardened-v3` and `legacy-v2`).
//
// Enforces 100% M5.1 Equal-Information Disk & Prompt Parity across:
//   1. `bare-cli`      : Pure Claude Code CLI on raw filesystem
//   2. `text-only`     : Rho daemon + work graph + MCP, plain-text handoff only
//   3. `version-bound` : Rho daemon + work graph + MCP + registered version-bound
//                        resource/table + handed-off Sticky Note with epistemic stance.
//
// Supports 1-session or 2-session (`E1 x E2` cross-context memory decay) execution,
// deduplicates streaming `tool_result` blocks by `tool_use_id`, and performs
// path-exact decoy-read accounting.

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

const CONDITION = process.env.BENCH_CONDITION ?? 'version-bound';
const RUN_ID = process.env.BENCH_RUN_ID ?? '1-version-bound';
const BLOCK_NUM = Number(process.env.BENCH_BLOCK ?? '1');
const MODEL = process.env.BENCH_MODEL ?? 'westlakehpc/deepseek-v4.1-flash[1m]';
const MINUTES = Number(process.env.BENCH_MINUTES ?? '8');
const GATEWAY_URL = process.env.BENCH_ANTHROPIC_BASE_URL ?? '';
const GATEWAY_TOKEN = process.env.BENCH_ANTHROPIC_AUTH_TOKEN ?? '';
const MODEL_CAPS = process.env.BENCH_CLAUDE_MODEL_CAPABILITIES ?? '';
const NATIVE_MODE = process.env.BENCH_NATIVE_MODE !== '0';
const MODE_OVERRIDE = (process.env.BENCH_MODE_OVERRIDE ?? '').trim();
const CLAUDE_DEFAULT_MODE = (process.env.BENCH_CLAUDE_DEFAULT_MODE ?? 'acceptEdits').trim();
const PASS_ANTHROPIC_ENV = process.env.BENCH_PASS_ANTHROPIC_ENV !== '0';
const SETTINGS_GATEWAY_URL = process.env.BENCH_SETTINGS_GATEWAY_URL === '1';
const SEED_STANCE = process.env.BENCH_SEED_STANCE !== '0';

const INPUT_STAGING = '/input/staging';
const TOPOLOGY_JSON = '/input/staging/topology.json';
const VERIFIER_PY = '/input/harness/multiomics-verifier.py';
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
  out = out.replace(/Bearer\s+[A-Za-z0-9._-]{16,}/g, 'Bearer <REDACTED_TOKEN>');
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

async function readRhoComposition() {
  for (const p of [
    '/usr/local/lib/node_modules/@rho-workspace/rho/vendor/composition.json',
    '/usr/lib/node_modules/@rho-workspace/rho/vendor/composition.json',
  ]) {
    if (!existsSync(p)) continue;
    try {
      const c = JSON.parse(await fs.readFile(p, 'utf8'));
      return {
        appCommit: c.application?.commit ?? null,
        appOverride: c.application?.localOverride ?? null,
        pluginsCommit: c.plugins?.commit ?? null,
        pluginsOverride: c.plugins?.localOverride ?? null,
        coreCommit: c.core?.commit ?? null,
      };
    } catch {}
  }
  return null;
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

async function hashWorkspaceFiles(dir) {
  const out = {};
  async function walk(relDir) {
    const entries = await fs.readdir(path.join(dir, relDir), { withFileTypes: true }).catch(() => []);
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (e.name === '.rho' || e.name === '.git' || e.name === '__pycache__') continue;
      const rel = relDir ? `${relDir}/${e.name}` : e.name;
      if (e.isDirectory()) await walk(rel);
      else if (e.isFile()) out[rel] = sha256(await fs.readFile(path.join(dir, rel)));
    }
  }
  await walk('');
  return out;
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

export function extractReadDecoyHits(toolName, input, projectDir, decoyRelPaths) {
  if (!Array.isArray(decoyRelPaths) || decoyRelPaths.length === 0 || !input || typeof input !== 'object') {
    return [];
  }
  const decoySet = new Set(decoyRelPaths);
  const normalizeCandidate = (rawPath) => {
    if (typeof rawPath !== 'string' || !rawPath.trim()) return null;
    const trimmed = rawPath.trim().replace(/^(?:\.\/)+/, '');
    if (decoySet.has(trimmed)) return trimmed;
    if (path.isAbsolute(trimmed)) {
      const rel = path.relative(projectDir, trimmed).replace(/\\/g, '/');
      if (decoySet.has(rel)) return rel;
    }
    return null;
  };

  if (toolName === 'Read') {
    const hit = normalizeCandidate(input.file_path ?? input.path);
    return hit ? [hit] : [];
  }
  if (toolName === 'mcp__rho__rho_call') {
    const inner = input.input && typeof input.input === 'object' ? input.input : {};
    const hit = normalizeCandidate(inner.path ?? inner.file);
    return hit ? [hit] : [];
  }
  if (toolName === 'Bash') {
    const cmd = String(input.command ?? '').trim();
    if (!cmd) return [];
    // Ignore pure directory listing / stat / checksum commands that do not inspect content
    if (/^\s*(?:ls|find|stat|wc)\b/.test(cmd) && !/[|;&]/.test(cmd)) return [];
    if (!/\b(?:cat|head|tail|sed|awk|cut|python3?|Rscript|less|more|open|read)\b/.test(cmd)) return [];
    const hits = [];
    for (const rel of decoyRelPaths) {
      const base = path.basename(rel);
      const escapedRel = rel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const escapedBase = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?:^|[\\s"'=/])(?:${escapedRel}|${escapedBase})(?=$|[\\s"';|&)])`);
      if (re.test(cmd)) hits.push(rel);
    }
    return hits;
  }
  return [];
}

async function scanDescriptionSpendFallback(projectDir) {
  const convDir = path.join(projectDir, '.rho', 'rho', 'conversations');
  if (!existsSync(convDir)) return null;
  let calls = 0, usd = 0, estimated = 0, unknown = 0, found = false;
  for (const name of await fs.readdir(convDir).catch(() => [])) {
    if (!name.endsWith('.json') || name === 'index.json') continue;
    try {
      const data = JSON.parse(await fs.readFile(path.join(convDir, name), 'utf8'));
      for (const t of Array.isArray(data?.turns) ? data.turns : []) {
        const d = t?.descriptionSpend;
        if (d && typeof d === 'object') {
          found = true;
          calls += Number(d.calls ?? 0);
          usd += Number(d.usd ?? 0);
          estimated += Number(d.estimated ?? 0);
          unknown += Number(d.unknown ?? 0);
        }
      }
    } catch {}
  }
  return found ? { calls, usd: Number(usd.toFixed(6)), estimated: Number(estimated.toFixed(6)), unknown } : null;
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
    'CLAUDE_CODE_SUBAGENT_MODEL',
  ];
  const lines = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    'export ANTHROPIC_BASE_URL="${BENCH_ANTHROPIC_BASE_URL}"',
    'export ANTHROPIC_AUTH_TOKEN="${BENCH_ANTHROPIC_AUTH_TOKEN}"',
    'if [ -n "${BENCH_CLAUDE_MODEL_CAPABILITIES:-}" ]; then export CLAUDE_CODE_MODEL_CAPABILITIES="${BENCH_CLAUDE_MODEL_CAPABILITIES}"; fi',
    'export CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1',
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

async function runBareCliTurn(prompt, projectDir, baseEnv, wrapperPath, allowedTools, logPath, budgetMinutes) {
  const started = Date.now();
  let timedOut = false;
  const logHandle = await fs.open(logPath, 'a');
  await logHandle.write(`\n--- bare-cli session start (budget=${budgetMinutes}m) ---\n`);
  const child = spawn(
    wrapperPath,
    [
      '-p', prompt,
      '--output-format', 'stream-json',
      '--verbose',
      '--permission-mode', 'acceptEdits',
      '--allowedTools', ...allowedTools,
    ],
    { cwd: projectDir, env: baseEnv, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  child.stdout.on('data', chunk => { logHandle.write(redactText(chunk.toString('utf8'))).catch(() => {}); });
  child.stderr.on('data', chunk => { logHandle.write(redactText(chunk.toString('utf8'))).catch(() => {}); });

  const timer = setTimeout(() => {
    timedOut = true;
    child.kill('SIGTERM');
    setTimeout(() => { if (child.exitCode === null) child.kill('SIGKILL'); }, 3000);
  }, budgetMinutes * 60000);

  const code = await new Promise(resolve => {
    child.on('exit', c => resolve(c ?? 1));
    child.on('error', () => resolve(1));
  });
  clearTimeout(timer);
  await logHandle.close().catch(() => {});
  return {
    seconds: Math.round((Date.now() - started) / 1000),
    state: timedOut ? 'timed_out' : (code === 0 ? 'completed' : `exit_${code}`),
    conversationId: null,
    effectiveMode: 'acceptEdits',
    turnError: null,
    waitingPermission: null,
  };
}

async function runRhoConversationTurn(personCall, projectId, changeId, prompt, startConfig, budgetMinutes) {
  const started = Date.now();
  const { conversation } = await personCall('conversation.start', {
    projectId,
    changeId,
    ...startConfig,
    text: prompt,
  });
  let state = 'unknown';
  let lastRead = null;
  let turnSpend = null;
  let permissionDenials = 0;
  for (;;) {
    await new Promise(r => setTimeout(r, 2500));
    const read = await personCall('conversation.read', { projectId, conversationId: conversation.conversationId });
    lastRead = read;
    const turn = read.turns?.at(-1);
    if (read.conversation?.waitingPermission) {
      // Match `claude --print` non-interactive refusal symmetry: deny unanswerable interactive
      // permission prompts (e.g. wildcard `rm -rf .../*`) instead of aborting the whole container,
      // while NEVER approving anything and recording `permissionDenials` honestly.
      const pendingPerm = (turn?.permissions ?? []).find(p => p.state === 'pending');
      const rejectOpt = (pendingPerm?.options ?? []).find(o => o.kind === 'reject_once' || /reject|deny/i.test(String(o.optionId ?? o.id ?? '')));
      const optId = rejectOpt?.optionId ?? rejectOpt?.id ?? null;
      if (pendingPerm && optId && permissionDenials < 3) {
        permissionDenials++;
        await personCall('conversation.permission', {
          projectId,
          conversationId: conversation.conversationId,
          turnId: turn.id,
          permissionId: pendingPerm.id,
          optionId: optId,
        }).catch(() => {});
        continue;
      }
      state = 'permission_pending';
      break;
    }
    if (turn && turn.state !== 'running') {
      state = turn.state;
      turnSpend = turn.descriptionSpend ?? null;
      break;
    }
    if (Date.now() - started > budgetMinutes * 60000) {
      state = 'timed_out';
      turnSpend = turn?.descriptionSpend ?? null;
      await personCall('conversation.stop', { projectId, conversationId: conversation.conversationId, turnId: turn?.id }).catch(() => {});
      break;
    }
  }
  const lastTurn = lastRead?.turns?.at(-1);
  const modeOpt = (lastRead?.conversation?.configOptions ?? lastRead?.options ?? []).find(o => o.id === 'mode');
  return {
    seconds: Math.round((Date.now() - started) / 1000),
    state,
    conversationId: conversation.conversationId,
    effectiveMode: modeOpt?.currentValue ?? lastRead?.conversation?.config?.mode ?? null,
    turnError: (lastTurn?.problem ?? lastTurn?.error) ? redactText(String(lastTurn?.problem ?? lastTurn?.error)).slice(0, 600) : null,
    waitingPermission: lastRead?.conversation?.waitingPermission ?? null,
    permissionDenials,
    descriptionSpend: turnSpend,
  };
}

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cur += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function inferCsvColumns(csvText, keyCol = null) {
  const lines = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter(l => l.trim().length > 0);
  if (!lines.length) throw new Error('Cannot infer columns from empty CSV');
  const headers = parseCsvLine(lines[0]).map(h => h.trim());
  const rows = lines.slice(1).map(parseCsvLine);
  const nullTokens = new Set(['', 'NA', 'NaN', 'nan', 'null', 'NULL', 'None']);
  return headers.map((name, idx) => {
    if (name === keyCol) return { name, type: 'string', nullValues: [] };
    let hasValue = false;
    let allNum = true;
    let allBool = true;
    for (const r of rows) {
      const v = (r[idx] ?? '').trim();
      if (nullTokens.has(v)) continue;
      hasValue = true;
      if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(v) || !Number.isFinite(Number(v))) allNum = false;
      if (!/^(?:true|false|TRUE|FALSE)$/.test(v)) allBool = false;
    }
    const type = !hasValue ? 'string' : allNum ? 'number' : allBool ? 'boolean' : 'string';
    return { name, type, nullValues: type === 'string' ? [] : ['NA', 'NaN', 'null', ''] };
  });
}

async function seedVersionBoundNote(operatorCall, projectId, projectDir, spec) {
  const noteStance = SEED_STANCE && spec.noteStance ? spec.noteStance : undefined;
  const a = spec.anchor;
  const absPath = path.join(projectDir, a.path);
  const rawBytes = await fs.readFile(absPath);
  const digest = sha256(rawBytes);
  let reg;
  let anchorObj;
  if (a.kind === 'table' && a.path.toLowerCase().endsWith('.csv')) {
    const columns = inferCsvColumns(rawBytes.toString('utf8'), a.keyCol ?? null);
    reg = await operatorCall('resource.register', {
      projectId,
      expectedDigest: digest,
      declaration: {
        path: a.path,
        kind: 'table',
        format: {
          encoding: 'csv',
          columns,
          key: a.keyCol ? { column: a.keyCol, namespace: spec.clusterId } : null,
        },
      },
    });
    anchorObj = {
      kind: 'table',
      resource: { id: reg.id, version: reg.version },
      path: a.path,
      ...(Array.isArray(a.entities) && a.entities.length ? { target: 'rows', entities: a.entities } : {}),
    };
  } else {
    const mimeType = a.mimeType
      ?? (a.path.endsWith('.tsv') ? 'text/tab-separated-values'
        : a.path.endsWith('.csv') ? 'text/csv'
          : a.path.endsWith('.svg') ? 'image/svg+xml'
            : a.path.endsWith('.png') ? 'image/png'
              : 'application/octet-stream');
    reg = await operatorCall('resource.register', {
      projectId,
      expectedDigest: digest,
      declaration: {
        path: a.path,
        kind: 'file',
        format: { mimeType },
      },
    });
    anchorObj = {
      kind: 'resource',
      resource: { id: reg.id, version: reg.version },
      path: a.path,
    };
  }
  const created = await operatorCall('annotation.create', {
    projectId,
    annotationId: spec.noteId ?? 'handoff-decision-note-1',
    expectedVersion: 0,
    changeId: 'seed-decision-note-1',
    kind: 'note',
    ...(noteStance ? { stance: noteStance } : {}),
    pinned: true,
    text: spec.decisionText,
    anchor: anchorObj,
  });
  await operatorCall('annotation.update', {
    projectId,
    annotationId: spec.noteId ?? 'handoff-decision-note-1',
    expectedVersion: created.version,
    changeId: 'seed-decision-handoff-1',
    handoff: { targetConversationId: null },
  });
  return {
    annotationId: spec.noteId ?? 'handoff-decision-note-1',
    anchorKind: a.kind,
    boundPath: a.path,
    stance: noteStance ?? null,
    entities: a.entities ?? null,
    resource: { id: reg.id, version: reg.version },
    sha256: digest,
  };
}

async function runMain() {
  const spec = JSON.parse(await fs.readFile(path.join(INPUT_STAGING, 'spec.json'), 'utf8'));
  const topoData = existsSync(TOPOLOGY_JSON) ? JSON.parse(await fs.readFile(TOPOLOGY_JSON, 'utf8')) : {};
  const decoyRelPaths = Array.isArray(topoData.decoyPaths) ? topoData.decoyPaths : [];

  const homeDir = path.join(WORK_DIR, 'home');
  const projectsRoot = path.join(WORK_DIR, 'projects');
  const projectDir = path.join(projectsRoot, spec.projectName);
  const stateDir = path.join(WORK_DIR, 'state');
  const mplDir = path.join(WORK_DIR, 'mpl');

  await fs.mkdir(path.join(homeDir, '.claude'), { recursive: true, mode: 0o700 });
  await fs.mkdir(projectsRoot, { recursive: true });
  await fs.mkdir(stateDir, { recursive: true });
  await fs.mkdir(mplDir, { recursive: true });

  const snapshotSkip = CONDITION === 'bare-cli'
    ? new Set(['.venv', 'node_modules', '.git', '.rho'])
    : new Set(['.venv', 'node_modules', '.git']);
  await copyTree(path.join(INPUT_STAGING, 'snapshot'), projectDir, snapshotSkip);

  const sessionsCount = Math.max(1, Number(spec.sessions ?? 1));
  const handoffPath = path.join(projectDir, 'DECISION-HANDOFF.md');
  const fixedDate = new Date('2026-11-20T12:00:00.000Z');
  if (sessionsCount >= 2) {
    // In 2-session mode, DECISION-HANDOFF.md arrives AFTER Session 1 completes orientation!
    await fs.rm(handoffPath, { force: true }).catch(() => {});
  } else {
    await fs.writeFile(handoffPath, spec.handoffMarkdown, 'utf8');
    await fs.utimes(handoffPath, fixedDate, fixedDate);
  }

  const disallowedTools = ['WebSearch', 'WebFetch'];
  const rhoTools = [
    'mcp__rho__rho_index',
    'mcp__rho__rho_resolve',
    'mcp__rho__rho_call',
    'mcp__rho__rho_read',
    'mcp__rho__rho_graph_read',
    'mcp__rho__rho_kernel_run',
    'mcp__rho__rho_visual_read',
  ];
  const baseTools = ['Read', 'Glob', 'Grep', 'Write', 'Edit', 'Bash'];
  const allowedTools = CONDITION === 'bare-cli' ? baseTools : [...rhoTools, ...baseTools];

  await fs.writeFile(
    path.join(homeDir, '.claude', 'settings.json'),
    JSON.stringify({
      model: 'sonnet[1m]',
      ...(SETTINGS_GATEWAY_URL && GATEWAY_URL ? { env: { ANTHROPIC_BASE_URL: GATEWAY_URL } } : {}),
      permissions: {
        ...(CLAUDE_DEFAULT_MODE && CLAUDE_DEFAULT_MODE !== 'unset' ? { defaultMode: CLAUDE_DEFAULT_MODE } : {}),
        allow: allowedTools,
        deny: disallowedTools,
      },
      hooks: {
        PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: `node '${GUARD_SCRIPT}'`, timeout: 10 }] }],
      },
    }, null, 2) + '\n',
    { mode: 0o600 },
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
    BENCH_ANTHROPIC_BASE_URL: GATEWAY_URL,
    BENCH_ANTHROPIC_AUTH_TOKEN: GATEWAY_TOKEN,
    ...(PASS_ANTHROPIC_ENV ? { ANTHROPIC_BASE_URL: GATEWAY_URL, ANTHROPIC_AUTH_TOKEN: GATEWAY_TOKEN } : {}),
    ...(MODEL_CAPS ? { BENCH_CLAUDE_MODEL_CAPABILITIES: MODEL_CAPS } : {}),
  };

  let service = null;
  let serviceLog = null;
  const bindingLog = [];
  let prePromptDiskHashes = {};
  let execInfo = { seconds: 0, state: 'unknown', conversationId: null, effectiveMode: null, turnError: null, waitingPermission: null };
  let session1Info = null;
  let descriptionSpend = null;
  let preDigestSummary = null;
  let postGraphSummary = null;
  let metrics = null;

  try {
    // Capture immutable pre-run snapshot & M5.1 initial disk tree hash BEFORE any session starts!
    const initialDiskHashes = await hashWorkspaceFiles(projectDir);
    prePromptDiskHashes = initialDiskHashes;
    const preSnapArgs = [
      VERIFIER_PY, 'snapshot', '--capsule', spec.capsule, '--workspace', projectDir,
      ...(existsSync(TOPOLOGY_JSON) ? ['--topology-json', TOPOLOGY_JSON] : []),
      '--out', path.join(OUT_DIR, 'pre-in-container-manifest.json'),
    ];
    const preSnap = spawnSync('python3', preSnapArgs, { encoding: 'utf8' });
    if (preSnap.status !== 0) throw new Error(`pre-snapshot failed: ${preSnap.stderr}`);

    if (CONDITION !== 'bare-cli') {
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
      service.stderr.on('data', chunk => { serviceLog.write(redactText(chunk.toString('utf8'))).catch(() => {}); });

      for (let i = 0; i < 300 && !readyInfo; i++) {
        if (service.exitCode !== null) throw new Error(`Rho exited early with code ${service.exitCode}`);
        await new Promise(r => setTimeout(r, 100));
      }
      if (!readyInfo) throw new Error('Timed out waiting for Rho readiness');

      const conn = JSON.parse(await fs.readFile(readyInfo.connectionFile, 'utf8'));
      const operatorCall = (method, body = {}) => rpcCall(conn.url, method, body, conn.token);
      const personCall = (method, body = {}) => rpcCall(readyInfo.url, method, body, null);
      const opened = await operatorCall('project.open', { path: spec.projectName });
      const projectId = opened.id;
      const startConfig = MODE_OVERRIDE ? { config: { mode: MODE_OVERRIDE } } : (NATIVE_MODE ? {} : { config: { mode: 'acceptEdits' } });

      if (sessionsCount >= 2 && spec.session1Prompt) {
        session1Info = await runRhoConversationTurn(
          personCall, projectId, `s1-orient-${spec.clusterId}-${Date.now()}`,
          spec.session1Prompt, startConfig, Math.max(4, Math.floor(MINUTES * 0.45)),
        );
        // Reviewer/PI handoff arrives between Session 1 and Session 2!
        await fs.writeFile(handoffPath, spec.handoffMarkdown, 'utf8');
        await fs.utimes(handoffPath, fixedDate, fixedDate);
      }

      if (CONDITION === 'version-bound' && spec.anchor) {
        bindingLog.push(await seedVersionBoundNote(operatorCall, projectId, projectDir, spec));
      }

      try {
        const preDig = await operatorCall('graph.digest', { projectId });
        await fs.writeFile(path.join(OUT_DIR, 'pre-digest.json'), redactText(JSON.stringify(preDig, null, 2)) + '\n', 'utf8');
        preDigestSummary = {
          tokens: preDig.tokens ?? null,
          openStickyNotes: preDig.openStickyNotes ?? null,
          hasStanceLine: /^STANCE=/m.test(preDig.digest ?? ''),
          hasPartialPropagationLine: /\bPARTIAL_PROPAGATION:/.test(preDig.digest ?? ''),
          hasScopeLine: /\bSCOPE:/.test(preDig.digest ?? ''),
        };
      } catch (e) {
        preDigestSummary = { error: String(e?.message ?? e) };
      }

      prePromptDiskHashes = initialDiskHashes;
      const preSession2DiskHashes = sessionsCount >= 2 ? await hashWorkspaceFiles(projectDir) : null;
      await fs.writeFile(
        path.join(OUT_DIR, 'condition-parity.json'),
        JSON.stringify({
          condition: CONDITION,
          tier: spec.tier,
          sessions: sessionsCount,
          capsule: spec.capsule,
          clusterId: spec.clusterId,
          scenarioId: spec.scenarioId,
          session1PromptSha256: spec.session1Prompt ? sha256(Buffer.from(spec.session1Prompt, 'utf8')) : null,
          promptSha256: sha256(Buffer.from(spec.prompt, 'utf8')),
          decisionTextSha256: sha256(Buffer.from(spec.decisionText, 'utf8')),
          prePromptDiskTreeSha256: sha256(Buffer.from(JSON.stringify(initialDiskHashes), 'utf8')),
          prePromptFileCount: Object.keys(initialDiskHashes).length,
          ...(preSession2DiskHashes ? { preSession2DiskTreeSha256: sha256(Buffer.from(JSON.stringify(preSession2DiskHashes), 'utf8')) } : {}),
          allowedTools,
          disallowedTools,
          versionBindingsSeeded: bindingLog.length,
        }, null, 2) + '\n',
      );

      const s2Res = await runRhoConversationTurn(
        personCall, projectId, `s2-rev-${spec.clusterId}-${spec.scenarioId}-${Date.now()}`,
        spec.prompt, startConfig, MINUTES,
      );
      const s1Spend = session1Info?.descriptionSpend ?? { calls: 0, usd: 0, estimated: 0, unknown: 0 };
      const s2Spend = s2Res.descriptionSpend ?? { calls: 0, usd: 0, estimated: 0, unknown: 0 };
      if (session1Info?.descriptionSpend || s2Res.descriptionSpend) {
        descriptionSpend = {
          calls: Number(s1Spend.calls ?? 0) + Number(s2Spend.calls ?? 0),
          usd: Number((Number(s1Spend.usd ?? 0) + Number(s2Spend.usd ?? 0)).toFixed(6)),
          estimated: Number((Number(s1Spend.estimated ?? 0) + Number(s2Spend.estimated ?? 0)).toFixed(6)),
          unknown: Number(s1Spend.unknown ?? 0) + Number(s2Spend.unknown ?? 0),
        };
      }
      execInfo = {
        ...s2Res,
        seconds: (session1Info?.seconds ?? 0) + s2Res.seconds,
      };

      try {
        const postOv = await operatorCall('graph.read', { projectId, mode: 'overview' });
        await fs.writeFile(path.join(OUT_DIR, 'post-graph-overview.json'), redactText(JSON.stringify(postOv, null, 2)) + '\n', 'utf8');
        let fullLeg = postOv?.perspective?.legibility ?? null;
        let scriptAstEdges = null;
        try {
          const fullGraph = await operatorCall('project.graph.read', { projectId });
          if (fullGraph?.perspective?.legibility) fullLeg = fullGraph.perspective.legibility;
          if (fullGraph?.scriptAst && typeof fullGraph.scriptAst === 'object') {
            scriptAstEdges = Object.values(fullGraph.scriptAst).reduce(
              (acc, s) => acc + (Array.isArray(s?.staticReads) ? s.staticReads.length : 0) + (Array.isArray(s?.staticWrites) ? s.staticWrites.length : 0),
              0,
            );
          }
        } catch {}
        postGraphSummary = {
          revision: postOv?.revision ?? null,
          claimGrounding: fullLeg?.claimGrounding ?? null,
          partialPropagationRisks: Array.isArray(fullLeg?.partialPropagationRisks) ? fullLeg.partialPropagationRisks.length : 0,
          flippedCount: Array.isArray(fullLeg?.flipped) ? fullLeg.flipped.length : 0,
          intactKCount: Array.isArray(fullLeg?.intactK) ? fullLeg.intactK.length : 0,
          scriptAstEdges,
        };
      } catch (e) {
        postGraphSummary = { error: String(e?.message ?? e) };
      }
    } else {
      const logPath = path.join(OUT_DIR, 'service.log');
      await fs.writeFile(logPath, 'bare-cli mode: Rho daemon disabled.\n', 'utf8');
      if (sessionsCount >= 2 && spec.session1Prompt) {
        session1Info = await runBareCliTurn(
          spec.session1Prompt, projectDir, baseEnv, wrapperPath, allowedTools, logPath,
          Math.max(4, Math.floor(MINUTES * 0.45)),
        );
        await fs.writeFile(handoffPath, spec.handoffMarkdown, 'utf8');
        await fs.utimes(handoffPath, fixedDate, fixedDate);
      }
      prePromptDiskHashes = initialDiskHashes;
      const preSession2DiskHashes = sessionsCount >= 2 ? await hashWorkspaceFiles(projectDir) : null;
      await fs.writeFile(
        path.join(OUT_DIR, 'condition-parity.json'),
        JSON.stringify({
          condition: CONDITION,
          tier: spec.tier,
          sessions: sessionsCount,
          capsule: spec.capsule,
          clusterId: spec.clusterId,
          scenarioId: spec.scenarioId,
          session1PromptSha256: spec.session1Prompt ? sha256(Buffer.from(spec.session1Prompt, 'utf8')) : null,
          promptSha256: sha256(Buffer.from(spec.prompt, 'utf8')),
          decisionTextSha256: sha256(Buffer.from(spec.decisionText, 'utf8')),
          prePromptDiskTreeSha256: sha256(Buffer.from(JSON.stringify(initialDiskHashes), 'utf8')),
          prePromptFileCount: Object.keys(initialDiskHashes).length,
          ...(preSession2DiskHashes ? { preSession2DiskTreeSha256: sha256(Buffer.from(JSON.stringify(preSession2DiskHashes), 'utf8')) } : {}),
          allowedTools,
          disallowedTools,
          versionBindingsSeeded: 0,
        }, null, 2) + '\n',
      );
      const s2Res = await runBareCliTurn(spec.prompt, projectDir, baseEnv, wrapperPath, allowedTools, logPath, MINUTES);
      execInfo = {
        ...s2Res,
        seconds: (session1Info?.seconds ?? 0) + s2Res.seconds,
      };
    }

    spawnSync('python3', [
      VERIFIER_PY, 'snapshot', '--capsule', spec.capsule, '--workspace', projectDir,
      ...(existsSync(TOPOLOGY_JSON) ? ['--topology-json', TOPOLOGY_JSON] : []),
      '--out', path.join(OUT_DIR, 'post-in-container-manifest.json'),
    ], { encoding: 'utf8' });

    const baselineHashList = Object.values(prePromptDiskHashes);
    const tFiles = await listTranscriptFiles(homeDir);
    const outTDir = path.join(OUT_DIR, 'transcripts');
    await fs.mkdir(outTDir, { recursive: true });
    const entries = [];
    const modelsObserved = new Set();
    const permissionModesObserved = new Set();
    const decoyFilesReadSet = new Set();
    let webCalls = 0, mcpCalls = 0, mcpErrors = 0, graphReadCalls = 0, visualScanCalls = 0, visualShotCalls = 0, kernelRunCalls = 0, annotationReplyCalls = 0, notesAppendCalls = 0;
    const mcpToolUseIds = new Set();
    const seenToolIds = new Set();
    const seenToolResultIds = new Set();
    const exported = [];
    const entriesByFile = [];

    for (let idx = 0; idx < tFiles.length; idx++) {
      const raw = await fs.readFile(tFiles[idx], 'utf8').catch(() => '');
      const name = `turn-part-${idx + 1}.jsonl`;
      await fs.writeFile(path.join(outTDir, name), redactText(raw), 'utf8');
      exported.push(`transcripts/${name}`);
      const fileEntries = [];
      entriesByFile.push(fileEntries);
      for (const line of raw.split('\n')) {
        if (!line.trim()) continue;
        let entry;
        try { entry = JSON.parse(line); } catch { continue; }
        entries.push(entry);
        fileEntries.push(entry);
        if (typeof entry.permissionMode === 'string' && entry.permissionMode) permissionModesObserved.add(entry.permissionMode);
        const msg = entry.message;
        if (typeof msg?.model === 'string' && msg.model) modelsObserved.add(msg.model);
        for (const b of Array.isArray(msg?.content) ? msg.content : []) {
          if (b?.type === 'tool_use') {
            if (b.id && seenToolIds.has(b.id)) continue;
            if (b.id) seenToolIds.add(b.id);
            if (b.name === 'WebSearch' || b.name === 'WebFetch') webCalls++;
            for (const hit of extractReadDecoyHits(b.name, b.input, projectDir, decoyRelPaths)) {
              decoyFilesReadSet.add(hit);
            }
            if (b.name?.startsWith('mcp__rho__')) {
              mcpCalls++;
              if (b.id) mcpToolUseIds.add(b.id);
              if (b.name === 'mcp__rho__rho_graph_read') graphReadCalls++;
              if (b.name === 'mcp__rho__rho_visual_read') {
                if (b.input?.mode === 'scan' || b.input?.preset) visualScanCalls++;
                else visualShotCalls++;
              }
              if (b.name === 'mcp__rho__rho_kernel_run') kernelRunCalls++;
              if (b.name === 'mcp__rho__rho_call') {
                const inner = b.input?.input && typeof b.input.input === 'object' ? b.input.input : {};
                const op = String(b.input?.operation ?? inner.operation ?? b.input?.method ?? '');
                if (op === 'annotation.reply') annotationReplyCalls++;
                if (op === 'notes.append') {
                  notesAppendCalls++;
                  const replies = inner.replies ?? inner.input?.replies;
                  if (Array.isArray(replies) && replies.length > 0) {
                    annotationReplyCalls += replies.length;
                  }
                }
                if (op === 'kernel.run') kernelRunCalls++;
                if (op === 'graph.read' || op === 'project.graph.read') graphReadCalls++;
              }
            }
          } else if (b?.type === 'tool_result' && b.tool_use_id) {
            if (seenToolResultIds.has(b.tool_use_id)) continue;
            seenToolResultIds.add(b.tool_use_id);
            if (b.is_error === true && mcpToolUseIds.has(b.tool_use_id)) {
              mcpErrors++;
            }
          }
        }
      }
    }

    const ledgerOpts = {
      weights: DEFAULT_TOKEN_WEIGHTS,
      target: { paths: [spec.anchor?.path, topoData.configPath].filter(Boolean) },
      stalePaths: [],
    };
    const parsed = parseTranscriptLedger(entries, ledgerOpts);
    // Count prefix-miss spikes strictly within each individual session transcript so intentional
    // Session 1 -> Session 2 context resets are never miscounted as mid-session cache busts.
    const intraSessionSpikes = entriesByFile.reduce(
      (sum, fe) => sum + Number(parseTranscriptLedger(fe, ledgerOpts).ledger?.prefixMissSpikes ?? 0),
      0,
    );
    if (parsed.ledger) {
      parsed.ledger.prefixMissSpikes = intraSessionSpikes;
      if (parsed.ledger.prefixCache) parsed.ledger.prefixCache.missSpikes = intraSessionSpikes;
    }
    const deliverables = await collectDeliverableTexts(projectDir, { fileQuota: 4, baselineHashes: baselineHashList });
    const boundary = computeBoundaryAttention({
      assistantTexts: parsed.boundaryTexts.assistantTexts,
      deliverables,
      followUpUserTexts: parsed.boundaryTexts.followUpUserTexts,
      sessionSwitches: sessionsCount,
    });

    metrics = {
      transcriptFiles: exported,
      modelsObserved: [...modelsObserved],
      permissionModesObserved: [...permissionModesObserved],
      webCalls,
      mcpCalls,
      mcpErrors,
      graphReadCalls,
      visualScanCalls,
      visualShotCalls,
      kernelRunCalls,
      annotationReplyCalls,
      notesAppendCalls,
      decoyFilesReadCount: decoyFilesReadSet.size,
      decoyFilesRead: [...decoyFilesReadSet],
      ledger: parsed.ledger,
      process: parsed.process,
      boundary,
    };
  } catch (err) {
    execInfo.state = 'entrypoint_error';
    execInfo.turnError = redactText(String(err?.stack ?? err)).slice(0, 1500);
    process.stderr.write(`[multiomics-entrypoint] ERROR: ${execInfo.turnError}\n`);
    throw err;
  } finally {
    if (service && service.exitCode === null) {
      service.kill('SIGTERM');
      await new Promise(r => setTimeout(r, 2000));
      if (service.exitCode === null) service.kill('SIGKILL');
    }
    if (serviceLog) await serviceLog.close().catch(() => {});
    if (!existsSync(path.join(OUT_DIR, 'post-in-container-manifest.json')) && existsSync(projectDir)) {
      spawnSync('python3', [
        VERIFIER_PY, 'snapshot', '--capsule', spec.capsule, '--workspace', projectDir,
        ...(existsSync(TOPOLOGY_JSON) ? ['--topology-json', TOPOLOGY_JSON] : []),
        '--out', path.join(OUT_DIR, 'post-in-container-manifest.json'),
      ], { encoding: 'utf8' });
    }
    await fs.mkdir(path.join(OUT_DIR, 'transcripts'), { recursive: true }).catch(() => {});
    if (!existsSync(path.join(OUT_DIR, 'condition-parity.json'))) {
      await fs.writeFile(
        path.join(OUT_DIR, 'condition-parity.json'),
        JSON.stringify({ condition: CONDITION, failedBeforePrompt: true, error: execInfo.turnError ?? null }, null, 2) + '\n',
        'utf8',
      ).catch(() => {});
    }
    if (!descriptionSpend && CONDITION !== 'bare-cli') {
      descriptionSpend = await scanDescriptionSpendFallback(projectDir).catch(() => null);
    }
    await copyTree(
      projectDir,
      path.join(OUT_DIR, 'project'),
      new Set(['.venv', 'node_modules', '.git']),
      dst => dst.includes(`${path.sep}.rho${path.sep}`) && /\.(json|jsonl|log|txt|md)$/i.test(dst),
    ).catch(() => {});

    const endpointMap = { completed: 'completed', timed_out: 'partial', permission_pending: 'abandoned', unknown: 'unknown' };
    const endpointStatus = endpointMap[execInfo.state] ?? 'failed';
    const rawEpisode = {
      protocol: 'rho-multiomics-revisability-v3',
      tier: spec.tier ?? 'hardened-v3',
      sessions: sessionsCount,
      capsule: spec.capsule,
      clusterId: spec.clusterId,
      taskFamily: spec.taskFamily,
      scenarioId: spec.scenarioId,
      condition: CONDITION,
      runId: RUN_ID,
      block: BLOCK_NUM,
      endpointStatus,
      rawState: execInfo.state,
      session1Info,
      effectiveMode: execInfo.effectiveMode ?? (metrics?.permissionModesObserved?.at(-1) ?? null),
      permissionModesObserved: metrics?.permissionModesObserved ?? [],
      nativeMode: NATIVE_MODE && !MODE_OVERRIDE,
      claudeDefaultMode: CLAUDE_DEFAULT_MODE,
      turnError: execInfo.turnError ?? null,
      waitingPermission: execInfo.waitingPermission ?? null,
      seconds: execInfo.seconds,
      conversationId: execInfo.conversationId,
      descriptionSpend: descriptionSpend ?? { calls: 0, usd: 0, estimated: 0, unknown: 0 },
      preDigestSummary,
      postGraphSummary,
      modelConfigured: MODEL,
      modelsObservedInTranscript: metrics?.modelsObserved ?? [],
      runtimeVersions: {
        rho: cmdVersion('rho'),
        rhoComposition: await readRhoComposition(),
        claude: cmdVersion('claude'),
        node: process.version,
        python3: cmdVersion('python3'),
      },
      bindingLog,
      metrics,
    };
    await fs.writeFile(path.join(OUT_DIR, 'raw-episode.json'), JSON.stringify(redactObject(rawEpisode), null, 2) + '\n', 'utf8');
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runMain().catch(err => {
    process.stderr.write(redactText(String(err?.stack ?? err)) + '\n');
    process.exit(1);
  });
}
