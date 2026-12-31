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
assert.equal(rows.length,6668);
// 条文が自分自身（同じ法令の同じ条・同じ項）を委任先に挙げることはない
for(const [n,[k,i,p,,,,targets]] of rows.entries())for(const [a,b,q] of targets)assert.ok(a!==k||b!==i||(q&&p&&q!==p),'Self reference '+n);
// 説明文の「参照先」は、画面では受け側と言い直す
{
  const src=fs.readFileSync(path.join(root,'delegation.js'),'utf8');
  const m=src.match(/return notes\[n\]\[1\](\.replace\(.*\));\n/);
  const say=new Function('s','return s'+m[1]);
  assert.equal(say('「法」の定義は参照先の第1条第1項。'),'受け側の「法」は、その受け側の第1条第1項で定義されています。');
  for(const x of Object.values(notes))assert.doesNotMatch(say(x?.[1]||''),/の定義は(?:先頭の)?参照先の/);
}
assert.deepEqual(dest(186),[['E','第15条',0]]);
assert.deepEqual(dest(6667),[['E','第16条',0]]);
assert.equal(rows[186][2],1);
assert.equal(rows[6667][2],2);
assert.equal(rows[6667][4],'準用');
const {checkReview}=require('./test-core-review');
checkReview(6667,notes[6667],'準用');
if(!checkReview(197,notes[197],'参照元経由')){
  assert.match(notes[197][1],/第2項の直接引用はありません/);
}
assert.deepEqual(dest(197),[['E','第39条',0]]);
assert.deepEqual(dest(3046),[['420CO0000000020','第17条の2',1]]);
assert.deepEqual(dest(3047),[['420M60000F5A001','第31条の4',1]]);
assert.deepEqual(dest(3048),[['420M60000F5A001','第31条の4',2]]);
assert.equal(Object.keys(meta).length-external.length,52);
for(const k of Object.keys(meta))assert.ok(rows.some(r=>r[0]===k||r[6].some(x=>x[0]===k)),meta[k][2]);
for(let n=6655;n<=6658;n++){
  assert.deepEqual(dest(n).map(t=>t.slice(1)),[['第2条',1],['第16条',0]]);
  assert.equal(notes[n][0],'準用');
}
assert.deepEqual(dest(6659),[['428M60000008005','第1条',1]]);
assert.equal(notes[6665][0],'未特定');
assert.deepEqual(dest(6539),[['351M50000400089','第152条',1]]);
assert.deepEqual(dest(6540),[['351M50000400089','第152条',2]]);
assert.deepEqual(dest(6637),[['408M50000040005','第47条',1]]);
assert.deepEqual(dest(6666),[['405CO0000000031','第12条',1]]);
assert.deepEqual(dest(6555),[['357M50000040016','第33条',0]]);
assert.deepEqual(dest(6620),[['408M50000040005','第13条',1]]);
assert.deepEqual(dest(6625),[['410M50000040124','第3条の3',1]]);
assert.deepEqual(dest(6633),[['423M60001F9A001','第98条',1]]);
assert.equal(notes[6634][0],'引用項に差異');
assert.deepEqual(dest(6510),[['418M60000010050','本則',1]]);
for (const n of [6567,6569,6571]) {
  assert.equal(notes[n][0],'読替前');
  assert.equal(notes[n+1][0],'読替後');
  assert.equal(meta[dest(n)[0][0]][0],'418M60000010012');
  assert.equal(meta[dest(n+1)[0][0]][0],'408M50000040005');
}
assert.equal(notes[6638][0],'読替えで削除');
assert.equal(dest(6499).length,3);
for(let n=0;n<9;n++)assert.equal(notes[n][0],'対応条文');
assert.equal(notes[6342][0],'対応条文');
assert.deepEqual(dest(6343),[['336M50000400095','第69条',2]]);
assert.equal(notes[6344][0],'関連条文');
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
assert.equal(notes[319][0],'現行府令に公告方法の指定なし');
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
assert.deepEqual(dest(2071),[['340CO0000000321','第33条',1]]);
assert.deepEqual(dest(2072),[['340CO0000000321','第33条の2',1]]);
assert.deepEqual(dest(758),[['348M50000040005','第19条の5',2]]);
assert.deepEqual(dest(905),[['406M50000040095','第11条',0],['406M50000040095','第24条',1]]);
for(const [id,first,count] of [[5717,1,3],[5718,4,85],[5719,89,50],[5720,139,19]]){
  assert.deepEqual(dest(id),Array.from({length:count},(_,j)=>['504M60000400015','第'+(first+j)+'条',1]));
}
for(const [id,article] of [[6225,6],[6227,8],[6269,31],[6271,33],[6291,50],[6293,52],[6355,80],[6357,82],[6361,84]]){
  assert.deepEqual(dest(id),[['336M50000400095','第'+article+'条',0]]);
}
assert.deepEqual(dest(60),[['F','第3条',0]]);
assert.deepEqual(dest(143),[['G','第3条',0]]);
assert.deepEqual(dest(329),[['O','第6条',1]]);
assert.deepEqual(dest(331),[['O','第6条',2]]);
for(const id of [1935,3584,4769,4976,5291]){
  const [[a,b,q]]=rows[id][6];
  assert.equal(q,0);
  const body=blocks[a][b].body;
  for(const phrase of ['業務規程の内容を説明','結果を記載した書類','意見書を添付'])assert.ok(body.includes(phrase));
}
const verified=require('../law-viewer/verified-citations.json');
for(const [id,entry] of Object.entries(verified)){
  const [k,,,,,,targets]=rows[id];
  assert.equal(meta[k][1],entry.from);
  if (rows[id][7]) {
    assert.equal(targets.length,1);
    const [[a,b]]=targets;
    assert.deepEqual([blocks[k][rows[id][1]].section,blocks[a][b].section],entry.sections);
    assert.ok(entry.sections.every(label=>label.replace(/\s/g,'').startsWith('附則')));
  }
  assert.ok(targets.length);
  assert.deepEqual(targets.map(([a])=>meta[a][1]),[].concat(entry.to));
  const anchors=entry.anchors ?? targets.map(()=>entry.citation);
  assert.equal(anchors.length,targets.length);
  for(const [index,[a,b,q]] of targets.entries()){
    const pieces=blocks[a][b].body.split(/\n(?=\d+[ 　])/);
    const receiver=q ? pieces.find((s,j)=>(j ? parseInt(s,10) : 1)===q) : blocks[a][b].body;
    if (!q && blocks[a][b].num==='別表' && blocks[a][b].tables) {
      assert.ok(blocks[a][b].tables.some(t=>t.rows.some(row=>
        row.cells[0].t===anchors[index] && row.cells[1]?.t.startsWith(meta[k][2]))),id+' missing registration row');
    } else assert.ok(receiver.includes(anchors[index]),id+' missing citation');
  }
  assert.deepEqual(notes[id].slice(0,2),entry.note);
  if(entry.forms){
    assert.deepEqual(notes[id][4],entry.forms);
    for(const [label,link] of entry.forms){
      const url=new URL(link);
      assert.equal(url.origin,'https://laws.e-gov.go.jp');
      assert.ok(targets.some(([a,b])=>url.pathname==='/api/2/attachment/'+meta[a][1]
        && blocks[a].some(form=>form.figs?.some(fig=>'./'+fig===url.searchParams.get('src'))
          && label===meta[a][2]+' '+form.num+'（PDF）' && blocks[a][b].body.includes(form.num))),id);
    }
  }
  if(entry.anchors) assert.equal(entry.note[0],'対応条文');
  else assert.ok(entry.note[1].includes(entry.citation));
}
const followup=require('../law-viewer/followup.json').updates;
const individual=require('../law-viewer/individual-links.json');
assert.equal(Object.keys(individual.updates).length,3995);
for(const [id,[kind,why,ts]] of Object.entries(individual.updates)){
  assert.ok(why && !proof[id]);
  if (followup[id]) {assert.equal(kind,'未特定');assert.equal(ts.length,0);continue;}
  assert.deepEqual(notes[id].slice(0,2),verified[id]?.note ?? [kind,why]);
  assert.deepEqual(rows[id][6],verified[id]?.targets ?? ts);
}
for(const type of ['court','supplement']){
  for(const [id,data] of Object.entries(individual[type])){
    assert.deepEqual(notes[id][3],[type,...data]);
    if(type==='court')assert.match(data[2],/^https:\/\/www\.courts\.go\.jp\//);
    else assert.ok(meta[data[0]] && data[1]>0 && data[2]);
  }
}
for(const id of [1341,1342,1343])assert.deepEqual(dest(id),[['419M60000002052','第'+(176+id-1341)+'条',1]]);
for (const [id, held] of Object.entries(require('../law-viewer/pending-links.json'))) {
  for(const candidate of held) {
    const checked=individual.updates[id]||require('../law-viewer/checked-links.json').updates[id];
    if(checked?.[2].some(t=>JSON.stringify(t)===JSON.stringify(candidate))) continue;
    assert.ok(!rows[id][6].some(t=>JSON.stringify(t)===JSON.stringify(candidate)), 'Unreviewed link '+id);
  }
}

assert.equal(external.length,109);
assert.equal(rows.filter(([k])=>!external.includes(meta[k][0])).length,6378);
assert.equal(dest(1216).length,18);
assert.equal(dest(1224).length,13);
for(const j of [3012,3013,3014])assert.deepEqual(dest(j),[['420CO0000000020','第12条',j-3011]]);
for(const j of [4201,4202,4203,4204,4205,4206,4207])assert.equal(dest(j)[0][1],'第220条');
assert.equal(notes[4912][0],'引用項に差異');
assert.equal(dest(5091).length,1);
assert.equal(dest(5163)[0][2],7);
assert.equal(dest(2286)[0][0],rows[5729][0]);
assert.equal(dest(5729)[0][0],'507M60000002021');
for(const [id,refs] of Object.entries(require('../law-viewer/checked-links.json').references)){
  assert.ok(['施行期日','経過措置の期日','未特定','施行期日未指定'].includes(notes[id][0]));
  const selected=individual.dateSelection[id];
  if(selected){
    assert.ok(['施行期日','経過措置の期日'].includes(notes[id][0]));
    assert.equal(selected.length,id==='2531'?2:1);
    for(const order of selected)assert.ok(refs.concat([individual.newOrders[id]]).some(v=>JSON.stringify(v)===JSON.stringify(order)));
  }
  assert.deepEqual(notes[id][2],selected||refs);
  for(const [number,title] of refs){
    assert.match(number,/^\d{10}$/);
    assert.match(title,/施行期日を定める政令 .*政令第\d+号$/);
  }
}
assert.deepEqual(dest(715),[
  ['348M50000040005','第18条',1],['348M50000040005','第18条',3],
  ['348M50000040005','第7条',3],['405M50000040022','第28条',0],
  ['347M50000040026','第15条',0]
]);
assert.deepEqual(dest(4041),[['418M60000010013','第22条',0]]);
assert.equal(dest(716)[0][1],'第18条の2');
assert.equal(dest(4586)[0][2],6);
assert.equal(dest(4588)[0][2],7);
assert.deepEqual(dest(5619),dest(5618));
assert.deepEqual(dest(5620),dest(5618));
assert.equal(dest(5621)[0][2],6);
assert.equal(dest(3837)[0][1],'第226条');
assert.deepEqual(dest(2654),dest(2683));
for(const id of [1661,1684,5263])assert.deepEqual(dest(id),
  ['第1条','第2条','第16条','第3条','別表'].map(t=>['339CO0000000029',t,0]));
for(const id of [4801,4802])assert.deepEqual(dest(id),
  ['第1条','第2条','第10条',...(id===4801?['第3条']:[]),'別表'].map(t=>['339CO0000000028',t,0]));
assert.equal(dest(3432)[0][2],3);
assert.equal(notes[4398][0],'施行期日');
assert.deepEqual(notes[4398][2].map(x=>x[0]),['0000140959']);
assert.equal(notes[4247][2][0][0],'0000156561');
for(const [n,id,day] of [[339,'0000119471','平成22年9月30日'],[5342,'0000120332','平成22年6月18日'],[5341,'0000117721','平成21年6月18日']]){
  assert.equal(notes[n][0],'施行期日');
  assert.ok(notes[n][1].includes(day));
  assert.deepEqual(notes[n][2].map(x=>x[0]),[id]);
}
assert.equal(notes[4413][2].length,3);

for(const id of [4538,4548]){
  assert.equal(dest(id)[0][2],1);
  assert.deepEqual(dest(id+1),[[...dest(id)[0].slice(0,2),2]]);
}
assert.equal(dest(5393)[0][2],7);
for(const id of [2290,4704,5437])assert.equal(dest(id).length,0);

assert.equal(Object.keys(individual.dateSelection).length,145);
assert.deepEqual(dest(1340).map(x=>x.slice(1)),[['第175条',2]]);
assert.deepEqual(dest(1357).map(x=>x.slice(1)),[['第189条',2]]);
assert.equal(dest(3336)[0][1],'第14条の2');
for(const [n,refs] of Object.entries(individual.evidenceLinks)){
  assert.deepEqual(notes[n][4].slice(0,refs.length),refs);
  for(const [,url] of refs)assert.equal(new URL(url).protocol,'https:');
}
for(const [id,num] of [[2612,100],[2613,347],[2614,246],[3109,187],[3110,63]]){
  assert.ok(notes[id][2][0][1].endsWith('政令第'+num+'号'));
}
let receipts=0;
assert.equal(Object.keys(individual.citations).length,1983);
for(const [id,[[a,p,path,offset],proofs]] of Object.entries(individual.citations)){
  const [k,i,para,,word,,targets]=rows[id];
  assert.equal(notes[id][0],'条項の明示引用');
  assert.equal(blocks[k][i].num,'第'+a.replace('_','条の').replaceAll('_','の')+(a.includes('_')?'':'条'));
  assert.equal(+p,para);
  assert.ok(typeof path==='string' && offset>=0);
  assert.equal(targets.length,proofs.length);
  for(const [j,[key,b,h]] of targets.entries()){
    const [alias,term]=proofs[j];
    const phrase=word+'で定める'+term;
    assert.ok(alias && term && blocks[k][i].body.includes(phrase),'Source '+id);
    const paragraphs=blocks[key][b].body.split(/\n(?=\d+[ 　])/);
    assert.ok(paragraphs[h-1]?.includes(phrase),'Target '+id);
    receipts++;
  }
}
assert.equal(receipts,2089);
for(const [id,num,p] of [[454,'第1条の4',1],[464,'第1条の7の4',1],[2069,'第59条',1],[2083,'第63条',1],[2912,'第7条',2],[2914,'第7条',3],[3143,'第4条',1],[3477,'第34条の50',1],[4502,'第15条',1],[4507,'第17条',6],[4511,'第17条',6]]){
  assert.deepEqual(dest(id).map(d=>d.slice(1)),[[num,p]]);
}
console.log('Verified',receipts,'express citations');
for(const [first,article] of [[5586,'23'],[5594,'26の4'],[5598,'26の9'],[5602,'26の14'],[5606,'26の20']]){
  for(const offset of [0,1]){
    assert.equal(notes[first+offset][0],'読替後');
    assert.deepEqual(dest(first+offset),[['358M50000040040','第'+article.replace(/^[0-9]+/, '$&条'),5+offset]]);
  }
}
for(const n of [5522,5525,5527,5528,5530])
  assert.deepEqual(dest(n),[['503M60000002035','第6条',n===5527?1:2]]);
for(const n of [4950,4951,4952])
  assert.deepEqual(dest(n),[['416M60000002107','第61条',n-4949]]);
for(const n of [5333,5334,5335]){
  assert.deepEqual(dest(n),[['358M50000040040','第3条',n-5332]]);
  assert.match(blocks[dest(n)[0][0]][rows[n][6][0][1]].body,/改正法附則第5条/);
}
for(const n of [4629,4630,4631])
  assert.deepEqual(dest(n),[['355CO0000000260','第'+(n-4625)+'条',1]]);
assert.deepEqual(dest(4399).map(d=>d.slice(1)),[['第6条',1],['第7条',1]]);
assert.deepEqual(dest(4408).map(d=>d.slice(1)),[['第2条',1],['第2条',2]]);
assert.deepEqual(dest(2419),dest(3652));
assert.equal(notes[2419][0],'対応範囲');
// Additional source and destination checks
assert.deepEqual(dest(3106),[['420CO0000000020','第3条',1]]);
assert.deepEqual(dest(3107),[['420CO0000000020','第3条',2]]);
assert.deepEqual(dest(3165),[['420M60000F5A001','第16条',0]]);
assert.deepEqual(dest(3166),[['420M60000F5A001','第2条',1],['420M60000F5A001','第16条',0]]);
assert.deepEqual(dest(3167),[['420M60000F5A001','第2条',1],['420M60000F5A001','第16条',0]]);
assert.deepEqual(dest(3168),[['420M60000F5A001','第2条',1],['420M60000F5A001','第16条',0]]);
assert.deepEqual(dest(957),[['402M50000040036','第11条',1]]);
assert.deepEqual(dest(960),[['402M50000040036','第11条',1]]);
assert.deepEqual(dest(1042),[['429M60000002054','第10条',1]]);
assert.deepEqual(dest(2153),[['340CO0000000321','第33条の9',3],['340CO0000000321','第33条の9',4]]);
assert.deepEqual(dest(2154),[['340CO0000000321','第33条の9',3],['340CO0000000321','第33条の9',4]]);
assert.deepEqual(dest(2189),[['340CO0000000321','第33条の14',3],['340CO0000000321','第33条の14',4]]);
assert.deepEqual(dest(2214),[['340CO0000000321','第33条の14の8',3],['340CO0000000321','第33条の14の8',4]]);
assert.deepEqual(dest(3744),[['357M50000040010','第17条の4',2]]);
assert.deepEqual(dest(3745),[['357M50000040010','第17条の4',5],['357M50000040010','第17条の4',1]]);
assert.deepEqual(dest(3746),[['357M50000040010','第34条の17',2]]);
assert.deepEqual(dest(3747),[['357M50000040010','第34条の17',5],['357M50000040010','第34条の17',1]]);
assert.deepEqual(dest(3499),[['357M50000040010','第34条の63',1]]);
assert.deepEqual(dest(3500),[['357M50000040010','第34条の63',2],['357M50000040010','第34条の63',1]]);
assert.deepEqual(dest(567),[['348M50000040005','第9条の3',4],['405M50000040022','第11条の2',3],['347M50000040026','第6条の2',3]]);
assert.deepEqual(dest(569),[['348M50000040005','第9条の4',1],['405M50000040022','第11条の3',1],['347M50000040026','第6条の3',1]]);
assert.equal(notes[3650][2][0][0],'0000087667');
assert.equal(notes[3733][2][0][0],'0000151795');
assert.equal(notes[3735][2][0][0],'0000151795');
assert.equal(notes[5316][2][0][0],'0000071103');
assert.equal(notes[2424][2][0][0],'0000092549');
assert.equal(notes[5006][2][0][0],'0000112006');
assert.equal(notes[2542][2][0][0],'0000133933');
assert.equal(notes[2549][2][0][0],'0000133031');
assert.equal(dest(3734).length,16);
assert.deepEqual(dest(5610),[['424M60000002013','本則',0]]);
assert.deepEqual(route('318AC0000000043','第1条',1,'政令'),[['405CO0000000031','第2条',1]]);
assert.deepEqual(route('418AC0000000108','第37条',4,'法務省令'),[['419M60000010041','第26条',1]]);
assert.deepEqual(route('336AC0000000159','第2条',5,'政令'),[['336CO0000000341','第1条',1]]);
assert.deepEqual(route('413AC0000000075','第5条',1,'政令'),[['414CO0000000362','第1条',1]]);

for(const [n,entry] of Object.entries(individual.archive)){
  assert.deepEqual(notes[n][3],['archive',...entry]);
  assert.ok(entry[2].startsWith('https://www.fsa.go.jp/'));
}
assert.equal(dest(5018).length,14);
assert.equal(dest(1647).length,8);
assert.equal(dest(1706)[0][1],'第18条の14');
assert.deepEqual(dest(5552).map(a=>a.slice(1)),[['第130条',10],['第2条',1]]);
assert.match(notes[2466][1],/平成19年1月1日/);
assert.match(notes[500][1],/当時/);
assert.match(notes[4587][1],/帳簿/);
for(const [k,i] of rows[3681][6]){
  assert.ok(Object.entries(headings[k]).some(([index,title])=>Number(index)<=i&&title.includes('平成18年3月10日')));
}

assert.deepEqual(dest(2626).map(x=>x.slice(1)),[['第4条の2',3],['第3条',2]]);
assert.deepEqual(dest(3227).map(x=>x[1]),['第14条の2','第14条の5']);
for (const [n,[title,url]] of Object.entries(individual.sources)) {
  assert.deepEqual(notes[n][3],['source',title,'',url]);
}
assert.equal(notes[5318][0],'読替えで削除');
assert.equal(dest(5318).length,0);
assert.deepEqual(dest(1183).map(x=>x.slice(1)),[['第15条の24',2]]);
assert.deepEqual(dest(2871).map(x=>x.slice(1)),[['第233条の3',1]]);

// Expansion review. Keep the amendment and main-text article numbers distinct.
{
  const start = 5738;
  const reviewed = Object.keys(require('../law-viewer/expansion-review.json').updates).map(Number);
  assert.equal(reviewed.length, 483);
  assert.equal(reviewed.filter(n=>require("../law-viewer/expansion-review.json").updates[n][1].length).length, 257);
  assert.equal(reviewed.filter(n=>require('../law-viewer/expansion-review.json').updates[n][0][0]==='未特定').length, 102);
  assert.deepEqual(dest(start+161), [['414M60000012001','第24条',4],['414M60000052001','第25条',4]]);
  assert.deepEqual(dest(start+316), [['414M60000012005','第46条の2',0]]);
  assert.deepEqual(dest(start+375), [['414CO0000000362','第2条',0]]);
  const [key,idx] = rows[start+375][6][0];
  assert.equal(Object.entries(headings[key]).filter(([i])=>+i<=idx).pop()[1].replace(/\s/g,''),'附則');
  assert.deepEqual(dest(start+620), [['351CO0000000295','第1条',0]]);
  assert.equal(dest(start+745)[0][0],'430M60000410001');
  assert.equal(dest(start+746)[0][0],'430CO0000000166');
}

// Retain the correct supplement when multiple instruments use the same article number.
for (const [n,id,num,p] of [
  [707,'419M60000002062','第4条',2],
  [1782,'419M60000002054','第49条',1],
  [2070,'340CO0000000321','第31条',1],
  [2317,'340CO0000000321','第36条の7',1],
  [2377,'343CO0000000143','第2条',1],
  [2378,'343CO0000000143','第3条',1],
  [2519,'340CO0000000321','第2条',1],
  [2526,'340CO0000000321','第2条',0],
  [3000,'419M60000002052','第3条',1],
  [3155,'420M60000F5A001','第25条',1],
  [3156,'420M60000F5A001','第25条',1],
  [5382,'355M50000040044','第10条',3],
  [5403,'355M50000040044','第22条',1],
]) assert.deepEqual(dest(n),[[id,num,p]]);
assert.deepEqual(dest(3680).map(e=>e[1]),['第5条の2','第5条の3','第6条']);
for (const [n,order] of [[2377,'政令第29号'],[2378,'政令第29号'],[2519,'政令第233号'],[2526,'政令第303号'],[3000,'内閣府令第78号'],[3680,'政令第33号']]){
  for (const [k,i] of rows[n][6]) assert.ok(Object.entries(headings[k]).filter(([a])=>+a<=i).pop()[1].includes(order),String(n));
}
for (const n of [3155,3156,5382,5403]) {
  assert.equal(notes[n][0],'関連条文');
  assert.equal(individual.evidenceLinks[n].filter(([,url])=>url.includes('/attachment/')).length,n===5382?1:3);
}
assert.deepEqual(individual.dateSelection[2531].map(d=>d[0]),['0000122304','0000126637']);

for(const [id,[note,targets]] of Object.entries(require('../law-viewer/followup.json').updates)){
  const expected=verified[id] ? [...verified[id].note,...note.slice(2)] : note;
  if(verified[id]?.forms) expected.push([],null,verified[id].forms);
  assert.deepEqual(notes[id],expected);
  assert.deepEqual(rows[id][6],verified[id]?.targets ?? targets);
}
assert.deepEqual(dest(6063),[['418M60000002053','第6条',5]]);
assert.deepEqual(dest(6304),[['336CO0000000341','第22条',0]]);
assert.deepEqual(dest(5903),[['414M60000052002','第1条',1]]);
assert.deepEqual(dest(5904),[['414M60000052002','第2条',1]]);
assert.deepEqual(dest(5905),[['414M60000052002','第1条',2]]);
assert.deepEqual(dest(6169),[['414M60000012001','第2条',0],['414M60000052001','第2条',0]]);
for (const [id,count] of [[5717,3],[5718,85],[5719,50],[5720,19]]) assert.equal(dest(id).length,count);
for(const id of [5919,5920,5934,5935,5950,5951,5979,5980,6016,6017,6033,6034]){
  assert.equal(dest(id).length,0);
  const customer = [5919,5934,5950,5979,6016,6033].includes(id);
  assert.equal(notes[id][0],(customer?'顧客口座':'機関口座')+'の追加記録事項の指定なし');
  assert.ok(notes[id][1].includes(customer?'第4項第3号':'第5項第3号'));
  assert.ok(notes[id][1].includes(customer?'第1号と第2号だけ':'法第12条第2項'));
  assert.ok(notes[id][1].includes(id<5950?'銘柄ごとの金額':'銘柄ごとの数'));
  assert.ok(notes[id][1].includes(id>=5950 && id<=5980?'第3項第7号':'第3項第6号'));
  assert.ok(notes[id][4].some(([,url])=>url.endsWith('0000093584')));
}
for(const [id,article,item] of [[5953,5,7],[5954,5,8],[5967,13,6],[5968,13,7],[5971,14,6],[5972,14,7]]){
  assert.ok(notes[id][1].includes('第127条の'+article+'第1項第'+item+'号'));
  assert.ok(notes[id][1].includes(id%2?'第27条の2':'第10条の16'));
  assert.ok(notes[id][4].some(([,u])=>u.endsWith(id%2?'20100122h052370002.pdf':'20241030g002530108.pdf')));
}
assert.match(notes[5976][1],/利害関係者/);
assert.deepEqual(dest(5977),[]);
assert.match(notes[5977][1],/第127条の5第1項第7号/);
assert.match(notes[5977][1],/周知費用/);
for(const id of [5883,5906,5996,6007,6069,6076,6079,6082,6083,6084,6085,6086,6090,6093,6094,6095,6096,6097,6127,6129,6131,6148,6151,6153,6154,6155,6156]){
  assert.deepEqual(dest(id),[]);
  assert.ok(notes[id][4].some(([,u])=>u.includes('/413AC0000000075/')));
}
assert.match(notes[6076][1],/第763条第10号.*第763条第1項第10号/);
assert.ok(notes[6076][4].some(([,u])=>u.endsWith('18620140627091.htm')));
for (const id of [6085,6086,6090,6094,6096])assert.match(notes[id][1],/合併等効力発生日/);
for (const id of [6127,6129,6131])assert.match(notes[id][1],/第1項.*第2項/);
assert.match(notes[6151][1],/公告した事項の提供期間/);
// Operational rules of the book-entry institutions are evidence, not statutory targets.
for (const id of [5883,5919,5920,5934,5935,5950,5951,5953,5954,5967,5968,5971,5972,5976,5979,5980,6016,6017,6033,6034,6151]) {
  assert.deepEqual(dest(id),[]);
  assert.ok(notes[id][4].some(([,url])=>/^https:\/\/www\.(jasdec\.com|boj\.or\.jp)\//.test(url)));
}
assert.match(notes[5883][1],/連帯保証/);
assert.match(notes[6016][1],/第263条.*第342条/);
assert.match(notes[5968][1],/第357条の36/);
assert.match(notes[5972][1],/第357条の44/);
assert.match(notes[5976][1],/第285条の76/);
assert.match(notes[6151][1],/信託法施行規則第22条/);
assert.match(notes[6445][1],/第188号/);
assert.equal(notes[6447][2][0][0],'0000063077');
assert.equal(notes[6448][2][0][0],'0000064090');

assert.equal(notes[333][3][0],'archive');
assert.match(notes[333][3][1],/附則第5条第2項・第3項/);
assert.match(notes[333][3][3],/3-1.pdf#page=62$/);
assert.equal(dest(333).length,0); // the present paragraph 2 is a different delegation
assert.equal(notes[336][0],'制定時施行令に追加読替えなし');
for(const id of [2407,2408,2409,2410]){
  assert.equal(notes[id][0],'未特定');
  assert.ok(notes[id][1].includes(id===2392?'第43条の2第1項':'第65条の2第1項'));
  assert.ok(notes[id][4].some(([_,url])=>url.endsWith('/re001a3.htm')));
}
for(const id of [2428,2432]) assert.ok(notes[id][4].some(([_,url])=>url.endsWith('lawId=0000092543')));
assert.match(notes[5844][1],/再委任/);
assert.deepEqual(dest(4932),[['416M60000002107','第51条の9',1],['416M60000002107','第8条',0]]);
assert.match(notes[5797][3][3],/kaisyahisyou.pdf#page=12/);
assert.equal(notes[4567][4].filter(([,url])=>url.startsWith('https://dl.ndl.go.jp/pid/')).length,8);
assert.match(notes[6370][1],/第44条第1項第1号/);
for(const id of [6163,6171,6172,6173,6174,6175,6176]){
  assert.match(notes[id][1],/第88号附則.*15日/);
  assert.match(notes[id][4][0][1],/20040908h039310004.pdf/);
}
for(const id of [368,2620,3118,3120,3766,4260,4429,4662,4842,4844,5067,5867]){
  assert.equal(notes[id][0],'施行期日未指定');
  assert.match(notes[id][1],/2026年12月23日時点/);
  assert.deepEqual(dest(id),[]);
  assert.ok(notes[id][4].some(([,href])=>href.includes('/law_revisions/')));
}
assert.equal(notes[4842][4].filter(([,href])=>href.startsWith('https://www.kanpo.go.jp/')).length,5);
assert.match(notes[2533][1], /第255号による金商法施行令第37条の2.*本則第194条の7第1項.*第48号第12条/);
assert.ok(notes[2533][4].some(([,url])=>url.endsWith('20101227g002750011.pdf')));
assert.match(notes[2533][1], /平成24年11月1日.*国内初の指定は平成25年3月8日.*事前指定には該当しない/);
assert.match(notes[3727][1], /第6条第1項.*長期信用銀行.*金融庁長官への提出.*第6条第2項/);
for (const [id,refs] of [[2533,['17420100519032.htm','09.pdf#page=2','01.pdf#page=145','cchilds-20130411.pdf#page=6']],[3727,['19020160603062.htm','20170324g000600056.pdf','20170324g000600057.pdf']]]) {
  for(const ref of refs) assert.ok(notes[id][4].some(([,url])=>url.endsWith(ref)));
}
assert.equal(notes[2533][0], '事前指定・認可の首相留保なし');
assert.ok(notes[2533][4].some(([,url])=>url.endsWith('20100519g001040041.pdf')));
for(const id of [2610,3727]){
  assert.equal(notes[id][0], '届出期間中の財務局長等への再委任なし');
  assert.match(notes[id][1], /改正法附則による権限は含/);
}
assert.match(notes[2610][1], /第42条・第43条.*第38条の2第1項/);
assert.match(notes[3727][1], /銀行法施行令第17条の2と長期信用銀行法施行令第8条/);
for(const [id,version] of [[2610,'20241101_506CO0000000331'],[3727,'0040/20170401_429CO0000000047'],[3727,'0042/20170401_429CO0000000047']]){
  assert.ok(notes[id][4].some(([,url])=>url.endsWith(version)));
}
for (const [id,count] of [[2471,191],[2533,824],[2610,452],[3727,356]]){
  assert.match(notes[id][1],new RegExp('政令'+count+'本'));
  assert.deepEqual(dest(id),[]);
}
for(const id of [5343,5344,5345]){
  assert.ok(notes[id][4].some(([,url])=>url.endsWith('/16520061220115.htm')));
  assert.match(notes[id][1], id===5343 ? /第11条は附則第1条/ : /附則第4条が第3号施行日前/);
  assert.match(notes[id][1],/内閣府令はありません。.*官報と日本法令索引/);
  assert.equal(notes[id][0],id===5343?'事前申請の追加書類指定なし':'事前申請の手続を定める府令なし');
  assert.ok(notes[id][4].some(([,url])=>url.endsWith('20071107g002560092.pdf')));
}
for(const id of [319,336,5319,5617,5622,5677,5678,5807,6237,6319,6334,6378,6397,6415]){
  assert.deepEqual(dest(id),[]);
  assert.ok(notes[id][4].some(([,u])=>/go[.]jp\/law\/[^/]+\/201[67]/.test(u)));
}
assert.match(notes[5807][1], /施行令第16条.*兼営法第12条の4/);
assert.match(notes[319][1], /法第99条第1項/);
assert.deepEqual(dest(6397),[]);
assert.match(notes[6397][1],/現在の指定数は未確認/);
assert.match(notes[6397][1],/第114条第1号/);
assert.ok(notes[6397][4].some(([,url])=>url.endsWith('/20200124_shiryou2.pdf#page=20')));
assert.match(notes[6237][1],/経済産業局長の経由/);
for(const id of [6237,6319,6334,6378,6415]){
  assert.match(notes[id][1],/電子定款/);
  assert.ok(notes[id][4].some(([,url])=>url.endsWith('/20191213g001840233.pdf')));
  assert.match(notes[id][1],/法律・政令を除外/);
  assert.ok(notes[id][4].some(([,url])=>url.includes('/415M60000400008/')));
  assert.deepEqual(dest(id),[]);
}
for(const id of [5617,5622,5677,5678]){
  assert.deepEqual(dest(id),[]);
  assert.ok(notes[id][4].filter(([,url])=>url.startsWith('https://www.boj.or.jp/about/services/tame/youshiki/')).length>=2);
}
assert.match(notes[5617][1],/第15項第2号/);
assert.match(notes[5622][1],/同号イが引用する第15項第1号/);
assert.match(notes[5678][1],/基準外国為替相場又は裁定外国為替相場/);
for(const id of [5677,5678]) assert.match(notes[id][1],/外国為替令第21条/);
assert.match(notes[5319][1],/旧第2条の権限委任は存続しない/);
assert.equal(notes[5319][4].filter(([,url])=>url.includes('digital.archives.go.jp/img/')).length,3);
assert.match(notes[5244][1],/第26条の60第3号/);
assert.match(notes[5996][1],/第130条の適用を明示的に除外/);
assert.equal(notes[2471][0], '附則第12条の追加休日指定なし');
assert.match(notes[2471][1], /12月13日.*第377号附則第1条ただし書.*平成19年1月1日施行/);
for(const part of ['16420060614065.htm','20060623-1/02.pdf','20061213-1/03.pdf','20061208g002750030.pdf']){
  assert.ok(notes[2471][4].some(([,url])=>url.endsWith(part)));
}
assert.match(notes[2471][1],/第14条の5.*第27条の23第1項/);
assert.match(notes[2471][1],/第14条の8の2第2項.*第3項は基準日後/);
assert.match(notes[2999][1],/第1条第2項第2号.*内閣府令100本/);
assert.ok(notes[2999][4].some(([,url])=>url.endsWith('/20070806g001730087.pdf')));
for(const id of [2545,2999,5343,5344,5345,5347,5348,5844]){
  assert.deepEqual(dest(id),[]);
  assert.match(notes[id][1],/本の件名・前文/);
}
for(const id of [3664,3665,5836,5837]) assert.match(notes[id][1],/第2条の内容が欠ける/);
assert.equal(notes[5244][0],'関連条文');
assert.deepEqual(dest(5244),[['358M50000040040','第26条の60',1]]);
assert.ok(notes[5244][4].some(([,url])=>url.endsWith('/kaisya/15.pdf#page=2')));
assert.match(notes[5244][1],/第6号の参考書類/);
assert.match(notes[5244][1],/直接の委任は未確認/);

// Original 103 cases. Exercise of the fund's power is distinct from fixing its end date.
assert.match(notes[2415][1], /第357号附則第2条.*第42条第1項.*第54号.*貸付け/);
assert.ok(notes[2415][4].some(([,url])=>url.endsWith('lawId=0000084881')));
assert.equal(notes[2415][0],'未特定');
assert.match(notes[2415][1],/18億8,200万円/);
assert.match(notes[2545][1],/第9項第1号の事前協議・同意/);
assert.match(notes[2545][1],/第79条の53第2項/);
assert.match(notes[2545][1],/令和8年12月23日の政令5,557本/);
assert.ok(notes[2545][4].some(([,url])=>url.endsWith('/ji-houkoku20.pdf#page=2')));
for(const id of [5347,5348]){
  assert.deepEqual(dest(id),[]);
  assert.match(notes[id][1],/令和8年12月23日公布の政令7,602本/);
  assert.match(notes[id][1],/第17条第/);
  assert.match(notes[id][1],/1,301本は官報と日本法令索引/);
  assert.equal(notes[id][0],id===5347?'改正法附則の首相留保なし':'改正法附則の財務局長等への再委任なし');
  assert.ok(notes[id][4].some(([,url])=>url.endsWith('20090814g001710018.pdf')));
  assert.ok(notes[id][4].some(([,url])=>url.endsWith('/20100611g001230016.pdf')));
}
assert.match(notes[5844][1],/本則第194条の7第1項.*政令7,774本/);
assert.match(notes[2545][1],/第79条の31第2項.*第37条の3第1号/);
assert.match(notes[2999][1],/共同命令73本/);
for(const [id,label,source] of [
  [5844,'改正法附則の首相留保なし','20070803g001710037.pdf'],
  [2545,'特定委託者保護基金に関する首相留保なし','20191216_501CO0000000183'],
  [2999,'外国金融商品市場に準ずる市場の追加指定なし','0000110869']
]){
  assert.equal(notes[id][0],label);
  assert.ok(notes[id][4].some(([,url])=>url.endsWith(source)));
}

for (const [id, para] of [[6177,12],[6178,14],[6179,15]]) {
  const [,note,,,sources] = notes[id];
  assert.deepEqual(dest(id), []);
  assert.ok(note.includes('附則第34条第'+para+'項'));
  assert.equal(notes[id][0],'法定の読替表のみ（政令による追加なし）');
  assert.ok(note.includes('表の'+({12:6,14:4,15:8})[para]+'か所'));
  assert.match(note,/平成21年1月5日.*第219号第28条/);
  assert.ok(sources.some(([,url])=>url.endsWith('0000114275')));
  const [register, page] = {12:['投資主名簿','0084'],14:['優先出資者名簿','0038'],15:['優先出資社員名簿','0073']}[para];
  assert.ok(note.includes('本項の表により「'+register+'」'));
  assert.ok(note.includes('平成21年1月4日') && note.includes('1,350本'));
  for (const ref of ['20081119h049570002.pdf','19jisseki.pdf#page=153','20060419g00090'+page+'.pdf'])
    assert.ok(sources.some(([,url])=>url.endsWith(ref)));
  assert.ok(note.includes('平成18年5月1日') && note.includes('第266号は本項の新設前'));
  for (const page of ['16220050726087.htm','20060329g000690010.pdf','20060419g000900100.pdf','20060419g000900101.pdf'])
    assert.ok(sources.some(([,url])=>url.endsWith(page)));
}

for (const id of [3664,3665,5836,5837]) {
  assert.deepEqual(dest(id), []);
  assert.match(notes[id][1], /金融庁長官への提出/);
  assert.match(notes[id][1], id % 2 ? /再委任規定の有無は未確定/ : /留保指定の有無は未確定/);
  assert.ok(notes[id][4].some(([,url])=>url.includes('/413M60000002091/')));
}
for(const [id,art,order,count] of [[5939,113,16,13],[5943,120,23,13],[5944,121,24,110],[5946,122,25,22],[5947,124,26,107],[5948,127,27,12]]){
  assert.deepEqual(dest(id),[]);
  assert.equal(notes[id][0],'法定の読替表のみ（政令による追加なし）');
  assert.ok(notes[id][1].includes('第'+art+'条の表（'+count+'行）'));
  assert.ok(notes[id][1].includes('施行令第'+order+'条'));
  if(order===24||order===26)assert.ok(notes[id][1].includes(order===24?'口数':'持分の数'));
  if(order===25||order===26)assert.ok(notes[id][4].some(([,u])=>u.endsWith('20060419g000900101.pdf')));
}
for (const id of [5869,6098,6099,6100,6101,6102]) {
  assert.deepEqual(dest(id), []);
  assert.match(notes[id][1], /第21号後段/);
  assert.deepEqual(dest(5868), [['340CO0000000321','第1条',1]]);
  assert.equal(notes[id][0],id===5869?'振替対象の追加指定なし':id===6098?'第276条の技術的読替えは対象なし':'第'+[4,7,8,9][id-6099]+'章の準用対象の指定なし');
  if(id>=6099)assert.ok(notes[id][1].includes('第276条第'+(id-6098)+'号'));
  assert.ok(notes[id][4].some(([,url])=>url.endsWith('20070803g001710074.pdf')));
  assert.ok(notes[id][4].some(([,url])=>url.includes('/340CO0000000321/')));
}
assert.match(notes[6100][1], /議決権の算入/);
assert.match(notes[5244][1], /登録（1164）/);
assert.match(notes[5244][1], /令和8年12月22日版.*登録申請」（3151）.*第24条の36第2項.*登録更新申請」（3152）.*第24条の39第1項/);
assert.doesNotMatch(JSON.stringify(notes[5244]), /3182|3183/);
assert.ok(notes[5244][4].some(([,url])=>url.endsWith('/tetsuduki_denshishinsei.xlsx')));
assert.match(notes[2610][1], /不特ST.*1か月以内.*特定勧誘業務.*30日以内.*第331号第19条/);
for(const ref of ['21220231129079.htm','001841322.pdf#page=3'])
  assert.ok(notes[2610][4].some(([,url])=>url.endsWith(ref)));

for (const id of [6237,6319,6334,6378,6415]) {
  assert.deepEqual(dest(id), []);
  assert.match(notes[id][1], /番号の提供だけでは足りず/);
  for (const law of ['414AC0000000151','415CO0000000027'])
    assert.ok(notes[id][4].some(([,href])=>href.includes('/'+law+'/')));
}
assert.equal(notes[2428][0], '未特定');
assert.equal(notes[2432][0], '旧府令第6条（廃止）');
assert.match(notes[2432][1], /平成14年内閣府令第44号第6条/);
assert.match(notes[2432][1], /附則第7条第4項と経過措置府令第6条/);
assert.equal(notes[2432][3][3], 'https://www.e-rad.go.jp/dl_file/1siryou.pdf#page=107');
for (const id of [2428,2432]) {
  assert.deepEqual(dest(id), []);
  assert.ok(notes[id][4].some(([,href])=>href.includes('/414CO0000000177/')));
}
assert.match(notes[2428][1], /提出者側.*第44号.*任意電子開示手続.*第45号/);
assert.ok(notes[2428][3][3].endsWith('/035-044.pdf#page=8'));
assert.ok(notes[2428][4].some(([,url])=>url.endsWith('lawId=0000095210')));
assert.match(notes[2432][1], /適用除外の承認権限/);

for (const id of [2389,2392,2393]) {
  const [label,, ,excerpt,refs] = notes[id];
  assert.equal(label,id===2392?'旧証券取引法施行令第1条の2':'旧証券取引法施行令第1条');
  assert.equal(excerpt[0],'archive');
  assert.match(excerpt[2],id===2392?/^第一条の二　.*第四十三条の二第一項/:/^第一条　.*第六十五条の二第一項/);
  assert.equal(excerpt[2].split('\n').length,5);
  assert.match(excerpt[2],/大蔵大臣の指定するもの$/);
  assert.ok(refs.at(-2)[1].endsWith('/20090616_FIEAsekourei/chapter_01.zip'));
  assert.ok(notes[id][1].includes(id===2392?'改正後の証券取引法第43条の2第1項':'改正前の証券取引法第65条の2第1項'));
  assert.ok(notes[id][4].at(-1)[1].endsWith(id===2389?'/12319920605073.htm':'/12319920626087.htm'));
  assert.deepEqual(dest(id), []);
}
assert.match(notes[2415][1], /定款附則第8条.*決議要件/);
assert.ok(notes[2415][4].some(([,url])=>url.endsWith('/teikan210412.pdf#page=19')));
assert.ok(notes[5244][4].some(([,url])=>url.endsWith('/20071107g002560066.pdf')));
for (const id of [6237,6319]) {
  assert.ok(notes[id][4].some(([,url])=>url.endsWith('/15520021213152.htm')));
}
for (const id of [2392,2393]) {
  assert.match(notes[id][1], /制度改革法附則第19条の免許条件/);
  assert.ok(notes[id][4].some(([,url])=>url.endsWith('/re001g5.htm')));
}
for (const id of [2407,2408,2409,2410]) {
  assert.match(notes[id][1], /金融監督庁長官が指定/);
  assert.match(notes[id][1], /施行令第1条の9.*第65条の2第1項・第3項・第9項.*本則の指定/);
  assert.deepEqual(dest(id), []);
}
assert.match(notes[2408][1], /第28条第2項第3号の認可を受けた金融機関を明文で除外/);
for (const id of [3664,3665,5836,5837]) {
  assert.match(notes[id][1], /第389号の附則は施行期日だけ/);
  assert.ok(notes[id][4].some(([,url])=>url.endsWith('lawId=0000091206')));
}

for (const id of [3664,3665,5836,5837]) {
  assert.match(notes[id][1], /平成13年12月9日.*平成14年3月31日.*第50号は4月1日施行/);
  assert.ok(notes[id][4].some(([,url])=>url.endsWith('20120529/03.pdf#page=5')));
}
assert.match(notes[5244][1], /第24条の50第1号は登録後の公示/);
assert.ok(notes[5244][4].some(([,url])=>url.endsWith('20250602h014760007.pdf')));

assert.match(notes[5244][1], /手続ID 4802.*第24条の36第2項と規則第26条の60、更新申請（4598）.*第24条の39第2項と規則第26条の62/);
assert.match(notes[5244][1], /第24条の38第1項後段から規則第26条の60への直接の委任は未確認/);
assert.ok(notes[5244][4].some(([name,url]) => name.includes('6122行と5926行') && url === 'https://www.digital.go.jp/resources/procedures-survey-results'));
