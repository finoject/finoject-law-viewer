"""Daily Deck audit. Standard library only. No credentials sent to the MCP."""
import argparse
import concurrent.futures
import datetime as dt
import json
import re
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
SITE = HERE.parents[1] / 'law-viewer-site'
CASES = json.loads((HERE / 'cases.json').read_text())
if len(set(map(tuple, CASES))) != 13:
    raise ValueError('Expected 13 distinct cases')
TODAY = dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).date()
ARTICLE = r'第[0-9]+条(?:の[0-9]+)*'


def parse_response(payload, law, article):
    text = '\n'.join(x['text'] for x in payload['result']['content'])
    if not re.search('（'+law+'） '+article+r'(?!の\d)', text.splitlines()[0]):
        raise ValueError('Unexpected law or article')
    result = {}
    for section in text.split('\n## ')[1:]:
        header = re.match(r'(委任先|委任元)（[^:]+: (\d+)件）', section)
        if header:
            rows = re.findall(r'^\s*→ .+?（([A-Z0-9]+)） ('+ARTICLE+')', section, re.M)
            if len(re.findall(r'^\d+\. \[', section, re.M)) != int(header[2]) or len(rows) != len(re.findall(r'^\s*→ ', section, re.M)):
                raise ValueError((law,article,header[0],len(rows)))
            result[header[1]] = set(rows)
    return result['委任先'], result['委任元']


def lookup(key):
    law, article = key
    data = {'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call', 'params': {
        'name': 'get_delegations', 'arguments': {'law': law, 'article': article, 'limit': 200}}}
    raw = subprocess.check_output(['curl', '-fsS', '--retry', '2', '--max-time', '35',
        '-H', 'Accept: application/json, text/event-stream', '-H', 'Content-Type: application/json',
        '-d', json.dumps(data), 'https://www.finoject.com/mcp/'])
    return parse_response(json.loads(raw), law, article)


def probe(cases, fetch=lookup):
    keys = sorted({tuple(c[i:i+2]) for c in cases for i in (0, 2)})
    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        res = dict(zip(keys, pool.map(fetch, keys)))
    return [{'pair': c, 'forward': (b,y) in res[a,x][0], 'reverse': (a,x) in res[b,y][1]}
            for c in cases for a,x,b,y in [c]]



# Only explicit textual evidence. Never derive the reverse index from DeckMap edges.
CITE = re.compile(r'(?<![一-龥])(?P<tag>法|令)(?P<num>'+ARTICLE+r')'
                  r'(?:第\d+項)?(?:第\d+号(?:の\d+)*)?(?:本文|前段|後段|ただし書)?'
                  r'(?:に規定する|の規定により|の|にいう)(?:[一-龥・]{0,22}(?:府令|省令|政令|規則))で定め')


def reverse_edges(docs, titles):
    names = sorted(titles, key=len, reverse=True)
    for law, articles in docs.items():
        aliases = {}
        for num, body in articles.items():
            for match in re.finditer(r'（[^（）]{0,65}以下「(法|令)」という。', body):
                name = next((n for n in names if body[:match.start()].endswith(n)), None)
                aliases[match[1]] = titles.get(name)
            for m in CITE.finditer(body):
                source = aliases.get(m['tag'])
                if m['num'] in docs.get(source, {}) and not re.search(
                        '準用|読み替', body[max(0,m.start()-28):m.start()]):
                    yield (source,m['num'],law,num)
            if '規定に規定する法務省令で定めるべき事項' in body:
                for art in re.findall(r'\n　\d+ 法('+ARTICLE+')', body):
                    if art in docs.get(aliases.get('法'), {}):
                        yield (aliases['法'],art,law,num)


def snapshot(site=SITE):
    data = (site/'delegation-data.js').read_text().strip()
    meta, rows, notes, _, external, _, _ = json.loads(data.removeprefix('window.DeckMap=').removesuffix(';'))
    docs, titles, revisions, pinned, positions = {}, {}, {}, {}, {}
    for k, (law, revision, title) in meta.items():
        path = site/'data'/('delegates' if law in external else '')/(law+'.json')
        doc = json.loads(path.read_text())
        if doc['law_id'] != law or not doc['revision_id']:
            raise ValueError(str(path))
        revisions[law] = doc['revision_id']
        pinned[law] = revision
        titles[title] = law
        docs[law] = {}
        positions[k] = {}
        index = 0
        for b in doc['blocks']:
            if b['t'] == 'h':
                if re.match(r'附\s*則', b['x']):
                    break
                continue
            positions[k][index] = b['num']
            docs[law][b['num']] = b['body']
            index += 1
    stale = sorted(k for k in revisions if revisions[k] != pinned[k])
    forward, pending = set(), set()
    for n, (k,i,p,table,word,context,targets,sup) in enumerate(rows):
        law = meta[k][0]
        if sup or law in stale or i not in positions[k]:
            continue
        art = positions[k][i]
        if notes.get(str(n), [''])[0] == '未特定':
            pending.add((law, art, p, table, word, context))
        for l,j,_ in targets:
            dest = meta[l][0]
            if dest not in stale and j in positions[l]:
                forward.add((law,art,dest,positions[l][j]))
    reverse = {e for e in reverse_edges(docs,titles) if not set(e[::2]).intersection(stale)}
    return dict(day=str(TODAY), revisions=revisions, stale=stale, forward=sorted(forward),
                reverse=sorted(reverse), pending=sorted(pending), titles={v:k for k,v in titles.items()})


def compare(now, prev):
    def items(obj, key):
        return set(map(tuple, obj[key]))
    f, r = items(now,'forward'), items(now,'reverse')
    out = dict(forward_only=sorted(f-r), reverse_only=sorted(r-f),
               lost_after_revision=None, new_pending=None)
    if prev is not None:
        changes = {k for k,v in now['revisions'].items() if k in prev['revisions']
                   and prev['revisions'][k] != v}
        excluded = set(now['stale'] + prev['stale'])
        if not excluded:
            out['lost_after_revision'] = sorted(e for e in items(prev,'forward')-f
                                                if changes.intersection(e[::2]))
            out['new_pending'] = sorted(items(now,'pending')-items(prev,'pending'))
    return out


def save(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1)+'\n')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--previous', type=Path)
    parser.add_argument('--out', type=Path, default=Path('quality'))
    parser.add_argument('--probe', action='store_true')
    args = parser.parse_args()
    if args.probe:
        print(json.dumps(probe(CASES), ensure_ascii=False))
        return
    args.out.mkdir(exist_ok=True, parents=True)
    now = snapshot()
    save(args.out/'snapshot.json', now)
    prev = json.loads(args.previous.read_text()) if args.previous else None
    if prev and prev['day'] != str(TODAY - dt.timedelta(days=1)):
        prev = None
    diff = compare(now, prev)
    save(args.out/'differences.json',diff)
    lines = [f'## 委任関係の点検　{TODAY} JST', '', '|本則の指標|件数|','|---|---:|']
    for label, values in zip(['委任元のみ（登録あり・明示引用未検出）','受任先のみ（明示引用候補）',
                              '改正を伴う消失候補','前日からの新規未特定'],diff.values()):
        lines.append(f'|{label}|{len(values) if values is not None else "比較不可"}|')
    if now['stale']:
        lines.append('\n版不一致で除外（要再生成） '+', '.join(now['stale']))
    try:
        results = probe(CASES)
    except Exception:
        lines.append('\nMCPの検証不能。通信・応答形式を確認してください。')
        raise
    finally:
        (args.out/'summary.md').write_text('\n'.join(lines)+'\n')
    save(args.out/'regression.json',results)
    passed = sum(x['forward'] and x['reverse'] for x in results)
    lines.extend([f'\n### MCP 双方向合格率　{passed}/13（{passed/13:.1%}）','',
                  '|委任元|受任先|順引き|逆引き|','|---|---|---|'])
    for row in results:
        a,x,b,y = row['pair']
        lines.append(f"|{now['titles'][a]}{x}|{now['titles'][b]}{y}|"
                     f"{'OK' if row['forward'] else 'NG'}|{'OK' if row['reverse'] else 'NG'}|")
    summary = '\n'.join(lines)+'\n'
    (args.out/'summary.md').write_text(summary)
    print(summary)
    if passed != 13 or now['stale'] or diff['new_pending'] or diff['lost_after_revision']:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
