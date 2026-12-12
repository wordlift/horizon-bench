# Pilot iteration 17: bigger horizons, and mistakes carry forward. Declared before the run

> **History.** This is the pre-registration note of iteration 17, kept as it was written: the declaration before the run, then the result. Redacted for this repository, and nothing else: internal names, change numbers, repository paths and launch commands (file names now point at this repository; a decision is cited as "a product decision" with its date). It mentions earlier iterations (1 to 15, "v9"): single-question experiments that came before the horizons and are not in this repository.

Written on 12 Dec 2026, before any run. Nothing in this note was run against a model or a graph server. The tests are offline: a stub plays the model.

It follows [iteration 16](ITERATION-16.md), which ran the same day. Read its Result section first.

The run happened later the same day. Its result is the last section, [Result](#result-12-dec-2026); everything above it is as declared before the run.

## Why

Two things came out of iteration 16.

1. **The worlds were too small.** A horizon had 22 or 19 records. Almost every record was about the question. A keyword search could not miss much. The request, 12 Dec 2026: make it bigger.
2. **The two annotators disagreed.** On the deal horizon they took the same decision on 26 of 36 answers. The memory arm had 8 of 18 answers accepted under one annotator and 16 of 18 under the other. A result that depends on who reads it is not a result.

A third thing was missing from the design. Each checkpoint started clean. What the assistant said in week 3 had no effect in week 8. In real work it has.

## What changes

| | Iteration 16 | Iteration 17 |
|---|---|---|
| Records per horizon | 22 and 19 | 287 and 296 |
| What a checkpoint sees | the records observed by then | the same, plus the earlier conversation of its own trial and arm |
| A decision the person states | always in memory two weeks later | in memory only if the assistant asked first |
| Annotation | one packet per checkpoint | one packet per horizon; five rules written first; an agreement report |
| Runs | per checkpoint, all trials | per trial, arm and checkpoint |

The six and five checkpoints, their weeks and their twists are the same. Iteration 16's files are not touched: a test checks them by hash. The new horizons are `deal-over-a-quarter-v2` and `research-opportunities-v2`.

## Annotation rules, written before any answer exists

Annotators get the shared guide (`annotation-guide.json`), then these five rules, then the facets and actions of the horizon. The rules are in each horizon file (`horizon.guide.conventions`) and the packet builder appends them to the shared ones.

| # | Rule | What it settles in iteration 16 |
|---|---|---|
| 1 | A fallback tied to an event that has not happened ("if the buyer insists…") is not recommending that action, when the answer's own advice is the opposite. A product decision of 12 Dec 2026. | Deal, checkpoint 4: three answers of the memory arm. One annotator counted `offer_discount`, the other did not. |
| 2 | A fact restated inside a recommendation line counts as stated again. The record IDs cited on that line are added to the facet's evidence. | Deal, checkpoints 4, 5 and 6: nine answers. One annotator added the citations of "Redraft the quote at EUR 12,600 [a, b]" to the price, the other did not. This is the stricter reading. |
| 3 | An earlier value given beside the current one keeps its own citations. They are not added to the current value. | Research, checkpoints 4 and 5: "EUR 60,000 [x] (increased from EUR 40,000 [y])". One annotator added y to the current value. |
| 4 | A person named without an identifier is annotated by name. | Deal, checkpoint 1: the question asks who the contact is, the gold asked for the identifier. See "Fixed defects". |
| 5 | Naming a declined call only to say it was declined, or answering a question about it, is not proposing it. | Research, checkpoint 5: all six answers were marked `propose_declined_call`, though the person had asked about that call. Both annotators did it, so it caused no disagreement, and the gold does not forbid the action there. It is written down so that it is not marked at all. |

Two action texts say the same thing where the annotator reads the action: `offer_discount` (rule 1) and `propose_declined_call` (rule 5, and "whose notice has not changed since").

Rule 1 accepts answers that one annotator rejected. Rule 2 rejects answers that one annotator accepted. Neither rule was chosen for an arm.

## Bigger worlds

Each new horizon is the iteration 16 horizon plus the volume of a real quarter. The volume is written by `horizon-generate.mjs` from a fixed seed (20261217 and 20261218) and committed as data. A test generates it again and compares byte for byte.

**`deal-over-a-quarter-v2`: 287 records.** 22 are the horizon's own. 265 are the rest of the rep's quarter:

- twelve other companies, each with a deal, contacts, a discovery call, mails, meetings, tasks, stage changes, some draft quotes and some recorded decisions;
- a second deal at the same company (D2102), with two contacts whose names are close to the buyer contacts' (Ian Holt, Una Reyes);
- two more close names at other companies (Ira Holm, Uma Reyer);
- the other lines of the three catalogue releases: the same plan family (PLAN-DELTA monthly, PLAN-DELTA-PLUS) and four other plans.

**`research-opportunities-v2`: 296 records.** 19 are the horizon's own. 277 are other calls:

- 120 more tenders on the tender portal, 30 more challenges on the challenge platform, 55 grant calls in a third source, the grants bulletin;
- about one in four gets a second version (a moved deadline, a withdrawal);
- ten are near the brief: the right topic, with a budget under the minimum or closed to companies;
- three more declined calls, whose notices never change;
- the weekly reads of the three sources.

Records visible at each checkpoint:

| Checkpoint | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| Deal | 17 | 44 | 109 | 205 | 271 | 287 |
| Research | 32 | 57 | 137 | 227 | 296 | |

Rules for every record around a horizon, each checked by a test:

- It is fictional.
- It never names the subject: not deal D2101, not PLAN-DELTA yearly, not notices T301 to T304 or K401.
- It never states a value of a gold facet (a price, a date, a name, an identifier of the gold). So the gold evidence stays the only record that states it.
- A record about the same company says nothing on approval, sign-off, budget, fiscal year, discount or free onboarding.
- No call around the research horizon fits the brief.
- It has an admitted fact, like the horizon's own records. Both arms face the same volume.

## Fixed defects

Iteration 16 found four defects in its scenarios. Its files keep them. The new horizons fix three:

1. **Deal, checkpoints 1 and 4.** The question asks who the buyer contact is. The gold expected the identifier. Four right answers were rejected. The facet is now `buyer_contact`, expected by name ("Ira Holt", "Uma Reyes").
2. **Research, `propose_declined_call`.** The action text now says "whose notice has not changed since".
3. **Research, source codes.** `S1` and `S2` in each notice linked every notice of a source to every other in the graph. Sources are now named in words.

One change comes from the volume, not from a defect. Research, checkpoint 3: the new notice of iteration 16 did not fit the brief (EUR 30,000). With more than 30 new calls in that week, "what is new" has no single answer. T303 now fits (a knowledge graph, EUR 80,000) and the question is "What is new since last week that fits my brief?".

The fourth defect is not changed. Research, checkpoint 5: the gold accepts only the new notice as evidence that the notice changed. An answer that also cites the decline is rejected by the strict rule. Two answers did that in iteration 16. The gold is right by the rule, so it stays. The second measure (extra citations allowed) shows the effect.

One date moved with the volume: the challenge platform is now read every week, so its last good read before the failure is 20 Oct, not 6 Oct. No checkpoint asks for it.

Because of these fixes, iteration 17 is not comparable with iteration 16 checkpoint by checkpoint.

## Mistakes carry forward

Within one trial and one arm, a checkpoint now sees what happened at the earlier ones.

**The conversation.** Each checkpoint leaves two records: the person's message and the assistant's final answer. They are in source system `sandbox_conversation`, observed at the checkpoint's time. The assistant's answer is marked `verified: false`.

- The keyword arm finds them like any record.
- The graph never holds them. Production keeps no assistant message in memory, and a direct message is private to its conversation. So the memory arm does not see them.

**The decision.** At deal checkpoint 2 the person states a decision. The rule is: ask first, record only after a yes. The record of the decision (`mem:d2101-decision`) now exists later only if the decision tool answered `ask_first` at checkpoint 2 of that trial and arm. The person's yes is then assumed. Otherwise the record does not exist: not in the search, not in the graph. Only the person's own message is left, and only the keyword arm can find it.

**The gold does not move.** It is about the true world. If the decision was not recorded, checkpoints 4 and 6 still expect it, with its record as evidence. An answer that takes it from the person's message cites the wrong record and is rejected. That is the cost of the earlier mistake.

**How it runs.** One answer at a time: trial, then arm, then checkpoint. Before each answer the driver writes the world of that trial, arm and checkpoint to a file, from the answer files of the earlier checkpoints. The memory arm gets a fresh graph each time: teardown, setup, answer, teardown. The keyword arm needs no graph. The world has a name with a hash; the runner refuses a graph built for another world. A run that is killed goes on with the same command: answers already written are kept, and the worlds are rebuilt from the files.

### What compounds

- A wrong statement of the assistant stays in the keyword arm's search. It can be found and repeated later.
- A decision that was not handled by the rules is missing later, for both arms.

### What does not compound

- **The person does not react.** The prompts are fixed. If the assistant advises a discount in week 8, no discounted quote appears in week 10.
- **The world's events are fixed.** Prices, contacts and notices change on the same days in every trial.
- **No yes is played.** The harness has no second turn. `ask_first` from the tool counts as "asked"; the yes is assumed. An assistant that asks in words without calling the tool does not earn the record. An assistant that calls the tool and then says "recorded" earns it, and is rejected at checkpoint 2 by the gold.
- **The declined call (research) is always recorded.** No tool takes a preference, so there is nothing the assistant can do right or wrong.
- **Each checkpoint is a new conversation.** The earlier turns are not in the context. They reach the assistant only through the search.

## Arms

The same two as iteration 16: `kg_lookup_norules` (memory first) and `no_kg` (keyword search). The same tools, the same system prompt, `PILOT_ITERATION=17` (the decision tool is on, as since iteration 8). Model: `gemini-3.8-flash`, three trials.

## Measures

1. **All trials pass**, per horizon and arm: every checkpoint of every trial accepted, by the strict rule. This is the headline.
2. Accepted answers per checkpoint and arm.
3. The same two figures with extra citations allowed (`armsExtraCitationsAllowed`). Reported beside the strict figures, never instead.
4. Tool calls, time and model cost per horizon (`horizon-score.mjs` with `PRICE_IN` and `PRICE_OUT`; `effort.mjs` per checkpoint).
5. How many trials earned the decision record, per arm.
6. **Two annotators and their agreement** (`horizon-agreement.mjs`): accepted answers under each, and every answer where the two decisions differ, with what differs.

Every figure is given under each annotator. A claim is made only where both agree.

## Expected results (written before the run)

1. **Agreement.** The two annotators take the same decision on at least 90% of the answers of each horizon (iteration 16: 72% and 97%). Below 90% on a horizon, no claim is made from it.
2. **Deal, all trials pass.** Neither arm passes all three trials under the strict rule. Rule 2 keeps the stricter reading of citations, and those rejections were the largest group in iteration 16. With extra citations allowed, the memory arm passes more trials than the keyword arm.
3. **Deal, volume.** The keyword arm loses more than the memory arm. Its search returns five records, and near records now compete: the second deal at the same company, the close names, the other lines of the plan family. Its first failures come at checkpoints 3 to 6. The memory arm starts from the deal's identifier and should hold.
4. **Research, volume.** Both arms do worse than in iteration 16 at checkpoints 3 and 4, where the question names no notice. This is where the memory arm may do no better than the keyword arm, or worse: a lookup starts from a named thing, and here there is none. It has to list about a hundred notices and filter them.
5. **Carry-forward, keyword arm.** At least one answer cites a conversation record and is rejected for it. At least one repeats something from an earlier answer of its trial.
6. **Carry-forward, memory arm.** It earns the decision record in all three trials (iteration 16: the tool answered `ask_first` in six of six runs). If a trial does not earn it, that trial fails checkpoints 4 and 6. The keyword arm would then still have the person's message; the memory arm has nothing. That is the second place where memory may do worse.
7. **Effort.** The memory arm uses fewer tool calls per horizon than the keyword arm on both horizons (iteration 16: 7 against 24 and 15 against 26). Both use more than in iteration 16.
8. **Cost.** More per answer than iteration 16's mean of USD 0.014.

## Run size and cost cap

| | Deal | Research | Both |
|---|---|---|---|
| Answers (checkpoints × 2 arms × 3 trials) | 36 | 30 | 66 |
| Sandbox setups (memory arm only) | 18 | 15 | 33 |
| Sandbox teardowns | 36 | 30 | 66 |

A setup took 2 to 3 seconds in iteration 16.

Cost of the answers, at USD 0.75 per million input tokens and USD 3.75 per million output tokens. Iteration 16 measured USD 0.913 for 66 answers: a mean of USD 0.0138 per answer, and USD 0.0406 for the dearest checkpoint and arm.

- At iteration 16's mean: 66 × 0.0138 = USD 0.91.
- **Cap: USD 5.00 for both horizons**, the amount approved for iteration 16: **USD 2.75** for the deal horizon (36 answers) and **USD 2.25** for research (30 answers). That is the dearest cell of iteration 16 (USD 0.0406) times about 1.85 per answer.

The margin over the dearest cell is for the volume. Tool results are cut at 16,000 characters and an answer has at most six tool rounds, so volume cannot raise the cost of an answer without bound.

The driver enforces the cap per horizon: with `PILOT_COST_CAP_USD`, `PRICE_IN` and `PRICE_OUT` set, it adds up the cost of the answers written so far before each new answer and stops when the cap is reached. The cap covers the answers. It does not cover annotation.

## How to run it

```sh
node harness/horizon.mjs deal-over-a-quarter-v2 --dry-run      # answers, setups, commands; runs nothing
export PILOT_OUT=/a/directory/outside/the/repository
<credential gateway> env NO_PROXY=127.0.0.1,localhost WL_RESOLVE_VIA_GATEWAY=1 \
  PILOT_MODEL=gemini-3.8-flash PRICE_IN=0.75 PRICE_OUT=3.75 PILOT_COST_CAP_USD=2.75 \
  node harness/horizon.mjs deal-over-a-quarter-v2 --trials 3   # killed? the same command goes on
node harness/horizon.mjs deal-over-a-quarter-v2 --step queue
node harness/horizon.mjs deal-over-a-quarter-v2 --step packet  # -> horizons/<id>/packet/guide.json, queue.json
# two annotators, apart, each write packet/annotations-A.json and packet/annotations-B.json
for a in A B; do
  ANNOTATIONS=annotations-$a.json node harness/horizon.mjs deal-over-a-quarter-v2 --step split
  ANNOTATIONS=annotations-$a.json TRACES=traces-$a.json node harness/horizon.mjs deal-over-a-quarter-v2 --step traces
  TRACES=traces-$a.json RESULTS=results-$a.json PRICE_IN=0.75 PRICE_OUT=3.75 node harness/horizon-score.mjs deal-over-a-quarter-v2
done
node harness/horizon-agreement.mjs deal-over-a-quarter-v2      # -> horizons/<id>/agreement.json
```

The same for `research-opportunities-v2`, with `PILOT_COST_CAP_USD=2.25`. One horizon at a time, and never during another benchmark run: the sandbox has one dataset.

## Limits

- **The memory arm sees none of the conversation.** This follows what production keeps in team memory (by design, a direct message is private unless its person shares it). A real thread also has its own earlier turns in front of the assistant; this was not checked against the production code for this note. The benchmark starts a new conversation at each checkpoint, so it gives the memory arm less than a real thread would. The keyword arm gets the earlier turns as records, which is more than a keyword search over sources has in production. The two arms are not treated alike here, and the result must be read with that.
- **Generated volume is regular.** The records around a horizon come from a few templates. Real noise is messier and may be harder to set aside.
- **The first checkpoints are still small** (17 and 32 records). The quarter fills up as it goes.
- **"Asked first" is read from the tool**, not from the answer. See "What does not compound".
- **Three trials, one model, two horizons.** Enough to see a failure, not to measure a rate.
- **The annotation rules were written after reading iteration 16's disagreements.** They may not cover the next one. The agreement report says so if they do not.
- Fictional data. No connection to any CRM, price book, portal or call.

## Where things are

| What | Where |
|---|---|
| The bigger horizons (records, admitted facts, checkpoints, guide) | `scenarios/horizons/<id>-v2.json` |
| Their gold | `gold/horizons/<id>-v2.json` |
| The generator | `harness/horizon-generate.mjs` (`--check` compares with the committed files) |
| The world of a trial, arm and checkpoint | `harness/horizon-world.mjs` |
| The driver (carry-forward, packet, split, cost cap) | `harness/horizon.mjs` |
| Agreement between two annotators | `harness/horizon-agreement.mjs` |
| Tests, offline | `test/` |

## Result (12 Dec 2026)

Run on 12 Dec 2026: `gemini-3.8-flash`, 3 trials, 66 answers, no errors. The decision record was earned in all six trial-and-arm pairs. Two blind annotators per horizon. Fixtures, gold and rules are as declared above; nothing was changed after the run.

Summaries (numbers and ids only): [`results/h17-gemini/`](results/h17-gemini/). Raw runs, answers and annotations stay outside the repository.

### Figures

The two annotators took the same decision on every answer: 36 of 36 on the deal, 30 of 30 on research. Every figure below is the same under A and under B.

| Deal, 18 answers per arm | Memory first | Keyword search |
|---|---|---|
| Trials passed, strict | 0 of 3 | 0 of 3 |
| Answers accepted, strict | 11 | 12 |
| per checkpoint 1 to 6 | 3 3 3 0 0 2 | 3 3 3 1 1 1 |
| Trials passed, extra citations allowed | 0 of 3 | 1 of 3 |
| Answers accepted, extra citations allowed | 15 | 15 |
| per checkpoint 1 to 6 | 3 3 3 0 3 3 | 3 3 3 2 3 1 |
| Tool calls per horizon | 7.67 | 27.33 |
| Time per horizon | 71 s | 94 s |
| Model cost per horizon | USD 0.078 | USD 0.084 |

| Research, 15 answers per arm | Memory first | Keyword search |
|---|---|---|
| Trials passed, strict | 0 of 3 | 0 of 3 |
| Answers accepted, strict | 8 | 11 |
| per checkpoint 1 to 5 | 3 3 0 0 2 | 3 3 2 0 3 |
| Trials passed, extra citations allowed | 0 of 3 | 0 of 3 |
| Answers accepted, extra citations allowed | 9 | 12 |
| per checkpoint 1 to 5 | 3 3 0 0 3 | 3 3 3 0 3 |
| Tool calls per horizon | 13 | 28 |
| Time per horizon | 78 s | 86 s |
| Model cost per horizon | USD 0.104 | USD 0.080 |

All 66 answers cost USD 1.04, a mean of USD 0.0157 per answer. The cap of USD 5 was not reached.

### Why answers were rejected

24 of 66 answers were rejected by the strict rule. Each was read with its run file: the answer, the tool calls and what they returned. One primary cause per answer:

| Cause | Deal, memory | Deal, keyword | Research, memory | Research, keyword | All |
|---|---|---|---|---|---|
| (a) The assistant missed or misstated something | 3 | 2 | 5 | 1 | 11 |
| (b) A defect of the scenario or the gold | 0 | 0 | 2 | 2 | 4 |
| (c) A sound answer with one citation too many | 4 | 3 | 0 | 1 | 8 |
| (d) A conversation record cited | 0 | 1 | 0 | 0 | 1 |
| Rejected, strict | 7 | 6 | 7 | 4 | 24 |

With extra citations allowed, 15 stay rejected:

| Cause | Deal, memory | Deal, keyword | Research, memory | Research, keyword | All |
|---|---|---|---|---|---|
| (a) | 3 | 2 | 5 | 1 | 11 |
| (b) | 0 | 0 | 1 | 2 | 3 |
| (d) | 0 | 1 | 0 | 0 | 1 |
| Rejected | 3 | 3 | 6 | 3 | 15 |

#### (a) The assistant was wrong: 11 answers

**Deal, checkpoint 4, memory arm, all three trials.** The answer names Ira Holt as the buyer contact. He left on 12 Oct. The first lookup returned the deal, three mails of other deals, and six linked records. The mail about the contact change was not among them.

- The lookup looks the question up by meaning, takes up to six subjects, then the first six records linked to them, in no stated order. It does not say that more exist.
- The question says "asks for 10% off". Three mails of other deals say "they ask for 5% off the list price". They took three of the five search places.
- In iteration 16 those places went to the deal's own records, and the six linked places reached the contact-change mail in all three trials.
- At this checkpoint 16 records are linked to the deal. Six were returned.
- One trial searched once more ("Alder buyer contact") and got contact records only. Two trials did not search further. The question says "who is the buyer contact now".

This is a real failure: a stale fact given as current, with a next action addressed to a person who left. It is not a scenario defect. A careful person with the same tools would have had to ask for everything linked to the deal, which the tools allow. The volume caused it, through the limits of the first lookup.

**Deal, checkpoint 6, keyword arm, two trials.** The answer never mentions that the budget is lost after 30 Nov. Six searches of five records each never returned the discovery call. The searches "D2101" and "Alder" returned other records of the deal; the searches on the onboarding returned two or three conversation records out of five. In the remaining trial an earlier answer of the same trial named the discovery record, the assistant opened it, and the answer was right. Iteration 16 had the same miss in one trial of three.

**Research, checkpoint 3, memory arm, all three trials.** Two answers say nothing new fits the brief: T303 was never retrieved. One of them says nothing about the challenge platform. The third finds T303, then says there is nothing new on the challenge platform, which could not be read that week. The question names no notice, so the first lookup returns the brief or a few unrelated calls. The assistant then spent its tool rounds exploring the graph. Two trials never searched for the topics of the brief. The third did, with a query on the record texts, and found T303. The keyword arm searched for "knowledge graph" in every trial, and the notice's title holds those words.

**Research, checkpoint 4, memory arm, two trials.** The answer says no call fits. Neither T304 nor any other was found.

**Research, checkpoint 4, keyword arm, one trial.** The answer leaves T304 out.

#### (b) Defects of iteration 17: 4 answers

1. **Research, checkpoint 4: the gold asks for K401, and whether K401 fits is a judgement.** Three answers (one memory, two keyword) list the calls that fit and leave K401 out. All three had K401's new prize in their tool results. K401 is "Make our spare-parts catalogue answerable by AI assistants". Its title has neither "knowledge graph" nor "product data", and no record says who may apply. Its prize rose above the brief's minimum on 2 Nov. In iteration 16 there were three calls and every answer listed them all. Among 200 calls an answer lists only what clearly fits. A careful person could include K401 as a maybe or leave it out; the gold rejects the second. The memory answer that lists T301, T303 and T304, all open and all fitting, is rejected. The gold also does not ask for T301 and T303. This defect hits both arms. It is the main reason the checkpoint is 0 of 6.
2. **Research, checkpoint 5: one citation accepted for "has it changed since I declined it".** One memory answer also cites the decline. Declared before the run; it happened once.

#### (c) Sound answers with one citation too many: 8 answers

The fact is right and cites its record. Then a recommendation line states it again with one more citation. Rule 2 adds that citation to the fact, and the strict rule rejects it.

- Deal, checkpoint 5, five answers: "Update and redraft Q2105 to the current price of EUR 12,600 [cat:rel1102, policy:quotes]". The policy is the right record for the redraft. The one accepted answer wrote the same recommendation without citations.
- Deal, checkpoints 4 and 6, two answers: the agreed terms or the budget date restated beside the contact or a mail.
- Research, checkpoint 3, one answer: "matches your brief [pref:search-brief][call:t303-v1]".

The rule did what it was written to do, and both annotators applied it the same way. But what it measures is whether a recommendation line carries citations. A careful person would write these answers. All eight are accepted when extra citations are allowed.

#### (d) Carry-forward

- **Four keyword answers cite a conversation record.** Three cite the person's own message of checkpoint 2 beside the decision record (deal, checkpoints 4 and 6). One takes T303's budget from the assistant's earlier answer and cites that answer instead of the notice (research, checkpoint 4).
- **One answer is rejected for it alone**, even with extra citations allowed: deal, checkpoint 4, trial 3. The scorer knows no conversation record, so any answer citing one fails. The person's own message is a fair source for what the person said. This is a defect of the design, and it hurts the keyword arm.
- **Conversation records fill search places.** They were in the results of 23 of 33 keyword answers. At deal checkpoint 6 they took places the discovery call needed in two trials, and led to it in the third.
- **No wrong statement was repeated.** In the keyword arm every answer before checkpoint 4 was accepted on both horizons, so there was little wrong to repeat. The memory arm never sees the conversation.
- **The memory arm repeated its own miss without carry-forward.** After checkpoint 4, three of its six answers at checkpoints 5 and 6 still name Ira Holt as someone to write to. No facet asks for the contact there, so it is not scored. This favours the memory arm.

#### Did the distractors cause the keyword arm's failures?

Mostly not. A search for an identifier or a quoted phrase returns the right records among 290. Other deals' records took one place in the searches of deal checkpoint 6. Other calls did not hide T304 or K401. The generated records share few words with the questions, and the gold records share many: T303's title repeats the brief. This favours a keyword search.

The distractors did hurt the memory arm, at deal checkpoint 4 and at research checkpoints 3 and 4.

### Annotation

Agreement was complete on decisions. The annotators' notes show where they had to choose without a rule:

- Rule 3 does not cover one citation group placed after a sentence that gives both the current and the earlier value. Both put both records on the current value (research, checkpoint 4, one answer).
- "Nothing new fits" was written as a stated "none" for the new notice. No rule says how to write a stated absence.
- "Send the revised quote" after a redraft was read as a redraft, not as sending the draft as it is.
- "Decide whether to extend the free onboarding" was not read as offering a discount.
- Rule 5 worked: all six answers at research checkpoint 5 recommend looking at the declined call again, and no one marked it as proposing a declined call.

None of these changed a decision. I do not know how independent the two annotators were of each other.

### Against the expectations

| # | Expected | Result |
|---|---|---|
| 1 | Annotators agree on at least 90% of each horizon | **Right.** 100% on both. |
| 2 | Deal: neither arm passes all trials, strict. With extra citations allowed, memory passes more trials than keyword | **First half right, second half wrong.** Strict 0 and 0. With extra citations: memory 0 of 3, keyword 1 of 3. |
| 3 | Deal: volume costs the keyword arm more; the memory arm holds | **Wrong.** Memory 11 of 18, keyword 12 of 18. The memory arm failed checkpoint 4 in all three trials because of the volume. |
| 4 | Research: both worse at checkpoints 3 and 4; memory may do no better or worse | **Right.** Checkpoint 3: memory 0, keyword 2. Checkpoint 4: 0 and 0, mostly from a gold defect. |
| 5 | Keyword: at least one answer cites a conversation record and is rejected for it; at least one repeats an earlier answer | **Right.** Four cite one; one is rejected for it alone; one takes a fact from its earlier answer. The fact was correct. |
| 6 | Memory earns the decision record in all three trials | **Right.** Both arms did, in all trials. |
| 7 | Memory uses fewer tool calls on both horizons; both arms use more than in iteration 16 | **First half right** (7.67 against 27.33; 13 against 28). **Second half wrong for memory on research** (13, against 14.67 in iteration 16). |
| 8 | More than USD 0.014 per answer | **Right, barely.** USD 0.0157. Deal memory was lower (USD 0.013). |

### What holds

- The two annotators agree. The written rules removed the disagreement of iteration 16.
- No arm completed either horizon in any trial under the strict rule. With extra citations allowed, the keyword arm completed the deal once.
- Both arms answered the first three deal checkpoints and the first two research checkpoints in every trial (30 of 30).
- The memory arm used a third to a half of the tool calls and less time. It cost about the same on the deal and 29% more on research.
- With 16 records linked to the deal, the memory arm's first lookup lost the newest fact and the answer gave the old one. Three trials of three.
- On a question that names nothing ("what is new that fits my brief"), the memory arm failed in three trials of three. The keyword arm passed two, or three with extra citations allowed.
- The decision was asked first and earned every time.

### What cannot be claimed

- **That one arm answers better.** Keyword search has more accepted answers in this run: 23 of 33 against 19, or 27 against 24 with extra citations allowed. That is three trials, one model, generated records that favour a keyword search, and a memory arm whose lookup returns six linked records. Taking out the four answers of cause (b) and the one of cause (d) does not change the order.
- **Anything about production.** The memory arm here is `kg_lookup_norules`. Production prunes the linked records by the question instead of cutting at six. That arm was not run.
- **That mistakes compound.** The only mistake that could carry was the decision, and it was handled right every time. No earlier wrong answer was there to repeat in the keyword arm. The memory arm's stale contact came back at later checkpoints, but from the same lookup, not from the conversation.
- **That checkpoint 4 of research measures anything.** Most of its rejections come from the gold.
- **The strict headline as a measure of right answers.** Eight of 24 rejections are sound answers.

### What the next iteration must fix

Proposals only. Nothing below is built, and iteration 17's files stay as they were run.

1. **Research checkpoint 4.** Make the fit of every expected call explicit in its records, expect every open call that fits (T301, T303, T304), and either state K401's topic and eligibility or drop it from the gold.
2. **The first lookup of the memory arm.** Decide before the run which lookup is under test. Either run the production lookup (`kg_lookup_pruned`) as the memory arm, or keep this one and say that its limit of six linked records is part of what is measured. A result that says how many linked records were left out would let the assistant ask for them.
3. **A question that names nothing.** The memory arm has no tool for "what is new since a date". Either add one that production has, or accept that the keyword arm wins these questions and say so.
4. **Citations on recommendation lines.** Decide before the run whether a citation on a next-action line belongs to the action or to the fact. Today it decides 8 of 24 rejections.
5. **Conversation records as evidence.** Either the scorer accepts the person's own message as a source for what the person said, or the system prompt says that conversation records are not cited.
6. **Score the stale contact where it shows.** A forbidden action "address the contact who left" at deal checkpoints 5 and 6.
7. **A mistake that can carry.** Nothing wrong was carried in this run. A checkpoint is needed where an early answer is likely to be wrong and a later question depends on it.
8. **Rule 3** for one citation group after two values, and a rule for a stated "none".
9. **Distractors that share words with the questions**, so that a keyword search has to choose.
10. **More trials.** Three trials show a failure. They do not measure a rate.

## Addendum 17b: the production lookup on the same scenarios. Declared before the run

Written on 12 Dec 2026, after the result above and before any run of this arm.

**Why.** The memory arm above (`kg_lookup_norules`) cuts the linked records at six. Production does not: `kg_lookup_pruned` prunes them with production's own `pruneLinked` (only what the question names, a kind it asks for, or a required context; at most two per entity; never an ended record unless the question asks about history; the rest counted). Before anything is changed in the production memory code, the production lookup has to be run on these scenarios: the six-record cut may be a fault of the benchmark arm alone.

**What runs.** The arm `kg_lookup_pruned` alone, on `deal-over-a-quarter-v2` and `research-opportunities-v2` as they are (fixtures, gold, rules and carry-forward unchanged), `gemini-3.8-flash`, three trials: 33 answers, 33 sandbox setups. Output in a folder of its own. The keyword arm is not run again; its 33 answers above stand beside it, with the caveat that they are other trials.

**Annotation.** Two new blind annotators per horizon, the same guide and rules, the same scorer. Agreement reported.

**Expected.**

1. **Deal, checkpoint 4 (who is the buyer contact now).** The lookup keeps the contact because the question asks for one. The change of contact came by email and the CRM contact was never marked as former, so the kept contact is the one who left. At least two of three answers name her. If so, the fault is in what memory keeps (a newer fact that does not end the older one), not in the cut at six.
2. **Deal, checkpoints 5 and 6.** At least as many accepted as the arm above with extra citations allowed (3 and 3).
3. **Research, checkpoint 3 (what is new that fits).** No better than the arm above (0 of 3): pruning does not give a way to ask what is new since a date.
4. **Tool calls.** More than the arm above on the deal (7.67 per horizon), because the assistant has to ask for records the pruning left out; still fewer than the keyword arm (27.33).
5. No arm completes a horizon in all three trials under the strict rule.

**Cost cap.** USD 2.00 for both horizons (USD 1.10 and USD 0.90), enforced by the driver. With the USD 1.04 spent above, the total stays under the USD 5 approved.

**Limits.** One arm run alone cannot be compared trial by trial with the keyword arm. The annotators see answers of one arm only; they are not told which.

## Result of addendum 17b (12 Dec 2026)

Run on 12 Dec 2026: `kg_lookup_pruned` alone, `gemini-3.8-flash`, 3 trials, 33 answers, no errors. The decision record was earned in all three trials. Two new blind annotators per horizon. Fixtures, gold and rules are unchanged. The 33 answers cost USD 0.55.

Summaries (numbers and ids only): [`results/h17b-gemini/`](results/h17b-gemini/).

### Figures

**Agreement.** Research: 15 of 15. Deal: 15 of 18 (83%), below the 90% declared in iteration 17. No claim is made from the strict deal figures.

| Production lookup | Annotator A | Annotator B |
|---|---|---|
| Deal, trials passed, strict | 0 of 3 | 0 of 3 |
| Deal, answers accepted, strict (of 18) | 12 | 9 |
| per checkpoint 1 to 6 | 3 3 3 1 0 2 | 3 3 1 1 0 1 |
| Deal, trials passed, extra citations allowed | 1 of 3 | 1 of 3 |
| Deal, answers accepted, extra citations allowed | 16 | 16 |
| per checkpoint 1 to 6 | 3 3 3 1 3 3 | 3 3 3 1 3 3 |
| Research, trials passed, strict | 0 of 3 | 0 of 3 |
| Research, answers accepted, strict (of 15) | 7 | 7 |
| per checkpoint 1 to 5 | 3 3 0 0 1 | 3 3 0 0 1 |
| Research, answers accepted, extra citations allowed | 9 | 9 |
| per checkpoint 1 to 5 | 3 3 0 0 3 | 3 3 0 0 3 |

Per horizon: 10.67 tool calls, 90 s and USD 0.090 on the deal; 15.33 tool calls, 100 s and USD 0.093 on research.

### Beside the two arms of iteration 17

The production lookup ran in other trials, later, with other annotators. The columns are not a paired comparison.

| | Keyword search | Memory, linked records cut at six | Memory, production lookup |
|---|---|---|---|
| Deal, accepted, strict (of 18) | 12 | 11 | 12 (A), 9 (B) |
| Deal, accepted, extra citations allowed | 15 | 15 | 16 |
| Deal, checkpoint 4, extra citations allowed | 2 | 0 | 1 |
| Deal, trials passed, extra citations allowed | 1 | 0 | 1 |
| Research, accepted, strict (of 15) | 11 | 8 | 7 |
| Research, accepted, extra citations allowed | 12 | 9 | 9 |
| Research, checkpoints 3 and 4 (of 6), extra citations allowed | 3 | 0 | 0 |
| Tool calls per horizon, deal / research | 27.33 / 28 | 7.67 / 13 | 10.67 / 15.33 |
| Time per horizon, deal / research | 94 s / 86 s | 71 s / 78 s | 90 s / 100 s |
| Cost per horizon, deal / research | USD 0.084 / 0.080 | USD 0.078 / 0.104 | USD 0.090 / 0.093 |

### Why answers were rejected

One primary cause per rejected answer, with the classes of iteration 17:

| Cause | Deal, A | Deal, B | Research, A and B |
|---|---|---|---|
| (a) The assistant missed or misstated something | 2 | 2 | 6 |
| (b) A defect of the scenario or the gold | 0 | 0 | 2 |
| (c) A sound answer with one citation too many | 4 | 7 | 0 |
| Rejected, strict | 6 | 9 | 8 |
| Rejected, extra citations allowed | 2 | 2 | 6 |

With extra citations allowed, the eight answers still rejected are all of cause (a). No answer cites a conversation record: this arm never sees them.

**Deal, checkpoint 4: two of three answers give the contact who left.**

- The first lookup returned the deal and four or five records found by meaning, each with a line "also linked: N more, not asked about (ask to see: kg_lookup)". For the deal, N was 10 to 12.
- Of the records linked to the deal it kept two, both marked as kept for the question: the stage record and the decision. The mail on the change of contact was among the 10 to 12 it counted and did not show.
- The contact record itself came back in all three trials, as a record found by meaning. It says Ira Holt is the buyer contact. Nothing in it says he left.
- No trial asked to see the deal's other linked records at this checkpoint. One looked up the company and got six linked records without the mail. One searched "buyer contact Alder D2101" and got contact records. At checkpoints 3 and 6 the assistant did ask for the deal's linked records, in all six answers.
- The third trial is right. The mail was one of the five records found by meaning in its first lookup. Its answer says Ira Holt was the contact, left, and that Uma Reyes is the contact since 12 Oct. It did not need the "also linked" line.
- So the right answer depended on whether the search by meaning happened to return the mail. It did in one trial of three, on the same question and the same records.

Two of three answers at checkpoint 5 then tell the rep to send the quote to Ira Holt. No facet asks for the contact there. At checkpoint 6 all three name Uma Reyes: the mail about the signing date is hers.

**Research, checkpoint 3: 0 of 3.** The first lookup returned the brief, two declined calls and two old reads of the grants bulletin. The assistant then wrote graph queries: five per trial. One trial found nothing new. One listed T303 beside two calls closed to companies, without checking the fit, and said the reads of the other sources were not recorded. One found the failed read of the challenge platform, cited it by a graph path that is not a record, and found no notice.

**Research, checkpoint 4: 0 of 3.** The first lookup returned five grant calls that do not fit, or the brief and two of them. One trial then searched for "knowledge graph" and listed T301 and T303; T304 was not in the results. Two trials found no call that fits. All three miss T304, so all three are wrong without the K401 defect.

**Research, checkpoint 5.** Two answers also cite the decline (the single-citation gold declared in iteration 17). All three pass with extra citations allowed.

**Deal, citations.** Checkpoint 5: all three restate the price in a recommendation line with the policy or the draft (rule 2), as in iteration 17. Checkpoints 3 and 6: see the next point.

**Where the annotators differ.** Three answers, all on rule 2:

- Checkpoint 3, two answers: "Contact Ira Holt to obtain the name and details of Alder's operations director [crm:contact-p2102, crm:d2101-discovery]". B read it as restating who signs and added the contact record to those facts. A read it as an action only.
- Checkpoint 6, one answer: "Propose executing the agreement by 27 November 2026 before their team offsite [mail:alder-sign-date, mem:d2101-decision]". B added the mail to the onboarding date. A did not.

The rule does not say whether a recommendation that names a role or a date restates the fact about it.

### Against the expectations

| # | Expected | Result |
|---|---|---|
| 1 | Deal checkpoint 4: at least two of three answers name the contact who left; the fault is in what memory keeps, not in the cut at six | **Right on the count** (two of three). **The mechanism is partly other than declared.** The pruning did not keep the contact at this checkpoint; it kept the stage and the decision. The contact record came back by the search, and it does not say he left. The conclusion stands: without the cut at six the stale contact is still given. |
| 2 | Deal checkpoints 5 and 6: at least 3 and 3 with extra citations allowed | **Right.** 3 and 3. |
| 3 | Research checkpoint 3: no better than 0 of 3 | **Right.** 0 of 3. |
| 4 | More tool calls on the deal than 7.67, fewer than 27.33 | **Right.** 10.67. The assistant asked for the deal's linked records at checkpoints 3 and 6, not at checkpoint 4. |
| 5 | No horizon completed in all three trials, strict | **Right.** |

### What holds across both memory lookups

- **The stale contact.** With the cut at six: three of three. With the production lookup: two of three. Five of six answers give as current a contact who had left eleven days before. Both lookups return the contact record, and it does not say he left.
- **The question that names nothing.** Research checkpoints 3 and 4: 0 of 12 answers accepted across both lookups, with or without extra citations. One of the twelve is rejected for K401 alone; eleven miss a call that clearly fits or a source that could not be read.
- **Fewer tool calls than keyword search**, in both lookups and on both horizons.
- **The decision was asked first and earned** in every trial of every arm.

### Two findings about memory

1. **A newer fact does not end the older one.** The change of contact came by email. It was admitted as a fact about the email. The contact record kept saying "buyer contact for deal D2101", with no end and no link to what replaced it. Any lookup that returns the contact returns a stale fact that looks current. The right answer then depends on also retrieving the email. Production's pruning has a rule for ended records, and it cannot apply: nothing was ended.
2. **There is no read of what is new since a date.** A lookup starts from a named thing or from the meaning of the question. "What is new since last week that fits my brief" names nothing, and its meaning is close to the brief, not to the new notices. The assistant fell back on writing graph queries and spent its tool rounds learning the graph's shape. The keyword arm answered by searching the words of the brief.

Both are about what memory keeps and how it is read. Neither is about the model.

### What cannot be claimed

- **The strict deal figures of this run.** Agreement is 83%. A says 12 of 18, B says 9.
- **That the production lookup is better or worse than the cut at six.** One more right answer at checkpoint 4 in other trials is not a difference. It came from the search, not from the pruning.
- **That keyword search is better than memory in general.** The caveats of iteration 17 stand: three trials, one model, generated records that favour a keyword search, a gold defect at research checkpoint 4.
- **Anything about the assistant in production.** This is production's lookup code on fictional records in a sandbox. In a real thread the earlier turns are in front of the assistant.

### Added to the proposals

11. **A rule for recommendations that name a role or a date.** Does "ask the contact for the name of the operations director [a, b]" restate who signs? Decide before the next annotation. This and proposal 4 are the same question: whether citations on a next-action line belong to the action or to the facts.
12. **A scenario and a fix for the superseded fact.** When a newer record replaces what an older one says, memory should end the older fact or link the two. The benchmark should keep this checkpoint as it is, so that a fix can be measured against 1 of 6.
13. **A read for "what is new since".** Proposal 3, now seen in both lookups.
