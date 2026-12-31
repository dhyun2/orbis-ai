import type { Props } from './context.ts';
import type { Role, Room } from '@studio/contracts';
type ConversationProps = Props<'detail' | 'p' | 'act' | 'busy' | 'person' | 'onRoom' | 'conn'> & {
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
  ImageDraft,
  ImageInput,
  MessageImages,
  useImageInput,
  ModelPicker,
  ReplyModel,
  useRoomModels,
  useMessageKeys,
  useDelegationPreview,
} from '@studio/collaboration';
import { isActive } from '@studio/contracts';
import { readChatImage } from './api.ts';
import { date } from './ui.tsx';
import ChatDelivery from './ChatDelivery.tsx';
import './direct.css';

// Unsent text only lives in this renderer. A panel can close or switch projects without losing it.
const drafts = new Map<string, string>();
const staffingIdeas = [
  ['새 팀 만들기', '사운드팀 만들고 효과음 담당이랑 배경음 담당도 만들어줘.'],
  ['직원 추가하기', '디자인팀에 아이콘 담당 한 명 추가해줘.'],
];
const ideas = [
  ['최근 업무', '최근에 맡은 업무는 어디까지 진행됐어?'],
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

const Messages = memo(function Messages({
  role,
  roles,
  room,
  detail,
  onRoom,
}: { role: Role; roles: Role[]; room: Room } & Props<'detail' | 'onRoom'>) {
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
            const waiting =
              m.question &&
              room.question?.messageId === m.id &&
              room.question.roleId === role.id &&
              m.roleId === role.id;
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
                  <div
                    className="direct-message"
                    data-question={waiting || undefined}
                    id={waiting ? 'question-' + m.id : undefined}
                  >
                    {waiting && (
                      <div className="direct-question">
                        <span aria-hidden="true">?</span> 답변을 기다리고 있어요
                      </div>
                    )}
                    <MessageImages roomId={room.id} message={m} readChatImage={readChatImage} />
                    {mine ? (
                      m.text
                    ) : m.delivery ? (
                      <ChatDelivery
                        projectId={room.projectId}
                        message={m}
                        detail={detail}
                        onRoom={onRoom}
                      >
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
  detail,
  close,
  p,
  conn,
}: ConversationProps) {
  const [text, setText] = useState(() => drafts.get(draftKey) || '');
  const photos = useImageInput('direct:' + draftKey, busy || loading);
  const input = useRef<HTMLTextAreaElement>(null);
  const [typing, setTyping] = useState(true);
  const { composing, bindings } = useMessageKeys(send);
  const hint = useId();
  const pending = room && isActive(room);
  const question = room?.question?.roleId === role.id ? room.question : undefined;
  const speakers = useMemo(() => [role.id], [role.id]);
  const master = role.id === p.mapMasterId;
  const preview = useDelegationPreview(text, p.roles, speakers, !question && !master, room);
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
    photos.reading ||
    (!text.trim() && !photos.images.length);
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
    function chatKeys(event: KeyboardEvent) {
      if (
        (event.key !== 'Escape' && event.key !== 'Enter') ||
        event.defaultPrevented ||
        event.isComposing ||
        event.keyCode === 229 ||
        composing.current ||
        document.querySelector('dialog[open],[aria-modal=true]')
      )
        return;
      if (event.key === 'Enter') {
        if (
          event.repeat ||
          event.shiftKey ||
          event.altKey ||
          event.metaKey ||
          event.ctrlKey ||
          !(
            event.target === document.body ||
            (event.target instanceof Element && event.target.matches('.campus-scene'))
          )
        )
          return;
        event.preventDefault();
        input.current?.focus({ preventScroll: true });
        return;
      }
      event.preventDefault();
      close();
    }
    window.addEventListener('keydown', chatKeys);
    return () => window.removeEventListener('keydown', chatKeys);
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
      ...photos.data,
      roleIds: [role.id],
      mode: 'discussion' as const,
      models: selection.models,
      ...(room
        ? { id: room.id }
        : { title: body.replace(/\s+/g, ' ').slice(0, 48) || '사진 ' + photos.images.length + '장' }),
    };
    act(room ? 'say' : 'room', data, () => {
      selection.submitted();
      photos.sent();
      // A reply to the request can arrive while the next draft is being written.
      if ((drafts.get(draftKey) ?? '') !== text || composing.current) return;
      edit('');
      // Release only this composer, never a later draft or another employee's chat.
      const active = document.activeElement;
      if (active instanceof HTMLElement && input.current?.closest('.direct-input')?.contains(active))
        active.blur();
    });
  }
  return (
    <section
      {...photos.bindings}
      className="direct-chat"
      data-studio-chat-open=""
      aria-label={role.name + ' 1:1 대화'}
    >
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
              {master
                ? '팀·직원 생성'
                : role.canWrite && role.provider === 'codex'
                  ? '파일 편집 가능'
                  : runner}{' '}
              · {config.model || '기본 모델'}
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
        <Messages
          key={room.id}
          room={room}
          role={role}
          roles={p.roles}
          detail={detail}
          onRoom={onRoom}
        />
      ) : (
        <div className="direct-intro">
          <Avatar id={role.id} look={role.look} size={74} />
          <h3>{role.name}</h3>
          <p>{role.description}</p>
          <div className="direct-ideas">
            {!text &&
              (master ? staffingIdeas : ideas).map(([label, draft]) => (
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
          <ImageDraft input={photos} />
          <textarea
            ref={input}
            value={text}
            aria-label="메시지"
            aria-describedby={question ? 'question-' + question.messageId + ' ' + hint : hint}
            maxLength={8000}
            rows={2}
            placeholder={
              pending
                ? '다음 메시지를 미리 적어 두세요'
                : question
                  ? '답변을 입력해 주세요'
                  : master
                    ? '어떤 팀과 직원을 만들까요?'
                    : '질문이나 할 일을 적어 주세요'
            }
            onChange={(event) => edit(event.target.value)}
            {...bindings}
            onFocus={() => setTyping(true)}
            onBlur={() => {
              bindings.onBlur();
              setTyping(false);
            }}
          />
          <div>
            <ImageInput input={photos} />
            <button className="direct-send" disabled={disabled} onClick={send}>
              <Send />
              보내기
            </button>
          </div>
        </div>
        <p id={hint} className="direct-caption">
          <span aria-live="polite">
            {question
              ? '이 답변은 진행 중인 업무에 전달돼요'
              : master
                ? '팀과 직원의 역할을 알려 주면 자리를 배치해요'
                : (preview ??
                  (p.roles.some((r) => r.parentId === role.id)
                    ? '팀원에게 일을 나눠 맡기고 결과를 모아 보고할게요'
                    : '질문은 바로 답하고, 부탁한 일은 여기서 진행해요'))}
          </span>
          <br />
          {typing ? 'Enter 전송 · Shift+Enter 줄바꿈' : 'Enter 대화 계속 · WASD 또는 방향키로 이동'}
        </p>
      </div>
    </section>
  );
}

export function Direct({
  p,
  roleId,
  room,
  rooms,
  act,
  busy,
  person,
  onRoom,
  detail,
  close,
  conn,
}: Props<'detail' | 'p' | 'rooms' | 'act' | 'busy' | 'person' | 'onRoom' | 'conn'> & {
  roleId: string;
  room?: Room;
  close: () => void;
}) {
  const role = p.roles.find((r) => r.id === roleId);
  if (!role) return null;
  const key = JSON.stringify([p.id, roleId]);
  return (
    <Conversation
      key={key}
      draftKey={key}
      loading={!rooms}
      {...{ p, conn, role, room, act, busy, person, onRoom, detail, close }}
    />
  );
}
