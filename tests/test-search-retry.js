// 検索の送り直し（index.html）と、一覧の絞り込み（build-reference.js の出力）
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'law-viewer-site/index.html'),'utf8');
const src=html.match(/async function fetchRanked\(q, offset\)\{[\s\S]*?\n\}\n/)[0];
function run(plan,onCall){
  const box={now:0,calls:[]};
  const make=new Function('fetch','setTimeout','clearTimeout','Date',`let gCtl,gRefs=false,gScope='all';const SEARCH_API='x';${src};return {fetchRanked,abort:()=>gCtl.abort()}`);
  let t=[],id=0;
  const set=(f,ms)=>{t.push({f,at:box.now+ms,id:++id});return id},clear=i=>{t=t.filter(x=>x.id!==i)};
  const tick=async()=>{for(let i=0;i<8;i++)await new Promise(ok=>setImmediate(ok));if(!t.length)return false;t.sort((a,b)=>a.at-b.at);const x=t.shift();box.now=x.at;x.f();return true};
  const fetch=(u,o)=>{box.calls.push(box.now);const s=plan[box.calls.length-1];onCall?.(box.calls.length,api);
    if(s==='hang')return new Promise((_,no)=>o.signal.addEventListener('abort',()=>no(Error('abort'))));
    if(s==='cut')return Promise.reject(Error('cut'));
    return Promise.resolve({ok:s===200,status:s==='empty'?200:s,json:async()=>s==='empty'?{}:{articles:{results:[1]}},...(s==='empty'?{ok:true}:{})})};
  const api=make(fetch,set,clear,{now:()=>box.now});
  return (async()=>{let done=false,out;const p=api.fetchRanked('語',0).then(x=>{done=true;out=x});while(!done){if(!await tick()&&!done){for(let i=0;i<8;i++)await new Promise(ok=>setImmediate(ok));if(!t.length&&!done)throw Error('止まった')}}await p;return {out,calls:box.calls.length,now:box.now}})();
}
(async()=>{
  for(const [plan,calls,ok] of [[[200],1,true],[[502,200],2,true],[[502,'cut',200],3,true],[[429,200],2,true],[['empty',200],2,true],[[502,502,502],3,false],[[400],1,false]]){
    const r=await run(plan);assert.equal(r.calls,calls,plan+' の送信回数');assert.equal(!!r.out,ok,plan+' の結果');
  }
  const slow=await run(['hang','hang','hang']);assert.ok(!slow.out&&slow.now<=12000,'12秒以内に終える '+slow.now);
  const stopped=await run([502,200],(n,api)=>api.abort());assert.equal(stopped.calls,1,'次の検索が始まったら送り直さない');
  const out=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'ref-')),'public');
  execFileSync(process.execPath,[path.join(root,'law-viewer/build-reference.js'),path.join(root,'law-viewer-site'),out]);
  const page=fs.readFileSync(path.join(out,'reference/index.html'),'utf8');
  const rows=[...page.matchAll(/<li data-core="([01])" data-find="([^"]*)">/g)].map(m=>({dataset:{core:m[1],find:m[2]},hidden:false}));
  const el={q:{value:'',addEventListener(e,f){this.f=f}},find:{addEventListener(){}},count:{},none:{}},tabs=['','1','0'].map(v=>({dataset:{tab:v},setAttribute(){},addEventListener(e,f){this.f=f}}));
  new Function('document',page.match(/<script>(\(\(\)=>\{const \$=[\s\S]*?)<\/script>/)[1])({getElementById:x=>el[x],querySelectorAll:s=>s.startsWith('#laws')?rows:tabs});
  const count=(q,tab=0)=>{tabs[tab].f();el.q.value=q;el.q.f();const n=rows.filter(r=>!r.hidden).length;assert.equal(el.count.textContent,n+'件');assert.equal(el.none.hidden,n>0);return n};
  const core=JSON.parse(fs.readFileSync(path.join(root,'law-viewer-site/data/index.json'))).laws.length;
  assert.equal(count(''),rows.length);assert.equal(count('',1),core);assert.equal(count('',2),rows.length-core);
  assert.equal(count('金商法施行令'),1);assert.equal(count('４２１ＡＣ００００００００５９'),1);assert.equal(count('存在しない法令名'),0);assert.ok(count('金商法')>5);
  fs.rmSync(path.dirname(out),{recursive:true});
  console.log('OK search retry and reference filter');
})().catch(e=>{console.error(e);process.exit(1)});
