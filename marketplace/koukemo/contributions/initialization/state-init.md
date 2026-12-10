---
target: state-init
plugin: koukemo
adds:
  scopes:
    - koukemo-personal
  produces:
    - koukemo-ledger-manifest
fragments:
  - anchor: before-step:6
    order: 100
---

## fragment: before-step:6

### Step (koukemo): Prepare the Morivyx ledger (K0.1)

This stage has no approval gate, so do not ask the person anything here. Use the
default locations; the person can move the ledger later.

1. Run `{{INVOKE}} koukemo-ledger ensure`. It creates the ledger at
   `koukemo/ledger` under the project root when none exists, reuses and
   validates it when one does, and prints JSON.
2. If the command fails, record the error code it printed in
   `koukemo-ledger-manifest` under `## Status`, tell the person in one line, and
   continue: a missing ledger must not block the workflow. Never create, edit
   or delete files inside the ledger by hand.
3. Run `{{INVOKE}} koukemo-ledger adopt-approved`. When a workflow resumes, it
   adopts the proposals whose stage was approved at its gate since the last
   run; it never adopts a proposal the person did not approve. Its result
   goes under `## Status`, including any stage under `needs_reapproval`
   (approved without a proposal made after its change request). On a new workflow it finds nothing to do.
4. Write `koukemo-ledger-manifest` to this stage's engine-resolved record dir,
   filling every section of its template from the JSON: `## Ledger` (`ledger`,
   `proposals` as project-relative paths, and `created`), `## Morivyx`
   (`morivyx.commit`, `morivyx.schema`, `morivyx.schemaDigest`), `## Actors`
   (`actors`), `## Status` (`status.valid`, `status.revision`,
   `status.elements`).
