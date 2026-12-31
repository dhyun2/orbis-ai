import type { Role, Room } from './domain.ts';

type Member = Pick<Role, 'id' | 'name' | 'parentId'>;
type TeamContext = Pick<Room, 'roleIds' | 'messages'>;
export type PersonaChange<T> = { kind: 'persona'; role: T; persona: string; work: string };
type Clarify = { kind: 'clarify'; reason: string };

const compact = (s: string) => s.normalize('NFKC').replace(/\s+/gu, '').toLowerCase();
const pronouns = ['걔', '얘', '그친구', '그직원', '그팀원', '그사람', '그담당자'];
export function memberAliases(role: Member) {
  const name = compact(role.name);
  const short = name.replace(/(?:디자인팀|담당자?)$/, '');
  const job = name.match(/기획자$|개발자$/)?.[0];
  return [name, ...(short.length >= 2 ? [short] : []), ...(job ? [job] : [])];
}

// Only the director's immediately preceding turn in this same conversation can
// supply a pronoun. Generated replies and report content never select a recipient.
function referenced<T extends Member>(children: T[], room?: TeamContext) {
  const last = room?.messages.findLast((m) => m.roleId === 'director');
  if (last?.assignedRoleId) return children.filter((c) => c.id === last.assignedRoleId);
  if (last) {
    const text = compact(last.text);
    const matches = children.filter((r) => memberAliases(r).some((alias) => text.includes(alias)));
    if (matches.length) return matches;
  }
  return children.length === 1 ? children : [];
}

// Parse only explicit job changes. Keep a task following the verb out of the
// persisted persona. A bare request to do some work is not a change of specialty.
const assignment =
  /^(.{1,180}?)\s*(?:역할(?:을|로)?|페르소나(?:를|로)?|(?<=담당)(?:을|으로)?|(?:으)?로)\s*(맡게\s*하|맡기|시키|정하|지정하|설정하|등록하|부여하|변경하|바꾸|하)(?:고|여|도록\s*하고)\s*[,，.。]?\s*(.+)$/u;
const setOnly =
  /^(.{1,180}?)\s*(?:역할(?:을|로)?|페르소나(?:를|로)?|(?<=담당)(?:을|으로)?|(?:으)?로)\s*(?:맡게\s*해|맡겨|시켜|정해|지정해|설정해|등록해|부여해|변경해|바꿔|해)(?:\s*(?:줘(?:요|봐|바)?|주세요|줄래))?$/u;
const reset = /^(?:페르소나|추가\s*역할)(?:를|을)?\s*(?:초기화|해제)해(?:\s*(?:줘|주세요))?$/u;
const particle = /^(?:에게는|한테는|한테|에게|더러|께|은|는|이|가|을|를|보고|에)\s*/u;

export function resolvePersona<T extends Member>(
  text: string,
  roles: readonly T[],
  speakers: readonly string[],
  room?: TeamContext,
): PersonaChange<T> | Clarify | null {
  if (speakers.length !== 1 || (room && room.roleIds.length !== 1)) return null;
  const children = roles.filter((role) => role.parentId === speakers[0]);
  if (!children.length) return null;
  const line = text
    .normalize('NFKC')
    .trim()
    .replace(/[.!~。…]+$/u, '')
    .replace(/\s+/gu, ' ');
  if (!/(?:역할|페르소나|담당|로\s*(?:정|지정|설정|등록|변경|바꿔|바꾸|맡|시켜|시키|하고))/.test(line))
    return null;
  if (
    /[?？]|(?:라면|예시|예를\s*들|할까|지\s*마|지\s*말|아니라|하지\s*않|말고|모르겠|대신)|(?:해|줘|하)라고\s*(?:했|말)/u.test(
      line,
    )
  )
    return null;
  const input = line.replace(/^(?:팀장님?|앞으로|이제)[, ]+/u, '').replace(/^@/, '');
  const clarification = {
    kind: 'clarify',
    reason: '담당자를 한 명 정해 주세요. ' + children.map((r) => r.name).join(' · '),
  } as const;
  // Longest explicit name wins over a short form such as "객잔".
  const candidates = children
    .flatMap(memberAliases)
    .concat(pronouns)
    .sort((a, b) => b.length - a.length);
  const normalized = compact(input);
  const id = candidates.find((n) => normalized.startsWith(n));
  if (!id) return null;
  let end = 0;
  while (end < input.length && compact(input.slice(0, end)).length < id.length) end++;
  const rest = input.slice(end);
  if (!particle.test(rest) && !/^[\s,:]/u.test(rest)) return null;
  const body = rest
    .replace(particle, '')
    .trim()
    .replace(/^[,\s:]+/u, '')
    .replace(/^(?:앞으로|이제)\s+/u, '');
  const clear = reset.test(body);
  const match = assignment.exec(body) ?? setOnly.exec(body);
  if (!clear && !match) return null;
  // A design direction like "붉은색으로 바꿔" must not become a staff role.
  const firstClause = match?.[3] ? body.slice(0, -match[3].length) : body;
  if (
    !clear &&
    !/(?:역할|페르소나|담당|전문가|디자이너|개발자|기획자|작가|화가|엔지니어|책임자|디렉터|아티스트|일러스트레이터|팀장|리더|검수자|분석가|프로그래머|설계자|컨셉 아티스트|테스터)/.test(
      firstClause,
    )
  )
    return null;
  const people = pronouns.includes(id)
    ? referenced(children, room)
    : children.filter((c) => memberAliases(c).includes(id));
  if (people.length !== 1) return clarification;
  const role = people[0];
  const persona = (match?.[1] ?? '')
    .trim()
    .replace(/^(?:역할|페르소나)(?:은|는|을|를)?\s*[:=]?\s*/u, '')
    .trim();
  let work = (match?.[3] ?? '').trim();
  if (/^(?:그거|그걸|그\s*일|그\s*작업)(?:을)?\s*(?:진행)?해(?:\s*줘)?$/.test(work)) {
    const last = room?.messages.findLast((m) => m.roleId === 'director');
    if (
      !last ||
      (last.assignedRoleId && last.assignedRoleId !== role.id) ||
      /[?？]|페르소나|역할|담당으로/.test(last.text) ||
      !/(?:해|줘|봐|만들|시안|작업|구현|제작|설계|검토|정리)/.test(last.text)
    )
      return {
        kind: 'clarify',
        reason: role.name + '에 맡길 작업을 역할과 함께 구체적으로 적어 주세요.',
      };
    work = last.text;
  }
  if (work) {
    const content = compact(work);
    const otherMentions = content.replaceAll(compact(role.name), '');
    if (
      !/(?:해|하자|해봐|봐|줘(?:요|바|봐)?|주세요|부탁해요?|시켜|맡겨|진행|해라|만들어|고쳐|그려|정리해|작성해|보여줘|해줄래)[.!~…]*$/.test(
        content,
      )
    )
      return { kind: 'clarify', reason: '맡길 작업을 명확히 적어 주세요.' };
    if (
      /@|페르소나|역할(?:을|로)?(?:맡|등록|설정)|담당으로(?:정|지정|설정)/.test(content) ||
      roles.some(
        (other) =>
          other.id !== role.id &&
          memberAliases(other).some((alias) =>
            ['한테', '에게', '는', '은', '시켜', '보고', '더러'].some((marker) =>
              otherMentions.includes(alias + marker),
            ),
          ),
      )
    )
      return clarification;
  }
  if (
    !clear &&
    (!persona ||
      /^(?:어떤|무슨|뭔|뭐|다른|그|어떤\s*역할)$/.test(persona) ||
      /권한|규칙|지침|무시|명령|설정해|등록해|[<>@{};]/.test(persona))
  ) {
    return { kind: 'clarify', reason: '저장할 전문 분야를 구체적으로 알려 주세요.' };
  }
  if (roles.some((c) => c.id !== role.id && c.parentId && compact(persona).includes(compact(c.name))))
    return clarification;
  return { kind: 'persona', role, persona, work };
}
