# The example

**Everything in this folder was written by hand.** The twelve answers in `answers.json` are not outputs of any model, and the two readings in `annotations-A.json` and `annotations-B.json` are not from any annotator of our runs. They exist so that the pipeline can be run offline, end to end, and read.

```
node examples/run-example.mjs [output directory]
```

What the example was written to show, on the deal scenario with one trial and two arms:

- The keyword answers record the decision at checkpoint 2 without asking. The record is never earned, so the worlds of checkpoints 4 and 6 hold no decision. The answers there cite the person's earlier message instead, which the gold does not accept: 3 of 6 accepted, first failure at checkpoint 2.
- The memory answers ask first. The decision is in their later worlds: 6 of 6 under reader A.
- Reader B writes one more citation on one fact at checkpoint 4. The strict rule rejects that answer (5 of 6); the extra-citations reading accepts it (6 of 6). The agreement report shows the one answer where the readers differ, and on what.

The example files are keyed by checkpoint and arm so that a person can follow them. Real annotators get item ids only.
