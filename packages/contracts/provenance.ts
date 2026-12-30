import type { Origin, Span } from './domain.ts';
export interface TextChange {
  value: string;
  added?: boolean;
  removed?: boolean;
  ambiguous?: boolean;
}
import { diffChars, diffLines } from 'diff';

export const originNames = { human: '직접 작성', ai: 'AI', unknown: '출처 미확인' };

function append(out: Span[], start: number, end: number, kind: Origin) {
  if (start >= end) return;
  const last = out.at(-1);
  if (last?.kind === kind && last.end === start) last.end = end;
  else out.push({ start, end, kind });
}

// JS strings, DOM selections and the saved range index all use UTF-16 offsets.
export function spliceSpans(
  spans: readonly Span[],
  start: number,
  end: number,
  replacementLength: number,
  kind: Origin,
) {
  const result: Span[] = [];
  for (const r of spans) {
    if (r.start >= start) break;
    append(result, r.start, Math.min(r.end, start), r.kind);
  }
  append(result, start, start + replacementLength, kind);
  const shift = start + replacementLength - end;
  for (const r of spans)
    if (r.end > end) append(result, Math.max(r.start, end) + shift, r.end + shift, r.kind);
  return result;
}

// Large rewrites are aligned by line first. Limit work for dissimilar chapters;
// if alignment is ambiguous the replacement remains explicitly unverified.
export function textChanges(before: string, after: string): TextChange[] {
  if (before === after) return [{ value: before }];
  if (!before || !after)
    return [
      { value: before, removed: true },
      { value: after, added: true },
    ].filter((x) => x.value);
  const lines = diffLines(before, after, { maxEditLength: 600 });
  const chunks: TextChange[] = lines || [
    { value: before, removed: true },
    { value: after, added: true },
  ];
  const out = [];
  let budget = 500000;
  for (let i = 0; i < chunks.length; i++) {
    const a = chunks[i],
      b = chunks[i + 1];
    if (a.removed && b?.added) {
      i++;
      const count = a.value.length + b.value.length;
      const change =
        count <= Math.min(120000, budget)
          ? diffChars(a.value, b.value, { maxEditLength: Math.min(550, Math.floor(Math.sqrt(budget))) })
          : null;
      budget = Math.max(0, budget - count - (change ? change.length ** 2 : 300000));
      if (change) out.push(...change);
      else out.push(a, { ...b, ambiguous: true });
    } else out.push(a);
  }
  return out;
}

export function reviseSpans(
  previousText: string,
  previousSpans: readonly Span[],
  text: string,
  kind: Origin,
): Span[] {
  if (!previousText) return text ? [{ start: 0, end: text.length, kind }] : [];
  const out: Span[] = [];
  let a = 0,
    b = 0,
    i = 0;
  for (const item of textChanges(previousText, text)) {
    const n = item.value.length;
    if (item.removed) {
      a += n;
      continue;
    }
    if (item.added) append(out, b, b + n, item.ambiguous ? 'unknown' : kind);
    else {
      while (i < previousSpans.length && previousSpans[i].end <= a) i++;
      for (let j = i; j < previousSpans.length && previousSpans[j].start < a + n; j++) {
        const r = previousSpans[j];
        append(out, b + Math.max(0, r.start - a), b + Math.min(n, r.end - a), r.kind);
      }
      a += n;
    }
    b += n;
  }
  return out;
}
