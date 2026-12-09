import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const source=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const args=process.argv.slice(2),targetArg=args[args.indexOf('--target')+1];
if(!args.includes('--target')||!targetArg||targetArg.startsWith('--')) throw new Error('Usage: node apply-overlay.mjs --target C:\\HighStyle [--apply]; default is dry-run');
if(args.some(x=>x.startsWith('--')&&!['--target','--apply'].includes(x)))throw new Error('Unknown option');
const target=realpathSync(resolve(targetArg));
if(source===target)throw new Error('Source overlay and target checkout must be different folders');
const manifest=JSON.parse(readFileSync(resolve(source,'docs/local/overlay-manifest.json'),'utf8'));
function git(argv){const p=spawnSync('git',['-C',target,...argv],{encoding:'utf8'});if(p.error||p.status!==0)throw new Error(p.stderr||p.error?.message||'Git failed');return p.stdout.trim();}
if(realpathSync(git(['rev-parse','--show-toplevel']))!==target)throw new Error('Target must be the repository root');
if(git(['rev-parse','HEAD'])!==manifest.baseCommit)throw new Error(`This overlay requires exact baseline ${manifest.baseCommit}; no force reset is performed`);
if(git(['status','--porcelain','--untracked-files=all']))throw new Error('Working tree must be clean, including untracked files. Save your changes first.');
function safePath(root,name){
  if(typeof name!=='string'||isAbsolute(name)||name.includes('\\')||name.split('/').some(x=>!x||x==='.'||x==='..'||x==='.git'))throw new Error('Unsafe path');
  const out=resolve(root,name),rel=relative(root,out);if(rel.startsWith('..'+sep)||isAbsolute(rel))throw new Error('Path escaped target');
  let cursor=root;for(const part of name.split('/')){cursor=resolve(cursor,part);if(existsSync(cursor)&&lstatSync(cursor).isSymbolicLink())throw new Error('Symlink path refused: '+name);}
  return out;
}
const plan=[];
for(const entry of manifest.files){
  const from=safePath(source,entry.path),to=safePath(target,entry.path);
  if(!lstatSync(from).isFile())throw new Error('Source is not a regular file: '+entry.path);
  const bytes=readFileSync(from),hash=createHash('sha256').update(bytes).digest('hex');
  if(hash!==entry.sha256)throw new Error('Archive integrity mismatch: '+entry.path);
  if(entry.originalGitBlob){if(git(['rev-parse',`HEAD:${entry.path}`])!==entry.originalGitBlob)throw new Error('Original file differs: '+entry.path);}
  else if(existsSync(to))throw new Error('New file would overwrite an existing path: '+entry.path);
  plan.push({entry,from,to,bytes});
}
console.log(`Validated ${plan.length} files against ${manifest.baseCommit}. No legacy lockfile or environment replacement.`);
if(!args.includes('--apply')){console.log('Dry-run only. Re-run with --apply after reviewing the manifest and source.');process.exit(0);}
const backup=resolve(target,'.local',`maison-backup-${Date.now()}`);mkdirSync(backup,{recursive:true});
for(const {entry,from,to,bytes} of plan){
  if(existsSync(to)){const saved=resolve(backup,entry.path);mkdirSync(dirname(saved),{recursive:true});copyFileSync(to,saved);}
  mkdirSync(dirname(to),{recursive:true});const tmp=to+`.maison-${process.pid}.tmp`;
  writeFileSync(tmp,bytes,{flag:'wx'});renameSync(tmp,to);
}
console.log('Overlay applied. Backup directory: '+backup);
console.log('Review git diff, run local installation/tests, then commit on your feature branch. Nothing has been pushed or deployed.');
