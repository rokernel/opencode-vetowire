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

Use the Linux Node.js release pinned as `NODE_VERSION` in [CI](.github/workflows/ci.yml),
including its bundled npm. Run from the repository root:

```sh
node --check vetowire.js
node --test
```

Run `gitleaks dir --no-banner --redact .` before committing. For workflow changes,
run `actionlint` from the repository root.

## Security checks

Pull requests, pushes to `main` and weekly runs use the same [workflow](.github/workflows/ci.yml):

- **Node.js security:** `node .github/scripts/check-node.mjs` checks the running
  Node.js version against the [release schedule](https://github.com/nodejs/Release/blob/main/schedule.json)
  and [core advisories](https://github.com/nodejs/security-wg/blob/main/vuln/core/index.json).
  Unlike the offline tests, this needs network access. Missing data fails the check.
  For an affected or unsupported release, update `NODE_VERSION` and rerun the tests.
- **CodeQL:** the `security-extended` queries scan JavaScript and GitHub Actions
  without running project scripts in the scanner job. Review alerts in GitHub's
  Security tab. A successful upload doesn't mean there are no findings.
- **Secrets and workflows:** [Gitleaks](https://github.com/gitleaks/gitleaks)
  scans Git history and [actionlint](https://github.com/rhysd/actionlint) checks
  workflow files. Verify each tool's release checksum when updating its version.
  Dependabot checks the full commit pins for GitHub Actions weekly.

## Invariants to review

- Each reviewer receives the same brief once, independently. The chair never votes.
- Every configured reviewer must approve the **same revision**. Missing, stale,
  malformed or uncertain votes cannot pass. Advice is never approval.
- Source attachments require explicit, single-use consent for the exact preview.
  Cancel and expiry must not dispatch anything.
- Use synthetic fixtures. `/vetowire-ask --smoke` calls real providers; it is not
  part of the offline tests or CI.
