"""Apply occurrence-level decisions only to the exact reviewed release."""
import json,hashlib
from pathlib import Path

def apply_individual(meta,out,notes,headings,extras,brief,pattern):
 base=Path(__file__).resolve().parent
 data=json.loads((base/'individual-links.json').read_text())
 text='window.DeckMap='+json.dumps([meta,out,notes,headings,sorted(extras),brief,pattern],ensure_ascii=False,separators=(',',':'))+';\n'
 if hashlib.sha256(text.encode()).hexdigest()!=data['base']:
  raise ValueError('Delegation input changed. Recheck occurrence IDs and citations.')
 for key,info in data['additional'].items():
  law=json.loads((base.parent/'law-viewer-site/data/delegates'/(key+'.json')).read_text())
  if [law['law_id'],law['revision_id'],law['title']]!=info or key in meta:
   raise ValueError('Check revision '+key)
  meta[key]=info
  extras.append(key)
 scope={j for j,r in enumerate(out) if meta[r[0]][0] not in extras
        and (notes.get(j) or brief.get(j) or [''])[0] in ('引用・語句一致','関連条文','未特定')}
 if scope!=set(map(int,data['updates'])) or len(scope)!=3995:
  raise ValueError('Review scope changed: '+str(len(scope)))
 for idx,(kind,detail,targets) in data['updates'].items():
  n=int(idx)
  refs=notes.get(n,[])[2:]
  if idx in data['dateSelection']:
   selected=data['dateSelection'][idx]
   choices=list(refs[0]) if refs else []
   if idx in data['newOrders']:
    choices.append(data['newOrders'][idx])
   if kind not in ('施行期日','経過措置の期日') or len(selected)!=1 or selected[0] not in choices:
    raise ValueError('Unexpected commencement order '+idx)
   refs=[selected]
  if kind=='条項の明示引用':
   source,receipts=data['citations'][idx]
   if len(receipts)!=len(targets) or not targets or str(out[n][2])!=source[1]:
    raise ValueError('Invalid express reference '+idx)
   if any(not alias or not phrase for alias,phrase in receipts):
    raise ValueError('Missing definition or object '+idx)
  notes[n]=[kind,detail]+refs
  for special in ('supplement','court'):
   if idx in data[special]:
    if refs or targets:raise ValueError('Conflicting evidence '+idx)
    notes[n].extend([[],[special,*data[special][idx]]])
  out[n][6]=targets
  brief.pop(n,None)
