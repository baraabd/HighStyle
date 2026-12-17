import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const yaml = readFileSync(new URL('../../../.github/workflows/hosted-acceptance.yml', import.meta.url), 'utf8');
const acceptance = yaml.split('\n  acceptance:\n')[1]?.split('\n  full-purchase-gate:\n')[0] || '';
const gate = yaml.split('\n  full-purchase-gate:\n')[1] || '';
assert.ok(acceptance.includes('node --experimental-strip-types scripts/release/hosted-configuration.ts'));
const script = fileURLToPath(new URL('../hosted-configuration.ts', import.meta.url));
const ready = {
  GITHUB_EVENT_NAME: 'push', HOSTED_ACCEPTANCE_ENABLED: 'true', ACCEPTANCE_MODE: 'full',
  STAGING_API_ORIGIN: 'https://staging-api.example.com',
  STAGING_STOREFRONT_ORIGIN: 'https://staging-web.example.com',
  STAGING_SMTP_API_ORIGIN: 'https://staging-mail.example.com',
  HAS_RELEASE_GUARD_TOKEN: 'true', HAS_STAGING_STRIPE_SECRET_KEY: 'true',
  HAS_STAGING_STRIPE_WEBHOOK_SECRET: 'true', HAS_STAGING_MONGODB_URI: 'true',
};
function execute(overrides = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'highstyle-hosted-config-'));
  const summaryPath = join(directory, 'summary.md');
  try {
    const result = spawnSync(process.execPath, ['--experimental-strip-types', script], {
      env: { ...ready, ...overrides, GITHUB_STEP_SUMMARY: summaryPath }, encoding: 'utf8', timeout: 5000,
    });
    assert.ifError(result.error);
    return { ...result, summary: readFileSync(summaryPath, 'utf8') };
  } finally { rmSync(directory, { recursive: true, force: true }); }
}

test('environment opt-in is evaluated inside staging, not in the job condition', () => {
  const jobIf = acceptance.split('    runs-on:')[0];
  assert.doesNotMatch(jobIf, /vars\.|HOSTED_ACCEPTANCE_ENABLED/);
  assert.match(jobIf, /github\.repository == 'baraabd\/HighStyle'/);
  assert.match(jobIf, /refs\/heads\/main/);
  assert.match(jobIf, /refs\/heads\/migration\/highstyle-staging-20261202/);
  assert.match(acceptance, /environment: staging/);
  assert.match(acceptance, /HOSTED_ACCEPTANCE_ENABLED: \$\{\{ vars\.HIGHSTYLE_HOSTED_ACCEPTANCE_ENABLED \}\}/);
});
test('diagnostics receive secret-presence booleans only and run before provider dependencies', () => {
  const configuration = acceptance.split('      - name: Validate protected staging acceptance configuration')[1]?.split('      - name: Verify exact reviewed commit and staging secret protection')[0] || '';
  assert.match(configuration, /HAS_RELEASE_GUARD_TOKEN: \$\{\{ secrets\.RELEASE_GUARD_TOKEN != '' \}\}/);
  const references = [...configuration.matchAll(/\$\{\{\s*secrets\.([^}]+)\}\}/g)];
  assert.equal(references.length, 4);
  for (const reference of references) assert.match(reference[1], /!= ''\s*$/);
  assert.ok(acceptance.indexOf('Validate protected staging acceptance configuration') < acceptance.indexOf('Install reviewed API and browser test dependencies'));
  assert.ok(acceptance.indexOf('Verify exact reviewed commit and staging secret protection') < acceptance.indexOf('Install reviewed API and browser test dependencies'));
  assert.ok(acceptance.includes('node --experimental-strip-types scripts/release/workflow.ts staging'));
  const checks = readFileSync(new URL('../workflow.ts', import.meta.url), 'utf8');
  assert.match(checks, /verifyProtectedEnvironment\(githubClient\(\), 'staging'\)/);
  assert.doesNotMatch(acceptance, /continue-on-error:/);
});
test('complete configuration passes without claiming purchase acceptance', () => {
  const result = execute();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.summary, /not purchase evidence/);
});
for (const value of ['', 'false', 'TRUE', ' true ']) {
  test(`push without exact explicit opt-in fails: ${JSON.stringify(value)}`, () => {
    const result = execute({ HOSTED_ACCEPTANCE_ENABLED: value });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /HIGHSTYLE_HOSTED_ACCEPTANCE_ENABLED=true/);
    assert.match(result.summary, /No checkout acceptance or merge approval/);
  });
}
test('manual dispatch preserves its existing explicit opt-in behavior', () => {
  assert.equal(execute({ GITHUB_EVENT_NAME: 'workflow_dispatch', HOSTED_ACCEPTANCE_ENABLED: '' }).status, 0);
});
for (const name of ['STAGING_API_ORIGIN', 'STAGING_STOREFRONT_ORIGIN', 'STAGING_SMTP_API_ORIGIN']) {
  test(`missing variable fails with its name only: ${name}`, () => {
    const result = execute({ [name]: '  ' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, new RegExp(`Missing staging variable: ${name}`));
  });
}
for (const name of ['RELEASE_GUARD_TOKEN', 'STAGING_STRIPE_SECRET_KEY', 'STAGING_STRIPE_WEBHOOK_SECRET', 'STAGING_MONGODB_URI']) {
  test(`missing protected secret fails with its name only: ${name}`, () => {
    const result = execute({ [`HAS_${name}`]: 'false' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, new RegExp(`Missing protected staging secret: ${name}`));
  });
}
test('reports all missing configuration without leaking input values', () => {
  const sentinel = 'PRIVATE_SENTINEL_DO_NOT_LOG';
  const result = execute({
    HOSTED_ACCEPTANCE_ENABLED: sentinel, STAGING_API_ORIGIN: '', STAGING_STOREFRONT_ORIGIN: '', STAGING_SMTP_API_ORIGIN: '',
    HAS_RELEASE_GUARD_TOKEN: sentinel, HAS_STAGING_STRIPE_SECRET_KEY: sentinel,
    HAS_STAGING_STRIPE_WEBHOOK_SECRET: sentinel, HAS_STAGING_MONGODB_URI: sentinel,
  });
  assert.equal(result.status, 1);
  assert.equal((result.stderr.match(/::error title=/g) || []).length, 8);
  assert.doesNotMatch(result.stdout + result.stderr + result.summary, new RegExp(sentinel));
});
test('browser smoke does not require payment secrets but cannot unlock the purchase gate', () => {
  const result = execute({
    GITHUB_EVENT_NAME: 'workflow_dispatch', ACCEPTANCE_MODE: 'browser-smoke', HOSTED_ACCEPTANCE_ENABLED: '',
    STAGING_SMTP_API_ORIGIN: '', HAS_STAGING_STRIPE_SECRET_KEY: '', HAS_STAGING_STRIPE_WEBHOOK_SECRET: '', HAS_STAGING_MONGODB_URI: '',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(gate, /if: always\(\)/);
  assert.match(gate, /process\.env\.ACCEPTANCE_RESULT !== 'success'/);
  assert.match(gate, /process\.env\.ACCEPTANCE_MODE !== 'full'/);
  const command = gate.match(/node --experimental-strip-types --input-type=module-typescript -e "([^"\n]+)"/)?.[1];
  assert.ok(command);
  for (const [result, mode] of [['success', 'browser-smoke'], ['skipped', 'full'], ['failure', 'full'], ['cancelled', 'full']]) {
    assert.equal(spawnSync(process.execPath, ['--experimental-strip-types', '--input-type=module-typescript', '-e', command], { env: { ACCEPTANCE_RESULT: result, ACCEPTANCE_MODE: mode } }).status, 1);
  }
  assert.equal(spawnSync(process.execPath, ['--experimental-strip-types', '--input-type=module-typescript', '-e', command], { env: { ACCEPTANCE_RESULT: 'success', ACCEPTANCE_MODE: 'full' } }).status, 0);
});
test('unsupported modes and triggers fail closed', () => {
  assert.equal(execute({ ACCEPTANCE_MODE: 'unknown' }).status, 1);
  assert.equal(execute({ GITHUB_EVENT_NAME: 'pull_request' }).status, 1);
});

test('workflow checks bind exact source, CLI versions and HTTPS Vercel artifact hosts', () => {
  const file = fileURLToPath(new URL('../workflow.ts', import.meta.url));
  const run = (step: string, env: NodeJS.ProcessEnv) =>
    spawnSync(process.execPath, ['--experimental-strip-types', file, step], { env, encoding: 'utf8', timeout: 5000 });
  assert.match(run('staging', { RELEASE_SHA: 'a'.repeat(40), GITHUB_SHA: 'b'.repeat(40) }).stderr, /differs/);
  assert.equal(run('preview', { DEPLOYMENT_URL: 'https://candidate.vercel.app' }).status, 0);
  for (const url of ['http://candidate.vercel.app', 'https://vercel.app.ex.invalid', 'https://candidate.vercel.app/redirect']) {
    assert.equal(run('preview', { DEPLOYMENT_URL: url }).status, 1);
  }
  assert.equal(run('versions', { VERCEL_CLI_VERSION: '4.3.2', RAILWAY_CLI_VERSION: '1.2.3' }).status, 0);
  assert.equal(run('versions', { VERCEL_CLI_VERSION: 'latest', RAILWAY_CLI_VERSION: '1.2.3' }).status, 1);
  assert.equal(run('unknown', {}).status, 1);
});
