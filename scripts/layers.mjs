import { parseSync } from 'oxc-parser';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isBuiltin } from 'node:module';
const graph = {
  desktop: ['engine', 'workspace', 'contracts'],
  renderer: ['office', 'collaboration', 'contracts'],
  collaboration: ['office', 'contracts'],
  office: ['contracts'],
  engine: ['agents', 'workspace', 'contracts'],
  workspace: ['contracts'],
  agents: ['contracts'],
  contracts: [],
};
export function boundary(from, target) {
  if (
    !graph[from] ||
    !target ||
    target.includes('\\') ||
    target.split('/').includes('..') ||
    target.startsWith('/')
  )
    return false;
  if (target.startsWith('./')) return true;
  if (target.startsWith('@studio/'))
    return (
      graph[from].includes(target.split('/')[1]) &&
      (target.split('/').length === 2 || target === '@studio/office/tree')
    );
  if (target === 'diff') return from === 'contracts';
  if (target === 'three') return from === 'office';
  if (target === 'electron' || target.startsWith('electron/')) return from === 'desktop';
  if (isBuiltin(target)) return ['desktop', 'agents', 'engine', 'workspace'].includes(from);
  return ['renderer', 'collaboration', 'office'].includes(from)
    ? ['lucide-react', 'react', 'react-dom/client', 'react-markdown'].includes(target)
    : from === 'agents' && target === 'smol-toml';
}
export function violations(layer, name, source) {
  const parsed = parseSync(name, source);
  const problems = parsed.errors.map((e) => e.message);
  function inspect(n) {
    if (!n || typeof n !== 'object') return;
    const arg =
      n.type === 'CallExpression' && n.callee?.name === 'require'
        ? n.arguments[0]
        : [
              'ImportDeclaration',
              'ExportAllDeclaration',
              'ExportNamedDeclaration',
              'ImportExpression',
            ].includes(n.type)
          ? n.source
          : null;
    if (arg && !boundary(layer, arg.value)) problems.push(layer + ' → ' + (arg.value || '동적 경로'));
    for (const o of Object.values(n)) if (o && typeof o === 'object') inspect(o);
  }
  inspect(parsed.program);
  return problems;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let count = 0;
  for (const base of ['apps', 'packages']) {
    for (const layer of readdirSync(base)) {
      if (layer.startsWith('.')) continue;
      if (!graph[layer]) throw Error('소속을 지정하세요. ' + layer);
      const dir = join(base, layer);
      const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
      for (const dep of Object.keys(pkg.dependencies || {})) {
        if (!boundary(layer, dep === 'react-dom' ? 'react-dom/client' : dep))
          throw Error('허용되지 않은 의존성 ' + layer + ' → ' + dep);
      }
      for (const name of readdirSync(dir, { recursive: true })) {
        if (!/\.[mc]?[jt]sx?$/.test(name) || name.includes('node_modules')) continue;
        const file = join(dir, name);
        for (const msg of violations(layer, name, readFileSync(file, 'utf8'))) {
          console.error(file, msg);
          process.exitCode = 1;
        }
        count++;
      }
    }
  }
  if (!process.exitCode)
    console.log(
      '모듈 경계 검사 통과 · ' + Object.keys(graph).length + '개 워크스페이스 · ' + count + '개 소스',
    );
}
