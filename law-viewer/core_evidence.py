"""Check selected edges against both the archived e-Gov tree and the display text.

An exact citation, an incorporation by reference and a contextual cross-reference
are different facts. None of them records a person's approval or applicability.
"""
import json
import re
from functools import lru_cache
from pathlib import Path

source = Path(__file__).resolve().parent.parent / 'law-viewer-site' / 'data' / 'source'

# Pinned occurrence ID -> receiving instrument and provision, source subdivision,
# delegated object in the source, and matching words in the receiving provision.
# The target designation follows delegations.txt. "-" means no subdivision.
rules = {
    12: ('O2-2', '-', 'もの', '信託会社'),
    180: ('E7', '-', 'ところにより', '登録申請書'),
    181: ('E8', '第13号', '事項', '内閣府令で定める事項'),
    182: ('E9', '-', '書類', '内閣府令で定める書類'),
    183: ('E12', '第3号', '基準', '内閣府令で定める基準'),
    184: ('E13', '第12号イ', '者', '内閣府令で定める者'),
    185: ('O19-3', '第12号ホ', '者', '政令で定める者'),
    186: ('E15', '-', 'ところにより', '変更登録申請書'),
    187: ('E19', '-', '場合', '内閣府令で定める場合'),
    188: ('O19-4', '-', '。', '技術的読替え'),
    189: ('E21.3', '-', '書類', '内閣府令で定める書類'),
    194: ('O19-7', '-', '者', '政令で定める者'),
    195: ('E33', 'ただし書', '場合', '内閣府令で定める場合'),
    196: ('E38', '-', 'ところにより', '電子決済手段の信託'),
    197: ('E39', '-', 'ところにより', '公認会計士又は監査法人の監査'),
    198: ('E40.1', '-', '場合', '内閣府令で定める場合'),
    199: ('E40.2', '-', '事項', '内閣府令で定める事項'),
    200: ('E41', '-', '者', '内閣府令で定める者'),
    201: ('E42.1', '-', '措置', '苦情処理措置として内閣府令で定める措置'),
    202: ('E42.2', '-', '措置', '紛争解決措置として内閣府令で定める措置'),
    203: ('E43', '-', 'もの', '内閣府令で定めるもの'),
    204: ('O19-11', '-', '。', '技術的読替え'),
    206: ('E79', '-', 'ところにより', '報告書'),
    207: ('E80.1', '-', '期間', '内閣府令で定める期間'),
    208: ('E80.2', '-', 'ところにより', '報告書'),
    209: ('E81.1', '-', '書類', '内閣府令で定める書類'),
    210: ('E81.2', '-', '書類', '内閣府令で定める書類'),
    218: ('C4', '-', 'ところにより', '登録申請書'),
    219: ('C5', '第11号', '事項', '内閣府令で定める事項'),
    220: ('C6', '-', '書類', '内閣府令で定める書類'),
    221: ('C9.1', '第3号', '基準', '内閣府令で定める基準'),
    222: ('C9.2', '第12号イ', '者', '内閣府令で定める者'),
    223: ('O20-2', '第12号ホ', '者', '政令で定める者'),
    224: ('C11', '-', '場合', '内閣府令で定める場合'),
    227: ('C17', '各号', 'ところにより', '明瞭かつ正確に表示'),
    228: ('C18', '第4号', 'もの', '内閣府令で定めるもの'),
    229: ('C19', '第1号', '事項', '内閣府令で定める事項'),
    230: ('C20', '第4号', '行為', '内閣府令で定める行為'),
    233: ('C26', '-', 'ところにより', '金銭信託'),
    234: ('C27.1', '前段', 'ところにより', '暗号資産を管理するとき'),
    235: ('C27.2', '後段', '要件', '内閣府令で定める要件'),
    236: ('C27.3', '後段', '方法', '内閣府令で定める方法'),
    237: ('C28', '-', 'ところにより', '公認会計士又は監査法人の監査'),
    239: ('C29.1', '前段', 'ところにより', '履行保証暗号資産を管理するとき'),
    240: ('C29.2', '後段', '方法', '内閣府令で定める方法'),
    6667: ('E16', '-', '準用する', '読み替えて準用する法第62条の4第2項'),
}


def check(value, n, condition):
    if not value:
        raise ValueError('Core evidence mismatch '+str(n)+' '+condition)


def children(node, tag, number=None):
    return [v for v in node['children'] if isinstance(v, dict) and v['tag'] == tag
            and (number is None or v['attr'].get('Num') == str(number))]


def descendants(node, tag):
    if node['tag'] == tag:
        yield node
        return
    for v in node['children']:
        if isinstance(v, dict):
            yield from descendants(v, tag)


def text(node):
    if isinstance(node, str):
        return node
    return ''.join(text(v) for v in node.get('children', []))


def kanji(m):
    # The reviewed citations use article, paragraph and item numbers 1 through 99.
    digit = '〇一二三四五六七八九'
    x, y = divmod(int(m[0]), 10)
    return ((digit[x] if x > 1 else '')+'十' if x else '')+(digit[y] if y else '')


def original(s):
    return re.sub(r'[0-9]+', kanji, s)


@lru_cache(None)
def articles(law, revision):
    doc = json.loads((source/(law+'.json')).read_text())
    check((doc['law_id'], doc['revision_id']) == (law, revision), law, 'archived revision')
    main, = descendants(doc['law_full_text'], 'MainProvision')
    result = {}
    for article in descendants(main, 'Article'):
        code = article['attr']['Num']
        check(code not in result, law, 'duplicate article')
        result[code] = article
    return result


def locate(place):
    items = articles(place['law_id'], place['revision_id'])
    return items['_'.join(re.findall('[0-9]+', place['article']))]


def legal_text(place, subdivision):
    a = locate(place)
    node, = children(a, 'Paragraph', place['paragraph'] or 1)
    item = re.fullmatch(r'第([0-9]+)号([イホ]?)', subdivision)
    if item:
        node, = children(node, 'Item', item[1])
        if item[2]:
            node, = [c for c in children(node, 'Subitem1')
                     if text(children(c, 'Subitem1Title')[0]) == item[2]]
    body, = children(node, node['tag']+'Sentence')
    if subdivision in ('前段', '後段'):
        first, second = children(body, 'Sentence')
        return text(first if subdivision == '前段' else second)
    if subdivision == 'ただし書':
        proviso, = [s for s in children(body, 'Sentence') if s['attr'].get('Function') == 'proviso']
        return text(proviso)
    return text(body)


def prove(card, target_key, target_text):
    n, origin = card['occurrence_id'], card['origin']
    target, = card['targets']
    dest, subdivision, obj, anchor = rules[n]
    expected = target_key+'-'.join(re.findall('[0-9]+', target['article']))
    if target['paragraph']:
        expected += '.'+str(target['paragraph'])
    check(dest == expected, n, 'receiving article and paragraph')
    check(origin['law_id'] == '421AC0000000059', n, 'delegating law')
    instrument = articles(target['law_id'], target['revision_id'])
    check('資金決済に関する法律（以下「法」という。）' in text(instrument['1']), n, 'meaning of 法')
    word = origin['word']
    check(word == ('準用' if n == 6667 else '政令' if target_key == 'O' else '内閣府令'),
          n, 'instrument type')
    trigger = obj if n == 6667 else word+'で定める'+obj
    # A snippet can contain two triggers. The indexed one has 16 preceding characters.
    check(origin['snippet'].startswith(trigger, 16) or
          (n == 6667 and trigger in origin['snippet']), n, 'specific occurrence')
    source_text = legal_text(origin, subdivision)
    check(source_text.count(trigger) == 1, n, 'source clause')
    t = legal_text(target, '-')
    article = locate(origin)
    citation = '法'+origin['article']
    if len(children(article, 'Paragraph')) > 1:
        citation += '第'+str(1 if n == 197 else origin['paragraph'])+'項'
    citation += subdivision if subdivision != '-' else ''
    check(original(citation) in t and original(anchor) in t, n, 'archived citation and subject')
    check(citation in target_text and anchor in target_text, n, 'displayed citation and subject')
    if n == 197:
        check('前項の規定による管理の状況について' in source_text and anchor in source_text
              and '第一項の規定による管理の状況について' in t
              and '毎年一回以上' in t and not target['article_and_paragraph_match'], n, 'indirect audit')
        status = '参照元経由'
        explanation = ('法第62条の14第2項の「前項」を経由して監査対象を照合。府令第39条は同条第1項の'
                       '管理状況を引用し、監査の頻度等を規定。第2項の直接引用はありません。')
    elif n == 6667:
        check('前3条の規定は、前項の変更登録について準用する。' in origin['snippet']
              and target['article_and_paragraph_match'], n, 'incorporation')
        status = '準用'
        explanation = '府令第16条は法第62条の7第2項で読み替えて準用する法第62条の4第2項の添付書類を規定。'
    else:
        check(target['article_and_paragraph_match'], n, 'direct citation')
        status = '条項の明示引用'
        explanation = (target['article']+('第'+str(target['paragraph'])+'項' if target['paragraph'] else '')
                       +'の「'+citation+'」と「'+anchor+'」を機械照合。')
    card['verification'] = dict(method='egov_structure', citation=citation, source_trigger=trigger,
                                receiving_phrase=anchor, direct=n != 197, human_confirmed=False)
    return status, explanation+'人手確認前です。'
