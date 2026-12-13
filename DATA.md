# Data statement

**Every record in this repository is fictional and generated.** Companies, people, deals, prices, plans, emails, notices, tenders, grants, portals, budgets and dates were written for the benchmark or produced by the generators in `harness/` from fixed seeds. Any resemblance to a real company, person, product, price or call is accidental. No record was copied or derived from a CRM, a price list, a mailbox, a chat or a public portal.

What is here:

| Where | What |
| --- | --- |
| `scenarios/horizons/` | The worlds: records with a time, the facts a graph would admit from each record, the checkpoints and their questions, the annotation conventions of each scenario. |
| `gold/horizons/` | The expected answer of every checkpoint: facets, expected values, the records that support each, required and forbidden next actions. |
| `linked-data/` | The two latest worlds as the graph a memory reads at the last checkpoint, in JSON-LD and N-Triples. Generated from the scenarios; every fact points back to its record. |
| `harness/annotation-guide.json` | The rules every annotator gets. |
| `examples/` | Twelve answers and two readings **written by hand** to show the pipeline. They are not model outputs. |
| `history/results/` | Summaries of our runs: counts, ids of checkpoints and arms, tool calls, cost. No answer text. |

What is not here, and stays private: the raw answers of our runs, their transcripts, the annotators' files, and our notes on why each rejected answer was rejected. The pre-registration notes in `history/` describe those failures in words.

People's names in the scenarios (for example the buyer contacts) are invented. Identifiers such as `U0REPB` or `chat:C0DEALS` are made up and point at nothing.
