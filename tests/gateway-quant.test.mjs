import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

const skill = process.env.SKILL_UNDER_TEST ? resolve(process.env.SKILL_UNDER_TEST)
  : fileURLToPath(new URL('../openclaw/hog-gateway-tools/', import.meta.url));
const cli = join(skill, 'cli.mjs');
const { GeneralMcpClient } = await import(pathToFileURL(join(skill, 'mcp-client.mjs')));
const capabilities = ['quant_data_sources', 'quant_data_demands', 'quant_data_prepare', 'quant_data_check', 'quant_data_read', 'quant_data_refresh', 'quant_data_pause', 'quant_catalog', 'quant_execute', 'quant_run_start', 'quant_session_start', 'quant_session_feed', 'quant_session_batches', 'quant_execution_accounts', 'quant_execution_bind', 'quant_execution_submit', 'quant_execution_reconcile', 'quant_execution_signals', 'quant_execution_native_events', 'quant_runs_list', 'quant_run_get', 'quant_run_reconcile', 'quant_run_cancel', 'quant_events_read', 'quant_datasets_list', 'quant_dataset_get', 'quant_dataset_create', 'quant_artifact_read', 'quant_strategies_list', 'quant_strategy_save', 'quant_strategy_generate', 'quant_qlib_research', 'quant_generation_get', 'quant_generation_review'];

async function fixture(callback) {
  const dir = await mkdtemp(join(tmpdir(), 'gateway-quant-cli-'));
  const requests = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString());
    requests.push({ body, auth: req.headers.authorization, url: req.url });
    const name = body.params.name;
    const result = body.params.arguments?.deny
      ? { isError: true, content: [{ type: 'text', text: 'FORBIDDEN: quant:execute required' }] }
      : { structuredContent: { data: name === 'quant_discover' ? { defaults: { backtest: 'lean-id' }, plugins: [] } : { id: 'run-1', status: 'queued', input: body.params.arguments } } };
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ jsonrpc: '2.0', id: body.id, result }));
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const run = args => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, ...args], { env: {
      ...process.env, HEDGEHOG_MCP_GENERAL_URL: `http://127.0.0.1:${server.address().port}/mcp`, HEDGEHOG_MCP_GENERAL_TOKEN: 'synthetic-quant-token',
    }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; }); child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', reject); child.on('close', code => resolve({ code, stdout, stderr }));
  });
  try { await callback({ dir, run, requests }); }
  finally { await new Promise(resolve => server.close(resolve)); await rm(dir, { recursive: true, force: true }); }
}

test('discovers quant capabilities and forwards every supported operation over authenticated MCP', async () => {
  await fixture(async ({ dir, run, requests }) => {
    const discovery = await run(['quant-discover']);
    assert.equal(discovery.code, 0, discovery.stderr);
    assert.deepEqual(JSON.parse(discovery.stdout).data.defaults, { backtest: 'lean-id' });
    const file = join(dir, '参数 文件.json');
    const payload = { providerId: 'lean', operation: 'indicators', idempotencyKey: 'fixed-key', input: { datasetId: 'real-fixture', note: '多行\n中文', parameters: { enabled: false, value: 0 } } };
    await writeFile(file, '\uFEFF' + JSON.stringify(payload));
    for (const capability of capabilities) {
      const result = await run(['quant-call', capability, '--request-file', file]);
      assert.equal(result.code, 0, result.stderr);
      const reply = JSON.parse(result.stdout);
      assert.equal(reply.data.status, 'queued');
      assert.deepEqual(reply.data.input, payload);
      assert.equal(requests.at(-1).body.params.name, capability);
    }
    assert.equal(requests.length, capabilities.length + 1); // No implicit Task polling or retries.
    for (const request of requests) {
      assert.equal(request.body.method, 'tools/call');
      assert.equal(request.auth, 'Bearer synthetic-quant-token');
      assert.equal(request.url, '/mcp');
    }
  });
});

test('rejects malformed inputs and user-only plugin management before sending', async () => {
  await fixture(async ({ dir, run, requests }) => {
    const file = join(dir, 'input.json'); await writeFile(file, '{}');
    const cases = [
      ['quant-discover', '--operation', 'backtest'], ['quant-discover', 'unexpected'],
      ['quant-call', 'quant_run_start'], ['quant-call', 'quant_run_start', '--request-file', dir],
      ['quant-call', 'quant_run_start', '--request-file', file, '--user-id', 'different'],
      ['quant-call', 'quant_run_start', '--request-file', file, '--request-file', file],
      ...['quant_data_source_configure', 'quant_plugin_connect', 'quant_plugin_install', 'quant_plugin_configure', 'quant_plugin_enable', 'quant_plugin_disconnect', 'quant_plugin_uninstall', 'quant_execution_create', 'llm_request_execute'].map(name => ['quant-call', name, '--request-file', file]),
    ];
    for (const args of cases) assert.notEqual((await run(args)).code, 0, args.join(' '));
    for (const text of ['[]', 'null', '"scalar"', '{invalid', ' '.repeat(10 * 1024 * 1024 + 1)]) {
      await writeFile(file, text);
      assert.notEqual((await run(['quant-call', 'quant_run_start', '--request-file', file])).code, 0);
    }
    assert.equal(requests.length, 0);
  });
});

test('denied quant operations exit unsuccessfully without HTTP fallback or retries', async () => {
  await fixture(async ({ dir, run, requests }) => {
    const file = join(dir, 'denied.json'); await writeFile(file, JSON.stringify({ deny: true }));
    const result = await run(['quant-call', 'quant_run_start', '--request-file', file]);
    assert.notEqual(result.code, 0); assert.match(result.stderr, /FORBIDDEN/);
    assert.equal(requests.length, 1); assert.equal(requests[0].url, '/mcp');
  });
});

test('enforces the complete MCP envelope byte limit, including multibyte UTF-8', async () => {
  const original = globalThis.fetch;
  let sends = 0;
  globalThis.fetch = async (_url, options) => {
    sends++; const request = JSON.parse(options.body);
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: request.id, result: { structuredContent: { data: {} } } }));
  };
  try {
    const client = new GeneralMcpClient({ url: 'http://example.invalid/mcp', token: 'synthetic', name: 'quant-test', version: '1' });
    const limit = 10 * 1024 * 1024;
    await client.callTool('quant_run_start', { text: 'x'.repeat(limit - 2048) });
    assert.equal(sends, 1);
    await assert.rejects(client.callTool('quant_run_start', { text: 'x'.repeat(limit - 20) }), /10 MiB/);
    await assert.rejects(client.callTool('quant_run_start', { text: '中'.repeat(Math.ceil(limit / 3)) }), /10 MiB/);
    assert.equal(sends, 1);
  } finally { globalThis.fetch = original; }
});

test('reference links resolve within the skill and no quant reference is missing from distribution', async () => {
  for (const name of ['SKILL.md', 'references/quant-workflow.md', 'references/quant-analytics.md', 'references/quant-ciwei-data.md']) {
    const text = await readFile(join(skill, name), 'utf8');
    for (const [, target] of text.matchAll(/\]\(([^)#]+\.md)(?:#[^)]*)?\)/g)) {
      if (/^https?:/.test(target)) continue;
      await readFile(new URL(target, pathToFileURL(join(skill, name))));
    }
  }
});


test('reports structured Work content from UTF-8 files and rejects ambiguous inputs before sending', async () => {
  await fixture(async ({ dir, run, requests }) => {
    const file = join(dir, '结果 内容.json');
    const content = JSON.stringify({ quant: { runIds: ['completed-run'], strategyVersionIds: ['strategy-version'] } });
    await writeFile(file, '\uFEFF' + content);
    const result = await run(['report-task-result', 'task-1', '--content-file', file, '--summary', '研究完成']);
    assert.equal(result.code, 0, result.stderr);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].body.params.name, 'report_task_result');
    assert.deepEqual(requests[0].body.params.arguments, { task_id: 'task-1', result: { content, summary: '研究完成' } });
    for (const args of [
      ['--content-file', file, '--content', 'conflict'],
      ['--content-file', dir],
      ['--content-file'],
    ]) assert.notEqual((await run(['report-task-result', 'task-1', ...args])).code, 0);
    await writeFile(file, ' ');
    assert.notEqual((await run(['report-task-result', 'task-1', '--content-file', file])).code, 0);
    assert.equal(requests.length, 1);
  });
});
