"""Apply occurrence-level decisions only to the exact reviewed release."""
import json,hashlib
from pathlib import Path

def apply_checked(meta,out,notes,headings,extras,brief,pattern):
 base=Path(__file__).resolve().parent
 data=json.loads((base/'checked-links.json').read_text())
 text='window.DeckMap='+json.dumps([meta,out,notes,headings,sorted(extras),brief,pattern],ensure_ascii=False,separators=(',',':'))+';\n'
 if hashlib.sha256(text.encode()).hexdigest()!=data['base']:
  raise ValueError('Delegation input changed. Recheck occurrence IDs and citations.')
 for key,info in data['additional'].items():
  law=json.loads((base.parent/'law-viewer-site/data/delegates'/(key+'.json')).read_text())
  if [law['law_id'],law['revision_id'],law['title']]!=info or key in meta:
   raise ValueError('Check revision '+key)
  meta[key]=info
  extras.append(key)
 out.extend(data['append'])
 for idx,(kind,detail,targets) in data['updates'].items():
  n=int(idx)
  notes[n]=[kind,detail]
  if idx in data['references']:notes[n].append(data['references'][idx])
  out[n][6]=targets
  brief.pop(n,None)
