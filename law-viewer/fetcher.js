// e-Gov 法令API v2 から対象法令の本文を取得し、条文化して law-viewer-site/data/ に保存。
// 前回の law_revision_id と比較し、変わった法令だけ「更新」として記録する。
// ネットワークは curl 経由（一部環境で Node fetch が繋がらないため）。
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const DIFF = require('./diff.js');   // 改正差分（新旧対照）の生成

const API = 'https://laws.e-gov.go.jp/api/2';
const SITE = path.join(__dirname, '..', 'law-viewer-site');
const DATA = path.join(SITE, 'data');
const UA = 'Mozilla/5.0 (compatible; finoject-law-viewer/1.0)';

// 対象法令（暗号資産・決済の中核 ＋ 関連政省令/内閣府令）。law_idは安定なので直接指定。
const TARGETS = [
  { law_id:'405M50000040014', group:'金商法', type:'内閣府令' }, // 金融商品取引法第二条に規定する定義に関する内閣府令
  { law_id:'348M50000040005', group:'金商法', type:'内閣府令' }, // 企業内容等の開示に関する内閣府令
  { law_id:'405M50000040022', group:'金商法', type:'内閣府令' }, // 特定有価証券の内容等の開示に関する内閣府令
  { law_id:'418AC0000000108', group:'信託業法', type:'法律' }, // 信託法
  { law_id:'416M60000002107', group:'信託業法', type:'内閣府令' }, // 信託業法施行規則
  { law_id:'318AC0000000043', group:'信託業法', type:'法律' }, // 金融機関の信託業務の兼営等に関する法律
  { law_id:'355M50000040044', group:'外為法', type:'省令' }, // 外国為替に関する省令
  { law_id:'410M50000040029', group:'外為法', type:'省令' }, // 外国為替の取引等の報告に関する省令
  { law_id:'505M60000440001', group:'外為法', type:'命令' }, // 外国為替取引等取扱業者遵守基準を定める省令
  { law_id:'503M60000002035', group:'金サ法', type:'内閣府令' }, // 金融サービス仲介業者等に関する内閣府令
  { law_id:'413AC0000000075', group:'振替法', type:'法律' }, // 社債、株式等の振替に関する法律
  { law_id:'336AC0000000159', group:'割賦販売', type:'法律' }, // 割賦販売法
  { law_id:'421AC0000000059', group:'資金決済', type:'法律' },     // 資金決済に関する法律
  { law_id:'422CO0000000019', group:'資金決済', type:'政令' },     // 同 施行令
  { law_id:'429M60000002007', group:'資金決済', type:'内閣府令' }, // 暗号資産交換業者に関する内閣府令
  { law_id:'422M60000002004', group:'資金決済', type:'内閣府令' }, // 資金移動業者に関する内閣府令
  { law_id:'422M60000002003', group:'資金決済', type:'内閣府令' }, // 前払式支払手段に関する内閣府令
  { law_id:'505M60000002048', group:'資金決済', type:'内閣府令' }, // 電子決済手段等取引業者に関する内閣府令
  { law_id:'422M60000002005', group:'資金決済', type:'内閣府令' }, // 資金清算機関に関する内閣府令
  { law_id:'422M60000002006', group:'資金決済', type:'内閣府令' }, // 認定資金決済事業者協会に関する内閣府令
  { law_id:'422M60000002008', group:'資金決済', type:'内閣府令' }, // 資金移動業等の指定紛争解決機関に関する内閣府令
  { law_id:'422M60000012004', group:'資金決済', type:'規則' }, // 前払式支払手段発行保証金規則
  { law_id:'422M60000012005', group:'資金決済', type:'規則' }, // 資金移動業履行保証金規則
  { law_id:'505M60000002049', group:'資金決済', type:'内閣府令' }, // 為替取引分析業者に関する内閣府令
  { law_id:'505M60000042003', group:'資金決済', type:'命令' }, // 為替取引分析業者に関する命令
  { law_id:'508M60000002050', group:'資金決済', type:'内閣府令' }, // 電子決済手段・暗号資産サービス仲介業者に関する内閣府令
  { law_id:'358AC1000000032', group:'貸金業法', type:'法律' },     // 貸金業法（昭和58年法律第32号。ID6文字目は1）
  { law_id:'358CO0000000181', group:'貸金業法', type:'政令' },     // 貸金業法施行令
  { law_id:'358M50000040040', group:'貸金業法', type:'省令' },     // 貸金業法施行規則
  { law_id:'416AC0000000154', group:'信託業法', type:'法律' },     // 信託業法
  { law_id:'416CO0000000427', group:'信託業法', type:'政令' },     // 信託業法施行令
  { law_id:'412AC0000000101', group:'金サ法',   type:'法律' },     // 金融サービスの提供及び利用環境の整備等に関する法律
  { law_id:'412CO0000000484', group:'金サ法',   type:'政令' },     // 同 施行令
  { law_id:'419AC0000000022', group:'犯収法',   type:'法律' },     // 犯罪による収益の移転防止に関する法律
  { law_id:'420CO0000000020', group:'犯収法',   type:'政令' },     // 同 施行令
  { law_id:'420M60000F5A001', group:'犯収法',   type:'命令' },     // 同 施行規則
  { law_id:'324AC0000000228', group:'外為法',   type:'法律' },     // 外国為替及び外国貿易法（AML/CFT・経済制裁）
  { law_id:'355CO0000000260', group:'外為法',   type:'政令' },     // 外国為替令
  { law_id:'323AC0000000025', group:'金商法',   type:'法律' },     // 金融商品取引法
  { law_id:'340CO0000000321', group:'金商法',   type:'政令' },     // 同 施行令
  { law_id:'419M60000002052', group:'金商法',   type:'内閣府令' }, // 金融商品取引業等に関する内閣府令
  { law_id:'356AC0000000059', group:'銀行法',   type:'法律' },     // 銀行法
  { law_id:'357CO0000000040', group:'銀行法',   type:'政令' },     // 銀行法施行令
  { law_id:'357M50000040010', group:'銀行法',   type:'省令' },     // 銀行法施行規則
  { law_id:'417AC0000000086', group:'会社法',   type:'法律' },     // 会社法
  { law_id:'417CO0000000364', group:'会社法',   type:'政令' },     // 会社法施行令
  { law_id:'418M60000010012', group:'会社法',   type:'省令' },     // 会社法施行規則
  { law_id:'418M60000010013', group:'会社法',   type:'省令' },     // 会社計算規則
  { law_id:'418M60000010014', group:'会社法',   type:'省令' },     // 電子公告規則
  { law_id:'415AC0000000057', group:'個人情報', type:'法律' },     // 個人情報の保護に関する法律
  { law_id:'415CO0000000507', group:'個人情報', type:'政令' },     // 同 施行令
  { law_id:'428M60020000003', group:'個人情報', type:'規則' },     // 個人情報の保護に関する法律施行規則
];

function sleepSync(ms){ try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch(e){} }
// 空応答（e-Govのレート制限/瞬断）に弱いと、正常データが空レコードで上書きされる（例: 外国為替令が空になった事故）。
// → 空が返ったらバックオフして数回リトライ。それでも空なら呼び出し側が前回の正常データを保持する。
// failOnHttpError=true のとき curl に -f を付け、HTTP 404/5xx を「空」として扱う。
// 付けないと 404 のエラーページ本文（FSAの場合36KB）がそのまま本文として返り、
// 取得失敗が取得成功と区別できない（2026-11-14追加）。
function curlText(url, tries=4, failOnHttpError=false){
  const args = failOnHttpError ? ['-sfL'] : ['-sL'];
  for (let i=0; i<tries; i++){
    let out='';
    try { out = execFileSync('curl', [...args,'--max-time','60','-A',UA,url], { encoding:'utf8', maxBuffer: 300*1024*1024 }); } catch(e){ out=''; }
    if (out && out.trim().length > 1) return out;
    if (i < tries-1) sleepSync(700*(i+1));   // 0.7s,1.4s,2.1s と待って再試行
  }
  return '';
}
function curlJson(url){ return JSON.parse(curlText(url)); }

// タイトル完全一致で law_id を解決
function resolveLawId(title){
  const j = curlJson(`${API}/keyword?keyword=${encodeURIComponent(title)}&limit=50`);
  for (const it of (j.items||[])){
    if (it.revision_info && it.revision_info.law_title === title) return it.law_info.law_id;
  }
  return null;
}

// ツリーからテキスト抽出
function nodeText(n){
  if (n == null) return '';
  if (typeof n === 'string') return n;
  if (Array.isArray(n.children)){
    let s = '';
    for (const c of n.children){
      // 定義号などの Column（用語｜定義）間に半角スペースを入れ「番号等 番号…」と読めるようにする
      if (c && c.tag === 'Column' && s && !/\s$/.test(s)) s += ' ';
      s += nodeText(c);
    }
    return s;
  }
  return '';
}

// ===== 漢数字 → 算用数字（実用優先・誤変換ガード付き） =====
const KD = {'〇':0,'零':0,'一':1,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9};
const KS = {'十':10,'百':100,'千':1000};
const KB = {'万':1e4,'億':1e8,'兆':1e12};
const NUMCHARS = '〇零一二三四五六七八九十百千万億兆';
const COUNTERS = '条項号年月日時秒円人件倍割種章節款目編回度歳名個所点通'; // 「分・厘」は十分(=じゅうぶん)等の語を守るため除外
const BLOCKWORDS = new Set(['万一']);                                       // 数でない慣用語
// 直後が単独「一」のとき、その「一」が数詞でなく熟語(〜いつ)の一部になる接頭字。
// 同一(どういつ)/唯一/単一/統一/均一/画一/純一 等。例: 同一人→「同1人」化を防ぐ(同一の人物)。
const ONE_WORD_PREV = '同唯単統均画純';
const REFCOUNTERS = '条項号章節款目編';                                      // 枝番(○の二)が付く参照単位
// 複数文字の単位語（数字+語＝数量。「四半期」等の語頭が数字の語は含めない）
const COUNTERWORDS = ['事業年度','会計年度','営業年度','営業日','取引日','受渡日','暦日','暦月','暦年','箇月','か月','ヶ月','ケ月','箇年','か年','ヶ年','週間','日以内','年以内','月以内'];
function parseKan(s){
  if (/^[〇零一二三四五六七八九]+$/.test(s)) return [...s].map(c=>KD[c]).join(''); // 桁なし(例 二〇二六→2026)
  let total=0, sec=0, cur=0;
  for (const ch of s){
    if (ch in KD) cur = KD[ch];
    else if (ch in KS){ sec += (cur||1)*KS[ch]; cur=0; }
    else if (ch in KB){ sec += cur; total += sec*KB[ch]; sec=0; cur=0; }
  }
  return String(total + sec + cur);
}
function kanjiNum(text){
  if (!text) return text;
  const re = new RegExp('['+NUMCHARS+']+', 'g');
  let out = text.replace(re, (m, off, str) => {
    if (BLOCKWORDS.has(m)) return m;
    const prev = str[off-1]||'', next = str[off+m.length]||'', prev2 = str[off-2]||'';
    const next2 = str[off+m.length+1]||'', next3 = str[off+m.length+2]||'', prev3 = str[off-3]||'';
    // 変換条件: 2文字以上の数のかたまり / 直後が数詞(第三条→第3条,五年→5年) /
    //           枝番「(条項号等)の二」（の直前が参照単位/数字の時。「業務の一部」等は保護）/
    //           分数・歩合「百分の二・三分の二」（分子/分母とも。「十分な」は分の後が数字でないので保護）
    let convert = m.length >= 2 || COUNTERS.includes(next)
      || COUNTERWORDS.some(w => str.startsWith(w, off + m.length))   // 三事業年度→3事業年度 等
      || (prev === 'の' && (REFCOUNTERS.includes(prev2) || NUMCHARS.includes(prev2)))
      || (next === '分' && next2 === 'の' && NUMCHARS.includes(next3))
      || (prev === 'の' && prev2 === '分' && NUMCHARS.includes(prev3));
    // 「数十年」「何十」「第三者(者は数詞でない)」等は1文字数字を守る
    if (m.length === 1 && (prev === '数' || prev === '何' || prev === '幾')) convert = false;
    // 熟語の「一」(同一・唯一・単一…)は数詞でないので守る（同一人→「同1人」化を防ぐ）
    if (m === '一' && ONE_WORD_PREV.includes(prev)) convert = false;
    return convert ? parseKan(m) : m;
  });
  // 全角の英数字 → 半角（２→2、ＦＡＴＦ→FATF）。全角ハイフン → 半角（Ⅱ－２→Ⅱ-2）
  out = out.replace(/[０-９Ａ-Ｚａ-ｚ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  out = out.replace(/[－−]/g, '-');
  // 5桁以上の数値に3桁区切りカンマ（実務上の視認性優先。10000000→10,000,000）
  out = out.replace(/\d{5,}/g, s => s.replace(/\B(?=(\d{3})+(?!\d))/g, ','));
  return out;
}
// 号・項の番号は必ず数字化（"三の二"→"3の2"、"十の五"→"10の5"。イ/ロ/（１）等の非数字はそのまま）
function forceNum(s){
  if (!s) return s;
  return s.replace(new RegExp('['+NUMCHARS+']+','g'), m => parseKan(m))
          .replace(/[０-９]/g, d => String.fromCharCode(d.charCodeAt(0) - 0xFEE0));
}
// 指定タグの見出しテキスト
function childTitle(node, tag){ const c=(node.children||[]).find(x=>x&&x.tag===tag); return c?nodeText(c).trim():''; }
// 表（TableStruct/Table）を構造データ化（行×列）。本文には占位子 ⟦TBL:i⟧ を置き、フロントが<table>で描画する
let _tables = [];
function tableData(node){
  const rows=[];
  (function walk(n){
    if(!n || typeof n!=='object') return;
    if(n.tag==='TableRow' || n.tag==='TableHeaderRow'){
      const header = (n.tag==='TableHeaderRow');
      // セル={t:整形済テキスト, rs:rowspan, cs:colspan, ct:罫線方式の継続(BorderTop:none)}。e-Govは①rowspan/colspan属性 ②罫線(空セル+BorderTop:none) の2方式で結合を表現するので両方保持
      const norm = s => s.replace(/[\s　]+/g,' ').trim();   // 連続空白は単一スペースに（号/イロハ区切りの空白は保持）
      const cells=(n.children||[]).filter(c=>c&&(c.tag==='TableColumn'||c.tag==='TableHeaderColumn'))
        .map(c=>{ const a=c.attr||{};
          // セル内の各文(Sentence等)＝号「一」・イ・ロ・ハ等は別Sentenceなので、改行で区切る
          const kids=(c.children||[]).filter(x=>x&&typeof x==='object');
          const t = (kids.length>1) ? kids.map(x=>norm(nodeText(x))).filter(Boolean).join('\n') : norm(nodeText(c));
          return {
            t: kanjiNum(t),
            rs: Math.max(1, parseInt(a.rowspan||'1',10)||1),
            cs: Math.max(1, parseInt(a.colspan||'1',10)||1),
            ct: a.BorderTop === 'none' };
        });
      rows.push({ header, cells });
      return;                                   // 行内はこれ以上降りない
    }
    (n.children||[]).forEach(walk);
  })(node);
  return rows;
}
// この階層の文だけ（下位の項・号・各種Title・番号は除外）。表は占位子に置換し _tables に退避
function levelSentence(node, paragraph=null){
  let s='', tail='';
  for(const c of (node.children||[])){
    if(typeof c==='string'){ s+=c; continue; }
    const t=c.tag||'';
    if(/^(Item|Subitem\d+|Paragraph)$/.test(t)) continue;
    if(/Title$/.test(t) || t==='ParagraphNum') continue;
    if(t==='TableStruct' || t==='Table'){ const rows=tableData(c); if(rows.length){ const i=_tables.length; _tables.push({ rows, paragraph, yomikae: /読(み)?替/.test(s) }); tail+='\n⟦TBL:'+i+'⟧'; } continue; }
    s+=nodeText(c);
  }
  s = s.replace(/[ \t　]*\n[ \t　]*/g,'').replace(/[ \t]{2,}/g,' ').trim(); // 単独スペース(Column区切り)は保持
  return s + tail;   // 表の占位子は改行付きで末尾に
}
// 条文を 項・号・イロハ ごとに改行し、階層インデント付きで整形
function articleBody(article){
  const lines=[];
  const IND={ Item:'　', Subitem1:'　　', Subitem2:'　　　', Subitem3:'　　　　', Subitem4:'　　　　　' };
  let paragraph=null;
  (function walk(node){
    if(!node || typeof node==='string') return;
    const tag=node.tag;
    if(tag==='Paragraph'){
      const raw=node.attr?.Num || forceNum(childTitle(node,'ParagraphNum')) || '1';
      paragraph=/^[1-9]\d*$/.test(raw)?Number(raw):null;
      const num=forceNum(childTitle(node,'ParagraphNum'));
      const body=levelSentence(node,paragraph);
      const line=((num && num!=='1') ? num+' ' : '') + body;
      if(line.trim()) lines.push(line);
      (node.children||[]).forEach(walk); return;
    }
    if(tag==='Item'){
      lines.push(IND.Item + forceNum(childTitle(node,'ItemTitle')) + ' ' + levelSentence(node,paragraph));
      (node.children||[]).forEach(walk); return;
    }
    if(/^Subitem\d+$/.test(tag)){
      lines.push((IND[tag]||'　　') + childTitle(node, tag+'Title') + ' ' + levelSentence(node,paragraph));
      (node.children||[]).forEach(walk); return;
    }
    (node.children||[]).forEach(walk);
  })(article);
  return lines.join('\n');
}
// ===== 附則・付録（別表／別記／様式／書式／別図／付録）=====
// e-Gov標準XMLでは、本則(MainProvision)の外に 附則(SupplProvision) と付録類がぶら下がる。
// 従来の extractBlocks はこれらを素通りしており、実務上2つの致命的欠落があった:
//   ① 附則の区切り見出しが無く、本則条文と附則条文が混在（犯収法=本則40条に対し表示107条。「第1条」が何度も出る）
//   ② 別表が丸ごと欠落（犯収法の別表＝第4条関係の 特定事業者／特定業務／特定取引。これが無いと第4条は運用できない）
// 全法令・今後追加分にも自動適用される汎用処理として実装する（個別ハードコードはしない）。
const APPDX_LABEL = {
  AppdxTable:'別表', AppdxNote:'別記', AppdxStyle:'様式', AppdxFormat:'書式', AppdxFig:'別図', Appdx:'付録',
  SupplProvisionAppdxTable:'附則別表', SupplProvisionAppdxStyle:'附則様式', SupplProvisionAppdx:'附則付録',
};
// 付録1件を1ブロック化。表は条文と同じ ⟦TBL:i⟧ 機構に載せ、フロントの <table> 描画をそのまま再利用する。
// 様式(AppdxStyle)の本体は e-Gov の添付ファイル(./pict/*.pdf 等)で、APIからは本文テキストを取得できない
// 本文JSONには添付本体を収録しない。表示時に版IDと src から e-Gov attachment API を参照する。
// その場合は figs に src を残し、フロント側で「本体はe-Govの原本」と明示する＝黙って落とさない。
function appdxBlock(node, tag){
  const kind = APPDX_LABEL[tag] || '付録';
  const kids = node.children || [];
  const numNode = kids.find(c => c && /Title$/.test(c.tag||'')) || kids.find(c => c && c.tag === 'ArithFormulaNum'); // 付録(Appdx)は番号タグが別
  const relNode = kids.find(c => c && c.tag === 'RelatedArticleNum');
  const num = kanjiNum(nodeText(numNode).replace(/\s+/g,' ').trim()) || kind;
  const cap = kanjiNum(nodeText(relNode).replace(/\s+/g,'').trim());   // 「（第四条関係）」→「（第4条関係）」＝条文側の表記に揃え検索でも一致させる
  _tables = [];
  const lines = [], figs = [];
  // levelSentence() が読み飛ばす下位階層タグ（項・号・イロハ）だけに降りる。articleBody() と同じ考え方。
  const descend = n => (n.children||[]).forEach(c => { if (c && /^(Item|Subitem\d+|Paragraph)$/.test(c.tag||'')) walk(c); });
  const walk = n => {
    if (n == null || typeof n === 'string') return;
    const t = n.tag || '';
    if (t === 'TableStruct' || t === 'Table'){
      const rows = tableData(n);
      if (rows.length){ lines.push('⟦TBL:'+_tables.length+'⟧'); _tables.push({ rows, yomikae:false }); }
      return;
    }
    if (t === 'Fig'){ const src = ((n.attr||{}).src || '').replace(/^\.\//,''); if (src) figs.push(src); return; }
    if (/Title$/.test(t) || t === 'RemarksLabel'){ const s = nodeText(n).replace(/\s+/g,' ').trim(); if (s) lines.push(s); return; }  // 様式内の小見出し・備考ラベル
    // levelSentence() が既にこの階層の Sentence/Title/表を消費しているので、再帰は下位の階層タグだけに限定する。
    // 全 children を walk すると ItemTitle が /Title$/ 分岐で、Sentence が Sentence 分岐で再度積まれ、本文が二重になる
    // （貸金業法施行規則の別表〔第11条関係〕で「nは、返済回数」等が2回出力される事象を実データで確認）。
    if (t === 'Item'){ lines.push('　' + forceNum(childTitle(n,'ItemTitle')) + ' ' + levelSentence(n)); descend(n); return; }
    if (/^Subitem\d+$/.test(t)){ lines.push('　　' + childTitle(n, t+'Title') + ' ' + levelSentence(n)); descend(n); return; }
    if (t === 'Paragraph'){ const b = levelSentence(n); if (b) lines.push(b); descend(n); return; }
    if (t === 'Sentence' || t === 'Column'){ const s = nodeText(n).replace(/\s+/g,' ').trim(); if (s) lines.push(s); return; }
    (n.children||[]).forEach(walk);
  };
  // 見出しと関係条は num/cap 側で出すので本文からは除く（タグ名でなくノード識別子で除外＝入れ子の同名タグを誤って落とさない）
  kids.forEach(c => { if (c && c !== numNode && c !== relNode) walk(c); });
  const body = kanjiNum(lines.filter(Boolean).join('\n'));
  const rec = { t:'a', ap:kind, num, cap, body };
  if (_tables.length){
    // 付録自身が読替表かを明示し、かつ ap:true でフロントの構造ヒューリスティックを使わせない。
    // 別表の第1列は「第2条第2項第1号から第38号までに掲げる者」のように条項参照で始まりがちで、
    // 読替表と誤判定され「読み替える規定／読み替えられる字句／読み替える字句」という誤った列見出しが付く
    // （犯収法の別表は 上欄=特定事業者／中欄=特定業務／下欄=特定取引 であり、意味が完全に変わってしまう）。
    // 付録の表には読替表の列見出しを一切補完しない（yomikae は常に false）。
    // 付録本文に「読替」の語があるだけで付録内の全表に一律付与すると、読替表でない別表にまで
    // 誤った見出しが付く（e-Gov 原文にも見出し行は無く、推測でラベルを足す方が有害）。
    _tables.forEach(t => { t.yomikae = false; t.ap = true; });
    rec.tables = _tables;
  }
  if (figs.length) rec.figs = figs;
  return rec;
}
// 条文・見出しを文書順に blocks 化
function extractBlocks(root){
  const blocks = [], supplements=[];
  const LV = { Part:1, Chapter:2, Section:3, Subsection:4, Division:5 };
  function article(n, supplement){
    const at=childTitle(n,'ArticleTitle'), cap=childTitle(n,'ArticleCaption');
    _tables=[];
    const body=kanjiNum(articleBody(n));
    const rec={t:'a', num:kanjiNum(at), cap:kanjiNum(cap.replace(/\s+/g,'')), body, ...supplement};
    if (_tables.length) {
      const yk=/読(み)?替/.test(body);
      _tables.forEach(t=>{ t.yomikae=!!(t.yomikae||yk); });
      rec.tables=_tables;
    }
    return rec;
  }
  function walk(n, supplement=null){
    if (!n || typeof n==='string') return;
    const tag=n.tag, children=n.children||[];
    if(tag==='TOC')return;
    if (LV[tag]){
      const t=children.find(c=>c && c.tag && /Title$/.test(c.tag));
      if(t)blocks.push({t:'h',lv:LV[tag],x:kanjiNum(nodeText(t).replace(/\s+/g,' ').trim())});
    }
    if(tag==='SupplProvision'){
      const label=childTitle(n,'SupplProvisionLabel')||'附則';
      const amend=kanjiNum((n.attr?.AmendLawNum||'').trim());
      const section=amend ? label+'（'+amend+'）' : label;
      const info={scope:'supplementary',section,amend_law_num:amend||null};
      const heading={t:'h',lv:1,x:section};
      blocks.push(heading);
      // Preserve every previously assigned article/attachment index, including
      // pinned delegation coordinates. Render these late-bound rows at their
      // original headings; they are not fictitious numbered articles.
      const paras=children.filter(c=>c.tag==='Paragraph');
      if(paras.length){
        const rec=article({tag:'Article',children:paras},info);
        heading.supplement_index=supplements.length;
        supplements.push({...rec,num:'附則',unnumbered:true});
      }
      children.forEach(c=>{if(c.tag!=='Paragraph')walk(c,info);});
      return;
    }
    if(APPDX_LABEL[tag]){
      const b=appdxBlock(n,tag);
      blocks.push(supplement
        ? {...b,...supplement,scope:'supplementary_appendix'}
        : {...b,scope:'appendix',section:b.ap});
      return;
    }
    if(tag==='MainProvision' && children.length && children.every(c=>c.tag==='Paragraph')){
      blocks.push({...article(n,null),num:'本則'});return;
    }
    if(tag==='Article'){blocks.push(article(n,supplement));return;}
    children.forEach(c=>walk(c,supplement));
  }
  walk(root);
  return blocks.concat(supplements);
}

// ===== 金融庁 事務ガイドライン（PDF）取得・章節化 =====
const GBASE = 'https://www.fsa.go.jp/common/law/guide/kaisya/';
const catalog = require('./fsa-catalog');
const GUIDELINES = [...catalog.sections,...catalog.supervision.filter(g=>g.page && g.title)];
const G_HEAD = /^([Ⅰ-Ⅻ](?:[－\-−][０-９\d〇一二三四五六七八九十]+)+)\s*(.*)$/; // Ⅰ－１－２…（節見出し）
const G_CHAP = /^([Ⅰ-Ⅻ])[ 　\t]*([^\d０-９\-－−\s].*)$/;                       // Ⅱ全ての…（章見出し＝ローマ数字[+空白]＋ダッシュ/数字以外で始まる題）
const G_DOTS = /[．\.]{4,}|…/;
// skipToc=true のとき目次カットを行わない。
// 目次カットは「G_DOTS に当たる最後の行までを捨てる」処理で、ドットリーダーの目次を持つPDF
// （事務ガイドライン）専用の前処理。監督指針HTMLには目次が無く（kantokuToText が h1〜footer だけを抜く）、
// G_DOTS の `…` が本文中の省略記号に当たって誤爆する。
// 実測（2026-12-04）：金商業者等向けは 03.html と 04a.html の本文に `…` を含む行が1本ずつあり、
// 連結後2,796行目（全5,728行）のそれが目次終端と誤認され、Ⅰ・Ⅱ・Ⅲ章の全部とⅣの大半＝129節が捨てられていた。
// 主要行等・中小地域向けは `…` を含む行が1本も無いため誤爆せず、この欠陥が2本だけ直ったように見えていた。
function parseGuideline(text, skipToc = false){
  // 本文に連結された章見出し（例:「…該当する。Ⅱ全ての…」）を独立行に分離（ローマ数字の直後がダッシュ/数字でない＝章見出し）
  if (!(skipToc && text.includes(H_TAG))) text = text.replace(/。[ \t　]*([Ⅰ-Ⅻ])[ \t　]*([^\d０-９\-－−\s])/g, '。\n$1$2');
  const lines = text.split('\n');
  let lastToc = -1; for (let i=0;i<lines.length;i++) if (G_DOTS.test(lines[i])) lastToc = i; // 目次(ドットリーダー)末尾
  const body = skipToc ? lines : lines.slice(lastToc+1);
  const blocks = []; let cur = null, headCont = false, headIndent = 0;
  const ENDP = /[。」』）)】]$/;                          // 文末・閉じ記号で終わるか
  const tagged = skipToc && text.includes(H_TAG);         // 見出しタグの印がある＝監督指針HTML
  const chapSeen = new Map();
  for (let raw of body){
    if (tagged){
      if (raw.startsWith(H_TAG)){
        const h = raw.slice(H_TAG.length).trim(), m = h.match(G_HEAD);
        const c = !m && h.match(/^(?:([IVXＩＶＸ]+)[．. 　]+|([Ⅰ-Ⅻ])[．. 　]*)(.+)$/), roman = c && (c[2] || KRN[asciiRoman(c[1])]);
        headCont = false;
        if (m){ cur = { t:'a', num:m[1], cap:m[2].trim(), lines:[] }; blocks.push(cur); }
        else if (roman && /^[Ⅰ-Ⅻ]$/.test(roman)){       // 章の題。同じ章が複数ページに分かれるときは最初の1回だけ
          if (!chapSeen.has(roman)){ chapSeen.set(roman, c[3].trim()); cur = { t:'a', num:roman, cap:c[3].trim(), lines:[] }; blocks.push(cur); }
          else if (chapSeen.get(roman) !== c[3].trim()) cur.lines.push(h);   // 章の題の繰り返しでなければ捨てない
        }
        else if (cur) cur.lines.push(h);
      } else if (cur && raw.trim()) cur.lines.push(raw.trim());
      continue;
    }
    const indent = (raw.match(/^[ \t]*/)[0] || '').length;  // 先頭インデント（pdftotext -layout）
    const t = raw.trim(); if (!t) continue;
    if (/^\d{1,4}$/.test(t)) continue;                  // ページ番号のみの行
    const m = !t.includes('。') && t.match(G_HEAD);    // 句点を含む行は見出しにしない（本文中の参照「（Ⅱ-5）の…とする。」等を除外）
    if (m && !G_DOTS.test(t)){
      const num = m[1];
      if (cur && cur.num === num){ headCont = false; continue; }  // ランニングヘッダの重複は無視
      cur = { t:'a', num, cap:m[2].trim(), lines:[] }; blocks.push(cur);
      headIndent = indent; headCont = !ENDP.test(m[2].trim());    // 見出しが文末記号で終わらなければ折り返しの続きを待つ
      continue;
    }
    const c = !t.includes('。') && !G_DOTS.test(t) && t.match(G_CHAP);     // 章見出し（Ⅱ全ての…）
    if (c){
      if (!(cur && cur.num === c[1])){ cur = { t:'a', num:c[1], cap:c[2].trim(), lines:[] }; blocks.push(cur); headIndent = indent; headCont = !ENDP.test(c[2].trim()); }
      continue;
    }
    // 見出しタイトルの折り返し（pdftotext -layoutで続き行は見出しより深く字下げされる。本文は見出しと同程度の浅い字下げ）→ 本文でなく見出しcapに連結
    // 環境によりインデント量が異なる（ローカル≈33/ランナー≈13、本文≈2-6）ため「見出しより8以上深い」を閾値にする
    if (cur && headCont && indent >= headIndent + 8){
      cur.cap += t;
      if (ENDP.test(t)) headCont = false;
      continue;
    }
    headCont = false;
    if (cur) cur.lines.push(t);
  }
  // 箇条書きマーカー(①〜⑳ / イ．ロ． / ・ / ○● / （注） / （数字）)で始まる行で改行、折り返し行は前行に連結
  // ⑴〜⒇はMARKに含めない（文中参照のⅡ-2-2-1-2⑸/イ⑴又はロ⑵等を項目開始と誤認しないため）。正規の箇条書き⑴は下の「。の後で改行」で分割する。
  const MARK = tagged ? /^(?:[①-⑳㉑-㉟㊱-㊿]|[(（][0-9０-９]+[)）]|[a-zａ-ｚア-ヴ][．.]|[・•○●]|[（(]注|[（(]参考|[（(]別[紙表添]|（[〇一二三四五六七八九十]+）)/ : /^(?:[①-⑳]|[ァ-ヴ][．.]|[・○●]|（注|（参考|（別[紙表添]|（[0-9０-９〇一二三四五六七八九十]+）)/;
  const BARE = /^（(?:注|参考|別[紙表添])[0-9０-９]*）?$/;  // 「（注4）」等ラベルのみの行（内容は次行）
  for (const b of blocks){
    const merged = [];
    for (const ln of b.lines){
      const prev = merged[merged.length-1];
      // 折り返し継続、または直前がラベルのみの行（（注4）の内容が次行に来るケース）は連結
      if (merged.length && (!MARK.test(ln) || BARE.test(prev.trim()))) merged[merged.length-1] += ln;
      else merged.push(ln);
    }
    b.num  = kanjiNum(b.num);                                    // Ⅱ－２－１－３ → Ⅱ-2-1-3
    // 正規の箇条書き⑴⑵…⑽は「。」の直後にのみ改行（文中参照の⑴は分割しない＝Ⅱ-2-2-1-2⑸/イ⑴又はロ⑵等を保つ）
    b.body = kanjiNum(merged.join('\n').replace(/。([⑴-⒇])/g,'。\n$1').replace(/[ \t　]/g,''));
    b.cap  = kanjiNum(b.cap.replace(/[ \t　]/g,''));
    delete b.lines;
  }
  return blocks;
}

// ===== FSA監督指針（HTMLの章別ページ群を取り込む）=====
const KRN = {I:'Ⅰ',II:'Ⅱ',III:'Ⅲ',IV:'Ⅳ',V:'Ⅴ',VI:'Ⅵ',VII:'Ⅶ',VIII:'Ⅷ',IX:'Ⅸ',X:'Ⅹ',XI:'Ⅺ',XII:'Ⅻ'};  // 金商業者等向けにⅪ・Ⅻの章が実在する（2026-11-14）
const GUIDELINES_HTML = [
  { key:'fsa-kantoku-city',   title:'主要行等向けの総合的な監督指針',           base:'https://www.fsa.go.jp/common/law/guide/city/' },
  { key:'fsa-kantoku-chusho', title:'中小・地域金融機関向けの総合的な監督指針', base:'https://www.fsa.go.jp/common/law/guide/chusho/' },
  { key:'fsa-kantoku-kinsho', title:'金融商品取引業者等向けの総合的な監督指針', base:'https://www.fsa.go.jp/common/law/guide/kinyushohin/' },
];
function htmlEnt(s){ return s.replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#(\d+);/g,(_,n)=>String.fromCharCode(+n)); }
// 行頭の見出し番号を正規化: ASCIIローマ→Unicode、番号内の空白除去（「II －１－２」→「Ⅱ－１－２」）
// 見出しタグ（h1〜h6）由来の行の印。監督指針HTMLでは、見出しかどうかを行の形でなくタグで決める。
const H_TAG = '⟦見出し⟧';
const DASH = '－\\-−―‐‑–—ー';
function normHeadNum(l){
  // ASCIIローマ数字は II / III / VIII のように複数文字になる。1文字クラスだと I/V/X 以外が素通りし、
  // 後段の G_HEAD（Unicodeローマ数字前提）に当たらずその章が丸ごと落ちる（2026-09-11発見・2026-11-14修正）。
  // 原文は横棒の字形・全角半角・途中の空白が揃っていない（「II－10―３」「IV－１ －３－１」「ＩＩＩ－４」。2026-12-26修正）。
  return l.replace(new RegExp('^([IVXＩＶＸ]+|[Ⅰ-Ⅻ])[ 　]*((?:[ 　]*['+DASH+'][ 　]*[０-９0-9]+)+)'),
    (m,r,rest)=>(KRN[asciiRoman(r)]||r)+rest.replace(/[ 　]/g,'').replace(new RegExp('['+DASH+']','g'),'－'));
}
function asciiRoman(r){ return r.replace(/[ＩＶＸ]/g, c=>({'Ｉ':'I','Ｖ':'V','Ｘ':'X'})[c]); }
// 目次から章ページのファイル名（拡張子なし）を拾う
function kantokuChapters(idx, dir){
  const re = new RegExp('href="(?:[^"]*\\/'+dir+'\\/|(?:\\.\\/)?)(\\d+[0-9a-z]*)\\.html(?:#[^"]*)?"','g');
  return [...new Set([...idx.matchAll(re)].map(m=>m[1]))]
    .sort((a,b)=> (parseInt(a,10)-parseInt(b,10)) || a.localeCompare(b, undefined, {numeric:true}));
}
// 原文の丸数字は画像（alt="マル１"、alt が空で maru5.gif だけのものもある）。文字の丸数字に直す
function circled(n){ return n>=1&&n<=20 ? String.fromCharCode(0x245F+n) : n<1 ? '' : n<=35 ? String.fromCharCode(0x3250+n-20) : n<=50 ? String.fromCharCode(0x32B0+n-35) : ''; }
function imgText(tag){
  const alt = ((tag.match(/\balt="([^"]*)"/i)||[])[1]||'').replace(/[０-９]/g, c=>String.fromCharCode(c.charCodeAt(0)-0xFEE0));
  if (alt === 'てん') return '塡';          // 「補塡」の塡が画像になっている（金商 06.html）
  const n = (alt.match(/^マル\s*(\d+)$/)||[])[1] || (!alt && (tag.match(/\/maru(\d+)\.gif/i)||[])[1]);
  return n ? circled(+n) : '';
}
function kantokuToText(html){
  let s = html.replace(/<script[\s\S]*?<\/script>/g,'').replace(/<style[\s\S]*?<\/style>/g,'').replace(/<noscript[\s\S]*?<\/noscript>/g,'');
  const h1 = s.search(/<h1[^>]*>/); if (h1 < 0) return '';
  // 本文の終わり。サイトマップ（全ページ共通のメニュー）まで取ると、章の最後の節に混ざる（2026-12-26修正）
  let end = s.length;
  for (const mark of ['<!-- main END', '<section id="sitemap"', '<footer']){ const i = s.indexOf(mark, h1); if (i >= 0 && i < end) end = i; }
  if (end === s.length){ const i = s.lastIndexOf('ページの先頭'); if (i > h1) end = i; }   // 本文の途中にもあり得る文言なので、ほかの目印が無いときだけ使う
  let seg = s.slice(h1, end)
    .replace(/<img\b[^>]*>/gi, imgText)
    .replace(/<(h[1-6])\b[^>]*display:\s*none[^>]*>[\s\S]*?<\/\1>/gi, '\n')      // 画面に出ない重複見出し（主要行等 03c2 の「III－３」）
    // 見出しタグでなく太字の span で書かれた節見出し（中小・地域 04.html の「IV－１－１ 意義」など）
    .replace(new RegExp('<span\\b[^>]*font-weight:\\s*bold[^>]*>(\\s*(?:[IVXＩＶＸ]+|[Ⅰ-Ⅻ])[ 　]*['+DASH+'][ 　]*[0-9０-９][^<]*)</span>','gi'), '<h6>$1</h6>')
    .replace(/<(h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/gi, (m,t,x)=>'\n'+x.split(/<br\s*\/?>/i).map(l=>H_TAG+l.replace(/\s+/g,' ')).join('\n')+'\n')
    .replace(/<\/(p|div|li|dt|dd|tr|td|th|table)>/gi,'\n').replace(/<br\s*\/?>/gi,'\n');
  seg = htmlEnt(seg.replace(/<[^>]+>/g,''));
  return seg.split('\n').map(l => {
    l = l.replace(/[　]/g,' ').replace(/\s+/g,' ').trim();
    const h = l.startsWith(H_TAG); if (h) l = l.slice(H_TAG.length).trim();
    l = normHeadNum(l);
    return h && l ? H_TAG + l : l;
  }).filter(l => l).join('\n');
}
// 更新日はJSTの暦日で記録する。nowIso.slice(0,10) はUTC日付なので、
// 朝の巡回枠（cron 22:37 UTC = 翌07:37 JST）で内容変化を初検知すると1日前の日付が入る。
function jstDay(iso){ return new Date(new Date(iso).getTime() + 9*3600000).toISOString().slice(0,10); }
// 取得に失敗したガイドライン/監督指針は、前回の正常レコードを index.json に残す。
// 残さないと、PDF取得やスクレイピングが一度失敗しただけで一覧・横断検索から丸ごと消える
// （個別JSONは残るので画面上は「存在しない」ように見えるだけで、誰も気づけない）。
// e-Gov法令側には同じフォールバックが既にある（下の catch を参照）。非対称だった。
function keepPrev(prevRec, key, laws, report, label, err){
  const prev = prevRec[key];
  if (prev && prev.article_count > 0){
    // いつから失敗し続けているかを残す。一時障害と、当局側のURL変更・廃止による恒久失敗を
    // 区別できないと、古い内容を半永久的に正しいものとして出し続ける。validate-data.js が
    // これを見て、7日続いたら公開を止める。
    laws.push({ ...prev, stale: true, staleSince: prev.staleSince || new Date().toISOString() });
    report.push(`${label}: 取得失敗→前回値を維持 (${String(err).slice(0,50)})`);
  }
  else report.push(`${label}: 失敗 ${String(err).slice(0,70)}`);
}
function fetchKantoku(prevRec, nowIso, laws, changed, report){
  const today = jstDay(nowIso);
  for (const g of GUIDELINES_HTML){
    try {
      const dir = (g.base.match(/\/([^/]+)\/$/)||[])[1] || '';
      const idx = curlText(g.base + 'index.html', 4, true);
      // 同一ディレクトリの章ページを列挙。ファイル名は 01 / 02a / 03c1 / 9 と形が揃っていないので、
      // 数字始まりのファイル名を「見つかった文字列のまま」拾う。番号に直して組み直すと
      // 9.html を 09.html と叩いて404になる（2026-09-11発見・2026-11-14修正）。
      // 日付名のページ（20161207-1.html）は章ではないので、末尾が数字+英数字のものだけに限る。
      // 章によっては「03d1.html#03_04」のような節への#付きリンクしか無い。#以降があっても拾う
      // （閉じ引用符の直前が .html のものだけを見ていたため、主要行等の03d1・03d2と金商の04bが丸ごと落ちていた。2026-12-26修正）。
      const chs = kantokuChapters(idx, dir);
      if (!chs.length) throw new Error('章ページ無し');
      let text = ''; const miss = [];
      for (const f of chs){
        const u = g.base + f + '.html';
        let seg = '';
        // curlText は失敗時に空文字を返すだけで例外を投げない。-f を付けたうえで中身の有無で判定する。
        try { seg = kantokuToText(curlText(u, 4, true)); } catch(e){ seg = ''; }
        if (seg.trim()) text += '\n' + seg; else miss.push(f);
      }
      // 1本でも章が取れなければ、欠けたまま上書きせず throw して前回の正常データを残す。
      // 半分だけ落ちた状態で保存すると、元の欠陥（黙って章が消える）と同じことが起きる。
      if (miss.length) throw new Error(`章ページ取得失敗 ${miss.length}本 (${miss.join(',')})`);
      const blocks = parseGuideline(text, true);   // HTMLの監督指針に目次は無い＝目次カットを使わない（上のコメント参照）
      if (blocks.length < 5) throw new Error('章節抽出不足('+blocks.length+')');
      if (prevRec[g.key] && blocks.length < prevRec[g.key].article_count * 0.8) throw new Error(`節が急に減った ${prevRec[g.key].article_count}→${blocks.length}`);   // 目次が途中で切れて一部の章しか拾えないとき、上書きしない
      const hash = crypto.createHash('sha1').update(text).digest('hex').slice(0,16);
      const prev = prevRec[g.key];
      const updated = (prev && prev.revision_id === hash) ? prev.updated : today;
      const rec = { ...catalog.extras(g.key), law_id:g.key, title:g.title, group:'ガイドライン', type:'監督指針',
        law_num:'', revision_id:hash, updated, article_count:blocks.length, egov_url:g.base+'index.html' };
      laws.push(rec);
      DIFF.maybeWriteDiff(DATA, path.join(DATA, `${g.key}.json`), blocks,
        { law_id:g.key, title:g.title, group:'ガイドライン', type:'監督指針', from_revision:(prev&&prev.revision_id)||'', to_revision:hash, to_updated:updated });
      fs.writeFileSync(path.join(DATA, `${g.key}.json`), JSON.stringify({ ...rec, blocks }), 'utf8');
      if (!prev || prev.revision_id !== hash) changed.push(g.title);
      report.push(`${g.title}: ${blocks.length}節 (章${chs.length})`);
    } catch(e){ keepPrev(prevRec, g.key, laws, report, g.title || g.key, e.message||e); }
  }
}
const guidance = require('./guidance');
function fetchGuidelines(prevRec, nowIso, laws, changed, report, targets=[...GUIDELINES,...guidance.pdfs]){
  const tmp = os.tmpdir(), today = jstDay(nowIso);
  for (const g of targets){
    const type=g.type||"事務ガイドライン";
    try {
      const pdf = path.join(tmp, g.key+'.pdf'), txt = path.join(tmp, g.key+'.txt');
      let url=g.page?guidance.source(g,curlText):GBASE+g.file;
      if(g.key==='fsa-kantoku-hoshokyokai'){
        const listing=curlText('https://www.fsa.go.jp/common/law/guide.html',4,true);
        const href=listing.match(/href=["'](\/common\/law\/guide\/hoshokyokai(?:_\d+)?\.pdf)["']/i);
        if(!href)throw Error('信用保証協会向け指針の掲載先要確認');
        url='https://www.fsa.go.jp'+href[1];
      }
      execFileSync('curl', ['-fsSL','--max-time','90','-A',UA,'-o',pdf,url], { maxBuffer:300*1024*1024 });
      execFileSync('pdftotext', ['-enc','UTF-8','-layout',...(g.page||g.skip!=null?[]:['-nopgbrk']), pdf, txt]);
      const text = fs.readFileSync(txt,'utf8');
      const blocks = g.skip!=null?catalog.parse(g,text):g.page?guidance.parse(g,text):parseGuideline(text);
      if (!blocks.length) throw new Error('章節抽出ゼロ');
      if(g.skip!=null && prevRec[g.key] && blocks.length<prevRec[g.key].article_count*0.8)
        throw Error('前回より節数が大幅に減少。目次と本文を要確認');
      const hash = crypto.createHash('sha1').update(text).digest('hex').slice(0,16);
      const prev = prevRec[g.key];
      const updated = (prev && prev.revision_id === hash) ? prev.updated : today; // 内容変化時のみ更新日
      const rec = { ...catalog.extras(g.key), law_id:g.key, title:g.title, group:'ガイドライン', type,
        law_num:'', revision_id:hash, updated, article_count:blocks.length, egov_url:url };
      laws.push(rec);
      DIFF.maybeWriteDiff(DATA, path.join(DATA, `${g.key}.json`), blocks,
        { law_id:g.key, title:g.title, group:'ガイドライン', type, from_revision:(prev&&prev.revision_id)||'', to_revision:hash, to_updated:updated });
      fs.writeFileSync(path.join(DATA, `${g.key}.json`), JSON.stringify({ ...rec, blocks }), 'utf8');
      if (!prev || prev.revision_id !== hash) changed.push(g.title);
      report.push(`${g.title}: ${blocks.length}節 ${prev&&prev.revision_id!==hash?'(更新)':''}`);
    } catch(e){ keepPrev(prevRec, g.key, laws, report, g.title || g.key, e.message||e); }
  }
}

// Keep supporting texts outside the sidebar/search index. A new revision must
// pass the browser's pinned-version check before any old mapping can be used.
function refreshDelegates(){
  const folder=path.join(DATA,'delegates');
  fs.mkdirSync(folder,{recursive:true});
  const lines=fs.readFileSync(path.join(__dirname,'linked.txt'),'utf8').trim().split(/\r?\n/);
  const checked=JSON.parse(fs.readFileSync(path.join(__dirname,'checked-links.json'),'utf8'));
  lines.push('checked '+Object.keys(checked.additional).join(' '));
  lines.push('individual '+Object.keys(require('./individual-links.json').additional).join(' '));
  lines.push('expansion '+Object.keys(require('./expansion.json').additional).join(' '));
  lines.push('expansion-review '+Object.keys(require('./expansion-review.json').additional).join(' '));
  lines.push('followup '+Object.keys(require('./followup.json').additional).join(' '));
  for(const line of lines){
    for(const id of line.trim().split(/\s+/).slice(1)){
      if(fs.existsSync(path.join(DATA,id+'.json')))continue; // primary catalog is authoritative
      const dest=path.join(folder,id+'.json');
      try{
        const j=JSON.parse(curlText(API+'/law_data/'+id+'?response_format=json',2,true));
        const ri=j.revision_info;
        if(j.law_info?.law_id!==id||!ri?.law_revision_id||!ri.law_title)throw Error('invalid revision');
        const old=fs.existsSync(dest)?JSON.parse(fs.readFileSync(dest,'utf8')):{};
        const blocks=extractBlocks(j.law_full_text);
        if(old.revision_id===ri.law_revision_id && JSON.stringify(old.blocks)===JSON.stringify(blocks)){
          require('./source')(DATA,id,ri.law_revision_id,j);
          continue;
        }
        const article_count=blocks.filter(b=>b.t==='a'&&!b.ap&&!b.unnumbered).length;
        if(!article_count)throw Error('empty law');
        require('./source')(DATA,id,ri.law_revision_id,j);
        fs.writeFileSync(dest, JSON.stringify({...old,law_id:id,title:ri.law_title,
          egov_url:'https://laws.e-gov.go.jp/law/'+id,law_num:kanjiNum(j.law_info.law_num),
          revision_id:ri.law_revision_id,updated:ri.updated,article_count,blocks}));
        if(old.revision_id!==ri.law_revision_id)
          console.warn('::warning::委任先の改正を検出。対応関係の再確認が必要 '+id);
      }catch(e){console.warn('::warning::参照用法令の取得に失敗 '+id);}
    }
  }
}

function main(){
  if (!fs.existsSync(DATA)) fs.mkdirSync(DATA, { recursive:true });
  const idxPath = path.join(DATA, 'index.json');
  let prev = { laws:[] };
  if (fs.existsSync(idxPath)) { try { prev = JSON.parse(fs.readFileSync(idxPath,'utf8')); } catch{} }
  const prevRev = {}, prevRec = {}; for (const l of prev.laws) { prevRev[l.law_id] = l.revision_id; prevRec[l.law_id] = l; }

  const nowIso = new Date().toISOString();
  const laws = []; const changed = []; const report = [];

  for (const tgt of TARGETS){
    const id = tgt.law_id;
    try {
      const j = curlJson(`${API}/law_data/${id}`);
      const ri = j.revision_info || {};
      const title = ri.law_title || '';
      const blocks = extractBlocks(j.law_full_text);
      const articleCount = blocks.filter(b => b.t === 'a' && !b.ap && !b.unnumbered).length;   // 別表・様式は「条」ではないので条数に数えない
      // 空応答ガード: タイトル無し or 条文0 は正常な法令ではない（レート制限/瞬断の空応答）→ throwして前回の正常データを保持
      if (!title || articleCount === 0) throw new Error('空応答（title/条文なし・レート制限の可能性）');
      const rec = {
        law_id: id, title, group: tgt.group, type: tgt.type,
        law_num: kanjiNum((j.law_info && j.law_info.law_num) || ''),
        revision_id: ri.law_revision_id || '', updated: ri.updated || '',
        article_count: articleCount,
        egov_url: `https://laws.e-gov.go.jp/law/${id}`,
      };
      require('./source')(DATA,id,rec.revision_id,j);
      laws.push(rec);
      // 改正差分: 旧ファイル(上書き前)とrevisionが変わっていれば、変化した条のみを差分出力（前進生成）
      DIFF.maybeWriteDiff(DATA, path.join(DATA, `${id}.json`), blocks,
        { law_id:id, title, group:tgt.group, type:tgt.type, from_revision:prevRev[id]||'', to_revision:rec.revision_id, to_updated:rec.updated });
      fs.writeFileSync(path.join(DATA, `${id}.json`), JSON.stringify({ ...rec, blocks }), 'utf8');
      if (prevRev[id] !== rec.revision_id) changed.push(title);
      report.push(`${title}: ${id} / ${articleCount}条 ${prevRev[id]&&prevRev[id]!==rec.revision_id?'(更新)':''}`);
    } catch(e){
      // 取得失敗時は前回の正常データを保持（空レコードで上書きしない＝外国為替令の事故の再発防止）。既存JSONも残す。
      const prev = prevRec[id];
      if (prev && prev.article_count > 0){ laws.push(prev); report.push(`${id}: 取得失敗→前回値を維持 (${prev.title})`); }
      else report.push(`${id}: 失敗 ${String(e.message||e).slice(0,60)}`);
    }
  }

  refreshDelegates();
  // 金融庁 事務ガイドライン（PDF）を取得して統合
  fetchGuidelines(prevRec, nowIso, laws, changed, report);
  // 金融庁 監督指針（HTML章ページ）を取得して統合
  fetchKantoku(prevRec, nowIso, laws, changed, report);

  const isFirst = !prev.laws.length;
  // グループ順を固定
  const G = ['金商法','資金決済','犯収法','銀行法','会社法','個人情報','ガイドライン'];
  const gi = x => (G.indexOf(x.group) + 1) || 99;   // 未知グループは末尾
  // グループ内の並び: 法律 → 施行令(政令) → 規則 → 府令・省令（上から下へ）
  const tr = x => {
    const t = x.title || '';
    if (x.type === '法律') return 1;
    if (x.type === '政令' || /施行令/.test(t)) return 2;
    if (/規則/.test(t)) return 3;
    if (x.type === '内閣府令' || x.type === '省令' || x.type === '命令' || /府令|省令/.test(t)) return 4;
    return 5;
  };
  laws.sort((a,b)=> (gi(a)-gi(b)) || (catalog.rank(a)-catalog.rank(b)) || (tr(a)-tr(b)) || a.title.localeCompare(b.title,'ja'));
  fs.writeFileSync(idxPath, JSON.stringify({ generatedAt: nowIso, laws, changed, isFirst }, null, 2), 'utf8');
  writeDataset(DATA, nowIso, laws);
  const diffs = DIFF.writeDiffIndex(DATA);   // 蓄積した改正差分の一覧を再構築
  console.log(`改正差分: ${diffs.length}件の法令に差分あり`);

  console.log('=== 取得結果 ==='); report.forEach(r => console.log(' - ' + r));
  console.log(`法令数: ${laws.length} / 更新: ${isFirst?'(初回baseline)':changed.length+'件'} -> ${DATA}`);
}

// データそのものの説明（dataset.json）を毎回書き出す。中身は dataset-meta.js（deck の事実の原本）。
// 人がブラウザで見るためではなく、AIと外部のプログラムがこのデータを見つけて読むためのもの。
function writeDataset(dataDir, nowIso, laws){
  const ds = require('./dataset-meta').buildDataset(nowIso, laws);
  fs.writeFileSync(path.join(dataDir, 'dataset.json'), JSON.stringify(ds, null, 2), 'utf8');
  console.log(`dataset.json: 法令${ds.law_count}件 / 条文${ds.article_count}条`);
}

// スクリプトとして実行された時だけ全件巡回。require された時は関数を再利用できるよう公開（単発の再取得・修復に使う）。
module.exports = { fetchKantoku, kantokuToText, kantokuChapters, API, UA, curlText, curlJson, extractBlocks, kanjiNum, TARGETS, DATA, parseGuideline, fetchGuidelines, GUIDELINES, writeDataset };
if (require.main === module) main();
