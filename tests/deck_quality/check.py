"""Daily Deck audit. No publication, index generation or MCP writes."""
import argparse
import datetime as dt
import json
import os
from pathlib import Path
import sys

from corpus import JST, compare, snapshot
from history import github_api, previous_run, validate
from mcp_probe import CASES, probe

LABELS = {
    'forward_only': '委任元のみ（登録あり・明示引用未検出）',
    'reverse_only': '受任側のみ（明示引用候補）',
    'lost_after_revision': '改正を伴う消失候補',
    'new_pending': '前日からの新規未特定',
}
ALERTS = {
    'new_forward_only': '新たに委任元のみ',
    'new_reverse_only': '新たに受任側のみ',
    'lost_after_revision': LABELS['lost_after_revision'],
    'lost_without_revision': '版変更なしで消失',
    'new_pending': LABELS['new_pending'],
    'removed_laws': '対象法令の消失',
}


def save(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')


def regression(results):
    passed = sum(r['forward'] is True and r['reverse'] is True for r in results)
    return dict(passed=passed, total=len(CASES), rate=passed/len(CASES),
                forward=sum(r['forward'] is True for r in results),
                reverse=sum(r['reverse'] is True for r in results),
                unavailable=sum(r['forward'] is None or r['reverse'] is None for r in results))


def summarize(metrics, now, results):
    lines = [f"## 委任・受任関係の点検　{metrics['day']} JST", '']
    if now:
        lines += [f"法令 {len(now['revisions'])}本（本体 {now['primary']}、参照 {now['external']}）"
                  f"、登録 {now['occurrences']:,}か所。前日比較は{metrics['comparison']}。", '']
    lines += ['|指標|結果|', '|---|---:|']
    for key, label in LABELS.items():
        n = metrics[key]
        lines.append(f"|{label}|{n if n is not None else '比較不可' if now else '集計不能'}|")
    stat = metrics['regression']
    lines += [f"|公開MCP 双方向合格率|{stat['passed']}/{stat['total']}（{stat['rate']:.1%}）|", '',
              '本則・附則・別表等を含む。片側のみは精査候補。改正との因果関係は未確定。',
              f"順引き {stat['forward']}/13、逆引き {stat['reverse']}/13、検証不能を含む組 {stat['unavailable']}。"]
    if metrics['alerts']:
        lines += ['', '### 要確認', *['- ' + msg for msg in metrics['alerts']]]
    lines += ['', '|委任元|受任先|順引き|逆引き|', '|---|---|---|---|']
    names = now['titles'] if now else {}
    mark = {True: 'OK', False: 'NG', None: '検証不能'}
    for row in results:
        a, x, b, y = row['pair']
        lines.append(f"|{names.get(a, a)}{x}|{names.get(b, b)}{y}|"
                     f"{mark[row['forward']]}|{mark[row['reverse']]}|")
    return '\n'.join(lines) + '\n'


def audit(out, day, load_prior, fetch_results, collect=snapshot):
    out.mkdir(exist_ok=True, parents=True)
    alerts = []
    metrics = dict.fromkeys(LABELS)
    metrics.update(day=str(day), commit=os.getenv('GITHUB_SHA'), alerts=alerts, comparison='不可')
    now = prev = None
    try:
        prev = load_prior()
    except Exception as exc:
        alerts.append('前日記録の取得・検証に失敗')
        print(f'History: {exc}', file=sys.stderr)
    try:
        now = collect(day=day)
        if now['stale']:
            alerts.append('版不一致で除外（要再生成） ' + ', '.join(now['stale']))
        if prev:
            excluded = set(prev['stale'] + now['stale'])
            if excluded:
                metrics['comparison'] = '一部除外（' + ', '.join(sorted(excluded)) + '）'
            else:
                metrics['comparison'] = '前日分と照合済み'
        diff = compare(now, prev)
        save(out/'snapshot.json', now)
        save(out/'differences.json', diff)
        for key in LABELS:
            if diff[key] is not None:
                metrics[key] = len(diff[key])
        metrics.update(laws=len(now['revisions']), stale=now['stale'], pending=len(now['pending']),
                       deferred=len(now.get('deferred', [])))
        for key, label in ALERTS.items():
            if diff[key]:
                alerts.append(f'{label} {len(diff[key])}件')
    except Exception as exc:
        alerts.append('法令データの照合に失敗')
        print(f'Corpus: {exc}', file=sys.stderr)
    results = fetch_results(CASES)
    save(out/'regression.json', results)
    stat = metrics['regression'] = regression(results)
    if stat['passed'] != len(CASES):
        alerts.append(f"公開MCP 双方向合格 {stat['passed']}/13（検証不能を含む組 {stat['unavailable']}）")
    save(out/'metrics.json', metrics)
    summary = summarize(metrics, now, results)
    (out/'summary.md').write_text(summary, encoding='utf-8')
    print(summary)
    return int(bool(alerts))


def main():
    parser = argparse.ArgumentParser()
    history = parser.add_mutually_exclusive_group()
    history.add_argument('--previous', type=Path)
    history.add_argument('--github', action='store_true')
    parser.add_argument('--out', type=Path, default=Path('quality'))
    parser.add_argument('--probe', action='store_true')
    args = parser.parse_args()
    if args.probe:
        results = probe(CASES)
        print(json.dumps(results, ensure_ascii=False))
        return int(regression(results)['passed'] != len(CASES))

    day = dt.datetime.now(JST).date()

    def load_prior():
        if args.previous:
            return validate(args.previous.read_bytes(), day - dt.timedelta(days=1))
        if args.github:
            return previous_run(day, github_api)
        return None

    return audit(args.out, day, load_prior, probe)


if __name__ == '__main__':
    sys.exit(main())
