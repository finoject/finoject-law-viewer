"""Compare every source string in order, including unnumbered supplements and cells."""
from pathlib import Path
from urllib.parse import urlsplit
from html import unescape
from xml.etree import ElementTree as ET
import json, re, sys
root=Path(sys.argv[1])
base='https://deck.finoject.com/'
def read(rel): return (root/rel).read_text(encoding='utf8')
def load(rel): return json.loads(read(rel))
def compact(s): return re.sub(r'\s+', '', s)
def content(node):
    if isinstance(node,str):
        yield node
    elif node['tag'] not in ('TOC','LawTitle'):
        for child in node.get('children',[]): yield from content(child)
def count(node,tag):
    if isinstance(node,str) or node['tag']=='TOC': return 0
    return int(node['tag']==tag)+sum(count(c,tag)for c in node.get('children',[]))
catalog=load('data/reference.json')['documents']
sources={f.stem for f in (root/'data/source').glob('*.json')}
primary={x['law_id'] for x in load('data/index.json')['laws']}
assert {r['law_id']for r in catalog}==sources|primary
pages=[e.text for e in ET.parse(root/'sitemap-reference.xml').iter() if e.tag.endswith('}loc')]
assert set(pages)=={base+'reference/'}|{r['html']for r in catalog}
assert len(pages)==len(catalog)+1
assert 'href="/reference/"' in read('index.html') and base+'sitemap-reference.xml' in read('robots.txt')
refs={};anchors={};total=articles=paragraphs=tables=figs=0
for url in pages:
    path=urlsplit(url).path
    page=read(path[1:]+'index.html')
    assert re.findall('<link rel="canonical" href="([^"]+)"',page)==[url]
    assert 'noindex' not in page and 'nosnippet' not in page and '⟦TBL' not in page
    schema=json.loads(re.search('<script type="application/ld\\+json">(.+?)</script>',page,re.S)[1])
    assert schema['url']==url
    ids=re.findall(' id="([^"]+)"',page)
    assert len(ids)==len(set(ids)),path
    anchors[path]=set(ids)
    refs[path]=[unescape(x) for x in re.findall('href="([^"]+)"',page)]
    if path=='/reference/':continue
    doc=next(r for r in catalog if r['html']==url)
    assert doc['json'].startswith(base+'data/') and doc['json'] in refs[path]
    source=load(doc['json'][len(base):])
    assert source['revision_id']==doc['revision_id']==schema['mainEntity']['version']
    assert source['law_id']==doc['law_id'] and path=='/reference/'+doc['law_id']+'/'
    if 'law_full_text'in source:
        tree=next(n for n in source['law_full_text']['children']if n['tag']=='LawBody')
        pieces=content(tree)
        articles+=count(tree,'Article')
        paragraphs+=sum(c['tag']=='Paragraph'for n in tree['children']if n['tag']=='SupplProvision' for c in n['children'])
        nt=count(tree,'Table')
        nf=count(tree,'Fig')
        assert nt==page.count('<table>') and nf==page.count('class="fig"'),path
        tables+=nt;figs+=nf
    else:
        pieces=(b['x']if b['t']=='h'else b['body']for b in source['blocks'])
    raw=re.sub(r'<details>.*?</details>|<a class="open".*?</a>','',page.split('<main>')[1].split('</main>')[0],flags=re.S)
    text=compact(unescape(re.sub('<[^>]*>','',raw)))
    cursor=0
    for piece in pieces:
        s=compact(piece)
        pos=text.find(s,cursor)
        assert pos>=0,(path,cursor,s[:64],text[cursor:cursor+65])
        cursor=pos+len(s)
        total+=len(s)
assert set(refs['/reference/'])>=set(refs)
for p,links in refs.items():
    for link in links:
        u=urlsplit(link)
        if u.scheme:
            assert u.scheme=='https'
            continue
        if u.fragment and u.fragment!='top':assert u.fragment in anchors[u.path or p],(p,link)
        if u.path.startswith('/reference/')and u.path.endswith('/'):assert u.path in refs
print(len(catalog),'documents',len(sources),'laws',articles,'articles',paragraphs,'supplementary paragraphs',tables,'tables',figs,'figures',total,'characters')
