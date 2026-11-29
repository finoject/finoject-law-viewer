// 金融ポータル用 市況データ取得（為替・株価指数・国債利回り・暗号資産。銘柄はYF配列＋個別取得で定義）。
// サーバ側(GitHub Actions)で取得して law-viewer-site/data/market.json に保存する。
//   理由: 静的サイト(GitHub Pages)からブラウザ直叩きでは、為替・株価指数の無料CORS対応ソースが乏しく、
//         Yahoo Finance等はCORS不可＋UA必須のため、Actions側で取得して同一オリジンのJSONに落とすのが堅実。
//   更新頻度: crawl.yml と同じ 1日3回（07:37/13:37/19:37 JST）。利用者は「巡回時点の値（約15分遅れ）」として参照。
//   出典明示: 為替・株価指数=Yahoo Finance、ビットコイン=CoinGecko。フロントの市況バーにも明記する。
// 取得失敗は致命的でない（市況バーは欠落値を「—」表示）。1項目失敗しても他は出す。
const fs = require('fs');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

// 前日終値＝取得した日足のうち「現在値の日付（取引所の現地日付）より前」の最後の終値。
// ★meta.chartPreviousClose は「取得期間の直前の終値」で前日終値ではない（range=5d なら5営業日前）。
//   これを前日終値として使っていたため、市況バーの前日比が実は5日前比になっていた（2026-11-29 修正）。
//   index.html の yahooPrevClose と同じ処理。
function yahooPrevClose(res){
  const m = res.meta || {};
  const q = (res.indicators && res.indicators.quote && res.indicators.quote[0]) || {};
  const ts = res.timestamp || [], cl = q.close || [];
  if (m.regularMarketTime == null || !isFinite(m.regularMarketTime)) return null;
  let fmt = null;
  try { if (m.exchangeTimezoneName) fmt = new Intl.DateTimeFormat('en-US', { timeZone: m.exchangeTimezoneName, year: 'numeric', month: '2-digit', day: '2-digit' }); } catch (e){ fmt = null; }
  // 年月日を部品で受け取って YYYY-MM-DD に組み立てる（書式の並び順に頼らない）
  const day = t => {
    if (fmt){ const p = {}; for (const x of fmt.formatToParts(new Date(t * 1000))) p[x.type] = x.value; return `${p.year}-${p.month}-${p.day}`; }
    return new Date((t + (m.gmtoffset || 0)) * 1000).toISOString().slice(0, 10);
  };
  const today = day(m.regularMarketTime);
  // 終値が空の足は飛ばす。Yahoo はこれを休場日（為替の 12/25・1/1 など）に置くため、
  // 「空なら前日比を出さない」にすると休み明けの前日比が消える（2026-11-29 実測で確認）
  let prev = null, prevT = -Infinity;
  for (let i = 0; i < ts.length; i++){
    const t = ts[i], c = cl[i];
    if (t == null || !isFinite(t) || c == null || !isFinite(c)) continue;
    if (day(t) < today && t > prevT){ prev = c; prevT = t; }
  }
  return prev;
}

async function yahoo(symbol){
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=5d`;
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'application/json' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  const res = j.chart.result[0];
  const m = res.meta;
  // 現在値が無ければ取得失敗として扱う（前回の値の引き継ぎに任せる。value=null の項目を作らない）
  if (m.regularMarketPrice == null || !isFinite(m.regularMarketPrice)) throw new Error('現在値なし');
  return { value: m.regularMarketPrice, prev: yahooPrevClose(res), time: m.regularMarketTime };
}

(async () => {
  const out = { fetchedAt: new Date().toISOString(), items: {} };

  // 為替・株価指数・米国債利回り（Yahoo Finance）。symbolはURLエンコード済み（^=%5E）。yield=利回り(変化はbp)。
  const YF = [
    ['usdjpy', 'JPY%3DX',  'ドル円'],
    ['n225',   '%5EN225',  '日経平均'],
    ['dji',    '%5EDJI',   'NY DOW'],
    ['sp500',  '%5EGSPC',  'S&P500'],
    ['ndx',    '%5ENDX',   'NASDAQ100'],
    ['us10y',  '%5ETNX',   '米国債10年', true],
  ];
  for (const [key, sym, label, yield_] of YF){
    try {
      const d = await yahoo(sym);
      out.items[key] = {
        label, value: d.value, prev: d.prev,
        change: (d.prev != null && d.value != null) ? (yield_ ? (d.value - d.prev) * 100 : (d.value - d.prev) / d.prev * 100) : null,
        source: 'Yahoo Finance', note: '約15分遅れ・巡回時点', t: (d.time ? d.time * 1000 : null),
      };
    } catch (e){ console.log(key + ' 取得失敗: ' + (e.message || e)); }
  }

  // 日本国債10年（財務省 国債金利情報 CSV・Shift_JIS）。新発10年=データ行の列index10。日次（前営業日基準）。
  try {
    const reiwa = s => { const m=(s||'').match(/^R(\d+)\.(\d+)\.(\d+)/); return m ? ((2018 + +m[1])+'/'+(+m[2])+'/'+(+m[3])) : (s||''); };
    const buf = Buffer.from(await (await fetch('https://www.mof.go.jp/jgbs/reference/interest_rate/data/jgbcm_all.csv')).arrayBuffer());
    const txt = new TextDecoder('shift_jis').decode(buf);
    const rows = txt.split(/\r?\n/).map(l => l.split(',')).filter(c => c.length >= 11 && /^[RSHM]?\d/.test((c[0]||'').trim()) && !isNaN(parseFloat(c[10])));
    if (rows.length){
      const last = rows[rows.length-1], prev = rows[rows.length-2];
      const v = parseFloat(last[10]), pv = prev ? parseFloat(prev[10]) : NaN;
      out.items.jp10y = { label: '日本国債10年', value: v,
        change: isFinite(pv) ? (v - pv) * 100 : null, source: '財務省', note: '日次・新発10年 ' + reiwa(last[0]) };
    }
  } catch (e){ console.log('jp10y 取得失敗: ' + (e.message || e)); }

  // TOPIX（JPX「リアルタイム株価指数値」JSON・約20分遅れ）。Yahoo無料枠に正確な現物TOPIX指数が無いためJPX公式から取得。
  // MainStockIndex.Topix = { currentPrice, previousDayComparison(前日比), previousDayRatio(%) }。フロントは表示中にプロキシ経由で同ソースを15秒ごと最新化。
  try {
    const num = s => { const v = parseFloat(String(s).replace(/,/g, '')); return isFinite(v) ? v : null; };
    const jj = await (await fetch('https://www.jpx.co.jp/market/indices/indices_stock_price3.1.txt')).json();
    const top = jj.MainStockIndex && jj.MainStockIndex.Topix;
    if (top){
      const value = num(top.currentPrice), chg = num(top.previousDayComparison), pct = num(top.previousDayRatio);
      let tm = null;
      try { const m = (await (await fetch('https://www.jpx.co.jp/market/indices/indices_stock_price3.1.time.txt')).text()).trim().match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})/);
            if (m) tm = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+09:00`); } catch (e2){}
      out.items.topix = { label: 'TOPIX', value, prev: (value!=null && chg!=null) ? value - chg : null, change: pct, source: 'JPX', note: '約20分遅れ', t: tm };
    }
  } catch (e){ console.log('topix 取得失敗: ' + (e.message || e)); }

  // ビットコイン: Coinbase Exchange stats（last=現在値, open=24時間前）で価格＋24h変化率。CoinGecko(429)/Binance(ブラウザ不可)は不使用。
  // ※これは初期表示の種。フロントは表示中にクライアント側から同ソースで15秒ごとに最新化する。
  try {
    const j = await (await fetch('https://api.exchange.coinbase.com/products/BTC-USD/stats')).json();
    const last = +j.last, open = +j.open;
    if (isFinite(last)) out.items.btc = { label: 'Bitcoin', value: last,
      change: (isFinite(open) && open) ? ((last - open) / open * 100) : null, source: 'Coinbase', note: 'リアルタイム・USD建', unit: '$' };
  } catch (e){ console.log('btc 取得失敗: ' + (e.message || e)); }

  // 全ソースが失敗した回に空の {items:{}} で上書きしない。
  // DNS障害や外部API側の一時障害は同時に起きるので「全部失敗」は現実に起こる。
  // 上書きすると市況バーが前回値も失って全項目「—」になる（ワークフローは market.js の
  // 失敗を `|| echo` で握り潰すため、公開はそのまま進む）。1件でも取れた回だけ書く。
  const OUTP = '../law-viewer-site/data/market.json';
  if (!Object.keys(out.items).length){
    console.log('market.json: 全ソース取得失敗のため書き出しを見送り、前回値を維持します');
    process.exitCode = 1;
    return;
  }
  // 部分成功の回は、今回取れなかった項目だけ前回値を引き継ぐ（stale フラグを付けて表示側が古さを示せるように）
  // 引き継ぐのは「今回も取りに行ったが取れなかった」キーだけ。前回ファイルにあるものを無条件に
  // 拾うと、取得対象から外した銘柄が stale のまま永久に残る。
  const ATTEMPTED = [...YF.map(x => x[0]), 'jp10y', 'topix', 'btc'];   // 取得対象リストから導く（手書きの一覧だと追加・削除のたびにズレる）
  try {
    const prev = JSON.parse(fs.readFileSync(OUTP, 'utf8'));
    for (const k of ATTEMPTED){
      const v = (prev.items || {})[k];
      if (v && !out.items[k]) out.items[k] = { ...v, stale: true, staleSince: v.staleSince || prev.fetchedAt || null };
    }
  } catch (e){ /* 前回ファイルが無い/壊れている初回は引き継がない */ }
  fs.writeFileSync(OUTP, JSON.stringify(out));
  console.log('market.json 書き出し完了:', JSON.stringify(out.items));
})();
