import { memo, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUpRight, MessagesSquare, X } from 'lucide-react';
import { Avatar, ProviderBadge } from '@studio/office';
import { isActive, type Role, type Room, type Message } from '@studio/contracts';
import { currentDiscussion } from './meetings.ts';
import './meeting-peek.css';

const clock = new Intl.DateTimeFormat('ko-KR', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const Line = memo(function Line({ msg, role }: { msg: Message; role?: Role }) {
  return (
    <article className="peek-line">
      <Avatar id={msg.roleId} look={role?.look} size={27} />
      <div>
        <header>
          <strong>{msg.name}</strong>
          <time dateTime={msg.time}>{clock.format(new Date(msg.time))}</time>
        </header>
        <p>{msg.text}</p>
      </div>
    </article>
  );
});
interface Props {
  room: Room;
  active: Room[];
  byId: Map<string, Role>;
  select: (id: string) => void;
  full: (id: string) => void;
}
export default function MeetingPeek({ room, active, byId, select, full }: Props) {
  const log = useRef<HTMLDivElement>(null);
  const [detached, setDetached] = useState(false);
  const { question, speaker } = currentDiscussion(room);
  const live = isActive(room);
  const participants = room.roleIds.map((id) => byId.get(id)).filter((r) => r !== undefined);
  const name = (id: string) => byId.get(id)?.name ?? id;
  const status =
    room.status === 'failed'
      ? '회의 오류'
      : room.status === 'cancelled'
        ? '회의 중지'
        : !live
          ? '회의 종료'
          : room.status === 'queued'
            ? '발언 대기'
            : '회의 중';
  // Keep the reader's scroll position while they inspect an earlier turn.
  const tail = room.messages.slice(-20);
  const last = tail.at(-1)?.id;
  useLayoutEffect(() => {
    if (!detached && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [detached, last]);
  const upcoming = room.pendingRoleIds.filter((id) => id !== speaker);
  const agenda = room.messages.findLast((m) => m.roleId === 'director') ?? question;
  return (
    <aside className="peek" aria-label="회의 지켜보기">
      <header className="peek-top">
        <div>
          <span className={live ? 'peek-live' : ''}>{status}</span>
          <small>
            {room.managed ? '총괄 회의 · ' : ''}
            {room.mode === 'independent' ? '독립 의견' : '상호 토론'}
          </small>
        </div>
        <button aria-label="회의 보기 닫기" onClick={() => select('')}>
          <X />
        </button>
      </header>
      <div className="peek-topic">
        {active.some((other) => other.id !== room.id) ? (
          <select aria-label="지켜볼 회의" value={room.id} onChange={(e) => select(e.target.value)}>
            {(!live ? [room, ...active] : active).map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </select>
        ) : (
          <h2>{room.title}</h2>
        )}
        {agenda && agenda.text !== room.title && <p title={agenda.text}>{agenda.text}</p>}
        <div className="peek-people">
          {participants.map((role) => (
            <span key={role.id} data-speaking={role.id === speaker}>
              <Avatar id={role.id} look={role.look} size={20} />
              {role.name}
              <ProviderBadge role={role} config={room.models?.[role.id] ?? role} />
            </span>
          ))}
        </div>
      </div>
      <div
        className="peek-log"
        ref={log}
        tabIndex={0}
        role="log"
        aria-label="최근 발언"
        onScroll={(event) => {
          const el = event.currentTarget;
          setDetached(el.scrollHeight - el.scrollTop - el.clientHeight > 32);
        }}
      >
        {room.messages.length > tail.length && (
          <button className="peek-earlier" onClick={() => full(room.id)}>
            이전 발언 더 보기
          </button>
        )}
        {tail.map((msg) => (
          <Line key={msg.id} msg={msg} role={byId.get(msg.roleId)} />
        ))}
      </div>
      {detached && (
        <button className="peek-follow" onClick={() => setDetached(false)}>
          <ArrowDown />
          최근 발언
        </button>
      )}
      {live && (
        <div className="peek-turn" role="status">
          <strong>{speaker ? name(speaker) + ' 발언 준비 중' : '다음 발언 대기 중'}</strong>
          {upcoming.length > 0 && <small>다음 순서 · {upcoming.map(name).join(' → ')}</small>}
        </div>
      )}
      {room.error && <p className="peek-failure">{room.error}</p>}
      <footer>
        <button onClick={() => full(room.id)}>
          <MessagesSquare />
          전체 대화 보기
          <ArrowUpRight />
        </button>
      </footer>
    </aside>
  );
}
