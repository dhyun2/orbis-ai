import type { Origin, HistoryItem, RevisionView } from '@studio/contracts';
import type { TextBuffer, SelectionRange } from './drafts.ts';

export type ReadRevision = (path: string, version?: number) => Promise<RevisionView>;
interface CommonDialog {
  busy: boolean;
  warning: string;
  close: () => void;
}
export type PaperDialogMode = 'create' | 'copy' | 'attribute' | 'export';
type PaperDialogProps = CommonDialog & {
  initialShelf?: string;
  author?: string;
  range?: SelectionRange | null;
  send: (fields: Record<string, string>) => void;
} & ({ mode: 'create'; doc?: never } | { mode: Exclude<PaperDialogMode, 'create'>; doc: RevisionView });

import { useEffect, useMemo, useState } from 'react';
import { History, RotateCcw, Check, FolderOutput } from 'lucide-react';
import { originNames, textChanges } from '@studio/contracts';
import { Modal, Form, date } from './ui.tsx';

const stamp = (iso: string) => new Date(iso).toLocaleString('ko-KR', { hour12: false });
export const titleOf = (path: string) =>
  path
    .split('/')
    .slice(-1)[0]
    .replace(/\.(txt|md)$/i, '');
export function byline(meta: HistoryItem) {
  if (meta.source) return '게임에서 복사';
  if (meta.restoreVersion) return 'v' + meta.restoreVersion + ' 복원';
  if (meta.attribution) return '출처 표시';
  if (meta.taskId) return 'AI · ' + meta.roleName;
  return meta.author || (meta.kind === 'human' ? '직접 편집' : originNames[meta.kind]);
}
export function MarkedText({ text, spans }: TextBuffer) {
  return (
    <pre className="written-by">
      {spans.map(({ start, end, kind }) => (
        <span className={'by-' + kind} key={start} title={originNames[kind]}>
          {text.slice(start, end)}
        </span>
      ))}
    </pre>
  );
}
export function Key({ text, spans }: TextBuffer) {
  const counts = useMemo(() => {
    const c = { human: 0, ai: 0, unknown: 0 };
    for (const { start, end, kind } of spans) c[kind] += Array.from(text.slice(start, end)).length;
    return c;
  }, [spans, text]);
  return (
    <div className="origin-key">
      {(Object.keys(originNames) as Origin[]).map((key) => (
        <span key={key} className={'by-' + key}>
          {originNames[key]} <b>{counts[key].toLocaleString('ko-KR')}</b>
        </span>
      ))}
    </div>
  );
}
function Delta({ before, after }: { before: string; after: string }) {
  const diff = useMemo(() => textChanges(before, after), [before, after]);
  if (before === after)
    return <p className="revision-note">본문은 동일해요. 출처와 메모를 확인하세요.</p>;
  return (
    <>
      <small className="delta-legend">
        <del>삭제</del> <ins>추가</ins> · 직전 저장본과 비교
      </small>
      <pre className="written-by">
        {diff.map((item, i) =>
          item.added ? (
            <ins key={i}>{item.value}</ins>
          ) : item.removed ? (
            <del key={i}>{item.value}</del>
          ) : (
            item.value
          ),
        )}
      </pre>
    </>
  );
}

export function RevisionLog({
  read,
  doc,
  close,
  restore,
  busy,
  warning,
  dirty,
}: CommonDialog & {
  read: ReadRevision;
  doc: RevisionView;
  dirty: boolean;
  restore: (version: number) => void;
}) {
  const [selection, pick] = useState(doc.history[0].version);
  const [pages, setPages] = useState<{ current: RevisionView; previous: RevisionView | null }>();
  const [compare, toggle] = useState(true);
  const [confirm, ask] = useState(false);
  const [error, fail] = useState('');
  const entry = doc.history.find((v) => v.version === selection) ?? doc.history[0];
  useEffect(() => {
    let active = true;
    const get = (version: number) =>
      version === doc.version ? Promise.resolve(doc) : read(doc.path, version);
    Promise.all([get(selection), selection > 1 ? get(selection - 1) : null])
      .then(([current, previous]) => {
        if (active) setPages({ current, previous });
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [selection, doc, read]);
  const ready = pages?.current.version === selection;
  return (
    <Modal title={'저장 이력 · ' + titleOf(doc.path)} large close={close}>
      <div className="revision-log">
        <div className="revision-nav">
          {doc.history.map((v) => (
            <button
              key={v.version}
              aria-pressed={selection === v.version}
              onClick={() => {
                pick(v.version);
                ask(false);
                fail('');
              }}
            >
              <b>
                v{v.version}　{byline(v)}
              </b>
              <small>{date(v.at, true)}</small>
              {v.note && <span>{v.note}</span>}
            </button>
          ))}
        </div>
        <div className="revision-page" key={selection}>
          <div className="version-head">
            <b>
              <History />v{selection} · {byline(entry)}
            </b>
            <small>{stamp(entry.at)}</small>
          </div>
          {entry.author && <p className="revision-note">기록자　{entry.author}</p>}
          {entry.note && <p className="revision-note">{entry.note}</p>}
          {entry.source && (
            <p className="revision-note">
              {entry.source.path}　{entry.source.commit?.slice(0, 9)}
              <br />
              {entry.source.note}
            </p>
          )}
          {entry.attribution && (
            <p className="revision-note">
              사용자 표시　{originNames[entry.attribution.kind]} · {entry.attribution.start}~
              {entry.attribution.end}
            </p>
          )}
          {entry.taskId && (
            <details>
              <summary>
                #{entry.taskNumber}　{entry.taskTitle} · {entry.provider} {entry.model}
              </summary>
              <p className="revision-note">
                {entry.request}
                {entry.feedback && '\n' + entry.feedback}
              </p>
            </details>
          )}
          <details>
            <summary>저장본 SHA-256</summary>
            <code>{entry.hash}</code>
          </details>
          {ready && <Key text={pages.current.text} spans={pages.current.spans} />}
          <div className="revision-toolbar">
            {selection > 1 && (
              <button className="link" onClick={() => toggle(!compare)}>
                {compare ? '본문 보기' : '변경 비교'}
              </button>
            )}
            {selection !== doc.version && !confirm && (
              <button
                disabled={!ready || dirty || busy}
                title={dirty ? '편집 중인 글을 먼저 저장하세요.' : ''}
                onClick={() => ask(true)}
              >
                <RotateCcw />이 버전 복원
              </button>
            )}
            {confirm && (
              <>
                <button disabled={busy} onClick={() => ask(false)}>
                  취소
                </button>
                <button className="link" disabled={busy} onClick={() => restore(selection)}>
                  새 버전으로 복원
                </button>
              </>
            )}
          </div>
          {(warning || error) && (
            <div className="issue" role="alert">
              {warning || error}
            </div>
          )}
          {ready ? (
            compare && pages.previous ? (
              <Delta before={pages.previous.text} after={pages.current.text} />
            ) : (
              <MarkedText {...pages.current} />
            )
          ) : (
            !error && <p>불러오는 중…</p>
          )}
        </div>
      </div>
    </Modal>
  );
}

export function PaperDialog({
  mode,
  doc,
  range,
  close,
  busy,
  warning,
  send,
  initialShelf,
  author,
}: PaperDialogProps) {
  const creating = mode === 'create' || mode === 'copy',
    declaring = mode === 'attribute';
  const [where, setWhere] = useState(initialShelf || '원고');
  const selected = declaring && range ? doc.text.slice(range.start, range.end) : '';
  return (
    <Modal
      title={
        creating
          ? mode === 'copy'
            ? '다른 이름으로 저장'
            : '새 글'
          : declaring
            ? '선택한 글의 출처 기록'
            : '창작 기록 내보내기'
      }
      close={close}
    >
      <Form className="form paper-dialog" submit={send}>
        {creating ? (
          <>
            <label>
              저장할 폴더
              <select name="shelf" value={where} onChange={(e) => setWhere(e.target.value)}>
                <option>원고</option>
                <option>설정</option>
              </select>
            </label>
            <label>
              제목
              <input
                name="name"
                required
                autoFocus
                maxLength={90}
                defaultValue={mode === 'copy' ? titleOf(doc.path) + '-사본' : ''}
                placeholder="예시 · 02 눈 내리는 나루"
              />
            </label>
            <small>마크다운 파일로 저장해요. 같은 이름의 파일은 덮어쓰지 않아요.</small>
          </>
        ) : declaring ? (
          <>
            <blockquote>
              {selected.slice(0, 220)}
              {selected.length > 220 ? '…' : ''}
            </blockquote>
            <label>
              선택 영역의 출처
              <select name="kind" required defaultValue="">
                <option value="" disabled>
                  출처를 선택하세요
                </option>
                {Object.entries(originNames).map(([kind, label]) => (
                  <option key={kind} value={kind}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              기록자
              <input name="author" maxLength={80} defaultValue={author} placeholder="이름 또는 필명" />
            </label>
            <label>
              표시 근거
              <textarea
                rows={3}
                required
                maxLength={1000}
                name="note"
                placeholder="원본 파일, 작성일, AI 활용 범위 등을 적어 주세요."
              />
            </label>
            <small>이 표시는 사용자의 진술로 기록돼요. 이전 버전과 본문은 그대로 남아요.</small>
          </>
        ) : (
          <>
            <b>
              {titleOf(doc.path)} · 저장본 {doc.version}개
            </b>
            <p>
              선택한 폴더 아래 새 폴더에 본문 전체, 버전별 원문, 변경 비교와 출처가 담긴 인쇄용 HTML 및
              JSON을 저장해요.
            </p>
            <label className="inline">
              <input type="checkbox" name="prompts" />
              AI 지시문과 피드백 원문도 포함
            </label>
            <small>
              직접 작성은 편집기 입력과 사용자 표시를 뜻해요. 자동 분류는 전후 차이를 기준으로 하며,
              내보낸 자료에는 미공개 원고가 포함돼요.
            </small>
          </>
        )}
        {warning && (
          <div className="issue" role="alert">
            {warning}
          </div>
        )}
        <button className="primary" disabled={busy}>
          {mode === 'export' ? <FolderOutput /> : <Check />}
          {creating
            ? mode === 'copy'
              ? '사본 저장'
              : '새 글 만들기'
            : declaring
              ? '출처 기록 저장'
              : '보관 폴더 선택'}
        </button>
      </Form>
    </Modal>
  );
}
