// proxy/worker.js の回帰テスト。母艦で `node proxy/worker.test.mjs` と打つだけで走る。
//
// 使い方:
//   cd ~/Vault/ClaudeCode/finoject-law-viewer && node proxy/worker.test.mjs
//   最後の行が「失敗 0」なら合格。失敗が出たらデプロイしない。
//
import worker from './worker.js';

let fail = 0, pass = 0;
const ok = (cond, name, extra) => { if (cond) { pass++; console.log('  OK   ' + name); }
  else { fail++; console.log('  NG   ' + name + (extra ? '  → ' + extra : '')); } };

// ---- Cloudflare の caches.default を最小実装で置く ----
const store = new Map();
globalThis.caches = { default: {
  async match(req){ const v = store.get(req.url); return v ? new Response(v.body, { status: 200, headers: v.headers }) : undefined; },
  async put(req, res){ store.set(req.url, { body: await res.text(), headers: { 'content-type': 'application/json; charset=utf-8' } }); },
} };

// ---- 上流fetch（Anthropic / 中継先）を記録つきで差し替え ----
let calls = [];
let emptyReport = false;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const u = typeof url === 'string' ? url : url.url;
  calls.push({ url: u, init });
  if (u.startsWith('https://api.anthropic.com')) {
    const sent = JSON.parse(init.body);
    const out = sent.model.includes('sonnet') ? { report: emptyReport ? '   ' : 'レポート本文' } : { lines: ['a'] };
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(out) }] }),
      { status: 200, headers: { 'content-type': 'application/json' } });
  }
  // 中継先のダミー。adsb.lol はJSON、リダイレクト試験は最終URLを別ドメインにする。
  const res = new Response('{"ac":[]}', { status: 200, headers: { 'content-type': 'application/json' } });
  Object.defineProperty(res, 'url', { value: u.includes('redirect-test') ? 'https://evil.example.com/x' : u });
  return res;
};

const ENV = { ANTHROPIC_API_KEY: 'sk-test', BRIEFING_TOKEN: 'tok123' };
const AI = 'https://w.example.com/ai';
const post = (bodyObj, headers) => new Request(AI, { method: 'POST',
  headers: { 'content-type': 'application/json', ...(headers || {}) }, body: JSON.stringify(bodyObj) });

console.log('【/ai】');
let r = await worker.fetch(new Request(AI), ENV);
let j = await r.json();
ok(j.deployed === '2027-01-01b', 'GET のヘルスチェックが新しい版を返す', j.deployed);

const origin = 'https://deck.finoject.com';
const preflight = await worker.fetch(new Request(AI, { method:'OPTIONS', headers:{ origin, 'access-control-request-method':'POST', 'access-control-request-headers':'content-type' } }), ENV);
ok(preflight.status === 204 && preflight.headers.get('access-control-allow-origin') === origin && preflight.headers.get('access-control-allow-headers').includes('content-type'), 'Deck 本番からの事前確認を許可');
r = await worker.fetch(post({ task: 'zzz' }), ENV);
ok(r.status === 400, '未知の task は400');

// briefing: トークン不一致
calls = [];
r = await worker.fetch(post({ task: 'briefing', payload: { weekLabel: 'W1' } }), ENV);
ok(r.status === 403, 'BRIEFING_TOKEN 不一致は403');
ok(calls.length === 0, '403のとき上流を呼んでいない');

for (const headers of [{}, {'x-briefing-token':'invalid'}]) {
  const noSecret = {ANTHROPIC_API_KEY:'test'};
  r=await worker.fetch(post({task:'briefing',payload:{}},headers),noSecret);
  ok(r.status===403 && !calls.length,'シークレット未設定でも認証必須');
  r=await worker.fetch(new Request('https://w.example.com/briefing/auth',{method:'POST',headers}),noSecret);
  ok(r.status===403 && !calls.length,'検証ルートも同じ認証を要求');
}
// briefing: トークン一致
calls = [];
r = await worker.fetch(post({ task: 'briefing', payload: { weekLabel: 'W1', overseas: [{ t: 1 }] } }, { 'x-briefing-token': 'tok123' }), ENV);
j = await r.json();
const sent = JSON.parse(calls[0].init.body);
ok(r.status === 200 && j.report === 'レポート本文', 'briefing が200でreportを返す');
ok(sent.model === 'claude-sonnet-5', 'briefing は sonnet を使う', sent.model);
ok(sent.max_tokens === 2500, 'briefing の max_tokens は2500', sent.max_tokens);
ok(sent.system.includes('Chaindetective'), 'briefing の system が Chaindetective 向け');

// update は従来どおり haiku
calls = [];
r = await worker.fetch(post({ task: 'update', payload: { title: 'x', body: 'y' } }), ENV);
ok(JSON.parse(calls[0].init.body).model === 'claude-haiku-4-5', 'update は haiku のまま');

// キャッシュ：同じ入力の2回目は上流を呼ばない
calls = [];
await worker.fetch(post({ task: 'update', payload: { title: 'x', body: 'y' } }), ENV);
ok(calls.length === 0, '同じ入力の2回目はキャッシュで上流を呼ばない');

const deckReply = await worker.fetch(post({ task:'update', payload:{ title:'x', body:'y' } }, {origin}), ENV);
ok(deckReply.headers.get('access-control-allow-origin') === origin && calls.length === 0, 'Deck 本番にキャッシュを返す');
await worker.fetch(post({ task:'update', payload:{ title:'x', body:'y' } }), {...ENV, CLAUDE_MODEL:'alternate'});
ok(calls.length === 1 && JSON.parse(calls[0].init.body).model === 'alternate', '同じ本文・同じタスクでもモデル変更後は再取得');

// キャッシュ：モデルが違えば別のキー（briefing と update を取り違えない）
const sameBody = { task: 'briefing', payload: { title: 'x', body: 'y' } };
calls = [];
await worker.fetch(post(sameBody, { 'x-briefing-token': 'tok123' }), ENV);
ok(calls.length === 1 && JSON.parse(calls[0].init.body).model === 'claude-sonnet-5',
   'モデルが違えばキャッシュを取り違えない');

// キャッシュ：トークン無しでは既存のキャッシュも読めない
calls = [];
r = await worker.fetch(post(sameBody), ENV);
ok(r.status === 403, 'トークン無しはキャッシュHITでも403');

console.log('【サイズ上限】');
const big = (n) => ({ task: 'update', payload: { body: 'あ'.repeat(n) } });   // 'あ'=3バイト
r = await worker.fetch(post(big(30000)), ENV);           // 約90KB > 64KB
ok(r.status === 413, 'update は64KB超で413');
r = await worker.fetch(post({ task: 'briefing', payload: { body: 'あ'.repeat(30000) } }, { 'x-briefing-token': 'tok123' }), ENV);
ok(r.status === 200, 'briefing は64KB超でも通る');
r = await worker.fetch(post({ task: 'briefing', payload: { body: 'あ'.repeat(100000) } }, { 'x-briefing-token': 'tok123' }), ENV);
ok(r.status === 413, 'briefing も256KB超なら413');

console.log('【中継プロキシ】');
const prox = (t) => new Request('https://w.example.com/?url=' + encodeURIComponent(t));
r = await worker.fetch(prox('https://api.adsb.lol/v2/lat/35/lon/139/dist/50'), ENV);
ok(r.status === 200, 'adsb.lol は中継できる');
r = await worker.fetch(prox('https://www.fsa.go.jp/news/'), ENV);
ok(r.status === 200, '金融庁はこれまでどおり中継できる');
for (const [path, status] of [
  ['https://www.npa.go.jp/sosikihanzai/jafic/index.htm',200],
  ['https://www.npa.go.jp/bureau/sosikihanzai/hansyu/kumamotojisin.html',200],
  ['https://www.npa.go.jp/sosikihanzai/jafic/redirect-test',403],
  ['https://www.npa.go.jp/other/',403],
  ['https://another.npa.go.jp/sosikihanzai/jafic/',403]
]) {
  const res = await worker.fetch(prox(path), ENV);
  ok(res.status === status, path);
}
const denied=await worker.fetch(new Request(prox('https://example.com/'),{headers:{'sec-fetch-dest':'iframe'}}), ENV);
ok(denied.status===403 && (await denied.text()).includes('「原文」'), '未対応の埋め込みでは原文リンクを案内');
r = await worker.fetch(prox('https://evil.example.com/'), ENV);
ok(r.status === 403, '許可外ドメインは403');
r = await worker.fetch(prox('https://www.fsa.go.jp/redirect-test'), ENV);
ok(r.status === 403, '許可ドメインから外へのリダイレクトは403');

console.log('【レビュー指摘の修正】');
// 未知の task は上流にもキャッシュにも触れずに400
let touched = 0;
const origMatch = globalThis.caches.default.match;
globalThis.caches.default.match = async (k) => { touched++; return origMatch.call(globalThis.caches.default, k); };
calls = [];
r = await worker.fetch(post({ task: 'zzz', payload: {} }), ENV);
ok(r.status === 400 && calls.length === 0 && touched === 0, '未知のtaskはキャッシュも上流も触らずに400', `cache=${touched} upstream=${calls.length}`);
globalThis.caches.default.match = origMatch;

// 中身のある briefing はキャッシュされる＝引き直しで二重課金しない
const sameBrief = { task: 'briefing', payload: { weekLabel: '同じ週' } };
calls = [];
await worker.fetch(post(sameBrief, { 'x-briefing-token': 'tok123' }), ENV);
await worker.fetch(post(sameBrief, { 'x-briefing-token': 'tok123' }), ENV);
ok(calls.length === 1, '中身のある briefing は2回目をキャッシュで返す', calls.length);

// 空レポートはキャッシュに載せない＝流し直せば直る
emptyReport = true;
const badBrief = { task: 'briefing', payload: { weekLabel: '空が返る週' } };
calls = [];
await worker.fetch(post(badBrief, { 'x-briefing-token': 'tok123' }), ENV);
await worker.fetch(post(badBrief, { 'x-briefing-token': 'tok123' }), ENV);
ok(calls.length === 2, '空レポートは載せない（流し直すと引き直す）', calls.length);
emptyReport = false;
r = await worker.fetch(post(badBrief, { 'x-briefing-token': 'tok123' }), ENV);
ok((await r.json()).report === 'レポート本文', '空を引いたあとでも流し直せば中身が返る');

// update は従来どおりキャッシュが効く
calls = [];
await worker.fetch(post({ task: 'update', payload: { title: 'cache-test' } }), ENV);
const first = calls.length;
await worker.fetch(post({ task: 'update', payload: { title: 'cache-test' } }), ENV);
ok(first === 1 && calls.length === 1, 'update はこれまでどおりキャッシュが効く');

// トークンは前後の空白を無視して突き合わせる
r = await worker.fetch(post({ task: 'briefing', payload: {} }, { 'x-briefing-token': ' tok123\n' }), { ...ENV, BRIEFING_TOKEN: 'tok123\n' });
ok(r.status === 200, '秘密値に改行が混ざっても403にならない', r.status);

// briefing は節ごとに収める。全節が残り、JSONも壊れない。
calls = [];
// 'あ' はUTF-8で3バイト。受け口の256KBに収まり、かつ1節の上限を大きく超える量にする。
const huge = Array.from({ length: 3 }, (_, i) => ({ title: 'あ'.repeat(20000), i }));
r = await worker.fetch(post({ task: 'briefing', payload: {
  overseas: huge, domestic: [{ title: '国内の1件' }], unavailable: [{ agency: 'FATF', reason: '403' }] } },
  { 'x-briefing-token': 'tok123' }), ENV);
const prompt = JSON.parse(calls[0].init.body).messages[0].content;
ok(r.status === 200, '長い briefing でも200');
ok(prompt.includes('【海外の公表') && prompt.includes('【国内の公表') && prompt.includes('【自動取得できなかった機関'),
   '長い海外欄があっても国内欄・未取得欄が落ちない');
ok(prompt.includes('FATF'), '未取得の機関名がプロンプトに残る');
for (const sec of ['【海外の公表（自動収集）】', '【国内の公表（自動収集）】', '【自動取得できなかった機関】']) {
  const body = prompt.split(sec + '\n')[1].split('\n')[0];
  try { JSON.parse(body); ok(true, sec + ' のJSONが壊れていない'); }
  catch (e) { ok(false, sec + ' のJSONが壊れていない', body.slice(-60)); }
}
ok(prompt.length < 60000, 'プロンプト全体が節の上限の合計に収まる', prompt.length + '字');

// 上流が200でも本文が壊れていれば502（1101にしない）
const savedFetch = globalThis.fetch;
globalThis.fetch = async () => new Response('これはJSONではない', { status: 200, headers: { 'content-type': 'application/json' } });
r = await worker.fetch(post({ task: 'update', payload: { title: '壊れた応答' } }), ENV);
ok(r.status === 502, '上流の本文が壊れていても502で返す（未捕捉例外にしない）', r.status);
globalThis.fetch = savedFetch;

// 上流の利用上限は時刻だけを追加して通知。本文・組織情報・例外の詳細はログにも流さない。
{
  const limit = 'You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.';
  const secret = 'private-response-marker';
  const errorBody = (message, type = 'invalid_request_error') => JSON.stringify({
    type: 'error', error: { type, message }, request_id: secret,
  });
  const probe = async (upstream) => {
    const logged = [];
    const log = console.log;
    globalThis.fetch = upstream;
    console.log = (...args) => logged.push(args.join(' '));
    try {
      const response = await worker.fetch(post({ task: 'update', payload: { title: '上限テスト' } }, { origin }), ENV);
      return { status: response.status, data: await response.json(), logs: logged.join('\n'),
        cors: response.headers.get('access-control-allow-origin') };
    } finally { globalThis.fetch = savedFetch; console.log = log; }
  };
  const cached = store.size;
  for (const [name, status, body, retry] of [
    ['利用上限の再開時刻はUTC', 400, errorBody(limit), '2027-01-01T00:00:00.000Z'],
    ['年月日と時分は通知から取得', 400, errorBody(limit.replace('2027-01-01 at 00:00', '2028-02-29 at 15:38')), '2028-02-29T15:38:00.000Z'],
    ['通常の400', 400, errorBody(secret)],
    ['別のエラー種別', 400, errorBody(limit, 'rate_limit_error')],
    ['HTTP 429', 429, errorBody(limit)],
    ['不正な暦日', 400, errorBody(limit.replace('01-01', '02-29'))],
    ['不正な時刻', 400, errorBody(limit.replace('00:00', '24:00'))],
    ['タイムゾーン違い', 400, errorBody(limit.replace('UTC', 'JST'))],
    ['部分一致だけの本文', 400, errorBody(secret + limit)],
    ['壊れた400本文', 400, secret],
  ]) {
    const p = await probe(async () => new Response(body, { status }));
    const expected = { error: 'claude ' + status };
    if (retry) Object.assign(expected, { code: 'usage_limit', retry_at: retry });
    ok(p.status === 502 && p.cors === origin && JSON.stringify(p.data) === JSON.stringify(expected) &&
      !p.logs.includes(secret) && !p.logs.includes('You have reached'), name + '（502互換、本文非開示）');
  }
  for (const [name, upstream, error] of [
    ['通信例外', async () => { throw Error(secret); }, 'upstream unavailable'],
    ['400の転送中断', async () => ({ ok: false, status: 400, json: async () => { throw Error(secret); } }), 'claude 400'],
    ['不正なJSON', async () => new Response(secret), 'parse'],
    ['不正な生成内容', async () => new Response(JSON.stringify({ content: [{ type: 'text', text: secret }] })), 'parse'],
  ]) {
    const p = await probe(upstream);
    ok(p.status === 502 && JSON.stringify(p.data) === JSON.stringify({ error }) &&
      !p.logs.includes(secret), name + 'でも例外詳細や本文は非開示');
  }
  ok(cached === store.size, '上流の失敗をキャッシュしない');
}

// <base> はリダイレクト後のURLを指す
globalThis.fetch = async (url) => {
  const res = new Response('<html><head></head><body>x</body></html>', { status: 200, headers: { 'content-type': 'text/html' } });
  Object.defineProperty(res, 'url', { value: 'https://www.fsa.go.jp/after/redirect/page.html' });
  return res;
};
r = await worker.fetch(prox('https://www.fsa.go.jp/before'), ENV);
const html = await r.text();
ok(html.includes('<base href="https://www.fsa.go.jp/after/redirect/page.html"'),
   '<base> はリダイレクト後の最終URLを指す', html.slice(html.indexOf('<base'), html.indexOf('<base') + 70));
globalThis.fetch = savedFetch;

// 入れ子の中の長い文字列も切る／1件で枠を超えたらその1件ごと落とす
calls = [];
r = await worker.fetch(post({ task: 'briefing', payload: {
  overseas: [{ title: '短い', detail: { body: { text: 'い'.repeat(50000) } } }],
  domestic: [{ title: '国内' }] } }, { 'x-briefing-token': 'tok123' }), ENV);
const pr = JSON.parse(calls[0].init.body).messages[0].content;
const sec = pr.split('【海外の公表（自動収集）】\n')[1].split('\n')[0];
ok(!pr.includes('い'.repeat(500)), '入れ子の中の長い文字列も400字で切られる');
try { JSON.parse(sec); ok(true, '入れ子を切ってもJSONは壊れない'); } catch (e) { ok(false, '入れ子を切ってもJSONは壊れない', sec.slice(-60)); }
ok(pr.includes('【国内の公表'), '入れ子が大きくても国内欄は残る');

calls = [];
// 1件だけで節の上限を超える形。トリム後でも1件で16000字を超えるように入れ子で積む
// （1階層あたり30キーまでしか残さないので、平らに並べても上限には届かない）。
const fat = {};
for (let i = 0; i < 30; i++) { const o = {}; for (let j = 0; j < 5; j++) o['m' + j] = 'x'.repeat(400); fat['k' + i] = o; }
r = await worker.fetch(post({ task: 'briefing', payload: { overseas: [fat] } }, { 'x-briefing-token': 'tok123' }), ENV);
const pr2 = JSON.parse(calls[0].init.body).messages[0].content;
const sec2 = pr2.split('【海外の公表（自動収集）】\n')[1];
ok(sec2.startsWith('[]'), '1件で枠を超えたらその1件ごと落とす', sec2.slice(0, 40));
ok(sec2.includes('他 1 件'), '落とした件数は明示される');

// <header> を <head> と取り違えない／URLの $ で壊れない／TEXT/HTML でも処理する
globalThis.fetch = async (url) => {
  const res = new Response('<html><body><header class="x">見出し</header><p>本文</p></body></html>',
    { status: 200, headers: { 'content-type': 'TEXT/HTML; charset=utf-8' } });
  Object.defineProperty(res, 'url', { value: "https://www.fsa.go.jp/p?q=$&'x" });
  return res;
};
r = await worker.fetch(prox("https://www.fsa.go.jp/p?q=$&'x"), ENV);
const h2 = await r.text();
ok(h2.startsWith('<base href='), '<head>の無いHTMLでは先頭に入れる（<header>に入れない）', h2.slice(0, 40));
ok(h2.includes("q=$&'x") || h2.includes('q=$&%27x'), 'URLに $& が入っても展開されずそのまま入る',
   h2.slice(h2.indexOf('href='), h2.indexOf('href=') + 50));
ok(h2.includes('<header class="x">'), '<header> は壊さずそのまま残る');
globalThis.fetch = savedFetch;

globalThis.fetch = realFetch;
console.log(`\n合計 ${pass + fail} 件  成功 ${pass}  失敗 ${fail}`);
process.exit(fail ? 1 : 0);
