// データそのものの説明（data/dataset.json）の中身を作る。fetcher.js が毎回呼ぶ。
// ここが deck の事実（件数・種別・出どころ・更新頻度・配布先・利用条件）の原本。
// index.html の説明文・JSON-LD・llms.txt・www の /data/ はこのファイルから生成する（build-static.js・finoject-weekly/sync.py）。
// 数字と種別は laws から数える。手で直さない（2026-12-18 三根さん「いつもそうしろ」）。
const GUIDE_TYPES = ['監督指針', '事務ガイドライン','ガイドライン','FAQ'];
const UPDATE_FREQUENCY = '1日3回';   // crawl.yml の cron と合わせる
const SOURCES = [
  { name: 'e-Gov法令API（デジタル庁）', url: 'https://laws.e-gov.go.jp/' },
  { name: '個人情報保護委員会の公表ページ', url: 'https://www.ppc.go.jp/' },
  { name: '金融庁の公表ページ', url: 'https://www.fsa.go.jp/' }
];

function buildDataset(nowIso, laws) {
  const byType = {};
  for (const l of laws) byType[l.type] = (byType[l.type] || 0) + 1;
  const lawTypes = Object.keys(byType).filter(t => !GUIDE_TYPES.includes(t) && byType[t] > 0);
  const guideTypes = GUIDE_TYPES.filter(t => byType[t] > 0);
  const parts = [lawTypes.join('・'), guideTypes.length ? '金融庁等の' + guideTypes.join('・') : ''].filter(Boolean);
  return {
    name: 'finoject Financial Regulation Deck データセット',
    description: `日本の金融規制の条文データ。${parts.join('と、')}を、`
      + `条項単位で機械可読にしたもの。出どころは${SOURCES.map(s => s.name).join('と')}。${UPDATE_FREQUENCY}更新している。`,
    publisher: '株式会社finoject',
    homepage: 'https://www.finoject.com/deck/',
    application: 'https://deck.finoject.com/',
    updated: nowIso,
    update_frequency: UPDATE_FREQUENCY,
    law_count: laws.length,
    article_count: laws.reduce((n, l) => n + (l.article_count || 0), 0),
    by_type: byType,
    files: {
      index: 'https://deck.finoject.com/data/index.json',
      law: 'https://deck.finoject.com/data/{law_id}.json',
      diff_index: 'https://deck.finoject.com/data/diff/index.json',
      diff: 'https://deck.finoject.com/data/diff/{law_id}.json'
    },
    fields: {
      law_id: 'e-Gov の法令ID。監督指針・事務ガイドラインは finoject が付けた識別子',
      title: '法令名', group: '分類', type: '法律・政令・内閣府令・省令・監督指針・事務ガイドライン等',
      law_num: '法令番号', revision_id: 'e-Gov の版ID', updated: 'この版を取得した日時',
      article_count: '条の数', egov_url: 'e-Gov の該当ページ'
    },
    related: {
      // 週次データの原本は finoject-weekly/master/dataset.toml の json（/data/ は 301 でここへ転送されていた）
      weekly_report: 'https://www.finoject.com/datasets/regulations.json',
      weekly_report_page: 'https://www.finoject.com/insights/',
      reg_monitor: 'https://finoject.github.io/finoject-reg-monitor/data.json',
      data_catalog: 'https://www.finoject.com/data/'
    },
    source: SOURCES.map(s => s.url),
    sources: SOURCES,
    // 利用条件の正本は www.finoject.com/data/ のページ（このデータは出典の表示をお願いしている）
    license: 'https://www.finoject.com/data/',
    usage: {
      price: '無料',
      terms: '自由に利用できる。出典として「finoject Financial Regulation Deck（https://deck.finoject.com/）」と書き添えること。',
      note: '条文の本文は法令および行政機関の公表物。原文の正確性は e-Gov および金融庁の公表ページで確かめること。',
      contact: 'https://www.finoject.com/contact/'
    }
  };
}

module.exports = { buildDataset, GUIDE_TYPES };
