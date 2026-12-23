"""Append reviewed citations without renumbering existing saved references."""
import re,json
from pathlib import Path
review=json.loads(Path(__file__).with_name('expansion.json').read_text())
EXPANDED=set(review['revisions'])

def expand(meta,out,notes,headings,extras,pattern):
 from crosslinks import data,cells
 terms=re.compile(pattern)
 checked={(k,i,n):(targets,reason) for k,i,n,targets,reason in review['links']}
 assert len(checked)==len(review['links'])
 for k,revision in {**review['revisions'],**review['additional']}.items():
  root=data if k in EXPANDED else data/'delegates'
  doc=json.loads((root/(k+'.json')).read_text())
  info=[doc['law_id'],doc['revision_id'],doc['title']]
  assert info[:2]==[k,revision] and meta.get(k,info)==info,k
  meta[k]=info
  if k in extras:extras.remove(k)
  if k not in EXPANDED:extras.append(k)
  sup=False;i=0
  for b in doc['blocks']:
   if b['t']=='h':
    if re.match(r'附\s*則',b['x']):
     headings.setdefault(k,{})[i]=b['x'];sup=True
    continue
   if doc['type']=='法律':
    for tab,s in enumerate([b['body'],cells(b)]):
     for n,m in enumerate(terms.finditer(s)):
      p=0 if tab else int((re.findall(r'^(\d+)[ 　]',s[:m.start()],re.M) or ['1'])[-1])
      key=(k,i,n)
      dest,why=checked.pop(key,([],'')) if not tab and not sup else ([], '')
      if not dest:why=('改正附則の適用時点と' if sup else '')+'対応する政省令の条項を特定できていません。'
      notes[len(out)]=['対応条文' if dest else '未特定',why]
      out.append([k,i,p,tab,m[1],s[max(0,m.start()-16):m.end()+20],dest,sup])
   i+=1
 assert not checked
