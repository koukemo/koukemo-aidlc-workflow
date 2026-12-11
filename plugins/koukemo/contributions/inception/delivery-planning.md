---
target: delivery-planning
plugin: koukemo
adds:
  scopes:
    - koukemo-personal
fragments:
  - anchor: before-step:6
    order: 100
  - anchor: before-step:7
    order: 100
---

## fragment: before-step:6

### Step (koukemo): Propose the plans (K2.3)

Write `koukemo/proposals/requests/<intent>/delivery-planning.json` (`<intent>` is this intent's name, the `intents/<intent>/` segment of its
record path, and the request's `aidlc.intent`; each intent keeps its own
requests) under the project
root, replacing any earlier one. One `core.plan` per Bolt in `bolt-plan.md`,
keyed `P1`, `P2`, ... in Bolt order (attribute `actions`: the Bolt's name, its
Units of Work and its Definition of Done in one or two sentences; add
`stopConditions` as a list when the plan names conditions that stop or
re-plan the Bolt). Add `pursues` from each plan to every Goal its Bolt moves
forward, referring to an approved Goal as `intent-capture/G1` (or by its
stable ID from `{{INVOKE}} koukemo-ledger list --type core.goal`). The design
decisions behind each plan are linked later, in `koukemo-decision-capture`,
because they are recorded there:

```json
{
  "format": "koukemo.ledger-proposal-request/0.1",
  "aidlc": { "intent": "<intent name>", "stage": "delivery-planning", "workUnit": "K2.3" },
  "elements": [
    { "key": "P1", "type": "core.plan", "attributes": { "actions": "Bolt 1 (walking skeleton): unit u1; done when ...", "stopConditions": ["..."] } },
    { "relation": "pursues", "source": "P1", "target": "intent-capture/G1" }
  ]
}
```

Run `{{INVOKE}} koukemo-ledger propose koukemo/proposals/requests/<intent>/delivery-planning.json`.
It does not change the ledger. On `REQUEST_INVALID` naming a Goal, the
ideation proposal is not adopted yet: leave out the `pursues` relations, say
so in one line and propose the plans alone. On `PROPOSAL_INVALID`, fix the
request and run it again. If the ledger is missing, say so in one line and
continue.

When this stage is redone after Request Changes, run this proposal again on
the revised work before presenting the gate. The proposal made before the
change request is rejected with it, and one made after the approval is not
adopted until a later approval.

## fragment: before-step:7

### Step (koukemo): Show the plans and their Goals (K2.3)

In the completion message, show each Bolt's plan key with the Goals it
pursues, name any Bolt that pursues no Goal and why, and give the path of the
proposal file `koukemo-ledger propose` printed.
