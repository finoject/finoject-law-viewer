"""Compile reviewed occurrence order against pinned Deck revisions. @ = document index, T = table, * = whole instrument, - = pending."""
import json,re,sys,hashlib
from pathlib import Path
base=Path(__file__).resolve().parent
site=base.parent/'law-viewer-site'
sys.path.insert(0,str(base))
from delegation_notes import notes
versions,links=(base/'delegations.txt').read_text().strip().split('\n\n',1)
docs={}; articles={}; meta={}; keys={}; rows={}
headings={}
for line in versions.splitlines():
 k,v=line.split(); id=v.split('_')[0]
 d=json.loads((site/'data'/(id+'.json')).read_text())
 assert d['revision_id']==v,(id,'review required')
 docs[k]=[b for b in d['blocks'] if b['t']!='h' and not b.get('unnumbered')]
 meta[k]=[id,v,d['title']]
 past=False;i=-1
 for b in d['blocks']:
  if b['t']=='h':
   if re.match('附\\s*則',b['x']):past=True;headings.setdefault(k,{})[i+1]=b["x"]
   continue
  i+=1
  key=k+('@'+str(i) if past else b['num'][1:].replace('条','').replace('の','-'))
  keys[k,i]=key;articles[key]=i
for line in links.splitlines():
 if line.strip():
  x,*a=line.split();assert x not in rows;rows[x]=a
def target(t):
 if t.endswith('*'):return [t[0],-1,0]
 x,_,p=t.partition('.');i=articles[x];b=docs[x[0]][i]
 if p and p!='1':assert re.search(r'^'+p+r'[ 　]',b['body'],re.M),t
 return [x[0],i,int(p or 0)]
pat=re.compile(r'(内閣府令・(?:法務|財務)省令|政令|内閣府令|主務省令|法務省令|財務省令)(?:で定め|の定め|に委任|で指定)')
out=[]
for k,blocks in docs.items():
 if k=="J":continue
 for i,b in enumerate(blocks):
  for table,s in enumerate([b['body'],'\n'.join(c['t'] for t in b.get('tables',[]) for r in t['rows'] for c in r['cells'])]):
   hits=[m for m in pat.finditer(s) if k=='L' or (k=='O' and m[1]!='政令') or table]
   if not hits:continue
   x=keys[k,i]+'T'*table
   a=rows.pop(x,None)
   if not a and '@' in x:a=['-']*len(hits)
   assert a and len(a)==len(hits),(x,a,len(hits))
   for m,t in zip(hits,a):
    p=0 if table else int((re.findall(r'^([0-9]+)[ 　]',s[:m.start()],re.M) or ['1'])[-1])
    out.append([k,i,p,table,m[1],s[max(0,m.start()-16):m.end()+20],[] if t=='-' else list(map(target,t.split(','))),'@' in x])
assert not rows,rows
digest=hashlib.sha256(json.dumps([meta,[r[:6] for r in out]],ensure_ascii=False).encode()).hexdigest()
assert digest=='a8c9bb9c4a082d832e2372cb1424000e92fb9cbfa8e871c384eab322a66ed46d',digest
assert all(r[6] or j in notes for j,r in enumerate(out))
for j,(kind,detail) in notes.items():
 if kind=='施行期日':assert '政令で定める日' in out[j][5]
 if kind=='未特定':assert not out[j][6]

from crosslinks import extend
extras,audit,stats,pattern=extend(meta,out,notes,headings)
for k,c in stats.items():print(meta[k][2][:9],sum(c.values()),c['条項照合候補'],c['関連条文'])
brief={j:[kind, [a[0] for a in v]] for j,(kind,v) in audit.items()}
from review import review
pattern=review(meta,out,notes,headings,extras,brief,pattern)
from checked import apply_checked
apply_checked(meta,out,notes,headings,extras,brief,pattern)
from individual import apply_individual
apply_individual(meta,out,notes,headings,extras,brief,pattern)
from expansion import expand
expand(meta,out,notes,headings,extras,pattern)
from second_level import append_review
pattern=append_review(meta,out,notes,headings,extras,pattern)
# The separate document rule in order 16 cites the incorporation in paragraph 2.
# Append the edge so existing bookmarks and reviews retain their occurrence IDs.
if out[186][6] != [target('E15'),target('E16')]:
    raise ValueError('Unexpected change of L62-7.1 links')
out[186][6] = [target('E15')]
if len(out) != 6667:
    raise ValueError('Reserve occurrence 6667 for L62-7.2 before adding new occurrences')
out.append(['L',articles['L62-7'],2,0,'準用',
            '前3条の規定は、前項の変更登録について準用する。',[target('E16')],False])
notes[6667] = ['準用','']
from parent_context import attach_parents
attach_parents(meta,out,headings,set(extras))
from core_review import apply_core_review
audit_file=sys.argv[sys.argv.index('--core-audit')+1] if '--core-audit' in sys.argv else None
apply_core_review(meta,out,notes,set(extras),brief,audit_file)
from verified_citations import apply_verified
apply_verified(meta,out,notes,brief)
(site/'delegation-data.js').write_text('window.DeckMap='+json.dumps([meta,out,notes,headings,sorted(extras),brief,pattern],ensure_ascii=False,separators=(',',':'))+';\n')
for kind in ['本則','附則','表']:
 a=[r for r in out if ('表' if r[3] else '附則' if r[7] else '本則')==kind]
 print(kind,len(a),sum(bool(r[6]) for r in a))
