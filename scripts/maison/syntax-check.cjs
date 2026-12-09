"use strict";
const fs=require('node:fs'),path=require('node:path');
let ts;try{ts=require(process.env.TYPESCRIPT_PATH||'../../packages/tooling/node_modules/typescript');}catch{throw new Error('Install workspace dependencies first or set TYPESCRIPT_PATH to a TypeScript module path');}
const root=path.resolve(__dirname,'../..');let files=0,errors=[];
function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){if(['node_modules','dist','.git','.next'].includes(e.name))continue;const p=path.join(dir,e.name);if(e.isDirectory())walk(p);else if(/\.tsx?$/.test(e.name)&&!/\.d\.ts$/.test(e.name)){
 const source=fs.readFileSync(p,'utf8');files++;
 const parsed=ts.createSourceFile(p,source,ts.ScriptTarget.Latest,true,e.name.endsWith('tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
 for(const d of parsed.parseDiagnostics)errors.push({file:path.relative(root,p),message:ts.flattenDiagnosticMessageText(d.messageText,' ')});
}}}
for(const dir of ['apps','packages'])walk(path.join(root,dir));
console.log(JSON.stringify({kind:'syntax-only',files,errors},null,2));if(errors.length)process.exitCode=1;
