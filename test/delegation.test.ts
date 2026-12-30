import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveDelegation } from '@studio/contracts';
import type { AgentRole } from '@studio/engine';

const role = (id: string, name: string): AgentRole => ({
  id,
  name,
  canWrite: true,
  description: '',
  instructions: '',
});
const lead = role('game_planner', '수석 게임 기획');
const ux = role('ux_designer', 'UI·UX 디자인');
const art = role('art_director', '아트 디렉터');
const qa = role('qa_reviewer', '독립 QA');
const marketing = role('marketing_lead', '마케팅');
const roles = [lead, role('audio_director', '사운드·연출'), art, qa, marketing, ux];
const resolve = (text: string, roster = roles) => resolveDelegation(text, roster, [lead.id]);

test('누구와 대화하든 게임 화면 캡처는 UI·UX 담당자에게 맡긴다', () => {
  for (const text of [
    '디자인팀에 부탁해서 게임화면 전부 캡쳐해줘',
    '그냥지금껄로할게 디자인팀에 부탁해서 지금디자인한 게임화면들 전부캡쳐해서줘바',
    '디자인 팀한테 부탁해서 게임 화면 전부 캡처해 주세요!',
    '디자인팀 시켜서 스크린샷 찍어서 나한테 보고해줘',
    '디자이너에게 전투 화면 스샷을 찍어 달라고 해줘',
    '디자인팀에 나머지 게임화면도 캡쳐해달라고 요청해줘',
    'UI / UX 디자인 담당자에게 시작 화면 캡처 부탁드립니다.',
    '게임 화면 전부 캡처해 줄래?',
    '상점 화면을 찍어 줄 수 있어?',
  ]) {
    assert.deepEqual(resolve(text), { kind: 'task', role: ux, capture: true, images: true }, text);
  }
});

test('지명한 부서와 직원을 존중하고 이미지 결과와 일반 업무를 구별한다', () => {
  const artist = role('jina', '지나');
  const poster = role('poster', '홍보팀');
  const roster = [...roles, artist, poster];
  for (const [text, owner, capture, images] of [
    ['QA팀에 부탁해서 튜토리얼 오류 재현해줘', qa, false, false],
    ['QA팀에게 테스트 부탁해서 결과 알려줘', qa, false, false],
    ['마케팅팀에 카피 테스트 부탁해', marketing, false, false],
    ['QA팀에 캡처 버튼 오류 확인을 맡겨줘', qa, false, false],
    ['QA한테 부탁해서 실패한 화면을 캡처해줘', qa, true, true],
    ['마케팅 팀에 스토어 문구 3개 작성해 달라고 부탁해', marketing, false, false],
    ['마케팅팀에 광고 문장 세 개 제안해줘', marketing, false, false],
    ['아트 디렉터님께 게임 화면 캡처를 요청해 주세요', art, true, true],
    ['디자인팀에 홍보 배너 시안 작업을 맡겨줘', ux, false, true],
    ['홍보팀에 포스터 만들어달라고 해줘', poster, false, true],
    ['그럼 지나한테 부탁해서 게임화면 전부 캡쳐해줘', artist, true, true],
    ['@지나 게임화면 전부 캡쳐해줘', artist, true, true],
  ] as const) {
    assert.deepEqual(resolve(text, roster), { kind: 'task', role: owner, capture, images }, text);
  }
});

test('지명한 담당자가 없거나 여러 명일 때 대화 상대나 다른 직군으로 넘기지 않는다', () => {
  const others = [lead, qa];
  assert.equal(resolve('디자인팀에 게임 화면 캡처해줘', others)?.kind, 'clarify');
  assert.deepEqual(resolve('게임 화면 캡처해줘', others), {
    kind: 'task',
    role: lead,
    capture: true,
    images: true,
  });
  const designers = [...others, role('a', '앱 디자이너'), role('b', '웹 디자이너')];
  assert.equal(resolve('디자인팀에 게임 화면 캡처해줘', designers)?.kind, 'clarify');
  const custom = role('custom', 'UI·UX 디자인');
  assert.deepEqual(resolve('디자인팀에 게임 화면 캡처해줘', [lead, art, custom]), {
    kind: 'task',
    role: custom,
    capture: true,
    images: true,
  });
  for (const text of [
    '영상팀에 게임 캡처 부탁해',
    '은하에게 부탁해서 게임 화면 전부 캡처해줘',
    'QA팀과 디자인팀에 화면 확인을 맡겨줘',
    '디자인팀에 캡처 맡기고 마케팅팀한테 소개글 작성해줘',
  ])
    assert.equal(resolve(text)?.kind, 'clarify', text);
});

test('질문, 인용문, 부정, 일반 대화에서 실행 권한을 요청하지 않는다', () => {
  for (const text of [
    '디자인팀에 부탁해서 게임화면 전부 캡쳐해줘 하면 알아서 돼?',
    '“디자인팀에 게임 화면 캡처해줘”라고 하면 돼?',
    '디자인팀에 스크린샷 찍어줘라고 말했어',
    '디자인팀에 캡처해달라고 했는데 진행 상황 정리해줘',
    '디자인팀에 부탁했던 스샷이 어디 있는지 알려줘',
    'QA팀에 대해서 이야기해줘',
    '스크린샷을 보고 평가해줘',
    '게임 화면 캡처해줘 이 문장 번역해줘',
    '게임 화면 캡처 방법만 설명해 줘',
    '디자인팀에 시키지 말고 화면 캡처하는 법만 가르쳐줘',
    '화면 캡처는 안 해도 돼. 일단 의견을 줘',
    '디자인팀에 캡처를 맡길까?',
    '디자인팀에서 받은 스크린샷 보고 의견을 말해줘',
    '캡처 말고 대화만 해줘',
    '디자인팀에 게임 화면 캡처를 맡기지 말아 줘',
    '게임 화면 캡처는 아직 하지 말아 주세요',
    '게임 화면 캡처 기능이 고장났는지 살펴봐줘',
    '이동 방식을 검토해 줘',
    '지금 읽기 전용이야?',
  ])
    assert.equal(resolve(text), null, text);
});

test('소스 반영, 외부 연락, 실기기와 개인정보 관련 요청은 자동 배정하지 않는다', () => {
  for (const text of [
    'QA팀에 부탁해서 커밋하고 푸시해줘',
    '개발팀에 부탁해서 소스 머지해줘',
    '디자인팀에 스크린샷 파일 삭제해줘',
    '디자인팀에 캡쳐 부탁해서 내 메일로 보내 줘',
    '마케팅팀에 부탁해서 디스코드로 이미지를 전송해줘',
    '디자인팀에 부탁해서 연결한 휴대폰 게임화면 캡처해줘',
    '내 화면 캡처해줘',
    '게임 계정 화면 스샷 찍어줘',
  ])
    assert.equal(resolve(text), null, text);
});
