import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';

export const labels = {
  running: '작업 중',
  queued: '순서 대기',
  submitted: '총괄 제출',
  review: '검토 대기',
  accepted: '채택',
  failed: '실행 실패',
  cancelled: '중지',
};
export const won = (n) => n.toLocaleString('ko-KR') + '원';
export const num = (n) => n.toLocaleString('ko-KR');
export const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
export const date = (ts, all = false) =>
  ts
    ? new Date(ts).toLocaleString('ko-KR', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        ...(all ? { year: 'numeric' } : {}),
      })
    : '';

export const reportOf = (t) => t.runs.findLast((r) => r.report);
export const taskNo = (t) => '#' + String(t.number).padStart(3, '0');
export const headline = (report) =>
  report
    ?.split('\n')
    .find((s) => s.trim() && !s.startsWith('#'))
    ?.replace(/[*_#\x60]/g, '')
    .slice(0, 155);
export const moneyLabels = {
  opening: '시작 잔액',
  income: '입금',
  expense: '지출',
  pending: '지급 예정',
};
export const stats = (entries) => {
  const totals = { opening: 0, income: 0, expense: 0, pending: 0 };
  for (const e of entries) totals[e.type] += e.amount;
  return { ...totals, balance: totals.opening + totals.income - totals.expense };
};
export function Status({ task }) {
  return (
    <span className={'status ' + task.status}>
      <i />
      {labels[task.status]}
    </span>
  );
}
export function Empty({ heading, children, action }) {
  return (
    <div className="empty">
      <h3>{heading}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}
export function Form({ submit, children, ...props }) {
  return (
    <form
      {...props}
      onSubmit={(e) => {
        e.preventDefault();
        submit(Object.fromEntries(new FormData(e.currentTarget)));
      }}
    >
      {children}
    </form>
  );
}
export function Modal({ title, close, children, large }) {
  const ref = useRef();
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      el.close();
      document.body.style.overflow = '';
    };
  }, []);
  return (
    <dialog
      className={large ? 'large' : ''}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
      aria-labelledby="modal-heading"
    >
      <div className="dialog-frame">
        <div className="modal-head">
          <h2 id="modal-heading">{title}</h2>
          <button aria-label="닫기" className="icon" onClick={close}>
            <X />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </dialog>
  );
}
