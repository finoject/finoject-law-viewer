"""Append reviewed occurrences with stable IDs. Fail closed on revised sources."""
import json
from pathlib import Path

def append_review(meta, out, notes, headings, extras, pattern):
    import re
    from crosslinks import data, cells
    review = json.loads(Path(__file__).with_name('second-level.json').read_text())
    keys = {info[0]: k for k, info in meta.items()}
    pattern = '(大蔵省令|総務省令|厚生労働省令|国土交通省令|' + pattern[1:]
    pattern = pattern.replace('(?:で定め|', '(?:で別段の定め|で定め|')
    blocks = {}
    for law, revision in review['revisions'].items():
        folder = data if law in keys and law not in extras else data/'delegates'
        doc = json.loads((folder/(law+'.json')).read_text())
        assert doc['revision_id'] == revision and law == doc['law_id'], law
        if law not in keys:
            keys[law] = law
            meta[law] = [law, revision, doc['title']]
            extras.append(law)
        k = keys[law]
        blocks[law] = []
        for b in doc['blocks']:
            if b['t'] != 'h':
                blocks[law].append(b)
            elif re.match(r'附\s*則', b['x']):
                headings.setdefault(k, {})[len(blocks[law])] = b['x']
    for law, i, q, table, word, context, targets, sup, kind, why in review['links']:
        b = blocks[law][i]
        assert context in (cells(b) if table else b['body']) and word in context
        dest = [[keys[a], j, p] for a, j, p in targets]
        notes[len(out)] = [kind, why]
        out.append([keys[law], i, q, table, word, context, dest, sup])
    for j, (a, i, q, reason) in enumerate(review['initial']):
        assert out[j][6] == [[a, i, q]] and j not in notes
        notes[j] = ['対応条文', reason]
    return pattern
