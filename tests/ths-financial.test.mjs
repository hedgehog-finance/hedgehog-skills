import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../optional/ThsFinancial/scripts/call_api.mjs';
import { parseQuery } from '../optional/ThsFinancial/scripts/input.mjs';
import { planOutput, savePrivate } from '../optional/ThsFinancial/scripts/output.mjs';
import facts from '../optional/ThsFinancial/scripts/artifact-file-facts.cjs';

const skill = new URL('../optional/ThsFinancial/', import.meta.url);
const key = 'fixture-only-test-secret';
const search = ['--api', 'meta.tickers.search', '--q', '平安 &limit=8', '--limit=1'];
const success = data => Response.json({ code: 0, data, request_id: 'abc-123' });
const parquet = Buffer.from('PAR1fixture\x07\x00\x00\x00PAR1');

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'tmp-ThsFinancial-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const env = { HOGAGENT_SYSTEM_DIR: root, HITHINK_FINANCE_API_KEY: key };
  const fetchImpl = async () => { throw new Error('Unexpected request'); };
  return { root, env, fetchImpl };
}

test('ThsFinancial is discoverable by its exact English and Chinese names and documents 115 public operations', async t => {
  const opts = fixture(t);
  const header = readFileSync(new URL('SKILL.md', skill), 'utf8').split('---')[1];
  assert.match(header, /^name: ThsFinancial$/m);
  assert.match(header, /description:[^]*同花顺金融数据/);
  const list = await run(['--list'], opts);
  const domains = {};
  for (const { id } of list) {
    const domain = id.split('.')[0];
    domains[domain] = (domains[domain] ?? 0) + 1;
    const route = await run(['--describe', id], opts);
    assert.equal(route.path, '/api/' + id.replaceAll('.', '/'));
    assert.match(route.docs, /^https:\/\/github\.com\/Hithink-Tech-Org\/Financial-API\/blob\/main\/docs\/api\//);
    assert.ok(!Object.hasOwn(route.params, 'url'));
  }
  assert.deepEqual(domains, {
    meta: 2, 'a-share': 34, 'hk-share': 3, 'a-share-index': 5, fund: 34,
    futures: 20, options: 6, news: 8, dump: 3,
  });
  assert.equal((await run(['--list', '龙虎榜'], opts))[0].id, 'a-share.special-data.dragon-tiger-list');
});

test('a linked installation can run the offline CLI outside the skill directory', t => {
  const { root } = fixture(t);
  const link = join(root, 'ThsFinancial');
  symlinkSync(fileURLToPath(skill), link, process.platform === 'win32' ? 'junction' : 'dir');
  const child = spawnSync(process.execPath, [join(link, 'scripts', 'call_api.mjs'), '--list', '龙虎榜'],
    { cwd: root, encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr);
  assert.equal(JSON.parse(child.stdout)[0].id, 'a-share.special-data.dragon-tiger-list');
});

test('CLI checks only a dedicated Key and never echoes it, even on malformed configuration', t => {
  const { root, env } = fixture(t);
  const cmd = fileURLToPath(new URL('scripts/call_api.mjs', skill));
  const check = () => spawnSync(process.execPath, [cmd, '--check'], {
    cwd: root, env: { ...process.env, ...env, API_KEY: key, CIWEIAI_API_KEY: key }, encoding: 'utf8',
  });
  env.HITHINK_FINANCE_API_KEY = '';
  const missing = check();
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /fuyao\.aicubes\.cn\/admin\//);
  assert.match(missing.stderr, /HITHINK_FINANCE_API_KEY/);
  assert.ok(!missing.stderr.includes(key));
  env.HITHINK_FINANCE_API_KEY = key;
  assert.deepEqual(JSON.parse(check().stdout), { configured: true, source: 'HITHINK_FINANCE_API_KEY' });
  for (const value of [key + '{', '[]', ...[null, 123, {}, key + '\n'].map(v => JSON.stringify({ ThsFinancial: { 'api-key': v } }))]) {
    writeFileSync(join(root, 'skills_config.json'), value);
    const result = check();
    assert.equal(result.status, 1);
    assert.ok(!(result.stdout + result.stderr).includes(key));
  }
});

test('online verification uses the HogAgent key first and makes one bounded search', async t => {
  const { root, env } = fixture(t);
  for (const field of ['api-key', 'apiKey']) {
    writeFileSync(join(root, 'skills_config.json'), '\uFEFF' + JSON.stringify({ ThsFinancial: { [field]: 'local-credential' } }));
    const calls = [];
    const result = await run(['--verify'], { env, fetchImpl: async (url, options) => {
      calls.push([url, options]);
      return success({ item: [{ thscode: '600519.SH' }] });
    } });
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], 'https://fuyao.aicubes.cn/api/meta/tickers/search?q=600519&limit=1');
    assert.deepEqual(calls[0][1].headers, { 'X-api-key': 'local-credential' });
    assert.equal(calls[0][1].redirect, 'error');
    assert.equal(result.source, 'ThsFinancial.' + field);
    assert.equal(result.verified, true);
    assert.equal(result.matches, 1);
    assert.ok(!JSON.stringify(result).includes('local-credential'));
  }
});

test('queries encode values, preserve null and pagination, and keep long codes and cursors as strings', async t => {
  const { env } = fixture(t);
  let call;
  const data = { item: [{ thscode: '000001.SZ', last_price: null }], total: 40 };
  const reply = await run(search, { env, fetchImpl: async (url, options) => {
    call = { url: new URL(url), options };
    return success(data);
  } });
  assert.deepEqual(Object.fromEntries(call.url.searchParams), { q: '平安 &limit=8', limit: '1' });
  assert.equal(call.options.headers['X-api-key'], key);
  assert.ok(!call.url.href.includes(key));
  assert.deepEqual(reply.data, data);
  const seq = '0012345678901234567';
  assert.equal(parseQuery(['--api', 'news.flash.list', '--seq', seq, '--tag_id', '21103']).params.seq, seq);
});

test('BOM parameter files serialize structured filters once and cannot mix with named fields', t => {
  const { root } = fixture(t);
  const file = join(root, 'tmp-ThsFinancial-中文 空格.json');
  const args = ['--api', 'fund.quota.list', '--params-file', file];
  writeFileSync(file, '\uFEFF' + JSON.stringify({ tab: ['nazhi100'], buy: false }));
  assert.deepEqual(parseQuery(args).params, { tab: '["nazhi100"]', buy: 'false' });
  assert.throws(() => parseQuery([...args, '--buy=true']));
  assert.throws(() => parseQuery(['--api', 'fund.quota.list', '--tab', '["nazhi100"]']));
  for (const value of ['[]', '{', '{"tab":[],"__proto__":{}}', '{"tab":null}']) {
    writeFileSync(file, value);
    assert.throws(() => parseQuery(args));
  }
});

test('invalid operations, dates, intervals, conflicting selectors and oversized batches fail before fetch', async t => {
  const { env } = fixture(t);
  const a = 'a-share.prices.historical-batch';
  const history = ['--api', a, '--interval=1d', '--start=2016-02-29', '--end=2026-02-28'];
  const codes = Array(10).fill('600519.SH').join(',');
  const valid = parseQuery([...history, '--thscodes', codes]);
  assert.equal(+valid.params.start, Date.parse('2016-02-29T00:00:00+08:00'));
  let calls = 0;
  for (const args of [
    ['--api', '../admin'], ['--api', 'a-share.capital-flow.snapshot'], [...search, '--api-key', key],
    [...search, '--url', 'https://invalid.example'], [...search, '--limit=5'], ['--api', 'meta.tickers.search'],
    ['--api', 'a-share.special-data.dragon-tiger-list', '--date', '2025-02-29'],
    ['--api', 'fund.performance.returns', '--thscode=025480.OF', '--thscodes=025480.OF'],
    ['--api', 'a-share.financials.balance-sheets', '--period=annual', '--thscode=600519.SH', '--limit=4', '--start=2025-01-01', '--end=2025-12-31'],
    [...history, '--thscodes', codes + ',600519.SH'], [...history, '--thscodes=600519'],
    [...history.slice(0, -1), '--thscodes=600519.SH', '--end=2026-03-01'],
    ['--api', a, '--thscodes=600519.SH', '--interval=1m', '--start=2025-01-01', '--end=2025-01-03'],
    ['--api', 'futures.prices.daily', '--thscode=CU2601.SHF', '--start=2025-01-01'],
  ]) await assert.rejects(run(args, { env, fetchImpl: async () => { calls++; } }));
  assert.equal(calls, 0);
});

test('HTTP errors, business errors, raw network exceptions and credential echoes are safe', async t => {
  const { env } = fixture(t);
  for (const [status, code, message, hint] of [
    [200, 2004, key, /未获该接口授权/], [403, 2003, key, /检查 Key/], [200, 3002, key, /尚未就绪/],
    [429, 4001, 'daily_limited', /今日额度/], [200, 4001, 'rate_limited', /等待 5 秒/],
    [200, 0, key, /异常/], [200, '0', key, /异常/], [500, 0, key, /暂不可用/],
  ]) {
    const fetchImpl = async () => Response.json({ code, message, request_id: key, data: null },
      { status, headers: { 'retry-after': '5' } });
    await assert.rejects(run(search, { env, fetchImpl }), err => hint.test(err.message) && !err.message.includes(key));
  }
  for (const fetchImpl of [async () => { throw new Error(key); }, async () => new Response(key), async () => success({ value: key })]) {
    await assert.rejects(run(search, { env, fetchImpl }), err => !err.message.includes(key));
  }
});

test('multi-security results are private, record missing groups separately from empty groups, and never overwrite', async t => {
  const { root, env } = fixture(t);
  const args = ['--api', 'a-share.prices.historical-batch', '--thscodes', '600519.SH,000001.SZ,600000.SH',
    '--interval=1d', '--adjust=none', '--start=2025-01-02', '--end=2025-01-03', '--artifact-root', root];
  const data = { interval: '1d', adjust: 'none', item: [
    { thscode: '600519.SH', item: [{ close_price: 1 }] }, { thscode: '000001.SZ', item: [], timestamp: null },
  ] };
  const opts = { env, fetchImpl: async () => success(data) };
  const result = await run(args, opts);
  assert.equal(result.rows, 1);
  assert.deepEqual(result.missing, ['600000.SH']);
  assert.ok(!result.data);
  assert.deepEqual(JSON.parse(readFileSync(result.file)), data);
  if (process.platform !== 'win32') assert.equal(statSync(result.file).mode & 0o777, 0o600);
  const origin = facts.readFileOrigin(root, result.file.slice(root.length + 1), facts.fingerprintFile(result.file));
  assert.equal(origin.locator, 'https://fuyao.aicubes.cn/api/a-share/prices/historical-batch');
  await assert.rejects(run([...args, '--out', result.file], opts), /已存在/);
  await assert.rejects(run([...args, '--out', '../escape.json'], opts));
  assert.deepEqual(JSON.parse(readFileSync(result.file)), data);
});

test('signed downloads stay private, have no API header, and reject bad targets, expiry and truncated files', async t => {
  const { root, env } = fixture(t);
  const args = ['--api', 'dump.market-dumps.daily-k-10d.download-url', '--dir', root];
  const href = 'https://fixture.s3.amazonaws.com/path?X-Amz-Signature=secret-ticket';
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return calls.length === 1 ? success({ presigned_url: href }) : new Response(parquet);
  };
  const result = await run(args, { env, fetchImpl });
  assert.equal(calls[1].url, href);
  assert.equal(calls[1].options.headers, undefined);
  assert.equal(calls[1].options.redirect, 'error');
  assert.ok(!JSON.stringify(result).includes('secret-ticket'));
  assert.deepEqual(readFileSync(result.file), parquet);
  for (const target of [href, 'https://amazonaws.com.example.invalid/secret-ticket', href.replace('https:', 'http:'),
    href + '&X-Amz-Date=20200101T000000Z&X-Amz-Expires=300']) {
    let count = 0;
    const fetchBad = async () => ++count === 1 ? success({ presigned_url: target }) : new Response('truncated');
    await assert.rejects(run(args, { env, fetchImpl: fetchBad }), err => !err.message.includes('secret-ticket'));
    assert.equal(count, target === href ? 2 : 1);
  }
  assert.equal(readdirSync(root).length, 1);
  assert.ok(existsSync(result.file));
});

test('a selected directory bounds output names and cannot be bypassed through linked subdirectories', async t => {
  const { env, root } = fixture(t);
  const dir = join(root, 'results');
  mkdirSync(dir);
  symlinkSync(root, join(dir, 'outside'), process.platform === 'win32' ? 'junction' : 'dir');
  let calls = 0;
  const fetchImpl = async () => { calls++; return success({ item: [] }); };
  for (const out of ['../one.json', join(root, 'two.json'), 'outside/three.json']) {
    await assert.rejects(run([...search, '--dir', dir, '--out', out], { env, fetchImpl }));
  }
  assert.equal(calls, 0);
  const result = await run([...search, '--dir', dir, '--out', 'nested/data.json'], { env, fetchImpl });
  assert.ok(existsSync(result.file));
});

test('rechecks output containment after receiving data, before creating directories', async t => {
  const { root, env } = fixture(t);
  const workspace = join(root, 'workspace');
  mkdirSync(workspace);
  const fetchImpl = async () => {
    symlinkSync(root, join(workspace, 'switch'), process.platform === 'win32' ? 'junction' : 'dir');
    return success({ item: [] });
  };
  await assert.rejects(run([...search, '--artifact-root', workspace, '--out', 'switch/folder/data.json'], { env, fetchImpl }));
  assert.ok(!existsSync(join(root, 'folder')));
});

test('partial exports never become final files and a concurrent writer keeps its own result', async t => {
  const { root } = fixture(t);
  const file = join(root, 'prices.json');
  const output = planOutput({ dir: root, out: 'prices.json' }, false);
  let visible;
  await assert.rejects(savePrivate(output, async handle => {
    await handle.writeFile('partial');
    visible = existsSync(file);
    throw new Error('interrupted');
  }));
  assert.equal(visible, false);
  assert.deepEqual(readdirSync(root), []);
  await assert.rejects(savePrivate(output, async handle => {
    await handle.writeFile('first');
    writeFileSync(file, 'second', { flag: 'wx' });
  }));
  assert.equal(readFileSync(file, 'utf8'), 'second');
  assert.deepEqual(readdirSync(root), ['prices.json']);
});

test('rejects echoed keys even when JSON-escaped or embedded in a download ticket', async t => {
  const { env, root } = fixture(t);
  env.HITHINK_FINANCE_API_KEY = 'fixture"key\\part';
  const secret = env.HITHINK_FINANCE_API_KEY;
  const opts = { env, fetchImpl: async () => success({ item: [{ note: secret }] }) };
  await assert.rejects(run([...search, '--dir', root], opts), err => !err.message.includes(secret));
  let calls = 0;
  const fetchImpl = async () => ++calls === 1
    ? success({ presigned_url: 'https://fixture.s3.amazonaws.com/data?X-Amz-Signature=' + encodeURIComponent(secret) })
    : new Response(parquet);
  await assert.rejects(run(['--api', 'dump.market-dumps.daily-k.download-url', '--dir', root], { env, fetchImpl }));
  assert.equal(calls, 1);
  assert.deepEqual(readdirSync(root), []);
});

test('invalid UTF-8, unsafe JSON numbers and embedded signed links cannot silently become saved data', async t => {
  const { root, env } = fixture(t);
  for (const value of ['9007199254740993', '1e400', '"https://fixture.s3.amazonaws.com/?X-Amz-Signature=private"']) {
    const fetchImpl = async () => new Response('{"code":0,"data":{"value":' + value + '}}');
    await assert.rejects(run([...search, '--dir', root], { env, fetchImpl }));
  }
  const body = Buffer.from('{"code":0,"data":{"value":"!"}}');
  body[body.indexOf('!')] = 0xff;
  await assert.rejects(run([...search, '--dir', root], { env, fetchImpl: async () => new Response(body) }));
  assert.deepEqual(readdirSync(root), []);
});

test('malformed Parquet footer and incomplete transfers leave no export', async t => {
  const { root, env } = fixture(t);
  const args = ['--api', 'dump.market-dumps.daily-k.download-url', '--dir', root];
  for (const reply of [new Response('PAR1invalidPAR1'), new Response(parquet, { headers: { 'content-length': '1024' } })]) {
    const fetchImpl = async url => url.includes('fuyao.aicubes.cn')
      ? success({ presigned_url: 'https://fixture.s3.amazonaws.com/data?X-Amz-Signature=test' }) : reply;
    await assert.rejects(run(args, { env, fetchImpl }));
  }
  assert.deepEqual(readdirSync(root), []);
});

test('batch summaries reject wrong symbols, double counts, malformed groups and mismatched price conventions', async t => {
  const { root, env } = fixture(t);
  const args = ['--api', 'a-share.prices.historical-batch', '--thscodes=600519.SH', '--interval=1d',
    '--start=2025-01-02', '--end=2025-01-03', '--adjust=none', '--dir', root];
  const group = { thscode: '600519.SH', item: [] };
  for (const patch of [
    { item: [group, group] }, { item: [{ ...group, thscode: '000001.SZ' }] },
    { item: [{ thscode: group.thscode, item: 'oops' }] }, { item: null },
    { interval: '1mo' }, { adjust: 'forward' },
  ]) {
    const fetchImpl = async () => success({ interval: '1d', adjust: 'none', item: [group], ...patch });
    await assert.rejects(run(args, { env, fetchImpl }));
  }
  assert.deepEqual(readdirSync(root), []);
});

test('index lookback uses the Shanghai query date, including a leap day, separately from ETF span', () => {
  const now = Date.parse('2024-02-28T16:00:00Z');
  const args = ['--api', 'a-share-index.prices.historical', '--thscode=000001.SH', '--interval=1d', '--end=2019-03-01'];
  assert.throws(() => parseQuery([...args, '--start=2019-02-27'], now));
  assert.doesNotThrow(() => parseQuery([...args, '--start=2019-02-28'], now));
  assert.doesNotThrow(() => parseQuery(['--api', 'fund.market.historical', '--thscode=510300.SH',
    '--start=2019-02-27', '--end=2019-03-01'], now));
});

test('invalid paging limits, integer syntax, dates and flash cursors are rejected locally', () => {
  for (const args of [
    ['meta.tickers.list', '--limit=2.0'],
    ['a-share.special-data.limit-up-pool', '--size=201'],
    ['a-share.special-data.auction-stock-opportunities', '--size=21'],
    ['a-share.special-data.dragon-tiger-stock-institution', '--thscode=600519.SH', '--range_days=2'],
    ['news.stock.timeline-list', '--thscode=600519.SH', '--offset=first', '--size=101'],
    ['news.flash.list', '--tag_id=21103', '--seq=abc'],
    ['news.flash.refresh', '--tag_id=21103', '--seq=123', '--create_time_ms=1767196800123'],
    ['a-share.prices.historical', '--thscode=600519.SH', '--interval=1d', '--start=20250102', '--end=20250103'],
  ]) assert.throws(() => parseQuery(['--api', ...args]), args.join(' '));
});

test('trading calendar checks Shanghai midnight, order, date consistency and the one-year window', async t => {
  const { env } = fixture(t);
  const day = 86400000;
  const today = Math.floor((Date.now() + 28800000) / day) * day - 28800000;
  const entry = ms => ({ date_ms: ms, date: new Date(ms + 28800000).toISOString().slice(0, 10).replaceAll('-', '') });
  const recent = entry(today - 4 * day);
  const query = item => run(['--api', 'a-share.calendar.trading-days'], { env, fetchImpl: async () => success({ item }) });
  assert.equal((await query([recent])).rows, 1);
  for (const item of [[], [recent, recent], [recent, entry(today - 5 * day)], [{ ...recent, date: entry(today).date }],
    [entry(today - 367 * day)], [entry(today + day)], [entry(today - 1)]]) await assert.rejects(query(item));
});
