import { parseSync, Visitor } from 'oxc-parser';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isBuiltin } from 'node:module';

// This file is the allow list for both package manifests and actual imports.
const graph: Record<string, readonly string[]> = {
  desktop: ['engine', 'workspace', 'contracts'],
  renderer: ['office', 'collaboration', 'contracts'],
  collaboration: ['office', 'contracts'],
  office: ['contracts'],
  engine: ['agents', 'workspace', 'contracts'],
  workspace: ['contracts'],
  agents: ['contracts'],
  contracts: [],
};
const ports: Record<string, readonly string[]> = {
  desktop: ['electron'],
  renderer: [
    'react',
    'react-dom/client',
    'lucide-react',
    'react-markdown',
    'zustand',
    'zustand/vanilla',
    'zustand/react/shallow',
    'web-vitals',
  ],
  office: ['react', 'lucide-react', 'three'],
  collaboration: ['react', 'lucide-react', 'react-markdown'],
  agents: ['smol-toml'],
  contracts: ['diff', 'zod', 'zod/mini'],
};
export function boundary(from: string, target: unknown) {
  if (
    !Object.hasOwn(graph, from) ||
    typeof target !== 'string' ||
    !target ||
    /[\\%?#]/.test(target) ||
    target.split('/').includes('..')
  )
    return false;
  if (target.startsWith('./')) return true;
  if (target.startsWith('@studio/')) {
    const [_, layer, ...rest] = target.split('/');
    return (
      graph[from].includes(layer) &&
      (!rest.length ||
        ['@studio/office/tree', '@studio/office/interiors', '@studio/contracts/ipc'].includes(target))
    );
  }
  if (isBuiltin(target)) return ['desktop', 'agents', 'engine', 'workspace'].includes(from);
  return !!ports[from]?.includes(target);
}
export function violations(
  layer: string,
  name: string,
  source: string,
  dependencies?: ReadonlySet<string>,
) {
  const parsed = parseSync(name, source);
  const problems = parsed.errors.map((e) => e.message);
  function inspect(target: unknown) {
    if (!boundary(layer, target) || typeof target !== 'string') {
      problems.push(layer + ' → ' + (target || '동적 경로'));
      return;
    }
    if (dependencies && !target.startsWith('./') && !isBuiltin(target)) {
      const dependency = target
        .split('/')
        .slice(0, target.startsWith('@') ? 2 : 1)
        .join('/');
      if (!dependencies.has(dependency)) problems.push('선언하지 않은 의존성 ' + dependency);
    }
  }
  new Visitor({
    ImportDeclaration: (n) => inspect(n.source.value),
    ExportAllDeclaration: (n) => inspect(n.source.value),
    ExportNamedDeclaration: (n) => {
      if (n.source) inspect(n.source.value);
    },
    TSImportType: (n) => inspect(n.source.value),
    TSExternalModuleReference: (n) => inspect(n.expression.value),
    ImportExpression: (n) => inspect(n.source.type === 'Literal' ? n.source.value : undefined),
    CallExpression(n) {
      if (n.callee.type === 'Identifier' && n.callee.name === 'require') {
        const arg = n.arguments[0];
        inspect(arg?.type === 'Literal' ? arg.value : undefined);
      }
    },
  }).visit(parsed.program);
  return problems;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let count = 0;
  for (const base of ['apps', 'packages']) {
    for (const layer of readdirSync(base)) {
      if (layer.startsWith('.')) continue;
      if (!Object.hasOwn(graph, layer)) throw Error('소속을 지정하세요. ' + layer);
      const dir = join(base, layer);
      const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
      const deps = new Set(Object.keys(pkg.dependencies || {}));
      for (const dep of deps)
        if (!boundary(layer, dep === 'react-dom' ? 'react-dom/client' : dep))
          throw Error('허용되지 않은 의존성 ' + layer + ' → ' + dep);
      // Electron is supplied by the executable, never bundled into an app.
      if (layer === 'desktop') deps.add('electron');
      for (const file of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
        if (file.includes('node_modules')) continue;
        if (/\.[cm]?jsx?$/.test(file)) throw Error('TypeScript 파일을 사용하세요. ' + file);
        if (!/\.[mc]?tsx?$/.test(file)) continue;
        const path = join(dir, file);
        for (const issue of violations(layer, file, readFileSync(path, 'utf8'), deps)) {
          console.error(path, issue);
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
