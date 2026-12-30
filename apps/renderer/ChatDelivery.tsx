import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';
import { useStore } from 'zustand';
import { isActive, type Message } from '@studio/contracts';
import type { Props } from './context.ts';
import { api } from './api.ts';
import { session } from './store.ts';
import { collectImages, imageQueue } from './gallery.ts';
import { Preview, Viewer } from './ImageGallery.tsx';
import { Status } from './ui.tsx';
import './chat-delivery.css';

// Share the gallery's IPC and decode limit across all messages in a long thread.
const load = imageQueue(api);

export default function ChatDelivery({
  projectId,
  message,
  detail,
  children,
}: Props<'detail'> & { projectId: string; message: Message; children: ReactNode }) {
  const delivery = message.delivery;
  const task = useStore(session.state, (state) =>
    state.snapshot?.tasks.find((t) => t.projectId === projectId && t.id === delivery?.taskId),
  );
  const run = task?.runs.find((r) => r.version === delivery?.version);
  const report = delivery?.phase === 'report';
  const images = useMemo(
    () => (report && task && run ? collectImages(projectId, [{ ...task, runs: [run] }]) : []),
    [report, task, run, projectId],
  );
  const [position, open] = useState<number | null>(null);
  if (!task || !run || !delivery) return children;

  const progress = !report && isActive(run) && run.events.at(-1)?.text;
  const failed = run.status === 'failed' || run.status === 'cancelled';
  return (
    <div className="chat-delivery" data-phase={delivery.phase}>
      <div className="chat-delivery-text">{children}</div>
      {images.length > 0 && (
        <div
          className="chat-delivery-grid"
          role="group"
          aria-label={'첨부 이미지 ' + images.length + '장'}
        >
          {images.map((image, index) => (
            <button
              key={image.key}
              className="chat-delivery-image"
              type="button"
              aria-label={image.title + ' 크게 보기'}
              aria-haspopup="dialog"
              onClick={() => open(index)}
            >
              <Preview image={image} load={load} small />
              <span title={image.title}>{image.title}</span>
            </button>
          ))}
        </div>
      )}
      {progress && (
        <small className="chat-delivery-progress" title={progress}>
          {progress}
        </small>
      )}
      {(report || isActive(run)) && (
        <div className="chat-delivery-tools">
          <Status task={run} />
          <button
            type="button"
            className="chat-delivery-open"
            aria-haspopup="dialog"
            onClick={() => detail(task.id, run.version)}
          >
            {report && !failed ? '보고서 열기' : '업무 보기'}
          </button>
        </div>
      )}
      {position !== null && images[position] && (
        <Viewer view={{ images, position }} load={load} detail={detail} close={() => open(null)} />
      )}
    </div>
  );
}
