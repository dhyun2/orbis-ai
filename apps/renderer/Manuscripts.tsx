import { onDraftFlush } from './api.ts';
import type { Components } from 'react-markdown';
import type { Props, Select } from './context.ts';
import type { Origin, ManuscriptList, RevisionView, Task } from '@studio/contracts';
import type { StudioRequest } from '@studio/contracts/ipc';
import type { SelectionRange, Draft } from './drafts.ts';
import type { PaperDialogMode, ReadRevision } from './RevisionViews.tsx';

type EditMode = 'read' | 'edit' | 'origins';
type DialogMode = PaperDialogMode | 'history' | 'discard' | null;
type Resume = SelectionRange & { path: string; scroll: number };
type Loaded = RevisionView & { recovery?: Draft | null };
type Fields = Omit<
  Extract<StudioRequest, { action: 'manuscript' }>,
  'action' | 'projectId' | 'op' | 'since'
>;
type Mutation = 'save' | 'attribute' | 'restore';
interface Responses {
  list: ManuscriptList;
  read: RevisionView;
  export: { cancelled: true } | { cancelled?: false; folder: string };
  save: RevisionView;
  attribute: RevisionView;
  restore: RevisionView;
}
type Request = <K extends keyof Responses>(op: K, data?: Fields) => Promise<Responses[K]>;
interface BodyProps {
  request: Request;
  read: ReadRevision;
  path: string;
  projectId: string;
  loaded: Loaded;
  mode: EditMode;
  setMode: (mode: EditMode) => void;
  busy: boolean;
  writing: boolean;
  open: (mode: DialogMode) => void;
  modal: DialogMode;
  close: () => void;
  author: string;
  setAuthor: Select;
  error: string;
  setError: Select;
  show: Select;
  commit: (op: Mutation, values: Fields) => Promise<RevisionView | undefined>;
  refresh: () => void;
  resumeRef: React.RefObject<Resume | null>;
}
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const origins: Origin[] = ['unknown', 'ai', 'human'];

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import {
  BookOpen,
  BookText,
  ChevronDown,
  Download,
  FilePlus2,
  History,
  Highlighter,
  Library,
  NotebookPen,
  PenLine,
  Plus,
  RefreshCw,
  Save,
  Search,
  ScrollText,
  X,
  Fingerprint,
} from 'lucide-react';
import { originNames } from '@studio/contracts';
import { Modal } from './ui.tsx';
import { draft, editText, offset, displayText } from './drafts.ts';
import { titleOf, byline, Key, MarkedText, PaperDialog, RevisionLog } from './RevisionViews.tsx';
import './manuscripts.css';

const readers: Components = {
  img: ({ alt }) => <em>{alt}</em>,
  a: ({ children }) => <span>{children}</span>,
};
const modes = [
  ['read', '읽기', BookOpen],
  ['edit', '편집', PenLine],
  ['origins', '작성 구분', Fingerprint],
] as const;
function Shelf({
  files,
  choose,
  path,
  create,
  refresh,
  busy,
}: {
  files: ManuscriptList['files'];
  path?: string;
  busy: boolean;
  choose: Select;
  create: () => void;
  refresh: () => void;
}) {
  const [term, search] = useState('');
  const [folded, fold] = useState<Record<string, boolean>>({});
  const shown = files.filter((f) => f.path.toLowerCase().includes(term.trim().toLowerCase()));
  return (
    <div className="paper-shelf">
      <div className="paper-header">
        <h1>
          <Library />
          원고 편집실
        </h1>
        <button aria-label="원고 새로고침" disabled={busy} title="원고 새로고침" onClick={refresh}>
          <RefreshCw />
        </button>
      </div>
      <label className="paper-search">
        <Search />
        <input
          aria-label="문서 검색"
          placeholder="제목 찾기"
          value={term}
          onChange={(e) => search(e.target.value)}
        />
        {term && (
          <button aria-label="검색 지우기" onClick={() => search('')}>
            <X />
          </button>
        )}
      </label>
      <div className="paper-index">
        {['원고', '설정'].map((s) => {
          const section = shown.filter((f) => f.path.startsWith(s + '/'));
          const expanded = !folded[s] || !!term;
          return (
            <section key={s}>
              <button
                className="paper-group"
                aria-expanded={expanded}
                onClick={() => fold({ ...folded, [s]: !folded[s] })}
              >
                <ChevronDown />
                {s === '설정' ? '세계관 설정' : '원고'} <span>{section.length}</span>
              </button>
              {expanded &&
                section.map((f) => (
                  <button
                    key={f.path}
                    disabled={busy}
                    className="paper-item"
                    aria-current={path === f.path ? 'page' : undefined}
                    title={f.path}
                    onClick={() => choose(f.path)}
                  >
                    {s === '원고' ? <BookText /> : <ScrollText />}
                    <span>{titleOf(f.path)}</span>
                  </button>
                ))}
            </section>
          );
        })}
        {term && !shown.length && <small>일치하는 제목이 없어요.</small>}
      </div>
      <button disabled={busy} className="paper-new" onClick={create}>
        <Plus />새 글
      </button>
    </div>
  );
}

function ManuscriptBody({
  request,
  read,
  path,
  loaded,
  mode,
  setMode,
  open,
  busy,
  error,
  setError,
  commit,
  show,
  author,
  setAuthor,
  modal,
  close,
  refresh,
  writing,
  projectId,
  resumeRef,
}: BodyProps) {
  const key = JSON.stringify([projectId, path]);
  const [work, change] = useState<Draft>(
    loaded.recovery || { text: loaded.text, spans: loaded.spans, base: loaded.version },
  );
  const [pasteKind, setPaste] = useState<Origin>('unknown');
  const [memo, setMemo] = useState(loaded.recovery?.memo || '');
  const [range, select] = useState<SelectionRange | null>(null);
  const [draftState, drafted] = useState(loaded.recovery ? '임시본 복구' : '');
  const [info, setInfo] = useState('');
  const dirty = work.text !== loaded.text;
  const stale = dirty && work.base !== loaded.version;
  const area = useRef<HTMLTextAreaElement>(null);
  const undo = useRef<Draft[]>([]);
  const pasted = useRef<SelectionRange | null>(null);
  const inFlight = useRef(false);
  const stamp = useRef(0);
  const persisted = useRef(false);
  const flush = useRef<(() => Promise<void> | void) | null>(null);
  useLayoutEffect(() => {
    const previous = resumeRef.current;
    resumeRef.current = null;
    if (!previous || previous.path !== path || !area.current) return;
    area.current.setSelectionRange(previous.start, previous.end);
    area.current.scrollTop = previous.scroll;
  }, [resumeRef, path]);
  useEffect(() => {
    const finalWrite = () => flush.current?.();
    const unsubscribe = onDraftFlush(finalWrite);
    window.addEventListener('pagehide', finalWrite);
    return () => {
      unsubscribe();
      window.removeEventListener('pagehide', finalWrite);
      finalWrite();
    };
  }, []);
  // Write behind the typing loop. Flush the last edit on navigation or app close.
  useEffect(() => {
    if (!dirty && !persisted.current && !loaded.recovery) return;
    const serial = ++stamp.current;
    persisted.current = dirty;
    let transaction: Promise<void> | undefined;
    function sync() {
      if (transaction || inFlight.current) return transaction;
      transaction = draft(key, dirty ? { ...work, memo } : null)
        .then(() => {
          if (stamp.current === serial) drafted(dirty ? '임시 보관됨' : '');
        })
        .catch(() => drafted('임시 보관 실패 · 직접 저장하세요'));
      return transaction;
    }
    flush.current = sync;
    const timer = setTimeout(sync, 330);
    return () => clearTimeout(timer);
  }, [dirty, key, work, memo, loaded.recovery]);
  function detectRange() {
    const el = area.current;
    if (!el) return;
    select(
      el.selectionStart === el.selectionEnd
        ? null
        : { start: offset(work.text, el.selectionStart), end: offset(work.text, el.selectionEnd) },
    );
  }
  function edit(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const { value, selectionStart } = e.currentTarget;
    const type = e.nativeEvent instanceof InputEvent ? e.nativeEvent.inputType || '' : '';
    const selection = pasted.current;
    const paste =
      selection ||
      type.startsWith('insertFrom') ||
      type === 'insertReplacementText' ||
      type === 'insertLink';
    pasted.current = null;
    const history = undo.current;
    let next;
    if (type.startsWith('history')) {
      next = history.findLast((item) => displayText(item.text) === value);
    }
    history.push(work);
    if (history.length > Math.min(100, Math.max(2, Math.floor(4000000 / (work.text.length || 1)))))
      history.shift();
    const result =
      next ||
      editText(
        work,
        value,
        selectionStart,
        paste ? pasteKind : type.startsWith('history') ? 'unknown' : 'human',
        selection,
      );
    change(
      result.text === loaded.text
        ? { text: loaded.text, spans: loaded.spans, base: loaded.version }
        : result,
    );
    drafted('수정 중');
    select(null);
  }
  async function save(op: Mutation = 'save', values: Fields = {}) {
    if (busy || inFlight.current || writing || stale || (op === 'save' && !dirty)) return;
    const el = area.current;
    if (op === 'save' && el)
      resumeRef.current = {
        path,
        start: el.selectionStart,
        end: el.selectionEnd,
        scroll: el.scrollTop,
      };
    if (dirty) flush.current?.();
    inFlight.current = true;
    const result = await commit(op, {
      path,
      version: loaded.version,
      author,
      ...(op === 'save' ? { text: work.text, spans: work.spans, note: memo, kind: 'human' } : values),
    });
    if (!result) {
      inFlight.current = false;
      resumeRef.current = null;
      if (dirty) await draft(key, { ...work, memo }).catch(() => drafted('임시 보관 실패'));
      return;
    }
    stamp.current++;
    flush.current = null;
    persisted.current = false;
    await draft(key, null).catch(() => {});
    show(
      op === 'restore'
        ? '새 버전으로 복원했어요.'
        : op === 'attribute'
          ? '출처 표시를 기록했어요.'
          : 'v' + result.version + ' 저장 완료',
    );
  }
  async function send(values: Record<string, string>) {
    if (modal === 'attribute') {
      const kind = origins.find((x) => x === values.kind);
      if (kind && range) return save('attribute', { ...values, kind, ...range });
      return;
    }
    if (modal === 'export') {
      try {
        const result = await request('export', {
          path,
          version: loaded.version,
          includePrompts: !!values.prompts,
        });
        if (!result.cancelled) {
          close();
          setInfo('창작 기록을 저장했어요. ' + result.folder);
        }
      } catch (e) {
        setError(errorText(e));
      }
    }
    if (modal === 'copy')
      return commit('save', {
        path: newPath(values),
        version: 0,
        text: work.text,
        kind: 'human',
        author,
        spans: work.spans,
        note: path + ' v' + work.base + ' 임시본에서 복사',
      });
  }
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && !e.isComposing) {
        e.preventDefault();
        if (!document.querySelector('dialog[open]')) saveRef.current();
      }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, []);
  const latest = loaded.history[0];
  const panel = mode === 'edit';
  const canSave = dirty && !busy && !writing && !stale;
  const chars = useMemo(() => Array.from(work.text).length, [work.text]);
  return (
    <section className="paper-sheet" aria-label="원고 본문">
      <div className="paper-header">
        <div className="paper-tabs">
          {modes.map(([id, title, Icon]) => (
            <button
              key={id}
              aria-pressed={mode === id}
              onClick={() => {
                setMode(id);
                select(null);
              }}
            >
              <Icon />
              {title}
            </button>
          ))}
        </div>
        <button title="저장 이력과 버전 비교" onClick={() => open('history')}>
          <History />
          이력 {loaded.version}
        </button>
        <button
          title={dirty ? '변경 사항을 먼저 저장하세요.' : '저장 이력과 원고 내보내기'}
          disabled={dirty}
          onClick={() => open('export')}
        >
          <Download />
          내보내기
        </button>
        <button
          className="paper-save"
          disabled={!canSave}
          onClick={() => save()}
          title="버전 저장 (⌘/Ctrl + S)"
        >
          <Save />
          저장
        </button>
      </div>
      {!modal && error && (
        <div role="alert" className="paper-alert">
          {error}
          <button onClick={() => setError('')}>
            <X />
          </button>
        </div>
      )}
      {writing && (
        <div className="paper-alert">
          AI 편집 진행 중 · 임시본은 보관되며 작업 종료 후 저장할 수 있어요.
        </div>
      )}
      {info && (
        <div className="paper-alert">
          {info}
          <button aria-label="닫기" onClick={() => setInfo('')}>
            <X />
          </button>
        </div>
      )}
      <div className="paper-ident">
        <strong title={path}>{titleOf(path)}</strong>
        <span>
          v{loaded.version} · {byline(latest)}
        </span>
        {dirty && <button onClick={() => open('discard')}>수정 취소</button>}
      </div>
      {stale && (
        <div className="paper-alert">
          v{work.base}에서 고친 임시본이에요. 최신 원고를 덮어쓰지 않도록 사본으로 저장하세요.
          <button onClick={() => open('copy')}>사본 저장</button>
        </div>
      )}
      {panel && (
        <div className="paper-tools">
          <label>
            붙여넣기 출처
            <select
              value={pasteKind}
              onChange={(e) =>
                setPaste(origins.find((origin) => origin === e.target.value) ?? 'unknown')
              }
            >
              {origins.map((k) => (
                <option key={k} value={k}>
                  {originNames[k]}
                </option>
              ))}
            </select>
          </label>
          <button
            disabled={!range || dirty || writing}
            onClick={() => open('attribute')}
            title="저장한 본문에서 글을 선택해 출처와 근거를 기록하세요"
          >
            <Highlighter />
            선택 구간 출처
          </button>
          <button title="현재 글의 사본 만들기" onClick={() => open('copy')}>
            <FilePlus2 />
            사본 저장
          </button>
        </div>
      )}
      {mode === 'read' ? (
        <article className="paper-reader" tabIndex={0}>
          {work.text ? (
            <Markdown skipHtml components={readers}>
              {work.text}
            </Markdown>
          ) : (
            <button onClick={() => setMode('edit')}>
              <PenLine />첫 문장을 적어 보세요.
            </button>
          )}
        </article>
      ) : panel ? (
        <textarea
          ref={area}
          className="paper-input"
          spellCheck={false}
          autoFocus
          aria-label="원고 편집"
          placeholder="첫 문장을 여기에 써 보세요."
          value={displayText(work.text)}
          readOnly={busy}
          onPaste={(e) => {
            const el = e.currentTarget;
            const selection = { start: el.selectionStart, end: el.selectionEnd };
            pasted.current = selection;
            // Keep the selection through the native input event, including the
            // microtask checkpoint between paste and input. Expire cancelled pastes.
            setTimeout(() => {
              if (pasted.current === selection) pasted.current = null;
            }, 0);
          }}
          onChange={edit}
          onSelect={detectRange}
        />
      ) : (
        <>
          <Key {...work} />
          <p className="origin-hint">
            직접 입력과 사용자 표시, AI 반영, 미확인 구간을 구분해요. 출처 수정은 편집 탭에서 저장한
            글을 선택하세요.
          </p>
          <div className="paper-reader" tabIndex={0}>
            <MarkedText {...work} />
          </div>
        </>
      )}
      {panel && (
        <div className="paper-note">
          <input
            aria-label="기록자"
            value={author}
            maxLength={80}
            placeholder="이름 또는 필명"
            onChange={(e) => setAuthor(e.target.value)}
          />
          <input
            aria-label="수정 메모"
            value={memo}
            maxLength={1000}
            placeholder="이번에 직접 고친 부분과 이유를 남겨 보세요."
            onChange={(e) => setMemo(e.target.value)}
          />
        </div>
      )}
      <footer className="paper-foot">
        <span>{chars.toLocaleString('ko-KR')}자 · 공백 포함</span>
        <span>
          {dirty ? draftState + ' · 저장 전' : new Date(latest.at).toLocaleString('ko-KR') + ' 저장'}
        </span>
      </footer>
      {modal === 'history' && (
        <RevisionLog
          read={read}
          doc={loaded}
          restore={(version) => save('restore', { restoreVersion: version })}
          close={close}
          busy={busy || writing}
          warning={error}
          dirty={dirty}
        />
      )}
      {modal === 'discard' && (
        <Modal title="임시 수정 취소" close={close}>
          <div className="form">
            <p>이 문서의 임시 수정을 지우고 저장된 최신 버전을 불러올까요?</p>
            <button
              className="primary"
              onClick={async () => {
                inFlight.current = true;
                await draft(key, null);
                close();
                refresh();
              }}
            >
              최신 저장본 열기
            </button>
          </div>
        </Modal>
      )}
      {(modal === 'attribute' || modal === 'copy' || modal === 'export') && (
        <PaperDialog
          mode={modal}
          doc={loaded}
          range={range}
          initialShelf={path.split('/')[0]}
          close={close}
          busy={busy}
          warning={error}
          send={send}
          author={author}
        />
      )}
    </section>
  );
}

function newPath({ shelf, name }: Record<string, string>) {
  return shelf + '/' + name.trim().replace(/\.md$/i, '') + '.md';
}

export default function Manuscripts({
  api,
  p,
  paper,
  setPaper,
  tasks,
  missions,
  show,
}: Props<'api' | 'p' | 'tasks' | 'missions' | 'show'> & { paper: string; setPaper: Select }) {
  const resumeRef = useRef<Resume | null>(null);
  const [files, list] = useState<ManuscriptList['files']>([]);
  const [doc, load] = useState<Loaded | null>(null);
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [modal, toggle] = useState<DialogMode>(null);
  const [mode, setMode] = useState<EditMode>('read');
  const [serial, invalidate] = useState(0);
  const [author, setAuthor] = useState(() => localStorage.getItem('writer-name-' + p.id) || '');
  const request = useCallback(
    <K extends keyof Responses>(op: K, data: Fields = {}) =>
      api<Responses[K]>({ ...data, action: 'manuscript', projectId: p.id, op }),
    [api, p.id],
  );
  const read = useCallback<ReadRevision>(
    (path, version) => request('read', { path, version }),
    [request],
  );
  const lastKey = 'writer-last-' + p.id;
  const refresh = () => invalidate((n) => n + 1);
  const conflicts = (t: Pick<Task, 'status' | 'scope'>) =>
    ['queued', 'running'].includes(t.status) && (!t.scope || doc?.path.startsWith(t.scope + '/'));
  const writing =
    tasks.some((t) => conflicts(t) && t.runs.at(-1)?.write) ||
    missions.some((m) => m.editorId && conflicts(m));
  const wasWriting = useRef(writing);
  useEffect(() => {
    if (modal && !writing) return;
    if (wasWriting.current && !writing) {
      load(null);
      refresh();
    }
    wasWriting.current = writing;
  }, [writing, modal]);
  useEffect(() => {
    let active = true;
    async function get() {
      const result = await request('list');
      if (!active) return;
      list(result.files);
      const target = paper || localStorage.getItem(lastKey);
      const file =
        result.files.find((f) => f.path === target) ||
        result.files.find((f) => f.path.startsWith('원고/')) ||
        result.files[0];
      if (!file) {
        load(null);
        return;
      }
      const key = JSON.stringify([p.id, file.path]);
      const [saved, buffer] = await Promise.all([
        read(file.path),
        draft(key).catch(() => {
          if (active) fail('임시본을 확인할 수 없어요. 수정 후 저장 버튼을 눌러 주세요.');
          return null;
        }),
      ]);
      if (!active) return;
      const recovery = buffer && buffer.text !== saved.text ? buffer : null;
      localStorage.setItem(lastKey, file.path);
      load({ ...saved, recovery });
      if (recovery) setMode('edit');
    }
    get().catch((e) => {
      if (active) fail(errorText(e));
    });
    return () => {
      active = false;
    };
  }, [p.id, paper, serial, request, read, lastKey]);
  function choose(path: string) {
    if (path === doc?.path) return;
    fail('');
    load(null);
    setMode('read');
    setPaper(path);
  }
  function open(next: DialogMode) {
    fail('');
    toggle(next);
  }
  const close = () => open(null);
  async function commit(op: Mutation, values: Fields) {
    if (busy) return;
    fail('');
    wait(true);
    try {
      const result = await request(op, values);
      if (values.author) localStorage.setItem('writer-name-' + p.id, values.author);
      close();
      if (!values.version) {
        load(null);
        setPaper(result.path);
        setMode('edit');
        refresh();
      } else {
        if (op === 'attribute') setMode('origins');
        load(result);
      }
      return result;
    } catch (e) {
      fail(errorText(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="paper-room">
      <Shelf
        files={files}
        choose={choose}
        path={doc?.path}
        create={() => open('create')}
        refresh={() => {
          load(null);
          fail('');
          refresh();
        }}
        busy={busy}
      />
      {doc ? (
        <ManuscriptBody
          key={JSON.stringify([doc.path, doc.version, serial])}
          {...{
            read,
            request,
            loaded: doc,
            path: doc.path,
            mode,
            setMode,
            open,
            modal,
            busy,
            error,
            commit,
            show,
            author,
            setAuthor,
            close,
            refresh,
            writing,
            projectId: p.id,
            setError: fail,
            resumeRef,
          }}
        />
      ) : (
        <section className="paper-blank">
          <NotebookPen />
          <h2>
            {error
              ? '원고를 열지 못했어요.'
              : files.length
                ? '원고를 여는 중…'
                : '첫 글을 시작해 보세요.'}
          </h2>
          {!modal && error && <p role="alert">{error}</p>}
          {!files.length && (
            <button onClick={() => open('create')} className="primary">
              <Plus />첫 글 만들기
            </button>
          )}
        </section>
      )}
      {modal === 'create' && (
        <PaperDialog
          mode="create"
          busy={busy}
          warning={error}
          close={close}
          send={(values) =>
            commit('save', {
              version: 0,
              path: newPath(values),
              kind: 'human',
              author,
              text: '',
              note: '새 글',
            })
          }
        />
      )}
    </div>
  );
}
