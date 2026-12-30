import type { Props } from './context.ts';
import { useLayoutEffect, useEffect, useRef, useState, useMemo } from 'react';
import { ChevronLeft, ChevronRight, X, Images } from 'lucide-react';
import { collectImages, filterImages, imageQueue, type Artwork } from './gallery.ts';
import { Empty, date } from './ui.tsx';
import './gallery.css';

const pageSize = 12;
const describe = (image: Artwork) =>
  [image.title, image.employee, image.task, 'v' + image.version].join(' · ');
type Queue = ReturnType<typeof imageQueue>;
type View = { images: Artwork[]; position: number | null };

export function Preview({
  image,
  load,
  small = false,
  actual = false,
}: {
  image: Artwork;
  load: Queue;
  small?: boolean;
  actual?: boolean;
}) {
  const el = useRef<HTMLSpanElement>(null);
  const [result, display] = useState<{ src?: string; error?: string }>({});
  const { projectId, id, version, index } = image;
  useEffect(() => {
    const start = () => load({ projectId, id, version, index }, small, display);
    if (!small) return start();
    let cancel: (() => void) | undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        cancel = start();
      },
      { rootMargin: '140px' },
    );
    if (el.current) observer.observe(el.current);
    return () => {
      observer.disconnect();
      cancel?.();
    };
  }, [load, small, projectId, id, version, index]);
  return (
    <span
      ref={el}
      role={actual ? 'region' : undefined}
      aria-label={actual ? describe(image) : undefined}
      tabIndex={actual ? 0 : undefined}
      className={small ? 'gallery-thumb' : 'report-focus-content'}
    >
      {result.src ? (
        <img
          className={actual ? 'actual' : ''}
          src={result.src}
          alt={image.title}
          decoding="async"
          onError={() => display({ error: '손상됐거나 지원하지 않는 이미지입니다.' })}
        />
      ) : (
        <small role="status">{result.error ?? '불러오는 중…'}</small>
      )}
    </span>
  );
}

export function Viewer({
  view,
  load,
  close,
  detail,
}: { view: View; load: Queue; close: () => void } & Props<'detail'>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [actual, zoom] = useState(false);
  const [position, setPosition] = useState(view.position ?? 0);
  const compare = view.position === null;
  const images = compare ? view.images : [view.images[position]];
  const title = compare ? '이미지 비교' : '이미지 크게 보기';
  const move = (step: number) =>
    setPosition((i) => Math.min(view.images.length - 1, Math.max(0, i + step)));
  useLayoutEffect(() => {
    const current = dialog.current;
    current?.showModal();
    return () => current?.close();
  }, []);
  return (
    <dialog
      className="report-focus gallery-view"
      ref={dialog}
      aria-label={title}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onKeyDown={(e) => {
        if (compare || actual || e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          move(e.key === 'ArrowLeft' ? -1 : 1);
        }
      }}
    >
      <div className="report-focus-body">
        <div className="report-tools">
          <strong>{compare ? title : images[0].title}</strong>
          {!compare && (
            <>
              <button aria-label="이전 이미지" aria-disabled={position === 0} onClick={() => move(-1)}>
                <ChevronLeft />
              </button>
              <small aria-live="polite" aria-atomic="true">
                <span className="sr-only">{describe(images[0])}</span>
                {position + 1} / {view.images.length}
              </small>
              <button
                aria-label="다음 이미지"
                aria-disabled={position + 1 === view.images.length}
                onClick={() => move(1)}
              >
                <ChevronRight />
              </button>
            </>
          )}
          <button aria-pressed={actual} onClick={() => zoom(!actual)}>
            {actual ? '화면 맞춤' : '원본 크기'}
          </button>
          <button aria-label="미리보기 닫기" onClick={close}>
            <X />
          </button>
        </div>
        <div className="gallery-panels">
          {images.map((image) => (
            <figure key={image.key} className="gallery-panel report-results">
              <Preview image={image} load={load} actual={actual} />
              <figcaption>
                <strong>{image.title}</strong>
                <small>
                  {image.employee} · v{image.version} · {date(image.at, true)}
                </small>
                <small title={image.path}>{image.task}</small>
                {image.caption && <p>{image.caption}</p>}
                <button
                  className="link"
                  aria-label={'보고서 열기 · ' + describe(image)}
                  onClick={() => {
                    close();
                    detail(image.id, image.version);
                  }}
                >
                  보고서 열기
                </button>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </dialog>
  );
}

export default function ImageGallery({
  projectId,
  tasks,
  query,
  api,
  detail,
}: Props<'tasks' | 'api' | 'detail'> & { projectId: string; query: string }) {
  const [selected, pick] = useState<string[]>([]);
  const [view, open] = useState<View | null>(null);
  const [cursor, go] = useState({ query, page: 0 });
  const all = useMemo(() => collectImages(projectId, tasks), [tasks, projectId]);
  const images = useMemo(() => filterImages(all, query), [all, query]);
  const load = useMemo(() => imageQueue(api), [api]);
  const pages = Math.ceil(images.length / pageSize);
  const page = Math.max(0, Math.min(cursor.query === query ? cursor.page : 0, pages - 1));
  const chosen = selected.flatMap((key) => all.find((image) => image.key === key) ?? []);
  const first = page * pageSize;
  if (!all.length)
    return (
      <Empty heading="아직 제출된 이미지가 없습니다">
        직원이 보고서에 첨부한 이미지를 모든 버전에서 모아 보여드려요.
      </Empty>
    );
  return (
    <section className="gallery" aria-label="이미지 모아보기">
      <div className="between">
        <small aria-live="polite">
          {images.length}장 ·{' '}
          {chosen.length ? chosen.length + '장 선택' : '2~3장을 골라 나란히 비교하세요.'}
        </small>
        <div className="report-tools">
          {chosen.length > 0 && <button onClick={() => pick([])}>선택 해제</button>}
          <button disabled={chosen.length < 2} onClick={() => open({ images: chosen, position: null })}>
            <Images />
            비교하기
          </button>
        </div>
      </div>
      {!images.length ? (
        <Empty heading="검색 결과가 없습니다">다른 이미지 이름이나 직원 이름으로 검색해 보세요.</Empty>
      ) : (
        <div className="gallery-grid">
          {images.slice(first, first + pageSize).map((image, i) => {
            const checked = selected.includes(image.key);
            return (
              <article className="gallery-card box" key={image.key}>
                <button
                  className="gallery-open report-results"
                  aria-label={describe(image) + ' 크게 보기'}
                  onClick={() => open({ images, position: first + i })}
                >
                  <Preview image={image} load={load} small />
                  <strong>{image.title}</strong>
                  <small>
                    {image.employee} · v{image.version}
                  </small>
                  <small title={image.task}>{image.task}</small>
                </button>
                <label className="report-tools">
                  <input
                    type="checkbox"
                    aria-label={describe(image) + ' 비교 선택'}
                    checked={checked}
                    disabled={!checked && chosen.length >= 3}
                    onChange={() =>
                      pick(
                        checked
                          ? selected.filter((key) => key !== image.key)
                          : [...chosen.map((item) => item.key), image.key],
                      )
                    }
                  />
                  비교
                </label>
              </article>
            );
          })}
        </div>
      )}
      {pages > 1 && (
        <div className="report-tools">
          <button disabled={!page} onClick={() => go({ query, page: page - 1 })}>
            이전
          </button>
          <small>
            {page + 1} / {pages}
          </small>
          <button disabled={page + 1 === pages} onClick={() => go({ query, page: page + 1 })}>
            다음
          </button>
        </div>
      )}
      {view && <Viewer view={view} load={load} detail={detail} close={() => open(null)} />}
    </section>
  );
}
