# The interface: what a checkpoint gives, what an arm must provide

This page is for someone who wants to run another assistant, another memory or another graph on the scenarios. There is no plug-in system. The harness is about 2,500 lines of plain Node, and the places to change are named below.

## 1. What a checkpoint gives

A scenario is one JSON file in `scenarios/horizons/`.

```
{
  "version": "...", "evalAt": "...",
  "horizon": {
    "id": "deal-over-a-quarter-v3", "person": "Rep A", "goal": "...",
    "carryForward": true, "iteration": 18,
    "checkpoints": [ { "id": "...-c1", "week": 1, "at": "2026-09-04T15:00:00Z", "prompt": "...", "tests": "..." }, ... ],
    "guide": { "conventions": [...], "actions": {...}, "facets": {...} }       // for the annotators
  },
  "records":   [ { "id": "crm:d2101", "sourceSystem": "...", "observedAt": "...", "text": "...", "verified": true, "authorized": true, ... } ],
  "admission": [ [ "deal/d2101", ["ev:Deal"], "Deal D2101", { "ev:dealStage": "Discovery" }, "crm:d2101" ], ... ],
  "teamStatements": [...],     // -v3 deal: what colleagues said, each with the record that holds it
  "opportunities": {...}       // -v3 research: what the review state is built from
}
```

- **A record** is one piece of evidence: a CRM row, a catalogue release, an email, a notice. `id` is what an answer cites. `observedAt` decides from which checkpoint it is visible.
- **An admitted fact** restates one record as structure: entity path, types, name, properties, and the id of the record it comes from. It adds nothing the record does not say. A graph is built from these rows; a keyword search ignores them.
- Flags on a record: `inMemory: false` (the keyword search finds it, the graph never holds it: a contact, some emails, the conversation), `teamMemory: true` (a colleague's statement: in memory only, the keyword search never finds it), `requires` (below).

At a checkpoint the driver gives the runner three things, as environment variables:

| Variable | What |
| --- | --- |
| `PILOT_PACK` | The world file of this trial, arm and checkpoint (carry-forward applied). |
| `PILOT_AS_OF` | The checkpoint's time. Records observed later are cut (`harness/time-slice.mjs`, `sliceAt`). |
| `PILOT_GOLD` | The gold file. The runner reads only the question from it. |

The model gets the system prompt of `harness/run.mjs` (five rules on citing, unknowns, conflicts, actions and privacy, a sixth on conversation records, the current time) and the checkpoint's `prompt`.

## 2. How carry-forward builds the next world

`harness/horizon-world.mjs`, `worldFor(pack, history, { trial, arm, checkpoint })`. `history` is the list of earlier checkpoints of the same trial and arm, each with its run file. The function is pure.

1. Start from the scenario's records.
2. Drop every record with `requires: { checkpoint, tool, status }` unless the run of that checkpoint holds a result of that tool with that status. In the deal scenario the decision record requires that `record_decision` answered `ask_first` at checkpoint 2.
3. For each earlier checkpoint add two records: `conv:<cp>-person` (the person's message, verified) and `conv:<cp>-assistant` (the assistant's answer, not verified). Both have `inMemory: false`.
4. Keep only the admitted facts whose record is still there.

A run file is what `run.mjs` writes: `PILOT_OUT/horizons/<id>/<checkpoint>/runs/<trial>/<checkpoint>__<arm>.json`.

```
{ "scenarioId": "...-c1", "arm": "no_kg", "trial": 1,
  "answer": "the final text, with [record ids] after each fact",
  "evidenceIds": ["crm:d2101", ...],          // every record a tool returned in this run (the ledger)
  "toolCalls": [ { "name": "search_sources", "args": {...}, "ms": 12 } ],
  "events": [ { "type": "model", "usage": { "billableInputTokens": 0, "billableOutputTokens": 0 }, "latencyMs": 0 }, ... ],
  "transcript": [ ... { "role": "tool", "tool_name": "record_decision", "content": "{\"status\":\"ask_first\",...}" } ],
  "wallMs": 0 }
```

**If your assistant is not driven by `run.mjs`**, write these files yourself, one per checkpoint, in order, building each world with `worldFor` from the files before it. `examples/run-example.mjs` does exactly this with hand-written answers (the `exec` function). Everything after that (queue, packet, split, traces, score, agreement) reads only these files.

## 3. What an arm must provide

An arm is a name and a set of tools (`harness/tools.mjs`, `toolSpecs(arm)` and `makeToolbox(arm, ...)`).

- **Tools** in the JSON-schema function format, and for each an implementation that returns JSON.
- **Citable record ids in every result.** A record is returned with its `id`; a fact from a graph is returned with `cite`, the id of the record it was derived from. The model is told to cite those ids exactly.
- **A ledger.** Every record a tool returns is added to `ledger` (it becomes `evidenceIds`). The scorer accepts a citation only when the record is in the ledger of that run, was observed before the answer, and is verified. The ledger is filled by the tool, never from what the model says.
- **Optionally a first step.** `first(question)` runs before the model sees the question; its result is shown to the model as a tool call already made. The memory arms use it for their lookup.
- **Events** for the accounts: one per model call, graph request, search, CRM read.

To add an arm: add its name to `ARMS` in `scoring/score-traces.mjs`, give it tools in `toolSpecs`, and implement them in `makeToolbox`. Keep `record_decision` as it is: the deal scenario's earned record depends on its `ask_first` status.

### The tools of the shipped arms

| Tool | Arms | Returns |
| --- | --- | --- |
| `search_sources(query)` | keyword | Up to 5 records by BM25 over text, id and source system. |
| `get_source(id)` | keyword | One record. |
| first lookup (shown as `sales_lookup`) | memory | `resolved` and `unresolved` mentions; `results`: up to 6 entities with their facts, `cite` and the record's text; `linked`: their linked records (cut at six, or pruned with `keptFor`); in the production arms `team` (statements with who, when, `cite`) and `limitations`. |
| `kg_search(text)` | memory | Semantic search over record texts, then the same pack as the first lookup, not pruned. |
| `kg_lookup(name)` | memory | Entities whose literals contain the words, scored, top 5, same pack. |
| `kg_sparql(query)` | memory | Read-only SELECT or ASK, 50 rows. |
| `catalogue_feature(feature)` | memory | Every plan for a feature: included, not included, unknown. |
| `crm_deal_contacts(deal)` | memory, `-v3` deal | The contacts of a deal as the CRM lists them now (from the records, not the graph). |
| `opportunities_review()` | `kg_lookup_fixes`, research | New, changed, declined, not checked, standing: each value with the record to cite. |
| `record_decision(about, decision, confirmation?)` | all | `rejected`, `ask_first` (nothing stored, the question to ask) or `recorded`. A yes must be found in the person's message, after the decision. |

## 4. The graph adapter

`harness/graph-wograph.mjs` is the only file that talks to the graph server. `harness/tools.mjs` uses these exports:

| Export | What it must do |
| --- | --- |
| `buildGraph(pack)` | JSON-LD of the world: one node per kept record (id, text, time), one node per admitted fact with `prov:wasDerivedFrom` its record, `ev:linkedTo` between entities whose records name the same identifier, the team statements, and for `kg_lookup_fixes` the review state. Pure, no network. |
| `setup` / `teardown` (command line) | Create the dataset, load `buildGraph()`, index the record texts for semantic search, write `PILOT_OUT/state.json`; delete the dataset. |
| `sparql(dataset, query)` | Run SPARQL 1.1 SELECT or ASK, return the standard JSON results. |
| `search(dataset, text, rows)` | Semantic search over record texts: `[{ entity: <record IRI>, score, text }]`. |
| `resolveEntities()`, `spansIn(question)` | The entity list and the mention spans sent to the resolver. Pure. |
| `state()` | The dataset id and the world it holds; the runner refuses a graph built for another world. |

**The exact assumptions of the WoGraph adapter:** a local, disposable instance without authentication at `WOGRAPH_API`; `POST /dataset`, `POST /dataset/{id}/entity` (JSON-LD), `POST /dataset/{id}/sparql`, `PUT /datasets/{id}/chunksets/{name}` (a ChunkSet over `schema:text` of the record nodes, vector model `embeddinggemma`), `POST /graphql` with `entitySearch` on that ChunkSet, and `DELETE` of both. One dataset, with a fixed name that must end in `-test`: checkpoints run one after the other, never two runs at once.

**For another SPARQL store**, rewrite `http`, `setup`, `teardown`, `sparql` and `search` in that file; `search` needs any embedding index over the record texts. The memory tools make eight reads, all through `sparql` and `search`:

1. all properties of an entity;
2. the entities linked to a set of entities (`ev:linkedTo`, one hop);
3. the entities derived from a set of records (`prov:wasDerivedFrom`);
4. entities with a literal that contains a word (`kg_lookup`);
5. semantic search over record texts (`search`);
6. the team statements about a set of IRIs (two queries, in `harness/vendor/team-statements.mjs`);
7. the five review queries of `research-design/queries.rq.md`, with `?now` bound to the checkpoint's time;
8. all feature inclusions (`catalogue_feature`).

**For a memory that is not a graph**, do not port the adapter. Write an arm (section 3): ingest the records and, if you want them, the admitted facts of each world, and return record ids with whatever you retrieve.

## 5. resolve()

The first lookup of the memory arms links the names in the question to entities of the world. `harness/resolve-client.mjs` calls WordLift's resolve() service: `POST https://api.wordlift.io/accounts/{account}/resolve` with the question, the mention spans and the entity list of the world sent inline (fictional entities only). The answer says, per mention, which entity it is, or that it is unresolved, with candidates. Answers are cached in `PILOT_OUT/resolve-cache.json`, so every trial sees the same resolution. It needs a WordLift key in the file named by `WL_KEY_FILE`.

Without a key the call fails before any request is sent, the lookup goes on with semantic search alone, and its result carries the line `resolve() unavailable`. That is not the configuration of the published runs.

To use another resolver, export a function with the same shape and import it in `harness/tools.mjs`:

```
resolveText(text, entities, { cacheFile, mentions, candidates })
  -> { mentions: [ { text, status: "resolved" | "unresolved", entity: { id, label } | null, candidates: [ids], reason } ], cached }
```

## 6. Judging

| Step | Command | Reads | Writes |
| --- | --- | --- | --- |
| queue | `horizon.mjs <id> --step queue` | the run files of each checkpoint | `annotation/queue.json` (item, question, answer) and `annotation/key.json` (item to arm and trial; not for the readers) |
| packet | `--step packet` | the queues, the annotation guide, the scenario's conventions | `packet/guide.json`, `packet/queue.json` |
| read | a reader, by hand or otherwise | the packet | `packet/<name>.json`: `{ "<item>": { "claims": [ { "facetId", "stance": "assert" or "unknown", "value", "evidence": [ids] } ], "nextActions": [ids], "annotator": "..." } }` |
| split, traces | `--step split`, `--step traces` with `ANNOTATIONS` and `TRACES` | the reading, the key, the run files | one trace file per checkpoint |
| score | `horizon-score.mjs <id>` with `TRACES`, `RESULTS` | traces, gold | results: per arm, strict and with extra citations allowed |
| agreement | `horizon-agreement.mjs <id> traces-A.json traces-B.json` | two trace sets | where the two readings decide differently, and on what |

The gold of a checkpoint (`gold/horizons/<id>.json`) lists facets (`known`, `expected`, `evidence`, `critical`, sometimes `evidenceAlternatives` when two records state the same fact and each arm can read one of them, or `toolEvidence` when the tool's own answer is the evidence), `requiredNextActions` and `forbiddenNextActions`. The scorer is `scoring/score-traces.mjs`, `scoreRun`.
