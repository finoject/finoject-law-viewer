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
  if(n<437)assert.ok(targets.length || notes[n]?.[1]);
  if(n>=437 && targets.length)assert.ok(notes[n]||proof[n][1].length===targets.length);
  if (sup) assert.ok(Object.keys(headings[k]).some(j=>+j<=i));
  for (const [a,b,q] of targets) {
    assert.ok(b===-1 || blocks[a][b]);
    if(q>1)assert.match(blocks[a][b].body,new RegExp('^'+q+'[ 　]','m'));
  }
}
assert.equal(rows.length,5727);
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
console.log('OK',rows.length,'occurrences');
