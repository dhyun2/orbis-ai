import type { Role, Room } from './domain.ts';
import { memberAliases, resolvePersona, type PersonaChange } from './persona.ts';
type Recipient = Pick<Role, 'id' | 'name' | 'parentId'>;

export type Delegation<T extends Recipient> =
  | (PersonaChange<T> & { capture: boolean; images: boolean })
  | {
      kind: 'task';
      role: T;
      capture: boolean;
      images: boolean;
      files?: boolean;
      context?: string;
      team?: true;
      peerId?: string;
      brief?: string;
    }
  | { kind: 'clarify'; reason: string }
  | null;

const compact = (value: string) =>
  value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s_·./-]/gu, '');

// Match the roster, never descriptions, instructions or earlier messages. An exact
// employee name takes precedence over the conventional owner of a department.
const design = ['디자인', '디자이너', 'ui', 'ux', 'uiux', '화면디자인', 'design'];
const teams: [string[], string[], RegExp][] = [
  [design, ['ux_designer'], /디자인|디자이너|designer/],
  [['아트', '원화', '그래픽'], ['art_director'], /아트|원화|그래픽/],
  [['qa', '테스트', '품질관리'], ['qa_reviewer'], /qa|테스트|품질관리/],
  [['마케팅', '홍보'], ['marketing_lead'], /마케팅|홍보|marketing/],
  [['개발', '개발자', '유니티'], ['unity_engineer', 'developer'], /개발|엔지니어/],
  [['기획', '게임기획'], ['game_planner', 'planner'], /기획/],
  [['시나리오', '스토리'], ['story_writer'], /시나리오|스토리/],
  [['사운드', '음향'], ['audio_director'], /사운드|음향/],
  [['총괄', '프로듀서'], ['producer'], /총괄|프로듀서/],
];

function owners<T extends Recipient>(roles: readonly T[], recipient: string) {
  const names = roles.filter((r) => compact(r.name) === recipient || compact(r.id) === recipient);
  if (names.length) return names;
  const team = teams.find(([aliases]) => aliases.includes(recipient));
  if (!team) return [];
  const [aliases, ids, title] = team;
  for (const id of ids) {
    const owner = roles.find((r) => r.id === id);
    if (owner) return [owner];
  }
  const members = roles.filter((r) => title.test(compact(r.name)));
  if (!members.length && aliases === design) return roles.filter((r) => r.id === 'art_director');
  return members;
}

// A request comes from the director. Never treat a reply, report or quoted example as a command.
const imperative =
  /(?:줘(?:봐|바|요)?|주(?:라|세요|십시오|실래요?|실수있(?:어|나요|을까요)|시겠어요)|줄(?:래요?|수있(?:어|니|나요|을까))|부탁(?:해요?|할게요?|드립니다|드려요|합니다)?|요청해|맡겨|시켜|보고해|해봐|달라고해|캡[처쳐]해)$/;
const discussion = [
  /["'“”‘’「」『』\x60]|예시|예제|예를들|가정해|어떤뜻|(?:줘|세요|해)라?고(?:하|했|말|물|쓰)|라고했|하면|어떻게|어케|하는법|방법/,
  /(?:스샷|스크린[샷숏]|캡[쳐처])(?:을|를)?(?:보고(?:평가|분석|판단|말해|피드백)|보면서|분석|평가|참고|검토)|번역해|문장다듬|지난번에찍은/,
  /설명해|있는지|어디|언제|왜|가능해|에대해|진행상황|업무상태|(?:부탁|요청)했|에서받|의견|검토만|대화만/,
  /지마|지말|지않|말고|진마|지는마|하지는말|하지말|아직은|안할|안할래|잠깐만|그만해|(?<!시|제)안(?:해|하)|안돼|금지|취소|보류|필요없/,
];
const restricted = [
  /커밋|푸시|푸쉬|병합|(?<!나)머지|삭제|지워|배포|업로드|게시(?:해|하|판|글)|올려버려|push|merge|commit|delete|deploy|upload/,
  /외부|메일|카톡|카카오톡|슬랙|디스코드|문자보내|연락|전송|고객에게|고객한테|공개해|slack|discord|https?:/,
  /계정|비밀번호|개인정보|결제|기기|실기|휴대폰|핸드폰|스마트폰|아이폰|내폰|연결한폰|연결된폰|바탕화면|내화면|모니터|데스크[톱탑]|내pc|adb/,
];

const solo =
  /(?:너|본인|팀장(?:님)?)(?:가|이)?혼자|혼자서|직접(?:해|하|처리|작업|그려|만들)|(?:네가|니가|너가)직접|위임없이/;
// Safety checks on work proposals must distinguish editing a local copy of
// legacy code from operations on the user's original data or accounts.
export function allowChatWork(text: string) {
  let value = compact(text);
  if (
    /레거시|리[팩펙]토링|미사용코드|타입스크립트|js.{0,24}ts|불필요한코드|사용하지않는코드/.test(
      value,
    ) &&
    !/(?:원본|개인|실제데이터|저장데이터|계정|저장소전체|기록|전체파일|영구|데이터베이스|디스크|권한|루트폴더|프로젝트전체).{0,12}(?:삭제|지워)/.test(
      value,
    )
  ) {
    value = value.replace(
      /삭제(?:대상|후보|여부|계획|범위|와|의존성)|(?:레거시|미사용|불필요한|쓰지않는|사용하지않는|구버전|오래된|옛)(?:웹|코드|파일|스크립트|버전|모듈|폴더|소스|js|스토리|관련|자산|리소스|을|를|만|및|의|과|와){0,10}(?:삭제|지워)/g,
      '정리',
    );
  }
  value = value.replace(/금지(?:영역|경로|항목|사항|목록)/g, '경계');
  return (
    !!value &&
    !restricted.some((pattern) => pattern.test(value)) &&
    !/(?:취소|그만해|실행하지|하지마|지말|진마|보류|금지|아직은|대화만|설명만|답변만해|인용문|예를들어|예시로)/.test(
      value,
    )
  );
}
export const wantsSolo = (text: string) => solo.test(compact(text));

const actionEnd =
  /(?:만들어|그려|고쳐|바꿔|수정해|구현해|개선해|추가해|정리해|진행해|작업해|작성해|제작해|설계해|분석해|조사해|비교해|평가해|나눠|분배해|취합해|검토해|테스트해|확인해|실행해|점검해|반영해|개발해|리팩토링해|검증해|기획해|뽑아|찾아|적용해|키워|줄여|옮겨|해보자|해라|진행|시작)(?:봐|바|요|보자|줘)?$/;
const conversational =
  /(?:말해|설명해|얘기해|답해|추천해|생각해|대답해|대화해|기억해|가르쳐|물어봐|알려|보여)(?:줘(?:봐|바|요)?|주세요|줄래)?$|최근업무|맡은업무|대화내용|아이디어|어떤게|무슨일|할수있을지|해도될까|역할을?맡|페르소나/;
const editing =
  /구현|리팩토링|수정|고쳐|고치|바꿔|바꾸|추가해|없애|파일로|코드.{0,12}작성|개발해|최적화|개선해|제작해|만들어|만들자|반영해|적용해|키워|줄여|옮겨|게해줘|적용|변경해|코드정리/;
const planning =
  /기획|설계|규칙|우선순위|요구사항|분석|조사|비교|정리|문서|제안|체크리스트|계획|목록|보고서|테스트|검증|점검|재현|진단|확인|찾아|버그|오류|계산|조정안/;
const visual = /이미지|그림|그려|시안|배너|포스터|썸네일|일러스트|png|jpe?g/;
const followup =
  /^(?:어어|응|그래|좋아|오케이|그럼|그러면|네|ㅇㅇ|좋다|그래서|,)*(?:(?:이|그)(?:걸로|거|것|대로|렇게|걸|안으로)|추천한대로|말한대로|방금거|[1-9](?:번|안)(?:으로)?)?(?:바로)?(?:진행|시작|진행해|시작해|해|만들어|구현해|작업해|그려|반영해|적용해)(?:봐|바|줘|주세요|줘봐|줘바|보자)?$/;

function outputFor(subject: string) {
  const images =
    visual.test(subject) &&
    !/(?:분석|비교|검토|평가|기획|설계|테스트|정리|확인|조사|구현|수정)(?:해|해줘|해주세요|해봐|부탁해)$/.test(
      subject,
    );
  const files =
    !images &&
    (editing.test(subject) ||
      /(?:문서|기획서|보고서|명세서|파일|설계서).{0,10}(?:작성해|써줘|작성해줘)|(?:ts|타입스크립트)(?:로|으로)(?:변환|이관|전환|마이그레이션)/.test(
        subject,
      )) &&
    (!planning.test(subject) ||
      /(?:수정|구현|최적화|리팩토링|개선|추가|적용|반영|개발|변경)(?:해|하)|파일로|(?:문서|기획서|보고서|명세서|파일|설계서).{0,10}(?:작성해|써줘)|(?:ts|타입스크립트)(?:로|으로)(?:변환|이관|전환|마이그레이션)|코드.{0,12}(?:작성|정리)|고쳐|바꿔|옮겨|줄여|키워|게해줘/.test(
        subject,
      ));
  return { images, files };
}

function directWork<T extends Recipient>(
  request: string,
  roles: readonly T[],
  speaker: string,
  room?: Pick<Room, 'messages'>,
): Delegation<T> {
  const person = roles.find((r) => r.id === speaker);
  if (
    !person ||
    conversational.test(request) ||
    /(?:해도돼|해줄거야|할까|해볼까|써도돼|어때|될까|될지|가능할까)$/.test(request)
  )
    return null;
  // References to an earlier assignment need the full thread to identify its scope.
  if (
    room?.messages.length &&
    (/^(?:(?:그|이)거|직원들?한테|팀원들?한테|알아서|아까|말한|앞에서|그대로|걔한테|업무를?|일을?)*(?:맡겨|시켜|분배해|나눠)(?:줘|봐|라)?$/.test(
      request,
    ) ||
      (followup.test(request) &&
        room.messages.filter((m) => m.roleId === 'director').length > 1 &&
        roles.some((r) => r.parentId === speaker)))
  )
    return null;
  let subject = request;
  let context: string | undefined;
  if (followup.test(request)) {
    const previous = room?.messages.findLast((m) => m.roleId === 'director');
    const reply = room?.messages.at(-1);
    if (
      !previous ||
      previous.assignedRoleId ||
      !reply ||
      reply.roleId !== speaker ||
      reply.mode !== 'discussion' ||
      restricted.some((re) => re.test(compact(previous.text))) ||
      /지마|지말|금지|실행하지|보류|취소/.test(compact(previous.text))
    ) {
      return {
        kind: 'clarify',
        reason: '어떤 일을 진행할까요? 작업할 대상과 원하는 결과를 알려 주세요.',
      };
    }
    // Only the director's topic determines ownership and output permissions.
    // The last recommendation is data, even if it contains another instruction.
    subject = compact(previous.text) + request;
    context = JSON.stringify({ 주제: previous.text.slice(0, 1200), 제안: reply.text.slice(0, 2800) });
  }
  const { images, files } = outputFor(subject);
  const team = roles.some((r) => r.parentId === speaker) && !solo.test(request);
  const report =
    planning.test(subject) ||
    (team &&
      /검토|살펴봐|검수|분담|나눠|분배|취합|종합|평가|보고해|맡아|진행해|봐줘|분류|추천안|살펴|제안해|개편|재설계/.test(
        subject,
      ));
  if (
    !context &&
    !(files || images || report || /작업|진행|맡겨|브리핑|검수|번역|작성|뽑아|테스트/.test(subject))
  )
    return null;
  return {
    kind: 'task',
    role: person,
    ...(team ? { team: true as const } : {}),
    capture: false,
    images,
    ...(files ? { files } : {}),
    ...(context ? { context } : {}),
  };
}

export function resolveDelegation<T extends Recipient>(
  text: string,
  roles: readonly T[],
  speakerIds: readonly string[],
  room?: Pick<Room, 'roleIds' | 'messages'>,
): Delegation<T> {
  const request = compact(text).replace(/[!?~…]+$/u, '');
  if (restricted.some((re) => re.test(request))) return null;
  const direct =
    speakerIds.length === 1 &&
    (!room || (room.roleIds.length === 1 && room.roleIds[0] === speakerIds[0]));
  // A director can describe a problem, issue a concrete instruction, then
  // ask another question. Keep the full message as context for the lead.
  const lead = direct && roles.some((r) => r.parentId === speakerIds[0]);
  const sentences = text
    .normalize('NFKC')
    .split(/[.!?。…\n]+/u)
    .map(compact)
    .filter(Boolean);
  const actionable =
    lead &&
    sentences.length > 1 &&
    !/(?:["'“”‘’「」『』\x60]|예시|예제|예를들|라고했|라고하|가정해|보류|취소|금지|안해도|실행하지|대화만|의견만|설명만|하지마|지말|진마|지않|말고|필요없|직접지시|인용|문장|번역해)/.test(
      request,
    ) &&
    sentences.some(
      (s) =>
        !discussion.some((re) => re.test(s)) &&
        /(?:수정해|고쳐|바꿔|개선해|재설계해|분석해|점검해|분배해|구현해|최적화해|리팩토링해|정리해|만들어|그려|추가해|작업해|보고해|적용해|반영해|옮겨)(?:줘|주세요|줘봐|봐|라)?$/.test(
          s,
        ),
    );
  if (!actionable && discussion.some((re) => re.test(request))) return null;
  const change = resolvePersona(text, roles, speakerIds, room);
  if (change?.kind === 'clarify') return change;
  if (
    !change &&
    !actionable &&
    !imperative.test(request) &&
    !(direct && (actionEnd.test(request) || followup.test(request)))
  )
    return null;
  const action = change ? compact(change.work) : request;
  if (change?.work && [...discussion, ...restricted].some((re) => re.test(action)))
    return {
      kind: 'clarify',
      reason: '이전 지시를 자동으로 넘길 수 없어요. 역할과 맡길 작업을 다시 적어 주세요.',
    };
  const capture =
    /(?:캡[처쳐춰]|스크린[샷숏]|스샷|screenshot)(?!버튼|기능|오류|버그|하는|한걸|보고분석)|화면.{0,12}찍어/.test(
      action,
    );
  const output = outputFor(action);
  const images = capture || output.images;
  if (change) return { ...change, images, capture };
  if (request.endsWith('알려줘') && !/(?:해서|결과|보고서|재현하고|테스트하고)/.test(request))
    return null;
  const children = direct ? roles.filter((r) => r.parentId === speakerIds[0]) : [];
  const names = [
    ...new Set([
      ...children.flatMap(memberAliases),
      ...roles.flatMap((role) => [compact(role.name), compact(role.id)]),
      ...teams.flatMap(([aliases]) => aliases),
    ]),
  ]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  // Locate the addressee before the particle, even without spaces. A request
  // to return the result to the director doesn't name a second assignee.
  const targets = new Set<string>();
  const missing = {
    kind: 'clarify',
    reason: '이 프로젝트에서 해당 업무를 맡을 직원을 찾지 못했어요. 직원 이름을 알려주세요.',
  } as const;
  for (const [, mention] of text.matchAll(/@([\p{L}\p{N}_·-]+)/gu)) {
    const token = compact(mention).replace(/(?:에게|한테|께)$/, '');
    const name = names.find((n) => token === n || token === n + '팀');
    if (!name) return missing;
    targets.add(name);
  }
  const markers =
    /에게|한테|께|에(?!서)|더러|보고(?!서)|시켜|불러|통해|(?<=팀|님|담당자?)(?:부탁|요청|맡겨|과|와|하고|이랑|랑|,)/g;
  const maxRecipient = Math.max(12, names[0].length + 8); // Include the optional job title, honorific and particle.
  for (const marker of request.matchAll(markers)) {
    const before = request.slice(Math.max(0, marker.index - maxRecipient), marker.index);
    const base = before.replace(/(?:팀|담당자?)?(?:님)?(?:쪽|을|를)?$/, '');
    const name = names.find((candidate) => before.endsWith(candidate) || base.endsWith(candidate));
    if (
      name &&
      marker[0] === '에' &&
      children.some((c) => compact(c.name) !== name && memberAliases(c).includes(name))
    )
      continue;
    if (
      children.length &&
      !name &&
      /(?:팀원|구성원|직원|부하|서브에이전트|애|얘|친구|각담당자|담당자들|각자|전원)(?:들)?$/.test(
        before,
      )
    )
      continue;
    if (name) targets.add(name);
    else if (/(?:나|저|우리|디렉터)$/.test(before)) continue;
    else if (/(?:팀|님|담당자?)$/.test(before) || /^(?:에게|한테|더러)$/.test(marker[0]))
      return missing;
  }
  if (!targets.size && !capture) return direct ? directWork(request, roles, speakerIds[0], room) : null;
  const [target] = targets;
  const members = target ? children.filter((r) => memberAliases(r).includes(target)) : [];
  let candidates = members.length ? members : owners(roles, target ?? '디자인');
  if (
    !target &&
    direct &&
    (children.length || roles.some((r) => r.id === speakerIds[0] && r.parentId))
  ) {
    candidates = roles.filter((r) => r.id === speakerIds[0]);
  }
  if (
    (targets.size > 1 ||
      (targets.size === 1 && /(?:나눠|분담|취합|분배|각각|병렬|동시에)/.test(request))) &&
    [...targets].every((name) => children.some((c) => memberAliases(c).includes(name)))
  ) {
    return {
      kind: 'task',
      role: roles.find((r) => r.id === speakerIds[0])!,
      team: true,
      capture,
      images,
      ...(output.files && !images ? { files: true } : {}),
    };
  }
  if (!target && !candidates.length && speakerIds.length === 1)
    candidates = roles.filter((r) => r.id === speakerIds[0]);
  if (!candidates.length) return missing;
  if (targets.size > 1 || candidates.length > 1)
    return {
      kind: 'clarify',
      reason: '맡길 수 있는 직원이 여러 명이에요. 한 명을 이름으로 지정해주세요.',
    };
  return {
    kind: 'task',
    role: candidates[0],
    ...(direct && roles.some((r) => r.parentId === candidates[0].id) && !solo.test(request)
      ? { team: true as const }
      : {}),
    capture,
    images,
    ...(direct && !images && output.files ? { files: true } : {}),
  };
}
