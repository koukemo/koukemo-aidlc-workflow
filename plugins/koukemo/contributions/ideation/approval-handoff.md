---
target: approval-handoff
plugin: koukemo
adds:
  scopes:
    - koukemo-personal
  produces:
    - koukemo-go-decision
fragments:
  - anchor: before-step:5
    order: 100
  - anchor: before-step:6
    order: 100
---

## fragment: before-step:5

### Step (koukemo): Record the go decision (K1.3)

1. Write `<record>/ideation/approval-handoff/koukemo-go-decision.md`, filling
   every section of its template from the initiative brief's go/no-go
   recommendation and the decision log:
   - **Question** — one question, such as "Do we start building this intent
     now, and in what form?"
   - **Options** — keys `O1`, `O2`, ...; always include not doing it (or not
     now) as an option, and the options the decision log shows were set aside.
     Mark exactly one as selected; this is the recommendation the person
     approves or sends back at the gate.
   - **Rationale** — tie it to the Goals in `koukemo-goal-intent-map` and the
     criteria in `koukemo-success-criteria`.
   - **Consequences** and **Revisit Triggers** — triggers are observable
     conditions, such as a success criterion failing or a cost passing a limit.
2. Write `koukemo/proposals/requests/approval-handoff.json` under the project
   root, replacing any earlier one. It takes in the K1.2 request with
   `extends` (which itself takes in K1.1), so this one proposal holds every
   ideation element. One `core.decision` (attributes `question`, `statement`
   naming the selected option, `rationale`, `consequences`, and
   `revisitTriggers` as a list), one `core.option` per option (attributes
   `description`, `tradeoffs`), `considers` from the Decision to every Option,
   `selects` to the selected one, and `addresses` to every Goal:

   ```json
   {
     "format": "koukemo.ledger-proposal-request/0.1",
     "aidlc": { "intent": "<intent name>", "stage": "approval-handoff", "workUnit": "K1.3" },
     "extends": ["scope-definition.json"],
     "requires": [
       { "type": "core.decision", "relation": "selects" },
       { "type": "core.decision", "relation": "addresses" }
     ],
     "elements": [
       { "key": "D1", "type": "core.decision", "attributes": { "question": "...", "statement": "...", "rationale": "...", "consequences": "...", "revisitTriggers": ["..."] } },
       { "key": "O1", "type": "core.option", "attributes": { "description": "...", "tradeoffs": "..." } },
       { "key": "O2", "type": "core.option", "attributes": { "description": "Do not start now", "tradeoffs": "..." } },
       { "relation": "considers", "source": "D1", "target": "O1" },
       { "relation": "considers", "source": "D1", "target": "O2" },
       { "relation": "selects", "source": "D1", "target": "O1" },
       { "relation": "addresses", "source": "D1", "target": "G1" }
     ]
   }
   ```

3. Run `{{INVOKE}} koukemo-ledger propose koukemo/proposals/requests/approval-handoff.json`.
   On `REQUEST_INCOMPLETE` or `PROPOSAL_INVALID`, fix the request and run it
   again. If an earlier request or the ledger is missing, say so in one line
   and continue: the decision document is still this stage's output.

## fragment: before-step:6

### Step (koukemo): Present the go decision (K1.3)

In the completion message, state the question, the selected option, the
options set aside (including not doing it) and the revisit triggers from
`koukemo-go-decision`. Give the path of the proposal file
`koukemo-ledger propose` printed and say that it holds every ideation element
(Goals, Intents, criteria and this decision): approving this gate approves that
proposal. It enters the ledger when `koukemo-ledger adopt-approved` next runs
(at the start of design decision capture, or by hand) and finds this gate
approved in the audit trail; if the person requests changes, it is never
adopted, and the revised stage proposes again.
