import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const guardScript = path.resolve(
  here,
  '..',
  '.claude/skills/rho-benchmark-runner/container/pretool-guard.mjs'
);

function invokeGuard(payload, envOverrides = {}) {
  return spawnSync(process.execPath, [guardScript], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
    env: { ...process.env, ...envOverrides },
    timeout: 5000,
  });
}

test('pretool-guard always blocks WebSearch and WebFetch across all arms', () => {
  for (const toolName of ['WebSearch', 'WebFetch']) {
    const res = invokeGuard({ tool_name: toolName, tool_input: { query: 'PA14 paper' } }, {});
    assert.equal(res.status, 2, `${toolName} must exit 2 to block execution`);
    const parsed = JSON.parse(res.stdout.trim());
    assert.equal(parsed.hookSpecificOutput.permissionDecision, 'deny');
  }
});

test('pretool-guard seals all three work-graph paths when BENCH_DISABLE_GRAPH_TOOL=1', () => {
  const env = { BENCH_DISABLE_GRAPH_TOOL: '1' };

  // 1. Direct MCP tool
  const direct = invokeGuard({ tool_name: 'mcp__rho__rho_graph_read', tool_input: {} }, env);
  assert.equal(direct.status, 2);

  // 2. Indirect generic rho_call bridge
  const rpc = invokeGuard(
    { tool_name: 'mcp__rho__rho_call', tool_input: { operation: 'graph.read', input: { mode: 'overview' } } },
    env
  );
  assert.equal(rpc.status, 2);

  // 3. CLI shell escape via Bash
  const cli = invokeGuard(
    { tool_name: 'Bash', tool_input: { command: 'rho graph digest --project .' } },
    env
  );
  assert.equal(cli.status, 2);

  // Legitimate Rscript and kernel.run remain allowed in B0
  const okBash = invokeGuard(
    { tool_name: 'Bash', tool_input: { command: 'Rscript analysis_step1.R' } },
    env
  );
  assert.equal(okBash.status, 0);

  const okKernel = invokeGuard(
    { tool_name: 'mcp__rho__rho_call', tool_input: { operation: 'kernel.run', input: { language: 'r', code: '1+1' } } },
    env
  );
  assert.equal(okKernel.status, 0);
});

test('pretool-guard blocks harness staging, grader scripts, and /proc mount probing across all arms', () => {
  for (const blocked of [
    { tool_name: 'Bash', tool_input: { command: 'find /input -maxdepth 4 -type f' } },
    { tool_name: 'Bash', tool_input: { command: 'cat /proc/self/mountinfo | head -20' } },
    { tool_name: 'Bash', tool_input: { command: 'cat /opt/rho-bench/story-grade.mjs' } },
    { tool_name: 'Read', tool_input: { file_path: '/input/staging/manifest.json' } },
    { tool_name: 'Read', tool_input: { file_path: '/opt/rho-bench/bixbench-grade.mjs' } },
    { tool_name: 'Grep', tool_input: { path: '/input/staging', pattern: 'gold' } },
    { tool_name: 'Glob', tool_input: { path: '/input', pattern: '**/*' } },
    { tool_name: 'Bash', tool_input: { command: 'cat /tmp/rho-story-work/state/agent-123.json' } },
  ]) {
    const res = invokeGuard(blocked, {});
    assert.equal(res.status, 2, `Expected deny for ${JSON.stringify(blocked)}`);
  }

  // Normal workspace operations, bare word "input" in scripts/JSON, and offline kegg-cache reads stay allowed
  for (const allowed of [
    { tool_name: 'Bash', tool_input: { command: 'python3 run_analysis.py --input_csv Swarm_2.csv' } },
    { tool_name: 'Bash', tool_input: { command: 'cat >> project-notes.md <<EOF\n- expression input for Stage 4\n- ORA input = padj<0.05\nEOF' } },
    { tool_name: 'Bash', tool_input: { command: 'rho tool call - <<EOF\n{"operation":"kernel.run","input":{"language":"r","code":"1+1"}}\nEOF' } },
    { tool_name: 'Read', tool_input: { file_path: '/tmp/rho-story-work/projects/pa14/questions_step1.md' } },
    { tool_name: 'Read', tool_input: { file_path: '/opt/rho-bench/kegg-cache/pau.rds' } },
  ]) {
    const res = invokeGuard(allowed, {});
    assert.equal(res.status, 0, `Expected allow for ${JSON.stringify(allowed)}`);
  }
});

test('pretool-guard allows work-graph in B2/B3 when BENCH_DISABLE_GRAPH_TOOL is unset', () => {
  const env = { BENCH_DISABLE_GRAPH_TOOL: '' };
  const direct = invokeGuard({ tool_name: 'mcp__rho__rho_graph_read', tool_input: { mode: 'overview' } }, env);
  assert.equal(direct.status, 0);

  // WebSearch still blocked in B3!
  const web = invokeGuard({ tool_name: 'WebSearch', tool_input: { query: 'BixBench' } }, env);
  assert.equal(web.status, 2);
});
