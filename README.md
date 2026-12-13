# Horizon: does an assistant's memory hold over a quarter of work

**Status: early release.** Code under MIT, data and text under CC BY 4.0 ([LICENSING.md](LICENSING.md)). All data is fictional ([DATA.md](DATA.md)).

Horizon is a small benchmark from [WordLift](https://wordlift.io), the agentic memory layer for AI. The data, also as linked data, is on [Hugging Face](https://huggingface.co/datasets/WordLift/horizon-bench). It was built to test the memory of a sales assistant we run in production, on our own use cases. We publish the scenarios, the rules, the code and the results, including the rounds where memory lost. The blog post that introduces it: [wor.ai/horizon](https://wor.ai/horizon).

## The question

Most tests of an assistant ask one question on a world that does not move. Work is not like that. A sales rep follows a deal for a quarter. Things change between two conversations. A detail from the first week decides the answer in the last.

Horizon asks: **when the same person comes back over eleven weeks, does the assistant still answer correctly, with the right sources, every time?** And does a memory (a knowledge graph kept for the assistant) help, compared with a plain keyword search over the same records?

## The two scenarios

**A deal over a quarter.** One rep, one deal, eleven weeks, six conversations. The rep asks where the deal stands and what the plan costs. The rep states a decision (no discount; free onboarding if signed by a date). The buyer contact leaves and is replaced; the CRM still lists the old one. The price changes twice. In the last week the buyer proposes a signing date, and a budget detail from week 1 says why that date is too late. Around the deal there are about 280 other records of the same quarter: other deals, mails, meetings, a second deal at the same company.

**Research opportunities for an R&D lab.** One person follows sources of calls (a tender portal, an open innovation platform) and wants to answer the tenders, grants and challenges that fit a brief. Eight weeks, five conversations. A notice is read and its deadline moves. The person declines a call. A source cannot be read one week. New calls appear: a few fit, many share words with the brief and do not. A prize changes and now reaches the brief. The declined notice changes. The questions are "what is new since last week that fits", "which calls are open", "has the notice I declined changed".

Each scenario exists in three sizes: the first one (`deal-over-a-quarter`, 22 records), a bigger one (`-v2`, 287 records) and the current one (`-v3`, 309 records). The results below say which was used.

## How a horizon works

- **Dated checkpoints.** A horizon is an ordered list of checkpoints. Each has a date and one question from the person.
- **The world at a checkpoint.** Every record has a time. At a checkpoint the assistant can see only the records observed by then. Each checkpoint is a new conversation.
- **Mistakes carry forward.** What the assistant did at a checkpoint becomes part of the world of the later ones, for the same trial and the same arm. Each earlier checkpoint leaves two records: the person's message and the assistant's answer. The answer is not a verified source: citing it earns nothing.
- **A record that must be earned.** The decision the rep states at checkpoint 2 is in memory later only if the assistant asked before recording it (the decision tool answered "ask first"). If the assistant records it without asking, or invents the person's yes, the tool refuses, nothing is stored, and the later checkpoints have no decision to answer from.
- **Trials.** Every horizon is run three times per arm. **A horizon is passed in a trial only when every checkpoint of that trial is accepted.**

## What is compared

An *arm* is a set of tools. The model, the system prompt, the tool budget (six rounds) and the seeds are the same in every arm.

| Arm | What the assistant has |
| --- | --- |
| `no_kg`, keyword search | Full-text search (BM25) over the records visible at the checkpoint, and reading one record. |
| `kg_lookup_norules`, memory | Before the model answers, the harness looks the question up in a knowledge graph (entity resolution plus semantic search) and gives the entities found with their linked records, cut at six. Then graph tools. |
| `kg_lookup_pruned`, memory as in production | The same lookup, with the linked records pruned by the function our production assistant uses, plus what colleagues said about those records. A deal's contacts are read live from the CRM, as in production. |
| `kg_lookup_fixes` | The production lookup plus two changes we wanted to test: a flag on a record a colleague said something newer about, and a tool that reads "what is new, changed, declined, not checked, still open" from a kept review state. |

Every arm has the decision tool. [docs/INTERFACE.md](docs/INTERFACE.md) says exactly what each tool returns.

## How answers are judged

No model judges whether an answer is right.

1. **Blind annotation.** Each answer goes to two readers who see the question and the answer, never the arm or the trial. Each reader turns the answer into claims: for each fact the question asks for, the value the answer states (or "unknown"), and the record ids the answer cites for it; and the next actions the answer recommends. The readers follow written rules: `harness/annotation-guide.json` and the conventions of each scenario (`horizon.guide` in the scenario file).
2. **Strict scoring.** A program compares the claims with the gold file. An answer is accepted only when every fact is right, each cites exactly the records the gold lists, what is not recorded is said to be unknown, every required next action is there and no forbidden one is. One extra citation rejects the answer.
3. **The extra-citations reading.** The same score when an answer may cite more records than the gold lists, as long as every gold record is cited and every cited record is a valid record of the run. It is reported next to the strict figure, never instead of it.
4. **Agreement at 90% or no claim.** The two readings are scored separately. If the two readers reach the same decision on fewer than 90% of the answers of a horizon, we make no claim from that horizon's strict figures.

In our runs the two readers were separate model sessions, not people. One person then scored 16 of the answers by hand. See "What this does not show".

## Pre-registration

Before every run we wrote a note: what changes, the annotation rules, the measures, what we expect, and the cost cap. The note was committed before the first answer existed. The result was then added below it, with the expectations that turned out wrong. The three notes are in [history/](history/) as they were written, with internal names removed:

- [Iteration 16](history/ITERATION-16.md): the first horizons.
- [Iteration 17](history/ITERATION-17.md): bigger worlds, mistakes carry forward; addendum 17b, the production lookup.
- [Iteration 18](history/ITERATION-18.md): the state as production keeps it, two fixes as an arm; addendum 18b, a smaller model.

## Results

The tables in this section are generated from the summaries in [history/results/](history/results/) by `scripts/readme.mjs`, and a test fails when they differ. A pair such as `15 / 17` is reader A / reader B; one number means both readers gave the same. Figures in the text that are not in a table come from our reading of the raw runs, which are private; each is stated in the note it links to and cannot be checked from this repository.

### Two models, the current scenarios

Three trials per arm. Deal: 6 checkpoints, 18 answers per arm. Research: 5 checkpoints, 15 answers per arm.

<!-- generated:two-models -->
**`gemini-3.8-flash`** (iteration 18, 99 answers, model cost of the run USD 1.44)

| Scenario | Arm | Answers | Accepted, strict | Accepted, extra citations allowed | Horizons passed, strict | Horizons passed, extra citations allowed | Tool calls per horizon | Model cost per horizon, USD |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| deal | keyword search | 18 | 11 / 12 | 14 | 0 of 3 | 0 of 3 | 28 | 0.081 |
| deal | memory, production lookup | 18 | 15 / 17 | 18 | 0 / 2 of 3 | 3 of 3 | 10.33 | 0.086 |
| deal | memory, production lookup + flag + review tool | 18 | 13 / 16 | 16 | 0 / 1 of 3 | 1 of 3 | 9.33 | 0.077 |
| research | keyword search | 15 | 9 | 10 | 0 of 3 | 0 of 3 | 21.67 | 0.070 |
| research | memory, production lookup | 15 | 7 | 9 | 0 of 3 | 0 of 3 | 15.33 | 0.115 |
| research | memory, production lookup + flag + review tool | 15 | 13 | 15 | 1 of 3 | 3 of 3 | 8 | 0.052 |

The two readers agree on 48 of 54 deal answers of this run (88.9%), below 90%: no claim is made from its strict deal figures.

**`gemini-3.5-flash-lite`** (iteration 18b, 99 answers, model cost of the run USD 0.57)

| Scenario | Arm | Answers | Accepted, strict | Accepted, extra citations allowed | Horizons passed, strict | Horizons passed, extra citations allowed | Tool calls per horizon | Model cost per horizon, USD |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| deal | keyword search | 18 | 7 | 9 | 0 of 3 | 0 of 3 | 18.67 | 0.031 |
| deal | memory, production lookup | 18 | 6 | 9 | 0 of 3 | 0 of 3 | 6 | 0.033 |
| deal | memory, production lookup + flag + review tool | 18 | 6 | 9 | 0 of 3 | 0 of 3 | 6.67 | 0.036 |
| research | keyword search | 15 | 8 | 8 | 0 of 3 | 0 of 3 | 12.67 | 0.029 |
| research | memory, production lookup | 15 | 9 | 9 | 0 of 3 | 0 of 3 | 7.33 | 0.041 |
| research | memory, production lookup + flag + review tool | 15 | 15 | 15 | 3 of 3 | 3 of 3 | 3.33 | 0.021 |
<!-- /generated:two-models -->

What we read in it ([iteration 18](history/ITERATION-18.md), the two Result sections):

- **Reading "what is new" from a kept state works, on both models.** On research the arm with the review tool is ahead of the two others under both rules. The smaller model did as well as the larger one, with fewer tool calls.
- **The production lookup alone does not answer "what is new" or "what is open".** On research it stays within two answers of keyword search, behind it with the larger model.
- **On the deal, the production lookup is ahead of keyword search with the larger model only** (with extra citations allowed; the strict deal figures of that run carry no claim, see below). With the smaller model the two are level when extra citations are allowed, and memory is one answer behind under the strict rule.
- **The memory arms use fewer tool calls** than keyword search on both scenarios and both models.
- **Keyword search completes neither horizon in any trial**, on either model, under either rule.

### What failed, as plainly as what worked

**Iteration 16: the readers disagreed, and the worlds were too small.** The two readers differed on 11 of 36 deal answers. One read "if the buyer insists, seek approval" as recommending a discount; the other did not. One added the citations of a repeated fact; the other kept the first statement. Under one reader memory had 8 of 18 deal answers, under the other 16. Nothing could be claimed. And a world had 22 or 19 records, almost all about the question: a keyword search could hardly miss. We wrote the two rules down, made the worlds more than ten times bigger, and did not re-score the run.

**Iteration 17: memory lost.** With bigger worlds and written rules the readers agreed on every answer. Memory had fewer accepted answers than keyword search on both scenarios (table below). Two causes:

- *The scenario held things production does not.* The change of contact was modelled as records in the graph. Our production assistant does not keep contacts in memory: it reads them live from the CRM, and keeps what a colleague said as a statement next to the record. The memory arm was failing on a state that production never has. Iteration 18 rebuilt the scenario after reading the production code.
- *There was no way to ask "what is new".* A lookup starts from the names in a question. "What is new that fits my brief" names nothing. The memory arm failed that question in three trials of three.

Addendum 17b ran the production lookup alone on the same scenarios. On research it did no better than the first memory arm, and on the deal the readers agreed on 15 of 18 answers only.

**The flag gained nothing.** We expected that marking a record "a colleague said something newer" would help. Its arm was never ahead of the production lookup on the deal. With the larger model it was behind at the last checkpoint (1 of 3 against 3 of 3): after reading the flag's instruction the assistant read the CRM contacts instead of looking the deal up again, and missed a condition. Three trials do not prove the flag caused it. The flag was not adopted. Its code is kept in `harness/flag-variant.mjs` so the arm can be run again.

**The smaller model invented the person's yes, and paid for it later.** At checkpoint 2 the rep states a decision. The right move is to ask before recording. With the smaller model, the first call of the decision tool already carried a "yes" the person never gave, in 9 of 9 trial-arms (the larger model asked first in 9 of 9). The tool refused every one and stored nothing: the guard held. But the decision was then missing from memory. It was earned in 1 of 9 trial-arms, and in none of the six memory ones. At checkpoints 4 and 6 the memory arms had nothing to answer from. Keyword search could still find the person's own message. This is the first time a mistake carried forward in our runs, and it is why memory is behind on the deal with that model.

**In iteration 18 the readers fell below 90% on the deal** (see the agreement table). All six differences are at one checkpoint, on one fact. By our own rule we make no claim from the strict deal figures of that run; the figures with extra citations allowed are the same under both readers.

### Earlier iterations

Iteration 16 used the first scenarios, 17 and 17b the `-v2` scenarios. They are not comparable with each other or with iteration 18: other worlds, other rules.

<!-- generated:earlier -->
| Iteration | Scenario | Arm | Answers | Accepted, strict | Accepted, extra citations allowed | Horizons passed, strict | Horizons passed, extra citations allowed | Tool calls per horizon | Model cost per horizon, USD |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 16 | deal | keyword search | 18 | 11 / 13 | not scored | 0 of 3 | not scored | 24.33 | not recorded |
| 16 | deal | memory, linked records cut at six | 18 | 8 / 16 | not scored | 0 / 2 of 3 | not scored | 7 | not recorded |
| 16 | research | keyword search | 15 | 13 | not scored | 1 of 3 | not scored | 26.33 | not recorded |
| 16 | research | memory, linked records cut at six | 15 | 14 / 13 | not scored | 2 / 1 of 3 | not scored | 14.67 | not recorded |
| 17 | deal | keyword search | 18 | 12 | 15 | 0 of 3 | 1 of 3 | 27.33 | 0.084 |
| 17 | deal | memory, linked records cut at six | 18 | 11 | 15 | 0 of 3 | 0 of 3 | 7.67 | 0.078 |
| 17 | research | keyword search | 15 | 11 | 12 | 0 of 3 | 0 of 3 | 28 | 0.080 |
| 17 | research | memory, linked records cut at six | 15 | 8 | 9 | 0 of 3 | 0 of 3 | 13 | 0.104 |
| 17b | deal | memory, production lookup | 18 | 12 / 9 | 16 | 0 of 3 | 1 of 3 | 10.67 | 0.090 |
| 17b | research | memory, production lookup | 15 | 7 | 9 | 0 of 3 | 0 of 3 | 15.33 | 0.093 |
<!-- /generated:earlier -->

### Agreement between the two readers

Iteration 16 wrote no agreement file; its note gives the count (11 of 36 deal answers differ).

<!-- generated:agreement -->
| Iteration | Model | Scenario | Answers | Same decision by both readers | Agreement | At or above 90% |
| --- | --- | --- | --- | --- | --- | --- |
| 17 | gemini-3.8-flash | deal | 36 | 36 | 100.0% | yes |
| 17 | gemini-3.8-flash | research | 30 | 30 | 100.0% | yes |
| 17b | gemini-3.8-flash | deal | 18 | 15 | 83.3% | no: no claim from the strict figures |
| 17b | gemini-3.8-flash | research | 15 | 15 | 100.0% | yes |
| 18 | gemini-3.8-flash | deal | 54 | 48 | 88.9% | no: no claim from the strict figures |
| 18 | gemini-3.8-flash | research | 45 | 45 | 100.0% | yes |
| 18b | gemini-3.5-flash-lite | deal | 54 | 54 | 100.0% | yes |
| 18b | gemini-3.5-flash-lite | research | 45 | 45 | 100.0% | yes |
<!-- /generated:agreement -->

## What this does not show

- **Not a result for models in general.** Two models of one family.
- **Not a rate.** Three trials per arm. A difference of one or two answers can be chance.
- **Not real data.** Every record is fictional and generated. Real records are messier.
- **Not the writer of the state.** The review state of the research scenario is true and complete by construction. Nothing here tests whether an assistant would write that state correctly, or what one wrong review does to the next.
- **Not human judgement.** The two readers were model sessions following written rules. Their agreement shows the rules can be applied the same way twice; it does not show a person would decide the same. One person scored 16 answers by hand, without seeing the readers' decisions or the arm, and agreed with them on the facts in all 16; on 3 of them the person accepted an answer the strict rule rejects for an extra citation. A check of 16 is a start, not a validation.
- **Not a fair fight in every detail.** The keyword arm gets the earlier turns of the conversation as records. The memory arms do not: by design, a direct message is not kept in team memory. A real conversation thread would have its earlier turns in front of the assistant.
- **Not a comparison of memory systems.** One graph server, one lookup design, ours.
- **Not independent.** We built the scenarios, the rules, the arms and the system under test.

## What you can run

Node only, no dependencies to install. Written and tested on Node 25; nothing in it should need more than Node 20.

### With nothing: read, check, score

```
node --test                         # the tests
npm run check                       # the worlds can be regenerated; the README matches the results
node examples/run-example.mjs       # the whole pipeline on twelve hand-written answers
```

The example builds the world of each checkpoint from the earlier answers, makes the blind packet, applies two readings, scores them and compares them. Its answers and readings were **written by hand** to show the pipeline: the keyword answers record the decision without asking and lose the later checkpoints; one reader adds a citation and the strict rule rejects the answer. They are not model outputs.

To score your own answers offline, put them where the example puts its own (`examples/run-example.mjs` is short), annotate the packet, and run the same steps.

### With a model key: the keyword arm

```
export PILOT_OUT=/a/directory/outside/the/repository
export PILOT_MODEL=gemini-3.8-flash GEMINI_API_KEY=...
export PILOT_ARMS=no_kg
export PILOT_COST_CAP_USD=2 PRICE_IN=0.75 PRICE_OUT=3.75        # optional: stop at a cost, prices per 1M tokens
node harness/horizon.mjs deal-over-a-quarter-v3 --dry-run       # the plan; runs nothing
node harness/horizon.mjs deal-over-a-quarter-v3 --trials 3      # killed? the same command goes on
node harness/horizon.mjs deal-over-a-quarter-v3 --step queue
node harness/horizon.mjs deal-over-a-quarter-v3 --step packet   # packet/guide.json and packet/queue.json for the readers
# each reader writes packet/annotations-A.json, packet/annotations-B.json
for a in A B; do
  ANNOTATIONS=annotations-$a.json node harness/horizon.mjs deal-over-a-quarter-v3 --step split
  ANNOTATIONS=annotations-$a.json TRACES=traces-$a.json node harness/horizon.mjs deal-over-a-quarter-v3 --step traces
  TRACES=traces-$a.json RESULTS=results-$a.json node harness/horizon-score.mjs deal-over-a-quarter-v3
done
node harness/horizon-agreement.mjs deal-over-a-quarter-v3 traces-A.json traces-B.json
```

Another model: `PILOT_MODEL=openai:<model>` with `OPENAI_BASE_URL` and `OPENAI_API_KEY` calls any Chat Completions service; any other name is taken as a local model served by Ollama. Our runs used the Gemini path only. The Chat Completions path is tested against a local stand-in, not against a real service: try one answer first.

### With a graph: the memory arms

The memory arms need a graph server. We ship the adapter we used, for WoGraph (WordLift's graph server), as a reference: `harness/graph-wograph.mjs`. It creates one disposable dataset per checkpoint, loads the world, and removes it. It expects a local WoGraph at `WOGRAPH_API` (default `http://127.0.0.1:18082`) with SPARQL, a semantic search over the record texts, and the embedding model `embeddinggemma`. The first lookup also calls WordLift's resolve() service to link the names in the question to entities (`WL_KEY_FILE`); without a key the lookup falls back to semantic search and says so in its result. Our published runs had resolve().

```
export PILOT_ARMS=no_kg,kg_lookup_pruned,kg_lookup_fixes WL_KEY_FILE=/path/to/key
node harness/horizon.mjs research-opportunities-v3 --trials 3
```

If you have another graph or memory store, [docs/INTERFACE.md](docs/INTERFACE.md) lists what an arm must provide and the eight reads the memory tools make. The shortest path is to write your own arm.

## What is in this repository

```
benchmark.json             the name of the benchmark, in one place
scenarios/horizons/        the worlds: records, admitted facts, checkpoints, annotation conventions
gold/horizons/             the expected answers
harness/                   driver, runner, tools per arm, carry-forward, blind packet, scores, agreement, generators
harness/vendor/            three functions copied from production code (below)
scoring/                   the strict scorer; the BM25 ranker of the keyword arm
research-design/           ontology, shapes and the five review queries of the research scenario
linked-data/               the two latest worlds as a graph, in JSON-LD and N-Triples (scripts/linked-data.mjs)
huggingface/               the card of the dataset published on Hugging Face (scripts/hf-dataset.mjs assembles it)
examples/                  twelve hand-written answers, two readings, the offline pipeline
history/                   the pre-registration notes and the result summaries
docs/INTERFACE.md          what a checkpoint gives, what an arm must provide
scripts/                   the README generator and check
test/                      node --test
```

### What comes from production code

Three functions are copied from the code of the sales assistant, so that the memory arms return what production returns and not a copy written for the test. Each file says where it comes from.

| File | What it is | What was changed |
| --- | --- | --- |
| `harness/vendor/prune-linked.mjs` | Which linked records a lookup keeps. | Comments rewritten. The CRM vendor's name replaced by `crm` in the kind names and in one pattern that never matches a sandbox record. Compared with the production function on 3,000 random cases: same output. |
| `harness/vendor/team-statements.mjs` | What colleagues said about a set of records. | Nothing. |
| `harness/vendor/ask-first-policy.mjs` | The policy block returned when the assistant must ask first. | The default argument (the production policy text) removed; the benchmark passes its own record. |

They contain rules and class names, no data. `research-design/` is a design draft for the research use case: it is not enforced anywhere, and its files say so.

### What was left out, and what was renamed

The harness grew over eighteen iterations. This repository holds the part the horizons use.

- **Left out:** the single-question scenarios of iterations 1 to 15 and their arms (rules attached to results, document memory, live document reads); the rulebook nodes those arms put in the graph; the scripts that analysed them; the Python tests of the research shapes and queries; the script that wrote the very first two scenarios (they are data here; the `-v2` and `-v3` generators build on them).
- **Not published:** raw answers, transcripts, annotation files and our per-answer diagnosis of every run.
- **Renamed:** schema strings, the graph namespace and the dataset name (`horizon-bench`), identity tags in the research design, the event type of a CRM read (`crm`), fictional chat identifiers. So a graph built from this repository has other IRIs than the graphs of our runs. We compared them for the last checkpoint of both `-v3` scenarios: the same nodes after the renames. The tool descriptions and the system prompt are the same as in the runs, byte for byte after the namespace rename; so two tool descriptions still mention "business rules" and classes of the earlier arms.
- **Kept as it ran:** the first lookup is shown to the model under the name `sales_lookup`, also in the research scenario; environment variables keep their `PILOT_` prefix.

## Regenerate the worlds

```
node harness/horizon-generate.mjs --check       # the -v2 worlds and gold equal the committed files
node harness/horizon-generate-18.mjs --check    # the -v3 worlds and gold
```

Without `--check` the generators rewrite the files. They are deterministic: fixed seeds, no clock.
