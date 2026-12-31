import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ClipboardEvent,
  type DragEvent,
} from 'react';
import { ImagePlus, X } from 'lucide-react';
import type { Message } from '@studio/contracts';

type Attachment = { name: string; dataUrl: string; size: number };
type Draft = { images: Attachment[]; reading: boolean; error: string };
export type ReadChatImage = (roomId: string, messageId: string, id: string) => Promise<string>;
const types = ['image/png', 'image/jpeg', 'image/webp'];
const mib = 1024 * 1024;
const empty: Draft = { images: [], reading: false, error: '' };
// Keep unsent bytes in memory only. A file can finish reading after switching desks.
const drafts = new Map<string, Draft>();
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
function read(file: File) {
  return new Promise<Attachment>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reader.onabort = () => reject(new Error('사진을 읽을 수 없어요.'));
    reader.onload = () =>
      resolve({
        name: file.name.slice(0, 256) || '사진',
        dataUrl: String(reader.result),
        size: file.size,
      });
    reader.readAsDataURL(file);
  });
}

export function useImageInput(key: string, disabled: boolean) {
  const current = () => drafts.get(key) ?? empty;
  const draft = useSyncExternalStore(subscribe, current);
  function save(next: Draft) {
    if (next.images.length || next.reading || next.error) drafts.set(key, next);
    else drafts.delete(key);
    for (const fn of listeners) fn();
  }
  async function add(files: File[]) {
    if (disabled || !files.length || current().reading) return;
    const { images } = current();
    const all = [...images, ...files];
    const error =
      all.length > 4
        ? '사진은 4장까지 첨부할 수 있어요.'
        : files.some((f) => !types.includes(f.type) || !f.size)
          ? 'JPEG, PNG, WebP 사진만 첨부해 주세요.'
          : files.some((f) => f.size > 5 * mib)
            ? '사진 한 장은 5MB까지 첨부할 수 있어요.'
            : all.reduce((size, f) => size + f.size, 0) > 12 * mib
              ? '사진의 전체 크기는 12MB까지예요.'
              : '';
    save({ images, reading: !error, error });
    if (error) return;
    try {
      const loaded = await Promise.all(files.map(read));
      save({ ...empty, images: [...images, ...loaded] });
    } catch {
      save({ ...empty, images, error: '사진을 읽을 수 없어요. 다시 선택해 주세요.' });
    }
  }
  return {
    ...draft,
    disabled: disabled || draft.reading,
    data: draft.images.length
      ? { images: draft.images.map(({ name, dataUrl }) => ({ name, dataUrl })) }
      : {},
    sent() {
      if (current() === draft) save(empty);
    },
    remove(item: Attachment) {
      save({ ...empty, images: current().images.filter((i) => i !== item) });
    },
    add,
    bindings: {
      onPaste(event: ClipboardEvent) {
        if (!event.clipboardData.files.length) return;
        event.preventDefault();
        void add(Array.from(event.clipboardData.files));
      },
      onDragOver(event: DragEvent) {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = disabled ? 'none' : 'copy';
      },
      onDrop(event: DragEvent) {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        void add(Array.from(event.dataTransfer.files));
      },
    },
  };
}

type Input = { input: ReturnType<typeof useImageInput> };
export function ImageInput({ input }: Input) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={picker}
        hidden
        type="file"
        accept={types.join(',')}
        multiple
        onChange={(e) => {
          void input.add(Array.from(e.currentTarget.files ?? []));
          e.currentTarget.value = '';
        }}
      />
      <button
        type="button"
        className="chat-attach"
        aria-label="사진 첨부"
        title="사진 첨부 · JPEG, PNG, WebP · 최대 4장, 장당 5MB, 총 12MB"
        disabled={input.disabled || input.images.length >= 4}
        onClick={() => picker.current?.click()}
      >
        <ImagePlus aria-hidden="true" />
        사진
      </button>
    </>
  );
}

function Tile({
  src,
  name,
  remove,
  disabled,
}: {
  src?: string;
  name: string;
  remove?: () => void;
  disabled?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [bad, setBad] = useState(false);
  useEffect(() => {
    if (expanded) dialog.current?.showModal();
  }, [expanded]);
  return (
    <span className="chat-photo">
      <button
        type="button"
        className="chat-photo-open"
        title={name}
        aria-label={name + ' 크게 보기'}
        disabled={!src || bad}
        aria-haspopup="dialog"
        onClick={() => setExpanded(true)}
      >
        {bad || src === '' ? (
          '열기 실패'
        ) : src ? (
          <img src={src} alt={name} onError={() => setBad(true)} />
        ) : (
          '불러오는 중'
        )}
      </button>
      {remove && (
        <button
          type="button"
          className="chat-photo-remove"
          disabled={disabled}
          aria-label={name + ' 제거'}
          onClick={remove}
        >
          <X />
        </button>
      )}
      {expanded && (
        <dialog
          onClose={() => setExpanded(false)}
          ref={dialog}
          className="chat-photo-view"
          aria-label={name}
          onClick={(e) => {
            if (e.target === e.currentTarget) dialog.current?.close();
          }}
        >
          <button type="button" aria-label="사진 닫기" onClick={() => dialog.current?.close()}>
            <X />
          </button>
          {src && <img src={src} alt={name} />}
        </dialog>
      )}
    </span>
  );
}
export function ImageDraft({ input }: Input) {
  if (!input.images.length && !input.error && !input.reading) return null;
  return (
    <section className="chat-photos is-draft" aria-label="첨부할 사진">
      {input.images.map((item, index) => (
        <Tile
          key={index + item.name}
          name={item.name}
          src={item.dataUrl}
          disabled={input.disabled}
          remove={() => input.remove(item)}
        />
      ))}
      {input.reading && <span role="status">불러오는 중</span>}
      {input.error && <span role="alert">{input.error}</span>}
    </section>
  );
}

function StoredImage({
  roomId,
  messageId,
  id,
  name,
  readChatImage,
}: {
  roomId: string;
  messageId: string;
  id: string;
  name: string;
  readChatImage: ReadChatImage;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let active = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        readChatImage(roomId, messageId, id).then(
          (data) => {
            if (active) setSrc(data);
          },
          () => {
            if (active) setSrc('');
          },
        );
      },
      { rootMargin: '200px' },
    );
    observer.observe(ref.current!);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [roomId, messageId, id, readChatImage]);
  return (
    <span ref={ref}>
      <Tile src={src} name={name} />
    </span>
  );
}
export function MessageImages({
  roomId,
  message,
  readChatImage,
}: {
  roomId: string;
  message: Message;
  readChatImage: ReadChatImage;
}) {
  if (!message.images?.length) return null;
  return (
    <section className="chat-photos" aria-label="첨부한 사진">
      {message.images.map((image) => (
        <StoredImage
          key={image.id}
          {...image}
          roomId={roomId}
          messageId={message.id}
          readChatImage={readChatImage}
        />
      ))}
    </section>
  );
}
