import type { ReportItem } from './domain.ts';
const maxItems = 24;
const hidden = /[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u;

// Return a string only. Opening a link always requires a separate user action.
export function reportLink(url: unknown) {
  if (
    typeof url !== 'string' ||
    url.length > 4096 ||
    !url.isWellFormed() ||
    hidden.test(url) ||
    /[\s\\]|%(?![\da-f]{2})|%0[ad]|%00/i.test(url)
  )
    return '';
  const authority = /^https?:\/\/([^/?#]+)/i.exec(url)?.[1];
  if (!authority || /[@%]|:$/.test(authority)) return '';
  try {
    const parsed = new URL(url);
    const host = parsed.hostname;
    if (parsed.username || parsed.password || !host || parsed.port === '0') return '';
    if (!host.startsWith('[')) {
      if (
        host.length > 254 ||
        host
          .replace(/\.$/, '')
          .split('.')
          .some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
      )
        return '';
      if (/^\d+(\.\d+){3}$/.test(host) && authority.split(':')[0] !== host) return '';
    }
    return parsed.href;
  } catch {
    return '';
  }
}

function label(s: unknown, limit: number) {
  return typeof s === 'string' && s.isWellFormed() && s.length <= limit && !hidden.test(s)
    ? s.trim()
    : '';
}

function item(raw: unknown): ReportItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  const type = data?.type;
  const title = label(data?.title, 160);
  const caption = label(data?.caption, 600);
  const details = caption ? { caption } : {};
  if (type === 'link') {
    const url = reportLink(data.url);
    return url ? { type, title: title || new URL(url).hostname, url, ...details } : null;
  }
  if (type !== 'file' && type !== 'image') return null;
  if (
    typeof data.path !== 'string' ||
    !data.path.isWellFormed() ||
    data.path.length > 1600 ||
    hidden.test(data.path)
  )
    return null;
  const path = data.path.replace(/^\.\//, '');
  if (!path || /[\\:]/.test(path) || path.split('/').some((part) => !part || part.startsWith('.')))
    return null;
  return { type, title: title || path.split('/').at(-1)!, path, ...details };
}

function extract(text: string, warnings: string[]) {
  const original: { body: string; declared: unknown[] } = { body: text, declared: [] };
  const marker = text.lastIndexOf('```studio-report');
  if (marker < 0) return original;
  const start = text.lastIndexOf('\n', marker) + 1;
  if (!/^ {0,3}$/.test(text.slice(start, marker))) return original;
  const tail = text.slice(marker).trimEnd();
  const match =
    tail.length <= 65536 && /^```studio-report[ \t]*\r?\n([\s\S]*?)\r?\n {0,3}```$/.exec(tail);
  if (match) {
    try {
      const declared = JSON.parse(match[1])?.items;
      if (Array.isArray(declared)) return { body: text.slice(0, start).trimEnd(), declared };
    } catch {
      /* Invalid manifests remain visible in the ordinary report. */
    }
  }
  warnings.push('결과물 목록을 읽지 못해 원래 보고서를 표시합니다.');
  return original;
}

export function parseReport(text: unknown, files: readonly string[] = []) {
  const warnings: string[] = [],
    items: ReportItem[] = [],
    seen = new Set<string>();
  const { body, declared } = extract(typeof text === 'string' ? text : '', warnings);
  let skipped = 0;
  function add(data: unknown) {
    const entry = item(data);
    if (!entry) {
      skipped++;
      return;
    }
    const key = entry.url ?? entry.path;
    if (!key || seen.has(key)) return;
    seen.add(key);
    items.push(entry);
  }
  let limited = false;
  for (const source of [declared, Array.isArray(files) ? files : []]) {
    for (let i = 0; i < source.length; i++) {
      if (items.length === maxItems || i >= 1024) {
        limited = true;
        break;
      }
      add(source === declared ? source[i] : { type: 'file', path: source[i] });
    }
  }
  if (skipped) warnings.push('유효하지 않은 결과물 ' + skipped + '개를 제외했습니다.');
  if (limited) warnings.push('결과물은 보고서마다 최대 ' + maxItems + '개까지 표시합니다.');
  return { body, items, warnings };
}
