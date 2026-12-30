// SPDX-License-Identifier: Apache-2.0
import { realpathSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

// Use the semver implementation shipped with npm in the pinned Linux Node
// distribution. No package installation or resolution from the checkout.
const npm = realpathSync(join(dirname(process.execPath), "npm"))
const semver = createRequire(npm)("semver")

export function checkNode(version, schedule, index, now = Date.now()) {
  const end = schedule?.[`v${semver.major(version)}`]?.end
  const deadline = typeof end === "string" && Date.parse(end)
  if (!Number.isFinite(deadline)) throw Error("Missing or invalid Node.js support deadline")
  if (now >= deadline) throw Error(`Node.js ${version} is end-of-life. Update NODE_VERSION.`)

  if (!index || typeof index !== "object" || Array.isArray(index)) throw Error("Invalid Node.js advisory index")
  const records = Object.values(index)
  if (!records.length) throw Error("Empty Node.js advisory index")
  const matches = []
  for (const { vulnerable, patched, affectedEnvironments, cve } of records) {
    for (const range of [vulnerable, patched]) {
      if (typeof range !== "string" || !range.trim() || !semver.validRange(range))
        throw Error("Invalid Node.js advisory range")
    }
    if (affectedEnvironments != null) {
      if (!Array.isArray(affectedEnvironments) || affectedEnvironments.some((os) => typeof os !== "string" || !os.trim()))
        throw Error("Invalid Node.js advisory platforms")
      if (affectedEnvironments.length && !affectedEnvironments.some((os) => os === "linux" || os === "all")) continue
    }
    // A major line can be listed as vulnerable even after a patch ships.
    if (semver.satisfies(version, vulnerable) && !semver.satisfies(version, patched)) {
      const id = Array.isArray(cve) && cve.find((x) => typeof x === "string" && /^CVE-\d{4}-\d+$/.test(x))
      matches.push(id || "unidentified advisory")
    }
  }
  if (matches.length) throw Error(`Update NODE_VERSION: Node.js ${version} is affected by ${matches.join(", ")}`)
  return records.length
}

async function load(url) {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw Error(`Node.js security data unavailable: HTTP ${response.status}`)
  return response.json()
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const version = process.versions.node
  if (process.env.NODE_VERSION && process.env.NODE_VERSION !== version)
    throw Error(`Expected Node.js ${process.env.NODE_VERSION}, got ${version}`)
  const [schedule, index] = await Promise.all([
    load("https://raw.githubusercontent.com/nodejs/Release/main/schedule.json"),
    load("https://raw.githubusercontent.com/nodejs/security-wg/main/vuln/core/index.json"),
  ])
  const count = checkNode(version, schedule, index)
  console.log(`Node.js ${version}: supported; no unpatched Linux matches in ${count} core advisories.`)
}
