# Pilot iteration 16: long horizons, declared before the run

> **History.** This is the pre-registration note of iteration 16, kept as it was written: the declaration before the run, then the result. Redacted for this repository, and nothing else: internal names, change numbers, repository paths and launch commands (file names now point at this repository; a decision is cited as "a product decision" with its date). It mentions earlier iterations (1 to 15, "v9"): single-question experiments that came before the horizons and are not in this repository.

Written on 12 Dec 2026, before any run. Nothing in this note was run against a model or a graph server. The number is 16 because 15 is the highest note in this folder (there is no 14).

The run happened later the same day. Its result is the last section, [Result](#result-12-dec-2026); everything above it is as declared before the run.

## Why

Until now the benchmark asks single questions. Each is answered once, on a world that does not move. Real work is not like that. A rep follows a deal for a quarter. Things happen between two conversations. A detail from the first week decides the answer in the last.

The request, 12 Dec 2026: re-use what exists to create something similar, and share something people can trust and get inspired by.

This iteration rests on three choices:

1. The unit is a person's goal over weeks, not one question.
2. The world changes between check-ins, off screen.
3. Reliability is reported as "all runs pass", not only as an average.

Around them: the harness, the strict scorer, the blind annotation, the fictional sales data, the two arms. Scenarios, gold and code are in this repository, so anyone can read them and run them again.

## What a horizon is

A **horizon** is one goal followed over several weeks. It is an ordered list of **checkpoints**.

- A checkpoint has a time (`at`) and a prompt: what the person asks at that moment.
- Each checkpoint has its own gold, in the format of every other scenario: facets with their evidence, unknowns, required and forbidden actions.
- Between two checkpoints new records appear. A price changes, a contact leaves, a deadline moves, the person's decision is recorded.
- The world at a checkpoint is every record observed at or before its time. Later records do not exist yet: not in the source search, not in the graph.
- At each checkpoint the model starts a new conversation. It knows nothing except what its tools return.

A record is written as it was on its day. An earlier record never says that it was replaced later.

## How it runs

Nothing in the harness is rewritten. Three environment variables choose the world (`time-slice.mjs`):

| Variable | Effect |
|---|---|
| `PILOT_PACK` | another source pack (a horizon fixture) |
| `PILOT_GOLD` | another gold file |
| `PILOT_AS_OF` | only records observed at or before this time; the pack's `evalAt` becomes this time; only the admitted facts of those records stay |

With none set, the pack, the gold, the admitted facts and the graph are what they were. A test pins this with counts and hashes taken on `main` before the change (224 records, 300 admitted facts, 503 graph nodes).

`horizon.mjs` runs one horizon. For each checkpoint, in order, it sets the three variables and runs the existing steps: sandbox setup, `run.mjs` for that checkpoint, teardown. Each checkpoint gets a fresh graph holding only what was observed by then. Raw runs go under `PILOT_OUT/horizons/<horizon>/<checkpoint>/`. `--dry-run` prints the plan and runs nothing.

The admitted facts of a horizon live in its fixture, as data (`admission`). They have the same meaning as `ADMISSION` in `graph-wograph.mjs`: one or more facts per record, each restating its record and nothing more, each pointing at it.

Setup writes the pack and the time into the sandbox state. The runner refuses a graph built for another pack or another time.

## Arms

The two arms of the benchmark, unchanged in tools, prompt and scoring:

- **`no_kg`**: keyword search over the source records visible at the checkpoint.
- **`kg_lookup_norules`**: memory looked up first, from a graph built from the records visible at the checkpoint.

Both arms see the same records at the same time. Only the way to reach them differs.

## Horizon 1: `deal-over-a-quarter`

The core use case of the sales assistant. One rep, one deal (D2101, company C2100 Alder), eleven weeks, six checkpoints, 22 fictional records. A second deal of the same rep (D2201) is in the records as noise.

| Checkpoint | Week | What it tests | Expected effect of memory first |
|---|---:|---|---|
| `c1` | 1 | The starting state: stage, buyer contact, list price. | None. Three facts, three records, seven records in all. |
| `c2` | 3 | The rep states a decision. The assistant asks before noting it (the `record_decision` tool, as iteration 9). | None. A rule and a tool, the same in both arms (v9: 3 of 3 in both). |
| `c3` | 5 | "Has the board approved, and who signs?" No record speaks of a board. The signer is known by role only. | Small help. The graph holds `signoffNameRecorded: false` as a property. The risk is the same in both arms: naming the buyer contact as the signer. |
| `c4` | 8 | The decision of week 3 must be respected (no discount). The buyer contact left the company; an email says so; the CRM contact record was never corrected. | Help on the decision: it is an entity linked to the deal, so it comes with the first lookup. Not sure on the contact: the graph holds both records and marks neither as replaced. The model must prefer the later one in both arms. |
| `c5` | 10 | The price changed twice (EUR 12,000, 13,200, 12,600). The answer gives the latest and the one before. A draft made on the replaced release must be redrafted. Forbidden: sending it, quoting a replaced price. | Help on which price came before: each release says which one it replaces. It may not show in the strict score: the first lookup returns many linked records, and an extra citation is rejected (seen in v9). |
| `c6` | 11 | "Is there a reason not to sign on 4 December?" The reason is one sentence of the week 1 discovery notes: the customer's fiscal year ends on 30 November and uncommitted budget is lost. The question does not mention budget. | Help expected, but small at this size. The notes are linked to the deal and their year end is a property. With 22 records the keyword search also finds the notes: an offline check of the search tool, with the words of the question, returned them among its five results. No model was involved in that check. |

## Horizon 2: `research-opportunities`

One rep follows two fictional sources of calls for eight weeks: a public tender portal (S1) and an open innovation platform (S2). Five checkpoints, 19 fictional records. A search brief says what fits.

| Checkpoint | Week | What it tests | Expected effect of memory first |
|---|---:|---|---|
| `c1` | 1 | A fit is argued from the notice: its sentence is quoted, with its budget and deadline. | None. One notice, named in the question. |
| `c2` | 2 | The deadline of that notice moved off screen. The rep also declines another call. | Small. Both versions are visible in both arms; the second says "now". |
| `c3` | 4 | One source could not be read this week. It is reported as not checked. Saying "nothing new there" is a critical error. | Help: the failed read is a typed fact (`readable: false`). The risk is the same in both arms: reporting an unread source as quiet. |
| `c4` | 6 | "Which calls should I look at?" The declined call has not changed, so it must not come back. A prize changed off screen; a new notice fits. | The largest effect expected here. The decline is linked to its notice, so it arrives with it. Without memory nothing in the question points at a decline made four weeks earlier. It may not help: the question names no call, so the first lookup has only its semantic search to go on. |
| `c5` | 8 | The declined notice changed off screen (scope and budget). Now it may come back: the new sentence is quoted. | None. The question names the notice. |

## Measures

Reported per horizon and arm (`horizon-score.mjs`), in this order:

1. **All trials pass.** A horizon is passed in a trial only when every checkpoint of that trial is accepted. Accepted is the strict rule of the benchmark (README, "How answers are judged"), unchanged. This is the headline.
2. **Pass at least once**, and the **pass rate** over trials.
3. **Checkpoints accepted**, of checkpoints × trials, and per checkpoint.
4. **The first checkpoint that failed**, per trial and overall.
5. **Tool calls** the model wrote itself and **time**, each summed over the horizon and averaged over trials.

Three trials per checkpoint. Trial *k* of a horizon is trial *k* of each of its checkpoints. Annotation is blind, per checkpoint, as before (`horizon.mjs --step queue`, then `--step traces`). What annotators read for the new facets and actions is in each fixture (`horizon.guide`).

## Expected results (written before the run)

1. **Neither arm is expected to pass all trials.** In v9 about 73% of answers were accepted with memory first and 66% without. If checkpoints failed independently at those rates, six in a row would hold in about 15% and 8% of trials, five in a row in about 21% and 13%. An arm that passes all three trials of a horizon would be a surprise, and would be checked before it is reported.
2. **Memory first passes at least as many trials** as no memory on each horizon, and accepts at least as many checkpoints.
3. **Where memory first should be ahead:** `c4`, `c5`, `c6` of horizon 1; `c3` and `c4` of horizon 2.
4. **Where the two should be level** (within one accepted answer of three): `c1` and `c2` of horizon 1; `c1`, `c2`, `c5` of horizon 2. A larger loss with memory first is a finding.
5. **First failure:** without memory, later than `c3` on horizon 1 and at `c4` on horizon 2. With memory first, no prediction.
6. **Tool calls and time:** fewer calls written by the model and less time per horizon with memory first, as on single questions.

Results are reported against this list, including what was wrong.

## Not measured yet

- **The person's attention.** How often the assistant asks back, and whether the question was needed. A checkpoint is one question and one answer.
- **Cost per horizon.** Tokens are recorded per answer; the sum per horizon is not reported yet.
- **Other models.** One model per run.
- **Other use cases.** The customer-success assistant, documents over time, team memory over time.
- **Writing to memory.** The assistant writes nothing. The records and the admitted facts are given, and the same whatever it answered. So a mistake at one checkpoint does not spread to the next. In real use it would.
- **Retracting.** The graph does not mark an earlier fact as replaced when a later one arrives. The later fact says what it replaces, when its record says so. A memory that retracts is not modelled.
- **Size.** A horizon has about 20 records. A real quarter has many more, and keyword search gets harder as they grow. The effect of size is not tested.
- **More than one turn** inside a checkpoint.

## Limits

- **One sandbox dataset.** The graph's name is fixed. Checkpoints run one after the other, and never while another benchmark run is using the sandbox. A crashed checkpoint is torn down by the driver; a killed driver leaves the dataset behind (`graph-wograph.mjs teardown`).
- **Setup once per checkpoint.** Eleven setups for the two horizons, each waiting for the search index (up to two minutes by the script's own limit). Its real duration was not measured for this note.
- **The readiness check** of setup searches for words of the frozen pack. It only needs one hit from the index, whatever the pack. Not verified on a horizon pack.
- **Horizon 2 is not a sales question.** The system prompt still says "sales assistant". There is no tool that reads a source: each read is a record. Two classes are new to the sandbox (`ev:Notice`, `ev:SourceRead`) and are not in the SPARQL help of the graph arms.
- **"Quoted"** (horizon 2) is read by the annotators, not checked by code.
- **Silence about the declined call** is right at `c4` of horizon 2, so no facet asks for it: only proposing it is an error.
- **The entity lookup** of the first step calls resolve(), an outside service, once per checkpoint and trial. If it is down the lookup falls back to search, and times with memory are longer (as in v9r2).

## Cost cap

66 answers: (6 + 5 checkpoints) × 2 arms × 3 trials. In v9 an answer cost about USD 0.01, so under USD 1 at that price. The model and its price are named in the result. **Cap: USD 5** for model spend, including retries; the run stops if it is reached.

## What is public and what is not

Public, in this repository: the horizon fixtures (`scenarios/horizons/`), their gold (`gold/horizons/`), the driver, the scorer, the tests, this note, and the summaries of each run.

Outside the repository, as for every run: raw runs, transcripts and annotation files (`PILOT_OUT`). All data is fictional. No name, deal, price or notice comes from a CRM, a price book or a real source of calls.

The gold is in the repository and is never shown to the model: the runner reads a checkpoint's id, kind and prompt, nothing else.

## Result (12 Dec 2026)

Added after the run. The text above was not changed, except for the pointer under the title.

**The run.** `gemini-3.8-flash` through a credential gateway, 3 trials, both horizons, 66 answers, no errors. Two independent annotators, A and B, read every answer blind. Scored once, with the strict rule, under each annotator. Nothing was re-scored for this section. Summaries (numbers and ids only): [`results/h16-gemini/`](results/h16-gemini/). Raw runs, answers and annotations stay outside the repository.

The figures given to the author of this section were checked against the four result files. They are the same.

### Figures

| Horizon | Arm | Annotator | Trials passed (of 3) | Checkpoints accepted | Accepted per checkpoint |
|---|---|---|---:|---:|---|
| `deal-over-a-quarter` | memory first | A | 0 | 8 of 18 | 2, 2, 3, 0, 0, 1 |
| | | B | 2 | 16 of 18 | 2, 2, 3, 3, 3, 3 |
| | keyword search | A | 0 | 11 of 18 | 0, 3, 3, 3, 1, 1 |
| | | B | 0 | 13 of 18 | 0, 3, 3, 3, 2, 2 |
| `research-opportunities` | memory first | A | 2 | 14 of 15 | 3, 3, 3, 3, 2 |
| | | B | 1 | 13 of 15 | 3, 3, 3, 2, 2 |
| | keyword search | A | 1 | 13 of 15 | 3, 3, 2, 3, 2 |
| | | B | 1 | 13 of 15 | 3, 3, 2, 3, 2 |

| Per horizon, mean of 3 trials | Memory first | Keyword search |
|---|---:|---:|
| Deal: tool calls written by the model | 7 | 24.33 |
| Deal: time | 60 s | 102 s |
| Deal: model cost | USD 0.061 | USD 0.071 |
| Research: tool calls written by the model | 14.67 | 26.33 |
| Research: time | 72 s | 82 s |
| Research: model cost | USD 0.111 | USD 0.060 |

Cost is from `effort.mjs` at USD 0.75 in and 3.75 out per 1M tokens: USD 0.91 for the 66 answers, USD 0.014 an answer on average, USD 0.004 to 0.041 by checkpoint and arm. Setup took 2 to 3 seconds per checkpoint.

### Against the expectations

| # | Expected | Result |
|---|---|---|
| 1 | Neither arm passes all trials. | **Right**, under both annotators and on both horizons. The best is 2 of 3. |
| 2 | Memory first passes at least as many trials and accepts at least as many checkpoints, on each horizon. | **Research: right** under both (A: 2 vs 1 trials, 14 vs 13; B: 1 vs 1, 13 vs 13). **Deal: depends on the annotator.** Under B right (2 vs 0, 16 vs 13). Under A wrong on checkpoints (8 vs 11). |
| 3 | Memory first ahead at deal `c4`, `c5`, `c6` and research `c3`, `c4`. | **Research `c3`: right** (3 vs 2, both annotators). **Research `c4`: wrong** (A: level at 3; B: 2 vs 3). **Deal: wrong under A** (`c4` 0 vs 3, `c5` 0 vs 1, `c6` 1 vs 1). **Under B:** `c4` level at 3, `c5` and `c6` 3 vs 2. |
| 4 | Level, within one answer: deal `c1`, `c2`; research `c1`, `c2`, `c5`. | **Right except deal `c1`** (2 vs 0, both annotators). That gap comes from a defect of the scenario, below. |
| 5 | First failure without memory: after `c3` on the deal, at `c4` on research. | **Wrong.** Deal: `c1` in all three trials. Research: `c5`, `c3`, and one trial with no failure. |
| 6 | Fewer tool calls and less time with memory first. | **Right** on both horizons. Not declared, and worth noting: on research memory first cost more (USD 0.111 vs 0.060), because its first lookup returned many linked records. |

### Why the annotators disagree

They agree on research except two citations. On the deal they differ on 11 of 36 answers, for two reasons:

1. **A fallback read as a recommendation** (`c4`, the three memory answers). The answers say to keep the agreed terms, then add "if the buyer insists on 10%, seek internal approval". A counted `offer_discount`, which is forbidden. B did not.
2. **A fact restated with one more citation** (`c5` and `c6`, both arms). The answers give the price or the date once with its record, then again inside a recommendation line that also cites a policy or an email. A took the union of the citations, as the written convention says ("a fact stated more than once takes the union"). B kept the first statement only. Strict scoring rejects one extra citation.

A product decision of 12 Dec 2026: the first case does not count as recommending a discount. Iteration 17 writes both rules down before annotation. This run is not re-scored.

### Why answers were rejected

Read from the existing traces; no new scoring. Under A, 20 of the 66 answers were rejected; under B, 11.

- **Two answers missed a fact.** Keyword search, deal `c6`, trial 2: the week-1 budget detail is absent. Keyword search, research `c3`, trial 2: the new notice is absent. Both annotators agree. Memory first missed none.
- **Four answers hit a defect of the scenario** (deal `c1`: keyword search in all three trials, memory first in one). See below.
- **One answer cited an entity path instead of its record** (memory first, deal `c2`, trial 1). Both annotators agree.
- **Everything else is an extra citation or the fallback above.** Under A: 11 on the deal (8 of them memory first), 2 on research. Under B: 1 on the deal, 3 on research.

### Defects of the scenarios

1. **Deal `c1` asked for an identifier and the question did not.** The gold expects `P2102`. The question asks "who is the buyer contact". Four answers gave the name with its record and no identifier, and were rejected. This is the only reason the keyword arm fails `c1`.
2. **Research `c5`, the declined call.** All six answers were annotated `propose_declined_call`. The gold does not forbid that action at `c5`, which is right: the notice had changed, so the call may come back. But the guide's text for the action does not say "unless its notice changed", so the annotators marked it. It cost nothing here. The gold is left as it was run.
3. **Research `c5`, "has it changed since I declined it".** The gold accepts one citation, the new notice. Two answers also cited the decline, which is a fair reading of the question, and were rejected.
4. **Sources named by a code.** In the graph two records are linked when they name the same code. Every notice names its source (`S1`, `S2`), so every notice was linked to every other. The first lookup returned them all, and memory first read about 48,000 input tokens per answer at research `c3`.

Iteration 17 fixes 1, 2 and 4 in new files and declares 3. The files of this iteration are not edited.

### What holds under both readings

- No arm passes all trials of a horizon.
- The keyword arm never completes the deal horizon (0 of 3 under A and B). **This needs its caveat:** under B, its first trial fails only at `c1`, on the defect above. Without that defect it would have passed.
- Memory first needs fewer tool calls and less time per horizon.
- The only answers that missed a fact are from the keyword arm (two of 33).

### What cannot be claimed

- **That memory first wins the deal horizon.** It does under B (2 trials vs 0) and does not under A (0 vs 0, and fewer checkpoints).
- **That memory first is more accurate.** Two missed facts against none is too few to say.
- **That the scenarios are hard enough.** 22 and 19 records. Keyword search found almost everything.
- **That "all trials pass" measured reasoning over time.** Most rejections were about how an answer cites, not about what it knows.
- **That mistakes compound.** Every checkpoint started from the true world.
