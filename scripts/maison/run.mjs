import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
process.chdir(root);
const mode=process.argv[2];
const allowed=new Set(['install','infra','stop','db','dev','build','test','acceptance']);
if(!allowed.has(mode)) throw new Error('Supported commands: '+[...allowed].join(', '));
if(!existsSync('.env.maison.local')) throw new Error('Run npm run maison:setup first');
process.loadEnvFile('.env.maison.local');
if(process.env.LOCAL_ONLY!=='true') throw new Error('This runner only operates with LOCAL_ONLY=true');
const localURL=(key,names)=>{ const u=new URL(process.env[key]||''); if(!['localhost','127.0.0.1','[::1]'].includes(u.hostname)||names&&!names.includes(u.pathname)) throw new Error(`Refusing non-local ${key}`); };
localURL('DATABASE_URL',['/maison_local','/maison_test']);localURL('REDIS_URL');localURL('S3_ENDPOINT');
const opts={cwd:root,env:process.env,stdio:'inherit',shell:process.platform==='win32'};
function run(cmd,args){const r=spawnSync(cmd,args,opts);if(r.error)throw r.error;if(r.status!==0)throw new Error(`${cmd} exited ${r.status}`);}
const pnpm=(args)=>run('pnpm',args);
const compose=(args)=>run('docker',['compose','--env-file','.env.maison.local','-f','docker-compose.yml',...args]);
function compileShared(){pnpm(['--filter','@maison/database','exec','prisma','generate']);pnpm(['--filter','@maison/contracts','build']);pnpm(['--filter','@maison/database','build']);}
if(mode==='install') {pnpm(['install',existsSync('pnpm-lock.yaml')?'--frozen-lockfile':'--no-frozen-lockfile']);compileShared();}
if(mode==='infra') compose(['up','-d','postgres','redis','minio','minio-init','mailpit']);
if(mode==='stop') compose(['stop']); // Never delete volumes, databases or existing HighStyle containers.
if(mode==='db') { compileShared();pnpm(['--filter','@maison/database','exec','prisma','migrate','deploy']);pnpm(['--filter','@maison/database','db:seed']); }
if(mode==='build') { compileShared();pnpm(['--filter','@maison/tooling','exec','turbo','run','build','--cwd','../..']); }
if(mode==='test') {run(process.execPath,['--test','scripts/maison/local-policy.test.mjs','packages/domain/domain.test.mjs']);compileShared();pnpm(['--filter','@maison/contracts','test']);pnpm(['--filter','@maison/api','typecheck']);pnpm(['--filter','@maison/storefront','typecheck']);pnpm(['--filter','@maison/admin','typecheck']);}
if(mode==='dev') {
  compileShared();
  const children=['@maison/api','@maison/storefront','@maison/admin'].map(name=>spawn('pnpm',['--filter',name,'dev'],opts));
  let closing=false;const close=()=>{if(closing)return;closing=true;for(const c of children)c.kill('SIGTERM');};
  for(const c of children){c.on('error',e=>{console.error(e.message);process.exitCode=1;close();});c.on('exit',code=>{if(code && !closing){process.exitCode=code;close();}});}
  process.on('SIGINT',close);process.on('SIGTERM',close);
}
if(mode==='acceptance') {
  compileShared();
  compose(['--profile','test','up','-d','--wait','postgres-test','redis-test']);
  Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'postgresql://maison_test:local_test_only@127.0.0.1:55433/maison_test',REDIS_URL:'redis://127.0.0.1:56380',FINANCE_MODE:'simulation',OUTBOX_WORKER_DISABLED:'true',PAID_INTEGRATIONS_ENABLED:'false',AI_MODE:'rules'});
  try {pnpm(['--filter','@maison/database','exec','prisma','migrate','deploy']);pnpm(['--filter','@maison/api','test:e2e']);pnpm(['--filter','@maison/storefront','test:e2e']);}
  finally {compose(['--profile','test','stop','postgres-test','redis-test']);}
}
