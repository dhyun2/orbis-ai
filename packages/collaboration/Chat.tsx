import type { CommandPayload } from '@studio/contracts/ipc';

import type { Connection, Project, Room, Role, Message, Mode, ModelChoice } from '@studio/contracts';
import type { ReactNode, RefObject } from 'react';
export interface ChatFocus {
  roomId?: string;
  draft?: boolean;
  roleIds?: string[];
  nonce?: number;
}
type Jump = { id?: string } | null;
interface ChatProps {
  readChatImage: ReadChatImage;
  p: Project & { claude: Connection; models: ModelChoice[] };
  rooms: Room[];
  act: <A extends 'say' | 'room' | 'invite' | 'stopRoom'>(
    action: A,
    values: CommandPayload<A>,
    after?: (r: { id: string }) => void,
  ) => void;
  busy: boolean;
  conn: Connection;
  focus: ChatFocus | null;
  onFocus: (next: ChatFocus) => void;
  onMission: (id: string) => void;
  onWatch: (id: string) => void;
  renderDelivery?: (message: Message, content: ReactNode) => ReactNode;
}
type ThreadProps = Omit<ChatProps, 'rooms' | 'focus'> & { room?: Room | null; initialIds: string[] };

import { memo, useId, useMemo, useLayoutEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  Clock3,
  EyeOff,
  LoaderCircle,
  MessagesSquare,
  NotebookTabs,
  Search,
  Send,
  Square,
  UserPlus,
  X,
} from 'lucide-react';
import { resolveChat } from '@studio/contracts';
import { Avatar, ProviderBadge } from '@studio/office';
import { useMessageKeys } from './useMessageKeys.ts';
import MeetingRoom from './MeetingRoom.tsx';
import { ModelPicker, ReplyModel, useRoomModels } from './ModelPicker.tsx';
import {
  ImageDraft,
  ImageInput,
  MessageImages,
  useImageInput,
  type ReadChatImage,
} from './ImageInput.tsx';
export { ImageDraft, ImageInput, MessageImages, useImageInput };
import './chat.css';

const drafts = new Map<string, string>();

export { ModelPicker, ReplyModel, useRoomModels, useMessageKeys };

export function useDelegationPreview(
  text: string,
  roles: Role[],
  speakers: string[],
  enabled = true,
  room?: Room | null,
) {
  return useMemo(() => {
    if (!enabled || !speakers.length || !text.trim()) return null;
    const route = resolveChat(text.trim(), roles, speakers, room ?? undefined);
    if (!route) return null;
    if (route.kind === 'clarify') return route.reason;
    if (route.kind === 'persona')
      return (
        route.role.name +
        ' · ' +
        (route.persona ? '페르소나 저장' : '페르소나 초기화') +
        (route.work ? ' + 업무 자동 배정' : '')
      );
    if (route.peerId)
      return (
        route.role.name +
        ' · ' +
        roles.find((r) => r.id === route.peerId)?.name +
        ' 두 사람이 회의 후 보고해요'
      );
    if (route.team) return route.role.name + ' · 팀장이 분담하고 결과를 모아 보고해요';
    return (
      route.role.name +
      ' · ' +
      (route.images ? '이미지' : route.files ? '작업본' : '업무') +
      ' 자동 배정'
    );
  }, [enabled, text, roles, speakers, room]);
}

const active = (room?: Room | null) => room?.status === 'queued' || room?.status === 'running';
const modes = { independent: '독립 의견', discussion: '상호 토론' };
const number = new Intl.NumberFormat('ko-KR').format;
const fmt = new Intl.DateTimeFormat('ko-KR', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const stamp = (time: string) => fmt.format(new Date(time));
const simple = (s: string) => s.replace(/\s+/g, ' ').trim();
const markdown = {
  img: () => null,
  a: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
};

function useRoleIndex(roles: Role[]) {
  return useMemo(() => new Map(roles.map((r) => [r.id, r])), [roles]);
}

function History({
  rooms,
  roles,
  selected,
  onFocus,
}: Pick<ChatProps, 'onFocus' | 'rooms'> & { roles: Role[]; selected?: string }) {
  const [search, setSearch] = useState('');
  const byId = useRoleIndex(roles);
  const query = search.trim().toLowerCase();
  const matches = query ? rooms.filter((r) => r.title.toLowerCase().includes(query)) : rooms;
  if (!rooms.length) return null;
  return (
    <>
      <div className="chat-history">
        <label className="chat-search">
          <Search />
          <input
            aria-label="대화 제목 검색"
            placeholder="대화 검색"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <div className="chat-items">
          {matches.map((r) => (
            <button
              key={r.id}
              className="chat-preview"
              onClick={() => onFocus({ roomId: r.id })}
              aria-current={r.id === selected ? 'true' : undefined}
            >
              <span className="chat-faces">
                {r.roleIds.slice(0, 2).map((id) => (
                  <Avatar
                    key={id}
                    id={id}
                    look={byId.get(id)?.look}
                    size={r.roleIds.length > 1 ? 25 : 36}
                  />
                ))}
              </span>
              <span className="chat-snippet">
                <strong>{r.title}</strong>
                <span>
                  {active(r)
                    ? r.progress
                    : r.status === 'failed'
                      ? '답변 중단'
                      : simple(r.messages.at(-1)?.text || '').slice(0, 90)}
                </span>
                <small>
                  {r.missionId ? '총괄 회의' : r.roleIds.length === 1 ? '1:1' : r.roleIds.length + '명'}{' '}
                  · {stamp(r.updated)}
                </small>
              </span>
            </button>
          ))}
          {!matches.length && <small>일치하는 대화가 없습니다.</small>}
        </div>
      </div>
      <select
        className="chat-switch"
        aria-label="대화 목록"
        value={selected || ''}
        onChange={(e) => onFocus({ roomId: e.target.value })}
      >
        {!selected && <option value="">새 대화</option>}
        {rooms.map((r) => (
          <option value={r.id} key={r.id}>
            {r.title}
          </option>
        ))}
      </select>
    </>
  );
}

function Picker({
  roles,
  chosen,
  setChosen,
  existing = [],
  pickerRef,
}: {
  roles: Role[];
  chosen: string[];
  setChosen: (ids: string[]) => void;
  existing?: string[];
  pickerRef: RefObject<HTMLDivElement | null>;
}) {
  const byId = useRoleIndex(roles);
  const sorted = useMemo(() => {
    const children = Map.groupBy(roles, (r) => r.parentId);
    const roots = roles.filter((r) => !r.parentId || !byId.has(r.parentId));
    const ordered = new Set(roots.flatMap((r) => [r, ...(children.get(r.id) ?? [])]));
    for (const role of roles) ordered.add(role);
    return [...ordered];
  }, [roles, byId]);
  return (
    <div className="chat-picker" role="group" aria-label="참여자 선택" ref={pickerRef}>
      {sorted.map((r) => {
        const index = chosen.indexOf(r.id);
        const member = existing.includes(r.id);
        const selected = index >= 0 || member;
        const parent = r.parentId && byId.get(r.parentId);
        return (
          <button
            key={r.id}
            type="button"
            aria-pressed={selected}
            title={r.description}
            disabled={member || (!selected && existing.length + chosen.length >= 6)}
            onClick={() => setChosen(selected ? chosen.filter((id) => id !== r.id) : [...chosen, r.id])}
            className={'chat-pick' + (parent ? ' is-child' : '')}
          >
            <Avatar id={r.id} look={r.look} size={34} />
            <span className="chat-pick-label">
              {parent && <small>{parent.name} 소속</small>}
              <strong>{r.name}</strong>
              <ProviderBadge role={r} />
              {!parent && <small>{r.description}</small>}
            </span>
            <span className="chat-rank">
              {member ? <Check /> : index >= 0 ? existing.length + index + 1 : ''}
            </span>
          </button>
        );
      })}
    </div>
  );
}

const Transcript = memo(function Transcript({
  room,
  roles,
  renderDelivery,
  readChatImage,
  jump,
}: {
  room: Room;
  roles: Role[];
  renderDelivery?: ChatProps['renderDelivery'];
  readChatImage: ReadChatImage;
  jump: Jump;
}) {
  const byId = useRoleIndex(roles);
  const log = useRef<HTMLDivElement>(null);
  const contents = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const latest = room.messages.at(-1);
  useLayoutEffect(() => {
    const el = log.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      if (atEnd.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    if (contents.current) observer.observe(contents.current);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = log.current;
    if (!el) return;
    if (atEnd.current || latest?.roleId === 'director') el.scrollTop = el.scrollHeight;
  }, [latest?.id, latest?.roleId, room.status, room.activeRoleId]);
  useLayoutEffect(() => {
    const el = log.current;
    if (!el) return;
    if (!jump) return;
    const target =
      jump.id &&
      Array.from(el.querySelectorAll<HTMLElement>('[data-message]')).find(
        (line) => line.dataset.message === jump.id,
      );
    if (target) {
      el.scrollTop = target.offsetTop - 12;
      atEnd.current = el.scrollHeight - el.clientHeight - el.scrollTop < 30;
    } else {
      atEnd.current = true;
      el.scrollTop = el.scrollHeight;
    }
  }, [jump]);
  return (
    <div
      className="chat-log"
      role="log"
      aria-label="대화 기록"
      ref={log}
      onScroll={(e) => {
        const el = e.currentTarget;
        atEnd.current = el.scrollHeight - el.clientHeight - el.scrollTop < 90;
      }}
    >
      <div ref={contents}>
        {room.messages.map((m) => {
          const director = m.roleId === 'director';
          const role = byId.get(m.roleId);
          const usage = m.usage;
          const answer = !director && (
            <Markdown skipHtml components={markdown}>
              {m.text}
            </Markdown>
          );
          return (
            <div
              className={
                'chat-line' + (director ? ' is-me' : '') + (jump?.id === m.id ? ' is-jump' : '')
              }
              key={m.id}
              data-message={m.id}
            >
              {!director && <Avatar id={m.roleId} look={role?.look} size={35} />}
              <div className="chat-speech">
                <div className="chat-by">
                  <strong>{m.name}</strong>
                  {m.moderator && <span>토론 진행</span>}
                  {m.mode === 'dispatch' && !m.delivery && m.roleId !== 'studio' && (
                    <span>업무 배분</span>
                  )}
                  {director && m.mode !== 'dispatch' && <span>{modes[m.mode]}</span>}
                  {!director && <ReplyModel message={m} />}
                  <time dateTime={m.time}>{stamp(m.time)}</time>
                </div>
                <MessageImages roomId={room.id} message={m} readChatImage={readChatImage} />
                {director ? (
                  m.text && <p className="chat-question">{m.text}</p>
                ) : (
                  <>
                    <article>
                      {m.delivery && renderDelivery ? renderDelivery(m, answer) : answer}
                    </article>
                    <div className="chat-actions">
                      {usage?.input_tokens != null && usage?.output_tokens != null && (
                        <small>
                          입력 {number(usage.input_tokens)} · 출력 {number(usage.output_tokens)} 토큰
                        </small>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })}
        {room.status === 'failed' && (
          <p className="chat-warn" role="alert">
            <CircleAlert />
            {room.error || '답변이 중단됐습니다. 다시 질문해 주세요.'}
          </p>
        )}
        {room.status === 'cancelled' && (
          <small className="chat-stopped">대화를 멈췄습니다. 질문을 보내면 이어집니다.</small>
        )}
      </div>
    </div>
  );
});

function Thread({
  p,
  room,
  initialIds,
  act,
  busy,
  conn,
  onFocus,
  onMission,
  onWatch,
  renderDelivery,
  readChatImage,
}: ThreadProps) {
  const roles = useMemo(() => p.roles.filter((r) => r.id !== 'director'), [p.roles]);
  const byId = useRoleIndex(roles);
  const roleById = (id: string) => byId.get(id);
  const [chosen, setChosen] = useState(() => [...new Set(initialIds)].filter(roleById).slice(0, 6));
  const managed = room?.managed === true;
  const [showInvites, setInvite] = useState(false);
  const invite = showInvites && !managed;
  const [compact, setCompact] = useState(false);
  const [jump, setJump] = useState<Jump>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState('');
  const draftKey = JSON.stringify([p.id, room?.id ?? initialIds]);
  const photos = useImageInput('chat:' + draftKey, busy || managed || invite);
  const [text, setText] = useState(() => drafts.get(draftKey) ?? '');
  function edit(value: string) {
    if (value) drafts.set(draftKey, value);
    else drafts.delete(draftKey);
    setText(value);
  }
  const input = useRef<HTMLTextAreaElement>(null);
  const hint = useId();
  const { composing, bindings } = useMessageKeys(send);
  const [modeOverride, setMode] = useState<Mode | null>(null);
  const [speaker, setSpeaker] = useState('');
  const participants = room?.roleIds || chosen;
  const speakers = useMemo(() => (speaker ? [speaker] : participants), [speaker, participants]);
  const mode = modeOverride || (!room && speakers.length > 1 ? 'independent' : 'discussion');
  const pending = active(room);
  const current = room?.activeRoleId || room?.pendingRoleIds?.[0];
  const missing = speakers.some((id) => !roleById(id));
  const preview = useDelegationPreview(
    text,
    roles,
    speakers,
    mode === 'discussion' && !managed && !invite && !room?.missionId && !missing,
    room,
  );
  const selection = useRoomModels(p, room, speakers);
  const needsClaude = selection.members.some((m) => m.config.provider === 'claude');
  const needsCodex = selection.members.some((m) => m.config.provider === 'codex');
  const unavailable = [
    needsCodex && !conn?.connected && 'Codex',
    needsClaude && !p.claude?.connected && 'Claude',
  ].filter(Boolean);
  const connecting = (needsCodex && conn?.pending) || (needsClaude && p.claude?.pending);
  const disabled =
    managed ||
    busy ||
    pending ||
    photos.reading ||
    (!text.trim() && !photos.images.length) ||
    !speakers.length ||
    missing ||
    !!selection.invalid ||
    (!preview && !!unavailable.length) ||
    invite;
  const label = (id: string) => roleById(id)?.name || '이전 담당자';
  function send() {
    if (disabled || composing.current) return;
    const data = {
      text: text.trim(),
      ...photos.data,
      roleIds: speakers,
      mode,
      models: selection.models,
      ...(room
        ? { id: room.id }
        : {
            title: title.trim() || simple(text).slice(0, 48) || '사진 ' + photos.images.length + '장',
          }),
    };
    act(room ? 'say' : 'room', data, ({ id }) => {
      selection.submitted();
      photos.sent();
      if (drafts.get(draftKey) === text) edit('');
      setMode(null);
      setJump({});
      onFocus({ roomId: id });
    });
    input.current?.focus({ preventScroll: true });
  }
  function toggleInvite(next: boolean) {
    setInvite(next);
    setChosen([]);
  }
  function confirmInvite() {
    if (managed || !room) return;
    act('invite', { id: room.id, roleIds: chosen }, () => {
      toggleInvite(false);
      setMode('independent');
      setSpeaker('');
    });
  }
  const canInvite =
    room && !managed && participants.length < 6 && roles.some((r) => !participants.includes(r.id));
  const scene = !compact && (
    <MeetingRoom
      room={room}
      roles={roles}
      configs={selection.members}
      ids={invite ? [...participants, ...chosen] : participants}
      onHistory={invite ? null : (id) => setJump({ id })}
      onChoose={() =>
        pickerRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
      }
    />
  );
  const minimize = (
    <button
      className="icon chat-collapse"
      aria-expanded={!compact}
      title={compact ? '회의실 펼치기' : '회의실 접기'}
      aria-label={compact ? '회의실 펼치기' : '회의실 접기'}
      onClick={() => setCompact(!compact)}
    >
      {compact ? <ChevronDown /> : <ChevronUp />}
    </button>
  );
  return (
    <section {...photos.bindings} className="chat-thread" aria-label={room?.title || '새 대화'}>
      {room && !invite ? (
        <>
          <div className="chat-topic">
            <div>
              <h2>{room.title}</h2>
              <small>
                {room.missionId ? '총괄 회의 · ' : ''}
                {compact
                  ? participants.map(label).join(' · ')
                  : participants.length +
                    '명 참석 · 발언 ' +
                    room.messages.filter((m) => m.roleId !== 'director').length +
                    '건'}
              </small>
            </div>
            {pending && participants.length > 1 && (
              <button className="secondary" onClick={() => onWatch(room.id)}>
                사무실에서 보기
              </button>
            )}
            {room.missionId && onMission && (
              <button
                className="secondary chat-mission"
                onClick={() => room.missionId && onMission(room.missionId)}
              >
                <NotebookTabs />
                총괄 현황
              </button>
            )}
            {canInvite && (
              <button className="secondary chat-add" onClick={() => toggleInvite(true)} disabled={busy}>
                <UserPlus />
                초대
              </button>
            )}
            {minimize}
          </div>
          {scene}
          <div className="chat-minutes">
            <strong>대화 기록</strong>
            {jump?.id ? (
              <button onClick={() => setJump({})}>
                <ChevronDown />
                최근 발언으로
              </button>
            ) : (
              !compact &&
              room.messages.some((m) => m.roleId !== 'director') && (
                <small>명패를 누르면 마지막 발언으로 이동합니다.</small>
              )
            )}
          </div>
          <Transcript
            room={room}
            readChatImage={readChatImage}
            roles={roles}
            renderDelivery={renderDelivery}
            jump={jump}
          />
        </>
      ) : (
        <>
          <div className="chat-topic">
            <div>
              <h2>{invite ? '참여자 초대' : '누구와 이야기할까요?'}</h2>
              <small>
                {invite
                  ? '다음 질문부터 참여합니다. 상호 토론을 선택하면 이전 대화도 공유됩니다.'
                  : '한 명을 고르면 1:1 대화, 두 명부터는 회의가 열립니다.'}
              </small>
            </div>
            <strong>{(room?.roleIds.length || 0) + chosen.length} / 6명</strong>
            {invite && (
              <button className="icon" aria-label="초대 닫기" onClick={() => toggleInvite(false)}>
                <X />
              </button>
            )}
            {minimize}
          </div>
          {scene}
          <Picker
            roles={roles}
            chosen={chosen}
            setChosen={setChosen}
            existing={room?.roleIds}
            pickerRef={pickerRef}
          />
        </>
      )}
      {pending && room && (
        <div className="chat-progress">
          {room.status === 'queued' ? <Clock3 /> : <LoaderCircle className="spin" />}
          <div role="status">
            <strong>
              {label(current ?? '')} {room.status === 'queued' ? '대기 중' : '답변 중'}
            </strong>
            <small>{room.progress}</small>
          </div>
          {!managed && (
            <button
              className="secondary danger"
              disabled={busy}
              onClick={() => act('stopRoom', { id: room.id })}
            >
              <Square />
              중지
            </button>
          )}
        </div>
      )}
      {managed ? (
        <div className="chat-managed">
          <NotebookTabs />
          총괄이 회의를 진행 중입니다. 진행 확인과 중지는 총괄 현황에서 할 수 있습니다.
        </div>
      ) : invite ? (
        <div className="chat-invite">
          <button className="secondary" disabled={busy} onClick={() => toggleInvite(false)}>
            취소
          </button>
          <button className="primary" disabled={!chosen.length || busy} onClick={confirmInvite}>
            <UserPlus />
            {chosen.length ? chosen.length + '명 초대' : '초대하기'}
          </button>
        </div>
      ) : (
        <div className="chat-compose">
          {!room && (
            <input
              className="chat-title"
              value={title}
              aria-label="대화 제목"
              maxLength={120}
              placeholder="대화 제목을 비워 두면 첫 질문을 사용합니다"
              onChange={(e) => setTitle(e.target.value)}
            />
          )}
          <div className="chat-settings">
            <div className="chat-modes" role="group" aria-label="대화 방식">
              <button aria-pressed={mode === 'independent'} onClick={() => setMode('independent')}>
                <EyeOff />
                독립 의견
              </button>
              <button aria-pressed={mode === 'discussion'} onClick={() => setMode('discussion')}>
                <MessagesSquare />
                상호 토론
              </button>
            </div>
            {room && participants.length > 1 && (
              <select
                aria-label="답변할 직원"
                value={speaker}
                onChange={(e) => setSpeaker(e.target.value)}
              >
                <option value="">참여자 전체 ({participants.length}명)</option>
                {participants.map((id) => (
                  <option value={id} key={id} disabled={!roleById(id)}>
                    {label(id)}만
                  </option>
                ))}
              </select>
            )}
          </div>
          <small className="chat-hint">
            {mode === 'independent'
              ? '각자 자신의 역할과 이번 질문만 보고 답합니다.'
              : participants.length === 1
                ? '이 방의 대화와 담당자의 최근 업무를 참고해 답합니다.'
                : '이 방의 이전 대화와 먼저 나온 의견을 참고해 답합니다.'}
          </small>
          {speakers.length > 1 && (
            <div className="chat-order" aria-label="발언 순서">
              {speakers.map((id, i) => (
                <span key={id}>
                  {i > 0 && <ArrowRight />}
                  {label(id)}
                </span>
              ))}
            </div>
          )}
          <ModelPicker selection={selection} disabled={busy || pending} />
          {missing ? (
            <p className="chat-warn">
              <CircleAlert />
              명단에서 빠진 직원이 있습니다. 다른 직원을 선택해 주세요.
            </p>
          ) : (
            !preview &&
            unavailable.length > 0 && (
              <p className="chat-warn">
                {connecting ? <LoaderCircle className="spin" /> : <CircleAlert />}
                {unavailable.join(', ')}{' '}
                {connecting ? '연결 확인 중' : '연결이 필요합니다. 설정에서 로그인 상태를 확인하세요.'}
              </p>
            )
          )}
          <div className="chat-input">
            <ImageDraft input={photos} />
            <textarea
              aria-label="메시지"
              aria-describedby={hint}
              ref={input}
              autoFocus={!!room}
              {...bindings}
              value={text}
              maxLength={8000}
              readOnly={busy}
              placeholder={
                pending
                  ? '다음 질문을 미리 작성하세요'
                  : room
                    ? '질문이나 할 일을 적어 주세요'
                    : '의논하고 싶은 내용을 적어 주세요'
              }
              onChange={(e) => edit(e.target.value)}
              rows={2}
            />
            <div className="chat-send">
              <ImageInput input={photos} />
              <button className="primary" disabled={disabled} onClick={send}>
                <Send />
                보내기
              </button>
            </div>
            <small className="chat-key-hint" id={hint}>
              <span aria-live="polite">
                {!speakers.length
                  ? '먼저 참여자를 선택하세요'
                  : pending
                    ? '답변이 끝나면 다음 질문을 보낼 수 있어요'
                    : mode === 'independent'
                      ? '독립 의견에서는 업무를 배정하지 않아요'
                      : (preview ?? '질문은 바로 답하고, 부탁한 일은 이 대화에서 진행해요')}
              </span>
              <span>Enter 전송 · Shift+Enter 줄바꿈</span>
            </small>
          </div>
        </div>
      )}
    </section>
  );
}

export default function Chat({
  p,
  rooms,
  act,
  busy,
  conn,
  focus,
  onFocus,
  onMission,
  onWatch,
  renderDelivery,
  readChatImage,
}: ChatProps) {
  const list = useMemo(() => rooms?.filter((r) => r.projectId === p.id) || [], [rooms, p.id]);
  const [entry] = useState(list[0]?.id);
  const draft = focus?.draft || Array.isArray(focus?.roleIds);
  const room = draft ? null : list.find((r) => r.id === (focus?.roomId || entry)) || list[0];
  const ids = focus?.roleIds || [];
  return (
    <div className="studio-chat" data-studio-chat-open="">
      {!rooms ? (
        <div className="chat-progress">
          <LoaderCircle className="spin" />
          대화를 불러오는 중입니다.
        </div>
      ) : (
        <div className={'chat-layout' + (list.length ? ' has-history' : '')}>
          <History rooms={list} roles={p.roles} selected={room?.id} onFocus={onFocus} />
          <Thread
            key={p.id + ':' + (room?.id || 'new:' + ids.join(',') + ':' + focus?.nonce)}
            {...{
              p,
              room,
              act,
              busy,
              conn,
              onFocus,
              onMission,
              onWatch,
              renderDelivery,
              readChatImage,
            }}
            initialIds={ids}
          />
        </div>
      )}
    </div>
  );
}
