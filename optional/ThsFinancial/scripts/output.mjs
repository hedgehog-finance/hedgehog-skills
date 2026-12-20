import { randomUUID } from 'node:crypto';
import { existsSync, linkSync, mkdirSync, realpathSync } from 'node:fs';
import { open, unlink } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import facts from './artifact-file-facts.cjs';

// Resolve existing ancestors even when the output directory is still to be created.
function destination(path) {
  let ancestor = path;
  while (!existsSync(ancestor) && ancestor !== dirname(ancestor)) ancestor = dirname(ancestor);
  return resolve(realpathSync(ancestor), relative(ancestor, path));
}

function assertInside(base, file) {
  const part = relative(base, file);
  if (!part || isAbsolute(part) || part === '..' || part.startsWith('..' + sep)) {
    throw new Error('输出文件必须位于指定目录内。');
  }
}

export function planOutput({ dir, out, root, route }, dump) {
  const ext = dump ? '.parquet' : '.json';
  const base = resolve(dir || root || '.');
  const file = resolve(base, out || route.id + '-' + randomUUID() + ext);
  const target = destination(file);
  if (!file.endsWith(ext) || [file, target].some(p => p.split(/[/\\]/).includes('.hedgehog'))) {
    throw new Error('请使用工作区内的 ' + ext + ' 文件，避开 .hedgehog 目录。');
  }
  if (dir) {
    assertInside(base, file);
    assertInside(destination(base), target);
  }
  if (root) facts.assertArtifactOutput(root, file);
  if (existsSync(file)) throw new Error('输出文件已存在，请更换 --out。');

  // A network request can take minutes. Check again before creating and publishing files.
  const check = () => {
    if (destination(file) !== target) throw new Error('输出路径已改变，停止保存。');
  };
  return { file, target, check };
}

export async function savePrivate({ target, check }, write) {
  check();
  mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
  check();
  const temp = join(dirname(target), '.' + randomUUID() + '.part');
  const handle = await open(temp, 'wx+', 0o600);
  try {
    let result;
    try { result = await write(handle); }
    finally { await handle.close(); }
    check();
    // Unlike rename, link publishes a completed file without replacing a concurrent writer.
    try { linkSync(temp, target); }
    catch (error) {
      if (error.code === 'EEXIST') throw new Error('输出文件已存在，请更换 --out。');
      throw new Error('无法完成保存，请检查目录权限和文件系统的硬链接支持。');
    }
    return result;
  } finally {
    await unlink(temp).catch(() => {});
  }
}
