import type { AgentResult } from '@studio/agents';
import type { AgentRole, EngineRun, EngineTask } from './domain.ts';
import type { ReportStore } from './report-store.ts';
interface Submission extends AgentResult {
  originalReport?: string;
  changedFiles?: string[];
  boundaryNote?: string;
}
export function viewerPrompt(role: AgentRole, write: boolean) {
  return [
    role.reportSpec && '## 이 직군의 보고서 양식\n' + role.reportSpec,
    '## 결과물 제출',
    write
      ? '의뢰한 산출물을 현재 작업 폴더에 실제 파일로 저장하고 아래 목록에 상대 경로를 기재한다. 다른 사람의 영역을 수정해야 한다면 해당 담당자에게 건넬 제안 파일을 본인 폴더에 준비하고 보고서에 이유를 적는다.'
      : '읽기 전용이다. 이미 있는 근거 파일이나 확인한 URL만 첨부한다.',
    '기존 경계와 권한을 지킨다. 실제 결과물이 있을 때만 한국어 본문 끝에 아래 형식의 JSON 코드 블록 하나를 붙인다. items는 최대 24건이다. image는 이미지, file은 원고·코드 등 작업 파일, link는 사용자가 열 수 있는 웹 주소다. path는 현재 폴더 기준이며 상위 경로나 비밀 파일은 사용할 수 없다. 로컬 개발 서버 주소는 실제 실행과 접속을 확인한 경우에만 적고 예시 주소를 복사하지 않는다. 파일을 외부로 업로드하지 않는다.',
    '```studio-report',
    '{"items":[{"type":"image","title":"시안","path":"preview.png","caption":"확인할 부분"},{"type":"file","title":"작업본","path":"draft.md"},{"type":"link","title":"실행 화면","url":"http://localhost:5173/"}]}',
    '```',
  ]
    .filter(Boolean)
    .join('\n');
}
export async function collectReport(
  store: ReportStore,
  t: EngineTask,
  run: EngineRun,
  root: string,
  result: Submission,
) {
  const text = result.originalReport ?? result.report;
  const files = result.changedFiles || [];
  const { body, items, warnings } = await store.capture({
    taskId: t.id,
    version: run.version,
    root,
    text,
    files,
  });
  run.items = items;
  run.warnings = warnings;
  run.report = (body || '결과물 ' + items.length + '건을 제출했습니다.') + (result.boundaryNote || '');
}
