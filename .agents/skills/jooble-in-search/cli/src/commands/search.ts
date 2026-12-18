import { API_BASE, UA, buildBody, parseSearch, type JoobleResponse } from "../helpers.js"

import {
  checkPositionals, CliError, fetchJson, formatFlag, intFlag, requireEnv, stringFlag, withinDays, writeResults,
} from "../common.js"

import type { Flags } from "../common.js"

export async function runSearch(flags: Flags): Promise<number> {
checkPositionals(flags, 1)
const format = formatFlag(flags, ["json", "table", "plain"])
const jobage = intFlag(flags, "jobage", 1, 365)
const page = intFlag(flags, "page", 1, 1000) ?? 1
const body = buildBody({
  query: stringFlag(flags, "query"),
  location: stringFlag(flags, "location"),
  page,
  perPage: intFlag(flags, "limit", 1, 100) ?? 20,
  jobage,
  salaryMin: intFlag(flags, "salary-min", 1, 100_000_000),
})
// The key goes in the URL path (Jooble's design); it comes only from the environment.
const key = requireEnv("JOOBLE_API_TOKEN")
let json: JoobleResponse | null
try {
  json = await fetchJson<JoobleResponse>(API_BASE + encodeURIComponent(key), UA, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
} catch (e) {
  // Never echo the key: some network errors quote the request URL.
  const msg = (e instanceof Error ? e.message : String(e)).split(key).join("<JOOBLE_API_TOKEN>")
  throw new CliError(msg, e instanceof CliError ? e.code : "SEARCH_FAILED")
}
const { total, results } = parseSearch(json)
const kept = results.filter((r) => withinDays(r.date, jobage))
writeResults(kept, { count: kept.length, page, total, source: "jooble.org API" }, format)
return 0
}
