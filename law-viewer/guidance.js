const fsa='https://www.fsa.go.jp';
const aml=fsa+'/policy/amlcftcpt/';
const pdfs=[
  ['aml','マネー・ローンダリング及びテロ資金供与対策に関するガイドライン',aml,3,16],
  ['aml-faq','マネロン・テロ資金供与対策ガイドラインに関するよくあるご質問（FAQ）',aml,10,150,'FAQ'],
  ['cyber','金融分野におけるサイバーセキュリティに関するガイドライン',fsa+'/common/law/cybersecurity_guideline.pdf',2,25],
  ['kantoku-shintaku','信託会社等に関する総合的な監督指針',fsa+'/common/law/shintaku.pdf',8,120,'監督指針'],
  ['privacy','金融分野における個人情報保護に関するガイドライン','https://www.ppc.go.jp/personalinfo/legal/kinyubunya_GL/',2,20],
  ['kantoku-kinsa','金融サービス仲介業者向けの総合的な監督指針',fsa+'/common/law/kinsa.pdf',6,120,'監督指針']
].map(([id,title,page,toc,min,type='ガイドライン'])=>({key:'fsa-'+id,title,page,toc,min,type}));

function source(g,load){
  if(g.page.endsWith('.pdf'))return g.page;
  const link=[...load(g.page,4,true).matchAll(/<a\b[^>]*href="([^"]+\.pdf)"[^>]*>([^<]*)/gi)]
    .find(([,url,t])=>g.key==='fsa-privacy'?/kinyubunya_GL\.pdf$/i.test(url):t.trim()==='「'+g.title+'」');
  if(!link)throw Error('掲載先要確認');
  const url=new URL(link[1],g.page);
  if(url.origin!==new URL(g.page).origin)throw Error('掲載元変更');
  return url.href;
}
const headings={
 'fsa-privacy':/^(第 *[0-9０-９]+ *条) +(.+)/,
 'fsa-kantoku-shintaku':/^([０-９]+(?:－[０-９]+)*) +(.+)/,
 'fsa-cyber':/^((?:\d+\.)+) +(.+)/,
 'fsa-aml-faq':/^([Ⅰ-Ⅸ]－[０-９]+(?:（[０-９]+）)?) *(.*)/,
};
function parse(g,text){
 const pages=text.split('\f');
 // Preserve the introduction to the FAQ. Ignore cover and contents only.
 const faq=g.type==='FAQ', blocks=[];
 const body=pages.slice(g.toc).map(p=>p.replace(/\n *[-－]? *[0-9０-９]+ *[-－]? *$/,'')).join('\n');
 if(/\.{8,}|_{12,}/.test(body.slice(0,1200)))throw Error('目次変更');
 const start=(num,cap)=>blocks.push({t:'a',num,cap,body:''});
 const seen=new Map();
 if(faq)start('はじめに','FAQの位置付け');
 let q=0;
 for(const line of ((faq?pages[0].replace(/\n *1\s*$/,'')+'\n':'')+body).split('\n')){
   let s=line.trim(); if(g.key==="fsa-privacy")s=s.replace(/^([０-９]+) +/,(_,n)=>n.normalize("NFKC")+" "); if(!s)continue;
   if(faq&&s==='定義集'){start(s,'');continue}
   if(faq&&/^【Ｑ[０-９]*】/.test(s))start('FAQ '+(++q),s.split('】')[0]+'】');
   const m=s.match(headings[g.key]||/^([Ⅰ-Ⅸ](?:－[０-９]+)*) +(.+)/);
   if(m && (!line.startsWith(' ')||g.key==='fsa-cyber'||g.key==='fsa-privacy')){
     const num=g.key==='fsa-privacy'?m[1].normalize('NFKC').replaceAll(' ',''):m[1];
     const n=(seen.get(num)||0)+1;seen.set(num,n);
     start(n===1?num:num+'（'+n+'）',m[2]);continue;
   }
   if(!blocks.length)throw Error('本文開始位置要確認 '+s.slice(0,40));
   const b=blocks.at(-1);
   b.body+=b.body && !/[。、：）】」！？]$/.test(b.body)&&!/^([（【●・①-⑳]|\d+ )/.test(s)?s:(b.body?'\n':'')+s;
 }
 if(blocks.length<g.min||faq&&(q<g.min||blocks.some(b=>b.num.startsWith('FAQ ')&&!b.body.includes('【Ａ】'))))throw Error('章節・回答の欠落');
 return blocks;
}
module.exports={pdfs,source,parse};
