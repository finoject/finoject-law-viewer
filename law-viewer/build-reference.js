'use strict';
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const original=path.resolve(process.argv[2]||'law-viewer-site');
const root=path.resolve(process.argv[3]||'public');
if(fs.existsSync(root)||root.startsWith(original+path.sep))throw Error('新しい出力先を指定してください');
fs.cpSync(original,root,{recursive:true});
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
function write(f,s){fs.mkdirSync(path.dirname(path.join(root,f)),{recursive:true});fs.writeFileSync(path.join(root,f),s)}
const base='https://deck.finoject.com/',brand='finoject Financial Regulation Deck';
const {renderLaw,esc}=require('./fulltext');
const primary=JSON.parse(read('data/index.json')).laws;
const main=new Set(primary.map(x=>x.law_id));
// 通称（公開MCPの通称表と同じ）。法律名で始まる施行令・府令には「金商法施行令」の形でも付ける
const ACT_ALIASES={'金融商品取引法':['金商法'],'資金決済に関する法律':['資金決済法','資決法'],'犯罪による収益の移転防止に関する法律':['犯収法'],'個人情報の保護に関する法律':['個人情報保護法','個情法'],'外国為替及び外国貿易法':['外為法'],'金融サービスの提供及び利用環境の整備等に関する法律':['金サ法','金融サービス提供法'],'社債、株式等の振替に関する法律':['振替法'],'金融機関の信託業務の兼営等に関する法律':['兼営法']};
const LAW_ALIASES={'金融商品取引業等に関する内閣府令':['金商業等府令'],'金融商品取引法第二条に規定する定義に関する内閣府令':['定義府令'],'暗号資産交換業者に関する内閣府令':['暗号資産府令','仮想通貨府令'],'資金移動業者に関する内閣府令':['資金移動業府令'],'前払式支払手段に関する内閣府令':['前払府令'],'電子決済手段等取引業者に関する内閣府令':['電取業府令','電子決済手段等取引業府令']};
function aliases(title,group){
 const out=[...(LAW_ALIASES[title]||[])];
 for(const act in ACT_ALIASES)if(title.startsWith(act))for(const x of ACT_ALIASES[act])out.push(title.replace(act,x));
 if(group)out.push(group);
 return [...new Set(out)];
}
const [meta,rows,notes,headers,extra,proof]=JSON.parse(read('delegation-data.js').split('=').slice(1).join('=').trim().slice(0,-1));
const list=primary.concat([...new Set([...extra,...fs.readdirSync(path.join(root,"data/delegates")).filter(x=>x.endsWith(".json")).map(x=>x.slice(0,-5))])].filter(id=>!main.has(id)).map(id=>{
 const {law_id,title,revision_id}=JSON.parse(read('data/delegates/'+id+'.json'));
 return {law_id,title,revision_id};
}));
const docs={},foot={},to={},from={};
for(const law of list){
 const id=law.law_id;assert(/^[a-zA-Z0-9-]+$/.test(id));
 const d=JSON.parse(read('data/'+(main.has(id)?'':'delegates/')+id+'.json'));docs[id]=d;
 assert.equal(d.revision_id,law.revision_id);
 assert(/^https:\/\/(laws\.e-gov|www\.fsa|www\.ppc)\.go\.jp\//.test(d.egov_url));
 const seen=new Set();let heading='';foot[id]=[];
 for(const b of d.blocks){
  if(b.t==='h'){if(/^附\s*則/.test(b.x))heading=b.x;continue}
  let key=/^第\d+条(?:の\d+)*$/.test(b.num)?'art-'+b.num.match(/\d+/g).join('_'):'sec-'+encodeURIComponent(b.num).replaceAll('%','_');
  if(heading||seen.has(key))key='pos-'+foot[id].length;
  assert(!seen.has(key));seen.add(key);
  b.key=key;b.section=b.scope==='appendix'?'':(b.section||heading);foot[id].push(b);
 }
}
const names={};
for(const [k,[id,v,title]] of Object.entries(meta)){
 names[id]=title;
 assert(docs[id],id);
 if(docs[id].revision_id!==v)console.warn('::warning::改正により委任リンクを一時除外 '+id);
}
function same(k){return docs[meta[k][0]].revision_id===meta[k][1]}
function edge(map,key,line){(map[key]??=new Set()).add(line)}
function anchor(id,b,p){
 const url='/reference/'+id+'/#'+b.key;
 return '<a href="'+esc(url)+'">'+esc(names[id]+' '+(b.section||'')+b.num+(p?'第'+p+'項':''))+'</a>'
}
for(const [n,[k,i,p,t,w,ctx,targets,supp]] of rows.entries()){
 const type=notes[n]?.[0]||proof[n]?.[0]||'条文照合';
 if(['公布時の期間規定','行使実績あり（失効・廃止）'].includes(type) && same(k)){
   const id=meta[k][0],a=foot[id][i];
   const source=type==='公布時の期間規定'?'https://www.kanpo.go.jp/old/20040908/':'https://dl.ndl.go.jp/pid/';
   for(const [label,href] of notes[n][4]){
     if(!href.startsWith(source))continue;
     edge(to,id+'/'+a.key,esc((a.section||'')+a.num+(p>1?'第'+p+'項':'')+'「'+w+'」')+' → <a href="'+esc(href)+'">'+esc(label)+'</a> <small>'+esc(type)+'</small>');
   }
 }
 if(type==='最高裁判所規則' && same(k)){
   const id=meta[k][0],a=foot[id][i],[kind,label,,href]=notes[n][3];
   assert(kind==='court' && href.startsWith('https://www.courts.go.jp/assets/'));
   edge(to,id+'/'+a.key,esc((a.section||'')+a.num+(p>1?'第'+p+'項':'')+'「'+w+'」')+' → <a href="'+esc(href)+'">'+esc(label)+'</a>');
 }
 if(type==='旧規定・様式' && same(k)){
   const id=meta[k][0],a=foot[id][i],archive=notes[n][3];
   assert(archive[0]==='archive');
   for(const [label,href] of [[archive[1],archive[3]],...notes[n][4].filter(([,url])=>url.startsWith('https://www.fsa.go.jp/'))]){
     assert(href.startsWith('https://www.fsa.go.jp/'));
     edge(to,id+'/'+a.key,esc((a.section||'')+a.num+'第'+p+'項「'+w+'」')+' → <a href="'+esc(href)+'">'+esc(label)+'</a> <small>旧規定・様式</small>');
   }
 }
 if(!['条項の明示引用','対応条文','委任先候補','条文照合','対応範囲','準用','読替後','読替規定','再委任先を併記','参照元経由','様式で規定','様式指定規定','再委任先'].includes(type))continue;
 const id=meta[k][0];if(!same(k))continue;
 const a=foot[id][i];assert(a);
 if(notes[n]?.[4] && ['様式で規定','様式指定規定','再委任先'].includes(type)){
   for(const [label,href] of notes[n][4]){
     assert(['https://laws.e-gov.go.jp/','https://www.boj.or.jp/','https://www.fsa.go.jp/'].some(prefix=>href.startsWith(prefix)));
     edge(to,id+'/'+a.key,'<a href="'+esc(href)+'">'+esc(label)+'</a>');
   }
 }
 for(const [other,j,q] of targets){
  if(j<0||!same(other))continue;
  const target=meta[other][0],b=foot[target][j];assert(b);
  const hint=esc((p?'第'+p+'項':t?'表':'')+'「'+w+'」');
  edge(to,id+'/'+a.key,hint+' → '+anchor(target,b,q)+' <small>'+esc(type)+'</small>');
  edge(from,target+'/'+b.key,anchor(id,a,p)+' <small>'+esc(type)+'</small>');
 }
}
const pages=[];
function page(sub,title,desc,body,schema,alt){
 const url=base+sub;pages.push(url);
 const data={'@context':'https://schema.org','@type':'WebPage',url,name:title,description:desc,inLanguage:'ja',publisher:{'@type':'Organization',name:'株式会社finoject',url:'https://www.finoject.com/'},mainEntity:schema};
 write(sub+'index.html',`<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}｜${brand}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${url}"><link rel="alternate" type="application/json" href="${base+alt}"><link rel="stylesheet" href="/reference/style.css"><script type="application/ld+json">${JSON.stringify(data).replaceAll('<','\\u003c')}</script></head><body id="top"><header><a href="/">${brand}</a>　<a href="/reference/">法令・指針一覧</a></header><main><h1>${esc(title)}</h1><p>${esc(desc)}</p>${body}</main><footer>株式会社finoject　<a href="/${alt}">JSON</a>　<a href="#top">先頭へ</a></footer></body></html>`);
}
const menu=[],catalog=[];
for(const {law_id:id} of list){
 const d=docs[id], guide=id.startsWith('fsa-'), sub='reference/'+id+'/';
 const alt='data/'+(guide?'':'source/')+id+'.json';
 const raw=guide?d:JSON.parse(read(alt));
 assert.equal(raw.law_id,id);
 assert.equal(raw.revision_id,d.revision_id);
 const origin=guide?(d.egov_url.includes('www.ppc.go.jp')?'個人情報保護委員会':'金融庁'):'e-Gov';
 const source=guide?d.egov_url:raw.source;
 const app='/?law='+id;
 let body='<p>'+'<a href="'+app+'">'+(main.has(id)?'ビューアで検索・比較':'ビューアで開く')+'</a>　'+'<a href="'+esc(source)+'">'+origin+'原文</a>　<a href="/'+alt+'">全文JSON</a></p><p>収録版　'+esc(d.revision_id)+'</p>';
 if(guide && d.attachments)body+='<p>'+d.attachments.map(([name,url])=>'<a href="'+esc(url)+'">'+esc(name)+'</a>').join('　')+'</p>';
 if(guide && d.scope_note)body+='<p>'+esc(d.scope_note)+'</p>';
 if(!guide)body+='<p>本文はe-Gov法令データに基づき、見出しと段落の配置を整えています。委任関係はfinojectによる参考情報です。図・様式は原典で開きます。</p>';
 const item={law_id:id,title:d.title,revision_id:d.revision_id,source,html:base+sub,json:base+alt,kind:guide?'指針等':main.has(id)?'法令':'参照法令'};
 catalog.push(item);
 const core=main.has(id),names=aliases(d.title,primary.find(x=>x.law_id===id)?.group);
 menu.push('<li data-core="'+(core?1:0)+'" data-find="'+esc([d.title,...names,d.law_num||'',id].join(' '))+'"><a href="/'+sub+'">'+esc(d.title)+'</a>　<small>'+esc([item.kind,d.law_num||''].filter(Boolean).join('　'))+'</small></li>');
 function connections(b,i){
   let out='';
   const key=id+'/'+b.key;
   for(const [map,name]of [[to,'委任先・対応規定'],[from,'委任元・参照元']]){
     if(map[key])out+='<details><summary>'+name+'</summary><ul>'+Array.from(map[key],x=>'<li>'+x+'</li>').join('')+'</ul></details>';
   }
   out+='<a class="open" href="'+app+'&amp;art='+encodeURIComponent(b.num)+'&amp;i='+i+'&amp;revision_id='+encodeURIComponent(d.revision_id)+'">ビューアで開く</a>';
   return out;
 }
 if(guide){
   let i=0;
   for(const b of d.blocks){
     if(b.t==='h'){body+='<h2>'+esc(b.x)+'</h2>';continue}
     body+='<article id="'+b.key+'"><h3><a href="#'+b.key+'">'+esc(b.num+' '+(b.cap||''))+'</a></h3><div class="text">'+esc(b.body)+'</div></article>'+connections(b,i++);
   }
 }else body+=renderLaw(raw,foot[id],connections);
 const info={'@type':guide?'DigitalDocument':'Legislation',name:d.title,identifier:id,url:base+sub,isBasedOn:source,version:d.revision_id,inLanguage:'ja',encoding:{'@type':'MediaObject',contentUrl:base+alt,encodingFormat:'application/json'}};
 page(sub,d.title,(d.law_num?d.law_num+'。':'')+d.title+'の収録本文。'+origin+'の公表資料に基づきます。',body,info,alt)
}
write('data/reference.json',JSON.stringify({documents:catalog},null,2));
const many=primary.length,tab=(v,label,n)=>'<button type="button" data-tab="'+v+'" aria-pressed="'+(v===''?'true':'false')+'">'+label+'（'+n+'）</button>';
const filter='<form id="find" role="search"><label for="q">名称・略称・法令番号・法令IDで絞り込み</label><input id="q" type="search" autocomplete="off" spellcheck="false">'
 +'<div role="group" aria-label="収録区分">'+tab('','すべて',list.length)+tab('1','主要な法令・指針',many)+tab('0','参照政省令',list.length-many)+'</div><output id="count" for="q">'+list.length+'件</output></form>';
// 全角と半角、大文字と小文字、空白の違いを無視し、空白で区切った語をすべて含むものを残す
const script=`<script>(()=>{const $=x=>document.getElementById(x),rows=[...document.querySelectorAll('#laws>li')],tabs=[...document.querySelectorAll('[data-tab]')],fold=s=>s.normalize('NFKC').toLowerCase();let tab='';
const text=rows.map(r=>fold(r.dataset.find).replace(/\\s+/g,' '));
function run(){const words=fold($('q').value).split(/\\s+/).filter(Boolean);let n=0;rows.forEach((r,i)=>{const ok=(!tab||r.dataset.core===tab)&&words.every(w=>text[i].includes(w));r.hidden=!ok;n+=ok});$('count').textContent=n+'件';$('none').hidden=n>0}
$('q').addEventListener('input',run);$('find').addEventListener('submit',e=>e.preventDefault());
tabs.forEach(b=>b.addEventListener('click',()=>{tab=b.dataset.tab;tabs.forEach(x=>x.setAttribute('aria-pressed',x===b));run()}));run()})()</script>`;
page('reference/','金融法令・監督指針の条文一覧','法律、政令、府省令、規則、監督指針などを、条文と出典から確認できます。','<p><a href="/data/reference.json">全文データ一覧（JSON）</a></p>'+filter+'<ul id="laws">'+menu.join('')+'</ul><p id="none" hidden>当てはまる法令・指針がありません。</p>'+script,{'@type':'ItemList',itemListElement:list.map((x,i)=>({'@type':'ListItem',position:i+1,name:x.title,url:base+'reference/'+x.law_id+'/'}))},'data/reference.json');
write('reference/style.css','body{margin:auto;padding:18px;max-width:54rem;color:#202f3b;background:#fff;font:16px/1.85 system-ui;overflow-wrap:anywhere}a,summary{color:#135682;text-underline-offset:.2em}summary{cursor:pointer}header,footer{padding:14px 0}h1{font-size:1.6rem}article{border-top:1px solid #d8e0e6;padding:.6rem 0;scroll-margin:1rem}article:target{background:#f6fafc}details{padding:.6em 1em;margin:.8rem 0;background:#f3f7fa}.text,td,th{white-space:pre-wrap}.tbl{overflow:auto}table{border-collapse:collapse;min-width:32rem}th,td{padding:.5rem;border:1px solid #cad4df;vertical-align:top}small{color:#495c70}li{margin:.4em 0}nav a,.fig{display:block}.open{font-size:.8rem}article .text div div{margin-left:min(1em,2vw)}.text .tbl{margin:0}h2{font-size:1.18rem}h3{font-size:1rem}h3 a{text-decoration:none;color:inherit}h3 a:hover{text-decoration:underline}article:target,h2:target{background:#f2f7fb}#find{margin:1rem 0}#find label{display:block}#find input{box-sizing:border-box;width:100%;padding:.55rem .7rem;border:1px solid #8a9cab;border-radius:5px;font:inherit;color:inherit;background:#fff}#find [role=group]{display:flex;flex-wrap:wrap;gap:.5rem;margin:.7rem 0 .4rem}#find button{padding:.35rem .8rem;border:1px solid #cad4df;border-radius:5px;font:inherit;font-size:.9rem;color:#135682;background:#fff;cursor:pointer}#find button[aria-pressed=true]{color:#fff;background:#135682;border-color:#135682}#find :focus-visible{outline:2px solid #135682;outline-offset:2px}[hidden]{display:none}');
write('sitemap-reference.xml','<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+pages.map(u=>'<url><loc>'+u+'</loc></url>').join('')+'</urlset>');
write('robots.txt',read('robots.txt').trimEnd()+'\nSitemap: '+base+'sitemap-reference.xml\n');
write('llms.txt',read('llms.txt')+'\n- [出典・条文・委任関係のHTML一覧]('+base+'reference/)\n- [法令・指針の全文JSONとHTMLの対応表]('+base+'data/reference.json)\n');
console.log(pages.length,Object.keys(to).length,Object.keys(from).length)
