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

// Verify both official series in display order, including the separate electronic-trading text.
const catalog=require('../law-viewer/fsa-catalog');
const third=index.laws.filter(l=>l.type==='事務ガイドライン');
const supervisory=index.laws.filter(l=>l.type==='監督指針');
assert.deepEqual(third.map(x=>x.law_id.slice(10)), '01 02 03 05 07 07-2 09a 09b 10 11 12 13 14 15 16 17 18'.split(' '));
assert.equal(supervisory.length,13);
assert.deepEqual(supervisory.map(x=>x.law_id),catalog.supervision.map(g=>g.key));
for(const l of [...third,...supervisory]){
 const {blocks,...meta}=require('../law-viewer-site/data/'+l.law_id+'.json');
 assert.deepEqual(l,meta);
 assert.equal(blocks.length,l.article_count);
 assert.ok(!l.title.includes('保険'));
 assert.match(l.egov_url,/^https:\/\/www\.fsa\.go\.jp\//);
 for(const [,url] of l.attachments||[]) assert.match(url,/^https:\/\/www\.fsa\.go\.jp\//);
}
const electronic=require('../law-viewer-site/data/fsa-guide-17.json').blocks;
assert.equal(electronic[0].num,'Ⅰ');
assert.ok(electronic.some(b=>b.num==='Ⅰ-1-1'&&b.cap.includes('電子決済手段')));
const sample={file:'17.pdf',key:'fsa-guide-17',skip:1};
const body='Ⅰ 総則\nⅠ－１ 範囲\n記載……本文\n   2\n\f続き。\n   3\n';
assert.equal(catalog.parse(sample,'目次\f'+body)[1].body,'記載……本文続き。');
assert.throws(()=>catalog.parse(sample,'表紙\f目次\f'+body),/開始ページ/);
