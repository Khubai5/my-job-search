#!/usr/bin/env bun
// careers-in-cli - search the India openings on company career boards (Greenhouse,
// Lever, Ashby) for the companies listed in ../companies.json. Official public JSON
// APIs, no key needed.
import { runSearch } from "./commands/search.js"
import { runDetail } from "./commands/detail.js"
import { runCheck } from "./commands/check.js"
import { checkKnownFlags, CliError, parseFlags, run } from "./common.js"

const HELP = `careers-in-cli - India openings on company career boards (Greenhouse, Lever, Ashby)

USAGE
  bun run src/cli.ts search [-q "<keywords>"] [flags]
  bun run src/cli.ts detail <id> [--format json|plain]
  bun run src/cli.ts check                 # which boards in companies.json respond

SEARCH FLAGS
  --query, -q <text>      Every word must appear in the title. "quoted" = exact phrase.
  --in-description        Also match the query against the description and team.
  --location, -l <city>   Narrow to one Indian city (Bengaluru/Bangalore, Gurugram/Gurgaon,
                          Delhi = all NCR) or "remote". All of India by default.
  --level <lvl>           intern | entry | any. entry drops senior/lead/manager titles.
                          Default: any.
  --company <slug>        Only this company (its slug in companies.json).
  --tag <tag>             Only companies carrying this tag in companies.json.
  --jobage <days>         Published within N days, 1-365.
  --page <n>              1-indexed page of the merged, newest-first list. Default 1.
  --limit, -n <n>         Results per page, 1-200. Default 20.
  --format <fmt>          json (default) | table | plain.
  --companies <path>      Use another companies.json.

EXAMPLES
  bun run src/cli.ts search -q engineer --level entry --jobage 30 --format table
  bun run src/cli.ts search -q intern --level intern -l Bengaluru --format table
  bun run src/cli.ts search -q "data analyst" --tag fintech --format table
  bun run src/cli.ts detail greenhouse:postman:1234567 --format plain
`

const KNOWN: Record<string, Set<string>> = {
  search: new Set([
    "query", "in-description", "location", "level", "company", "tag", "jobage", "page", "limit", "format",
    "companies", "help", "h",
  ]),
  detail: new Set(["format", "companies", "help", "h"]),
  check: new Set(["format", "companies", "help", "h"]),
}

async function main(): Promise<number> {
  const flags = parseFlags(process.argv.slice(2), { q: "query", l: "location", n: "limit" })
  const cmd = flags._[0]
  if (!cmd || flags.help || flags.h) {
    process.stdout.write(HELP)
    return cmd ? 0 : 1
  }
  const known = KNOWN[cmd]
  if (!known) throw new CliError(`Unknown command "${cmd}"`, "BAD_CMD")
  checkKnownFlags(flags, known, cmd)

  if (cmd === "check") return runCheck(flags)
  if (cmd === "detail") return runDetail(flags)
  return runSearch(flags)
}

run(main)
