'use strict';
// ===== 改正差分（新旧対照）生成の共通ロジック =====
// fetcher.js（前進生成：巡回時にrevisionが変わった法令の差分を出力）と
// make-diffs.js（遡及生成：git履歴の旧版から差分を一括生成）で共用する。
// 設計方針:
//  - 「改正条文のみ」を出力する（全文diffではなく、実務者が確認すべき差分だけ）。
//  - 条は num（条番号）＋出現順でペアリング（附則等で番号が重複しても順序で対応）。
//  - 本文/見出しが変わった条＝changed、新側だけ＝added、旧側だけ＝deleted。
//  - 旧本文・新本文は全文を保持し、語句レベルのハイライトはフロント側で行う（データは素直に）。
const fs = require('fs');
const path = require('path');

// ※ 同じ展開ロジックが law-viewer-site/index.html の blockPlainText() にもある（Node と ブラウザで
//    共有できないため意図的な二重実装）。**片方だけ直すと差分検出と検索/AI入力がズレる**。必ず両方直すこと。
// ブロックの比較・表示用テキスト。本文の表占位子 ⟦TBL:i⟧ を実際の表テキストへ展開する。
// 別表は本文が占位子だけで実文が tables にあるため、body だけを比較すると
// 「別表のセルが改正されても差分に一切現れない」という検出漏れになる（条文内の読替表も同じ）。
// フロントの新旧対照は文字単位LCSなので、展開したテキストをそのまま渡してよい。
function blockText(b){
  if (!b) return '';
  const tbl = i => {
    const t = b.tables && b.tables[i];
    if (!t) return '';
    const rows = t.rows || t;
    return rows.map(r => ((r && r.cells) || []).map(c => ((c && c.t) || '').replace(/\n/g, ' ')).join(' ｜ ')).join('\n');
  };
  return (b.body || '').replace(/⟦TBL:(\d+)⟧/g, (m, i) => tbl(+i));
}
// 条を「どの節（本則／どの改正附則）に属するか」で区別するためのキー。
// 条番号だけでは足りない: 実測で39法令中35法令が同じ条番号を複数持ち、金商法は「第1条」が105回出る。
// 直前の lv1 見出し（e-Gov の SupplProvision ラベル＝「附　則（令和7年6月13日法律第66号）」等）を接頭辞にする。
// これが無いと、途中に改正附則が1本挿入されただけで以降の同番号条が1つずつズレて対応し、
// 実際には無改正の条が大量に changed として差分一覧に立つ。
const SUPPL_HEAD = /附\s*則/;                                          // 附則の扉（e-Gov の SupplProvisionLabel 由来）
const AMEND_NUM  = /((?:明治|大正|昭和|平成|令和)[^（）()]*?第[０-９0-9]+号)/;  // 「令和7年6月13日法律第66号」
const zen2han = t => t.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
// 条が属する節（本則 / どの改正附則か）を表すキー。
// 見出しの文字列そのものを使うと、全角空白の有無などの表記ゆれだけで別の節と判定され、
// 無改正の条が changed でなく added+deleted に化ける（2026-09-17 の再レビューで実測）。
// 改正法令番号だけを取り出して正規化し、番号の無い制定時附則は固定キーにする。
// 附則以外の lv1 見出し（編・章の扉など）は節の切れ目として扱わない。
function sectionKey(x){
  const m = (x || '').match(AMEND_NUM);
  return m ? zen2han(m[1]).replace(/[\s　]/g, '') : '附則(制定時)';
}
// Keys identify the parent element as well as the number. A standalone
// appendix is a sibling of the last SupplProvision, never its child.
function entries(blocks){
  const out=[]; let lastSupplement='';
  for (const b of blocks||[]){
    if (!b)continue;
    if (b.t==='h'){
      if ((b.lv|0)<=1 && SUPPL_HEAD.test(b.x||'')) lastSupplement=b.x;
      continue;
    }
    if (b.t!=='a')continue;
    const scope=b.scope||(b.ap ? (/^附則/.test(b.ap)?'supplementary_appendix':'appendix') :
      lastSupplement?'supplementary':'main');
    const section=b.section||(scope==='appendix'?b.ap:lastSupplement)||'本則';
    const supplement=scope.startsWith('supplementary')?sectionKey(section):'';
    const key=JSON.stringify([scope,supplement,b.ap||'',b.num]);
    const info={num:b.num,cap:b.cap||'',scope,section,position:out.length};
    if(supplement)info.amend_law_num=b.amend_law_num||section.match(AMEND_NUM)?.[1]||null;
    if(b.unnumbered)info.unnumbered=true;
    if(b.figs?.length)info.attachments=b.figs;
    out.push({key,b,info});
  }
  return out;
}
function computeArticleDiff(oldBlocks, newBlocks){
  const old=entries(oldBlocks),pending=new Map(),out=[];
  for(const item of old){
    if(!pending.has(item.key))pending.set(item.key,[]);
    pending.get(item.key).push(item);
  }
  for(const {key,b,info} of entries(newBlocks)){
    const before=pending.get(key)?.shift();
    if(!before){
      out.push({status:'added',...info,new:blockText(b)});
      continue;
    }
    before.used=true;
    const ob=before.b, oldT=blockText(ob),newT=blockText(b);
    // Compare attachment references only. These data do not contain the PDFs.
    const changedRefs=JSON.stringify(ob.figs||[])!==JSON.stringify(b.figs||[]);
    const shape=block=>JSON.stringify((block.tables||[]).map(t=>t.rows||t));
    const changedCells=shape(ob)!==shape(b);
    if(oldT!==newT || (ob.cap||'')!==info.cap || changedRefs || changedCells){
      const row={status:'changed',...info,old_position:before.info.position,
        oldCap:ob.cap||'',old:oldT,new:newT};
      if(changedRefs){row.old_attachments=ob.figs||[];row.attachment_references_changed=true;}
      if(changedCells&&oldT===newT)row.table_structure_changed=true;
      out.push(row);
    }
  }
  for(const {b,info,used} of old)if(!used)out.push({status:'deleted',...info,old:blockText(b)});
  return out;
}

// A zero-diff comparison supersedes the previous generation, including its
// index entry. The old record remains available in version control.
function writeLawDiff(DATA, meta, articles){
  if(!Array.isArray(articles))throw new TypeError('Invalid diff');
  const dir=path.join(DATA,'diff');
  fs.mkdirSync(dir,{recursive:true});
  const {law_id:id,from_revision:from,to_revision:to}=meta;
  if(!/^[\w-]+$/.test(id))throw Error('Bad law_id');
  const src=rev=>rev?.startsWith(id+'_')?'https://laws.e-gov.go.jp/law/'+id+'/'+rev.slice(id.length+1):null;
  const rows=articles.map(row=>{
    const old=row.status==='deleted';
    const r={...row,revision_id:old?from:to};
    if(!old&&Number.isInteger(r.position)){
      r.deck_url='https://deck.finoject.com/?law='+id+'&art='+encodeURIComponent(row.num)+'&i='+r.position+'&revision_id='+encodeURIComponent(to);
    }
    if(src(r.revision_id))r.source_url=src(r.revision_id);
    return r;
  });
  const file=path.join(dir,id+'.json');
  const rec={...meta,generatedAt:new Date().toISOString(),articles:rows};
  if(fs.existsSync(file)){
    const prev=JSON.parse(fs.readFileSync(file,'utf8'));
    if(JSON.stringify({...prev,generatedAt:''})===JSON.stringify({...rec,generatedAt:''}))return false;
  }
  fs.writeFileSync(file+'.tmp',JSON.stringify(rec),'utf8');
  fs.renameSync(file+'.tmp',file);
  return true;
}

// 旧ファイル（上書き前のdata/{id}.json）を読み、revision変化かつ条文差分があれば差分を書く。
// 巡回時(fetcher)の3経路（法令/事務GL/監督指針）から1行で呼べるようにした薄いラッパ。
function maybeWriteDiff(DATA, oldFilePath, newBlocks, meta){
  if (!meta.from_revision || meta.from_revision === meta.to_revision) return false;   // 初回baseline/変化なしはスキップ
  let oldData = null;
  try { oldData = JSON.parse(fs.readFileSync(oldFilePath, 'utf8')); } catch(e){ return false; }
  if (!oldData || !oldData.blocks) return false;
  const arts = computeArticleDiff(oldData.blocks, newBlocks);
  return writeLawDiff(DATA, meta, arts);
}

// data/diff/ 配下の全差分を走査して index.json を再構築（蓄積した差分の一覧。新しい改正日が上）。
function buildDiffIndex(DATA){
  const DIFF = path.join(DATA, 'diff');
  const out = [];
  if (!fs.existsSync(DIFF)) return out;
  for (const f of fs.readdirSync(DIFF)){
    if (!/\.json$/.test(f) || f === 'index.json') continue;
    try {
      const d = JSON.parse(fs.readFileSync(path.join(DIFF, f), 'utf8'));
      if (!d.articles || !d.articles.length) continue;
      const c = { changed:0, added:0, deleted:0 };
      for (const a of d.articles) c[a.status] = (c[a.status] || 0) + 1;
      out.push({ law_id:d.law_id, title:d.title, group:d.group || '', type:d.type || '',
        to_updated:d.to_updated || '', generatedAt:d.generatedAt || '', counts:c });
    } catch(e){}
  }
  out.sort((a,b)=> String(b.to_updated).localeCompare(String(a.to_updated)) || String(b.generatedAt).localeCompare(String(a.generatedAt)));
  return out;
}

function writeDiffIndex(DATA){
  const DIFF = path.join(DATA, 'diff');
  if (!fs.existsSync(DIFF)) fs.mkdirSync(DIFF, { recursive:true });
  const diffs = buildDiffIndex(DATA);
  fs.writeFileSync(path.join(DIFF, 'index.json'), JSON.stringify({ generatedAt:new Date().toISOString(), diffs }, null, 2), 'utf8');
  return diffs;
}

module.exports = { blockText, computeArticleDiff, writeLawDiff, maybeWriteDiff, buildDiffIndex, writeDiffIndex };
