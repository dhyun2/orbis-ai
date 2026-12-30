import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Telescope,
  Ellipsis,
  Check,
  ChevronRight,
  CircleAlert,
  ClipboardList,
  Folder,
  FolderPlus,
  House,
  Inbox,
  Plus,
  Settings2,
  Users,
  UserPlus,
  Wallet,
  FolderTree,
  BookOpenText,
  MessagesSquare,
  NotebookPen,
} from 'lucide-react';
import Chat from '@studio/collaboration';
import Manuscripts from './Manuscripts.jsx';
import Workspace from './Workspace.jsx';
import Research from './Research.jsx';
import { isActive as working, mergeState } from '@studio/contracts';
import { taskNo, Empty, Modal } from './ui.jsx';
import { Interiors, WriterStart } from './Interiors.jsx';
import { Home } from './Home.jsx';
import { Tasks, Assign, Detail } from './Tasks.jsx';
import { People, Person, Register, NewRole, Settings } from './Team.jsx';
import { Entry, Money } from './Money.jsx';
import { Avatar } from '@studio/office';
import { FloorForm, SeatForm, Wardrobe, Lift } from './Building.jsx';
import { Production } from './Production.jsx';
import './app.css';
import './cloud.css';
import './studio.css';

const primaryPages = ['home', 'production', 'chat', 'tasks', 'reports'];
const nav = [
  ['home', '우리 사무실', House],
  ['production', '총괄 현황', Telescope],
  ['chat', '회의실 · 대화', MessagesSquare],
  ['workspace', '프로젝트 폴더', FolderTree],
  ['manuscripts', '원고 편집실', NotebookPen],
  ['tasks', '업무 관리', ClipboardList],
  ['research', '조사 자료', BookOpenText],
  ['reports', '보고함', Inbox],
  ['people', '직원 명부', Users],
  ['money', '운영비', Wallet],
  ['settings', '설정', Settings2],
];
async function api(payload, since) {
  const result = await window.studio.request(payload || { action: 'state', since });
  if (result?.error) throw Error(result.error);
  return result;
}
function App() {
  const [paper, setPaper] = useState('');
  const [missionId, setMissionId] = useState('');
  const [floorId, setFloorId] = useState('');
  const [direct, setDirect] = useState('');
  const [focus, onFocus] = useState(null),
    [filterRole, setFilterRole] = useState('');
  const [data, setData] = useState(),
    [page, setPage] = useState('home'),
    [projectId, setProjectId] = useState(localStorage.getItem('studio-project') || '');
  const [modal, setModal] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [offline, setOffline] = useState(''),
    [toast, setToast] = useState('');
  const seen = useRef(null),
    last = useRef(-1),
    lock = useRef(false),
    toastTimer = useRef();
  const apply = useCallback((d) => {
    if (d && d.generation >= last.current) {
      last.current = d.generation;
      setData((prev) => mergeState(prev, d));
    }
  }, []);
  useEffect(() => {
    let stop = false;
    async function update() {
      try {
        const next = await api(null, last.current);
        if (!stop) {
          apply(next);
          setOffline('');
        }
      } catch (e) {
        if (!stop)
          setOffline(
            e.message.includes('세션')
              ? e.message
              : '로컬 실행기 연결이 끊겼습니다. AI Studio.command를 다시 여세요.',
          );
      }
    }
    const off = window.studio.onChange((g) => {
      if (g > last.current) update();
    });
    update();
    return () => {
      stop = true;
      off();
    };
  }, [apply]);
  const show = (message) => {
    clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(''), 3500);
  };
  useEffect(() => {
    if (!data) return;
    const activeId = data.projects.find((v) => v.id === projectId)?.id || data.projects[0]?.id;
    const available = data.tasks.filter((t) => t.projectId === activeId && t.status === 'review');
    document.title =
      (available.length ? '(' + available.length + ') ' : '') +
      'AI Studio · ' +
      (data.projects.find((v) => v.id === projectId)?.name || data.projects[0]?.name || '디렉터실');
    const key = (t) => t.id + '/' + t.runs.length;
    if (seen.current?.id === activeId) {
      const fresh = available.find((t) => !seen.current.keys.has(key(t)));
      if (fresh)
        show(
          fresh.summary
            ? '총괄의 종합보고가 도착했습니다.'
            : fresh.roleName + '의 보고서 v' + fresh.runs.length + '가 도착했습니다.',
        );
    }
    seen.current = { id: activeId, keys: new Set(available.map(key)) };
  }, [data, projectId]);
  const open = (type, details = {}) => {
    setError('');
    setModal(type ? { type, ...details } : null);
  };
  const go = (key) => {
    if (key === 'research') setFilterRole('');
    setDirect('');
    setPage(key);
    open(null);
    window.scrollTo({ top: 0 });
  };
  const select = (id) => {
    localStorage.setItem('studio-project', id);
    setPaper('');
    setProjectId(id);
    setFloorId('');
    setMissionId('');
    onFocus(null);
    go('home');
  };
  const selected = data?.projects.find((x) => x.id === projectId) || data?.projects[0];
  const p = selected ? { ...selected, claude: data.claude, models: data.models || [] } : null;
  const rooms = data?.rooms.filter((r) => r.projectId === p?.id) || [];
  const missions = data?.missions.filter((m) => m.projectId === p?.id) || [];
  const activeMission = missions.find(working);
  const onRoom = (id) => {
    onFocus({ roomId: id });
    go('chat');
  };
  const onMission = (id) => {
    setMissionId(id);
    go('production');
  };
  const visit = (id) => {
    setFloorId(id);
    if (page === 'home') open(null);
    else go('home');
  };
  const meetings = rooms.filter(working).flatMap((r) =>
    [...(r.activeRoleId ? [r.activeRoleId] : []), ...r.pendingRoleIds].map((id) => ({
      roleId: id,
      status: r.activeRoleId === id ? 'running' : 'queued',
      title: r.title,
      request: r.activeRoleId === id ? r.progress : '다음 발언 대기',
      id: 'room:' + r.id,
    })),
  );
  const chat = (id) => {
    if (page === 'home') {
      open(null);
      setDirect(id);
      return;
    }
    const room = rooms.find((r) => r.roleIds.length === 1 && r.roleIds[0] === id);
    onFocus(room ? { roomId: room.id } : { draft: true, roleIds: [id], nonce: Date.now() });
    go('chat');
  };
  const research = (id) => {
    go('research');
    setFilterRole(id);
  };
  const newChat = () => {
    onFocus({ draft: true, nonce: Date.now() });
    go('chat');
  };

  const onMeeting = () => {
    const meeting = rooms.find((r) => r.managed) || rooms.find((r) => r.roleIds.length > 1);
    if (meeting) onRoom(meeting.id);
    else newChat();
  };
  const tasks = data?.tasks.filter((t) => t.projectId === p?.id) || [];
  const entries = data?.entries.filter((t) => t.projectId === p?.id) || [];
  const running = tasks.filter(working),
    review = tasks.filter((t) => t.status === 'review');
  const conn = data?.connection;
  async function act(action, values = {}, after) {
    if (lock.current) return;
    setError('');
    lock.current = true;
    setBusy(true);
    try {
      const result = await api({ ...values, action, projectId: p?.id, since: last.current });
      apply(result.state);
      if (after) after(result);
      else open(null);
      return result;
    } catch (e) {
      setError(e.message === 'Failed to fetch' ? '실행기에 연결할 수 없습니다.' : e.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const detail = (id, version) => open('detail', { id, version });
  const assign = (roleId = '', preset = {}) => open('task', { roleId, preset });
  const person = (id) => open('person', { id });
  const taskBtn = (
    <button className="primary" onClick={() => assign()}>
      <Plus />
      업무 맡기기
    </button>
  );
  const register = (
    <button className="secondary" onClick={() => open('project')}>
      <FolderPlus />
      프로젝트 등록
    </button>
  );
  const partner =
    p &&
    data.projects.find((other) =>
      p.writerSourceId ? other.id === p.writerSourceId : other.writerSourceId === p.id,
    );
  const ctx = {
    editManuscript: (path) => {
      setPaper(path);
      go('manuscripts');
    },
    partner,
    switchOffice: () => (partner ? select(partner.id) : open('writerStart')),
    direct,
    closeDirect: () => setDirect(''),
    missions,
    missionId,
    onMission,
    onRoom,
    visit,
    floorId,
    onMeeting,
    rooms,
    chat,
    research,
    meetings,
    api,
    claude: data?.claude,
    p,
    entries,
    tasks,
    review,
    running,
    conn,
    go,
    act,
    open,
    show,
    busy,
    assign,
    person,
    detail,
    taskBtn,
  };
  const chosen = tasks.find((t) => t.id === modal?.id);
  const employee = p?.roles.find((x) => x.id === modal?.id);
  const issue = error && (
    <div className="issue" role="alert">
      <CircleAlert />
      {error}
    </div>
  );
  if (!data)
    return (
      <main className="loading">
        {offline || '스튜디오에 연결하고 있습니다.'}
        {offline && <button onClick={() => location.reload()}>새로고침</button>}
      </main>
    );
  const home = page === 'home' && p;
  const ready = missions.find((m) => m.release === 'ready');
  const navLabels = [
    '사무실',
    '총괄',
    '대화',
    '폴더',
    '원고',
    '업무',
    '자료',
    '보고',
    '직원',
    '운영비',
    '설정',
  ];
  return (
    <div className={'shell' + (home ? ' map-home' : '')}>
      <div className="rail">
        <nav aria-label="주요 메뉴">
          {nav.map(
            ([k, name, Icon], index) =>
              primaryPages.includes(k) && (
                <button
                  key={k}
                  title={name}
                  aria-label={name}
                  className={page === k ? 'current' : ''}
                  aria-current={page === k ? 'page' : undefined}
                  onClick={() =>
                    k === 'production'
                      ? onMission(activeMission?.id || ready?.id || missions[0]?.id)
                      : go(k)
                  }
                >
                  <Icon />
                  <span>{navLabels[index]}</span>
                  <span className="sr-only">{name}</span>
                  {k === 'production' && (activeMission || ready) && <b>{ready ? '!' : '•'}</b>}
                  {k === 'chat' && meetings.length > 0 && <b>{rooms.filter(working).length}</b>}
                  {k === 'reports' && review.length > 0 && <b>{review.length}</b>}
                  {k === 'tasks' && running.length > 0 && <b>{running.length}</b>}
                </button>
              ),
          )}
          {p && (
            <button
              aria-label="더보기"
              title="더보기"
              className={!primaryPages.includes(page) ? 'current' : ''}
              onClick={() => open('more')}
            >
              <Ellipsis />
              <span>더보기</span>
            </button>
          )}
        </nav>
      </div>
      <main>
        {!home && (
          <div className="top">
            <button className="top-project" onClick={() => open('switch')}>
              <img width="23" height="23" src="./icon.svg" alt="" />
              {p?.name || 'AI Studio'}
            </button>
            <ChevronRight />
            <span>{nav.find((n) => n[0] === page)[1]}</span>
            <button className="top-reports" onClick={() => go('reports')} aria-label="검토 대기 보고서">
              <Inbox />
              {review.length}
            </button>
            <div className="user">
              디렉터
              <Avatar id="director" size={34} />
            </div>
          </div>
        )}
        <div className="wrap">
          {offline && (
            <div className="issue">
              {offline}
              <button onClick={() => location.reload()}>새로고침</button>
            </div>
          )}
          {!modal && issue}
          {!p ? (
            <Empty heading="첫 프로젝트를 등록하세요" action={register}>
              Codex가 작업할 로컬 폴더를 연결하면 직원 명부를 불러옵니다.
            </Empty>
          ) : (
            <>
              {!home && page !== 'manuscripts' && (
                <div className="title">
                  <div>
                    <h1>{nav.find((n) => n[0] === page)[1]}</h1>
                    <p>
                      {
                        {
                          production: '총괄이 모은 팀과 회의 기록, 업무 진행 상황을 확인하세요.',
                          chat: '직접 대화하거나 최대 6명을 모아 서로의 의견을 검토하세요.',
                          workspace: p.path,
                          research: '직원별 조사 결과, 보고서 원문과 회의 발언을 확인하세요.',
                          people: p.writerSourceId
                            ? '총괄 편집장과 편집팀 ' + (p.roles.length - 1) + '명'
                            : '총괄 프로듀서와 전문 직원 ' + (p.roles.length - 1) + '명',
                          tasks: '지시한 일과 실행 기록을 확인하세요.',
                          reports: '제출된 보고서와 이전 버전을 검토하세요.',
                          money: '직접 등록한 프로젝트 입출금과 지급 약속입니다.',
                          settings: '프로젝트와 로컬 실행 환경을 관리합니다.',
                        }[page]
                      }
                    </p>
                  </div>
                  {['home', 'production'].includes(page) ? (
                    <div className="byline header-actions">
                      <button
                        className="primary"
                        onClick={() =>
                          activeMission ? onMission(activeMission.id) : assign('producer')
                        }
                      >
                        <Avatar
                          id="producer"
                          look={p.roles.find((r) => r.id === 'producer')?.look}
                          size={28}
                        />
                        {activeMission ? '진행 상황 보기' : '총괄에게 맡기기'}
                      </button>
                    </div>
                  ) : page === 'chat' ? (
                    <button className="primary" onClick={newChat}>
                      <Plus />새 회의 · 대화
                    </button>
                  ) : page === 'people' ? (
                    <button className="primary" onClick={() => open('role')}>
                      <UserPlus />
                      직원 등록
                    </button>
                  ) : page === 'money' ? (
                    <button className="primary" onClick={() => open('entry')}>
                      <Plus />
                      거래 기록
                    </button>
                  ) : page === 'settings' ? (
                    register
                  ) : (
                    taskBtn
                  )}
                </div>
              )}
              {page === 'production' && <Production key={p.id} {...ctx} />}
              {page === 'chat' && (
                <Chat key={p.id} {...ctx} focus={focus} onFocus={onFocus} onAssign={assign} />
              )}
              {page === 'research' && (
                <Research
                  key={p.id + filterRole}
                  {...ctx}
                  initial={filterRole}
                  onRoom={(id) => {
                    onFocus({ roomId: id });
                    go('chat');
                  }}
                />
              )}
              {page === 'manuscripts' && p.writerSourceId && (
                <Manuscripts key={p.id} {...ctx} paper={paper} setPaper={setPaper} />
              )}
              {page === 'workspace' && <Workspace key={p.id} {...ctx} />}
              {page === 'home' && <Home {...ctx} building={data} selectProject={select} />}
              {page === 'people' && <People {...ctx} />}
              {['reports', 'tasks'].includes(page) && (
                <Tasks key={page + p.id} reports={page === 'reports'} {...ctx} />
              )}
              {page === 'money' && <Money {...ctx} />}
              {page === 'settings' && <Settings {...ctx} />}
            </>
          )}
        </div>
      </main>
      {toast && (
        <div className="toast" role="status">
          <Check />
          {toast}
        </div>
      )}
      {modal && (
        <Modal
          key={modal.type + (modal.id || '')}
          title={
            {
              more: '더보기',
              person: employee?.name,
              floor: modal.floorId ? '층 이름 변경' : '사무실 확장',
              lift: '구름 승강기',
              interior: '사무실 꾸미기',
              writerStart: '독립 작가실 만들기',
              seat: '자리 배치',
              look: employee?.name + ' 꾸미기',
              detail: chosen ? taskNo(chosen) + '  업무 기록' : '업무 기록',
              task: '업무 맡기기',
              role: modal.parentId ? '서브에이전트 등록' : '직군 등록',
              project: '프로젝트 등록',
              switch: '프로젝트 선택',
              entry: '거래 기록',
            }[modal.type]
          }
          large={['detail', 'seat'].includes(modal.type)}
          close={() => open(null)}
        >
          {modal.type === 'more' && (
            <div className="more-tools">
              {nav
                .filter(([k]) => !primaryPages.includes(k) && (k !== 'manuscripts' || p.writerSourceId))
                .map(([k, name, Icon]) => (
                  <button key={k} aria-pressed={page === k} onClick={() => go(k)}>
                    <Icon />
                    {name}
                  </button>
                ))}
              <button onClick={ctx.switchOffice}>
                <BookOpenText />
                {p.writerSourceId
                  ? '원래 프로젝트로 이동'
                  : partner
                    ? '작가실로 이동'
                    : '작가실 만들기'}
              </button>
            </div>
          )}
          {modal.type === 'interior' && <Interiors {...ctx} {...modal} />}
          {modal.type === 'writerStart' && <WriterStart {...ctx} select={select} />}
          {modal.type === 'look' && employee && <Wardrobe {...ctx} role={employee} />}
          {modal.type === 'floor' && <FloorForm {...ctx} floorId={modal.floorId} />}
          {modal.type === 'lift' && <Lift {...ctx} floorId={modal.floorId} />}
          {modal.type === 'seat' && <SeatForm {...ctx} {...modal} />}
          {modal.type === 'switch' && (
            <div className="form">
              {data.projects.map((x) => (
                <button key={x.id} className="project-row" onClick={() => select(x.id)}>
                  <Folder />
                  <span>
                    <b>{x.name}</b>
                    <small>{x.path}</small>
                  </span>
                  {p?.id === x.id && <Check />}
                </button>
              ))}
              {!partner && !p?.writerSourceId && p && (
                <button className="secondary" onClick={() => open('writerStart')}>
                  <BookOpenText />
                  작가실 만들기
                </button>
              )}
              {register}
            </div>
          )}
          {modal.type === 'project' && <Register {...ctx} select={select} />}
          {modal.type === 'task' && <Assign {...ctx} roleId={modal.roleId} preset={modal.preset} />}
          {modal.type === 'person' && employee && <Person {...ctx} role={employee} />}
          {modal.type === 'role' && <NewRole {...ctx} seat={modal.seat} parentId={modal.parentId} />}
          {modal.type === 'detail' && chosen && (
            <Detail {...ctx} task={chosen} version={modal.version} />
          )}
          {modal.type === 'entry' && <Entry {...ctx} />}
          {issue}
        </Modal>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
