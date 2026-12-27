// node tests/position-browser.cjs [live] (Playwright + Chromium)
// URLで条・項を開いたとき、条の見出しが上端に来て、目次がその条を指し続けることを確かめる。
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.join(__dirname,'../law-viewer-site'), host='https://deck.finoject.com';
const live=process.argv[2]==='live';
const cases=[
 ['421AC0000000059','第63条の11','2'],['421AC0000000059','第63条の11',''],['421AC0000000059','第37条の2','3'],
 ['421AC0000000059','第2条','5'],['421AC0000000059','第2条','2'],['323AC0000000025','第2条','8'],['405M50000040014','第9条の2','1'],
];
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{
 for(const [width,height] of [[1366,870],[390,844]]) for(const [law,art,para] of cases){
  const page=await browser.newPage({viewport:{width,height},hasTouch:width<500,serviceWorkers:'block'});
  const errors=[]; page.on('pageerror',e=>errors.push(e.message)); page.setDefaultTimeout(30000);
  if(!live) await page.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.origin!==host) return u.hostname==='finoject.github.io'?route.continue():route.abort();
   const f=path.join(root,decodeURIComponent(u.pathname==='/'?'index.html':u.pathname));
   return f.startsWith(root+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile()?route.fulfill({path:f}):route.continue();
  });
  const at=()=>page.evaluate(()=>{
   const d=document.getElementById('doc'), y=d.getBoundingClientRect().top, t=document.querySelector('#artbody .art.target'), h=t.querySelector('.pa.hit');
   const c=document.querySelector('#artnav .nvi.cur'), nav=document.getElementById('artnav');
   const seen=c&&nav.offsetParent?c.getBoundingClientRect().top>=nav.getBoundingClientRect().top&&c.getBoundingClientRect().bottom<=nav.getBoundingClientRect().bottom:null;
   return {num:t.dataset.num, ai:t.dataset.ai, art:t.getBoundingClientRect().top-y, para:h?h.getBoundingClientRect().top-y:null, h:d.clientHeight, nav:nav.offsetParent?c&&c.dataset.ai:null, seen, top:d.scrollTop};
  });
  await page.goto(`${host}/?law=${law}&art=${encodeURIComponent(art)}${para?'&para='+para:''}`,{waitUntil:'domcontentloaded'});
  await page.waitForSelector('#artbody .art.target'); await page.waitForTimeout(1300);
  const a=await at(), gap=a.para==null?0:a.para-a.art, name=`${width} ${law} ${art} ${para}`;
  assert.equal(a.num,art,name);
  if(gap<a.h*.55) assert(Math.abs(a.art)<=3,`${name} 条が上端にない ${JSON.stringify(a)}`);
  else assert(a.para>=0&&a.para<=90,`${name} 項が上端にない ${JSON.stringify(a)}`);
  if(a.para!=null) assert(a.para>=0&&a.para<a.h,`${name} 項が画面の外 ${JSON.stringify(a)}`);
  if(a.nav!=null){
   assert.equal(a.nav,a.ai,name); assert.equal(a.seen,true,name+' 目次の印が見えない');
   // 読み手が動かさない位置ずれ（後から描画された分など）では、目次は動かない
   await page.evaluate(()=>{document.getElementById('doc').scrollTop+=4000}); await page.waitForTimeout(200);
   assert.equal((await at()).nav,a.ai,name+' 目次が勝手に動いた');
   await page.mouse.move(width*.6,height*.6); await page.mouse.wheel(0,300); await page.waitForTimeout(200);
   await page.evaluate(()=>{const d=document.getElementById('doc');d.scrollTop=d.scrollHeight}); await page.waitForTimeout(400);
   const b=await at(); assert.notEqual(b.nav,a.ai,name+' 読み手の操作で目次が追従しない');
  }
  assert.deepEqual(errors,[],name);
  console.log('ok',name,JSON.stringify(a)); await page.close();
 }
 // 開いた直後に読み手が動かしたら、位置の補正で引き戻さない
 const page=await browser.newPage({viewport:{width:1366,height:870},serviceWorkers:'block'});
 if(!live) await page.route(host+'/',r=>r.continue());
 if(!live) await page.route(u=>u.origin===host&&u.pathname==='/',r=>r.fulfill({path:path.join(root,'index.html')}));
 await page.goto(host+'/?law=421AC0000000059&art=%E7%AC%AC2%E6%9D%A1',{waitUntil:'domcontentloaded'});
 await page.mouse.move(900,500); await page.waitForSelector('#artbody .art.target');
 await page.mouse.wheel(0,1500); await page.waitForTimeout(100);
 const p=await page.evaluate(()=>document.getElementById('doc').scrollTop); await page.waitForTimeout(900);
 const q=await page.evaluate(()=>document.getElementById('doc').scrollTop);
 assert(q>=p-5,`引き戻された ${p} -> ${q}`); console.log('ok 引き戻しなし',p,q);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
