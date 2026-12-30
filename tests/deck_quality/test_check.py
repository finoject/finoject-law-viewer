import contextlib
import datetime as dt
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

from check import audit, regression
from corpus import SCHEMA, articles_of, compare, inventory, reverse_edges, snapshot
from history import previous_run, validate
from mcp_probe import CASES, lookup, parse_response, probe


class QualityTests(unittest.TestCase):
    def test_reverse_independent(self):
        daily = snapshot()
        self.assertGreaterEqual(len(daily['revisions']), 161)
        self.assertEqual(daily['stale'], [])
        for case in CASES:
            self.assertIn(tuple(case), daily['reverse'])

    def test_one_way_fails(self):
        a,x,b,y = CASES[0]
        self.assertFalse(probe([CASES[0]], lambda _: ({(b,y)},set()))[0]['reverse'])
        result = probe(CASES, lambda _: ({tuple(c[2:]) for c in CASES}, {tuple(c[:2]) for c in CASES}))
        self.assertEqual(sum(r['forward'] and r['reverse'] for r in result), 13)

    def test_delta(self):
        edge = CASES[0]
        old = dict(forward=[edge], reverse=[], revisions={edge[0]:'v1'}, pending=[], stale=[])
        new = dict(old, forward=[], reverse=[edge], pending=[['new']])
        self.assertIsNone(compare(old,None)['new_pending'])
        self.assertEqual(compare(new,old)['lost_after_revision'], [])
        new['revisions'] = {edge[0]:'v2'}
        self.assertEqual(compare(new,old)['lost_after_revision'], [tuple(edge)])
        self.assertEqual(compare(new,old)['new_pending'], [('new',)])
        self.assertEqual(compare(old,new)['forward_only'], [tuple(edge)])
        self.assertEqual(compare(new,old)['reverse_only'], [tuple(edge)])

    def test_missing_target_and_short_page(self):
        text = '# 委任関係: 会社法（123） 第5条\n## 委任先（下位: 2件）\n1. [なし]\n2. [例]\n   → 規則（456） 第5条の2\n## 委任元（上位: 0件）'
        def parse(s):
            return parse_response({'result':{'content':[{'text':s}]}},'123','第5条')
        self.assertEqual(parse(text), ({('456','第5条の2')}, set()))
        with self.assertRaises(ValueError):
            parse(text.replace('2件','3件'))


    def test_distinct_scopes_and_tables(self):
        blocks = [dict(t='a', num='第1条', body='a'), dict(t='h', x='附則'),
                  dict(t='a', num='第1条', body='b'), dict(t='a', num='第1条', body='c'),
                  dict(t='a', num='別表', body='', tables=[{'rows': [{'cells': [{'t': 'd'}]}]}])]
        pos, docs = articles_of(blocks, {'1': '附則', '3': ''})
        self.assertEqual(list(pos.values()), ['第1条', '附則/第1条', '附則/第1条#2', '別表'])
        self.assertIn('d', docs['別表'])

    def test_reverse_requires_delegation_language(self):
        docs = {'a': {'第1条': ''},
                'b': {'第1条': '会社法（以下「法」という。）法第1条を参照。',
                      '第2条': '法第1条の規定により法務省令で定めるもの',
                      '附則/第1条': '準用する法第1条の規定により法務省令で定めるもの'}}
        self.assertEqual(list(reverse_edges(docs, {'会社法': 'a'})), [('a', '第1条', 'b', '第2条')])

    def test_new_law_outside_map_cannot_be_silently_skipped(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root/'delegates').mkdir()
            (root/'index.json').write_text(json.dumps({'laws': [{'law_id': 'A', 'revision_id': 'v'}]}))
            meta = {'k': ['A', 'v', 'name']}
            self.assertEqual(inventory(root, meta, []), {'A': 'v'})
            (root/'delegates/B.json').touch()
            with self.assertRaises(ValueError):
                inventory(root, meta, [])

    def test_stale_preserves_original_revision_and_unaffected_deltas(self):
        before = sample()
        stale = dict(before, stale=['B'], revisions={'A': '1', 'B': '2', 'C': '2'},
                     forward=[], reverse=[], pending=[['C', '第1条'], ['A', '第2条']])
        diff = compare(stale, before)
        self.assertEqual(diff['lost_after_revision'], [('A', '1', 'C', '3')])
        self.assertEqual(len(diff['new_pending']), 2)
        self.assertEqual(len(stale['deferred']), 1)
        next_day = dict(stale)
        compare(next_day, stale)
        ready = dict(next_day, stale=[], pending=[['B', '第4条']])
        diff = compare(ready, next_day)
        self.assertEqual(diff['lost_after_revision'], [('A', '1', 'B', '2')])
        self.assertEqual(diff['new_pending'], [])
        self.assertFalse(ready['deferred'])
        self.assertFalse(compare(dict(ready, forward=before['forward']), next_day)['lost_after_revision'])

    def test_new_one_sided_pairs_even_when_counts_unchanged(self):
        before = sample()
        after = dict(before, reverse=[before['forward'][1]])
        diff = compare(after, before)
        self.assertEqual(diff['new_forward_only'], [('A', '1', 'B', '2')])
        self.assertEqual(diff['new_reverse_only'], [])
        self.assertEqual(compare(dict(before, forward=[]), before)['new_reverse_only'],
                         [('A', '1', 'B', '2')])

    def test_no_cross_pair_success(self):
        one = CASES[0]
        def fetch(key):
            return ({tuple(one[2:])} if key == tuple(one[:2]) else set(),
                    {tuple(one[:2])} if key == tuple(one[2:]) else set())
        self.assertEqual(regression(probe(CASES, fetch))['passed'], 1)

    def test_partial_failure_preserves_other_directions(self):
        def fetch(key):
            if key == tuple(CASES[3][2:]):
                raise TimeoutError('offline')
            return success(key)
        rows = probe(CASES, fetch)
        stat = regression(rows)
        self.assertEqual((stat['forward'], stat['reverse'], stat['passed'], stat['unavailable']),
                         (13, 10, 10, 3))
        self.assertIsNone(rows[3]['reverse'])
        self.assertIn('TimeoutError', rows[3]['reverse_error'])
        self.assertEqual(len(rows), 13)

    def test_reject_wrong_article_error_and_duplicate_section(self):
        text = '# 委任関係: 法（A） 第1条\n## 委任先（下位: 0件）\n## 委任元（上位: 0件）'
        for bad in (text.replace('第1条', '第1条の2'), text.replace('（A）', '（AA）'),
                    text + '\n## 委任先（下位: 0件）', text + '\n【続きあり】next_offset=1'):
            with self.assertRaises(ValueError):
                parse_response(payload(bad), 'A', '第1条')
        with self.assertRaises(ValueError):
            parse_response({'result': dict(payload(text)['result'], isError=True)}, 'A', '第1条')
        with self.assertRaises(ValueError):
            parse_response({'error': {'code': -1}}, 'A', '第1条')

    def test_pagination(self):
        title = '# 委任関係: 法（A） 第1条\n## 委任先（下位: 1 / 2件）\n'
        end = '\n## 委任元（上位: 0件）'
        pages = [payload(title + '1. [解決]\n   → 規則（B） 第9条の5' + end + '\n【続きあり】next_offset=1'),
                 payload(title + '2. [解決]\n   → 規則（C） 第9条' + end)]
        with patch('mcp_probe.LIMIT', 1), patch('mcp_probe.request', side_effect=pages) as send:
            self.assertEqual(lookup(('A', '第1条')), ({('B', '第9条の5'), ('C', '第9条')}, set()))
            self.assertEqual([c.args[-1] for c in send.call_args_list], [0, 1])


DAY = dt.date(2026, 12, 31)


def sample():
    return dict(schema=SCHEMA, day='2026-12-30', revisions={'A': '1', 'B': '1', 'C': '1'},
                stale=[], titles={}, primary=1, external=2, occurrences=2, pending=[],
                forward=[['A', '1', 'B', '2'], ['A', '1', 'C', '3']],
                reverse=[['A', '1', 'B', '2']])


def payload(text):
    return {'result': {'content': [{'text': text}]}}


def success(key):
    return ({tuple(c[2:]) for c in CASES if tuple(c[:2]) == key},
            {tuple(c[:2]) for c in CASES if tuple(c[2:]) == key})


@patch.dict(os.environ, GITHUB_REF_NAME='main', GITHUB_REPOSITORY_ID='7')
class HistoryTests(unittest.TestCase):
    def test_previous_day_including_failed_run_excluding_foreign_artifacts(self):
        buf = io.BytesIO()
        with ZipFile(buf, 'w') as archive:
            archive.writestr('snapshot.json', json.dumps(sample()))
        def entry(i, branch='main', repo=7, expired=False):
            return dict(id=i, expired=expired, name='deck-quality-2026-12-30',
                        workflow_run=dict(id=i, head_branch=branch, head_repository_id=repo))
        responses = {
            'artifacts?name=deck-quality-2026-12-30&per_page=100':
                json.dumps(dict(artifacts=[entry(1), entry(2), entry(3), entry(4, 'feature'),
                                           entry(5, repo=8), entry(6, expired=True), entry(7)])),
            'runs/7': json.dumps(dict(path='.github/workflows/deck-quality.yml', event='pull_request')),
            'runs/3': json.dumps(dict(path='.github/workflows/other.yml', event='push')),
            'runs/2': json.dumps(dict(path='.github/workflows/deck-quality.yml', event='schedule',
                                      conclusion='failure')),
            'artifacts/2/zip': buf.getvalue()}
        self.assertEqual(previous_run(DAY, responses.__getitem__), sample())

    def test_seed_then_detect_missing_day(self):
        def api(path):
            if path.startswith('artifacts?'):
                return '{"artifacts":[]}'
            self.assertIn('created=%3C2026-12-30T15%3A00%3A00Z', path)
            return json.dumps({'total_count': count})
        count = 0
        self.assertIsNone(previous_run(DAY, api))
        count = 1
        with self.assertRaises(ValueError):
            previous_run(DAY, api)

    def test_wrong_day_or_schema(self):
        for prev in (dict(sample(), day='2026-12-29'), dict(sample(), schema=1),
                     dict(sample(), forward=[])):
            with self.assertRaises(ValueError):
                validate(json.dumps(prev), DAY - dt.timedelta(days=1))


class ReportTests(unittest.TestCase):
    def run_report(self, today=sample, prior=sample, fetch=success):
        with tempfile.TemporaryDirectory() as tmp, contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            out = Path(tmp)
            code = audit(out, DAY, prior, lambda cases: probe(cases, fetch),
                         lambda day: dict(today(), day=str(day)))
            metrics = json.loads((out/'metrics.json').read_text())
            self.assertEqual(len(json.loads((out/'regression.json').read_text())), 13)
            self.assertTrue((out/'summary.md').is_file())
            if metrics['forward_only'] is not None:
                self.assertTrue((out/'snapshot.json').is_file())
                self.assertTrue((out/'differences.json').is_file())
            return code, metrics

    def test_good_day_and_first_day(self):
        self.assertEqual(self.run_report()[0], 0)
        code, metrics = self.run_report(prior=lambda: None)
        self.assertEqual(code, 0)
        self.assertIsNone(metrics['new_pending'])
        self.assertIsNone(metrics['lost_after_revision'])

    def test_zero_hits_fails_even_on_first_day(self):
        code, metrics = self.run_report(prior=lambda: None, fetch=lambda _: (set(), set()))
        self.assertEqual(code, 1)
        self.assertEqual(metrics['regression']['passed'], 0)
        self.assertEqual(metrics['regression']['unavailable'], 0)

    def test_alarms_even_if_all_mcp_cases_pass(self):
        for change in [dict(pending=[['A', '第1条']]), dict(reverse=[]), dict(stale=['B']),
                       dict(forward=[]), dict(forward=[], revisions={'A': '2', 'B': '1', 'C': '1'})]:
            with self.subTest(change=change):
                code, metrics = self.run_report(today=lambda: dict(sample(), **change))
                self.assertEqual(code, 1)
                self.assertEqual(metrics['regression']['passed'], 13)

    def test_bad_history_or_bad_corpus_still_runs_probes(self):
        def bad():
            raise ValueError('invalid')
        for args in ({'prior': bad}, {'today': bad}):
            code, metrics = self.run_report(**args)
            self.assertEqual(code, 1)
            self.assertEqual(metrics['regression']['passed'], 13)
            self.assertIsNone(metrics['new_pending'])


if __name__ == '__main__':
    unittest.main()
