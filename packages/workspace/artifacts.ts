import { isUtf8 } from 'node:buffer';
import { constants, type BigIntStats } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import { isAbsolute, join, parse } from 'node:path';
import { allowedName } from './ownership.ts';

const maxFile = 8 * 1024 * 1024;
const restricted =
  /(?:^|[-_. ])(?:logs?|secrets?|tokens?|credentials?|auth|passwords?|id_rsa|id_ed25519|cookies?|sessions?|access[-_]?keys?|api[-_]?keys?|env|sqlite3?|db|key|pem|pfx|jks|p12|keystore)(?:[-_. ]|$)|\.(?:exe|com|scr|lnk|url|webloc|app|command|bat|cmd|msi|dmp|har|trace)$/i;
function allowed(path: unknown) {
  if (typeof path !== 'string' || !path.isWellFormed() || path.length > 1600) return false;
  const parts = path.split('/');
  return parts.length <= 48 && parts.every((p) => allowedName(p) && !restricted.test(p));
}

function format(data: Buffer) {
  if (
    data.length >= 24 &&
    data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
    data.toString('latin1', 12, 16) === 'IHDR'
  )
    return 'image/png';
  if (data.length >= 10 && ['GIF87a', 'GIF89a'].includes(data.toString('latin1', 0, 6)))
    return 'image/gif';
  if (data.length >= 4 && data[0] === 255 && data[1] === 216 && data[2] === 255) return 'image/jpeg';
  if (
    data.length >= 20 &&
    data.toString('latin1', 0, 4) === 'RIFF' &&
    /^WEBPVP8[ LX]$/.test(data.toString('latin1', 8, 16))
  )
    return 'image/webp';
  return !data.includes(0) && isUtf8(data) ? 'text/plain' : 'application/octet-stream';
}

async function inspect(root: string, path: string) {
  let file = root;
  for (const part of path.split('/')) {
    file = join(file, part);
    const st = await lstat(file);
    if (st.isSymbolicLink() || (!st.isDirectory() && !st.isFile())) return null;
  }
  const st = await lstat(file, { bigint: true });
  if (
    !st.isFile() ||
    st.nlink !== 1n ||
    (await realpath(file)).normalize('NFC') !== file.normalize('NFC')
  )
    return null;
  return { file, st };
}
function unchanged(a: BigIntStats, b?: BigIntStats) {
  return (
    b?.isFile() &&
    b.nlink === 1n &&
    b.dev === a.dev &&
    b.ino === a.ino &&
    b.ctimeNs === a.ctimeNs &&
    b.size === a.size
  );
}

// Snapshot from a bounded descriptor. Never give a renderer a local path to open.
export async function readArtifact(root: string, path: string, remaining = maxFile) {
  if (
    !allowed(path) ||
    typeof root !== 'string' ||
    !isAbsolute(root) ||
    !(await lstat(root)).isDirectory()
  )
    return null;
  root = await realpath(root);
  if (root === parse(root).root) return null;
  const located = await inspect(root, path);
  if (!located) return null;
  const { file, st } = located;
  if (st.size > Math.min(maxFile, remaining))
    return {
      size: Number(st.size),
      error: st.size > maxFile ? '파일이 8 MiB를 넘습니다.' : '보고서 저장 한도 24 MiB를 넘습니다.',
    };
  const handle = await open(
    file,
    constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0),
  );
  try {
    if (!unchanged(st, await handle.stat({ bigint: true }))) return null;
    const data = Buffer.alloc(Number(st.size));
    let offset = 0;
    while (offset < data.length) {
      const { bytesRead } = await handle.read(data, offset, data.length - offset, offset);
      if (!bytesRead) return null;
      offset += bytesRead;
    }
    if (
      !unchanged(st, await handle.stat({ bigint: true })) ||
      !unchanged(st, (await inspect(root, path))?.st)
    )
      return null;
    return { data, mime: format(data), size: data.length };
  } finally {
    await handle.close();
  }
}
