import test from 'node:test';
import assert from 'node:assert/strict';
import { discussionPeer } from '../packages/contracts/discussion-request.ts';

const writers = [
  { id: 'producer', name: '총괄 편집장' },
  { id: 'lore_editor', name: '세계관 편집자' },
  { id: 'novelist', name: '소설 작가' },
  { id: 'copy_editor', name: '교정 담당' },
  { id: 'first_reader', name: '첫 독자' },
];
const resolve = (text: string) => discussionPeer(text, writers, 'lore_editor');

test('피드백을 받을 편집장과 보고할 주제인 세계관을 구분한다', () => {
  for (const text of [
    '편집장이랑 이야기해서 너 세계관 어떤지 피드백받고 보고서올려',
    '총괄 편집장 님 과 세계관을 의논하고 결과를 보고해 주세요.',
    '편집장하고회의해',
    '편집장과 함께 세계관에 대해 논의하고 피드백 받아서 정리해줘',
    '편집장에게 세계관에 대한 피드백을 요청해줘',
    '편집장이랑 이야기 좀 나누고 개선안 제안해',
    '너편집장과회의후보고서올려',
    '첫 장 구성은 @편집장이랑 얘기 나눠봐',
    '편집장과 회의를 진행해 줘!',
    '편집장님이랑 얘기해 보고 나한테 알려줘',
    '편집장에게 세계관 피드백을 받아서 보고서로 정리해줘',
    '편집장한테 피드백 좀 받아 봐',
    '편집장께 의견을 물어보고 결과 알려 줘',
    '편집장이랑 상의해 줄래?',
  ])
    assert.deepEqual(resolve(text), { kind: 'meeting', peerId: 'producer' }, text);
});

test('명부의 직책 축약과 팀장 호칭을 지원하고 긴 이름을 우선한다', () => {
  const roles = [
    ...writers,
    { id: 'design', name: '디자인팀장' },
    { id: 'gear', name: '장비 디자인팀' },
  ];
  for (const [text, peerId] of [
    ['세계관이랑 논의해 줘', 'lore_editor'],
    ['작가와 이야기해 주세요', 'novelist'],
    ['교정 담당하고 회의해', 'copy_editor'],
    ['첫 독자랑 의견을 나눠 줘', 'first_reader'],
    ['디자인 팀이랑 논의하고 보고해', 'design'],
    ['장비 디자인팀장과 회의하자', 'gear'],
  ])
    assert.deepEqual(discussionPeer(text, roles, 'producer'), { kind: 'meeting', peerId }, text);
});

test('없는 직원, 동명이인, 복수 초대와 자기 자신은 한 명을 다시 묻는다', () => {
  for (const text of [
    '개발팀장과 회의해',
    '민지랑 얘기해줘',
    '민지와 논의해줘',
    '부편집장이랑 이야기해줘',
    '세계관이랑 상의해',
    '편집장이랑 작가랑 회의해',
  ])
    assert.equal(resolve(text)?.kind, 'clarify', text);
  const roles = [...writers, { id: 'another', name: '총괄 편집장' }];
  assert.equal(discussionPeer('편집장과 회의해', roles, 'novelist')?.kind, 'clarify');
  assert.equal(discussionPeer('편집장과 회의해', writers, 'other_project'), null);
});

test('질문, 지난 회의, 예시, 보류와 직접 위임으로 회의를 시작하지 않는다', () => {
  for (const text of [
    '편집장이랑 회의할 수 있어?',
    '편집장과 회의해?',
    '편집장에게 피드백 받은 내용 정리해줘',
    '편집장한테 피드백받았는지 확인해 줘',
    '편집장이랑 이야기했어?',
    '편집장이랑 회의한 내용 보고서로 정리해줘',
    '편집장에게 받은 피드백을 정리해줘',
    '편집장과 회의 자료 만들어줘',
    '편집장에 대해 이야기해줘',
    '“편집장이랑 회의해줘”라고 말해줘',
    '편집장이랑 이야기해 줘 라고 했어',
    '예시로 편집장이랑 회의해줘',
    '편집장과 회의하면 어떻게 돼?',
    '편집장과 논의하지 말고 보고서만 작성해줘',
    '편집장과 회의는 안 해도 돼. 혼자 정리해',
    '편집장이랑 회의해줘. 일단 보류해',
    '편집장과 회의 후 외부 메일로 보내줘',
    '편집장한테 보고서 작성을 맡겨줘',
    '편집장에게 피드백 보고서 작성해줘',
    '편집장이랑 설정집 만들어줘',
    '나랑 이야기해줘',
    '세계관 어떤지 피드백해 줘',
    '회의해줘',
  ])
    assert.equal(resolve(text), null, text);
});
