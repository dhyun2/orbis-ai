import type { Role } from './domain.ts';
type Recipient = Pick<Role, 'id' | 'name'>;

export type Delegation<T extends Recipient> =
  | { kind: 'task'; role: T; capture: boolean; images: boolean }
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

// This is a narrow opt-in to task routing. Conversation, examples and privileged
// requests remain in the usual read-only chat path.
const imperative =
  /(?:줘(?:봐|바|요)?|주(?:라|세요|십시오|실래요?|실수있(?:어|나요|을까요)|시겠어요)|줄(?:래요?|수있(?:어|니|나요|을까))|부탁(?:해요?|할게요?|드립니다|드려요|합니다)?|요청해|맡겨|시켜|보고해|해봐|달라고해|캡[처쳐]해)$/;
const discussion = [
  /["'“”‘’「」『』\x60]|예시|예제|예를들|가정해|어떤뜻|(?:줘|세요|해)라?고(?:하|했|말|물|쓰)|라고했|하면|어떻게|어케|하는법|방법/,
  /(?:스샷|스크린[샷숏]|캡[쳐처])(?:을|를)?(?:보고(?:평가|분석|판단|말해|피드백)|보면서|분석|평가|참고|검토)|번역해|문장다듬|지난번에찍은/,
  /설명해|있는지|어디|언제|왜|가능해|에대해|진행상황|업무상태|(?:부탁|요청)했|에서받|의견|검토만|대화만/,
  /지마|지말|지않|말고|(?<!시|제)안(?:해|하)|안돼|금지|취소|보류|필요없/,
];
const restricted = [
  /커밋|푸시|푸쉬|병합|(?<!나)머지|삭제|지워|배포|업로드|게시(?:해|하|판|글)|올려버려|push|merge|commit|delete|deploy|upload/,
  /외부|메일|카톡|카카오톡|슬랙|디스코드|문자보내|연락|전송|고객에게|고객한테|공개해|slack|discord|https?:/,
  /계정|비밀번호|개인정보|결제|기기|실기|휴대폰|핸드폰|스마트폰|아이폰|내폰|연결한폰|연결된폰|바탕화면|내화면|모니터|데스크[톱탑]|내pc|adb/,
];

export function resolveDelegation<T extends Recipient>(
  text: string,
  roles: readonly T[],
  speakerIds: readonly string[],
): Delegation<T> {
  const request = compact(text).replace(/[!?~…]+$/u, '');
  if (!imperative.test(request) || [...discussion, ...restricted].some((re) => re.test(request)))
    return null;

  const capture =
    /(?:캡[처쳐춰]|스크린[샷숏]|스샷|screenshot)(?!버튼|기능|오류|버그|하는|한걸|보고분석)|화면.{0,12}찍어/.test(
      request,
    );
  if (request.endsWith('알려줘') && !/(?:해서|결과|보고서|재현하고|테스트하고)/.test(request))
    return null;
  const images = capture || /이미지|그림|그려|시안|배너|포스터|썸네일|일러스트|png|jpe?g/.test(request);
  const names = [
    ...new Set([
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
  const maxRecipient = names[0].length + 8; // Include the optional job title, honorific and particle.
  for (const marker of request.matchAll(markers)) {
    const before = request.slice(Math.max(0, marker.index - maxRecipient), marker.index);
    const base = before.replace(/(?:팀|담당자?)?(?:님)?(?:쪽|을|를)?$/, '');
    const name = names.find((candidate) => before.endsWith(candidate) || base.endsWith(candidate));
    if (name) targets.add(name);
    else if (/(?:나|저|우리|디렉터)$/.test(before)) continue;
    else if (/(?:팀|님|담당자?)$/.test(before) || /^(?:에게|한테|더러)$/.test(marker[0]))
      return missing;
  }
  if (!targets.size && !capture) return null;
  const [target] = targets;
  let candidates = owners(roles, target ?? '디자인');
  if (!target && !candidates.length && speakerIds.length === 1)
    candidates = roles.filter((r) => r.id === speakerIds[0]);
  if (!candidates.length) return missing;
  if (targets.size > 1 || candidates.length > 1)
    return {
      kind: 'clarify',
      reason: '맡길 수 있는 직원이 여러 명이에요. 한 명을 이름으로 지정해주세요.',
    };
  return { kind: 'task', role: candidates[0], capture, images };
}
