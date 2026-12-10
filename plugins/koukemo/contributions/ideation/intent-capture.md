---
target: intent-capture
plugin: koukemo
adds:
  scopes:
    - koukemo-personal
  produces:
    - koukemo-goal-intent-map
fragments:
  - anchor: before-step:6
    order: 100
  - anchor: before-step:7
    order: 100
---

## fragment: before-step:6

### Step (koukemo): Separate Goals from Intents (K1.1)

Do this after the assumptions are resolved, so the map reads the final
`intent-statement` and `stakeholder-map`.

1. Write `<record>/ideation/intent-capture/koukemo-goal-intent-map.md`, filling
   every section of its template. The grounding contract of Step 4 applies:
   every table row carries in its `Source` column the same source tags
   (`[desc]`, `[Q<n>]`, `[memory:<id>]`) as the claims it is drawn from, and
   anything you cannot ground goes only under `## Assumptions & Open
   Questions` tagged `[assumption]`.
   - **Goals** — an observable state, never a solution. "Visitors can find
     opening hours within one tap" is a Goal; "add a hours page" is a solution.
     Give each Goal a short key (`G1`, `G2`, ...), its beneficiaries, its scope,
     and its horizon when one was stated.
   - **Intents** — one per reading of a Goal: the Goal key it interprets, the
     motivation, the priority (`must`, `should` or `could`), the person's
     interpretation, and the non-negotiables. Keys `I1`, `I2`, ...
2. Write the ledger proposal request to
   `koukemo/proposals/requests/intent-capture.json` under the project root,
   replacing any earlier one. One `core.goal` element per Goal (attributes
   `statement`, `beneficiaries` as a list, `scope`, and `horizon` only when
   stated), one `core.intent` element per Intent (attributes `motivation`,
   `priority`, and `interpretation` and `nonNegotiables` as a list when
   present), and one `interprets` relation from each Intent to its Goal.
   `adoptedWith` keeps this proposal from being adopted on its own: approval
   handoff takes it in, and the ideation elements are adopted once, together:

   ```json
   {
     "format": "koukemo.ledger-proposal-request/0.1",
     "aidlc": { "intent": "<intent name>", "stage": "intent-capture", "workUnit": "K1.1" },
     "adoptedWith": "approval-handoff",
     "elements": [
       { "key": "G1", "type": "core.goal", "attributes": { "statement": "...", "beneficiaries": ["..."], "scope": "..." } },
       { "key": "I1", "type": "core.intent", "attributes": { "motivation": "...", "priority": "must" } },
       { "relation": "interprets", "source": "I1", "target": "G1" }
     ]
   }
   ```

3. Run `{{INVOKE}} koukemo-ledger propose koukemo/proposals/requests/intent-capture.json`.
   It validates the proposal against the ledger's schema and writes a
   proposal file; it does not change the ledger. On `PROPOSAL_INVALID`, fix
   the request and run it again. If the ledger is missing, say so in one line
   and continue: the map is still this stage's output.

## fragment: before-step:7

### Step (koukemo): Ask whether any Goal is a solution (K1.1)

In the completion message, list the Goals from `koukemo-goal-intent-map` and
ask the person to check, as part of this approval, that none of them names a
way of building something instead of a state to reach. Give the path of the
proposal file `koukemo-ledger propose` printed; it enters the ledger only when
it is adopted after approval.
