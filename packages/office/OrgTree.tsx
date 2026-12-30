import type { KeyboardEvent } from 'react';
import type { OfficeRole } from './model.ts';
type Assignment = { roleId: string };
type Command = (id: string) => void;
type Create = (id?: string) => void;
import { useId, useState } from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import { Avatar } from './Animals.tsx';
import { ProviderBadge } from './ProviderBadge.tsx';
import './org.css';

function Profile({
  role,
  state,
  child,
  person,
}: {
  role: OfficeRole;
  state: string;
  child?: boolean;
  person: Command;
}) {
  const label = [role.name, state].filter(Boolean).join(' · ');
  return (
    <button
      type="button"
      className="ais-org-profile"
      aria-label={label}
      title={label}
      onClick={() => person(role.id)}
    >
      <span className="ais-org-face">
        <Avatar id={role.id} look={role.look} size={child ? 21 : 25} />
        {state && <i className={state === '작업 중' ? 'active' : 'waiting'} />}
      </span>
      <span className="ais-org-name">{role.name}</span>
      <ProviderBadge role={role} />
    </button>
  );
}

function Branch({
  role,
  members,
  status,
  person,
  add,
}: {
  role: OfficeRole;
  members: OfficeRole[];
  status: (r: OfficeRole) => string;
  person: Command;
  add: Create;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState<boolean | null>(null);
  const open = expanded ?? members.length > 0;
  const active = members.some((member) => status(member) === '작업 중');
  const pending = members.some((member) => status(member) === '검토 대기');
  const toggle = () => setExpanded(!open);
  const register = () => {
    setExpanded(true);
    add(role.id);
  };
  function onKeyDown(event: KeyboardEvent<HTMLLIElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const item = event.currentTarget;
    const root = item.querySelector<HTMLButtonElement>('.ais-org-profile');
    const child = event.target instanceof Element && event.target.closest('.ais-org-children');
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (child) root?.focus();
      else setExpanded(false);
    }
    if (event.key === 'ArrowRight' && !child) {
      event.preventDefault();
      if (open) item.querySelector<HTMLButtonElement>('.ais-org-children button')?.focus();
      else setExpanded(true);
    }
  }
  return (
    <li className="ais-org-branch" onKeyDown={onKeyDown}>
      <div className="ais-org-row">
        <button
          type="button"
          className="ais-org-toggle"
          aria-expanded={open}
          aria-controls={id}
          aria-label={
            role.name + ' 서브에이전트 ' + members.length + '명 ' + (open ? '접기' : '펼치기')
          }
          onClick={toggle}
        >
          <ChevronRight />
        </button>
        <Profile role={role} state={status(role)} person={person} />
        {!!members.length && (
          <span
            className={'ais-org-count' + (open ? '' : active ? ' active' : pending ? ' waiting' : '')}
            title={'서브에이전트 ' + members.length + '명'}
          >
            {members.length}
          </span>
        )}
        <button
          type="button"
          className="ais-org-add"
          title={role.name + ' 서브에이전트 등록'}
          aria-label={role.name + ' 서브에이전트 등록'}
          onClick={register}
        >
          <Plus />
        </button>
      </div>
      <ul id={id} className="ais-org-children" aria-label={role.name + ' 서브에이전트'} hidden={!open}>
        {open &&
          members.map((member) => (
            <li key={member.id}>
              <Profile child role={member} state={status(member)} person={person} />
            </li>
          ))}
        {!members.length && (
          <li>
            <button className="ais-org-first" type="button" onClick={register}>
              <Plus />첫 서브에이전트 등록
            </button>
          </li>
        )}
      </ul>
    </li>
  );
}

function moveFocus(event: KeyboardEvent<HTMLElement>) {
  if (
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)
  )
    return;
  const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('.ais-org-profile')];
  if (!items.length) return;
  event.preventDefault();
  const row =
    event.target instanceof Element && event.target.closest('.ais-org-row, .ais-org-children li');
  const index = row ? items.findIndex((item) => row.contains(item)) : -1;
  const next =
    { Home: 0, End: items.length - 1, ArrowDown: index + 1, ArrowUp: index - 1 }[event.key] ?? 0;
  items[Math.max(0, Math.min(items.length - 1, next))].focus();
}

export default function OrgTree({
  p,
  running = [],
  review = [],
  person,
  add,
}: {
  p: { id: string; roles: OfficeRole[] };
  running?: Assignment[];
  review?: Assignment[];
  person: Command;
  add: Create;
}) {
  const roots = p.roles.filter((r) => !r.parentId);
  const children = new Map<string, OfficeRole[]>();
  for (const member of p.roles) {
    if (!member.parentId) continue;
    if (!children.has(member.parentId)) children.set(member.parentId, []);
    children.get(member.parentId)!.push(member);
  }
  const busy = new Set(running.map((t) => t.roleId));
  const waiting = new Set(review.map((t) => t.roleId));
  const status = (role: OfficeRole) =>
    busy.has(role.id) ? '작업 중' : waiting.has(role.id) ? '검토 대기' : '';
  return (
    <section className="ais-org" aria-label="직원 바로가기" onKeyDown={moveFocus}>
      <div className="ais-org-head">
        <div>
          <strong>직원 바로가기</strong>
          <div>
            직군 {roots.length} · 서브에이전트 {p.roles.length - roots.length}
          </div>
        </div>
        <button
          type="button"
          className="ais-org-add"
          onClick={() => add()}
          title="새 직군 등록"
          aria-label="새 직군 등록"
        >
          <Plus />
        </button>
      </div>
      <ul className="ais-org-list" key={p.id} aria-label="직군·서브에이전트">
        {roots.map((role) => (
          <Branch
            key={role.id}
            role={role}
            members={children.get(role.id) ?? []}
            status={status}
            person={person}
            add={add}
          />
        ))}
      </ul>
    </section>
  );
}
