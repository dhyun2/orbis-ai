import { discussionPeer } from './discussion-request.ts';
import { allowChatWork, resolveDelegation, type Delegation } from './delegation.ts';
import type { Role, Room } from './domain.ts';

export function resolveChat<T extends Pick<Role, 'id' | 'name' | 'parentId'>>(
  text: string,
  roles: readonly T[],
  speakers: readonly string[],
  room?: Pick<Room, 'roleIds' | 'messages'>,
): Delegation<T> {
  if (
    speakers.length === 1 &&
    (!room || (room.roleIds.length === 1 && room.roleIds[0] === speakers[0]))
  ) {
    const role = roles.find((r) => r.id === speakers[0]);
    // A direct "do that work" after a refused assignment refers to the
    // director's unresolved brief, not the system's intervening reply.
    if (
      room &&
      role &&
      roles.some((r) => r.parentId === role.id) &&
      /^(?:어어|응|그래|그럼|아니|ㅇㅇ|그러니까)?(?:저거|이거|그거|저것|이것|그것|앞에말한거|아까말한거|그대로)(?:를|을|대로)?(?:바로)?(?:작업|실행|진행|구현|시작)(?:하라고|해줘|해라|해|시켜|해봐)[!.~]*$/.test(
        text.replace(/\s+/g, ''),
      )
    ) {
      const prior = room.messages.findLast(
        (m) =>
          m.roleId === 'director' &&
          !/^(?:어어|응|그래)?(?:저거|그거|이거|그대로|진행해|작업해|해줘|실행해|시작해)(?:를|을)?(?:작업|실행|진행|구현|시작)?(?:하라고|해줘|해라|해)?[!.~]*$/.test(
            m.text.replace(/\s+/g, ''),
          ),
      );
      if (
        prior &&
        !prior.assignedRoleId &&
        allowChatWork(prior.text) &&
        !/예시로|시키지|의견만|설명만|금지해|하지않|보류|인용|라고하면/.test(
          prior.text.replace(/\s+/g, ''),
        ) &&
        /리[펙팩]토링|(?:js|자바스크립트).{0,40}(?:ts|타입스크립트)|구현해|코드.{0,8}수정|파일.{0,8}작성/i.test(
          prior.text,
        )
      ) {
        return {
          kind: 'task',
          role,
          team: true,
          files: true,
          capture: false,
          images: false,
          brief: prior.text,
        };
      }
    }
    const pair = role && discussionPeer(text, roles, role.id);
    if (pair?.kind === 'clarify') return pair;
    if (role && pair?.kind === 'meeting')
      return { kind: 'task', role, peerId: pair.peerId, capture: false, images: false };
  }
  return resolveDelegation(text, roles, speakers, room);
}
