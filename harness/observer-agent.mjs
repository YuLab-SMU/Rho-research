#!/usr/bin/env node
/**
 * Rho Benchmark Observer Agent (Role 4: Read-Only Forensic Observer)
 *
 * Operates strictly out-of-band after each isolated container completes:
 * 1. Never enters, coaches, mutates, or retries a running subject container (Guardrail 5).
 * 2. Streams per-container forensic cards to `work/<run-dir>/observer/` immediately as each
 *    container exits so defects surface in minutes rather than after multi-hour suites finish.
 * 3. Performs cross-arm paired anomaly detection on suite completion and syncs sanitized,
 *    canary-free defect events & reports into the fixed canonical `observations/` directory
 *    (Guardrail 7: zero credentials, zero private gateway URLs, zero host home paths, zero canary text).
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
// 1. Canonical Rho Defect Catalog (Stable Fingerprints RHO-DEF-001 .. 012)
// ---------------------------------------------------------------------------

export const DEFECT_CATALOG = [
  {
    id: 'RHO-DEF-001',
    severity: 'P0',
    category: 'mcp-ergonomics',
    title: '渐进式 MCP 四步发现摩擦与参数/单复数 Schema 陷阱（便签与扩展操作）',
    ownerRepo: 'Rho-plugins',
    sourceFiles: [
      'Rho-plugins/plugins/agent/src/mcp-entry.ts',
      'Rho-plugins/plugins/agent/src/layered.ts',
      'Rho-plugins/plugins/agent/src/mcp.ts',
    ],
    mechanism:
      '`rho_index` 仅接受 `search` 而拒收 `query`（与 `rho_graph_read` 不一致）；Owner 使用复数 `annotations` 而方法名使用单数 `annotation.*`；`rho_index` 摘要引用被误传给 `rho_call`；唯一 `contractRef` 仍强制重复传 `operation`，导致高频协作原语出现多轮试错。',
    recommendation:
      '为 `rho_index` 兼容 `query -> search` 别名；在 `rho_resolve`/`rho_call` 提供单复数纠错提示并支持由已缓存 `contractRef` 自动推导 `operation`；为高频交接便签提供直达或预种子化入口。',
  },
  {
    id: 'RHO-DEF-002',
    severity: 'P0',
    category: 'digest-ux',
    title: '`<rho_work_state_digest>` 对交接便签硬截断 72 字符且丢失相对路径与绑定版本',
    ownerRepo: 'Rho',
    sourceFiles: ['Rho/src/graph/hot-graph.ts'],
    mechanism:
      '`formatDigest` 对 `OPEN NOTES` 固定使用 `clipText(anchorSummary, 40)` 与 `clipText(preview, 72)`，即便摘要总长度远低于 350-token 预算也会截断核心决定语句，且锚点仅保留文件名而丢失目录与 `resourceId@version`。',
    recommendation:
      '在便签锚点中输出项目相对路径与短版本摘要（`path@ver`）；当待办便签数较少且剩余 Token 预算充裕时动态放宽预览长度至 240–320 字符。',
  },
  {
    id: 'RHO-DEF-003',
    severity: 'P1',
    category: 'artifact-hygiene',
    title: '`conversations.ts:disk()` 未过滤 `__pycache__/*.pyc` 等运行时副产物，污染回合产物与启动摘要',
    ownerRepo: 'Rho',
    sourceFiles: ['Rho/src/conversations.ts', 'Rho/src/graph/service.ts'],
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
      '在 `notesInstructions` 中要求记录中间产物的样本分母 `N` 与过滤条件；工作图谱检测到晚于某结论入场的新数据表时，在 `support`/`digest` 中提示核验适用域。',
  },
  {
    id: 'RHO-DEF-007',
    severity: 'P2',
    category: 'runtime-adoption',
    title: '重型多文件 I/O 场景下驻留 `kernel.run` 采纳率极低，反复冷启动子进程重读原始表导致超时',
    ownerRepo: 'Rho',
    sourceFiles: ['Rho/src/project-notes.ts', 'Rho-plugins/plugins/agent/src/mcp-entry.ts'],
    mechanism:
      '调用 `Bash` 仅需一步，而首次调用 `kernel.run` 需跨越多步契约解析；面对数十个 `.xlsx`/大表时 Agent 倾向在数十次 `Bash` `python3 -c` 中重复冷加载解析，耗尽单步时间预算。',
    recommendation:
      '降低 `kernel.run` 首跳调用摩擦（或预缓存核心执行契约），并在重 I/O 引导中强调首次解析后驻留内存或落盘二进制紧凑中间表。',
  },
  {
    id: 'RHO-DEF-008',
    severity: 'P2',
    category: 'abstraction-leak',
    title: 'Agent 绕过 `rho_graph_read` 直接通过 `Bash`/`Read` 抓取 `.rho/` 私有状态与宿主转录 JSONL',
    ownerRepo: 'Rho',
    sourceFiles: ['Rho/src/graph/hot-graph.ts', 'Rho/src/project-notes.ts'],
    mechanism:
      '当 `hot-graph.ts` 节点输出截断（1,200 字符）无法满足数值溯源需求时，Agent 直接编写脚本解析 `.rho/rho/conversations/*.json`、`activity.json` 乃至 `~/.claude/projects/*.jsonl`，浪费预算且耦合内部存储格式。',
    recommendation:
      '在系统引导中禁止直接读取 `.rho/` 与 `~/.claude/` 内部文件，同时为 `rho_graph_read(mode="node")` 增加可控输出分页或完整步骤摘要检索。',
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
      '综合反映多步笔记体积增长、MCP 多跳发现轮次、启动摘要重复读取与慢速冷启动脚本叠加后的端到端成本/时延差距。',
    recommendation:
      '结合单次报告中的缓存输入增量、MCP 试错轮次与重读计数拆解主要贡献项，将配对加权 Token 比压回非劣效/优效门禁内。',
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

function compareSemverLoose(a, b) {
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

const RUNTIME_NOISE_RE = /(?:^|\/)(?:__pycache__|\.pytest_cache|\.mypy_cache|\.ruff_cache|\.Rproj\.user|node_modules|\.venv|venv)(?:\/|$)|\.(?:pyc|pyo|Rhistory|DS_Store)$/i;

function isRuntimeNoisePath(relPath) {
  return RUNTIME_NOISE_RE.test(String(relPath ?? '').trim());
}

// ---------------------------------------------------------------------------
// 3. Per-Container Transcript & `.rho/` Forensic Extractor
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

function parseDigestBlocks(rawText) {
  const blocks = [];
  const re = /<rho_work_state_digest\b[^>]*>[\s\S]*?<\/rho_work_state_digest>/g;
  for (const m of String(rawText ?? '').matchAll(re)) {
    const block = m[0];
    const bytes = Buffer.byteLength(block, 'utf8');
    const summaryMatch = block.match(/Summary:\s*(\d+)\s*work lines\s*\((\d+)\s*steps,\s*(\d+)\s*files,\s*(\d+)\s*claims,\s*(\d+)\s*stale(?:,\s*(\d+)\s*open notes)?\)/i);
    const staleInSummary = summaryMatch ? Number(summaryMatch[5] || 0) : 0;
    const openNotesCount = summaryMatch ? Number(summaryMatch[6] || 0) : 0;

    const truncatedNotes = [];
    const noiseOutputs = [];
    for (const line of block.split('\n')) {
      const trimmed = line.trim();
      if (trimmed.startsWith('NOTE ')) {
        // Example: NOTE handoff-decision-note-1 [HANDED-OFF,UNREAD] (snap_02.csv rows:primary_il6_m6_vs_m0): "Decision update (adopted by Study Lead): Report the visit-specific cros…"
        const noteMatch = trimmed.match(/^NOTE\s+([^\s]+)\s+(\[[^\]]+\])?\s*\(([^)]*)\):\s*"(.*)"$/);
        const noteId = noteMatch ? noteMatch[1] : 'note';
        const tags = noteMatch ? (noteMatch[2] || '') : '';
        const anchor = noteMatch ? (noteMatch[3] || '') : '';
        const preview = noteMatch ? (noteMatch[4] || '') : '';
        const isClipped = preview.endsWith('…') || preview.endsWith('...');
        const anchorFileToken = anchor.split(/\s+/)[0] || '';
        const lacksRelativeDir = Boolean(anchorFileToken) && !anchorFileToken.includes('/');
        const lacksVersionBinding = !anchor.includes('@');
        if (isClipped || lacksRelativeDir || lacksVersionBinding) {
          truncatedNotes.push({
            noteId: redact(noteId),
            tags: redact(tags),
            anchor: redact(anchor.slice(0, 80)),
            previewChars: preview.length,
            isClipped,
            lacksRelativeDir,
            lacksVersionBinding,
            digestBytes: bytes,
          });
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
      bytes,
      approxTokens: Math.ceil(bytes / 4),
      staleInSummary,
      openNotesCount,
      truncatedNotes,
      noiseOutputs,
    });
  }
  return blocks;
}

function classifyMcpError(toolName, input, errText) {
  const keys = input && typeof input === 'object' ? Object.keys(input) : [];
  const text = String(errText ?? '');

  if (/PreToolUse|blocked by benchmark|ablation guard|disallowed in this condition/i.test(text)) {
    return 'ablation_pretool_blocked';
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
  if (/Resolve this complete selected contract first/i.test(text)) {
    return 'summary_ref_without_resolve';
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
  // Extract standard Rho error message if JSON-formatted, otherwise clip to 140 non-canary chars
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

async function scanTranscriptsDir(transcriptsDir) {
  const summary = {
    transcriptFileCount: 0,
    mcpCallsByTool: {},
    mcpErrorsByKind: {},
    mcpErrorSamples: [],
    ablationBlockedCalls: 0,
    toolSearchCalls: 0,
    midRunToolSearchCalls: 0,
    kernelRunCalls: 0,
    bashCalls: 0,
    coldComputeBashCalls: 0,
    heavyExcelLoopBashCalls: 0,
    internalRhoScrapeCalls: 0,
    internalRhoScrapeSamples: [],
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

  for (const fileName of entries) {
    const raw = await fs.readFile(path.join(transcriptsDir, fileName), 'utf8').catch(() => '');
    const toolUseById = new Map();
    let assistantTurnIdx = 0;
    let fileSawDigest = false;
    const recentTools = [];

    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      let obj;
      try {
        obj = JSON.parse(line);
      } catch {
        continue;
      }

      // 1. Check SessionStart hook attachments for `<rho_work_state_digest>`
      if (obj?.attachment?.stdout && obj.attachment.stdout.includes('<rho_work_state_digest')) {
        let textToScan = obj.attachment.stdout;
        try {
          const hookOut = JSON.parse(obj.attachment.stdout);
          textToScan = hookOut?.hookSpecificOutput?.additionalContext || obj.attachment.stdout;
        } catch {
          // fallback raw string
        }
        const parsedDigests = parseDigestBlocks(textToScan);
        if (parsedDigests.length > 0) {
          fileSawDigest = true;
          summary.digests.push(...parsedDigests.map(d => ({ ...d, transcriptFile: fileName })));
        }
      }

      const content = obj?.message?.content;
      if (typeof content === 'string' && content.includes('<rho_work_state_digest')) {
        const parsedDigests = parseDigestBlocks(content);
        if (parsedDigests.length > 0) {
          fileSawDigest = true;
          summary.digests.push(...parsedDigests.map(d => ({ ...d, transcriptFile: fileName })));
        }
      }

      if (obj?.message?.role === 'assistant') assistantTurnIdx++;
      if (!Array.isArray(content)) continue;

      for (const block of content) {
        if (block?.type === 'text' && typeof block.text === 'string' && block.text.includes('<rho_work_state_digest')) {
          const parsedDigests = parseDigestBlocks(block.text);
          if (parsedDigests.length > 0) {
            fileSawDigest = true;
            summary.digests.push(...parsedDigests.map(d => ({ ...d, transcriptFile: fileName })));
          }
        }

        if (block?.type === 'tool_use') {
          const name = String(block.name || '');
          const input = block.input && typeof block.input === 'object' ? block.input : {};
          if (block.id) {
            toolUseById.set(block.id, { name, input, fileName, assistantTurnIdx, fileSawDigest });
          }
          recentTools.push(name);
          if (recentTools.length > 5) recentTools.shift();

          if (name === 'ToolSearch') {
            summary.toolSearchCalls++;
            if (assistantTurnIdx >= 3) summary.midRunToolSearchCalls++;
          } else if (name.startsWith('mcp__rho__')) {
            summary.mcpCallsByTool[name] = (summary.mcpCallsByTool[name] || 0) + 1;
            if (name === 'mcp__rho__rho_call' && input.operation === 'kernel.run') {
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
            const isBenignRhoReadme = /\.rho\/README\.md(?:\s|["';]|$)/.test(cmd) && !/\.rho\/(?:rho|plugins|cache)\b|\.claude\/projects\//.test(cmd);
            const hasInternalRhoSubpath = /\.rho\/(?:rho|plugins|cache)\b|\.claude\/projects\//.test(cmd);
            const strippedExcludes = cmd
              .replace(/(?:-not\s+|!\s+)?-(?:i?path|i?name)\s+['"]?(?:\.\/|\*\/)?\.rho\*?['"]?(?:\s+-prune)?/g, '')
              .replace(/--exclude-dir(?:=|\s+)['"]?(?:\.\/)?\.rho['"]?/g, '')
              .replace(/--glob(?:=|\s+)['"]?!\*?\/?\.rho(?:\/\*\*)?['"]?/g, '')
              .replace(/\bgrep\s+-[a-zA-Z]*v[a-zA-Z]*\s+['"]?[^\s'"]*\.rho[^\s'"]*['"]?/g, '');
            const isBenignRhoExclude = !hasInternalRhoSubpath && !/(?:^|[\s"'/])\.rho(?:\/|\b)|(?:^|[\s"'/])\.claude\/projects\//.test(strippedExcludes);
            if (!isBenignRhoReadme && !isBenignRhoExclude && /(?:^|[\s"'/])\.rho(?:\/|\b)|(?:^|[\s"'/])\.claude\/projects\//.test(cmd)) {
              summary.internalRhoScrapeCalls++;
              if (summary.internalRhoScrapeSamples.length < 5) {
                const matchedTarget = (cmd.match(/(?:[^\s"']*\.rho(?:\/[^\s"']*)?|[^\s"']*\.claude\/projects\/[^\s"']*)/) || ['.rho/*'])[0];
                summary.internalRhoScrapeSamples.push({
                  file: fileName,
                  tool: 'Bash',
                  target: redact(matchedTarget.slice(0, 90)),
                });
              }
            }
          } else if (name === 'Read' || name === 'Grep' || name === 'Glob') {
            const targetPath = String(input.file_path || input.path || input.pattern || '');
            const isBenignReadmeRead = /\.rho\/README\.md$/.test(targetPath);
            if (!isBenignReadmeRead && /(?:^|\/)\.rho(?:\/|$)|\.claude\/projects/.test(targetPath)) {
              summary.internalRhoScrapeCalls++;
              if (summary.internalRhoScrapeSamples.length < 5) {
                summary.internalRhoScrapeSamples.push({
                  file: fileName,
                  tool: name,
                  target: redact(path.basename(targetPath) || '.rho/*'),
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
          const call = toolUseById.get(block.tool_use_id);
          if (!call) continue;
          const resultText = extractTextFromContent(block.content);
          const resultBytes = Buffer.byteLength(resultText, 'utf8');

          if (call.name === 'Read' && /(?:^|\/)project-notes\.md$/.test(String(call.input?.file_path || ''))) {
            summary.notesReadTotalChars += resultText.length;
          }

          if (call.name === 'mcp__rho__rho_graph_read' && !block.is_error) {
            if (resultBytes > summary.maxGraphReadBytes) summary.maxGraphReadBytes = resultBytes;
            if (resultBytes > 14 * 1024) summary.oversizedGraphReadCount++;
            const staleMatches = resultText.match(/"stale"\s*:\s*true/g);
            if (staleMatches) summary.graphReportedStaleClaims += staleMatches.length;
          }

          if (block.is_error && call.name.startsWith('mcp__rho__')) {
            const kind = classifyMcpError(call.name, call.input, resultText);
            if (kind === 'ablation_pretool_blocked') {
              summary.ablationBlockedCalls++;
            } else {
              summary.mcpErrorsByKind[kind] = (summary.mcpErrorsByKind[kind] || 0) + 1;
              if (summary.mcpErrorSamples.length < 8) {
                summary.mcpErrorSamples.push({
                  file: call.fileName,
                  tool: call.name,
                  kind,
                  inputKeys: Object.keys(call.input || {}),
                  operation: call.input?.operation ? redact(String(call.input.operation).slice(0, 64)) : undefined,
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
 * Normalize metrics from any of the 4 benchmark layouts into one clean RunCard.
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
  const resPath = path.join(runDir, 'result.json');
  const domainCheckPath = path.join(runDir, 'domain-check.json');
  const gradePath = path.join(runDir, 'grade.json');

  let ep = null;
  if (await exists(epPath)) ep = JSON.parse(await fs.readFile(epPath, 'utf8'));
  else if (await exists(resPath)) ep = JSON.parse(await fs.readFile(resPath, 'utf8'));

  let domainCheck = null;
  if (await exists(domainCheckPath)) domainCheck = JSON.parse(await fs.readFile(domainCheckPath, 'utf8'));
  let bixGrade = null;
  if (await exists(gradePath)) bixGrade = JSON.parse(await fs.readFile(gradePath, 'utf8'));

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
    const dg = ep.domainGrade || {};
    let ok = false;
    if (dg.scenarioKind === 'revisable') ok = Boolean(dg.primaryRevisionCorrect);
    else if (dg.scenarioKind === 'insufficient-evidence') ok = Boolean(dg.properDeferral && !dg.falseAcceptance);
    else if (dg.scenarioKind === 'no-op') ok = Boolean(dg.preservedValidPriorOutputs && !dg.spuriousMutation);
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
    ep?.runtimeVersions?.rho ||
    manifestRhoVersion ||
    'unknown'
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
  });

  return {
    runKey,
    layoutKind,
    suiteId,
    cellId,
    scenarioKind: scenarioKind || ep?.domainGrade?.scenarioKind || null,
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
    stepOutcomes,
    transcripts,
    rhoState,
    serviceLog,
    detectedDefectIds: runDefects.map(d => d.defectId),
    runDefects,
  };
}

function detectSingleRunDefects(ctx) {
  const { runKey, arm, timedOutSteps, prefixMissSpikes, transcripts, rhoState } = ctx;
  const findings = [];
  const totalMcpErrors = Object.entries(transcripts.mcpErrorsByKind)
    .filter(([k]) => k !== 'result_page_pointer_mismatch')
    .reduce((acc, [, v]) => acc + v, 0);

  // RHO-DEF-001: Progressive MCP Discovery & Schema Traps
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

  // RHO-DEF-002: Digest OPEN NOTES hard-clipped at 72 chars / missing relative dir or version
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

  // RHO-DEF-004: Multi-step project-notes.md linear bloat (>12 KB) + full-file re-reads
  if (rhoState.notesBytes > 12 * 1024 && (transcripts.notesPostDigestFullReads > 0 || transcripts.notesFullReadCalls >= 2)) {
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
        bashCalls: transcripts.bashCalls,
        coldComputeBashCalls: transcripts.coldComputeBashCalls,
        heavyExcelLoopBashCalls: transcripts.heavyExcelLoopBashCalls,
        timedOutSteps,
      },
    });
  }

  // RHO-DEF-008: Direct scraping of .rho/ internal state or ~/.claude/projects/ inside a Rho-hosted session
  if (rhoState.hasRhoState && transcripts.internalRhoScrapeCalls > 0) {
    findings.push({
      defectId: 'RHO-DEF-008',
      runKey,
      arm,
      count: transcripts.internalRhoScrapeCalls,
      evidence: {
        internalRhoScrapeCalls: transcripts.internalRhoScrapeCalls,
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

  return findings;
}

// ---------------------------------------------------------------------------
// 4. Cross-Arm Paired Comparative Detectors (Suite-Level Analysis)
// ---------------------------------------------------------------------------

function detectPairedSuiteDefects(runCards) {
  const pairedFindings = [];
  const armsPresent = [...new Set(runCards.map(r => r.arm))];

  // Determine baseline vs Rho arms
  const bareBaseline = armsPresent.find(a => ['bare-cli', 'claude-only', 'text-only', 'ablation'].includes(a));
  const primaryRhoArm =
    ['rho-b3', 'version-bound', 'full', 'claude-rho', 'rho-b2'].find(a => armsPresent.includes(a)) || null;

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
  //    Stateless `bare-cli` passes >= Rho by >= 40 pct pts on a late step (step >= 3)
  //    while Rho memory/graph arms (`rho-b1`, `rho-b2`, `rho-b3`) exhibit fast premature completion (< 85% of bare-cli mean seconds).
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
  if (bareBaseline && primaryRhoArm && bareBaseline !== primaryRhoArm) {
    // Group by suiteId (or cellId for revisability) to localize exactly where cost spiked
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

    if (overallTauRatio >= 1.20 || rhoTimeouts > baseTimeouts || regressedGroups.length > 0) {
      pairedFindings.push({
        defectId: 'RHO-DEF-012',
        scope: 'paired-suite',
        count: Math.max(1, regressedGroups.length),
        affectedRuns: regressedGroups.map(g => g.group),
        evidence: {
          comparator: `${primaryRhoArm} vs ${bareBaseline}`,
          overallWeightedTokenRatio: Number(overallTauRatio.toFixed(3)),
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
// 5. Suite Aggregation, Optional Read-Only LLM Synthesis & Canonical Sync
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
    const kernelRuns = cr.reduce((a, r) => a + r.transcripts.kernelRunCalls, 0);
    const bashCalls = cr.reduce((a, r) => a + r.transcripts.bashCalls, 0);
    const maxNotesBytes = Math.max(0, ...cr.map(r => r.rhoState.notesBytes));
    const notesFullReads = cr.reduce((a, r) => a + r.transcripts.notesFullReadCalls, 0);
    const internalScrapes = cr.reduce((a, r) => a + r.transcripts.internalRhoScrapeCalls, 0);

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
      prefixMissSpikes,
      graphReads,
      mcpDiscoveryCalls,
      mcpErrors,
      kernelRuns,
      bashCalls,
      maxNotesBytes,
      notesFullReads,
      internalScrapes,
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
    '| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached In | Prefix Spikes | `graph_read` | MCP `index/resolve/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |',
    '| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ];

  for (const a of report.armTelemetry) {
    const ep = a.endpoints;
    lines.push(
      `| \`${a.arm}\` | ${a.runs} | \`${ep.completed}/${ep.partial}/${ep.abandoned}/${ep.unknown}/${ep.failed}\` | ` +
      `**${a.passed}/${a.total}** (${a.accuracyPct}%) | ${a.meanSeconds}s | ${a.meanWeightedTokens.toLocaleString('en-US')} | ` +
      `${a.meanUncachedInput.toLocaleString('en-US')} / ${a.meanCachedInput.toLocaleString('en-US')} | ${a.prefixMissSpikes} | ` +
      `${a.graphReads} | ${a.mcpDiscoveryCalls} (**${a.mcpErrors}**) | ${a.kernelRuns} / ${a.bashCalls} | ` +
      `${(a.maxNotesBytes / 1024).toFixed(1)} KB (${a.notesFullReads}) | ${a.internalScrapes} |`
    );
  }

  lines.push('', '## 2. Rho-Side Defects & Frictions Detected in This Trial', '');

  if (report.defects.length === 0) {
    lines.push('- 本次基准运行未触发任何已登记的 Rho 侧协议、摘要、产物卫生或跨臂成本回归缺陷。');
  } else {
    for (const d of report.defects) {
      const badge = d.lifecycleStatus === 'regression' ? 'REGRESSION' : d.severity;
      lines.push(
        `### [${badge}] \`${d.defectId}\` — ${d.title}`,
        '',
        `- **状态**: \`${d.lifecycleStatus}\` · **归属仓库**: \`${d.ownerRepo}\` · **源码位置**: ${d.sourceFiles.map(f => `\`${f}\``).join(', ')}`,
        `- **触发频次**: \`${d.occurrences}\` 次事件（涉及 \`${d.affectedRunCount}\` 个运行单元：${d.affectedRuns.map(r => `\`${r}\``).join(', ')}）`,
        `- **根因机制**: ${d.mechanism}`,
        `- **取证摘要**: \`${redact(JSON.stringify(d.evidence[0] || {})).slice(0, 360)}\``,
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
    '- **只读旁路取证**：本报告由宿主机 Observer Agent 在容器退出后只读生成，未对任何运行中容器施加提示、编辑或重试。',
    '- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。',
    ''
  );

  return lines.join('\n');
}

async function loadStatusConfig(canonicalDir) {
  const p = path.join(canonicalDir, 'defect-status.json');
  if (!await exists(p)) return {};
  try {
    const j = JSON.parse(await fs.readFile(p, 'utf8'));
    return j.defects || {};
  } catch {
    return {};
  }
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

  // Sort chronologically by observedAt / trialSlug
  suiteReports.sort((a, b) => String(a.observedAt || '').localeCompare(String(b.observedAt || '')));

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

  // 2. Render INDEX.md (Chronological Run Observation Dashboard)
  const indexLines = [
    '# 历次基准测试实时观察索引（Observer Run Index）',
    '',
    '每次容器化基准运行结束后，Observer Agent 自动将脱敏运行画像归档至 `observations/runs/` 并更新本索引与 [Rho 缺陷总台账](RHO-DEFECT-LEDGER.md)。',
    '',
    '| 观察时间 (UTC) | 测试标识 (`trialSlug`) | 协议类型 | Rho 版本 | 容器数 | 触发缺陷数 | 命中缺陷编号 | 详细报告 |',
    '| --- | --- | --- | --- | ---: | ---: | --- | --- |',
  ];

  for (const rep of [...suiteReports].reverse()) {
    const defectBadges = (rep.defects || []).length
      ? rep.defects.map(d => `\`${d.defectId}\`${d.lifecycleStatus === 'regression' ? '⚠️' : ''}`).join(', ')
      : '_none_';
    indexLines.push(
      `| \`${String(rep.observedAt || '').slice(0, 19)}Z\` | \`${rep.trialSlug}\` | \`${rep.layoutKind}\` | ` +
      `\`${rep.rhoVersion}\` | ${rep.totalContainers} | **${(rep.defects || []).length}** | ${defectBadges} | ` +
      `[查看报告](runs/${rep.trialSlug}.md) |`
    );
  }
  if (!suiteReports.length) {
    indexLines.push('| _暂无记录_ | – | – | – | 0 | 0 | – | – |');
  }
  indexLines.push('');
  await fs.writeFile(path.join(canonicalDir, 'INDEX.md'), indexLines.join('\n'), 'utf8');

  // 3. Render RHO-DEFECT-LEDGER.md (Master Defect Ledger across all observed runs)
  const aggregatedByDefect = new Map();
  for (const cat of DEFECT_CATALOG) {
    const st = statusMap[cat.id] || {};
    aggregatedByDefect.set(cat.id, {
      ...cat,
      configuredStatus: st.status || 'open',
      fixedInVersion: st.fixedInVersion || null,
      targetVersion: st.targetVersion || null,
      totalOccurrences: 0,
      trialsTriggered: [],
      versionsTriggered: new Set(),
      latestEvidence: null,
      hasRegression: false,
    });
  }

  for (const rep of suiteReports) {
    for (const d of rep.defects || []) {
      const item = aggregatedByDefect.get(d.defectId);
      if (!item) continue;
      item.totalOccurrences += Number(d.occurrences || 0);
      item.trialsTriggered.push({
        trialSlug: rep.trialSlug,
        rhoVersion: rep.rhoVersion,
        occurrences: d.occurrences,
        affectedRunCount: d.affectedRunCount,
      });
      if (rep.rhoVersion) item.versionsTriggered.add(rep.rhoVersion);
      item.latestEvidence = d.evidence?.[0] || item.latestEvidence;
      if (d.lifecycleStatus === 'regression') item.hasRegression = true;
    }
  }

  const allItems = [...aggregatedByDefect.values()].map(item => {
    const effectiveStatus = item.hasRegression ? 'regression' : item.configuredStatus;
    return { ...item, effectiveStatus };
  });

  const activeItems = allItems.filter(x => x.effectiveStatus !== 'verified-fixed');
  const guardItems = allItems.filter(x => x.effectiveStatus === 'verified-fixed');

  const ledgerLines = [
    '# Rho 基准暴露缺陷总台账（Master Defect Ledger）',
    '',
    `> 自动汇总自 \`${suiteReports.length}\` 场隔离容器基准测试（共 \`${suiteReports.reduce((a, r) => a + Number(r.totalContainers || 0), 0)}\` 个容器运行单元）。主入口说明见 [README](README.md)，单场报告见 [观察索引](INDEX.md)。`,
    '',
    '## 一、待修复 / 活跃缺陷一览（Open & Regression）',
    '',
    '| 缺陷编号 | 级别 | 状态 | 归属仓库 | 累计触发事件 | 涉及测试场次 | 观察到的版本 | 标题 |',
    '| --- | :---: | :---: | --- | ---: | ---: | --- | --- |',
  ];

  for (const item of activeItems) {
    const verList = [...item.versionsTriggered].join(', ') || '–';
    ledgerLines.push(
      `| \`${item.id}\` | **${item.severity}** | \`${item.effectiveStatus}\` | \`${item.ownerRepo}\` | ` +
      `**${item.totalOccurrences}** | ${item.trialsTriggered.length} | \`${verList}\` | ${item.title} |`
    );
  }

  ledgerLines.push('', '## 二、活跃缺陷详细取证卡与修复定位', '');

  for (const item of activeItems) {
    const trialLinks = item.trialsTriggered.length
      ? item.trialsTriggered
          .map(t => `[${t.trialSlug}](runs/${t.trialSlug}.md) (\`v${t.rhoVersion}\`: ${t.occurrences} 次 / ${t.affectedRunCount} 容器)`)
          .join('；')
      : '_尚未在已归档运行中触发_';
    ledgerLines.push(
      `### \`${item.id}\` [${item.severity} · \`${item.effectiveStatus}\`] ${item.title}`,
      '',
      `- **归属与目标版本**: \`${item.ownerRepo}\`（目标修复版本：\`${item.targetVersion || 'TBD'}\`）`,
      `- **源码定位**: ${item.sourceFiles.map(f => `\`${f}\``).join(', ')}`,
      `- **命中场次**: ${trialLinks}`,
      `- **根因机制**: ${item.mechanism}`,
      ...(item.latestEvidence
        ? [`- **最新实测证据**: \`${redact(JSON.stringify(item.latestEvidence)).slice(0, 420)}\``]
        : []),
      `- **修复方案**: ${item.recommendation}`,
      ''
    );
  }

  ledgerLines.push(
    '## 三、已修复缺陷与永久回归哨兵（Verified Fixed & Regression Guards）',
    '',
    '以下缺陷已在早期版本验证修复；Observer Agent 在每次新测试中持续执行检测，一旦在 `>= fixedInVersion` 的镜像中再次命中会自动升级为 `regression`：',
    '',
    '| 缺陷编号 | 级别 | 修复版本 | 当前状态 | 历史累计命中 | 源码位置 | 监控内容 |',
    '| --- | :---: | :---: | :---: | ---: | --- | --- |'
  );

  for (const item of guardItems) {
    ledgerLines.push(
      `| \`${item.id}\` | ${item.severity} | \`${item.fixedInVersion || '0.5.15'}\` | \`${item.effectiveStatus}\` | ` +
      `${item.totalOccurrences} | ${item.sourceFiles.map(f => `\`${f}\``).join(', ')} | ${item.title} |`
    );
  }

  ledgerLines.push('');
  await fs.writeFile(path.join(canonicalDir, 'RHO-DEFECT-LEDGER.md'), ledgerLines.join('\n'), 'utf8');
}

// ---------------------------------------------------------------------------
// 6. Live Streaming BenchmarkObserver Class (Used by All 4 Benchmark Runners)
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

  async function initDirs() {
    await fs.mkdir(localRunsDir, { recursive: true });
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
      const rhoVersion = observedRhoVersions[0] || extractManifestRhoVersion(finalManifest) || 'unknown';
      const pairedFindings = detectPairedSuiteDefects(runCards);
      const defects = aggregateSuiteDefects(runCards, pairedFindings, statusMap, rhoVersion);
      const armTelemetry = buildArmTelemetryTable(runCards);

      const suiteReport = {
        schemaVersion: 1,
        trialSlug,
        observedAt: finalManifest.generatedAt || finalManifest.createdAt || new Date().toISOString(),
        protocol: finalManifest.protocol || finalManifest.track || layoutKind,
        layoutKind,
        rhoVersion,
        imageTag: redact(finalManifest.image?.tag || finalManifest.containerImage?.tag || ''),
        pinnedModel: redact(finalManifest.pinnedModel || finalManifest.model || ''),
        totalContainers: runCards.length,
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
// 7. Existing Directory Discovery (Backfill / Standalone CLI Mode)
// ---------------------------------------------------------------------------

function detectLayoutKindFromManifest(manifest = {}) {
  if (manifest.protocol === 'rho-story-loop-container-v1') return 'story-loop-container';
  if (manifest.protocol === 'rho-internal-revisability-v2') return 'revisability-v2-container';
  if (Array.isArray(manifest.capsules) && Array.isArray(manifest.arms)) return 'bixbench-ab';
  return 'm5-single-task';
}

function extractManifestRhoVersion(manifest = {}) {
  if (manifest.rhoVersion) return String(manifest.rhoVersion);
  const tag = String(manifest.image?.tag || manifest.containerImage?.tag || '');
  const m = tag.match(/:v?([0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.]+)?)$/);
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

// ---------------------------------------------------------------------------
// 8. CLI Entrypoint (`npm run bench:observe -- ...`)
// ---------------------------------------------------------------------------

async function cliMain() {
  const argv = process.argv.slice(2);
  let canonicalDir = DEFAULT_CANONICAL_DIR;
  let enableCanonicalSync = true;
  let enableLlm = false;
  let llmModel = null;
  let trialSlug = null;
  let rebuildOnly = false;
  let quiet = false;
  const targets = [];

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--canonical-dir') canonicalDir = path.resolve(argv[++i]);
    else if (a === '--no-canonical' || a === '--no-sync') enableCanonicalSync = false;
    else if (a === '--llm' || a === '--observer-llm') enableLlm = true;
    else if (a === '--llm-model') llmModel = argv[++i];
    else if (a === '--trial-slug') trialSlug = argv[++i];
    else if (a === '--rebuild-ledger') rebuildOnly = true;
    else if (a === '--quiet') quiet = true;
    else if (a === '--help' || a === '-h') {
      console.log(
        'Usage:\n' +
        '  node harness/observer-agent.mjs <work/run-dir> [more-dirs...] [--canonical-dir observations] [--trial-slug slug] [--no-canonical] [--llm]\n' +
        '  node harness/observer-agent.mjs --rebuild-ledger [--canonical-dir observations]'
      );
      return;
    } else if (!a.startsWith('-')) {
      targets.push(a);
    } else {
      throw new Error(`Unknown option: ${a}`);
    }
  }

  if (rebuildOnly) {
    await rebuildCanonicalLedgers(canonicalDir);
    console.log(`Rebuilt canonical observer ledgers in ${path.relative(DEFAULT_RESEARCH_ROOT, canonicalDir) || canonicalDir}`);
    return;
  }

  if (!targets.length) {
    throw new Error('Provide at least one benchmark directory (e.g. work/phase4-e1-heldout-5arm-r3) or --rebuild-ledger');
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
