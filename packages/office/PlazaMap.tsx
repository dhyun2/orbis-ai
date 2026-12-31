import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react';
import { Footprints, Map as MapIcon, MapPin, Search, X } from 'lucide-react';
import type { Desk, Point } from './model.ts';
import { deskTitle, type PlazaPlan } from './PlazaPlan.ts';
import './plaza-map.css';

interface MapProps {
  plan: PlazaPlan;
  here: Point;
  projectId: string;
  away: ReadonlySet<string>;
  initialKey: string | null;
  close: () => void;
  go: (desk: Desk) => void;
}

const short = (name: string, n: number) => (name.length > n ? name.slice(0, n - 1) + '…' : name);
const normalize = (name: string) => name.toLowerCase().replace(/\s/g, '');

export default function PlazaMap({ plan, here, projectId, away, initialKey, close, go }: MapProps) {
  const title = useId();
  const modal = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const viewer = useRef<HTMLDivElement>(null);
  const active = useRef<HTMLButtonElement>(null);
  const [query, filter] = useState('');
  const [key, select] = useState(initialKey);
  const term = normalize(query);
  const companies = plan.suites
    .map((suite) => ({
      suite,
      desks: suite.rooms
        .flatMap((room) =>
          room.desks.filter(
            (d) =>
              d.role &&
              normalize(
                [suite.name, suite.floor.name, room.style.name, deskTitle(d)].join(' '),
              ).includes(term),
          ),
        )
        .sort((a, b) => Number(!!b.lead) - Number(!!a.lead)),
    }))
    .filter((group) => group.desks.length);
  const desks = companies.flatMap((g) => g.desks);
  const target =
    desks.find((d) => d.key === key) ??
    desks.find((d) => d.projectId === projectId && !away.has(d.key)) ??
    desks.find((d) => !away.has(d.key)) ??
    desks[0];
  const company = companies.find((g) => g.suite.projectId === target?.projectId)?.suite;
  const room = company?.rooms.find((r) => r.desks.includes(target));
  const absent = !!target && away.has(target.key);
  const route = target && !absent ? plan.route(here, target.approach) : [];
  const adjacent = !!target && plan.nearby(here)?.key === target.key;
  const reachable = !!target && !absent && (route.length > 0 || adjacent);
  useLayoutEffect(() => {
    const panel = modal.current!;
    // The camera listens on the host element, before React delegates events.
    const isolate = (event: Event) => event.stopPropagation();
    panel.addEventListener('wheel', isolate);
    panel.addEventListener('pointerdown', isolate);
    panel.showModal();
    search.current?.focus({ preventScroll: true });
    return () => {
      panel.removeEventListener('wheel', isolate);
      panel.removeEventListener('pointerdown', isolate);
      panel.close();
    };
  }, []);
  const center = useCallback(
    (x: number) => {
      const el = viewer.current;
      if (el) el.scrollLeft = (x / plan.width) * el.scrollWidth - el.clientWidth / 2;
    },
    [plan.width],
  );
  useLayoutEffect(() => {
    active.current?.scrollIntoView({ block: 'nearest' });
    center(target?.x ?? here.x);
  }, [target?.key, target?.x, here.x, center]);
  return (
    <dialog
      className="plaza-map"
      ref={modal}
      aria-labelledby={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="pm-layout">
        <header className="pm-title">
          <MapIcon size={21} />
          <h2 id={title}>사무실 지도</h2>
          <button type="button" aria-label="지도 닫기" onClick={close}>
            <X size={19} />
          </button>
        </header>
        <section className="pm-floor" aria-label="공유층 안내">
          <div className="pm-key">
            <button type="button" onClick={() => center(here.x)} title="내 위치 보기">
              내 위치
            </button>
            <button
              type="button"
              onClick={() => target && center(target.x)}
              disabled={!target}
              title="선택한 자리 보기"
            >
              목적지
            </button>
          </div>
          <div className="pm-view" ref={viewer}>
            <svg
              viewBox={`0 0 ${plan.width} ${plan.height}`}
              style={{ minWidth: plan.width * 0.4 }}
              aria-label="공유층 배치와 이동 경로"
              role="img"
              textAnchor="middle"
            >
              <rect y={344} width={plan.width} height={86} fill="#fff9e9" />
              {plan.hubs.map(({ x }) => (
                <g key={x} transform={`translate(${x},0)`}>
                  <rect x={52} y={154} width={152} height={80} rx={32} fill="#d5e1dd" />
                  <text x={128} y={204}>
                    회의실
                  </text>
                  <rect x={45} y={510} width={166} height={132} rx={14} fill="#d5e1dd" />
                  <text x={128} y={585}>
                    ↕ 층 이동
                  </text>
                </g>
              ))}
              {plan.suites.map((s) => (
                <g key={s.projectId}>
                  <text x={s.x + s.width / 2} y={47} className="pm-company">
                    {short(s.name, 17)}
                  </text>
                  {s.rooms.map((r) =>
                    r.hidden || r.style.removed ? null : (
                      <g key={r.index} transform={`translate(${r.x},${r.y})`}>
                        <rect
                          x={9}
                          y={6}
                          width={(r.width ?? 256) - 18}
                          height={262}
                          rx={20}
                          className={room === r ? 'pm-chosen' : 'pm-room'}
                        />
                        <text x={(r.width ?? 256) / 2} y={51}>
                          <title>{r.style.name}</title>
                          {short(r.style.name, 8)}
                        </text>
                      </g>
                    ),
                  )}
                </g>
              ))}
              {route.length > 0 && (
                <polyline
                  points={[here, ...route].map((p) => p.x + ',' + p.y).join(' ')}
                  fill="none"
                  stroke="#037b6c"
                  strokeWidth={8}
                  strokeDasharray="13 15"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {plan.desks.map((d) => {
                const person = d.role;
                return (
                  <g
                    key={d.key}
                    transform={`translate(${d.x},${d.y})`}
                    className={person ? 'pm-seat' : ''}
                    onClick={
                      person
                        ? () => {
                            filter('');
                            select(d.key);
                          }
                        : undefined
                    }
                  >
                    <title>{deskTitle(d) || '빈자리'}</title>
                    <circle
                      r={target === d ? 33 : 27}
                      fill={
                        target === d
                          ? '#bb481c'
                          : person && !away.has(d.key)
                            ? d.lead
                              ? '#926116'
                              : '#305969'
                            : '#d6e1df'
                      }
                      stroke="white"
                      strokeWidth={4}
                    />
                    {d.role && (
                      <text x={0} y={10} fill={target !== d && away.has(d.key) ? '#405c61' : 'white'}>
                        {d.index + 1}
                      </text>
                    )}
                  </g>
                );
              })}
              <g transform={`translate(${here.x},${here.y})`} pointerEvents="none">
                <circle r={30} fill="#265dd0" opacity=".2" />
                <circle r={17} fill="#265dd0" stroke="white" strokeWidth={6} />
              </g>
            </svg>
          </div>
          <div className="pm-target">
            <MapPin size={20} />
            <div aria-live="polite">
              <strong>{target ? deskTitle(target) : '선택할 직원이 없습니다'}</strong>
              <span>
                {target && company && room
                  ? [
                      company.name,
                      company.floor.name,
                      room.style.name,
                      target.index + 1 + '번 자리',
                    ].join(' · ')
                  : '검색어나 현재 층을 확인하세요.'}
              </span>
            </div>
            <button type="button" disabled={!reachable} onClick={() => reachable && go(target)}>
              <Footprints size={17} />
              {absent ? '회의 중' : target && !reachable ? '이동 불가' : '찾아가기'}
            </button>
          </div>
        </section>
        <section className="pm-directory" aria-label="이동할 직원 선택">
          <label>
            <Search size={16} />
            <input
              type="search"
              ref={search}
              aria-label="직원 또는 방 이름"
              placeholder="직원 또는 방 이름"
              value={query}
              onChange={(e) => filter(e.target.value)}
            />
          </label>
          <div className="pm-people">
            {!desks.length && <p>{term ? '검색 결과가 없습니다.' : '이 층에 직원이 없습니다.'}</p>}
            {companies.map(({ suite, desks: group }) => (
              <div key={suite.projectId}>
                <h3>
                  {suite.name} · {suite.floor.name}
                </h3>
                {group.map((d) => (
                  <button
                    type="button"
                    key={d.key}
                    ref={d === target ? active : null}
                    aria-pressed={d === target}
                    onClick={() => select(d.key)}
                  >
                    <b>{d.index + 1}</b>
                    <span>
                      <strong>{deskTitle(d)}</strong>
                      <small>
                        {suite.rooms.find((r) => r.desks.includes(d))?.style.name}
                        {away.has(d.key) && ' · 회의 중'}
                      </small>
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </section>
      </div>
    </dialog>
  );
}
