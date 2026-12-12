import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { CONNECTED_JOB, selectConnectedRun, verifyConnectedJobs } from '../connected-gate.mjs';
const sha = 'a'.repeat(40);
const passed = { id: 1, head_sha: sha, event: 'push', head_branch: 'main', path: '.github/workflows/connected-browser.yml', head_repository: { full_name: 'baraabd/HighStyle' }, status: 'completed', conclusion: 'success' };
test('connected release gate accepts only a successful exact-main run and executed job', () => {
  assert.equal(selectConnectedRun({ workflow_runs: [passed] }, sha), passed);
  verifyConnectedJobs({ jobs: [{ name: CONNECTED_JOB, status: 'completed', conclusion: 'success' }] });
});
test('connected release gate rejects foreign, stale, PR, skipped and incomplete evidence', () => {
  for (const change of [{ head_sha: 'b'.repeat(40) }, { event: 'pull_request' }, { head_branch: 'feature' }, { head_repository: { full_name: 'other/repo' } }, { status: 'in_progress' }, { conclusion: 'skipped' }, { conclusion: 'failure' }, { path: '.github/workflows/other.yml' }]) assert.throws(() => selectConnectedRun({ workflow_runs: [{ ...passed, ...change }] }, sha));
  assert.throws(() => selectConnectedRun({}, sha));
  for (const conclusion of ['skipped', 'failure', null]) assert.throws(() => verifyConnectedJobs({ jobs: [{ name: CONNECTED_JOB, status: 'completed', conclusion }] }));
  assert.throws(() => verifyConnectedJobs({ jobs: [] }));
});
test('a newer failed connected run cannot fall back to an older passing one', () => {
  assert.throws(() => selectConnectedRun({ workflow_runs: [passed, { ...passed, id: 2, conclusion: 'failure' }] }, sha));
});
test('production verification requires connected acceptance without replacing hosted payment gates', async () => {
  const source = await readFile(new URL('../check-production-gates.mjs', import.meta.url), 'utf8');
  assert.match(source, /verifyMainProtection\(branch, protection, sha\)/);
  const protection = await readFile(new URL('../main-protection.mjs', import.meta.url), 'utf8');
  assert.match(protection, /REQUIRED_MAIN_CHECKS, CONNECTED_JOB/);
  assert.match(source, /verifyConnectedJobs\(await github/);
  assert.ok(source.indexOf('verifyConnectedJobs(await github') < source.indexOf('const accepted = await github'));
  assert.match(source, /acceptedCommit.tree\?\.sha !== sourceTree/);
  assert.match(source, /hosted-acceptance.yml/);
});
