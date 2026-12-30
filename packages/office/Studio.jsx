import React, { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Armchair,
  ClipboardList,
  Footprints,
  MessageSquareText,
  Search,
  UserRoundPlus,
} from 'lucide-react';
import { Member, Avatar, LookPicker } from './Animals.jsx';
import './studio.css';
import Plaza from './Plaza.jsx';
import Campus from './Campus.jsx';
import Loft, { Mood } from './Loft.jsx';
export { Member, Avatar, LookPicker };
export { floorPlan } from './Path.mjs';
export { paintRoomPreview } from './Atelier.mjs';
const WIDTH = 520,
  HEIGHT = 246;
const amber = '#ffb456',
  coral = '#ed6851',
  teal = '#207e7a',
  plum = '#593b50',
  cream = '#fff5d6';
const range = (n) => Array.from({ length: n }, (_, i) => i);
const ink = '#4e3549';
const box = (x, y, w, h, fill, key) => <rect key={key} x={x} y={y} width={w} height={h} fill={fill} />;
const line = (d, fill) => <path d={d} fill={fill} />;
const pos = (x, y) => 'translate(' + x + ' ' + y + ')';

function Vine({ x, y, length = 10 }) {
  return (
    <g transform={pos(x, y)}>
      {box(0, 0, 1, length, '#347a60')}
      {range(Math.floor(length / 3)).map((i) => (
        <g key={i} transform={pos(i % 2 ? -2 : 1, i * 3)}>
          {box(0, 0, 2, 3, i % 3 ? '#449957' : '#63b74e')}
          {box(i % 2 ? -1 : 1, 0, 2, 2, '#8bd75b')}
        </g>
      ))}
    </g>
  );
}

function Plant({ x, y, scale = 1 }) {
  return (
    <g transform={pos(x, y) + ' scale(' + scale + ')'}>
      {box(-7, -1, 15, 2, '#bd876a')}
      {box(-4, -15, 1, 10, '#387d63')}
      {box(1, -19, 1, 14, '#246a55')}
      {line('M-2-6v-5h-5v-2h-2v-4h5v2h2v4h2v5ZM0-12v-9h2v-2h3v6H3v3H2v2Z', '#2b8867')}
      {line('M-2-7h-6v-2h-3v-3h5v1h2v2h2ZM1-7v-6h3v-2h2v-2h4v5H8v2H5v3Z', '#43ab66')}
      {line('M1-7v-3h4v-2h4v3H6v2ZM-3-14h-3v-2h-3v-2h4v2h2ZM0-8v-7h1v-3h2v6H2v4Z', '#8dce53')}
      {box(-5, -8, 10, 3, '#fffcdd')}
      {box(-4, -5, 8, 5, '#c59478')}
      {box(-4, -5, 6, 4, '#f5d8b1')}
      {box(1, -8, 4, 3, '#efd3a8')}
    </g>
  );
}

function Mail({ x, y, s = 1 }) {
  return (
    <g transform={pos(x, y) + ' scale(' + s + ')'}>
      {box(-7, -5, 14, 10, '#aa5a46')}
      {box(-6, -4, 12, 8, '#ffdc9d')}
      {line('M-6-3h12v2H4v1H2v1H1v1h-2V1h-1V0h-2v-1h-2Z', coral)}
      {line('M-6-4h12v2H4v1H2v1H1v1h-2V0h-1v-1h-2v-1h-2Z', '#fffbea')}
      {box(-1, 0, 2, 2, coral)}
    </g>
  );
}

function Star({ x, y, s = 1 }) {
  return (
    <g transform={pos(x, y) + ' scale(' + s + ')'}>
      {line('M-1-4h2v2h1v1h2v2H2v1H1v2h-2V2h-1V1h-2v-2h2v-1h1Z', '#fffbda')}
      {box(-1, -1, 2, 2, '#ffce70')}
    </g>
  );
}

function Cloud({ x, y, scale = 1, tint = '#fff8ed' }) {
  return (
    <g transform={pos(x, y) + ' scale(' + scale + ')'}>
      {line('M-29 0h3v-3h3v-3h6v-3h3v-3h4v-3h10v2h4v4h3v3h2v-2h8v2h3v4h4v2h4v3h-57Z', '#d4e9fa')}
      {line('M-30-1h2v-4h4v-2h6v-3h3v-3h4v-3h10v2h4v4h3v3h2v-2h8v2h3v4h4v2h4v2h-57Z', tint)}
      {box(-34, 3, 9, 2, tint)}
      {box(18, 5, 5, 1, tint)}
    </g>
  );
}

function Canopy({ x, y, s = 1, pink = false }) {
  const [dark, middle, light, tip] = pink
    ? ['#c5666c', '#ee8981', '#ffad98', '#ffe1ba']
    : ['#2c826c', '#4eb478', '#88cf72', '#d4ea8b'];
  return (
    <g transform={pos(x, y) + ' scale(' + s + ')'}>
      {line('M-14 3v-8h3v-4h4v-3h4v-2h8v3h5v3h3v5h2v8h-3v4H7v2H-7V9h-5V4Z', dark)}
      {line('M-14 1v-6h3v-5h4v-3h4v-2h8v3h5v3h3v5h2v6h-5v4H5v2h-9V5h-7V2Z', middle)}
      {line('M-12-4v-5h4v-4h5v-2h8v3h4v4h3v4H8v-2H4v3H0V0h-6v-3Z', light)}
      {box(-7, -11, 6, 2, tip)}
      {box(-9, -8, 4, 2, tip)}
      {box(5, 2, 4, 2, light)}
      {box(8, -7, 3, 3, tip)}
      {box(-10, 0, 3, 3, tip)}
    </g>
  );
}

function Island({ x, y, s = 1, roof = coral }) {
  return (
    <g transform={pos(x, y) + ' scale(' + s + ')'}>
      {line('M-24 0H24v5h-6v5h-6v3H6v4H0v3h-7v-5h-6v-4h-5V7h-6Z', '#9786a3')}
      {line('M-20 3H11v4H5v4h-8v2h-7v-3h-6V7h-4Z', '#c4928e')}
      {box(-26, -1, 52, 6, '#5eab93')}
      {box(-23, -3, 46, 4, '#b2df7e')}
      {box(-5, 3, 4, 19, '#79d7ee')}
      {box(-4, 4, 1, 17, '#e4fbff')}
      {box(-17, -12, 2, 10, '#905a5b')}
      <Canopy x={-16} y={-12} s={0.62} />
      <Canopy x={19} y={-7} s={0.4} pink />
      {box(-7, -15, 20, 13, '#ad6d6c')}
      {box(-6, -14, 16, 12, cream)}
      {box(8, -22, 4, 8, '#b86355')}
      {line('M-11-13v-2h3v-3h3v-3h3v-3h3v-3h5v3h3v3h3v3h3v3h2v3Z', roof)}
      {box(1, -21, 4, 4, cream)}
      {box(2, -20, 2, 2, teal)}
      {box(1, -9, 4, 7, '#8b5250')}
      {box(-4, -10, 3, 4, '#7bbfd7')}
      {box(7, -10, 2, 4, '#7bbfd7')}
      <Cloud x={-6} y={23} scale={0.48} />
    </g>
  );
}

function Balloon({ x, y, s = 1 }) {
  return (
    <g transform={pos(x, y) + ' scale(' + s + ')'}>
      <g className="ais-drift">
        {box(-3, 4, 1, 7, '#886464')}
        {box(2, 4, 1, 7, '#886464')}
        {line('M-8-3v-5h2v-2h3v-2h6v2h3v2h2v8H6v3H4v3h-8V3h-2V0h-2Z', coral)}
        {line('M-2-12h4v3h1v3h1v6H3v3H2v3h-4V3h-1V0h-1v-6h1v-3h1Z', cream)}
        {box(-6, -7, 1, 3, '#ffc898')}
        {box(-3, 6, 6, 1, '#a6554e')}
        {box(-3, 10, 6, 4, '#a46752')}
        {box(-3, 10, 6, 1, amber)}
      </g>
    </g>
  );
}

function Bunting({ x, w }) {
  return (
    <g transform={pos(x, 0)}>
      <path d={'M0 -3Q' + w / 2 + ' 27 ' + w + ' -3'} fill="none" stroke="#926655" strokeWidth="1.2" />
      {range(7).map((i) => {
        const t = (i + 1) / 8;
        return (
          <g key={i} transform={pos(Math.round(w * t), Math.round(60 * t * (1 - t) - 3))}>
            {line(
              'M-5 0H5v3H4v2H3v2H2v2H1v2h-2V9h-1V7h-1V5h-1V3h-1Z',
              [coral, amber, '#409f97', '#fff0c2', '#ed8798', '#fbc950', teal][i],
            )}
            {box(-4, 1, 8, 1, '#ffedb5')}
            {i % 2 === 0 && box(-1, 4, 2, 2, '#fff1d4')}
          </g>
        );
      })}
    </g>
  );
}

function WindowWall({ sky }) {
  return (
    <>
      <rect width={WIDTH} height="72" fill={'url(#' + sky + ')'} />
      <Cloud x={34} y={34} scale={1.45} />
      <Cloud x={174} y={27} scale={0.82} />
      <Cloud x={338} y={41} scale={1.5} />
      <Cloud x={467} y={33} scale={1.3} />
      <Cloud x={67} y={63} scale={1.5} />
      <Cloud x={420} y={57} scale={1.05} />
      <Balloon x={60} y={24} s={0.85} />
      <Balloon x={449} y={28} s={1.15} />
      {[
        [102, 18],
        [154, 37],
        [184, 12],
        [307, 22],
        [406, 29],
        [460, 13],
      ].map(([x, y]) => (
        <Star key={x} x={x} y={y} s={0.8} />
      ))}
      {[73, 194, 313, 475].map((x, i) => (
        <g key={x} transform={pos(x, 24 + (i % 2) * 14)}>
          {line('M0 0h3v2h2V0h3v1H6v2H5v1H3V3H2V1H0Z', '#fffcec')}
        </g>
      ))}
      {range(20).map((i) => (
        <Cloud x={i * 28} y={65 - ((i * 37) % 7)} scale={1.05 + (i % 3) * 0.3} key={i} />
      ))}
      <Island x={129} y={40} s={0.85} />
      <Island x={367} y={41} s={0.72} roof="#498c9c" />
      {range(17).map((i) => (
        <Canopy x={i * 33} y={72 - ((i * 3) % 7)} s={1 + (i % 2) * 0.48} pink={i % 4 === 1} key={i} />
      ))}
      {[0, 86, 173, 338, 425, 511].map((x) => (
        <g transform={pos(x, 0)} key={x}>
          {box(0, 0, 9, 69, '#965968')}
          {box(1, 0, 7, 69, '#d58462')}
          {box(2, 0, 3, 69, '#ffce93')}
          {box(-2, 46, 13, 4, '#965968')}
          {box(-1, 47, 11, 2, '#ffc586')}
        </g>
      ))}
      {[0, 90, 177, 284, 342, 429].map((x) => (
        <g opacity=".16" key={x} transform={pos(x, 0)}>
          {line('M38 0h11L17 60H6ZM53 0h4L25 60h-4Z', '#fff')}
        </g>
      ))}
      {box(0, 62, WIDTH, 15, '#9d5c56')}
      {box(0, 62, WIDTH, 3, '#ffdb9f')}
      {box(0, 67, WIDTH, 7, '#db8c64')}
      {range(24).map((i) => box(i * 22, 67, 2, 7, '#b16a5a', i))}
      <Bunting x={12} w={160} />
      <Bunting x={347} w={154} />
      {[3, 8, 13, 17, 88, 171, 176, 343, 428, 501, 508, 514, 519].map((x, i) => (
        <Vine key={x} x={x} y={-1} length={11 + ((i * 13) % 21)} />
      ))}
      {[183, 327].map((x) => (
        <g key={x} transform={pos(x, 0)}>
          {box(0, 0, 1, 14, '#864e45')}
          {box(-3, 13, 7, 4, plum)}
          {line('M-8 21v-3h3v-3H6v3h3v3Z', coral)}
          {box(-8, 21, 17, 2, '#b04d4b')}
          {box(-5, 23, 11, 2, '#fff7c7')}
          {box(-2, 25, 5, 2, '#ffcc71')}
        </g>
      ))}
    </>
  );
}

function MeetingHouse() {
  return (
    <g transform="translate(260 0)">
      {box(-36, 0, 72, 88, '#874d50')}
      {box(-34, 0, 68, 85, '#da8a64')}
      {box(-32, 0, 64, 83, '#ffda97')}
      {range(9).map((i) => box(-32, i * 9, 64, 1, '#efb07c', i))}
      {line('M-40 27v-3h3v-4h4v-4h6v-4h6V8h6V4h5V0h20v4h5v4h6v4h6v4h6v4h4v4h3v3Z', '#934955')}
      {line('M-37 23v-3h5v-3h6v-4h6V9h5V5h6V1H9v4h6v4h5v4h6v4h6v3h5v3Z', '#ed6650')}
      {range(7).map((i) => box(-34 + i * 10, 20, 8, 2, '#ff9561', i))}
      {box(-38, 24, 76, 2, '#9e4852')}
      {box(-37, 23, 74, 1, '#ffb677')}
      {[-1, 1].map((dx) => (
        <g key={dx} transform={'scale(' + dx + ' 1)'}>
          {line('M7 10h7V8h6V6h4v5h-2v3h-4v3H9v-3H7Z', '#9d5754')}
          {line('M7 9h6V7h6V5h5v4h-3v3h-4v3H8Z', '#fff6d4')}
          {box(11, 11, 7, 1, '#f7cfa6')}
        </g>
      ))}
      <Mail x={0} y={11} s={1.45} />
      {line('M-22 87V46h3v-6h4v-5h5v-3h20v3h5v5h4v6h3v41Z', '#754655')}
      {line('M-19 85V47h3v-6h4v-4h6v-2H6v2h6v4h4v6h3v38Z', '#237878')}
      {box(-16, 45, 32, 37, '#408e85')}
      {range(5).map((i) => box(-15 + i * 6, 45, 5, 36, '#61b9a4', i))}
      {box(-17, 79, 34, 3, teal)}
      {[-11, 1].map((x) => (
        <g key={x}>
          {box(x, 46, 10, 14, '#22626a')}
          {box(x + 1, 47, 8, 11, '#7bc7d0')}
          {box(x + 2, 48, 4, 2, '#dcf9e9')}
          {box(x + 1, 52, 8, 1, teal)}
          {box(x, 67, 10, 10, teal)}
          {box(x + 1, 68, 8, 8, '#54a697')}
        </g>
      ))}
      {box(12, 61, 4, 5, '#844e5c')}
      {box(12, 60, 4, 4, '#ffb356')}
      {box(12, 60, 3, 2, '#fff5ba')}
      {box(-26, 84, 52, 5, '#885153')}
      {box(-24, 84, 48, 2, '#ffecb4')}
      {box(-29, 89, 58, 3, '#b06d5f')}
      {box(-28, 89, 56, 1, '#ffdd99')}
      {box(-19, 92, 38, 7, '#ad5a4b')}
      {box(-17, 92, 34, 5, '#f28c64')}
      {[-15, -13, 12, 14].map((x) => box(x, 92, 1, 5, cream, x))}
      {[-27, 27].map((x) => (
        <Plant key={x} x={x} y={87} scale={0.9} />
      ))}
    </g>
  );
}

function Floor({ floor }) {
  return (
    <>
      <rect y="77" width={WIDTH} height={HEIGHT - 77} fill={'url(#' + floor + ')'} />
      <g opacity=".35">
        {[12, 104, 196, 320, 403, 494].map((x) => (
          <g key={x} transform={pos(x, 0)}>
            {line('M8 77h48L-28 243h-48ZM60 77h7L-17 243h-7Z', '#fff7c0')}
          </g>
        ))}
      </g>
      {box(0, 77, WIDTH, 3, '#ce865a60')}
      {box(0, 238, WIDTH, 8, '#ad6960')}
      {box(0, 238, WIDTH, 2, '#f7b679')}
      {box(0, 241, WIDTH, 2, '#cb835a')}
      {range(25).map((i) => box(8 + i * 22, 240, 2, 6, '#9d6056', i))}
    </>
  );
}

function Tree({ x, y, pink }) {
  return (
    <g transform={pos(x, y)}>
      {box(-13, -1, 26, 3, '#ba795d')}
      {box(-10, -15, 20, 14, '#8b5452')}
      {box(-8, -14, 16, 12, '#d68057')}
      {box(-6, -13, 5, 11, '#efaa72')}
      {box(-11, -8, 22, 2, '#80575a')}
      {box(-12, -17, 24, 4, '#914f4b')}
      {box(-11, -17, 22, 2, '#f4aa6c')}
      {box(-4, -41, 8, 24, '#915052')}
      {box(-3, -36, 4, 18, '#c77c51')}
      {box(-8, -28, 8, 4, '#915052')}
      {box(0, -35, 11, 4, '#915052')}
      <Canopy x={-9} y={-40} s={1.12} pink={pink} />
      <Canopy x={9} y={-41} s={1.23} pink={pink} />
      <Canopy x={-3} y={-57} s={1.3} pink={pink} />
      {[
        [4, -45],
        [12, -39],
        [-9, -52],
        [-14, -38],
        [7, -61],
        [-3, -67],
      ].map(([xx, yy]) => (
        <g key={xx} transform={pos(xx, yy)}>
          {box(-2, -2, 5, 5, pink ? '#fff5c4' : '#d24446')}
          {box(-1, -2, 3, 3, pink ? '#ffbf66' : '#ff7657')}
          {box(-1, -2, 1, 1, '#fff1b7')}
          {box(1, -4, 3, 2, '#278468')}
        </g>
      ))}
    </g>
  );
}

function Kiosk({ x, y }) {
  return (
    <g transform={pos(x, y)}>
      {box(-15, -1, 30, 3, '#a9635973')}
      {box(-12, -4, 24, 4, plum)}
      {box(-9, -10, 18, 6, '#97494c')}
      {box(-12, -34, 24, 27, '#883e52')}
      {box(-11, -34, 22, 25, coral)}
      {box(-9, -35, 16, 25, '#ff8264')}
      {box(-14, -35, 28, 4, '#913f48')}
      {box(-13, -36, 26, 3, '#ffaf72')}
      {line('M-12-36v-4h3v-3h4v-2h10v2h4v3h3v4Z', coral)}
      {box(-8, -41, 6, 2, '#ffb57a')}
      {box(-8, -30, 16, 5, '#ffb57a')}
      {box(-7, -30, 14, 4, plum)}
      <Mail x={0} y={-18} />
      <g transform="translate(-3 -46)" className="ais-mascot">
        {box(-5, -7, 11, 7, plum)}
        {box(-3, -10, 8, 3, plum)}
        {box(-4, -6, 9, 6, cream)}
        {box(-2, -9, 6, 5, cream)}
        {box(-1, -7, 1, 2, ink)}
        {box(3, -7, 1, 2, ink)}
        {box(0, -5, 3, 2, amber)}
        {box(-7, -4, 4, 2, '#ffc590')}
      </g>
    </g>
  );
}

function MascotBench() {
  return (
    <g transform="translate(19 224)">
      {box(-18, -1, 37, 3, '#b4705a80')}
      {box(-14, -8, 4, 8, '#8c554b')}
      {box(10, -8, 4, 8, '#8c554b')}
      {box(-17, -20, 34, 15, '#825357')}
      {box(-16, -22, 32, 16, '#348d82')}
      {box(-14, -21, 28, 10, '#92d3af')}
      {box(-19, -10, 38, 6, teal)}
      {box(-18, -10, 36, 4, '#bcdeaa')}
      {line('M-11-10v-5h2v-2h6v2h2v-6h2v2h4v-2h2v8H5v3Z', '#fff4de')}
      {box(0, -15, 2, 1, ink)}
      {box(4, -15, 2, 1, ink)}
      {box(-9, -16, 3, 2, '#f1a961')}
      {box(2, -19, 3, 2, '#f1a961')}
      {box(-13, -12, 6, 2, '#ee945c')}
      {box(6, -13, 2, 2, '#fff4de')}
      <Mail x={11} y={-14} s={0.55} />
    </g>
  );
}

function EdgeProps() {
  return (
    <>
      <Plant x={8} y={97} scale={1.6} />
      <Plant x={512} y={96} scale={1.75} />
      <Tree x={15} y={173} pink />
      <Tree x={505} y={175} />
      <Kiosk x={498} y={224} />
      <MascotBench />
      {range(6).map((i) => (
        <g key={i} transform={pos(i % 2 === 0 ? 1 : 519, 11 + Math.floor(i / 2) * 20)}>
          <Canopy x={0} y={0} s={1.1 - i * 0.07} />
        </g>
      ))}
      {[
        [-5, 247, 0.98],
        [31, 253, 0.76],
        [110, 258, 0.9],
        [371, 256, 0.73],
        [484, 253, 0.83],
        [521, 245, 1.3],
      ].map(([x, y, s]) => (
        <Cloud x={x} y={y} scale={s} key={x} />
      ))}
      {[
        [43, 236],
        [69, 235],
        [448, 236],
        [473, 236],
        [24, 185],
        [514, 183],
      ].map(([x, y], i) => (
        <g key={x} transform={pos(x, y)}>
          {box(-3, -4, 8, 3, '#74a84a')}
          {box(-1, -6, 3, 5, '#459b61')}
          {box(-3, -9, 7, 3, i % 2 ? cream : '#f47b65')}
          {box(-1, -11, 3, 7, i % 2 ? cream : '#f47b65')}
          {box(-1, -9, 3, 3, amber)}
        </g>
      ))}
    </>
  );
}

function Monitor({ x, kind }) {
  return (
    <g transform={pos(x, -31)}>
      {box(-2, 11, 4, 5, '#403f57')}
      {box(-6, 15, 12, 1, '#7c7d89')}
      {box(-6, 16, 12, 1, '#434359')}
      {box(-11, 1, 22, 12, '#603749')}
      {box(-10, 0, 20, 14, '#68414d')}
      {box(-10, 0, 20, 1, '#a77563')}
      {box(-9, 2, 18, 10, '#132b4e')}
      {box(-8, 13, 2, 1, '#77e9c9')}
      {kind === 0 ? (
        <>
          {box(-9, 2, 18, 10, '#6eb6ec')}
          {box(3, 3, 3, 3, '#fffbbd')}
          {line('M-9 9h2V7h2V5h2v2h2v2h3V8h2V7h2v2h3v3H-9Z', '#48709d')}
          {box(-9, 10, 18, 2, '#61d49e')}
        </>
      ) : kind === 1 ? (
        <>
          {box(-8, 3, 3, 8, '#38577f')}
          {[7, 4, 9, 6].map((w, i) =>
            box(i % 2 ? -2 : -4, 3 + i * 2, w, 1, ['#fb906f', '#65d9b9', '#7dbeff', '#fcdf7b'][i], i),
          )}
        </>
      ) : kind === 2 ? (
        <>
          {range(9).map((i) => {
            const h = [2, 4, 6, 2, 4, 8, 6, 4, 2][i];
            return box(i * 2 - 8, 7 - h / 2, 1, h, i < 5 ? '#69e2c1' : '#b5a3ff', i);
          })}
        </>
      ) : (
        <>
          {line('M-5 5h1V4h3v1h2V4h3v1h1v3H4v1H3v1H2v1H1v1h-2v-1h-1v-1h-1V9h-1V8h-1Z', '#ff647d')}
          {box(-4, 5, 2, 1, '#ffcdd1')}
        </>
      )}
    </g>
  );
}

function Parcel({ x, y }) {
  return (
    <g transform={pos(x, y)}>
      {box(-6, -9, 12, 9, '#97544f')}
      {box(-5, -8, 10, 7, '#e59c5c')}
      {box(-6, -9, 12, 3, '#ffcb7b')}
      {box(-1, -9, 2, 8, cream)}
      {box(-5, -5, 10, 1, cream)}
      {box(-2, -6, 4, 3, coral)}
    </g>
  );
}

function Desk({ index, empty }) {
  const n = index % 4;
  const [mat, rim, tint] = [
    ['#8bcfc2', '#589f95', '#c5edce'],
    ['#f6ae83', '#d7805b', '#ffe1ad'],
    ['#abc6db', '#718cbd', '#f2e8d1'],
    ['#f0a3ac', '#d57c79', '#ffdfc3'],
  ][n];
  return (
    <>
      <g opacity={empty ? 0.52 : 1}>
        {line('M-35-12h70v22h-4v2h-62v-2h-4Z', rim)}
        {box(-34, -11, 68, 20, mat)}
        {box(-32, -10, 64, 18, tint)}
        {box(-31, -9, 62, 16, mat)}
        {[-35, 33].map((x) => (
          <g key={x}>{range(5).map((i) => box(x, -9 + i * 4, 3, 2, tint, i))}</g>
        ))}
        {box(-29, -6, 58, 8, '#663c5238')}
      </g>
      {box(-14, -32, 28, 21, plum)}
      {box(-13, -34, 26, 19, rim)}
      {box(-11, -33, 22, 14, mat)}
    </>
  );
}

function Desktop({ index, empty }) {
  const wood = ['#cd8155', '#ac6453', '#d28864', '#ba7054'][index % 4];
  const top = ['#ffd797', '#fbc387', '#ffe3ab', '#f7ca92'][index % 4];
  return (
    <>
      {[-27, 20].map((x) => (
        <g key={x}>
          {box(x, -17, 7, 18, '#774650')}
          {box(x + 1, -15, 4, 14, wood)}
          {box(x + 1, -5, 5, 2, amber)}
        </g>
      ))}
      {box(-27, -14, 54, 10, '#914f4b')}
      {box(-26, -12, 52, 6, wood)}
      {line('M-27-27h54v3h1v4h1v4h2v5h-62v-5h2v-4h1v-4h1Z', '#905148')}
      {line('M-26-26h52v4h1v4h2v4h-58v-4h2v-4h1Z', top)}
      {box(-29, -15, 58, 2, '#fff0ba')}
      {box(-30, -12, 60, 1, wood)}
      {box(-21, -21, 38, 1, '#9f645128')}
      {empty ? (
        <>
          <Mail x={-8} y={-21} s={0.78} />
          <Parcel x={14} y={-18} />
          {box(-19, -18, 9, 1, '#b9694a')}
        </>
      ) : (
        <>
          {box(-11, -21, 16, 5, '#cd926d')}
          {box(-11, -21, 16, 4, ink)}
          {box(-11, -21, 16, 3, '#705669')}
          {box(-9, -20, 10, 1, '#ffdca9')}
          {box(6, -19, 2, 2, '#ea9b71')}
          {box(6, -20, 2, 2, '#ffefbf')}
          {index % 4 === 0 ? (
            <Plant x={-23} y={-18} scale={0.5} />
          ) : index % 4 === 1 ? (
            <Parcel x={-20} y={-17} />
          ) : index % 4 === 2 ? (
            <Mail x={-20} y={-20} s={0.67} />
          ) : (
            <>
              {box(-24, -20, 8, 2, teal)}
              {box(-24, -21, 9, 1, cream)}
              {box(-23, -23, 7, 2, coral)}
              {box(-22, -27, 5, 4, '#fff6d0')}
              {box(-21, -27, 3, 1, '#a5685a')}
            </>
          )}
          <Monitor x={18} kind={index % 4} />
        </>
      )}
    </>
  );
}

function Station({ role, x, y, index, active, review }) {
  const flip = index % 2 === 1;
  const offset = flip ? 6 : -6;
  return (
    <g transform={pos(x, y)}>
      <Desk index={index} empty={!role} />
      {role && (
        <g transform={pos(offset, -55) + ' scale(1.43)'}>
          <Member id={role.id} look={role.look} mirrored={flip} />
        </g>
      )}
      <g transform={flip ? 'scale(-1 1)' : undefined}>
        <Desktop index={index} empty={!role} />
        {role &&
          [-10, -2].map((x, i) => (
            <g
              key={x}
              className={active ? 'ais-typing' : ''}
              style={{ animationDelay: i ? '.2s' : undefined }}
            >
              {box(x, -24, 5, 3, ink)}
              {box(x, -24, 4, 2, '#ffe0aa')}
              {box(x, -21, 4, 1, '#a96e57')}
            </g>
          ))}
      </g>
      {(active || review) && (
        <g transform={pos(offset, -69)}>
          <g className="ais-signal">
            {box(-8, 0, 16, 11, plum)}
            {box(-9, 1, 18, 9, plum)}
            {box(-7, 0, 14, 10, cream)}
            {box(-8, 1, 16, 8, cream)}
            {box(-2, 10, 4, 2, cream)}
            {box(-1, 12, 2, 1, cream)}
            {active ? (
              [-4, 0, 4].map((x) => box(x - 1, 4, 2, 2, teal, x))
            ) : (
              <Mail x={0} y={5} s={0.85} />
            )}
          </g>
        </g>
      )}
    </g>
  );
}

const start = { x: 260, y: 128, stride: 0, facing: 1 };
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const limit = (n, a, b) => Math.min(Math.max(n, a), b);
const directions = {
  KeyW: [0, -1],
  ArrowUp: [0, -1],
  KeyS: [0, 1],
  ArrowDown: [0, 1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};

const desks = [50, 126, 201, 319, 394, 470, 62, 140, 220, 300, 380, 458].map((x, index) => ({
  x,
  index,
  front: index >= 6,
  y: (index >= 6 ? 194 : 108) - (index % 3 === 1 ? 2 : 0),
}));

// The floor uses the director's feet as the contact point. The same clearance
// applies to keyboard movement, click targets and routes around the desk legs.
function officeFloor(stations) {
  const obstacles = stations
    .filter((s) => s.front)
    .map((s) => [s.x - 35, s.y - 55, s.x + 35, s.y + 10]);
  obstacles.push([0, 134, 45, 173], [475, 134, 520, 173], [0, 196, 47, 226], [477, 176, 520, 226]);
  const clear = (x, y) =>
    x >= 30 &&
    x <= 490 &&
    y >= 115 &&
    y <= 234 &&
    obstacles.every(([l, t, r, b]) => x < l || x > r || y < t || y > b);

  function visible(a, b) {
    const steps = Math.ceil(distance(a, b));
    for (let i = 1; i <= steps; i++) {
      if (!clear(a.x + ((b.x - a.x) * i) / steps, a.y + ((b.y - a.y) * i) / steps)) return false;
    }
    return true;
  }

  // Shortest path on a two-pixel grid, then remove waypoints in plain sight.
  // If a floor click lands on furniture, stop at the closest reachable spot.
  const cols = WIDTH / 2;
  const id = (x, y) => Math.round(y / 2) * cols + Math.round(x / 2);
  const point = (k) => ({ x: (k % cols) * 2, y: Math.floor(k / cols) * 2 });
  function route(from, dest) {
    if (visible(from, dest)) return [dest];
    const via = new Int32Array((cols * HEIGHT) / 2);
    const queue = [id(from.x, from.y)];
    let nearest = queue[0],
      best = Infinity;
    via[nearest] = -1;
    for (let i = 0; i < queue.length; i++) {
      const k = queue[i],
        p = point(k);
      const d = (dest.x - p.x) ** 2 + (dest.y - p.y) ** 2;
      if (d < best) {
        nearest = k;
        best = d;
        if (best <= 1) break;
      }
      for (const next of [k - 1, k + 1, k - cols, k + cols]) {
        if (via[next]) continue;
        const cell = point(next);
        if (!clear(cell.x, cell.y)) continue;
        via[next] = k;
        queue.push(next);
      }
    }
    const path = [];
    for (let k = nearest; k !== -1; k = via[k]) path.push(point(k));
    let anchor = from;
    const turns = [];
    while (path.length) {
      let i = 0;
      while (i < path.length && !visible(anchor, path[i])) i++;
      if (i === path.length) break;
      anchor = path[i];
      turns.push(anchor);
      path.length = i;
    }
    return turns;
  }
  return { clear, route };
}

function blocked() {
  return (
    document.hidden ||
    document.querySelector('dialog[open],[aria-modal="true"]') ||
    document.activeElement?.closest('input,textarea,select,[contenteditable="true"],[role="textbox"]')
  );
}

function useWalk(floor, room, scroller) {
  const [player, setPlayer] = useState(start);
  const [destination, setDestination] = useState(null);
  const go = useRef(null);
  useLayoutEffect(() => {
    const surface = room.current,
      viewport = scroller.current;
    const held = new Set();
    let frame,
      previous,
      path = [],
      avatar = { ...start },
      pace = 0;
    const follow = (center = false) => {
      const x = (avatar.x / WIDTH) * surface.clientWidth;
      const inset = Math.min(130, viewport.clientWidth * 0.3);
      const left = viewport.scrollLeft;
      if (center) viewport.scrollTo({ left: x - viewport.clientWidth / 2 });
      else if (x - left < inset) viewport.scrollTo({ left: x - inset });
      else if (x - left > viewport.clientWidth - inset)
        viewport.scrollTo({ left: x - viewport.clientWidth + inset });
    };
    follow(true);
    const resize = () => follow();
    window.addEventListener('resize', resize);
    function halt() {
      cancelAnimationFrame(frame);
      frame = previous = undefined;
      held.clear();
      path = [];
      avatar.stride = 0;
      setPlayer({ ...avatar });
      setDestination(null);
    }
    function advance(dx, dy) {
      const d = Math.hypot(dx, dy);
      if (!d) return;
      avatar.x += dx;
      avatar.y += dy;
      if (Math.abs(dx) > 0.01) avatar.facing = Math.sign(dx);
      pace += d;
      avatar.stride = [0, 1, 0, -1][Math.floor(pace / 6) % 4];
    }
    function tick(now) {
      if (blocked()) return halt();
      const seconds = previous == null ? 0.018 : limit((now - previous) / 1000, 0, 0.05);
      previous = now;
      if (held.size) {
        let x = 0,
          y = 0;
        for (const key of held) {
          x += directions[key][0];
          y += directions[key][1];
        }
        const len = Math.hypot(x, y) || 1;
        const steps = Math.ceil(seconds * 106);
        for (let i = 0; i < steps; i++) {
          const dx = ((x / len) * seconds * 106) / steps,
            dy = ((y / len) * seconds * 106) / steps;
          const canX = floor.clear(avatar.x + dx, avatar.y);
          const canY = floor.clear(avatar.x + (canX ? dx : 0), avatar.y + dy);
          advance(canX ? dx : 0, canY ? dy : 0);
        }
      } else if (path.length) {
        let budget = seconds * 240;
        while (path.length && budget > 0) {
          const target = path[0],
            d = distance(avatar, target);
          const fraction = d ? Math.min(1, budget / d) : 1;
          advance((target.x - avatar.x) * fraction, (target.y - avatar.y) * fraction);
          budget -= d;
          if (fraction === 1) path.shift();
        }
      }
      follow();
      if (!held.size && !path.length) return halt();
      setPlayer({ ...avatar });
      frame = requestAnimationFrame(tick);
    }
    function keydown(e) {
      if (
        !directions[e.code] ||
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.isComposing ||
        blocked()
      )
        return;
      if (e.target.closest?.('[role=listbox],[role=tablist],[role=menu],[role=tree],.ais-org')) return;
      const bounds = viewport.getBoundingClientRect();
      if (bounds.top >= window.innerHeight || bounds.bottom < 0) return;
      e.preventDefault();
      if (e.repeat) return;
      if (path.length) halt();
      held.add(e.code);
      if (frame == null) tick(performance.now());
    }
    function keyup(e) {
      if (held.delete(e.code) && !held.size) halt();
    }
    go.current = (target) => {
      halt();
      path = floor.route(avatar, target);
      if (!path.length) return;
      setDestination(path.at(-1));
      frame = requestAnimationFrame(tick);
    };
    window.addEventListener('blur', halt);
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('blur', halt);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
    };
  }, [floor, room, scroller]);
  const walk = React.useCallback((target) => go.current?.(target), []);
  return { player, destination, walk };
}

function Director({ player: { x, y, stride, facing } }) {
  return (
    <g transform={pos(Math.round(x), Math.round(y))}>
      {box(-11, -3, 22, 4, '#83465a5f')}
      {box(-7, 1, 14, 1, '#83465a5f')}
      <g transform={pos(0, -35 - (stride ? 1 : 0)) + ' scale(1.24)'}>
        <Member id="director" mirrored={facing < 0} />
      </g>
      {stride !== 0 && box(stride * 6 - 3, -1, 6, 2, plum)}
    </g>
  );
}
const statusNames = {
  running: '작업 중',
  queued: '순서 대기',
  submitted: '총괄 제출',
  review: '검토 대기',
  accepted: '채택',
  cancelled: '중지',
  failed: '실행 실패',
};
function activity(tasks, role) {
  const own = tasks.filter((t) => t.roleId === role.id);
  const current =
    own.find((t) => t.status === 'running') ?? own.find((t) => t.status === 'queued') ?? own[0];
  const chat = String(current?.id).startsWith('room:');
  const run = current?.runs?.at(-1);
  const label =
    chat && current.status === 'running' ? '대화 중' : (statusNames[current?.status] ?? '배정 가능');
  const text = run?.report || run?.error || run?.events?.at(-1)?.text || current?.request;
  const excerpt = text
    ?.replace(/[*_#`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 210);
  return {
    current,
    label,
    excerpt,
    chat,
    active: current?.status === 'running',
    review: current?.status === 'review',
    record: chat ? own.find((t) => !String(t.id).startsWith('room:')) : current,
  };
}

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
}) {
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

const Backdrop = React.memo(function Backdrop() {
  const uid = useId().replace(/:/g, '');
  const sky = uid + '-sky',
    floor = uid + '-floor';
  return (
    <>
      <defs>
        <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#71cce3" />
          <stop offset=".65" stopColor="#c0ebeb" />
          <stop offset="1" stopColor="#ffefd3" />
        </linearGradient>
        <pattern id={floor} width="72" height="26" patternUnits="userSpaceOnUse">
          {box(0, 0, 72, 26, '#e8ac7b')}
          {box(0, 1, 72, 12, '#f9d8a3')}
          {box(0, 14, 72, 12, '#f8cc97')}
          {box(0, 0, 1, 13, '#eab280')}
          {box(35, 13, 1, 13, '#e7a976')}
          {box(1, 1, 69, 1, '#ffe6b3')}
          {box(2, 14, 69, 1, '#ffdfaa')}
          {box(6, 5, 16, 1, '#ffe8ae')}
          {box(41, 19, 21, 1, '#ffdfad')}
          {box(22, 8, 8, 1, '#efba87')}
          {box(42, 5, 3, 1, '#efba87')}
          {box(23, 22, 9, 1, '#efba87')}
        </pattern>
      </defs>
      <WindowWall sky={sky} />
      <Floor floor={floor} />
      <MeetingHouse />
      <EdgeProps />
    </>
  );
});

const Scenery = React.memo(function Scenery({ stations }) {
  return (
    <>
      <Backdrop />
      {stations.map((s) => (
        <Station key={s.index} {...s} />
      ))}
    </>
  );
});

const position = (x, y) => ({ left: (x / WIDTH) * 100 + '%', top: (y / HEIGHT) * 100 + '%' });

function Room({
  roles,
  tasks,
  onMeeting,
  onSeat,
  focusSeat,
  seatOffset,
  capacity,
  available,
  ...actions
}) {
  const room = useRef(null);
  const scroller = useRef(null);
  const floor = useMemo(() => officeFloor(desks.filter((d) => available[d.index])), [available]);
  const stations = useMemo(
    () =>
      desks
        .filter((s) => available[s.index])
        .map((s) => {
          const role = roles[s.index];
          return {
            ...s,
            seatNo: s.index + seatOffset + 1,
            role,
            ...(role ? activity(tasks, role) : { label: '빈자리' }),
          };
        }),
    [roles, tasks, seatOffset, available],
  );
  const { player, destination, walk } = useWalk(floor, room, scroller);
  const selected = destination
    ? null
    : stations.find(
        (s) =>
          s.index < capacity && Math.abs(s.x - player.x) <= 35 && Math.abs(s.y + 23 - player.y) <= 16,
      );
  const nearMeeting = !destination && Math.abs(player.x - 260) < 27 && player.y <= 120;
  const visit = React.useCallback(
    (s) => {
      scroller.current.focus({ preventScroll: true });
      walk({ x: s.x + (s.x > 260 ? -34 : 34), y: s.y + 27 });
    },
    [walk],
  );
  const approach = (s) => {
    if (!s.role) return onSeat?.(s.index);
    if (s === selected) return actions.onRole(s.role.id);
    visit(s);
  };
  const target = available[focusSeat?.index] && desks[focusSeat?.index];
  useLayoutEffect(() => {
    if (target) visit(target);
  }, [target, focusSeat?.nonce, visit]);
  useLayoutEffect(() => {
    if (!selected && !nearMeeting) return;
    function interact(e) {
      if (
        e.code !== 'KeyE' ||
        e.repeat ||
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.isComposing ||
        blocked()
      )
        return;
      e.preventDefault();
      if (nearMeeting) onMeeting?.();
      else approach(selected);
    }
    window.addEventListener('keydown', interact);
    return () => window.removeEventListener('keydown', interact);
  });
  const walkToClick = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * WIDTH) / rect.width,
      y = ((e.clientY - rect.top) * HEIGHT) / rect.height;
    if (y < 65) return;
    scroller.current.focus({ preventScroll: true });
    walk({ x: limit(x, 30, 490), y: limit(y, 115, 234) });
  };
  return (
    <div className="ais-play">
      <div
        className="ais-office"
        ref={scroller}
        tabIndex={0}
        role="group"
        aria-label="스튜디오 사무실. 방향키나 WASD로 이동하거나 직원과 회의실 문을 선택하세요."
      >
        <div className="ais-room" ref={room}>
          <svg
            viewBox={'0 0 ' + WIDTH + ' ' + HEIGHT}
            shapeRendering="crispEdges"
            aria-hidden="true"
            onClick={walkToClick}
          >
            <Scenery stations={stations} />
            {destination && (
              <g transform={pos(Math.round(destination.x), Math.round(destination.y))}>
                {line('M-7-2h14v1H-7ZM-7 1h14v1H-7ZM-9-1h2v2h-2ZM7-1h2v2H7Z', coral)}
                {box(-3, -1, 6, 2, '#fff')}
              </g>
            )}
            <Director player={player} />
          </svg>
          {onMeeting && (
            <button
              type="button"
              className="ais-meeting"
              onClick={() => onMeeting()}
              aria-label="회의실 입장"
              title="회의실 입장"
            >
              <span>
                회의실 <b aria-hidden="true">›</b>
              </span>
            </button>
          )}
          <span
            className={
              'ais-me' + (selected ? (player.x < selected.x ? ' ais-near-left' : ' ais-near') : '')
            }
            style={position(player.x, player.y - 36)}
            aria-hidden="true"
          >
            나
          </span>
          {stations.map((s) => {
            if (s.index >= capacity) return null;
            const name = s.role?.name || '빈자리';
            const title = s.role
              ? name + ' · ' + s.label + ' · ' + s.seatNo + '번 자리'
              : s.seatNo + '번 빈자리 · 직원 배치';
            return (
              <button
                type="button"
                className={
                  'ais-desk' +
                  (!s.role ? ' ais-empty' : '') +
                  (s.active ? ' ais-live' : '') +
                  (s.review ? ' ais-inbox' : '')
                }
                key={s.index}
                disabled={!s.role && !onSeat}
                style={position(s.x, s.y - 55)}
                aria-label={title}
                title={title}
                aria-pressed={s === selected}
                onClick={() => approach(s)}
              >
                <Mood station={s} style={{ left: '50%', top: '-3%' }} />
                <span className="ais-nameplate" aria-hidden="true">
                  <b>{String(s.seatNo).padStart(2, '0')}</b>
                  <span>{name}</span>
                </span>
                <span className="ais-desk-tag" aria-hidden="true">
                  {s.role ? name + ' · ' + s.label : title}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <Nearby
        station={selected}
        nearMeeting={nearMeeting}
        onMeeting={onMeeting}
        onSeat={onSeat}
        {...actions}
      />
    </div>
  );
}

export default function Studio({ roles = [], tasks = [], ...actions }) {
  if (actions.mode === 'plaza') return <Plaza {...actions} activity={activity} />;
  if (actions.mode === 'campus')
    return (
      <Campus
        key={JSON.stringify([actions.wings, actions.interiors?.map((r) => r.removed)])}
        {...actions}
        roles={roles}
        tasks={tasks}
        activity={activity}
      />
    );
  return <LegacyFloor {...actions} roles={roles} tasks={tasks} />;
}

// The original 3D and pixel renderers use fixed sets of twelve desks.
function LegacyFloor({ roles, tasks, onSeat, focusSeat, ...actions }) {
  const [current, setCurrent] = useState(null);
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
  const localFocus =
    focusSeat && focusSeat.index >= seatOffset && focusSeat.index < seatOffset + 12
      ? { ...focusSeat, index: focusSeat.index - seatOffset }
      : null;
  const View = actions.mode === '3d' ? Loft : Room;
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
        activity={activity}
        nearby={Nearby}
        seatOffset={seatOffset}
        focusSeat={localFocus}
        onSeat={(index) => available[index] && onSeat(index + seatOffset)}
        capacity={roles.length - seatOffset}
      />
    </>
  );
}
