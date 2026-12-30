import React, { useId, useState } from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import { Avatar } from './Studio.jsx';
import './org.css';

function Profile({ role, state, child, person }) {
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
    </button>
  );
}

function Branch({ role, members, status, person, add }) {
  const id = useId();
  const [expanded, setExpanded] = useState(null);
  const open = expanded ?? members.length > 0;
  const active = members.some((member) => status(member) === '작업 중');
  const pending = members.some((member) => status(member) === '검토 대기');
  const toggle = () => setExpanded(!open);
  const register = () => {
    setExpanded(true);
    add(role.id);
  };
  function onKeyDown(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const item = event.currentTarget;
    const root = item.querySelector('.ais-org-profile');
    const child = event.target.closest('.ais-org-children');
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (child) root.focus();
      else setExpanded(false);
    }
    if (event.key === 'ArrowRight' && !child) {
      event.preventDefault();
      if (open) item.querySelector('.ais-org-children button')?.focus();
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

function moveFocus(event) {
  if (
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)
  )
    return;
  const items = [...event.currentTarget.querySelectorAll('.ais-org-profile')];
  if (!items.length) return;
  event.preventDefault();
  const row = event.target.closest('.ais-org-row, .ais-org-children li');
  const index = items.indexOf(row?.querySelector('.ais-org-profile'));
  const next = { Home: 0, End: items.length - 1, ArrowDown: index + 1, ArrowUp: index - 1 }[event.key];
  items[Math.max(0, Math.min(items.length - 1, next))].focus();
}

export default function OrgTree({ p, running = [], review = [], person, add }) {
  const roots = p.roles.filter((r) => !r.parentId);
  const children = new Map();
  for (const member of p.roles) {
    if (!member.parentId) continue;
    if (!children.has(member.parentId)) children.set(member.parentId, []);
    children.get(member.parentId).push(member);
  }
  const busy = new Set(running.map((t) => t.roleId));
  const waiting = new Set(review.map((t) => t.roleId));
  const status = (role) => (busy.has(role.id) ? '작업 중' : waiting.has(role.id) ? '검토 대기' : '');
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
