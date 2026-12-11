---
target: approval-handoff
plugin: koukemo
adds:
  scopes:
    - koukemo-personal
  produces:
    - koukemo-go-decision
    - koukemo-disclosure-boundary
fragments:
  - anchor: before-step:2
    order: 100
  - anchor: before-step:5
    order: 100
  - anchor: before-step:6
    order: 100
---

## fragment: before-step:2

### Step (koukemo): Ask whether the project will be public (K0.2)

Run `{{INVOKE}} koukemo-ledger disclosure`. When it reports `defined: false`,
add two questions when you create `approval-handoff-questions.md` in the next
step:

- Whether this project's repository, documents and ledger will be published:
  `A. Public` or `B. Private`.
- Whether there are terms that must never appear in a published file, such as
  a client's name or an internal project or host name: `A. Yes` or `B. No`.
  Say in the question that the terms themselves go only into
  `koukemo/local/disclosure-terms.txt`, which Git ignores, and never into
  this chat or the answer, because both are recorded.

When it reports `defined: true`, ask nothing; the boundary stands until the
person changes it.

## fragment: before-step:5

### Step (koukemo): Record the disclosure boundary (K0.2)

1. When the boundary was asked in this stage, run
   `{{INVOKE}} koukemo-ledger disclosure --set public` (or `private`) with the
   person's answer. It writes `koukemo/disclosure.json` and creates the
   ignored `koukemo/local/disclosure-terms.txt`; when the person said there
   are terms, ask them to write the terms there themselves, one per line.
2. Write `<record>/ideation/approval-handoff/koukemo-disclosure-boundary.md`,
   filling every section of its template from `koukemo-ledger disclosure`:
   the visibility, the kinds of information that must not be published, how
   many forbidden terms are listed (never the terms), and the exclusions in
   `allow` with their reasons.
3. When `{{INVOKE}} koukemo-ledger list --type core.constraint` shows no
   element with the `aidlc.key` `B1`, add to the approval-handoff request below
   (step 2 of the next koukemo step) one `core.constraint` keyed `B1`
   (attributes `rule`: what must not be published; `severity`: `blocking`
   for a public project, `advisory` for a private one; `condition`: when it
   applies), one `core.context` keyed `X1` (attributes `scope`: this
   repository; `trustBoundary`: `public` or `private`), and `constrained_by`
   from each Intent to `B1`:

   ```json
   { "key": "B1", "type": "core.constraint", "attributes": { "rule": "Published files carry no personal data, secrets, internal host names or forbidden terms", "severity": "blocking", "condition": "while the repository is public" } },
   { "key": "X1", "type": "core.context", "attributes": { "scope": "this repository", "trustBoundary": "public" } },
   { "relation": "constrained_by", "source": "I1", "target": "B1" }
   ```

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
2. Write `koukemo/proposals/requests/<intent>/approval-handoff.json` (`<intent>` is this intent's name, the `intents/<intent>/` segment of its
record path, and the request's `aidlc.intent`; each intent keeps its own
requests) under the project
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

3. Run `{{INVOKE}} koukemo-ledger propose koukemo/proposals/requests/<intent>/approval-handoff.json`.
   On `REQUEST_INCOMPLETE` or `PROPOSAL_INVALID`, fix the request and run it
   again. If an earlier request or the ledger is missing, say so in one line
   and continue: the decision document is still this stage's output.

When this stage is redone after Request Changes, run this proposal again on
the revised work before presenting the gate. The proposal made before the
change request is rejected with it, and one made after the approval is not
adopted until a later approval.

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
