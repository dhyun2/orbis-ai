import * as T from 'three';
import { furnishOffice } from './Diorama.mjs';
import { voxelAnimal } from './VoxelAnimal.mjs';
import { desks3D, walkPlan, approach, lift, meeting } from './Walk.mjs';

const controls = {
  KeyW: [0, -1],
  ArrowUp: [0, -1],
  KeyS: [0, 1],
  ArrowDown: [0, 1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sleepWalk = () =>
  document.hidden ||
  document.querySelector('dialog[open],[aria-modal=true]') ||
  document.activeElement?.closest(
    'input,textarea,select,[contenteditable=true],[role=textbox],[role=menu],[role=tree],[role=listbox],[role=tablist],.ais-org',
  );
const distance = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);
const markerRing = (radius, color) =>
  new T.Mesh(
    new T.RingGeometry(radius - 0.085, radius, 40),
    new T.MeshBasicMaterial({ color, side: T.DoubleSide }),
  );

// One GPU batch for the building, one per independently animated employee.
// The renderer only lives while this floor is visible, with a static shadow map.
export function world(surface, roles, floorIndex, onNear, onAction, onFallback, available) {
  const canvas = surface.querySelector('canvas');
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'low-power',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-20, 20, 12, -12, 0.1, 160);
  const sun = new T.DirectionalLight(0xffedcf, 2.1);
  sun.position.set(-13, 27, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -23, right: 23, top: 23, bottom: -23, near: 1, far: 75 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.03;
  sun.shadow.bias = -0.00022;
  scene.add(sun, new T.HemisphereLight(0xfff6ff, 0xffdccc, 2.28));
  const fill = new T.DirectionalLight(0xe7faff, 0.65);
  fill.position.set(9, 4, -5);
  scene.add(fill);
  const cube = new T.BoxGeometry(1, 1, 1),
    mat = new T.MeshLambertMaterial();
  function batch(draw) {
    const boxes = [];
    draw((...args) => boxes.push(args));
    const mesh = new T.InstancedMesh(cube, mat, boxes.length);
    const t = new T.Object3D(),
      col = new T.Color();
    boxes.forEach(([x, y, z, w, h, d, color, angle = 0], i) => {
      t.position.set(x, y, z);
      t.scale.set(w, h, d);
      t.rotation.y = angle;
      t.updateMatrix();
      mesh.setMatrixAt(i, t.matrix);
      mesh.setColorAt(i, col.set(color));
    });
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    scene.add(mesh);
    return mesh;
  }
  const seats = desks3D.map((d) => ({ ...d, role: roles[d.index] }));
  const visibleSeats = seats.filter((s) => available[s.index]);
  const { clear, route } = walkPlan(visibleSeats);
  batch((box) => furnishOffice({ box, deskPositions: visibleSeats, floorIndex }));
  const animals = seats.map(({ x, z, role }) => {
    if (!role) return null;
    const pet = batch((box) => voxelAnimal({ box, id: role.id, look: role.look }));
    pet.position.set(x, 0, z);
    pet.scale.setScalar(1.12);
    pet.rotation.y = 0.12;
    return pet;
  });
  const director = batch((box) => voxelAnimal({ box, id: 'director' }));
  director.castShadow = false;
  const player = { x: 0, z: 0.55 };
  const halo = markerRing(1.04, 0xfffce4),
    destination = markerRing(0.54, 0xff743e);
  for (const mesh of [halo, destination]) {
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = mesh === halo;
    scene.add(mesh);
  }
  const spot = new T.Mesh(
    new T.CircleGeometry(0.87, 32),
    new T.MeshBasicMaterial({ color: 0x833637, transparent: true, opacity: 0.27 }),
  );
  spot.rotation.x = -Math.PI / 2;
  scene.add(spot);
  const point = new T.Vector3();
  const labels = [...surface.querySelectorAll('[data-anchor]')].map((el) => {
    const [x, y, z] = el.dataset.anchor.split(',').map(Number);
    return { el, x, y, z };
  });
  const plates = labels.filter((l) => l.el.classList.contains('loft-desk'));
  const moods = labels.filter((l) => l.el.classList.contains('loft-mood'));
  const me = surface.querySelector('.ais-me');
  const project = (element, x, y, z) => {
    point.set(x, y, z).project(camera);
    element.style.left = (point.x + 1) * 50 + '%';
    element.style.top = (1 - point.y) * 50 + '%';
  };
  const signs = labels.filter((l) => l.el.classList.contains('loft-sign'));
  const bubble = surface.querySelector('.loft-pop');
  const readout = surface.querySelector('.loft-scale');
  const initialAngle = 0.09,
    pitch = 0.663;
  const depth = Math.sin(pitch),
    elevation = Math.cos(pitch);
  let width = 0,
    height = 0,
    unit = 1,
    angle = initialAngle,
    goalAngle = angle;
  let zoom = 1,
    goalZoom = 1,
    cx = 0,
    cz = 0,
    dirty = true;
  let manual = null,
    drag = null,
    ignoreClick = false,
    tracking = true;
  function fit(at) {
    const cos = Math.abs(Math.cos(at)),
      sin = Math.abs(Math.sin(at));
    return Math.min(
      width / (40 * cos + 22 * sin + 1.6),
      height / ((22 * cos + 40 * sin) * depth + 7.4 * elevation + 1),
    );
  }
  const walkingZoom = () => {
    // Frame the four middle desks without leaving a sliver of the next column.
    const walkingUnit = clamp(width / 26, height / 16, height / 15.15);
    return clamp(Math.max(38, walkingUnit) / fit(initialAngle), 1.32, 4.2);
  };
  function follow() {
    manual = null;
    surface.classList.remove('loft-panned');
    tracking = true;
  }
  function pan(x, z) {
    manual = { x: clamp(x, -20, 20), z: clamp(z, -10, 12) };
    surface.classList.add('loft-panned');
    tracking = true;
  }
  function frameCamera() {
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    unit = fit(angle) * zoom;
    const w = width / unit,
      h = height / unit;
    camera.left = -w / 2;
    camera.right = w / 2;
    camera.top = h / 2;
    camera.bottom = -h / 2;
    camera.position.set(cx + 48 * sin, 1.55 + 48 * Math.tan(pitch), cz + 48 * cos);
    camera.lookAt(cx, 1.55, cz);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    for (const l of labels) {
      project(l.el, l.x, l.y, l.z);
      l.u = ((point.x + 1) * width) / 2;
      l.v = ((1 - point.y) * height) / 2;
    }
    // The door controls stay at the edge when looking around a different part of the map.
    const pinned = [];
    for (const sign of signs) {
      const floating = sign.u < 54 || sign.u > width - 54 || sign.v < 28 || sign.v > height - 20;
      sign.el.classList.toggle('pinned', floating);
      if (!floating) continue;
      const x = clamp(sign.u, 56, width - 56);
      let y = clamp(sign.v, 33, height - 78);
      if (pinned.some((s) => Math.abs(s.x - x) < 105 && Math.abs(s.y - y) < 36)) y += 40;
      pinned.push({ x, y });
      sign.el.style.left = x + 'px';
      sign.el.style.top = y + 'px';
    }
    for (const mood of moods) {
      const collision = plates.some(
        (p) => Math.abs(p.u - mood.u) < 114 && Math.abs(p.v - (mood.v - 13)) < 30,
      );
      mood.el.classList.toggle('mini', collision || unit < 23);
    }
    surface.style.setProperty('--desk-unit', unit + 'px');
    surface.style.setProperty('--desk-offset', sin * unit * 1.26 + 'px');
    surface.style.setProperty('--plate-width', Math.max(48, 5.5 * unit * cos) + 'px');
    surface.classList.toggle('loft-overview', unit < 25);
    const scale = Math.round((zoom / walkingZoom()) * 100) + '%';
    if (readout.textContent !== scale) readout.textContent = scale;
    const selected = seats[near];
    if (selected) {
      point.set(selected.x, 3.97, selected.z).project(camera);
      const x = ((point.x + 1) * width) / 2,
        y = ((1 - point.y) * height) / 2;
      bubble.hidden = x < -20 || x > width + 20 || y < -unit * 2 || y > height;
      bubble.style.left = clamp(x, 132, width - 132) + 'px';
      bubble.style.top = clamp(y, 54, height - 12) + 'px';
    } else bubble.hidden = true;
  }
  function resize() {
    const atDefault = !width || goalZoom === walkingZoom();
    width = Math.max(1, surface.clientWidth);
    height = Math.max(1, surface.clientHeight);
    if (atDefault) zoom = goalZoom = walkingZoom();
    renderer.setSize(width, height, false);
    dirty = true;
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(surface);
  resize();
  const keys = new Set();
  let path = [],
    stride = 0,
    frame,
    prev = 0,
    near,
    requested = null,
    states = [],
    visible = true;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (!visible) stop();
  });
  observer.observe(surface);
  function stop() {
    requested = null;
    keys.clear();
    path = [];
    destination.visible = false;
    dirty = true;
  }
  function choose(index) {
    if (index === near) return;
    near = index;
    onNear(near);
    dirty = true;
  }
  function walk(dest, index = null) {
    stop();
    follow();
    requested = index;
    choose(index);
    path = route(player, dest);
    const end = path.at(-1);
    if (!end) return;
    destination.position.set(end.x, 0.07, end.z);
    destination.visible = true;
  }
  function click(e) {
    const rect = canvas.getBoundingClientRect();
    const ray = new T.Raycaster();
    ray.setFromCamera(
      {
        x: (2 * (e.clientX - rect.left)) / rect.width - 1,
        y: 1 - (2 * (e.clientY - rect.top)) / rect.height,
      },
      camera,
    );
    const hit = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), point);
    if (hit && hit.z < -9.0 && hit.z > -15.5) {
      if (Math.abs(hit.x - meeting.x) < 1.85) return onAction('room');
      if (Math.abs(hit.x - lift.x) < 1.75) return onAction('lift');
    }
    if (hit) walk({ x: hit.x, z: hit.z });
    surface.focus({ preventScroll: true });
  }
  // Convert a screen displacement to a ground displacement for this orthographic view.
  function offset(x, y) {
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    return { x: x * cos + (y * sin) / depth, z: (y * cos) / depth - x * sin };
  }
  function pointerDown(e) {
    if (!e.isPrimary || e.button !== 0) return;
    ignoreClick = false;
    if (e.target.closest('.loft-camera,.loft-pop')) return;
    drag = { id: e.pointerId, left: e.clientX, top: e.clientY, cx, cz, active: false };
  }
  function pointerMove(e) {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.left,
      dy = e.clientY - drag.top;
    if (!drag.active) {
      if (Math.hypot(dx, dy) < 5) return;
      drag.active = true;
      surface.setPointerCapture(e.pointerId);
      surface.classList.add('loft-dragging');
      ignoreClick = true;
    }
    const delta = offset(dx / unit, dy / unit);
    pan(drag.cx - delta.x, drag.cz - delta.z);
  }
  function pointerUp(e) {
    if (drag?.id !== e.pointerId) return;
    drag = null;
    surface.classList.remove('loft-dragging');
  }
  function preventDragClick(e) {
    if (!ignoreClick || e.detail === 0) return;
    ignoreClick = false;
    e.preventDefault();
    e.stopPropagation();
  }
  function wheel(e) {
    if (e.target.closest('.loft-pop,.loft-camera') || !e.deltaY) return;
    e.preventDefault();
    const amount = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height : 1);
    const next = clamp(goalZoom * Math.exp(-clamp(amount, -220, 220) * 0.00165), 1, 5.5);
    if (next === goalZoom) return;
    const rect = surface.getBoundingClientRect();
    const delta = offset(
      (e.clientX - rect.left - width / 2) / unit,
      (e.clientY - rect.top - height / 2) / unit,
    );
    pan(cx + delta.x * (1 - zoom / next), cz + delta.z * (1 - zoom / next));
    goalZoom = next;
  }
  function focusDesk(e) {
    const desk = e.target.closest('.loft-desk');
    if (!desk || !desk.matches(':focus-visible')) return;
    const anchor = plates.find((p) => p.el === desk);
    if (
      anchor &&
      (anchor.u < unit * 2 ||
        anchor.u > width - unit * 2 ||
        anchor.v < unit * 4 ||
        anchor.v > height - 30)
    ) {
      pan(anchor.x, anchor.z - 1);
    }
  }
  function keyDown(e) {
    if (
      !visible ||
      e.defaultPrevented ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      e.isComposing ||
      sleepWalk()
    )
      return;
    if (e.code === 'KeyE' && near != null && !e.repeat) {
      e.preventDefault();
      onAction(near);
      return;
    }
    if (!controls[e.code]) return;
    e.preventDefault();
    if (e.repeat) return;
    if (path.length) stop();
    follow();
    keys.add(e.code);
  }
  const keyUp = (e) => keys.delete(e.code);
  function move(dx, dz) {
    if (!dx && !dz) return;
    player.x += dx;
    player.z += dz;
    stride += Math.hypot(dx, dz);
    director.rotation.y = angle + clamp((dx * Math.cos(angle) - dz * Math.sin(angle)) * 5, -0.7, 0.7);
  }
  function walkFrame(dt) {
    if (keys.size) {
      let horizontal = 0,
        vertical = 0;
      for (const key of keys) {
        horizontal += controls[key][0];
        vertical += controls[key][1];
      }
      const speed = (dt * 8) / (Math.hypot(horizontal, vertical) || 1);
      const dx = (horizontal * Math.cos(angle) + vertical * Math.sin(angle)) * speed;
      const dz = (vertical * Math.cos(angle) - horizontal * Math.sin(angle)) * speed;
      const step = clear(player.x + dx, player.z) ? dx : 0;
      move(step, clear(player.x + step, player.z + dz) ? dz : 0);
    }
    let remaining = dt * 15;
    while (path.length && remaining > 0) {
      const next = path[0],
        d = distance(player, next),
        f = d ? Math.min(remaining / d, 1) : 1;
      move((next.x - player.x) * f, (next.z - player.z) * f);
      remaining -= d;
      if (f === 1) path.shift();
    }
    destination.visible = !!path.length;
    const closest = path.length
      ? requested
      : distance(player, meeting) < 2.2
        ? 'room'
        : distance(player, lift) < 2.2
          ? 'lift'
          : (visibleSeats.find(
              (s) => Math.abs(player.x - s.x) < 2.53 && Math.abs(player.z - s.z - 4.16) < 1.67,
            )?.index ?? null);
    choose(closest);
  }

  let wasMoving = false;
  function tick(time) {
    frame = requestAnimationFrame(tick);
    if (!visible || document.hidden) return;
    if ((path.length || keys.size) && sleepWalk()) stop();
    const moving = !!(keys.size || path.length);
    const animate =
      tracking || dirty || moving || wasMoving || zoom !== goalZoom || angle !== goalAngle;
    if (!animate && (reduced || time - prev < 84)) return;
    const dt = Math.min(0.09, (time - prev) / 1000);
    const blend = 1 - Math.exp(-dt * 14);
    const tween = (a, b) => (reduced || Math.abs(b - a) < 0.002 ? b : a + (b - a) * blend);
    prev = time;
    walkFrame(dt);
    const nextZoom = tween(zoom, goalZoom),
      nextAngle = tween(angle, goalAngle);
    const scale = fit(nextAngle) * nextZoom;
    const radiusX = width / (2 * scale);
    const radiusZ = height / (2 * scale * depth);
    const limitX = Math.max(0, 22.4 - radiusX);
    const limitZ = Math.max(0, 16.4 - radiusZ);
    const target = manual || { x: player.x, z: player.z - 0.6 - clamp(player.z / 8, 0, 1.25) };
    const tx = clamp(target.x, -limitX, limitX);
    const tz = clamp(target.z, -limitZ, limitZ);
    const nx = drag?.active ? tx : tween(cx, tx);
    const nz = drag?.active ? tz : tween(cz, tz);
    tracking = nx !== tx || nz !== tz;
    if (dirty || nextZoom !== zoom || nextAngle !== angle || cx !== nx || cz !== nz) {
      zoom = nextZoom;
      angle = nextAngle;
      cx = nx;
      cz = nz;
      frameCamera();
      dirty = false;
    }
    const bounce = moving && !reduced ? Math.abs(Math.sin(stride * 3.7)) * 0.18 : 0;
    director.position.set(player.x, bounce, player.z);
    if (!moving) director.rotation.y = angle;
    director.rotation.z = bounce * 0.42 * Math.sign(Math.cos(stride * 3.7));
    halo.position.set(player.x, 0.085, player.z);
    spot.position.set(player.x, 0.071, player.z);
    project(me, player.x, 3.42 + bounce, player.z);
    const u = ((point.x + 1) * width) / 2,
      v = ((1 - point.y) * height) / 2;
    const [tagX, tagY] = [
      [0, -11],
      [39, 10],
      [-39, 10],
      [0, -31],
    ].find(
      ([dx, dy]) =>
        !plates.some(
          (p) => Math.abs(p.u - u - dx) < clamp(width * 0.058, 49, 78) && Math.abs(p.v - v - dy) < 24,
        ),
    ) || [0, -11];
    me.style.transform = 'translate(' + (tagX - 14) + 'px,' + (tagY - 10) + 'px)';
    // Let the director pass the desk without a floating plate covering their face.
    for (const plate of plates) {
      plate.el.classList.toggle(
        'yielding',
        Math.abs(plate.u - u) < unit + 62 && plate.v - v > unit * 0.68 && plate.v - v < unit * 2.35,
      );
    }
    for (const mood of moods) {
      mood.el.classList.toggle(
        'near-me',
        Math.abs(mood.u - u) < 76 && mood.v - v > -10 && mood.v - v < 93,
      );
    }
    animals.forEach((pet, i) => {
      if (!pet || reduced) return;
      const busy = states[i]?.active;
      const t = time / 1000 + i * 3.7;
      pet.position.y = busy ? 0.06 + Math.sin(t * 12) * 0.065 : Math.sin(t * 1.8) * 0.022;
      pet.rotation.x = !busy && i === 10 ? 0.15 * (1 + Math.sin(t * 0.92)) : 0;
      pet.rotation.z = busy ? 0.044 * Math.cos(t * 12) : 0.024 * Math.sin(t);
      pet.rotation.y = 0.13 + (busy ? 0.035 * Math.sin(t * 6) : 0.11 * Math.sin(t * 0.81));
    });
    renderer.render(scene, camera);
    wasMoving = moving;
  }
  const lost = (e) => {
    e.preventDefault();
    onFallback();
  };
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('click', click);
  surface.addEventListener('pointerdown', pointerDown);
  surface.addEventListener('pointermove', pointerMove);
  window.addEventListener('pointerup', pointerUp);
  window.addEventListener('pointercancel', pointerUp);
  surface.addEventListener('click', preventDragClick, true);
  surface.addEventListener('wheel', wheel, { passive: false });
  surface.addEventListener('focusin', focusDesk);
  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  window.addEventListener('blur', stop);
  tick(performance.now());
  return {
    visit(index) {
      const s = seats[index];
      if (!s || !available[index]) return;
      surface.focus({ preventScroll: true });
      if (goalZoom < walkingZoom() * 0.87) goalZoom = walkingZoom();
      walk(approach(s), index);
    },
    statuses(next) {
      states = next;
      dirty = true;
    },
    turn(delta) {
      goalAngle = clamp(goalAngle + delta, -0.74, 0.74);
    },
    zoom(delta) {
      goalZoom = clamp(goalZoom + delta, 1, 5.5);
    },
    reset() {
      pan(0, 0);
      goalZoom = 1;
      goalAngle = initialAngle;
    },
    center() {
      follow();
      goalZoom = walkingZoom();
      goalAngle = initialAngle;
      surface.focus({ preventScroll: true });
    },
    close() {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      observer.disconnect();
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('click', click);
      surface.removeEventListener('pointerdown', pointerDown);
      surface.removeEventListener('pointermove', pointerMove);
      window.removeEventListener('pointerup', pointerUp);
      window.removeEventListener('pointercancel', pointerUp);
      surface.removeEventListener('click', preventDragClick, true);
      surface.removeEventListener('wheel', wheel);
      surface.removeEventListener('focusin', focusDesk);
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', stop);
      scene.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
      });
      for (const mesh of [halo, destination, spot]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      cube.dispose();
      mat.dispose();
      sun.shadow.dispose();
      renderer.dispose();
      queueMicrotask(() => {
        if (!canvas.isConnected) renderer.forceContextLoss();
      });
    },
  };
}
