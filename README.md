<h1 align="center"><img src="docs/hero.svg" width="100%" alt="VetoWire"></h1>

<p align="center"><strong>Every voice heard. Every yes required.</strong></p>
<p align="center">
  <a href="#try-it">Try it</a> ·
  <a href="#install">Install</a> ·
  <a href="#share-code">Share code</a> ·
  <a href="#change-the-panel">Change the panel</a> ·
  <a href="#for-ai-agents">For AI agents</a>
</p>

**VetoWire** is a Linux plugin for OpenCode v2. Ask several models for independent advice, or put one exact proposal to a unanimous vote. Each reviewer gets the same brief, once, without seeing the others' answers. A separate ChatGPT chair summarizes the result and never votes.

## Why I built VetoWire

I wanted a small OpenCode plugin that worked with the AI tools I already had. If I've installed a CLI and signed in, I shouldn't have to set up another service just to get a second opinion. VetoWire reuses your `codex` and `agy` sign-ins, and you can bring in other models through OpenCode.

What I really want to see is where the models disagree. If two reviewers think a retry is safe and a third spots a way it could charge a customer twice, I want to hear that objection, not get a 2–1 “yes.” That's why each reviewer answers independently and a single objection blocks a formal vote.

I also wanted to be able to audit the plugin before trusting it with code. Everything lives in [one JavaScript file](vetowire.js). You can see which files it reads, what it sends and who receives it. To [install it](#install), copy that file into OpenCode's plugins folder and set your model IDs. No build step or `npm install`.

## Try it

After [installing](#install), start a fresh OpenCode session. Suppose a client occasionally times out. First, explore the trade-off:

```text
/vetowire-ask A read-only HTTP client has a 2 s deadline. Should it retry a timeout? What could go wrong?
```

Expect `OPINIONS ONLY`. Each reviewer is asked for a recommendation, its strongest objection and a practical check in at most 400 words. Now put a **specific change** to a vote:

```text
/vetowire Retry a GET once on connection reset, only if at least 500 ms remain. Keep the original 2 s deadline. Never retry a POST.
```

With the default panel, three valid approvals produce **`3/3 AGREED`**. If two approve but one objects to the retry budget, the result is **`NO CONSENSUS`**. Expand `vetowire_collect` to see who objected, why, and what test they propose. The chair's summary is not the receipt.

> **Plain text goes out immediately after screening.** Include the constraints reviewers need; don't rely on earlier chat. Only include material you can share with **every** configured account. For source, use the [attachment preview](#share-code) instead of pasting code.

![One brief goes to the configured reviewers in parallel. VetoWire validates each ballot before the non-voting chair summarizes.](docs/review.svg)

| Command | What it does | Can approve? |
| --- | --- | --- |
| `/vetowire-ask <question>` | Collects advice. `INCOMPLETE OPINIONS` means at least one reviewer failed. | No |
| `/vetowire <proposal>` | Checks one ballot per reviewer against this request. `OBJECT`, `UNSURE`, an invalid ballot, a timeout or a missing reply blocks agreement. | Only `N/N AGREED` |
| `/vetowire-ask --smoke` | Sends a synthetic challenge to the panel. Expect `CHECK PASSED` or `CHECK FAILED`. | No |
| `/vetowire-debug --context` | Opens a local audit of the latest review in this session. | No |

VetoWire doesn't edit files, merge changes or grant permission to act. Switch back to your working agent yourself when you're done.

## Install

**Linux · OpenCode v2 · one JavaScript file.** No npm install or build step. The file reader uses Linux `/proc/self/fd`. Git is required for directory and staged-diff reviews.

1. Check the models and accounts available to the **OpenCode server**. For the default panel, you need OpenCode access to the chair and Qwen, plus signed-in `codex` and `agy` CLIs on its `PATH`. Claude is **off by default**.

   ```sh
   opencode models
   codex login status
   agy login --status
   agy models
   ```

2. Review [vetowire.js](vetowire.js), then run this from the repository root for a first-time [global install](https://opencode.ai/docs/plugins#discover):

   ```sh
   plugins="${XDG_CONFIG_HOME:-$HOME/.config}/opencode/plugins"
   mkdir -p "$plugins"
   cp -i vetowire.js "$plugins/vetowire.js"
   ```

   Install **once**. Don't also put a copy in `.opencode/plugins/`. When updating, keep a backup outside the plugins directory and carry your local model settings forward.

3. Edit the **installed** `vetowire.js`, not the shared source. Replace `your-provider` in `QWEN` with your OpenCode provider ID. Check the whole model ID and `#high` variant against your account. Confirm `CHATGPT`, `CODEX`, `CODEX_EFFORT` and `GEMINI` are available, or [adjust the panel](#change-the-panel). Never put credentials in this file.

4. In OpenCode, run these commands one at a time:

   ```text
   /reload
   /new
   /vetowire-ask --smoke
   ```

   If OpenCode asks for `vetowire_collect` permission, check the request before allowing it. A smoke check uses real providers and can incur charges. For a **local-only** check, use the [offline tests](#offline-tests).

## Share code

Put the source option **before** your question or proposal. These examples use fictional project paths:

```text
/vetowire-ask --file src/client.js --file "docs/retry policy.md" Where do code and policy disagree?
/vetowire-ask --dir src/http Which retry paths can exceed the deadline? Cite files and lines.
/vetowire --diff Accept the staged retry change only if POST requests still run exactly once.
```

![Attachment path: local screening, private preview, then explicit Send. Cancel is the default and the preview expires after ten minutes.](docs/approval.svg)

1. Open the private `review.txt` path shown in OpenCode **in a local editor**. Check the recipients, exact message, files, exclusions and estimated source tokens.
2. **Cancel** is the default. Choose **Send** only if the entire snapshot may be shared. Approval is single-use, tied to this session and expires in ten minutes.
3. Changed a file? Cancel and run the command again. Editing the preview or the working tree does **not** change what Send transmits.

| Source | Scope |
| --- | --- |
| `--file PATH` | Up to 8 distinct project-relative files, 64 KiB combined. Explicit files aren't filtered by `.gitignore`. |
| `--diff` | Staged Git changes under the project only, up to 64 KiB. Unstaged changes aren't included. |
| `--dir PATH` | Recursively scans up to 5 levels and 4,096 entries. Up to 20 files, 64 KiB and about 12,000 source tokens **per reviewer**. |

Directory scans filter `.gitignore` matches, hidden paths, links, likely secrets, binaries and common generated or dependency files. If the selection is too large, choose specific files or **structure only** (paths, no contents) when offered. Both choices lead to a new preview. VetoWire never silently picks the first files that fit.

## Change the panel

Edit `REVIEWERS` near the top of your installed file. Each active row gets **one independent review and one vote**. The chair is configured separately. The defaults are Codex CLI (`xhigh`), Qwen via OpenCode (`#high`) and Gemini via `agy`.

**Add an OpenCode model.** Insert a row like this inside the list, replacing the model with an ID from `opencode models`:

```js
{ label: "Safety", via: "opencode", model: "your-provider/model-id", focus: "Look for regressions." },
```

This creates a fresh, tool-restricted reviewer agent. The optional `focus` goes in that agent's system prompt only. The submitted question and snapshot stay the same. Use unique labels and distinct model IDs; changing only `#variant` doesn't make a second model. Remove a row to stop using that reviewer.

**Add Claude Code (optional).** Leave this row commented out unless you have an authorized Claude Code CLI and direct Anthropic API access:

```js
{ label: "Claude", via: "claude", model: "claude-sonnet-4-6" },
```

Use an exact model ID available to your account. This adapter uses [bare print mode](https://code.claude.com/docs/en/headless#start-faster-with-bare-mode) and [restricted mode](https://code.claude.com/docs/en/cli-reference), with tools disabled and a one-turn limit. It needs `ANTHROPIC_API_KEY` in the server environment; a subscription login alone won't work. The plugin passes that variable only to the Claude subprocess. Don't enable it if your policy requires hooks that bare mode skips. Claude's stream is checked **after** submitting the brief. This adapter has been tested with a simulated CLI, not a live Claude account.

After any change, reload and run a fresh smoke check. Adding either row to the defaults makes approval **`4/4 AGREED`**; adding both makes it **`5/5 AGREED`**. A failed reviewer is never dropped from the denominator. Each additional reviewer receives the submitted material and can add cost. The timeout is 300 seconds per reviewer, in parallel.

## For AI agents

Use this handoff when asking an assistant to prepare a review:

```text
Draft a self-contained VetoWire question about our retry policy.
Include the 2 s deadline and the no-POST-retries rule. Use --file src/client.js.
Show me the exact command and wait. Do not submit it or approve any form.
```

An agent should return the proposed command, not a simulated vote. Only the user decides whether to share an attachment. If you're integrating an agent or OpenCode client, see the **[agent guide](docs/agents.md)** for the command payload, receipt fields and handling of vetoes.

## Privacy and troubleshooting

- **Different context:** reviewers don't see each other's answers. OpenCode can add global and project instructions. Codex and `agy` use fresh working directories but their signed-in profiles can contribute additional context. The plugins and providers you use must be trusted.
- **What persists:** the chair receives the question, attachment manifest and reviewer replies, which can quote source. OpenCode can store transcripts, including native reviewer prompts. Providers can retain requests. Pattern-based credential checks can't guarantee that a source is safe.
- **Local audit:** run `/vetowire-debug --context` in the same session within ten minutes. Inspect the prepared message, observed instruction sources, response times and available usage counts. The audit can't see all provider-side context. Private reports under `/tmp/opencode` can survive an unclean exit. Don't post them publicly.
- **No receipt or wrong model:** don't infer approval. Check the installed model IDs, CLI access and permissions. Start with `/new` if the session already contains messages for a different model. Review objections before submitting a revised plan.

## Offline tests

Use a supported, patched Linux release of Node.js with its bundled npm. To match CI, use `NODE_VERSION` from the [workflow](.github/workflows/ci.yml). From the repository root:

```sh
node --check vetowire.js
node --test
```

The tests use synthetic replies and temporary files, with no network, credentials or model calls. The local OpenCode integration was also checked with a loopback provider and stub CLIs on OpenCode 2.7.0. The default CLI adapters target Codex CLI 0.180.0 and `agy` 1.6.5.

Separately, [CI](CONTRIBUTING.md#security-checks) checks the Node.js version used for tests, scans JavaScript and GitHub Actions with CodeQL, lints workflows and looks for committed secrets. It doesn't scan your installed OpenCode or reviewer CLIs.

## Contributing

See the [contribution guide](CONTRIBUTING.md) for the review rules and local checks.
Use [the security reporting process](SECURITY.md) for vulnerabilities, not a public bug report.

Licensed under [Apache-2.0](LICENSE).
