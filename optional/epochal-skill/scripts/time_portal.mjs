import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const HELP = `Epochal historical evidence (Node.js 18+; EPOCHAL_API_KEY required)
  time_portal.mjs search --as-of <timestamp> --query <text> [--num_results 1..10]
  time_portal.mjs fetch --as-of <timestamp> --url <url> [--max_characters 1..1000000]
  time_portal.mjs <search|fetch> --params-file <UTF-8 JSON file>
Use RFC3339 with timezone, YYYY-MM-DD (end of UTC day), or Unix time with
--timestamp-unit seconds|milliseconds. File keys: as_of, timestamp_unit.
Search also accepts domains, exclude_domains, languages, categories (arrays via
file), published_after, include_text. Fetch supports only structured JSON.
File and named arguments cannot be combined. No automatic retries.`;

export function normalizeInstant(value, unit, now = Date.now()) {
  let ms;
  if (unit !== undefined) {
    if (!['seconds', 'milliseconds'].includes(unit) || !/^\d+$/.test(String(value))) {
      throw new Error('Unix timestamps require a nonnegative integer and seconds|milliseconds unit');
    }
    const n = Number(value);
    if (!Number.isSafeInteger(n)) throw new Error('Unix timestamp exceeds safe integer range');
    ms = unit === 'seconds' ? n * 1000 : n;
  } else {
    if (typeof value !== 'string') throw new Error('as_of needs an explicit timezone or Unix timestamp_unit');
    let text = value;
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) text += 'T23:59:59Z';
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(Z|[+-]\d{2}:\d{2})$/.test(text)) {
      throw new Error('Use an RFC3339 timestamp with timezone and whole seconds, or YYYY-MM-DD');
    }
    const date = text.slice(0, 10);
    const calendar = new Date(`${date}T00:00:00Z`);
    if (!Number.isFinite(calendar.getTime()) || calendar.toISOString().slice(0, 10) !== date ||
        Number(text.slice(11, 13)) > 23 || Number(text.slice(14, 16)) > 59 || Number(text.slice(17, 19)) > 59) {
      throw new Error('Invalid calendar date or time');
    }
    ms = Date.parse(text);
  }
  if (!Number.isFinite(ms) || ms < 0 || ms >= now || ms % 1000 !== 0) {
    throw new Error('as_of must be at/after 1970, strictly in the past, and at whole-second precision');
  }
  return new Date(ms).toISOString().replace('.000Z', 'Z');
}

export function parseArgs(args) {
  const [operation, ...rest] = args;
  if (!['search', 'fetch'].includes(operation)) throw new Error('Expected search or fetch; use --help');
  const values = Object.create(null);
  for (let i = 0; i < rest.length; i++) {
    const match = /^--([a-z_-]+)(?:=(.*))?$/.exec(rest[i]);
    if (!match) throw new Error('Expected --name value or --name=value');
    const key = ({ 'as-of': 'as_of', 'timestamp-unit': 'timestamp_unit' })[match[1]] || match[1];
    if (Object.hasOwn(values, key)) throw new Error(`Duplicate parameter: ${key}`);
    const value = match[2] ?? rest[++i];
    if (!value || value.startsWith('--') || /[\r\n]/.test(value)) throw new Error(`Missing or multiline value: ${key}; use a parameter file`);
    values[key] = ['num_results', 'max_characters'].includes(key) ? Number(value) :
      key === 'include_text' && ['true', 'false'].includes(value) ? value === 'true' : value;
  }
  if (Object.hasOwn(values, 'params-file')) {
    if (Object.keys(values).length !== 1) throw new Error('File and named parameters cannot be combined');
    const params = JSON.parse(readFileSync(values['params-file'], 'utf8').replace(/^\uFEFF/, ''));
    if (!params || Array.isArray(params) || typeof params !== 'object') throw new Error('Parameter file must contain an object');
    return { operation, params };
  }
  return { operation, params: values };
}

export function buildRequest(operation, params, now = Date.now()) {
  const allowed = operation === 'search'
    ? ['query', 'num_results', 'domains', 'exclude_domains', 'languages', 'categories', 'published_after', 'include_text']
    : operation === 'fetch' ? ['url', 'max_characters', 'format'] : null;
  if (!allowed) throw new Error('Unsupported operation');
  const { as_of, timestamp_unit, ...body } = params;
  const instant = normalizeInstant(as_of, timestamp_unit, now);
  for (const key of Object.keys(body)) if (!allowed.includes(key)) throw new Error(`Unknown parameter: ${key}`);
  if (operation === 'search') {
    if (typeof body.query !== 'string' || !body.query.trim() || [...body.query].length > 1000) throw new Error('query must contain 1..1000 characters');
    for (const key of ['domains', 'exclude_domains', 'languages', 'categories']) {
      if (body[key] !== undefined && (!Array.isArray(body[key]) || body[key].some(v => typeof v !== 'string' || !v.trim()))) throw new Error(`${key} must be a string array; use a parameter file`);
    }
    if ((body.domains?.length || 0) + (body.exclude_domains?.length || 0) > 200 || (body.languages?.length || 0) > 8) throw new Error('Too many domain or language filters');
    if (body.include_text !== undefined && typeof body.include_text !== 'boolean') throw new Error('include_text must be boolean');
    if (body.published_after !== undefined) body.published_after = normalizeInstant(body.published_after, undefined, Date.parse(instant));
  } else {
    let url;
    try { url = new URL(body.url); } catch { throw new Error('url must be an absolute HTTP(S) URL'); }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || (url.port && !['80', '443'].includes(url.port))) throw new Error('Unsupported URL protocol, credentials, or port');
    if (body.format !== undefined && body.format !== 'structured') throw new Error('Only structured format is supported');
    body.format = 'structured';
  }
  for (const [key, max] of [['num_results', 10], ['max_characters', 1000000]]) {
    if (body[key] !== undefined && (!Number.isInteger(body[key]) || body[key] < 1 || body[key] > max)) throw new Error(`${key} must be an integer in 1..${max}`);
  }
  return { instant, body };
}

export async function callPortal(operation, params, { apiKey = process.env.EPOCHAL_API_KEY, fetchImpl = globalThis.fetch, now = Date.now() } = {}) {
  const { instant, body } = buildRequest(operation, params, now);
  if (typeof apiKey !== 'string' || !apiKey.trim() || /[\0\r\n]/.test(apiKey)) throw new Error('Set a valid EPOCHAL_API_KEY environment variable');
  let response, data;
  try {
    response = await fetchImpl(`https://api.epochal.com/v1/time-portal/${operation}`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60000),
      headers: { 'x-api-key': apiKey.trim(), 'Accept-Datetime': instant, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    data = await response.json();
  } catch { throw new Error('Epochal network, timeout, redirect, or non-JSON response error'); }
  if (!response.ok) {
    // Do not echo remote messages or request headers: they may contain credentials.
    const type = /^[a-z_]+$/.test(data?.error?.type) ? data.error.type : 'api_error';
    const retryAfter = response.headers.get('retry-after');
    const error = new Error(`Epochal HTTP ${response.status}: ${type}`);
    error.details = { http_status: response.status, type, retry_after: retryAfter };
    throw error;
  }
  if (typeof data?.as_of !== 'string' || Date.parse(data.as_of) !== Date.parse(instant)) throw new Error('Response as_of missing or mismatched; reject evidence');
  if (operation === 'search' && !Array.isArray(data.results)) throw new Error('Malformed search response');
  if (operation === 'fetch' && data.status !== 'success') {
    const error = new Error('Historical page unavailable; keep the same as_of and choose another source');
    error.details = data;
    throw error;
  }
  return data;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.slice(2).includes('--help')) console.log(HELP);
    else {
      const { operation, params } = parseArgs(process.argv.slice(2));
      console.log(JSON.stringify(await callPortal(operation, params), null, 2));
    }
  } catch (error) {
    console.error(JSON.stringify({ status: 'error', message: error.message, details: error.details }));
    process.exitCode = 1;
  }
}
