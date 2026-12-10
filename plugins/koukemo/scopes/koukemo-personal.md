---
name: koukemo-personal
plugin: koukemo
depth: Standard
keywords:
  - koukemo
  - morivyx ledger
description: Personal development with a Morivyx ledger of goals, decisions and evidence
skeleton: on
runner: true
---

# koukemo-personal scope

A light, Standard-depth scope for personal development. It keeps only the core
stages that the koukemo work units (K0-K4) attach to, so that goals, decisions,
verifications, observations and learnings reach the Morivyx ledger without the
ceremony of a full team lifecycle.

## Membership

Core stages join this scope through this plugin's contributions
(`adds.scopes`). Plugin-owned stages list this scope in their own `scopes:`.

- Initialization: workspace-scaffold, workspace-detection, state-init
- Ideation: intent-capture, scope-definition, approval-handoff
- Inception: reverse-engineering (brownfield only), requirements-analysis, units-generation, delivery-planning, koukemo-decision-capture (plugin)
- Construction: functional-design, code-generation, build-and-test
- Operation: observability-setup, feedback-optimization, koukemo-learning-review (plugin)

## Why these stages

Market research, team formation, mockups, NFR and infrastructure design, and
deployment stages are left out: a personal project rarely needs them, and the
work units do not depend on them. Use a core scope such as `feature` when a
project needs the full lifecycle; the koukemo contributions still apply to the
stages that run there.
