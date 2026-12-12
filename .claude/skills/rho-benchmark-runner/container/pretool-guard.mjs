#!/usr/bin/env node
// Deterministic Claude Code PreToolUse isolation guard for rho-bench containers.
//
// Enforces two benchmark invariants across every arm (standalone CLI and Rho ACP):
// 1. Blocks external web search/fetch tools (`WebSearch`, `WebFetch`) unless BENCH_ALLOW_WEB=1,
//    preventing subject Agents from searching published papers or online answer sources.
// 2. When BENCH_DISABLE_GRAPH_TOOL=1 (e.g. `rho-b0`, `rho-b1`, or work-graph `ablation`),
//    seals all indirect paths to the layered work graph:
//    - direct MCP tool `mcp__rho__rho_graph_read`
//    - generic RPC bridge `mcp__rho__rho_call` targeting `graph.read` / `project.graph.read`
//    - shell invocations `rho graph ...` via `Bash`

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
