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
   if b.get('unnumbered'):continue # Preserve reviewed occurrence IDs.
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
 apply_review(meta,out,notes,headings,extras)
 apply_followup(meta,out,notes,headings,extras)

def apply_review(meta,out,notes,headings,extras):
 """Apply only to the reviewed 483 unresolved occurrences in the four added Acts."""
 import hashlib
 from crosslinks import data
 audit=json.loads(Path(__file__).with_name('expansion-review.json').read_text())
 updates=audit['updates']
 scope=[i for i,r in enumerate(out) if r[0] in EXPANDED and notes.get(i,[''])[0]=='未特定']
 raw=[out[5738:6488],[notes[j] for j in scope]]
 digest=hashlib.sha256(json.dumps(raw,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()
 if digest!=audit['base'] or set(scope)!=set(map(int,updates)):
  raise ValueError('Recheck expanded law occurrence IDs and text before applying review')
 for k,info in audit['additional'].items():
  doc=json.loads((data/'delegates'/(k+'.json')).read_text())
  assert k not in meta and info==[doc['law_id'],doc['revision_id'],doc['title']]
  meta[k]=info
  extras.append(k)
  i=0
  for b in doc['blocks']:
   if b['t']!='h':i+=1
   elif re.match(r'附\s*則',b['x']):headings.setdefault(k,{})[i]=b['x']
 for n in scope:
  note,dest=updates[str(n)]
  assert not out[n][6] and note[1]
  if note[0] in ('未特定','包括委任','読替前'):assert not dest
  if len(note)>3:
   assert note[3][0]=='source' and note[3][3].startswith(('https://www.courts.go.jp/','https://laws.e-gov.go.jp/'))
  notes[n]=note
  out[n][6]=dest


def apply_followup(meta,out,notes,headings,extras):
 import hashlib
 from crosslinks import data
 audit=json.loads(Path(__file__).with_name('followup.json').read_text())
 digest=hashlib.sha256(json.dumps([meta,out],ensure_ascii=False,separators=(',',':')).encode()).hexdigest()
 if digest!=audit['base']:
  raise ValueError('Recheck delegation revisions and text before applying followup')
 for k,info in audit['additional'].items():
  doc=json.loads((data/'delegates'/(k+'.json')).read_text())
  assert k not in meta and info==[doc['law_id'],doc['revision_id'],doc['title']]
  meta[k]=info
  extras.append(k)
  i=0
  for b in doc['blocks']:
   if b['t']!='h':i+=1
   elif re.match(r'附\s*則',b['x']):headings.setdefault(k,{})[i]=b['x']

 for key,(note,dest) in audit['updates'].items():
  j=int(key)
  assert notes[j][0]=='未特定' and not out[j][6] and note[1]
  if len(note)>2:
   assert all(pair in notes[j][2] for pair in note[2])
  if len(note)>3 and note[3]:
   extra=note[3]
   assert ((extra[0]=='archive' and extra[3].startswith('https://www.fsa.go.jp/'))
           or (extra[0]=='court' and extra[3].startswith('https://www.courts.go.jp/assets/'))
           or (len(notes[j])>3 and extra==notes[j][3]))
  if len(note)>4:
   assert all(url in ('https://www.shugiin.go.jp/internet/itdb_housei.nsf/html/housei/15320011109117.htm',
                       'https://www.shugiin.go.jp/internet/itdb_housei.nsf/html/houritsu/12319920605073.htm',
                       'https://www.shugiin.go.jp/internet/itdb_housei.nsf/html/houritsu/12319920626087.htm',
                       'https://www.shugiin.go.jp/internet/itdb_housei.nsf/html/housei/15520021213152.htm',
                       'https://jipf.or.jp/about/pdf/teikan210412.pdf#page=19',
                       'https://www.digital.go.jp/resources/procedures-survey-results',
                       'https://www.cao.go.jp/consumer/iinkai/2020/314/doc/20200124_shiryou2.pdf#page=20',
                       'https://www.shugiin.go.jp/internet/itdb_housei.nsf/html/housei/16520061220115.htm',
                       'https://www.jasdec.com/assets/download/fund/f_rule01.pdf#page=18',
                       'https://www.jasdec.com/assets/download/fund/f_rule01.pdf#page=23',
                       'https://www.jasdec.com/assets/download/fund/f_rule01.pdf#page=34',
                       'https://www.jasdec.com/assets/download/fund/f_rule01.pdf#page=68',
                       'https://www.jasdec.com/assets/fg0520/furikae_kisoku.pdf#page=109',
                       'https://www.jasdec.com/assets/fg0520/furikae_kisoku.pdf#page=153',
                       'https://www.jasdec.com/assets/fg0520/furikae_kisoku.pdf#page=192',
                       'https://www.jasdec.com/assets/fg0520/furikae_kisoku.pdf#page=194',
                       'https://www.jasdec.com/assets/fg0520/furikae_kisoku.pdf#page=203',
                       'https://www.jasdec.com/assets/fg0520/furikae_kisoku.pdf#page=205',
                       'https://www.jasdec.com/assets/fg0520/furikae_kisoku.pdf#page=233',
                       'https://www.jasdec.com/assets/fg0520/furikae_kisoku.pdf#page=36',
                       'https://www.jasdec.com/assets/fg0520/furikae_kitei.pdf#page=149',
                       'https://www.jasdec.com/assets/fg0520/furikae_kitei.pdf#page=215',
                       'https://www.jasdec.com/assets/fg0520/furikae_kitei.pdf#page=27',
                       'https://www.jasdec.com/assets/fg0520/furikae_kitei.pdf#page=274',
                       'https://www.jasdec.com/assets/fg0520/furikae_kitei.pdf#page=275',
                       'https://www.jasdec.com/assets/fg0520/furikae_kitei.pdf#page=278',
                       'https://www.jasdec.com/assets/fg0520/furikae_kitei.pdf#page=292',
                       'https://www.jasdec.com/assets/fg0520/furikae_kitei.pdf#page=293',
                       'https://www.jasdec.com/assets/fg0520/furikae_kitei.pdf#page=297',
                       'https://www.jasdec.com/assets/fg0520/furikae_kitei.pdf#page=324',
                       'https://www.jasdec.com/assets/fg0520/furikae_kitei.pdf#page=325',
                       'https://www.jasdec.com/assets/fg0520/furikae_kitei.pdf#page=349',
                       'https://www.jasdec.com/assets/fg0520/furikae_kitei.pdf#page=46',
                       'https://www.shugiin.go.jp/internet/itdb_housei.nsf/html/housei/18020120912086.htm',
                       'https://www.hogokikin.or.jp/ji-houkoku20.pdf#page=2',
                       'https://www.hogokikin.or.jp/ji-houkoku22.pdf#page=25',
                       'https://www.shugiin.go.jp/internet/itdb_housei.nsf/html/housei/16420060614065.htm',
                       'https://www.shugiin.go.jp/internet/itdb_housei.nsf/html/housei/21220231129079.htm',
                       'https://www.mlit.go.jp/totikensangyo/const/content/001841322.pdf#page=3',
                       'https://www.shugiin.go.jp/internet/itdb_housei.nsf/html/housei/17420100519032.htm',
                       'https://www.shugiin.go.jp/internet/itdb_housei.nsf/html/housei/19020160603062.htm',
                       'https://www.shugiin.go.jp/internet/itdb_housei.nsf/html/housei/18320130619045.htm',
                       'https://www.shugiin.go.jp/internet/itdb_housei.nsf/html/housei/18620140627091.htm',
                       'https://financialservices.house.gov/uploadedfiles/hhrg-113-ba16-wstate-cchilds-20130411.pdf#page=6',
                       'https://www.shugiin.go.jp/internet/itdb_housei.nsf/html/housei/16220050726087.htm') or url.startswith(('https://laws.e-gov.go.jp/','https://www.no-trouble.caa.go.jp/',
                                'https://www.digital.archives.go.jp/','https://hourei.ndl.go.jp/',
                                'https://www.kanpo.go.jp/old/','https://dl.ndl.go.jp/pid/','https://www.jacar.archives.go.jp/das/meta/',
                                'https://www.courts.go.jp/assets/','https://www.boj.or.jp/','https://www.fsa.go.jp/')) for _,url in note[4])
  notes[j]=note
  out[j][6]=dest
