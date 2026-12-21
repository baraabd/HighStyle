import test from 'node:test';
import assert from 'node:assert/strict';
import { validateLocalConfig, checkPort } from './dev-local.ts';
import { createServer } from 'node:net';
const api={MONGODB_ATLAS:'mongodb://127.0.0.1:27018/highstyle_dev?replicaSet=rs0',NODE_ENV:'development',APP_ENV:'development',PAYMENTS_ENABLED:'false',STRIPE_MODE:'test',LIVE_PAYMENTS_APPROVED:'false',PORT:'2024',JWT_SECRET:'a'.repeat(64)};
const web={API_ORIGIN:'http://127.0.0.1:2024',NEXT_PUBLIC_GRAPHQL_ENDPOINT:'/api/graphql'};
test('original local stack accepts both documented MongoDB ports',()=>{assert.equal(validateLocalConfig(api,web,web),true);assert.equal(validateLocalConfig({...api,MONGODB_ATLAS:api.MONGODB_ATLAS.replace('27018','27017')},web,web),true);});
test('local launcher refuses live payments, remote DB, and incorrect API ports',()=>{for(const changed of [{PAYMENTS_ENABLED:'true'},{STRIPE_MODE:'live'},{MONGODB_ATLAS:'mongodb://example.test/highstyle_dev'},{MONGODB_ATLAS:api.MONGODB_ATLAS.replace('highstyle_dev','production')},{PORT:'3000'},{APP_ENV:'production'}])assert.throws(()=>validateLocalConfig({...api,...changed},web,web));});
test('local launcher refuses remote API or missing local secret',()=>{assert.throws(()=>validateLocalConfig(api,{...web,API_ORIGIN:'https://example.test'},web));assert.throws(()=>validateLocalConfig({...api,JWT_SECRET:''},web,web));});
test('port collision is detected without killing the listening process',async()=>{const server=createServer();await new Promise<void>((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)});const address=server.address();assert.ok(address && typeof address==="object");const {port}=address;try{await assert.rejects(checkPort(port),e=>e instanceof Error && "code" in e && e.code==='EADDRINUSE');assert.equal(server.listening,true);}finally{await new Promise<void>(ok=>server.close(()=>ok()));}await checkPort(port);});

test('CJ checkout requires a separate sandbox launch and test credentials', () => {
  const local = { ...api, CJ_ENABLED: 'true', FRONTEND_URL: 'http://localhost:3000' };
  const checkout = { ...local, PAYMENTS_ENABLED: 'true',
    STRIPE_SECRET_KEY: ['rk', 'test', 'offline'].join('_'), STRIPE_WEBHOOK_SECRET: 'whsec_offline' };
  assert.equal(validateLocalConfig(local, web, web, true), true);
  assert.equal(validateLocalConfig(checkout, web, web, true), true);
  assert.throws(() => validateLocalConfig(checkout, web, web));
  for (const change of [{ STRIPE_MODE: 'live' }, { LIVE_PAYMENTS_APPROVED: 'true' }, { GULF_ENABLED: 'true' },
    { STRIPE_SECRET_KEY: 'wrong' }, { STRIPE_WEBHOOK_SECRET: '' }, { CJ_ENABLED: 'false' }]) {
    assert.throws(() => validateLocalConfig({ ...checkout, ...change }, web, web, true));
  }
});
