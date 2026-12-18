#!/usr/bin/env bun
// jooble-in-cli - search Indian job listings through Jooble's official API.
// Jooble aggregates many Indian boards (Naukri, Indeed, company sites...).
// Needs JOOBLE_API_TOKEN in the environment.
import { runSearch } from "./commands/search.js"
import { runDetail } from "./commands/detail.js"
import { checkKnownFlags, CliError, parseFlags, run } from "./common.js"

const HELP = `jooble-in-cli - search Indian job listings via Jooble's official API

USAGE
  bun run src/cli.ts search [-q "<keywords>"] [flags]
  bun run src/cli.ts detail <id|url>      (always DETAIL_UNAVAILABLE - see SKILL.md)

SETUP
  export JOOBLE_API_TOKEN=...     # free key from jooble.org/api/about

SEARCH FLAGS
  --query, -q <text>      Keywords.
  --location, -l <text>   Indian city or "India" (default "India").
  --jobage <days>         Posted within N days, 1-365.
  --salary-min <rupees>   Minimum salary.
  --page <n>              1-indexed page, 1-1000.
  --limit, -n <n>         Results per page, 1-100. Default 20.
  --format <fmt>          json (default) | table | plain.

EXAMPLES
  bun run src/cli.ts search -q "react developer fresher" -l Bengaluru --jobage 14 --format table
  bun run src/cli.ts search -q "data science internship" --jobage 7 --format table
`

const KNOWN: Record<string, Set<string>> = {
  search: new Set(["query", "location", "jobage", "salary-min", "page", "limit", "format", "help", "h"]),
  detail: new Set(["format", "help", "h"]),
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

  if (cmd === "detail") return runDetail(flags)
  return runSearch(flags)
}

run(main)
