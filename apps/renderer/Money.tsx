import type { Props } from './context.ts';
import { X } from 'lucide-react';
import { useState } from 'react';
import { won, num, today, taskNo, moneyLabels, stats, Empty, Form } from './ui.tsx';

export function Entry({ act, busy, tasks }: Props<'act' | 'busy' | 'tasks'>) {
  return (
    <Form
      className="form"
      submit={({ type, amount, note, date, taskId }) => {
        if (type === 'pending' || type === 'expense' || type === 'income' || type === 'opening') {
          return act('entry', { type, amount, note, date, taskId });
        }
      }}
    >
      <div className="split">
        <label>
          구분
          <select name="type" defaultValue="expense">
            {Object.entries(moneyLabels).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          거래일 또는 예정일
          <input name="date" type="date" defaultValue={today()} required />
        </label>
      </div>
      <label>
        내용
        <input name="note" maxLength={150} placeholder="예시 · 배경 원화 제작" required />
      </label>
      <label>
        금액 (원)
        <input name="amount" type="number" min="1" max="1000000000000" step="1" required />
      </label>
      <label>
        연결할 업무
        <select name="taskId">
          <option value="">프로젝트 공통</option>
          {tasks.map((t) => (
            <option key={t.id} value={t.id}>
              {taskNo(t)} {t.title}
            </option>
          ))}
        </select>
      </label>
      <small>직접 입력한 내역만 기록합니다. 결제나 송금은 실행하지 않습니다.</small>
      <button className="primary" disabled={busy}>
        저장
      </button>
    </Form>
  );
}
export function Money({
  missions,
  entries,
  rooms,
  tasks,
  act,
  detail,
  busy,
}: Props<'missions' | 'entries' | 'rooms' | 'tasks' | 'act' | 'detail' | 'busy'>) {
  const { balance, income, expense, pending } = stats(entries);
  const [confirm, set] = useState<string | null>(null);
  const usage = tasks
    .flatMap((t) => t.runs.map((r) => r.usage))
    .concat(missions.flatMap((m) => m.usage))
    .concat(rooms.flatMap((r) => r.messages.map((m) => m.usage)))
    .filter((u) => u != null);
  const spend = usage.reduce((n, u) => n + (u.input_tokens || 0) + (u.output_tokens || 0), 0);
  return (
    <>
      <div className="metrics money">
        {(
          [
            ['운영 잔액', balance],
            ['입금', income],
            ['실지출', expense],
            ['지급 예정', pending],
          ] as const
        ).map(([name, v]) => (
          <div key={name}>
            <span>{name}</span>
            <strong>{entries.length ? won(v) : '미등록'}</strong>
          </div>
        ))}
      </div>
      <section className="box">
        <div className="section-title">
          <h2>입출금 내역</h2>
          <small>전체 기간 · 원화</small>
        </div>
        {entries.length ? (
          entries
            .slice()
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((e) => {
              const t = tasks.find((x) => x.id === e.taskId);
              return (
                <div className="ledger" key={e.id}>
                  <div className="grow">
                    <strong>{e.note}</strong>
                    <small>
                      {e.date} · {moneyLabels[e.type]} {e.settledAt && '· 지급 확인'}
                    </small>
                    {t && (
                      <button className="link" onClick={() => detail(t.id)}>
                        {taskNo(t)} {t.title}
                      </button>
                    )}
                  </div>
                  <b>
                    {e.type === 'expense' ? '−' : ''}
                    {won(e.amount)}
                  </b>
                  {confirm === e.id ? (
                    <>
                      <button
                        className="link danger"
                        onClick={() => act('void', { id: e.id }, () => set(null))}
                        disabled={busy}
                      >
                        내역 제외 확인
                      </button>
                      <button className="link" onClick={() => set(null)}>
                        취소
                      </button>
                    </>
                  ) : (
                    <>
                      {e.type === 'pending' && (
                        <button
                          className="secondary"
                          onClick={() => act('settle', { id: e.id })}
                          disabled={busy}
                        >
                          지급 완료로 기록
                        </button>
                      )}
                      <button className="icon" onClick={() => set(e.id)} aria-label="집계에서 제외">
                        <X />
                      </button>
                    </>
                  )}
                </div>
              );
            })
        ) : (
          <Empty heading="등록된 거래가 없습니다">
            시작 잔액이나 첫 거래를 기록하세요. 지급 예정액은 실제 지출과 구분됩니다.
          </Empty>
        )}
      </section>
      <section className="box info">
        <h2>CLI 사용량</h2>
        <p>
          {usage.length
            ? num(spend) + ' 토큰 · 사용량이 확인된 실행 ' + usage.length + '건'
            : '아직 확인된 사용량이 없습니다.'}
        </p>
        <small>
          입력과 출력 토큰의 합계입니다. 실행별 수치는 업무 기록에서 확인할 수 있으며 현금 지출에
          합산하지 않습니다.
        </small>
      </section>
    </>
  );
}
