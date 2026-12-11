# Koukemo Audit Guide

Use this template to write `koukemo-audit-guide.json` when reviewing a project's Morivyx ledger. Read the current snapshot with `aidlc koukemo-ledger audit-index`. Use the `rootDigest`, node IDs and relation IDs returned by that command.

## JSON fields

```json
{
  "format": "koukemo.audit-guide/0.1",
  "graphRoot": "<rootDigest from audit-index>",
  "cases": [
    {
      "record": "<node ID from audit-index>",
      "question": "What evidence supports the current decision?",
      "conclusion": "Describe what the saved record establishes.",
      "check": "Name the specific evidence or uncertainty for the reviewer to check.",
      "value": "Explain what the links in the ledger let a reviewer verify.",
      "routes": [
        {
          "label": "Verification evidence",
          "edges": ["<relation ID>", "<next relation ID>"]
        }
      ]
    }
  ]
}
```

- Use one case for each decision or Goal the reviewer should inspect. Start with the question they need to answer.
- Ground the conclusion in the saved ledger. Keep pending proposals in the surrounding learning review and state any unresolved point in `check`.
- Describe a concrete benefit in `value`, such as following a criterion to the verification that checked it or locating an alternative for reconsideration.
- Put a route's relation IDs in reading order from `record`. A relation can be followed in either direction. The map preserves the direction stored in the ledger.
- Give the first routes short labels such as evidence, open question or alternative. Use an empty `routes` array when the record itself is the useful starting point. The report also lists direct relationships.

## Generate the report

- Run `aidlc koukemo-ledger audit-report --guide <guide.json> --output <root-map.html>`. Use a new output file for a revision. If the ledger has advanced, run `audit-index` again and review the guide against that snapshot.
- The report opens as a single HTML file. Its optional links to source records work alongside the project. Check the report's contents and the project's disclosure scope before sharing it.
