// One model over the 500 photos: node embed.mjs siglip:base-patch16-224:q4   (SHARD=0/7 for a slice, TOK=140 for EmbeddingGemma image tokens)
import * as T from "@huggingface/transformers"; import fs from "fs";
const [,,name]=process.argv; const N=500, so={intraOpNumThreads:8,interOpNumThreads:1};
const [S,K]=(process.env.SHARD||"0/1").split("/").map(Number);const rows=fs.readFileSync('rows.jsonl','utf8').trim().split('\n').map(JSON.parse).slice(0,N).filter((_,k)=>k%K===S);
const o=(dtype,x={})=>({device:'cpu',dtype,session_options:so,...x});
const norm=t=>t.normalize(2,-1).tolist();
let img,txt;
if(name.startsWith('eg2')){
  const id='onnx-community/embeddinggemma-2-ONNX', d=name.split(':')[1];
  const p=await T.AutoProcessor.from_pretrained(id); if(process.env.TOK){p.image_processor.max_soft_tokens=+process.env.TOK} const m=await T.AutoModel.from_pretrained(id,o(d));
  img=async i=>norm((await m(await p(null,i))).sentence_embedding)[0];
  txt=async s=>norm((await m(await p([`task: search result | query: ${s}`]))).sentence_embedding)[0];
}else if(name.startsWith('siglip')){
  const [,v,d]=name.split(':'), id=`onnx-community/siglip2-${v}-ONNX`;
  const p=await T.AutoProcessor.from_pretrained(id), tk=await T.AutoTokenizer.from_pretrained(id);
  const vm=await T.SiglipVisionModel.from_pretrained(id,o(d)), tm=await T.SiglipTextModel.from_pretrained(id,o('q8'));
  img=async i=>norm((await vm(await p(i))).pooler_output)[0];
  txt=async s=>norm((await tm(tk([s.toLowerCase()],{padding:'max_length',max_length:64,truncation:true}))).pooler_output)[0];
}else{
  const [,v,d]=name.split(':'), clip=v==='clip', id=clip?'Xenova/clip-vit-base-patch16':'plhery/mobileclip2-onnx';
  const f=x=>clip?{}:{model_file_name:`${v}/${x}`};
  const p=await T.AutoProcessor.from_pretrained(id,clip?{}:{config_file_name:`onnx/${v}/preprocessor_config.json`});
  const tk=await T.AutoTokenizer.from_pretrained('Xenova/clip-vit-base-patch16');
  if(v==='b'||v==='l14'){p.image_processor.size={shortest_edge:224};p.image_processor.crop_size={height:224,width:224}} const vm=await T.CLIPVisionModelWithProjection.from_pretrained(id,o(d,f('vision_model'))), tm=await T.CLIPTextModelWithProjection.from_pretrained(id,o(d,f('text_model')));
  img=async i=>norm((await vm(await p(i))).image_embeds)[0];
  txt=async s=>{const e=tk([s],{padding:'max_length',max_length:77,truncation:true});if(!clip){const d=e.input_ids.data;let z=0;for(let j=0;j<d.length;j++){if(z)d[j]=0n;else if(d[j]===49407n)z=1}}return norm((await tm(e)).text_embeds)[0]};
}
const I=[],ts=[],tt=[];
for(const r of rows){const im=await T.RawImage.read(`img/${r.i}.jpg`);const t=performance.now();I.push(await img(im));ts.push(performance.now()-t)}
const Q=[];for(const r of rows){const t=performance.now();Q.push(await txt(r.c));tt.push(performance.now()-t)}
fs.writeFileSync(`out/sh_${process.env.TOK?'t'+process.env.TOK+'_':''}${name.replace(/[:]/g,'_')}_${S}.json`,JSON.stringify({ids:rows.map(r=>r.i),I,Q,ts,tt}));
