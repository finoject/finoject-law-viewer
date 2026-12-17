// 公開物のうち「事実」を含むものを、原本から作り直す（crawl.yml で fetcher・検証のあとに実行）。
//   原本 = data/dataset.json（fetcher.js が毎回書く。件数・説明・更新頻度・配布先・利用条件）
//          data/index.json（法令の一覧）
//          www.finoject.com の支援領域の構造化データ（OfferCatalog #services）
//   生成 = sitemap.xml / index.html の説明文・OGP・JSON-LD（build:meta の目印の間）/ llms.txt / data/services.json
// 件数・名称・説明を手で書かない（2026-12-18 三根さん「いつもそうしろ」）。
// 同じ原本からは常に同じ中身になる（実行時刻を入れない）＝原本が動かない回はコミットに差分が出ない。
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', 'law-viewer-site');
const DATA = path.join(ROOT, 'data');
const APP_NAME = 'finoject Financial Regulation Deck';
const { GUIDE_TYPES } = require('./dataset-meta');
const WWW = 'https://www.finoject.com/';
const MARK_A = '<!-- build:meta:start（build-static.js が data/dataset.json から生成。手で直さない） -->';
const MARK_B = '<!-- build:meta:end -->';

const readJson = f => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
const htmlAttr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const xmlEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const day = v => { const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v || '')); return m ? m[1] : null; };
// 書き込みは中身が変わったときだけ（更新時刻を動かさない）
const writeIfChanged = (file, text) => {
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (old === text) return false;
  fs.writeFileSync(file, text); return true;
};

// ---------- 原本の読み込みと最低限の検査 ----------
function loadMasters() {
  const ds = readJson('dataset.json');
  const idx = readJson('index.json');
  const laws = Array.isArray(idx.laws) ? idx.laws : [];
  const need = ['name', 'description', 'application', 'update_frequency', 'law_count', 'by_type', 'files', 'source', 'usage'];
  const miss = need.filter(k => ds[k] == null || ds[k] === '');
  if (miss.length) throw new Error('dataset.json に無い項目: ' + miss.join(', '));
  const isStr = v => typeof v === 'string' && v !== '';
  const bad = [];
  for (const k of ['name', 'description', 'application', 'update_frequency']) if (!isStr(ds[k])) bad.push(k);
  if (!isStr(ds.files.index) || !isStr(ds.files.law)) bad.push('files.index/law');
  if (!isStr(ds.usage.price)) bad.push('usage.price');
  if (!Array.isArray(ds.sources) || !ds.sources.length || !ds.sources.every(x => x && isStr(x.name))) bad.push('sources');
  if (!ds.by_type || typeof ds.by_type !== 'object' || Array.isArray(ds.by_type) || Object.values(ds.by_type).some(v => !Number.isInteger(v) || v < 0)) bad.push('by_type');
  if (bad.length) throw new Error('dataset.json の型が違う: ' + bad.join(', '));
  if (!laws.length) throw new Error('index.json に法令が無い');
  const total = Object.values(ds.by_type).reduce((a, b) => a + b, 0);
  if (total !== ds.law_count || ds.law_count !== laws.length)
    throw new Error(`件数が合わない（by_type合計 ${total} / law_count ${ds.law_count} / index.json ${laws.length}）`);
  return { ds, laws };
}

function facts(ds) {
  const guides = GUIDE_TYPES.reduce((n, t) => n + (ds.by_type[t] || 0), 0);
  const lawTypes = Object.keys(ds.by_type).filter(t => !GUIDE_TYPES.includes(t) && ds.by_type[t] > 0);
  const srcNames = ds.sources.map(x => x.name);
  const app = ds.application.endsWith('/') ? ds.application : ds.application + '/';
  const guideTypes = GUIDE_TYPES.filter(t => ds.by_type[t] > 0);
  const guideLabel = guideTypes.length ? '金融庁の' + guideTypes.join('・') : '';
  return { total: ds.law_count, laws: ds.law_count - guides, guides, guideTypes, guideLabel, lawTypes, srcNames, app,
    free: ds.usage.price === '無料', price: ds.usage.price, freq: ds.update_frequency };
}

// ---------- sitemap.xml ----------
function buildSitemap(f, laws) {
  const days = laws.map(l => day(l && l.updated)).filter(Boolean).sort();
  const rows = [{ loc: f.app, lastmod: days[days.length - 1] || null }];
  const seen = new Set();
  for (const l of laws) {
    if (!l || !l.law_id || seen.has(l.law_id)) continue;   // 欠けた行・同じ法令の重複は出さない
    seen.add(l.law_id);
    rows.push({ loc: f.app + '?law=' + encodeURIComponent(l.law_id), lastmod: day(l.updated) });
  }
  if (rows.length < 2) throw new Error('law_id のある法令が無い');
  const body = rows.map(r => '  <url>\n    <loc>' + xmlEsc(r.loc) + '</loc>\n'
    + (r.lastmod ? '    <lastmod>' + r.lastmod + '</lastmod>\n' : '') + '  </url>').join('\n');
  return { xml: '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + body + '\n</urlset>\n', n: rows.length };
}

// ---------- index.html の説明文・OGP・JSON-LD ----------
function buildMeta(ds, f) {
  const src = f.srcNames.join('と');
  const both = f.guides ? `法令${f.laws}本と、${f.guideLabel}${f.guides}本` : `法令${f.laws}本`;
  const desc = `金融関係の${both}（計${f.total}本）を条項単位で横断検索できる${f.price}のデータベース。`
    + `${src}から${f.freq}更新。カッコの段階的な折り畳み、改正差分、Markdown・JSON出力に対応。`;
  const share = `${both}を1画面で横断検索し、改正差分を確かめられます。`
    + `カッコの折り畳み、Markdown・JSON出力に対応（${f.price}・${f.freq}更新）。`;
  const shareTitle = `${APP_NAME}｜金融法令・金融庁監督指針データベース`;
  const ogImage = f.app + 'ogp.png';
  const org = { '@id': WWW + '#organization' };
  const dataset = {
    '@type': 'Dataset', '@id': f.app + '#dataset',
    name: ds.name, description: ds.description, url: f.app, inLanguage: 'ja',
    isAccessibleForFree: f.free,
    ...(ds.license ? { license: ds.license } : {}),
    creator: org, publisher: org,
    includedInDataCatalog: { '@type': 'DataCatalog', '@id': WWW + 'data/#datacatalog', url: WWW + 'data/' },
    distribution: [
      { '@type': 'DataDownload', name: '法令の一覧（JSON）', encodingFormat: 'application/json', contentUrl: ds.files.index },
      { '@type': 'DataDownload', name: 'データの説明（JSON）', encodingFormat: 'application/json', contentUrl: f.app + 'data/dataset.json' }
    ]
  };
  const appNode = {
    '@type': 'WebApplication', '@id': f.app + '#app', name: APP_NAME, url: f.app,
    applicationCategory: 'BusinessApplication', operatingSystem: 'All', browserRequirements: 'Requires JavaScript',
    inLanguage: 'ja', isAccessibleForFree: f.free,
    description: `日本の金融関係の法令${f.laws}本（${f.lawTypes.join('・')}）${f.guides ? `と、${f.guideLabel}${f.guides}本` : ''}を、`
      + `条項単位で横断検索できる${f.price}のデータベース。改正差分の確認、カッコの段階的な折り畳み、Markdown・JSON出力に対応する。${f.freq}自動更新。`,
    featureList: [
      `${['法令', ...f.guideTypes].join('・')}${f.total}本の横断全文検索`,
      '条文の入れ子のカッコを段階的に折り畳む表示',
      `${f.freq}の自動巡回による改正差分の検出と新旧対照`,
      '日本の当局・自主規制機関の新着公表の一覧',
      '表示中の法令のMarkdown・JSON出力'
    ],
    ...(f.free ? { offers: { '@type': 'Offer', price: '0', priceCurrency: 'JPY' } } : {}),
    publisher: { '@type': 'Organization', '@id': WWW + '#organization', name: ds.publisher || '株式会社finoject', url: WWW },
    creator: org,
    isBasedOn: { '@id': dataset['@id'] }
  };
  const ld = JSON.stringify({ '@context': 'https://schema.org', '@graph': [appNode, dataset] }, null, 2).replace(/</g, '\\u003c');
  return [
    MARK_A,
    `<meta name="description" content="${htmlAttr(desc)}">`,
    '<meta property="og:locale" content="ja_JP">',
    '<meta property="og:type" content="website">',
    `<meta property="og:site_name" content="${htmlAttr(APP_NAME)}">`,
    `<meta property="og:title" content="${htmlAttr(shareTitle)}">`,
    `<meta property="og:description" content="${htmlAttr(share)}">`,
    `<meta property="og:url" content="${htmlAttr(f.app)}">`,
    `<meta property="og:image" content="${htmlAttr(ogImage)}">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    `<meta property="og:image:alt" content="${htmlAttr(APP_NAME)}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta name="twitter:site" content="@finoject">',
    `<meta name="twitter:title" content="${htmlAttr(shareTitle)}">`,
    `<meta name="twitter:description" content="${htmlAttr(share)}">`,
    `<meta name="twitter:image" content="${htmlAttr(ogImage)}">`,
    '<script type="application/ld+json">',
    ld,
    '</script>',
    MARK_B
  ].join('\n');
}

function replaceMeta(html, block) {
  const a = html.indexOf(MARK_A), b = html.indexOf(MARK_B);
  if (a < 0 || b < 0 || b < a || html.indexOf(MARK_A, a + 1) >= 0 || html.indexOf(MARK_B, b + 1) >= 0)
    throw new Error('index.html の build:meta の目印が1組でない');
  return html.slice(0, a) + block + html.slice(b + MARK_B.length);
}

// ---------- llms.txt ----------
function buildLlms(ds, f) {
  const rel = (ds.related && typeof ds.related === 'object') ? ds.related : {};
  const lines = [
    `# ${APP_NAME}`, '',
    ds.description,
    `運営は${ds.publisher || '株式会社finoject'}（${WWW}）。`, '',
    '## データ', '',
    `- [データの説明](${f.app}data/dataset.json) — 法令数、条文数、種別の内訳、各項目の意味、利用条件`,
    `- [法令の一覧](${ds.files.index}) — 法令ID・法令名・法令番号・条の数・e-Govのページ`,
    `- 法令ごとの条文 — \`${ds.files.law}\`（law_id は一覧にある）`,
    ...(ds.files.diff_index ? [`- [改正差分の一覧](${ds.files.diff_index})`] : []),
    ...(ds.files.diff ? [`- 法令ごとの改正差分 — \`${ds.files.diff}\``] : []),
    '', '## 画面とデータの関係', '',
    'ツール本体はブラウザ上の JavaScript で条文を描画する。条文や法令の一覧をプログラムや生成AIで読むときは、画面の HTML ではなく上の JSON を取得してほしい。',
    `法令ごとの画面は \`${f.app}?law={law_id}\` で開ける（一覧は ${f.app}sitemap.xml）。`,
    '', '## 利用条件', '',
    ...(ds.usage.terms ? [ds.usage.terms] : []),
    ...(ds.usage.note ? [ds.usage.note] : []),
    `詳しくは ${ds.license || WWW + 'data/'} に書いてある。`,
    '', '## 関連', '',
    ...(rel.weekly_report ? [`- [週次の規制動向のデータ](${rel.weekly_report}) — 金融規制の動きを1件1レコードで記録したもの`] : []),
    ...(rel.weekly_report_page ? [`- [finoject Financial Regulatory Report](${rel.weekly_report_page}) — 上のデータのもとになっている週次レポート`] : []),
    ...(rel.reg_monitor ? [`- [日本の当局・自主規制機関の新着](${rel.reg_monitor}) — 集めている機関と更新頻度は同じファイルの sources にある`] : []),
    ...(rel.data_catalog ? [`- [公開データの案内](${rel.data_catalog}) — finoject が公開しているデータの一覧`] : []),
    `- [ツール本体](${f.app}) — 人が条文を引くための画面`,
    '', '## 運営', '',
    `- [${ds.publisher || '株式会社finoject'}](${WWW}) — 運営会社（説明は ${WWW}llms.txt）`,
    `- [ご支援領域](${WWW}services/)`,
    `- [お問い合わせ](${(ds.usage && ds.usage.contact) || WWW + 'contact/'})`,
    ''
  ];
  return lines.join('\n');
}

// ---------- data/services.json（www の支援領域から） ----------
async function buildServices() {
  const r = await fetch(WWW, { headers: { 'User-Agent': 'finoject-deck-build/1.0' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('www の取得に失敗 HTTP ' + r.status);
  const html = await r.text();
  const out = [];
  for (const m of html.matchAll(/<script\b[^>]*\btype=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    let j; try { j = JSON.parse(m[1]); } catch (e) { continue; }
    const walk = o => {
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o)) { o.forEach(walk); return; }
      if (o['@id'] === WWW + '#services' && Array.isArray(o.itemListElement)) {
        for (const it of o.itemListElement) {
          const s = it && (it.itemOffered || it);
          if (s && typeof s.name === 'string' && s.name.trim() && typeof s.url === 'string' && /^https:\/\/www\.finoject\.com\/services\/[a-z0-9-]+\/$/.test(s.url)) out.push({ name: s.name, url: s.url });
        }
      }
      Object.values(o).forEach(walk);
    };
    walk(j);
  }
  const uniq = [...new Map(out.map(s => [s.url, { name: s.name.trim(), url: s.url }])).values()];
  if (uniq.length < 3) throw new Error('www の支援領域（#services）が読めない（' + uniq.length + '件）');
  // index.html の relSvcKeys() が使う slug が www に全部あるか（改名・削除で黙ってリンクが消えないように）
  const have = new Set(uniq.map(s => s.url.split('/').slice(-2, -1)[0]));
  const missing = usedSlugs().filter(k => !have.has(k));
  if (missing.length) console.log('::warning::www の支援領域に無い slug を index.html が使っている: ' + missing.join(', '));
  return JSON.stringify({ source: WWW + '#services', services: uniq }, null, 2) + '\n';
}

function usedSlugs() {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const a = html.indexOf('function relSvcKeys(');
  const b = a < 0 ? -1 : html.indexOf('\n}', a);
  if (a < 0 || b < 0) { console.log('::warning::index.html に relSvcKeys が見つからない'); return []; }
  const body = html.slice(a, b);
  const lists = [...body.matchAll(/return\s*\[([^\]]*)\]/g)].map(m => m[1]).join(',');
  return [...new Set([...lists.matchAll(/'([a-z0-9-]+)'/g)].map(m => m[1]))];
}

(async () => {
  const { ds, laws } = loadMasters();
  const f = facts(ds);
  // 全部を先にメモリ上で作り、1つでも失敗したら何も書かない（新旧が混ざった公開物を出さない）
  const sm = buildSitemap(f, laws);
  const ip = path.join(ROOT, 'index.html');
  const outs = [
    ['sitemap.xml', path.join(ROOT, 'sitemap.xml'), sm.xml],
    ['index.html', ip, replaceMeta(fs.readFileSync(ip, 'utf8'), buildMeta(ds, f))],
    ['llms.txt', path.join(ROOT, 'llms.txt'), buildLlms(ds, f)]
  ];
  // 支援領域は www が落ちていても本体の生成は止めない（前回の data/services.json を使い続ける）
  try {
    outs.push(['data/services.json', path.join(DATA, 'services.json'), await buildServices()]);
  } catch (e) {
    console.log('::warning::支援領域の取得に失敗（前回の data/services.json のまま）: ' + e.message);
  }
  const changed = outs.filter(([, file, text]) => writeIfChanged(file, text)).map(([name]) => name);
  console.log(`✓ 原本から生成（法令${f.laws}本＋監督指針・事務ガイドライン${f.guides}本、sitemap ${sm.n}URL）。変更: ${changed.join(', ') || 'なし'}`);
})().catch(e => { console.error('✗ ' + e.message); process.exit(1); });
