import type { Props } from './context.ts';
import type { Mission } from '@studio/contracts';
import { useState } from 'react';
import { Avatar } from '@studio/office';
import { isActive, missionStages } from '@studio/contracts';
import {
  ArrowRight,
  Check,
  ClipboardCheck,
  Clock3,
  DoorOpen,
  FileCheck2,
  MailOpen,
  Send,
  Square,
  Users,
} from 'lucide-react';
import { date, headline, Status } from './ui.tsx';
import { Delivery, DeliveryBadge, deliveryLabel } from './Delivery.tsx';

const reviewStages: Mission['stage'][] = [
  'planning',
  'independent',
  'discussion',
  'assigning',
  'working',
  'summarizing',
];
const clock = (time: string) => new Date(time).toLocaleTimeString('ko-KR', { hour12: false });
export function Delegation({
  p,
  missions,
  onMission,
  develop,
}: Props<'p' | 'missions' | 'onMission'> & { develop: boolean }) {
  const [limit, setLimit] = useState(3);
  const [edit, setEdit] = useState(p.bindings?.length ? '' : 'folders');
  const current = missions.find(isActive);
  const editable = !develop && p.roles.some((r) => r.canWrite && r.provider === 'codex');
  if (current)
    return (
      <button type="button" className="secondary" onClick={() => onMission(current.id)}>
        진행 중인 총괄 업무 열기 <ArrowRight />
      </button>
    );
  return (
    <div className="delegate-options">
      {develop && (
        <div className="delivery-guide">
          <b>원본 반영은 디렉터가 승인한 뒤에만 진행합니다.</b>
          <span>
            직원별 Git 워크트리에서 개발합니다. 총괄이 변경을 모으면 자동 검사와 독립 QA를 거쳐
            종합보고를 올립니다.
          </span>
        </div>
      )}
      <div className="option-columns">
        <label>
          자동 소집
          <select name="limit" value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
            {[2, 3, 4].map((n) => (
              <option key={n} value={n}>
                최대 {n}명
              </option>
            ))}
          </select>
        </label>
        <label>
          진행 점검
          <select name="interval" defaultValue="30">
            {[15, 30, 60, 180].map((n) => (
              <option key={n} value={n}>
                {n < 60 ? n + '초' : n / 60 + '분'}마다
              </option>
            ))}
          </select>
        </label>
      </div>
      {editable && (
        <label>
          결과물 저장
          <select name="edit" value={edit} onChange={(e) => setEdit(e.target.value)}>
            <option value="folders">직원별 작업 폴더에 저장</option>
            <option value="">검토만 하고 보고서 제출</option>
          </select>
          {edit && (
            <small>
              편집 가능한 직원만 각자 담당 폴더에 저장합니다. 다른 폴더에는 인계 승인 후 반영합니다.
            </small>
          )}
        </label>
      )}
      <small>
        {!develop && !editable ? '읽기 전용입니다. ' : ''}인원 선정부터 종합보고까지 최대{' '}
        {(develop ? 4 : 3) + 3 * limit}회 실행합니다. 앱이 열려 있을 때만 진행되며 점검에는 모델을
        호출하지 않습니다.
      </small>
    </div>
  );
}

function Pipeline({ m, develop = m?.develop }: { m?: Mission; develop?: boolean }) {
  const stages = develop ? (Object.keys(missionStages) as Mission['stage'][]) : reviewStages;
  const visited = new Set(m?.events.map((e) => e.stage));
  return (
    <ol className={'pipe' + (develop ? ' delivery-pipe' : '')} aria-label="총괄 진행 단계">
      {stages.map((key, i) => {
        const approval = key === 'merged';
        const current =
          m &&
          (approval
            ? m.release === 'ready' || m.release === 'merging'
            : isActive(m) && key === m.stage);
        const failed =
          m &&
          !current &&
          ((key === m.stage &&
            ['failed', 'cancelled'].includes(m.status) &&
            m.release !== 'discarded') ||
            (key === 'testing' && visited.has(key) && !m.quality?.passed) ||
            (key === 'auditing' && visited.has(key) && !m.audit?.passed));
        const done = !current && !failed && (approval ? !!m?.merged : visited.has(key));
        return (
          <li
            key={key}
            aria-current={current ? 'step' : undefined}
            className={current ? 'current' : failed ? 'halt' : done ? 'done' : ''}
          >
            <span>{done ? <Check /> : failed ? '!' : i + 1}</span>
            {approval && m?.release === 'ready' ? '승인 대기' : missionStages[key]}
          </li>
        );
      })}
    </ol>
  );
}
export function MissionLink({
  m,
  onMission,
  p,
  tasks,
}: Props<'onMission' | 'p' | 'tasks'> & { m: Mission }) {
  const report = tasks.find((t) => t.id === m.reportId);
  const roomStatus = m.develop
    ? deliveryLabel(m)
    : isActive(m)
      ? missionStages[m.stage]
      : report?.status === 'accepted'
        ? '종합보고 채택'
        : report && isActive(report)
          ? '보고서 보완 중'
          : report?.runs.at(-1)?.report
            ? '종합보고 도착'
            : m.status === 'failed'
              ? '확인 필요'
              : '중지';
  return (
    <button className="mission-link" onClick={() => onMission(m.id)}>
      <Avatar id="producer" look={p.roles.find((r) => r.id === 'producer')?.look} size={38} />
      <b>{roomStatus}</b>
      <strong>{m.title}</strong>
      <small>
        {isActive(m)
          ? (m.checks[0]?.stage === m.stage && m.checks[0].text) || m.events.at(-1)?.text
          : m.blocker || headline(report?.runs.at(-1)?.report) || m.error}
      </small>
      <ArrowRight />
    </button>
  );
}

export function Production({
  missions,
  missionId,
  onMission,
  onRoom,
  assign,
  tasks,
  rooms,
  p,
  busy,
  act,
  detail,
  show,
}: Props<
  | 'missions'
  | 'missionId'
  | 'onMission'
  | 'onRoom'
  | 'assign'
  | 'tasks'
  | 'rooms'
  | 'p'
  | 'busy'
  | 'act'
  | 'detail'
  | 'show'
>) {
  const m = missions.find((x) => x.id === missionId) || missions.find(isActive) || missions[0];
  const producer = p.roles.find((r) => r.id === 'producer');
  if (!m)
    return (
      <section className="box welcome-producer">
        <Avatar id="producer" look={producer?.look} size={108} />
        <h2>{producer?.name}에게 목표를 알려 주세요</h2>
        <p>
          필요한 직군을 모아 각자의 의견을 듣고, 토론을 거쳐 업무를 나눕니다.
          <br />
          {p.git && !p.writerSourceId
            ? '개발을 맡기면 변경 파일과 QA 결과를 확인하고 원본 반영을 결정할 수 있습니다.'
            : '이곳에서 회의와 담당별 진행 상황을 보고 마지막에 종합보고를 받으세요.'}
        </p>
        <Pipeline develop={p.git && !p.writerSourceId} />
        <button className="primary" onClick={() => assign('producer')}>
          <Send />첫 지시 보내기
        </button>
      </section>
    );
  const report = tasks.find((t) => t.id === m.reportId);
  const room = rooms.find((r) => r.id === m.roomId);
  const live = isActive(m);
  const checks = m.checks;
  const completed = m.taskIds.filter((id) => tasks.find((t) => t.id === id)?.runs[0].report).length;
  return (
    <div className="production">
      <section className="box mission-top">
        <div className="between">
          <div className="byline">
            <Avatar id="producer" look={producer?.look} size={44} />
            <div>
              <small>
                {producer?.name}　·　{date(m.created)}
              </small>
              <h2>{m.title}</h2>
            </div>
            {m.develop ? <DeliveryBadge m={m} /> : <Status task={report || m} />}
          </div>
          <div className="byline">
            {live && (
              <button
                className="secondary danger"
                disabled={busy}
                onClick={() =>
                  act('stopMission', { id: m.id }, () => show('팀에 중지를 요청했습니다.'))
                }
              >
                <Square />
                전체 중지
              </button>
            )}
            {room && (
              <button className="secondary" onClick={() => onRoom(room.id)}>
                <DoorOpen />
                회의실 입장
              </button>
            )}
          </div>
        </div>
        <details>
          <summary>
            디렉터 지시 원문 ·{' '}
            {m.develop
              ? '개발 및 QA'
              : m.staffFolders
                ? '직원별 폴더에 저장'
                : m.editorId
                  ? m.scope + ' 편집 허용'
                  : '읽기 전용'}
          </summary>
          <p>{m.request}</p>
        </details>
        <Pipeline m={m} />
        {m.error && (
          <div className="issue">
            {m.error}
            <button
              className="secondary"
              onClick={() =>
                assign('producer', { title: m.title, request: m.request, develop: !!m.develop })
              }
            >
              다시 맡기기
            </button>
          </div>
        )}
        {(m.partial ?? 0) > 0 && (
          <p className="notice">미제출 {m.partial}건이 있습니다. 담당별 실행 기록을 확인하세요.</p>
        )}
      </section>
      {report?.runs.some((r) => r.report) && (
        <button className="report-letter" onClick={() => detail(report.id)}>
          <MailOpen />
          <span>
            <b>디렉터에게 보낸 종합보고</b>
            <p>{headline(report.runs.findLast((r) => r.report)?.report)}</p>
          </span>
          <strong>{m.develop ? '종합보고 열기' : '전문과 피드백'}</strong>
          <ArrowRight />
        </button>
      )}
      {m.develop && <Delivery key={m.id} {...{ m, missions, busy, act, show, p, tasks, detail }} />}
      <div className="columns">
        <section className="box dispatch">
          <div className="between">
            <h2>
              <Users />
              담당별 업무
            </h2>
            <small>
              {m.taskIds.length
                ? completed + ' / ' + m.taskIds.length + '건 제출'
                : m.roleIds.length + '명 소집'}
            </small>
          </div>
          <p>{m.reason || m.events[0].text}</p>
          {m.roleIds.map((id) => {
            const r = p.roles.find((x) => x.id === id);
            const job = tasks.find((t) => t.roleId === id && m.taskIds.includes(t.id));
            const msg = room?.messages.findLast((x) => x.roleId === id);
            const speaking = room?.activeRoleId === id;
            const state = speaking
              ? '발언 중'
              : room?.pendingRoleIds.includes(id)
                ? '발언 대기'
                : msg
                  ? '발언 완료'
                  : '소집';
            const run = job?.runs.at(-1);
            return (
              <button
                key={id}
                className="dispatch-row"
                onClick={() => (job ? detail(job.id) : room && onRoom(room.id))}
              >
                <Avatar id={id} look={r?.look} size={42} />
                <span>
                  <b>{r?.name || job?.roleName || msg?.name}</b>
                  <strong>{job?.title || state}</strong>
                  <small>
                    {run
                      ? run.error || headline(run.report) || run.events.at(-1)?.text || '실행 대기 중'
                      : speaking
                        ? room.progress
                        : msg?.text}
                  </small>
                </span>
                {job && <Status task={job} />}
                <ArrowRight />
              </button>
            );
          })}
          {m.decision && <p className="note">{m.decision}</p>}
        </section>
        <section className="box checks">
          <div className="between">
            <h2>
              <ClipboardCheck />
              진행 점검
            </h2>
            {live && (
              <button
                className="secondary"
                disabled={busy}
                onClick={() =>
                  act('checkMission', { id: m.id }, () => show('최신 실행 상태를 확인했습니다.'))
                }
              >
                <Clock3 />
                지금 점검
              </button>
            )}
          </div>
          <p>
            {m.interval}초 주기 · 총 {m.checkCount}회 · 최근 60회 보관
          </p>
          <div className="check-log">
            {checks.map((c, i) => (
              <details key={c.time + i}>
                <summary>
                  <small>
                    {clock(c.time)}　{c.kind} · {missionStages[c.stage]}
                  </small>
                  <b>{c.text}</b>
                </summary>
                {c.rows.map((x) => (
                  <p key={x.id}>
                    {p.roles.find((r) => r.id === x.id)?.name} · {x.activity || '추가 실행 기록 없음'}
                  </p>
                ))}
              </details>
            ))}
            {!checks.length && (
              <p>{live ? '첫 점검을 기다리고 있습니다.' : '저장된 점검이 없습니다.'}</p>
            )}
          </div>
        </section>
      </div>
      <section className="box phase-log">
        <h2>
          <FileCheck2 />
          총괄 진행 기록
        </h2>
        {m.events.map((event) => (
          <div key={event.stage}>
            <time>{clock(event.time)}</time>
            <b>{missionStages[event.stage]}</b>
            <span>{event.text}</span>
          </div>
        ))}
      </section>
      {missions.length > 1 && (
        <section className="stack">
          <h2>다른 지시</h2>
          {missions
            .filter((x) => x !== m)
            .map((x) => (
              <MissionLink key={x.id} m={x} {...{ p, tasks, onMission }} />
            ))}
        </section>
      )}
    </div>
  );
}
