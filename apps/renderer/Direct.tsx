import type { Props } from './context.ts';
import type { Role, Room } from '@studio/contracts';
type ConversationProps = Props<
  'detail' | 'p' | 'act' | 'busy' | 'person' | 'onRoom' | 'assign' | 'conn'
> & {
  role: Role;
  room?: Room;
  loading: boolean;
  draftKey: string;
  close: () => void;
};
import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  CircleAlert,
  ClipboardPlus,
  Clock3,
  LoaderCircle,
  Maximize2,
  RefreshCw,
  Send,
  Square,
  X,
} from 'lucide-react';
import Markdown from 'react-markdown';
import { Avatar } from '@studio/office';
import {
  ModelPicker,
  ReplyModel,
  useRoomModels,
  useMessageKeys,
  useDelegationPreview,
} from '@studio/collaboration';
import { isActive } from '@studio/contracts';
import { date } from './ui.tsx';
import ChatDelivery from './ChatDelivery.tsx';
import './direct.css';

// Unsent text only lives in this renderer. A panel can close or switch projects without losing it.
const drafts = new Map<string, string>();
const ideas = [
  ['최근 업무', '최근에 맡은 업무와 현재 진행 상황을 간단히 정리해 줘.'],
  ['다음 할 일', '지금 가장 먼저 할 일과 그 이유를 알려 줘.'],
];
const markdown = {
  img: () => null,
  a: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
};
const Answer = memo(function Answer({ text }: { text: string }) {
  return (
    <Markdown skipHtml components={markdown}>
      {text}
    </Markdown>
  );
});

function newestDirect(rooms: Room[], projectId: string, roleId: string) {
  let latest: Room | undefined;
  for (const room of rooms || []) {
    if (
      room.projectId !== projectId ||
      room.managed ||
      room.missionId ||
      room.roleIds.length !== 1 ||
      room.roleIds[0] !== roleId
    )
      continue;
    if (!latest || room.updated > latest.updated) latest = room;
  }
  return latest;
}

const Messages = memo(function Messages({
  role,
  roles,
  room,
  detail,
}: { role: Role; roles: Role[]; room: Room } & Props<'detail'>) {
  const contents = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [away, setAway] = useState(false);
  const pinned = useRef(true);
  const last = room.messages.at(-1);
  function bottom() {
    const el = list.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }
  useLayoutEffect(() => {
    if (!list.current) return;
    const observer = new ResizeObserver(() => {
      if (pinned.current) bottom();
    });
    observer.observe(list.current);
    if (contents.current) observer.observe(contents.current);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (pinned.current || last?.roleId === 'director') bottom();
  }, [last?.id, last?.roleId, room.status]);
  return (
    <div className="direct-transcript">
      <div
        ref={list}
        role="log"
        tabIndex={0}
        aria-label={role.name + ' 대화 기록'}
        onScroll={(e) => {
          const el = e.currentTarget;
          pinned.current = el.scrollHeight - el.clientHeight - el.scrollTop <= 68;
          setAway(!pinned.current);
        }}
      >
        <div ref={contents}>
          {room.messages.map((m) => {
            const mine = m.roleId === 'director';
            const sender = role.id === m.roleId ? role : roles.find((r) => r.id === m.roleId);
            return (
              <article className={'direct-line' + (mine ? ' mine' : '')} key={m.id}>
                {!mine && <Avatar id={m.roleId} look={sender?.look} size={28} />}
                <div>
                  <div className="direct-meta">
                    <b>{mine ? '나' : m.name || sender?.name}</b>
                    {!mine && <ReplyModel message={m} />}
                    <time dateTime={m.time}>{date(m.time)}</time>
                  </div>
                  <div className="direct-message">
                    {mine ? (
                      m.text
                    ) : m.delivery ? (
                      <ChatDelivery projectId={room.projectId} message={m} detail={detail}>
                        <Answer text={m.text} />
                      </ChatDelivery>
                    ) : (
                      <Answer text={m.text} />
                    )}
                  </div>
                </div>
              </article>
            );
          })}
          {room.status === 'failed' && (
            <p className="direct-alert" role="alert">
              <CircleAlert />
              {room.error || '답변을 받지 못했습니다. 다시 질문해 주세요.'}
            </p>
          )}
          {room.status === 'cancelled' && (
            <p className="direct-caption" role="status">
              답변을 중지했습니다. 다시 메시지를 보내면 대화가 이어집니다.
            </p>
          )}
        </div>
      </div>
      {away && (
        <button className="direct-jump" onClick={bottom}>
          <ArrowDown />
          최근 메시지
        </button>
      )}
    </div>
  );
});

function Conversation({
  role,
  room,
  loading,
  draftKey,
  act,
  busy,
  person,
  onRoom,
  assign,
  detail,
  close,
  p,
  conn,
}: ConversationProps) {
  const [text, setText] = useState(() => drafts.get(draftKey) || '');
  const input = useRef<HTMLTextAreaElement>(null);
  const { composing, bindings } = useMessageKeys(send);
  const hint = useId();
  const pending = room && isActive(room);
  const speakers = useMemo(() => [role.id], [role.id]);
  const preview = useDelegationPreview(text, p.roles, speakers);
  const selection = useRoomModels(p, room, speakers);
  const config = selection.members[0].config;
  const runner = config.provider === 'claude' ? 'Claude Code' : 'Codex CLI';
  const connection = config.provider === 'claude' ? p.claude : conn;
  const disabled =
    busy ||
    loading ||
    pending ||
    !!selection.invalid ||
    (!preview && !connection?.connected) ||
    !text.trim();
  useLayoutEffect(() => {
    const opener = document.activeElement;
    const panel = input.current?.closest('.direct-chat');
    input.current?.focus({ preventScroll: true });
    return () => {
      if (
        panel?.contains(document.activeElement) &&
        opener instanceof HTMLElement &&
        opener.isConnected
      )
        opener.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        event.isComposing ||
        event.keyCode === 229 ||
        composing.current ||
        document.querySelector('dialog[open],[aria-modal=true]')
      )
        return;
      event.preventDefault();
      close();
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [close, composing]);
  function edit(value: string) {
    if (value) drafts.set(draftKey, value);
    else drafts.delete(draftKey);
    setText(value);
  }
  function send() {
    if (disabled || composing.current) return;
    const body = text.trim();
    const data = {
      text: body,
      roleIds: [role.id],
      mode: 'discussion' as const,
      models: selection.models,
      ...(room ? { id: room.id } : { title: body.replace(/\s+/g, ' ').slice(0, 48) }),
    };
    act(room ? 'say' : 'room', data, () => {
      selection.submitted();
      // A reply to the request can arrive while the next draft is being written.
      if (drafts.get(draftKey) === text) edit('');
    });
    input.current?.focus({ preventScroll: true });
  }
  return (
    <section className="direct-chat" data-studio-chat-open="" aria-label={role.name + ' 1:1 대화'}>
      <div className="direct-top">
        <button
          className="direct-person"
          onClick={() => person(role.id)}
          aria-label={role.name + ' 프로필 보기'}
        >
          <Avatar id={role.id} look={role.look} size={39} />
          <span>
            <strong>{role.name}</strong>
            <small title={runner + ' · ' + (config.model || '기본 모델')}>
              <i className={connection?.connected ? 'connected' : ''} />
              {runner} · {config.model || '기본 모델'}
            </small>
          </span>
        </button>
        {room && (
          <button
            className="direct-icon"
            title="대화 전체 화면"
            aria-label="대화 전체 화면"
            onClick={() => onRoom(room.id)}
          >
            <Maximize2 />
          </button>
        )}
        <button
          className="direct-icon"
          title="대화 닫기 (Esc)"
          aria-label="대화 닫기"
          aria-keyshortcuts="Escape"
          onClick={close}
        >
          <X />
        </button>
      </div>
      {loading ? (
        <div className="direct-intro" role="status">
          <LoaderCircle className="spin" />
          대화를 불러오는 중입니다.
        </div>
      ) : room ? (
        <Messages key={room.id} room={room} role={role} roles={p.roles} detail={detail} />
      ) : (
        <div className="direct-intro">
          <Avatar id={role.id} look={role.look} size={74} />
          <h3>{role.name}</h3>
          <p>{role.description}</p>
          <div className="direct-ideas">
            {!text &&
              ideas.map(([label, draft]) => (
                <button
                  key={label}
                  onClick={() => {
                    edit(draft);
                    input.current?.focus();
                  }}
                >
                  {label}
                </button>
              ))}
          </div>
        </div>
      )}
      {pending ? (
        <div className="direct-progress">
          {room.status === 'queued' ? <Clock3 /> : <LoaderCircle className="spin" />}
          <div role="status">
            <strong>{room.status === 'queued' ? '답변 대기 중' : '답변 작성 중'}</strong>
            <small title={room.progress}>{room.progress}</small>
          </div>
          <button
            disabled={busy || room.progress === '중지 요청 중'}
            onClick={() => act('stopRoom', { id: room.id }, () => {})}
          >
            <Square />
            중지
          </button>
        </div>
      ) : (
        !preview &&
        !connection?.connected && (
          <div className="direct-progress offline" role="status">
            {connection?.pending ? (
              <>
                <LoaderCircle className="spin" />
                연결 확인 중
              </>
            ) : (
              <>
                <CircleAlert />
                <span>{runner} 로그인을 확인하세요.</span>
                <button disabled={busy} onClick={() => act('refresh', {}, () => {})}>
                  <RefreshCw />
                  다시 확인
                </button>
              </>
            )}
          </div>
        )
      )}
      <div className="direct-compose">
        <ModelPicker selection={selection} disabled={busy || loading || pending} />
        <div className="direct-input">
          <textarea
            ref={input}
            value={text}
            aria-label="메시지"
            aria-describedby={hint}
            maxLength={8000}
            rows={2}
            placeholder={pending ? '다음 메시지를 미리 적어 두세요' : '메시지를 입력하세요'}
            onChange={(event) => edit(event.target.value)}
            {...bindings}
          />
          <div>
            <button
              className="direct-assign"
              disabled={busy}
              title="작성한 메시지를 업무 초안으로 열기"
              onClick={() =>
                assign(role.id, {
                  request: text.trim(),
                  title: text.trim().split('\n')[0].slice(0, 60),
                })
              }
            >
              <ClipboardPlus />
              {role.id === 'producer' ? '팀 업무로 맡기기' : '업무로 맡기기'}
            </button>
            <button className="direct-send" disabled={disabled} onClick={send}>
              <Send />
              보내기
            </button>
          </div>
        </div>
        <p id={hint} className="direct-caption">
          <span aria-live="polite">
            {preview ?? '“디자인팀에 화면 캡처 부탁해”라고 보내면 자동 배정'}
          </span>
          <br />
          Enter 전송 · Shift+Enter 줄바꿈
        </p>
      </div>
    </section>
  );
}

export function Direct({
  p,
  roleId,
  rooms,
  act,
  busy,
  person,
  onRoom,
  assign,
  detail,
  close,
  conn,
}: Props<'detail' | 'p' | 'rooms' | 'act' | 'busy' | 'person' | 'onRoom' | 'assign' | 'conn'> & {
  roleId: string;
  close: () => void;
}) {
  const role = p.roles.find((r) => r.id === roleId);
  if (!role) return null;
  const key = JSON.stringify([p.id, roleId]);
  const room = newestDirect(rooms, p.id, roleId);
  return (
    <Conversation
      key={key}
      draftKey={key}
      loading={!rooms}
      {...{ p, conn, role, room, act, busy, person, onRoom, assign, detail, close }}
    />
  );
}
