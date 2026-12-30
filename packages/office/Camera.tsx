import type { FloorPlan } from './Path.ts';
import type { OfficeProps } from './model.ts';
interface Camera {
  shift: number;
  scale: number;
  pan?: (shift: number) => void;
  follow?: (x: number) => void;
}
type CameraOptions = Pick<OfficeProps, 'floorIndex' | 'interiors' | 'viewRoom'> & {
  plan: FloorPlan;
  seats: string;
  set: (selected: null) => void;
};
import { useLayoutEffect, useRef } from 'react';
import { wingWidth } from '@studio/contracts';
import { paintAtelier } from './Atelier.ts';

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
// Horizontal travel is independent of pixel density. Only a resize or an interior
// change repaints the background. Walking moves the scene and artwork together.
export function useCamera({ plan, seats, floorIndex, interiors, viewRoom, set }: CameraOptions) {
  const host = useRef<HTMLElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    scene = useRef<HTMLDivElement>(null),
    track = useRef<HTMLDivElement>(null);
  const camera = useRef<Camera>({ shift: 0, scale: 1 });
  useLayoutEffect(() => {
    const el = host.current!,
      world = track.current!,
      art = canvas.current!,
      stage = scene.current!;
    let previousWidth = 0,
      previousHeight = 0;
    const api = camera.current;
    function resize() {
      const w = el.clientWidth,
        h = el.clientHeight;
      if (!w || !h || (w === previousWidth && h === previousHeight)) return;
      previousWidth = w;
      previousHeight = h;
      const scale = Math.max(0.5, Math.min(w / 620, (h - 79) / 315));
      const frame = Math.ceil(w / scale) + 2;
      const width = frame + plan.right - plan.left,
        height = Math.ceil(h / scale) + 2;
      const ox = Math.round((frame - 640) / 2) - plan.left,
        oy = Math.round((height - 344) / 2);
      const left = Math.round((w - frame * scale) / 2 + plan.left * scale),
        top = Math.round((h - height * scale) / 2);
      art.width = width;
      art.height = height;
      Object.assign(art.style, {
        width: width * scale + 'px',
        height: height * scale + 'px',
        left: left + 'px',
        top: top + 'px',
      });
      const x0 = left + ox * scale,
        y0 = top + oy * scale;
      Object.assign(stage.style, { left: x0 + 'px', top: y0 + 'px', fontSize: scale + 'px' });
      stage.style.setProperty('--west', plan.left + 'em');
      stage.style.setProperty('--east', -plan.right + 'em');
      paintAtelier(
        art.getContext('2d')!,
        width,
        height,
        ox,
        oy,
        [...seats].map((x) => x === '1'),
        floorIndex,
        plan,
        interiors,
      );
      const half = w / (2 * scale);
      const west = plan.left + Math.max(0, half - 320),
        east = plan.right - Math.max(0, half - 320);
      const min = west > east ? (plan.left + plan.right) / 2 : west,
        max = west > east ? min : east;
      api.pan = (shift) => {
        api.shift = clamp(shift, min, max);
        const px = Math.round(-api.shift * scale);
        world.style.transform = 'translate3d(' + px + 'px,0,0)';
        el.style.setProperty('--map-x', x0 + px + 'px');
        el.dataset.west = String(api.shift > min + 0.1);
        el.dataset.east = String(api.shift < max - 0.1);
      };
      api.follow = (x) => {
        const slack = half - 170;
        api.pan?.(clamp(api.shift, x - 320 - slack, x - 320 + slack));
      };
      api.scale = scale;
      el.style.setProperty('--map-y', y0 + 'px');
      el.style.setProperty('--unit', scale + 'px');
      api.pan?.(api.shift);
    }
    const wheel = (e: WheelEvent) => {
      if (!plan.left && !plan.right) return;
      if (e.metaKey || e.ctrlKey) return;
      const move = e.deltaX || (e.shiftKey ? e.deltaY : 0);
      if (move) {
        e.preventDefault();
        set(null);
        api.pan?.(api.shift + move / api.scale);
      }
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      observer.disconnect();
      el.removeEventListener('wheel', wheel);
    };
  }, [host, canvas, scene, track, plan, seats, floorIndex, interiors, set]);
  useLayoutEffect(() => {
    if (!viewRoom) return;
    const room = plan.rooms[viewRoom.index];
    if (room) {
      set(null);
      camera.current.pan?.(room.x + 96 - 320);
    }
  }, [plan, viewRoom, set]);
  const scroll = (dir: number) => {
    set(null);
    camera.current.pan?.(camera.current.shift + dir * wingWidth);
  };
  return { camera, scroll, host, canvas, scene, track };
}
