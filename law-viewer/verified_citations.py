"""Apply reviewed direct citations only to the pinned occurrence and editions.

Corrections use explicit targets after checking the original row fingerprint.
"""
import hashlib
import json
from pathlib import Path


def apply_verified(meta, rows, notes, proof):
    entries = json.loads(Path(__file__).with_name('verified-citations.json').read_text())
    for key, entry in entries.items():
        i = int(key)
        row = rows[i]
        targets = entry.get('targets', row[6])
        revisions = [meta[t][1] for t, _, _ in targets]
        expected = entry['to'] if isinstance(entry['to'], list) else [entry['to']]
        before = [row, notes.get(i), proof.get(i)]
        digest = hashlib.sha256(json.dumps(before, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
        if (digest != entry['input'] or meta[row[0]][1] != entry['from']
                or not revisions or revisions != expected or row[3]
                or bool(row[7]) != bool(entry.get('sections'))):
            raise ValueError('Recheck citation and edition for occurrence ' + key)
        kind, reason = entry['note']
        anchors = entry.get('anchors')
        if anchors is not None:
            if (kind != '対応条文' or len(anchors) != len(targets) or not all(anchors)
                    or entry['citation'] != anchors[0] or not reason):
                raise ValueError('Missing paragraph evidence for occurrence ' + key)
        elif kind not in ('条項の明示引用', '対応条文') or entry['citation'] not in reason:
            raise ValueError('Missing citation for occurrence ' + key)
        row[6] = targets
        notes[i] = [kind, reason, *notes.get(i, [])[2:]]
        if entry.get('forms'):
            note = notes[i]
            if len(note) == 2:
                note.extend([[], None])
            if len(note) != 4:
                raise ValueError('Check existing materials for occurrence ' + key)
            note.append(entry['forms'])
