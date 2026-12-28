// Joins the shards and scores caption -> photo retrieval: node score.mjs siglip_base-patch16-224_q4
import fs from 'fs';const n=process.argv[2];const R=fs.readdirSync('out').filter(f=>f.startsWith(`sh_${n}_`)).map(f=>JSON.parse(fs.readFileSync(`out/${f}`)));
const I=R.flatMap(r=>r.I),Q=R.flatMap(r=>r.Q),N=I.length,med=a=>a.sort((x,y)=>x-y)[a.length>>1];
for(const d of [I[0].length,256]){const c=v=>{v=v.slice(0,d);const h=Math.hypot(...v);return v.map(x=>x/h)};const A=I.map(c),B=Q.map(c);let a=0,b=0;B.forEach((q,k)=>{const s=A.map(v=>v.reduce((z,x,j)=>z+x*q[j],0)),r=s.filter(x=>x>s[k]).length;a+=r<1;b+=r<5});console.log(n,`N=${N} d=${d} R@1=${(a/N*100).toFixed(1)} R@5=${(b/N*100).toFixed(1)}`)}
console.log('median img ms',med(R.flatMap(r=>r.ts)).toFixed(0),'txt',med(R.flatMap(r=>r.tt)).toFixed(0));
