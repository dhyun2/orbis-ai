import { conferenceTable } from './Diorama.ts';
import type { Activity, OfficeRole, Occupant, WorldPoint } from './model.ts';
import { walker, type Batch } from './Stride.ts';
import { meeting } from './Walk.ts';

type Seat = WorldPoint & { role: Occupant; index: number };
const size = 0.8;
const side = (index: number) => (index % 2 === 0 ? -1 : 1);
const aisle = (index: number) => side(index) * 1.39;
const end = (index: number) => ({ x: aisle(index), z: -5.22 + [0, 0, -2, -2, 2, 2][index] });

// Follow the short side of the desk to an aisle. The return trip traverses
// exactly the same polyline, including when a meeting ends mid-step.
export function journey(home: WorldPoint, slot: number, guest: boolean) {
  const target = end(slot);
  const points = [home];
  if (!guest) {
    const inner = Math.abs(home.x) < 5;
    const x = inner ? Math.sign(home.x) * 1.5 : home.x - Math.sign(home.x) * 2.92;
    const z = home.z < 0 ? -8.06 : 0;
    points.push({ x, z: home.z });
    if (!inner || Math.sign(home.x) !== Math.sign(target.x)) {
      points.push({ x, z }, { x: target.x, z });
    }
  } else points.push({ x: target.x, z: home.z });
  points.push(target);
  let length = 0;
  const legs = points
    .slice(1)
    .map((point, i) => {
      const from = points[i];
      const dx = point.x - from.x,
        dz = point.z - from.z;
      const start = length;
      const span = Math.hypot(dx, dz);
      length += span;
      return { from, dx, dz, start, span };
    })
    .filter((leg) => leg.span > 0);
  function sample(at: number, returning: boolean) {
    const leg = legs.find((l) => l.start + l.span >= at) ?? legs[legs.length - 1];
    const t = Math.min(1, Math.max(0, (at - leg.start) / leg.span));
    return {
      x: leg.from.x + leg.dx * t,
      z: leg.from.z + leg.dz * t,
      yaw: Math.atan2(leg.dx, leg.dz) + (returning ? Math.PI : 0),
    };
  }
  return { length, sample };
}

function actor(batch: Batch, role: OfficeRole, seat?: Seat) {
  const rig = walker(batch, role);
  const home = seat ?? meeting;
  rig.mesh.position.set(home.x, 0, home.z);
  rig.mesh.scale.setScalar(seat ? 1.12 : size);
  return {
    ...rig,
    home,
    index: seat?.index,
    slot: -1,
    at: 0,
    trip: null as ReturnType<typeof journey> | null,
    button: undefined as HTMLButtonElement | undefined,
  };
}
type Actor = ReturnType<typeof actor>;
export function conference(batch: Batch, seats: Seat[], surface: HTMLDivElement, reduced: boolean) {
  const attendees = new Map<string, Actor>();
  for (const seat of seats) if (seat.role) attendees.set(seat.role.id, actor(batch, seat.role, seat));
  const table = batch(conferenceTable);
  table.visible = false;
  table.castShadow = false;
  let speaker: string | undefined;
  let moving = false;
  function sync(people: OfficeRole[], active?: string) {
    speaker = active;
    const buttons = surface.querySelectorAll<HTMLButtonElement>('.loft-attendee');
    const present = new Set(people.map((role) => role.id));
    for (const [id, pet] of attendees) {
      pet.button = undefined;
      if (!present.has(id)) pet.slot = -1;
    }
    const reserved = new Set([...attendees.values()].map((pet) => pet.slot));
    for (const [index, person] of people.slice(0, 6).entries()) {
      let pet = attendees.get(person.id);
      if (!pet) {
        pet = actor(batch, person);
        attendees.set(person.id, pet);
      }
      pet.button = buttons[index];
      if (pet.slot !== -1) {
        if (pet.button) pet.button.dataset.side = side(pet.slot) < 0 ? 'left' : 'right';
        continue;
      }
      const rows = pet.home.z > 0 ? [0, 4, 2] : [0, 2, 4];
      const order = rows.flatMap((row) => (pet.home.x > 0 ? [row + 1, row] : [row, row + 1]));
      const slot = order.find((value) => !reserved.has(value));
      if (slot === undefined) continue;
      reserved.add(slot);
      pet.slot = slot;
      if (pet.button) pet.button.dataset.side = side(slot) < 0 ? 'left' : 'right';
      pet.trip = journey(pet.home, pet.slot, pet.index === undefined);
      pet.at = Math.min(pet.at, pet.trip.length);
    }
    table.visible = people.length > 0;
    moving = true;
  }
  function frame(
    time: number,
    dt: number,
    states: Activity[],
    project: (el: HTMLElement, x: number, y: number, z: number) => void,
  ) {
    moving = false;
    for (const [id, pet] of attendees) {
      const { mesh, trip, index, slot } = pet;
      const t = time / 1000 + (index ?? slot) * 3.7;
      if (trip) {
        const returning = slot === -1;
        const to = returning ? 0 : trip.length;
        const before = pet.at;
        const step = reduced ? Infinity : dt * 5.4;
        pet.at += Math.max(-step, Math.min(step, to - pet.at));
        const p = trip.sample(pet.at, returning);
        const walking = pet.at !== to;
        const speaking = speaker === id && !reduced;
        const bob = !walking && speaking ? 0.065 * (1 + Math.sin(t * 12)) : 0;
        mesh.scale.setScalar(
          index === undefined ? size : 1.12 - (1.12 - size) * Math.min(1, pet.at / 2),
        );
        mesh.position.set(p.x, 0.075 + bob + pet.step(walking ? Math.abs(pet.at - before) : 0), p.z);
        mesh.rotation.set(
          0,
          walking ? p.yaw : Math.sign(-p.x) * 1.04,
          walking || !speaking ? 0 : 0.07 * Math.sin(t * 8),
        );
        if (pet.button) project(pet.button, p.x, mesh.position.y + mesh.scale.y * 1.45, p.z);
        moving ||= walking;
        if (!returning || walking) continue;
        pet.trip = null;
        if (index === undefined) {
          attendees.delete(id);
          mesh.removeFromParent();
          mesh.dispose();
          continue;
        }
      }
      if (index === undefined) continue;
      const busy = states[index]?.active;
      mesh.position.y = reduced
        ? 0
        : busy
          ? 0.06 + Math.sin(t * 12) * 0.065
          : Math.sin(t * 1.8) * 0.022;
      mesh.rotation.x = !reduced && !busy && index === 10 ? 0.15 * (1 + Math.sin(t * 0.92)) : 0;
      mesh.rotation.z = reduced ? 0 : busy ? 0.044 * Math.cos(t * 12) : 0.024 * Math.sin(t);
      mesh.rotation.y =
        0.13 + (reduced ? 0 : busy ? 0.035 * Math.sin(t * 6) : 0.11 * Math.sin(t * 0.81));
    }
  }
  return {
    sync,
    frame,
    table,
    get moving() {
      return moving;
    },
    get active() {
      return table.visible;
    },
  };
}
