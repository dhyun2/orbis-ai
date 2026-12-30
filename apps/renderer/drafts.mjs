import { spliceSpans } from '@studio/contracts';

let opening;
function drafts() {
  opening ??= new Promise((resolve, reject) => {
    const db = indexedDB.open('studio-manuscript-drafts', 1);
    db.onupgradeneeded = () => db.result.createObjectStore('drafts');
    db.onsuccess = () => resolve(db.result);
    db.onerror = () => reject(db.error);
  });
  return opening;
}
// Recovery buffers are kept outside both agent work areas. Only explicit saves are revisions.
export async function draft(key, value) {
  const db = await drafts();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('drafts', value === undefined ? 'readonly' : 'readwrite');
    const records = tx.objectStore('drafts');
    const request =
      value === undefined
        ? records.get(key)
        : value === null
          ? records.delete(key)
          : records.put(value, key);
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}

export const displayText = (s) => s.replace(/\r\n?/g, '\n');
export function offset(text, position) {
  if (!text.includes('\r\n')) return position;
  let full = position;
  for (let i = 0; i < full; i++)
    if (text[i] === '\r' && text[i + 1] === '\n') {
      full++;
      i++;
    }
  return full;
}

// Anchor the difference at the caret. A longest common prefix alone can assign
// a new character to the wrong speaker when text is repeated (e.g. "하하").
export function editText(previous, value, caret, kind, paste) {
  const { text } = previous;
  const old = displayText(text);
  if (old === value) return previous;
  // The pre-paste selection is stronger evidence than a minimal text diff.
  // A pasted sentence can start and end with exactly the words it replaced.
  if (paste && paste.start <= paste.end && paste.end <= old.length) {
    const stop = value.length - (old.length - paste.end);
    if (
      stop >= paste.start &&
      value.startsWith(old.slice(0, paste.start)) &&
      value.endsWith(old.slice(paste.end))
    ) {
      return replace(previous, paste.start, paste.end, value.slice(paste.start, stop), kind);
    }
  }
  let left = 0,
    end = old.length,
    stop = value.length;
  while (stop > caret && end > 0 && old[end - 1] === value[stop - 1]) {
    end--;
    stop--;
  }
  while (left < caret && left < end && old[left] === value[left]) left++;
  while (stop > left && end > left && old[end - 1] === value[stop - 1]) {
    end--;
    stop--;
  }
  if (left && /[\uD800-\uDBFF]/.test(value[left - 1])) left--;
  if (/[\uDC00-\uDFFF]/.test(value[stop])) {
    stop++;
    end++;
  }
  return replace(previous, left, end, value.slice(left, stop), kind);
}
function replace(previous, left, end, insert, kind) {
  const { text, spans } = previous;
  const start = offset(text, left),
    finish = offset(text, end);
  const replacement = insert.replaceAll('\n', text.includes('\r\n') ? '\r\n' : '\n');
  return {
    ...previous,
    text: text.slice(0, start) + replacement + text.slice(finish),
    spans: spliceSpans(spans, start, finish, replacement.length, kind),
  };
}
