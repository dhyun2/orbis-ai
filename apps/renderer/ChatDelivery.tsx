import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { ChevronRight } from 'lucide-react';
import { isActive, type Message } from '@studio/contracts';
import type { Props } from './context.ts';
import { api } from './api.ts';
import { session } from './store.ts';
import { collectImages, imageQueue } from './gallery.ts';
import { Preview, Viewer } from './ImageGallery.tsx';
import { Status, teamWorkers } from './ui.tsx';
import './chat-delivery.css';

// Share the gallery's IPC and decode limit across all messages in a long thread.
const load = imageQueue(api);

function meetingLabel(name: string, status: string) {
  const withPeer = /[가-힣]$/.test(name)
    ? name + ((name.charCodeAt(name.length - 1) - 0xac00) % 28 ? '과 ' : '와 ')
    : name + ' · ';
  if (status === 'cancelled') return withPeer + '회의 중지';
  if (status === 'failed') return withPeer + '회의 오류';
  return withPeer + (status === 'idle' ? '회의 종료' : '회의 중');
}

export default function ChatDelivery({
  projectId,
  message,
  detail,
  onRoom,
  children,
}: Props<'detail'> &
  Partial<Props<'onRoom'>> & {
    projectId: string;
    message: Message;
    children: ReactNode;
  }) {
  const delivery = message.delivery;
  const task = useStore(session.state, (state) =>
    state.snapshot?.tasks.find((t) => t.projectId === projectId && t.id === delivery?.taskId),
  );
  const run = task?.runs.find((r) => r.version === delivery?.version);
  const report = delivery?.phase === 'report';
  const discussion = !report && run?.discussion;
  const meetingStatus = useStore(session.state, (state) =>
    discussion
      ? state.snapshot?.rooms.find(
          (room) =>
            room.projectId === projectId &&
            room.id === discussion.roomId &&
            room.roleIds.includes(discussion.peerId) &&
            room.roleIds.includes(message.roleId),
        )?.status
      : undefined,
  );
  const team = run && (report || isActive(run)) ? run.team : undefined;
  const workers = useStore(
    session.state,
    useShallow((state) =>
      team && task && run && state.snapshot ? teamWorkers(state.snapshot.tasks, task, run) : [],
    ),
  );
  const images = useMemo(
    () =>
      report && task && run
        ? collectImages(projectId, [
            { ...task, runs: [run] },
            ...workers.map((worker) => ({ ...worker, runs: [worker.runs[0]] })),
          ])
        : [],
    [report, task, run, projectId, workers],
  );
  const [position, open] = useState<number | null>(null);
  if (!task || !run || !delivery) return children;

  const progress = !meetingStatus && !team && !report && isActive(run) && run.events.at(-1)?.text;
  const running = workers.filter((w) => w.runs[0].status === 'running').length;
  const submitted = workers.filter((w) => w.runs[0].status === 'submitted').length;
  const failed = run.status === 'failed' || run.status === 'cancelled';
  return (
    <div className="chat-delivery" data-phase={delivery.phase}>
      <div className="chat-delivery-text">{children}</div>
      {discussion && meetingStatus && (
        <div className="chat-delivery-meeting">
          <strong role="status">{meetingLabel(discussion.peerName, meetingStatus)}</strong>
          {onRoom && (
            <button
              type="button"
              className="chat-delivery-open"
              onClick={() => onRoom(discussion.roomId)}
            >
              {isActive({ status: meetingStatus }) ? '회의 보러 가기' : '회의록 보기'}
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      {team && (!report || workers.length > 0) && (
        <div className="chat-team">
          <strong role="status">
            {report
              ? '팀원별 보고서'
              : failed
                ? '팀 업무가 중단됐어요'
                : run.status === 'waiting'
                  ? '팀장이 답변을 기다리고 있어요'
                  : team.stage === 'planning'
                    ? '팀장이 업무를 나누고 있어요'
                    : team.stage === 'summary'
                      ? '팀장이 결과를 종합하고 있어요'
                      : '진행 ' + running + '명 · 제출 ' + submitted + '/' + team.taskIds.length + '명'}
          </strong>
          {workers.map((worker) => (
            <button
              key={worker.id}
              type="button"
              title={worker.roleName + ' · ' + worker.title}
              aria-haspopup="dialog"
              onClick={() => detail(worker.id, 1)}
            >
              <span>
                <b>{worker.roleName}</b>
                <small>{worker.title}</small>
              </span>
              <Status task={worker.runs[0]} />
              <ChevronRight size={14} />
            </button>
          ))}
        </div>
      )}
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
            {report && !failed ? (team ? '종합보고서 열기' : '보고서 열기') : '업무 보기'}
          </button>
        </div>
      )}
      {position !== null && images[position] && (
        <Viewer view={{ images, position }} load={load} detail={detail} close={() => open(null)} />
      )}
    </div>
  );
}
