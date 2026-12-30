import type { AgentConfig, Role, Room } from '@studio/contracts';
import { memo, useId } from 'react';
import { Avatar, ProviderBadge, providerName } from '@studio/office';

const wood = '#7c4742';
const dark = '#4c3245';
const pearl = '#fff7cf';
const row = (n: number) => Array.from({ length: n }, (_, i) => i);
const at = (x: number, y: number) => 'translate(' + x + ' ' + y + ')';
const rect = (x: number, y: number, w: number, h: number, fill: string) => (
  <rect x={x} y={y} width={w} height={h} fill={fill} />
);
const path = (d: string, fill: string) => <path d={d} fill={fill} />;

function Island({ x, y, flip = false }: { x: number; y: number; flip?: boolean }) {
  return (
    <g transform={at(x, y) + (flip ? ' scale(-1 1)' : '')}>
      {path('M-27 1h55v4h-5v3h-6v4h-7v3H5v4H-6v-4h-5v-2h-6V9h-6V6h-4Z', '#a17c8a')}
      {path('M-24 3h37v4H9v5H4v4H-4v-3h-4v-3h-9V8h-3V6h-4Z', '#d8a17d')}
      {path('M-29 0h5v-4h6v-5h6v4h16v-2h14v3h7v4h4v4h-8v3h-9v-3H-2v2h-8V4h-17Z', '#61aca0')}
      {path(
        'M-28 0h7v-5h3v-7h2v-4h4v3h2v7h2v4H4v-3h10v-5h4v3h2v4h5v3h3v2H10V1H-5v2h-19V2h-4Z',
        '#a5d689',
      )}
      {rect(-6, -10, 14, 10, '#fff1bc')}
      {rect(5, -10, 6, 10, '#e7ad7b')}
      {path('M-10-9v-3h3v-3h3v-3h3v-3H6v3h3v3h3v3h3v3Z', '#d25e58')}
      {path('M-9-12h3v-3h3v-3h3v-3h6v3H3v3H0v3h-2v2h-7Z', '#ff9971')}
      {rect(-3, -6, 3, 6, '#9a6972')}
      {rect(2, -7, 2, 3, '#77c4cf')}
      {rect(7, -22, 2, 5, '#a47871')}
      {rect(-15, -9, 1, 8, '#659f70')}
      {rect(12, 3, 1, 9, '#53a291')}
      {rect(15, 5, 1, 11, '#7ec89e')}
      {rect(10, 9, 2, 2, '#72b796')}
      {rect(16, 12, 2, 2, '#72b796')}
    </g>
  );
}

function Fern({ x, y, flip = false }: { x: number; y: number; flip?: boolean }) {
  return (
    <g transform={at(x, y) + (flip ? ' scale(-1 1)' : '')}>
      {rect(-12, 0, 25, 2, '#b97655')}
      {path('M-10-12H10v4H8v6H6v3H-6v-3h-2v-6h-2Z', wood)}
      {rect(-9, -11, 18, 3, pearl)}
      {rect(-7, -8, 14, 6, '#db7955')}
      {rect(-6, -8, 9, 6, '#fca471')}
      {rect(-6, -2, 12, 2, '#b65f4d')}
      {path('M-1-11h-7v-3h-5v-5h-3v-9h4v2h5v2h3v-11h3v-5h4v4h3v12h3v-4h7v7h-2v4h-4v3H5v3Z', '#2c675a')}
      {path(
        'M0-12h-6v-4h-6v-6h-3v-5h5v4h5v4h3v-5h-1v-10h3v-4h2v13H1v7h3v-4h4v-3h6v4h-2v3H7v3H2v3Z',
        '#58b684',
      )}
      {path(
        'M-2-25v-9h2v-4h2v6H0v7ZM0-14v-4h4v-4h4v-3h6v2h-3v3H7v4H3v2ZM-15-25v-3h4v2h4v3h2v2h-6v-3Z',
        '#bcdf79',
      )}
      {rect(-6, -15, 3, 3, '#8bd276')}
    </g>
  );
}

function Books({ flip = false }: { flip?: boolean }) {
  return (
    <g transform={flip ? 'translate(420 0) scale(-1 1)' : undefined}>
      {rect(1, 19, 48, 60, wood)}
      {rect(4, 22, 42, 53, '#885053')}
      {rect(3, 23, 3, 52, '#bd7057')}
      {[39, 56, 73].map((y, i) => (
        <g key={y} transform={at(0, y)}>
          {['#55bda5', '#ffd476', '#f48160', '#9a9ed2', '#eed9b3', '#df8461', '#70bbbd', '#f3b16a'].map(
            (color, j) => (
              <g key={color} transform={at(8 + j * 5, -(9 + ((j * 7 + 3 * i) % 5)))}>
                {rect(0, 0, 4, 14, color)}
                {rect(0, 2, 4, 1, pearl)}
                {rect(0, 7, 4, 1, '#995d5c')}
              </g>
            ),
          )}
          {rect(1, 0, 47, 5, wood)}
          {rect(2, 0, 45, 3, '#df9765')}
          {rect(3, 0, 43, 1, '#ffcd89')}
        </g>
      ))}
      {rect(0, 16, 50, 5, wood)}
      {rect(0, 16, 49, 3, '#f8ae6a')}
      {rect(1, 16, 47, 1, pearl)}
      {rect(13, 12, 11, 4, '#ae564a')}
      {rect(15, 9, 7, 3, '#f09362')}
      {path('M7 0h18v10h-7v5h-6v4h-2v10H7v-7H3V11H0V0Z', '#34856b')}
      {path('M1 1h21v6h-8v6h-4v6H6v-6H2V8H0V1ZM7 22h2v4H7Z', '#77bb6b')}
      {rect(11, 5, 3, 4, '#cae47c')}
      {rect(4, 13, 2, 3, '#cae47c')}
    </g>
  );
}

function Lamp({ x }: { x: number }) {
  return (
    <g transform={at(x, 0)}>
      {rect(-1, 1, 2, 15, wood)}
      {path('M-5 16h2v-2h6v2h2v4h4v3h3v4h-6v3H-6v-3h-6v-4h3v-3h4Z', wood)}
      {rect(-5, 26, 10, 3, '#ffed97')}
      {rect(-3, 28, 6, 2, pearl)}
      {path('M-4 17h8v4h4v3h3v2h-22v-2h3v-3h4Z', '#ff9a60')}
      {rect(-3, 18, 4, 4, '#ffd870')}
      {rect(-7, 22, 7, 3, '#ffd870')}
      {rect(-7, 23, 3, 2, pearl)}
    </g>
  );
}

function Mug({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <g transform={at(x, y)}>
      {rect(-6, 0, 14, 2, '#b66e4c')}
      {path('M-5-9H5v2h3v5H5v3H-4v-2h-1Z', wood)}
      {rect(-4, -8, 8, 7, color)}
      {rect(-4, -8, 8, 2, pearl)}
      {rect(-3, -8, 6, 1, '#975551')}
      {rect(4, -6, 3, 3, pearl)}
      {rect(5, -5, 1, 1, wood)}
      {rect(-3, -6, 2, 4, pearl)}
    </g>
  );
}

const Backdrop = memo(function Backdrop() {
  const id = useId();
  return (
    <svg
      className="meet-landscape"
      viewBox="0 0 420 138"
      preserveAspectRatio="none"
      aria-hidden="true"
      shapeRendering="crispEdges"
    >
      <defs>
        <pattern id={id} x="0" y="0" width="74" height="20" patternUnits="userSpaceOnUse">
          {rect(0, 0, 74, 20, '#e9ae78')}
          {rect(1, 0, 73, 9, '#f7c38b')}
          {rect(0, 10, 74, 9, '#f2b67f')}
          {rect(0, 0, 74, 1, '#ffda9b')}
          {rect(31, 10, 1, 9, '#cb8b68')}
          {rect(33, 10, 29, 1, '#ffd7a3')}
          {rect(4, 5, 14, 1, '#efb27d')}
          {rect(25, 4, 15, 1, '#efb27d')}
          {rect(48, 15, 11, 1, '#e3a677')}
        </pattern>
      </defs>
      {rect(0, 0, 420, 68, '#93d6ee')}
      {rect(0, 23, 420, 50, '#aae4ed')}
      {rect(0, 42, 420, 30, '#cef1e0')}
      {[
        [-4, 31],
        [59, 13],
        [111, 40],
        [155, 29],
        [228, 39],
        [285, 13],
        [326, 37],
        [384, 20],
      ].map(([x, y]) => (
        <g key={x} transform={at(x, y)}>
          {path('M0 11h5V8h9V5h4V1h5v-3h15v3h5v6h8v3h9v3H0Z', '#fffdf1')}
          {rect(5, 13, 52, 2, '#dcf6ed')}
          {rect(61, 9, 9, 2, '#fffdf1')}
          {rect(3, 17, 12, 1, pearl)}
        </g>
      ))}
      <Island x={87} y={38} />
      <Island x={333} y={38} flip />
      {[50, 160, 257, 365].map((x) => (
        <g key={x} transform={at(x, 0)}>
          {rect(0, 0, 6, 66, wood)}
          {rect(1, 1, 4, 65, '#efa16e')}
          {rect(1, 0, 1, 65, '#ffdd96')}
        </g>
      ))}
      {rect(0, 48, 420, 19, '#d7835a')}
      {rect(1, 51, 418, 9, '#fbcc91')}
      {row(35).map((i) => (
        <g key={i}>{rect(i * 12, 52, 1, 9, '#e3a06a')}</g>
      ))}
      {rect(0, 46, 420, 5, wood)}
      {rect(0, 47, 420, 2, '#ffce86')}
      {rect(0, 66, 420, 72, 'url(#' + id + ')')}
      {[false, true].map((flip) => (
        <Books key={String(flip)} flip={flip} />
      ))}
      {rect(0, 0, 420, 6, wood)}
      {rect(0, 2, 420, 3, '#b26850')}
      {rect(0, 4, 420, 1, '#e5986d')}
      {[57, 158, 262, 363].map((x) => (
        <Lamp key={x} x={x} />
      ))}
      {row(14).map((i) => (
        <g key={i} transform={at(i * 20 + 79, 8 + (i % 7) * (6 - (i % 7)))}>
          {rect(-10, 0, 20, 1, '#9a7062')}
          {path('M-5 1H5v3H3v3H1v2H-1V7h-2V4H-5Z', ['#ef735c', '#54ad93', '#ffc960', '#a598ce'][i % 4])}
          {rect(-4, 2, 7, 1, '#fff1b9')}
        </g>
      ))}
      {path('M47 83H373V88H397V125H373V131H47V125H24V88H47Z', '#597d75')}
      {path('M48 85H372V90H395V123H372V129H48V123H26V90H48Z', '#74c1ac')}
      {rect(38, 120, 343, 2, '#9de0bc')}
      {rect(75, 126, 254, 1, '#bde4b4')}
      {[69, 341].map((x) => (
        <g key={x}>
          {rect(x, 98, 12, 24, wood)}
          {rect(x + 2, 99, 6, 20, '#bb6749')}
        </g>
      ))}
      {path(
        'M61 56H359V60H373V66H379V76H384V101H379V107H370V111H358V115H62V111H50V107H41V101H36V76H41V66H47V60H61Z',
        dark,
      )}
      {path(
        'M62 58H358V62H372V68H377V78H382V100H377V105H368V109H356V113H64V109H52V105H43V100H38V78H43V68H48V62H62Z',
        '#9d5445',
      )}
      {path(
        'M62 57H358V61H372V67H377V77H382V90H377V96H368V100H356V104H64V100H52V96H43V90H38V77H43V67H48V61H62Z',
        '#ffda94',
      )}
      {path(
        'M63 59H358V63H370V69H375V78H380V88H375V94H367V98H356V102H64V98H53V94H45V88H40V78H45V69H50V63H63Z',
        '#f3aa67',
      )}
      {[71, 86, 96].map((y) => (
        <g key={y}>
          {rect(55, y, 310, 1, '#d98a57')}
          {rect(55, y + 1, 310, 1, '#ffc177')}
        </g>
      ))}
      {row(19).map((i) => (
        <g key={i}>
          {rect(56 + i * 16, 65 + ((i * 11) % 32), 4 + (i % 9), 1, '#e8975b')}
          {rect(55 + i * 16, 68 + ((i * 17) % 29), 4 + (i % 9), 1, '#ffc27b')}
        </g>
      ))}
      {[94, 183, 275].map((x, i) => (
        <g key={x} transform={at(x, 77)}>
          {rect(0, 1, 21, 13, wood)}
          {rect(0, 0, 20, 12, i === 2 ? '#a695cd' : '#76bbac')}
          {rect(1, 0, 17, 11, pearl)}
          {rect(4, 3, 10, 1, '#b7a28a')}
          {rect(4, 6, 7, 1, '#b7a28a')}
          {rect(2, 9, 19, 1, '#f9e8b9')}
          {rect(16, 3, 1, 9, '#bc5455')}
        </g>
      ))}
      <Mug x={71} y={80} color="#84d4bc" />
      <Mug x={156} y={87} color="#d98355" />
      <Mug x={241} y={85} color="#a5c2ec" />
      <Mug x={344} y={81} color="#fff3cb" />
      <g transform="translate(210 83)">
        {path('M-15-4h30v6h-4v3h-22V2h-4Z', wood)}
        {rect(-14, -5, 28, 6, pearl)}
        {rect(-10, 1, 20, 3, '#92c5bd')}
        {[-8, 0, 8].map((x, i) => (
          <g key={x} transform={at(x, i % 2 ? -4 : 0)}>
            {rect(-4, -10, 8, 9, '#c05943')}
            {rect(-5, -9, 10, 6, '#f57947')}
            {rect(-4, -8, 3, 3, '#ffc979')}
            {rect(-2, -13, 3, 3, '#599a61')}
            {rect(1, -12, 3, 2, '#95c86d')}
          </g>
        ))}
      </g>
      {[false, true].map((f) => (
        <g key={String(f)} transform={f ? 'translate(420 0) scale(-1 1)' : undefined}>
          <Fern x={21} y={101} />
          <g transform="translate(10 137) scale(1.55)">
            <Fern x={0} y={0} />
          </g>
          {rect(28, 132, 10, 2, '#cf815e')}
          {rect(32, 134, 6, 1, '#cf815e')}
          <g transform="translate(386 127)">
            <Fern x={0} y={0} />
          </g>
        </g>
      ))}
    </svg>
  );
});

function Chair() {
  return (
    <svg className="meet-chair" viewBox="0 0 40 34" aria-hidden="true" shapeRendering="crispEdges">
      {path('M4 0h32v2h3v3h1v24h-3v5h-5v-7H8v7H3v-5H0V5h1V2h3Z', dark)}
      {rect(2, 4, 36, 22, wood)}
      {rect(4, 2, 32, 22, '#ef925c')}
      {rect(5, 2, 30, 1, pearl)}
      {path('M8 5h24v2h3v16H5V7h3Z', '#3e796c')}
      {rect(7, 8, 26, 12, '#6dbba3')}
      {rect(8, 7, 24, 2, '#b7e2b8')}
      {rect(3, 26, 34, 3, '#9e564a')}
    </svg>
  );
}

export default function MeetingRoom({
  roles,
  configs,
  room,
  ids,
  onHistory,
  onChoose,
}: {
  roles: Role[];
  configs: { role: Role; config: AgentConfig }[];
  room?: Room | null;
  ids: string[];
  onHistory: ((id: string) => void) | null;
  onChoose: () => void;
}) {
  const people = ids.map(
    (id) =>
      roles.find((r) => r.id === id) || {
        id,
        look: undefined,
        name: room?.messages.find((m) => m.roleId === id)?.name || '이전 담당자',
      },
  );
  const activeId = room?.status === 'running' ? room.activeRoleId : '';
  const messages = room?.messages || [];
  const current = messages.slice(
    messages.findLastIndex((m) => m.roleId === 'director' || m.moderator) + 1,
  );
  return (
    <div className="meet-stage" role="group" aria-label="회의실 좌석">
      <Backdrop />
      {!people.length && (
        <>
          <div className="meet-seat-row" aria-hidden="true">
            {[1, 2, 3].map((i) => (
              <span className="meet-seat" key={i}>
                <Chair />
              </span>
            ))}
          </div>
          <button className="meet-start" onClick={onChoose}>
            참여자 고르기
          </button>
        </>
      )}
      {people.length > 0 && (
        <div className="meet-seat-row">
          {people.map((r) => {
            const previous = messages.filter((m) => m.roleId === r.id);
            const talking = activeId === r.id;
            const waiting = room?.pendingRoleIds?.includes(r.id);
            const done = current.some((m) => m.roleId === r.id);
            const hint = talking ? '답변 중' : waiting ? '발언 대기' : done ? '발언 완료' : '참석';
            const canJump = previous.length > 0 && !!onHistory;
            const config =
              configs.find((person) => person.role.id === r.id)?.config ??
              room?.models?.[r.id] ??
              ('provider' in r ? r : undefined);
            const label =
              r.name +
              ' · ' +
              (config ? providerName(config.provider) + ' · ' : '') +
              hint +
              (canJump ? ' · 최근 발언 보기 (' + previous.length + '건)' : '');
            const body = (
              <>
                <Chair />
                <Avatar id={r.id} look={r.look} transparent size={56} />
                <span className="meet-plate" aria-hidden="true">
                  <span>{r.name}</span>
                  {config && <ProviderBadge role={r} config={config} />}
                  {previous.length > 0 && <b>{previous.length}</b>}
                </span>
                {talking && (
                  <span className="meet-talking" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                )}
              </>
            );
            const attrs = {
              className:
                'meet-seat' + (talking ? ' talking' : waiting ? ' waiting' : done ? ' spoken' : ''),
              title: label,
              'aria-label': label,
            };
            return canJump ? (
              <button
                type="button"
                key={r.id}
                {...attrs}
                onClick={() => onHistory?.(previous[previous.length - 1].id)}
              >
                {body}
              </button>
            ) : (
              <span key={r.id} role="img" {...attrs}>
                {body}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
