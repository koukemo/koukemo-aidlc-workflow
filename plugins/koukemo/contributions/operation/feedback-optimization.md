---
target: feedback-optimization
plugin: koukemo
adds:
  scopes:
    - koukemo-personal
  produces:
    - koukemo-observation-record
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
stage (or unit) the person approved at its gate; report in one line what it
adopted and name any proposal under `failed`.
For each stage under `needs_reapproval`, tell the person that its revised
work is not in the ledger: it was approved without a proposal made after the
change request, so it needs a new proposal and another approval. When that
stage cannot be approved again (its intent is finished), offer to set the
leftover proposal aside with
`{{INVOKE}} koukemo-ledger discard <proposal> --reason <why>`; it is never
adopted. If the ledger is missing,
continue.

## fragment: before-step:4

### Step (koukemo): Record what was observed (K4.1)

An observation is evidence, not truth: record what was seen, how, by whom and
when, and keep the judgement against a criterion separate from it.

1. Read `<record>/operation/observability-setup/koukemo-observation-plan.md`
   when it exists, and run `{{INVOKE}} koukemo-ledger list --type core.criterion`
   and `{{INVOKE}} koukemo-ledger list --type core.artifact` to get the
   approved criteria and unit changes (`artifactKind` `source-change`, keyed
   `A0` per unit).
2. Write `<record>/operation/feedback-optimization/koukemo-observation-record.md`,
   filling every section of its template. One row per observation taken from
   this stage's reports (`slo-report.md`, `drift-report.md`,
   `cost-analysis.md`): what was observed, the method and the observer, the
   time it was observed (not the time you write it down) and the value as
   read. Then, for each criterion in the observation plan, the verdict
   `Met`, `Not Met` or `Unverified` and the observation it rests on. Never
   judge a criterion from an observation that does not measure it.
3. Write `koukemo/proposals/requests/<intent>/feedback-optimization.json` (`<intent>` is this intent's name, the `intents/<intent>/` segment of its
record path, and the request's `aidlc.intent`; each intent keeps its own
requests) under the
   project root, replacing any earlier one. One `core.observation` per
   observation (attributes `method` with the observer folded in,
   `observedAt` as an ISO 8601 time, `value` as read), with `observes` to the
   unit change it observed (`code-generation:u1/A0`). For each criterion
   judged, one `core.verification` (attributes `method`: "operational
   observation" and the signal; `result`: the verdict and the value) with
   `against` the criterion, `evaluates` the unit change or the criterion's
   Goal, and `produces` the observation it rests on:

   ```json
   {
     "format": "koukemo.ledger-proposal-request/0.1",
     "aidlc": { "intent": "<intent name>", "stage": "feedback-optimization", "workUnit": "K4.1" },
     "elements": [
       { "key": "O1", "type": "core.observation", "attributes": { "method": "... (observed by ...)", "observedAt": "2026-01-01T00:00:00Z", "value": "..." } },
       { "relation": "observes", "source": "O1", "target": "code-generation:u1/A0" },
       { "key": "V1", "type": "core.verification", "attributes": { "method": "operational observation: ...", "result": "Met: ..." } },
       { "relation": "against", "source": "V1", "target": "scope-definition/C1" },
       { "relation": "evaluates", "source": "V1", "target": "code-generation:u1/A0" },
       { "relation": "produces", "source": "V1", "target": "O1" }
     ]
   }
   ```

4. Run `{{INVOKE}} koukemo-ledger propose koukemo/proposals/requests/<intent>/feedback-optimization.json`.
   It does not change the ledger. On `REQUEST_INVALID` or `PROPOSAL_INVALID`,
   fix the request and run it again. If the ledger is missing or holds no
   criteria, say so in one line and write the record without a proposal.

When this stage is redone after Request Changes, run this proposal again on
the revised work before presenting the gate. The proposal made before the
change request is rejected with it, and one made after the approval is not
adopted until a later approval.

## fragment: before-step:5

### Step (koukemo): Show the observations (K4.1)

In the completion message, list each criterion judged in operation with its
verdict and the observation it rests on, name any criterion still
`Unverified`, and give the path of the proposal file `koukemo-ledger propose`
printed.
