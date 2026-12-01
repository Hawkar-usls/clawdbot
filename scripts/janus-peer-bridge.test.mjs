import test from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {createHash, randomUUID} from "node:crypto";
import {queryPeer, extractNative} from "./janus-peer-bridge.mjs";
const sha=x=>createHash("sha256").update(x).digest("hex");
test("validates native receipt, exact tokens, and pinned checkpoint",()=>{
 const bytes=Buffer.from("hello");
 const b={schema:"janus.voice.native.v1",source_commit:"cbca8c18fd7df6959c3b3ea792fe2d0ba1549dfd",checkpoint_sha256:"06d7e6228ca9aef2dc58eb55fe1c805aa3b66e4f8fb90b0e946ce6af47b1a662",external_llm:false,training:false,authority_delta:0,request_id:"53",results:[{status:"NATIVE_RAW_OUTPUT",generated_token_ids:[...bytes,257],raw_bytes_base64:bytes.toString("base64"),raw_bytes_sha256:sha(bytes),raw_text:"hello"}]};
 const canon=o=>Array.isArray(o)?"["+o.map(canon).join(",")+"]":o&&typeof o==="object"?"{"+Object.keys(o).sort().map(k=>JSON.stringify(k)+":"+canon(o[k])).join(",")+"}":JSON.stringify(o);
 const r={...b,receipt_sha256:sha(canon(b))};
 assert.equal(extractNative(r).text,"hello");
 assert.throws(()=>extractNative({...r,checkpoint_sha256:"0".repeat(64)}),/HOLD/);
 assert.throws(()=>extractNative({...r,results:[{...b.results[0],raw_text:"forged"}]}),/HOLD/);
});
test("one authenticated loopback request, raw reply and honest external provenance",async()=>{
 let calls=0;
 const server=createServer(async(req,res)=>{
   calls++; assert.equal(req.url,"/v1/chat/completions");assert.equal(req.headers.authorization,"Bearer fixture");
   let s="";for await(const c of req)s+=c;
   const o=JSON.parse(s);assert.equal(o.model,"clawdbot:janus-peer-qwen");assert.equal(o.messages[0].content,"Привет");
   res.setHeader("Content-Type","application/json");
   res.end(JSON.stringify({id:"fixture",model:o.model,choices:[{message:{role:"assistant",content:"  ответ\n"}}]}));
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const opts={agent:"janus-peer-qwen",text:"Привет",session:randomUUID(),token:"fixture",port:server.address().port};
 try{
  const r=await queryPeer(opts);assert.equal(r.raw_text,"  ответ\n");assert.equal(r.provider_identity_verified,false);assert.equal(r.native_janus,false);assert.equal(r.authority_delta,0);
  await assert.rejects(queryPeer({...opts,agent:"main"}),/ALLOWLISTED/);
  await assert.rejects(queryPeer({...opts,token:""}),/TOKEN/);
  await assert.rejects(queryPeer({...opts,text:"x".repeat(4097)}),/SIZE/);
  assert.equal(calls,1);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
test("redirect fails closed without following",async()=>{
 const server=createServer((req,res)=>{res.writeHead(302,{Location:"http://127.0.0.1:1/"});res.end();});
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 try{await assert.rejects(queryPeer({agent:"janus-peer-local",text:"hi",session:randomUUID(),token:"fixture",port:server.address().port}));}
 finally{await new Promise(resolve=>server.close(resolve));}
});
