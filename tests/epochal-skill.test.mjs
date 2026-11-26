import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { normalizeInstant, parseArgs, buildRequest, callPortal } from '../optional/epochal-skill/scripts/time_portal.mjs';

const instant = '2024-10-06T00:00:00Z';
const now = Date.parse('2026-01-01T00:00:00Z');
const params = { as_of: instant, query: 'forecast evidence' };
const response = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers });

test('UTC, local offset, date-only and explicit Unix units preserve the intended instant', () => {
  assert.equal(normalizeInstant('2024-10-06T08:00:00+08:00', undefined, now), instant);
  assert.equal(normalizeInstant(1728172800, 'seconds', now), instant);
  assert.equal(normalizeInstant('1728172800000', 'milliseconds', now), instant);
  assert.equal(normalizeInstant('2024-10-06', undefined, now), '2024-10-06T23:59:59Z');
  assert.equal(normalizeInstant(0, 'seconds', now), '1970-01-01T00:00:00Z');
  for (const value of ['2024-02-30', '2024-10-06T24:00:00Z', '2024-10-06T00:00:00', '1728172800', '1969-12-31', '2026-01-01T00:00:00Z']) {
    assert.throws(() => normalizeInstant(value, undefined, now));
  }
  assert.throws(() => normalizeInstant(1728172800001, 'milliseconds', now));
});

test('CLI and BOM JSON files preserve filters, reject mixed sources and duplicate arguments', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tmp-epochal-skill-'));
  try {
    const file = join(dir, 'params.json');
    const data = { ...params, domains: ['example.org'], include_text: true, query: 'line one\nline two' };
    writeFileSync(file, '\uFEFF' + JSON.stringify(data));
    assert.deepEqual(parseArgs(['search', '--params-file', file]), { operation: 'search', params: data });
    assert.throws(() => parseArgs(['search', '--params-file', file, '--query', 'x']));
    assert.throws(() => parseArgs(['search', '--as-of', instant, '--as_of', instant]));
    const flat = parseArgs(['search', '--as-of', instant, '--query=test', '--num_results', '3', '--include_text=false']);
    assert.equal(flat.params.num_results, 3);
    assert.equal(flat.params.include_text, false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('request validation prevents ambiguous or unsupported API input', () => {
  for (const extra of [{ num_results: 11 }, { domains: 'example.org' }, { include_text: 'yes' }, { surprise: true }, { published_after: instant }]) {
    assert.throws(() => buildRequest('search', { ...params, ...extra }, now));
  }
  assert.throws(() => buildRequest('fetch', { as_of: instant, url: 'file:///etc/passwd' }, now));
  assert.throws(() => buildRequest('fetch', { as_of: instant, url: 'https://example.org', format: 'page' }, now));
});

test('search and fetch use the same header cutoff, never body as_of, and keep audit metadata', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return response({ as_of: instant, request_id: 'test-id', ...(url.endsWith('/search') ? { results: [] } : { status: 'success', content: 'historical evidence', id: 'capture-id' }) });
  };
  const opts = { apiKey: 'test-key', fetchImpl, now };
  const result = await callPortal('search', params, opts);
  assert.equal(result.request_id, 'test-id');
  await callPortal('fetch', { as_of: instant, url: 'https://example.org' }, opts);
  for (const { url, options } of calls) {
    assert.ok(url.startsWith('https://api.epochal.com/v1/time-portal/'));
    assert.equal(options.headers['Accept-Datetime'], instant);
    assert.equal(options.headers['x-api-key'], 'test-key');
    assert.equal(options.redirect, 'error');
    assert.equal(JSON.parse(options.body).as_of, undefined);
  }
});

test('missing snapshots, mismatched cutoffs and rate limits fail without live fallback or retry', async () => {
  for (const data of [{ results: [] }, { as_of: '2024-10-07T00:00:00Z', results: [] }]) {
    await assert.rejects(callPortal('search', params, { apiKey: 'test', now, fetchImpl: async () => response(data) }), /as_of/);
  }
  await assert.rejects(callPortal('fetch', { as_of: instant, url: 'https://example.org' }, {
    apiKey: 'test', now, fetchImpl: async () => response({ as_of: instant, status: 'error', page_error: { http_status_code: null } }),
  }), /Historical page unavailable/);
  let calls = 0;
  await assert.rejects(callPortal('search', params, {
    apiKey: 'test', now, fetchImpl: async () => {
      calls++;
      return response({ error: { type: 'rate_limit_exceeded', message: 'sensitive' } }, 429, { 'retry-after': '2' });
    },
  }), error => error.details.retry_after === '2' && !error.message.includes('sensitive'));
  assert.equal(calls, 1);
  await assert.rejects(callPortal('search', params, { apiKey: '', now, fetchImpl: () => assert.fail('No network without key') }), /EPOCHAL_API_KEY/);
});

test('CLI help runs offline and package, frontmatter and manifest versions agree', () => {
  const root = new URL('../optional/epochal-skill/', import.meta.url);
  const script = new URL('scripts/time_portal.mjs', root);
  const help = spawnSync(process.execPath, [script.pathname, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /EPOCHAL_API_KEY/);
  const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
  const skill = readFileSync(new URL('SKILL.md', root), 'utf8');
  const manifest = JSON.parse(readFileSync(new URL('../optional/version.json', import.meta.url), 'utf8'));
  assert.equal(skill.match(/^version: (.+)$/m)[1], pkg.version);
  assert.equal(manifest[pkg.name], pkg.version);
});
