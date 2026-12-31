import type { Props, Select } from './context.ts';
import { ownershipIndex, type Project, type Role } from '@studio/contracts';
interface FolderEntry {
  path: string;
  folder: boolean;
  name?: string;
  label?: string;
  mixed?: boolean;
  owners?: string[];
}
type ExplorerProps = Props<'p' | 'api' | 'act' | 'person' | 'assign' | 'editManuscript'>;
type TreeProps = Props<'p' | 'api'> & {
  owned: (entry: FolderEntry) => FolderEntry;
  current: string;
  choose: (entry: FolderEntry) => void;
  drill: Select;
};
type PreviewText = { text: string; partial: boolean };

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUp,
  NotebookPen,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  FolderTree,
  LockKeyhole,
  RefreshCw,
  UserRoundPlus,
} from 'lucide-react';
import { Avatar } from '@studio/office';
import './workspace.css';

const inside = (path: string, root: string) => path === root || path.startsWith(root + '/');
const basename = (path: string) => path.split('/').at(-1);
const parentOf = (path: string) => path.split('/').slice(0, -1).join('/');
const count = (n: number) => n.toLocaleString('ko-KR');

// Folder ownership can change while an expanded branch stays open. The project's
// bindings are authoritative for user-defined areas; game labels come from tree().
function ownerLookup(p: Project) {
  const index = ownershipIndex(p.areas, p.roles);
  return (entry: FolderEntry): FolderEntry =>
    !entry.path || (p.game && entry.owners) ? entry : { ...entry, ...index(entry.path) };
}
function worktreeAllowed(p: Project, role: Role) {
  return !!(p.game && p.guard && role.developmentArea && role.canWrite && role.provider !== 'claude');
}
function accessLabel(p: Project, role: Role, inArea: boolean) {
  if (!role.canWrite || role.provider === 'claude') return '검토 전용';
  if (worktreeAllowed(p, role)) return '워크트리 개발 가능';
  return p.guard || (p.game && !inArea) ? '작업본 편집 가능' : '편집 가능';
}

function Entries({ path, ctx, depth = 0 }: { path: string; ctx: TreeProps; depth?: number }) {
  const { p, api, current, choose, drill } = ctx;
  const [items, setItems] = useState<FolderEntry[]>([]);
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [expanded, setExpanded] = useState(new Set<string>());
  useEffect(() => {
    let disposed = false;

    api<{ entries: FolderEntry[]; total: number }>({ action: 'tree', projectId: p.id, path, offset })
      .then((result) => {
        if (disposed) return;
        setItems((previous) => (offset ? [...previous, ...result.entries] : result.entries));
        setTotal(result.total);
      })
      .catch((e) => {
        if (!disposed) setError(e.message);
      })
      .finally(() => {
        if (!disposed) setBusy(false);
      });
    return () => {
      disposed = true;
    };
  }, [api, p.id, path, offset, retry]);
  function toggle(e: FolderEntry, open: boolean) {
    const next = new Set(expanded);
    if (open) next.add(e.path);
    else next.delete(e.path);
    setExpanded(next);
  }
  function branch(entry: FolderEntry) {
    const e = ctx.owned(entry);
    const open = expanded.has(e.path);
    const selected = current === e.path;
    const Icon = e.folder ? (open ? FolderOpen : Folder) : FileText;
    const label = e.mixed ? '여러 담당' : e.label;
    return (
      <li key={e.path}>
        <button
          type="button"
          className={'ws-entry' + (e.folder ? ' ws-folder' : '')}
          style={{ paddingLeft: 10 + Math.min(depth, 7) * 14 }}
          aria-current={selected ? 'true' : undefined}
          aria-expanded={e.folder ? open : undefined}
          title={e.path + ' · ' + label}
          onClick={() => {
            choose(entry);
            if (e.folder) toggle(e, !open);
          }}
        >
          {e.folder ? <ChevronRight className="ws-chevron" /> : <span className="ws-chevron" />}
          <Icon />
          <span className="ws-filename">{e.name}</span>
          <span className={'ws-owner-label' + (!e.owners?.length && !e.mixed ? ' empty-label' : '')}>
            {label}
          </span>
        </button>
        {open && <Entries path={e.path} ctx={ctx} depth={depth + 1} />}
      </li>
    );
  }
  return (
    <ul className="ws-entries" aria-label={(path || p.name) + ' 항목'} aria-busy={busy}>
      {items.map(branch)}
      {(busy || error || !items.length || items.length < total) && (
        <li className="ws-more" style={{ paddingLeft: 16 + Math.min(depth, 6) * 14 }}>
          {busy ? (
            '불러오는 중…'
          ) : error ? (
            <>
              <span role="alert">{error}</span>
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setBusy(true);
                  setRetry((v) => v + 1);
                }}
              >
                다시 시도
              </button>
            </>
          ) : !items.length ? (
            '빈 폴더입니다.'
          ) : (
            <button
              type="button"
              onClick={() => {
                setBusy(true);
                setOffset(items.length);
              }}
            >
              더 보기 · {count(items.length)} / {count(total)}
            </button>
          )}
        </li>
      )}
      {depth >= 7 && items.length > 0 && (
        <li className="ws-more">
          <button type="button" onClick={() => drill(path)}>
            이 폴더부터 보기
          </button>
        </li>
      )}
    </ul>
  );
}

function Preview({ api, projectId, path }: Props<'api'> & { projectId: string; path: string }) {
  const [file, setFile] = useState<PreviewText | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let disposed = false;
    api<PreviewText>({ action: 'preview', projectId, path })
      .then((data) => {
        if (!disposed) setFile(data);
      })
      .catch((e) => {
        if (!disposed) setError(e.message);
      });
    return () => {
      disposed = true;
    };
  }, [api, projectId, path]);
  return (
    <section className="ws-preview">
      <header>
        <h3>미리보기</h3>
        {file?.partial && <span>앞부분만 표시</span>}
      </header>
      {file?.text ? (
        <pre tabIndex={0} aria-label={basename(path) + ' 내용'}>
          {file.text}
        </pre>
      ) : (
        <p className="ws-note" role="status">
          {error || (file ? '빈 파일입니다.' : '내용을 불러오는 중…')}
        </p>
      )}
    </section>
  );
}

function AreaLinks({ areas, p, drill }: Props<'p'> & { areas: Project['areas']; drill: Select }) {
  return (
    <section className="ws-areas">
      <header>
        <h3>담당 폴더</h3>
        <span>{count(areas.length)}개</span>
      </header>
      {areas.length ? (
        <ul>
          {areas.map((area) => {
            const names = area.ids
              .map((id) => {
                const role = p.roles.find((r) => r.id === id);
                if (!role) return;
                return role.name + ' · ' + accessLabel(p, role, true);
              })
              .filter(Boolean)
              .join(', ');
            return (
              <li key={area.path}>
                <button type="button" onClick={() => drill(area.path)} title={area.path}>
                  <Folder />
                  <span>
                    <strong>{area.path}</strong>
                    <small>{names || '담당자 없음'}</small>
                  </span>
                  <ChevronRight />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="ws-note">
          {p.game || p.guard
            ? '등록된 담당 폴더가 없습니다.'
            : '직원에게는 개인 폴더가 있습니다. 프로젝트 파일도 맡기려면 왼쪽에서 하위 폴더를 골라 직원을 지정하세요.'}
        </p>
      )}
    </section>
  );
}

function Binding({ p, entry, act, drill }: Props<'p' | 'act'> & { entry: FolderEntry; drill: Select }) {
  const exact = p.bindings?.find((b) => b.path === entry.path);
  const above = p.bindings?.find((b) => b.path !== entry.path && inside(entry.path, b.path));
  const [picked, setPicked] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const assigned = new Set((p.bindings || []).filter((b) => b.path !== entry.path).map((b) => b.id));
  const eligible = p.roles.filter((r) => r.canWrite && r.provider !== 'claude');
  const editors = eligible.filter((r) => !assigned.has(r.id));
  const selected = editors.some((r) => r.id === picked) ? picked : '';
  if (above)
    return (
      <div className="ws-note">
        상위 폴더의 담당자를 따릅니다.{' '}
        <button type="button" className="link" onClick={() => drill(above.path)}>
          {above.path} 열기
        </button>
      </div>
    );
  if (entry.mixed)
    return (
      <p className="ws-note">
        아래에 담당자가 지정된 폴더가 있습니다. 해당 폴더에서 변경할 수 있습니다.
      </p>
    );
  async function save(roleId: string) {
    if (saving) return;
    setSaving(true);
    setMessage('');
    try {
      await act('bind', { path: entry.path, roleId }, () => {
        setPicked('');
        setMessage(roleId ? '담당자를 지정했습니다.' : '담당 연결을 해제했습니다.');
      });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className="ws-bind">
      <header>
        <h3>폴더 담당 {exact ? '변경' : '지정'}</h3>
        {exact && (
          <button type="button" disabled={saving} onClick={() => save('')}>
            연결 해제
          </button>
        )}
      </header>
      {editors.length ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (selected && selected !== exact?.id) save(selected);
          }}
        >
          <select
            disabled={saving}
            aria-label="폴더 담당자"
            value={selected || exact?.id || ''}
            onChange={(e) => {
              setPicked(e.target.value);
              setMessage('');
            }}
          >
            <option value="" disabled>
              담당자 선택
            </option>
            {editors.map((r) => (
              <option value={r.id} key={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="primary"
            disabled={!selected || selected === exact?.id || saving}
          >
            {saving ? '저장 중…' : exact ? '변경' : '지정'}
          </button>
        </form>
      ) : (
        <p className="ws-note">
          {eligible.length
            ? '모두 다른 폴더를 맡고 있어요. 직원을 옮기려면 기존 폴더에서 연결을 해제하세요.'
            : '편집 가능한 직원을 먼저 등록하세요.'}
        </p>
      )}
      <small role="status">{message || '직원 한 명이 한 폴더와 그 하위 항목을 맡습니다.'}</small>
    </section>
  );
}

function OwnerPanel({
  p,
  entry,
  person,
  assign,
}: Props<'p' | 'person' | 'assign'> & { entry: FolderEntry }) {
  const owners = p.roles.filter((r) => entry.owners?.includes(r.id));
  return (
    <section className="ws-owners">
      <header>
        <h3>담당자</h3>
        <span>{entry.mixed ? '하위 항목별로 다름' : entry.label}</span>
      </header>
      {owners.map((role) => {
        const area = p.areas?.find((a) => inside(entry.path, a.path) && a.ids.includes(role.id));
        const parent = p.roles.find((r) => r.id === role.parentId);
        const access = accessLabel(p, role, !!area);
        const develop = worktreeAllowed(p, role);
        return (
          <div className="ws-owner" key={role.id}>
            <button type="button" onClick={() => person(role.id)} title={role.description}>
              <Avatar id={role.id} look={role.look} size={32} />
              <span>
                <strong>{role.name}</strong>
                <small>
                  {parent ? parent.name + ' · ' : ''}
                  {access}
                </small>
              </span>
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() =>
                develop
                  ? assign('producer', { request: role.name + ' 담당으로 ' + entry.path + '에서 ' })
                  : assign(role.id, { scope: area?.path || entry.path })
              }
            >
              <UserRoundPlus />
              {develop ? '총괄에 개발 요청' : '업무 맡기기'}
            </button>
          </div>
        );
      })}
      {!owners.length && !entry.folder && (
        <p className="ws-note">파일의 담당자는 소속 폴더에서 지정합니다.</p>
      )}
    </section>
  );
}

function Explorer({ p, api, act, person, assign, editManuscript }: ExplorerProps) {
  const [base, setBase] = useState('');
  const [selected, setSelected] = useState<FolderEntry>({ path: '', folder: true });
  const [rev, setRev] = useState(0);
  const areas = p.areas || [];
  const owned = useMemo(() => ownerLookup(p), [p]);
  const entry = owned(selected);
  const path = entry.path;
  const crumbs = path ? path.split('/') : [];
  const children = path ? areas.filter((a) => inside(a.path, path) && a.path !== path) : areas;
  function drill(folder: string) {
    setBase(folder);
    setSelected({ path: folder, folder: true, name: basename(folder) });
  }
  return (
    <section className="ws-area" aria-label="프로젝트 파일과 담당자">
      <div className="ws-card">
        <div className="ws-toolbar">
          <button
            type="button"
            title="상위 폴더"
            aria-label="상위 폴더"
            disabled={!path}
            onClick={() => drill(parentOf(path))}
          >
            <ArrowUp />
          </button>
          <div className="ws-breadcrumb" aria-label="현재 경로">
            <button type="button" title={p.path} onClick={() => drill('')}>
              <FolderTree />
              {p.name}
            </button>
            {crumbs.map((part, i) => {
              const dest = crumbs.slice(0, i + 1).join('/');
              return (
                <span key={dest}>
                  <ChevronRight />
                  {i === crumbs.length - 1 && !entry.folder ? (
                    <b>{part}</b>
                  ) : (
                    <button type="button" onClick={() => drill(dest)}>
                      {part}
                    </button>
                  )}
                </span>
              );
            })}
          </div>
          {areas.length > 0 && (
            <select aria-label="담당 폴더 바로가기" value="" onChange={(e) => drill(e.target.value)}>
              <option value="" disabled>
                담당 폴더 바로가기
              </option>
              {areas.map((a) => (
                <option key={a.path} value={a.path}>
                  {a.path}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            aria-label="파일 목록 새로고침"
            title="파일 목록 새로고침"
            onClick={() => {
              drill(base);
              setRev((n) => n + 1);
            }}
          >
            <RefreshCw />
          </button>
        </div>
        <div className="ws-panes">
          <div className="ws-tree">
            <header>
              <h3>{base ? basename(base) : '프로젝트 파일'}</h3>
              <span>담당</span>
            </header>
            <div className="ws-scroll" key={rev + ':' + base}>
              {base && (
                <button type="button" className="ws-back" onClick={() => drill(parentOf(base))}>
                  <ArrowUp />
                  상위 폴더
                </button>
              )}
              <Entries path={base} ctx={{ p, api, owned, current: path, choose: setSelected, drill }} />
            </div>
          </div>
          <div className="ws-detail" key={path}>
            <div className="ws-heading">
              {entry.folder ? <FolderOpen /> : <FileText />}
              <div>
                <h2>{entry.name || p.name}</h2>
                <p>{path || p.path}</p>
              </div>
            </div>
            {p.writerSourceId && !entry.folder && /^(원고|설정)\/.+\.(md|txt)$/i.test(path) && (
              <button type="button" className="secondary" onClick={() => editManuscript(path)}>
                <NotebookPen />
                원고 편집실에서 열기
              </button>
            )}
            {p.guard && (
              <div className="ws-policy">
                <LockKeyhole />
                {typeof p.guard === 'string' ? p.guard : '검토 전용 프로젝트입니다.'}
              </div>
            )}
            {path && <OwnerPanel p={p} entry={entry} person={person} assign={assign} />}
            {path && !p.game && !p.guard && entry.folder && (
              <Binding p={p} entry={entry} act={act} drill={drill} />
            )}
            {entry.folder && (children.length > 0 || !path) && (
              <AreaLinks p={p} areas={children} drill={drill} />
            )}
            {entry.folder && path && base !== path && (
              <button className="ws-open" type="button" onClick={() => drill(path)}>
                <FolderOpen />이 폴더부터 보기
              </button>
            )}
            {!entry.folder && <Preview api={api} projectId={p.id} path={path} />}
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Workspace(props: ExplorerProps) {
  return <Explorer key={props.p.id} {...props} />;
}
