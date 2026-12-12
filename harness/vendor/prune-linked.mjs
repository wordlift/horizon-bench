/**
 * VENDORED from the lookup of a sales assistant in production (copied 12 Dec 2026). The comments were rewritten,
 * and the CRM vendor's name was replaced by `crm` in the kind names and in the record-number pattern (which never
 * matches a sandbox record). Nothing else was changed: on the benchmark's records it returns what production returns. The benchmark's memory arms prune linked records with this function, so that
 * what an arm returns is what production returns, not a copy written for the test.
 *
 * The rule: a linked record stays in the automatic lookup only when
 *   - the question names it, or
 *   - the question asks for its kind about an entity it names (ASKED_KINDS: "the contact on D808"), or
 *   - it is the required context of an entity the question names (REQUIRED_CONTEXT, explicit by type),
 * at most LINKED_PER_ENTITY per entity. An ended record (superseded, withdrawn, corrected, forgotten) is never kept
 * unless the question asks about history. What is left out is counted on the entity (alsoLinked), never hidden.
 *
 * The kinds (crm:deals, gs1:Offer, ...) are the class names of the production graph. harness/tools.mjs maps the
 * sandbox classes to them (PRUNE_TYPES).
 */
export const LINKED_PER_ENTITY=2;
export const REQUIRED_CONTEXT=[
  {id:'current-offer',about:['wcom:CatalogueCard','gs1:Product'],keep:['gs1:Offer','gs1:PriceSpecification'],why:'the current price of a product the question names'},
  {id:'newest-scorecard',about:['crm:deals'],keep:['qual:QualificationAssessment'],why:"a deal's newest scorecard"},
  {id:'rep-goal',about:['smem:SalesRep'],keep:['wfin:RepGoal'],why:"a rep's goal"},
];
export const ASKED_KINDS=[
  {id:'contact',words:/(?<![\p{L}\p{N}])(contacts?|contatt[oi]|referent[ei])(?![\p{L}\p{N}])/iu,keep:['crm:contacts']},
  {id:'company',words:/(?<![\p{L}\p{N}])(compan(y|ies)|aziend[ae]|societ[àa])(?![\p{L}\p{N}])/iu,keep:['crm:companies']},
  {id:'release',words:/(?<![\p{L}\p{N}])(releases?|rilasci?|listino)(?![\p{L}\p{N}])/iu,keep:['wcom:CatalogueRelease']},
  {id:'scorecard',words:/(?<![\p{L}\p{N}])(scorecards?|qualification|qualifica(zione)?)(?![\p{L}\p{N}])/iu,keep:['qual:QualificationAssessment']},
  {id:'invoice',words:/(?<![\p{L}\p{N}])(invoices?|fattur[ae])(?![\p{L}\p{N}])/iu,keep:['crm:invoices']},
  {id:'meeting',words:/(?<![\p{L}\p{N}])(meetings?|calls?|riunion[ei]|incontr[oi])(?![\p{L}\p{N}])/iu,keep:['crm:meetings']},
];
const HISTORY=/(?<![\p{L}\p{N}])(history|historic|previous(ly)?|earlier|old(er)?|former|superseded|changed?|changes|revisions?|used to|storico|storia|precedent[ei]|vecchi[oa]?|cambiat[oa]|modificat[oa])(?![\p{L}\p{N}])/iu;
const ENDED_STATUS=/superseded|withdrawn|forgotten|former|replaced|retracted|deprecated|redacted|closed|invalidated/i;
const RECORD_NUMBER=/^tag:wordlift\.io,2026:crm\/\d+\/[a-z_]+\/(\d+)$/;
export const asksHistory=(question)=>HISTORY.test(String(question));
export const isEnded=(l)=>l?.ended===true||ENDED_STATUS.test(String(l?.status??''));
function namesIn(text,form){
  const t=fold(text),f=fold(String(form??'').trim());
  if(!(f.length>=3||isIdLike(f)))return false;
  for(let i=t.indexOf(f);i>=0;i=t.indexOf(f,i+1))if(!isWord(t[i-1])&&!isWord(t[i+f.length]))return true;
  return false;
}
export function namedByQuestion(question,record,{askedIris=new Set(),forms=[]}={}){
  if(askedIris.has(record.iri))return true;
  const all=[record.name,...(record.names??[]),...(record.aliases??[]),...forms].filter(Boolean);
  if(all.some(f=>namesIn(question,f)))return true;
  const ids=new Set(idTokens(question).map(fold));
  if(idTokens([...all,record.cite??''].join(' ')).some(t=>ids.has(fold(t))))return true;
  const n=RECORD_NUMBER.exec(String(record.iri??''))?.[1];
  return Boolean(n&&new RegExp(`(^|[^\\p{L}\\p{N}])${n}([^\\p{L}\\p{N}]|$)`,'u').test(String(question)));
}
export function pruneLinked(entities,{question,askedIris=[],formsOf=()=>[],max=LINKED_PER_ENTITY,askWith='sales_entity'}={}){
  const asked=new Set(askedIris),history=asksHistory(question);
  const named=(r)=>namedByQuestion(question,r,{askedIris:asked,forms:formsOf(r.iri)});
  return entities.map(e=>{
    const all=e.linked??[],kept=[],used=new Set();
    const usable=all.filter(l=>history||!isEnded(l));
    for(const l of usable)if(kept.length<max&&!used.has(l.iri)&&named(l)){kept.push({...l,keptFor:'question'});used.add(l.iri);}
    const ofKind=(kinds)=>(x)=>!used.has(x.iri)&&kinds.some(t=>(x.types??[]).includes(t));
    if(named(e))for(const k of ASKED_KINDS){
      if(!k.words.test(String(question)))continue;
      for(const l of usable.filter(ofKind(k.keep)))if(kept.length<max){kept.push({...l,keptFor:k.id});used.add(l.iri);}
    }
    if(named(e))for(const rc of REQUIRED_CONTEXT){
      if(kept.length>=max||!rc.about.some(t=>(e.types??[]).includes(t)))continue;
      // Required context is the current record only, even when the question asks about history.
      const l=all.find(x=>ofKind(rc.keep)(x)&&!isEnded(x));
      if(l){kept.push({...l,keptFor:rc.id});used.add(l.iri);}
    }
    const total=Math.max(e.linkedCounts?.total??0,all.length),more=total-kept.length;
    const ended=all.filter(l=>!used.has(l.iri)&&isEnded(l)).length;
    const {linkedCounts,...rest}=e;
    return {...rest,linked:kept,...(more>0&&{alsoLinked:`also linked: ${more}${e.linkedCounts?.more?'+':''} more${ended?` (${ended} superseded or closed)`:''}, not asked about (ask to see: ${askWith})`})};
  });
}

const isWord=(c)=>c!==undefined&&/[\p{L}\p{N}]/u.test(c);
const fold=(s)=>[...String(s)].map(c=>{const l=c.toLowerCase();return l.length===c.length?l:c;}).join('');
const isIdLike=(w)=>/\p{L}/u.test(w)&&/\p{N}/u.test(w);
export const idTokens=(text)=>[...new Set(String(text).match(/[\p{L}\p{N}]+/gu)??[])].filter(isIdLike);
