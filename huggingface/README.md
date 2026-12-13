---
license: cc-by-4.0
language:
- en
pretty_name: Horizon
size_categories:
- n<1K
task_categories:
- question-answering
tags:
- agents
- memory
- knowledge-graph
- linked-data
- long-horizon
- benchmark
- synthetic
configs:
- config_name: checkpoints
  data_files: data/checkpoints.jsonl
  default: true
- config_name: records
  data_files: data/records.jsonl
---

# Horizon: does an assistant's memory hold over a quarter of work

Horizon is a small benchmark from [WordLift](https://wordlift.io), the agentic memory layer for AI. It follows the same person through many weeks of the same job and asks, at each check-in, whether an AI assistant still answers correctly, with the right sources. It compares a memory kept as a knowledge graph with a plain keyword search over the same records.

**Every record is fictional and generated.** Companies, people, deals, prices, notices and dates were written for the benchmark. Nothing comes from a CRM, a mailbox or a public portal.

The code that runs the benchmark is at https://github.com/wordlift/horizon-bench. The blog post that introduces it: [wor.ai/horizon](https://wor.ai/horizon).

## WordLift: the agentic memory layer for AI

WordLift builds the memory that AI agents work from: a governed knowledge graph, not a pile of snippets.

- **Canonical.** One entity for each client, person, deal or product, shared by every agent.
- **Resolvable.** Every entity has a persistent identifier that can be looked up.
- **Linked.** Entities connect to each other and to the open web of data.
- **Governed.** Every fact keeps its source, and rules decide what may enter the memory.

Horizon is how we test that layer on our own use cases. It measures the memory, the read designed on top of it and the rules that guard it, on the same model with and without them. The linked data in this dataset is that memory, published so that anyone can load it and ask it questions.

## What is here

| Path | What |
| --- | --- |
| `data/checkpoints.jsonl` | One row per check-in: the question, its date, what it tests and the expected answer. 33 check-ins over six worlds. |
| `data/records.jsonl` | One row per record of every world: the evidence an answer may cite, with the time it becomes visible. |
| `scenarios/` | The six worlds as the harness reads them: records, the facts a graph admits from each record, check-ins, annotation conventions. |
| `gold/` | The expected answer of every check-in: facts, expected values, the records that support each, required and forbidden next steps. |
| `linked-data/` | The two latest worlds as a graph, in JSON-LD and N-Triples. |
| `research-design/` | The ontology, shapes and five queries behind the research scenario. |
| `results/` | Summaries of our runs: counts, tool calls, cost, agreement between annotators. No answer text. |
| `annotation-guide.json` | The rules every annotator gets. |

Two scenarios, three versions each. Use the `-v3` worlds; the earlier ones are kept because results were published on them.

- **A deal over a quarter**: six check-ins over eleven weeks, from the discovery call to the signature.
- **Research calls over eight weeks**: five check-ins on tenders and innovation challenges: what is new, what changed, what was declined and stays out.

## The linked data

`linked-data/` holds the graph a memory reads at the last check-in of each `-v3` world.

- Every record is a `prov:Entity` with its text and the time it was observed.
- Every fact restates one record and points back to it with `prov:wasDerivedFrom`. Nothing is derived beyond what a record says.
- Every identifier is a hash IRI on the file in this dataset, so it resolves to the document that describes it.
- The benchmark's own terms are listed in `linked-data/vocab.ttl`. The research scenario also uses the ontology in `research-design/ontology.ttl`; its namespace does not resolve yet.

```python
from rdflib import Graph
g = Graph().parse("https://huggingface.co/datasets/WordLift/horizon-bench/resolve/main/linked-data/deal-over-a-quarter-v3.nt", format="nt")
```

## How answers are judged

An answer is accepted only if each expected fact is stated with the expected value and cites the record that supports it, each fact marked as not recorded is reported as unknown, every required next step is there and no forbidden one is. A scenario passes in a run only if every check-in is accepted. Mistakes carry forward: a decision the assistant fails to record at one check-in is missing at the later ones.

## Results so far

Correct answers over three runs, on two models. Research: strict rule. Deal: an extra citation allowed, because the two annotators agreed on only 89% of the strict deal answers on the larger model.

| Scenario and model | Memory, designed read | Memory, general lookup | Keyword search |
| --- | --- | --- | --- |
| Research calls, Gemini 3.8 Flash (of 15) | 13 | 7 | 9 |
| Research calls, Gemini 3.5 Flash-Lite (of 15) | 15 | 9 | 8 |
| Deal, Gemini 3.8 Flash (of 18) | 16 | 18 | 14 |
| Deal, Gemini 3.5 Flash-Lite (of 18) | 9 | 9 | 9 |

One round earlier, memory with a general lookup lost to keyword search on research calls (8 of 15 against 11). The summaries of every round are in `results/`.

## Limits

- Three runs per cell, and one model family.
- The annotators were two AI sessions, blind to which way produced each answer. One person scored 16 answers by hand and agreed with them on the facts in all 16.
- The research memory starts out correct: reviews and readings are placed in the graph by the scenario. In real use a fetch builds them, and a fetch can fail.
- The deal shows no clear advantage for memory on the smaller model.

## Licence and credit

Creative Commons Attribution 4.0 International (CC BY 4.0). Credit: "Horizon benchmark, WordLift, 2026", with a link to this dataset. The code in the repository is under MIT.
