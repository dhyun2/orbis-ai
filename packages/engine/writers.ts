import type { RoleDefinition } from '@studio/agents';
import type { Registration, EngineProject } from './domain.ts';
import { existsSync, mkdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, parse } from 'node:path';
import { check } from '@studio/contracts';
import { gameRoot } from '@studio/workspace';

const team = [
  {
    id: 'novelist',
    name: '소설 작가',
    scope: '원고',
    description: '장면의 시점과 인물의 목소리를 살려 초고와 개고안을 씁니다.',
    instructions:
      '요청받은 회차만 다룬다. 직접 작성한 초고와 작가가 제공한 문장을 구분해 보고한다. 기존 원고의 수정은 명시적으로 요청받은 경우에만 진행한다.',
  },
  {
    id: 'lore_editor',
    name: '세계관 편집자',
    scope: '설정',
    description: '인물 관계, 사건 순서와 세계의 규칙을 대조합니다.',
    instructions:
      '설정마다 근거와 적용 회차를 남긴다. 작가가 확정한 설정과 새로 제안한 내용을 구분하고, 충돌은 임의로 해소하지 말고 질문으로 남긴다.',
  },
  {
    id: 'copy_editor',
    name: '교정 담당',
    description: '맞춤법, 시점 혼선과 문장 호흡을 살핍니다.',
    instructions:
      '작가의 문체와 대사의 의도를 보존한다. 위치, 문제, 수정 제안을 짝지어 보고하고 원고는 직접 수정하지 않는다.',
  },
  {
    id: 'first_reader',
    name: '첫 독자',
    description: '처음 읽는 관점에서 몰입한 지점과 이해하기 어려운 장면을 짚습니다.',
    instructions:
      '요청한 원고만 순서대로 읽는다. 설정집이나 뒷이야기를 미리 확인하지 않는다. 기대가 바뀐 대목과 다음 회차를 읽고 싶은 이유를 솔직하게 전한다.',
  },
];

const boundary =
  '현재 작업 폴더 안의 자료와 의뢰인이 제공한 내용만 사용한다. 다른 프로젝트를 열거나 원고를 외부에 게시하지 않는다.';
const guide = `# 작가실

${boundary}

- 원고 폴더는 소설 작가가, 설정 폴더는 세계관 편집자가 맡는다.
- 총괄 편집장, 교정 담당, 첫 독자는 검토 의견을 보고한다.
- 원고와 설정의 최종 채택은 디렉터가 결정한다.
- AI가 제안한 표현과 원작자가 직접 쓴 부분을 구분한다. 출처를 모르면 확인이 필요하다고 표시한다.
`;

// Never place a new workspace inside the enclosing checkout, even when the
// source was registered from a subfolder. Skip existing files and links.
function reserve(source: EngineProject, projects: EngineProject[]) {
  let base = dirname(source.path);
  const root = parse(base).root;
  for (let path = base; path !== root; path = dirname(path)) {
    if (projects.some((p) => p.path === path) || existsSync(join(path, '.git')) || gameRoot({ path }))
      base = dirname(path);
  }
  check(base !== root && realpathSync(base) === base, '독립된 작가실을 만들 상위 폴더가 없습니다.');
  for (let index = 1; index <= 100; index++) {
    const path = join(base, index === 1 ? 'novel' : 'novel-' + index);
    if (projects.some((p) => p.path === path)) continue;
    try {
      mkdirSync(path, { mode: 0o700 });
      return path;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
  check(false, '사용할 수 있는 작가실 폴더 이름이 없습니다.');
}

export async function setupWriters(
  source: EngineProject,
  projects: EngineProject[],
  register: (data: Registration) => Promise<string>,
) {
  const path = reserve(source, projects);
  const original = statSync(path, { bigint: true });
  try {
    const agents = join(path, '.codex', 'agents');
    mkdirSync(agents, { recursive: true, mode: 0o700 });
    const write = (target: string, text: string) =>
      writeFileSync(target, text, { flag: 'wx', mode: 0o600 });
    write(join(path, 'AGENTS.md'), guide);
    for (const role of team) {
      if (role.scope) mkdirSync(join(path, role.scope), { mode: 0o700 });
      write(
        join(agents, role.id + '.toml'),
        [
          'name = ' + JSON.stringify(role.id),
          'description = ' + JSON.stringify(role.description),
          'sandbox_mode = ' + JSON.stringify(role.scope ? 'workspace-write' : 'read-only'),
          'developer_instructions = ' + JSON.stringify(boundary + ' ' + role.instructions),
          '',
        ].join('\n'),
      );
    }
    return await register({ path, name: '작가실' });
  } catch (error) {
    // Never clean a replacement directory or an existing project.
    const current = statSync(path, { bigint: true, throwIfNoEntry: false });
    if (current?.ino === original.ino && current.dev === original.dev && realpathSync(path) === path)
      rmSync(path, { recursive: true, force: true });
    throw error;
  }
}

export function writerRoster(roles: RoleDefinition[]) {
  const others = new Map(roles.map((r) => [r.id, r]));
  const staff = [{ id: 'producer', name: '총괄 편집장' }, ...team].map(({ id, name }) => {
    const role = others.get(id);
    check(role, '작가실의 .codex/agents 역할 파일을 확인하세요.');
    others.delete(id);
    if (id === 'producer')
      return {
        ...role,
        name,
        description: '회차별 편집 회의와 원고 검토를 총괄합니다.',
        instructions:
          boundary + ' 편집팀의 의견 중 합의점과 쟁점을 구분하고 작가에게 필요한 결정만 정리한다.',
      };
    return { ...role, name };
  });
  return [...staff, ...others.values()];
}

export const writerScopes = team.flatMap(({ id, scope }) => (scope ? [{ id, path: scope }] : []));
