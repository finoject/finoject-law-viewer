// tests/ と proxy/ の試験を全部走らせる（通信なし）。1つでも落ちたら終了コード1。
// 新しい試験は test-*.js か *.test.mjs の名前で置けば、ここに書き足さなくても対象になる。
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const root = path.join(__dirname, '..');
const files = [
  ...fs.readdirSync(__dirname).filter(f => /^test-.*\.js$/.test(f)).map(f => 'tests/' + f),
  ...fs.readdirSync(path.join(root, 'proxy')).filter(f => /\.test\.mjs$/.test(f)).map(f => 'proxy/' + f),
].sort();
if (files.length < 9) { console.error('試験のファイルが足りません: ' + files.join(', ')); process.exit(1); }
const ng = [];
// GitHub上の本物の認証に進まないよう、試験には渡さない
const env = { ...process.env };
for (const k of Object.keys(env)) if (/^(GITHUB_ACTIONS|ACTIONS_ID_TOKEN_REQUEST_.*)$/.test(k)) delete env[k];
for (const f of files) {
  const r = spawnSync(process.execPath, [f], { cwd: root, env, encoding: 'utf8', timeout: 180000 });
  const ok = !r.error && r.signal === null && r.status === 0;   // 時間切れは終了コード0でも失敗
  console.log((ok ? 'ok   ' : 'FAIL ') + f);
  if (!ok) { ng.push(f); console.log(`${r.stdout || ''}${r.stderr || ''}${r.error || ''}`.slice(-4000)); }
}
console.log(`${files.length - ng.length} / ${files.length} files passed`);
process.exit(ng.length ? 1 : 0);
