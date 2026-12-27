"""Cross-check explicit citations in implementing regulations. Never infer a link from article numbers alone."""
from collections import defaultdict,Counter
import re,json
from pathlib import Path

base=Path(__file__).resolve().parent
data=base.parent/'law-viewer-site/data'
pattern=r'(財務省令(?:又は|・)経済産業省令|内閣府令・(?:法務|財務)省令|個人情報保護委員会規則|国家公安委員会規則|管理委員会規則|最高裁判所規則|経済産業省令|政令|内閣府令|主務省令|法務省令|財務省令)(?:で定め|の定め|に委任|で指定)'
terms=re.compile(pattern)
art=r'第\d+条(?:の\d+)*'
ref=re.compile(r'(?<![一-龥々])([法令])('+art+r')(?:第(\d+)項)?(?:第(\d+号(?:の\d+)*)([イ-ヿ])?)?')
para=re.compile(r'\n(?=\d+[ 　])')
def parts(s):
 for j,v in enumerate(para.split(s)):
  yield int(v.split(maxsplit=1)[0]) if j else 1,v
def plain(v):
 # Remove qualifications inside parentheses for anchor parsing only.
 depth=0;r=[]
 for c in v:
  if c=='（':depth+=1
  elif c=='）' and depth:depth-=1
  elif not depth:r.append(c)
 return ''.join(r)
def cells(b):
 return '\n'.join(c['t'] for t in b.get('tables',[]) for r in t['rows'] for c in r['cells'])
def family(d,parents):
 return parents.get(d['law_id'],d['law_id'])
def anchor(s,at):
 before=s[:at]
 matches=list(re.finditer(r'^　(\d+)(の\d+)?[ 　]',before,re.M))
 if not matches:return '',''
 item=matches[-1];sub=re.findall(r'^　　([ア-ン])[ 　]',before[item.end():],re.M)
 return item[1]+'号'+(item[2] or ''),sub[-1] if sub else ''
def noun(v):
 if v.startswith('るとき'):return 'とき'
 return re.split('[はをのにでへが、。及若又並（）」\n 　]|とする|として|という|とき',v.lstrip('る'))[0][:14]
def extend(meta,out,notes,headings):
 from expansion import EXPANDED
 ids={v[0]:k for k,v in meta.items()}
 documents={}; extra=set()
 for obj in json.loads((data/'index.json').read_text())['laws']:
  id=obj['law_id']
  if id.startswith('fsa-') or id in EXPANDED:continue
  documents[id]=json.loads((data/(id+'.json')).read_text())
 parents=dict(re.findall(r"'([0-9A-Z]{15})':'([0-9A-Z]{15})'",(data.parent/'index.html').read_text().split('const LAW_OF = {')[1].split('};')[0]))
 for line in (base/'linked.txt').read_text().splitlines():
  parent,*links=line.split()
  for id in links:
   if id not in documents:
    documents[id]=json.loads((data/'delegates'/(id+'.json')).read_text())
    extra.add(id);parents[id]=parent
 order={family(d,parents):id for id,d in documents.items() if d['type']=='政令' and id not in extra}

 overrides={'355M50007FC2001':'355CO0000000261','324M50000400064':'324CO0000000378','324M50000400077':'324CO0000000414'}
 blocks={};mains={};end={};byref=defaultdict(list)
 for id,d in documents.items():
  if id not in ids:
   ids[id]=id;meta[id]=[id,d['revision_id'],d['title']]
  k=ids[id];bs=blocks[k]=[];end[k]=None
  for b in d['blocks']:
   if b.get('unnumbered'):continue # Appended material lacks reviewed occurrence IDs.
   if b['t']=='h':
    if re.match(r'附\s*則',b['x']):
     if end[k] is None:end[k]=len(bs)
     headings.setdefault(k,{})[len(bs)]=b['x']
    continue
   if end[k] is None and re.fullmatch(art,b['num']):mains[k,b['num']]=len(bs)
   bs.append(b)
  if end[k] is None:end[k]=len(bs)
 # Index the operative parent citation of each receiving paragraph, never supplementary provisions.
 for id,d in documents.items():
  k=ids[id]
  if d['type']=='法律' or d['group']=='資金決済':continue
  parent=family(d,parents);decree=overrides.get(id,order[parent])
  for i,b in enumerate(blocks[k][:end[k]]):
   if b.get('ap'):continue
   for p,v in parts(b['body']):
    clean=plain(v).replace(documents[decree]['title']+'第','令第').replace(documents[parent]['title']+'第','法第')
    clean=re.sub(r'^\d+ +','',clean)
    # Match statutory anchors, including provisions implemented by a filing or other procedure.
    for sentence in re.split(r'。|\n',clean):
     m=ref.search(sentence)
     if not m or m.start()>62 or re.search('読み替|読替|準用|例により',sentence[:m.start()]):continue
     rank='政令' if d['type']=='政令' else '府省令'
     parentkey=ids[parent if m[1]=='法' else decree]
     if rank=='政令' and m[1]=='令':continue
     if (parentkey,m[2]) not in mains:continue
     suffix=sentence[m.end():]
     stated=terms.search(suffix)
     if stated and stated.start()>100:stated=None
     if stated and (rank=='政令')!=(stated[1]=='政令'):stated=None
     if not stated and (m.start()>28 or not re.match(r'(?:本文|ただし書|前段|後段|各号列記以外の部分)?(?:の規定|に規定|の申請|の届出|により|の報告書|の書類|の方法|の基準|の認可|の登録|の許可|の承認|の通知|の公告|において)',suffix)):continue
     if re.search(r'(法|令)第\d+条',suffix[:stated.start() if stated else 12]):continue
     if not stated and not re.search(r'提出|届け出|申請|とする|による|行う|しなければならない',sentence):continue
     key=(parentkey,m[2],int(m[3] or 1),rank)
     byref[key].append((m[4] or '',m[5] or '',stated[1] if stated else '',noun(suffix[stated.end():]) if stated else '',[k,i,p],m[0],sentence[:96]))
     if stated:break
 # Explicit enumerations: a single implementing provision can refer to dozens of company-law articles.
 company='417AC0000000086';co='417CO0000000364';rule='418M60000010012'
 for target,nums,rank in [(co,[1,2],'政令'),(rule,[221,225,226,227,228,229],'府省令')]:
  for n in nums:
   ix=mains[target,'第%d条'%n]
   v=blocks[target][ix]['body']
   for line in v.splitlines():
    z=ref.search(line)
    if not z or z[1]!='法' or not line.startswith('　'):continue
    byref[company,z[2],int(z[3] or 1),rank].append((z[4] or '',z[5] or '', '政令' if target==co else '法務省令','',[target,ix,1],z[0],line[:96]))
 for n in [1,2]:
  byref[co,'第%d条'%n,1,'府省令'].append(('','','法務省令','ところ',[rule,mains[rule,'第230条'],1],'会社法施行令第%d条第1項'%n,'会社法施行令第1条第1項又は第2条第1項の規定により示すべき電磁的方法の種類及び内容'))
 # Disambiguate similar provisions that carry identical delegated expressions.
 fx='324AC0000000228';ex='324CO0000000378';im='324CO0000000414'
 special={
   (fx,'第48条',1,'特定'):[(ex,'第1条',1)],
   (fx,'第48条',1,'ところ'):[(ex,'第1条',2)],
   (fx,'第48条',2,'ところ'):[(ex,'第1条',3),(ex,'第1条',4)],
   (fx,'第48条',3,'ところ'):[(ex,'第2条',1)],
   (fx,'第52条',1,'ところ'):[(im,'第4条',1)],
   (ex,'第1条',2,'手続'):[('324M50000400064','第1条',1)],
   (ex,'第2条',1,'手続'):[('324M50000400064','第1条',1)],
   (im,'第4条',1,'手続'):[('324M50000400077','第2条',1)],
   ('356AC0000000059','第26条',2,''):[('412M50000042039','第1条',1)]
 }
 audit={};counts={}
 for id,d in documents.items():
  k=ids[id]
  if d['group']=='資金決済' or d['type'] not in ('法律','政令'):continue
  count=Counter()
  for i,b in enumerate(blocks[k]):
   for tab,s in enumerate((b['body'],cells(b))):
    hits=[m for m in terms.finditer(s) if d['type']=='法律' or m[1]!='政令']
    for m in hits:
     j=len(out);past=i>=end[k];p=0 if tab else int((re.findall(r'^(\d+)[ 　]',s[:m.start()],re.M) or ['1'])[-1])
     prefix=para.split(s[:m.start()])[-1]
     item,sub=anchor(prefix,len(prefix))
     proviso='。ただし、' in plain(prefix)
     label=noun(s[m.end():]);w=m[1];rank='政令' if w=='政令' else '府省令'
     opts={};score=0
     supported=(w in ('政令','内閣府令','内閣府令・財務省令','主務省令','個人情報保護委員会規則') or
                (w=='法務省令' and d['group']=='会社法') or
                (d['group']=='外為法' and w in ('財務省令','経済産業省令','財務省令又は経済産業省令','財務省令・経済産業省令')))
     if not past and not tab and not b.get('ap') and supported:
      for it,subit,term,subject,target,cite,txt in byref[k,b['num'],p,rank]:
       if cite+'ただし書' in txt and not proviso:continue
       if cite+'本文' in txt and proviso:continue
       if it!=item or (subit and sub!=subit) or term and term not in w:continue
       if not term and '省令' in w and d['group']=='外為法':continue
       if term and label and subject and not (label.startswith(subject) or subject.startswith(label)):continue
       if not term and not ('ところ' in s[m.end():m.end()+6] or label in ['方法','手続','事項','書類','様式','基準','期間','額']):continue
       val=(4 if term else 1)+(2 if subject and subject==label else 0)+(1 if subit else 0)
       if val<score:continue
       if val>score:opts={};score=val
       opts[tuple(target)]=(cite,txt)
     if len(opts)>12:opts={}
     if opts and (not label or len(opts)>1 or score<6):score=1
     override=next((v for (a,num,h,prefix),v in special.items() if (a,num,h)==(k,b['num'],p) and s[m.end():].startswith('る'+prefix) and not past and not tab),None)
     if k=='416AC0000000154' and b['num']=='第50条の2' and not past and not tab and w=='政令':
      if p==1 and label=='場合':override=[('416CO0000000427','第15条の3' if proviso else '第15条の2',1 if proviso else 2)]
      if p==10 and label=='とき':override=[('416CO0000000427','第15条の2',2)]
     if k==company and w=='政令' and not past and len(opts)==1 and next(iter(opts))[1] in (0,1):
      # The two lists in the Companies Act Enforcement Order expressly enumerate each parent paragraph.
      score=6
     if override:
      opts={(a,mains[a,num],q):('個別照合',num) for a,num,q in override}
      notes[j]=['委任先候補','該当する条項を個別に照合しました。適用条件と例外は原文をご確認ください。']
      kind='個別照合'
     elif opts:
      audit[j]=[("条項照合候補" if score>=4 else "関連条文"),list(opts.values())]
      kind='条項照合候補' if score>=4 else '関連条文'
     elif past:kind='附則・未特定'
     elif tab:kind='表・未特定'
     else:kind='未特定'
     count[kind]+=1
     out.append([k,i,p,tab,w,s[max(0,m.start()-16):m.end()+20],list(opts),past])
  counts[k]=count
 return [list(extra),audit,counts,pattern]
