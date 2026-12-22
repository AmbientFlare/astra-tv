// Generated build input; never print operator values or copy them into Git.
//
// Every release carries the collector endpoint and token so telemetry can be
// armed on a device with the passphrase; it stays inert until then. A build
// that skips this step ships blanks, and the passphrase then appears to do
// nothing, so the operator file is found without anyone remembering to export
// anything: ASTRA_TELEMETRY_CONFIG (JSON), then ASTRA_TELEMETRY_ENV, then an
// untracked .telemetry.env beside package.json (a symlink to the real file is
// the usual arrangement — the secret must never live in the repo).
const fs = require('fs');
const path = require('path');
const source = process.env.ASTRA_TELEMETRY_CONFIG;
const localEnv = path.join(__dirname, '../.telemetry.env');
const envFile =
  process.env.ASTRA_TELEMETRY_ENV ??
  (fs.existsSync(localEnv) ? localEnv : undefined);
let config = {endpoint: '', token: ''};
const validationBuild = process.env.ASTRA_VALIDATION_BUILD;
const localBuild = process.env.ASTRA_LOCAL_DIAGNOSTICS_BUILD;
if (localBuild) {
  if (!/^\d{10}$/.test(localBuild) || validationBuild || source || process.env.ASTRA_TELEMETRY_ENV) {
    throw new Error('Local diagnostics require a ten-digit build and no other capture mode');
  }
  config = {endpoint: '', token: '', validationBuild: localBuild, localOnly: true};
} else if (validationBuild) {
  const manifest = fs.readFileSync(path.join(__dirname, '../manifest.toml'), 'utf8');
  const port = Number(process.env.ASTRA_VALIDATION_PORT);
  const sampleSeconds = Number(process.env.ASTRA_VALIDATION_SECONDS ?? 15);
  if (!Number.isInteger(sampleSeconds) || sampleSeconds < 5 || sampleSeconds > 300) {
    throw new Error('Validation sample interval must be 5 to 300 seconds');
  }
  if (!/^\d{10}$/.test(validationBuild) || !Number.isInteger(port) ||
      port < 1024 || port > 65535 ||
      require('../app.json').name !== 'com.astra.validation.main' ||
      !/^id = "com\.astra\.validation"$/m.test(manifest) ||
      !/^id = "com\.astra\.validation\.main"$/m.test(manifest)) {
    throw new Error('Validation requires isolated package identity, build and loopback port');
  }
  config = {endpoint: `http://127.0.0.1:${port}/ingest`, token: '', validationBuild, sampleSeconds};
} else if (envFile) {
  const content = fs.readFileSync(envFile, 'utf8');
  const read = (name) => {
    const match = content.match(new RegExp('^' + name + '=(.+)$', 'm'));
    return match ? match[1].trim().replace(/^['"]|['"]$/g, '') : undefined;
  };
  const token = read('ASTRA_TELEMETRY_TOKEN');
  const endpoint = process.env.ASTRA_TELEMETRY_ENDPOINT ?? read('ASTRA_TELEMETRY_ENDPOINT');
  if (!token || !endpoint) throw new Error('Missing operator token or endpoint');
  config = {endpoint, token};
  const url = new URL(config.endpoint);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Invalid operator configuration');
}
if (source && !validationBuild) {
  const input = JSON.parse(fs.readFileSync(source, 'utf8'));
  const url = new URL(input.endpoint);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      typeof input.token !== 'string' || !input.token.trim()) {
    throw new Error('Invalid telemetry operator configuration');
  }
  config = {endpoint: input.endpoint, token: input.token};
}
const target = path.join(__dirname, '../src/services/telemetry/operator.generated.ts');
fs.mkdirSync(path.dirname(target), {recursive: true});
fs.writeFileSync(target, '// Generated; do not commit. Default configuration sends nothing.\nexport default ' + JSON.stringify(config) + ';\n', {mode: 0o600});
console.log(localBuild ? 'Local device diagnostics only.' : validationBuild ? 'Isolated validation diagnostics enabled on loopback.' : config.endpoint ? 'Telemetry operator configuration embedded (inert until armed on device).' : 'No telemetry operator configuration found; this build can never be armed.');
