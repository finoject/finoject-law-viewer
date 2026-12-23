const assert=require('node:assert/strict');
const {pdfs}=require('../law-viewer/guidance');
const index=require('../law-viewer-site/data/index.json');
for(const doc of pdfs){
 const {blocks,...meta}=require('../law-viewer-site/data/'+doc.key+'.json');
 assert.deepEqual(index.laws.find(l=>l.law_id===doc.key),meta);
 assert.equal(new Set(blocks.map(b=>b.num)).size,blocks.length);
 assert.ok(blocks.length>=doc.min);
 if(doc.type==='FAQ'){
   const questions=blocks.filter(b=>b.num.startsWith('FAQ '));
   assert.ok(questions.length>=doc.min);
   for(const b of questions){
     assert.equal(b.body.match(/【Ｑ[０-９]*】/g)?.length,1);
     assert.equal(b.body.match(/【Ａ】/g)?.length,1);
   }
 }
}
