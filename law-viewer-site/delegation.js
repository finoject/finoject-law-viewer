(() => {
 if(!window.DeckMap||window.DeckMap.length!==7)return;
 // Saved occurrence IDs are pinned to the original 68 instruments. New IDs are append-only.
 const [meta,items,notes,headings,external,proof,syntax]=window.DeckMap, forward={},reverse={}, cache={},storage='deck.paths.'+Object.values(meta).slice(0,68).map(m=>m[1]).join('-');
 const status=n=>notes[n]?.[0]||proof[n]?.[0]||(items[n][6].length?'委任先候補':'未特定');
 const related=n=>['関連条文','登録後の適用を確認','引用項に差異','読替前','既存規定の参照'].includes(status(n));
 const unresolved=n=>['未特定','包括委任','登録後の適用を確認'].includes(status(n));
 const explanation=n=>{
   // データの「参照先」は受け側の政省令のこと。委任元の条文の第1条と読み違えないように言い直す
   if(notes[n])return notes[n][1].replace(/「([^」]{1,6})」の定義は(先頭の)?参照先の([^。]{1,40})。/g,(_,w,first,at)=>(first?'先頭の':'')+'受け側の「'+w+'」は、その受け側の'+at+'で定義されています。');
   const r=items[n];
   if(proof[n]){
     const why=status(n)==='引用・語句一致'?'受け側の引用条項と委任語句、前後の文言を機械照合した候補です。適用条件は本文をご確認ください。':status(n)==='読替規定候補'?'同じ条項を受ける読替規定の候補です。':related(n)?'引用元が一致した関連条文です。委任先とは限りません。':'受け側の引用条項と委任語句から機械的に抽出した候補です。';
     return why+'　照合箇所　'+[...new Set(proof[n][1])].join('、');
   }
   if(r[6].length)return '条文の内容を照合した候補です。適用範囲と例外は原文をご確認ください。';
   if(r[7])return '附則の施行期日・経過措置等です。同番号の本則には結び付けていません。';
   if(r[3])return '表中の語句です。読替え前後などの関係を特定できないため、候補を表示していません。';
   return '収録資料と追加で照合した関連法令から、対応条文を絞り込めませんでした。';
 };
 const supplement=(k,i)=>Object.entries(headings[k]||{}).filter(([j])=>+j<=i).at(-1)?.[1]||'';
 const key=(k,i)=>k+':'+i;
 const add=(m,x,n)=>(m[x]??=[]).push(n);
 items.forEach(([k,i,,,,,ts],n)=>{
   if(n===5727||n===5728)(forward[key(k,i)]??=[]).unshift(n);else add(forward,key(k,i),n);
   for(const [a,b] of ts)if(!reverse[key(a,b)]?.includes(n))add(reverse,key(a,b),n);
 });
 const panel=document.createElement('aside');
 panel.className='dgPanel';panel.setAttribute('aria-label','委任関係');document.body.append(panel);
 function el(tag,host,text,cls){
   const x=document.createElement(tag);if(text!=null)x.textContent=text;
   if(cls)x.className=cls;host.append(x);return x;
 }
 function btn(host,label,fn,cls='dgCtrl'){
   const x=el('button',host,label,cls);x.type='button';x.onclick=e=>{e.stopPropagation();fn(x)};return x;
 }
 const blocks=d=>d.blocks.filter(b=>b.t!=='h');
 function register(k,d){
   if(d.law_id!==meta[k][0]||d.revision_id!==meta[k][1])throw Error('法令の版が変わりました。委任関係の再確認が必要です。');
   return cache[k]=blocks(d);
 }
 const pending={};
 async function get(k){
   if(cache[k])return cache[k];
   const id=meta[k][0];
   if(!external.includes(id))return register(k,await loadLaw(id));
   if(!pending[k])pending[k]=fetch('./data/delegates/'+id+'.json?schema=2&v='+encodeURIComponent(meta[k][1]))
     .then(r=>{if(!r.ok)throw Error('参照資料を取得できません。');return r.json()})
     .then(d=>register(k,d)).finally(()=>delete pending[k]);
   return pending[k];
 }
 const name=([k,i,p])=>meta[k][2]+(i<0?'':(' '+supplement(k,i)+(cache[k][i].num||'')+(p?'第'+p+'項':'')));
 function url([k]){
   return 'https://laws.e-gov.go.jp/law/'+meta[k][0]+'/'+meta[k][1].slice(meta[k][0].length+1);
 }
 let timer;
 function dismiss(level=0,focus=false){
   clearTimeout(timer);
   while(panel.children.length>level){
     const c=panel.lastChild;c.trigger?.removeAttribute('aria-expanded');c.remove();
     if(focus&&c.trigger?.isConnected)c.trigger.focus({preventScroll:true});
   }
 }
 function card(x,title){
   const parent=x.closest('.dgPanel > .dgCard'),level=parent===panel.firstChild&&parent?1:0;
   dismiss(level);
   const c=el('div',panel,null,'dgCard');c.trigger=level||!parent?x:parent.trigger;
   c.trigger?.setAttribute('aria-expanded','true');
   const h=el('header',c);el('strong',h,title);
   btn(h,level?'戻る':'閉じる',()=>dismiss(level,true));
   if(level)btn(h,'全閉じ',()=>dismiss(0,true));
   c.box=el('div',c,null,'dgScroll');c.box.tabIndex=0;
   c.foot=el('footer',c);
   panel.style.left=c.trigger?.getBoundingClientRect().left>innerWidth/2&&innerWidth>760&&!level?'18px':'';
   if(level){
     panel.style.left='';
     if(innerWidth<=760&&x.closest('.dgText'))x.scrollIntoView({block:'center'});
   }
   return c;
 }
 function word(host,n){
   const r=items[n],x=btn(host,r[4],()=>show(x,n),'dgWord');
   x.dataset.link=n;x.title=status(n)==='未特定'?'未特定の理由を表示':status(n)+'を表示';
   if(unresolved(n)||related(n)||/なし$|^報告対象外/.test(status(n)))x.dataset.missing='';
   x.onmouseenter=()=>{if(matchMedia('(hover:hover)').matches&&!panel.children.length)timer=setTimeout(()=>show(x,n,true),360)};
   x.onmouseleave=()=>clearTimeout(timer);
   return x;
 }
 // Match text nodes even when a search mark spans part of the phrase.
 function mark(root,nums,table){
   if(!nums.length)return;
   const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),nodes=[];let s='',node;
   while(node=w.nextNode()){
     if(!!node.parentElement.closest('table')!==!!table)continue;
     nodes.push([s.length,node]);s+=node.data;
   }
   const decree=meta[items[nums[0]][0]][0].includes('CO');
   const matches=[...s.matchAll(new RegExp(syntax,'g'))].filter(m=>!decree||m[1]!=='政令');
   // Explicit incorporation links are reviewed individually, outside the generic
   // instrument regex. Locate the complete phrase in this article only.
   for(const n of nums){
     const [,,,,term,ctx]=items[n];
     if(term!=='準用')continue;
     const at=s.indexOf(ctx);
     if(at<0||at!==s.lastIndexOf(ctx)||!ctx.includes(term))return;
     matches.push({index:at+ctx.indexOf(term),1:term});
   }
   matches.sort((a,b)=>a.index-b.index);
   if(matches.length!==nums.length)return;
   // New terms may occur between previously indexed words. Preserve order within each term.
   if(matches.some((m,j)=>items[nums[j]][4]!==m[1])){
     const queues={};
     for(const n of nums)add(queues,items[n][4],n);
     nums=matches.map(m=>queues[m[1]]?.shift());
     if(nums.includes(undefined))return;
   }
   for(let j=nums.length-1;j>=0;j--){
     const m=matches[j],r=document.createRange();
     const at=(p,end=0)=>{const [a,t]=nodes.findLast(([a])=>a<=p);return [t,p-a+end]};
     // Joint orders are a single delegation, even when indexed by the final ministry.
     const prefix=s.slice(0,m.index).match(/(?:(?:内閣府令|法務省令|経済産業省令|財務省令)・)+$/)?.[0]||'';
     r.setStart(...at(m.index-prefix.length));r.setEnd(...at(m.index+m[1].length-1,1));
     const x=word(document.createDocumentFragment(),nums[j]);
     const selected=r.extractContents();
     if(prefix||selected.querySelector('mark'))x.replaceChildren(selected);
     r.insertNode(x);
   }
 }
 function decorate(root,k,i,p=0){
   for(const table of [0,1])mark(root,(forward[key(k,i)]||[]).filter(n=>items[n][3]===table&&(!p||items[n][2]===p)),table);
 }
 function body(host,b,k,i,p){
   const text=el('div',host,null,'dgText');
   let s=b.body;
   if(p)s=s.split(/\n(?=\d+[ 　])/).find((v,j)=>j===0?p===1:v.startsWith(p+' ')||v.startsWith(p+'　'))||s;
   s.split(/(⟦TBL:\d+⟧)/).forEach(v=>{
     if(!/^⟦TBL:/.test(v)){text.append(v);return}
     const table=el('table',text);
     for(const r of b.tables[+v.match(/\d+/)[0]].rows){
       const tr=el('tr',table);for(const c of r.cells){const td=el('td',tr,c.t);td.colSpan=c.cs||1;td.rowSpan=c.rs||1}
     }
   });
   decorate(text,k,i,p);
 }
 function saved(){try{return JSON.parse(localStorage.getItem(storage)||'[]')}catch{return []}}
 function save(n,x){
   const a=saved(),has=a.includes(n);
   try{localStorage.setItem(storage,JSON.stringify(has?a.filter(i=>i!==n):[n,...a]));x.textContent=has?'保存':'保存済み'}catch{x.textContent='保存不可'}
 }
 function list(x,nums,title){
   const c=card(x,title),q=el('input',c.box);q.placeholder='条番号・語句を検索';q.type='search';
   const filters=el('div',c.box),results=el('div',c.box);let mode='';
   function draw(){
     results.replaceChildren();
     for(const n of nums){
       const [k,i,p,t,,s,ts,sup]=items[n];
       if(mode==='保存'&&!saved().includes(n)||mode==='未特定'&&!unresolved(n)||mode==='関連条文'&&!related(n)||mode==='再委任'&&!ts.some(([a,b,r])=>forward[key(a,b)]?.some(j=>(!r||items[j][2]===r)&&items[j][6].length)))continue;
       const label=name([k,i,p])+(t?(p?' 表':' 表（親項なし・不明）'):'')+' ｜'+status(n);
       if(!(label+s).includes(q.value))continue;
       const row=btn(results,label,b=>show(b,n),'dgCtrl dgRow');el('small',row,s);
     }
     if(!results.children.length)el('p',results,'該当なし');
   }
   for(const f of ['すべて','再委任','関連条文','未特定','保存'])btn(filters,f,()=>{mode=f;draw()});
   q.oninput=draw;draw();q.focus();
 }
 async function show(x,n,hover=false){
   const [k,i,p,t,w,s,targets,sup]=items[n],src=[k,i,p];
   const labelType=(x.closest('.dgText')?'再委任・':'')+status(n);
   const c=card(x,labelType+(targets.length?' '+targets.length+'件':''));
   if(!hover)c.box.focus({preventScroll:true});
   try{
     await get(k);
     const label=name(src)+(t?(p?' 表':' 表（親項なし・不明）'):'');
     const a=el('div',c.box,null,'dgNote');el('small',a,label);el('div',a,'…'+s+'…');
     const link=(h,r)=>{const l=el('a',h,'e-Gov ↗');l.href=url(r);l.target='_blank';l.rel='noopener'};
     const jump=(h,r)=>external.includes(meta[r[0]][0])?el('small',h,'参照用法令（一覧外）'):btn(h,'本文へ',()=>{dismiss();openLaw(meta[r[0]][0],cache[r[0]][r[1]]?.num,r[2]||null,r[1]<0?null:r[1])});
     jump(a,src);link(a,src);
     if(explanation(n))el('p',c.box,explanation(n));
     for(const [id,title] of notes[n]?.[2]||[]){
       if(!/^\d{10}$/.test(id))continue;
       const l=el('a',el('p',c.box),(status(n)==='施行期日'?'施行期日政令　':status(n)==='経過措置の期日'?'経過措置の期日　':status(n)==='施行期日未指定'?'別の号を指定　':'索引候補　')+title+'（国立国会図書館 ↗）');
       l.href='https://hourei.ndl.go.jp/simple/detail?lawId='+id;
       l.target='_blank';l.rel='noopener noreferrer';
     }
     if(status(n)==='未特定')el('small',c.box,'対応条文の存在を否定するものではありません。');
     if(targets.some(t=>t[0]==='X'))el('p',c.box,'法第63条の41第2項により、第2条第21項第1号の行為を業として行う場合は共同命令、それ以外は内閣府令。');
     const path=x.closest('.dgText')?.path||[label];
     if(x.closest('#artbody .art')&&targets.length){
       const origin=el('div',c,null,'dgOrigin dgCard');
       el('header',origin,related(n)?'参照元':'委任元');
       const scroll=el('div',origin,null,'dgScroll');
       el('h3',scroll,label);body(scroll,cache[k][i],k,i,p);
       scroll.querySelectorAll('.dgWord').forEach(v=>{if(+v.dataset.link===n)v.setAttribute('aria-expanded','true');v.onclick=()=>{const y=document.querySelector('#artbody [data-link="'+v.dataset.link+'"]');if(y)show(y,+v.dataset.link)}});
     }
     let copy=path.join(' → ')+'\n'+s+'\n'+url(src)+'\n'+status(n)+'　'+explanation(n);
     const extra=notes[n]?.[3];
     if(extra?.[0]==='source'){
       const l=el('a',el('p',c.box),'照合資料　'+extra[1]+' ↗');
       l.href=extra[3];l.target='_blank';l.rel='noopener noreferrer';
       copy+='\n'+extra[1]+'　'+extra[3];
     }else if(extra){
       const [type,ref,arg,value]=extra;
       const supp=type==='supplement';
       if(supp)await get(ref);
       if(!c.isConnected)return;
       const box=el('div',c.box,null,'dgExtra');
       const title=supp?meta[ref][2]+' 附則第'+arg+'項':ref;
       el('h3',box,title);
       el('div',box,supp?value:arg,'dgText');
       if(supp)link(box,[ref]);
       else{
         const l=el('a',box,type==='archive'?'金融庁・公表資料 ↗':'裁判所（PDF）↗');
         l.href=value;l.target='_blank';l.rel='noopener noreferrer';
       }
       copy+='\n→ '+title+'\n'+(supp?url([ref]):value);
     }
     const materials=notes[n]?.[4];
     if(materials?.length){
       const box=el('details',c.box);
       el('summary',box,'照合資料・様式（'+materials.length+'件）');
       for(const [label,ref] of materials){
         const a=el('a',el('p',box),label+' ↗');
         a.href=ref;a.target='_blank';a.rel='noopener noreferrer';
         copy+='\n'+label+'　'+ref;
       }
     }
     for(const r of targets){
       const [a,b,h]=r;
       let bs;
       try{bs=await get(a)}catch(e){
         el('p',c.box,meta[a][2]+'　'+e.message);link(c.box,r);continue;
       }
       if(!c.isConnected)return;
       const section=el('section',c.box);
       el('small',section,b<0?'法令全体':bs[b].cap||'関連規定');
       el('h3',section,name(r));
       if(b>=0){
         body(section,bs[b],a,b,h);
         section.querySelector('.dgText').path=path.concat(name(r));
         if(h&&/\n\d+ /.test(bs[b].body)){
           const det=el('details',section);el('summary',det,'条全体を読む');det.ontoggle=()=>{if(det.open&&!det.querySelector('.dgText'))body(det,bs[b],a,b,0)};
         }
       }
       jump(section,r);link(section,r);
       copy+='\n→ '+name(r)+'\n'+url(r);
     }
     btn(c.foot,saved().includes(n)?'保存済み':'保存',b=>save(n,b));
     btn(c.foot,'経路をコピー',async b=>{try{await navigator.clipboard.writeText(copy);b.textContent='コピー済み'}catch{const t=el('textarea',c.foot);t.value=copy;t.select()}});
     if(targets.length)el('small',c.box,'適用範囲は原文でご確認ください。');
   }catch(e){el('p',c.box,'表示できません。'+e.message)}
 }
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel.children.length){e.stopPropagation();dismiss(panel.children.length-1,true)}},true);
 document.addEventListener('pointerdown',e=>{if(!panel.contains(e.target)&&!e.target.closest('.dgWord,.dgCtrl'))dismiss()});
 window.DeckCloseDelegation=()=>dismiss();
 window.DeckDelegation=(d,root)=>{
   dismiss();const k=Object.keys(meta).find(k=>meta[k][0]===d?.law_id);if(!k||!root||root.dataset.delegated===d.revision_id)return;
   root.dataset.delegated=d.revision_id;
   const bar=document.createElement('div');root.prepend(bar);
   bar.style.cssText='display:flex;align-items:center;flex-wrap:wrap;font-size:12px;margin-bottom:8px';
   try{register(k,d)}catch(e){
     delete cache[k];
     root.querySelectorAll('.dgWord').forEach(x=>x.replaceWith(x.textContent));
     root.querySelectorAll('.dgCtrl').forEach(x=>x.remove());
     bar.textContent=e.message;return;
   }
   const nums=items.map((r,n)=>n).filter(n=>items[n][0]===k);
   if(nums.length){
     btn(bar,'委任先一覧 '+nums.length,b=>list(b,nums,'委任先一覧'));
     el('span',bar,'緑の下線で委任先などを表示　茶色は未特定・包括委任・関連条文');
   }
   btn(bar,'保存した委任',async b=>{
     try{const a=saved().filter(n=>items[n]);await Promise.all([...new Set(a.map(n=>items[n][0]))].map(get));list(b,a,'保存した委任')}catch(e){bar.textContent=e.message}
   });
   function inverse(host,inv,all=false){
     return btn(host,(all?'法令全体の':'')+(inv.every(n=>related(n))?'関連元 ':inv.some(n=>proof[n]||['引用・語句一致','条文照合','対応範囲','参照元経由','委任先候補'].includes(status(n)))?'委任元候補 ':'委任元 ')+inv.length,async b=>{
       try{
         await Promise.all([...new Set(inv.map(n=>items[n][0]))].map(get));
         list(b,inv,'参照元を選択');
       }catch(e){b.title=e.message;b.textContent='版を確認'}
     });
   }
   const whole=reverse[key(k,-1)];
   if(whole)inverse(bar,whole,true);
   for(const art of root.querySelectorAll('.art[data-di]')){
     const i=+art.dataset.di,inv=reverse[key(k,i)],body=art.querySelector('.body');
     if(inv)art.insertBefore(inverse(art,inv),body);
     if(body)decorate(body,k,i);
   }
 };
 // Deferred script may arrive after the first law has rendered.
 if(typeof CUR!=='undefined'&&CUR)window.DeckDelegation(CUR,document.getElementById('artbody'));
})();
