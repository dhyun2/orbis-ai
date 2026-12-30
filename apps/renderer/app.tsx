import { useStore } from 'zustand';
import type { Snapshot, Task, Room, Mission, Message, Entry as LedgerEntry } from '@studio/contracts';
import type { ChatFocus } from '@studio/collaboration';
import type { LucideIcon } from 'lucide-react';
import type {
  Page,
  ModalDetails,
  ModalType,
  Preset,
  ActionResult,
  Act,
  AppContext,
} from './context.ts';
import { api, subscribe } from './api.ts';
import { session, projectRows } from './store.ts';
import { measure } from './telemetry.ts';
import { PerformancePanel } from './PerformancePanel.tsx';
import {
  type ReactNode,
  memo,
  useCallback,
  useMemo,
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
} from 'react';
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
import { isActive as working } from '@studio/contracts';
import { taskNo, Empty, Modal } from './ui.tsx';
import { Home } from './Home.tsx';
import { Avatar } from '@studio/office';
import './app.css';
import './cloud.css';
import './studio.css';

const Chat = lazy(() => import('@studio/collaboration'));
const ChatDelivery = lazy(() => import('./ChatDelivery.tsx'));
const Manuscripts = lazy(() => import('./Manuscripts.tsx'));
const Workspace = lazy(() => import('./Workspace.tsx'));
const Research = lazy(() => import('./Research.tsx'));
const People = lazy(() => import('./Team.tsx').then((m) => ({ default: m.People })));
const Person = lazy(() => import('./Team.tsx').then((m) => ({ default: m.Person })));
const Register = lazy(() => import('./Team.tsx').then((m) => ({ default: m.Register })));
const NewRole = lazy(() => import('./Team.tsx').then((m) => ({ default: m.NewRole })));
const Settings = lazy(() => import('./Team.tsx').then((m) => ({ default: m.Settings })));
const FloorForm = lazy(() => import('./Building.tsx').then((m) => ({ default: m.FloorForm })));
const SeatForm = lazy(() => import('./Building.tsx').then((m) => ({ default: m.SeatForm })));
const Wardrobe = lazy(() => import('./Building.tsx').then((m) => ({ default: m.Wardrobe })));
const Lift = lazy(() => import('./Building.tsx').then((m) => ({ default: m.Lift })));
const Entry = lazy(() => import('./Money.tsx').then((m) => ({ default: m.Entry })));
const Money = lazy(() => import('./Money.tsx').then((m) => ({ default: m.Money })));
const Tasks = lazy(() => import('./Tasks.tsx').then((m) => ({ default: m.Tasks })));
const Assign = lazy(() => import('./Tasks.tsx').then((m) => ({ default: m.Assign })));
const Detail = lazy(() => import('./Tasks.tsx').then((m) => ({ default: m.Detail })));
const Production = lazy(() => import('./Production.tsx').then((m) => ({ default: m.Production })));
const Interiors = lazy(() => import('./Interiors.tsx').then((m) => ({ default: m.Interiors })));
const WriterStart = lazy(() => import('./Interiors.tsx').then((m) => ({ default: m.WriterStart })));

const OfficeView = memo(Home);
const pending = (
  <div role="status" className="page-pending">
    불러오는 중…
  </div>
);
const primaryPages = ['home', 'production', 'chat', 'tasks', 'reports'];
const nav: [Page, string, LucideIcon][] = [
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
function App() {
  const data = useStore(session.state, (s) => s.snapshot);
  const offline = useStore(session.state, (s) => s.offline);
  useEffect(subscribe, []);
  if (!data)
    return (
      <main className="loading" role="status">
        {offline || '스튜디오에 연결하고 있습니다.'}
        {offline && <button onClick={() => location.reload()}>새로고침</button>}
      </main>
    );
  return <Shell data={data} offline={offline} />;
}
function Shell({ data, offline }: { data: Snapshot; offline: string }) {
  const [paper, setPaper] = useState('');
  const [missionId, setMissionId] = useState('');
  const [floorId, setFloorId] = useState('');
  const [direct, setDirect] = useState('');
  const [watchId, setWatchId] = useState('');
  const [focus, onFocus] = useState<ChatFocus | null>(null),
    [filterRole, setFilterRole] = useState('');
  const [page, setPage] = useState<Page>('home'),
    [projectId, setProjectId] = useState(localStorage.getItem('studio-project') || '');
  const [modal, setModal] = useState<(ModalDetails & { type: ModalType }) | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [toast, setToast] = useState('');
  const seen = useRef<{ id: string | undefined; keys: Set<string> } | null>(null);
  const lock = useRef(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const show = useCallback((message: string) => {
    clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(''), 3500);
  }, []);
  useEffect(() => {
    const activeId = data.projects.find((v) => v.id === projectId)?.id || data.projects[0]?.id;
    const available = data.tasks.filter((t) => t.projectId === activeId && t.status === 'review');
    document.title =
      (available.length ? '(' + available.length + ') ' : '') +
      'AI Studio · ' +
      (data.projects.find((v) => v.id === projectId)?.name || data.projects[0]?.name || '디렉터실');
    const key = (t: Task) => t.id + '/' + t.runs.length;
    const last = seen.current;
    if (last && last.id === activeId) {
      const fresh = available.find((t) => !last.keys.has(key(t)));
      if (fresh)
        show(
          fresh.summary
            ? '총괄의 종합보고가 도착했습니다.'
            : fresh.roleName + '의 보고서 v' + fresh.runs.length + '가 도착했습니다.',
        );
    }
    seen.current = { id: activeId, keys: new Set(available.map(key)) };
  }, [data.projects, data.tasks, projectId, show]);
  const open = useCallback((type: ModalType | null, details: ModalDetails = {}) => {
    setError('');
    setModal(type ? { type, ...details } : null);
  }, []);
  const go = useCallback(
    (key: Page) => {
      if (key === 'research') setFilterRole('');
      setDirect('');
      setWatchId('');
      setPage(key);
      open(null);
      window.scrollTo({ top: 0 });
    },
    [open],
  );
  const select = useCallback(
    (id: string) => {
      localStorage.setItem('studio-project', id);
      setPaper('');
      setProjectId(id);
      setFloorId('');
      setMissionId('');
      onFocus(null);
      go('home');
    },
    [go],
  );
  const selected = data.projects.find((x) => x.id === projectId) || data.projects[0];
  const p = useMemo(
    () => selected && { ...selected, claude: data.claude, models: data.models },
    [selected, data.claude, data.models],
  );
  const slices = useMemo(
    () => ({
      tasks: projectRows<Task>(),
      entries: projectRows<LedgerEntry>(),
      rooms: projectRows<Room>(),
      missions: projectRows<Mission>(),
    }),
    [],
  );
  const rooms = slices.rooms(data.rooms, p?.id);
  const missions = slices.missions(data.missions, p?.id);
  const tasks = slices.tasks(data.tasks, p?.id);
  const entries = slices.entries(data.entries, p?.id);
  const activeMission = missions.find(working);
  const onRoom = useCallback(
    (id: string) => {
      onFocus({ roomId: id });
      go('chat');
    },
    [go],
  );
  const onMission = useCallback(
    (id: string) => {
      setMissionId(id);
      go('production');
    },
    [go],
  );
  const visit = useCallback(
    (id: string) => {
      setFloorId(id);
      if (page === 'home') open(null);
      else go('home');
    },
    [go, page, open],
  );
  const meetings = useMemo(
    () =>
      rooms.filter(working).flatMap((r) =>
        [...(r.activeRoleId ? [r.activeRoleId] : []), ...r.pendingRoleIds].map((id) => ({
          roleId: id,
          status: r.activeRoleId === id ? 'running' : 'queued',
          title: r.title,
          request: r.activeRoleId === id ? r.progress : '다음 발언 대기',
          id: 'room:' + r.id,
        })),
      ),
    [rooms],
  );
  const chat = useCallback(
    (id: string) => {
      if (page === 'home') {
        open(null);
        setWatchId('');
        setDirect(id);
        return;
      }
      const room = rooms.find((r) => r.roleIds.length === 1 && r.roleIds[0] === id);
      onFocus(room ? { roomId: room.id } : { draft: true, roleIds: [id], nonce: Date.now() });
      go('chat');
    },
    [go, rooms, page, open],
  );
  const research = useCallback(
    (id: string) => {
      go('research');
      setFilterRole(id);
    },
    [go],
  );
  const newChat = useCallback(() => {
    onFocus({ draft: true, nonce: Date.now() });
    go('chat');
  }, [go]);

  const watchRoom = useCallback(
    (id: string) => {
      if (page !== 'home') go('home');
      setDirect('');
      setWatchId(id);
    },
    [page, go],
  );
  const onMeeting = useCallback(() => {
    const meeting = rooms.find((r) => r.roleIds.length > 1);
    if (meeting) onRoom(meeting.id);
    else newChat();
  }, [rooms, onRoom, newChat]);
  const running = useMemo(() => tasks.filter(working), [tasks]);
  const review = useMemo(() => tasks.filter((t) => t.status === 'review'), [tasks]);
  const conn = data.connection;
  const act: Act = useCallback<Act>(
    async (action, values, after) => {
      if (lock.current) return;
      setError('');
      lock.current = true;
      setBusy(true);
      try {
        const result = await api<ActionResult<typeof action>>({
          ...values,
          action,
          projectId: p?.id,
          since: session.generation(),
        });
        session.accept(result.state);
        if (after) after(result);
        else open(null);
        return result;
      } catch (e) {
        setError(e instanceof Error ? e.message : '실행기에 연결할 수 없습니다.');
      } finally {
        lock.current = false;
        setBusy(false);
      }
    },
    [open, p],
  );
  const detail = useCallback((id: string, version?: number) => open('detail', { id, version }), [open]);
  const deliveryProjectId = p?.id;
  const renderDelivery = useCallback(
    (message: Message, content: ReactNode) => (
      <Suspense fallback={content}>
        <ChatDelivery projectId={deliveryProjectId} message={message} detail={detail}>
          {content}
        </ChatDelivery>
      </Suspense>
    ),
    [deliveryProjectId, detail],
  );
  const assign = useCallback(
    (roleId = '', preset: Preset = {}) => open('task', { roleId, preset }),
    [open],
  );
  const person = useCallback((id: string) => open('person', { id }), [open]);
  const closeDirect = useCallback(() => setDirect(''), []);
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
  const ctx: AppContext & {
    partner?: Snapshot['projects'][number];
    switchOffice: () => void;
    taskBtn: React.ReactNode;
  } = {
    editManuscript: (path: string) => {
      setPaper(path);
      go('manuscripts');
    },
    partner,
    switchOffice: () => (partner ? select(partner.id) : open('writerStart')),
    direct,
    closeDirect,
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
  // Dialog, toast and ledger changes don't invalidate the shared floor.
  const building = useMemo(
    () => ({ projects: data.projects, rooms: data.rooms, missions: data.missions, tasks: data.tasks }),
    [data.projects, data.rooms, data.missions, data.tasks],
  );
  const office =
    page === 'home' && p ? (
      <OfficeView
        building={building}
        selectProject={select}
        p={p}
        direct={direct}
        closeDirect={closeDirect}
        show={show}
        visit={visit}
        open={open}
        floorId={floorId}
        onMeeting={onMeeting}
        watchId={watchId}
        watchRoom={watchRoom}
        missions={missions}
        onMission={onMission}
        meetings={meetings}
        chat={chat}
        research={research}
        tasks={tasks}
        person={person}
        detail={detail}
        assign={assign}
        onRoom={onRoom}
        rooms={rooms}
        running={running}
        review={review}
        conn={conn}
        go={go}
        act={act}
        busy={busy}
      />
    ) : null;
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
            <span>{nav.find((n) => n[0] === page)![1]}</span>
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
                    <h1>{nav.find((n) => n[0] === page)![1]}</h1>
                    <p>
                      {
                        {
                          home: '',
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
              <Suspense fallback={pending}>
                {page === 'production' && <Production key={p.id} {...ctx} />}
                {page === 'chat' && (
                  <Chat
                    key={p.id}
                    {...ctx}
                    onWatch={watchRoom}
                    renderDelivery={renderDelivery}
                    focus={focus}
                    onFocus={onFocus}
                    onAssign={assign}
                  />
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
                {office}
                {page === 'people' && <People {...ctx} />}
                {['reports', 'tasks'].includes(page) && (
                  <Tasks key={page + p.id} reports={page === 'reports'} {...ctx} />
                )}
                {page === 'money' && <Money {...ctx} />}
                {page === 'settings' && (
                  <>
                    <Settings {...ctx} />
                    <PerformancePanel />
                  </>
                )}
              </Suspense>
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
          <Suspense fallback={pending}>
            {modal.type === 'more' && (
              <div className="more-tools">
                {nav
                  .filter(
                    ([k]) => !primaryPages.includes(k) && (k !== 'manuscripts' || p.writerSourceId),
                  )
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
            {modal.type === 'lift' && <Lift {...ctx} floorId={modal.floorId || floorId} />}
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
          </Suspense>
          {issue}
        </Modal>
      )}
    </div>
  );
}

measure();
createRoot(document.getElementById('root')!).render(<App />);
