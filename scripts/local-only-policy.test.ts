import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const workflows = readdirSync(new URL('.github/workflows/', root))
  .filter(name => /\.ya?ml$/.test(name)).sort();
assert.ok(workflows.length > 0, 'Retain the workflows for an explicitly reviewed future restart.');

for (const name of workflows) {
  test(`${name}: cloud execution requires manual dispatch`, () => {
    const source = readFileSync(new URL(`.github/workflows/${name}`, root), 'utf8');
    // Intentionally require the repository's simple, auditable block syntax.
    // Unknown/inline/aliased trigger forms fail rather than bypass this safeguard.
    assert.equal((source.match(/^(?:on|'on'|"on")\s*:/gm) || []).length, 1);
    const block = source.match(/^on:\r?\n((?:(?:[ \t]+[^\n]*|)[\r]?\n)*)/m)?.[1];
    assert.ok(block, `${name}: expected an explicit on: block`);
    const events = [...block.matchAll(/^  ([A-Za-z_][\w-]*):/gm)].map(match => match[1]);
    assert.deepEqual(events, ['workflow_dispatch'], `${name}: automatic triggers are paused`);
    assert.doesNotMatch(block, /\t|[&*][A-Za-z_]/, 'Do not hide triggers behind YAML aliases');
    assert.match(source, /^jobs:\s*$/m, 'Do not replace real validation with an empty success job');
  });
}

test('database tests and offline tools share one pinned MongoDB 8 image', () => {
  const image = readFileSync(new URL('.mongo-image', root), 'utf8').trim();
  assert.match(image, /^mongo:8\.\d+\.\d+@sha256:[a-f0-9]{64}$/);
  for (const [file, count] of [['connected-browser', 1], ['security-validation', 2], ['source-provenance', 1]] as const) {
    const yaml = readFileSync(new URL(`.github/workflows/${file}.yml`, root), 'utf8');
    const commands = yaml.split(/\r?\n/).filter(line => /^\s*docker (run|create)\b/.test(line));
    assert.equal(commands.length, count, file);
    for (const command of commands) assert.ok(command.includes('"$(cat .mongo-image)"'), file);
  }
});

for (const path of ['vercel.json', 'frontend/vercel.json', 'backend/vercel.json', 'API/vercel.json']) {
  test(`${path}: Git auto-deploy is disabled`, () => {
    const configuration = JSON.parse(readFileSync(new URL(path, root), 'utf8'));
    assert.equal(configuration.git?.deploymentEnabled, false);
  });
}

test('local verification retains tests and both application builds, not deployment commands', () => {
  const { scripts } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
  assert.equal(scripts['verify:local:tests'],
    'npm run test:policy && npm run test:local && npm run test:api && npm run test:store && npm run test:release');
  assert.equal(scripts['verify:local'],
    'npm run typecheck && npm run verify:local:tests && npm run build:admin && npm run build:store');
  assert.equal(scripts['test:policy'], 'node --experimental-strip-types --test scripts/local-only-policy.test.ts');
  assert.equal(scripts['test:api'], 'npm test --prefix API');
  assert.equal(scripts['test:store'], 'npm test --prefix frontend');
  assert.equal(scripts['test:release'], 'node --experimental-strip-types --test scripts/release/test/*.test.ts');
  assert.equal(scripts['build:admin'], 'npm run build --prefix backend');
  assert.equal(scripts['build:store'], 'npm run build --prefix frontend');
  for (const app of ['backend', 'frontend']) {
    const manifest = JSON.parse(readFileSync(new URL(`${app}/package.json`, root), 'utf8'));
    assert.equal(manifest.scripts.build, app === 'backend'
      ? 'npm test && next build --webpack'
      : 'next build --webpack');
    assert.ok(!manifest.scripts.prebuild && !manifest.scripts.postbuild,
      `${app}: review build lifecycle hooks before adding hooks`);
  }
});

test('hosted payment safety gates remain fail-closed while their trigger is paused', () => {
  const source = readFileSync(new URL('.github/workflows/hosted-acceptance.yml', root), 'utf8');
  assert.match(source, /process\.env\.ACCEPTANCE_RESULT !== 'success'/);
  assert.match(source, /process\.env\.ACCEPTANCE_MODE !== 'full'/);
  assert.ok(source.includes('node --experimental-strip-types scripts/release/workflow.ts staging'));
  const checks = readFileSync(new URL('./release/workflow.ts', import.meta.url), 'utf8');
  assert.match(checks, /verifyProtectedEnvironment\(githubClient\(\), 'staging'\)/);
  assert.doesNotMatch(source, /continue-on-error:\s*true/);
});
