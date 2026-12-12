/**
 * BM25 over a list of documents ({ id, text }): the ranker of the keyword-search arm. As it ran.
 */
const STOP=new Set('a an the for with of to and or by our that what is before more than one de del della di per con un una il la le lo gli i e da su'.split(' '));
const keyWords=s=>(String(s).toLowerCase().match(/[a-zà-ú0-9+()]+/g)||[])
  .filter(w=>w.length>2&&!STOP.has(w));

export function rankers(cards){
  const docs=cards.map((c,index)=>{
    const terms=keyWords(c.text),tf=new Map();
    for(const term of terms)tf.set(term,(tf.get(term)||0)+1);
    return {...c,index,terms,tf};
  });
  const n=docs.length,avg=docs.reduce((v,d)=>v+d.terms.length,0)/n;
  const df=new Map();
  for(const doc of docs)for(const t of doc.tf.keys())df.set(t,(df.get(t)||0)+1);
  const bm25=q=>{
    const query=[...new Set(keyWords(q))];
    return docs.map(doc=>{
      const score=query.reduce((total,t)=>{
        const f=doc.tf.get(t)||0;
        if(!f)return total;
        const count=df.get(t)||0;
        const idf=Math.log(1+(n-count+0.5)/(count+0.5));
        return total+idf*f*2.2/(f+1.2*(.25+.75*doc.terms.length/avg));
      },0);
      return {doc,score};
    }).filter(x=>x.score>0)
      .sort((a,b)=>b.score-a.score||a.doc.index-b.doc.index)
      .map(x=>x.doc);
  };
  return {bm25};
}
