// JANUS-specific opt-in text-only bridge. No runtime changes to upstream.
import { createHash, randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const allowed = new Set(["janus-peer-qwen", "janus-peer-smollm", "janus-peer-claude", "janus-peer-gpt", "janus-peer-gemini", "janus-peer-local"]);
const nativePin = "cbca8c18fd7df6959c3b3ea792fe2d0ba1549dfd";
const nativeWeights = "06d7e6228ca9aef2dc58eb55fe1c805aa3b66e4f8fb90b0e946ce6af47b1a662";
function canonical(o) {
  if (Array.isArray(o)) return "[" + o.map(canonical).join(",") + "]";
  if (o && typeof o === "object") return "{" + Object.keys(o).sort().map(k => canonical(k)+":"+canonical(o[k])).join(",") + "}";
  return JSON.stringify(o).replace(/[\u007f-\uffff]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4,"0"));
}
export function extractNative(receipt, index=0) {
  const {receipt_sha256, ...body} = receipt;
  if (hash(canonical(body)) !== receipt_sha256 ||
      body.schema !== "janus.voice.native.v1" || body.source_commit !== nativePin ||
      body.checkpoint_sha256 !== nativeWeights || body.external_llm !== false ||
      body.training !== false || body.authority_delta !== 0) throw Error("NATIVE_RECEIPT_HOLD");
  const item=body.results?.[index];
  if (item?.status !== "NATIVE_RAW_OUTPUT" || !Array.isArray(item.generated_token_ids) ||
      item.generated_token_ids.length > 64 ||
      !item.generated_token_ids.every(i => Number.isInteger(i) && i>=0 && i<=257)) throw Error("NATIVE_OUTPUT_HOLD");
  const bytes=Buffer.from(item.generated_token_ids.filter(i=>i<256));
  if (bytes.toString("base64") !== item.raw_bytes_base64 || hash(bytes) !== item.raw_bytes_sha256 ||
      new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes) !== item.raw_text) throw Error("NATIVE_BYTES_HOLD");
  return {text:item.raw_text, sourceReceipt:receipt_sha256, sourceRequest:String(body.request_id)};
}
export async function queryPeer({agent, text, session, sourceReceipt=null, sourceRequest=null, token, port=18789}) {
  if (!allowed.has(agent)) throw Error("PEER_NOT_ALLOWLISTED");
  if (typeof token !== "string" || !token.trim() || /[\r\n]/.test(token)) throw Error("GATEWAY_TOKEN_REQUIRED");
  if (!Number.isInteger(port) || port<1 || port>65535) throw Error("PORT_INVALID");
  if (typeof text !== "string" || !text.trim() || Buffer.byteLength(text,"utf8")>4096) throw Error("PROMPT_SIZE_HOLD");
  if (typeof session !== "string" || !/^[a-f0-9-]{36}$/.test(session)) throw Error("SESSION_INVALID");
  // A new session per call by default. Owner must configure dedicated tool-denied agents and gateway.
  const requestId=randomUUID();
  const model="clawdbot:"+agent;
  const body=JSON.stringify({model,user:"janus-"+session,stream:false,messages:[{role:"user",content:text}]});
  const response=await fetch("http://127.0.0.1:"+port+"/v1/chat/completions",{
    method:"POST",redirect:"error",signal:AbortSignal.timeout(60000),
    headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},body});
  if (!response.ok) { await response.body?.cancel(); throw Error("GATEWAY_HTTP_"+response.status); }
  const reader=response.body.getReader(); const chunks=[];let size=0;
  try {
    while(true){const {done,value}=await reader.read();if(done)break;
      size+=value.byteLength;if(size>65536)throw Error("RESPONSE_SIZE_HOLD");chunks.push(Buffer.from(value));}
  } finally {await reader.cancel();}
  const raw=Buffer.concat(chunks);const obj=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw));
  const choice=obj.choices?.[0], answer=choice?.message?.content;
  if(obj.model!==model || typeof obj.id!=="string" || choice?.message?.role!=="assistant" ||
    typeof answer!=="string" || !answer.trim() || answer==="No response from Clawdbot." ||
    choice.message.tool_calls || choice.message.function_call) throw Error("PEER_RESPONSE_HOLD");
  const receipt={schema:"janus.voice.peer.v1",request_id:requestId,session_id:session,
    requested_agent:agent,gateway_response_id:obj.id,gateway_reported_model:obj.model,
    resolved_provider_model:null,provider_identity_verified:false,origin:"EXTERNAL_CLAWDBOT_PEER",
    source_native_receipt:sourceReceipt,source_native_request:sourceRequest,
    prompt_sha256:hash(Buffer.from(text)),raw_text:answer,raw_text_sha256:hash(Buffer.from(answer)),
    gateway_response_sha256:hash(raw),training:false,native_janus:false,authority_delta:0,
    scientific_evidence:false,automatic_followup:false};
  return {...receipt,receipt_sha256:hash(canonical(receipt))};
}
async function main(){
  // File-only input; explicit operator invocation; never a scheduled or automatic egress loop.
  const [agent,inputPath,outputPath,mode]=process.argv.slice(2);
  if (!agent || !inputPath || !outputPath || !["--public-text","--public-native-receipt"].includes(mode))
    throw Error("Usage: node janus-peer-bridge.mjs AGENT INPUT OUTPUT --public-text|--public-native-receipt");
  const data=await readFile(inputPath);
  if(data.length>65536)throw Error("INPUT_SIZE_HOLD");
  const input=new TextDecoder("utf-8",{fatal:true}).decode(data);
  const payload=mode==="--public-native-receipt"?extractNative(JSON.parse(input)):{text:input};
  const result=await queryPeer({agent,...payload,session:randomUUID(),
    token:process.env.JANUS_CLAWDBOT_GATEWAY_TOKEN,port:Number(process.env.JANUS_CLAWDBOT_PORT||18789)});
  await writeFile(outputPath,JSON.stringify(result,null,2)+"\n",{flag:"wx",mode:0o600});
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  main().catch(e=>{console.error("JANUS_PEER_HOLD:",e.message);process.exitCode=1;});
