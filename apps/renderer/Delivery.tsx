import type { Props } from './context.ts';
import type { Mission } from '@studio/contracts';
type DeliveryProps = Props<'p' | 'tasks' | 'missions' | 'act' | 'busy' | 'show' | 'detail'> & {
  m: Mission;
};
import { useMemo, useState } from 'react';
import { isActive, missionStages } from '@studio/contracts';
import { Avatar } from '@studio/office';
import {
  ArrowRight,
  Check,
  ChevronDown,
  CircleCheck,
  CircleX,
  FileDiff,
  GitBranch,
  GitMerge,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { date, labels, Modal } from './ui.tsx';
import './delivery.css';

const states = {
  ready: '승인 대기',
  merging: '원본 반영 중',
  merged: '반영 완료',
  discarded: '폐기 완료',
  blocked: '반영 보류',
};
export function deliveryLabel(m: Mission) {
  if (isActive(m)) return missionStages[m.stage];
  if (m.release === 'discarded') return states.discarded;
  if (m.status === 'cancelled') return '중지';
  return m.release && m.release !== 'building' && m.release !== 'reviewing'
    ? states[m.release]
    : labels[m.status];
}
export function DeliveryBadge({ m }: { m: Mission }) {
  return (
    <span className={'delivery-badge ' + (isActive(m) ? 'building' : m.release)}>
      {deliveryLabel(m)}
    </span>
  );
}
function Workspaces({ m, p, tasks }: Props<'p' | 'tasks'> & { m: Mission }) {
  if (!m.trees) return null;
  const { workers, candidate, base, branch, dirty } = m.trees;
  return (
    <div className="delivery-workspaces">
      <div className="between">
        <h2>
          <GitBranch /> 개발 작업공간
        </h2>
        <span className="delivery-source">
          <b>{branch}</b>
          <code>{base.slice(0, 8)}</code>
          {dirty ? '미커밋 변경 포함' : '커밋 기준'}
        </span>
      </div>
      <details open={isActive(m) && m.stage === 'working'}>
        <summary>
          직원별 워크트리 {workers.length}개와 통합본 {m.cleaned ? '· 정리 완료' : '경로 보기'}
        </summary>
        {workers.map(({ roleId, path }) => {
          const job = tasks.find(
            (t) => t.missionId === m.id && m.taskIds.includes(t.id) && t.roleId === roleId,
          );
          const role = p.roles.find((r) => r.id === roleId);
          return (
            <div className="delivery-worker" key={roleId}>
              <Avatar id={roleId} look={role?.look} size={28} />
              <b>{role?.name || job?.roleName || roleId}</b>
              <span>
                {job ? labels[job.status] : isActive(m) ? '배정 대기' : '미배정'} ·{' '}
                {m.areas?.[roleId] ? '편집 가능' : '읽기 전용'}
              </span>
              <code>{path}</code>
            </div>
          );
        })}
        <div className="delivery-worker">
          <GitMerge />
          <b>통합본</b>
          <code>{candidate}</code>
        </div>
      </details>
    </div>
  );
}

const changeLabels = { A: '추가', M: '수정', D: '삭제' };
function FileChanges({ changes, p }: Props<'p'> & { changes: NonNullable<Mission['changes']> }) {
  const { files, diff, truncated } = changes;
  const [selected, select] = useState<string | null>(null);
  const sections = useMemo(() => {
    const parts = new Map<string, string>();
    for (const section of diff.split(/^diff --git a\//m)) {
      const first = section.indexOf('\n');
      if (first < 0) continue;
      // Git uses both copies of the path, including spaces. Renames are disabled.
      const header = section.slice(0, first);
      const name = header.slice(0, (header.length - 3) / 2);
      if (header === name + ' b/' + name) parts.set(name, section.slice(first + 1));
    }
    return parts;
  }, [diff]);
  const current = files.find((f) => f.path === selected) || files[0];
  const code = sections.get(current.path);
  return (
    <section className="delivery-files">
      <div className="between">
        <h2>
          <FileDiff />
          변경 파일 {files.length}개
        </h2>
        <small>
          {Object.entries(changeLabels)
            .map(([type, label]) => label + ' ' + files.filter((f) => f.status === type).length)
            .join(' · ')}
        </small>
      </div>
      <div className="delivery-compare">
        <div className="delivery-paths" role="group" aria-label="변경 파일 목록">
          {files.map((file) => (
            <button
              key={file.path}
              aria-pressed={current.path === file.path}
              onClick={() => select(file.path)}
            >
              <span className={'delivery-change ' + file.status}>{changeLabels[file.status]}</span>
              <span>
                <b>{file.path}</b>
                <small>{p.roles.find((r) => r.id === file.roleId)?.name || file.roleId}</small>
              </span>
            </button>
          ))}
        </div>
        <div className="delivery-preview">
          <code>{current.path}</code>
          {code ? (
            <pre tabIndex={0} key={current.path} aria-label="파일 변경 내용">
              {code
                .replace(/\n$/, '')
                .split('\n')
                .map((line, i) => (
                  <span
                    key={i}
                    className={
                      line.startsWith('@@')
                        ? 'range'
                        : line.startsWith('+')
                          ? 'insert'
                          : line.startsWith('-')
                            ? 'remove'
                            : ''
                    }
                  >
                    {line + '\n'}
                  </span>
                ))}
            </pre>
          ) : (
            <p>이 파일은 미리보기 범위 밖입니다.</p>
          )}
        </div>
      </div>
      {truncated && (
        <p className="delivery-warning">
          표시 한도를 넘어 변경 내용 일부를 생략했습니다. 승인 전 통합 워크트리에서 전체 변경을
          확인하세요.
        </p>
      )}
    </section>
  );
}

function Quality({ m, tasks, detail }: Props<'tasks' | 'detail'> & { m: Mission }) {
  const checks = m.quality?.checks || [];
  const testing = m.stage === 'testing' && isActive(m);
  const auditing = m.stage === 'auditing' && isActive(m);
  const audit = tasks.find((t) => t.id === m.auditId);
  const hasError = checks.some((c) => !c.passed);
  const waiting = isActive(m) && !m.blocker ? '대기 중' : '미실행';
  return (
    <section className="delivery-quality">
      <div className="between">
        <h2>
          <ShieldCheck />
          자동 검사
        </h2>
        <b className={hasError ? 'delivery-fail' : m.quality?.passed ? 'delivery-pass' : ''}>
          {testing
            ? '검사 중'
            : m.quality?.passed
              ? '통과'
              : hasError
                ? '실패'
                : checks.length
                  ? '중단'
                  : waiting}
          {!!checks.length && ' · ' + checks.filter((c) => c.passed).length + '/' + checks.length}
        </b>
      </div>
      {checks.map((check, i) => (
        <details className="delivery-check" key={i} open={!check.passed}>
          <summary>
            {check.passed ? (
              <CircleCheck className="delivery-pass" />
            ) : (
              <CircleX className="delivery-fail" />
            )}
            <b>{check.name}</b>
            <span>
              {check.passed ? '통과' : '실패'} · {check.durationMs.toLocaleString('ko-KR')} ms
            </span>
            <ChevronDown />
          </summary>
          <pre>{check.output}</pre>
        </details>
      ))}
      <div className="delivery-audit">
        <div className="between">
          <h3>독립 QA</h3>
          <b className={m.audit ? (m.audit.passed ? 'delivery-pass' : 'delivery-fail') : ''}>
            {m.audit ? (m.audit.passed ? '통과' : '반영 보류') : auditing ? '검토 중' : waiting}
          </b>
        </div>
        {m.audit?.summary && <p>{m.audit.summary}</p>}
        {auditing && (
          <p>
            {audit?.runs.at(-1)?.events.at(-1)?.text || '통합본과 디렉터 지시를 대조하고 있습니다.'}
          </p>
        )}
        {audit && (
          <button className="link" onClick={() => detail(audit.id)}>
            독립 QA 기록 열기 <ArrowRight />
          </button>
        )}
      </div>
    </section>
  );
}

function Decision({
  m,
  missions,
  busy,
  act,
  show,
  tasks,
}: Props<'missions' | 'busy' | 'act' | 'show' | 'tasks'> & { m: Mission }) {
  const [choice, setChoice] = useState<{
    action: 'approveMerge' | 'discardTrees';
    token?: string;
  } | null>(null);
  if (!m.trees) return null;
  const { dirty, branch, root } = m.trees;
  const count = m.changes?.files.length || 0;
  const approved = m.release === 'merged';
  const cleanup = approved || m.release === 'discarded';
  const ready =
    m.release === 'ready' &&
    m.status === 'review' &&
    tasks.some((task) => task.id === m.reportId && task.status === 'review') &&
    !m.partial &&
    !!m.approval &&
    m.audit?.passed &&
    m.quality?.passed &&
    m.quality.checks.length > 0 &&
    m.quality.checks.every((check) => check.passed) &&
    !m.blocker &&
    count > 0;
  const waiting = missions.some(isActive);
  const workersActive = tasks.some((t) => t.missionId === m.id && isActive(t));
  const canDecide = !isActive(m) && !workersActive && !m.cleaned && m.release !== 'merging';
  const approve = choice?.action === 'approveMerge';
  const token = approve ? m.approval : m.cleanupKey;
  const warning = dirty
    ? '기존 미커밋 변경을 유지하고 승인한 파일 변경만 원본에 적용합니다. 새 커밋은 만들지 않습니다.'
    : '승인한 변경으로 로컬 커밋 하나를 만들어 ' +
      branch +
      ' 브랜치에 반영합니다. 원격 저장소에는 보내지 않습니다.';
  const discard = cleanup ? '남은 작업공간 정리' : '작업 폐기';
  function confirm() {
    if (
      !choice ||
      !token ||
      busy ||
      !canDecide ||
      token !== choice.token ||
      (approve && (!ready || waiting))
    )
      return;
    setChoice(null);
    act(choice.action, { id: m.id, token: choice.token, confirm: true }, () =>
      show(
        approve
          ? '승인한 변경을 원본에 반영했습니다.'
          : cleanup
            ? '작업공간 정리를 요청했습니다.'
            : '작업을 폐기했습니다.',
      ),
    );
  }
  return (
    <footer className="delivery-decision">
      <div>
        {m.blocker && !cleanup && <p className="delivery-warning">{m.blocker}</p>}
        {m.cleanupError && <p className="delivery-warning">작업공간 정리 실패 · {m.cleanupError}</p>}
        {approved ? (
          <p className="delivery-pass">
            <Check /> {date(m.approvedAt)} ·{' '}
            {m.merged?.kind === 'patch'
              ? '작업 폴더에 변경 적용 완료'
              : '로컬 브랜치 반영 완료 · ' + (m.merged?.commit?.slice(0, 8) ?? '')}
          </p>
        ) : m.release === 'discarded' ? (
          <p>작업을 폐기했습니다. 원본에는 반영하지 않았습니다.</p>
        ) : m.release === 'merging' ? (
          <p>승인한 변경을 다시 확인하고 원본에 반영하고 있습니다.</p>
        ) : ready ? (
          <p>{waiting ? '다른 총괄 업무가 끝나면 승인할 수 있습니다.' : warning}</p>
        ) : isActive(m) && !m.blocker ? (
          <p>자동 검사와 독립 QA를 통과하고 종합보고가 도착하면 승인할 수 있습니다.</p>
        ) : (
          <p>원본에 반영되지 않았습니다. 작업공간을 폐기하기 전에 필요한 파일을 확인하세요.</p>
        )}
      </div>
      {canDecide && (
        <div className="delivery-actions">
          <button
            className="secondary danger"
            disabled={busy || !m.cleanupKey}
            onClick={() => setChoice({ action: 'discardTrees', token: m.cleanupKey })}
          >
            <Trash2 />
            {discard}
          </button>
          {ready && (
            <button
              className="primary"
              disabled={busy || waiting}
              onClick={() => setChoice({ action: 'approveMerge', token: m.approval })}
            >
              <GitMerge />
              변경 승인
            </button>
          )}
        </div>
      )}
      {choice && (
        <Modal
          title={approve ? '원본에 변경을 반영할까요?' : discard + ' 확인'}
          close={() => setChoice(null)}
        >
          <div className="delivery-confirm">
            <b>{m.title}</b>
            <code>{root}</code>
            <p>
              {approve
                ? warning
                : cleanup
                  ? '남아 있는 직원별 워크트리와 통합본만 삭제합니다.'
                  : '직원별 워크트리와 통합본을 삭제합니다. 이 작업공간에만 있는 변경은 복구할 수 없습니다. 원본은 그대로 유지됩니다.'}
            </p>
            {approve && <p>{count}개 파일을 반영한 뒤 임시 워크트리를 정리합니다.</p>}
            <div className="end">
              <button className="secondary" onClick={() => setChoice(null)}>
                취소
              </button>
              <button
                className={'primary' + (approve ? '' : ' destroy')}
                disabled={
                  busy ||
                  !canDecide ||
                  !token ||
                  token !== choice.token ||
                  (approve && (!ready || waiting))
                }
                onClick={confirm}
              >
                {approve ? '승인하고 반영' : cleanup ? '정리 확정' : '폐기 확정'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </footer>
  );
}

export function Delivery(props: DeliveryProps) {
  const { m, p, tasks, detail } = props;
  if (!m.trees)
    return isActive(m) ? (
      <p role="status" className="delivery-progress">
        {m.events.at(-1)?.text}
      </p>
    ) : null;
  return (
    <section className="box delivery" aria-label="개발 결과와 QA">
      <Workspaces {...{ m, p, tasks }} />
      {m.changes && m.changes.files.length > 0 && <FileChanges changes={m.changes} p={p} />}
      <Quality {...{ m, tasks, detail }} />
      <Decision {...props} />
    </section>
  );
}
