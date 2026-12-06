import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { verifyArtifact } from "./public-trial-artifact.mjs";

const source=resolve("test-artifacts/public-trial/deployment/.vercel/output");
const artifact=verifyArtifact(source);
const base=resolve("test-artifacts/cloudflare-v6");
await mkdir(base,{recursive:true});
const stage=await mkdtemp(join(base,"bundle-"));
const target=join(stage,"static");
await cp(join(source,"static"),target,{recursive:true,errorOnExist:true,force:false});

const config=JSON.parse(await readFile(join(source,"config.json"),"utf8"));
const headers=config.routes[0].headers;
await writeFile(join(target,"_headers"),"/*\n"+Object.keys(headers).map(name=>"  "+name+": "+headers[name]).join("\n")+"\n");

async function files(path) {
  return (await Promise.all((await readdir(path,{withFileTypes:true})).map(entry=>entry.isDirectory()?
    files(join(path,entry.name)):[join(path,entry.name)]))).flat();
}
const paths=await files(target);
assert.ok(paths.length<=20_000,"Cloudflare Pages Free file limit");
const inventory=await Promise.all(paths.map(async path=>{
  const bytes=await readFile(path);
  assert.ok(bytes.length<=25*1024*1024,"Cloudflare Pages maximum asset size");
  return {path:relative(target,path).split(sep).join("/"),bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")};
}));
assert.ok(inventory.some(row=>row.path==="404.html"));
assert.ok(!inventory.some(row=>row.path.startsWith("functions/")||row.path==="_worker.js"),"Static assets only");
await writeFile(join(stage,"inventory.json"),JSON.stringify({...artifact,files:inventory.sort((a,b)=>a.path.localeCompare(b.path))},null,2)+"\n");
console.log(JSON.stringify({directory:target,files:inventory.length,bytes:inventory.reduce((sum,row)=>sum+row.bytes,0),...artifact}));
