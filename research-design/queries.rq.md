# Research opportunities: the review, read from memory

The competency questions of the research-opportunities design as SPARQL over `ontology.ttl` (0.2.0). A review is rendered
from these five queries and nothing else: no search, no model. `tests/qualification/test_research_opportunity_queries.py`
runs each one on `example.ttl` and checks the exact answer. Draft: no renderer runs them yet.

How "since the last review" is read from the state, with no date arithmetic:

- A review points (`wopp:listed`) at the readings it showed, and a reading is written only when the notice changed. So a
  call has something to show when **no review has listed its latest reading**. "The last review did not list it" would be
  wrong: a call shown two reviews ago and unchanged since would come back.
- **In force** means `womem:status` Proposed and no `prov:invalidatedAtTime`. A decline in force holds while it rests
  (`wopp:restsOn`) on the call's latest reading; once the latest reading is another one, the notice changed since.
- **Open on the day** means the latest reading says open and its deadline is after `?now`. `?now` is the one value the
  caller gives (an `xsd:dateTime`, the moment the review is rendered).
- No query has to pick "the last review": what earlier reviews showed is in `wopp:listed`, and a source is checked
  when its latest read worked and no review was sent after that read.

## Q1 new

Which open calls that fit has no review ever listed? Returns each call, its reading and deadline, deadline first.

```sparql
PREFIX wopp: <https://wordlift.io/ontology/research-opportunities/>
PREFIX womem: <https://wogra.ph/ns/memory#>
PREFIX prov: <http://www.w3.org/ns/prov#>
SELECT DISTINCT ?call ?reading ?deadline WHERE {
  ?call a wopp:Opportunity ; wopp:latestReading ?reading .
  ?reading wopp:noticeStatus wopp:notice-OPEN ; wopp:deadline ?deadline .
  FILTER(?deadline > ?now)
  ?fit a wopp:FitAssessment ; wopp:assesses ?call ; wopp:meets ?criterion ;
       womem:status "https://wogra.ph/ns/memory#Proposed" .
  ?criterion womem:status "https://wogra.ph/ns/memory#Proposed" .
  FILTER NOT EXISTS { ?criterion prov:invalidatedAtTime ?gone }
  FILTER NOT EXISTS { ?shown wopp:readingOf ?call . ?review wopp:listed ?shown }
  FILTER NOT EXISTS { ?decline a wopp:Triage ; wopp:triageOf ?call ; wopp:outcome wopp:outcome-DECLINE ;
                               wopp:restsOn ?reading ; womem:status "https://wogra.ph/ns/memory#Proposed" .
                      FILTER NOT EXISTS { ?decline prov:invalidatedAtTime ?closed } }
}
ORDER BY ?deadline ?call
```

## Q2 changed

Which calls shown before have a latest reading no review has listed, and which two readings differ? Returns the call,
the reading shown last (`?before`) and the latest one; a withdrawn or closed call is a change too, so "open" is not asked.

```sparql
PREFIX wopp: <https://wordlift.io/ontology/research-opportunities/>
PREFIX womem: <https://wogra.ph/ns/memory#>
PREFIX prov: <http://www.w3.org/ns/prov#>
SELECT DISTINCT ?call ?before ?latest WHERE {
  ?call a wopp:Opportunity ; wopp:latestReading ?latest .
  FILTER NOT EXISTS { ?anyReview wopp:listed ?latest }
  ?before wopp:readingOf ?call ; prov:generatedAtTime ?beforeAt .
  ?review wopp:listed ?before .
  FILTER NOT EXISTS { ?later wopp:readingOf ?call ; prov:generatedAtTime ?laterAt . ?otherReview wopp:listed ?later .
                      FILTER(?laterAt > ?beforeAt) }
  FILTER NOT EXISTS { ?decline a wopp:Triage ; wopp:triageOf ?call ; wopp:outcome wopp:outcome-DECLINE ;
                               wopp:restsOn ?latest ; womem:status "https://wogra.ph/ns/memory#Proposed" .
                      FILTER NOT EXISTS { ?decline prov:invalidatedAtTime ?closed } }
}
ORDER BY ?call
```

## Q3 declined

Which calls are declined, and has the notice changed since the decline? `unchanged` must never be proposed again;
`changed` may be shown once more, as changed (it then appears in Q2, or in Q1 when no review had listed it).

```sparql
PREFIX wopp: <https://wordlift.io/ontology/research-opportunities/>
PREFIX womem: <https://wogra.ph/ns/memory#>
PREFIX prov: <http://www.w3.org/ns/prov#>
SELECT ?call ?state ?declinedOn ?latest WHERE {
  ?decline a wopp:Triage ; wopp:triageOf ?call ; wopp:outcome wopp:outcome-DECLINE ;
           wopp:restsOn ?declinedOn ; womem:status "https://wogra.ph/ns/memory#Proposed" .
  FILTER NOT EXISTS { ?decline prov:invalidatedAtTime ?closed }
  ?call wopp:latestReading ?latest .
  BIND(IF(?latest = ?declinedOn, "unchanged", "changed") AS ?state)
}
ORDER BY ?call
```

## Q4 not checked

Which sources in the register were not read successfully since the last review? A source is checked only when its
latest read worked and no review was sent after it; the others are reported as not checked, with the last time each
was read (`?lastOk`, absent when never), never as "nothing new". A source not tried at all is in the list too.

```sparql
PREFIX wopp: <https://wordlift.io/ontology/research-opportunities/>
PREFIX prov: <http://www.w3.org/ns/prov#>
SELECT ?source (MAX(?okAt) AS ?lastOk) WHERE {
  ?source a wopp:Source .
  OPTIONAL { ?ok a wopp:SourceRead ; wopp:readOf ?source ; wopp:readOk true ; prov:generatedAtTime ?okAt }
  FILTER NOT EXISTS {
    ?read a wopp:SourceRead ; wopp:readOf ?source ; wopp:readOk true ; prov:generatedAtTime ?at .
    FILTER NOT EXISTS { ?after a wopp:SourceRead ; wopp:readOf ?source ; prov:generatedAtTime ?afterAt . FILTER(?afterAt > ?at) }
    FILTER NOT EXISTS { ?review a wopp:Review ; prov:generatedAtTime ?sentAt . FILTER(?sentAt >= ?at) }
  }
}
GROUP BY ?source
ORDER BY ?source
```

## Q5 standing list

Which calls are open today and fit, with which deadline? Deadline first; a call declined and unchanged is left out.

```sparql
PREFIX wopp: <https://wordlift.io/ontology/research-opportunities/>
PREFIX womem: <https://wogra.ph/ns/memory#>
PREFIX prov: <http://www.w3.org/ns/prov#>
SELECT DISTINCT ?call ?deadline WHERE {
  ?call a wopp:Opportunity ; wopp:latestReading ?reading .
  ?reading wopp:noticeStatus wopp:notice-OPEN ; wopp:deadline ?deadline .
  FILTER(?deadline > ?now)
  ?fit a wopp:FitAssessment ; wopp:assesses ?call ; wopp:meets ?criterion ;
       womem:status "https://wogra.ph/ns/memory#Proposed" .
  ?criterion womem:status "https://wogra.ph/ns/memory#Proposed" .
  FILTER NOT EXISTS { ?criterion prov:invalidatedAtTime ?gone }
  FILTER NOT EXISTS { ?decline a wopp:Triage ; wopp:triageOf ?call ; wopp:outcome wopp:outcome-DECLINE ;
                               wopp:restsOn ?reading ; womem:status "https://wogra.ph/ns/memory#Proposed" .
                      FILTER NOT EXISTS { ?decline prov:invalidatedAtTime ?closed } }
}
ORDER BY ?deadline ?call
```
