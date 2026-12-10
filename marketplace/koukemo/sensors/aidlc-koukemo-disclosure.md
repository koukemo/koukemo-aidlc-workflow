---
id: koukemo-disclosure
kind: deterministic
command: bun {{HARNESS_DIR}}/tools/aidlc-sensor-koukemo-disclosure.ts
default_severity: advisory
fire_on: gate
description: Before publication, finds e-mail addresses, internal host names, private IP addresses, secret-looking strings and the project's own forbidden terms in the files Git would publish, when the project is marked public (koukemo plugin, advisory)
category: document-disclosure
matches: "**/{aidlc-docs,intents}/**"
input_schema:
  output_path: string
  stage_slug: string
output_schema:
  pass: boolean
  skipped: boolean
  findings: string[]
  findings_count: integer
  scanned_files: integer
timeout_seconds: 120
---

# koukemo-disclosure sensor

ADVISORY. Runs only when `koukemo/disclosure.json` marks the project `public`
(K0.2); for a `private` project it passes with `skipped: true`, and with no
such file the script exits 127, which the framework treats as
tool-unavailable and passes.

It reads the files Git would publish (tracked files and untracked files Git
does not ignore; text files up to 1 MiB) and reports, per line:

- an e-mail address, except example domains and no-reply addresses
- an internal host name (`.internal`, `.corp`, `.lan`, `.intranet`,
  `.home.arpa`) or a private IPv4 address
- a secret-looking string: cloud access keys, GitHub tokens, API keys, private
  key blocks
- a term listed in `koukemo/local/disclosure-terms.txt`, which Git ignores so
  the terms themselves are never published

Every match is masked in the output, and a forbidden term is named only by
its line number in the terms file, because sensor output is kept in the
record. A false positive is excluded by adding it to `allow` in
`koukemo/disclosure.json` with a reason (optionally limited to a `path`).

## Advisory note

The framework has no blocking sensor severity yet, so a `SENSOR_FAILED` here is
reported, not enforced. Read every finding before publishing.
