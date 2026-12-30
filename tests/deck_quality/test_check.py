import unittest
from check import CASES, compare, parse_response, probe, snapshot


class QualityTests(unittest.TestCase):
    def test_reverse_independent(self):
        daily = snapshot()
        for case in CASES:
            if not daily["stale"]:
                self.assertIn(tuple(case), daily["reverse"])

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


if __name__ == '__main__':
    unittest.main()
