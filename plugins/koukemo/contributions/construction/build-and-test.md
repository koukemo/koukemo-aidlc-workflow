---
target: build-and-test
plugin: koukemo
adds:
  scopes:
    - koukemo-personal
  produces:
    - koukemo-verification-record
  sensors:
    - koukemo-trace
    - koukemo-disclosure
fragments:
  - anchor: before-step:1
    order: 100
  - anchor: before-step:11
    order: 100
---

## fragment: before-step:1

### Step (koukemo): Adopt what was approved so far

Run `{{INVOKE}} koukemo-ledger adopt-approved`, so the execution records the
person approved at code generation are in the ledger; report in one line what
it adopted and name any proposal under `failed`.
For each stage under `needs_reapproval`, tell the person that its revised
work is not in the ledger: it was approved without a proposal made after the
change request, so it needs a new proposal and another approval. When that
stage cannot be approved again (its intent is finished), offer to set the
leftover proposal aside with
`{{INVOKE}} koukemo-ledger discard <proposal> --reason <why>`; it is never
adopted. If the ledger is missing,
continue.

## fragment: before-step:11

### Step (koukemo): Record what was verified against which criterion (K3.2)

After the Target Verification Matrix is final:

1. Run `{{INVOKE}} koukemo-ledger list --type core.criterion` and
   `{{INVOKE}} koukemo-ledger list --type core.artifact`. Each criterion's
   `aidlc.key` (`C1`, `C2`, ...) is its key in `koukemo-success-criteria`; the
   artifacts with `artifactKind` `source-change` are the unit changes from
   code generation, keyed `A0` per unit.
2. Write `<record>/construction/build-and-test/koukemo-verification-record.md`
   from its template. For every criterion, either a verification (which
   version it checked, in which environment, the evidence from the matrix, and
   the result `Met`, `Not Met` or `Unverified` with the actual value), or,
   under `## Not Verified Here`, why construction cannot check it and which
   stage will. Never record a criterion as `Met` that the matrix does not show
   as met.
3. Write `koukemo/proposals/requests/<intent>/build-and-test.json` (`<intent>` is this intent's name, the `intents/<intent>/` segment of its
record path, and the request's `aidlc.intent`; each intent keeps its own
requests) under the project
   root, replacing any earlier one. One `core.verification` per verification
   (attributes `method`: the command or procedure and the environment;
   `result`: the verdict and the actual value), one `against` relation to its
   criterion and one `evaluates` relation to each unit change it checked. Refer
   to approved elements as `<stage>[:<unit>]/<key>`, such as
   `scope-definition/C1` or `code-generation:u1-core/A0`; when no unit change
   is in the ledger, evaluate the criterion's Goal (`intent-capture/G1`).
   `covers` makes the proposal fail unless every approved criterion has a
   verification or is listed under `except`:

   ```json
   {
     "format": "koukemo.ledger-proposal-request/0.1",
     "aidlc": { "intent": "<intent name>", "stage": "build-and-test", "workUnit": "K3.2" },
     "covers": [{ "type": "core.criterion", "relation": "against", "except": [] }],
     "elements": [
       { "key": "V1", "type": "core.verification", "attributes": { "method": "... (environment: ...)", "result": "Met: ..." } },
       { "relation": "against", "source": "V1", "target": "scope-definition/C1" },
       { "relation": "evaluates", "source": "V1", "target": "code-generation:u1/A0" }
     ]
   }
   ```

4. Run `{{INVOKE}} koukemo-ledger propose koukemo/proposals/requests/<intent>/build-and-test.json`.
   On `REQUEST_INCOMPLETE`, add the verification it names or list the
   criterion under `except` with its reason in `## Not Verified Here`; on
   `REQUEST_INVALID` or `PROPOSAL_INVALID`, fix the request; then run it again.
   If the ledger has no criteria yet (the ideation proposal was not approved),
   say so in one line and write the record without a proposal.

When this stage is redone after Request Changes, run this proposal again on
the revised work before presenting the gate. The proposal made before the
change request is rejected with it, and one made after the approval is not
adopted until a later approval.
