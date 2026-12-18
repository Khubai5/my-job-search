import { UA, buildSearchUrl, parseSearch } from "../helpers.js"

import {
  boolFlag, checkPositionals, CliError, fetchJson, formatFlag, intFlag, requireEnv, stringFlag, withinDays, writeResults,
} from "../common.js"

import type { AdzunaResponse } from "../helpers.js"

import type { Flags } from "../common.js"

export const FRESHER_EXCLUDE = "senior sr lead manager principal staff architect head director vp"

export async function runSearch(flags: Flags): Promise<number> {
  checkPositionals(flags, 1)
  const format = formatFlag(flags, ["json", "table", "plain"])
  const sort = stringFlag(flags, "sort")
  if (sort && !["date", "relevance", "salary"].includes(sort)) {
    throw new CliError(`--sort must be one of date|relevance|salary, got "${sort}"`, "BAD_ARG")
  }
  const jobage = intFlag(flags, "jobage", 1, 365)
  const page = intFlag(flags, "page", 1, 1000) ?? 1
  const exclude = [boolFlag(flags, "fresher") ? FRESHER_EXCLUDE : "", stringFlag(flags, "exclude") ?? ""]
    .join(" ").trim() || undefined
  const params = {
    appId: requireEnv("ADZUNA_APP_ID"),
    appKey: requireEnv("ADZUNA_API_TOKEN"),
    query: stringFlag(flags, "query"),
    exclude,
    location: stringFlag(flags, "location"),
    jobage,
    page,
    perPage: intFlag(flags, "limit", 1, 50) ?? 20,
    fullTime: boolFlag(flags, "full-time"),
    partTime: boolFlag(flags, "part-time"),
    contract: boolFlag(flags, "contract"),
    permanent: boolFlag(flags, "permanent"),
    salaryMin: intFlag(flags, "salary-min", 1, 100_000_000),
    sort,
  }
  const json = await fetchJson<AdzunaResponse>(buildSearchUrl(params), UA)
  const { total, results } = parseSearch(json)
  // Adzuna already filters on max_days_old; re-check so a stale card never slips through.
  const kept = results.filter((r) => withinDays(r.date, jobage))
  writeResults(kept, { count: kept.length, page, total, source: "adzuna.in API" }, format)
  return 0

}
