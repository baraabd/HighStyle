import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyMainProtection } from '../main-protection.ts';
import { REQUIRED_MAIN_CHECKS } from '../evidence.ts';
import { CONNECTED_JOB } from '../connected-gate.ts';
import { readFile } from 'node:fs/promises';

const sha = 'a'.repeat(40);
const branch = () => ({ name: 'main', commit: { sha }, protected: true });
function protection() {
  return {
    enforce_admins: { enabled: true },
    required_pull_request_reviews: {
      required_approving_review_count: 1, dismiss_stale_reviews: true, require_last_push_approval: true,
      bypass_pull_request_allowances: { users: [], teams: [], apps: [] },
    },
    required_status_checks: { strict: true, contexts: [...REQUIRED_MAIN_CHECKS, CONNECTED_JOB] },
    required_conversation_resolution: { enabled: true },
    allow_force_pushes: { enabled: false }, allow_deletions: { enabled: false },
  };
}

test('complete exact-main protection retains all original and connected requirements', () => {
  const result = verifyMainProtection(branch(), protection(), sha);
  assert.deepEqual(result.requiredChecks, [...REQUIRED_MAIN_CHECKS, CONNECTED_JOB]);
  assert.ok(result.requiredChecks.includes('Hosted purchase acceptance gate'));
});
for (const [label, value] of [['absent', undefined], ['null', null], ['zero', 0], ['negative', -1], ['string', '1'], ['fraction', 1.5], ['NaN', NaN], ['too large', 7]]) {
  test(`approval count fails closed when ${label}`, () => {
    const sample = protection(); Object.assign(sample.required_pull_request_reviews, {required_approving_review_count:value});
    assert.throws(() => verifyMainProtection(branch(), sample, sha), /independent review/);
  });
}
for (const field of ['enforce_admins', 'required_conversation_resolution', 'allow_force_pushes', 'allow_deletions']) {
  test(`missing or unsafe ${field} is rejected`, () => {
    const sample = protection(); Reflect.deleteProperty(sample,field);
    assert.throws(() => verifyMainProtection(branch(), sample, sha));
    Reflect.set(sample,field,{ enabled: field.startsWith('allow_') });
    assert.throws(() => verifyMainProtection(branch(), sample, sha));
  });
}
test('stale reviews, approval of own push, missing reviews and non-strict status checks fail closed', () => {
  for (const edit of [
    (p: ReturnType<typeof protection>) => { p.required_pull_request_reviews.dismiss_stale_reviews = false; },
    (p: ReturnType<typeof protection>) => { p.required_pull_request_reviews.require_last_push_approval = false; },
    (p: ReturnType<typeof protection>) => { Reflect.deleteProperty(p,"required_pull_request_reviews"); },
    (p: ReturnType<typeof protection>) => { p.required_status_checks.strict = false; },
  ]) { const p = protection(); edit(p); assert.throws(() => verifyMainProtection(branch(), p, sha)); }
});
test('unprotected, renamed, missing and moved branch cannot pass', () => {
  for (const b of [undefined, {}, { ...branch(), protected: false }, { ...branch(), name: 'feature' }, { ...branch(), commit: { sha: 'b'.repeat(40) } }]) {
    assert.throws(() => verifyMainProtection(b, protection(), sha));
  }
});
for (const kind of ['users', 'teams', 'apps']) {
  test(`review bypass by ${kind} is rejected`, () => {
    const p = protection(); Reflect.set(p.required_pull_request_reviews.bypass_pull_request_allowances, kind, [{id:1}]);
    assert.throws(() => verifyMainProtection(branch(), p, sha), /bypass/);
  });
}
test('each original check and connected-app check remains mandatory', () => {
  for (const missing of [...REQUIRED_MAIN_CHECKS, CONNECTED_JOB]) {
    const p = protection(); p.required_status_checks.contexts = p.required_status_checks.contexts.filter(x => x !== missing);
    assert.throws(() => verifyMainProtection(branch(), p, sha), /missing required CI check/);
  }
  const p = protection();
  Object.assign(p.required_status_checks, {checks:p.required_status_checks.contexts.map(context => ({context,app_id:1}))});
  Reflect.deleteProperty(p.required_status_checks,"contexts");
  assert.doesNotThrow(() => verifyMainProtection(branch(), p, sha));
});
test('malformed provider check lists and bypass objects cannot pass', () => {
  for (const change of [
    (p: ReturnType<typeof protection>) => { Reflect.set(p.required_status_checks,'contexts','not-an-array'); },
    (p: ReturnType<typeof protection>) => { Reflect.set(p.required_status_checks,"checks",{}); },
    (p: ReturnType<typeof protection>) => { Reflect.deleteProperty(p.required_pull_request_reviews.bypass_pull_request_allowances, "apps"); },
  ]) { const p = protection(); change(p); assert.throws(() => verifyMainProtection(branch(), p, sha)); }
});
test('production uses the validator without removing trusted hosted artifact and exact-main connected checks', async () => {
  const source = await readFile(new URL('../check-production-gates.ts', import.meta.url), 'utf8');
  for (const required of ['verifyMainProtection(branch, protection, sha)', 'selectConnectedRun(', 'verifyConnectedJobs(', "verifyProtectedEnvironment(github, 'production')", "accepted.head_repository?.full_name !== REPOSITORY", "acceptedCommit.tree?.sha !== sourceTree", "item.expired === false"]) assert.ok(source.includes(required), required);
});
