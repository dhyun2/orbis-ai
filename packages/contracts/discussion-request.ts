import { allowChatWork } from './delegation.ts';
import type { Role } from './domain.ts';
import { memberAliases } from './persona.ts';

type Person = Pick<Role, 'id' | 'name'>;
type Discussion = { kind: 'meeting'; peerId: string } | { kind: 'clarify'; reason: string } | null;
const compact = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/gu, '');

function aliases(role: Person) {
  const name = compact(role.name);
  const short = name.replace(/^총괄/, '').replace(/(?:편집자|팀장)$/, '');
  return [
    ...memberAliases(role),
    compact(role.id),
    ...(short.length >= 2 ? [short] : []),
    ...(name.endsWith('팀장') ? [name.slice(0, -1)] : []),
    ...(name.endsWith('팀') ? [name + '장'] : []),
    ...(name.endsWith('작가') ? ['작가'] : []),
  ].filter(Boolean);
}

// Require an action, not just a mention of meeting notes or feedback already received.
const talk =
  /(?:회의|논의|의논|상의|협의|토론|대화|이야기|얘기)(?:를|을)?(?:좀)?(?:진행|요청)?(?:해(?!도|야|봤|본|달)|하(?:고|자|여)|한(?:후|뒤)|후|나눠|나누고|열어|잡아|부탁)/;
const feedback =
  /(?:피드백|의견|조언)(?:을|를)?(?:좀)?(?:(?:주고)?받(?:아(?!왔|봤|본|둔|도)|고|자|은(?:후|뒤))|구해|들어|물어|나눠|교환해|요청해|부탁)/;
const directive =
  /(?:해|하자|해라|봐|바|보자|올려|알려|정리|보고|써|작성|만들어|받아|물어|들어|나눠|잡아|열어|부탁|줘|주세요|주십시오|줄래|줄수있어|부탁드립니다)(?:요|줘봐|줘바|줘|주세요|줄래요?)?$/;
const nonRequest =
  /["'“”‘’「」『』\x60]|인용|예시|예제|예를들|가정해|라고(?:했|하|말|물)|(?:하면|한다면|해도|하는법|방법|번역해|문장다듬|받았|해봤|지난회의)|지(?:는)?(?:마|말|않)|진마|말고|없이|필요없|(?<!제|시)안(?:받|하|해|돼)|맡겨|맡기|시켜|시키|위임/;

export function discussionPeer(text: string, roles: readonly Person[], speakerId: string): Discussion {
  const line = text.normalize('NFKC').trim().toLowerCase();
  const request = compact(line).replace(/[.!?~。…]+$/u, '');
  if (
    !roles.some((r) => r.id === speakerId) ||
    !allowChatWork(text) ||
    nonRequest.test(request) ||
    (/[?][.!?~。…]*$/u.test(line) && !/(?:줘|주세요|줄래|줄수있어|주실래)(?:요)?$/.test(request)) ||
    !directive.test(request)
  )
    return null;

  const discussion = talk.exec(request);
  const review = feedback.exec(request);
  if (!discussion && !review) return null;
  // Only a name attached to a participant particle before the action is a peer.
  // In "편집장이랑 이야기해서 너 세계관 …", 세계관 is the topic, not an invitee.
  const askingForFeedback = review && (!discussion || review.index < discussion.index);
  const before = request.slice(0, askingForFeedback ? review.index : discussion?.index);
  // A shortened title must start a word: 부편집장 is not 편집장.
  const starts = new Set([0]);
  let position = 0;
  for (const word of line.split(/\s+/u)) {
    position += word.length;
    starts.add(position);
  }
  const names = roles
    .flatMap((role) => aliases(role).map((name) => ({ name, role })))
    .sort((a, b) => b.name.length - a.name.length);
  const peers = new Set<string>();
  let unknown = false;
  for (const marker of before.matchAll(
    /이랑|랑|하고|과|와|한테|에게|(?<!함)께|에(?!서|대해|대한|관해|관한)/gu,
  )) {
    const directed = /한테|에게|께|에/.test(marker[0]);
    if (directed && !askingForFeedback) continue;
    const prefix = before.slice(0, marker.index).replace(/(?:님|씨)$/, '');
    const match = names.find(({ name }) => {
      if (!prefix.endsWith(name)) return false;
      const start = prefix.length - name.length;
      return (
        starts.has(start) ||
        /(?:@|[,.:!?]|그럼|우선|이제|너|지금|일단|먼저)$/.test(prefix.slice(0, start))
      );
    });
    if (!match) {
      if (/^(?:나|저|우리|너|본인)$/.test(prefix)) continue;
      if (
        (!directed && marker.index + marker[0].length === before.length) ||
        /랑|한테|에게|께/.test(marker[0]) ||
        /(?:장|팀|담당자?|편집자|작가|독자)$/.test(prefix)
      )
        unknown = true;
      continue;
    }
    const matches = names.filter(({ name }) => name === match.name);
    const exact = matches.filter(({ role }) => compact(role.name) === match.name);
    for (const { role } of exact.length ? exact : matches) peers.add(role.id);
  }
  if (unknown || peers.size > 1 || peers.has(speakerId))
    return {
      kind: 'clarify',
      reason: '이 프로젝트에서 함께 논의할 다른 직원 한 명의 이름을 알려 주세요.',
    };
  const [peerId] = peers;
  return peerId ? { kind: 'meeting', peerId } : null;
}
