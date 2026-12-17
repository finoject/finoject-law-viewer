// sitemap.xml を data/index.json から作る（crawl.yml で fetcher・検証のあとに実行）。
// 出すのはトップと、各法令を開く ?law=<law_id> の URL。lastmod は各法令の e-Gov 反映日（updated）。
// 同じデータからは常に同じ中身になる（実行時刻を入れない）＝法令が動かない回はコミットに差分が出ない。
const fs = require('fs');
const path = require('path');

const SITE = 'https://deck.finoject.com/';
const ROOT = path.join(__dirname, '..', 'law-viewer-site');
const idx = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'index.json'), 'utf8'));
const laws = Array.isArray(idx.laws) ? idx.laws : [];
if (!laws.length) { console.error('✗ index.json に法令が無いので sitemap.xml を更新しない'); process.exit(1); }

const xmlEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const day = v => { const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v || '')); return m ? m[1] : null; };

const days = laws.map(l => day(l && l.updated)).filter(Boolean).sort();
const rows = [{ loc: SITE, lastmod: days[days.length - 1] || null }];
const seen = new Set();
for (const l of laws) {
  if (!l || !l.law_id || seen.has(l.law_id)) continue;   // 欠けた行・同じ法令の重複は出さない
  seen.add(l.law_id);
  rows.push({ loc: SITE + '?law=' + encodeURIComponent(l.law_id), lastmod: day(l.updated) });
}

if (rows.length < 2) { console.error('✗ law_id のある法令が無いので sitemap.xml を更新しない'); process.exit(1); }

const body = rows.map(r => '  <url>\n    <loc>' + xmlEsc(r.loc) + '</loc>\n'
  + (r.lastmod ? '    <lastmod>' + r.lastmod + '</lastmod>\n' : '') + '  </url>').join('\n');
const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + body + '\n</urlset>\n';
fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), xml);
console.log('✓ sitemap.xml: ' + rows.length + ' URL');
