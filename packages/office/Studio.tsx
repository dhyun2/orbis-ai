import { lazy, Suspense, useMemo, useState } from 'react';
import type { OfficeProps, NearbyProps, FocusSeat } from './model.ts';
export type {
  OfficeMode,
  OfficeProps,
  Tenant,
  OfficeRole,
  OfficeTask,
  OfficeAction,
  Suite,
  FocusSeat,
} from './model.ts';
import {
  Armchair,
  ClipboardList,
  Footprints,
  MessageSquareText,
  Search,
  UserRoundPlus,
} from 'lucide-react';
import { Member, Avatar, LookPicker } from './Animals.tsx';
import './studio.css';
import Plaza from './Plaza.tsx';
// Loading the map must not initialize WebGL or the fixed-grid pixel renderer.
const Campus = lazy(() => import('./Campus.tsx'));
const Loft = lazy(() => import('./Loft.tsx'));
const Pixel = lazy(() => import('./Pixel.tsx'));
export { Member, Avatar, LookPicker };
export { ProviderScope, ProviderBadge, useProvider, providerName } from './ProviderBadge.tsx';

function Nearby({
  station,
  onRole,
  onTask,
  onChat,
  onResearch,
  onAssign,
  onSeat,
  nearMeeting,
  onMeeting,
  in3D,
}: NearbyProps) {
  const role = station?.role;
  return (
    <div className="ais-panel">
      {role ? (
        <>
          <button
            type="button"
            className="ais-identity"
            onClick={() => onRole(role.id)}
            aria-label={role.name + ' 프로필 보기'}
          >
            <Avatar id={role.id} look={role.look} size={42} />
          </button>
          <div className="ais-brief">
            <div aria-live="polite" aria-atomic="true">
              <button type="button" onClick={() => onRole(role.id)}>
                {role.name}
              </button>
              <span className={'ais-state ' + (station.active ? 'live' : '')}>{station.label}</span>
              <strong>{station.current?.title}</strong>
            </div>
            <p title={station.excerpt || role.description}>
              {station.excerpt || (station.chat ? '대화 내용을 확인하고 있어요.' : role.description)}
            </p>
          </div>
          <div className="ais-actions">
            {onSeat && (
              <button
                type="button"
                onClick={() => onSeat(station.index)}
                aria-label="자리 변경"
                title="자리 변경"
              >
                <Armchair />
                <span>자리 변경</span>
              </button>
            )}
            <button type="button" onClick={() => onChat(role.id)}>
              <MessageSquareText />
              대화
            </button>
            <button
              type="button"
              aria-label="업무 기록"
              title="업무 기록"
              onClick={() => (station.record ? onTask(station.record.id) : onRole(role.id))}
            >
              <ClipboardList />
              <span>업무 기록</span>
            </button>
            <button type="button" onClick={() => onResearch(role.id)} aria-label="조사" title="조사">
              <Search />
              <span>조사</span>
            </button>
            <button type="button" className="ais-assign" onClick={() => onAssign(role.id)}>
              <UserRoundPlus />
              업무 맡기기
            </button>
          </div>
        </>
      ) : nearMeeting && onMeeting ? (
        <>
          <div className="ais-guide-icon">
            <MessageSquareText />
          </div>
          <div className="ais-guide">
            <strong>회의실 입구</strong>
            <p>함께 이야기할 직원을 초대해 보세요.</p>
          </div>
          <div className="ais-actions">
            <button type="button" className="ais-assign" onClick={() => onMeeting()}>
              회의실 입장
            </button>
          </div>
        </>
      ) : station && onSeat ? (
        <>
          <div className="ais-guide-icon">
            <Armchair />
          </div>
          <div className="ais-guide">
            <strong>{station.seatNo}번 빈자리</strong>
            <p>여기에서 일할 직원을 지정할 수 있어요.</p>
          </div>
          <div className="ais-actions">
            <button type="button" className="ais-assign" onClick={() => onSeat(station.index)}>
              직원 배치
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="ais-guide-icon">
            <Footprints />
          </div>
          <div className="ais-guide">
            <strong>직원을 클릭하면 곁으로 걸어가요</strong>
            <p>가까이에서 대화하거나 업무를 맡길 수 있어요.</p>
          </div>
          <div className="ais-keys">
            <kbd>WASD</kbd> <kbd>← ↑ ↓ →</kbd> 이동 <kbd>E</kbd> 상호작용
            {in3D && <span>드래그로 둘러보기 · 휠로 확대</span>}
          </div>
        </>
      )}
    </div>
  );
}

export default function Studio(props: OfficeProps) {
  if (props.mode === 'plaza') return <Plaza {...props} />;
  return (
    <Suspense
      fallback={
        <div className="office-loading" role="status">
          사무실을 여는 중입니다.
        </div>
      }
    >
      {props.mode === 'campus' ? (
        <Campus key={JSON.stringify([props.wings, props.interiors.map((r) => r.removed)])} {...props} />
      ) : (
        <LegacyFloor {...props} />
      )}
    </Suspense>
  );
}
// The original 3D and pixel renderers use fixed sets of twelve desks.
function LegacyFloor({ roles, tasks, onSeat, focusSeat, ...actions }: OfficeProps) {
  const [current, setCurrent] = useState<{ focus: FocusSeat | null; page: number } | null>(null);
  const pages = Math.ceil(roles.length / 12);
  const page = Math.min(
    pages - 1,
    current && current.focus === focusSeat ? current.page : Math.floor((focusSeat?.index ?? 0) / 12),
  );
  const seatOffset = page * 12;
  const available = useMemo(
    () =>
      Array.from(
        { length: 12 },
        (_, i) =>
          i + seatOffset < roles.length &&
          !actions.interiors?.[Math.floor((i + seatOffset) / 3)]?.removed,
      ),
    [actions.interiors, roles.length, seatOffset],
  );
  const staff = useMemo(
    () => Array.from({ length: 12 }, (_, i) => roles[seatOffset + i] ?? null),
    [roles, seatOffset],
  );
  const localFocus = useMemo(
    () =>
      focusSeat && focusSeat.index >= seatOffset && focusSeat.index < seatOffset + 12
        ? { ...focusSeat, index: focusSeat.index - seatOffset }
        : null,
    [focusSeat, seatOffset],
  );
  const View = actions.mode === '3d' ? Loft : Pixel;
  return (
    <>
      {pages > 1 && (
        <div className="ais-pages">
          <button
            type="button"
            disabled={!page}
            onClick={() => setCurrent({ focus: focusSeat, page: page - 1 })}
          >
            ← 이전
          </button>
          <span>
            {seatOffset + 1}~{Math.min(roles.length, seatOffset + 12)}번
          </span>
          <button
            type="button"
            disabled={page === pages - 1}
            onClick={() => setCurrent({ focus: focusSeat, page: page + 1 })}
          >
            다음 →
          </button>
        </div>
      )}
      <View
        key={page + '-' + available.join()}
        available={available}
        {...actions}
        roles={staff}
        tasks={tasks}
        nearby={Nearby}
        seatOffset={seatOffset}
        focusSeat={localFocus}
        onSeat={(index) => available[index] && onSeat(index + seatOffset)}
        capacity={roles.length - seatOffset}
      />
    </>
  );
}
