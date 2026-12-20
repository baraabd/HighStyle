/**
 * Safe, idempotent HighStyle local environment bootstrap.
 * Does not install packages, start services, create accounts, or enable payments.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function ensureHighStyleWorkspace(root: string) {
  const expected = new Map([
    ['API', 'highstyle-api'],
    ['frontend', 'highstyle-storefront'],
    ['backend', 'highstyle-admin'],
  ]);
  for (const [directory, name] of expected) {
    const manifest = JSON.parse(readFileSync(resolve(root, directory, 'package.json'), 'utf8'));
    if (manifest.name !== name) {
      throw new Error(`Unexpected ${directory}/package.json; switch to the validated HighStyle development branch first.`);
    }
  }
}

function replaceRequiredSetting(source: string, key: string, value: string) {
  const expression = new RegExp(`^${key}=.*$`, 'm');
  if (!expression.test(source)) throw new Error(`Missing ${key} in API/.env.example`);
  return source.replace(expression, `${key}=${value}`);
}

function writeNewFileOnly(filename: string, contents: string) {
  try {
    writeFileSync(filename, contents, { flag: 'wx', mode: 0o600 });
    return 'created';
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'EEXIST') return 'preserved';
    throw error;
  }
}

export function setupLocalEnvironment(root = defaultRoot, { secret = randomBytes(48).toString('hex') } = {}) {
  ensureHighStyleWorkspace(root);
  if (!/^[a-f0-9]{64,}$/.test(secret)) throw new Error('Invalid generated local JWT secret');

  const template = readFileSync(resolve(root, 'API', '.env.example'), 'utf8');
  let apiEnvironment = replaceRequiredSetting(template, 'JWT_SECRET', secret);
  apiEnvironment = replaceRequiredSetting(apiEnvironment, 'NODE_ENV', 'development');
  apiEnvironment = replaceRequiredSetting(apiEnvironment, 'APP_ENV', 'development');
  apiEnvironment = replaceRequiredSetting(apiEnvironment, 'PAYMENTS_ENABLED', 'false');
  apiEnvironment = replaceRequiredSetting(apiEnvironment, 'STRIPE_MODE', 'test');
  apiEnvironment = replaceRequiredSetting(apiEnvironment, 'LIVE_PAYMENTS_APPROVED', 'false');

  // API_ORIGIN is private to the Next.js server. Browser requests use the same-origin rewrite.
  const nextEnvironment =
    '# Local-only HighStyle development. Do not copy production credentials here.\n' +
    'API_ORIGIN=http://127.0.0.1:2024\n' +
    'NEXT_PUBLIC_GRAPHQL_ENDPOINT=/api/graphql\n';

  return {
    'API/.env': writeNewFileOnly(resolve(root, 'API', '.env'), apiEnvironment),
    'backend/.env.local': writeNewFileOnly(resolve(root, 'backend', '.env.local'), nextEnvironment),
    'frontend/.env.local': writeNewFileOnly(resolve(root, 'frontend', '.env.local'), nextEnvironment),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = setupLocalEnvironment();
    for (const [file, status] of Object.entries(result)) console.log(`${file}: ${status}`);
    console.log('Local configuration prepared; no secrets were displayed. MongoDB and app processes are not started.');
  } catch (error) {
    console.error(`Local setup failed: ${error instanceof Error ? error.message : "unknown error"}`);
    process.exitCode = 1;
  }
}
