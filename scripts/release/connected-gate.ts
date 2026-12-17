import { REPOSITORY, requireSha } from './evidence.ts';
export const CONNECTED_JOB = 'Connected storefront admin and API browser journeys';
export type WorkflowRun = {
  id: number; head_sha: string; event: string; head_branch: string; path: string;
  head_repository?: {full_name:string}; status: string; conclusion: string | null;
};
export type Runs = {workflow_runs?: WorkflowRun[]};
export type Jobs = {jobs?: Array<Pick<WorkflowRun, "status"|"conclusion"> & {name: string}>};
export function selectConnectedRun(runs: Runs, sha: string) {
  requireSha(sha);
  const latest = (runs?.workflow_runs || []).filter(run => run.head_sha === sha && run.event === 'push' && run.head_branch === 'main').sort((a, b) => b.id - a.id)[0];
  if (!latest || latest.path !== '.github/workflows/connected-browser.yml' || latest.head_repository?.full_name !== REPOSITORY || latest.status !== 'completed' || latest.conclusion !== 'success') {
    throw new Error('The latest connected-application browser run must succeed on the exact protected main commit');
  }
  return latest;
}
export function verifyConnectedJobs(result: Jobs) {
  if (!result?.jobs?.some(job => job.name === CONNECTED_JOB && job.status === 'completed' && job.conclusion === 'success')) throw new Error('Connected browser acceptance was skipped, failed or not executed');
}
