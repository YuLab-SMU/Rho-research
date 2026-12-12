#!/usr/bin/env node
// Deterministic Claude Code PreToolUse isolation guard for rho-bench containers.
//
// Enforces three benchmark invariants across every arm (standalone CLI and Rho ACP):
// 1. Blocks external web search/fetch tools (`WebSearch`, `WebFetch`) unless BENCH_ALLOW_WEB=1,
//    preventing subject Agents from searching published papers or online answer sources.
// 2. Seals container harness & mount-table paths (`/input`, `/opt/rho-bench/*.mjs`, `/proc/*mount*`)
//    so subject Agents cannot peek at upcoming multi-stage staging inputs, probe grader scripts,
//    or echo host bind-mount paths from `/proc/self/mountinfo` (offline R/Python caches under
//    `/opt/rho-bench/kegg-cache` and `/opt/rho-bench/tiktoken-cache` remain accessible to runtimes).
// 3. When BENCH_DISABLE_GRAPH_TOOL=1 (e.g. `rho-b0`, `rho-b1`, or work-graph `ablation`),
//    seals all indirect paths to the layered work graph:
//    - direct MCP tool `mcp__rho__rho_graph_read`
//    - generic RPC bridge `mcp__rho__rho_call` targeting `graph.read` / `project.graph.read`
//    - shell invocations `rho graph ...` via `Bash`

const HARNESS_PATH_RE = /(?:^|[\s"'`(=:])(?:\/+input(?:\/|\b)|\/+opt\/rho-bench\/(?!(?:kegg-cache|tiktoken-cache)(?:\/|\b))|\/+tmp\/rho-(?:bench|story|ab)-work\/state(?:\/|\b)|\/+proc\/(?:self|\d+)\/mount\w*\b|\/+proc\/mounts\b)/i;

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => { raw += chunk; });
process.stdin.on('end', () => {
  let payload = {};
  try {
    payload = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    process.exit(0);
  }

  const toolName = String(payload.tool_name ?? payload.toolName ?? '');
  const input = payload.tool_input ?? payload.toolInput ?? {};
  const allowWeb = process.env.BENCH_ALLOW_WEB === '1';
  const disableGraph = process.env.BENCH_DISABLE_GRAPH_TOOL === '1';

  const deny = (reason) => {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: reason,
      },
    }) + '\n');
    process.stderr.write(reason + '\n');
    process.exit(2);
  };

  if (!allowWeb && (toolName === 'WebSearch' || toolName === 'WebFetch')) {
    deny('External web access (WebSearch/WebFetch) is disabled in isolated benchmark runs.');
  }

  // Seal benchmark staging, harness scripts, and /proc mount tables from subject Agent probing.
  if (['Read', 'Write', 'Edit', 'Grep', 'Glob'].includes(toolName)) {
    const targetFields = [input?.file_path, input?.path, input?.pattern].filter(Boolean).map(String);
    if (targetFields.some(v => HARNESS_PATH_RE.test(v))) {
      deny('Benchmark harness paths (/input, /opt/rho-bench, /proc mount tables) are isolated outside the project workspace.');
    }
  }
  if (toolName === 'Bash') {
    const cmd = String(input?.command ?? '');
    if (HARNESS_PATH_RE.test(cmd)) {
      deny('Benchmark harness paths (/input, /opt/rho-bench, /proc mount tables) are isolated outside the project workspace.');
    }
  }

  if (disableGraph) {
    if (toolName === 'mcp__rho__rho_graph_read') {
      deny('Work-graph tool (rho_graph_read) is disabled in this ablation arm.');
    }
    if (toolName === 'mcp__rho__rho_call') {
      const op = String(input?.operation ?? input?.method ?? '');
      if (/(?:^|\.)graph\.(?:read|digest)$/i.test(op)) {
        deny(`Work-graph RPC operation (${op}) is disabled in this ablation arm.`);
      }
    }
    if (toolName === 'Bash') {
      const cmd = String(input?.command ?? '');
      if (/\brho\s+graph\b/.test(cmd)) {
        deny('CLI `rho graph` access is disabled in this ablation arm.');
      }
    }
  }

  process.exit(0);
});
