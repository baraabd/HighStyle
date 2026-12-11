import { CONNECTED_JOB } from './connected-gate.mjs';
import { REQUIRED_MAIN_CHECKS, requireSha } from './evidence.mjs';

/** Validate provider data; this function never writes repository settings. */
export function verifyMainProtection(branch, protection, releaseSha) {
  requireSha(releaseSha);
  if (branch?.name !== 'main' || branch.commit?.sha !== releaseSha) {
    throw new Error('main moved or is unidentified; restart on its current exact commit');
  }
  const reviews = protection?.required_pull_request_reviews;
  const count = reviews?.required_approving_review_count;
  if (branch.protected !== true || protection?.enforce_admins?.enabled !== true ||
      !Number.isInteger(count) || count < 1 || count > 6 ||
      reviews.dismiss_stale_reviews !== true || reviews.require_last_push_approval !== true ||
      protection.required_status_checks?.strict !== true ||
      protection.required_conversation_resolution?.enabled !== true ||
      protection.allow_force_pushes?.enabled !== false ||
      protection.allow_deletions?.enabled !== false) {
    throw new Error('main requires explicit independent review, stale-review dismissal, strict checks, administrator enforcement, resolved conversations, and no force pushes or deletion');
  }
  const bypass = reviews.bypass_pull_request_allowances;
  if (bypass != null && (typeof bypass !== 'object' ||
      ['users', 'teams', 'apps'].some(key => !Array.isArray(bypass[key]) || bypass[key].length !== 0))) {
    throw new Error('main review bypass allowances must be empty');
  }
  const { contexts, checks } = protection.required_status_checks;
  if ((contexts !== undefined && !Array.isArray(contexts)) || (checks !== undefined && !Array.isArray(checks))) {
    throw new Error('main required check data is malformed');
  }
  const required = new Set([...(contexts || []), ...(checks || []).map(check => check?.context)]);
  for (const name of [...REQUIRED_MAIN_CHECKS, CONNECTED_JOB]) {
    if (!required.has(name)) throw new Error(`main is missing required CI check: ${name}`);
  }
  return { commit: releaseSha, requiredApprovals: count, requiredChecks: [...REQUIRED_MAIN_CHECKS, CONNECTED_JOB] };
}
