'use strict';
// Offline repair. Inputs are the revision-pinned current data/source files and
// e-Gov law_data JSON files named <previous revision_id>.json in --prior.
// No crawling and no revision changes. Validate all inputs before writing.
const fs=require('node:fs'), path=require('node:path'),assert=require('node:assert/strict');
const {extractBlocks}=require('./fetcher');
const diff=require('./diff');
const DATA=path.resolve(__dirname,'../law-viewer-site/data');
function read(file){return JSON.parse(fs.readFileSync(file,'utf8'))}
function parse(source,id,revision){
  assert.equal(source.law_id??source.law_info?.law_id,id);
  assert.equal(source.revision_id??source.revision_info?.law_revision_id,revision);
  assert.equal(source.law_full_text?.tag,'Law');
  return extractBlocks(source.law_full_text);
}
function rebuild(prior,write){
  const updated=[],comparisons=[];
  let headers=0,parents=0,docCount=0;
  for(const f of fs.readdirSync(path.join(DATA,'source')).filter(f=>/^[0-9A-Z]{15}\.json$/.test(f))){
    const id=f.slice(0,-5);
    const file=fs.existsSync(path.join(DATA,f))?path.join(DATA,f):path.join(DATA,'delegates',f);
    const d=read(file), blocks=parse(read(path.join(DATA,'source',f)),id,d.revision_id);
    const signature=bs=>bs.filter(b=>b.t==='a'&&!b.unnumbered).map(b=>[b.num,b.cap,b.body,b.figs]);
    assert.deepEqual(signature(blocks),signature(d.blocks),id+' article index or text changed');
    headers+=blocks.filter(b=>b.unnumbered).length;
    parents+=blocks.flatMap(b=>b.tables||[]).filter(t=>t.paragraph).length;
    docCount++;
    if(JSON.stringify(blocks)!==JSON.stringify(d.blocks))updated.push([file,JSON.stringify({...d,blocks})]);
    const delta=path.join(DATA,'diff',f);
    if(!fs.existsSync(delta))continue;
    const {articles,generatedAt,...meta}=read(delta);
    assert.equal(meta.law_id,id);
    assert.equal(meta.to_revision,d.revision_id);
    assert(/^[A-Z0-9_]+$/.test(meta.from_revision));
    const old=parse(read(path.join(prior,meta.from_revision+'.json')),id,meta.from_revision);
    const next=diff.computeArticleDiff(old,blocks);
    comparisons.push([meta,next]);
    console.log(id,articles.length,'->',next.length,'changes',next.map(a=>a.status+':'+a.num).slice(0,6).join(' '));
  }
  let changed=0;
  if(write){
    for(const [file,content] of updated){
      fs.writeFileSync(file+'.tmp',content);
      fs.renameSync(file+'.tmp',file);
    }
    for(const [meta,rows] of comparisons)if(diff.writeLawDiff(DATA,meta,rows))changed++;
    if(changed)diff.writeDiffIndex(DATA);
  }
  console.log({write,docCount,updated:updated.length,headers,parents,comparisons:comparisons.length,changed});
}
if(require.main===module){
  const n=process.argv.indexOf('--prior');
  if(n<0||!process.argv[n+1])throw Error('Specify --prior <folder> [--write]');
  rebuild(path.resolve(process.argv[n+1]),process.argv.includes('--write'));
}
module.exports={parse};
