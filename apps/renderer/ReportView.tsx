import type { Props, TeamMember } from './context.ts';
import type { Task, Run } from '@studio/contracts';
type Item = NonNullable<Run['items']>[number];
type FilePreview = { dataUrl?: string; text?: string; partial?: boolean };

import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronRight,
  ClipboardList,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Image,
  Link2,
  LoaderCircle,
  Maximize2,
  Monitor,
  RefreshCw,
  Save,
  X,
} from 'lucide-react';
import './report-view.css';

function fileSize(bytes?: number) {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(1) + ' KiB';
  return (bytes / 1024 ** 2).toFixed(1) + ' MiB';
}

function webAddress(value?: string) {
  if (!value) return;
  try {
    const url = new URL(value);
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url;
  } catch {
    // Keep a malformed result visible without making it actionable.
  }
}

function PreviewDialog({
  title,
  path,
  preview,
  save,
  busy,
  message,
  close,
}: {
  title: string;
  path?: string;
  preview: FilePreview;
  save: () => void;
  busy: boolean;
  message: string;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [actual, zoom] = useState(false);
  const image = preview.dataUrl;
  useEffect(() => {
    const current = dialog.current;
    if (!current) return;
    current.showModal();
    return () => current.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="report-focus"
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) close();
      }}
    >
      <div className="report-focus-body">
        <div className="report-tools">
          <strong>{title}</strong>
          {image && (
            <button type="button" aria-pressed={actual} onClick={() => zoom(!actual)}>
              {actual ? '화면 맞춤' : '원본 크기'}
            </button>
          )}
          <button type="button" onClick={save} disabled={busy}>
            <Download />
            사본 저장
          </button>
          <button type="button" aria-label="미리보기 닫기" onClick={close}>
            <X />
          </button>
        </div>
        <div className="report-focus-content" tabIndex={0}>
          {image ? (
            <img className={actual ? 'actual' : ''} src={image} alt={title} />
          ) : (
            <pre>{preview.text || '빈 파일입니다.'}</pre>
          )}
        </div>
        <small role="status">
          {message ||
            (preview.partial ? '앞부분만 표시했어요. 사본을 저장하면 전체를 볼 수 있어요.' : path)}
        </small>
      </div>
    </dialog>
  );
}

function Attachment({
  projectId,
  id,
  version,
  index,
  item,
  api,
  show,
}: Props<'api' | 'show'> & {
  projectId: string;
  id: string;
  version: number;
  index: number;
  item: Item;
}) {
  const link = item.type === 'link';
  const url = link ? webAddress(item.url) : undefined;
  const image = item.type === 'image' || item.preview === 'image';
  const Icon = link ? Link2 : image ? Image : FileText;
  const title = item.title || (link ? url?.host : item.path?.split('/').at(-1)) || '결과물';
  const error =
    item.error || (link ? !url && '열 수 없는 주소입니다.' : !item.path && '파일 경로가 없습니다.');
  const canPreview = !link && !error && item.preview !== 'none';
  const address = useRef<HTMLElement>(null);
  const [preview, setPreview] = useState<FilePreview | null>(null);
  const [failure, fail] = useState('');
  const [attempt, retry] = useState(0);
  const [expanded, expand] = useState(false);
  const [busy, wait] = useState(false);
  const [message, notice] = useState('');
  const request = (op: 'open' | 'export') =>
    api<{ cancelled?: boolean }>({ action: 'artifact', op, projectId, id, version, index });

  useEffect(() => {
    if (!canPreview) return;
    let active = true;
    async function read() {
      try {
        const result = await api<FilePreview>({
          action: 'artifact',
          op: 'preview',
          projectId,
          id,
          version,
          index,
        });
        if (!active) return;
        if (typeof result.text === 'string') {
          setPreview({ text: result.text, partial: result.partial });
        } else if (
          result.dataUrl &&
          /^data:image\/(png|jpe?g|gif|webp|avif|bmp);base64,/i.test(result.dataUrl)
        ) {
          setPreview({ dataUrl: result.dataUrl });
        } else fail('표시할 수 있는 미리보기가 없습니다.');
      } catch (e) {
        if (active) fail((e instanceof Error && e.message) || '미리보기를 불러올 수 없습니다.');
      }
    }
    read();
    return () => {
      active = false;
    };
  }, [api, projectId, id, version, index, canPreview, attempt]);

  async function perform(op: 'export' | 'open') {
    if (busy) return;
    wait(true);
    notice('');
    try {
      const result = await request(op);
      if (op === 'export' && !result?.cancelled) {
        notice('사본을 저장했어요.');
        show?.('사본을 저장했어요.');
      }
    } catch (e) {
      notice((e instanceof Error && e.message) || '요청을 처리하지 못했습니다.');
    } finally {
      wait(false);
    }
  }
  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url.href);
      notice('주소를 복사했어요.');
    } catch {
      if (address.current) window.getSelection()?.selectAllChildren(address.current);
      notice('선택한 주소를 ⌘ 또는 Ctrl + C로 복사하세요.');
    }
  }
  const save = () => perform('export');
  return (
    <section className="report-item" aria-label={title}>
      <div className="report-item-title">
        <Icon />
        <strong>{title}</strong>
        <small>{link ? url?.host : fileSize(item.size)}</small>
      </div>
      {item.caption && <p>{item.caption}</p>}
      <bdi className="report-path" dir="ltr" ref={address}>
        {link ? url?.href || item.url : item.path}
      </bdi>
      {error ? (
        <div className="report-warning">{error}</div>
      ) : link ? (
        <div className="report-tools">
          <button type="button" onClick={() => perform('open')} disabled={busy}>
            <ExternalLink />
            브라우저로 열기
          </button>
          <button type="button" onClick={copy}>
            <Copy />
            주소 복사
          </button>
        </div>
      ) : (
        <>
          {failure ? (
            <div className="report-warning">
              {failure}
              <button
                type="button"
                className="link"
                onClick={() => {
                  fail('');
                  setPreview(null);
                  retry(attempt + 1);
                }}
              >
                <RefreshCw />
                다시 시도
              </button>
            </div>
          ) : preview?.dataUrl ? (
            <button
              type="button"
              className="report-image"
              aria-label={title + ' 확대'}
              onClick={() => expand(true)}
            >
              <img
                loading="lazy"
                decoding="async"
                src={preview.dataUrl}
                alt={title}
                onError={() => fail('이미지를 표시할 수 없습니다.')}
              />
            </button>
          ) : preview ? (
            <pre className="report-excerpt">{preview.text?.slice(0, 650) || '빈 파일입니다.'}</pre>
          ) : canPreview ? (
            <small className="report-loading" role="status">
              <LoaderCircle className="spin" />
              미리보기 불러오는 중
            </small>
          ) : (
            <small>사본을 저장한 뒤 파일을 열어 보세요.</small>
          )}
          <div className="report-tools">
            {preview && !failure && (
              <button type="button" onClick={() => expand(true)}>
                {preview.dataUrl ? (
                  <>
                    <Maximize2 />
                    크게 보기
                  </>
                ) : (
                  <>
                    <BookOpen />
                    원문 읽기
                  </>
                )}
              </button>
            )}
            <button type="button" onClick={save} disabled={busy}>
              <Download />
              사본 저장
            </button>
            {preview?.partial && <small>앞부분만 표시</small>}
          </div>
        </>
      )}
      {message && <small role="status">{message}</small>}
      {expanded && preview && (
        <PreviewDialog
          title={title}
          path={item.path}
          preview={preview}
          busy={busy}
          save={save}
          message={message}
          close={() => expand(false)}
        />
      )}
    </section>
  );
}

export function ReportView({
  p,
  t,
  run,
  api,
  show,
}: Props<'p' | 'api' | 'show'> & { t: Task; run: Run }) {
  const items = run.items || [];
  const warnings = run.warnings || [];
  if (!items.length && !warnings.length) return null;
  return (
    <section className="report-results" aria-label="제출한 결과물">
      <h3>결과물 {items.length}건</h3>
      {warnings.map((warning, i) => (
        <div className="report-warning" key={i}>
          {warning}
        </div>
      ))}
      {items.map((item, index) => (
        <Attachment
          key={[p.id, t.id, run.version, index, item.path || item.url].join('/')}
          projectId={p.id}
          id={t.id}
          version={run.version}
          index={index}
          item={item}
          api={api}
          show={show}
        />
      ))}
    </section>
  );
}

const examples: [string, typeof Image, string][] = [
  ['이미지 시안', Image, '시안을 이미지로 첨부하고 각 안의 의도와 차이, 추천 이유를 짧게 써 줘.'],
  ['파일·원고', FileText, '최종 파일을 첨부하고 달라진 부분과 내가 확인할 대목을 짚어 줘.'],
  [
    '개발 서버',
    Monitor,
    '실행 중인 개발 서버가 있으면 접속을 확인한 링크와 테스트할 순서를 알려 줘. 접속하지 못했다면 이유를 적어 줘.',
  ],
  [
    '자료 조사',
    Globe,
    '핵심 결론을 먼저 쓰고 근거로 쓴 원문 링크마다 확인한 사실과 남은 의문을 덧붙여 줘.',
  ],
];

function SpecForm({ role, act, show, busy }: Props<'act' | 'show' | 'busy'> & TeamMember) {
  const original = role.reportSpec || '';
  const [spec, edit] = useState(original);
  const [saved, confirm] = useState(false);
  const changed = spec.trim() !== original;
  const update = (text: string) => {
    confirm(false);
    edit(text);
  };
  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !changed) return;
    act('reportSpec', { roleId: role.id, spec: spec.trim() }, () => {
      confirm(true);
      show?.('보고서 양식을 저장했어요.');
    });
  }
  return (
    <details className="report-spec">
      <summary>
        <ClipboardList />
        보고서 양식
        <small>{changed ? '저장 전' : original ? '직접 설정' : '공통 양식'}</small>
        <ChevronRight />
      </summary>
      <form onSubmit={save}>
        <small>
          {role.name}의 다음 업무부터 공통 양식에 아래 요청을 추가해요. 파일 편집 권한은 그대로예요.
        </small>
        <div className="report-tools" aria-label="예시 추가">
          {examples.map(([name, Icon, text]) => {
            const next = spec.trimEnd() ? spec.trimEnd() + '\n' + text : text;
            return (
              <button
                type="button"
                key={name}
                title={text}
                disabled={busy || next.length > 2000 || spec.includes(text)}
                onClick={() => update(next)}
              >
                <Icon />
                {name}
              </button>
            );
          })}
        </div>
        <label>
          보고 항목과 필요한 결과물
          <textarea
            rows={4}
            maxLength={2000}
            value={spec}
            disabled={busy}
            placeholder="예시를 누르거나 원하는 형식을 직접 적어 주세요."
            onChange={(e) => update(e.target.value)}
          />
        </label>
        <div className="report-spec-end">
          <small>{spec.length.toLocaleString('ko-KR')} / 2,000</small>
          <button type="button" className="link" disabled={busy || !spec} onClick={() => update('')}>
            공통 양식만 사용
          </button>
          <button type="submit" className="primary" disabled={busy || !changed}>
            <Save />
            양식 저장
          </button>
        </div>
        {saved && !changed && <small role="status">보고서 양식을 저장했어요.</small>}
      </form>
    </details>
  );
}

export function ReportSpec({
  p,
  role,
  act,
  show,
  busy,
}: Props<'p' | 'act' | 'show' | 'busy'> & TeamMember) {
  return <SpecForm key={p.id + '/' + role.id} role={role} act={act} show={show} busy={busy} />;
}
