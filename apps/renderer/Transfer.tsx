import type { Props } from './context.ts';
import type { Mission, Task, Run, Role } from '@studio/contracts';
type TransferProps = Props<'p' | 'tasks' | 'act' | 'busy' | 'detail' | 'show'> & {
  t: Task;
  run: Run;
  mission?: Mission;
};
type Item = NonNullable<Run['items']>[number];
import { useState } from 'react';
import { Check, ChevronRight, Send } from 'lucide-react';
import { isActive } from '@studio/contracts';
import { Form } from './ui.tsx';
import './transfer.css';

const decisions = {
  pending: '검토 중',
  agreed: '담당자 동의 · 승인 대기',
  rejected: '담당자 거절',
  declined: '보류',
  merged: '반영 완료',
};
function decision(task: Task) {
  if (!task.handoff) return;
  if (task.handoff.status === 'pending' && !isActive(task)) return '검토 중단';
  return decisions[task.handoff.status];
}
function Review({ t, detail, act, busy, show }: TransferProps) {
  const h = t.handoff;
  if (!h) return null;
  const finish = (action: 'mergeFile' | 'declineFile', message: string) =>
    act(action, { id: t.id }, () => show(message));
  return (
    <section className="submitted-files">
      <strong>
        {h.sourceName} → {t.roleName} · {decision(t)}
      </strong>
      <span>
        {h.scope || '개인 폴더'} / {h.filename}
      </span>
      <button onClick={() => detail(h.sourceId, h.version)}>
        <span>
          원본 보고서 · {h.sourceTitle} · v{h.version}
        </span>
        <ChevronRight />
      </button>
      {h.status === 'agreed' && (
        <small>승인하면 검토한 파일을 받는 직원의 폴더에 새로 저장합니다.</small>
      )}
      {['agreed', 'rejected'].includes(h.status) && (
        <div className="end">
          <button
            className="secondary"
            disabled={busy}
            onClick={() => finish('declineFile', '인계를 보류했습니다.')}
          >
            {h.status === 'rejected' ? '검토 종료' : '보류'}
          </button>
          {h.status === 'agreed' && (
            <button
              className="primary"
              disabled={busy}
              onClick={() => finish('mergeFile', '담당 폴더에 반영했습니다.')}
            >
              <Check />
              반영 승인
            </button>
          )}
        </div>
      )}
    </section>
  );
}
function Request({
  t,
  run,
  files,
  roles,
  act,
  busy,
  detail,
}: TransferProps & { roles: Role[]; files: { item: Item; index: number }[] }) {
  const [index, choose] = useState(files[0].index);
  const item = files.find((f) => f.index === index)?.item ?? files[0].item;
  const [recipient, select] = useState(roles[0].id);
  const role = roles.find((r) => r.id === recipient) || roles[0];
  return (
    <Form
      className="form"
      submit={({ filename }) =>
        act(
          'handoff',
          { id: t.id, version: run.version, index, roleId: role.id, filename: filename.trim() },
          (r) => detail(r.id),
        )
      }
    >
      <label>
        제출한 파일
        <select value={index} onChange={(e) => choose(Number(e.target.value))}>
          {files.map((f) => (
            <option key={f.index} value={f.index}>
              {f.item.path}
            </option>
          ))}
        </select>
      </label>
      <label>
        받는 직원
        <select value={role.id} onChange={(e) => select(e.target.value)}>
          {roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name} · {r.folder.scope || '개인 폴더'}
            </option>
          ))}
        </select>
      </label>
      <label>
        저장할 파일명
        <input
          key={index}
          name="filename"
          defaultValue={item.path?.split('/').at(-1)}
          required
          maxLength={240}
        />
      </label>
      <small>
        받는 직원이 검토하고 디렉터가 승인한 뒤 새 파일로 저장합니다. 같은 이름이 있으면 파일명을 바꿔
        주세요.
      </small>
      {item.preview === 'image' && (
        <small>담당자는 이미지의 제목과 설명을 검토합니다. 승인 전에 위에서 이미지를 확인하세요.</small>
      )}
      <button className="secondary" disabled={busy}>
        <Send />
        인계 검토 요청
      </button>
    </Form>
  );
}
export function Transfer(props: TransferProps) {
  const { t, p, run, tasks, detail, mission } = props;
  if (t.handoff) return <Review {...props} />;
  const files = (run.items || [])
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => ['file', 'image'].includes(item.type) && item.path && !item.error);
  if (
    !files.length ||
    isActive(t) ||
    t.audit ||
    t.control ||
    (mission && isActive(mission)) ||
    ((t.development || mission?.develop) && mission?.stage !== 'merged')
  )
    return null;
  const roles = p.roles.filter((r) => r.canWrite && r.provider !== 'claude' && r.id !== t.roleId);
  const history = tasks.filter(
    (x) => x.handoff?.sourceId === t.id && x.handoff.version === run.version,
  );
  return (
    <>
      {!!history.length && (
        <div className="submitted-files">
          <strong>인계 기록</strong>
          {history.map((x) => (
            <button key={x.id} onClick={() => detail(x.id)}>
              <span>
                {x.roleName} · {x.handoff?.filename}
              </span>
              <small>{decision(x)}</small>
              <ChevronRight />
            </button>
          ))}
        </div>
      )}
      <details className="brief transfer">
        <summary>다른 직원에게 인계</summary>
        {roles.length ? (
          <Request {...props} roles={roles} files={files} />
        ) : (
          <small>파일을 받을 수 있는 다른 편집 담당자를 먼저 등록하세요.</small>
        )}
      </details>
    </>
  );
}
