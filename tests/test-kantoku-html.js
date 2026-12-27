// 監督指針HTML（主要行等・中小地域・金商業者等）の取り込みの回帰テスト。2026-12-26
// 直した不具合：#付きリンクしか無い章ページの欠落、サイト共通メニューの混入、画像の丸数字の脱落、
// 横棒の字形違いによる節番号の誤り、句点を含む見出しの取りこぼし、本文の参照の見出し化。
const assert = require('assert');
// 通信と書き込みを差し替えて、巡回の関数そのものを最後まで動かす（補助関数の定義漏れは部品の試験では見つからない）
const cp = require('child_process'), fs = require('fs');
let net = () => { throw new Error('通信なし'); }; const wrote = {};
cp.execFileSync = (cmd, a) => net(a[a.length-1]);
fs.writeFileSync = (f, d) => { wrote[require('path').basename(String(f))] = String(d); };
// 差分は一時ファイルからアトミックに置換する。実ファイルの rename も行わない。
fs.renameSync = (src,dst) => {
  const {basename}=require('path'),old=basename(src);
  assert.ok(old in wrote);
  wrote[basename(dst)]=wrote[old];delete wrote[old];
};
const { fetchKantoku, kantokuToText, kantokuChapters, parseGuideline } = require('../law-viewer/fetcher.js');
let pass = 0, fail = 0;
const t = (n, f) => { try { f(); pass++; console.log('  ok   ' + n); } catch(e){ fail++; console.log('  FAIL ' + n + '\n       ' + e.message); } };
const IDX = '<a href="/common/law/guide/city/03c2.html">a</a><a href="/common/law/guide/city/03d1.html#03_04">b</a><a href="/common/law/guide/city/03d1.html#03_05">c</a><a href="9.html">d</a><a href="/news/r8/202609/260915.html#sp">e</a><a href="/common/law/guide/chusho/05.html">f</a>';
const P1 = `<header>x</header><h1>III 評価項目</h1>
<h2>III －３　業務</h2><p>前文。</p>
<h3>III－３－５　苦情等への対処（制度への対応も含む。）</h3><p class="in-1"><img alt="マル１" src="/images/common/maru1.gif"><span>態勢整備</span></p><p><img alt="マル２１" src="x"><span>記録</span></p><p>上記<img alt="" src="/images/common/maru5.gif">のとおり補<img alt="てん" src="/images/common/ten.gif">する。</p>
<h4>III－３－５－１　意義<br> III－３－５－１－１　基本</h4><p>III－２－８に掲げる事項等に照らし、適切でない場合</p>
<h3>II－10―３　対応</h3><p>あ</p><h4>IV－１ －３－１　流れ</h4><p>い</p><h3>ＩＩＩ－４－３　預金</h3><p>う</p>
<span style="font-size: 16.8px; font-weight: bold;">IV －１－１　意義</span><p>え</p><h2 style="display: none;">III －３　業務</h2>
<a href="#">ページの先頭へ</a>`;
const P2 = '<h1>III 評価項目</h1><h2>III－４　仲介</h2><p>お</p><!-- main END --><section id="sitemap"><h2>サイトマップ</h2><dt>金融庁について</dt></section><footer>f</footer>';
const B = () => parseGuideline('\n' + kantokuToText(P1) + '\n' + kantokuToText(P2), true);
const get = n => B().filter(b => b.num === n);
t('#付きリンクだけの章ページも拾い、よそのページは拾わない', () => assert.deepStrictEqual(kantokuChapters(IDX, 'city'), ['03c2','03d1','9']));
t('節の並び', () => assert.deepStrictEqual(B().map(b => b.num), ['Ⅲ','Ⅲ-3','Ⅲ-3-5','Ⅲ-3-5-1','Ⅲ-3-5-1-1','Ⅱ-10-3','Ⅳ-1-3-1','Ⅲ-4-3','Ⅳ-1-1','Ⅲ-4']));
t('句点を含む見出し', () => assert.strictEqual(get('Ⅲ-3-5')[0].cap, '苦情等への対処（制度への対応も含む。）'));
t('画像の丸数字と外字', () => assert.strictEqual(get('Ⅲ-3-5')[0].body, '①態勢整備\n㉑記録上記⑤のとおり補塡する。'));
t('本文の参照は見出しにしない', () => { assert.strictEqual(get('Ⅲ-2-8').length, 0); assert.ok(get('Ⅲ-3-5-1-1')[0].body.startsWith('Ⅲ-2-8に掲げる')); });
t('共通メニューが混ざらない', () => assert.ok(!/サイトマップ|金融庁について|ページの先頭/.test(JSON.stringify(B()))));
t('印が残らない', () => assert.ok(!JSON.stringify(B()).includes('見出し⟧')));
t('HTMLで見出しでない行を落とさない・取り違えない', () => {
  const b = parseGuideline(kantokuToText('<h1>III 評価項目</h1><h2>III－１　甲</h2><h3>VPNの利用</h3><h3>ITガバナンス</h3><p>2027</p><p>•い</p><p>•ろ</p><table><tr><td>ア</td><td>イ</td></tr></table><h3>III－１－１　乙に限る。Ⅳ章参照</h3><p>本<span style="font-weight: bold">III－などの表記</span>文</p><img alt="マル０" src="x">'), true);
  assert.deepStrictEqual(b.map(x => x.num), ['Ⅲ','Ⅲ-1','Ⅲ-1-1']);
  assert.strictEqual(b[1].body, 'VPNの利用ITガバナンス2027\n•い\n•ろアイ');
  assert.strictEqual(b[2].cap, '乙に限る。Ⅳ章参照'); assert.strictEqual(b[2].body, '本III-などの表記文');
});
t('箇条書きの行頭ごとに改行する', () => {
  const li = ['(1)甲','（２）乙','a．丙','ｂ．丁','ア．戊','(注1)己','（参考）庚','(参考)辛','㊱壬','・癸'];
  const b = parseGuideline(kantokuToText('<h1>III 評価項目</h1><h2>III－１　甲</h2><p>前文</p>' + li.map(x => `<p>${x}</p>`).join('') + '<img alt="マル３６" src="x">子'), true);
  assert.strictEqual(b[1].body.split('\n').length, 12, b[1].body); assert.ok(b[1].body.endsWith('㊱子'));
});
const PREV = () => Object.fromEntries(['city','chusho','kinsho'].map(k => ['fsa-kantoku-'+k, { law_id:'fsa-kantoku-'+k, article_count:9, revision_id:'old', updated:'2026-01-01' }]));
t('巡回：取れたら3本とも書く', () => {
  net = u => /index\.html$/.test(u) ? '<a href="01.html#a">x</a>' : P1; const laws = [], rep = [];
  fetchKantoku(PREV(), '2026-12-25T22:37:00Z', laws, [], rep);
  assert.strictEqual(laws.length, 3, rep.join()); assert.ok(laws.every(l => l.updated === '2026-12-26' && !l.stale));
  assert.strictEqual(JSON.parse(wrote['fsa-kantoku-city.json']).blocks.length, laws[0].article_count);
});
t('巡回：1章でも取れなければ前回の値を残し、上書きしない', () => {
  for (const k in wrote) delete wrote[k]; const laws = [], rep = [];
  net = u => /index\.html$/.test(u) ? '<a href="01.html">x</a><a href="02.html">y</a>' : /01\.html$/.test(u) ? P1 : '<h1></h1>';
  fetchKantoku(PREV(), '2026-12-25T22:37:00Z', laws, [], rep);
  assert.strictEqual(laws.length, 3); assert.ok(laws.every(l => l.stale && l.revision_id === 'old')); assert.deepStrictEqual(Object.keys(wrote), []);
});
t('巡回：節が急に減ったら前回の値を残す', () => {
  for (const k in wrote) delete wrote[k]; const laws = [], pv = PREV(); for (const k in pv) pv[k].article_count = 400;
  net = u => /index\.html$/.test(u) ? '<a href="01.html">x</a>' : P1; fetchKantoku(pv, '2026-12-25T22:37:00Z', laws, [], []);
  assert.ok(laws.length === 3 && laws.every(l => l.stale)); assert.deepStrictEqual(Object.keys(wrote), []);
});
t('章の題と違うローマ数字の見出しは捨てない', () => assert.strictEqual(parseGuideline(kantokuToText('<h1>I 総論</h1><h2>I－１　甲</h2><p>あ</p><h3>I 社に関する事項</h3><p>い</p>'), true)[1].body, 'あI社に関する事項い'));
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
