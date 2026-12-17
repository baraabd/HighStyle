import { appendFileSync } from 'node:fs';
const env = process.env;
const errors: string[] = [];
if (!['push', 'workflow_dispatch'].includes(env.GITHUB_EVENT_NAME ?? '')) {
  errors.push('Unsupported hosted acceptance trigger.');
}
if (env.GITHUB_EVENT_NAME !== 'workflow_dispatch' && env.HOSTED_ACCEPTANCE_ENABLED !== 'true') {
  errors.push('Set HIGHSTYLE_HOSTED_ACCEPTANCE_ENABLED=true in repository or staging variables after configuring protected test acceptance, or dispatch the reviewed workflow manually.');
}
if (!['full', 'browser-smoke'].includes(env.ACCEPTANCE_MODE ?? '')) {
  errors.push('ACCEPTANCE_MODE must be full or browser-smoke.');
}
const variables = ['STAGING_API_ORIGIN', 'STAGING_STOREFRONT_ORIGIN'];
const secrets = ['RELEASE_GUARD_TOKEN'];
if (env.ACCEPTANCE_MODE === 'full') {
  variables.push('STAGING_SMTP_API_ORIGIN');
  secrets.push('STAGING_STRIPE_SECRET_KEY', 'STAGING_STRIPE_WEBHOOK_SECRET', 'STAGING_MONGODB_URI');
}
for (const name of variables) {
  if (!env[name]?.trim()) errors.push(`Missing staging variable: ${name}.`);
}
for (const name of secrets) {
  if (env[`HAS_${name}`] !== 'true') errors.push(`Missing protected staging secret: ${name}.`);
}
const summary = errors.length
  ? '## Hosted acceptance blocked before provider access\n\n' + errors.map(error => `- ${error}`).join('\n') + '\n\nNo checkout acceptance or merge approval was produced.\n'
  : '## Hosted acceptance configuration present\n\nProtection, exact source and genuine provider acceptance must still pass; this is not purchase evidence.\n';
if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, summary);
for (const error of errors) console.error(`::error title=Hosted acceptance configuration::${error}`);
if (errors.length) process.exitCode = 1;
