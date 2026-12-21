/** Start only the original HighStyle applications. Never deploy or stop foreign processes. */
import { spawn } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ports = [2024, 3000, 3001];
export function validateLocalConfig(api: NodeJS.ProcessEnv, frontend: NodeJS.ProcessEnv, admin: NodeJS.ProcessEnv, sandbox = false) {
  if (!/^mongodb:\/\/(?:127\.0\.0\.1|localhost):(?:27017|27018)\/highstyle_dev\?replicaSet=rs0$/.test(api.MONGODB_ATLAS || '')) throw Error('API/.env must point to the isolated local highstyle_dev MongoDB replica set (27017 or 27018).');
  const testCheckout = sandbox && api.PAYMENTS_ENABLED === 'true';
  if (sandbox && (api.CJ_ENABLED !== 'true' || api.GULF_ENABLED === 'true' || api.FRONTEND_URL !== 'http://localhost:3000' ||
    (testCheckout && (!/^[sr]k_test_[a-zA-Z0-9_-]+$/.test(api.STRIPE_SECRET_KEY ?? '') ||
      !/^whsec_[a-zA-Z0-9_-]+$/.test(api.STRIPE_WEBHOOK_SECRET ?? ''))))) {
    throw Error('CJ sandbox requires an explicit developer profile and matching test credentials.');
  }
  if (api.NODE_ENV !== 'development' || api.APP_ENV !== 'development' || (!testCheckout && api.PAYMENTS_ENABLED !== 'false') || api.STRIPE_MODE !== 'test' || api.LIVE_PAYMENTS_APPROVED !== 'false' || api.PORT !== '2024') throw Error('API/.env must use the documented local development profile with PORT=2024 and no live payments.');
  if (!api.JWT_SECRET || api.JWT_SECRET.length < 32 || api.JWT_SECRET.includes('replace-with')) throw Error('Generate a strong local JWT secret using setup:local.');
  for (const [name, env] of [['frontend', frontend], ['backend', admin]] as const) {
    if (env.API_ORIGIN !== 'http://127.0.0.1:2024' || env.NEXT_PUBLIC_GRAPHQL_ENDPOINT !== '/api/graphql') throw Error(`${name}/.env.local must point to the local HighStyle API and relative GraphQL path.`);
  }
  return true;
}
function readEnv(path: string) { return parseEnv(readFileSync(resolve(root,path),'utf8')); }
export function checkPort(port: number, host = '127.0.0.1') {
  return new Promise<void>((ok, fail) => {
    const probe = createServer();
    probe.once('error', error => fail(error));
    probe.listen({port,host,exclusive:true}, () => probe.close(error => error ? fail(error) : ok()));
  });
}
const isHtml = (response: Response) => Boolean(response.headers.get("content-type")?.includes("text/html"));
async function waitHttp(url: string, child: import("node:child_process").ChildProcess, validate: (response: Response) => boolean | Promise<boolean>, timeout=180000) {
  const end=Date.now()+timeout;
  while(Date.now()<end){
    if(child.exitCode!==null||child.signalCode!==null)throw Error(`Service exited before ${url} became ready`);
    try {const response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(6000)});if(response.status===200&&await validate(response))return;}catch(_){}
    await sleep(900);
  }
  throw Error(`Readiness timeout: ${url}. Inspect the service log.`);
}
export async function runLocal({checkOnly=false,sandbox=false}={}) {
  const api=readEnv('API/.env'), frontend=readEnv('frontend/.env.local'), admin=readEnv('backend/.env.local');
  validateLocalConfig(api,frontend,admin,sandbox);
  for(const file of ['API/node_modules/mongoose/package.json','frontend/node_modules/next/dist/bin/next','backend/node_modules/next/dist/bin/next']) if(!existsSync(resolve(root,file)))throw Error('Missing local dependencies. Run the three documented npm ci commands first.');
  for(const port of ports){
    try{await checkPort(port);try{await checkPort(port,'::1')}catch(error){if(!(error instanceof Error && 'code' in error && ['EAFNOSUPPORT','EADDRNOTAVAIL'].includes(String(error.code))))throw error;}}
    catch(error){throw Error(`Port ${port} is already in use or unavailable (${error instanceof Error && "code" in error ? error.code : "unknown"}). Inspect its PID in PowerShell; stop only your own confirmed old dev server.`);}
  }
  if (sandbox) console.log('CJ Sandbox · Stripe test only. The worker can contact external test services.');
  else console.log('Local configuration and ports verified. No paid services or Vite apps are used.');
  if(checkOnly)return;
  const children: import("node:child_process").ChildProcess[]=[];let stopping=false;
  function stop(code=0){if(stopping)return;stopping=true;process.exitCode=code;for(const child of children)if(child.exitCode===null&&child.signalCode===null)child.kill();}
  process.once('SIGINT',()=>stop());process.once('SIGTERM',()=>stop());
  function start(directory: string,args: string[],settings: NodeJS.ProcessEnv){
    const env={...process.env,...settings};
    const child=spawn(process.execPath,args,{cwd:resolve(root,directory),env,stdio:'inherit',shell:false});
    children.push(child);child.once('error',error=>{console.error(`Failed to start ${directory}: ${error instanceof Error && "code" in error ? error.code : "unknown"}`);stop(1);});
    child.once('exit',(code,signal)=>{if(!stopping){console.error(`${directory} exited (${code??signal})`);stop(1);}});
    return child;
  }
  try{
    const settings = {...api, NODE_ENV:'development',APP_ENV:'development',PORT:'2024',
      CJ_ENABLED:String(sandbox), PAYMENTS_ENABLED:sandbox ? api.PAYMENTS_ENABLED : 'false',STRIPE_MODE:'test',LIVE_PAYMENTS_APPROVED:'false',OPENAI_API_KEY:api.OPENAI_API_KEY||'',MAISON_PRODUCT_AI_ENABLED:api.MAISON_PRODUCT_AI_ENABLED||'false'};
    const server=start('API',['dist/server.js'],settings);
    await waitHttp('http://127.0.0.1:2024/health/ready',server,async response=>(await response.json()).status==='ready',60000);
    if(stopping)throw Error('API stopped');
    if (sandbox) {
      const worker=start('API',['dist/Cj/worker.js'],settings);
      await waitHttp('http://127.0.0.1:2024/health/cj',worker,async response=>(await response.json()).status==='ready',60000);
    }
    const webSettings={NODE_ENV:'development',NEXT_PUBLIC_CJ_ENABLED:String(sandbox),NEXT_PUBLIC_PAYMENT_MODE:'test',
      NEXT_PUBLIC_CHECKOUT_ENABLED:String(sandbox && api.PAYMENTS_ENABLED==='true'),API_ORIGIN:'http://127.0.0.1:2024',NEXT_PUBLIC_GRAPHQL_ENDPOINT:'/api/graphql',NEXT_PUBLIC_MERCHANT_ORIGIN:'http://localhost:3001',NEXT_TELEMETRY_DISABLED:'1'};
    const next='node_modules/next/dist/bin/next';
    const store=start('frontend',[next,'dev','--webpack','-H','127.0.0.1','-p','3000'],{...frontend,...webSettings});
    const back=start('backend',[next,'dev','--webpack','-H','127.0.0.1','-p','3001'],{...admin,...webSettings});
    await Promise.all([waitHttp('http://127.0.0.1:3000/ar',store,isHtml),waitHttp('http://127.0.0.1:3001/auth/login',back,isHtml)]);
    if(!stopping)console.log('\nHighStyle storefront: http://localhost:3000/ar\nHighStyle admin: http://localhost:3001/auth/login\nMerchant (sign in first): http://localhost:3001/ar/merchant\nAPI health: http://localhost:2024/health/ready\nRun npm run smoke:local in a second terminal. Ctrl+C stops only these app processes.');
  }catch(error){stop(1);throw error;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))runLocal({checkOnly:process.argv.includes('--check'),sandbox:process.argv.includes('--cj')}).catch(error=>{console.error(`Local startup failed: ${error.message}`);process.exitCode=1;});
