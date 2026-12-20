#!/usr/bin/env node
import { existsSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import facts from './artifact-file-facts.cjs';
import { catalog } from './catalog.mjs';
import { checkCalendar, credentials, parseQuery, routeFor } from './input.mjs';
import { request, writeDump } from './request.mjs';
import { planOutput, savePrivate } from './output.mjs';

const help = [
  'ThsFinancial · 同花顺金融数据 API · Node.js 18+',
  '  --list [关键词或数据域] | --describe <操作名>',
  '  --check    离线检查 Key 来源，不显示 Key',
  '  --verify   联网执行一次标的检索，验证当前 Key',
  '  --api <操作名> [--字段 值 ... | --params-file <文件>] [--dir <目录>] [--out <文件>] [--artifact-root <业务根目录>]',
  '示例  node scripts/call_api.mjs --api a-share.prices.snapshot --thscodes 600519.SH',
  '从 https://fuyao.aicubes.cn/admin/ 获取 Key，配置 HogAgent 的 ThsFinancial 或 HITHINK_FINANCE_API_KEY。',
].join('\n');

function bulk(id, params) {
  if ((params.thscodes || params.thscode || '').includes(',')) return true;
  if (id === 'a-share.prices.snapshot' && !params.thscodes) return true;
  const start = params.start ?? Date.parse(params.start_date ?? params.from);
  const end = params.end ?? Date.parse(params.end_date ?? params.to);
  return end - start > 366 * 86400000;
}

function summary(route, params, data, now) {
  if (route.id === 'a-share.calendar.trading-days') checkCalendar(data, now);
  if (!route.id.endsWith('-batch')) {
    const items = Array.isArray(data) ? data : data.item ?? data.items;
    return Array.isArray(items) ? { rows: items.length } : {};
  }
  if (!Array.isArray(data.item)) throw new Error('批量响应缺少标的分组。');
  if (route.id.endsWith('.historical-batch')) {
    const expectedAdjust = route.id.startsWith('a-share.') ? params.adjust ?? 'forward' : null;
    if (data.interval !== (params.interval ?? '1d') || data.adjust !== expectedAdjust) {
      throw new Error('批量行情返回的周期或复权口径与请求不符。');
    }
  }
  // Unknown codes may be omitted. A valid empty group counts as present.
  const missing = new Set(params.thscodes.toUpperCase().split(','));
  let rows = 0;
  for (const group of data.item) {
    if (typeof group?.thscode !== 'string' || !missing.delete(group.thscode.toUpperCase()) || !Array.isArray(group.item)) {
      throw new Error('批量响应包含重复、未请求的标的或无效分组。');
    }
    rows += group.item.length;
  }
  return { rows, missing: [...missing] };
}

export async function run(argv, { env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const [op, arg] = argv;
  if (!argv.length || (argv.length === 1 && ['--help', '-h'].includes(op))) return help;
  if (op === '--list' && argv.length <= 2) {
    return [...catalog.values()].filter(({ id, title }) => !arg || id.includes(arg) || title.includes(arg))
      .map(({ id, title }) => ({ id, title }));
  }
  if (op === '--describe' && argv.length === 2) return routeFor(arg);
  if (op === '--check' && argv.length === 1) return { configured: true, source: credentials(env).source };

  const verify = op === '--verify' && argv.length === 1;
  const query = parseQuery(verify ? ['--api', 'meta.tickers.search', '--q', '600519', '--limit', '1'] : argv);
  const { route, params, url, root } = query;
  const { key, source } = credentials(env);
  const dump = route.id.startsWith('dump.');
  const output = verify ? undefined : planOutput(query, dump);
  const issuedAt = Date.now();
  const { data, json, requestId, observedAt } = await request(url, key, fetchImpl);
  if (verify) {
    if (!Array.isArray(data.item)) throw new Error('标的检索响应缺少 item 列表。');
    return { verified: true, source, operation: route.id, requestId, matches: data.item.length };
  }

  const receipt = { source: '同花顺金融数据 API', operation: route.id, requestId, observedAt };
  let bytes;
  if (!dump) {
    bytes = Buffer.byteLength(json);
    Object.assign(receipt, summary(route, params, data, issuedAt));
    if (!query.dir && !query.out && !bulk(route.id, params) && bytes <= 256 * 1024) return { ...receipt, data };
  }

  const { file } = output;
  if (dump) bytes = await savePrivate(output, handle => writeDump(data, issuedAt, handle, fetchImpl));
  else await savePrivate(output, handle => handle.writeFile(json));

  if (root) {
    try {
      facts.writeFileOrigin(root, file, {
        type: 'api', tool: route.id, locator: url.origin + url.pathname, title: route.title,
        fetched_at: observedAt, content_type: dump ? 'application/vnd.apache.parquet' : 'application/json',
      });
    } catch {
      receipt.warning = '文件已保存，来源登记失败或文件超过登记大小上限，无需重复取数。';
    }
  }
  return { ...receipt, file, bytes };
}

// Older Node versions resolve import.meta.url through symlinks, but leave argv[1] as invoked.
if (import.meta.main ?? (process.argv[1] && existsSync(process.argv[1]) &&
    import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href)) {
  try {
    const result = await run(process.argv.slice(2));
    console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
