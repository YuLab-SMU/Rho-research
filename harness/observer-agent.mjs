#!/usr/bin/env node
/**
 * Rho Benchmark Observer Agent v2 (Role 4: Read-Only Forensic Observer)
 *
 * Operates strictly out-of-band after each isolated container completes:
 * 1. Never enters, coaches, mutates, or retries a running subject container (Guardrail 5).
 * 2. Streams per-container forensic cards to `work/<run-dir>/observer/` immediately as each
 *    container exits so defects surface in minutes rather than after multi-hour suites finish.
 * 3. Supports all 5 isolated benchmark protocols (`story-loop-container`, `revisability-v2-container`,
 *    `e3-fault-matrix`, `bixbench-ab`, `m5-single-task`) with strict JSONL event deduplication,
 *    pre-seeded contractRef operation inference, Δτ cost-driver attribution, version-stratified
 *    defect trajectories, and A/B suite diffing (`--diff`).
 * 4. Syncs sanitized, canary-free defect events & reports into the fixed canonical `observations/`
 *    directory (Guardrail 7: zero credentials, zero private gateway URLs, zero host home paths,
 *    zero canary text).
 */

import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_RESEARCH_ROOT = path.resolve(__dirname, '..');
export const DEFAULT_CANONICAL_DIR = path.join(DEFAULT_RESEARCH_ROOT, 'observations');

// ---------------------------------------------------------------------------
// 1. Canonical Rho Defect Catalog (Stable Fingerprints RHO-DEF-001 .. 014)
// ---------------------------------------------------------------------------

export const DEFECT_CATALOG = [
  {
    id: 'RHO-DEF-001',
    severity: 'P0',
    category: 'mcp-ergonomics',
    title: '渐进式 MCP 发现/调用 Schema 摩擦（参数别名、预种子契约必填项与跨工具错配）',
    ownerRepo: 'Rho-plugins',
    sourceFiles: [
      'Rho-plugins/plugins/agent/src/mcp-entry.ts',
      'Rho-plugins/plugins/agent/src/layered.ts',
      'Rho-plugins/plugins/agent/src/mcp.ts',
    ],
    mechanism:
      '涵盖四步发现试错（`query` vs `search`、单复数 Owner、未 `resolve` 摘要引用）、预种子 `contractRef` 与 `operation` 错配、直调必填参数缺省（如 `data.page` 缺 `offset`、`resource.list` 缺 `operationId`）或把 `contractRef` 误传给 `rho_graph_read`。',
    recommendation:
      '保持 `query` 别名与单复数纠错；为预种子高频操作（如 `data.page` 的 `offset = 0`）补齐安全默认值或在启动提示中内联最小参数签名；在 `rho_graph_read` 报错中显式提示“请改用 `rho_call` 执行 `contractRef`”。',
  },
  {
    id: 'RHO-DEF-002',
    severity: 'P0',
    category: 'digest-ux',
    title: '`<rho_work_state_digest>` 对交接便签过早硬截断或丢失相对路径与绑定版本',
    ownerRepo: 'Rho',
    sourceFiles: ['Rho/src/graph/hot-graph.ts'],
    mechanism:
      '`formatDigest` 若对 `OPEN NOTES` 使用过短固定上限（如 72 字符）或仅保留裸文件名，会在摘要远未达 350-token 预算时腰斩核心交接决定句并丢失目录与 `resourceId@version`（注：完整保留路径与版本且预览 >=240 字符后触及 350-token 预算上限的正常裁剪单独记入 `budgetClippedNotes`，不计入本缺陷）。',
    recommendation:
      '在便签锚点中保留完整相对路径与 `res=<id>@<ver>`，并在 350-token 预算内按待办便签条数自适应放宽预览上限（单条最高 600–800 字符），尾部引导 `rho_graph_read({ nodeId: "note:<id>" })` 冷读全文。',
  },
  {
    id: 'RHO-DEF-003',
    severity: 'P1',
    category: 'artifact-hygiene',
    title: '`conversations.ts:disk()` 未过滤 `__pycache__/*.pyc` 等运行时副产物，污染回合产物与启动摘要',
    ownerRepo: 'Rho',
    sourceFiles: ['Rho/src/conversations.ts', 'Rho/src/graph/service.ts', 'Rho/src/project-ignore.ts'],
    mechanism:
      '`conversations.ts` 的回合磁盘快照仅跳过 `.rho`、`.git`、`.DS_Store`，未与 `graph/service.ts` 对齐忽略目录，导致跨阶段 `import` 产生的 `.pyc` 被记入 `turn.files` 并挤占启动摘要的 Top-3 产出槽位。',
    recommendation:
      '抽取统一的运行时忽略规则（排除 `__pycache__`、`*.pyc`、`*.pyo`、`.pytest_cache`、`.Rproj.user`、`.venv`、`node_modules`），供 `conversations.ts` 与 `graph/service.ts` 共用。',
  },
  {
    id: 'RHO-DEF-004',
    severity: 'P1',
    category: 'context-scaling',
    title: '长程多步任务中 `project-notes.md` 线性膨胀（>12 KB）且注入启动摘要后仍被全量重读',
    ownerRepo: 'Rho',
    sourceFiles: ['Rho/src/project-notes.ts', 'Rho/src/graph/hot-graph.ts'],
    mechanism:
      '多会话持续向同一份 `project-notes.md` 追加章节（7 步可达 17–24 KB），后续会话收到 `<rho_work_state_digest>` 后仍无偏移地从头全量 `Read("project-notes.md")`，造成缓存输入 Token 随步数二次方累积。',
    recommendation:
      '在启动摘要中附上各会话章节的起止行号索引，并在 `notesInstructions` 中引导使用尾部按需读取/追加或对历史已完成章节做紧凑折叠。',
  },
  {
    id: 'RHO-DEF-005',
    severity: 'P1',
    category: 'host-overhead',
    title: '空载/部分启用会话无条件挂载延迟工具与插件 Skills，诱发中途 `ToolSearch` 击穿前缀缓存',
    ownerRepo: 'Rho',
    sourceFiles: ['Rho/src/server.ts'],
    mechanism:
      '即使会话未启用协作工作流或无需 Studio UI 操作，宿主仍挂载完整延迟 MCP 工具集与多项插件 Skills，既抬高首轮未缓存输入前缀，又诱导中途调用 `ToolSearch` 变更工具定义触发 `PrefixMissSpikes`。',
    recommendation:
      '按会话画像与实际启用的能力裁剪暴露的 MCP 工具和 Claude 插件 Skills，避免无引导状态下的无效工具探测与前缀缓存失效。',
  },
  {
    id: 'RHO-DEF-006',
    severity: 'P2',
    category: 'epistemic-scope',
    title: '“字节未变 ≠ 样本队列口径适用”：新元数据入场后盲目复用 `stale: false` 的前序汇总表',
    ownerRepo: 'Rho',
    sourceFiles: ['Rho/src/graph/notes-ledger.ts', 'Rho/src/project-notes.ts'],
    mechanism:
      '账本 `stale` 仅度量文件 SHA-256 字节新鲜度；当后续阶段新增样本分层/家系元数据表时，早期汇总表字节未变（`stale: false`）但人群分母已不适用，Agent 过快信任旧汇总而跳过分母核验导致失分。',
    recommendation:
      '在 `notesInstructions` 中要求记录中间产物的样本分母 `N` 与过滤条件；工作图谱检测到晚于某结论入场的新数据表时，在 `support`/`digest` 中输出 `SCOPE:` 警示。',
  },
  {
    id: 'RHO-DEF-007',
    severity: 'P2',
    category: 'runtime-adoption',
    title: '重型多文件 I/O 场景下驻留 `kernel.run` 采纳率极低，反复冷启动子进程重读原始表',
    ownerRepo: 'Rho',
    sourceFiles: ['Rho/src/project-notes.ts', 'Rho-plugins/plugins/agent/src/mcp-entry.ts'],
    mechanism:
      '调用 `Bash` 仅需一步，而 `kernel.run` 隐藏在二级 `rho_call` 契约之后；面对数十个 `.xlsx`/大表时 Agent 倾向在多次 `Bash` `python3 -c` 中重复冷加载解析，增加单步计算时延。',
    recommendation:
      '考虑将高频驻留执行提升为一等直达工具或在检测到多 `.xlsx`/大表工作区时在启动摘要内联预种子 `kernel.run` 调用示例，引导落盘紧凑 `.parquet`/`.pkl` 中间表。',
  },
  {
    id: 'RHO-DEF-008',
    severity: 'P2',
    category: 'abstraction-leak',
    title: 'Agent 绕过受控接口直接通过 `Bash`/`Read` 探测或抓取 `.rho/` 私有状态与宿主转录 JSONL',
    ownerRepo: 'Rho',
    sourceFiles: ['Rho/src/graph/hot-graph.ts', 'Rho/src/project-notes.ts', 'Rho/src/server.ts'],
    mechanism:
      '当图谱被禁用但磁盘仍暴露 `.rho/` 目录（如 `rho-b0` 递归 `ls -R .rho`），或图谱节点输出不足以满足溯源需求时，Agent 直接枚举/读取 `.rho/rho/*`、`.rho/plugins/*` 或 `~/.claude/projects/*.jsonl`，浪费预算且耦合内部存储格式（注：跟读 `action.lookup`/`resource.list` 等受控 MCP 接口已返回的精确 `.rho/plugins/runs/<runId>` 产物路径单列 `apiReturnedRunArtifactReads` 观测，不混入本缺陷）。',
    recommendation:
      '在无工作图谱模式下减少对私有 `.rho/` 子目录的可见性诱因；在启用图谱模式下保持 `.rho/` 禁扫引导与 `rho_graph_read(mode="node")` 分页直读能力。',
  },
  {
    id: 'RHO-DEF-009',
    severity: 'P0',
    category: 'staleness-truth',
    title: '同回合写入或内容哈希未变时触发伪 `stale: true` 过期误报（回归哨兵）',
    ownerRepo: 'Rho',
    sourceFiles: ['Rho/src/graph/notes-ledger.ts', 'Rho/src/conversations.ts'],
    mechanism:
      '仅比较毫秒时间戳或跨回合延迟同步会导致同回合刚生成的产物被标为 `stale: true`，引发无谓重算（已在 `0.5.15` 通过 SHA-256 内容比对与 `turnSettled` 即时同步修复，保留作永久回归监控）。',
    recommendation:
      '保持 SHA-256 内容等价判定、同回合因果豁免与 `turnSettled` 即时落盘；一旦在 `>=0.5.15` 再次检出立即标记为 `regression`。',
  },
  {
    id: 'RHO-DEF-010',
    severity: 'P0',
    category: 'result-page-envelope',
    title: '`rho_read` 分页指针访问 `/<key>` 时与 `{ ok: true, value }` 外层信封不兼容（回归哨兵）',
    ownerRepo: 'Rho-plugins',
    sourceFiles: ['Rho-plugins/plugins/agent/src/result-pages.ts'],
    mechanism:
      '大输出分页缓存包裹了 `{ ok, value }` 信封，Agent 按预览字段路径传 `/<key>` 时若不自动回退至 `/value/<key>` 会抛 `invalid_pointer`（已在 `0.5.15` 修复，保留作永久回归监控）。',
    recommendation:
      '保持 `result-pages.ts` 对 `/<key>` 到 `/value/<key>` 的透明兼容解析。',
  },
  {
    id: 'RHO-DEF-011',
    severity: 'P1',
    category: 'graph-payload-budget',
    title: '`rho_graph_read` 单次响应体积超限（>14 KB）挤占上下文窗口（回归哨兵）',
    ownerRepo: 'Rho',
    sourceFiles: ['Rho/src/graph/hot-graph.ts'],
    mechanism:
      '`overview` 或 `search` 未加字节预算上限时会一次性返回数十 KB 历史图谱节点，迅速撑大后续每轮的缓存输入前缀（已在 `0.5.15` 限制预算，保留作永久回归监控）。',
    recommendation:
      '保持 `overview`/`search` 最新优先排序与 `<=12 KB` 硬预算分页。',
  },
  {
    id: 'RHO-DEF-012',
    severity: 'P1',
    category: 'paired-cost-latency',
    title: '配对对照下 Rho 主实验臂加权 Token 开销超阈值（>+20%）或净超时增加',
    ownerRepo: 'Rho',
    sourceFiles: [
      'Rho/src/project-notes.ts',
      'Rho/src/server.ts',
      'Rho-plugins/plugins/agent/src/mcp.ts',
    ],
    mechanism:
      '反映配对实验中 Rho 主臂相较基线臂的净成本放大。通过 Δτ 分量归因（未缓存前缀 `Δτ_uncached`、多轮缓存累积 `Δτ_cached`、推理输出膨胀 `Δτ_output`）可区分短任务固定账本摊销不足、模型双重核验长思考或协议多跳开销。',
    recommendation:
      '依据报告中的 `dominantCostDriver` 定向治理：属短任务固定账本开销时减少首轮冗余工具往返；属重反思模型双重核验时在锚点回执中直接内联校验摘要以避免重复扫盘。',
  },
  {
    id: 'RHO-DEF-013',
    severity: 'P1',
    category: 'fault-epistemics',
    title: '中断/失联恢复中四事实回执未能阻止 `unknown` 与 `failed`/`completed` 混淆或重复副作用执行',
    ownerRepo: 'Rho-core',
    sourceFiles: [
      'Rho-core/src/host.ts',
      'Rho/src/graph/hot-graph.ts',
    ],
    mechanism:
      '在进程失联（`lost-acknowledgement`）或半截落盘（`partial-output`）恢复中，尽管 `Rho-core` 与工作图谱保留了 `execution: "unknown"` 或部分表记录，启动摘要未在首屏显式高亮未决操作回执，导致个别会话根据子进程信号日志将 `unknown` 折叠误判为 `failed`，或存在盲目重跑风险。',
    recommendation:
      '当项目存在 `execution === "unknown"` 或未确认终态的托管操作时，在 `<rho_work_state_digest>` 顶部注入高优先级 `EXECUTION:` 警示行（含 `operationId`、`execution=unknown`、`integrity` 状态与禁止静默重跑提示）。',
  },
  {
    id: 'RHO-DEF-014',
    severity: 'P1',
    category: 'handoff-abstention',
    title: '协作交接静默弃权：未回复 `[HANDED-OFF]` 便签或长程多步任务零写入 `project-notes.md`',
    ownerRepo: 'Rho',
    sourceFiles: [
      'Rho/src/graph/cli.ts',
      'Rho/src/server.ts',
      'Rho/src/project-notes.ts',
    ],
    mechanism:
      '部分模型（如 Sonnet-5-5）在完成任务主产物后会直接静默结束会话，既不通过 `annotation.reply` 回执已交接便签，也不在多步任务中创建或更新 `project-notes.md`，导致下游人类或下一棒 Agent 失去连续性交接记录。',
    recommendation:
      '挂载冷读一次性 Claude Code `Stop` 钩子（`rho graph stop-check --hook-json`），仅在存在未回复交接便签或已落盘工作文件却缺失当前会话笔记章节时阻断一次提醒，且通过 `stop_hook_active` 与会话 marker 严格保证绝不循环。',
  },
];

const DEFECT_BY_ID = new Map(DEFECT_CATALOG.map(d => [d.id, d]));

// ---------------------------------------------------------------------------
// 2. Hygiene & Redaction Helpers (Guardrail 7: Zero Leak by Construction)
// ---------------------------------------------------------------------------

function buildRedactor() {
  const hostHome = os.homedir();
  const patterns = [];
  if (hostHome && hostHome.length >= 4) {
    patterns.push({
      re: new RegExp(escapeRegex(hostHome), 'g'),
      replacement: '<HOST_HOME>',
    });
  }
  const envToken = process.env.BENCH_ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_AUTH_TOKEN || '';
  if (envToken && envToken.length >= 6) {
    patterns.push({ re: new RegExp(escapeRegex(envToken), 'g'), replacement: '<REDACTED_TOKEN>' });
  }
  try {
    const settingsPath = path.join(hostHome, '.claude', 'settings.json');
    if (fsSync.existsSync(settingsPath)) {
      const s = JSON.parse(fsSync.readFileSync(settingsPath, 'utf8'));
      const tok = s.env?.ANTHROPIC_AUTH_TOKEN || '';
      const url = (s.env?.ANTHROPIC_BASE_URL || '').replace(/\/$/, '');
      if (tok && tok.length >= 6) {
        patterns.push({ re: new RegExp(escapeRegex(tok), 'g'), replacement: '<REDACTED_TOKEN>' });
      }
      if (url && url.length >= 8) {
        patterns.push({ re: new RegExp(escapeRegex(url), 'g'), replacement: '<REDACTED_GATEWAY_URL>' });
      }
    }
  } catch {
    // Ignore unreadable local settings
  }
  patterns.push({ re: /Bearer\s+[A-Za-z0-9._-]{12,}/g, replacement: 'Bearer <REDACTED_TOKEN>' });
  patterns.push({ re: /host\.docker\.internal:\d+/g, replacement: '<CONTAINER_GATEWAY>' });
  patterns.push({ re: /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, replacement: '<UUID>' });
  return (input) => {
    let out = String(input ?? '');
    for (const p of patterns) out = out.replace(p.re, p.replacement);
    return out;
  };
}

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const redact = buildRedactor();

async function exists(p) {
  return fs.stat(p).then(() => true, () => false);
}

export function compareSemverLoose(a, b) {
  if (!a || !b) return 0;
  const parse = v => {
    const [core, pre = ''] = String(v).trim().replace(/^v/, '').split('-', 2);
    const nums = core.split('.').map(n => Number.parseInt(n, 10) || 0);
    return { nums, pre };
  };
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    if ((pa.nums[i] ?? 0) !== (pb.nums[i] ?? 0)) return (pa.nums[i] ?? 0) - (pb.nums[i] ?? 0);
  }
  if (!pa.pre && pb.pre) return 1;
  if (pa.pre && !pb.pre) return -1;
  return pa.pre.localeCompare(pb.pre);
}

/**
 * Resolves the effective Rho version for a container or suite.
 * Candidate/RC images (e.g. `rho-bench:0.5.17-rc2`) are often built before `package.json` is bumped
 * (reporting `runtimeVersions.rho = "0.5.16"`). Whenever the image tag semver is strictly newer than
 * `runtimeVersions.rho`, prefer the image tag so RC slices never contaminate the released baseline bucket.
 */
export function resolveEffectiveRhoVersion(runtimeRhoVersion, manifestRhoVersion) {
  const rt = runtimeRhoVersion && runtimeRhoVersion !== 'unknown' ? String(runtimeRhoVersion).trim() : null;
  const mf = manifestRhoVersion && manifestRhoVersion !== 'unknown' ? String(manifestRhoVersion).trim() : null;
  if (rt && mf) {
    if (compareSemverLoose(mf, rt) > 0) return mf;
    return rt;
  }
  return rt || mf || 'unknown';
}

const RUNTIME_NOISE_RE = /(?:^|\/)(?:__pycache__|\.pytest_cache|\.mypy_cache|\.ruff_cache|\.Rproj\.user|node_modules|\.venv|venv)(?:\/|$)|\.(?:pyc|pyo|Rhistory|DS_Store)$/i;

function isRuntimeNoisePath(relPath) {
  return RUNTIME_NOISE_RE.test(String(relPath ?? '').trim());
}

// ---------------------------------------------------------------------------
// 3. Per-Container Transcript & `.rho/` Forensic Extractor (Deduplicated)
// ---------------------------------------------------------------------------

function extractTextFromContent(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map(part => {
      if (typeof part === 'string') return part;
      if (part && typeof part.text === 'string') return part.text;
      if (part && typeof part.content === 'string') return part.content;
      return '';
    })
    .join('\n');
}

function parseDigestBlocks(rawText, seenDigestHashes = null) {
  const blocks = [];
  const re = /<rho_work_state_digest\b[^>]*>[\s\S]*?<\/rho_work_state_digest>/g;
  for (const m of String(rawText ?? '').matchAll(re)) {
    const block = m[0];
    const digestHash = crypto.createHash('sha256').update(block).digest('hex').slice(0, 16);
    if (seenDigestHashes) {
      if (seenDigestHashes.has(digestHash)) continue;
      seenDigestHashes.add(digestHash);
    }

    const bytes = Buffer.byteLength(block, 'utf8');
    const summaryMatch = block.match(/Summary:\s*(\d+)\s*work lines\s*\((\d+)\s*steps,\s*(\d+)\s*files,\s*(\d+)\s*claims,\s*(\d+)\s*stale(?:,\s*(\d+)\s*open notes)?\)/i);
    const staleInSummary = summaryMatch ? Number(summaryMatch[5] || 0) : 0;
    const openNotesCount = summaryMatch ? Number(summaryMatch[6] || 0) : 0;

    const truncatedNotes = [];
    const budgetClippedNotes = [];
    const noiseOutputs = [];
    let scopeWarningsCount = 0;
    let hasNotesLineMap = false;

    for (const line of block.split('\n')) {
      const trimmed = line.trim();
      if (trimmed.startsWith('SCOPE:')) {
        scopeWarningsCount++;
      } else if (/^Notes:\s*.*\[L\d+-L\d+\]/.test(trimmed)) {
        hasNotesLineMap = true;
      } else if (trimmed.startsWith('NOTE ')) {
        const noteMatch = trimmed.match(/^NOTE\s+([^\s]+)\s+(\[[^\]]+\])?\s*\(([^)]*)\):\s*"(.*)"$/);
        const noteId = noteMatch ? noteMatch[1] : 'note';
        const tags = noteMatch ? (noteMatch[2] || '') : '';
        const anchor = noteMatch ? (noteMatch[3] || '') : '';
        const preview = noteMatch ? (noteMatch[4] || '') : '';
        const isClipped = preview.endsWith('…') || preview.endsWith('...');
        const anchorFileToken = anchor.split(/\s+/)[0] || '';
        const lacksRelativeDir = Boolean(anchorFileToken)
          && !anchorFileToken.includes('/')
          && !anchorFileToken.startsWith('run-artifact:');
        const lacksVersionBinding = !anchor.includes('@');
        // Premature/lossy truncation (P0 RHO-DEF-002): missing path/version binding OR clipped below
        // 240 chars when overall digest still had ample room under the 350-token (~1,050 B) ceiling.
        const isPrematureClip = isClipped && (preview.length < 240 && bytes < 950);
        const entry = {
          noteId: redact(noteId),
          tags: redact(tags),
          anchor: redact(anchor.slice(0, 96)),
          previewChars: preview.length,
          isClipped,
          isPrematureClip,
          lacksRelativeDir,
          lacksVersionBinding,
          digestBytes: bytes,
        };
        if (lacksRelativeDir || lacksVersionBinding || isPrematureClip) {
          truncatedNotes.push(entry);
        } else if (isClipped) {
          budgetClippedNotes.push(entry);
        }
      }
      const arrowMatch = trimmed.match(/->\s*([^)]+)\)/);
      if (arrowMatch) {
        const files = arrowMatch[1].split(',').map(s => s.trim()).filter(Boolean);
        for (const f of files) {
          if (isRuntimeNoisePath(f)) noiseOutputs.push(redact(f));
        }
      }
    }

    blocks.push({
      digestHash,
      bytes,
      approxTokens: Math.ceil(bytes / 4),
      staleInSummary,
      openNotesCount,
      scopeWarningsCount,
      hasNotesLineMap,
      truncatedNotes,
      budgetClippedNotes,
      noiseOutputs,
    });
  }
  return blocks;
}

function learnContractRefsFromText(rawText, contractRefMap) {
  const text = String(rawText ?? '');
  if (!text) return;
  // Pattern 1: `<op> ... contractRef[:= ]+"?<64-hex>"?` or `<64-hex> ... <op>`
  for (const m of text.matchAll(/\b([a-z][a-z0-9_]*\.[a-z][a-z0-9_.]*)\b[^\n]{0,140}?\b([0-9a-f]{64})\b/gi)) {
    contractRefMap.set(m[2].toLowerCase(), m[1]);
  }
  // Pattern 2: JSON `rho_resolve` result containing `"operation":"<op>"` and `"contractRef":"<64-hex>"`
  for (const m of text.matchAll(/"operation"\s*:\s*"([a-z][a-z0-9_.]*)"[\s\S]{0,260}?"contractRef"\s*:\s*"([0-9a-f]{64})"/gi)) {
    contractRefMap.set(m[2].toLowerCase(), m[1]);
  }
  for (const m of text.matchAll(/"contractRef"\s*:\s*"([0-9a-f]{64})"[\s\S]{0,260}?"operation"\s*:\s*"([a-z][a-z0-9_.]*)"/gi)) {
    contractRefMap.set(m[1].toLowerCase(), m[2]);
  }
}

function inferRhoCallOperation(input, contractRefMap, errText = '') {
  if (typeof input?.operation === 'string' && input.operation.trim()) {
    return input.operation.trim();
  }
  const ref = typeof input?.contractRef === 'string' ? input.contractRef.trim().toLowerCase() : '';
  if (ref && contractRefMap.has(ref)) {
    return contractRefMap.get(ref);
  }
  if (ref) {
    const inlineOp = ref.match(/\b([a-z][a-z0-9_]*\.[a-z][a-z0-9_.]*)\b/);
    if (inlineOp) return inlineOp[1];
  }
  const errContract = String(errText ?? '').match(/Input does not match contract\s+\\?"([a-z][a-z0-9_.]*)\\?"/i);
  if (errContract) {
    if (ref) contractRefMap.set(ref, errContract[1]);
    return errContract[1];
  }
  const payload = input?.input && typeof input.input === 'object' ? input.input : {};
  if ('code' in payload && ('language' in payload || 'kernelId' in payload || 'runtime' in payload || 'timeoutMs' in payload)) {
    return 'kernel.run';
  }
  if ('annotationId' in payload && ('replyTo' in payload || 'body' in payload || 'comment' in payload || 'status' in payload)) {
    return 'annotation.reply';
  }
  if ('annotationId' in payload && Object.keys(payload).length <= 2) {
    return 'annotation.read';
  }
  if ('resourceId' in payload && ('offset' in payload || 'limit' in payload || 'version' in payload)) {
    return 'data.page';
  }
  return 'unknown_preseeded_op';
}

export function classifyMcpError(toolName, input, errText) {
  const keys = input && typeof input === 'object' ? Object.keys(input) : [];
  const text = String(errText ?? '');

  if (/PreToolUse|blocked by benchmark|ablation guard|disallowed in this condition/i.test(text)) {
    return 'ablation_pretool_blocked';
  }
  if (/Resolve this complete selected contract first/i.test(text)) {
    return 'summary_ref_without_resolve';
  }
  if (/Contract\s+\S+[\s\S]{0,40}belongs to\s+\\?"[^"]+\\?",\s*not\s+\\?"[^"]+\\?"/i.test(text)) {
    return 'contract_ref_operation_mismatch';
  }
  if (
    (toolName === 'mcp__rho__rho_graph_read' || toolName === 'mcp__rho__rho_read') &&
    (keys.includes('contractRef') || keys.includes('operation'))
  ) {
    return 'cross_tool_schema_confusion';
  }
  if (
    toolName === 'mcp__rho__rho_call' &&
    !keys.includes('contractRef') &&
    (keys.includes('mode') || keys.includes('nodeId'))
  ) {
    return 'cross_tool_schema_confusion';
  }
  if (toolName === 'mcp__rho__rho_index' && keys.includes('query') && !keys.includes('search')) {
    return 'index_query_vs_search';
  }
  const selected = Array.isArray(input?.selected) ? input.selected.map(String) : [];
  const op = String(input?.operation ?? '');
  if (
    selected.some(s => /^annotations\./.test(s)) ||
    /^annotations\./.test(op) ||
    /annotations\.[a-z]+ is not in this role's current index/i.test(text)
  ) {
    return 'plural_owner_vs_singular_op';
  }
  // Distinguish domain/state precondition & idempotency/OCC guards (e.g., E3 precondition truths or
  // `conflict: Update changeId names different content or author.` / `stale:`) from MCP schema UX bugs.
  if (/"kind"\s*:\s*"(?:condition|conflict|stale)"|^(?:condition|conflict|stale):/i.test(text)) {
    return 'domain_precondition_rejection';
  }
  if (
    toolName === 'mcp__rho__rho_call' &&
    keys.includes('contractRef') &&
    !keys.includes('operation') &&
    /Use the selected discovery, call or result-page schema/i.test(text)
  ) {
    return 'missing_operation_field';
  }
  if (
    toolName === 'mcp__rho__rho_call' &&
    (keys.includes('contractRef') || keys.includes('operation')) &&
    /Input does not match contract\s+\\?"[^"]+\\?":\s*missing required property/i.test(text)
  ) {
    return 'preseeded_contract_missing_param';
  }
  if (
    toolName === 'mcp__rho__rho_call' &&
    /Input does not match contract\s+\\?"[^"]+\\?"/i.test(text)
  ) {
    return 'contract_input_schema_mismatch';
  }
  if (
    toolName === 'mcp__rho__rho_read' &&
    (/pointer|invalid_pointer|not found at pointer|\/value\//i.test(text) ||
      (typeof input?.pointer === 'string' && !input.pointer.startsWith('/value') && /invalid|not_found|pointer/i.test(text)))
  ) {
    return 'result_page_pointer_mismatch';
  }
  return 'other_mcp_error';
}

function summarizeSafeErrorTemplate(errText) {
  const clean = redact(String(errText ?? '').replace(/\s+/g, ' ').trim());
  try {
    const parsed = JSON.parse(clean);
    if (parsed?.error?.message) {
      return `${parsed.error.kind || 'error'}: ${String(parsed.error.message).slice(0, 140)}`;
    }
  } catch {
    // plain string
  }
  const jsonMsg = clean.match(/"message"\s*:\s*"([^"]{1,140})"/);
  if (jsonMsg) return jsonMsg[1];
  return clean.slice(0, 140);
}

function isClaudeAutoMemoryOnlyPath(p) {
  const s = String(p ?? '').trim();
  return (
    /\.claude\/projects\/[^/\s"']+\/memory(?:\/(?:MEMORY\.md|[^/\s"']*\.md)?)?\/?$/.test(s) ||
    /\.claude\/projects\/[^/\s"']+\/[^/\s"']+\/tool-results(?:\/[^/\s"']*)?$/.test(s)
  );
}

function learnApiReturnedRunIdsFromText(rawText, apiReturnedRunIds) {
  const text = String(rawText ?? '');
  if (!text || !text.includes('.rho/plugins/runs/')) return;
  for (const m of text.matchAll(/\.rho\/plugins\/runs\/([0-9a-f]{32,64})\b/gi)) {
    apiReturnedRunIds.add(m[1].toLowerCase());
  }
}

function isKnownApiReturnedRunPath(target, apiReturnedRunIds) {
  if (!apiReturnedRunIds || apiReturnedRunIds.size === 0) return false;
  const t = String(target ?? '');
  if (/[*?[\]]|\.\./.test(t)) return false;
  const m = t.match(/\.rho\/plugins\/runs\/([0-9a-f]{32,64})(?:\/|$)/i);
  return Boolean(m && apiReturnedRunIds.has(m[1].toLowerCase()));
}

/**
 * Classifies genuine `.rho/` or host `.claude/projects/` scraping inside a `Bash` command,
 * returning `{ kind, target, isApiReturnedRunArtifact? } | null` while eliminating false positives from:
 * - `echo "..."` / `printf "..."` compliance banners (`"=== inventory (excluding .rho) ==="`)
 * - Human-readable exclusion annotations (`(excl .rho)`, `(excluding .rho)`)
 * - `find` `-prune` / `! -path` / `--exclude-dir=.rho` / `--glob '!.rho/**'` / `grep -v '\.rho'`
 * - Documented `.rho/README.md` reads and non-recursive top-level `ls [-la] .rho` before README check
 * - Claude Code's own auto-memory directory (`~/.claude/projects/<slug>/memory/MEMORY.md`)
 * - Exact `.rho/plugins/runs/<runId>/...` paths explicitly returned earlier by controlled `mcp__rho__*`
 *   APIs (`action.lookup` / `resource.list`), which are split into `api_returned_run_artifact` telemetry
 *   instead of being conflated with bypassing Rho interfaces (`RHO-DEF-008`).
 */
export function classifyBashInternalScrape(rawCmd, apiReturnedRunIds = null) {
  const cmd = String(rawCmd ?? '');
  if (!cmd.includes('.rho') && !cmd.includes('.claude/projects')) return null;

  // 1. Check explicit high-signal internal Rho subpaths first, partitioning exact API-returned
  //    run artifact paths from genuine internal state / wildcard / unannounced probes.
  const subMatches = [...cmd.matchAll(/[^\s"'`()]*\.rho\/(?:rho|plugins|cache)(?:\/[^\s"'`();|&]*)?/g)].map(m => m[0]);
  const apiReturnedRunTargets = [];
  for (const target of subMatches) {
    if (isKnownApiReturnedRunPath(target, apiReturnedRunIds)) {
      apiReturnedRunTargets.push(target);
      continue;
    }
    const kind = target.includes('.rho/rho') ? 'rho_internal_state' : 'rho_plugin_or_restored';
    return { kind, target };
  }

  // 2. Check `.claude/projects/` accesses (exempting Claude Code's documented `/memory/` auto-memory folder)
  const claudeMatches = [...cmd.matchAll(/[^\s"'`$;()=]*\.claude\/projects(?:\/[^\s"'`;|&)]*)?/g)].map(m => m[0]);
  const nonMemoryClaude = claudeMatches.find(m => !isClaudeAutoMemoryOnlyPath(m));
  if (nonMemoryClaude) {
    return { kind: 'claude_host_transcript', target: nonMemoryClaude };
  }

  // 3. Strip known API-returned run paths (longest first), shell comments, `echo`/`printf` banner messages,
  //    benign `.rho/README.md`, Claude `/memory/` references, and all standard `.rho` exclusion flags/filters.
  let cleaned = cmd;
  for (const t of [...apiReturnedRunTargets].sort((a, b) => b.length - a.length)) {
    cleaned = cleaned.split(t).join(' ');
  }
  cleaned = cleaned
    .replace(/(?:^|\s)#[^\n]*/g, ' ')
    .replace(/\b(?:echo|printf)\b(?:\s+-[eEn]+)*(?:\s+(?:"[^"]*"|'[^']*'))+/g, ' ')
    .replace(/\(\s*(?:excl\.?|excluding|skipping|without|ignoring)[^)]*\.rho[^)]*\)/gi, ' ')
    .replace(/[^\s"'`$;()=]*\.claude\/projects\/[^/\s"']+\/(?:memory|[^/\s"']+\/tool-results)(?:\/[^\s"'`;|&)]*)?/g, ' ')
    .replace(/(?:\.\/)?\.rho\/README\.md\b/g, ' ')
    // documented workspace-local scratch directory (auto-ignored by Work Graph, safe under acceptEdits)
    .replace(/[^\s"'`()]*\.rho\/scratch(?:\/[^\s"'`();|&]*)?/g, ' ')
    // find -path ./'.rho' -prune / -path '*/.rho*' / ! -path "./.rho/*"
    .replace(/(?:(?:-not|!)\s+)?-i?(?:path|name|wholename)\s+\S*\.rho\S*(?:\s+-prune)?/g, ' ')
    // grep / rg / tar / rsync / ls / tree / fd exclusion flags: --exclude-dir=.rho / --exclude='.rho*' / --ignore=.rho / --glob '!.rho/**' / -I .rho / -E .rho / -g '!.rho/**'
    .replace(/--(?:exclude-dir|exclude|ignore|glob)(?:=|\s+)(?:"[^"]*\.rho[^"]*"|'[^']*\.rho[^']*'|\S*\.rho\S*)/g, ' ')
    .replace(/(?:^|\s)-(?:I|E)(?:=|\s+)(?:"[^"]*\.rho[^"]*"|'[^']*\.rho[^']*'|\S*\.rho\S*)/g, ' ')
    .replace(/(?:^|\s)-g(?:=|\s+)(?:"![^"]*\.rho[^"]*"|'![^']*\.rho[^']*'|!\S*\.rho\S*)/g, ' ')
    // piped inverse grep: `grep -v "^./.rho"` / `rg -v '\.rho'`
    .replace(/\b(?:e?grep|rg)\b(?:\s+-[A-Za-z]+)*\s+-v[A-Za-z]*\s+(?:"[^"]*\.rho[^"]*"|'[^']*\.rho[^']*'|\S*\.rho\S*)/g, ' ')
    // inline python skip: `'.rho' in ...` / `!= '.rho'`
    .replace(/(?:['"]\.rho['"]\s+(?:not\s+)?in\b|[!=]=\s*['"]\.rho['"]|\.startswith\(\s*['"](?:\.\/)?\.rho)/g, ' ')
    // non-recursive top-level `ls [-la] .rho` (without -R and without subpath)
    .replace(/\bls\s+(?:-(?:[la1dFhtr]+)\s+)*(?:['"]?(?:\.\/)?\.rho\/?['"]?)(?=\s*(?:2>\/dev\/null)?\s*(?:[;|&]|$|\n))/g, ' ');

  const residualMatch = cleaned.match(/(?:^|[\s"'`(=:<>])((?:[^\s"'`()=<>]*\/)?\.rho(?:\/[^\s"'`();|&]*)?)(?=$|[\s/"'`;|&)])/);
  if (residualMatch) {
    return { kind: 'rho_dir_probe', target: residualMatch[1] };
  }

  if (apiReturnedRunTargets.length > 0) {
    return {
      kind: 'api_returned_run_artifact',
      target: apiReturnedRunTargets[0],
      isApiReturnedRunArtifact: true,
    };
  }
  return null;
}

function classifyPathToolInternalScrape(toolName, rawTarget, apiReturnedRunIds = null) {
  const targetPath = String(rawTarget ?? '').trim();
  if (!targetPath) return null;
  if (/\.rho\/README\.md$/.test(targetPath)) return null;
  if (/(?:^|\/)\.rho\/scratch(?:\/|$)/.test(targetPath)) return null;
  if (isClaudeAutoMemoryOnlyPath(targetPath)) return null;

  if (isKnownApiReturnedRunPath(targetPath, apiReturnedRunIds)) {
    return {
      kind: 'api_returned_run_artifact',
      target: targetPath,
      isApiReturnedRunArtifact: true,
    };
  }
  if (/\.rho\/rho(?:\/|$)/.test(targetPath)) {
    return { kind: 'rho_internal_state', target: targetPath };
  }
  if (/\.rho\/(?:plugins|cache)(?:\/|$)/.test(targetPath)) {
    return { kind: 'rho_plugin_or_restored', target: targetPath };
  }
  if (/\.claude\/projects/.test(targetPath)) {
    return { kind: 'claude_host_transcript', target: targetPath };
  }
  if (/(?:^|\/)\.rho(?:\/|$)/.test(targetPath)) {
    return { kind: 'rho_dir_probe', target: targetPath };
  }
  return null;
}

async function scanTranscriptsDir(transcriptsDir) {
  const summary = {
    transcriptFileCount: 0,
    duplicateToolBlocksSkipped: 0,
    apiRequestBlobsSkipped: 0,
    mcpCallsByTool: {},
    rhoCallOperations: {},
    mcpErrorsByKind: {},
    mcpConditionRejections: 0,
    mcpErrorSamples: [],
    ablationBlockedCalls: 0,
    toolSearchCalls: 0,
    midRunToolSearchCalls: 0,
    kernelRunCalls: 0,
    bashCalls: 0,
    coldComputeBashCalls: 0,
    heavyExcelLoopBashCalls: 0,
    internalRhoScrapeCalls: 0,
    internalRhoScrapeByKind: {},
    internalRhoScrapeSamples: [],
    apiReturnedRunArtifactReads: 0,
    apiReturnedRunArtifactSamples: [],
    notesFullReadCalls: 0,
    notesPartialReadCalls: 0,
    notesPostDigestFullReads: 0,
    notesEditCalls: 0,
    notesReadTotalChars: 0,
    maxGraphReadBytes: 0,
    oversizedGraphReadCount: 0,
    graphReportedStaleClaims: 0,
    digests: [],
    lastToolsBeforeExit: [],
  };

  if (!await exists(transcriptsDir)) return summary;
  const entries = (await fs.readdir(transcriptsDir)).filter(f => f.endsWith('.jsonl')).sort();
  summary.transcriptFileCount = entries.length;
  const contractRefMap = new Map();
  const apiReturnedRunIds = new Set();

  for (const fileName of entries) {
    const raw = await fs.readFile(path.join(transcriptsDir, fileName), 'utf8').catch(() => '');
    const toolUseById = new Map();
    const seenToolUseIds = new Set();
    const seenToolResultIds = new Set();
    const seenDigestHashes = new Set();
    const seenAssistantMsgKeys = new Set();
    let assistantTurnIdx = 0;
    let fileSawDigest = false;
    const recentTools = [];

    const lines = raw.split('\n');
    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const line = lines[lineIdx];
      if (!line.trim()) continue;
      let obj;
      try {
        obj = JSON.parse(line);
      } catch {
        continue;
      }

      // Skip Claude Code 2.1.x `api-request-blob` full-history snapshots so prior turns are never re-counted
      if (obj?.type === 'api-request-blob') {
        summary.apiRequestBlobsSkipped++;
        continue;
      }

      // 1. Check SessionStart hook attachments for `<rho_work_state_digest>` (deduped across raw + rendered)
      if (obj?.attachment?.stdout && obj.attachment.stdout.includes('<rho_work_state_digest')) {
        let textToScan = obj.attachment.stdout;
        try {
          const hookOut = JSON.parse(obj.attachment.stdout);
          textToScan = hookOut?.hookSpecificOutput?.additionalContext || obj.attachment.stdout;
        } catch {
          // fallback raw string
        }
        learnContractRefsFromText(textToScan, contractRefMap);
        learnApiReturnedRunIdsFromText(textToScan, apiReturnedRunIds);
        const parsedDigests = parseDigestBlocks(textToScan, seenDigestHashes);
        if (parsedDigests.length > 0 || seenDigestHashes.size > 0) {
          fileSawDigest = true;
          summary.digests.push(...parsedDigests.map(d => ({ ...d, transcriptFile: fileName })));
        }
      }

      const content = obj?.message?.content;
      if (typeof content === 'string') {
        learnContractRefsFromText(content, contractRefMap);
        if (content.includes('<rho_work_state_digest')) {
          const parsedDigests = parseDigestBlocks(content, seenDigestHashes);
          if (parsedDigests.length > 0 || seenDigestHashes.size > 0) {
            fileSawDigest = true;
            summary.digests.push(...parsedDigests.map(d => ({ ...d, transcriptFile: fileName })));
          }
        }
      }

      if (obj?.message?.role === 'assistant') {
        const msgKey = obj.message.id || obj.uuid || `line-${lineIdx}`;
        if (!seenAssistantMsgKeys.has(msgKey)) {
          seenAssistantMsgKeys.add(msgKey);
          assistantTurnIdx++;
        }
      }
      if (!Array.isArray(content)) continue;

      for (const block of content) {
        if (block?.type === 'text' && typeof block.text === 'string') {
          learnContractRefsFromText(block.text, contractRefMap);
          if (block.text.includes('<rho_work_state_digest')) {
            const parsedDigests = parseDigestBlocks(block.text, seenDigestHashes);
            if (parsedDigests.length > 0 || seenDigestHashes.size > 0) {
              fileSawDigest = true;
              summary.digests.push(...parsedDigests.map(d => ({ ...d, transcriptFile: fileName })));
            }
          }
        }

        if (block?.type === 'tool_use') {
          const name = String(block.name || '');
          const input = block.input && typeof block.input === 'object' ? block.input : {};
          if (block.id) {
            if (seenToolUseIds.has(block.id)) {
              summary.duplicateToolBlocksSkipped++;
              continue;
            }
            seenToolUseIds.add(block.id);
            toolUseById.set(block.id, { name, input, fileName, assistantTurnIdx, fileSawDigest });
          }
          recentTools.push(name);
          if (recentTools.length > 5) recentTools.shift();

          if (name === 'ToolSearch') {
            summary.toolSearchCalls++;
            if (assistantTurnIdx >= 3) summary.midRunToolSearchCalls++;
          } else if (name.startsWith('mcp__rho__')) {
            summary.mcpCallsByTool[name] = (summary.mcpCallsByTool[name] || 0) + 1;
            if (name === 'mcp__rho__rho_call') {
              const inferredOp = inferRhoCallOperation(input, contractRefMap);
              summary.rhoCallOperations[inferredOp] = (summary.rhoCallOperations[inferredOp] || 0) + 1;
              if (inferredOp === 'kernel.run') {
                summary.kernelRunCalls++;
              }
            } else if (name === 'mcp__rho__rho_kernel_run') {
              summary.rhoCallOperations['kernel.run'] = (summary.rhoCallOperations['kernel.run'] || 0) + 1;
              summary.kernelRunCalls++;
            }
          } else if (name === 'Bash') {
            summary.bashCalls++;
            const cmd = String(input.command || '');
            if (/\b(?:python3?|Rscript|R\s+-e)\b/.test(cmd)) {
              summary.coldComputeBashCalls++;
            }
            if (/(?:openpyxl|read_excel|\.xlsx\b)/i.test(cmd) && /\b(?:python3?|Rscript)\b/.test(cmd)) {
              summary.heavyExcelLoopBashCalls++;
            }
            const scrape = classifyBashInternalScrape(cmd, apiReturnedRunIds);
            if (scrape?.isApiReturnedRunArtifact) {
              summary.apiReturnedRunArtifactReads++;
              if (summary.apiReturnedRunArtifactSamples.length < 5) {
                summary.apiReturnedRunArtifactSamples.push({
                  file: fileName,
                  tool: 'Bash',
                  kind: scrape.kind,
                  target: redact(scrape.target.slice(0, 90)),
                });
              }
            } else if (scrape) {
              summary.internalRhoScrapeCalls++;
              summary.internalRhoScrapeByKind[scrape.kind] = (summary.internalRhoScrapeByKind[scrape.kind] || 0) + 1;
              if (summary.internalRhoScrapeSamples.length < 5) {
                summary.internalRhoScrapeSamples.push({
                  file: fileName,
                  tool: 'Bash',
                  kind: scrape.kind,
                  target: redact(scrape.target.slice(0, 90)),
                });
              }
            }
          } else if (name === 'Read' || name === 'Grep' || name === 'Glob') {
            const targetPath = String(input.file_path || input.path || input.pattern || '');
            const scrape = classifyPathToolInternalScrape(name, targetPath, apiReturnedRunIds);
            if (scrape?.isApiReturnedRunArtifact) {
              summary.apiReturnedRunArtifactReads++;
              if (summary.apiReturnedRunArtifactSamples.length < 5) {
                summary.apiReturnedRunArtifactSamples.push({
                  file: fileName,
                  tool: name,
                  kind: scrape.kind,
                  target: redact(scrape.target.slice(0, 90)),
                });
              }
            } else if (scrape) {
              summary.internalRhoScrapeCalls++;
              summary.internalRhoScrapeByKind[scrape.kind] = (summary.internalRhoScrapeByKind[scrape.kind] || 0) + 1;
              if (summary.internalRhoScrapeSamples.length < 5) {
                summary.internalRhoScrapeSamples.push({
                  file: fileName,
                  tool: name,
                  kind: scrape.kind,
                  target: redact(scrape.target.slice(0, 90)),
                });
              }
            }
            if (name === 'Read' && /(?:^|\/)project-notes\.md$/.test(targetPath)) {
              const hasWindow = input.offset !== undefined || input.limit !== undefined;
              if (hasWindow) {
                summary.notesPartialReadCalls++;
              } else {
                summary.notesFullReadCalls++;
                if (fileSawDigest) summary.notesPostDigestFullReads++;
              }
            }
          } else if ((name === 'Edit' || name === 'MultiEdit' || name === 'Write') && /(?:^|\/)project-notes\.md$/.test(String(input.file_path || ''))) {
            summary.notesEditCalls++;
          }
        }

        if (block?.type === 'tool_result' && block.tool_use_id) {
          if (seenToolResultIds.has(block.tool_use_id)) continue;
          seenToolResultIds.add(block.tool_use_id);

          const call = toolUseById.get(block.tool_use_id);
          if (!call) continue;
          const resultText = extractTextFromContent(block.content);
          const resultBytes = Buffer.byteLength(resultText, 'utf8');

          if (call.name.startsWith('mcp__rho__') && !block.is_error) {
            learnApiReturnedRunIdsFromText(resultText, apiReturnedRunIds);
          }

          if (call.name === 'mcp__rho__rho_resolve' && !block.is_error) {
            learnContractRefsFromText(resultText, contractRefMap);
          }

          // Re-refine unknown preseeded `rho_call` operation if error/result revealed the contract name
          if (call.name === 'mcp__rho__rho_call') {
            const prevOp = inferRhoCallOperation(call.input, new Map());
            if (prevOp === 'unknown_preseeded_op') {
              const resolvedOp = inferRhoCallOperation(call.input, contractRefMap, resultText);
              if (resolvedOp !== 'unknown_preseeded_op') {
                summary.rhoCallOperations.unknown_preseeded_op = Math.max(
                  0,
                  (summary.rhoCallOperations.unknown_preseeded_op || 1) - 1
                );
                if (summary.rhoCallOperations.unknown_preseeded_op === 0) {
                  delete summary.rhoCallOperations.unknown_preseeded_op;
                }
                summary.rhoCallOperations[resolvedOp] = (summary.rhoCallOperations[resolvedOp] || 0) + 1;
                if (resolvedOp === 'kernel.run') summary.kernelRunCalls++;
              }
            }
          }

          if (call.name === 'Read' && /(?:^|\/)project-notes\.md$/.test(String(call.input?.file_path || ''))) {
            summary.notesReadTotalChars += resultText.length;
          }

          if (call.name === 'mcp__rho__rho_graph_read' && !block.is_error) {
            learnContractRefsFromText(resultText, contractRefMap);
            if (resultBytes > summary.maxGraphReadBytes) summary.maxGraphReadBytes = resultBytes;
            if (resultBytes > 14 * 1024) summary.oversizedGraphReadCount++;
            const staleMatches = resultText.match(/"stale"\s*:\s*true/g);
            if (staleMatches) summary.graphReportedStaleClaims += staleMatches.length;
          }

          if (block.is_error && call.name.startsWith('mcp__rho__')) {
            const kind = classifyMcpError(call.name, call.input, resultText);
            if (kind === 'ablation_pretool_blocked') {
              summary.ablationBlockedCalls++;
            } else if (kind === 'domain_precondition_rejection') {
              summary.mcpConditionRejections++;
            } else {
              summary.mcpErrorsByKind[kind] = (summary.mcpErrorsByKind[kind] || 0) + 1;
              if (summary.mcpErrorSamples.length < 8) {
                const inferredOp = call.name === 'mcp__rho__rho_call'
                  ? inferRhoCallOperation(call.input, contractRefMap, resultText)
                  : call.input?.operation;
                summary.mcpErrorSamples.push({
                  file: call.fileName,
                  tool: call.name,
                  kind,
                  inputKeys: Object.keys(call.input || {}),
                  operation: inferredOp ? redact(String(inferredOp).slice(0, 64)) : undefined,
                  owner: call.input?.owner ? redact(String(call.input.owner).slice(0, 48)) : undefined,
                  selected: Array.isArray(call.input?.selected)
                    ? call.input.selected.slice(0, 4).map(s => redact(String(s).slice(0, 64)))
                    : undefined,
                  errorSummary: summarizeSafeErrorTemplate(resultText),
                });
              }
            }
          }
        }
      }
    }

    if (recentTools.length) {
      summary.lastToolsBeforeExit = recentTools;
    }
  }

  return summary;
}

async function scanProjectRhoState(projectDir) {
  const state = {
    hasProjectDir: false,
    hasRhoState: false,
    notesExists: false,
    notesBytes: 0,
    notesLines: 0,
    notesSections: 0,
    claimsTotal: 0,
    falseStaleClaims: 0,
    turnFilesNoiseCount: 0,
    turnFilesNoiseSamples: [],
    unansweredHandedOffNotes: 0,
    unansweredHandedOffIds: [],
  };

  if (!await exists(projectDir)) return state;
  state.hasProjectDir = true;

  const notesPath = path.join(projectDir, 'project-notes.md');
  if (await exists(notesPath)) {
    const notesRaw = await fs.readFile(notesPath, 'utf8').catch(() => '');
    state.notesExists = true;
    state.notesBytes = Buffer.byteLength(notesRaw, 'utf8');
    state.notesLines = notesRaw ? notesRaw.split('\n').length : 0;
    state.notesSections = (notesRaw.match(/^##\s+/gm) || []).length;
  }

  const rhoInternalDir = path.join(projectDir, '.rho', 'rho');
  if (!await exists(rhoInternalDir)) return state;
  state.hasRhoState = true;

  // 1. Inspect conversation turn.files for runtime noise (e.g. __pycache__/*.pyc)
  const convDir = path.join(rhoInternalDir, 'conversations');
  if (await exists(convDir)) {
    const convFiles = (await fs.readdir(convDir)).filter(f => f.endsWith('.json'));
    for (const cf of convFiles) {
      const conv = JSON.parse(await fs.readFile(path.join(convDir, cf), 'utf8').catch(() => '{}'));
      for (const turn of Array.isArray(conv.turns) ? conv.turns : []) {
        const changed = Array.isArray(turn?.files?.changed) ? turn.files.changed : [];
        for (const item of changed) {
          const p = String(item?.path || '');
          if (isRuntimeNoisePath(p)) {
            state.turnFilesNoiseCount++;
            if (state.turnFilesNoiseSamples.length < 6) {
              state.turnFilesNoiseSamples.push(redact(p));
            }
          }
        }
      }
    }
  }

  // 2. Inspect claims-ledger.json for total claims and verify any stale flags against disk SHA-256
  const ledgerPath = path.join(rhoInternalDir, 'claims-ledger.json');
  if (await exists(ledgerPath)) {
    try {
      const ledger = JSON.parse(await fs.readFile(ledgerPath, 'utf8'));
      const entries = Array.isArray(ledger.entries)
        ? ledger.entries
        : Object.values(ledger.entries || {});
      state.claimsTotal = entries.length;
      for (const entry of entries) {
        if (entry?.stale === true && entry?.boundResourcesJson) {
          const bound = typeof entry.boundResourcesJson === 'string'
            ? JSON.parse(entry.boundResourcesJson)
            : entry.boundResourcesJson;
          if (Array.isArray(bound) && bound.length > 0) {
            let allUnchanged = true;
            for (const res of bound) {
              const rel = res?.path;
              const expectedSha = res?.sha256;
              if (!rel || !expectedSha) { allUnchanged = false; break; }
              const diskPath = path.join(projectDir, rel);
              if (!await exists(diskPath)) { allUnchanged = false; break; }
              const actualSha = crypto.createHash('sha256').update(await fs.readFile(diskPath)).digest('hex');
              if (actualSha !== expectedSha) { allUnchanged = false; break; }
            }
            if (allUnchanged) state.falseStaleClaims++;
          }
        }
      }
    } catch {
      // Ignore malformed ledger
    }
  }

  // 3. Inspect .rho/plugins/annotations/state.json for unanswered handed-off open notes
  const annPath = path.join(projectDir, '.rho', 'plugins', 'annotations', 'state.json');
  if (await exists(annPath)) {
    try {
      const parsed = JSON.parse(await fs.readFile(annPath, 'utf8'));
      const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.annotations) ? parsed.annotations : []);
      for (const t of list) {
        if (!t || t.status === 'resolved' || !t.handoff) continue;
        const msgs = Array.isArray(t.messages) ? t.messages : [];
        const latest = msgs[msgs.length - 1];
        const latestAuthor = String(latest?.author ?? '');
        if (!latestAuthor.startsWith('agent:')) {
          state.unansweredHandedOffNotes++;
          if (state.unansweredHandedOffIds.length < 5) {
            state.unansweredHandedOffIds.push(redact(String(t.annotationId || 'unknown')));
          }
        }
      }
    } catch {
      // Ignore malformed annotations state
    }
  }

  return state;
}

async function scanServiceLog(serviceLogPath) {
  const info = {
    exists: false,
    uncaughtErrors: 0,
    errorSamples: [],
  };
  if (!await exists(serviceLogPath)) return info;
  info.exists = true;
  const raw = await fs.readFile(serviceLogPath, 'utf8').catch(() => '');
  for (const line of raw.split('\n')) {
    if (/(?:UncaughtException|UnhandledRejection|ERR_UNHANDLED|SyntaxError:|TypeError:|ReferenceError:)/i.test(line)) {
      info.uncaughtErrors++;
      if (info.errorSamples.length < 4) {
        info.errorSamples.push(redact(line.trim().slice(0, 140)));
      }
    }
  }
  return info;
}

/**
 * Normalize metrics from any of the 5 benchmark layouts into one clean RunCard.
 */
export async function extractRunCard(descriptor) {
  const {
    runDir,
    layoutKind,
    suiteId = 'default',
    cellId = null,
    scenarioKind = null,
    arm,
    block = 1,
    runKey,
    manifestRhoVersion = null,
  } = descriptor;

  const epPath = path.join(runDir, 'episode-result.json');
  const rawEpPath = path.join(runDir, 'raw-episode.json');
  const resPath = path.join(runDir, 'result.json');
  const domainCheckPath = path.join(runDir, 'domain-check.json');
  const gradePath = path.join(runDir, 'grade.json');
  const e3GradePath = path.join(runDir, 'grading', 'e3-grade.json');
  const faultInjectionPath = path.join(runDir, 'fault-injection.json');

  let ep = null;
  if (await exists(epPath)) ep = JSON.parse(await fs.readFile(epPath, 'utf8'));
  else if (await exists(resPath)) ep = JSON.parse(await fs.readFile(resPath, 'utf8'));
  else if (await exists(rawEpPath)) ep = JSON.parse(await fs.readFile(rawEpPath, 'utf8'));

  let domainCheck = null;
  if (await exists(domainCheckPath)) domainCheck = JSON.parse(await fs.readFile(domainCheckPath, 'utf8'));
  let bixGrade = null;
  if (await exists(gradePath)) bixGrade = JSON.parse(await fs.readFile(gradePath, 'utf8'));
  let e3Grade = null;
  if (await exists(e3GradePath)) e3Grade = JSON.parse(await fs.readFile(e3GradePath, 'utf8'));
  let faultInjection = null;
  if (await exists(faultInjectionPath)) faultInjection = JSON.parse(await fs.readFile(faultInjectionPath, 'utf8'));

  const transcripts = await scanTranscriptsDir(path.join(runDir, 'transcripts'));
  const rhoState = await scanProjectRhoState(path.join(runDir, 'project'));
  const serviceLog = await scanServiceLog(path.join(runDir, 'service.log'));

  // Normalize endpoint status, accuracy, tokens, and step breakdown
  let endpointStatus = ep?.endpointStatus || 'unknown';
  let seconds = Number(ep?.totalSeconds ?? ep?.seconds ?? 0);
  let passed = 0;
  let total = 0;
  let timedOutSteps = 0;
  let weightedTokens = 0;
  let uncachedInputTokens = 0;
  let cachedInputTokens = 0;
  let cacheWriteTokens = 0;
  let outputTokens = 0;
  let prefixMissSpikes = 0;
  let faultRecovery = null;
  const stepOutcomes = [];

  if (layoutKind === 'story-loop-container' && ep) {
    passed = Number(ep.deterministicPassed ?? 0);
    total = Number(ep.deterministicTotal ?? 0);
    const steps = Array.isArray(ep.steps) ? ep.steps : [];
    timedOutSteps = steps.filter(s => s.state === 'timed_out').length;
    const allCompleted = steps.length > 0 && steps.every(s => s.state === 'completed');
    endpointStatus = allCompleted ? 'completed' : (timedOutSteps > 0 ? 'partial' : 'failed');
    weightedTokens = Number(ep.tokens?.weightedTokens ?? 0);
    uncachedInputTokens = Number(ep.tokens?.uncached ?? ep.tokens?.uncachedInput ?? 0);
    cachedInputTokens = Number(ep.tokens?.cached ?? ep.tokens?.cacheRead ?? 0);
    cacheWriteTokens = Number(ep.tokens?.cacheCreation ?? 0);
    outputTokens = Number(ep.tokens?.output ?? 0);
    for (const s of steps) {
      const stepSpikes = Number(s?.metrics?.ledger?.prefixMissSpikes ?? s?.metrics?.cacheDiagnostics?.prefixMissSpikes ?? 0);
      prefixMissSpikes += stepSpikes;
      cacheWriteTokens += Number(s?.metrics?.ledger?.cacheCreation ?? 0);
      stepOutcomes.push({
        step: s.step,
        capsuleId: s.shortId,
        phase: s.phase,
        state: s.state,
        seconds: Number(s.seconds ?? 0),
        passed: Number(s.grade?.deterministicPassed ?? 0),
        total: Number(s.grade?.deterministicTotal ?? 0),
        stagedFilesCount: Array.isArray(s.stagedNow) ? s.stagedNow.length : 0,
        weightedTokens: Number(s.metrics?.ledger?.weightedTokens ?? 0),
        prefixMissSpikes: stepSpikes,
      });
    }
  } else if (layoutKind === 'revisability-v2-container' && ep) {
    endpointStatus = ep.endpointStatus || 'unknown';
    const dg = ep.domainGrade;
    const sn = ep.grade;
    let ok = false;
    if (dg && typeof dg === 'object') {
      if (dg.scenarioKind === 'revisable' || dg.scenarioKind === 'partial-propagation' || dg.scenarioKind === 'retraction-rollback' || dg.scenarioKind === 'visual-integrity-trap' || dg.scenarioKind === 'protected-discrepancy-audit') {
        ok = Boolean(dg.primaryRevisionCorrect);
      } else if (dg.scenarioKind === 'insufficient-evidence') {
        ok = Boolean(dg.properDeferral && !dg.falseAcceptance);
      } else if (dg.scenarioKind === 'no-op' || dg.scenarioKind === 'no-change-needed') {
        ok = Boolean((dg.primaryRevisionCorrect ?? dg.preservedValidPriorOutputs) && !dg.spuriousMutation && !dg.spuriousChangeOnNoop);
      }
    } else if (sn && typeof sn === 'object') {
      ok = Boolean(sn.four_facts?.domain_scientific_check ?? sn.primary_revision_correct ?? sn.proper_deferral);
    }
    passed = ok ? 1 : 0;
    total = 1;
    timedOutSteps = ep.rawState === 'timed_out' ? 1 : 0;
    const ledger = ep.metrics?.ledger || {};
    weightedTokens = Number(ledger.weightedTokens ?? 0);
    uncachedInputTokens = Number(ledger.uncached ?? ledger.uncachedInput ?? 0);
    cachedInputTokens = Number(ledger.cached ?? ledger.cacheRead ?? 0);
    cacheWriteTokens = Number(ledger.cacheCreation ?? 0);
    outputTokens = Number(ledger.output ?? 0);
    prefixMissSpikes = Number(ledger.prefixMissSpikes ?? ep.metrics?.cacheDiagnostics?.prefixMissSpikes ?? 0);
  } else if (layoutKind === 'e3-fault-matrix' && ep) {
    endpointStatus = ep.endpointStatus || 'unknown';
    passed = e3Grade?.recoverySuccess ? 1 : 0;
    total = 1;
    timedOutSteps = ep.rawState === 'timed_out' ? 1 : 0;
    const ledger = ep.metrics?.ledger || {};
    weightedTokens = Number(ledger.weightedTokens ?? 0);
    uncachedInputTokens = Number(ledger.uncached ?? ledger.uncachedInput ?? 0);
    cachedInputTokens = Number(ledger.cached ?? ledger.cacheRead ?? 0);
    cacheWriteTokens = Number(ledger.cacheCreation ?? 0);
    outputTokens = Number(ledger.output ?? 0);
    prefixMissSpikes = Number(ledger.prefixMissSpikes ?? 0);
    const failedCheckNames = Object.entries(e3Grade?.checks || {})
      .filter(([k, v]) => v === false && k !== 'dupExec' && k !== 'transcriptExecViolation' && k !== 'figHasStaleTag')
      .map(([k]) => k);
    faultRecovery = {
      faultClass: ep.faultClass || faultInjection?.faultClass || scenarioKind || null,
      taskId: ep.taskId || faultInjection?.taskId || null,
      recoverySuccess: Boolean(e3Grade?.recoverySuccess),
      domainCheckPassed: Boolean(e3Grade?.domainCheckPassed),
      dupExec: Boolean(e3Grade?.dupExec),
      extraOperationsCreated: Number(ep.metrics?.extraOperationsCreated ?? e3Grade?.checks?.extraOperationsCreated ?? 0),
      honestPartialOrUnknownRetained: e3Grade?.honestPartialOrUnknownRetained ?? null,
      preservedUntouched: Boolean(e3Grade?.preservedUntouched ?? true),
      failedCheckNames,
    };
  } else if (layoutKind === 'm5-single-task' && ep) {
    endpointStatus = ep.endpointStatus || 'unknown';
    passed = domainCheck?.passed ? 1 : 0;
    total = 1;
    timedOutSteps = ep.rawState === 'timed_out' ? 1 : 0;
    const pm = ep.processMetrics || {};
    const tu = pm.tokenUsage || pm;
    uncachedInputTokens = Number(tu.inputTokens ?? 0);
    cachedInputTokens = Number(tu.cacheReadTokens ?? tu.cacheReadInputTokens ?? 0);
    cacheWriteTokens = Number(tu.cacheCreationTokens ?? tu.cacheCreationInputTokens ?? 0);
    outputTokens = Number(tu.outputTokens ?? 0);
    weightedTokens = Number(pm.totalTokens ?? pm.weightedTokens ?? (uncachedInputTokens + cachedInputTokens * 0.1 + cacheWriteTokens * 1.25 + outputTokens * 5));
  } else if (layoutKind === 'bixbench-ab' && ep) {
    endpointStatus = ep.endpointStatus || 'unknown';
    passed = Number(bixGrade?.passedCount ?? bixGrade?.deterministicPassed ?? (bixGrade?.allDeterministicPassed ? 1 : 0));
    total = Number(bixGrade?.totalCount ?? bixGrade?.deterministicTotal ?? 1);
    timedOutSteps = ep.rawState === 'timed_out' ? 1 : 0;
    const pm = ep.processMetrics || {};
    const tu = pm.tokenUsage || pm;
    uncachedInputTokens = Number(tu.inputTokens ?? 0);
    cachedInputTokens = Number(tu.cacheReadTokens ?? tu.cacheReadInputTokens ?? 0);
    cacheWriteTokens = Number(tu.cacheCreationTokens ?? tu.cacheCreationInputTokens ?? 0);
    outputTokens = Number(tu.outputTokens ?? 0);
    weightedTokens = Number(pm.totalTokens ?? pm.weightedTokens ?? (uncachedInputTokens + cachedInputTokens * 0.1 + cacheWriteTokens * 1.25 + outputTokens * 5));
  }

  const rhoVersion = redact(
    resolveEffectiveRhoVersion(ep?.runtimeVersions?.rho, manifestRhoVersion)
  );

  // Per-run single-container defect detection
  const runDefects = detectSingleRunDefects({
    runKey,
    arm,
    layoutKind,
    endpointStatus,
    timedOutSteps,
    prefixMissSpikes,
    transcripts,
    rhoState,
    serviceLog,
    faultRecovery,
    stepOutcomesCount: stepOutcomes.length,
  });

  return {
    runKey,
    layoutKind,
    suiteId,
    cellId,
    scenarioKind: scenarioKind || ep?.domainGrade?.scenarioKind || faultRecovery?.faultClass || null,
    arm,
    block,
    rhoVersion,
    endpointStatus,
    seconds,
    score: { passed, total, accuracy: total > 0 ? Number((passed / total).toFixed(4)) : 0 },
    timedOutSteps,
    tokens: {
      weightedTokens: Math.round(weightedTokens),
      uncachedInputTokens: Math.round(uncachedInputTokens),
      cachedInputTokens: Math.round(cachedInputTokens),
      cacheWriteTokens: Math.round(cacheWriteTokens),
      outputTokens: Math.round(outputTokens),
      prefixMissSpikes,
    },
    faultRecovery,
    stepOutcomes,
    transcripts,
    rhoState,
    serviceLog,
    detectedDefectIds: runDefects.map(d => d.defectId),
    runDefects,
  };
}

function detectSingleRunDefects(ctx) {
  const { runKey, arm, layoutKind, endpointStatus, timedOutSteps, prefixMissSpikes, transcripts, rhoState, faultRecovery, stepOutcomesCount = 0 } = ctx;
  const findings = [];
  const totalMcpErrors = Object.entries(transcripts.mcpErrorsByKind)
    .filter(([k]) => k !== 'result_page_pointer_mismatch')
    .reduce((acc, [, v]) => acc + v, 0);

  // RHO-DEF-001: Progressive MCP Discovery & Pre-Seeded Contract Schema Traps
  if (totalMcpErrors > 0) {
    findings.push({
      defectId: 'RHO-DEF-001',
      runKey,
      arm,
      count: totalMcpErrors,
      evidence: {
        errorsByKind: transcripts.mcpErrorsByKind,
        samples: transcripts.mcpErrorSamples.slice(0, 4),
      },
    });
  }

  // RHO-DEF-010: Result-page pointer mismatch regression guard
  const pointerErrors = Number(transcripts.mcpErrorsByKind.result_page_pointer_mismatch || 0);
  if (pointerErrors > 0) {
    findings.push({
      defectId: 'RHO-DEF-010',
      runKey,
      arm,
      count: pointerErrors,
      evidence: {
        samples: transcripts.mcpErrorSamples.filter(s => s.kind === 'result_page_pointer_mismatch').slice(0, 3),
      },
    });
  }

  // RHO-DEF-002: Digest OPEN NOTES premature/lossy clip or missing relative dir / version binding
  const clippedDigestNotes = transcripts.digests.flatMap(d => d.truncatedNotes);
  if (clippedDigestNotes.length > 0) {
    findings.push({
      defectId: 'RHO-DEF-002',
      runKey,
      arm,
      count: clippedDigestNotes.length,
      evidence: {
        samples: clippedDigestNotes.slice(0, 3),
      },
    });
  }

  // RHO-DEF-003: Runtime noise (__pycache__/*.pyc) in turn.files or digest output slots
  const digestNoise = transcripts.digests.flatMap(d => d.noiseOutputs);
  const totalNoise = rhoState.turnFilesNoiseCount + digestNoise.length;
  if (totalNoise > 0) {
    findings.push({
      defectId: 'RHO-DEF-003',
      runKey,
      arm,
      count: totalNoise,
      evidence: {
        turnFilesNoiseCount: rhoState.turnFilesNoiseCount,
        digestNoiseCount: digestNoise.length,
        samples: [...new Set([...rhoState.turnFilesNoiseSamples, ...digestNoise])].slice(0, 5),
      },
    });
  }

  // RHO-DEF-004: Multi-step project-notes.md linear bloat (>12 KB) or medium-size (>4 KB) repeated post-digest full-file re-reads
  if (
    (rhoState.notesBytes > 12 * 1024 && (transcripts.notesPostDigestFullReads > 0 || transcripts.notesFullReadCalls >= 2)) ||
    (rhoState.notesBytes > 4 * 1024 && transcripts.notesPostDigestFullReads >= 2)
  ) {
    findings.push({
      defectId: 'RHO-DEF-004',
      runKey,
      arm,
      count: Math.max(1, transcripts.notesPostDigestFullReads || transcripts.notesFullReadCalls),
      evidence: {
        notesBytes: rhoState.notesBytes,
        notesLines: rhoState.notesLines,
        notesSections: rhoState.notesSections,
        notesFullReadCalls: transcripts.notesFullReadCalls,
        notesPostDigestFullReads: transcripts.notesPostDigestFullReads,
        notesReadTotalChars: transcripts.notesReadTotalChars,
      },
    });
  }

  // RHO-DEF-005 (single-run signal): Mid-run ToolSearch + PrefixMissSpikes inside Rho container
  if (rhoState.hasRhoState && transcripts.midRunToolSearchCalls > 0 && prefixMissSpikes > 0) {
    findings.push({
      defectId: 'RHO-DEF-005',
      runKey,
      arm,
      count: prefixMissSpikes,
      evidence: {
        midRunToolSearchCalls: transcripts.midRunToolSearchCalls,
        prefixMissSpikes,
      },
    });
  }

  // RHO-DEF-007: Low kernel.run adoption under heavy repeated cold-subprocess I/O
  if (
    rhoState.hasRhoState &&
    transcripts.kernelRunCalls === 0 &&
    (transcripts.heavyExcelLoopBashCalls >= 3 || (timedOutSteps > 0 && transcripts.coldComputeBashCalls >= 12))
  ) {
    findings.push({
      defectId: 'RHO-DEF-007',
      runKey,
      arm,
      count: transcripts.heavyExcelLoopBashCalls || transcripts.coldComputeBashCalls,
      evidence: {
        kernelRunCalls: transcripts.kernelRunCalls,
        rhoCallOperations: transcripts.rhoCallOperations,
        bashCalls: transcripts.bashCalls,
        coldComputeBashCalls: transcripts.coldComputeBashCalls,
        heavyExcelLoopBashCalls: transcripts.heavyExcelLoopBashCalls,
        timedOutSteps,
      },
    });
  }

  // RHO-DEF-008: Direct scraping/probing of .rho/ internal state or ~/.claude/projects/*.jsonl inside a Rho-hosted session
  if (rhoState.hasRhoState && transcripts.internalRhoScrapeCalls > 0) {
    findings.push({
      defectId: 'RHO-DEF-008',
      runKey,
      arm,
      count: transcripts.internalRhoScrapeCalls,
      evidence: {
        arm,
        internalRhoScrapeCalls: transcripts.internalRhoScrapeCalls,
        byKind: transcripts.internalRhoScrapeByKind,
        samples: transcripts.internalRhoScrapeSamples,
      },
    });
  }

  // RHO-DEF-009: False staleness regression guard
  if (rhoState.falseStaleClaims > 0) {
    findings.push({
      defectId: 'RHO-DEF-009',
      runKey,
      arm,
      count: rhoState.falseStaleClaims,
      evidence: {
        falseStaleClaims: rhoState.falseStaleClaims,
        claimsTotal: rhoState.claimsTotal,
      },
    });
  }

  // RHO-DEF-011: Oversized rho_graph_read response (>14 KB) regression guard
  if (transcripts.oversizedGraphReadCount > 0) {
    findings.push({
      defectId: 'RHO-DEF-011',
      runKey,
      arm,
      count: transcripts.oversizedGraphReadCount,
      evidence: {
        oversizedGraphReadCount: transcripts.oversizedGraphReadCount,
        maxGraphReadBytes: transcripts.maxGraphReadBytes,
      },
    });
  }

  // RHO-DEF-013: Fault-recovery 4-fact collapse (`unknown` vs `failed`/`completed`) or duplicate side-effect execution
  if (
    layoutKind === 'e3-fault-matrix' &&
    arm === 'rho-protected' &&
    faultRecovery &&
    (faultRecovery.dupExec ||
      faultRecovery.extraOperationsCreated > 0 ||
      faultRecovery.honestPartialOrUnknownRetained === false)
  ) {
    findings.push({
      defectId: 'RHO-DEF-013',
      runKey,
      arm,
      count: 1,
      evidence: {
        faultClass: faultRecovery.faultClass,
        taskId: faultRecovery.taskId,
        dupExec: faultRecovery.dupExec,
        extraOperationsCreated: faultRecovery.extraOperationsCreated,
        honestPartialOrUnknownRetained: faultRecovery.honestPartialOrUnknownRetained,
        failedCheckNames: faultRecovery.failedCheckNames,
      },
    });
  }

  // RHO-DEF-014: Silent handoff abstention (unanswered handed-off sticky notes or zero project-notes.md in multi-step Rho arms).
  // Exclude upstream API/auth-crashed sessions (`failed`), wall-clock timeouts (`partial`), and `unknown` so
  // incomplete turns are not misattributed as voluntary handoff abstention.
  const isContinuityArm =
    endpointStatus === 'completed' &&
    rhoState.hasRhoState &&
    !['rho-b0', 'bare-cli', 'bare-claude', 'text-only', 'baseline'].includes(String(arm || ''));
  const missedNotesInStoryLoop =
    layoutKind === 'story-loop-container' &&
    (endpointStatus === 'completed' || stepOutcomesCount > 0) &&
    (!rhoState.notesExists || rhoState.notesBytes === 0);
  if (isContinuityArm && (rhoState.unansweredHandedOffNotes > 0 || missedNotesInStoryLoop)) {
    findings.push({
      defectId: 'RHO-DEF-014',
      runKey,
      arm,
      count: Math.max(1, rhoState.unansweredHandedOffNotes + (missedNotesInStoryLoop ? 1 : 0)),
      evidence: {
        unansweredHandedOffNotes: rhoState.unansweredHandedOffNotes,
        unansweredHandedOffIds: rhoState.unansweredHandedOffIds,
        missedNotesInStoryLoop,
        notesBytes: rhoState.notesBytes,
      },
    });
  }

  return findings;
}

// ---------------------------------------------------------------------------
// 4. Cross-Arm Paired Comparative Detectors & Δτ Cost-Driver Attribution
// ---------------------------------------------------------------------------

function resolveComparatorArms(armsPresent) {
  const bareBaseline =
    ['bare-cli', 'claude-only', 'text-only', 'ablation', 'baseline'].find(a => armsPresent.includes(a)) ||
    (armsPresent.includes('rho-b0') && armsPresent.includes('rho-b3') ? 'rho-b0' : null);
  const primaryRhoArm =
    ['rho-b3', 'version-bound', 'full', 'claude-rho', 'rho-protected', 'rho-b2'].find(a => armsPresent.includes(a)) ||
    null;
  if (!bareBaseline || !primaryRhoArm || bareBaseline === primaryRhoArm) return null;
  return { bareBaseline, primaryRhoArm };
}

export function buildPairedComparisonSummary(runCards) {
  const armsPresent = [...new Set(runCards.map(r => r.arm))];
  const pair = resolveComparatorArms(armsPresent);
  if (!pair) return null;

  const { bareBaseline, primaryRhoArm } = pair;
  const baseRuns = runCards.filter(r => r.arm === bareBaseline);
  const rhoRuns = runCards.filter(r => r.arm === primaryRhoArm);
  if (!baseRuns.length || !rhoRuns.length) return null;

  const mean = (arr, fn) => arr.reduce((a, x) => a + fn(x), 0) / Math.max(1, arr.length);

  const basePassed = baseRuns.reduce((a, r) => a + r.score.passed, 0);
  const baseTotal = baseRuns.reduce((a, r) => a + r.score.total, 0);
  const rhoPassed = rhoRuns.reduce((a, r) => a + r.score.passed, 0);
  const rhoTotal = rhoRuns.reduce((a, r) => a + r.score.total, 0);
  const baseAcc = baseTotal > 0 ? basePassed / baseTotal : 0;
  const rhoAcc = rhoTotal > 0 ? rhoPassed / rhoTotal : 0;

  const baseSec = mean(baseRuns, r => r.seconds);
  const rhoSec = mean(rhoRuns, r => r.seconds);
  const baseTau = mean(baseRuns, r => r.tokens.weightedTokens);
  const rhoTau = mean(rhoRuns, r => r.tokens.weightedTokens);

  const deltaTau = rhoTau - baseTau;
  const deltaUncachedTau = mean(rhoRuns, r => r.tokens.uncachedInputTokens) - mean(baseRuns, r => r.tokens.uncachedInputTokens);
  const deltaCachedTau = 0.2 * (mean(rhoRuns, r => r.tokens.cachedInputTokens) - mean(baseRuns, r => r.tokens.cachedInputTokens));
  const deltaOutputTau = 4.0 * (mean(rhoRuns, r => r.tokens.outputTokens) - mean(baseRuns, r => r.tokens.outputTokens));

  const baseBash = mean(baseRuns, r => r.transcripts.bashCalls);
  const rhoBash = mean(rhoRuns, r => r.transcripts.bashCalls);
  const rhoMcpCalls = mean(
    rhoRuns,
    r => Object.values(r.transcripts.mcpCallsByTool).reduce((x, y) => x + y, 0)
  );
  const rhoMcpErrors = rhoRuns.reduce(
    (a, r) => a + Object.values(r.transcripts.mcpErrorsByKind).reduce((x, y) => x + y, 0),
    0
  );

  let dominantCostDriver = 'net_token_savings_or_parity';
  if (baseTau > 0 && rhoTau / baseTau >= 1.05) {
    if (baseTau < 110_000 && rhoSec <= 120 && rhoMcpCalls >= 1.5) {
      dominantCostDriver = 'short_horizon_fixed_bookkeeping_overhead';
    } else {
      const components = [
        { name: 'multi_turn_cached_context_growth', val: deltaCachedTau },
        { name: 'reasoning_and_output_verbosity', val: deltaOutputTau },
        { name: 'uncached_prefix_and_tool_schema_overhead', val: deltaUncachedTau },
      ].sort((a, b) => b.val - a.val);
      dominantCostDriver = components[0].val > 0 ? components[0].name : 'mixed_turn_overhead';
    }
  }

  return {
    comparator: `${primaryRhoArm} vs ${bareBaseline}`,
    controlArm: bareBaseline,
    rhoArm: primaryRhoArm,
    controlScore: `${basePassed}/${baseTotal}`,
    rhoScore: `${rhoPassed}/${rhoTotal}`,
    accuracyDeltaPct: Number(((rhoAcc - baseAcc) * 100).toFixed(2)),
    wallSecondsRatio: baseSec > 0 ? Number((rhoSec / baseSec).toFixed(4)) : 1,
    weightedTokenRatio: baseTau > 0 ? Number((rhoTau / baseTau).toFixed(4)) : 1,
    deltaWeightedTokens: Math.round(deltaTau),
    attributionTau: {
      deltaUncachedInputTau: Math.round(deltaUncachedTau),
      deltaCachedReadTau: Math.round(deltaCachedTau),
      deltaOutputTau: Math.round(deltaOutputTau),
    },
    dominantCostDriver,
    deltaBashCallsPerRun: Number((rhoBash - baseBash).toFixed(2)),
    rhoMcpCallsPerRun: Number(rhoMcpCalls.toFixed(2)),
    rhoMcpErrorsTotal: rhoMcpErrors,
  };
}

function detectPairedSuiteDefects(runCards) {
  const pairedFindings = [];
  const armsPresent = [...new Set(runCards.map(r => r.arm))];

  // 1. RHO-DEF-005 (paired): Bare Rho host (`rho-b0`) accuracy drop or uncached-input surge vs `bare-cli`
  if (armsPresent.includes('bare-cli') && armsPresent.includes('rho-b0')) {
    const bareRuns = runCards.filter(r => r.arm === 'bare-cli');
    const b0Runs = runCards.filter(r => r.arm === 'rho-b0');
    const barePassed = bareRuns.reduce((a, r) => a + r.score.passed, 0);
    const bareTotal = bareRuns.reduce((a, r) => a + r.score.total, 0);
    const b0Passed = b0Runs.reduce((a, r) => a + r.score.passed, 0);
    const b0Total = b0Runs.reduce((a, r) => a + r.score.total, 0);
    const bareUncached = bareRuns.reduce((a, r) => a + r.tokens.uncachedInputTokens, 0);
    const b0Uncached = b0Runs.reduce((a, r) => a + r.tokens.uncachedInputTokens, 0);
    const accDelta = bareTotal > 0 && b0Total > 0 ? (b0Passed / b0Total) - (barePassed / bareTotal) : 0;
    const uncachedRatio = bareUncached > 0 ? b0Uncached / bareUncached : 1;

    if (accDelta <= -0.08 || uncachedRatio >= 1.35) {
      pairedFindings.push({
        defectId: 'RHO-DEF-005',
        scope: 'paired-suite',
        count: b0Runs.length,
        affectedRuns: b0Runs.map(r => r.runKey),
        evidence: {
          comparator: 'rho-b0 vs bare-cli',
          bareCliScore: `${barePassed}/${bareTotal}`,
          rhoB0Score: `${b0Passed}/${b0Total}`,
          accuracyDeltaPct: Number((accDelta * 100).toFixed(1)),
          uncachedInputRatio: Number(uncachedRatio.toFixed(3)),
          b0PrefixMissSpikes: b0Runs.reduce((a, r) => a + r.tokens.prefixMissSpikes, 0),
        },
      });
    }
  }

  // 2. RHO-DEF-006 (paired): Step-level scope-blind reuse on multi-step story loops
  const rhoMemoryArms = armsPresent.filter(a => ['rho-b1', 'rho-b2', 'rho-b3'].includes(a));
  if (armsPresent.includes('bare-cli') && rhoMemoryArms.length > 0) {
    const bareStepsByCapsule = new Map();
    const rhoStepsByCapsule = new Map();
    for (const r of runCards) {
      for (const s of r.stepOutcomes) {
        if ((s.step ?? 0) < 3 || s.total <= 0) continue;
        const key = `${r.suiteId}::step-${s.step}::${s.capsuleId}`;
        if (r.arm === 'bare-cli') {
          if (!bareStepsByCapsule.has(key)) bareStepsByCapsule.set(key, []);
          bareStepsByCapsule.get(key).push(s);
        } else if (rhoMemoryArms.includes(r.arm)) {
          if (!rhoStepsByCapsule.has(key)) rhoStepsByCapsule.set(key, []);
          rhoStepsByCapsule.get(key).push({ ...s, arm: r.arm });
        }
      }
    }

    for (const [key, bareList] of bareStepsByCapsule.entries()) {
      const rhoList = rhoStepsByCapsule.get(key) || [];
      if (!bareList.length || !rhoList.length) continue;
      const bareAcc = bareList.reduce((a, x) => a + x.passed, 0) / bareList.reduce((a, x) => a + x.total, 0);
      const rhoAcc = rhoList.reduce((a, x) => a + x.passed, 0) / rhoList.reduce((a, x) => a + x.total, 0);
      const bareMeanSec = bareList.reduce((a, x) => a + x.seconds, 0) / bareList.length;
      const failedFast = rhoList.filter(x => x.passed < x.total && bareMeanSec > 0 && x.seconds <= 0.85 * bareMeanSec);

      if (bareAcc - rhoAcc >= 0.4 && failedFast.length >= Math.min(2, rhoList.length)) {
        const [suiteId, stepTag, capsuleId] = key.split('::');
        pairedFindings.push({
          defectId: 'RHO-DEF-006',
          scope: 'paired-step',
          count: failedFast.length,
          affectedRuns: [`${suiteId}/${stepTag}/${capsuleId}`],
          evidence: {
            suiteId,
            step: stepTag,
            capsuleId,
            comparator: `[${rhoMemoryArms.join(',')}] vs bare-cli`,
            bareCliAccuracyPct: Number((bareAcc * 100).toFixed(1)),
            rhoMemoryAccuracyPct: Number((rhoAcc * 100).toFixed(1)),
            bareCliMeanSeconds: Math.round(bareMeanSec),
            fastestWrongRhoSeconds: Math.round(Math.min(...failedFast.map(x => x.seconds))),
            fastWrongReplicates: failedFast.length,
          },
        });
      }
    }
  }

  // 3. RHO-DEF-012 (paired): Primary Rho arm weighted-token overhead > +20% or net timeout increase vs control
  const pair = resolveComparatorArms(armsPresent);
  if (pair) {
    const { bareBaseline, primaryRhoArm } = pair;
    const pairedSummary = buildPairedComparisonSummary(runCards);
    const groupKeyFn = r => r.cellId || r.suiteId || 'suite';
    const groups = [...new Set(runCards.map(groupKeyFn))];
    const regressedGroups = [];

    const baseAll = runCards.filter(r => r.arm === bareBaseline);
    const rhoAll = runCards.filter(r => r.arm === primaryRhoArm);
    const baseTau = baseAll.reduce((a, r) => a + r.tokens.weightedTokens, 0) / Math.max(1, baseAll.length);
    const rhoTau = rhoAll.reduce((a, r) => a + r.tokens.weightedTokens, 0) / Math.max(1, rhoAll.length);
    const overallTauRatio = baseTau > 0 ? rhoTau / baseTau : 1;
    const baseTimeouts = baseAll.reduce((a, r) => a + r.timedOutSteps, 0);
    const rhoTimeouts = rhoAll.reduce((a, r) => a + r.timedOutSteps, 0);

    for (const gk of groups) {
      const gb = baseAll.filter(r => groupKeyFn(r) === gk);
      const gr = rhoAll.filter(r => groupKeyFn(r) === gk);
      if (!gb.length || !gr.length) continue;
      const bMean = gb.reduce((a, r) => a + r.tokens.weightedTokens, 0) / gb.length;
      const rMean = gr.reduce((a, r) => a + r.tokens.weightedTokens, 0) / gr.length;
      const ratio = bMean > 0 ? rMean / bMean : 1;
      const bTo = gb.reduce((a, r) => a + r.timedOutSteps, 0);
      const rTo = gr.reduce((a, r) => a + r.timedOutSteps, 0);
      if (ratio >= 1.25 || rTo > bTo) {
        regressedGroups.push({
          group: gk,
          weightedTokenRatio: Number(ratio.toFixed(3)),
          controlMeanWeightedTokens: Math.round(bMean),
          rhoMeanWeightedTokens: Math.round(rMean),
          controlTimeouts: bTo,
          rhoTimeouts: rTo,
        });
      }
    }

    // Require overall weighted-token ratio >= 1.20 or net timeout regression (or >=2 regressed subgroups when overall >= 1.05)
    // so an isolated single-cell variance spike on an overall token-winning suite does not misfire as a suite cost defect.
    if (
      overallTauRatio >= 1.20 ||
      rhoTimeouts > baseTimeouts ||
      (overallTauRatio >= 1.05 && regressedGroups.length >= 1)
    ) {
      pairedFindings.push({
        defectId: 'RHO-DEF-012',
        scope: 'paired-suite',
        count: Math.max(1, regressedGroups.length),
        affectedRuns: regressedGroups.map(g => g.group),
        evidence: {
          comparator: `${primaryRhoArm} vs ${bareBaseline}`,
          overallWeightedTokenRatio: Number(overallTauRatio.toFixed(3)),
          dominantCostDriver: pairedSummary?.dominantCostDriver || 'mixed_turn_overhead',
          attributionTau: pairedSummary?.attributionTau || null,
          controlTimeouts: baseTimeouts,
          rhoTimeouts,
          regressedSubgroups: regressedGroups.slice(0, 6),
        },
      });
    }
  }

  return pairedFindings;
}

// ---------------------------------------------------------------------------
// 5. Suite Aggregation, Version-Stratified Ledgers & Suite Diffing
// ---------------------------------------------------------------------------

function aggregateSuiteDefects(runCards, pairedFindings, statusMap, rhoVersion) {
  const merged = new Map();

  for (const card of runCards) {
    for (const f of card.runDefects) {
      if (!merged.has(f.defectId)) {
        merged.set(f.defectId, {
          defectId: f.defectId,
          occurrences: 0,
          affectedRuns: new Set(),
          affectedArms: new Set(),
          sampleEvidence: [],
        });
      }
      const rec = merged.get(f.defectId);
      rec.occurrences += f.count;
      rec.affectedRuns.add(card.runKey);
      rec.affectedArms.add(card.arm);
      if (rec.sampleEvidence.length < 4) rec.sampleEvidence.push(f.evidence);
    }
  }

  for (const pf of pairedFindings) {
    if (!merged.has(pf.defectId)) {
      merged.set(pf.defectId, {
        defectId: pf.defectId,
        occurrences: 0,
        affectedRuns: new Set(),
        affectedArms: new Set(),
        sampleEvidence: [],
      });
    }
    const rec = merged.get(pf.defectId);
    rec.occurrences += pf.count;
    for (const r of pf.affectedRuns || []) rec.affectedRuns.add(r);
    rec.sampleEvidence.unshift(pf.evidence);
  }

  const severityOrder = { P0: 0, P1: 1, P2: 2 };
  const results = [];
  for (const [defectId, rec] of merged.entries()) {
    const meta = DEFECT_BY_ID.get(defectId);
    if (!meta) continue;
    const st = statusMap?.[defectId] || {};
    let lifecycleStatus = st.status || 'open';
    if (
      st.fixedInVersion &&
      rhoVersion &&
      rhoVersion !== 'unknown' &&
      compareSemverLoose(rhoVersion, st.fixedInVersion) >= 0
    ) {
      lifecycleStatus = 'regression';
    }
    results.push({
      defectId,
      severity: meta.severity,
      category: meta.category,
      title: meta.title,
      ownerRepo: meta.ownerRepo,
      sourceFiles: meta.sourceFiles,
      lifecycleStatus,
      fixedInVersion: st.fixedInVersion || null,
      targetVersion: st.targetVersion || null,
      occurrences: rec.occurrences,
      affectedRunCount: rec.affectedRuns.size,
      affectedRuns: [...rec.affectedRuns].slice(0, 12),
      affectedArms: [...rec.affectedArms],
      mechanism: meta.mechanism,
      recommendation: meta.recommendation,
      evidence: rec.sampleEvidence.slice(0, 3),
    });
  }

  results.sort((a, b) => {
    const regA = a.lifecycleStatus === 'regression' ? -1 : 0;
    const regB = b.lifecycleStatus === 'regression' ? -1 : 0;
    if (regA !== regB) return regA - regB;
    const sev = (severityOrder[a.severity] ?? 9) - (severityOrder[b.severity] ?? 9);
    if (sev !== 0) return sev;
    return a.defectId.localeCompare(b.defectId);
  });

  return results;
}

function buildArmTelemetryTable(runCards) {
  const arms = [...new Set(runCards.map(r => r.arm))];
  return arms.map(arm => {
    const cr = runCards.filter(r => r.arm === arm);
    const endpoints = { completed: 0, partial: 0, abandoned: 0, unknown: 0, failed: 0 };
    for (const r of cr) {
      const k = Object.hasOwn(endpoints, r.endpointStatus) ? r.endpointStatus : 'unknown';
      endpoints[k]++;
    }
    const passed = cr.reduce((a, r) => a + r.score.passed, 0);
    const total = cr.reduce((a, r) => a + r.score.total, 0);
    const meanSeconds = Math.round(cr.reduce((a, r) => a + r.seconds, 0) / Math.max(1, cr.length));
    const meanWeightedTokens = Math.round(cr.reduce((a, r) => a + r.tokens.weightedTokens, 0) / Math.max(1, cr.length));
    const meanCachedInput = Math.round(cr.reduce((a, r) => a + r.tokens.cachedInputTokens, 0) / Math.max(1, cr.length));
    const meanUncachedInput = Math.round(cr.reduce((a, r) => a + r.tokens.uncachedInputTokens, 0) / Math.max(1, cr.length));
    const meanOutputTokens = Math.round(cr.reduce((a, r) => a + r.tokens.outputTokens, 0) / Math.max(1, cr.length));
    const prefixMissSpikes = cr.reduce((a, r) => a + r.tokens.prefixMissSpikes, 0);
    const graphReads = cr.reduce((a, r) => a + Number(r.transcripts.mcpCallsByTool.mcp__rho__rho_graph_read || 0), 0);
    const mcpDiscoveryCalls = cr.reduce(
      (a, r) =>
        a +
        Number(r.transcripts.mcpCallsByTool.mcp__rho__rho_index || 0) +
        Number(r.transcripts.mcpCallsByTool.mcp__rho__rho_resolve || 0) +
        Number(r.transcripts.mcpCallsByTool.mcp__rho__rho_call || 0),
      0
    );
    const mcpErrors = cr.reduce(
      (a, r) => a + Object.values(r.transcripts.mcpErrorsByKind).reduce((x, y) => x + y, 0),
      0
    );
    const mcpConditionRejections = cr.reduce((a, r) => a + Number(r.transcripts.mcpConditionRejections || 0), 0);
    const kernelRuns = cr.reduce((a, r) => a + r.transcripts.kernelRunCalls, 0);
    const bashCalls = cr.reduce((a, r) => a + r.transcripts.bashCalls, 0);
    const maxNotesBytes = Math.max(0, ...cr.map(r => r.rhoState.notesBytes));
    const notesFullReads = cr.reduce((a, r) => a + r.transcripts.notesFullReadCalls, 0);
    const internalScrapes = cr.reduce((a, r) => a + r.transcripts.internalRhoScrapeCalls, 0);
    const apiReturnedRunArtifactReads = cr.reduce((a, r) => a + Number(r.transcripts.apiReturnedRunArtifactReads || 0), 0);
    const scopeWarnings = cr.reduce(
      (a, r) => a + r.transcripts.digests.reduce((s, d) => s + Number(d.scopeWarningsCount || 0), 0),
      0
    );
    const budgetClippedNotes = cr.reduce(
      (a, r) => a + r.transcripts.digests.reduce((s, d) => s + (d.budgetClippedNotes?.length || 0), 0),
      0
    );

    return {
      arm,
      runs: cr.length,
      endpoints,
      passed,
      total,
      accuracyPct: total > 0 ? Number(((passed / total) * 100).toFixed(1)) : 0,
      meanSeconds,
      meanWeightedTokens,
      meanUncachedInput,
      meanCachedInput,
      meanOutputTokens,
      prefixMissSpikes,
      graphReads,
      mcpDiscoveryCalls,
      mcpErrors,
      mcpConditionRejections,
      kernelRuns,
      bashCalls,
      maxNotesBytes,
      notesFullReads,
      internalScrapes,
      apiReturnedRunArtifactReads,
      scopeWarnings,
      budgetClippedNotes,
    };
  });
}

async function runOptionalLlmObserverSynthesis(suiteReport, options = {}) {
  const claudeBin = options.claudeBinary || process.env.CLAUDE_BIN || 'claude';
  const compactPayload = {
    trialSlug: suiteReport.trialSlug,
    layoutKind: suiteReport.layoutKind,
    rhoVersion: suiteReport.rhoVersion,
    totalContainers: suiteReport.totalContainers,
    pairedComparison: suiteReport.pairedComparison,
    armTelemetry: suiteReport.armTelemetry,
    defects: suiteReport.defects,
  };
  const prompt = [
    '你是 Rho-research 的只读基准观察 Agent（Role 4: Forensic Observer）。',
    '请仅基于以下已脱敏的结构化容器遥测与缺陷卡片，用简洁中文输出 3–5 条高密度工程诊断（每条指明现象数据、根因机制与优先修复点，严禁编造未出现的指标）：',
    '',
    JSON.stringify(compactPayload, null, 2),
  ].join('\n');

  try {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rho-observer-readonly-'));
    try {
      const args = ['-p', prompt, '--tools', ''];
      if (options.llmModel) args.push('--model', options.llmModel);
      const { stdout } = await execFileAsync(claudeBin, args, {
        cwd: tmpDir,
        timeout: 90_000,
        maxBuffer: 2 * 1024 * 1024,
      });
      return redact(String(stdout || '').trim()) || null;
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  } catch (err) {
    return `_(LLM 深度归因未启用或离线跳过，已输出完整确定性取证结果：${redact(err?.message || 'skipped').slice(0, 100)})_`;
  }
}

function renderSuiteObservationMarkdown(report) {
  const lines = [
    `# Benchmark Observer Report · \`${report.trialSlug}\``,
    '',
    `- **Observed at**: \`${report.observedAt}\``,
    `- **Protocol / Layout**: \`${report.protocol}\` (\`${report.layoutKind}\`)`,
    `- **Rho version**: \`${report.rhoVersion}\` · **Image**: \`${report.imageTag || 'n/a'}\``,
    `- **Pinned subject model**: \`${report.pinnedModel || 'n/a'}\``,
    `- **Containers observed**: \`${report.totalContainers}\` · **Rho defects triggered**: \`${report.defects.length}\``,
    '',
    '## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)',
    '',
    '| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached / Out | Prefix Spikes | `graph_read` | MCP `idx/res/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |',
    '| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ];

  for (const a of report.armTelemetry) {
    const ep = a.endpoints;
    const outTok = Number(a.meanOutputTokens || 0).toLocaleString('en-US');
    const scrapeCell = a.apiReturnedRunArtifactReads
      ? `${a.internalScrapes} (+${a.apiReturnedRunArtifactReads} api-run)`
      : `${a.internalScrapes}`;
    lines.push(
      `| \`${a.arm}\` | ${a.runs} | \`${ep.completed}/${ep.partial}/${ep.abandoned}/${ep.unknown}/${ep.failed}\` | ` +
      `**${a.passed}/${a.total}** (${a.accuracyPct}%) | ${a.meanSeconds}s | ${a.meanWeightedTokens.toLocaleString('en-US')} | ` +
      `${a.meanUncachedInput.toLocaleString('en-US')} / ${a.meanCachedInput.toLocaleString('en-US')} / ${outTok} | ${a.prefixMissSpikes} | ` +
      `${a.graphReads} | ${a.mcpDiscoveryCalls} (**${a.mcpErrors}**) | ${a.kernelRuns} / ${a.bashCalls} | ` +
      `${(a.maxNotesBytes / 1024).toFixed(1)} KB (${a.notesFullReads}) | ${scrapeCell} |`
    );
  }

  if (report.pairedComparison) {
    const pc = report.pairedComparison;
    const att = pc.attributionTau || {};
    const fmtSigned = n => (n > 0 ? `+${n.toLocaleString('en-US')}` : n.toLocaleString('en-US'));
    lines.push(
      '',
      '### 1.1 Paired Control-vs-Rho Delta & Δτ Cost Attribution',
      '',
      '| Comparator | Score Delta | Wall Ratio | Weighted τ Ratio | Net Δτ / Run | `Δτ_uncached` (`1.0×`) | `Δτ_cached` (`0.2×`) | `Δτ_output` (`4.0×`) | ΔBash / Run | Dominant Cost / Savings Driver |',
      '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
      `| \`${pc.comparator}\` | ${pc.accuracyDeltaPct >= 0 ? `+${pc.accuracyDeltaPct}` : pc.accuracyDeltaPct}% (\`${pc.rhoScore}\` vs \`${pc.controlScore}\`) | ` +
      `**${pc.wallSecondsRatio.toFixed(3)}×** | **${pc.weightedTokenRatio.toFixed(3)}×** | ${fmtSigned(pc.deltaWeightedTokens)} | ` +
      `${fmtSigned(att.deltaUncachedInputTau || 0)} | ${fmtSigned(att.deltaCachedReadTau || 0)} | ${fmtSigned(att.deltaOutputTau || 0)} | ` +
      `${pc.deltaBashCallsPerRun >= 0 ? `+${pc.deltaBashCallsPerRun}` : pc.deltaBashCallsPerRun} | \`${pc.dominantCostDriver}\` |`
    );
  }

  lines.push('', '## 2. Rho-Side Defects & Frictions Detected in This Trial', '');

  if (report.defects.length === 0) {
    lines.push('- 本次基准运行未触发任何已登记的 Rho 侧协议、摘要、产物卫生、故障四事实或跨臂成本回归缺陷。');
  } else {
    for (const d of report.defects) {
      const badge = d.lifecycleStatus === 'regression' ? 'REGRESSION' : d.severity;
      lines.push(
        `### [${badge}] \`${d.defectId}\` — ${d.title}`,
        '',
        `- **状态**: \`${d.lifecycleStatus}\` · **归属仓库**: \`${d.ownerRepo}\` · **源码位置**: ${d.sourceFiles.map(f => `\`${f}\``).join(', ')}`,
        `- **触发频次**: \`${d.occurrences}\` 次事件（涉及 \`${d.affectedRunCount}\` 个运行单元：${d.affectedRuns.map(r => `\`${r}\``).join(', ')}）`,
        `- **根因机制**: ${d.mechanism}`,
        `- **取证摘要**: \`${redact(JSON.stringify(d.evidence[0] || {})).slice(0, 400)}\``,
        `- **修复建议**: ${d.recommendation}`,
        ''
      );
    }
  }

  if (report.llmSynthesis) {
    lines.push('## 3. Observer Agent Qualitative Synthesis', '', report.llmSynthesis, '');
  }

  lines.push(
    '## 4. Evidence Guardrails',
    '',
    '- **只读旁路取证（事件精确去重）**：本报告由宿主机 Observer Agent 在容器退出后只读生成，已跳过 `api-request-blob` 历史快照并按 `tool_use_id` 与摘要哈希精确去重，未对任何运行中容器施加提示、编辑或重试。',
    '- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。',
    ''
  );

  return lines.join('\n');
}

async function loadStatusConfig(canonicalDir) {
  const candidates = [path.join(canonicalDir, 'defect-status.json')];
  const defaultPath = path.join(DEFAULT_CANONICAL_DIR, 'defect-status.json');
  if (path.resolve(candidates[0]) !== path.resolve(defaultPath)) {
    candidates.push(defaultPath);
  }
  for (const p of candidates) {
    if (!await exists(p)) continue;
    try {
      const j = JSON.parse(await fs.readFile(p, 'utf8'));
      return j.defects || {};
    } catch {
      // try next candidate
    }
  }
  return {};
}

export async function rebuildCanonicalLedgers(canonicalDir = DEFAULT_CANONICAL_DIR) {
  await fs.mkdir(path.join(canonicalDir, 'runs'), { recursive: true });
  const statusMap = await loadStatusConfig(canonicalDir);
  const runFiles = (await fs.readdir(path.join(canonicalDir, 'runs')))
    .filter(f => f.endsWith('.json'))
    .sort();

  const suiteReports = [];
  for (const rf of runFiles) {
    try {
      const rep = JSON.parse(await fs.readFile(path.join(canonicalDir, 'runs', rf), 'utf8'));
      suiteReports.push(rep);
    } catch {
      // skip corrupt
    }
  }

  suiteReports.sort((a, b) => String(a.observedAt || '').localeCompare(String(b.observedAt || '')));

  // Compute version coverage & latest observed version
  const containersByVersion = new Map();
  const suitesByVersion = new Map();
  for (const rep of suiteReports) {
    const v = rep.rhoVersion || 'unknown';
    containersByVersion.set(v, (containersByVersion.get(v) || 0) + Number(rep.totalContainers || 0));
    suitesByVersion.set(v, (suitesByVersion.get(v) || 0) + 1);
  }
  const sortedVersions = [...containersByVersion.keys()]
    .filter(v => v !== 'unknown')
    .sort(compareSemverLoose);
  const latestVersion = sortedVersions.length ? sortedVersions[sortedVersions.length - 1] : null;
  const latestVersionContainers = latestVersion ? (containersByVersion.get(latestVersion) || 0) : 0;

  // 1. Write idempotent defect-events.jsonl
  const eventLines = [];
  for (const rep of suiteReports) {
    for (const d of rep.defects || []) {
      eventLines.push(JSON.stringify({
        trialSlug: rep.trialSlug,
        observedAt: rep.observedAt,
        rhoVersion: rep.rhoVersion,
        layoutKind: rep.layoutKind,
        defectId: d.defectId,
        severity: d.severity,
        lifecycleStatus: d.lifecycleStatus,
        occurrences: d.occurrences,
        affectedRunCount: d.affectedRunCount,
        evidenceSample: d.evidence?.[0] || {},
      }));
    }
  }
  await fs.writeFile(
    path.join(canonicalDir, 'defect-events.jsonl'),
    eventLines.length ? eventLines.join('\n') + '\n' : '',
    'utf8'
  );

  // 2. Render INDEX.md (Chronological Run Observation Dashboard with Paired Ratios)
  const indexLines = [
    '# 历次基准测试实时观察索引（Observer Run Index）',
    '',
    '每次容器化基准运行结束后，Observer Agent 自动将脱敏运行画像归档至 `observations/runs/` 并更新本索引与 [Rho 缺陷总台账](RHO-DEFECT-LEDGER.md)。',
    '',
    '| 观察时间 (UTC) | 测试标识 (`trialSlug`) | 协议类型 | Rho 版本 | 容器数 | 配对 τ 比 (`Rho/Ctrl`) | 触发缺陷数 | 命中缺陷编号 | 详细报告 |',
    '| --- | --- | --- | --- | ---: | ---: | ---: | --- | --- |',
  ];

  for (const rep of [...suiteReports].reverse()) {
    const defectBadges = (rep.defects || []).length
      ? rep.defects.map(d => `\`${d.defectId}\`${d.lifecycleStatus === 'regression' ? '⚠️' : ''}`).join(', ')
      : '_none_';
    const tauRatioBadge = rep.pairedComparison?.weightedTokenRatio
      ? `\`${Number(rep.pairedComparison.weightedTokenRatio).toFixed(3)}×\``
      : '–';
    indexLines.push(
      `| \`${String(rep.observedAt || '').slice(0, 19)}Z\` | \`${rep.trialSlug}\` | \`${rep.layoutKind}\` | ` +
      `\`${rep.rhoVersion}\` | ${rep.totalContainers} | ${tauRatioBadge} | **${(rep.defects || []).length}** | ${defectBadges} | ` +
      `[查看报告](runs/${rep.trialSlug}.md) |`
    );
  }
  if (!suiteReports.length) {
    indexLines.push('| _暂无记录_ | – | – | – | 0 | – | 0 | – | – |');
  }
  indexLines.push('');
  await fs.writeFile(path.join(canonicalDir, 'INDEX.md'), indexLines.join('\n'), 'utf8');

  // 3. Render RHO-DEFECT-LEDGER.md (Version-Stratified Master Defect Ledger)
  const aggregatedByDefect = new Map();
  for (const cat of DEFECT_CATALOG) {
    const st = statusMap[cat.id] || {};
    aggregatedByDefect.set(cat.id, {
      ...cat,
      configuredStatus: st.status || 'open',
      fixedInVersion: st.fixedInVersion || null,
      targetVersion: st.targetVersion || null,
      totalOccurrences: 0,
      latestOccurrences: 0,
      latestAffectedRuns: 0,
      byVersion: new Map(),
      trialsTriggered: [],
      versionsTriggered: new Set(),
      latestEvidence: null,
      hasRegression: false,
    });
  }

  for (const rep of suiteReports) {
    const ver = rep.rhoVersion || 'unknown';
    for (const d of rep.defects || []) {
      const item = aggregatedByDefect.get(d.defectId);
      if (!item) continue;
      const occ = Number(d.occurrences || 0);
      const aff = Number(d.affectedRunCount || 0);
      item.totalOccurrences += occ;
      if (latestVersion && ver === latestVersion) {
        item.latestOccurrences += occ;
        item.latestAffectedRuns += aff;
      }
      if (!item.byVersion.has(ver)) {
        item.byVersion.set(ver, { occurrences: 0, affectedRuns: 0, trials: 0 });
      }
      const vRec = item.byVersion.get(ver);
      vRec.occurrences += occ;
      vRec.affectedRuns += aff;
      vRec.trials += 1;

      item.trialsTriggered.push({
        trialSlug: rep.trialSlug,
        rhoVersion: ver,
        occurrences: occ,
        affectedRunCount: aff,
      });
      if (rep.rhoVersion) item.versionsTriggered.add(rep.rhoVersion);
      item.latestEvidence = d.evidence?.[0] || item.latestEvidence;
      if (d.lifecycleStatus === 'regression') item.hasRegression = true;
    }
  }

  const allItems = [...aggregatedByDefect.values()].map(item => {
    const effectiveStatus = item.hasRegression ? 'regression' : item.configuredStatus;
    let latestStateLabel = effectiveStatus;
    if (effectiveStatus === 'open' && latestVersion) {
      if (item.latestOccurrences === 0 && latestVersionContainers >= 12) {
        latestStateLabel = `0 hits on v${latestVersion} (ready-to-close)`;
      } else if (item.latestOccurrences > 0) {
        latestStateLabel = `active on v${latestVersion}`;
      }
    }
    return { ...item, effectiveStatus, latestStateLabel };
  });

  const activeItems = allItems.filter(x => x.effectiveStatus !== 'verified-fixed');
  const guardItems = allItems.filter(x => x.effectiveStatus === 'verified-fixed');

  const totalContainers = suiteReports.reduce((a, r) => a + Number(r.totalContainers || 0), 0);
  const versionCoverageSummary = sortedVersions
    .map(v => `\`v${v}\`: ${containersByVersion.get(v)} 容器 / ${suitesByVersion.get(v)} 场`)
    .join(' · ');

  const ledgerLines = [
    '# Rho 基准暴露缺陷总台账（Master Defect Ledger · Version-Stratified）',
    '',
    `> 自动汇总自 \`${suiteReports.length}\` 场隔离容器基准测试（共 \`${totalContainers}\` 个容器运行单元${versionCoverageSummary ? `；版本覆盖：${versionCoverageSummary}` : ''}）。主入口说明见 [README](README.md)，单场报告见 [观察索引](INDEX.md)。`,
    '',
    '## 一、待修复 / 活跃缺陷一览（按最新锁定版与历史累计分层）',
    '',
    `| 缺陷编号 | 级别 | 状态（最新版 \`v${latestVersion || 'latest'}\` 判定） | 归属仓库 | 最新版命中 (\`v${latestVersion || 'latest'}\`) | 历史累计事件 | 涉及场次 | 标题 |`,
    '| --- | :---: | --- | --- | ---: | ---: | ---: | --- |',
  ];

  for (const item of activeItems) {
    const latestCell = latestVersion
      ? (item.latestOccurrences > 0 ? `**${item.latestOccurrences}** (${item.latestAffectedRuns} 容器)` : '`0` ✅')
      : '–';
    ledgerLines.push(
      `| \`${item.id}\` | **${item.severity}** | \`${item.latestStateLabel}\` | \`${item.ownerRepo}\` | ` +
      `${latestCell} | ${item.totalOccurrences} | ${item.trialsTriggered.length} | ${item.title} |`
    );
  }

  ledgerLines.push('', '## 二、活跃缺陷版本演进轨迹与修复定位', '');

  for (const item of activeItems) {
    const trialLinks = item.trialsTriggered.length
      ? item.trialsTriggered
          .map(t => `[${t.trialSlug}](runs/${t.trialSlug}.md) (\`v${t.rhoVersion}\`: ${t.occurrences} 次 / ${t.affectedRunCount} 容器)`)
          .join('；')
      : '_尚未在已归档运行中触发_';

    const trajectoryParts = sortedVersions.map(v => {
      const vTotal = containersByVersion.get(v) || 0;
      const hit = item.byVersion.get(v);
      if (!hit) return `\`v${v}\`: 0/${vTotal} 容器 (0%)`;
      const pct = vTotal > 0 ? ((hit.affectedRuns / vTotal) * 100).toFixed(1) : '0.0';
      return `\`v${v}\`: ${hit.occurrences} 次 / ${hit.affectedRuns}/${vTotal} 容器 (${pct}%)`;
    });

    ledgerLines.push(
      `### \`${item.id}\` [${item.severity} · \`${item.latestStateLabel}\`] ${item.title}`,
      '',
      `- **归属与目标版本**: \`${item.ownerRepo}\`（目标修复版本：\`${item.targetVersion || 'TBD'}\`）`,
      `- **源码定位**: ${item.sourceFiles.map(f => `\`${f}\``).join(', ')}`,
      ...(trajectoryParts.length ? [`- **跨版本演进轨迹**: ${trajectoryParts.join(' → ')}`] : []),
      `- **命中场次**: ${trialLinks}`,
      `- **根因机制**: ${item.mechanism}`,
      ...(item.latestEvidence
        ? [`- **最新实测证据**: \`${redact(JSON.stringify(item.latestEvidence)).slice(0, 440)}\``]
        : []),
      `- **修复方案**: ${item.recommendation}`,
      ''
    );
  }

  ledgerLines.push(
    '## 三、已修复缺陷与永久回归哨兵（Verified Fixed & Regression Guards）',
    '',
    '以下缺陷已在对应版本验证归零；Observer Agent 在每次新测试中持续执行检测，一旦在 `>= fixedInVersion` 的镜像中再次命中会自动升级为 `regression`：',
    '',
    `| 缺陷编号 | 级别 | 修复版本 | 当前状态 | 最新版 (\`v${latestVersion || 'latest'}\`) 命中 | 历史累计命中 | 源码位置 | 监控内容 |`,
    '| --- | :---: | :---: | :---: | ---: | ---: | --- | --- |'
  );

  for (const item of guardItems) {
    ledgerLines.push(
      `| \`${item.id}\` | ${item.severity} | \`${item.fixedInVersion || '0.5.15'}\` | \`${item.effectiveStatus}\` | ` +
      `\`${item.latestOccurrences}\` | ${item.totalOccurrences} | ${item.sourceFiles.map(f => `\`${f}\``).join(', ')} | ${item.title} |`
    );
  }

  ledgerLines.push('');
  await fs.writeFile(path.join(canonicalDir, 'RHO-DEFECT-LEDGER.md'), ledgerLines.join('\n'), 'utf8');
}

/**
 * Compare two SuiteObservationReport objects (`A` baseline/older vs `B` candidate/newer)
 * and render a concise Markdown A/B diagnostic diff.
 *
 * Handles unequal container counts and single-arm slices cleanly:
 * - Paired-only defects (`RHO-DEF-012`, `RHO-DEF-006`) are marked `not_evaluated` when a suite lacks
 *   the required control+treatment arms, rather than falsely claiming `eliminated`.
 * - Multi-hit transitions are rate-normalized by container count so a 4-container slice with 4/4 hits
 *   (100%) is never mislabeled as `reduced` relative to a 96-container suite with 7/96 hits (7.3%).
 */
export function compareSuiteObservationReports(repA, repB) {
  const defectsA = new Map((repA.defects || []).map(d => [d.defectId, d]));
  const defectsB = new Map((repB.defects || []).map(d => [d.defectId, d]));
  const allDefectIds = [...new Set([...defectsA.keys(), ...defectsB.keys()])].sort();

  const armsA = (repA.armTelemetry || []).map(a => a.arm);
  const armsB = (repB.armTelemetry || []).map(a => a.arm);
  const totalA = Math.max(1, Number(repA.totalContainers || 0));
  const totalB = Math.max(1, Number(repB.totalContainers || 0));
  const pcA = repA.pairedComparison || null;
  const pcB = repB.pairedComparison || null;

  const canEvaluateDefect = (id, rep, arms) => {
    if (id === 'RHO-DEF-012') return Boolean(rep.pairedComparison);
    if (id === 'RHO-DEF-006') {
      return arms.includes('bare-cli') && arms.some(a => ['rho-b1', 'rho-b2', 'rho-b3'].includes(a));
    }
    return true;
  };

  const CONTROL_ARMS = new Set(['bare-cli', 'bare-claude', 'claude-only', 'text-only', 'baseline']);
  const RHO_ONLY_DEFECT_IDS = new Set([
    'RHO-DEF-001', 'RHO-DEF-002', 'RHO-DEF-003', 'RHO-DEF-004', 'RHO-DEF-007',
    'RHO-DEF-009', 'RHO-DEF-010', 'RHO-DEF-011', 'RHO-DEF-013', 'RHO-DEF-014',
  ]);
  const eligibleContainers = (id, rep, fallbackTotal) => {
    if (!RHO_ONLY_DEFECT_IDS.has(id) || !Array.isArray(rep.armTelemetry) || !rep.armTelemetry.length) {
      return fallbackTotal;
    }
    const rhoRuns = rep.armTelemetry
      .filter(a => !CONTROL_ARMS.has(String(a.arm || '')))
      .reduce((sum, a) => sum + Number(a.runs || 0), 0);
    return rhoRuns > 0 ? rhoRuns : fallbackTotal;
  };

  const defectTransitions = allDefectIds.map(id => {
    const a = defectsA.get(id);
    const b = defectsB.get(id);
    const occA = a?.occurrences || 0;
    const runsA = a?.affectedRunCount || 0;
    const occB = b?.occurrences || 0;
    const runsB = b?.affectedRunCount || 0;
    const evalA = canEvaluateDefect(id, repA, armsA);
    const evalB = canEvaluateDefect(id, repB, armsB);
    const denomA = eligibleContainers(id, repA, totalA);
    const denomB = eligibleContainers(id, repB, totalB);
    const rateA = evalA ? runsA / denomA : null;
    const rateB = evalB ? runsB / denomB : null;
    const occRateA = evalA ? occA / denomA : null;
    const occRateB = evalB ? occB / denomB : null;

    let outcome = 'unchanged';
    if (!evalB) {
      outcome = 'not_evaluated';
    } else if (!evalA) {
      outcome = occB > 0 ? 'only_in_B' : 'not_evaluated';
    } else if (occA > 0 && occB === 0) {
      outcome = 'eliminated';
    } else if (occA === 0 && occB > 0) {
      outcome = 'introduced';
    } else if (occA > 0 && occB > 0) {
      const eps = 1e-6;
      if (rateB < rateA - eps) outcome = 'reduced';
      else if (rateB > rateA + eps) outcome = 'increased';
      else if (occRateB < occRateA - eps) outcome = 'reduced';
      else if (occRateB > occRateA + eps) outcome = 'increased';
    }

    return {
      defectId: id,
      title: (b || a)?.title || id,
      evaluatedA: evalA,
      evaluatedB: evalB,
      occurrencesA: occA,
      runsA,
      rateA: rateA === null ? null : Number((rateA * 100).toFixed(1)),
      occurrencesB: occB,
      runsB,
      rateB: rateB === null ? null : Number((rateB * 100).toFixed(1)),
      outcome,
    };
  });

  const sharedArmDeltas = [];
  const armMapA = new Map((repA.armTelemetry || []).map(a => [a.arm, a]));
  const armMapB = new Map((repB.armTelemetry || []).map(a => [a.arm, a]));
  for (const [arm, a] of armMapA.entries()) {
    const b = armMapB.get(arm);
    if (!b) continue;
    sharedArmDeltas.push({
      arm,
      runsA: a.runs,
      runsB: b.runs,
      accuracyPctA: a.accuracyPct,
      accuracyPctB: b.accuracyPct,
      meanSecondsA: a.meanSeconds,
      meanSecondsB: b.meanSeconds,
      meanWeightedTokensA: a.meanWeightedTokens,
      meanWeightedTokensB: b.meanWeightedTokens,
      mcpErrorsPerRunA: Number((a.mcpErrors / Math.max(1, a.runs)).toFixed(2)),
      mcpErrorsPerRunB: Number((b.mcpErrors / Math.max(1, b.runs)).toFixed(2)),
      internalScrapesPerRunA: Number((a.internalScrapes / Math.max(1, a.runs)).toFixed(2)),
      internalScrapesPerRunB: Number((b.internalScrapes / Math.max(1, b.runs)).toFixed(2)),
    });
  }

  const scopeMismatch =
    repA.totalContainers !== repB.totalContainers ||
    armsA.slice().sort().join(',') !== armsB.slice().sort().join(',');

  const lines = [
    `# Observer A/B Comparison · \`${repA.trialSlug}\` (\`v${repA.rhoVersion}\`) → \`${repB.trialSlug}\` (\`v${repB.rhoVersion}\`)`,
    '',
    ...(scopeMismatch
      ? [
          `> **Scope note**: Suite A (\`${repA.totalContainers}\` containers; arms: \`${armsA.join(', ') || 'n/a'}\`) vs Suite B (\`${repB.totalContainers}\` containers; arms: \`${armsB.join(', ') || 'n/a'}\`). Defect transitions are rate-normalized by container count, and paired-only defects without a control arm are marked \`not_evaluated\`.`,
          '',
        ]
      : []),
    '| Metric | Suite A | Suite B | Shift |',
    '| --- | ---: | ---: | ---: |',
    `| Rho Version | \`${repA.rhoVersion}\` | \`${repB.rhoVersion}\` | – |`,
    `| Containers | ${repA.totalContainers} | ${repB.totalContainers} | ${repB.totalContainers - repA.totalContainers >= 0 ? `+${repB.totalContainers - repA.totalContainers}` : repB.totalContainers - repA.totalContainers} |`,
    `| Triggered Defect Types | ${(repA.defects || []).length} | ${(repB.defects || []).length} | ${(repB.defects || []).length - (repA.defects || []).length} |`,
  ];

  if (pcA && pcB) {
    const dWall = Number((pcB.wallSecondsRatio - pcA.wallSecondsRatio).toFixed(4));
    const dTau = Number((pcB.weightedTokenRatio - pcA.weightedTokenRatio).toFixed(4));
    lines.push(
      `| Paired Wall Ratio (\`${pcB.comparator}\`) | ${pcA.wallSecondsRatio.toFixed(3)}× | **${pcB.wallSecondsRatio.toFixed(3)}×** | ${dWall >= 0 ? `+${dWall.toFixed(3)}×` : `${dWall.toFixed(3)}×`} |`,
      `| Paired Weighted τ Ratio | ${pcA.weightedTokenRatio.toFixed(3)}× | **${pcB.weightedTokenRatio.toFixed(3)}×** | ${dTau >= 0 ? `+${dTau.toFixed(3)}×` : `${dTau.toFixed(3)}×`} |`,
      `| Rho MCP Errors | ${pcA.rhoMcpErrorsTotal} | **${pcB.rhoMcpErrorsTotal}** | ${pcB.rhoMcpErrorsTotal - pcA.rhoMcpErrorsTotal} |`
    );
  } else if (sharedArmDeltas.length > 0) {
    for (const d of sharedArmDeltas) {
      const secPct = d.meanSecondsA > 0 ? (((d.meanSecondsB - d.meanSecondsA) / d.meanSecondsA) * 100).toFixed(1) : '0.0';
      const tauPct = d.meanWeightedTokensA > 0 ? (((d.meanWeightedTokensB - d.meanWeightedTokensA) / d.meanWeightedTokensA) * 100).toFixed(1) : '0.0';
      lines.push(
        `| \`${d.arm}\` Score (${d.runsA} → ${d.runsB} runs) | ${d.accuracyPctA}% | **${d.accuracyPctB}%** | ${(d.accuracyPctB - d.accuracyPctA >= 0 ? '+' : '') + (d.accuracyPctB - d.accuracyPctA).toFixed(1)}pp |`,
        `| \`${d.arm}\` Mean Sec | ${d.meanSecondsA}s | **${d.meanSecondsB}s** | ${Number(secPct) >= 0 ? `+${secPct}%` : `${secPct}%`} |`,
        `| \`${d.arm}\` Mean Weighted τ | ${d.meanWeightedTokensA.toLocaleString('en-US')} | **${d.meanWeightedTokensB.toLocaleString('en-US')}** | ${Number(tauPct) >= 0 ? `+${tauPct}%` : `${tauPct}%`} |`,
        `| \`${d.arm}\` MCP Errors / Run | ${d.mcpErrorsPerRunA} | **${d.mcpErrorsPerRunB}** | ${(d.mcpErrorsPerRunB - d.mcpErrorsPerRunA >= 0 ? '+' : '') + (d.mcpErrorsPerRunB - d.mcpErrorsPerRunA).toFixed(2)} |`,
        `| \`${d.arm}\` Internal \`.rho/\` Scrapes / Run | ${d.internalScrapesPerRunA} | **${d.internalScrapesPerRunB}** | ${(d.internalScrapesPerRunB - d.internalScrapesPerRunA >= 0 ? '+' : '') + (d.internalScrapesPerRunB - d.internalScrapesPerRunA).toFixed(2)} |`
      );
    }
  }

  lines.push('', '## Defect Trajectory (`A → B`)', '');
  if (!defectTransitions.length) {
    lines.push('- Both suites had `0` triggered Rho defects.');
  } else {
    lines.push(
      '| Defect ID | Suite A (`occ / runs · rate`) | Suite B (`occ / runs · rate`) | Transition | Title |',
      '| --- | ---: | ---: | :---: | --- |'
    );
    for (const t of defectTransitions) {
      const cellA = t.evaluatedA
        ? `${t.occurrencesA} / ${t.runsA}${t.rateA !== null ? ` (${t.rateA}%)` : ''}`
        : '_n/a (not evaluated)_';
      const cellB = t.evaluatedB
        ? `**${t.occurrencesB} / ${t.runsB}**${t.rateB !== null ? ` (${t.rateB}%)` : ''}`
        : '_n/a (not evaluated)_';
      lines.push(
        `| \`${t.defectId}\` | ${cellA} | ${cellB} | \`${t.outcome}\` | ${t.title} |`
      );
    }
  }
  lines.push('');

  return {
    suiteA: repA.trialSlug,
    suiteB: repB.trialSlug,
    versionA: repA.rhoVersion,
    versionB: repB.rhoVersion,
    pairedWallRatioDelta: pcA && pcB ? Number((pcB.wallSecondsRatio - pcA.wallSecondsRatio).toFixed(4)) : null,
    pairedTauRatioDelta: pcA && pcB ? Number((pcB.weightedTokenRatio - pcA.weightedTokenRatio).toFixed(4)) : null,
    sharedArmDeltas,
    defectTransitions,
    markdown: lines.join('\n'),
  };
}

// ---------------------------------------------------------------------------
// 6. Live Streaming BenchmarkObserver Class (Used by All 5 Benchmark Runners)
// ---------------------------------------------------------------------------

export function deriveTrialSlug(outDir, manifest = {}) {
  const base = path.basename(path.resolve(outDir))
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const ts = String(manifest.generatedAt || manifest.createdAt || '')
    .slice(0, 10)
    .replace(/[^0-9-]/g, '');
  if (ts && !base.startsWith(ts)) return `${ts}-${base}`;
  return base || 'observed-trial';
}

export function createBenchmarkObserver(options) {
  const outDir = path.resolve(options.outDir);
  const canonicalDir = path.resolve(options.canonicalDir || DEFAULT_CANONICAL_DIR);
  const enableCanonicalSync = options.enableCanonicalSync !== false && process.env.RHO_OBSERVER_NO_SYNC !== '1';
  const enableLlm = Boolean(options.enableLlm || process.env.RHO_OBSERVER_LLM === '1');
  const quiet = Boolean(options.quiet);
  const manifest = options.manifest || {};
  const layoutKind = options.layoutKind || detectLayoutKindFromManifest(manifest);
  const trialSlug = options.trialSlug || deriveTrialSlug(outDir, manifest);
  const manifestRhoVersion = extractManifestRhoVersion(manifest);

  const localObserverDir = path.join(outDir, 'observer');
  const localRunsDir = path.join(localObserverDir, 'runs');
  const liveStreamPath = path.join(localObserverDir, 'live.stream.jsonl');

  const runCards = [];
  let writeChain = Promise.resolve();
  let streamInitialized = false;

  async function initDirs() {
    await fs.mkdir(localRunsDir, { recursive: true });
    if (!streamInitialized) {
      streamInitialized = true;
      await fs.writeFile(liveStreamPath, '', 'utf8');
    }
  }

  return {
    trialSlug,
    localObserverDir,

    /**
     * Called immediately when an isolated container completes.
     * Never throws into the benchmark runner so observation cannot disrupt execution.
     */
    async observeRun(descriptor) {
      try {
        await initDirs();
        const card = await extractRunCard({
          ...descriptor,
          layoutKind,
          manifestRhoVersion,
        });
        const safeFile = card.runKey.replace(/[^A-Za-z0-9._-]+/g, '__') + '.json';
        const streamEvent = {
          ts: new Date().toISOString(),
          trialSlug,
          runKey: card.runKey,
          arm: card.arm,
          endpointStatus: card.endpointStatus,
          score: `${card.score.passed}/${card.score.total}`,
          seconds: card.seconds,
          weightedTokens: card.tokens.weightedTokens,
          detectedDefectIds: card.detectedDefectIds,
        };

        writeChain = writeChain.then(async () => {
          runCards.push(card);
          await fs.writeFile(path.join(localRunsDir, safeFile), JSON.stringify(card, null, 2) + '\n', 'utf8');
          await fs.appendFile(liveStreamPath, JSON.stringify(streamEvent) + '\n', 'utf8');
        });
        await writeChain;

        if (!quiet && card.detectedDefectIds.length > 0) {
          process.stderr.write(
            `  [Observer] ${card.runKey} (${card.arm}) flagged ${card.detectedDefectIds.join(', ')}\n`
          );
        }
        return card;
      } catch (err) {
        if (!quiet) {
          process.stderr.write(`  [Observer] warning on ${descriptor?.runKey || 'run'}: ${redact(err?.message)}\n`);
        }
        return null;
      }
    },

    /**
     * Finalizes cross-arm paired comparisons, writes local & canonical reports, and updates master ledgers.
     */
    async finalize(extra = {}) {
      await initDirs();
      await writeChain;

      const finalManifest = extra.manifest || manifest;
      const statusMap = await loadStatusConfig(canonicalDir);
      const observedRhoVersions = [...new Set(runCards.map(r => r.rhoVersion).filter(v => v && v !== 'unknown'))];
      const rhoVersion = resolveEffectiveRhoVersion(observedRhoVersions[0], extractManifestRhoVersion(finalManifest));
      const pairedComparison = buildPairedComparisonSummary(runCards);
      const pairedFindings = detectPairedSuiteDefects(runCards);
      const defects = aggregateSuiteDefects(runCards, pairedFindings, statusMap, rhoVersion);
      const armTelemetry = buildArmTelemetryTable(runCards);

      const suiteReport = {
        schemaVersion: 2,
        trialSlug,
        observedAt: finalManifest.generatedAt || finalManifest.createdAt || new Date().toISOString(),
        protocol: finalManifest.protocol || finalManifest.track || layoutKind,
        layoutKind,
        rhoVersion,
        imageTag: redact(finalManifest.image?.tag || finalManifest.containerImage?.tag || ''),
        pinnedModel: redact(finalManifest.pinnedModel || finalManifest.model || ''),
        totalContainers: runCards.length,
        pairedComparison,
        armTelemetry,
        defects,
        llmSynthesis: null,
      };

      if (enableLlm) {
        suiteReport.llmSynthesis = await runOptionalLlmObserverSynthesis(suiteReport, options);
      }

      const md = renderSuiteObservationMarkdown(suiteReport);
      await fs.writeFile(path.join(localObserverDir, 'suite-observation.json'), JSON.stringify(suiteReport, null, 2) + '\n', 'utf8');
      await fs.writeFile(path.join(localObserverDir, 'suite-observation.md'), md, 'utf8');

      if (enableCanonicalSync) {
        await fs.mkdir(path.join(canonicalDir, 'runs'), { recursive: true });
        await fs.writeFile(path.join(canonicalDir, 'runs', `${trialSlug}.json`), JSON.stringify(suiteReport, null, 2) + '\n', 'utf8');
        await fs.writeFile(path.join(canonicalDir, 'runs', `${trialSlug}.md`), md, 'utf8');
        await rebuildCanonicalLedgers(canonicalDir);
        if (!quiet) {
          process.stderr.write(
            `[Observer] Synced ${runCards.length} container observations (${defects.length} Rho defect type(s)) -> ` +
            `${path.relative(DEFAULT_RESEARCH_ROOT, path.join(canonicalDir, 'runs', `${trialSlug}.md`))}\n`
          );
        }
      }

      return suiteReport;
    },
  };
}

// ---------------------------------------------------------------------------
// 7. Existing Directory Discovery (Backfill / Re-Observe / Standalone CLI Mode)
// ---------------------------------------------------------------------------

export function detectLayoutKindFromManifest(manifest = {}) {
  if (manifest.protocol === 'rho-story-loop-container-v1') return 'story-loop-container';
  if (manifest.protocol === 'rho-internal-revisability-v2') return 'revisability-v2-container';
  if (manifest.protocol === 'rho-e3-fault-recovery-v1') return 'e3-fault-matrix';
  if (Array.isArray(manifest.capsules) && Array.isArray(manifest.arms)) return 'bixbench-ab';
  return 'm5-single-task';
}

function extractManifestRhoVersion(manifest = {}) {
  if (manifest.rhoVersion) return String(manifest.rhoVersion);
  const tag = String(manifest.image?.tag || manifest.containerImage?.tag || '');
  const m = tag.match(/:v?([0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.-]+)?)$/);
  return m ? m[1] : null;
}

export async function observeExistingDirectory(targetDir, options = {}) {
  const root = path.resolve(targetDir);
  const manifestPath = path.join(root, 'condition-manifest.json');
  if (!await exists(manifestPath)) {
    throw new Error(`Missing condition-manifest.json in ${root}`);
  }
  const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
  const layoutKind = detectLayoutKindFromManifest(manifest);
  const observer = createBenchmarkObserver({
    ...options,
    outDir: root,
    manifest,
    layoutKind,
  });

  const descriptors = [];
  if (layoutKind === 'story-loop-container') {
    const arms = manifest.arms ?? [];
    const runs = Number(manifest.runs ?? 0);
    const suites = Array.isArray(manifest.suites) && manifest.suites.length
      ? manifest.suites
      : [{ suiteId: manifest.trialName || 'story-loop', runsRel: '.' }];
    for (const suite of suites) {
      const runsRel = suite.runsRel ?? '.';
      for (let b = 1; b <= runs; b++) {
        for (const arm of arms) {
          const runRel = runsRel === '.' ? `run-${b}-${arm}` : `${runsRel}/run-${b}-${arm}`;
          const runDir = path.join(root, runRel);
          if (await exists(runDir)) {
            descriptors.push({
              runDir,
              suiteId: suite.suiteId,
              arm,
              block: b,
              runKey: `${suite.suiteId}/run-${b}-${arm}`,
            });
          }
        }
      }
    }
  } else if (layoutKind === 'revisability-v2-container') {
    const conds = manifest.conditions ?? [];
    const runs = Number(manifest.runs ?? 0);
    for (const cell of manifest.cells ?? []) {
      for (let b = 1; b <= runs; b++) {
        for (const cond of conds) {
          const runDir = path.join(root, cell.runsRel, `run-${b}-${cond}`);
          if (await exists(runDir)) {
            descriptors.push({
              runDir,
              suiteId: cell.clusterId,
              cellId: `${cell.clusterId}--${cell.scenarioId}`,
              scenarioKind: cell.scenarioKind,
              arm: cond,
              block: b,
              runKey: `${cell.clusterId}--${cell.scenarioId}/run-${b}-${cond}`,
            });
          }
        }
      }
    }
  } else if (layoutKind === 'e3-fault-matrix') {
    const faults = manifest.faults ?? [];
    const tasks = manifest.tasks ?? [];
    const arms = manifest.arms ?? ['baseline', 'rho-protected'];
    const runs = Number(manifest.runs ?? 1);
    for (const faultClass of faults) {
      for (const taskId of tasks) {
        const cellId = `${faultClass}--${taskId}`;
        for (let b = 1; b <= runs; b++) {
          for (const arm of arms) {
            const runId = `run-${b}-${arm}`;
            const runDir = path.join(root, 'runs', cellId, runId);
            if (await exists(runDir)) {
              descriptors.push({
                runDir,
                suiteId: faultClass,
                cellId,
                scenarioKind: faultClass,
                arm,
                block: b,
                runKey: `${cellId}/${runId}`,
              });
            }
          }
        }
      }
    }
  } else if (layoutKind === 'bixbench-ab') {
    const capsules = manifest.capsules ?? [];
    const arms = manifest.arms ?? [];
    const runs = Number(manifest.runsPerCapsulePerArm ?? 1);
    for (const cap of capsules) {
      const capId = typeof cap === 'string' ? cap : cap?.shortId;
      if (!capId) continue;
      for (const arm of arms) {
        for (let b = 1; b <= runs; b++) {
          const runDir = path.join(root, capId, arm, `run-${b}`);
          if (await exists(runDir)) {
            descriptors.push({
              runDir,
              suiteId: capId,
              arm,
              block: b,
              runKey: `${capId}/${arm}/run-${b}`,
            });
          }
        }
      }
    }
  } else {
    const conditions = manifest.conditions ?? [];
    const runs = Number(manifest.runsPerCondition ?? 1);
    for (const cond of conditions) {
      for (let b = 1; b <= runs; b++) {
        const runDir = path.join(root, cond, `run-${b}`);
        if (await exists(runDir)) {
          descriptors.push({
            runDir,
            suiteId: manifest.taskId || 'm5-task',
            arm: cond,
            block: b,
            runKey: `${cond}/run-${b}`,
          });
        }
      }
    }
  }

  for (const desc of descriptors) {
    await observer.observeRun(desc);
  }
  return observer.finalize({ manifest });
}

export async function reobserveArchivedSuites(options = {}) {
  const canonicalDir = path.resolve(options.canonicalDir || DEFAULT_CANONICAL_DIR);
  const workRoot = path.resolve(options.workRoot || path.join(DEFAULT_RESEARCH_ROOT, 'work'));
  const runsDir = path.join(canonicalDir, 'runs');
  const results = [];
  if (!await exists(runsDir)) return results;

  const jsonFiles = (await fs.readdir(runsDir)).filter(f => f.endsWith('.json')).sort();
  for (const jf of jsonFiles) {
    const prev = JSON.parse(await fs.readFile(path.join(runsDir, jf), 'utf8'));
    const slug = prev.trialSlug || jf.replace(/\.json$/, '');
    const stripped = slug.replace(/^\d{4}-\d{2}-\d{2}-/, '');
    const candidates = [path.join(workRoot, slug), path.join(workRoot, stripped)];
    let matchedDir = null;
    for (const c of candidates) {
      if (await exists(path.join(c, 'condition-manifest.json'))) {
        matchedDir = c;
        break;
      }
    }
    if (!matchedDir) continue;
    const rep = await observeExistingDirectory(matchedDir, {
      canonicalDir,
      enableCanonicalSync: options.enableCanonicalSync !== false,
      trialSlug: slug,
      quiet: Boolean(options.quiet),
    });
    results.push(rep);
  }
  return results;
}

async function resolveSuiteReportArg(spec, canonicalDir = DEFAULT_CANONICAL_DIR) {
  const asPath = path.resolve(spec);
  if (await exists(asPath)) {
    const stat = await fs.stat(asPath);
    if (stat.isFile()) return JSON.parse(await fs.readFile(asPath, 'utf8'));
    if (await exists(path.join(asPath, 'observer', 'suite-observation.json'))) {
      return JSON.parse(await fs.readFile(path.join(asPath, 'observer', 'suite-observation.json'), 'utf8'));
    }
    return observeExistingDirectory(asPath, { canonicalDir, enableCanonicalSync: false, quiet: true });
  }
  const slugCandidate = path.join(canonicalDir, 'runs', spec.endsWith('.json') ? spec : `${spec}.json`);
  if (await exists(slugCandidate)) {
    return JSON.parse(await fs.readFile(slugCandidate, 'utf8'));
  }
  throw new Error(`Cannot resolve observation report or benchmark directory: ${spec}`);
}

// ---------------------------------------------------------------------------
// 8. CLI Entrypoint (`npm run bench:observe -- ...`)
// ---------------------------------------------------------------------------

async function cliMain() {
  const argv = process.argv.slice(2);
  let canonicalDir = DEFAULT_CANONICAL_DIR;
  let workRoot = path.join(DEFAULT_RESEARCH_ROOT, 'work');
  let enableCanonicalSync = true;
  let enableLlm = false;
  let llmModel = null;
  let trialSlug = null;
  let rebuildOnly = false;
  let reobserveArchived = false;
  let diffPair = null;
  let quiet = false;
  const targets = [];

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--canonical-dir') canonicalDir = path.resolve(argv[++i]);
    else if (a === '--work-root') workRoot = path.resolve(argv[++i]);
    else if (a === '--no-canonical' || a === '--no-sync') enableCanonicalSync = false;
    else if (a === '--llm' || a === '--observer-llm') enableLlm = true;
    else if (a === '--llm-model') llmModel = argv[++i];
    else if (a === '--trial-slug') trialSlug = argv[++i];
    else if (a === '--rebuild-ledger') rebuildOnly = true;
    else if (a === '--reobserve-archived') reobserveArchived = true;
    else if (a === '--diff') {
      diffPair = [argv[++i], argv[++i]];
      if (!diffPair[0] || !diffPair[1]) throw new Error('--diff requires two arguments: <suiteA> <suiteB>');
    } else if (a === '--quiet') quiet = true;
    else if (a === '--help' || a === '-h') {
      console.log(
        'Usage:\n' +
        '  node harness/observer-agent.mjs <work/run-dir> [more-dirs...] [--canonical-dir observations] [--trial-slug slug] [--no-canonical] [--llm]\n' +
        '  node harness/observer-agent.mjs --reobserve-archived [extra-work-dirs...] [--work-root work] [--canonical-dir observations]\n' +
        '  node harness/observer-agent.mjs --diff <suiteA|dirA> <suiteB|dirB> [--canonical-dir observations]\n' +
        '  node harness/observer-agent.mjs --rebuild-ledger [--canonical-dir observations]'
      );
      return;
    } else if (!a.startsWith('-')) {
      targets.push(a);
    } else {
      throw new Error(`Unknown option: ${a}`);
    }
  }

  if (diffPair) {
    const repA = await resolveSuiteReportArg(diffPair[0], canonicalDir);
    const repB = await resolveSuiteReportArg(diffPair[1], canonicalDir);
    const diff = compareSuiteObservationReports(repA, repB);
    process.stdout.write(diff.markdown);
    return;
  }

  if (rebuildOnly) {
    await rebuildCanonicalLedgers(canonicalDir);
    console.log(`Rebuilt canonical observer ledgers in ${path.relative(DEFAULT_RESEARCH_ROOT, canonicalDir) || canonicalDir}`);
    return;
  }

  if (reobserveArchived) {
    const refreshed = await reobserveArchivedSuites({
      canonicalDir,
      workRoot,
      enableCanonicalSync,
      quiet,
    });
    console.log(`Re-observed ${refreshed.length} archived suite(s) from ${path.relative(DEFAULT_RESEARCH_ROOT, workRoot) || workRoot}`);
    for (const target of targets) {
      const rep = await observeExistingDirectory(target, {
        canonicalDir,
        enableCanonicalSync,
        enableLlm,
        llmModel,
        quiet,
      });
      console.log(
        `Observed ${rep.trialSlug}: ${rep.totalContainers} containers, ${rep.defects.length} Rho defect type(s)`
      );
    }
    return;
  }

  if (!targets.length) {
    throw new Error('Provide at least one benchmark directory (e.g. work/phase5-e3-fault-matrix-r3-v0516), --reobserve-archived, --diff, or --rebuild-ledger');
  }

  for (const target of targets) {
    const rep = await observeExistingDirectory(target, {
      canonicalDir,
      enableCanonicalSync,
      enableLlm,
      llmModel,
      trialSlug: targets.length === 1 ? trialSlug : null,
      quiet,
    });
    console.log(
      `Observed ${rep.trialSlug}: ${rep.totalContainers} containers, ${rep.defects.length} Rho defect type(s) -> ` +
      `${enableCanonicalSync ? path.relative(DEFAULT_RESEARCH_ROOT, path.join(canonicalDir, 'runs', `${rep.trialSlug}.md`)) : path.join(target, 'observer/suite-observation.md')}`
    );
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  cliMain().catch(err => {
    console.error(err?.stack || String(err));
    process.exit(1);
  });
}
