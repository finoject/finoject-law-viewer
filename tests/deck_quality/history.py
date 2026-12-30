"""Download only a snapshot produced by this workflow on the same default branch."""
import datetime as dt
from io import BytesIO
import json
import os
import subprocess
from urllib.parse import urlencode
from zipfile import ZipFile

from corpus import JST, SCHEMA


def validate(raw, yesterday):
    prev = json.loads(raw)
    if prev['day'] != str(yesterday) or prev['schema'] != SCHEMA:
        raise ValueError('前日の日付またはデータ形式が不一致')
    if not prev['revisions'] or not prev['forward'] or not prev['reverse']:
        raise ValueError('前日の記録が空')
    return prev


def previous_run(day, api):
    yesterday = day - dt.timedelta(days=1)
    branch, repo_id = os.environ['GITHUB_REF_NAME'], int(os.environ['GITHUB_REPOSITORY_ID'])
    name = f'deck-quality-{yesterday}'
    listing = json.loads(api(f'artifacts?name={name}&per_page=100'))
    for entry in sorted(listing['artifacts'], key=lambda a: a['id'], reverse=True):
        run = entry.get('workflow_run') or {}
        if (entry['expired'] or entry['name'] != name or run.get('head_branch') != branch
                or run.get('head_repository_id') != repo_id):
            continue
        info = json.loads(api(f"runs/{run['id']}"))
        if (info['path'] != '.github/workflows/deck-quality.yml'
                or info['event'] not in ('schedule', 'push', 'workflow_dispatch')):
            continue
        # A failed regression still provides a usable corpus snapshot.
        with ZipFile(BytesIO(api(f"artifacts/{entry['id']}/zip"))) as archive:
            return validate(archive.read('snapshot.json'), yesterday)

    # Only the first day may seed a new series silently. Do not use an older day.
    midnight = dt.datetime.combine(day, dt.time(), JST).astimezone(dt.timezone.utc)
    params = urlencode(dict(branch=branch, created=midnight.strftime('<%Y-%m-%dT%H:%M:%SZ'),
                            per_page=1))
    runs = json.loads(api('workflows/deck-quality.yml/runs?' + params))
    if runs['total_count']:
        raise ValueError(f'{yesterday} の監視記録なし')
    return None


def github_api(path):
    return subprocess.check_output(
        ['gh', 'api', f"repos/{os.environ['GITHUB_REPOSITORY']}/actions/{path}"], timeout=40)
