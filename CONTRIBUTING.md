# Contributing to VetoWire

VetoWire is a single-file OpenCode plugin for Linux. No package install or
provider login is needed to run its tests. Keep your configured plugin outside
the checkout; the shared `vetowire.js` must retain its provider placeholder.

## Propose a change

1. For a new integration or a change to the voting rules, open an issue with a
   fictional example first. For a potential vulnerability, use [the private
   reporting process](SECURITY.md) instead.
2. Create a branch from `main`. Keep the change focused and add an offline
   regression test for behavior you change. Update the [user guide](README.md)
   or [agent guide](docs/agents.md) if needed.
3. Open a pull request explaining the change, why it's needed, and the exact
   checks you ran. Never post real briefs, receipts, audit reports or private
   provider configuration.

## Check locally

Run from the repository root with Node.js 22 on Linux:

```sh
node --check vetowire.js
node --test
```

With [Gitleaks](https://github.com/gitleaks/gitleaks) available, run
`gitleaks dir --no-banner --redact .` before committing. For workflow changes,
run `actionlint .github/workflows/ci.yml`. CI also checks the commit history for
secrets. Dependabot checks the GitHub Action pins weekly. When changing the
standalone Gitleaks version, verify and update its release checksum too.

## Invariants to review

- Each reviewer receives the same brief once, independently. The chair never votes.
- Every configured reviewer must approve the **same revision**. Missing, stale,
  malformed or uncertain votes cannot pass. Advice is never approval.
- Source attachments require explicit, single-use consent for the exact preview.
  Cancel and expiry must not dispatch anything.
- Use synthetic fixtures. `/vetowire-ask --smoke` calls real providers; it is not
  part of the offline tests or CI.
