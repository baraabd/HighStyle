// Reviewed release checks are separate steps so each runs with only its required credentials.
import { appendFileSync } from 'node:fs';
import { requireExactVersion, requireHttpsOrigin, requireSha, requireValue } from './evidence.ts';
import { githubClient, verifyProtectedEnvironment } from './github.ts';

const env = process.env;
switch (process.argv[2]) {
  case 'staging':
    if (requireSha(env.RELEASE_SHA) !== env.GITHUB_SHA) throw new Error('Staging source differs from the workflow commit');
    await verifyProtectedEnvironment(githubClient(), 'staging');
    break;
  case 'versions':
    requireExactVersion(env.VERCEL_CLI_VERSION, 'Vercel CLI');
    requireExactVersion(env.RAILWAY_CLI_VERSION, 'Railway CLI');
    break;
  case 'preview':
    if (!new URL(requireHttpsOrigin(env.DEPLOYMENT_URL)).hostname.endsWith('.vercel.app')) {
      throw new Error('Unexpected Vercel artifact origin');
    }
    break;
  case 'summary': {
    const rows = [
      ['Commit', env.RELEASE_SHA],
      ['Railway deployment', env.API_DEPLOYMENT],
      ['Previous Railway deployment', env.PREVIOUS_API_DEPLOYMENT],
      ['Storefront staged URL', env.STORE_URL],
      ['Admin staged URL', env.ADMIN_URL],
      ['Payment state', 'Disabled. Live activation requires separate permission.'],
    ];
    appendFileSync(requireValue(env.GITHUB_STEP_SUMMARY, 'Step summary'),
      rows.map(([key, value]) => `- ${key}: ${value || 'not reached'}\n`).join(''));
    break;
  }
  default:
    throw new Error('Unsupported workflow operation');
}
