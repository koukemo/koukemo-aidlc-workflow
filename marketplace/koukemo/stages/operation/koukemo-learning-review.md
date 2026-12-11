---
slug: koukemo-learning-review
name: Learning Review
plugin: koukemo
phase: operation
execution: ALWAYS
condition: Always executes when in scope, at the end of operation, after feedback-optimization. Draws the learnings out of the verifications and observations, lets the person choose where each one goes, and proposes them to the Morivyx ledger.
lead_agent: aidlc-product-agent
support_agents:
  - aidlc-architect-agent
mode: inline
reviewer: aidlc-product-lead-agent
review_artifact: koukemo-learning-review
reviewer_max_iterations: 2
review_class: advisory
produces:
  - koukemo-learning-review
  - koukemo-learning-review-questions
consumes:
  - artifact: koukemo-verification-record
    required: false
    cited: true
  - artifact: koukemo-observation-record
    required: false
    cited: true
  - artifact: feedback-loop
    required: false
    cited: true
  - artifact: koukemo-decision-log
    required: false
  - artifact: koukemo-success-criteria
    required: false
requires_stage:
  - feedback-optimization
sensors:
  - required-sections
  - upstream-coverage
scopes:
  - koukemo-personal
inputs: koukemo-verification-record.md, koukemo-observation-record.md and feedback-loop.md when produced, koukemo-decision-log.md and koukemo-success-criteria.md
outputs: koukemo-learning-review.md and koukemo-learning-review-questions.md (under this stage's record dir, engine-resolved)
---

# Learning Review

MANDATORY: Follow stage-protocol.md for approval gates, question format, and completion messages.

What the work showed is easy to lose once a workflow is done. This stage reads
what was verified and observed, draws out what changed in our understanding of
the goals and the decisions, lets the person choose where each learning goes,
and proposes those to the project's Morivyx ledger. A learning is a claim
backed by evidence; it changes no approved decision or goal by itself.

The upstream learnings (`stage-protocol-learnings`) improve how the workflow
is run. This stage is about the product: its goals and the decisions behind
it. Both are kept; the upstream learnings are read here as input, not copied.

## Steps

### Step 1: Load Prior Context

Run `{{INVOKE}} koukemo-ledger adopt-approved` first. It adopts into the ledger
only the proposals whose stage the person approved at its gate, such as the
observations from feedback-optimization; report in one line what it adopted,
and name any proposal under `failed`.
For each stage under `needs_reapproval`, tell the person that its revised
work is not in the ledger: it was approved without a proposal made after the
change request, so it needs a new proposal and another approval.

Read, when they exist, `koukemo-verification-record.md` from build-and-test,
`koukemo-observation-record.md` and `feedback-loop.md` from
feedback-optimization, `koukemo-decision-log.md` from koukemo-decision-capture,
`koukemo-success-criteria.md` from scope-definition, and the upstream
learnings diaries of this intent. Run `{{INVOKE}} koukemo-ledger trace` and
keep its findings: a criterion never verified is itself something learned.
Run `{{INVOKE}} koukemo-ledger list --type core.decision` and
`{{INVOKE}} koukemo-ledger list --type core.goal` to get the approved
decisions and Goals with their keys.

### Step 2: Draw Out the Learnings

List every candidate learning: a result that contradicts or confirms a
decision's rationale, a criterion `Not Met` or still `Unverified`, a Goal that
turned out wrong or incomplete, a cost or a risk nobody planned for. Each
names its evidence (a verification, an observation or an artifact, by its key
and file name) and how confident it is (`high`, `medium`, `low`). Leave out
restatements of what went as planned.

Create `<record>/operation/koukemo-learning-review/koukemo-learning-review-questions.md`
with one question per candidate, stating the learning and its evidence, with
the options:

- `A. Seed the next intent` — name the Goal it calls for; the next intent offers it
- `B. Revisit a decision now` — propose a decision that supersedes the one it challenges
- `C. Mark a decision or Goal for revisiting` — link it, change nothing yet
- `D. Keep it as a learning only`
- `E. Do not keep it`

and a last question asking whether a learning is missing. Follow the
stage-protocol.md question flow. For every `B`, ask the follow-up question of
which option to select now, with the options considered.

### Step 3: Write the Learning Review

Create `<record>/operation/koukemo-learning-review/koukemo-learning-review.md`
from its template, with one section per learning the person chose to keep
(keys `L1`, `L2`, ...): the insight, the evidence, the confidence, the
recommended change, and where it goes (the person's choice). For a seed, the
recommended change states the Goal it calls for as an observable state
("Seed: visitors can ..."). List the seeds for the next intent under
`## Next Intent Seeds` and the decisions to revisit
under `## Decisions to Revisit`. Cite the upstream artifact each learning
comes from by its file name, such as `koukemo-observation-record.md` or
`feedback-loop.md`.

### Step 4: Propose to the Ledger

Write `koukemo/proposals/requests/koukemo-learning-review.json` under the
project root, replacing any earlier one. Per learning: one `core.learning`
(attributes `insight`, `confidence`, `recommendedChange`), with
`supported_by` to each observation or artifact it rests on and `derived_from`
to each verification. Then, by the person's choice:

- `A`: nothing more. The next intent's intent-capture offers the seed, and
  the Goal is made there, with `triggers` from this learning, only if the
  person takes it then.
- `B`: a new `core.decision` with its options, `considers` and `selects` as in
  koukemo-decision-capture, `supersedes` to the decision it replaces, and
  `triggers` from the learning to the old decision.
- `C`: `triggers` from the learning to the approved decision or Goal.

Refer to approved elements as `<stage>[:<unit>]/<key>`, such as
`koukemo-decision-capture/D1`, `feedback-optimization/O1` or
`intent-capture/G1`. `adoptedWith` makes the next intent's ideation proposal
take this one in (see below):

```json
{
  "format": "koukemo.ledger-proposal-request/0.1",
  "aidlc": { "intent": "<intent name>", "stage": "koukemo-learning-review", "workUnit": "K4.2" },
  "adoptedWith": "approval-handoff",
  "elements": [
    { "key": "L1", "type": "core.learning", "attributes": { "insight": "...", "confidence": "medium", "recommendedChange": "Seed: ..." } },
    { "relation": "supported_by", "source": "L1", "target": "code-generation:u1/A0" },
    { "key": "L2", "type": "core.learning", "attributes": { "insight": "...", "confidence": "high", "recommendedChange": "..." } },
    { "relation": "triggers", "source": "L2", "target": "koukemo-decision-capture/D1" }
  ]
}
```

Run `{{INVOKE}} koukemo-ledger propose koukemo/proposals/requests/koukemo-learning-review.json`.
It does not change the ledger. No gate follows this stage in this intent, and
the next intent cannot read this intent's audit trail, so the proposal waits:
the next intent's intent-capture takes this request in with `extends`
(`{{INVOKE}} koukemo-ledger seeds` shows it), and it is adopted with that
intent's ideation proposal once its approval handoff is approved. On
`REQUEST_INVALID` or `PROPOSAL_INVALID`, fix the request and run it again. If
the ledger is missing, say so in one line and continue: the review is still
this stage's output. When the person chose to keep nothing, write the review
with `None.` and skip the proposal.

When this stage is redone after Request Changes, run this proposal again on
the revised work before presenting the gate. The proposal made before the
change request is rejected with it, and one made after the approval is not
adopted until a later approval.

### Step 5: Write a Morivyx Evidence Map

Run `{{INVOKE}} koukemo-ledger audit-index` and use its `rootDigest`, node IDs
and relation IDs. Read `koukemo-audit-guide.md` beside the installed
`koukemo-ledger.ts` in the harness tools directory. Follow it to write
`koukemo-audit-guide.json` in this stage's record directory.
Choose the approved decisions or Goals relevant to the review. For each, state
the recorded conclusion, what a person should check, and which Morivyx link
or recorded comparison makes that check possible. Choose actual paths to
evidence, challenges or alternatives. State missing evidence where the record
ends. Describe proposals awaiting adoption in the learning review.

Run `{{INVOKE}} koukemo-ledger audit-report --guide <guide.json> --output <report.html>`
with both paths in this stage's record directory. Use `koukemo-audit-map.html`
for the first report and use a new file name for a revised report. Share the
HTML path and one thing the person can verify by opening a branch. The report
uses the current ledger; the newly proposed learnings keep the adoption
schedule described above. If there is no readable ledger or no relevant
approved record, record that in the learning review and continue.

### Step 6: Completion Handoff

Hand completion to `stage-protocol.md` via
`{{INVOKE}} engine orchestrate report --stage koukemo-learning-review --result <outcome>`.
That `report` call owns every lifecycle transition and advancement; never
perform one in prose, and never narrate this bookkeeping to the user.

### Step 7: Present Completion & Request Approval

Completion emoji: :seedling:
- The learnings kept, each with where it goes, and the candidates the person
  chose not to keep
- The seeds for the next intent and the decisions to revisit
- The evidence map path and a check the person can make there, when produced
- The path of the proposal file `koukemo-ledger propose` printed; it enters the
  ledger with the next intent's ideation proposal, after that intent's
  approval handoff
- Review path: `<record>/operation/koukemo-learning-review/`
- Standard approval gate (Approve / Request Changes)

## Sensors

This stage's outputs are markdown artefacts under
`<record>/operation/koukemo-learning-review/`.

Imports: `required-sections`, `upstream-coverage`.

Upstream targets: `koukemo-verification-record`, `koukemo-observation-record`, `feedback-loop`.

## Learn

When `directive.protocol_modules` lists `learnings`, follow
`stage-protocol-learnings.md`: keep the diary at `directive.memory_path` while
working, and take the learnings step before the approval gate; that module says
when it asks the person anything. When the module is absent, skip both the diary
and the step.
