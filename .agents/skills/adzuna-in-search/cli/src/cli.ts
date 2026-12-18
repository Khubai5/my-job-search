#!/usr/bin/env bun
// adzuna-in-cli - search Indian job listings through Adzuna's official API.
// Needs ADZUNA_APP_ID and ADZUNA_API_TOKEN (the app_key) in the environment.
import { runSearch } from "./commands/search.js"
import { runDetail } from "./commands/detail.js"
import { checkKnownFlags, CliError, parseFlags, run } from "./common.js"

const HELP = `adzuna-in-cli - search Indian job listings via Adzuna's official API

USAGE
  bun run src/cli.ts search [-q "<keywords>"] [flags]
  bun run src/cli.ts detail <id|adzuna.in url> [--format json|plain]

SETUP
  export ADZUNA_APP_ID=...        # from developer.adzuna.com (free)
  export ADZUNA_API_TOKEN=...     # the matching app_key

SEARCH FLAGS
  --query, -q <text>      Keywords, matched against title and description.
  --location, -l <text>   Indian city or state, e.g. Bengaluru, Pune, "Delhi NCR".
  --jobage <days>         Posted within N days (Adzuna max_days_old), 1-365.
  --fresher               Drop senior roles (excludes senior, lead, manager, principal, ...).
  --exclude <words>       Space-separated words a result must not contain.
  --full-time | --part-time | --contract | --permanent
  --salary-min <rupees>   Minimum yearly salary in INR.
  --sort <by>             date | relevance | salary. Default: Adzuna's relevance.
  --page <n>              1-indexed page, 1-1000.
  --limit, -n <n>         Results per page, 1-50. Default 20.
  --format <fmt>          json (default) | table | plain.

EXAMPLES
  bun run src/cli.ts search -q "python developer" -l Bengaluru --jobage 14 --fresher --format table
  bun run src/cli.ts search -q "data analyst intern" -l India --jobage 7 --format table
  bun run src/cli.ts detail 4912345678 --format plain
`

const KNOWN: Record<string, Set<string>> = {
  search: new Set([
    "query", "location", "jobage", "fresher", "exclude", "full-time", "part-time", "contract", "permanent",
    "salary-min", "sort", "page", "limit", "format", "help", "h",
  ]),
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

  if (cmd === "search") return runSearch(flags)
  return runDetail(flags)
}

run(main)
