import { useLayoutEffect, useRef } from 'react';
import { Crosshair, Minus, Plus, Scan, Building2 } from 'lucide-react';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function usePlazaCamera({ plan, projectId, viewRoom, clear }) {
  const host = useRef(),
    track = useRef(),
    scene = useRef(),
    camera = useRef({}),
    percent = useRef();
  const suite = plan.suites.find((s) => s.projectId === projectId);
  const active = useRef(suite);
  useLayoutEffect(() => {
    active.current = suite;
  }, [suite]);
  useLayoutEffect(() => {
    const api = camera.current,
      root = host.current;
    let w,
      h,
      fit,
      scale,
      x,
      y,
      left,
      top,
      drag = null,
      preventClick = false;
    const pad = 64,
      footer = 84;
    const limit = (at, half, max) => (max <= half * 2 ? max / 2 : clamp(at, half, max - half));
    function render() {
      x = limit(x, w / scale / 2, plan.width);
      y = limit(y, h / scale / 2, plan.height);
      left = Math.round(w / 2 - x * scale);
      top = Math.round(pad + h / 2 - y * scale);
      track.current.style.transform = 'translate3d(' + left + 'px,' + top + 'px,0)';
      root.style.setProperty('--map-x', left + 'px');
      root.style.setProperty('--map-y', top + 'px');
      root.style.setProperty('--unit', scale + 'px');
      root.dataset.compact = scale < 0.68 ? 'true' : 'false';
      root.dataset.tiny = scale < 0.48 ? 'true' : 'false';
      root.dataset.west = String(left < -1);
      root.dataset.east = String(left + plan.width * scale > w + 1);
      percent.current.textContent = Math.round(100 * scale) + '%';
    }
    function focus(cx, cy, value = scale) {
      scale = clamp(value, fit, Math.max(2.7, fit * 2));
      x = cx;
      y = cy;
      render();
    }
    const overview = () => focus(plan.width / 2, plan.height / 2, fit);
    const company = (s) =>
      focus(
        s.x + s.width / 2,
        plan.height / 2,
        Math.min((w - 24) / s.width, Math.max(h / plan.height, Math.min(h / 572, 1.3))),
      );
    function resize() {
      const full = !scale || scale <= fit + 0.001;
      w = root.clientWidth;
      h = Math.max(1, root.clientHeight - pad - footer);
      fit = Math.min(w / plan.width, h / plan.height);
      if (!w) return;
      if (!scale && fit < 0.45) company(active.current);
      else if (full) overview();
      else focus(x, y);
    }
    function zoom(ratio, px = w / 2, py = h / 2 + pad) {
      const next = clamp(scale * ratio, fit, Math.max(2.7, fit * 2));
      const d = 1 / scale - 1 / next;
      focus(x + (px - w / 2) * d, y + (py - pad - h / 2) * d, next);
    }
    const wheel = (e) => {
      if (e.target.closest('.station-card')) return;
      e.preventDefault();
      clear(null);
      if ((Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) && !e.ctrlKey) {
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
    const down = (e) => {
      preventClick = false;
      if (e.target.closest('button,.station-card') || e.button > 1) return;
      drag = { px: e.clientX, py: e.clientY, x, y };
    };
    const move = (e) => {
      if (!drag) return;
      const dx = drag.px - e.clientX,
        dy = drag.py - e.clientY;
      if (!preventClick && Math.hypot(dx, dy) < 5) return;
      if (!preventClick) {
        root.setPointerCapture(e.pointerId);
        root.classList.add('panning');
        preventClick = true;
        clear(null);
      }
      focus(drag.x + dx / scale, drag.y + dy / scale);
    };
    const stop = () => {
      drag = null;
      root.classList.remove('panning');
    };
    const click = (e) => {
      if (preventClick) {
        e.stopPropagation();
        preventClick = false;
      }
    };
    api.follow = (px, py) => {
      api.at = { x: px, y: py };
      const dx = (w * 0.32) / scale,
        dy = (h * 0.29) / scale;
      const nextX = clamp(x, px - dx, px + dx),
        nextY = clamp(y, py - dy, py + dy);
      if (x !== nextX || y !== nextY) focus(nextX, nextY);
    };
    api.zoom = zoom;
    api.overview = overview;
    api.company = () => company(active.current);
    api.focus = (px, py) => focus(px, py, Math.max(scale, Math.min(w / 465, h / 336)));
    api.step = (dx) => focus(x + (dx * 0.65 * w) / scale, y);
    api.recenter = () => {
      const at = api.at || { x: plan.origin.x, y: plan.origin.y };
      api.focus(at.x, at.y);
    };
    api.see = (px, py) => {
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
      const r = active.current.rooms[viewRoom.index];
      if (r) camera.current.focus(r.x + 128, r.y + 134);
    }
  }, [viewRoom]);
  useLayoutEffect(() => {
    const s = active.current;
    if (!viewRoom) camera.current.see(s.x + s.width / 2, plan.height / 2);
  }, [projectId, plan.height, viewRoom]);
  function cmd(action, arg) {
    return () => {
      clear(null);
      camera.current[action](arg);
    };
  }
  return {
    host,
    track,
    scene,
    camera,
    cmd,
    tools: (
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
      </div>
    ),
  };
}
