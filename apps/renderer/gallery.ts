import type { Task } from '@studio/contracts';
import type { StudioRequest } from '@studio/contracts/ipc';
type ImageReader = (
  request: Extract<StudioRequest, { action: 'artifact' }>,
) => Promise<{ dataUrl?: string }>;

export interface Artwork {
  key: string;
  projectId: string;
  id: string;
  version: number;
  index: number;
  title: string;
  employee: string;
  task: string;
  caption?: string;
  path: string;
  at: string;
}

// Keep the attachment's original slot, including files or links before it.
// Reports from past versions can contain different bytes under the same name.
export function collectImages(projectId: string, tasks: readonly Task[]) {
  const images: Artwork[] = [];
  for (const task of tasks) {
    if (task.projectId !== projectId || task.control) continue;
    for (const run of task.runs) {
      run.items?.forEach((item, index) => {
        if (
          item.type === 'link' ||
          !item.path ||
          item.error ||
          (item.preview !== 'image' && !(item.type === 'image' && !item.preview))
        )
          return;
        images.push({
          key: JSON.stringify([projectId, task.id, run.version, index]),
          projectId,
          id: task.id,
          version: run.version,
          index,
          title: item.title || item.path.split('/').at(-1) || '이미지',
          employee: task.roleName,
          task: task.title,
          caption: item.caption,
          path: item.path,
          at: run.ended ?? run.created,
        });
      });
    }
  }
  return images.sort((a, b) => b.at.localeCompare(a.at) || b.version - a.version);
}

export function filterImages(images: Artwork[], query: string) {
  if (!query) return images;
  return images.filter((image) =>
    [image.title, image.path, image.task, image.employee, image.caption, 'v' + image.version]
      .join(' ')
      .toLowerCase()
      .includes(query),
  );
}

async function thumbnail(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const ratio = 420 / Math.max(image.naturalWidth, image.naturalHeight);
  if (ratio >= 1) return url;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
  const context = canvas.getContext('2d');
  if (!context) throw Error('미리보기를 만들 수 없습니다.');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/webp', 0.9);
}

// Bound both IPC reads and thumbnail decodes. A dialog gets priority over
// remaining thumbnails, and a page change drops work that has not started.
export function imageQueue(api: ImageReader) {
  let running = 0;
  const pending: (() => Promise<void>)[] = [];
  function drain() {
    while (running < 3 && pending.length) {
      const next = pending.shift();
      if (!next) return;
      running++;
      void next().finally(() => {
        running--;
        drain();
      });
    }
  }
  return function enqueue(
    { projectId, id, version, index }: Pick<Artwork, 'projectId' | 'id' | 'version' | 'index'>,
    small: boolean,
    display: (result: { src?: string; error?: string }) => void,
  ) {
    let active = true;
    async function run() {
      try {
        const { dataUrl } = await api({
          action: 'artifact',
          op: 'preview',
          projectId,
          id,
          version,
          index,
        });
        if (!active) return;
        if (!dataUrl || !/^data:image\/(png|jpe?g|gif|webp|avif|bmp);base64,/i.test(dataUrl))
          throw Error('이미지 형식을 확인할 수 없습니다.');
        const src = small ? await thumbnail(dataUrl) : dataUrl;
        if (active) display({ src });
      } catch {
        if (active) display({ error: '이미지를 불러오지 못했어요.' });
      }
    }
    if (small) pending.push(run);
    else pending.unshift(run);
    drain();
    return () => {
      active = false;
      const slot = pending.indexOf(run);
      if (slot >= 0) pending.splice(slot, 1);
    };
  };
}
