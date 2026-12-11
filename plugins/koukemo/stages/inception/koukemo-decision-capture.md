---
slug: koukemo-decision-capture
name: Design Decision Capture
plugin: koukemo
phase: inception
execution: ALWAYS
condition: Always executes when in scope, at the end of inception, after units-generation and delivery-planning. Picks up the design decisions made so far, lets the person choose which are worth recording, and proposes them to the Morivyx ledger.
lead_agent: aidlc-architect-agent
support_agents: []
mode: inline
reviewer: aidlc-architecture-reviewer-agent
review_artifact: koukemo-decision-log
reviewer_max_iterations: 2
review_class: advisory
produces:
  - koukemo-decision-log
  - koukemo-decision-capture-questions
consumes:
  - artifact: requirements
    required: true
  - artifact: unit-of-work
    required: true
  - artifact: decisions
    required: false
    cited: true
  - artifact: contract-summary
    required: false
    cited: true
  - artifact: bolt-plan
    required: false
    cited: true
  - artifact: koukemo-go-decision
    required: false
requires_stage:
  - units-generation
  - contract-design
  - delivery-planning
sensors:
  - required-sections
  - upstream-coverage
scopes:
  - koukemo-personal
inputs: requirements.md, unit-of-work.md, decisions.md, contract-summary.md and bolt-plan.md when produced, and koukemo-go-decision.md
outputs: koukemo-decision-log.md and koukemo-decision-capture-questions.md (under this stage's record dir, engine-resolved)
---

# Design Decision Capture

MANDATORY: Follow stage-protocol.md for approval gates, question format, and completion messages.

Design choices are made all through inception, in the domain design, the
contracts and the unit split, but they are easy to lose once the work moves on.
This stage picks them up in the shape of an architecture decision record, lets
the person choose which ones are worth keeping, and proposes those to the
project's Morivyx ledger. Small choices that nobody would ever revisit are not
recorded.

## Steps

### Step 1: Load Prior Context

Read the requirements, the units of work and their dependencies, and, when
they exist, `decisions.md` from domain design, the contract summary from
contract design, the bolt plan from delivery planning, and
`koukemo-go-decision` from approval handoff.

Run `{{INVOKE}} koukemo-ledger adopt-approved` first. It adopts into the ledger
only the proposals whose stage the person approved at its gate, as the AI-DLC
audit trail records it, and leaves the rest alone; report in one line what it
adopted, and name any proposal under `failed`.
For each stage under `needs_reapproval`, tell the person that its revised
work is not in the ledger: it was approved without a proposal made after the
change request, so it needs a new proposal and another approval. When that
stage cannot be approved again (its intent is finished), offer to set the
leftover proposal aside with
`{{INVOKE}} koukemo-ledger discard <proposal> --reason <why>`; it is never
adopted. Then run
`{{INVOKE}} koukemo-ledger list --type core.goal` to get the approved Goals and
their stable IDs; an empty list means the ideation proposal has not been
approved yet.

### Step 2: Choose the Decisions to Record

List every candidate decision you find: a choice between real alternatives
whose answer shapes later work, such as a unit boundary, a data ownership
call, an interaction style, a technology, a delivery sequence or a deliberate
tradeoff. Leave out
choices with no real alternative and ones that are cheap to change later.

Create `<record>/inception/koukemo-decision-capture/koukemo-decision-capture-questions.md`
with one question per candidate, naming the choice and where it was made,
with the options `A. Record it` and `B. Do not record it`, and a last
question asking whether a decision is missing. Follow the stage-protocol.md
question flow.

### Step 3: Write the Decision Log

Create `<record>/inception/koukemo-decision-capture/koukemo-decision-log.md`
from its template, with one section per decision the person chose to record
(keys `D1`, `D2`, ...): the question, the options considered with their
tradeoffs (keys `D1-O1`, `D1-O2`, ...), the selected option, the rationale,
the consequences, the revisit triggers, the evidence (an artifact path or URL,
or a stated fact), the Goals it serves, and the plans it shapes (the Bolt plan
keys `P1`, `P2`, ... from `delivery-planning`). Cite the upstream artifact each
decision comes from by its file name, such as `requirements.md` or
`unit-of-work.md`.

### Step 4: Propose to the Ledger

Write `koukemo/proposals/requests/<intent>/koukemo-decision-capture.json` (`<intent>` is this intent's name, the `intents/<intent>/` segment of its
record path, and the request's `aidlc.intent`; each intent keeps its own
requests) under the
project root, replacing any earlier one. Per decision: one `core.decision`
(attributes `question`, `statement` naming the selected option, `rationale`,
`consequences`, `revisitTriggers` as a list), one `core.option` per option
(attributes `description`, `tradeoffs`), `considers` to every option and
`selects` to the chosen one. Per piece of evidence: a `core.artifact`
(attributes `artifactKind`, `uri`) for a document, or a `core.knowledge`
(attributes `claim`, `epistemicState` such as `observed` or `assumed`,
`scope`) for a fact, with `supported_by` from the decision. Add `addresses`
from a decision to each Goal it serves. Refer to an approved Goal by its key
from `koukemo-goal-intent-map` as `intent-capture/G1` (or by the stable ID from
Step 1); leave `addresses` out when no Goals are approved yet. Add `governs`
from a decision to each plan it shapes, referring to it as
`delivery-planning/P1` (K2.3); leave `governs` out when the plans are not
adopted yet, which `koukemo-ledger list --type core.plan` shows.

```json
{
  "format": "koukemo.ledger-proposal-request/0.1",
  "aidlc": { "intent": "<intent name>", "stage": "koukemo-decision-capture", "workUnit": "K2.2" },
  "requires": [{ "type": "core.decision", "relation": "selects" }],
  "elements": [
    { "key": "D1", "type": "core.decision", "attributes": { "question": "...", "statement": "...", "rationale": "...", "consequences": "...", "revisitTriggers": ["..."] } },
    { "key": "D1-O1", "type": "core.option", "attributes": { "description": "...", "tradeoffs": "..." } },
    { "key": "D1-O2", "type": "core.option", "attributes": { "description": "...", "tradeoffs": "..." } },
    { "key": "D1-E1", "type": "core.artifact", "attributes": { "artifactKind": "document", "uri": "inception/domain-design/decisions.md" } },
    { "relation": "considers", "source": "D1", "target": "D1-O1" },
    { "relation": "considers", "source": "D1", "target": "D1-O2" },
    { "relation": "selects", "source": "D1", "target": "D1-O1" },
    { "relation": "supported_by", "source": "D1", "target": "D1-E1" },
    { "relation": "addresses", "source": "D1", "target": "intent-capture/G1" },
    { "relation": "governs", "source": "D1", "target": "delivery-planning/P1" }
  ]
}
```

Run `{{INVOKE}} koukemo-ledger propose koukemo/proposals/requests/<intent>/koukemo-decision-capture.json`.
It does not change the ledger. On `REQUEST_INCOMPLETE` or `PROPOSAL_INVALID`,
fix the request and run it again. If the ledger is missing, say so in one line
and continue: the decision log is still this stage's output. When the person
chose to record nothing, write the log with `None.` and skip the proposal.

When this stage is redone after Request Changes, run this proposal again on
the revised work before presenting the gate. The proposal made before the
change request is rejected with it, and one made after the approval is not
adopted until a later approval.

### Step 5: Completion Handoff

Hand completion to `stage-protocol.md` via
`{{INVOKE}} engine orchestrate report --stage koukemo-decision-capture --result <outcome>`.
That `report` call owns every lifecycle transition and advancement; never
perform one in prose, and never narrate this bookkeeping to the user.

### Step 6: Present Completion & Request Approval

Completion emoji: :scroll:
- The decisions recorded, each with its selected option, and the candidates
  the person chose not to record
- The path of the proposal file `koukemo-ledger propose` printed; it enters the
  ledger only when it is adopted after approval
- Review path: `<record>/inception/koukemo-decision-capture/`
- Standard approval gate (Approve / Request Changes)

## Sensors

This stage's outputs are markdown artefacts under
`<record>/inception/koukemo-decision-capture/`.

Imports: `required-sections`, `upstream-coverage`.

Upstream targets: `requirements`, `unit-of-work`, `decisions`, `contract-summary`, `bolt-plan`.

## Learn

When `directive.protocol_modules` lists `learnings`, follow
`stage-protocol-learnings.md`: keep the diary at `directive.memory_path` while
working, and take the learnings step before the approval gate; that module says
when it asks the person anything. When the module is absent, skip both the diary
and the step.
