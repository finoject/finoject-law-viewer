'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {extractBlocks,kanjiNum,DATA}=require('../law-viewer/fetcher');
const {computeArticleDiff,blockText,writeLawDiff,writeDiffIndex}=require('../law-viewer/diff');
const xml=(tag,children=[],attr={})=>({tag,children,attr});
const table=value=>xml('Table',[xml('TableRow',[xml('TableColumn',[xml('Sentence',[value])],{rowspan:'2'})])]);
const paragraph=(n,...nodes)=>xml('Paragraph',[xml('ParagraphNum',[String(n)]),...nodes],{Num:String(n)});
const supp=(law,body)=>xml('SupplProvision',[xml('SupplProvisionLabel',['附　則']),...body],{AmendLawNum:law});
const appendix=(value,tag='AppdxTable')=>xml(tag,[xml(tag+'Title',['別表']),table(value)]);
const blocks=(...nodes)=>extractBlocks(xml('LawBody',nodes));
const a=supp('令和7年法律第8号',[paragraph(1,'施行する。')]);
const b=supp('令和8年法律第9号',[paragraph(1,'施行する。')]);
const base=blocks(a,appendix('同じ'));
const next=blocks(a,b,appendix('同じ'));
const additions=computeArticleDiff(base,next);
assert.equal(additions.length,1);
assert.equal(additions[0].num,'附則');
assert.ok(additions[0].unnumbered);
assert.equal(additions[0].amend_law_num,'令和8年法律第9号');
assert.equal(next.filter(x=>x.t==='a')[0].scope,'appendix');
assert.deepEqual(next.filter(x=>x.t==='h').map(x=>x.supplement_index),[0,1]);
const delta=computeArticleDiff(base,blocks(a,appendix('変更')));
assert.equal(delta.length,1);
assert.equal(delta[0].scope,'appendix');
assert.equal(delta[0].new,'変更');
const inside=supp('令和7年法律第8号',[appendix('同じ','SupplProvisionAppdxTable')]);
assert.deepEqual(computeArticleDiff(blocks(inside),blocks(appendix('同じ'))).map(x=>[x.scope,x.status]),
 [['appendix','added'],['supplementary_appendix','deleted']]);
const form=src=>blocks(xml('AppdxStyle',[xml('AppdxStyleTitle',['様式']),xml('Fig',[],{src})]));
assert.deepEqual(computeArticleDiff(form('./pict/a.pdf'),form('./pict/a.pdf')),[]);
assert.equal(computeArticleDiff(form('./pict/a.pdf'),form('./pict/b.pdf'))[0].attachment_references_changed,true);
const [embedded]=blocks(xml('Article',[xml('ArticleTitle',['第1条']),paragraph(1,table('A')),
 paragraph(2,xml('Item',[xml('ItemTitle',['一']),table('B')]))]));
assert.deepEqual(embedded.tables.map(t=>t.paragraph),[1,2]);
assert.match(blockText(embedded),/A[\s\S]*B/);
const root=fs.mkdtempSync(path.join(os.tmpdir(),'deck-diff-'));
try{
 const meta={law_id:'test',from_revision:'test_old',to_revision:'test_new'};
 writeLawDiff(root,meta,delta);
 assert.equal(writeDiffIndex(root).length,1);
 const row=JSON.parse(fs.readFileSync(path.join(root,'diff/test.json'))).articles[0];
 const url=new URL(row.deck_url);
 assert.deepEqual(url.searchParams.getAll('i'),['0']);
 assert.equal(url.searchParams.get('revision_id'),meta.to_revision);
 assert.equal(writeLawDiff(root,meta,delta),false);
 writeLawDiff(root,{...meta,from_revision:'test_new',to_revision:'test_later'},[]);
 assert.deepEqual(writeDiffIndex(root),[]);
}finally{fs.rmSync(root,{recursive:true,force:true})}

// Compare directly with pinned e-Gov table cells, including ordering and spans.
const read=name=>JSON.parse(fs.readFileSync(path.join(DATA,name+'.json')));
const tree=(n,tag)=>typeof n==='string'?[]:n.tag===tag?[n]:(n.children||[]).flatMap(x=>tree(x,tag));
const plain=n=>typeof n==='string'?n:n.children.map(plain).join('');
const norm=s=>s.replace(/\s+/g,'');
let tables=0,rows=0,cells=0;
for (const [revision,cases] of [
 ['421AC0000000059_20260812_508AC0000000064',{'37_2':34,'62_8':16,'62_17':6,'63_22_15':27,'101':19}],
 ['505M60000002048_20260601_508M60000002051',{'21':47}],
]){
 const id=revision.slice(0,15),doc=read(id),source=read('source/'+id);
 assert.equal(source.revision_id,doc.revision_id);
 const main=tree(source.law_full_text,'MainProvision')[0],articles=tree(main,'Article');
 for (const [num,total] of Object.entries(cases)){
  const article=articles.find(a=>a.attr.Num===num);
  if(doc.revision_id!==revision&&!article)continue;
  const title=kanjiNum(plain(tree(article,'ArticleTitle')[0]));
  const b=doc.blocks.find(x=>!x.scope&&x.num===title);
  const expected=tree(article,'Paragraph').flatMap(p=>tree(p,'Table').map(t=>[Number(p.attr.Num),t]));
  assert.equal(expected.length,b.tables?.length||0);
  let rowCount=0;
  for(const [index,[p,t]] of expected.entries()){
   tables++;
   assert.equal(b.tables[index].paragraph,p);
   const real=b.tables[index].rows;
   const raw=t.children.filter(r=>/^Table(Header)?Row$/.test(r.tag));
   assert.equal(raw.length,real.length); rowCount+=raw.length;
   for(const [n,r] of raw.entries()){
    const cols=r.children.filter(c=>/^Table(Header)?Column$/.test(c.tag));
    assert.equal(cols.length,real[n].cells.length);
    for (const [j,col] of cols.entries()){
     const got=real[n].cells[j];cells++;
     assert.equal(norm(got.t),norm(kanjiNum(plain(col))),id+' '+num+' row '+n+' column '+j);
     assert.equal(got.rs,Number(col.attr?.rowspan||1));
     assert.equal(got.cs,Number(col.attr?.colspan||1));
     assert.equal(got.ct,col.attr?.BorderTop==='none');
    }
   }
  }
  if(doc.revision_id===revision)assert.equal(rowCount,total);
  assert.doesNotMatch(blockText(b),/⟦TBL:/);rows+=rowCount;
 }
}
console.log({tables,rows,cells});
const [meta,items,notes]=JSON.parse(fs.readFileSync(path.join(DATA,'../delegation-data.js'),'utf8').slice('window.DeckMap='.length).trim().slice(0,-1));
const cache={};
const block=(key,i)=>(cache[key]??=read(meta[key][0]).blocks.filter(b=>b.t==='a'))[i];
const edges=items.filter(([key,i])=>key==='L'&&block(key,i).num==='第62条の8');
assert.deepEqual(edges.map(([, ,p,t,,,[[key,i,q]]])=>[p,t,block(key,i).num,q]),
 [[2,0,'第19条の4',0],[3,0,'第21条',3],[2,1,'第19条の6',0]]);
assert.equal(notes[190][0],'読替後');
const {checkReview}=require('./test-core-review');
for(const n of [234,235,236]){
 const [key,i,q]=items[n][6][0];
 assert.equal(block(key,i).num,'第27条');
 assert.equal(q,n-233);
 if(checkReview(n,notes[n],'条項の明示引用'))continue;
 assert.match(notes[n][1],/機械照合。人手確認前/);
 assert.ok(notes[n][1].includes('第63条の11第2項'+(n===234?'前段':'後段')));
 assert.ok(notes[n][1].includes(['暗号資産を管理するとき','内閣府令で定める要件','内閣府令で定める方法'][n-234]));
}
