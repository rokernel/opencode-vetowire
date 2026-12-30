// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict"
import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"

// Exercise the single-file plugin without installing OpenCode or using a real profile.
const source = await readFile(new URL("../vetowire.js", import.meta.url), "utf8")
async function load(extra = []) {
  const code = source
    .replace('import { Plugin } from "@opencode/plugin"', "const Plugin = { define: p => p }; const process = { env: {} }")
    .replace("const panel = makePanel(REVIEWERS)", `const panel = makePanel(REVIEWERS.concat(${JSON.stringify(extra)}))`)
    .replace("your-provider/Qwen4-35B-A3B", "mock/qwen")
  const exports = `export { panel, makePanel, validateConfig, nativeSystem, prepare, approvalField, previewText,
    parseVote, one, reviewStatus, guardContext, claudeStream, codexStream, geminiStream }`
  return import("data:text/javascript;base64," + Buffer.from(code + "\n" + exports).toString("base64"))
}
const app = await load()
const safety = { label: "Safety", via: "opencode", model: "mock/safety", focus: "Look for regressions." }
const claude = { label: "Claude", via: "claude", model: "claude-sonnet-4-6" }
const ballot = (id, vote = "APPROVE") => JSON.stringify({
  id, vote, reason: "Bounded retries", objection: vote === "APPROVE" ? "" : "Missing deadline", test: "Expect two attempts",
})

test("the default panel has no Claude dependency; custom agents have separate identities", async () => {
  app.validateConfig()
  assert.deepEqual(app.panel.map((r) => r.label), ["Codex", "Qwen", "Gemini"])
  const expanded = await load([safety, claude])
  assert.throws(expanded.validateConfig, /ANTHROPIC_API_KEY/)
  const [qwen, other] = expanded.panel.filter((r) => r.via === "opencode")
  assert.notEqual(qwen.agent, other.agent)
  assert.ok(!app.nativeSystem(qwen).includes(safety.focus))
  assert.ok(app.nativeSystem(other).includes(safety.focus))
  assert.throws(() => app.makePanel([]))
  assert.throws(() => app.makePanel([safety, { ...claude, label: "safety" }]))
  assert.throws(() => app.makePanel([{ ...safety, label: "Chair" }]))
  assert.throws(() => app.makePanel([safety, { ...safety, label: "Other", model: safety.model + "#high" }]))
  assert.throws(() => app.makePanel([{ ...safety, via: "other", focus: "" }]))
  assert.throws(() => app.makePanel([{ ...claude, enabled: false }]))
  assert.throws(() => app.makePanel([{ ...safety, model: "invalid#provider/model" }]))
  assert.throws(() => app.makePanel([{ ...safety, focus: "Authorization: Basic example" }]))
})

test("only one valid APPROVE per configured reviewer can pass a vote", async () => {
  for (const extras of [[], [safety], [safety, claude]]) {
    const { panel, one, reviewStatus } = await load(extras)
    const p = { mode: "vote", id: "current", elapsed: {}, usage: {} }
    const signal = new AbortController().signal
    const replies = await Promise.all(panel.map(({ label, model }) =>
      one(label, model, async () => ({ raw: ballot(p.id) }), p, signal)))
    const status = (rows) => reviewStatus("vote", rows, false)
    const n = panel.length
    assert.equal(status(replies), `${n}/${n} AGREED`)
    assert.equal(reviewStatus("vote", replies, true), "NO CONSENSUS")
    assert.equal(reviewStatus("opinion", replies, false), "OPINIONS ONLY")
    assert.equal(reviewStatus("smoke", replies, false), "CHECK PASSED")
    assert.equal(status(replies.slice(1)), "NO CONSENSUS")
    assert.equal(status(replies.with(-1, replies[0])), "NO CONSENSUS")
    for (const issue of [{ vote: "OBJECT" }, { vote: "UNSURE" }, { error: "Timed out" }]) {
      const rows = replies.with(-1, { ...replies.at(-1), ...issue })
      assert.equal(status(rows), "NO CONSENSUS")
      if (issue.error) {
        assert.equal(reviewStatus("opinion", rows, false), "INCOMPLETE OPINIONS")
        assert.equal(reviewStatus("smoke", rows, false), "CHECK FAILED")
      }
    }
  }
})

test("ballots are bound to the current review and cannot hide a veto", () => {
  const raw = ballot("current")
  assert.equal(app.parseVote("```json\n" + raw + "\n```", "current").vote, "APPROVE")
  const hiddenVeto = '{"vote":"OBJECT",' + raw.slice(1)
  assert.equal(JSON.parse(hiddenVeto).vote, "APPROVE")
  assert.throws(() => app.parseVote(hiddenVeto, "current"), /duplicate ballot fields/)
  for (const bad of [ballot("old"), raw + raw,
    raw.replace('"objection":""', '"objection":"not ready"'), raw.replace("APPROVE", "UNSURE")]) {
    assert.throws(() => app.parseVote(bad, "current"))
  }
})

test("screen questions and answers, including credentials inside a decoded ballot", async () => {
  const p = await app.prepare(".", "vetowire-ask", "Explain the basic architecture")
  assert.equal(p.mode, "opinion")
  assert.match(p.instructions, /At most 400 words/)
  assert.equal((await app.prepare(".", "vetowire-ask", "--smoke")).mode, "smoke")
  await assert.rejects(app.prepare(".", "vetowire", "Authorization: Basic example"), /credentials/)
  const raw = ballot("current").replace("Bounded retries", "Authorization\\u003a Basic example")
  const result = await app.one("Fixture", "mock/test", async () => ({ raw }),
    { mode: "vote", id: "current", elapsed: {}, usage: {} }, new AbortController().signal)
  assert.equal(result.raw, null)
  assert.match(result.error, /withheld/)
})

test("file preview defaults to Cancel and keeps the original bytes and full panel", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "vetowire-test-"))
  t.after(() => rm(root, { recursive: true, force: true }))
  const expanded = await load([safety])
  const file = join(root, "notes.md")
  await writeFile(file, "before")
  await symlink(file, join(root, "link.md"))
  const prepare = (name) => expanded.prepare(root, "vetowire", `--file ${name} Adopt this plan.`)
  const p = await prepare("notes.md")
  const form = expanded.approvalField(p, "local-preview")
  assert.equal(form.default, "cancel")
  assert.deepEqual(form.options.map((x) => x.value), ["cancel", "send"])
  assert.match(form.description, /Safety/)
  await writeFile(file, "after")
  assert.notEqual((await prepare("notes.md")).revision, p.revision)
  const preview = expanded.previewText(p)
  assert.match(preview, /before/)
  assert.match(preview, /Safety: mock\/safety/)
  const [, each, total] = preview.match(/~(\d+) source tokens per reviewer \(~(\d+) across 4\)/)
  assert.equal(Number(total), Number(each) * 4)
  for (const name of ["link.md", "../notes.md", ".env", "credentials.json"]) await assert.rejects(prepare(name))
  await writeFile(file, "Authorization: Basic example")
  await assert.rejects(prepare("notes.md"), /credentials/)
})

test("the chair receives no earlier conversation or duplicate child messages", () => {
  const review = { chairPrompt: "current", children: new Set(["child"]), observed: {} }
  const current = { role: "user", content: "current" }
  const event = {
    agent: "vetowire", model: { providerID: "openai", id: "gpt-6.3-astra" }, tools: {}, system: [],
    messages: [{ role: "user", content: "old" }, current, { role: "user", content: "copy", metadata: { childID: "child" } }],
  }
  app.guardContext(event, review, 0)
  assert.deepEqual(event.messages, [current])
  event.system = [{ text: "Authorization: Basic example" }]
  assert.throws(() => app.guardContext(event, review, 0), /blocked/)
  assert.deepEqual(event.messages, [])
  assert.deepEqual(event.system, [])
})

test("Codex tool use and multi-turn Gemini results fail closed", () => {
  const codex = app.codexStream({})
  codex.accept({ type: "thread.started", thread_id: "test" })
  codex.accept({ type: "turn.started" })
  assert.throws(() => codex.accept({ type: "item.completed", item: { type: "command_execution" } }))
  let sent = 0
  const gemini = app.geminiStream({}, "/fixture", "gemini-test", () => sent++)
  gemini.accept({ event: "init", init: { model: "gemini-test", cwd: "/fixture", permission_mode: "strict" } })
  assert.equal(sent, 1)
  assert.throws(() => gemini.accept({ event: "result", result: { status: "SUCCESS", num_turns: 2 } }))
})

test("Claude must produce one matching, tool-free answer from the configured model", () => {
  const model = claude.model
  const init = { type: "system", subtype: "init", session_id: "s", cwd: "/fixture", model,
    permissionMode: "dontAsk", tools: [], mcp_servers: [], plugins: [], apiKeySource: "ANTHROPIC_API_KEY" }
  const message = { role: "assistant", id: "m", model, content: [{ type: "text", text: "answer" }] }
  const answer = { type: "assistant", session_id: "s", message }
  const result = { type: "result", session_id: "s", subtype: "success", is_error: false, result: "answer",
    num_turns: 1, permission_denials: [], stop_reason: "end_turn" }
  function run(...events) {
    const stream = app.claudeStream({}, "/fixture", model)
    for (const row of events) stream.accept(row)
    return stream.finish()
  }
  assert.equal(run(init, answer, result).raw, "answer")
  assert.throws(() => run({ ...init, tools: ["Bash"] }, answer, result))
  assert.throws(() => run(init, { ...answer, message: { ...message, model: "different" } }, result))
  assert.throws(() => run(init, { ...answer, message: { ...message, content: [{ type: "tool_use" }] } }, answer, result))
  assert.throws(() => run(init, answer, answer, result))
  assert.throws(() => run(init, answer))
  for (const invalid of [{ result: "other" }, { num_turns: 2 }, { session_id: "other" }, { permission_denials: [{}] }])
    assert.throws(() => run(init, answer, { ...result, ...invalid }))
})
