// Render the original Japanese text in document order, independent of the
// viewer's numeric normalization. Only viewer blocks consume viewer IDs.
const assert = require('node:assert/strict');
const esc = x => String(x ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;');
const children = n => n.children || [];
const plain = n => typeof n==='string' ? n : children(n).map(plain).join('');
function renderLaw(raw, blocks, links) {
  const body = children(raw.law_full_text).find(n=>n.tag==='LawBody');
  const toc=[], chunks=[];
  let cursor=0, supplement=0, extra=0, extraIndex=0;
  const unnumbered=blocks.filter(b=>b.unnumbered);
  function render(n) {
    if (typeof n==='string') return esc(n);
    const t=n.tag, a=n.attr||{};
    const s=children(n).map(render).join('');
    if(t==='Fig'){
      if(!a.src)return '<a class="fig" href="'+esc(raw.source)+'">図・様式は原典を確認（添付先の指定なし）</a>';
      assert(/^\.\/pict\/[\w.-]+$/.test(a.src),a.src);
      const href='https://laws.e-gov.go.jp/api/2/attachment/'+raw.revision_id+'?src='+encodeURIComponent(a.src);
      return '<a class="fig" href="'+esc(href)+'">図・様式を開く（e-Gov '+esc(a.src.slice(7))+'）</a>';
    }
    if(t==='Table')return '<div class="tbl" tabindex="0"><table>'+s+'</table></div>';
    if(t==='TableRow'||t==='TableHeaderRow')return '<tr>'+s+'</tr>';
    if(t==='TableColumn'||t==='TableHeaderColumn'){
      const cell=t==='TableColumn'?'td':'th';
      return '<'+cell+['rowspan','colspan'].map(k=>Number(a[k])>1?' '+k+'="'+Number(a[k])+'"':'').join('')+'>'+s+'</'+cell+'>';
    }
    if(t==='Ruby'||t==='Rt'||t==='Sub'||t==='Sup')return '<'+t.toLowerCase()+'>'+s+'</'+t.toLowerCase()+'>';
    if(t==='Paragraph'||t==='Item'||/^Subitem\d+$/.test(t)||t==='List'||t==='Remarks')return '<div>'+s+'</div>';
    if(t==='Column'||t==='ParagraphNum'||/^(Item|Subitem\d+)Title$/.test(t))return s?s+'　':'';
    if(t==='ParagraphCaption')return '<b>'+s+'</b><br>';
    return s;
  }
  function unit(nodes, title, block) {
    const id=block?.key || 'supp-'+supplement+'-'+(++extra);
    const text=nodes.map(render).join('');
    chunks.push('<article id="'+id+'"><h3><a href="#'+id+'">'+title+'</a></h3><div class="text">'+text+'</div></article>');
    if(block) {
      chunks.push(links(block,cursor));
      cursor++;
    }
  }
  function walk(n) {
    const t=n.tag, kids=children(n);
    if(t==='LawTitle'||t==='TOC'||t==='SupplProvisionLabel')return;
    if(t==='EnactStatement'){chunks.push('<p>'+render(n)+'</p>');return}
    if(t==='SupplProvision'||/^(Part|Chapter|Section|Subsection|Division)Title$/.test(t)){
      let title=plain(n);
      if(t==='SupplProvision'){
        supplement++; extra=0;
        title=plain(kids.find(c=>c.tag==='SupplProvisionLabel')||{})||'附則';
        if(n.attr?.AmendLawNum)title+='（'+n.attr.AmendLawNum+'）';
      }
      const key='h-'+chunks.length;
      if(t==='PartTitle'||t==='ChapterTitle'||(t==='SupplProvision'&&supplement===1))
        toc.push('<a href="#'+key+'">'+esc(title)+'</a>');
      chunks.push('<h2 id="'+key+'">'+esc(title)+'</h2>');
      if(t!=='SupplProvision')return;
    }
    if(t==='MainProvision' && kids.every(c=>c.tag==='Paragraph') && kids.length){
      unit(kids,'本則',blocks[cursor]);return;
    }
    if(t==='Paragraph'){
      assert(supplement>0);
      const first=extra===0;
      const block=first?unnumbered[extraIndex]:null;
      if(block)chunks.push('<span id="'+block.key+'"></span>');
      unit([n],n.attr?.Num?'附則第'+esc(n.attr.Num)+'項':'附則',null);
      if(block)chunks.push(links(block,blocks.length-unnumbered.length+extraIndex++));
      return;
    }
    if(t==='Article'||/^(SupplProvision)?Appdx/.test(t)){
      const b=blocks[cursor];assert(b,raw.law_id+' '+cursor);
      const heading=c=>c.tag==='ArticleCaption'||c.tag==='ArticleTitle'||/Appdx\w*Title$/.test(c.tag);
      const title=kids.filter(heading).map(render).join('　')||esc(b.num);
      unit(kids.filter(c=>!heading(c)),title,b);return;
    }
    assert(['LawBody','MainProvision','SupplProvision','Part','Chapter','Section','Subsection','Division'].includes(t),t);
    kids.forEach(walk);
  }
  walk(body);
  assert.equal(extraIndex,unnumbered.length,raw.law_id);
  assert.equal(cursor+extraIndex,blocks.length,raw.law_id);
  return (toc.length?'<details><summary>目次</summary><nav>'+toc.join('')+'</nav></details>':'')+chunks.join('');
}
module.exports={renderLaw,esc};
