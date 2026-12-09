import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');process.chdir(root);
let failed=false;
for(const [cmd,args] of [['node',['--version']],['pnpm',['--version']],['docker',['compose','version']]]){
 const r=spawnSync(cmd,args,{encoding:'utf8',shell:process.platform==='win32'});const ok=!r.error&&r.status===0;console.log(`${ok?'PASS':'FAIL'} ${cmd}: ${ok?r.stdout.trim():'not installed or not available'}`);failed ||= !ok;
}
for(const path of ['API/package.json','frontend/package.json','backend/package.json','apps/api/package.json','.env.maison.local','pnpm-lock.yaml']){
 const ok=existsSync(path);console.log(`${ok?'PASS':'MISSING'} ${path}`);failed ||= !ok;
}
console.log('Required target: Node 24.21.0, pnpm 10.32.1. No cloud API was contacted.');
process.exitCode=failed?1:0;
