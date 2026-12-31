import type { Props } from './context.ts';
import type { Task, Room } from '@studio/contracts';
import { useState, useMemo } from 'react';
import { ArrowRight, FileText, MessagesSquare, Search } from 'lucide-react';
import Markdown from 'react-markdown';
import { Avatar } from '@studio/office';
import './research.css';

function sources(tasks: Task[], rooms: Room[]) {
  return [
    ...tasks.flatMap((t) =>
      t.runs
        .filter((r) => r.report)
        .map((r) => ({
          id: t.id + '/' + r.version,
          roleId: t.roleId,
          name: t.roleName,
          title: t.title + ' · v' + r.version,
          time: r.ended ?? r.created,
          body: r.report ?? '',
          task: t.id,
        })),
    ),
    ...rooms.flatMap((room) =>
      room.messages
        .filter((m) => m.roleId !== 'director')
        .map((m) => ({
          id: m.id,
          roleId: m.roleId,
          name: m.name,
          title: room.title,
          time: m.time,
          body: m.text,
          room: room.id,
        })),
    ),
  ].sort((a, b) => b.time.localeCompare(a.time));
}
export default function Research({
  p,
  tasks,
  rooms,
  initial,
  detail,
  onRoom,
  api,
  chat,
}: Props<'p' | 'tasks' | 'rooms' | 'detail' | 'onRoom' | 'api' | 'chat'> & { initial: string }) {
  const [filter, set] = useState(initial),
    [query, search] = useState(''),
    [id, select] = useState(''),
    [file, showFile] = useState<{ ref: string; id: string; text: string } | null>(null);
  const items = useMemo(() => sources(tasks, rooms), [tasks, rooms]);
  const contact = p.roles.find((r) => r.id === filter);
  const matching = items.filter(
    (i) =>
      (!filter || i.roleId === filter) &&
      [i.title, i.name, i.body].join(' ').toLowerCase().includes(query.toLowerCase().trim()),
  );
  const current = matching.find((i) => i.id === id) || matching[0];
  const refs = Array.from(
    new Set(
      current?.body.match(
        /[\w가-힣.-]+(?:\/[\w가-힣.-]+)+\.(?:md|js|ts|tsx|jsx|css|py|cs|txt|json|toml|html|lua|cjs|mjs)(?::\d+)?/gi,
      ) || [],
    ),
  ).slice(0, 12);
  async function preview(ref: string) {
    const [path, line] = ref.split(':');
    try {
      const result = await api<{ text: string }>({ action: 'preview', projectId: p.id, path });
      showFile({
        ref,
        id: current.id,
        text:
          result.text
            .split('\n')
            .map((s, i) => ({ n: i + 1, s }))
            .filter(({ n }) => !line || Math.abs(n - Number(line)) <= 8)
            .map(({ n, s }) => n + '   ' + s)
            .join('\n') || '미리보기 범위 밖입니다.',
      });
    } catch (e) {
      showFile({ ref, id: current.id, text: e instanceof Error ? e.message : String(e) });
    }
  }
  return (
    <div className="box research">
      <div className="tools">
        <select value={filter} onChange={(e) => set(e.target.value)} aria-label="조사 담당자">
          <option value="">모든 직원</option>
          {p.roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        <label className="search">
          <Search />
          <input
            value={query}
            type="search"
            placeholder="보고서와 발언 검색"
            onChange={(e) => search(e.target.value)}
          />
        </label>
      </div>
      {current ? (
        <div className="reading">
          <div className="sources">
            {matching.map((s) => (
              <button key={s.id} aria-pressed={s.id === current.id} onClick={() => select(s.id)}>
                {'task' in s ? <FileText /> : <MessagesSquare />}
                <span>
                  {s.title}
                  <small>
                    {s.name} · {'task' in s ? '보고서' : '발언'}
                  </small>
                </span>
              </button>
            ))}
          </div>
          <article>
            <div className="byline">
              <Avatar id={current.roleId} look={p.roles.find((r) => r.id === current.roleId)?.look} />
              {current.name}
              <small>{new Date(current.time).toLocaleString('ko-KR')}</small>
            </div>
            <h2>{current.title}</h2>
            <Markdown
              skipHtml
              components={{ img: () => null, a: ({ children }) => <span>{children}</span> }}
            >
              {current.body}
            </Markdown>
            {refs.length > 0 && (
              <div className="note">
                <b>인용 경로 · 현재 파일 확인</b>
                {refs.map((ref) => (
                  <button key={ref} className="link" onClick={() => preview(ref)}>
                    {ref}
                  </button>
                ))}
                {file?.id === current.id && (
                  <details open>
                    <summary>{file.ref}</summary>
                    <pre>{file.text}</pre>
                  </details>
                )}
              </div>
            )}
            <button
              className="link"
              onClick={() => ('task' in current ? detail(current.task) : onRoom(current.room))}
            >
              {'task' in current ? '업무와 피드백' : '대화 전문'} 보기
              <ArrowRight />
            </button>
          </article>
        </div>
      ) : (
        <div className="empty">
          <h3>조건에 맞는 자료가 없습니다</h3>
          <p>직원이 제출한 보고서와 대화에서 나온 의견을 모읍니다.</p>
          {contact && (
            <button className="secondary" onClick={() => chat(contact.id)}>
              <MessagesSquare />
              {contact.name} 대화
            </button>
          )}
        </div>
      )}
    </div>
  );
}
