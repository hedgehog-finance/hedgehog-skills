const MiB = 1024 * 1024;

function failure(status, code, message, id, retry) {
  const prefix = '同花顺 HTTP ' + status + (code == null ? '' : '，业务码 ' + code) +
    (id ? '，请求编号 ' + id : '') + '。';
  let hint;
  if (status === 429 || code === 4001) {
    hint = message === 'daily_limited' ? '今日额度已用完，明日再试。'
      : '请求过快，请降低频率。' + (/^\d{1,6}$/.test(retry) ? '请等待 ' + retry + ' 秒。' : '请稍后再试。');
  } else if (code === 2004) hint = '当前 Key 未获该接口授权。';
  else if (status === 401 || status === 403 || (code >= 2000 && code < 3000)) {
    hint = '请用 --check 核对凭据来源，并在 https://fuyao.aicubes.cn/admin/ 检查 Key 和权限。';
  } else if (code === 3002 || code === 4040) hint = '数据尚未就绪。';
  else if (code === 3001 || code === 3004) hint = '请核对标的代码和资产类型。';
  else if (code >= 1000 && code < 2000) hint = '请用 --describe 核对参数与日期范围。';
  else if (status >= 500 || code >= 5000) hint = '服务暂不可用，请稍后再试。';
  else hint = '响应格式异常或请求失败。';
  return new Error(prefix + hint);
}

export async function request(url, key, fetchImpl) {
  const escapedKey = JSON.stringify(key).slice(1, -1);
  if (url.origin !== 'https://fuyao.aicubes.cn' || !url.pathname.startsWith('/api/') ||
      url.username || url.password || [...url.searchParams.values()].some(value => value.includes(key) || value.includes(escapedKey))) {
    throw new Error('同花顺 API 请求地址无效或参数包含凭据。');
  }
  let response, envelope;
  try {
    response = await fetchImpl(url.href, {
      headers: { 'X-api-key': key }, redirect: 'error', signal: AbortSignal.timeout(110000),
    });
  } catch {
    throw new Error('无法连接同花顺，请检查网络或稍后重试。');
  }
  const chunks = [];
  let bytes = 0;
  try {
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > 32 * MiB) break;
      chunks.push(chunk);
    }
    if (bytes <= 32 * MiB) {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
      envelope = JSON.parse(text);
    }
  } catch {
    // Never surface transport exceptions, server messages, or raw parse errors.
  }
  if (bytes > 32 * MiB) throw new Error('JSON 响应超过 32 MiB，请缩小范围或分页。');
  const code = Number.isSafeInteger(envelope?.code) ? envelope.code : undefined;
  const id = envelope?.request_id;
  const requestId = typeof id === 'string' && /^[\w-]{1,96}$/.test(id) && !id.includes(key) ? id : undefined;
  if (response.status !== 200 || code !== 0 || !envelope.data || typeof envelope.data !== 'object') {
    throw failure(response.status, code, envelope?.message, requestId, response.headers.get('retry-after'));
  }
  // Check decoded strings, including JSON escapes and encoded download query parameters.
  const data = envelope.data;
  const json = JSON.stringify(data, (_, value) => {
    if (typeof value === 'number' && (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value)))) {
      throw new Error('响应数值超出可精确处理的范围，已停止输出。');
    }
    return value;
  });
  if (json.includes(escapedKey) || json.includes(encodeURIComponent(key))) {
    throw new Error('响应可能包含凭据，已停止处理。');
  }
  if (url.pathname.startsWith('/api/dump/')) {
    let decoded;
    try { decoded = decodeURIComponent(data.presigned_url); }
    catch { throw new Error('下载地址编码错误。'); }
    if (decoded.includes(key)) throw new Error('下载地址包含凭据，已停止处理。');
  } else if (json.includes('"presigned_url"') || /[?&]X-Amz-Signature=/i.test(json)) {
    throw new Error('响应可能包含签名链接，已停止输出。');
  }
  return { requestId, data, json, observedAt: new Date().toISOString() };
}

// Treat signed URLs as credentials. Never forward the API header or follow redirects.
function signedTarget(ticket, issuedAt) {
  let url;
  if (typeof ticket.presigned_url !== 'string') throw new Error('缺少有效的下载地址。');
  try { url = new URL(ticket.presigned_url); } catch { throw new Error('缺少有效的下载地址。'); }
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash ||
      !/(^|\.)(amazonaws\.com(\.cn)?|aicubes\.cn|aliyuncs\.com|myqcloud\.com|volces\.com)$/.test(url.hostname)) {
    throw new Error('同花顺导出地址不受信任。');
  }
  let expires = issuedAt + 300000;
  if (ticket.presigned_url_expires_at !== undefined) {
    if (typeof ticket.presigned_url_expires_at !== 'string') throw new Error('下载有效期格式错误。');
    expires = Math.min(expires, Date.parse(ticket.presigned_url_expires_at));
  }
  const at = url.searchParams.get('X-Amz-Date');
  const ttl = url.searchParams.get('X-Amz-Expires');
  if (at !== null || ttl !== null) {
    if (!/^\d{8}T\d{6}Z$/.test(at) || !/^\d+$/.test(ttl)) throw new Error('下载签名时间无效。');
    const stamp = at.replace(/^(....)(..)(..)T(..)(..)(..)Z$/, '$1-$2-$3T$4:$5:$6Z');
    expires = Math.min(expires, Date.parse(stamp) + Number(ttl) * 1000);
  }
  if (!(Date.now() < expires)) throw new Error('下载凭据已过期，请重新导出。');
  return url.href;
}

export async function writeDump(ticket, issuedAt, handle, fetchImpl) {
  const href = signedTarget(ticket, issuedAt);
  let response;
  try {
    response = await fetchImpl(href, { redirect: 'error', signal: AbortSignal.timeout(300000) });
  } catch { throw new Error('同花顺文件下载失败，请检查网络。'); }
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel().catch(() => {});
    throw new Error('下载失败，HTTP ' + response.status + '。请检查下载授权和有效期。');
  }
  let bytes = 0;
  try {
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > 1024 * MiB) throw new Error();
      await handle.writeFile(chunk);
    }
  } catch { throw new Error('文件下载中断、超过 1 GiB 或磁盘写入失败。'); }
  const size = response.headers.get('content-length');
  if (!response.headers.has('content-encoding') && size !== null && Number(size) !== bytes) {
    throw new Error('下载字节数与声明长度不符。');
  }
  const head = Buffer.alloc(4), tail = Buffer.alloc(8);
  if (bytes <= 12 || (await handle.read(head, 0, 4, 0)).bytesRead !== 4 ||
      (await handle.read(tail, 0, 8, bytes - 8)).bytesRead !== 8 ||
      head.toString() !== 'PAR1' || tail.toString('utf8', 4) !== 'PAR1' ||
      !tail.readUInt32LE(0) || tail.readUInt32LE(0) > bytes - 12) {
    throw new Error('下载结果缺少有效的 Parquet 文件头或页脚。');
  }
  return bytes;
}
