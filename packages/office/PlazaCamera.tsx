import type { PlazaPlan } from './PlazaPlan.ts';
import type { OfficeProps, Point, Suite } from './model.ts';
type PlazaCameraOptions = Pick<OfficeProps, 'projectId' | 'viewRoom'> & {
  plan: PlazaPlan;
  clear: (selected: null) => void;
};
interface PlazaCamera {
  at?: Point;
  follow?: (x: number, y: number) => void;
  zoom?: (ratio: number) => void;
  overview?: () => void;
  company?: () => void;
  table?: (x?: number) => void;
  focus?: (px: number, py: number, roomWidth?: number) => void;
  step?: (delta: number) => void;
  recenter?: () => void;
  see?: (px: number, py: number) => void;
}
import { useLayoutEffect, useRef } from 'react';
import { Crosshair, Minus, Plus, Scan, Building2, Map as MapIcon } from 'lucide-react';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function usePlazaCamera({ plan, projectId, viewRoom, clear }: PlazaCameraOptions) {
  const host = useRef<HTMLElement>(null),
    track = useRef<HTMLDivElement>(null),
    scene = useRef<HTMLDivElement>(null),
    camera = useRef<PlazaCamera>({}),
    percent = useRef<HTMLOutputElement>(null);
  const suite = plan.suites.find((s) => s.projectId === projectId)!;
  const active = useRef(suite),
    hubs = useRef(plan.hubs);
  useLayoutEffect(() => {
    active.current = suite;
    hubs.current = plan.hubs;
  }, [suite, plan.hubs]);
  useLayoutEffect(() => {
    const api = camera.current,
      root = host.current!,
      layer = track.current!,
      output = percent.current!;
    let w = 0,
      h = 0,
      fit = 0,
      scale = 0,
      x = 0,
      y = 0,
      left = 0,
      top = 0,
      drag: (Point & { px: number; py: number }) | null = null,
      preventClick = false;
    const pad = 58,
      footer = 68;
    const limit = (at: number, half: number, max: number) =>
      max <= half * 2 ? max / 2 : clamp(at, half, max - half);
    type Frame = 'company' | 'overview' | 'custom';
    let framing: Frame = 'company';
    let prior: { x: number; y: number; scale: number; framing: Frame } | undefined;
    const availableWidth = () => (prior ? Math.max(200, w - 384) : w);
    function render() {
      const width = availableWidth();
      x = limit(x, width / scale / 2, plan.width);
      y = limit(y, h / scale / 2, plan.height);
      left = Math.round(width / 2 - x * scale);
      top = Math.round(pad + h / 2 - y * scale);
      layer.style.transform = 'translate3d(' + left + 'px,' + top + 'px,0)';
      root.style.setProperty('--map-x', left + 'px');
      root.style.setProperty('--map-y', top + 'px');
      root.style.setProperty('--unit', scale + 'px');
      root.dataset.short = scale < 1.23 ? 'true' : 'false';
      root.dataset.compact = scale < 0.68 ? 'true' : 'false';
      root.dataset.tiny = scale < 0.48 ? 'true' : 'false';
      root.dataset.west = String(left < -1);
      root.dataset.east = String(left + plan.width * scale > w + 1);
      output.textContent = Math.round(100 * scale) + '%';
    }
    function focus(cx: number, cy: number, value = scale) {
      scale = clamp(value, fit, Math.max(2.7, fit * 2));
      x = cx;
      y = cy;
      render();
    }
    const overview = () => focus(plan.width / 2, plan.height / 2, fit);
    // Give each desk a readable size regardless of how many companies
    // are on this floor. The full overview is an explicit camera action.

    const company = (s: Suite) => {
      const unit = Math.max(0.82, Math.min(1.55, h / plan.height));
      const center = s.x + s.width / 2;
      const hub = hubs.current.reduce((a, b) =>
        Math.abs(a.x + 128 - center) < Math.abs(b.x + 128 - center) ? a : b,
      );
      const right = hub.x > s.x;
      const edge = right ? hub.x + 256 : hub.x;
      const shift = Math.max(0, Math.min(145, w / (2 * unit) - s.width / 2));
      const nearRoom =
        s.width * unit > w - 100
          ? edge + ((right ? -1 : 1) * w) / (2 * unit)
          : center + (right ? 1 : -1) * shift;
      focus(nearRoom, plan.height / 2, unit);
    };
    function resize() {
      w = root.clientWidth;
      h = Math.max(1, root.clientHeight - pad - footer);
      fit = Math.min(w / plan.width, h / plan.height);
      if (!w) return;
      if (framing === 'company') company(active.current);
      else if (framing === 'overview') overview();
      else focus(x, y);
    }
    function zoom(ratio: number, px = availableWidth() / 2, py = h / 2 + pad) {
      framing = 'custom';
      const next = clamp(scale * ratio, fit, Math.max(2.7, fit * 2));
      const d = 1 / scale - 1 / next;
      focus(x + (px - availableWidth() / 2) * d, y + (py - pad - h / 2) * d, next);
    }
    const wheel = (e: WheelEvent) => {
      if (e.target instanceof Element && e.target.closest('.station-card')) return;
      e.preventDefault();
      clear(null);
      if ((Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) && !e.ctrlKey) {
        framing = 'custom';
        focus(x + (e.deltaX || e.deltaY) / scale, y);
        return;
      }
      const box = root.getBoundingClientRect();
      zoom(
        Math.exp(-clamp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0025), -0.48, 0.48)),
        e.clientX - box.left,
        e.clientY - box.top,
      );
    };
    const down = (e: PointerEvent) => {
      preventClick = false;
      if ((e.target instanceof Element && e.target.closest('button,.station-card')) || e.button > 1)
        return;
      drag = { px: e.clientX, py: e.clientY, x, y };
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      const dx = drag.px - e.clientX,
        dy = drag.py - e.clientY;
      if (!preventClick && Math.hypot(dx, dy) < 5) return;
      if (!preventClick) {
        root.setPointerCapture(e.pointerId);
        root.classList.add('panning');
        preventClick = true;
        framing = 'custom';
        clear(null);
      }
      focus(drag.x + dx / scale, drag.y + dy / scale);
    };
    const stop = () => {
      drag = null;
      root.classList.remove('panning');
    };
    const click = (e: MouseEvent) => {
      if (preventClick) {
        e.stopPropagation();
        preventClick = false;
      }
    };
    api.follow = (px, py) => {
      api.at = { x: px, y: py };
      if (prior) return;
      const dx = (w * 0.32) / scale,
        dy = (h * 0.29) / scale;
      const nextX = clamp(x, px - dx, px + dx),
        nextY = clamp(y, py - dy, py + dy);
      if (x !== nextX || y !== nextY) focus(nextX, nextY);
    };
    api.zoom = zoom;
    api.overview = () => {
      framing = 'overview';
      overview();
    };
    api.table = (px) => {
      if (px === undefined) {
        if (!prior) return;
        const saved = prior;
        prior = undefined;
        framing = saved.framing;
        if (framing === 'company') company(active.current);
        else if (framing === 'overview') overview();
        else focus(saved.x, saved.y, saved.scale);
        return;
      }
      // Leave the transcript out of the usable floor area while watching.
      prior ??= { x, y, scale, framing };
      framing = 'custom';
      focus(px, 208, Math.min(1.6, h / 365, availableWidth() / 284));
    };
    api.company = () => {
      framing = 'company';
      company(active.current);
    };
    api.focus = (px, py, roomWidth = 256) =>
      focus(
        px,
        py,
        roomWidth > 256
          ? Math.min(w / (roomWidth + 32), h / 336)
          : Math.max(scale, Math.min(w / 465, h / 336)),
      );
    api.step = (dx) => focus(x + (dx * 0.65 * w) / scale, y);
    api.recenter = () => {
      const at = api.at || { x: plan.origin.x, y: plan.origin.y };
      framing = 'custom';
      api.focus?.(at.x, at.y);
    };
    api.see = (px, py) => {
      if (framing === 'company') return company(active.current);
      if (
        px * scale + left < 60 ||
        px * scale + left > w - 60 ||
        py * scale + top < pad + 45 ||
        py * scale + top > pad + h - 45
      )
        focus(px, py);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(root);
    root.addEventListener('wheel', wheel, { passive: false });
    root.addEventListener('pointerdown', down);
    root.addEventListener('pointermove', move);
    root.addEventListener('pointerup', stop);
    root.addEventListener('pointercancel', stop);
    root.addEventListener('click', click, true);
    return () => {
      observer.disconnect();
      root.removeEventListener('wheel', wheel);
      root.removeEventListener('pointerdown', down);
      root.removeEventListener('pointermove', move);
      root.removeEventListener('pointerup', stop);
      root.removeEventListener('pointercancel', stop);
      root.removeEventListener('click', click, true);
    };
  }, [plan.width, plan.height, plan.origin.x, plan.origin.y, clear]);
  useLayoutEffect(() => {
    if (viewRoom) {
      const target = active.current.rooms[viewRoom.index];
      const r = target?.hidden ? active.current.rooms[0] : target;
      if (r) camera.current.focus?.(r.x + (r.width ?? 256) / 2, r.y + 134, r.width);
    }
  }, [viewRoom]);
  useLayoutEffect(() => {
    const s = active.current;
    if (!viewRoom) camera.current.see?.(s.x + s.width / 2, plan.height / 2);
  }, [projectId, plan.height, viewRoom]);
  function cmd(action: 'step' | 'zoom' | 'overview' | 'company' | 'recenter', arg = 0) {
    return () => {
      clear(null);
      camera.current[action]?.(arg);
    };
  }
  return {
    host,
    track,
    scene,
    camera,
    cmd,
    tools: (openMap: () => void) => (
      <div className="plaza-tools" role="group" aria-label="공유층 보기">
        <button aria-label="축소" title="축소" onClick={cmd('zoom', 1 / 1.26)}>
          <Minus />
        </button>
        <button
          className="view-all"
          title="층 전체 보기"
          aria-label="층 전체 보기"
          onClick={cmd('overview')}
        >
          <Scan />
          <output ref={percent} />
        </button>
        <button aria-label="확대" title="확대" onClick={cmd('zoom', 1.26)}>
          <Plus />
        </button>
        <button aria-label="내 회사 보기" title="내 회사 보기" onClick={cmd('company')}>
          <Building2 />
        </button>
        <button aria-label="내 위치로" title="내 위치로" onClick={cmd('recenter')}>
          <Crosshair />
        </button>
        <button
          className="plaza-map-open"
          aria-label="사무실 지도"
          aria-haspopup="dialog"
          onClick={openMap}
        >
          <MapIcon />
          지도
        </button>
      </div>
    ),
  };
}
