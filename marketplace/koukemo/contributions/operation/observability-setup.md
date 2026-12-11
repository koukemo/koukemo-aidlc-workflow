---
target: observability-setup
plugin: koukemo
adds:
  scopes:
    - koukemo-personal
  produces:
    - koukemo-observation-plan
fragments:
  - anchor: before-step:1
    order: 100
  - anchor: before-step:4
    order: 100
  - anchor: before-step:5
    order: 100
---

## fragment: before-step:1

### Step (koukemo): Adopt what was approved so far

Run `{{INVOKE}} koukemo-ledger adopt-approved`. It adopts only proposals whose
stage (or unit) the person approved at its gate, such as the verification
record from build-and-test; report in one line what it adopted and name any
proposal under `failed`. For each stage under `needs_reapproval`, tell the person that its revised
work is not in the ledger: it was approved without a proposal made after the
change request, so it needs a new proposal and another approval. When that
stage cannot be approved again (its intent is finished), offer to set the
leftover proposal aside with
`{{INVOKE}} koukemo-ledger discard <proposal> --reason <why>`; it is never
adopted. If the ledger is missing, continue.

## fragment: before-step:4

### Step (koukemo): Plan how the criteria are observed (K4.1)

1. Read `<record>/ideation/scope-definition/koukemo-success-criteria.md` and
   `## Not Verified Here` in
   `<record>/construction/build-and-test/koukemo-verification-record.md` when
   they exist.
2. Write `<record>/operation/observability-setup/koukemo-observation-plan.md`,
   filling every section of its template. One row per criterion that only
   operation can check (those listed under `## Not Verified Here`, and any
   whose Method is a measurement in use), naming the signal you set up in
   this stage that observes it (a dashboard panel, an alarm, an SLO or a log
   query by its file name, such as `slo-config.md`), the threshold that
   decides it, and who looks at it. A criterion this setup cannot observe goes
   under `## Not Observed` with the reason.

This stage proposes nothing to the ledger: nothing has been observed yet. The
observations are recorded in feedback-optimization.

## fragment: before-step:5

### Step (koukemo): Show the observation plan (K4.1)

In the completion message, list each criterion with the signal that observes
it and name the criteria under `## Not Observed`.
