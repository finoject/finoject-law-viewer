"""One searchable, printable companion for each large single-page document."""
import json, os, re, subprocess, sys, tempfile
from pathlib import Path
site=Path(sys.argv[1]).resolve()
catalog=site/'data/reference.json'
data=json.loads(catalog.read_text())
css="""
@page {size:A4; margin:17mm 15mm}
body{font:10pt/1.6 "Noto Sans CJK JP","Hiragino Sans",sans-serif;overflow-wrap:anywhere}
h1{font-size:16pt}h2,h3{font-size:11pt;break-after:avoid}h2{margin-top:2em}
a{color:inherit;text-decoration:none}table{width:100%;border-collapse:collapse;table-layout:fixed}
td,th{border:1px solid #789;padding:3pt;font-size:8pt}tr{break-inside:avoid}
article .text div div{margin-left:.8em}.text .tbl{margin:0}
"""
for item in data['documents']:
    directory=site/'reference'/item['law_id']
    f=directory/'index.html'
    if f.stat().st_size<=2_000_000:continue
    html=f.read_text()
    pdf=directory/'full.pdf'
    text=html.split('<main>')[1].split('</main>')[0]
    text=re.sub(r'<details>.*?</details>|<a class="open".*?</a>','',text,flags=re.S)
    text=re.sub(r'<a href="#[^"]+">([^<]+)</a>',r'\1',text)
    text=text.replace('href="/','href="https://deck.finoject.com/')
    with tempfile.TemporaryDirectory() as tmp:
        src=Path(tmp)/'print.html'
        src.write_text('<!doctype html><html lang="ja"><meta charset="utf-8"><title>'+item['title']+
                       '｜finoject Financial Regulation Deck</title><style>'+css+'</style><body><p>finoject Financial Regulation Deck　'+item['html']+'</p>'+text+'</body></html>')
        subprocess.run([os.getenv('CHROME','google-chrome'),'--headless','--disable-gpu','--no-pdf-header-footer',
                        '--disable-extensions','--user-data-dir='+tmp+'/profile','--print-to-pdf='+str(pdf),src.as_uri()],check=True,timeout=150)
    assert 100000<pdf.stat().st_size<64_000_000
    check=subprocess.check_output(['pdftotext',str(pdf),'-']).decode()
    assert item['title'] in re.sub(r'\s+','',check) and len(check)>100000
    item['pdf']=item['html']+'full.pdf'
    f.write_text(html.replace('>全文JSON</a>','>全文JSON</a>　<a href="full.pdf">印刷用の全文PDF</a>'))
    print(item['law_id'],pdf.stat().st_size,len(check))
catalog.write_text(json.dumps(data,ensure_ascii=False,indent=2))
