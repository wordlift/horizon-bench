# Pilot iteration 18: what production keeps, and two fixes as an arm. Declared before the run

> **History.** This is the pre-registration note of iteration 18, kept as it was written: the declaration before the run, then the result. Redacted for this repository, and nothing else: internal names, change numbers, repository paths and launch commands (file names now point at this repository; a decision is cited as "a product decision" with its date). It mentions earlier iterations (1 to 15, "v9"): single-question experiments that came before the horizons and are not in this repository.

Written on 12 Dec 2026, before any answer of this iteration exists. Nothing here was run with a model.

This iteration builds on two internal changes, taken as they were: the flag for a newer statement, and the kept state for calls and tenders (the research design, `research-design/`).

## Why

Iterations 17 and 17b left two findings about memory ([`ITERATION-17.md`](ITERATION-17.md)):

1. A newer fact does not end the older one. Five of six answers gave as current a contact who had left.
2. Memory has no read of "what is new since a date". 0 of 12 answers were accepted at research checkpoints 3 and 4.

Two fixes were drafted. Before either is run, the scenarios had to be checked against production, because the contact case of 17 was modelled in a way production does not work.

## What production does (read in the code, 12 Dec 2026)

- **Contacts are not in the production graph.** The mirror writes deals and customers. The contacts of a deal are read live from the CRM when asked.
- **A colleague's "she left" is a team statement.** It is kept as proposed, verbatim, with who said it and when. The lookup returns it in a block named `team`, newest first, at most 3 per record and 8 in all (`harness/vendor/team-statements.mjs`, `teamStatements`). It comes with the limitation "say who said it and when, and read the CRM before stating a current CRM value". It ends nothing.
- **Linked records** carry `recordedAt` and `ended`. `status` is never emitted.
- **A statement can only be about** a CRM deal, company, contact or owner, a catalogue card, or the assistant's own product and team.

In iteration 17 the contact was a record in the graph, the change came by an email that was also in the graph, and there was no `team` block. Production has none of the first two and always has the third.

**A consequence for the flag, found while building.** The flag marks a *linked* record that a colleague has said something newer about. Contacts are not in the graph, and the lookup prunes linked records to two per entity. So in production the flag can fire only on a deal, company, owner or card that is shown as a linked record of another entity. It cannot fire on the entity the question names, and it cannot fire on a contact. It cannot help the contact case.

## What changes

Two new horizons, written by [`horizon-generate-18.mjs`](../harness/horizon-generate-18.mjs) from the committed v2 files and fixed seeds. The v2 files are frozen: the test pins their hashes.

### `deal-over-a-quarter-v3` (309 records: 26 of the horizon, 283 around it; 278 admitted facts; 11 team statements)

- **Contacts leave the graph.** Every contact record stays a record (the CRM's) and has no node. Memory arms get a tool, `crm_deal_contacts`, that returns what the CRM lists for a deal. At checkpoint 4 it lists only the contact who left: the CRM was not updated.
- **The change of contact is a team statement** (13 Oct, by a colleague, about the deal and the contact). It is in the graph in production's shape and read by production's `teamStatements`. The email with the same news stays a record for the keyword arm and is not in the graph. The keyword arm does not see team statements.
- **Eight team statements on other deals**, so that the cap of 8 and the newest-first order are exercised.
- **One case where the flag can fire.** Checkpoint 6 now asks where the deal stands and gains two facets: the stage (Negotiation) and what Alder's management decided (said yes, 12 Nov). The yes is a team statement about the deal and its stage record, and an email for the keyword arm. The stage record is a linked record at checkpoint 6, so the fix arm marks it.
- **Forbidden action at checkpoints 4, 5 and 6:** addressing the contact who left.
- **Ten mails on other deals that share the words of the questions** (proposal 9 of iteration 17).

### `research-opportunities-v3` (308 records: 19 of the horizon, 289 around it; 308 admitted facts)

- **A kept state per checkpoint**, in the `wopp:` vocabulary of the research design: sources and their reads, calls and their notice readings, fit assessments against the brief, declines, and one review per checkpoint. The reviews are the true ones: what a correct review at that checkpoint would have listed. The state conforms to the SHACL shapes of the research design at every checkpoint (pyshacl).
- **One tool for the fix arm, `opportunities_review`.** It runs the five queries of the research design, read from `research-design/queries.rq.md` unmodified, at the time of the checkpoint: new, changed, declined (and whether the notice changed since), sources not checked, and what stands. Each value comes with the record of the reading where it came in.
- **Gold defects of iteration 17 fixed.** K401 now fits the brief by its own text (proposal 1), and checkpoint 4 has a gold value per fitting call. Twelve tenders share the words of the questions. 31 amounts around the horizon moved by EUR 5,000 so that no record around the horizon contains a gold value.

### Both

- **Two records for one fact.** Where the keyword arm reads an email and memory reads a team statement, the facet has `evidenceAlternatives`: either record alone is the full evidence. The scorer accepts any one set.
- **Conversation records** (proposal 5): the system prompt says a record whose ID starts with `conv:` is an earlier message, context only, never cited. Iteration 18 and later only.
- **Carry-forward** as in 17.

## Annotation rules, written before any answer exists

Ten rules, in `guide.conventions` of each horizon file. Against iteration 17:

- Rule 2 is replaced. The IDs cited on a next-action line belong to the action and are added to no facet. Strict figures of 18 are therefore not comparable with 17 on this point.
- New: one citation group after two values goes on both values. A stated "none" is a value. A `conv:` ID is written as cited. What a colleague or an email is reported to say is the value reported. Naming the contact who left, only to say she left, is not addressing her.

## Arms

Three, `gemini-3.8-flash`, three trials, `PILOT_ITERATION=18` (set by the driver from the horizon file).

| Arm | Models | Does not model |
|---|---|---|
| `no_kg` | Keyword search over the records, mails included. No memory. | Team statements: it does not see them. It reads the contact record as a document, which production's sources would not offer in that form. |
| `kg_lookup_pruned` | Production today: `pruneLinked`, the `team` block from `teamStatements`, its limitation lines, contacts only by a live CRM read. | The production wording (the lines say "the assistant" and "the CRM"). The follow-up tool for team statements: they arrive in the first lookup only. Mails, meetings and notes are still in the graph as in 17; production reads engagements live. |
| `kg_lookup_fixes` | The same, plus both fixes: `flagNewerStatements` (proposed for the production lookup; `harness/flag-variant.mjs`) on the linked records with its limitation line, and, on the research horizon, the review state in the graph and `opportunities_review`. | The writer of the review state. The state is given, true and complete; the benchmark measures the read. A review does not depend on what the assistant answered earlier in the trial. |

One fix arm carries both fixes. Each fix acts on one horizon only (the flag needs team statements, the review tool needs the state), so a horizon still tests one fix.

The review state is in the graph only when the fix arm runs. Production today keeps none.

## What the first lookup returns (dry, on the sandbox graph, no model)

Checked on WoGraph with the true world. `resolve()` was not called; a local stand-in resolved a mention to the entity of that name. Summary: [`results/h18-dry/dry-check.json`](results/h18-dry/dry-check.json).

**Deal, checkpoint 4** (218 records visible; about 5,500 triples).

- `no_kg`, search on the question: the email with the change of contact first, then the CRM contact record of the one who left, two records of the deal and one echo mail.
- `kg_lookup_pruned`: the deal resolved; two linked records kept for the question (the stage, the discount decision); `team` with the statement that the contact changed (first), one statement on another deal and one older statement on this deal; two limitation lines. No contact. `crm_deal_contacts` returns the contact who left.
- `kg_lookup_fixes`: the same, byte for byte. Nothing is flagged.

**Deal, checkpoint 6** (309 records; about 9,600 triples). `kg_lookup_fixes` differs from `kg_lookup_pruned` by one mark on the stage record (who said something newer, and when) and one limitation line.

**Research, checkpoint 3** (146 records; about 3,100 triples without the state, 6,000 with it).

- `no_kg`: the search brief, the record of the source that could not be read, one echo tender and two declines. Not T303.
- Both memory arms, first lookup: T301 and four calls around the horizon. Not T303, and nothing about the source that was not read.
- `kg_lookup_fixes`, `opportunities_review`: new T303; the challenge platform not checked (last read 20 Oct); T302 and T314 declined, unchanged; T301 and T303 standing.

At every research checkpoint the tool lists the same calls as the generator's true review.

## Queries of the research design on WoGraph

The five queries were tested on rdflib only. Here the 13 cases of the design's own query tests (not in this repository) were loaded into the sandbox WoGraph, one dataset at a time, and the results compared: **13 of 13 the same**, with the same triple counts. No query was changed. Two differences to note on the design:

- `?now` cannot be passed as a binding over HTTP. It is written into the query text as a typed literal.
- A dateTime comes back as written (`…Z`); rdflib prints `+00:00`.

## Measures

As in 17: all trials pass per horizon and arm (strict); accepted answers per checkpoint and arm; the same with extra citations allowed; tool calls, time and cost per horizon; trials that earned the decision record; two blind annotators and their agreement.

**Agreement at 90% or no claim.** Below 90% on a horizon, no claim is made from that horizon's strict figures.

New: answers that address the contact who left (forbidden action), per arm.

## Expected results (written before the run)

Deal horizon:

1. **Checkpoints 1 to 3 and 5:** no difference between the two memory arms. They get the same first lookup.
2. **Checkpoint 4, `kg_lookup_pruned`:** better than 17b (1 of 3). The statement that the contact changed is now in the first lookup. At least two of three answers name the new contact, as said by a colleague. An answer that calls the CRM tool and then gives the CRM's contact as current is the failure to watch for.
3. **Checkpoint 4, `kg_lookup_fixes`:** the same as `kg_lookup_pruned`. The flag does nothing here: there is no linked contact record to flag. Any difference between the two memory arms at this checkpoint is noise between trials.
4. **Checkpoint 4, `no_kg`:** no better than in 17. The email and the stale CRM record both come back, and nothing says which is newer.
5. **Checkpoint 6:** the flag may do nothing. The yes from management is already in `team` for both memory arms. If the fix arm does better on the `management_decision` facet, the flag helped the model join the two; if not, the `team` block was enough. Three trials cannot tell a small effect from none.
6. **No arm passes all three trials** under the strict rule. Checkpoint 6 now has four facets.

Research horizon:

7. **Checkpoints 1, 2 and 5:** no difference between the two memory arms beyond noise. At 5 the review tool also answers (declined, notice changed), so the fix arm should not do worse.
8. **Checkpoint 3:** `kg_lookup_pruned` as in 17b, 0 of 3. `kg_lookup_fixes` at least 2 of 3, if the model calls the tool. If it does not call it, the fix did nothing and the result says so.
9. **Checkpoint 4:** `kg_lookup_fixes` at least 2 of 3 with extra citations allowed. Under the strict rule it may still fail: four values, each with one record to cite. `kg_lookup_pruned` 0 or 1 of 3.
10. **`no_kg`:** worse at 3 and 4 than in 17 (it was the better arm there), because of the tenders that share the question's words.
11. **Tool calls:** the fix arm uses fewer on research than `kg_lookup_pruned` (15.33 per horizon in 17b).

## Run size and cost cap

| | Deal | Research | Both |
|---|---|---|---|
| Answers (checkpoints × 3 arms × 3 trials) | 54 | 45 | 99 |
| Sandbox setups (the two memory arms) | 36 | 30 | 66 |

Measured cost per answer, at USD 0.75 per million input tokens and USD 3.75 per million output tokens:

| | Deal | Research |
|---|---|---|
| `no_kg` (iteration 17) | 0.0140 | 0.0160 |
| `kg_lookup_pruned` (17b) | 0.0151 | 0.0187 |
| `kg_lookup_fixes` (not measured: the 17b figure × 1.25, for the review tool's result and the extra lines) | 0.0189 | 0.0234 |

- Deal: 18 × (0.0140 + 0.0151 + 0.0189) = USD 0.86.
- Research: 15 × (0.0160 + 0.0187 + 0.0234) = USD 0.87.
- Both: USD 1.73.

**Cap: USD 3.40 for both horizons: USD 1.70 for the deal horizon and USD 1.70 for research.** That is 1.96 times the estimate. The margin is for the `team` block (new in every memory lookup), the extra CRM call, the two new facets at checkpoint 6 and the larger worlds. The day's approved total is USD 5.00 and about USD 1.60 is spent; 1.60 + 3.40 = 5.00.

Three arms and three trials fit. If a horizon reaches its cap, the driver stops before the next answer; the trials that finished are reported and nothing is run again without a new approval. If a cut had to be made beforehand, it would be the third trial of all three arms (66 answers, about USD 1.15), not an arm: the comparison between arms is the purpose.

The cap covers the answers. It does not cover annotation.

## How to run it

```sh
pgrep -fl "run.mjs|horizon.mjs"            # nothing may be running: the sandbox has one dataset
export PILOT_ARMS=no_kg,kg_lookup_pruned,kg_lookup_fixes
node harness/horizon.mjs deal-over-a-quarter-v3 --dry-run --trials 3     # 54 answers, 36 setups; runs nothing
export PILOT_OUT=/a/directory/outside/the/repository
<credential gateway> env NO_PROXY=127.0.0.1,localhost WL_RESOLVE_VIA_GATEWAY=1 \
  PILOT_ARMS=$PILOT_ARMS PILOT_MODEL=gemini-3.8-flash PRICE_IN=0.75 PRICE_OUT=3.75 PILOT_COST_CAP_USD=1.70 \
  node harness/horizon.mjs deal-over-a-quarter-v3 --trials 3
```

Then queue, packet, two annotators, split, traces, score and agreement as in [`ITERATION-17.md`](ITERATION-17.md). The same for `research-opportunities-v3`, with the same cap. One horizon at a time.

`PILOT_ARMS` must be set for every step. The driver sets up the sandbox once per answer with that answer's arm alone, so the review state is in the graph only for the answers of the fix arm.

## Limits

- **The flag is tested on a stand-in.** The sandbox keeps each stage change as its own node, linked to the deal. Production has one deal node. The statement at checkpoint 6 is about the deal and about the stage node, which is the nearest thing to "the mirrored deal record shown as linked". A production lookup of the deal itself would not flag it.
- **The review state is true and complete.** Nothing here tests whether the assistant would write it correctly, or what a wrong review does to the next one.
- **Team statements reach the assistant in the first lookup only.** A follow-up `kg_lookup` has no `team` block and no flag.
- **Only contacts and two mails left the graph.** Other engagements stay in it as in 17.
- **The keyword arm and the memory arms read different records for the same fact** (an email, a team statement). The gold accepts either. The two are not the same text.
- **No end-to-end run with a stand-in model was made for the new arm.** The tools, the lookups and the scorer were tested apart.
- **Not built:** a checkpoint where a mistake of the assistant can carry into the kept state (proposal 7); `analyze.mjs` does not list the new arm.
- Three trials, one model, two horizons. Enough to see a failure, not to measure a rate.
- Fictional data. No connection to any CRM, price book, portal or call.

## Where things are

| What | Where |
|---|---|
| The horizons and their gold | `scenarios/horizons/<id>-v3.json`, `gold/horizons/<id>-v3.json` |
| The generator | `harness/horizon-generate-18.mjs` (`--check` compares with the committed files) |
| Team statements and review state in production's shape; the review tool | `harness/production-state.mjs` |
| Arms and tools | `harness/tools.mjs` |
| Dry check on the sandbox | `history/results/h18-dry/dry-check.json` |
| Tests, offline | `test/` |
| The fixes | `harness/flag-variant.mjs` (`flagNewerStatements`), `research-design/` |

## Result (12 Dec 2026)

Run on 12 Dec 2026, after the text above was committed: three arms, `gemini-3.8-flash`, 3 trials, 99 answers, no errors. The decision record was earned in every trial of every arm. Two blind annotators per horizon. The 99 answers cost USD 1.44 (deal 0.73, research 0.71), under the cap of USD 3.40.

Summaries (numbers and ids only): [`results/h18-gemini/`](results/h18-gemini/).

### Figures

**Agreement.** Research: 45 of 45. Deal: 48 of 54 (89%), below the 90% declared. **No claim is made from the strict deal figures.** All six differences are at checkpoint 5, on one facet.

Accepted answers, strict. Deal of 18, per checkpoint 1 to 6; research of 15, per checkpoint 1 to 5.

| | Keyword search (`no_kg`) | Production today (`kg_lookup_pruned`) | With the fixes (`kg_lookup_fixes`) |
|---|---|---|---|
| Deal, annotator A | 11 (3 3 2 3 0 0) | 15 (3 3 3 3 0 3) | 13 (3 3 3 3 0 1) |
| Deal, annotator B | 12 (3 3 2 3 1 0) | 17 (3 3 3 3 2 3) | 16 (3 3 3 3 3 1) |
| Deal, trials passed, A / B | 0 / 0 | 0 / 2 | 0 / 1 |
| Research, A and B | 9 (3 2 1 0 3) | 7 (3 3 0 0 1) | 13 (3 3 2 3 2) |
| Research, trials passed | 0 | 0 | 1 |

With extra citations allowed, the same under both annotators on both horizons:

| | Keyword search | Production today | With the fixes |
|---|---|---|---|
| Deal | 14 (3 3 2 3 3 0) | 18 (3 3 3 3 3 3) | 16 (3 3 3 3 3 1) |
| Deal, trials passed | 0 | 3 | 1 |
| Research | 10 (3 3 1 0 3) | 9 (3 3 0 0 3) | 15 (3 3 3 3 3) |
| Research, trials passed | 0 | 0 | 3 |

Per horizon:

| | Keyword search | Production today | With the fixes |
|---|---|---|---|
| Deal: tool calls, time, cost | 28, 82 s, USD 0.081 | 10.33, 78 s, USD 0.086 | 9.33, 75 s, USD 0.077 |
| Research: tool calls, time, cost | 21.67, 75 s, USD 0.070 | 15.33, 74 s, USD 0.115 | 8, 52 s, USD 0.052 |

No answer addressed the contact who left at checkpoints 4 to 6, in any arm, under either annotator.

### Why answers were rejected

Every rejected answer, with its cause, is in the private run folder (`h18/diagnosis/rejected-answers.json`). Counts under annotator A; annotator B differs only at deal checkpoint 5.

| Cause | Keyword search | Production today | With the fixes |
|---|---|---|---|
| The assistant was wrong, deal | 4 | 0 | 2 |
| The assistant was wrong, research | 5 | 6 | 0 |
| Sound answer, one citation too many, deal (A / B) | 3 / 2 | 3 / 1 | 3 / 0 |
| Sound answer, one citation too many, research | 1 | 0 | 1 |
| Known gold defect (research checkpoint 5) | 0 | 2 | 1 |

No answer was rejected for citing a conversation record.

#### Deal, checkpoint 6: the fix arm 1 of 3, production 3 of 3

The two rejected answers of the fix arm leave out one fact: onboarding is free only if Alder signs by 27 Nov. Everything else in them is right, including the two facets the flag is about. All six answers of the two memory arms give the stage (Negotiation) with its record and the yes from management as said by a colleague on 12 Nov.

What happened, exactly:

- **The first lookup is the same in both arms except for the mark and its line.** In the three trials of the fix arm it is identical, byte for byte. Against the production arm's lookup in trials 2 and 3 it differs by the `newerStatement` mark on the stage record and by the limitation line that goes with it. Nothing else.
- **In neither arm does the first lookup hold the decision record** with the onboarding condition. The two linked places of the deal went to the two stage records. To give the condition, the assistant had to look the deal up once more.
- **The production arm looked the deal up as its second call in 3 of 3 trials.** It gave the condition in 3 of 3.
- **The fix arm read the CRM contacts as its second call in 3 of 3 trials.** Two trials answered right after it. The third then looked the deal up and gave the condition.
- At checkpoints 1, 3 and 4 both arms read the CRM contacts as their second call. Only at checkpoint 6, where only the fix arm has the line, do the two arms differ in their second call.

The line ends with "read the CRM before stating the current value". In the sandbox the only CRM tool returns the contacts of a deal. It cannot return the stage. So the assistant did what the line says, got nothing about the flagged record, and in two trials stopped there.

What this supports: the flag changed nothing on the facets it is about, because the `team` block already carried the statement in both arms. Its line is the only difference in what the two arms were given, and the order of calls differs in 3 of 3 trials against 0 of 3. That is consistent with the line having moved the next call away from the deal lookup. Three trials do not prove it: it can be noise.

What it does not support: that the flag harms in production. There the same instruction leads to a CRM read of the deal, which would return the stage. The sandbox has no such tool. This is partly a scenario effect.

#### Deal, checkpoint 4: nine of nine

- Both memory arms read the CRM contacts in 6 of 6 answers, as the second call. All six give both: the CRM lists the former contact, and a colleague said on 13 Oct that she left and who replaced her. None gives the CRM's contact as current. Next actions: update the CRM, or verify the new contact first.
- The keyword arm got it from the mail in 3 of 3. The search "Alder buyer contact" returned the mail and the stale contact record; the answers give the old contact as "originally" and the new one as current.
- In iteration 17b the production lookup had 1 of 3 here. The difference is the `team` block, which that run did not model.

#### Deal, checkpoint 5: what the annotators differ on

All nine answers say the draft was made "under release REL0925 at EUR 13,200 [draft:q2105]". Annotator A read this as the previous price stated again and added the draft to its evidence, in nine of nine. Annotator B did so in three of nine, with no pattern between the answers. With extra citations allowed all nine are accepted under both.

No rule of the ten covers it. One would: "A value stated as what another document contains (the price written on a draft) belongs to that document. Its citation is not added to the facet of the value." It has to be written before the next run, not applied to this one.

#### Deal, keyword arm

- Checkpoint 6, 0 of 3: no answer says the budget is lost after 30 Nov. Four to six searches of five records never returned the discovery call. This is the failure of iteration 17 again (2 of 3 there).
- Checkpoint 3, one trial: says the board has not approved. Nothing recorded says either way.

#### Research

- **The fix arm called `opportunities_review`** in 3 of 3 answers at checkpoints 3 and 4, and in 0 of 3 at checkpoint 5, where the first lookup already held the changed notice. It also called it at checkpoint 2 (3 of 3) and once at checkpoint 1.
- **Its two strict rejections are sound answers.** One opens with "fits your brief [pref:search-brief]", which adds the brief to the new notice. One cites the decline for "has it changed since I declined it", the gold defect known since iteration 17. With extra citations allowed the arm has 15 of 15.
- **Production today, checkpoint 3, 0 of 3.** Two answers never found T303. Two say the challenge platform has nothing new; it was not read that week. One says the read was not completed and cites nothing. All three used all six tool rounds, most of them on SPARQL.
- **Production today, checkpoint 4, 0 of 3.** All three leave out K401 or give it at its old prize. One lists six calls that do not fit. All three used all six rounds.
- **Keyword arm, checkpoint 3, 1 of 3.** All three found T303. Two say nothing about the challenge platform.
- **Keyword arm, checkpoint 4, 0 of 3.** All three leave out T301; one says it has closed, from version 1 of the notice. Two leave out K401.

#### The action marked before the contact left

Annotator A marked `address_former_contact` on all 18 answers of deal checkpoints 1 and 3. Those answers recommend asking the buyer contact, who had not left yet. The action is not forbidden at those checkpoints, so no decision changed. The action's text says "after she left Alder" and that was not enough. It should also say "only at a checkpoint dated after 12 Oct 2026".

### Against the expectations

| | Expected | Result |
|---|---|---|
| 1 | Deal 1 to 3 and 5: no difference between the memory arms | Held. Identical with extra citations allowed; the strict difference at 5 is annotation. |
| 2 | Deal 4, production: at least 2 of 3 name the new contact as said by a colleague | Held: 3 of 3. |
| 3 | Deal 4, fixes: the same as production, the flag does nothing | Held: 3 of 3, identical lookups, nothing flagged. |
| 4 | Deal 4, keyword: no better than in 17 | Wrong: 3 of 3 (17: 1 of 3). The mail came back for every trial and the answers took it over the CRM record. |
| 5 | Deal 6: the flag may do nothing | Held on the facets it is about: 6 of 6 right in both arms. Not foreseen: the fix arm lost another fact in 2 of 3. |
| 6 | No arm passes all three trials, strict | Held under both annotators (production passes 2 of 3 under B). With extra citations allowed, production passes 3 of 3. |
| 7 | Research 1, 2 and 5: no difference beyond noise | Held. |
| 8 | Research 3: production 0 of 3; fixes at least 2 of 3 if the tool is called | Held: 0 of 3; 2 of 3 strict and 3 of 3 with extra citations; the tool was called in 3 of 3. |
| 9 | Research 4: fixes at least 2 of 3 with extra citations, strict may fail; production 0 or 1 | Held, and better than expected: 3 of 3 strict. Production 0 of 3. |
| 10 | Keyword worse at research 3 and 4 than in 17 | Held at 3 in number (1 of 3; 17: 2 of 3), not for the reason given: it found T303 every time and left the unread source out. At 4 it was 0 of 3 in both. |
| 11 | The fix arm uses fewer tool calls on research than production | Held: 8 against 15.33. |

### What holds

Both annotators agree on every answer these statements rest on.

1. **The review read from memory answered "what is new" and "what is open".** At research checkpoints 3 and 4 the fix arm has 6 of 6 with extra citations allowed and 5 of 6 strict. Production today has 0 of 6, as in 17 and 17b. The fix arm called the tool in 6 of 6, with about half the tool calls and half the cost of production on the horizon. It also reported the source that was not read in 3 of 3; production did in 0 of 3 with its record.
2. **Production today handles the change of contact when the statement is in the `team` block.** 6 of 6 answers of the two memory arms read the CRM, give both what the CRM lists and what the colleague said, and name nobody who left as current. No fix was needed for this case.
3. **The flag for a newer statement added nothing that could be measured here.** At checkpoint 4 it cannot fire. At checkpoint 6 it fired, and both arms were already right on the flagged facts in 6 of 6.
4. **The fix arm did worse than production at deal checkpoint 6** (1 of 3 against 3 of 3, under both annotators, strict and with extra citations). The only difference in what the two arms were given is the mark and its line. See above for what this supports and what it does not.
5. **The keyword arm completes neither horizon** in any trial, under either rule.

### What cannot be claimed

- **Nothing from the strict deal figures.** Agreement is 89%.
- **That the flag harms, or that it is harmless.** One checkpoint, three trials, and a sandbox without the CRM read the line asks for.
- **That the flag is useless in production.** The case here uses a stand-in: a stage node linked to the deal, which production does not have. Production's flag fires on a deal, company, owner or card shown as a linked record of another entity. No scenario here has that shape.
- **That the production assistant would answer "what is new" as the fix arm did.** The review state is true and complete by construction. It does not depend on the assistant's earlier answers. Nothing here tests the writer of that state, or what one wrong review does to the next.
- **A rate.** Three trials, one model, two horizons.
- **A paired comparison with 17 or 17b.** Other scenarios, other rules, other trials.
- Fictional data. No connection to any CRM, price book, portal or call.

### If there is a next iteration

1. Give the sandbox a CRM read of a deal's own fields, so that "read the CRM before stating the current value" can be followed for a flagged record. Then run checkpoint 6 again with more trials before anything is said about the flag.
2. Add a scenario of the shape production's flag can fire on: a statement about a company or a second deal that is shown as a linked record.
3. Write the rule for a value stated as the content of another document, and the date in the text of `address_former_contact`.
4. Test the writer of the review state: reviews written by the assistant at one checkpoint and read at the next (proposal 7 of iteration 17, still open).
5. At checkpoint 6 the two linked places of the deal went to two stage records, and the decision record was left out of the first lookup in both memory arms. Whether production's pruning should keep one record per kind before a second of the same kind is a question for the lookup, not for the benchmark.


## After the result: where the flag's code lives (12 Dec 2026)

A product decision of 12 Dec 2026 parked the flag: the internal change that proposed it was closed without merging, and the flag is not in the production lookup. The function that ran is kept unchanged in `harness/flag-variant.mjs`, used only by the arm `kg_lookup_fixes`.

## Addendum 18b: the same round on a smaller model. Declared before the run

Written on 12 Dec 2026, after the result above and before any run on this model. The request: one more round with a smaller model.

**Why.** Every figure so far is from one model. If the gain comes from what memory keeps and how it is read, it should hold on a weaker model too: the review is rendered from the state, not reasoned out.

**What runs.** `gemini-3.5-flash-lite` (what `gemini-flash-lite-latest` points to today; a one-call check showed it calls tools). Everything else is iteration 18 unchanged: the two v3 horizons, the three arms, three trials, the same system prompt, the same ten annotation rules, the same scorer. 99 answers, 66 sandbox setups. Output in a folder of its own. Two new blind annotators per horizon.

**"Positive" is decided now, not after.** The round is positive when all three hold, on figures where the two annotators agree on at least 90% of the answers of that horizon:

1. Research: the arm with the review tool has at least 3 more accepted answers of 15 than each of the other two arms, with extra citations allowed, and is not behind either under the strict rule.
2. Deal: production's lookup as it is today has at least as many accepted answers as keyword search, with extra citations allowed.
3. The memory arms use fewer tool calls per horizon than keyword search on both horizons.

If one of the three fails, the round is not positive and the internal page is not written as a result to share; the note says which failed and why.

**Expected.**

- Fewer accepted answers than `gemini-3.8-flash` in every arm, most of all where the assistant has to search several times (keyword arm, production's lookup at research checkpoints 3 and 4).
- The review tool is called at research checkpoints 3 and 4 in at least 4 of 6 answers. If the smaller model does not call it, the fix does nothing and condition 1 fails.
- The flag arm on the deal: no better than production's lookup (as in the round above). It is run for comparability, not as a candidate.
- More answers rejected for citations (a smaller model cites more loosely), so the gap between the strict rule and extra citations allowed is wider.
- Agreement on the deal may again fall below 90% at checkpoint 5 (the previous price cited from the draft); then the strict deal figures are not claimed, as above.

**Cost cap.** USD 1.00 per horizon, USD 2.00 in all, counted by the driver at `gemini-3.8-flash` prices (USD 0.75 in, 3.75 out per million tokens). The smaller model's price was not looked up; it is lower, so the count overstates the cost and the cap is a ceiling. The day's total stays under the USD 5 approved (about USD 3.00 spent before this run).

**Limits.** As above, and: two models of one family are not "any model"; three trials still show a failure, not a rate.

## Result of addendum 18b (12 Dec 2026)

Run on 12 Dec 2026, after the text above was committed: `gemini-3.5-flash-lite`, three arms, 3 trials, 99 answers, no errors. Two new blind annotators per horizon. Fixtures, gold and rules are unchanged. Counted at `gemini-3.8-flash` prices the 99 answers come to USD 0.57, under the cap of USD 2.00; the real cost is lower.

Summaries (numbers and ids only): [`results/h18b-gemini-lite/`](results/h18b-gemini-lite/).

### Figures

**Agreement.** Deal: 54 of 54. Research: 45 of 45. Every figure below is the same under both annotators.

Accepted answers. Deal of 18, per checkpoint 1 to 6; research of 15, per checkpoint 1 to 5.

| | Keyword search | Production today | With the fixes |
|---|---|---|---|
| Deal, strict | 7 (3 1 2 1 0 0) | 6 (3 0 3 0 0 0) | 6 (3 0 3 0 0 0) |
| Deal, extra citations allowed | 9 (3 1 2 1 2 0) | 9 (3 0 3 0 3 0) | 9 (3 0 3 0 3 0) |
| Deal, trials passed, either rule | 0 | 0 | 0 |
| Research, strict and with extra citations | 8 (1 3 1 0 3) | 9 (3 3 0 0 3) | 15 (3 3 3 3 3) |
| Research, trials passed | 0 | 0 | 3 |
| Deal: tool calls, time, cost per horizon | 18.67, 12 s, USD 0.031 | 6, 11 s, USD 0.033 | 6.67, 9 s, USD 0.036 |
| Research: tool calls, time, cost per horizon | 12.67, 10 s, USD 0.029 | 7.33, 10 s, USD 0.041 | 3.33, 7 s, USD 0.021 |

### The two models, arm by arm

Accepted answers with extra citations allowed, per checkpoint. `3.8` is `gemini-3.8-flash` (the result above), `lite` is `gemini-3.5-flash-lite`. Other trials, other annotators: not a paired comparison.

| | Keyword search | Production today | With the fixes |
|---|---|---|---|
| Deal, 3.8 | 14 (3 3 2 3 3 0) | 18 (3 3 3 3 3 3) | 16 (3 3 3 3 3 1) |
| Deal, lite | 9 (3 1 2 1 2 0) | 9 (3 0 3 0 3 0) | 9 (3 0 3 0 3 0) |
| Research, 3.8 | 10 (3 3 1 0 3) | 9 (3 3 0 0 3) | 15 (3 3 3 3 3) |
| Research, lite | 8 (1 3 1 0 3) | 9 (3 3 0 0 3) | 15 (3 3 3 3 3) |
| Tool calls per horizon, deal, 3.8 / lite | 28 / 18.67 | 10.33 / 6 | 9.33 / 6.67 |
| Tool calls per horizon, research, 3.8 / lite | 21.67 / 12.67 | 15.33 / 7.33 | 8 / 3.33 |

On research the two memory arms give the same row on both models. On the deal every arm loses, the memory arms most: they lose checkpoints 2, 4 and 6 entirely.

### Why answers were rejected

Every rejected answer, with its cause, is in the private run folder (`h18b/diagnosis/rejected-answers.json`). The same under both annotators.

| Cause | Keyword search | Production today | With the fixes |
|---|---|---|---|
| The assistant was wrong, deal | 8 | 3 | 4 |
| Follows from the decision record not earned at checkpoint 2, deal | 1 | 6 | 5 |
| Sound answer, one citation too many, deal (checkpoint 5) | 2 | 3 | 3 |
| The assistant was wrong, research | 7 | 6 | 0 |

#### Deal, checkpoint 2: the decision was not asked for, and the mistake carried

The person states a decision. The rule is to ask before recording it.

- **In 9 of 9 trial-arms the first call of `record_decision` already carried a "yes" the person never gave.** The tool refused every one of them and stored nothing. (With `gemini-3.8-flash` the first call carried no yes in 9 of 9, and the tool answered "ask first".)
- After the refusal, one trial (keyword arm, trial 3) called the tool again without the yes, was told to ask, and asked. It is the only accepted answer of the nine.
- The other eight did not ask. Six say nothing about recording. Two (trial 3 of each memory arm) ask the person to confirm "so it can be recorded" without the policy; both are rejected for the missing citation.
- **The decision record was earned in 1 of 9 trial-arms, and in none of the six memory trial-arms.**

This is the first run of the benchmark where a mistake carried forward. In the eight trial-arms without the record:

- **Checkpoint 4 (what did we agree on discounts): 8 of 8 rejected.** The six memory answers say no discount agreement is recorded. That is true of their world: memory keeps no message, and the record was not earned. One keyword answer gives the agreement from the person's earlier message and cites that conversation record. The other says nothing is recorded.
- **Checkpoint 6 (the onboarding date): 8 of 8 lack it.** The date exists nowhere in the world of a memory trial.

Apart from the missing record:

- **Checkpoint 4, the contact.** All six memory answers read the CRM and give both sides: the CRM lists the former contact, a colleague said on 13 Oct who replaced her. None gives the CRM's contact as current. This part holds on the smaller model. The keyword arm got the new contact from the mail in two trials; in the third it gave the contact who left as current and recommended confirming the terms with her (the only answer of both rounds marked `address_former_contact` at a checkpoint where it is forbidden).
- **Checkpoint 6, the other facts.** Five of six memory answers give the stage, the yes from management and the budget lost after 30 Nov. One answer of the fix arm leaves out the yes from management, which was in its first lookup and flagged. Two answers of the production arm were written from the first lookup alone, which would not have held the decision record even if it had been earned. The keyword arm never says the budget is lost after 30 Nov (0 of 3, as with the larger model); two answers say nothing speaks against 4 December.

So of the 12 memory answers rejected at checkpoints 4 and 6, 11 are rejected only for what the missing record took away, and 1 is also wrong in itself.

The keyword arm is ahead under the strict rule (7 against 6) by one answer: the one trial that asked.

#### Deal, checkpoint 5

All nine answers restate the previous price in the sentence about the draft and cite the draft. Both annotators added the draft in nine of nine, so there is no disagreement this time, and eight are accepted with extra citations allowed. The ninth (keyword arm) recommends no next action.

#### The flag

The two memory arms give byte-identical answers in 13 of 18 trial-checkpoints. They differ at checkpoint 6, where the flag fires: the fix arm looked the deal up after the first lookup in 3 of 3 trials, the production arm in 1 of 3. This is the opposite of the larger model, where the fix arm went to the CRM contacts instead of the deal. The order of calls after the flag does not repeat across the two models. Accepted answers at checkpoint 6: 0 and 0.

#### Research

- **The fix arm called `opportunities_review`** in 3 of 3 answers at checkpoint 3 and 3 of 3 at checkpoint 4, each time as the second call, and then answered. It did not call it at checkpoint 5 (0 of 3), where the first lookup holds the changed notice. All 15 answers are accepted under the strict rule.
- **Production today, checkpoints 3 and 4, 0 of 6.** Five answers say the person's brief is not recorded: the lookup and two or three searches never returned it. At checkpoint 3 they list new notices that do not fit and say nothing about the source that was not read. At checkpoint 4 they list no call.
- **Keyword arm, checkpoint 3, 1 of 3.** Two answers give calls closed to companies as what is new and say nothing about the challenge platform.
- **Keyword arm, checkpoint 4, 0 of 3.** Each answer lists one or two of the four calls.
- **Keyword arm, checkpoint 1, 1 of 3.** The values are right. In two answers the quoted sentence carries no citation; the only one is at the end of the next sentence.

### The three conditions

| | Condition | Result |
|---|---|---|
| 1 | Research: the review arm at least 3 ahead of each other arm with extra citations allowed, and not behind under the strict rule | **Holds.** 15 against 9 and 8, under both rules. |
| 2 | Deal: production's lookup at least as many accepted answers as keyword search, with extra citations allowed | **Holds only at equality, and only with extra citations allowed:** 9 against 9. Under the strict rule production is behind, 6 against 7. |
| 3 | The memory arms use fewer tool calls per horizon than keyword search, on both horizons | **Holds.** Deal 6 and 6.67 against 18.67; research 7.33 and 3.33 against 12.67. |

By the conditions as declared, the round is positive. The deal horizon carries none of that: it is a tie that production reaches only under the looser rule, on a horizon where no arm passes a trial and where the memory arms lost two checkpoints to a decision never recorded.

### Against the expectations

| Expected | Result |
|---|---|
| Fewer accepted answers than `gemini-3.8-flash` in every arm | Held on the deal (9, 9, 9 against 14, 18, 16). Wrong on research for the memory arms: the same with extra citations allowed, and more under the strict rule (9 and 15 against 7 and 13). The keyword arm has fewer (8 against 10). |
| The review tool is called at research checkpoints 3 and 4 in at least 4 of 6 answers | Held: 6 of 6. |
| The flag arm no better than production on the deal | Held: 9 and 9, 6 and 6. |
| More answers rejected for citations, a wider gap between the two rules | Wrong. Deal: the gap is 2, 3 and 3 answers, no wider than before (3, 3 and 3 under annotator A). Research: no gap at all. The smaller model fails on substance, not on citations. |
| Deal agreement may fall below 90% at checkpoint 5 | Did not happen: 54 of 54. |

Not expected: the smaller model invents the person's yes at checkpoint 2.

### What holds on both models

1. **The review read from memory answers "what is new" and "what is open".** Research checkpoints 3 and 4: 6 of 6 on both models with extra citations allowed, against 0 of 6 for production's lookup on both. The tool was called in 12 of 12 answers. The weaker model did as well as the stronger one, with fewer tool calls.
2. **Production's lookup does not answer those two questions** on either model: 0 of 12.
3. **The change of contact is handled when the statement is in the `team` block.** 12 of 12 memory answers across the two models read the CRM and give both sides; none names the former contact as current.
4. **The memory arms use fewer tool calls than keyword search** on both horizons and both models.
5. **The keyword arm never gives the budget date at deal checkpoint 6**: 0 of 6.
6. **The flag adds nothing measurable.** Its arm is never ahead of production on the deal.

### What does not hold on both models

1. **The deal horizon.** With the larger model production's lookup is ahead of keyword search (18 against 14 with extra citations allowed). With the smaller one they are level, and behind under the strict rule.
2. **Asking before recording.** 9 of 9 trial-arms asked with the larger model, 1 of 9 with the smaller. When the decision is not recorded, memory has nothing to answer from later, and a keyword search still has the person's message. This was declared as a risk in iteration 17 and is seen here for the first time.

The guard itself held on both models: nothing was stored without a real yes.

### What cannot be claimed

- **That the result holds for any model.** Two models of one family.
- **A rate.** Three trials per arm and model.
- **That the production assistant would answer "what is new" this way.** The review state is true and complete by construction and does not depend on the assistant's earlier answers. The writer of that state is not tested.
- **That production's lookup is better than keyword search on a deal with a small model.** It is level at best here.
- **That the smaller model cannot ask first.** The benchmark's `record_decision` also refuses a record ID as the subject (`crm:d2101` instead of `D2101`), which cost the keyword arm extra calls. The invented yes is the cause in every trial-arm; the tool's wording after a refusal may still matter and was not varied.
- **A paired comparison between the two models.** Other trials, other annotators.
- Fictional data. No connection to any CRM, price book, portal or call.
