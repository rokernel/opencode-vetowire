// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict"
import test from "node:test"
import { checkNode } from "../.github/scripts/check-node.mjs"

// Synthetic advisory and fixed clock: no network or dependency on today's feed.
const now = Date.parse("2026-12-30")
const schedule = { v22: { end: "2027-04-30" } }
const advisory = { vulnerable: "22.x || 24.x", patched: "^22.24.0 || ^24.24.0", affectedEnvironments: ["all"] }

test("Node.js security rejects affected Linux releases but accepts the patch", () => {
  const check = (version, fields) => checkNode(version, schedule, { 1: { ...advisory, ...fields } }, now)
  assert.throws(() => check("22.22.3"), /affected by/)
  assert.throws(() => check("22.22.3", { affectedEnvironments: ["linux", "darwin"] }), /affected by/)
  assert.equal(check("22.22.3", { affectedEnvironments: ["win32"] }), 1)
  assert.equal(check("22.24.0"), 1)
})

test("Node.js security fails closed on end of support and unusable data", () => {
  const index = { 1: advisory }
  assert.throws(() => checkNode("22.24.0", schedule, index, Date.parse(schedule.v22.end)), /end-of-life/)
  assert.throws(() => checkNode("22.24.0", {}, index, now), /support deadline/)
  for (const invalid of [null, {}, [], { 1: { ...advisory, patched: "bad" } },
    { 1: { ...advisory, affectedEnvironments: [null] } }]) {
    assert.throws(() => checkNode("22.24.0", schedule, invalid, now), /advisory/)
  }
})
