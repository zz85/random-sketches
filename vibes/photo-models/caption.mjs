// Caption, tags and category as JSON for 8 photos: node caption.mjs onnx-community/LFM3-VL-2B-ONNX
import * as T from '@huggingface/transformers';
const id=process.argv[2]; const p=await T.AutoProcessor.from_pretrained(id);
const qwen=id.includes('Qwen'), C=qwen?T.Qwen3_5ForConditionalGeneration:T.AutoModelForImageTextToText;
const m=await C.from_pretrained(id,{device:'cpu',dtype:'q4',session_options:{intraOpNumThreads:8}});
const q='Return only JSON: {"caption": one short sentence, "tags": [5 lowercase keywords], "category": one of "people","pets","nature","food","city","sports","document","other"}';
const pr=p.apply_chat_template([{role:'user',content:[{type:'image'},{type:'text',text:q}]}],{add_generation_prompt:true,enable_thinking:false});
for(const i of [0,17,42,88,133,210,305,444]){const im=await T.RawImage.read(`img/${i}.jpg`);const t=performance.now();
const x=qwen?await p(pr,im):await p(im,pr,{add_special_tokens:false});
const o=await m.generate({...x,max_new_tokens:120,do_sample:false});const n=x.input_ids.dims.at(-1);
console.log(i,((performance.now()-t)/1000).toFixed(1)+'s',`in=${n} out=${o.dims[1]-n}`,p.batch_decode(o.slice(null,[n,null]),{skip_special_tokens:true})[0].replace(/\s+/g,' '))}
