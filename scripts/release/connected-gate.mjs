import { REPOSITORY, requireSha } from './evidence.mjs';
export const CONNECTED_JOB = 'Connected storefront admin and API browser journeys';
export function selectConnectedRun(runs, sha) {
  requireSha(sha);
  const latest = (runs?.workflow_runs || []).filter(run => run.head_sha === sha && run.event === 'push' && run.head_branch === 'main').sort((a, b) => b.id - a.id)[0];
  if (!latest || latest.path !== '.github/workflows/connected-browser.yml' || latest.head_repository?.full_name !== REPOSITORY || latest.status !== 'completed' || latest.conclusion !== 'success') {
    throw new Error('The latest connected-application browser run must succeed on the exact protected main commit');
  }
  return latest;
}
export function verifyConnectedJobs(result) {
  if (!result?.jobs?.some(job => job.name === CONNECTED_JOB && job.status === 'completed' && job.conclusion === 'success')) throw new Error('Connected browser acceptance was skipped, failed or not executed');
}
