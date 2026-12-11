---
target: scope-definition
plugin: koukemo
adds:
  scopes:
    - koukemo-personal
  produces:
    - koukemo-success-criteria
fragments:
  - anchor: before-step:5
    order: 100
  - anchor: before-step:6
    order: 100
---

## fragment: before-step:5

### Step (koukemo): Make success observable (K1.2)

1. Read the Goals in
   `<record>/ideation/intent-capture/koukemo-goal-intent-map.md`.
2. Write `<record>/ideation/scope-definition/koukemo-success-criteria.md`,
   filling every section of its template. Give every Goal at least one
   criterion (keys `C1`, `C2`, ...):
   - **Evaluation Rule** — a pass/fail rule someone else could apply, with a
     threshold where one fits ("9 of 10 test visitors find the hours within
     one tap"), never "works well" or "is fast".
   - **Method** — how it is observed: a measurement, a test, a review or a
     survey.
   - **Observer** — who or what observes it: a role, a tool or a check.
   - **Necessity** — `required` when the Goal is not reached without it,
     `desirable` otherwise.
   If a Goal cannot be given an observable criterion yet, still write the best
   criterion you can and list what is missing under `## Open Points`.
3. Write `koukemo/proposals/requests/<intent>/scope-definition.json` (`<intent>` is this intent's name, the `intents/<intent>/` segment of its
record path, and the request's `aidlc.intent`; each intent keeps its own
requests) under the project
   root, replacing any earlier one. It takes in the K1.1 request with
   `extends`, so it can refer to the Goals by their keys; `requires` makes the
   proposal fail unless every Goal has a criterion; `adoptedWith` keeps it from
   being adopted on its own, as in K1.1. One `core.criterion` per
   criterion (attributes `evaluationRule`, `method` with the observer folded
   in, `necessity`) and one `has_criterion` relation from its Goal:

   ```json
   {
     "format": "koukemo.ledger-proposal-request/0.1",
     "aidlc": { "intent": "<intent name>", "stage": "scope-definition", "workUnit": "K1.2" },
     "adoptedWith": "approval-handoff",
     "extends": ["intent-capture.json"],
     "requires": [{ "type": "core.goal", "relation": "has_criterion" }],
     "elements": [
       { "key": "C1", "type": "core.criterion", "attributes": { "evaluationRule": "...", "method": "... (observed by ...)", "necessity": "required" } },
       { "relation": "has_criterion", "source": "G1", "target": "C1" }
     ]
   }
   ```

4. Run `{{INVOKE}} koukemo-ledger propose koukemo/proposals/requests/<intent>/scope-definition.json`.
   The proposal holds the K1.1 Goals and Intents as well, because the ideation
   proposals are adopted together after approval-handoff. On
   `REQUEST_INCOMPLETE`, add a criterion for each Goal it names; on
   `PROPOSAL_INVALID`, fix the request; then run it again. If
   `intent-capture.json` is missing or the ledger is missing, say so in one line
   and continue: the criteria document is still this stage's output.

When this stage is redone after Request Changes, run this proposal again on
the revised work before presenting the gate. The proposal made before the
change request is rejected with it, and one made after the approval is not
adopted until a later approval.

## fragment: before-step:6

### Step (koukemo): Show the success criteria (K1.2)

In the completion message, show each Goal with its criteria from
`koukemo-success-criteria`, name any `## Open Points`, and give the path of
the proposal file `koukemo-ledger propose` printed.
