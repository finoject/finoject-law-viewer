// 金融庁の現行目次順。廃止済みの第三分冊4・6・8と保険関係は含めない。
const base='https://www.fsa.go.jp/common/law/guide/';
const sections=[
 ['01','金融会社関係一般的事項',0],['02','預り金関係',0],['03','貸金業関係',0],
 ['05','前払式支払手段発行者関係',4],['07','不動産特定共同事業関係',0],
 ['07-2','不動産特定共同事業法の電子取引業務ガイドライン',1],
 ['09a','特定目的会社、特定目的信託（SPC、SPT）関係',0],
 ['09b','特例旧特定目的会社関係',0],['10','特定金融会社等関係',0],
 ['11','確定拠出年金運営管理機関関係',0],['12','電子債権記録機関関係',1],
 ['13','指定信用情報機関関係',1],['14','資金移動業者関係',5],['15','登録講習機関関係',1],
 ['16','暗号資産交換業者関係',4],['17','電子決済手段等取引業者関係',4],
 ['18','電子決済手段・暗号資産サービス仲介業者関係',3]
].map(([id,name,skip])=>({
 key:'fsa-guide-'+id,file:id+'.pdf',skip,
 title:'事務ガイドライン 第三分冊：'+id.replace(/^0/,'').replace('-2','（別編）').toUpperCase()+' '+name
}));
const supervision=[
 ['city'],['chusho'],['kinsho'],
 ['kakuduke','信用格付業者向けの監督指針',2,'kakuduke/kakuduke'],
 ['hft','高速取引行為者向けの監督指針',2,'hft/hft'],
 ['im-rs','投資運用関係業務受託業者向けの監督指針',2,'im-rs/im-rs'],
 ['shintaku'],['kashikin','貸金業者向けの総合的な監督指針',3],['kinsa'],
 ['hoshokyokai','信用保証協会向けの総合的な監督指針',2,'hoshokyokai_260817'],
 ['seisan','清算・振替機関等向けの総合的な監督指針',5,'seisan/seisan'],
 ['ftta','為替取引分析業者向けの総合的な監督指針',4,'ftta1'],
 ['kinyuadr','指定紛争解決機関向けの総合的な監督指針',3]
].map(([id,title,skip,path=id])=>({key:'fsa-kantoku-'+id,title,skip,page:base+path+'.pdf',type:'監督指針'}));
const order=[...supervision,...sections].map(d=>d.key);
function rank(d){const i=order.indexOf(d.law_id);return i<0?order.length:i}
const attachments={};
function link(key,label,path){
 (attachments['fsa-'+key]??=[]).push([label,new URL(path+'.pdf',base).href]);
}
for(const id of ['01','05','09a','09b','10','11','14','16','17','18']) link('guide-'+id,'別紙様式集','kaisya/y'+id);
for(const id of ['05','14','16']) link('guide-'+id,'英語版','kaisya/e'+(id==='05'?id:'0'+id));
for(const [id,path] of Object.entries({kinsho:'kinyushohin_b',kakuduke:'kakuduke/kakuduke_b',shintaku:'shintaku_b',kashikin:'kashikin_b',kinsa:'../kinsabessi',seisan:'seisan_b',ftta:'ftta_b'})) link('kantoku-'+id,'別紙様式集',path);
for(const id of ['city','chusho']){
 attachments['kantoku-'+id]=[['様式・参考資料編',base+id+'_b.html']];
}
for(const id of ['city','chusho'])link('kantoku-'+id,'東日本大震災に関する特例措置',id+'_c');
const note={'fsa-guide-03':'金融庁が掲載する現行部分は日賦貸金業者の監督です。貸金業者向けの総合的な監督指針も参照してください。'};
function extras(key){
 return {...(attachments[key]?{attachments:attachments[key]}:{}),...(note[key]?{scope_note:note[key]}:{})};
}

// Preserve the text before the first numbered heading and every body line.
// Only remove page footers and designated cover/contents pages.
function parse(g,text){
 const pages=text.trimEnd().split('\f').slice(g.skip);
 const first=pages[0]?.trim()||'';
 const opening=g.file==='07-2.pdf'?/^１．目的/:
   g.key==='fsa-kantoku-hoshokyokai'?/^○略語とその定義/:
   g.skip===0?/^[０-９]+[ＡＢ]?\s/:/^[ⅠI][．.\s]/;
 if(!opening.test(first))throw Error(g.key+' 本文の開始ページを要確認');
 const lines=pages.flatMap(p=>p.trimEnd().replace(/\n *[-－]? *[0-9０-９]+ *[-－]? *$/,'').split('\n'));
 if(/[.．…]{5,}/.test(lines.slice(0,20).join('\n')))throw Error('目次位置を再確認');
 const blocks=[], seen=new Set();
 const numeric=g.skip===0, electronic=g.file==='07-2.pdf';
 const pattern=electronic?/^([０-９0-9]+)[．.]\s*(.+)/:numeric?
   /^([０-９0-9]+[ＡＢAB]?(?:[－−-][０-９0-9]+)*)\s+(.+)/:
   /^((?:[Ⅰ-Ⅻ]|[IVX]+)(?:[－−-][０-９0-9]+)*)(?:[．.]\s*|\s+)(.+)/;
 for(const raw of lines){
  const s=raw.trim();if(!s)continue;
  const m=s.match(pattern);
  if(/^(自己検証リスト（案）|貸金業者登録審査事務チェックリスト（.+）|（別紙[１-３](?:－２)?）)$/.test(s.replace(/\s/g,'')) && !seen.has(s)){
   seen.add(s);
   blocks.push({t:'a',num:s,cap:'',body:''});continue;
  }
  if(m&&(!numeric||m[1].includes('－')||m[1].includes('−')||m[1].includes('-')||!blocks.length)&&!s.includes('。')&&!/^(に|の規定|を参照|及び|又は)/.test(m[2])){
   const num=m[1].replace(/[０-９ＡＢ]/g,c=>c.normalize('NFKC')).replace(/[−－]/g,'-');
   if(!seen.has(num)){
    seen.add(num);blocks.push({t:'a',num,cap:m[2],body:''});continue;
   }
  }
  if(!blocks.length)blocks.push({t:'a',num:'冒頭',cap:'',body:''});
  const b=blocks.at(-1);
  const br=/^[①-⑳⑴-⒇・○●]|^（(?:注|参考|[０-９0-9]+）)|^[ァ-ヴ][．.]|^\(\d+\)/.test(s)||/[。】]$/.test(b.body);
  b.body+=(br&&b.body?'\n':'')+s;
 }
 if(seen.size<2)throw Error(g.key+' 見出しを要確認');
 return blocks;
}
module.exports={sections,supervision,rank,parse,extras};
