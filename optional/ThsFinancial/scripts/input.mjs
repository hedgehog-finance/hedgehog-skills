import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { catalog } from './catalog.mjs';

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function readObject(file, config = false) {
  try {
    const info = statSync(file);
    if (info.isFile() && info.size <= 1024 * 1024) {
      const value = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      if (isObject(value)) return value;
    }
  } catch (error) {
    if (config && error.code === 'ENOENT') return {};
    // JSON parse errors can include excerpts containing a credential.
  }
  throw new Error((config ? 'skills_config.json' : '--params-file') + ' 应为可读的 UTF-8 JSON 对象文件，最大 1 MiB。');
}

export function credentials(env = process.env) {
  const root = env.HOGAGENT_SYSTEM_DIR || join(homedir(), '.hogagent');
  const entry = readObject(join(root, 'skills_config.json'), true).ThsFinancial;
  if (entry !== undefined && !isObject(entry)) throw new Error('skills_config.json 中的 ThsFinancial 应是对象。');
  for (const [source, value] of [
    ['ThsFinancial.api-key', entry?.['api-key']],
    ['ThsFinancial.apiKey', entry?.apiKey],
    ['HITHINK_FINANCE_API_KEY', env.HITHINK_FINANCE_API_KEY],
  ]) {
    if (value === undefined || value === '') continue;
    if (typeof value !== 'string' || !/^[\x21-\x7e]{1,10000}$/.test(value)) {
      throw new Error(source + ' 必须是无空格、无换行的 API Key 字符串。');
    }
    return { source, key: value };
  }
  throw new Error('请在 https://fuyao.aicubes.cn/admin/ 获取同花顺 API Key，在 HogAgent 的 ThsFinancial 设置中保存或配置 HITHINK_FINANCE_API_KEY。请勿在聊天中发送 Key。');
}

export function routeFor(id) {
  const route = catalog.get(id);
  if (!route) throw new Error('请用 --list 查找接口，再用 --api 指定完整操作名。');
  return route;
}

export function parseQuery(argv, now = Date.now()) {
  const args = Object.create(null);
  for (let i = 0; i < argv.length; i++) {
    const match = /^--([\w-]+)(?:=(.*))?$/.exec(argv[i]);
    if (!match || Object.hasOwn(args, match[1])) throw new Error('参数格式错误或重复，请使用 --字段 值。');
    const value = match[2] ?? argv[++i];
    if (!value?.trim() || value.startsWith('--') || /[\r\n]/.test(value)) {
      throw new Error('命名参数必须是非空单行值，复杂参数请使用 --params-file。');
    }
    args[match[1]] = value;
  }
  const { api, dir, out, 'artifact-root': root, 'params-file': file, ...flat } = args;
  const route = routeFor(api);
  if (file && Object.keys(flat).length) throw new Error('--params-file 不能与业务参数混用。');
  const input = file ? readObject(file) : flat;
  const url = new URL(route.path, 'https://fuyao.aicubes.cn');
  for (const name of Object.keys(input)) {
    if (!Object.hasOwn(route.params, name)) throw new Error('接口不支持该参数，请用 --describe ' + api + ' 查看。');
  }
  for (const [name, rule] of Object.entries(route.params)) {
    if (!Object.hasOwn(input, name)) {
      if (rule.required) throw new Error('缺少参数 ' + name);
      continue;
    }
    url.searchParams.set(name, encodeValue(name, rule, input[name], !!file));
  }
  const params = Object.fromEntries(url.searchParams);
  validateRange(api, params, now);
  if (['fund.performance.returns', 'fund.performance.drawdowns'].includes(api) && !!params.thscode === !!params.thscodes) {
    throw new Error('请提供 thscode 或 thscodes 其中之一。');
  }
  return { route, params, url, dir, out, root };
}

const day = 86400000;
const offset = 8 * 3600000;

// Keep Shanghai wall time, clamping Feb 29 to Feb 28 in a non-leap year.
function shiftYears(ms, years) {
  const date = new Date(ms + offset);
  const month = date.getUTCMonth();
  date.setUTCFullYear(date.getUTCFullYear() + years);
  if (date.getUTCMonth() !== month) date.setUTCDate(0);
  return date.getTime() - offset;
}

function shanghaiWindow(now, years) {
  const today = Math.floor((now + offset) / day) * day - offset;
  return { today, first: shiftYears(today, -years) };
}

export function checkCalendar(data, now) {
  const { first, today } = shanghaiWindow(now, 1);
  if (!Array.isArray(data.item) || !data.item.length) throw new Error('交易日历为空或格式错误。');
  let previous = first - 1;
  for (const entry of data.item) {
    const ms = entry?.date_ms;
    if (!Number.isSafeInteger(ms) || ms <= previous || ms > today || (ms + offset) % day ||
        entry.date !== new Date(ms + offset).toISOString().slice(0, 10).replaceAll('-', '')) {
      throw new Error('交易日历日期重复、顺序或格式错误，或超出上海时区近一年范围。');
    }
    previous = ms;
  }
}

function midnight(date) {
  const ms = Date.parse(date + 'T00:00:00+08:00');
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(ms) ||
      new Date(ms + offset).toISOString().slice(0, 10) !== date) throw new Error('请使用有效的 YYYY-MM-DD 日期。');
  return ms;
}

function encodeValue(name, rule, value, fromFile) {
  const { type, choices, maxCodes } = rule;
  if (type === 'array' || type === 'object or array') {
    if (!fromFile) throw new Error(name + ' 请用 --params-file 传入 JSON。');
    if (typeof value === 'string') {
      try { value = JSON.parse(value); } catch { throw new Error(name + ' 不是有效的 JSON。'); }
    }
    if (!Array.isArray(value) && !(type === 'object or array' && isObject(value))) throw new Error(name + ' 类型应为 ' + type);
    const encoded = JSON.stringify(value);
    if (encoded.length > 8192) throw new Error(name + ' 的 JSON 字符串超过 8192 字符。');
    return encoded;
  }
  if (typeof value === 'string' && (!value.trim() || value.length > 4096 || value.includes('\0'))) {
    throw new Error(name + ' 需要有效的非空值。');
  }
  if (type === 'bool') {
    if (![true, false, 'true', 'false'].includes(value)) throw new Error(name + ' 只接受 true 或 false。');
  } else if (type === 'ms' || type === 'int' || type === 'number') {
    if (rule.accepts && typeof value === 'string' && value.includes('-')) value = midnight(value);
    const syntax = type === 'number' ? /^\d+(\.\d+)?$/ : /^\d+$/;
    if (!['number', 'string'].includes(typeof value) || !syntax.test(value) ||
        !Number.isFinite(Number(value)) || (type !== 'number' && !Number.isSafeInteger(Number(value))) ||
        Number(value) < (rule.min ?? 0) || Number(value) > (rule.max ?? Infinity) ||
        (rule.multipleOf && Number(value) % rule.multipleOf !== 0)) {
      throw new Error(name + ' 数值类型或范围错误，请查看 --describe。');
    }
    if (type !== 'number') value = Number(value);
    if (type === 'ms' && (/^(?:\d{10}|(?:19|20)\d{6})$/.test(value) || value > 8640000000000000 - offset)) {
      throw new Error(name + ' 请使用 Unix 毫秒时间戳。');
    }
    if (name === 'date_ms' && (value + offset) % day) throw new Error('date_ms 应为上海时区零点。');
  } else {
    if (typeof value !== 'string') throw new Error(name + ' 请使用字符串，保留代码和游标原值。');
    if (rule.format === 'decimal digits' && !/^\d+$/.test(value)) throw new Error(name + ' 应为十进制数字串。');
    if (type === 'YYYY-MM-DD') midnight(value);
    if (type === 'YYYY-Q' && !/^\d{4}-[1-4]$/.test(value)) throw new Error('报告期格式如 2025-4。');
    if (maxCodes) {
      const codes = value.split(',');
      if (codes.length > maxCodes || codes.some(code => !/^[^,.\s]+\.[a-z0-9]+$/i.test(code))) {
        throw new Error(name + ' 需要带后缀的完整代码，英文逗号分隔，最多 ' + maxCodes + ' 项。');
      }
    }
  }
  if (choices && !choices.includes(value)) throw new Error(name + ' 允许值为 ' + choices.join(', '));
  return String(value);
}

function validateRange(id, params, now) {
  for (const [a, b] of [['from', 'to'], ['start_date', 'end_date'], ['begin_date', 'end_date']]) {
    if (params[a] && params[b] && params[a] > params[b]) throw new Error(a + ' 不能晚于 ' + b);
  }
  if (!params.start && !params.end) return;
  const start = Number(params.start), end = Number(params.end);
  if (!params.start || !params.end || start > end) throw new Error('请按时间顺序同时提供 start 和 end。');
  if (id.startsWith('a-share.financials.') && params.limit) throw new Error('财报 limit 与 start/end 互斥。');
  if (id.startsWith('a-share-index.')) {
    const { first, today } = shanghaiWindow(now, 5);
    if (start < first || end >= today + day) throw new Error('指数日线仅支持上海时区近 5 年的日期。');
    return;
  }
  const years = id.startsWith('fund.market.') ? 5 : 10;
  if (end > shiftYears(start, years)) throw new Error('查询跨度最多 ' + years + ' 个自然年。');
}
