// Playwright + Chromium. Optional argument: JSON array of the seven MCP URLs,
// in the order listed below. Intercept requests and serve only local files.
'use strict';
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../law-viewer-site');
const cases=[
 ['421AC0000000059','第89条','法律第64号','罰則に関する経過措置'],
 ['419AC0000000022','第1条','法律第98号','施行期日'],
 ['415CO0000000507','附則','政令第361号','令和8年12月1日'],
 ['421AC0000000059','第62条の8','','読替',2],
 ['421AC0000000059','第1条','','目的'],
 ['419AC0000000022','別表','別表・様式等','第2条第2項第1号から第38号までに掲げる者'],
 ['419M60000002052','別紙様式第1号','別表・様式等','添付原本'],
];
const returned=process.argv[2]&&JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
if(returned)assert.equal(returned.length,cases.length);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1400,height:920},serviceWorkers:'block'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.context().route('**/*',route=>{
  const u=new URL(route.request().url()),file=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
  return u.origin==='https://deck.finoject.com'&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile()
   ?route.fulfill({path:file,headers:{'cache-control':'no-store'}}):route.abort();
 });
 let stale;
 for(const [i,[id,num,parent,expect,para]] of cases.entries()){
  const d=require(path.join(root,'data',id+'.json')),blocks=d.blocks.filter(b=>b.t==='a');
  const pos=blocks.findIndex(b=>b.num===num&&(b.scope==='appendix'||(b.amend_law_num||'').includes(parent)));
  assert.ok(pos>=0);
  const q=new URLSearchParams({law:id,art:num,i:pos,revision_id:d.revision_id});
  if(para)q.set('para',para);
  const url=returned?returned[i]:'https://deck.finoject.com/?'+q;
  await page.goto(url);
  const art=page.locator('.art.target');await art.waitFor({state:'attached',timeout:12000});
  const selected=await art.evaluate(x=>({
    pos:+x.dataset.di,num:x.dataset.num,body:x.innerText,
    heading:[...x.parentElement.querySelectorAll('.h.lv1')].filter(h=>h.compareDocumentPosition(x)&4).at(-1)?.textContent||''
  }));
  assert.equal(selected.pos,pos);assert.equal(selected.num,num);
  assert.ok(selected.body.includes(expect),selected.body.slice(0,100));
  assert.ok(selected.heading.includes(parent),selected.heading);
  if(para){
   assert.equal(await art.locator('.pa.hit').getAttribute('id'),num+':p'+para);
   const row=art.locator('.dgWord[data-link="190"]');
   await row.waitFor({state:'attached',timeout:10000});await row.evaluate(x=>x.click());
   const note=await page.locator('.dgCard .dgNote').first().textContent();assert.match(note,/第62条の8第2項 表/);
   console.log(note);
  }
  console.log(id,num,pos,selected.heading,selected.body.slice(0,58));
  stale=new URL(url);
 }
 stale.searchParams.set('revision_id','stale');await page.goto(stale.toString());
 await page.locator('[role=alert]').first().waitFor({timeout:5000});
 assert.equal(await page.locator('.art.target').count(),0);
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
