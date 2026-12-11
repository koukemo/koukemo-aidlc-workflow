---
target: requirements-analysis
plugin: koukemo
adds:
  scopes:
    - koukemo-personal
  produces:
    - koukemo-requirement-goal-links
fragments:
  - anchor: before-step:1
    order: 100
  - anchor: before-step:11
    order: 100
  - anchor: before-step:12
    order: 100
---

## fragment: before-step:1

### Step (koukemo): Adopt the approved Goals (K2.1)

Run `{{INVOKE}} koukemo-ledger adopt-approved`. It adopts into the ledger only
the proposals whose stage the person approved at its gate, as the AI-DLC audit
trail records it, so the Goals approved at approval-handoff become referable
here. Report in one line what it adopted and name any proposal under `failed`.
For each stage under `needs_reapproval`, tell the person that its revised
work is not in the ledger: it was approved without a proposal made after the
change request, so it needs a new proposal and another approval. When that
stage cannot be approved again (its intent is finished), offer to set the
leftover proposal aside with
`{{INVOKE}} koukemo-ledger discard <proposal> --reason <why>`; it is never
adopted.
If the ledger is missing, say so in one line and continue.

## fragment: before-step:11

### Step (koukemo): Link the requirements to the Goals (K2.1)

1. Read the Goals in
   `<record>/ideation/intent-capture/koukemo-goal-intent-map.md` and their
   criteria in `<record>/ideation/scope-definition/koukemo-success-criteria.md`
   when they exist.
2. Write `<record>/inception/requirements-analysis/koukemo-requirement-goal-links.md`,
   filling every section of its template. One row per top-level requirement ID
   in `traceability.json` (`FR1`, `NFR1`; sub-requirements follow their
   parent), naming the Goals it serves by their keys (`G1`). A requirement
   that serves no Goal goes under `## Unlinked Requirements` with the reason:
   a constraint imposed from outside, a quality every Goal needs, or a
   requirement that should be questioned.
3. Write `koukemo/proposals/requests/<intent>/requirements-analysis.json` (`<intent>` is this intent's name, the `intents/<intent>/` segment of its
record path, and the request's `aidlc.intent`; each intent keeps its own
requests) under the
   project root, replacing any earlier one. One `core.artifact` per top-level
   requirement, keyed by its ID (attributes `artifactKind: "requirement"` and
   `uri` pointing at `requirements.md` with the ID as the fragment), and one
   `derived_from` relation from it to each Goal it serves. Refer to an
   approved Goal as `intent-capture/G1` (or by its stable ID from
   `{{INVOKE}} koukemo-ledger list --type core.goal`). Keep the unlinked
   requirements too, without `derived_from`, so the trace check can show them:

   ```json
   {
     "format": "koukemo.ledger-proposal-request/0.1",
     "aidlc": { "intent": "<intent name>", "stage": "requirements-analysis", "workUnit": "K2.1" },
     "elements": [
       { "key": "FR1", "type": "core.artifact", "attributes": { "artifactKind": "requirement", "uri": "inception/requirements-analysis/requirements.md#FR1" } },
       { "relation": "derived_from", "source": "FR1", "target": "intent-capture/G1" }
     ]
   }
   ```

4. Run `{{INVOKE}} koukemo-ledger propose koukemo/proposals/requests/<intent>/requirements-analysis.json`.
   It does not change the ledger. On `REQUEST_INVALID` naming a Goal, the
   ideation proposal is not adopted yet: leave out the `derived_from`
   relations, say so in one line and propose the requirements alone. On
   `PROPOSAL_INVALID`, fix the request and run it again. If the ledger is
   missing, say so in one line and continue: the links document is still this
   stage's output.

When this stage is redone after Request Changes, run this proposal again on
the revised work before presenting the gate. The proposal made before the
change request is rejected with it, and one made after the approval is not
adopted until a later approval.

## fragment: before-step:12

### Step (koukemo): Show the requirement links (K2.1)

In the completion message, say how many requirements serve each Goal, list
the `## Unlinked Requirements` with their reasons, name any Goal no
requirement serves, and give the path of the proposal file
`koukemo-ledger propose` printed.
