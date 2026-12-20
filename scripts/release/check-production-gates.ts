import { verifyMainProtection } from './main-protection.ts';
import { type Jobs, type Runs, type WorkflowRun, selectConnectedRun, verifyConnectedJobs } from './connected-gate.ts';
import { appendFile } from 'node:fs/promises';
import { REPOSITORY, REQUIRED_CI_JOBS, requireSha, requireValue } from './evidence.ts';
import { githubClient, verifyProtectedEnvironment } from './github.ts';

async function main() {
  if (process.env.GITHUB_REPOSITORY !== REPOSITORY || process.env.GITHUB_REF !== 'refs/heads/main') {
    throw new Error('Production releases can run only from this repository protected main branch');
  }
  const sha = requireSha(process.env.RELEASE_SHA);
  if (sha !== process.env.GITHUB_SHA) throw new Error('Requested release differs from the workflow commit');
  const runId = requireValue(process.env.ACCEPTANCE_RUN_ID, 'Successful hosted acceptance run ID');
  if (!/^\d+$/.test(runId)) throw new Error('Acceptance run ID must be numeric');
  const github = githubClient();
  const base = `/repos/${REPOSITORY}`;
  const [branch, protection] = await Promise.all([
    github(`${base}/branches/main`),
    github(`${base}/branches/main/protection`),
    verifyProtectedEnvironment(github, 'production'),
  ]);
  verifyMainProtection(branch, protection, sha);
  const runs = await github<Runs>(`${base}/actions/workflows/security-validation.yml/runs?branch=main&event=push&head_sha=${sha}&per_page=100`);
  const latest = runs.workflow_runs?.filter(run => run.head_sha === sha).sort((a, b) => b.id - a.id)[0];
  if (latest?.status !== 'completed' || latest.conclusion !== 'success') throw new Error('The latest complete main CI run has not succeeded on the exact release commit');
  const jobs = await github<Jobs>(`${base}/actions/runs/${latest.id}/jobs?filter=latest&per_page=100`);
  for (const expected of REQUIRED_CI_JOBS) {
    if (!jobs.jobs?.some(job => job.name === expected && job.status === 'completed' && job.conclusion === 'success')) {
      throw new Error(`Exact-commit CI did not pass: ${expected}`);
    }
  }
  const connected = selectConnectedRun(await github(`${base}/actions/workflows/connected-browser.yml/runs?branch=main&event=push&head_sha=${sha}&per_page=100`), sha);
  verifyConnectedJobs(await github(`${base}/actions/runs/${connected.id}/jobs?filter=latest&per_page=100`));
  const accepted = await github<WorkflowRun>(`${base}/actions/runs/${runId}`);
  const trustedTrigger = accepted.event === 'workflow_dispatch' || (accepted.event === 'push' && accepted.head_branch === 'migration/highstyle-staging-20261202');
  if (accepted.path !== '.github/workflows/hosted-acceptance.yml' || !trustedTrigger ||
      accepted.status !== 'completed' || accepted.conclusion !== 'success' ||
      accepted.head_repository?.full_name !== REPOSITORY) {
    throw new Error('Acceptance must come from a successful trusted hosted-acceptance workflow in this repository');
  }
  const acceptedSha = requireSha(accepted.head_sha, 'Accepted commit');
  const [releaseCommit, acceptedCommit] = await Promise.all([
    github<{tree?:{sha:string}}>(`${base}/git/commits/${sha}`), github<{tree?:{sha:string}}>(`${base}/git/commits/${acceptedSha}`),
  ]);
  const sourceTree = requireSha(releaseCommit.tree?.sha, 'Release source tree');
  if (acceptedCommit.tree?.sha !== sourceTree) throw new Error('The release tree differs from the source tested on staging; rerun hosted acceptance');
  const artifactName = `hosted-acceptance-${acceptedSha}`;
  const artifacts = await github<{artifacts?: {name:string;expired:boolean}[]}>(`${base}/actions/runs/${runId}/artifacts?per_page=100`);
  const artifact = artifacts.artifacts?.find(item => item.name === artifactName && item.expired === false);
  if (!artifact) throw new Error('Trusted hosted acceptance artifact is missing or expired');
  const output = requireValue(process.env.GITHUB_OUTPUT, 'GitHub output path');
  await appendFile(output, `acceptance_sha=${acceptedSha}\nsource_tree=${sourceTree}\nartifact_name=${artifactName}\n`);
  console.log(`Protected release gates passed for ${sha}; CI run ${latest.id}; hosted acceptance run ${runId}.`);
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
