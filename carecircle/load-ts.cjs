const fs = require('fs');
const path = require('path');
const Module = require('module');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');

const ALIASES = [
  ['@gitroom/backend/', 'apps/backend/src/'],
  ['@gitroom/frontend/', 'apps/frontend/src/'],
  ['@gitroom/helpers/', 'libraries/helpers/src/'],
  ['@gitroom/nestjs-libraries/', 'libraries/nestjs-libraries/src/'],
  ['@gitroom/react/', 'libraries/react-shared-libraries/src/'],
  ['@gitroom/plugins/', 'libraries/plugins/src/'],
  ['@gitroom/orchestrator/', 'apps/orchestrator/src/'],
];

function resolveAlias(request) {
  for (const [prefix, target] of ALIASES) {
    if (request.startsWith(prefix)) {
      return path.join(ROOT, target, request.slice(prefix.length));
    }
  }
  return request;
}

function resolveTs(request, parent) {
  const mapped = resolveAlias(request);
  const candidates = [];
  if (path.isAbsolute(mapped)) {
    candidates.push(mapped, `${mapped}.ts`, `${mapped}.js`, path.join(mapped, 'index.ts'));
  } else if (mapped.startsWith('.')) {
    const base = path.resolve(path.dirname(parent), mapped);
    candidates.push(base, `${base}.ts`, `${base}.js`, path.join(base, 'index.ts'));
  }
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  const resolved = resolveTs(request, parent && parent.filename ? parent.filename : ROOT);
  if (resolved) {
    return resolved;
  }
  return originalResolve.call(this, request, parent, isMain, options);
};

require.extensions['.ts'] = function (module, filename) {
  const source = fs.readFileSync(filename, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      esModuleInterop: true,
      experimentalDecorators: true,
      emitDecoratorMetadata: true,
    },
    fileName: filename,
  });
  module._compile(outputText, filename);
};
