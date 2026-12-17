import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkLocalHighStyle } from './local-smoke.ts';

const origins = { api: 'http://localhost:2024', storefront: 'http://localhost:3000', admin: 'http://localhost:3001' };
function fakeFetch(url: string, options: RequestInit = {}) {
  const route = new URL(url);
  if (route.pathname === '/health/live') return Promise.resolve(Response.json({ status: 'alive' }));
  if (route.pathname === '/health/ready') return Promise.resolve(Response.json({ status: 'ready' }));
  if (route.pathname === '/en' || route.pathname === '/auth/login') return Promise.resolve(new Response('HTML', { status: 200 }));
  if (typeof options.body !== "string") throw new Error('missing GraphQL POST body');
  const { query } = JSON.parse(options.body);
  if (query.includes('getAllOrders')) return Promise.resolve(Response.json({ errors: [{ extensions: { code: 'UNAUTHENTICATED' } }] }));
  if (query.includes('physicalProducts')) return Promise.resolve(Response.json({ data: { physicalProducts: { total: 0, products: [] } } }));
  throw new Error('unexpected GraphQL operation');
}

test('validates API live and ready, both Next.js pages, all three catalog paths, and denial', async () => {
  const checks = await checkLocalHighStyle({ fetchImpl: fakeFetch, origins });
  assert.equal(checks.length, 8);
});

test('fails closed if a Next.js GraphQL rewrite is broken', async () => {
  const broken = (url: string, options?: RequestInit) => url === 'http://localhost:3000/api/graphql'
    ? Promise.resolve(new Response('Not found', { status: 404 }))
    : fakeFetch(url, options);
  await assert.rejects(checkLocalHighStyle({ fetchImpl: broken, origins }), /storefront GraphQL rewrite: HTTP 404/);
});

test('fails closed if an unauthenticated staff query is accidentally allowed', async () => {
  const broken = (url: string, options?: RequestInit) => JSON.parse(String(options?.body || '{}')).query?.includes('getAllOrders')
    ? Promise.resolve(Response.json({ data: { getAllOrders: { totalCount: 0 } } }))
    : fakeFetch(url, options);
  await assert.rejects(checkLocalHighStyle({ fetchImpl: broken, origins }), /expected UNAUTHENTICATED/);
});
