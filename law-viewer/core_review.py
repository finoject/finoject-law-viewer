"""Assemble review cards for 30 priority articles. Machine evidence and human decisions are separate."""
import datetime
import hashlib
import json
import re
from pathlib import Path
from urllib.parse import urlencode
from core_evidence import prove, rules

BASE = Path(__file__).resolve().parent
DATA = BASE.parent / 'law-viewer-site' / 'data'
CORE = {
    'L': ('2 62-4 62-6 62-7 62-8 62-10 62-11 62-12 62-13 62-14 62-15 '
          '62-16 62-17 62-18 62-19 63-3 63-5 63-6 63-8 63-9 63-9-2 63-9-3 '
          '63-10 63-11 63-11-2').split(),
    '419AC0000000022': '10 10-2 10-3 10-4 10-5'.split(),
}


def article_num(code):
    first, *rest = code.split('-')
    return '第' + first + '条' + ''.join('の' + n for n in rest)


def paragraphs(b, p):
    if not p:
        return b['body']
    pieces = re.split(r'\n(?=\d+[ 　])', b['body'])
    if p == 1:
        return pieces[0]
    for piece in pieces:
        if re.match(str(p)+r'[ 　]', piece):
            return piece
    raise ValueError('Paragraph not found '+b['num']+' '+str(p))


def apply_core_review(meta, rows, notes, extras, proof, audit_file=None):
    cache = {}
    decisions = json.loads((BASE / 'core-confirmations.json').read_text())
    cards, reviewed, coverage = [], set(), set()
    selected = {(k, article_num(n)) for k, codes in CORE.items() for n in codes}

    def block(key, i):
        if key not in cache:
            law, rev, title = meta[key]
            doc = json.loads((DATA / ('delegates' if law in extras else '.') / (law+'.json')).read_text())
            if (doc['law_id'], doc['revision_id'], doc['title']) != (law, rev, title):
                raise ValueError('Revision mismatch '+law)
            cache[key] = [b for b in doc['blocks'] if b['t'] == 'a']
        return cache[key][i] if i >= 0 else None

    def place(key, i, p):
        law, rev, title = meta[key]
        b = block(key, i)
        result = dict(law_id=law, revision_id=rev, title=title, position=i, paragraph=p or None,
                      source='https://laws.e-gov.go.jp/api/2/law_data/'+rev+'?response_format=json')
        if b:
            result.update(article=b['num'], caption=b.get('cap', ''))
            if law not in extras:
                query = dict(law=law, art=b['num'], i=i, revision_id=rev)
                if p:
                    query['para'] = p
                result['viewer'] = 'https://deck.finoject.com/?'+urlencode(query)
        return result

    for n, (k, i, p, table, word, snippet, targets, supplementary) in enumerate(rows):
        if k not in CORE or supplementary:
            continue
        b = block(k, i)
        if (k, b['num']) not in selected or b.get('scope'):
            continue
        coverage.add((k, b['num']))
        origin = place(k, i, p)
        origin.update(in_table=bool(table), word=word, snippet=snippet)
        source_text = ('\n'.join(c['t'] for t in b.get('tables', []) for r in t['rows']
                                 for c in r['cells']) if table else b['body'])
        if snippet not in source_text or word not in snippet:
            raise ValueError('Source wording mismatch '+str(n))
        card = dict(occurrence_id=n, origin=origin, targets=[])
        evidence = []
        for tk, ti, tp in targets:
            target = place(tk, ti, tp)
            tb = block(tk, ti)
            text = paragraphs(tb, tp) if tb else ''
            # An exact quotation is useful evidence, never a finding about
            # applicability. Avoid confusing sibling branches or paragraphs.
            pattern = r'法'+re.escape(b['num'])+r'(?!\d|の\d)(?:第(\d+)項)?'
            hits = list(re.finditer(pattern, text))
            exact = [m for m in hits if (m[1] and int(m[1]) == p) or
                     (not m[1] and p == 1 and '\n2 ' not in b['body'])]
            match = (exact or hits or [None])[0]
            target['article_citation'] = match[0] if match else None
            target['article_and_paragraph_match'] = bool(exact)
            target['excerpt'] = text[max(0, match.start()-12):match.end()+90] if match else text[:140]
            card['targets'].append(target)
            if match:
                evidence.append(target['article']+('第'+str(tp)+'項' if tp else '')+'に「'+match[0]+'」')
        pin = hashlib.sha256(json.dumps(card, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
        status, reason = (notes.get(n) or proof.get(n) or
                          ['委任先候補' if targets else '未特定', ''])[:2]
        if n in rules:
            status, reason = prove(card, tk, text)
            notes[n] = [status, reason]
        elif status == '委任先候補' and evidence:
            reason = '委任先本文の引用を機械照合。'+'、'.join(evidence)+'。対応関係は人手確認前です。'
            notes[n] = [status, reason]
        decision = decisions.get(str(n))
        if decision is not None:
            if (decision.get('evidence_sha256') != pin or (n not in rules and status != '委任先候補') or not targets
                    or decision.get('decision') != '対応条文' or decision.get('human_confirmed') is not True
                    or not decision.get('reviewed_by', '').strip() or not decision.get('rationale', '').strip()):
                raise ValueError('Invalid or stale human decision '+str(n))
            datetime.date.fromisoformat(decision['reviewed_at'])
            reviewed.add(str(n))
            if 'verification' in card:
                card['verification']['human_confirmed'] = True
            status, reason = decision['decision'], decision['rationale']
            notes[n] = [status, reason]
        card.update(status=status, explanation=reason, evidence_sha256=pin, confirmation=decision)
        cards.append(card)
    if len(selected) != 30 or coverage != selected:
        raise ValueError('Missing core articles '+str(selected-coverage))
    if {c['occurrence_id'] for c in cards if 'verification' in c} != set(rules):
        raise ValueError('Missing pinned machine evidence')
    if set(decisions) != reviewed:
        raise ValueError('Orphan core confirmations')
    summary = dict(article_count=len(coverage), occurrences=len(cards),
                   targets=sum(len(c['targets']) for c in cards),
                   exact_citations=sum(t['article_and_paragraph_match'] for c in cards for t in c['targets']),
                   pending_candidates=sum(c['status'] == '委任先候補' for c in cards),
                   structure_checked=sum('verification' in c for c in cards),
                   human_review_open=sum('verification' in c and not c['confirmation'] for c in cards),
                   confirmed_here=len(reviewed))
    if audit_file:
        Path(audit_file).write_text(json.dumps(dict(summary=summary, cards=cards), ensure_ascii=False, indent=2)+'\n')
    print('Priority articles', summary)
