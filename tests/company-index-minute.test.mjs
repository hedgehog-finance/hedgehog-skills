import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import * as fs from 'node:fs';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { runInNewContext } from 'node:vm';

const symbol = '000001.SZ';
const date = '2024-04-01';
const point = (time, vol = 1, amount = 1, freq = '5MIN') => ({
  stock_code: symbol, trade_time: date + 'T' + time + ':00', freq, open: 10, close: 10, high: 11, low: 9, vol, amount,
});
const sequence = (start, size) => Array.from({ length: size }, (_, index) => {
  const minutes = start + (index + 1) * 5;
  const clock = [Math.floor(minutes / 60), minutes % 60].map(v => String(v).padStart(2, '0')).join(':');
  return index ? point(clock) : point(clock, 1.53, 1.53153);
});

function setup(platform, replies, argv = [], files = fs) {
  const requests = [];
  const http = { request(url, options, onResponse) {
    requests.push(new URL(url));
    const req = new EventEmitter();
    req.setTimeout = () => {};
    req.end = () => {
      const { status = 200, items = [], ...meta } = replies.shift();
      const body = JSON.stringify({ code: status, data: {
        unit_version: 'v2', vol_unit: '手', amount_unit: '千元',
        db_source: url.searchParams.get('freq') === '5MIN' ? 'stock_minute_5min_latest' : 'stock_minute_latest',
        items, total: items.length, ...meta,
      } });
      const res = Object.assign(new EventEmitter(), { statusCode: status, headers: { 'content-type': 'application/json' } });
      onResponse(res);
      res.emit('data', Buffer.from(body));
      res.emit('end');
    };
    return req;
  } };
  const modules = { http, https: http, path, fs: files, os: { homedir: () => '/fixture' },
    'node:crypto': { createHash },
    '../package.json': createRequire(import.meta.url)('../' + platform + '/hedgehog-company-index-data/package.json'),
    './artifact-file-facts.cjs': createRequire(import.meta.url)('../' + platform + '/hedgehog-company-index-data/scripts/artifact-file-facts.cjs') };
  const context = { URL, Buffer, process: { argv: ['node', 'call_api.js', ...argv], env: { API_BASE_URL: 'https://fixture.invalid/api/data', CIWEIAI_API_KEY: 'fixture' } },
    module: { exports: {} }, require(name) {
      if (!Object.hasOwn(modules, name)) throw Error('Unexpected dependency ' + name);
      return modules[name];
    } };
  const script = new URL('../' + platform + '/hedgehog-company-index-data/scripts/call_api.js', import.meta.url);
  runInNewContext(readFileSync(script, 'utf8'), context);
  const run = (freq, params = {}) => context.module.exports.callApi('queryStockMinute',
    { stock_code: symbol, trade_date: date, freq, ...params });
  return { run, requests, main: context.main };
}

for (const platform of ['hogagent', 'openclaw', 'hermes']) {
  test(platform + ' distinguishes Tencent native units from both Hedgehog v2 frequencies', () => {
    const doc = readFileSync(new URL('../' + platform + '/a-stock-data/SKILL.md', import.meta.url), 'utf8');
    assert.match(doc, /科创板股票为股，其余股票为手/);
    assert.match(doc, /日线和分钟线均为手/);
    assert.match(doc, /日线和分钟线均为千元/);
    assert.doesNotMatch(doc, /日线为手，分钟线为股|日线为千元，分钟线为元/);
  });

  test(platform + ' binds saved minute units to the exact JSON without changing rows or empty results', async t => {
    const dir = fs.mkdtempSync(path.join(tmpdir(), 'stock-minute-export-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const save = (responses, extra, api = 'queryStockMinute') => setup(platform, responses,
      ['--api', api, '--dir', dir, '--stock_code', symbol, ...(api === 'queryStockMinute'
        ? ['--freq', '5MIN', '--trade_date', date, '--fields', 'amount'] : []), ...extra]);
    const read = f => JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
    const verify = (f, data) => {
      assert.deepEqual(read(f), data);
      assert.deepEqual(read(f + '.units'), {
        skill: 'hedgehog-company-index-data', skill_version: '2.0.0', unit_version: 'v2',
        vol_unit: '手', amount_unit: '千元',
        sha256: createHash('sha256').update(readFileSync(path.join(dir, f))).digest('hex'),
      });
    };
    await save([{ status: 409 }, { unit_version: 'v1', vol_unit: '股', amount_unit: '元',
      items: [point('09:35', 29, 1001)] }], ['--out', 'explicit.json']).main();
    verify('explicit.json', [{ amount: 1.001 }]);
    await save([{ items: [point('09:35', 0.29, 1.001)] }], ['--artifact-root', dir]).main();
    verify(fs.readdirSync(dir).find(name => /^data-.*\.json$/.test(name)), [{ amount: 1.001 }]);
    const origins = '.hedgehog/artifact-origins/';
    const note = read(origins + fs.readdirSync(path.join(dir, origins))[0]);
    assert.match(note.origin.title, /unit_version=v2.*手.*千元/);
    await save([{}], ['--out', 'empty.json']).main();
    verify('empty.json', null);
    fs.writeFileSync(path.join(dir, 'old.json.units'), 'original');
    const occupied = save([], ['--out', 'old.json']);
    await assert.rejects(occupied.main(), /already exists/);
    assert.equal(occupied.requests.length, 0);
    assert.equal(readFileSync(path.join(dir, 'old.json.units'), 'utf8'), 'original');
    assert.equal(fs.existsSync(path.join(dir, 'old.json')), false);
    await assert.rejects(save([{}], ['--out', 'explicit.json']).main(), /already exists/);
    verify('explicit.json', [{ amount: 1.001 }]);
    // Simulate a concurrent writer winning the data file after we reserve the companion.
    const raced = path.join(dir, 'raced.json');
    const race = setup(platform, [{}], ['--api', 'queryStockMinute', '--dir', dir,
      '--stock_code', symbol, '--trade_date', date, '--out', 'raced.json'], {
      ...fs, writeFileSync(file, content, options) {
        if (file === raced) fs.writeFileSync(file, 'winner', { flag: 'wx' });
        fs.writeFileSync(file, content, options);
      },
    });
    await assert.rejects(race.main(), { code: 'EEXIST' });
    assert.equal(readFileSync(raced, 'utf8'), 'winner');
    assert.equal(fs.existsSync(raced + '.units'), false);
    await save([{}], ['--out', 'daily.json'], 'queryStockDaily').main();
    assert.equal(fs.existsSync(path.join(dir, 'daily.json.units')), false);
  });

  test(platform + ' validates native minute pages before clipping fields and preserves source precision', async () => {
    const item = point('09:31', 854.98, 907.60475, '1MIN');
    const { run, requests } = setup(platform, [{ items: [item] }, { items: [point('09:35', 0, 0)] }, {}]);
    const [row] = await run('1MIN', { fields: 'vol,amount' });
    assert.deepEqual({ ...row }, { vol: 854.98, amount: 907.60475 });
    assert.equal((await run('5MIN'))[0].vol, 0);
    assert.equal(await run('5MIN'), null);
    assert.ok(requests.every(url => url.searchParams.get('unit_version') === 'v2'));
    await assert.rejects(run('5MIN', { unit_version: 'v1' }));
    assert.equal(requests.length, 3);
  });

  test(platform + ' preserves cents across 6/12 bars, lunch, an incomplete live bucket and truncated oldest bucket', async () => {
    const rows = [...sequence(570, 6), ...sequence(780, 2)].reverse();
    const { run, requests } = setup(platform, [
      { items: rows }, { items: sequence(570, 12).reverse() }, { items: sequence(570, 6).slice(1) },
    ]);
    const bars = await run('30MIN');
    assert.equal(bars.length, 2);
    assert.equal(bars[0].trade_time, date + 'T13:30:00');
    assert.equal(bars[0].amount, 2.53153);
    assert.equal(bars[1].amount, 6.53153);
    assert.equal(bars[1].vol, 6.53);
    const [hour] = await run('1H', { fields: 'freq,amount' });
    assert.deepEqual({ ...hour }, { freq: '1H', amount: 12.53153 });
    const truncated = await run('30MIN');
    assert.equal(truncated, null);
    assert.ok(requests.every(url => url.searchParams.get('freq') === '5MIN'));
  });

  test(platform + ' permits one 409 negotiation and fails closed for malformed sources and units', async () => {
    const { run, requests } = setup(platform, [
      { status: 409 }, { unit_version: 'v1', vol_unit: '股', amount_unit: '元', items: [point('09:35', 153, 1531.53), point('09:40', 100, 1001.07)] },
      { amount_unit: '元' }, { unit_version: null }, { db_source: 'unknown' }, { items: [point('09:35', 1, null)] },
      { status: 502 }, { status: 409 }, { status: 409 },
    ]);
    const [row, next] = await run('5MIN');
    assert.equal(row.vol, 1.53);
    assert.equal(row.amount, 1.53153);
    assert.equal(next.amount, 1.00107);
    assert.deepEqual(requests.map(url => url.searchParams.get('unit_version')), ['v2', 'v1']);
    for (let i = 0; i < 3; i++) await assert.rejects(run('5MIN'), /单位不匹配/);
    await assert.rejects(run('5MIN'), /量额无效/);
    await assert.rejects(run('5MIN'), /HTTP 502/);
    await assert.rejects(run('5MIN'), /HTTP 409/);
    assert.equal(requests.length, 9);
  });
}
