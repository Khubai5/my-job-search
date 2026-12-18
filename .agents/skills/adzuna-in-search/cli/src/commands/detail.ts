import { AGENT_TOKEN, UA, parseDetailId, parseDetailPage, SITE_BASE } from "../helpers.js"

import {
  assertRobotsAllowed, checkPositionals, CliError, fetchWithBackoff, formatFlag, writeDetail,
} from "../common.js"

import type { Flags } from "../common.js"

export async function runDetail(flags: Flags): Promise<number> {
// detail
const raw = flags._[1]
if (!raw) throw new CliError("detail requires an <id|url>", "NO_ID")
checkPositionals(flags, 2)
const format = formatFlag(flags, ["json", "plain"])
const id = parseDetailId(raw)
const url = `${SITE_BASE}/details/${id}`
await assertRobotsAllowed(url, UA, AGENT_TOKEN)
const res = await fetchWithBackoff(url, UA, { headers: { Accept: "text/html" } })
if (!res) throw new CliError(`Adzuna posting ${id} not found (expired or removed)`, "NOT_FOUND")
writeDetail(parseDetailPage(await res.text(), id), format)
return 0
}
