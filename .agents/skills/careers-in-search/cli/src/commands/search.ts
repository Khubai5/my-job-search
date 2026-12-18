import { matchesCity, matchesLevel, matchesQuery, type Level } from "../helpers.js"

import {
  boolFlag, checkPositionals, CliError, formatFlag, intFlag, stringFlag, withinDays, writeResults,
} from "../common.js"

import { fetchBoards, loadCompanies } from "../io.js"
import type { Flags } from "../common.js"

export async function runSearch(flags: Flags): Promise<number> {
const companies = loadCompanies(stringFlag(flags, "companies"))
// search
checkPositionals(flags, 1)
const format = formatFlag(flags, ["json", "table", "plain"])
const query = stringFlag(flags, "query")
const inDescription = boolFlag(flags, "in-description")
const city = stringFlag(flags, "location")
const level = (stringFlag(flags, "level") ?? "any") as Level
if (!["intern", "entry", "any"].includes(level)) throw new CliError(`--level must be intern|entry|any, got "${level}"`, "BAD_ARG")
const only = stringFlag(flags, "company")
const tag = stringFlag(flags, "tag")
const jobage = intFlag(flags, "jobage", 1, 365)
const page = intFlag(flags, "page", 1, 1000) ?? 1
const limit = intFlag(flags, "limit", 1, 200) ?? 20

let selected = companies
if (only) selected = selected.filter((c) => c.slug.toLowerCase() === only.toLowerCase())
if (tag) selected = selected.filter((c) => (c.tags ?? []).some((t) => t.toLowerCase() === tag.toLowerCase()))
if (!selected.length) throw new CliError("no company in companies.json matches --company/--tag", "NO_COMPANIES")

const boards = await fetchBoards(selected)
const all = boards
  .flatMap((b) => b.postings)
  .filter((p) => matchesQuery(p, query, inDescription))
  .filter((p) => matchesCity(p.location, city) || (city?.toLowerCase() === "remote" && p.remote))
  .filter((p) => matchesLevel(p.title, level))
  .filter((p) => withinDays(p.date, jobage))
  .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))

const pageItems = all.slice((page - 1) * limit, page * limit)
// Search output stays light: the full description is one `detail` call away.
const results = pageItems.map(({ description, ...rest }) => ({
  ...rest,
  snippet: description ? description.slice(0, 300) + (description.length > 300 ? "…" : "") : null,
}))
const failed = boards.filter((b) => b.error).map((b) => ({ company: b.company.name, slug: b.company.slug, error: b.error }))
writeResults(results, {
  count: results.length, page, total: all.length, boardsSearched: boards.length, boardsFailed: failed,
}, format)
if (failed.length && format !== "json") {
  process.stderr.write(`note: ${failed.length} board(s) failed - run \`check\` to see which\n`)
}
return 0
}
