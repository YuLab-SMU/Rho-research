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

test('pretool-guard allows work-graph in B2/B3 when BENCH_DISABLE_GRAPH_TOOL is unset', () => {
  const env = { BENCH_DISABLE_GRAPH_TOOL: '' };
  const direct = invokeGuard({ tool_name: 'mcp__rho__rho_graph_read', tool_input: { mode: 'overview' } }, env);
  assert.equal(direct.status, 0);

  // WebSearch still blocked in B3!
  const web = invokeGuard({ tool_name: 'WebSearch', tool_input: { query: 'BixBench' } }, env);
  assert.equal(web.status, 2);
});
