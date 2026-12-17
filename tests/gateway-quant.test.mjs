import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, writeFile, rm, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

const skill = process.env.SKILL_UNDER_TEST ? resolve(process.env.SKILL_UNDER_TEST)
  : fileURLToPath(new URL('../openclaw/hog-gateway-tools/', import.meta.url));
const cli = join(skill, 'cli.mjs');
const { GeneralMcpClient } = await import(pathToFileURL(join(skill, 'mcp-client.mjs')));
const capabilities = ['quant_data_sources', 'quant_data_demands', 'quant_data_prepare', 'quant_data_check', 'quant_data_read', 'quant_data_refresh', 'quant_data_pause', 'quant_catalog', 'quant_execute', 'quant_run_start', 'quant_session_start', 'quant_session_feed', 'quant_session_batches', 'quant_execution_accounts', 'quant_execution_bind', 'quant_execution_submit', 'quant_execution_reconcile', 'quant_execution_signals', 'quant_execution_native_events', 'quant_runs_list', 'quant_run_get', 'quant_run_reconcile', 'quant_run_cancel', 'quant_events_read', 'quant_datasets_list', 'quant_dataset_get', 'quant_dataset_create', 'quant_artifact_read', 'quant_strategies_list', 'quant_strategy_save', 'quant_strategy_generate', 'quant_qlib_research', 'quant_generation_get', 'quant_generation_review', 'quant_future_analysis'];

async function fixture(callback, discover = data => data) {
  const dir = await mkdtemp(join(tmpdir(), 'gateway-quant-cli-'));
  const requests = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString());
    requests.push({ body, auth: req.headers.authorization, url: req.url });
    const name = body.params.name;
    const args = body.params.arguments ?? {};
    const denied = args.deny || (name === 'quant_discover' && args.capability && !capabilities.includes(args.capability));
    const discovery = args.capability
      ? { capability: { id: args.capability, requestTimeoutMs: ['quant_data_prepare', 'quant_data_refresh'].includes(args.capability) ? 150000 : 15000 } }
      : args.view === 'library' ? { source: 'versioned-plugin-catalog', runtimeVerified: false, total: 1, matches: [{ name: 'ROC20' }] }
      : args.guide ? { guide: { id: args.guide, content: 'Gateway-owned current instructions', revision: 'fixture-revision' } }
      : args.providerId ? { installed: true, plugin: { providerId: args.providerId, connected: false }, operations: [] }
      : { defaults: { backtest: 'lean-id' }, plugins: [] };
    const result = denied
      ? { isError: true, content: [{ type: 'text', text: 'FORBIDDEN: operation unavailable or unauthorized' }] }
      : { structuredContent: { data: name === 'quant_discover' ? discover({ discoveryVersion: 1, ...discovery }) : { id: 'run-1', status: 'queued', input: args } } };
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
      assert.equal(requests.at(-2).body.params.name, 'quant_discover');
      assert.deepEqual(requests.at(-2).body.params.arguments, { capability });
    }
    assert.equal(requests.length, 2 * capabilities.length + 1); // One discovery and one execution; no retries.
    for (const request of requests) {
      assert.equal(request.body.method, 'tools/call');
      assert.equal(request.auth, 'Bearer synthetic-quant-token');
      assert.equal(request.url, '/mcp');
    }
  });
});

test('rejects malformed inputs and non-quant names before sending', async () => {
  await fixture(async ({ dir, run, requests }) => {
    const file = join(dir, 'input.json'); await writeFile(file, '{}');
    const cases = [
      ['quant-discover', '--plugin-id'], ['quant-discover', '--include-unavailable=false'],
      ['quant-discover', '--guide', 'quant-factors', '--capability', 'quant_run_start'],
      ['quant-discover', '--guide', 'quant-analytics', '--operation', 'run'],
      ['quant-discover', '--operation', 'backtest'], ['quant-discover', 'unexpected'],
      ['quant-call', 'quant_run_start'], ['quant-call', 'quant_run_start', '--request-file', dir],
      ['quant-call', 'quant_run_start', '--request-file', file, '--user-id', 'different'],
      ['quant-call', 'quant_run_start', '--request-file', file, '--request-file', file],
      ...['llm_request_execute', 'quant_bad-name'].map(name => ['quant-call', name, '--request-file', file]),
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
    assert.equal(requests.length, 2);
    assert.deepEqual(requests.map(item => item.body.params.name), ['quant_discover', 'quant_run_start']);
    assert.ok(requests.every(item => item.url === '/mcp'));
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

test('removes old quant references and preserves the remaining Skill links', async () => {
  assert.deepEqual((await readdir(join(skill, 'references'))).filter(name => /^quant-.*\.md$/.test(name)), []);
  const text = await readFile(join(skill, 'SKILL.md'), 'utf8');
  assert.doesNotMatch(text, /references\/quant-/);
  for (const [, target] of text.matchAll(/\]\(([^)#]+\.md)(?:#[^)]*)?\)/g)) {
    if (/^https?:/.test(target)) continue;
    await readFile(new URL(target, pathToFileURL(join(skill, 'SKILL.md'))));
  }
});

test('discovers requested providers, guides and schemas without rewriting their results', async () => {
  await fixture(async ({ run, requests }) => {
    for (const [args, expected] of [
      [['--provider-id', 'requested-provider', '--operation', 'requested-operation'], { view: 'summary', providerId: 'requested-provider', operation: 'requested-operation' }],
      [['--library', '均线'], { view: 'library', query: '均线' }],
      [['--plugin-id', 'chosen', '--library=SMA'], { view: 'library', query: 'SMA', pluginId: 'chosen' }],
      [['--plugin-id', 'chosen'], { view: 'summary', pluginId: 'chosen' }],
      [['--include-unavailable'], { view: 'summary', includeUnavailable: true }],
      [['--guide', 'quant-workflow'], { guide: 'quant-workflow' }],
      [['--capability', 'quant_future_analysis'], { capability: 'quant_future_analysis' }],
    ]) {
      const result = await run(['quant-discover', ...args]);
      assert.equal(result.code, 0, result.stderr);
      assert.deepEqual(requests.at(-1).body.params.arguments, expected);
      const data = JSON.parse(result.stdout).data;
      if (expected.providerId) assert.equal(data.plugin.providerId, expected.providerId);
      if (expected.guide) assert.equal(data.guide.content, 'Gateway-owned current instructions');
      if (expected.capability) assert.equal(data.capability.id, expected.capability);
    }
    assert.equal(requests.length, 7);
  });
});

test('full strategy preflight returns the Gateway payload without recursive discovery', async () => {
  const data = { strategyFormats: ['source-only'], futureField: { value: '原文' } };
  await fixture(async ({ dir, run, requests }) => {
    const file = join(dir, 'preflight.json');
    await writeFile(file, '{"backtest":false}');
    const reply = await run(['quant-call', 'quant_discover', '--request-file', file]);
    assert.equal(reply.code, 0, reply.stderr);
    assert.deepEqual(JSON.parse(reply.stdout).data, data);
    assert.equal(requests.length, 1);
    assert.deepEqual(requests[0].body.params.arguments, { backtest: false });
  }, () => data);
});

test('invalid discovery version, capability or timeout stops execution before submission', async () => {
  for (const response of [
    {},
    { discoveryVersion: 1, capability: { id: 'quant_other', requestTimeoutMs: 15000 } },
    { discoveryVersion: 1, capability: { id: 'quant_run_start', requestTimeoutMs: 1 } },
  ]) {
    await fixture(async ({ dir, run, requests }) => {
      const file = join(dir, 'input.json');
      await writeFile(file, '{}');
      const reply = await run(['quant-call', 'quant_run_start', '--request-file', file]);
      assert.notEqual(reply.code, 0);
      assert.deepEqual(requests.map(r => r.body.params.name), ['quant_discover']);
    }, () => response);
  }
});

test('searches ready libraries with one optional selector and never executes a plugin', async () => {
  await fixture(async ({ run, requests }) => {
    for (const [args, selector] of [
      [[], {}],
      [['--provider-id', 'qlib'], { providerId: 'qlib' }],
      [['--plugin-id', 'installed-qlib'], { pluginId: 'installed-qlib' }],
    ]) {
      const result = await run(['quant-discover', '--library', 'ROC20', ...args]);
      assert.equal(result.code, 0, result.stderr);
      const { data } = JSON.parse(result.stdout);
      assert.equal(data.runtimeVerified, false);
      assert.deepEqual(data.matches, [{ name: 'ROC20' }]);
      assert.equal(requests.at(-1).body.params.name, 'quant_discover');
      assert.deepEqual(requests.at(-1).body.params.arguments, { view: 'library', query: 'ROC20', ...selector });
    }
    for (const args of [
      ['--library'], ['--library', '  '], ['--library', 'ROC20', '--include-unavailable'],
      ['--library', 'ROC20', '--provider-id', 'qlib', '--operation', 'features'],
      ['--library', 'ROC20', '--provider-id', 'qlib', '--plugin-id', 'installed-qlib'],
      ['--library', 'ROC20', '--guide', 'quant-factors'], ['--library', 'ROC20', '--capability', 'quant_run_start'],
    ]) assert.notEqual((await run(['quant-discover', ...args])).code, 0, args.join(' '));
    assert.equal(requests.length, 3);
  });
});

test('denied management capabilities stop after discovery without executing', async () => {
  await fixture(async ({ dir, run, requests }) => {
    const file = join(dir, 'input.json'); await writeFile(file, '{}');
    const denied = ['quant_data_source_configure', 'quant_plugin_connect', 'quant_plugin_install', 'quant_plugin_configure', 'quant_plugin_enable', 'quant_plugin_disconnect', 'quant_plugin_uninstall', 'quant_execution_create'];
    for (const capability of denied) {
      const result = await run(['quant-call', capability, '--request-file', file]);
      assert.notEqual(result.code, 0);
      assert.match(result.stderr, /FORBIDDEN/);
      assert.deepEqual(requests.at(-1).body.params.arguments, { capability });
    }
    assert.equal(requests.length, denied.length);
    assert.ok(requests.every(item => item.body.params.name === 'quant_discover'));
  });
});


test('reports structured Work content from UTF-8 files and rejects ambiguous inputs before sending', async () => {
  await fixture(async ({ dir, run, requests }) => {
    const file = join(dir, "研究 O'Brien 结果.json");
    const content = JSON.stringify({ analysis: '保留中文与换行\n证据', quant: { runIds: ['completed-run'], strategyVersionIds: ['strategy-version'] } });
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
