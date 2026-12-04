// parseGuideline の「目次カット」の回帰テスト。
//
// 【直した不具合（2026-12-04）】
// 目次カットは G_DOTS = /[．\.]{4,}|…/ に当たる「最後の行」までを捨てる処理で、
// ドットリーダーの目次を持つPDF（事務ガイドライン）専用の前処理だった。
// ところが監督指針HTMLには目次が無いのに同じ処理が走り、本文中の「…」（省略記号）が
// 目次終端と誤認されて、そこまでの章が丸ごと消えていた。
// 実際の被害：金融商品取引業者等向けの総合的な監督指針で、Ⅰ・Ⅱ・Ⅲ章の全部と
// Ⅳ章の大半＝129節（文書の約42%）が欠落。主要行等向け・中小地域向けは本文に「…」を
// 含む行が1本も無かったため無傷で、欠陥が2本だけ直ったように見えていた。
//
// 修正：parseGuideline(text, skipToc) を足し、HTML経路（fetchKantoku）からだけ
// skipToc=true で呼ぶ。PDF経路（fetchGuidelines）は引数を渡さず従来どおり。
const assert = require('assert');
const { parseGuideline } = require('../law-viewer/fetcher.js');

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); }
                          catch(e){ fail++; console.log('  FAIL ' + name + '\n       ' + e.message); } };

const nums = bs => bs.map(b => b.num);

// 監督指針HTMLを模した本文。目次は無い。
// Ⅲ-1 の本文に省略記号「…」が入っている＝実物（金商 03.html / 04a.html）と同じ条件。
const HTML_LIKE = [
  'Ⅰ－１ 基本的考え方',
  '監督の目的は、業務の健全かつ適切な運営を確保することにある。',
  'Ⅱ－１ 監督事務に係る基本的考え方',
  '監督事務を行うに当たっては、以下の点に留意する。',
  'Ⅲ－１ 広告等の規制',
  'また、「暗号等資産の性質…についてその顧客を誤認させるような表示」という規定がある。',
  'Ⅳ－１ 諸手続',
  '届出書の受理に当たっては、記載事項を確認する。',
].join('\n');

t('★HTML経路(skipToc=true): 本文中の「…」より前の章が捨てられない（今回の修正点）', () => {
  const got = nums(parseGuideline(HTML_LIKE, true));
  assert.deepStrictEqual(got, ['Ⅰ-1','Ⅱ-1','Ⅲ-1','Ⅳ-1'],
    '「…」より前のⅠ・Ⅱ章が落ちています: ' + JSON.stringify(got));
});

t('★修正を巻き戻すと落ちる（mutation）: skipToc を渡さないとⅠ・Ⅱ・Ⅲ章が消える', () => {
  const got = nums(parseGuideline(HTML_LIKE));          // 旧挙動＝目次カットあり
  assert.deepStrictEqual(got, ['Ⅳ-1'],
    '旧挙動の再現に失敗（このテストが修正の有無を見分けられていない）: ' + JSON.stringify(got));
});

t('HTML経路でも本文はそのまま保持される（見出しだけ拾って中身を捨てていない）', () => {
  const bs = parseGuideline(HTML_LIKE, true);
  assert.ok(bs[0].body.includes('健全かつ適切な運営'), 'Ⅰ-1 の本文が欠けています: ' + bs[0].body);
  assert.ok(bs[2].body.includes('暗号等資産'), 'Ⅲ-1 の「…」を含む本文が欠けています: ' + bs[2].body);
});

// PDFの事務ガイドラインを模した本文。先頭に本物のドットリーダー目次がある。
// 目次の「Ⅰ－３ 附属資料」にはドットリーダーが無い＝行単位の !G_DOTS.test(t) ガードでは弾けず、
// 文書全体の目次カットでしか消せない。PDF経路で目次カットを残す必要があるのはこのため。
const PDF_LIKE = [
  '目次',
  'Ⅰ－３ 附属資料',
  'Ⅰ－１ 総論 ．．．．．．．．．． 1',
  'Ⅰ－２ 各論 ．．．．．．．．．． 5',
  'Ⅰ－１ 総論',
  '本章は総論である。',
  'Ⅰ－２ 各論',
  '本章は各論である。',
].join('\n');

t('PDF経路(引数なし): 本物のドットリーダー目次は従来どおり捨てられる', () => {
  const bs = parseGuideline(PDF_LIKE);
  assert.deepStrictEqual(nums(bs), ['Ⅰ-1','Ⅰ-2'], '目次が捨てられていません: ' + JSON.stringify(nums(bs)));
  assert.ok(bs[0].body.includes('本章は総論'), '目次側の行を本文として拾っています: ' + bs[0].body);
});

t('PDF経路は skipToc=false を明示しても同じ結果（既定値が false）', () => {
  assert.deepStrictEqual(nums(parseGuideline(PDF_LIKE)), nums(parseGuideline(PDF_LIKE, false)));
});

t('★PDF経路で目次カットを外すと落ちる（mutation）: ドットリーダーの無い目次行が節として混入する', () => {
  // 行単位の !G_DOTS.test(t) ガードはドットリーダーのある行しか弾けない。
  // 文書全体の目次カットを外すと「Ⅰ－３ 附属資料」が本文の節として立ってしまう＝
  // PDF経路から目次カットを外してはいけないことの裏取り。
  const got = nums(parseGuideline(PDF_LIKE, true));
  assert.ok(got.includes('Ⅰ-3'),
    'PDFで目次を捨てない場合に目次行が節として立つことを再現できていない: ' + JSON.stringify(got));
  assert.ok(!nums(parseGuideline(PDF_LIKE)).includes('Ⅰ-3'),
    'PDF経路（目次カットあり）で目次行が消えていません: ' + JSON.stringify(nums(parseGuideline(PDF_LIKE))));
});

// 実物の被害規模を固定する。金商は12本の章ページを連結してから1回だけ解析しており、
// 「…」が連結後の中ほどに出ると、そこまでの全ページが消える。
t('章ページを連結してから解析しても、後ろのページの「…」が前のページを消さない', () => {
  const pages = [
    'Ⅰ－１ 第1ページの章\n第1ページの本文。',
    'Ⅱ－１ 第2ページの章\n第2ページの本文。',
    'Ⅲ－１ 第3ページの章\n「…」を含む本文。',          // ここの「…」が終端と誤認されていた
    'Ⅳ－１ 第4ページの章\n第4ページの本文。',
  ];
  const got = nums(parseGuideline(pages.map(p => '\n' + p).join(''), true));
  assert.strictEqual(got.length, 4, '連結後に前方のページが消えています: ' + JSON.stringify(got));
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
