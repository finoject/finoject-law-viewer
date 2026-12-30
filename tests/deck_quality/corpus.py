"""Compare DeckMap with independent, explicit delegation language in the laws."""
from collections import Counter
import datetime as dt
import json
import re
from pathlib import Path

from mcp_probe import ARTICLE

SITE = Path(__file__).resolve().parents[2] / 'law-viewer-site'
JST = dt.timezone(dt.timedelta(hours=9))
SCHEMA = 2

# Do not invert the registered edges. A general citation is not a delegation.
ALIAS = re.compile(r'（[^（）]{0,65}以下「(法|令)」という。')
CITE = re.compile(r'(?<![一-龥々])(?P<tag>法|令)(?P<num>' + ARTICLE + r')'
                  r'(?:第\d+項)?(?:第\d+号(?:の\d+)*)?(?:本文|前段|後段|ただし書)?'
                  r'(?:に規定する|の規定により|の規定による|の|にいう)'
                  r'[一-龥・]{0,22}(?:府令|省令|政令|規則)で定め')


def reverse_edges(docs, titles):
    names = sorted(titles, key=len, reverse=True)
    for law, articles in docs.items():
        aliases = {}
        local = {}
        for num, body in articles.items():
            # A definition in one amending act must not leak into the next.
            scope = num.rpartition('/')[0]
            tags = local.setdefault(scope, aliases.copy()) if scope else aliases
            for match in ALIAS.finditer(body):
                prefix = body[:match.start()]
                name = next((n for n in names if prefix.endswith(n)), None)
                tags[match[1]] = titles.get(name)
            for match in CITE.finditer(body):
                source = tags.get(match['tag'])
                if (source != law and match['num'] in docs.get(source, {})
                        and not re.search('準用|読み替', body[max(0, match.start()-28):match.start()])):
                    yield source, match['num'], law, num
            if '規定に規定する法務省令で定めるべき事項' in body:
                for art in re.findall(r'\n　\d+ 法(' + ARTICLE + ')', body):
                    if art in docs.get(tags.get('法'), {}):
                        yield tags['法'], art, law, num


def inventory(data, meta, external):
    # Match build-reference.js: a promoted law can still have a delegates/ copy.
    primary = {r['law_id']: r['revision_id'] for r in json.loads((data/'index.json').read_bytes())['laws']
               if not r['law_id'].startswith('fsa-')}
    extra = {p.stem for p in (data/'delegates').glob('*.json')} - primary.keys()
    ids = {row[0] for row in meta.values()}
    if (not primary or len(ids) != len(meta) or len(set(external)) != len(external)
            or ids != primary.keys() | extra or extra != set(external)):
        raise ValueError(f'Coverage mismatch: {sorted(ids ^ (primary.keys() | extra))}, '
                         f'delegates: {sorted(extra ^ set(external))}')
    return primary


def articles_of(blocks, headings):
    # Heading changes include an empty string when the main text resumes (tables).
    articles, positions = {}, {}
    seen = Counter()
    scope = ''
    for block in blocks:
        if block['t'] == 'h':
            continue
        i = len(positions)
        scope = headings.get(str(i), scope)
        label = (scope + '/' if scope else '') + block['num']
        seen[label] += 1
        if seen[label] > 1:
            label += f'#{seen[label]}'
        positions[i] = label
        cells = (c['t'] for table in block.get('tables', []) for row in table['rows']
                 for c in row['cells'])
        articles[label] = '\n'.join([block['body'], *cells])
    if not articles:
        raise ValueError('No articles in law')
    return positions, articles


def snapshot(site=SITE, day=None):
    data = site / 'data'
    js = (site/'delegation-data.js').read_text(encoding='utf-8').strip()
    meta, rows, notes, headings, external, proof, _ = json.loads(
        js.removeprefix('window.DeckMap=').removesuffix(';'))
    primary = inventory(data, meta, external)
    docs, titles, revisions, positions = {}, {}, {}, {}
    stale = set()
    for key, (law, pinned, title) in meta.items():
        path = data / ('' if law in primary else 'delegates') / (law + '.json')
        doc = json.loads(path.read_bytes())
        if doc['law_id'] != law or not doc['revision_id'] or not pinned:
            raise ValueError(f'Invalid ID or revision: {path}')
        revisions[law] = doc['revision_id']
        titles[title] = law
        if revisions[law] != pinned or primary.get(law, pinned) != pinned:
            stale.add(law)
            continue  # Numeric positions are valid only for the pinned revision.
        positions[key], docs[law] = articles_of(doc['blocks'], headings.get(key, {}))

    forward, pending, touched = set(), set(), set()
    for n, (k, i, p, table, word, context, targets, sup) in enumerate(rows):
        law = meta[k][0]
        touched.add(k)
        if law not in stale:
            art = positions[k][i]
            if bool(sup) != ('/' in art) or not word or word not in context:
                raise ValueError(f'Invalid source at occurrence {n}')
            status = (notes.get(str(n)) or proof.get(str(n)) or [''])[0]
            if status == '未特定' or not status and not targets:
                if targets:
                    raise ValueError(f'Pending occurrence has targets: {n}')
                # DeckMap occurrence IDs are append-only. Edits to a snippet do not add a case.
                pending.add((law, art, p, table, word, n))
        for dest_key, j, _ in targets:
            dest = meta[dest_key][0]
            touched.add(dest_key)
            if dest not in stale:
                target = '*' if j == -1 else positions[dest_key][j]
                if law not in stale:
                    forward.add((law, art, dest, target))
    if touched != meta.keys():
        raise ValueError(f'No delegation records for {sorted(meta.keys() - touched)}')
    reverse = set(reverse_edges(docs, titles))
    return dict(schema=SCHEMA, day=str(day or dt.datetime.now(JST).date()), revisions=revisions,
                stale=sorted(stale), forward=sorted(forward), reverse=sorted(reverse),
                pending=sorted(pending), titles={v[0]: v[2] for v in meta.values()},
                primary=len(primary), external=len(external), occurrences=len(rows))


def items(obj, key):
    return set(map(tuple, obj[key]))


def compare(now, prev):
    f, r = items(now, 'forward'), items(now, 'reverse')
    out = dict(forward_only=sorted(f-r), reverse_only=sorted(r-f),
               lost_after_revision=None, new_pending=None, new_forward_only=None,
               new_reverse_only=None, lost_without_revision=None, removed_laws=[])
    if prev is None:
        return out
    old_f, old_r = items(prev, 'forward'), items(prev, 'reverse')
    out['removed_laws'] = sorted(prev['revisions'].keys() - now['revisions'].keys())
    unavailable = set(now['stale']) | set(out['removed_laws'])
    excluded = unavailable | set(prev['stale'])
    for name, new in [('new_forward_only', (f-r) - (old_f-old_r)),
                      ('new_reverse_only', (r-f) - (old_r-old_f))]:
        out[name] = sorted(e for e in new if excluded.isdisjoint(e[::2]))
    out['new_pending'] = sorted(p for p in items(now, 'pending') - items(prev, 'pending')
                                if p[0] not in excluded)

    # Preserve both endpoint revisions while an updated law awaits remapping.
    # Never count an excluded article as removed. Recheck once both ends are valid.
    lost = {e: [prev['revisions'].get(k) for k in e[::2]] for e in old_f - f}
    lost.update({tuple(row[:4]): row[4:] for row in prev.get('deferred', [])})
    now['deferred'] = []
    out['lost_after_revision'], out['lost_without_revision'] = [], []
    for edge, original in sorted(lost.items()):
        if edge in f:
            continue
        if unavailable.intersection(edge[::2]):
            now['deferred'].append([*edge, *original])
            continue
        changed = any(now['revisions'].get(k) != rev for k, rev in zip(edge[::2], original))
        out['lost_after_revision' if changed else 'lost_without_revision'].append(edge)
    return out
