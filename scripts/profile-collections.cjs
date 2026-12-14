// Run from the repository root with node --expose-gc scripts/profile-collections.cjs before|after.
// Synthetic JS retention only. Run each sample in a fresh process.
// The baseline requires the integration commit in the local Git history.
if (!global.gc || !['before', 'after'].includes(process.argv[2]))
  throw Error('Expected --expose-gc and before or after');
const ts = require('typescript'),
  fs = require('fs'),
  {execFileSync} = require('child_process');
const file = 'src/services/jellyfin/collections.ts';
const src =
  process.argv[2] === 'before'
    ? execFileSync(
        'git',
        ['show', '74e0bd96023786a8f6ffbfdc1d3b048dba09f4e4:' + file],
        {encoding: 'utf8'},
      )
    : fs.readFileSync(file, 'utf8');
let base,
  calls = 0,
  last;
const services = {
  normalizeServerUrl: (s) => s,
  buildUrl: (a, b, params) => params,
  getAuthHeaders: () => ({}),
  onMemoryTrim: () => {},
  getJson: async (params) => {
    calls++;
    if (!params.ParentId)
      return {Items: Array.from({length: 500}, (_, i) => ({Id: String(i)}))};
    if (params.ParentId === '496') {
      global.gc();
      last = process.memoryUsage().heapUsed - base;
    }
    return {
      Items: Array.from({length: 100}, (_, i) => ({
        Id: params.ParentId + '-' + i,
        Type: 'Movie',
        Name: 'Sample title ' + i,
        Overview: 'Description for sample ' + i + ' from ' + params.ParentId,
      })),
    };
  },
};
const api = {};
new Function(
  'require',
  'exports',
  ts.transpileModule(src, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
    },
  }).outputText,
)(() => services, api);
async function run() {
  global.gc();
  base = process.memoryUsage().heapUsed;
  await api.nextInCollection(
    'http://example.invalid',
    'test',
    'user',
    'absent',
  );
  global.gc();
  console.log(
    process.argv[2],
    calls,
    'heap bytes before last batch',
    last,
    'after completion',
    process.memoryUsage().heapUsed - base,
  );
}
run();
