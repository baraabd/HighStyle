/** Read-only HTTP checks for a locally running HighStyle stack. No credentials or writes. */
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const defaults = Object.freeze({
  api: 'http://localhost:2024',
  storefront: 'http://localhost:3000',
  admin: 'http://localhost:3001',
});
const catalogQuery = `query LocalCatalogHealth {
  physicalProducts(pagination: {page: 1, limit: 2}) {
    total
    products { id title price }
  }
}`;
const staffQuery = 'query AnonymousMustBeDenied { getAllOrders { totalCount } }';

export async function checkLocalHighStyle({ fetchImpl = fetch, origins = defaults }: {fetchImpl?: (url: string, init?:RequestInit)=>Promise<Response>; origins?: Record<keyof typeof defaults, string>} = {}) {
  const checks: string[] = [];
  async function send(label: string, url: string, options: RequestInit = {}) {
    const response = await fetchImpl(url, {
      ...options,
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
    });
    if (response.status !== 200) {
      throw new Error(`${label}: HTTP ${response.status} (expected 200)`);
    }
    checks.push(label);
    return response;
  }
  for (const [label, path, expected] of [
    ['API live', '/health/live', 'alive'],
    ['API ready', '/health/ready', 'ready'],
  ]) {
    const response = await send(label, `${origins.api}${path}`);
    const payload = await response.json();
    if (payload?.status !== expected) throw new Error(`${label}: unexpected status body`);
  }
  await send('storefront page', `${origins.storefront}/en`);
  await send('admin login page', `${origins.admin}/auth/login`);

  const graphQLEndpoints = [
    ['direct API catalog', `${origins.api}/graphql`],
    ['storefront GraphQL rewrite', `${origins.storefront}/api/graphql`],
    ['admin GraphQL rewrite', `${origins.admin}/api/graphql`],
  ];
  for (const [label, url] of graphQLEndpoints) {
    const response = await send(label, url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Apollo-Require-Preflight': 'true' },
      body: JSON.stringify({ query: catalogQuery }),
    });
    const payload = await response.json();
    if (payload.errors?.length ||
        !Array.isArray(payload.data?.physicalProducts?.products) ||
        !Number.isInteger(payload.data?.physicalProducts?.total)) {
      throw new Error(`${label}: catalog response is invalid; inspect API logs`);
    }
  }

  const denied = await send('anonymous staff access denial', `${origins.api}/graphql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: staffQuery }),
  });
  const result = await denied.json();
  if (!result.errors?.some((error: {extensions?: {code?:string}}) => error.extensions?.code === 'UNAUTHENTICATED')) {
    throw new Error('anonymous staff access denial: expected UNAUTHENTICATED');
  }
  return checks;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  checkLocalHighStyle()
    .then(checks => { for (const check of checks) console.log(`PASS ${check}`); console.log(`${checks.length}/${checks.length} read-only checks passed`); })
    .catch(error => { console.error(`FAIL ${error.message}`); process.exitCode = 1; });
}
