import * as T from 'three';
import type { BoxPainter, OfficeRole } from './model.ts';
import { voxelAnimal, type Limb } from './VoxelAnimal.ts';

export type Batch = (draw: (paint: BoxPainter) => void) => T.InstancedMesh;
type Joint = { limb: Limb; side: number; start: number; rest: T.Matrix4[] };

// The body and all four limbs share one draw call. Only the moving instance
// ranges are updated. Every pose starts at bind position to avoid drift.
export function walker(batch: Batch, role: Pick<OfficeRole, 'id' | 'look'>) {
  const joints: Joint[] = [];
  let count = 0;
  const mesh = batch((paint) => {
    let current: Joint | undefined;
    voxelAnimal({
      ...role,
      joint(limb, side) {
        current = limb ? { limb, side, start: count, rest: [] } : undefined;
        if (current) joints.push(current);
      },
      box(...args) {
        paint(...args);
        if (current) current.rest.push(new T.Matrix4());
        count++;
      },
    });
  });
  mesh.castShadow = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  for (const joint of joints)
    joint.rest.forEach((matrix, i) => mesh.getMatrixAt(joint.start + i, matrix));
  const pose = new T.Matrix4(),
    local = new T.Matrix4();
  let distance = 0,
    walking = false;
  function step(travel: number) {
    if (!travel && !walking) return 0;
    walking = travel > 0;
    const stride = 1.92;
    distance = (distance + travel / mesh.scale.x) % stride;
    const phase = distance / stride;
    const bob = walking ? 0.075 * Math.sin(phase * 2 * Math.PI) ** 2 : 0;
    mesh.instanceMatrix.clearUpdateRanges();
    for (const { limb, side, start, rest } of joints) {
      const cycle = (phase + (side === 1 ? 0.5 : 0)) % 1;
      if (limb === 'boot') {
        // The planted shoe moves backwards in local space by exactly the
        // distance the actor advanced. Recover the other foot above the floor.
        const swing = Math.max(0, (cycle - 0.5) * 2);
        const lift = walking ? Math.sin(Math.PI * swing) * 0.26 : 0;
        const forward = walking ? stride * (cycle < 0.5 ? 0.25 - cycle : swing * 0.5 - 0.25) : 0;
        pose.makeTranslation(0, lift - bob, forward);
      } else {
        const swing = walking ? Math.cos(cycle * 2 * Math.PI) * 0.78 : 0;
        pose.makeRotationX(swing);
        pose.setPosition(0, 1.14 * (1 - Math.cos(swing)), -1.14 * Math.sin(swing));
      }
      rest.forEach((matrix, i) => mesh.setMatrixAt(start + i, local.multiplyMatrices(pose, matrix)));
      mesh.instanceMatrix.addUpdateRange(start * 16, rest.length * 16);
    }
    mesh.instanceMatrix.needsUpdate = true;
    return bob * mesh.scale.y;
  }
  return { mesh, step };
}
