---
slug: koukemo-example-stage
name: Koukemo Example
plugin: koukemo
phase: construction
execution: CONDITIONAL
condition: Execute when the koukemo plugin example is selected for the current workflow.
lead_agent: koukemo-example-agent
support_agents: []
mode: inline
produces:
  - koukemo-example-output
consumes: []
requires_stage: []
sensors: []
scopes:
  - koukemo-example
inputs: Existing project context relevant to this plugin
outputs: koukemo-example-output.md (under this stage's record dir, engine-resolved)
---

# Koukemo Example

<!--
`produces` declares artifact slugs this stage writes. The engine resolves each
artifact to this stage's intent record directory; do not hard-code that path.

`consumes` declares upstream artifacts this stage reads. Use entries shaped as:
  - artifact: upstream-artifact-slug
    required: true
-->

## Steps

1. Read the current project context and any declared consumed artifacts.
2. Produce `koukemo-example-output.md` in the engine-resolved record directory.
3. Report completion through the normal stage protocol.
