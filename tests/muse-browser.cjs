// node tests/muse-browser.cjs [live] (Playwright + Chromium)
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.join(__dirname,'../law-viewer-site');
const host='https://deck.finoject.com';
(async()=>{
 const live=process.argv[2]==='live';
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{
 for(const width of [1366,390]){
  const page=await browser.newPage({viewport:{width,height:870},hasTouch:width<500,serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(16000);
  await page.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.origin!==host){
    if(u.hostname==='finoject.github.io'||u.hostname==='finoject-proxy.kimihiro-mine.workers.dev'&&u.searchParams.has('url'))return route.continue();
    return route.abort();
   }
   if(live)return route.continue();
   const f=path.join(root,u.pathname==='/'?'index.html':u.pathname);
   return f.startsWith(root+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile()?route.fulfill({path:f}):route.abort();
  });
  await page.goto(host+'/?law=421AC0000000059&art=第2条',{waitUntil:'domcontentloaded'});
  await page.waitForSelector('#artbody .pmark');
  const parent=page.locator('#artbody .p[data-d="1"]:has(.p[data-d="2"])').first();
  const child=parent.locator('.p[data-d="2"]').first();
  const other=page.locator('#artbody .p[data-d="1"]').nth(4);
  const content=x=>x.locator(':scope > .pz');
  const open=x=>x.locator(':scope > .pmark').first();
  const tap=async x=>width<500?x.tap():x.click();
  const before=await parent.textContent();
  await page.evaluate(()=>applyParenAction('skel'));
  assert(!await content(parent).isVisible());
  await tap(parent.locator(':scope > .el'));
  assert(await content(parent).isVisible());
  assert(!await content(child).isVisible());
  assert(!await content(other).isVisible());
  await tap(open(child));assert(await content(child).isVisible());
  await tap(parent.locator(':scope > .pmark').last());assert(!await content(parent).isVisible());
  await open(parent).press('Enter');assert(await content(child).isVisible());
  await open(child).press('Space');assert(!await content(child).isVisible());
  await page.evaluate(()=>applyParenAction('all'));
  assert(await content(child).isVisible());
  assert.equal(await parent.textContent(),before);
  assert.equal(await page.locator('#artbody [data-local]').count(),0);
  await tap(open(parent));assert(!await content(parent).isVisible());
  await page.emulateMedia({media:'print'});assert(await content(parent).isVisible());
  await page.emulateMedia({media:'screen'});
  await page.evaluate(()=>applyParenAction('all'));
  console.log('parentheses',width,'passed');
  await page.evaluate(()=>loadRegNews(true));
  await page.waitForFunction(()=>REGITEMS.some(it=>it.url.includes('www.npa.go.jp')));
  const url=await page.evaluate(()=>{
   const it=REGITEMS.find(x=>x.url.includes('www.npa.go.jp')&&x.url.includes('#p2'));
   return it.url;
  });
  async function frame(sel){
   const handle=await page.locator(sel).elementHandle();
   const f=await handle.contentFrame();
   await f.waitForURL('https://finoject-proxy.kimihiro-mine.workers.dev/**',{waitUntil:'domcontentloaded'});
   const text=await f.locator('body').innerText();
   assert(text.length>100&&!text.includes('domain not allowed')&&/警察庁|JAFIC/.test(text),text.slice(0,80));
   assert.equal(new URL(f.url()).hash,'#p2');
  }
  await page.evaluate(url=>openLawView(url,'proxy','JAFIC'),url);
  await frame('#lawview .lvframe');
  await page.evaluate(()=>closeLawView());
  assert(await page.locator('#artbody').isVisible());
  await page.evaluate(()=>showHome());
  await page.waitForSelector('#regview',{state:'attached'});
  await page.evaluate(url=>openRegViewItem(REGITEMS.findIndex(it=>it.url===url)),url);
  await frame('#regview .rvframe');
  assert.equal(await page.locator('#regview .rvext').getAttribute('href'),url);
  assert.deepEqual(errors,[]);
  console.log('embedded source',width,'passed');
  await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
