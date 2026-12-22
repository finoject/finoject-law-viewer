// Run after regenerating the review manifest with python3 law-viewer/delegations.py.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '../law-viewer-site');
const file = fs.readFileSync(path.join(root,'delegation-data.js'),'utf8');
const [meta, rows, notes, headings, external, proof] = JSON.parse(file.slice('window.DeckMap='.length).trim().slice(0,-1));
const blocks = {};
for (const [k,[id,revision]] of Object.entries(meta)) {
  const d = JSON.parse(fs.readFileSync(path.join(root,'data',external.includes(id)?'delegates':'',id+'.json')));
  assert.equal(d.revision_id,revision,'Review before enabling '+id);
  blocks[k]=d.blocks.filter(b=>b.t!=='h');
}
function dest(n){
  return rows[n][6].map(([k,i,p])=>[k,i<0?'*':blocks[k][i].num,p]);
}
for (const [n,[k,i,p,t,word,context,targets,sup]] of rows.entries()){
  assert.ok(blocks[k][i] && context.includes(word));
  if(!targets.length)assert.ok(notes[n]?.[1], 'Missing reason '+n);
  if(['未特定','包括委任'].includes(notes[n]?.[0]))assert.equal(targets.length,0);
  if(n<437)assert.ok(targets.length || notes[n]?.[1]);
  if(n>=437 && targets.length)assert.ok(notes[n]||proof[n][1].length===targets.length);
  if (sup) assert.ok(Object.keys(headings[k]).some(j=>+j<=i));
  for (const [a,b,q] of targets) {
    assert.ok(b===-1 || blocks[a][b]);
    if(q>1)assert.match(blocks[a][b].body,new RegExp('^'+q+'[ 　]','m'));
  }
}
assert.equal(rows.length,5729);
assert.equal(Object.keys(meta).length-external.length,40);
for(const k of Object.keys(meta))assert.ok(rows.some(r=>r[0]===k||r[6].some(x=>x[0]===k)),meta[k][2]);
function route(k,num,p,word){
  const r=rows.findIndex(([a,i,h,t,w])=>a===k&&blocks[a][i].num===num&&h===p&&w===word);
  return dest(r);
}
assert.deepEqual(route('417AC0000000086','第59条',4,'政令'),[['417CO0000000364','第1条',1]]);
assert.deepEqual(route('417CO0000000364','第1条',1,'法務省令'),[['418M60000010012','第230条',1]]);
assert.deepEqual(route('324AC0000000228','第52条',1,'政令'),[['324CO0000000414','第4条',1]]);
assert.deepEqual(route('324CO0000000414','第4条',1,'経済産業省令'),[['324M50000400077','第2条',1]]);
assert.equal(rows.slice(0,437).filter(r=>r[6].length).length,394);
assert.deepEqual([51,52,53].flatMap(dest),[['O','第7条',0],['O','第8条',1],['O','第8条',2]]);
assert.deepEqual(dest(374),[['P','第30条の2',0]]);
for(const n of [98,99,101]) assert.deepEqual(dest(n),[['O','第12条の4',0]]);
assert.deepEqual(dest(324),[['J','第13条',2]]);
assert.equal(notes[272][0],'読替前');
assert.equal(notes[319][0],'未特定');
assert.equal(notes[325][0],'施行期日');
assert.deepEqual(dest(2310),[['332M50000040012','第7条',0]]);
assert.deepEqual(dest(2302),[['419M60000002062','第9条',0]]);
assert.deepEqual(dest(4268),[]);
assert.deepEqual(dest(4273),[['415CO0000000507','第3条',2]]);
assert.deepEqual(dest(5513),[['506M60000002102','本則',1]]);
assert.deepEqual(dest(5728).map(x=>x[1]),['第1条','第2条','第3条']);
console.log('OK',rows.length,'occurrences');

assert.deepEqual(dest(1164),[['419M60000002052','第44条の2',0]]);
assert.deepEqual(dest(2846),[['419M60000002052','第208条の24',1]]);
assert.deepEqual(dest(665),[]);
assert.deepEqual(dest(2337),[['340CO0000000321','第38条',12]]);
assert.deepEqual(dest(4213).map(x=>x[2]),[2,3,4]);
assert.deepEqual(dest(4222),[['J','第13条',2]]);
assert.deepEqual(dest(5456),[['403M50000400049','第15条の2',1]]);
assert.deepEqual(dest(5495),[['403M50000400049','第23条',3]]);
assert.deepEqual(dest(5715),[['403M50000400049','第14条の2',1]]);
assert.deepEqual(dest(1477),[['419M60000002052','第239条の2',2]]);
assert.deepEqual(dest(1479),[['419M60000002052','第239条の2',1]]);
assert.equal(dest(2977).length,5);
for (const [id, held] of Object.entries(require('../law-viewer/pending-links.json'))) {
  for(const candidate of held) assert.ok(!rows[id][6].some(t=>JSON.stringify(t)===JSON.stringify(candidate)), 'Unreviewed link '+id);
}
