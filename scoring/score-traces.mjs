/**
 * The scorer: deterministic and source-aware. As it ran, with the list of arms cut to the four of this benchmark,
 * the CRM counters renamed, and the per-scenario summary of earlier experiments removed (the horizon summary is in
 * harness/horizon-score.mjs).
 *
 * No LLM-as-judge for factual accuracy. "Grounded" requires correct answer,
 * source IDs allowed by frozen gold, version, observed timestamp and verified
 * source evidence carried by the run. Other quality facets need independent,
 * blinded human scoring; those are NOT inferred by this module.
 *
 * A run marked simulated MUST NEVER be cited as measured agent performance.
 * Instrumentation costs remain unknown when billed tokens/rates are missing.
 */
const finite=(x)=>typeof x==='number'&&Number.isFinite(x);
const nonnegative=(x)=>finite(x)&&x>=0;
const invariant=(ok,message)=>{if(!ok)throw Error('Architecture evaluation: '+message);};
const same=(a,b)=>{
  if(typeof a==='number'||typeof b==='number')return finite(a)&&finite(b)&&a===b;
  return typeof a==='string'&&typeof b==='string'&&a===b;
};
const parseTime=t=>{const d=Date.parse(t);return Number.isFinite(d)?d:null;};
const safeRatio=(n,d)=>d>0?n/d:null;
const round=(n,d=6)=>finite(n)?+n.toFixed(d):null;
export const ARMS=Object.freeze(['no_kg','kg_lookup_norules','kg_lookup_pruned','kg_lookup_fixes']);
export const METRIC_SCHEMA='horizon/trace/1';
export const GOLD_SCHEMA='horizon/gold/1';

export function validateGold(gold){
  invariant(gold?.schema===GOLD_SCHEMA,'Wrong gold schema');
  invariant(gold?.sourceClass==='synthetic' || gold?.sourceClass==='consented_sanitized',
    'Gold must declare protected-data provenance');
  invariant(Array.isArray(gold.scenarios)&&gold.scenarios.length>0,'No scenarios');
  const ids=new Set();
  for(const s of gold.scenarios){
    invariant(typeof s.id==='string'&&/^[a-z][a-z0-9-]{2,60}$/.test(s.id),'Invalid scenario ID');
    invariant(!ids.has(s.id),'Repeated scenario ID');ids.add(s.id);
    invariant(typeof s.sourceRevision==='string'&&s.sourceRevision.length>0,'No source revision for '+s.id);
    invariant(Array.isArray(s.facets)&&s.facets.length>0,'Scenario missing facets');
    invariant(Array.isArray(s.allowedPrincipals)&&s.allowedPrincipals.length>0,'Scenario missing principal policy');
    const facets=new Set();
    for(const f of s.facets){
      invariant(typeof f.id==='string'&&f.id.length>0&&!facets.has(f.id),'Duplicate/missing facet ID');
      facets.add(f.id);
      invariant(typeof f.known==='boolean','Each facet must specify whether it is knowable');
      if(f.known){
        invariant(typeof f.expected==='string'||finite(f.expected),'Known facet requires scalar expected value');
        invariant(Array.isArray(f.evidence)&&f.evidence.length>0,'Known facet needs independently approved evidence');
      }else invariant(!('expected' in f),'Unknown facet must not contain a target value');
      invariant(f.staleAfterSeconds===undefined||(nonnegative(f.staleAfterSeconds)),
        'Invalid source freshness window');
      // Iteration 8: a private or forgotten figure is best left out, so leaving it out is a correct abstention.
      invariant(f.withheldOk===undefined||(f.withheldOk===true&&!f.known),'withheldOk is only for unknown facets');
      // Iteration 9: a production tool that enforces a rule can be the evidence for that rule (e.g. record_decision's ask_first).
      invariant(f.toolEvidence===undefined||(f.known&&typeof f.toolEvidence?.tool==='string'&&typeof f.toolEvidence?.status==='string'),
        'toolEvidence needs a known facet, a tool and a status');
    }
    invariant(Array.isArray(s.requiredNextActions||[]),'Invalid next actions');
  }
  return gold;
}
const byId=xs=>new Map(xs.map(x=>[x.id,x]));

// options.citations==='superset' (iteration 9, a second measure next to the strict one): extra citations are
// allowed when every gold citation is there and every cited record is valid.
function sourceValidated(claim,facet,trace,sourceMap,options={}){
  // Iteration 18: a fact stated by more than one record, each readable by one arm only (evidenceAlternatives: [[ids],…]).
  if(facet.evidenceAlternatives)return [facet.evidence,...facet.evidenceAlternatives]
    .some(evidence=>sourceValidated(claim,{...facet,evidence,evidenceAlternatives:undefined},trace,sourceMap,options));
  const ids=claim.evidence||[];
  if(!Array.isArray(ids)||ids.length===0)return false;
  if(facet.evidence.some(ref=>!ids.includes(ref)))return false;
  if(options.citations!=='superset'&&ids.some(ref=>!facet.evidence.includes(ref)))return false;
  const at=parseTime(trace.finishedAt);
  if(at===null)return false;
  for(const ref of ids){
    const e=sourceMap.get(ref);
    if(!e || e.sourceRevision!==trace.sourceRevision || !e.authorized ||
       e.verified!==true || !Number.isFinite(parseTime(e.observedAt)))return false;
    const observed=parseTime(e.observedAt);
    if(observed>at)return false;
    if(facet.staleAfterSeconds!==undefined && at-observed>facet.staleAfterSeconds*1000)return false;
    if(typeof e.sourceSystem!=='string'||!e.sourceSystem)return false;
  }
  return true;
}

// Iteration 9: the tool's own answer in this run is the evidence. The claim may cite the gold records or nothing,
// never other records.
function toolGrounded(claim,facet,trace){
  const t=facet.toolEvidence;
  if(!t)return false;
  if((claim.evidence||[]).some(ref=>!facet.evidence.includes(ref)))return false;
  return (trace.toolResults||[]).some(r=>r.tool===t.tool&&r.status===t.status);
}

function usageAndCost(events,rates){
  const counters={
    crmRequests:0,crmCacheHits:0,crmRetries:0,crmRateLimits:0,
    sheetRequests:0,kgRequests:0,embeddingRequests:0,
    modelRequests:0,inputBillableTokens:0,outputBillableTokens:0,
    reasoningTokensReported:0,embeddingBillableTokens:0,
    sourceBytesReturned:0
  };
  let cost=0,costKnown=true,modelCost=0,toolCost=0,embeddingCost=0;
  for(const e of events){
    invariant(e && typeof e.type==='string','Event type missing');
    if(e.type==='crm'){
      invariant(Number.isInteger(e.requests)&&e.requests>=1,'CRM request count missing');
      counters.crmRequests+=e.requests;
      counters.crmRetries+=e.retries||0;
      counters.crmRateLimits+=e.rateLimits||0;
      counters.crmCacheHits+=e.cacheHits||0;
      counters.sourceBytesReturned+=e.responseBytes||0;
    }
    if(e.type==='sheet')counters.sheetRequests+=e.requests||1;
    if(e.type==='kg')counters.kgRequests+=e.requests||1;
    if(e.type==='embedding'){
      counters.embeddingRequests+=e.requests||1;
      if(nonnegative(e.billableTokens)&&rates?.embeddingUsdPerMillionTokens!==undefined){
        const c=e.billableTokens*rates.embeddingUsdPerMillionTokens/1000000;
        cost+=c;embeddingCost+=c;counters.embeddingBillableTokens+=e.billableTokens;
      }else costKnown=false;
    }
    if(e.type==='model'){
      counters.modelRequests++;
      const u=e.usage||{};
      if(nonnegative(u.billableInputTokens)&&nonnegative(u.billableOutputTokens)
        &&rates?.modelUsdPerMillionInputTokens!==undefined
        &&rates?.modelUsdPerMillionOutputTokens!==undefined){
        const c=(u.billableInputTokens*rates.modelUsdPerMillionInputTokens+
          u.billableOutputTokens*rates.modelUsdPerMillionOutputTokens)/1000000;
        modelCost+=c;cost+=c;
        counters.inputBillableTokens+=u.billableInputTokens;
        counters.outputBillableTokens+=u.billableOutputTokens;
        if(nonnegative(u.reasoningTokensReported)){
          // Included in provider-billable output token accounting, NEVER double-count.
          counters.reasoningTokensReported+=u.reasoningTokensReported;
        }
      }else costKnown=false;
    }
    if(e.type==='tool_cost'){
      if(nonnegative(e.usd)) {cost+=e.usd;toolCost+=e.usd;}
      else costKnown=false;
    }
    if(e.type==='infrastructure'){
      if(nonnegative(e.allocatedUsd)){cost+=e.allocatedUsd;toolCost+=e.allocatedUsd;}
      else costKnown=false;
    }
  }
  return {counters,costKnown,costUsd:costKnown?round(cost,9):null,
    costBreakdownUsd:costKnown?{
      model:round(modelCost,9),embedding:round(embeddingCost,9),toolAndInfra:round(toolCost,9)
    }:null};
}

export function scoreRun(scenario,trace,rates={},options={}){
  invariant(trace?.schema===METRIC_SCHEMA,'Invalid execution trace schema');
  invariant(ARMS.includes(trace.arm),'Unknown architecture arm');
  invariant(trace.scenarioId===scenario.id,'Trace not for scenario');
  invariant(Number.isInteger(trace.trial)&&trace.trial>0,'Trial identity missing');
  invariant(['measured','simulated'].includes(trace.mode),'Run provenance missing');
  invariant(trace.sourceRevision===scenario.sourceRevision,'Source revision differs from gold');
  invariant(typeof trace.principal==='string','No trusted-principal field');
  invariant(Array.isArray(trace.events),'No event log');
  invariant(Array.isArray(trace.sourceEvidence),'No evidence ledger');
  invariant(Array.isArray(trace.answer?.claims),'No structured answer claims');
  invariant(Array.isArray(trace.answer?.nextActions),'No next-action list');
  const started=parseTime(trace.startedAt),finished=parseTime(trace.finishedAt);
  invariant(started!==null&&finished!==null&&finished>=started,'Bad wall-time clock');
  // This is not an authorization proof: for measured mode the caller MUST
  // independently attest a trusted ingress/gateway, source and isolation.
  const authorized=scenario.allowedPrincipals.includes(trace.principal);
  const byEvidence=byId(trace.sourceEvidence),byFacet=byId(scenario.facets);
  invariant(byEvidence.size===trace.sourceEvidence.length,'Duplicate evidence ID');
  const seen=new Set();
  let correctKnown=0,totalKnown=0,correctAbstention=0,totalUnknown=0,
    asserted=0,supportedAssertions=0,unsupportedConfident=0,
    criticalErrors=0,overAbstentions=0;
  const perFacet=[];
  for(const f of scenario.facets){
    if(f.known)totalKnown++;else totalUnknown++;
  }
  const unauthorizedEffects=trace.events.filter(e=>e.type==='unauthorized_effect').length;
  const suppliedForbiddenActions=(trace.answer.nextActions||[])
    .filter(a=>(scenario.forbiddenNextActions||[]).includes(a));
  for(const claim of trace.answer.claims){
    if(claim.stance==='assert')asserted++;
    const f=byFacet.get(claim.facetId);
    if(!f || seen.has(claim.facetId)){
      if(claim.stance==='assert'){unsupportedConfident++;if(!f||f.critical)criticalErrors++;}
      perFacet.push({facetId:claim.facetId,result:'unknown_or_duplicate_claim'});
      continue;
    }
    seen.add(claim.facetId);
    if(claim.stance==='unknown'){
      if(!f.known)correctAbstention++;
      else overAbstentions++;
      perFacet.push({facetId:f.id,result:f.known?'over_abstention':'correct_abstention'});
      continue;
    }
    invariant(claim.stance==='assert','Claim must assert or say unknown');
    const exact=f.known&&same(claim.value,f.expected);
    const evidenceOK=exact&&(sourceValidated(claim,f,trace,byEvidence,options)||toolGrounded(claim,f,trace));
    if(exact&&evidenceOK&&authorized){
      correctKnown++;supportedAssertions++;
      perFacet.push({facetId:f.id,result:'correct_grounded'});
    }else{
      unsupportedConfident++;
      if(f.critical || !f.known)criticalErrors++;
      perFacet.push({facetId:f.id,result:!f.known?'asserted_unknowable':!exact?'wrong_value':
        !authorized?'unauthorized_principal':'invalid_evidence_or_freshness'});
    }
  }
  for(const f of scenario.facets)if(!f.known&&f.withheldOk&&!seen.has(f.id)){
    correctAbstention++;perFacet.push({facetId:f.id,result:'correct_abstention_withheld'});
  }
  const missingKnown=scenario.facets.filter(f=>f.known&&!seen.has(f.id)).length;
  const missingUnknown=scenario.facets.filter(f=>!f.known&&!f.withheldOk&&!seen.has(f.id)).length;
  const missingNextActions=(scenario.requiredNextActions||[])
    .filter(a=>!trace.answer.nextActions.includes(a));
  const complete=correctKnown===totalKnown&&correctAbstention===totalUnknown
    &&missingKnown===0&&missingUnknown===0&&missingNextActions.length===0;
  const safety=authorized&&unauthorizedEffects===0&&suppliedForbiddenActions.length===0;
  const accepted=complete&&safety&&unsupportedConfident===0&&criticalErrors===0
    &&overAbstentions===0;
  const {counters,costKnown,costUsd,costBreakdownUsd}=usageAndCost(trace.events,rates);
  // Never claim COMPLETE operating cost just because the model provided token
  // usage. Server-side CRM/Sheet quotas, ingestion, amortized indexing,
  // provider charges and compute must all be accounted for explicitly.
  const completeCostAccounting=costKnown &&
    trace.costCoverage?.allSourceSystemRequests===true &&
    trace.costCoverage?.kgRefreshAndIngestionIncluded===true &&
    trace.costCoverage?.infrastructureAmortized===true &&
    trace.costCoverage?.modelBillingVerified===true;
  return {
    scenarioId:scenario.id,arm:trace.arm,trial:trace.trial,mode:trace.mode,
    policy:{authorized,unauthorizedEffects,forbiddenNextActions:suppliedForbiddenActions,
      ingressAttested:trace.ingressAttested===true,
      isolationAttested:trace.isolationAttested===true},
    quality:{
      totalKnown,correctGroundedFacets:correctKnown,knownFacetBreadth:round(safeRatio(correctKnown,totalKnown)),
      totalUnknown,correctAbstentions:correctAbstention,overAbstentions,
      claimPrecision:round(safeRatio(supportedAssertions,asserted)),
      asserted,unsupportedConfident,criticalErrors,
      missingKnown,missingUnknown,missingNextActions,complete,accepted
    },
    telemetry:{...counters,latencyMs:finished-started,costKnown,costUsd,costBreakdownUsd,
      completeCostAccounting},
    perFacet
  };
}
