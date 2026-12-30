"""Read-only regression probes against the public Deck endpoint."""
import concurrent.futures
import hashlib
import json
import re
import subprocess
from pathlib import Path

CASES = json.loads(Path(__file__).with_name('cases.json').read_bytes())
# Freeze the 13 PR #2 expectations independently of order and whitespace.
if hashlib.sha256(json.dumps(sorted(CASES), ensure_ascii=False).encode()).hexdigest() != (
        '82f7192bca371b7f438512781871c1787468be621e4e4db9a6be229e0a3269de'):
    raise ValueError('PR #2 regression set changed')
ARTICLE = r'第[0-9]+条(?:の[0-9]+)*'
HEADER = re.compile(r'(委任先|委任元)（[^:]+: (\d+)(?: / (\d+))?件）')
TARGET = re.compile(r'.+?（([A-Z0-9]+)） (' + ARTICLE + r')(?=[（\s]|$)')
LIMIT = 200


def parse_page(payload, law, article, offset):
    result = payload.get('result')
    if 'error' in payload or not result or result.get('isError'):
        raise ValueError('MCP returned an error')
    text = '\n'.join(x['text'] for x in result['content'])
    if not re.match(r'^# 委任関係: .+?（' + re.escape(law) + '） ' + re.escape(article)
                    + r'(?=[（\s]|$)', text):
        raise ValueError('Unexpected law or article')
    groups, totals = {}, {}
    for section in text.split('\n## ')[1:]:
        heading, _, body = section.partition('\n')
        header = HEADER.fullmatch(heading)
        if not header:
            continue
        name, count, total = header.groups()
        count, total = int(count), int(total or count)
        numbers = [int(i) for i in re.findall(r'^(\d+)\. \[', body, re.M)]
        if (name in groups or numbers != list(range(offset + 1, offset + count + 1))
                or count != min(LIMIT, max(0, total - offset))):
            raise ValueError(f'Invalid or truncated section: {heading}')
        rows = set()
        for line in re.findall(r'^[ \t]*→ (.*)$', body, re.M):
            match = TARGET.match(line)
            if match and count:
                rows.add(match.groups())
            elif not count or not re.match(r'^.+?（[A-Z0-9]+）(?:$| (?:附\s*則|別表|本則|改正文))', line):
                raise ValueError('Unrecognized target')
        groups[name], totals[name] = rows, total
    if set(groups) != {'委任先', '委任元'}:
        raise ValueError('Missing delegation section')
    more = re.search(r'^【続きあり】next_offset=(\d+)', text, re.M)
    next_offset = int(more[1]) if more else None
    expected = offset + LIMIT if max(totals.values()) > offset + LIMIT else None
    if next_offset != expected or '【続きあり】' in text and not more:
        raise ValueError('Missing or invalid continuation')
    return (groups['委任先'], groups['委任元']), totals, next_offset


def parse_response(payload, law, article):
    groups, _, more = parse_page(payload, law, article, 0)
    if more is not None:
        raise ValueError('Incomplete response')
    return groups


def request(law, article, offset):
    args = {'law': law, 'article': article, 'limit': LIMIT, 'offset': offset}
    payload = {'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call',
               'params': {'name': 'get_delegations', 'arguments': args}}
    raw = subprocess.check_output([
        'curl', '-q', '-fsS', '--retry', '1', '--max-time', '18', '--connect-timeout', '6',
        '-H', 'Accept: application/json, text/event-stream', '-H', 'Content-Type: application/json',
        '-d', json.dumps(payload), 'https://www.finoject.com/mcp/'], timeout=42)
    data = json.loads(raw)
    if data.get('jsonrpc') != '2.0' or data.get('id') != 1:
        raise ValueError('Invalid JSON-RPC envelope')
    return data


def lookup(key):
    law, article = key
    offset, totals = 0, None
    found = (set(), set())
    for _ in range(10):
        page, counts, offset = parse_page(request(law, article, offset), law, article, offset)
        if totals is not None and counts != totals:
            raise ValueError('Page totals changed')
        totals = counts
        for items, part in zip(found, page):
            items.update(part)
        if offset is None:
            return found
    raise ValueError('Too many pages')


def probe(cases, fetch=lookup):
    keys = sorted({tuple(c[i:i+2]) for c in cases for i in (0, 2)})
    answers, errors = {}, {}
    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        futures = {pool.submit(fetch, key): key for key in keys}
        for future in concurrent.futures.as_completed(futures):
            key = futures[future]
            try:
                answers[key] = future.result()
            except Exception as exc:
                errors[key] = f'{type(exc).__name__}: {exc}'[:300]
    rows = []
    for case in cases:
        source, target = tuple(case[:2]), tuple(case[2:])
        row = {'pair': case}
        for i, (direction, key, wanted) in enumerate([
                ('forward', source, target), ('reverse', target, source)]):
            row[direction] = None if key in errors else wanted in answers[key][i]
            if key in errors:
                row[direction + '_error'] = errors[key]
        rows.append(row)
    return rows
