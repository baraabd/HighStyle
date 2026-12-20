import { CONNECTED_JOB } from './connected-gate.ts';
import { REQUIRED_MAIN_CHECKS, requireSha } from './evidence.ts';
import { isRecord } from '../../shared/record.ts';

/** Validate provider data; this function never writes repository settings. */
export function verifyMainProtection(branch: unknown, protection: unknown, releaseSha: string) {
  requireSha(releaseSha);
  if (!isRecord(branch) || !isRecord(branch.commit) || branch.name !== 'main' || branch.commit?.sha !== releaseSha) {
    throw new Error('main moved or is unidentified; restart on its current exact commit');
  }
  if (!isRecord(protection)) throw new Error("Missing branch protection");
  const reviews = protection.required_pull_request_reviews;
  const count = isRecord(reviews) && reviews.required_approving_review_count;
  const enabled = (key: string) => {
    const field = protection[key];
    return isRecord(field) ? field.enabled : undefined;
  };
  if (branch.protected !== true || enabled("enforce_admins") !== true ||
      !isRecord(reviews) || typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > 6 ||
      reviews.dismiss_stale_reviews !== true || reviews.require_last_push_approval !== true ||
      !isRecord(protection.required_status_checks) || protection.required_status_checks.strict !== true ||
      enabled("required_conversation_resolution") !== true ||
      enabled("allow_force_pushes") !== false ||
      enabled("allow_deletions") !== false) {
    throw new Error('main requires explicit independent review, stale-review dismissal, strict checks, administrator enforcement, resolved conversations, and no force pushes or deletion');
  }
  const bypass = reviews.bypass_pull_request_allowances;
  if (bypass != null && (!isRecord(bypass) ||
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
