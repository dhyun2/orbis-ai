import {
  Coffee,
  CloudSun,
  Music2,
  MessagesSquare,
  Zap,
  CheckCheck,
  Timer,
  Mail,
  CircleAlert,
  type LucideIcon,
} from 'lucide-react';
import type { Station } from './model.ts';
import type { CSSProperties } from 'react';
import './loft.css';

const pauses: [LucideIcon, string][] = [
  [Coffee, '샷 하나 더?'],
  [CloudSun, '구름 27개째'],
  [Music2, '다음 곡은…'],
  [Coffee, '간식 탐사 중'],
  [CloudSun, '햇살 충전 중'],
  [Music2, '흥얼흥얼'],
  [Coffee, '커피는 연료'],
  [CloudSun, '창밖 멍…'],
  [Music2, '한 곡만 더'],
  [Coffee, '쿠키 감별사'],
  [CloudSun, '낮잠 3초 전'],
  [Music2, '리듬 타는 중'],
];
export function Mood({ station: s, style }: { station: Station; style?: CSSProperties }) {
  if (!s.role) return null;
  const status = s.current?.status;
  const [Icon, text, kind = 'rest']: [LucideIcon, string, string?] = s.active
    ? s.chat
      ? [MessagesSquare, '발언 중', 'talk']
      : [Zap, ['몰입 중', '열일 모드', '집중 타임'][s.index % 3], 'work']
    : s.review
      ? [Mail, '보고 왔어요', 'mail']
      : status === 'submitted'
        ? [CheckCheck, '총괄에 배달 완료', 'done']
        : status === 'failed'
          ? [CircleAlert, '확인 필요', 'error']
          : status === 'queued'
            ? [Timer, '차례 대기', 'wait']
            : pauses[s.index];
  const accent = s.index === 10 ? 'z z Z' : Icon === Music2 ? '♫' : Icon === Coffee ? '♨' : '✦';
  return (
    <div
      className={'mood mood-' + kind}
      aria-hidden="true"
      style={
        {
          ...style,
          '--delay': -[0, 9, 5, 12, 2, 7, 11, 4, 8, 1, 10, 6][s.index] + 's',
        } as CSSProperties
      }
    >
      <span>
        <Icon />
        <b>{text}</b>
        {kind === 'rest' && <i>{accent}</i>}
      </span>
      {kind === 'work' && (
        <div className="flying-note">
          <Mail />
        </div>
      )}
    </div>
  );
}
