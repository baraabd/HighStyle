import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {renderEnvironment} from './setup.mjs';
import {cents,openJSON} from '../../packages/domain/index.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const read=p=>readFileSync(resolve(root,p),'utf8');
const parse=s=>Object.fromEntries(s.split('\n').filter(x=>x&&!x.startsWith('#')).map(x=>{const i=x.indexOf('=');return[x.slice(0,i),x.slice(i+1)];}));
test('setup generates different private keys, exact local databases and no paid API credentials',()=>{
 const env=parse(renderEnvironment(read('.env.maison.example')));
 for(const name of ['JWT_ACCESS_SECRET','JWT_REFRESH_SECRET','OTP_PEPPER','MEASUREMENTS_KEY','METRICS_TOKEN'])assert.match(env[name],/^[a-f0-9]{64}$/);
 assert.notEqual(env.JWT_ACCESS_SECRET,env.JWT_REFRESH_SECRET);
 assert.equal(new URL(env.DATABASE_URL).hostname,'127.0.0.1');assert.equal(new URL(env.DATABASE_URL).pathname,'/maison_local');
 assert.equal(env.OPENAI_API_KEY,'');assert.equal(env.PAID_INTEGRATIONS_ENABLED,'false');assert.equal(env.FINANCE_MODE,'simulation');
});
test('setup never overwrites existing configuration or displays generated secrets',()=>{
 const source=read('scripts/maison/setup.mjs');assert.match(source,/existsSync\(file\)/);assert.match(source,/flag:'wx'/);assert.match(source,/mode:0o600/);assert.doesNotMatch(source,/console\.log\(.*values/);
});
test('all new and legacy Vercel project roots opt out of Git deployment',()=>{
 for(const path of ['vercel.json','frontend/vercel.json','backend/vercel.json','apps/storefront/vercel.json','apps/admin/vercel.json'])assert.equal(JSON.parse(read(path)).git.deploymentEnabled,false);
});
test('legacy npm projects stay independent of the additive workspace',()=>{
 const workspace=read('pnpm-workspace.yaml');assert.match(workspace,/apps\/\*/);assert.match(workspace,/packages\/\*/);assert.doesNotMatch(workspace,/['"](?:API|frontend|backend)['"]/);
 const pkg=JSON.parse(read('package.json'));assert.equal(pkg.scripts['build:store'],'npm run build --prefix frontend');assert.equal(pkg.scripts['test:api'],'npm test --prefix API');
});
test('the existing API changes only by mounting the read-only bridge',()=>{
 const original=read('API/app.js').replace('  app.use(require("./Routes/maisonBridgeRoute").maisonBridgeRouter);\n','');
 const bytes=Buffer.from(original);const sha=createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
 assert.equal(sha,'e854fcefc4117f2c231215614d441e36c655b18d');
});
test('local compose ports bind loopback and stop never removes user volumes',()=>{
 const compose=read('docker-compose.yml');for(const port of [...compose.matchAll(/ports: \[(.*?)\]/g)])assert.match(port[1],/127\.0\.0\.1/);
 assert.doesNotMatch(read('scripts/maison/run.mjs'),/down.*(?:-v|--volumes)|volume.*prune|system.*prune/);
 assert.match(read('.dockerignore'),/^\.env\*/m);assert.match(read('.dockerignore'),/^\*\*\/\.env\*/m);
});
test('manual CI does not trigger paid hosted runners or deployments',()=>{
 const ci=read('.github/workflows/ci.yml');assert.match(ci,/workflow_dispatch:/);assert.match(ci,/runs-on: \[self-hosted, highstyle-local\]/);
 assert.doesNotMatch(ci,/^  (push|pull_request|schedule):/m);assert.doesNotMatch(ci,/vercel deploy|railway up/);
});
test('production-like Docker builds fail closed without a reviewed lockfile',()=>{
 for(const app of ['api','storefront','admin']){const d=read(`apps/${app}/Dockerfile`);assert.match(d,/test -f pnpm-lock\.yaml/);assert.match(d,/--frozen-lockfile/);assert.doesNotMatch(d,/--no-frozen-lockfile/);}
});
test('runtime CJS and tested ESM domain exports are compatible',()=>{
 const cjs=createRequire(import.meta.url)('../../packages/domain/index.cjs');assert.equal(cjs.cents('100.01'),cents('100.01'));
 assert.deepEqual(openJSON(cjs.sealJSON({heightCm:170},'ab'.repeat(32)),'ab'.repeat(32)),{heightCm:170});
});
test('refresh tokens use the hash that was verified, not a newly re-read hash',()=>{
 const source=read('apps/api/src/iam/iam.service.ts');assert.match(source,/issueTokens\(payload.sub, payload.sid, res, session.tokenHash\)/);assert.match(source,/tokenHash: expectedHash/);assert.match(source,/Refresh token replay detected/);
});
test('publication is reviewed, company-verified and reconciles ambiguous writes',()=>{
 const source=read('apps/api/src/merchant/merchant.module.ts');assert.match(source,/status:'REVIEWED',version:data.version/);assert.match(source,/identity.companyId!==draft.companyId/);assert.match(source,/if\(draft.status==='PUBLISHING'\)/);assert.match(source,/publishProduct\(token,nativeInput,image\)/);
});
test('outbox uses row locks and a fencing token, not SELECT followed by unguarded delivery',()=>{
 const source=read('apps/api/src/outbox/outbox.worker.ts');assert.match(source,/FOR UPDATE SKIP LOCKED/);assert.match(source,/lockedBy:token/);assert.match(source,/where:owned/);
});

test('provider opportunity sharing is opt-in and excludes measurements',()=>{
 const service=read('apps/api/src/requests/requests.service.ts');
 assert.match(service,/shareForQuotes:true/);assert.match(read('packages/contracts/src/index.ts'),/shareForQuotes: z.boolean\(\).default\(false\)/);
 const method=service.split('async opportunities')[1].split('async assigned')[0];assert.doesNotMatch(method,/measurements|imageKey|customer:|email/);
 assert.match(service,/quotes: user.role === Role.PROVIDER \? r.quotes.filter\(q => q.providerId === user.id\)/);
});
