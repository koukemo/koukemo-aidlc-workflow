---
id: koukemo-trace
kind: deterministic
command: bun {{HARNESS_DIR}}/tools/aidlc-sensor-koukemo-trace.ts
default_severity: advisory
fire_on: gate
description: Reports success criteria without a verification, unit changes no verification checked, and Goals without criteria in the koukemo Morivyx ledger (koukemo plugin, advisory)
category: document-traceability
matches: "**/{aidlc-docs,intents}/**"
input_schema:
  output_path: string
  stage_slug: string
output_schema:
  pass: boolean
  findings: string[]
  findings_count: integer
  criteria_without_verification: object
  artifacts_without_verification: object
  goals_without_criteria: object
  satisfied_only_by_proposals: object
timeout_seconds: 60
---

# koukemo-trace sensor

ADVISORY. Reads the project's Morivyx ledger (`koukemo/ledger`) and the latest
pending proposal for each stage and unit (`koukemo/proposals`), and reports
what cannot be traced:

- a success criterion that no verification is `against`
- a unit change (an Artifact with `artifactKind: source-change`) that no
  verification `evaluates`
- a Goal with no `has_criterion`

Elements still in a pending proposal count, so the gate that is about to
approve a proposal sees it; `satisfied_only_by_proposals` names what would
still be missing if that proposal were not approved. Proposals marked
`adoptedWith` are previews and do not count.

When the project has no ledger the script exits 127, which the framework treats
as tool-unavailable and passes.

## Advisory note

The framework has no blocking sensor severity yet, so a `SENSOR_FAILED` here is
reported, not enforced. Whether to block on it is decided later, once real
trials show how often it fires for good reasons.
