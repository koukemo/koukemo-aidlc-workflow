---
target: code-generation
plugin: koukemo
adds:
  scopes:
    - koukemo-personal
  produces:
    - koukemo-execution-record
  sensors:
    - koukemo-disclosure
fragments:
  - anchor: before-step:4
    order: 100
  - anchor: before-step:6
    order: 100
---

## fragment: before-step:4

### Step (koukemo): Adopt what was approved so far

Run this after the plan is approved (Step 3), before generation: until then
the hooks stop commands that change files. Run
`{{INVOKE}} koukemo-ledger adopt-approved`. It adopts only proposals whose
stage (or unit) the person approved at its gate, such as an earlier unit's
execution record; report in one line what it adopted and name any proposal
under `failed`. For each stage under `needs_reapproval`, tell the person that its revised
work is not in the ledger: it was approved without a proposal made after the
change request, so it needs a new proposal and another approval. When that
stage cannot be approved again (its intent is finished), offer to set the
leftover proposal aside with
`{{INVOKE}} koukemo-ledger discard <proposal> --reason <why>`; it is never
adopted. If the ledger is missing, continue.

## fragment: before-step:6

### Step (koukemo): Record the execution and its artifacts (K3.1)

For a Unit (`directive.unit` present), after `source-manifest.json` is written
and before the review:

1. Run
   `{{INVOKE}} koukemo-ledger record-execution --intent <intent> --manifest <code-generation-record>/source-manifest.json --inputs <the design artifacts you read in Step 1, comma-separated, project-relative>`.
   It computes the SHA-256 of every file the manifest claims, writes the
   proposal request `koukemo/proposals/requests/<intent>/code-generation-<unit>.json` (`<intent>` is this intent's name, the `intents/<intent>/` segment of its
record path, and the request's `aidlc.intent`; each intent keeps its own
requests)
   and proposes an Execution (the AI agent as actor), one Artifact for the
   unit's whole change and one per file. It records paths and digests only,
   never file contents, and does not change the ledger. Pass
   `--outcome failed` when the unit did not build as planned.
2. Write `<code-generation-record>/koukemo-execution-record.md` from its
   template, using the command's JSON: the execution, the files with their
   digests and the change digest, and under `## Not Recorded` the `deleted`
   and `skipped` paths.
3. On `MANIFEST_TOO_LARGE`, the manifest claims a generated tree: narrow the
   claim if you can, or pass `--max-files` with the count it named and say so
   in the record. If the ledger is missing, say so in one line and continue.

A zero-Unit directive writes no `source-manifest.json`; skip this step and say
so in the code summary.

The proposal is adopted after the person approves this stage's gate (per
unit, or once for the whole stage), the next time
`koukemo-ledger adopt-approved` runs.
