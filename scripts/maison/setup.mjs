import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
export const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export function renderEnvironment(template, random = () => randomBytes(32).toString('hex')) {
  const values = Object.fromEntries(template.split(/\r?\n/).filter(x => x && !x.startsWith('#')).map(x => { const i=x.indexOf('='); return [x.slice(0,i),x.slice(i+1)]; }));
  for (const [k,v] of Object.entries(values)) if (v==='GENERATE' && !k.endsWith('_URL')) values[k]=random();
  values.DATABASE_URL=`postgresql://maison:${values.DATABASE_PASSWORD}@127.0.0.1:55432/maison_local`;
  values.REDIS_URL=`redis://:${values.REDIS_PASSWORD}@127.0.0.1:56379`;
  return '# Local machine only. Do not share or commit this file.\n'+Object.entries(values).map(([k,v])=>`${k}=${v}`).join('\n')+'\n';
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const file=resolve(root,'.env.maison.local');
  if(existsSync(file)) console.log('Existing .env.maison.local preserved. No secret was overwritten.');
  else { writeFileSync(file,renderEnvironment(readFileSync(resolve(root,'.env.maison.example'),'utf8')),{flag:'wx',mode:0o600}); console.log('Created private .env.maison.local. Values are not printed.'); }
  console.log('Legacy API/, backend/, frontend/ and their .env files are unchanged.');
  console.log('Next: pnpm install --no-frozen-lockfile; npm run maison:infra; npm run maison:db; npm run maison:dev');
}
