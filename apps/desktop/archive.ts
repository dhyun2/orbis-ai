// Only the native directory picker may choose the parent. File names below never come from prose.
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import {
  type Revision,
  type ManuscriptArchive,
  check,
  originNames,
  textChanges,
} from '@studio/contracts';

const escape = (text: unknown) =>
  String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const pageHeader = `<!doctype html><html lang="ko"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>창작 기록</title>
<style>
*{box-sizing:border-box}body{font:15px/1.74 -apple-system,BlinkMacSystemFont,"Malgun Gothic",sans-serif;max-width:820px;margin:40px auto;padding:0 20px;color:#242b44;overflow-wrap:anywhere}
h1,h2{line-height:1.35}section{margin-top:34px;border-top:2px solid #242b44}small{color:#55647a}pre{white-space:pre-wrap;font:16px/1.95 Georgia,"AppleMyungjo","Batang",serif;word-break:break-word}
.human,ins{color:#005842;background:#dff3ec}.ai{color:#4c3184;background:#eee8ff}.unknown{background:#f0f1f5;color:#444757}del{background:#ffe6df;color:#842819}ins{text-decoration:none}
dt{font-weight:700}dd{margin-left:0;white-space:pre-wrap}summary{cursor:pointer;font-weight:bold}
@media print{body{margin:0;font-size:11pt}section{break-before:page}pre{font-size:11pt}*{print-color-adjust:exact}a{color:inherit}}
</style><body>`;

function origins(v: Revision) {
  return v.spans
    .map(
      (s) =>
        '<span class="' +
        s.kind +
        '" title="' +
        originNames[s.kind] +
        '">' +
        escape(v.text.slice(s.start, s.end)) +
        '</span>',
    )
    .join('');
}
function difference(previous: Revision | undefined, v: Revision) {
  if (!previous) return '';
  if (previous.text === v.text) return '<p>본문 변경 없음</p>';
  const delta = textChanges(previous.text, v.text)
    .map((c) => {
      const value = escape(c.value);
      return c.added ? '<ins>' + value + '</ins>' : c.removed ? '<del>' + value + '</del>' : value;
    })
    .join('');
  return (
    '<details open><summary>바로 전 버전과 비교 · <ins>추가</ins> <del>삭제</del></summary><pre>' +
    delta +
    '</pre></details>'
  );
}
function revision(v: Revision, previous?: Revision) {
  const source = v.source;
  const meta = [
    ['저장 시각 (UTC)', v.at],
    ['작업자', v.roleName || v.author || originNames[v.kind]],
    ['저장 메모', v.note],
    [
      '출처 직접 표시',
      v.attribution &&
        v.attribution.start + '–' + v.attribution.end + ' · ' + originNames[v.attribution.kind],
    ],
    ['복원한 버전', v.restoreVersion],
    ['가져온 경로', source?.path],
    ['가져오기 설명', source?.note],
    ['참고 커밋', source?.commit],
    ['가져온 자료의 SHA-256', source?.sourceHash],
    [
      '업무',
      v.taskId && '#' + v.taskNumber + ' ' + v.taskTitle + ' · 실행 ' + v.runVersion + ' · ' + v.taskId,
    ],
    ['실행기와 모델', v.provider && [v.provider, v.model || 'CLI 기본 설정'].join(' · ')],
    ['AI 지시문', v.request],
    ['피드백', v.feedback],
    ['본문 SHA-256', v.hash],
  ].filter(([, value]) => value !== null && value !== undefined && value !== '');
  return (
    '<section><h2>버전 ' +
    v.version +
    '</h2><dl>' +
    meta.map(([key, value]) => '<dt>' + key + '</dt><dd>' + escape(value) + '</dd>').join('') +
    '</dl>' +
    difference(previous, v) +
    '<details open><summary>저장한 본문과 작성 구간</summary><pre>' +
    origins(v) +
    '</pre></details></section>'
  );
}

export async function writeArchive(parent: string, record: ManuscriptArchive, includePrompts = false) {
  const { path, versions } = record;
  check(versions.length, '내보낼 저장 기록이 없습니다.');
  const name = basename(path, extname(path))
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, '_')
    .slice(0, 46);
  const folder = await mkdtemp(join(parent, '창작기록-' + name + '-'));
  const drafts = join(folder, '버전');
  await mkdir(drafts, { mode: 0o700 });
  const result = {
    schema: 1,
    exportedAt: new Date().toISOString(),
    path,
    includePrompts,
    offsets: 'UTF-16, zero-based [start,end)',
    labels: originNames,
    notice:
      '직접 작성은 편집기 입력 또는 사용자 표시입니다. AI 작업과 외부 변경의 구간은 전후 차이로 추정합니다. 시각은 기기 기준이며 작성 시점과 다를 수 있습니다. 이 자료는 창작 과정을 설명하는 참고 기록입니다.',
    versions: versions.map((v) => {
      if (includePrompts) return v;
      const copy = { ...v };
      delete copy.request;
      delete copy.feedback;
      return copy;
    }),
  };
  const write = (file: string, text: string) => writeFile(file, text, { flag: 'wx', mode: 0o600 });
  const ext = path.toLowerCase().endsWith('.txt') ? '.txt' : '.md';
  await write(join(folder, '창작기록.json'), JSON.stringify(result, null, 2));
  await write(join(folder, '최종본' + ext), versions.at(-1)!.text);
  const html = join(folder, '창작기록.html');
  const legend = Object.entries(originNames)
    .map(([kind, label]) => '<span class="' + kind + '">' + label + '</span>')
    .join('　');
  const intro =
    pageHeader +
    '<h1>' +
    escape(path) +
    '</h1><p>' +
    legend +
    '</p><p>' +
    result.notice +
    ' 구간은 UTF-16 기준이며 첫 글자 위치는 0, 끝 위치는 제외합니다.</p><small>내보냄 ' +
    result.exportedAt +
    ' · ' +
    versions.length +
    '개 버전</small>';
  const parts = [intro];
  for (const [i, v] of result.versions.entries()) {
    await write(join(drafts, String(v.version).padStart(4, '0') + ext), v.text);
    parts.push(revision(v, result.versions[i - 1]));
  }
  await write(html, parts.join('') + '</body></html>');
  return { folder, versions: versions.length };
}
