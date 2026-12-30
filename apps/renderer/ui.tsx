import type { ReactNode, ComponentProps } from 'react';
import type { Entry, Task } from '@studio/contracts';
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
const numberFormat = new Intl.NumberFormat('ko-KR');
const koreanDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });
const dateOptions = {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
} as const;
const shortDate = new Intl.DateTimeFormat('ko-KR', dateOptions);
const fullDate = new Intl.DateTimeFormat('ko-KR', { ...dateOptions, year: 'numeric' });
export const num = (n: number) => numberFormat.format(n);
export const won = (n: number) => num(n) + '원';
export const today = () => koreanDay.format(new Date());
export const date = (ts?: string, all = false) => {
  if (!ts) return '';
  const stamp = Date.parse(ts);
  return Number.isNaN(stamp) ? '' : (all ? fullDate : shortDate).format(stamp);
};

export const reportOf = (t: Task) => t.runs.findLast((r) => r.report);
export const taskNo = (t: Pick<Task, 'number'>) => '#' + String(t.number).padStart(3, '0');
export const headline = (report?: string) =>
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
export const stats = (entries: Entry[]) => {
  const totals = { opening: 0, income: 0, expense: 0, pending: 0 };
  for (const e of entries) totals[e.type] += e.amount;
  return { ...totals, balance: totals.opening + totals.income - totals.expense };
};
export function Status({ task }: { task: Pick<Task, 'status'> }) {
  return (
    <span className={'status ' + task.status}>
      <i />
      {labels[task.status]}
    </span>
  );
}
export function Empty({
  heading,
  children,
  action,
}: {
  heading: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <h3>{heading}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}
export function Form({
  submit,
  children,
  ...props
}: Omit<ComponentProps<'form'>, 'onSubmit'> & { submit: (fields: Record<string, string>) => void }) {
  return (
    <form
      {...props}
      onSubmit={(e) => {
        e.preventDefault();
        const fields: Record<string, string> = {};
        for (const [name, value] of new FormData(e.currentTarget))
          if (typeof value === 'string') fields[name] = value;
        submit(fields);
      }}
    >
      {children}
    </form>
  );
}
export function Modal({
  title,
  close,
  children,
  large,
}: {
  title?: ReactNode;
  children: ReactNode;
  close: () => void;
  large?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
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
