"""Apply reviewed direct citations only to the pinned occurrence and editions.

No changes to target lists, human confirmations or evidence attachments.
"""
import hashlib
import json
from pathlib import Path


def apply_verified(meta, rows, notes, proof):
    entries = json.loads(Path(__file__).with_name('verified-citations.json').read_text())
    for key, entry in entries.items():
        i = int(key)
        row = rows[i]
        revisions = [meta[t][1] for t, _, _ in row[6]]
        expected = entry['to'] if isinstance(entry['to'], list) else [entry['to']]
        before = [row, notes.get(i), proof.get(i)]
        digest = hashlib.sha256(json.dumps(before, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
        if (digest != entry['input'] or meta[row[0]][1] != entry['from']
                or not revisions or revisions != expected or row[3] or row[7]):
            raise ValueError('Recheck citation and edition for occurrence ' + key)
        kind, reason = entry['note']
        if kind not in ('条項の明示引用', '対応条文') or entry['citation'] not in reason:
            raise ValueError('Missing citation for occurrence ' + key)
        notes[i] = [kind, reason, *notes.get(i, [])[2:]]
