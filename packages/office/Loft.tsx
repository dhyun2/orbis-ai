import { compactRoleName, ProviderBadge } from './ProviderBadge.tsx';
import { indexActivity } from './Activity.ts';
import { Mood } from './Mood.tsx';
import type { LegacyProps, LocationId } from './model.ts';
import { useLayoutEffect, useRef, useState, useMemo } from 'react';
import {
  ArrowUpDown,
  Scan,
  RotateCcw,
  RotateCw,
  Minus,
  Plus,
  DoorOpen,
  LocateFixed,
  MessageSquareText,
  PlusCircle,
} from 'lucide-react';
import { world } from './World.ts';
import { desks3D, lift } from './Walk.ts';
import './loft.css';

export default function Loft({
  roles,
  tasks,
  floorIndex,
  nearby: Nearby,
  onLift,
  onMeeting,
  occupants,
  speaker,
  onSeat,
  onFallback,
  focusSeat,
  seatOffset = 0,
  capacity = 12,
  available: availableSlots,
  ...actions
}: LegacyProps) {
  const seatMask = availableSlots.map(Number).join('');
  const available = useMemo(() => Array.from(seatMask, (bit) => bit === '1'), [seatMask]);
  const participants = useMemo(() => occupants.slice(0, 6), [occupants]);
  const speaking = participants.find((role) => role.id === speaker);
  const el = useRef<HTMLDivElement>(null),
    api = useRef<ReturnType<typeof world> | null>(null),
    callbacks = useRef({ enter, onFallback, roles });
  const [near, select] = useState<LocationId | null>(null);
  // Status refreshes may replace the roster object. Keep the walking camera alive.
  const geometryKey = JSON.stringify(roles.map((r) => [r?.id, r?.look]));
  const activity = useMemo(() => indexActivity(tasks), [tasks]);
  const stations = useMemo(
    () =>
      desks3D.map((d, i) => ({
        ...d,
        seatNo: d.index + seatOffset + 1,
        role: roles[i],
        ...activity(roles[i]),
      })),
    [roles, activity, seatOffset],
  );
  function enter(index: LocationId) {
    if (index === 'room') return onMeeting();
    if (index === 'lift') return onLift();
    if (!available[index]) return;
    const role = roles[index];
    if (!role) return onSeat(index);
    actions.onRole(role.id);
  }
  useLayoutEffect(() => {
    callbacks.current = { enter, onFallback, roles };
  });
  useLayoutEffect(() => {
    try {
      api.current = world(
        el.current!,
        callbacks.current.roles,
        floorIndex,
        select,
        (index) => callbacks.current.enter(index),
        () => callbacks.current.onFallback(),
        available,
      );
    } catch (error) {
      console.warn('3D 사무실을 표시하지 못해 픽셀 보기로 전환합니다.', error);
      callbacks.current.onFallback();
    }
    return () => {
      api.current?.close();
      api.current = null;
    };
  }, [geometryKey, floorIndex, available]);
  useLayoutEffect(() => {
    api.current?.statuses(stations);
  }, [stations, geometryKey, floorIndex, available]);
  useLayoutEffect(() => {
    api.current?.meeting(participants, speaker);
  }, [participants, speaker, geometryKey, floorIndex, available]);
  useLayoutEffect(() => {
    if (focusSeat && Number.isInteger(focusSeat.index)) api.current?.visit(focusSeat.index);
  }, [focusSeat, geometryKey, floorIndex]);
  const selected = typeof near === 'number' ? stations[near]?.role : null;
  return (
    <div className="ais-play">
      <div
        className="loft"
        ref={el}
        tabIndex={0}
        aria-label="입체 사무실. 방향키나 WASD로 이동하고 E로 프로필을 여세요. 드래그로 둘러보고 휠로 확대하거나 축소할 수 있습니다."
      >
        <div className="sky-puffs">
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
        <canvas aria-hidden="true" />
        <button
          className="loft-sign lift"
          data-anchor={[lift.x, 5.45, -9.1].join(',')}
          onClick={onLift}
          title="다른 층으로 이동"
        >
          <ArrowUpDown />
          {floorIndex + 1}F
        </button>
        <button
          className={'loft-sign ais-meeting' + (participants.length ? ' loft-live' : '')}
          data-anchor="0,5.55,-9.35"
          aria-label={
            participants.length
              ? '회의 보기 · ' +
                participants.length +
                '명' +
                (speaking ? ' · ' + speaking.name + ' 발언 중' : '')
              : '회의실 입장'
          }
          onClick={onMeeting}
        >
          <DoorOpen />
          {participants.length ? '회의 중 · ' + participants.length + '명' : '회의실'}
          {speaking && <small>{speaking.name} 발언 중</small>}
        </button>
        {participants.map((person) => (
          <button
            key={person.id}
            type="button"
            className="loft-attendee"
            data-speaking={speaker === person.id}
            aria-label={
              person.name + (speaker === person.id ? ' 발언 중' : ' 참석 중') + ' · 회의 보기'
            }
            title={person.name + ' · 회의 보기'}
            onClick={onMeeting}
          >
            <span className="loft-attendee-label" aria-hidden="true">
              <strong>{compactRoleName(person)}</strong>
              <ProviderBadge role={person} />
            </span>
            {speaker === person.id && (
              <span className="loft-voice" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            )}
          </button>
        ))}
        {stations.slice(0, capacity).map(
          (s) =>
            available[s.index] && (
              <div
                className={'loft-station' + (near === s.index ? ' close' : '')}
                key={s.index}
                data-away={participants.some((role) => role.id === s.role?.id)}
              >
                <button
                  className={'ais-desk loft-desk' + (!s.role ? ' ais-empty' : '')}
                  aria-pressed={near === s.index}
                  data-anchor={[s.x, 0.47, s.z + 2.12].join(',')}
                  aria-label={
                    s.seatNo + '번 ' + (s.role ? s.role.name + ' · ' + s.label : '빈자리 · 직원 배치')
                  }
                  title={s.role ? s.role.name + ' · ' + s.label : '빈자리 · 직원 배치'}
                  onClick={() =>
                    s.role && near !== s.index ? api.current?.visit(s.index) : enter(s.index)
                  }
                >
                  <span className="loft-plate">
                    <b>{String(s.seatNo).padStart(2, '0')}</b>
                    <span>{s.role?.name || '＋ 빈자리'}</span>
                    {s.role && <ProviderBadge projectId={actions.projectId} role={s.role} />}
                  </span>
                </button>
                {s.role && (
                  <div className="loft-mood" data-anchor={[s.x, 4.02, s.z].join(',')}>
                    <Mood station={s} />
                  </div>
                )}
              </div>
            ),
        )}
        <span className="ais-me" aria-hidden="true">
          나
        </span>
        <div className="loft-pop" role="group" aria-label={selected?.name}>
          {selected && (
            <>
              <button onClick={() => actions.onChat(selected.id)}>
                <MessageSquareText />
                대화
              </button>
              <button onClick={() => actions.onAssign(selected.id)}>
                <PlusCircle />
                업무 맡기기
              </button>
              <button
                title="직원 프로필 열기"
                aria-keyshortcuts="E"
                onClick={() => actions.onRole(selected.id)}
              >
                프로필 <kbd>E</kbd>
              </button>
            </>
          )}
        </div>
        <div className="loft-camera" role="group" aria-label="카메라">
          <button
            className="loft-locate"
            title="내 위치로 돌아가기"
            aria-label="내 위치"
            onClick={() => api.current?.center()}
          >
            <LocateFixed />내 위치
          </button>
          <i />
          <button title="왼쪽 회전" aria-label="왼쪽 회전" onClick={() => api.current?.turn(-0.215)}>
            <RotateCcw />
          </button>
          <button title="오른쪽 회전" aria-label="오른쪽 회전" onClick={() => api.current?.turn(0.215)}>
            <RotateCw />
          </button>
          <i />
          <button title="축소" aria-label="축소" onClick={() => api.current?.zoom(-0.3)}>
            <Minus />
          </button>
          <span className="loft-scale" aria-hidden="true" />
          <button title="확대" aria-label="확대" onClick={() => api.current?.zoom(0.3)}>
            <Plus />
          </button>
          <button title="전체 보기" aria-label="카메라 초기화" onClick={() => api.current?.reset()}>
            <Scan />
          </button>
        </div>
      </div>
      {near === 'lift' ? (
        <div className="ais-panel">
          <ArrowUpDown />
          <div className="ais-guide">
            <strong>구름 승강기</strong>
            <p>다른 사무실로 이동할 수 있어요.</p>
          </div>
          <div className="ais-actions">
            <button className="ais-assign" onClick={onLift}>
              층 선택 · E
            </button>
          </div>
        </div>
      ) : (
        <Nearby
          in3D
          {...actions}
          station={
            typeof near === 'number' && near < capacity && available[near] ? stations[near] : null
          }
          nearMeeting={near === 'room'}
          onMeeting={onMeeting}
          onSeat={onSeat}
        />
      )}
    </div>
  );
}
