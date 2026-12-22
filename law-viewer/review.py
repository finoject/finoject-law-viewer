"""Second pass over the full text, independent of candidate ranking in crosslinks."""
from crosslinks import data, parts, ref, plain, anchor, para, cells, terms, noun as short_noun
from collections import defaultdict,Counter
import re,json,hashlib

def noun(s):
 # Preserve generic pronouns. The initial parser otherwise shortens もの to も.
 if s.startswith('るもの'):return 'もの'
 return short_noun(s)

def review(meta,out,notes,headings,extras,brief,pattern):
 docs={k:json.loads((data/('delegates' if id in extras else '.')/(id+'.json')).read_text()) for k,(id,*_) in meta.items()}
 blocks={k:[b for b in d['blocks'] if b['t']!='h'] for k,d in docs.items()}
 end={k:min(headings.get(k,{len(bs):''})) for k,bs in blocks.items()}
 def target(k,num,p=0):
  if num=='*':return (k,-1,0)
  name='本則' if not num else '第'+str(num).replace('-','条の',1).replace('-','の')+('' if '-' in str(num) else '条')
  i=next(i for i,b in enumerate(blocks[k][:end[k]]) if b['num']==name)
  assert not p or p in dict(parts(blocks[k][i]['body']))
  return (k,i,p)
 fx='324AC0000000228'
 # Preserve saved occurrence IDs by appending newly detected clauses.
 pattern=pattern.replace('で指定)','で指定|で、(?=銀行等その他の金融機関等、資金移動業者|第25条第1項に規定する取引又は第48条))')
 for i,b in enumerate(blocks[fx][:end[fx]]):
  for m in re.finditer(pattern,b['body']):
   if m[0].endswith('で、'):
    out.append([fx,i,1,0,m[1],b['body'][max(0,m.start()-16):m.end()+20],[],False])
 assert len(out)==5729
 # Fail closed on any change to the source sequence or official revisions.
 fingerprint=hashlib.sha256(json.dumps([meta,[r[:6] for r in out]],ensure_ascii=False).encode()).hexdigest()
 assert fingerprint=='089946528fa16cec62ac00a54c66aa6ae9bea24a37ff5734278a4b7a30558a08',fingerprint
 group={(d['group'],d['type']):k for k,d in docs.items() if d['law_id'] not in extras and d['type'] in ('法律','政令')}
 special={'355M50007FC2001':'355CO0000000261','324M50000400064':'324CO0000000378','324M50000400077':'324CO0000000414'}
 index=defaultdict(dict)
 for a,d in docs.items():
  if d['type']=='法律':continue
  parent=group[d['group'],'法律']
  order=special.get(a,group[d['group'],'政令'])
  for j,b in enumerate(blocks[a][:end[a]]):
   if b.get('ap'):continue
   for h,v in parts(b['body']):
    clean=plain(v).replace(meta[order][2]+'第','令第').replace(meta[parent][2]+'第','法第')
    for line in re.split('[。\n]',clean):
     for z in ref.finditer(line):
      k=parent if z[1]=='法' else order
      if k==a:continue
      tail=line[z.end():]
      if tail.startswith(('の規定により読み替え','において読み替え')):continue
      key=k,z[2],int(z[3] or 1),z[4] or '',d['type']=='政令'
      item=(a,j,h)
      direct=re.match(r'^(?:各号列記以外の部分|本文|前段|後段|ただし書)?(?:に規定する|にいう|の規定による|において|の|により)?'+pattern,tail)
      if not direct and tail.startswith(('の','に規定する','各号','本文','ただし書')):
       # Descriptive words between the citation and the enabling clause.
       m=terms.search(tail)
       if m and 0<m.start()<85 and not re.search('。|、|準用|読み替え|第[0-9]+(?:条|項|号)|をいう|除く|場合に|限り|あっては',tail[:m.start()]):
        direct=m
      tech=bool(re.match(r'^(の規定において|において|の規定により|の規定による|の)',tail) and re.search('読み替え|読替え',line) and re.search('読替|読み替',b.get('cap','')+line))
      x=(bool(direct),direct[1] if direct else '',noun(tail[direct.end():]) if direct else '',z[5] or '',tail[:14],tech,z[0],line[:110])
      if item not in index[key] or x[0]:index[key][item]=x
 coords=[];seen=Counter();counts=Counter()
 for n,(k,i,p,t,w,s,ts,u) in enumerate(out):
  b=blocks[k][i];v=cells(b) if t else b['body']
  hits=[m for m in re.finditer(pattern,v) if (docs[k]['type']!='政令' or m[1]!='政令') and (m[0].endswith('で、')==(n>=5727))]
  key=k,i,t,n>=5727
  m=hits[seen[key]];seen[key]+=1
  assert v[max(0,m.start()-16):m.end()+20]==s,n
  before=para.split(v[:m.start()])[-1]
  it,sub=anchor(before,len(before))
  key=k,b['num'],p,it,w=='政令'
  desc=noun(v[m.end():]);sig=key,sub,w,desc
  counts[sig]+=1
  coords.append((sig,before,v[m.end():][:45]))
 for n,(k,i,p,t,w,s,ts,u) in enumerate(out):
  sig,before,after=coords[n];key,sub,_,desc=sig
  b=blocks[k][i]
  if t or u or b.get('ap'):
   if n not in notes and not ts:
    if '経過措置' in s and re.search('ほか|以外',before[-95:]):
     notes[n]=['包括委任','附則の経過措置に関する包括委任です。個別の措置を定めた命令は未特定です。']
    elif '政令で定める日' in s and '施行' in b['body']:
     notes[n]=['未特定','施行期日を定めた政令の番号は未確認です。改正履歴の適用日や公布からの期限だけでは確定できません。']
    elif t:notes[n]=['未特定','表内の引用です。読替えの前後や適用元の条項からは委任先を確定できませんでした。']
   continue
  proviso='。ただし、' in plain(before)
  quote=before.rfind('「')>before.rfind('」')
  if n in notes:continue
  if quote and re.search('」とあるのは',after) and '」' not in after.split('」とあるのは')[0]:
   out[n][6]=[];brief.pop(n,None);notes[n]=['読替前','読替え前の引用です。読替え後の文言と適用元を確認してください。'];continue
  candidates=index[key]
  exact={};related={};tech={}
  for dest,(explicit,word,subject,letter,tail,read,cite,line) in candidates.items():
   if letter and letter!=sub:continue
   if tail.startswith('ただし書') and not proviso or tail.startswith('本文') and proviso:continue
   if read and re.search('技術的(?:な)?読替えは、?$',before) and line.lstrip('0123456789 ').startswith(cite):tech[dest]=cite
   if explicit and word==w and (subject==desc or subject and desc and (subject.startswith(desc) or desc.startswith(subject))):
    if counts[sig]==1 and not quote and desc and subject:exact[dest]=cite
   if dest in map(tuple,ts) and (not explicit or word==w and (not desc or not subject or subject.startswith(desc) or desc.startswith(subject))):related[dest]=cite
  if n<437:continue
  # The corresponding line may specify both a category and a generic pronoun.
  for dest,(explicit,word,subject,letter,tail,read,cite,line) in candidates.items():
   if quote or letter and letter!=sub or word!=w or not explicit or counts[sig]!=1:continue
   if tail.startswith('ただし書') and not proviso or tail.startswith('本文') and proviso:continue
   if desc=='もの' and len(subject)>1 and subject!='もの' and re.search(re.escape(subject)+r'(?:として|のうち|その他の?|で|であって|に準ずるものとして)$',before):
    exact[dest]=cite
   if desc and desc!='もの' and w+'で定める'+desc in line and line.count(w+'で定める')>1 and line.lstrip(' 0123456789').startswith(cite) and len(list(ref.finditer(line)))==1:
    exact[dest]=cite
  if not exact and tech and len(tech)==1:exact=tech
  if exact and len(exact)<=12:
   out[n][6]=list(exact);brief[n]=['引用・語句一致' if exact is not tech else '読替規定候補',list(exact.values())]
  elif ts:
   if k in ('417AC0000000086','417CO0000000364') and all(a in ('417CO0000000364','418M60000010012') and blocks[a][j]['num'] in ('第1条','第2条','第221条','第225条','第226条','第227条','第228条','第229条','第230条') for a,j,h in ts):continue
   out[n][6]=list(related)
   if related:brief[n]=['関連条文',list(related.values())]
   else:brief.pop(n,None)
 apply(target,out,notes,brief)
 # A new machine suggestion is not a publication decision. Hold it out of both
 # navigation directions and of any derived path until the receiving text is checked.
 pending=json.loads((data.parent.parent/'law-viewer/pending-links.json').read_text())
 for number,held in pending.items():
  n=int(number)
  assert n in brief and n not in notes
  rows=out[n][6]
  assert all(tuple(z) in set(map(tuple,rows)) for z in held)
  keep=[i for i,d in enumerate(rows) if list(d) not in held]
  out[n][6]=[rows[i] for i in keep]
  if keep:brief[n][1]=[brief[n][1][i] for i in keep]
  else:
   brief.pop(n)
   notes[n]=['未特定','受け側に引用がありますが、委任事項との対応を確認できていないため表示を保留しています。']
 # Transfer a cross-reference only if the cited item has a unique, supported destination.
 lookup=defaultdict(list)
 for n,(sig,pre,post) in enumerate(coords):
  if out[n][7] or out[n][3]:continue
  key,letter,w,desc=sig
  lookup[key,letter,w].append(n)
 for n,((key,letter,w,desc),pre,post) in enumerate(coords):
  if out[n][6] or n in notes or out[n][7] or out[n][3]:continue
  k,num,p,it,rank=key
  z=re.search(r'(?<![法令則])((?:第[0-9]+条(?:の[0-9]+)*|前条|同条)?)(第([0-9]+)項|前項)?(?:第([0-9]+号(?:の[0-9]+)*)([ア-ン])?)?に規定する$',pre)
  if not z or not any([z[1],z[2],z[4]]) or z[1]=='同条':continue
  if z[1]=='前条' and out[n][1]==0:continue
  art=blocks[k][out[n][1]-1]['num'] if z[1]=='前条' else z[1] or num
  par=p-1 if z[2]=='前項' else int(z[3] or (1 if z[1] else p))
  matches=lookup[(k,art,par,z[4] or '',rank),z[5] or '',w]
  if len(matches)!=1:continue
  src=matches[0]
  if not out[src][6] or brief.get(src,[''])[0]!='引用・語句一致':continue
  if coords[src][0][-1]!=desc:continue
  out[n][6]=out[src][6]
  notes[n]=['既存規定の参照',art+'第'+str(par)+'項'+('第'+z[4] if z[4] else '')+'を参照する語句です。参照元と同じ候補を表示します。']
 dates={}
 for n,(sig,pre,post) in enumerate(coords):
  k,i,p,t,w,s,ts,u=out[n]
  if not u or t or '政令で定める日' not in s:continue
  title=next((v for j,v in reversed(list(headings[k].items())) if j<=i),'')
  if '法律第' not in title:continue
  ident=(title,blocks[k][i]['num'],p,sig[0][3],s)
  if notes.get(n,[''])[0]=='施行期日':dates[ident]=notes[n]
  elif ident in dates:notes[n]=dates[ident]
 for n,(k,i,p,t,w,s,ts,u) in enumerate(out):
  if ts:
   assert notes.get(n,[''])[0] not in ('未特定','包括委任')
   assert len(ts)==len(set(map(tuple,ts)))
   continue
  if n in notes:continue
  sig,pre,post=coords[n]
  key=sig[0]
  count=len(index[key])
  if u:
   reason='附則を本則と分けて照合しました。改正時点の個別命令の対応条文は未特定です。'
  elif '技術的読替' in s:
   reason='追加の技術的読替規定を特定できませんでした。準用される条文自体への引用は除いています。'
  elif count:
   reason=f'同じ条項・号を引用する箇所が{count}件ありますが、この委任事項との対応を特定できません。'
  else:
   reason='照合対象の本則で、同じ条項・号を直接引用する受け側の規定を機械抽出できませんでした。'
  notes[n]=['未特定',reason]
 return pattern

def apply(T,out,notes,brief):
 def setrow(n,detail,*dest,status='対応条文'):
  out[n][6]=list(dest)
  notes[n]=[status,detail]
  brief.pop(n,None)
 order='340CO0000000321';disc='348M50000040005';aud='332M50000040012';internal='419M60000002062'
 setrow(557,'有価証券届出書の提出様式。発行者の区分に応じて各号を参照。',T(disc,8))
 setrow(559,'発行価格等の記載を省略できる場合及び対象事項は、ただし書を受ける第9条に規定。',T(disc,9))
 for n in (633,634):setrow(n,'有価証券報告書の提出及び記載様式。提出期限の延長や提出免除の承認手続は別条です。',T(disc,15,1))
 setrow(635,'提出期限内に提出できない場合の承認申請。',T(disc,'15-2'))
 setrow(639,'第24条第1項ただし書の承認申請。本文の提出期限延長とは別の手続です。',T(disc,'15-3'))
 for n,h in [(656,4),(660,5),(662,5)]:setrow(n,'第24条第5項により読み替えて準用する同条第1項第4号の規定。',T(order,'4-2',h),status='読替後')
 for n in (694,695,696):setrow(n,'確認書について準用する規定の技術的読替え。法第24条の4の3の各項に対応。',T(order,'4-2-6',n-693))
 setrow(698,'内部統制報告書の様式・作成方法及び記載事項。',T(internal,1,1),T(internal,4))
 setrow(699,'財務報告が適正に作成されるための体制の定義。',T(internal,3))
 setrow(700,'評価基準、評価結果の記載様式及び基準日を参照。',T(internal,1,1),T(internal,4),T(internal,5))
 for n,k in [(1126,'419M60000012003'),(4735,'503M60000012004'),(4875,'416M60000012002')]:
  setrow(n,'保証金に関する共同命令。権利の実行等の手続ごとに規則の各条を参照。',T(k,'*'),status='対応規則')
 setrow(1713,'基金の財務・会計。経理原則から会計規程まで第5条～第22条を参照。',T('410M50000040125',5),T('410M50000040125',22),status='対応範囲')
 margin='328M50000040075'
 setrow(2004,'対象取引と有価証券の時価に乗ずる率。',T(margin,2))
 setrow(2005,'保証金の額、預託方法及び金銭の額の計算。',*[T(margin,i) for i in (3,4,5)])
 setrow(2006,'保証金に代用できる有価証券及びその代用価格。',T(margin,6))
 setrow(2292,'法令違反行為者の氏名等を公表する方法。',T('426M60000002008',1))
 setrow(2293,'財務諸表、連結財務諸表、中間財務諸表の作成規則。対象書類・業種により他の規定もあります。',*[T(k,1) for k in ['338M50000040059','351M50000040028','352M50000040038']],status='対応例')
 setrow(2294,'監査証明を要する特定発行者の範囲。',T(order,35,1))
 for n,k,num,text in [(2295,aud,1,'財務計算に関する書類'),(2297,aud,'1-2','外国監査法人等の証明'),(2300,aud,'1-3','監査証明を要しない場合の承認'),(2302,internal,9,'内部統制報告書に係る外国監査法人等の証明'),(2305,internal,10,'内部統制監査の免除の承認'),(2306,internal,'10-2','内部統制監査の免除に係る規模基準'),(2310,aud,7,'法令違反等事実の通知'),(2313,aud,9,'当局への意見の申出')]:
  setrow(n,text+'に関する規定。',T(k,num))
 for n in (2298,2303):setrow(n,'公認会計士法第34条の35第1項ただし書を参照する規定です。同法側の府令は未特定です。',status='未特定')
 setrow(2308,'監査人の特別の利害関係。財務諸表と内部統制報告書で適用する府令が異なります。',T(aud,2),T(internal,11))
 setrow(2309,'監査証明の基準と手続。財務諸表等と内部統制報告書の別に参照。',T(aud,3),T(aud,4),T(internal,1,2),T(internal,6),T(internal,7))
 for n in (2311,2314,2315):setrow(n,'法第193条の3各項に共通する情報通信技術を利用した通知方法。',T(aud,8))
 for n in (2343,3625):setrow(n,'会社法第955条第1項を介した電子公告調査の記録事項。',T('J',13,2),status='既存規定の参照')
 setrow(3459,'銀行持株会社と子会社等の自己資本の充実度に応じた区分。',T('412M50000042039',3,1))
 privacy='415CO0000000507'
 setrow(4264,'個人識別符号に該当する文字、番号、記号その他の符号。',T(privacy,1,1))
 for n in (4266,4267,4271,4269,4270,4273):
  h=1 if n in (4266,4267,4271) else 2
  setrow(n,'第2条第8項'+('第5号の特別の機関は警察庁。' if h==1 else '第7号の特別の機関は検察庁。'),T(privacy,3,h),status='対応条文' if n in (4271,4273) else '既存規定の参照')
 for n in (4268,4272):setrow(n,'第6号の施設等機関。施行令第3条は第5号と第7号を指定しており、第6号の指定は確認できません。',status='未特定')
 setrow(4439,'本邦に含める附属の島の範囲。',T('325M50000442001',0))
 for n in (5420,5421,5449):
  ds=[T('410M50000040029',24 if n==5449 else 1,1 if n==5420 else 2)]
  if n==5421:ds.append(('410M50000400008',9,1))
  setrow(n,'支払等又は報告の対象に応じて所管省令を確認。確認できた規定を表示します。',*ds,status='対応例')
 setrow(5512,'施行令第2条の業務に関連するものの範囲。',T('506M60000002090',0,1))
 setrow(5513,'施行令第14条第3号による勧誘方針の閲覧方法。',T('506M60000002102',0,1))
 setrow(5514,'施行令第14条第3号イの小規模事業者等に係る例外。',T('506M60000002102',0,2))
 setrow(5727,'外国為替取引等取扱業者の遵守基準。',T('505M60000440001',1),T('505M60000440001',2))
 setrow(5728,'輸出者等遵守基準。特定重要貨物等輸出者等、個人に関する特則も参照。',*[T('421M60000400060',i) for i in (1,2,3)])
 fund='410M50000040125'
 for n,h in [(1690,1),(1692,2)]:setrow(n,'業務範囲を限定する場合の顧客資産。対象有価証券関連取引と対象商品デリバティブ取引を区別。',T(fund,'1-6',h))
 setrow(1714,'清算時における基金の残余財産の帰属。',T(fund,'22-2'))
 setrow(2289,'第187条に基づく参考人・鑑定人の旅費等。基金に関する規定も併記。',T('419M60000002052',366),T(fund,23))
 setrow(706,'同条第1項の財務報告に係る体制を参照。',T(internal,3),status='既存規定の参照')
 for n,h in [(1691,1),(1693,1),(1694,2)]:
  setrow(n,'法第79条の27第%d項の規定を参照。'%h,*out[1684+h][6],status='既存規定の参照')
 # Distinguish table row numbers from the receiving paragraph numbers (including skipped items).
 goods='403M50000400049'
 for start,series,title in [
  (5454,[(15,2),('15-2',1),('15-3',1)]+list(zip(range(16,29),[5,7,6,5,2,4,6,3,3,5,1,6,1])),'外国為替令別表'),
  (5690,[(1,1),(2,3),('2-2',2)]+[(j,1) for j in range(3,13)]+[(13,8),(14,1),('14-2',1)],'輸出貿易管理令別表第一')]:
  n=start
  for row,(num,count) in zip(['2','3','3の2']+list(map(str,range(4,17))),series):
   for h in range(1,count+1):
    assert out[n][3] and out[n][4]=='経済産業省令'
    setrow(n,title+'の'+row+'の項に対応する貨物等省令の規定。',T(goods,num,h),status='対応条文' if n!=5713 else '委任先候補')
    n+=1
  assert n in (5512,5716)
 rule='418M60000010012';acc='418M60000010013'
 for n,i in [(3849,10),(3946,65)]:
  setrow(n,'参考書類の記載事項。書面交付と電磁的方法による議決権行使に共通する規定。',T(rule,i))
 for n,i in [(3850,11),(3851,11),(3947,66),(3948,66),(4081,155),(4082,155),(4123,174),(4124,174)]:
  setrow(n,'議決権行使書面の記載事項。電磁的方法により提供する場合を含みます。',T(rule,i))
 for n in [3955,3956,3961,3962]:
  setrow(n,'前項の閲覧・謄写に係る電磁的記録の表示方法。施行規則第226条第%d号を参照。'%(15 if n<3960 else 16),T(rule,226),status='既存規定の参照')
 for n,i in [(4005,'110-4'),(4015,112)]:setrow(n,'監査委員等の職務の執行に必要な事項。',T(rule,i))
 for n,i in [(4059,134),(4077,152)]:setrow(n,'総資産額の算定方法。',T(rule,i))
 for n in (4102,4103):setrow(n,'解散時の財産目録と清算開始時の貸借対照表。',T(rule,160),T(rule,161))
 for n in (4021,4089,4041,4042,4043):setrow(n,'会計帳簿の作成及び資本金・準備金の計上の通則。具体的な算定は同編の各規定も参照。',T(acc,4),status='対応範囲')
 for n in (4026,4027,4033,4039):setrow(n,'計算関係書類の監査に関する共通規定。機関設計に応じた監査報告の規定が続きます。',T(acc,121),status='対応範囲')
 setrow(3991,'事業報告と計算関係書類の別、会計監査人の有無に応じて参照。',T(rule,129),T(acc,122),T(acc,127),status='対応範囲')
 setrow(3993,'会計限定監査役による計算関係書類の監査報告。',T(acc,122))
 setrow(3999,'会計監査人の会計監査報告の内容。',T(acc,126))
 setrow(4032,'臨時計算書類の対象期間と作成。',T(acc,60))
 setrow(4034,'臨時計算書類の株主総会承認の特則。',T(acc,135))
 setrow(4037,'連結計算書類の種類及び作成の基本規定。',T(acc,61))
 for n,num in [(4208,4),(4210,4),(4218,11),(4220,13),(4223,13)]:
  setrow(n,'会社法施行規則第221条から電子公告規則への委任。',T(rule,221),T('J',num,4 if n==4223 else 0),status='再委任先を併記')
 setrow(4209,'電子公告調査機関の登録手数料の額。',T('417CO0000000364',3))
 setrow(4213,'法務大臣への報告方法及び変更時の手続。',T('J',6,2),T('J',6,3),T('J',6,4))
 setrow(4221,'調査記録に準ずるもの。',T('J',13,1))
 setrow(4222,'電子公告調査に関する記録事項。',T('J',13,2))
 setrow(4226,'会社法第955条第1項の記録事項を参照。',T('J',13,2),status='既存規定の参照')
 business='419M60000002052'
 setrow(1164,'第33条の8第1項で読み替える第33条の3第1項の登録申請書記載事項。変更届の手続とは区別。',T(business,'44-2'),status='読替後')
 setrow(2846,'外国会社である最終指定親会社の事業報告書の提出に係る承認申請。',T(business,'208-24',1),status='読替後')
 setrow(665,'施行令第4条の2第3項～第5項は読替え後の額・有価証券・人数を定める規定であり、追加の技術的読替え自体は未特定です。',status='未特定')
 setrow(2337,'委員会に委任される第9号の権限。',T(order,38,12))
 setrow(2338,'取引等の公正の確保に係る証券取引等監視委員会への委任。',T(order,'38-2'))
 setrow(2339,'金融庁長官から財務局長等への委任は業務別に第39条から第43条の11まで。代表的な条文を表示。',T(order,39),T(order,42),T(order,'43-11'),status='対応例')
 setrow(2340,'委員会から財務局長等への権限委任。',*[T(order,i) for i in [44,'44-2','44-3','44-4','44-4-2','44-5']])
 for n,k,num in [(3622,'357CO0000000040','17-2'),(5313,'358CO0000000181',6)]:
  setrow(n,'金融庁長官から財務局長等への委任。',T(k,num))
 setrow(4381,'個人情報保護委員会から事業所管大臣への委任。',T(privacy,34))
 setrow(4382,'委任した権限の行使結果の報告。',T(privacy,35))
 for n in (4383,4384):setrow(n,'事業所管大臣から地方支分部局等への委任。',T(privacy,36))
 setrow(4386,'金融庁長官から証券取引等監視委員会への委任。',T(privacy,37,1))
 setrow(4387,'金融庁長官から財務局長等への委任。',T(privacy,38))
 setrow(4388,'証券取引等監視委員会からの再委任。',T(privacy,37,2))
 setrow(4610,'外国為替令における委任。所管事項に応じ他の命令も確認してください。',T('355CO0000000260',25),status='対応例')
 service='412CO0000000484'
 for n in (4812,4813):setrow(n,'第137条第2項第1号及び第2号の取引の公正の確保に関する規定。',T(service,45,1))
 setrow(4815,'金融庁長官から証券取引等監視委員会への委任。',T(service,46))
 setrow(4816,'金融サービス仲介業者・認定協会に関する財務局長等への委任。',T(service,47),T(service,48))
 setrow(4817,'証券取引等監視委員会から財務局長等への再委任。',T(service,49))
 setrow(4998,'信託会社、主要株主、委託先、同一の会社集団に属する者、信託契約代理店に係る権限委任。',*[T('416CO0000000427',i) for i in range(20,25)])
 for n,what in [(97,'登録簿の記載事項'),(100,'資金移動業に係る債務の履行の完了等'),(190,'電子決済手段等取引業に係る債務の履行の完了等')]:
  notes[n]=['読替後',what+'。読替表を適用した後の規定を参照。']
 for nums,detail in [
  ([44],'前払式支払手段の発行時の情報提供及び利用者保護措置。'),
  ([63],'払戻しの公告及び保有者への情報提供の方法。'),
  ([68,144,191,225,266,290],'情報管理、個人情報の安全管理、非公開情報の取扱い等を各業態の規定で確認。'),
  ([69,145,192,226,267,288],'委託先の選定、管理等の業務委託に関する措置。'),
  ([107],'当初の認可申請は第9条の2、変更認可の申請は第9条の4第1項。'),
  ([115],'未達債務の算出方法。権利実行費用の計算とは区別。'),
  ([146,193,231,268,269],'利用者への説明、情報提供等の保護措置。取扱業務に応じて複数の条文が適用されます。'),
  ([205,244,273],'業務に関する帳簿書類の種類、記載事項等。'),
  ([232],'暗号資産信用取引に係る措置。'),
  ([248,249],'前項の報告書に添付する書類。対象となる報告書の種類に注意。'),
  ([317],'事前の意見聴取と結果書類の作成に関する手続。')]:
  for n in nums:notes[n]=['対応範囲',detail]
 sec='420M60000002078';otc='424M60000002048';bench='427M60000002039';edinet='414M60000002045'
 for n,num,h,what in [
  (1005,4,2,'特定証券情報における発行者情報の参照'),(1009,5,2,'訂正特定証券情報の提供・公表'),
  (1014,7,4,'発行者情報に係る本文の特例'),(1015,7,4,'各号の区分ごとの期間'),(1016,7,5,'発行者情報に係るただし書の例外'),
  (1018,8,2,'発行者情報の提供・公表'),(1019,9,1,'訂正発行者情報の提供・公表'),
  (1025,15,1,'投資判断に重要な影響を及ぼす事実'),(1026,16,1,'外国証券情報に係るただし書の例外'),(1027,17,1,'外国証券情報の提供・公表')]:
  setrow(n,what+'に関する規定。',T(sec,num,h))
 for n,num in [(1960,4),(1967,8),(1970,10)]:
  setrow(n,'取引情報の記録作成と保存。記録事項は同条第1項、作成・保存の方法は第2項以下。',T(otc,num))
  setrow(n+1,'記録を作成する事項。',T(otc,num,1))
  setrow(n+2,'保存した取引情報の報告手続。',T(otc,num+1))
 setrow(1963,'取引の状況を明らかにする必要がある取引と除外対象。',T(otc,6))
 setrow(1964,'取引の状況等を勘案して定める取引。',T(otc,'6-2'))
 for n,num,what in [(1980,15,'兼業の承認申請'),(1981,16,'兼業業務廃止の届出'),(1982,17,'取引情報蓄積業務の一部委託の承認申請')]:
  setrow(n,what+'の手続。',T(otc,num))
 for n,num,what in [(1989,2,'外国の行政機関等による監督に係る特例'),(1994,6,'変更の届出'),(1995,7,'業務規程の認可申請に添付する書類'),(1998,11,'特定金融指標算出業務に係る事前届出'),(2908,8,'外国の算出者の業務規程に係る承認申請')]:
  setrow(n,what+'に関する規定。',T(bench,num),status='対応範囲' if n==1995 else '対応条文')
 for n,num,h,what in [(2775,1,1,'電子開示手続等'),(2776,2,1,'事前の届出'),(2777,2,4,'定款等の定期提出'),(2779,3,1,'磁気ディスク提出の承認申請'),(2780,3,1,'承認申請書の記載事項'),(2781,4,1,'磁気ディスクによる手続'),(2986,9,1,'承認等の権限の委任先'),(2987,9,1,'承認等の権限の委任先')]:
  setrow(n,what+'に関する規定。',T(edinet,num,h))
 setrow(577,'外国会社届出書の提出手続。企業内容等及び特定有価証券の各開示府令を参照。',T(disc,'9-7',1),T('405M50000040022','11-5',1))
 for n in [2993]:
  setrow(n,'権限の対象となる書類と業務に応じ、各府令が財務局長等を指定。',*out[n][6],status='対応範囲')
 setrow(3005,'顧客に準ずる者の範囲。信託の受益者に係る適用除外も参照。',T('420CO0000000020',5,1))
 setrow(5569,'他の会社等の総株主等の共同の利益を損なうおそれがないと認められる貸付け。',T('358M50000040040',1,1))
 for n,p,subject in [(470,2,'有価証券を発行し、又は発行しようとする者'),(471,3,'権利の種類ごとに発行者とみなされる者'),(472,4,'有価証券が発行されたものとみなされる時')]:
  setrow(n,subject+'の区分。',T('405M50000040014',14,p))
 setrow(640,'第24条第1項ただし書の資産の額。会社と準用対象を区別。',T(order,'3-6',1),T(order,'4-11',1))
 setrow(791,'買付けの価格に準ずるもの。発行者自身による公開買付けの準用規定は別条。',T(order,8,2))
 for n,p in [(840,1),(841,2)]:
  setrow(n,'公開買付届出書から記載する事項。' if p==1 else '公益又は投資者保護のために必要な追加事項。',T('402M50000040038',24,p))
 for n,p in [(3024,1),(3027,2)]:setrow(n,'取引記録等の作成義務から除かれる取引又は特定受任行為の代理等。',T('420CO0000000020',15,p))
 setrow(3410,'銀行持株会社又は子会社の営む業務に従属する業務。',T('357M50000040010','34-16',2))
 setrow(3478,'銀行代理業に関する顧客保護の例外。準用先に固有の規定は除外。',T('357M50000040010','34-51',1))
 setrow(4483,'非居住者との間の預金契約の範囲。同条第6項の用語定義ではなく第3項で指定。',T('355CO0000000260','11-2',3))
 setrow(4527,'対内直接投資等に該当する貸付けに係る金額。',T('355CO0000000261',2,14))
 setrow(4545,'該当する条約その他の国際約束。',T('355CO0000000261',4,6))
 setrow(5452,'換算方法。取引等、報告書の作成、提出要否の判断の区分別に財務省令を参照。',T('355M50000040044',27),T('410M50000040029',35),T('410M50000040029',36),status='対応例')
 setrow(5570,'会社等の経営を支配する会社等の範囲。',T('358M50000040040',1,2))
 for n in (5571,5572):setrow(n,'第6号ロ・ハに共通する議決権割合。',T('358M50000040040',1,5))

 setrow(4030,'貸借対照表及び損益計算書の公告に関する事項。',T(acc,136))

 setrow(2977,'第39条第2項の権限を対象書類・監査業務の別に指定。',T(disc,25,1),T('347M50000040026',19,1),T('405M50000040022',34,1),T(aud,10,1),T(internal,22,1),status='対応範囲')
 for n,h,what in [(1476,1,'契約に定める事項'),(1477,2,'届出事項のうち変更対象となる事項'),(1478,3,'契約書の写しの提出方法・期間'),(1479,1,'前項で契約に定めることを求めた事項'),(1480,7,'契約変更後の契約書の写しの提出')]:
  setrow(n,what+'に関する規定。',T(business,'239-2',h))
