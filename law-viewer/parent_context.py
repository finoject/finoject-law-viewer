"""Enrich coordinates only after applying all reviewed occurrence IDs."""
from bisect import bisect_right
from collections import defaultdict
import json
from pathlib import Path


def table_parents(tables, word, snippet):
    """Resolve the trigger, not the start/end of a cross-table snippet."""
    starts, parts, cursor = [], [], 0
    for table in tables:
        starts.append(cursor)
        text = '\n'.join(c['t'] for r in table['rows'] for c in r['cells'])
        parts.append(text)
        cursor += len(text) + 1
    text = '\n'.join(parts)
    parents = set()
    pos = text.find(snippet)
    while pos >= 0:
        # Each snippet includes up to 16 characters preceding its trigger.
        # Repetitions inside the snippet must not select a neighbouring table.
        offsets = range(17) if pos == 0 else (16,)
        for offset in offsets:
            if snippet.startswith(word, offset):
                index = bisect_right(starts, pos + offset) - 1
                parents.add(tables[index].get('paragraph'))
        pos = text.find(snippet, pos + 1)
    return parents


def attach_parents(meta, rows, headings, extras):
    data = Path(__file__).resolve().parent.parent / 'law-viewer-site/data'
    by_doc = defaultdict(list)
    for row in rows:
        by_doc[row[0]].append(row)
    attached = mixed = 0
    for key, (law, rev, _) in meta.items():
        doc = json.loads((data / ('delegates' if law in extras else '.') / (law+'.json')).read_text())
        if (doc['law_id'], doc['revision_id']) != (law, rev):
            raise ValueError('Unexpected revision for '+law)
        blocks = [b for b in doc['blocks'] if b['t'] == 'a']
        # Heading lookup inherits the nearest preceding entry. Emit changes
        # only, resetting to the empty prefix at each standalone appendix.
        last = ''
        sections = {}
        for i, b in enumerate(blocks):
            section = b['section'] if b.get('scope', '').startswith('supplementary') else ''
            if section != last:
                sections[i] = last = section
        if sections:
            headings[key] = sections
        else:
            headings.pop(key, None)
        for row in by_doc[key]:
            b = blocks[row[1]]
            row[7] = b.get('scope', '').startswith('supplementary')
            if not row[3] or b.get('ap'):
                continue
            parents = table_parents(b.get('tables', []), row[4], row[5])
            if not parents:
                raise ValueError('Reviewed wording missing '+law+' '+b['num'])
            if len(parents) == 1 and None not in parents:
                row[2] = next(iter(parents))
                attached += 1
            else:
                row[2] = 0
                mixed += 1
    print('Table parents', attached, 'ambiguous', mixed)
