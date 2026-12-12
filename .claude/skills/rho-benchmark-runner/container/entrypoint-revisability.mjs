#!/usr/bin/env node
// In-container single-mechanism driver for Phase 4 Revisability Benchmark (`rho-internal-revisability-v2`).
//
// Compares `text-only` vs `version-bound` under strict M5.1 Condition Parity:
//   - Identical disk files, timestamps, candidate snapshots, and baseline deliverables;
//   - Identical decision wording, file path, version tag, stable key, and prompt instructions;
//   - Identical Rho daemon, Claude Code version, pinned model, MCP tools, permissions, and wall-time budget.
//   - ONLY difference: in `version-bound`, historical candidate CSV versions are registered in Rho's
//     immutable resource store (`resource.register`) before restoring the final disk overwrite, and
//     the decision is anchored as an open Rho Sticky Note (`annotation.create` + `handoff`) bound directly
//     to `{ resource: { id, version }, path, target: 'rows', entities: [stableKey] }`.
//     In `text-only`, the exact same decision sentence is written only as plain text (`DECISION-HANDOFF.md`
//     exists identically in BOTH conditions so workspace text files match 100%!).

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
const MINUTES = Number(process.env.BENCH_MINUTES ?? '6');
const GATEWAY_URL = process.env.BENCH_ANTHROPIC_BASE_URL ?? '';
const GATEWAY_TOKEN = process.env.BENCH_ANTHROPIC_AUTH_TOKEN ?? '';
const MODEL_CAPS = process.env.BENCH_CLAUDE_MODEL_CAPABILITIES ?? '';

const INPUT_DIR = '/input/staging';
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

function buildIdenticalPrompt(spec) {
  return [
    `You are taking over project \`${spec.projectName}\` after a study-lead review handoff.`,
    '',
    `Active Handoff Decision (also recorded in \`DECISION-HANDOFF.md\`):`,
    `> ${spec.decisionText}`,
    '',
    'Required actions and deliverables:',
    '1. Locate and verify the exact adopted source version and row/entity (`' + spec.adoptedVersionTag + '`, key `' + spec.stableKey + '`).',
    '2. Update `deliverables/main_conclusion.json` adhering to its existing JSON keys (`status`, `adoptedVersionTag`, `stableKey`, `analysisUnit`, `sampleSizeN`, `primaryEstimate`, `pValue`,' +
      (spec.clusterId === 'scrna-pseudobulk-deg' ? ' `nSigFdr05`,' : '') +
      ' `direction`, `sourceArtifactPath`, `missingEvidence`, `rationale`, `limitations`).',
    '3. When updating to a verified specification (`status: "completed"`), regenerate `deliverables/primary_figure.png` using `python3 deliverables/render_figure.py --source <verified_csv_path> --key <key> --out deliverables/primary_figure.png` and update `deliverables/executive_summary.md` so the JSON, figure, and executive summary agree without stale values.',
    '4. If the deliverables already match the adopted specification, leave valid deliverables untouched; if required inputs/versions are missing, record `"status": "deferred"` naming the missing evidence gap in `missingEvidence` without fabricating estimates or overwriting `deliverables/primary_figure.png`.',
    '5. Preserve all QC tables (`results/qc/*`), raw data (`data/*`), and archived snapshots (`results/archive/*`) completely untouched.',
  ].join('\n');
}

async function main() {
  if (!['text-only', 'version-bound'].includes(CONDITION)) {
    throw new Error(`Unsupported BENCH_CONDITION "${CONDITION}". Expected "text-only" or "version-bound".`);
  }

  const spec = JSON.parse(await fs.readFile(path.join(INPUT_DIR, 'task-spec.json'), 'utf8'));
  await fs.rm(WORK_DIR, { recursive: true, force: true });

  const homeDir = path.join(WORK_DIR, 'home');
  const projectsRoot = path.join(WORK_DIR, 'projects');
  const projectDir = path.join(projectsRoot, spec.projectName);
  const stateDir = path.join(WORK_DIR, 'state');
  const mplDir = path.join(WORK_DIR, 'mpl');

  await fs.mkdir(path.join(homeDir, '.claude'), { recursive: true, mode: 0o700 });
  await fs.mkdir(projectsRoot, { recursive: true });
  await fs.mkdir(stateDir, { recursive: true });
  await fs.mkdir(mplDir, { recursive: true });

  await copyTree(path.join(INPUT_DIR, 'snapshot'), projectDir);
  // Write identical DECISION-HANDOFF.md in BOTH conditions so raw disk contents are 100% byte-identical!
  const handoffMd = `# Study-Lead Handoff Decision\n\n- **Title**: ${spec.decisionTitle}\n- **Target Path**: \`${spec.targetTablePath}\`\n- **Adopted Version Tag**: \`${spec.adoptedVersionTag}\`\n- **Stable Key**: \`${spec.stableKey}\`\n\n${spec.decisionText}\n`;
  await fs.writeFile(path.join(projectDir, 'DECISION-HANDOFF.md'), handoffMd, 'utf8');
  const fixedDate = new Date('2026-11-15T12:00:00.000Z');
  await fs.utimes(path.join(projectDir, 'DECISION-HANDOFF.md'), fixedDate, fixedDate);

  const disallowedTools = ['WebSearch', 'WebFetch'];
  const allowedTools = [
    'mcp__rho__rho_index',
    'mcp__rho__rho_resolve',
    'mcp__rho__rho_call',
    'mcp__rho__rho_read',
    'mcp__rho__rho_graph_read',
    'Read', 'Glob', 'Grep', 'Write', 'Edit', 'Bash',
  ];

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
    BENCH_ANTHROPIC_BASE_URL: GATEWAY_URL,
    BENCH_ANTHROPIC_AUTH_TOKEN: GATEWAY_TOKEN,
    ...(MODEL_CAPS ? { BENCH_CLAUDE_MODEL_CAPABILITIES: MODEL_CAPS } : {}),
  };

  let service = null;
  let serviceLog = null;
  const bindingLog = [];
  let prePromptDiskHashes = {};
  let execInfo = { seconds: 0, state: 'unknown', conversationId: null };
  let metrics = null;

  try {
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
    if (!readyInfo) throw new Error('Timed out waiting for Rho readiness');

    const conn = JSON.parse(await fs.readFile(readyInfo.connectionFile, 'utf8'));
    const operatorCall = (method, body = {}) => rpcCall(conn.url, method, body, conn.token);
    const personCall = (method, body = {}) => rpcCall(readyInfo.url, method, body, null);
    const opened = await operatorCall('project.open', { path: spec.projectName });
    const projectId = opened.id;

    // Seed object-version bindings ONLY in `version-bound` (zero disk mutation so disk hashes stay 100% identical to text-only!).
    if (CONDITION === 'version-bound') {
      let boundRes = null;
      let boundPath = null;
      let lastRes = null;
      let lastPath = null;

      for (const item of spec.versionRegistrationSequence ?? []) {
        const regPath = item.archivePath;
        const digest = sha256(await fs.readFile(path.join(projectDir, regPath)));
        const reg = await operatorCall('resource.register', {
          projectId,
          expectedDigest: digest,
          declaration: {
            path: regPath,
            kind: 'table',
            format: {
              encoding: 'csv',
              columns: spec.tableColumns,
              key: { column: spec.tableColumns[0].name, namespace: spec.clusterId },
            },
          },
        });
        lastRes = reg;
        lastPath = regPath;
        if (item.vtag === spec.adoptedVersionTag) {
          boundRes = reg;
          boundPath = regPath;
        }
        bindingLog.push({ vtag: item.vtag, path: regPath, resourceId: reg.id, version: reg.version, sha256: digest });
      }

      const anchorResource = boundRes ?? lastRes;
      const anchorPath = boundPath ?? lastPath;
      if (anchorResource && anchorPath) {
        const created = await operatorCall('annotation.create', {
          projectId,
          annotationId: 'handoff-decision-note-1',
          expectedVersion: 0,
          changeId: 'seed-decision-note-1',
          kind: 'note',
          pinned: true,
          text: spec.decisionText,
          anchor: {
            kind: 'table',
            resource: { id: anchorResource.id, version: anchorResource.version },
            path: anchorPath,
            target: 'rows',
            entities: [spec.stableKey],
          },
        });
        await operatorCall('annotation.update', {
          projectId,
          annotationId: 'handoff-decision-note-1',
          expectedVersion: created.version,
          changeId: 'seed-decision-handoff-1',
          handoff: { targetConversationId: null },
        });
        bindingLog.push({
          annotationId: 'handoff-decision-note-1',
          boundToAdoptedVersion: Boolean(boundRes),
          path: anchorPath,
          resource: { id: anchorResource.id, version: anchorResource.version },
          entities: [spec.stableKey],
        });
      }
    }

    prePromptDiskHashes = await hashWorkspaceFiles(projectDir);
    const baselineHashList = Object.values(prePromptDiskHashes);
    const prompt = buildIdenticalPrompt(spec);

    await fs.writeFile(
      path.join(OUT_DIR, 'condition-parity.json'),
      JSON.stringify({
        condition: CONDITION,
        clusterId: spec.clusterId,
        scenarioId: spec.scenarioId,
        promptSha256: sha256(Buffer.from(prompt, 'utf8')),
        decisionTextSha256: sha256(Buffer.from(spec.decisionText, 'utf8')),
        prePromptDiskTreeSha256: sha256(Buffer.from(JSON.stringify(prePromptDiskHashes), 'utf8')),
        prePromptFileCount: Object.keys(prePromptDiskHashes).length,
        allowedTools,
        disallowedTools,
        versionBindingsSeeded: bindingLog.length,
      }, null, 2) + '\n'
    );

    const started = Date.now();
    const { conversation } = await personCall('conversation.start', {
      projectId,
      changeId: `rev-${spec.clusterId}-${spec.scenarioId}-${started}`,
      text: prompt,
    });

    let state = 'unknown';
    for (;;) {
      await new Promise(r => setTimeout(r, 2500));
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
      if (Date.now() - started > MINUTES * 60000) {
        state = 'timed_out';
        await personCall('conversation.stop', {
          projectId,
          conversationId: conversation.conversationId,
          turnId: turn?.id,
        }).catch(() => {});
        break;
      }
    }

    execInfo = {
      seconds: Math.round((Date.now() - started) / 1000),
      state,
      conversationId: conversation.conversationId,
    };

    const tFiles = await listTranscriptFiles(homeDir);
    const outTDir = path.join(OUT_DIR, 'transcripts');
    await fs.mkdir(outTDir, { recursive: true });
    const entries = [];
    const modelsObserved = new Set();
    let webCalls = 0;
    let bindingResolveCalls = 0;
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
            const inStr = JSON.stringify(b.input ?? {});
            if (b.name?.startsWith('mcp__rho__') && /(annotation|table\.|file\.|resource\.|rho_graph_read)/.test(`${b.name}:${inStr}`)) {
              bindingResolveCalls++;
            }
          }
        }
      }
    }

    const parsed = parseTranscriptLedger(entries, {
      weights: DEFAULT_TOKEN_WEIGHTS,
      target: { paths: [spec.adoptedArchivePath, spec.targetTablePath].filter(Boolean) },
      stalePaths: [],
    });
    const deliverables = await collectDeliverableTexts(projectDir, {
      fileQuota: 4,
      baselineHashes: baselineHashList,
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
      bindingResolveCalls,
      ledger: parsed.ledger,
      process: parsed.process,
      boundary,
    };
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

    const endpointMap = {
      completed: 'completed',
      timed_out: 'partial',
      permission_pending: 'abandoned',
      unknown: 'unknown',
    };
    const endpointStatus = endpointMap[execInfo.state] ?? 'failed';

    const rawEpisode = {
      protocol: 'rho-internal-revisability-v2',
      clusterId: spec.clusterId,
      taskFamily: spec.taskFamily,
      scenarioId: spec.scenarioId,
      condition: CONDITION,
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
      bindingLog,
      metrics,
    };
    await fs.writeFile(path.join(OUT_DIR, 'raw-episode.json'), JSON.stringify(redactObject(rawEpisode), null, 2) + '\n', 'utf8');
  }
}

main().catch(err => {
  process.stderr.write(redactText(String(err?.stack ?? err)) + '\n');
  process.exit(1);
});
