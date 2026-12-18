# Using this fork in India

Upstream ships no job-board plug-ins, so `/scrape` falls back to web search and finds
only a handful of jobs. This fork adds four India sources under `.agents/skills/`. `/scrape` runs
them automatically, and `/rank` and `/apply` work on their results unchanged.

| Plug-in | Source | Key? | Best for |
|---|---|---|---|
| `adzuna-in-search` | Adzuna India API (aggregator) | free key | Volume across all of India |
| `jooble-in-search` | Jooble API (aggregates Naukri, Indeed, Shine...) | free key | Roles first posted on Naukri and other Indian boards |
| `careers-in-search` | Company boards on Greenhouse / Lever / Ashby | none | Startups and product companies, intern and new-grad roles |
| `linkedin-search` | LinkedIn public listings (community plug-in) | none | Everything else. Personal use only, keep volume low |

Internshala, Naukri, Wellfound and Cutshort are covered through `/scrape`'s WebSearch
queries (`site:internshala.com ...`). Internshala's robots.txt blocks automated tools from its
search pages, so it gets no scraper.

## One-time setup

```bash
# 1. Bun (runs the plug-ins)
curl -fsSL https://bun.sh/install | bash        # Windows: powershell -c "irm bun.sh/install.ps1 | iex"

# 2. Dev types for each plug-in (optional; only needed for typecheck/tests)
for d in .agents/skills/*/cli; do (cd "$d" && bun install); done

# 3. API keys: free sign-ups, never commit them
export ADZUNA_APP_ID="..."        # developer.adzuna.com
export ADZUNA_API_TOKEN="..."     # the app_key from the same page
export JOOBLE_API_TOKEN="..."     # jooble.org/api/about
#    Windows PowerShell: $env:ADZUNA_APP_ID="..." (or set them as user environment variables)

# 4. Check the company list (the starter list has not been checked against live boards yet)
bun run .agents/skills/careers-in-search/cli/src/cli.ts check --format table
#    Remove or fix every FAIL row in .agents/skills/careers-in-search/companies.json,
#    and add companies you care about (SKILL.md explains how to find a slug).
```

Then run `/setup` in Claude Code (if you haven't). Set your location to an Indian city
and put roles like "Software Engineer Intern", "Graduate Engineer Trainee", "Data
Analyst" in the search terms, then run `/scrape`.

## Quick manual checks

```bash
bun run .agents/skills/adzuna-in-search/cli/src/cli.ts  search -q "python developer" -l Bengaluru --fresher --jobage 14 --format table
bun run .agents/skills/jooble-in-search/cli/src/cli.ts  search -q "software engineer fresher" --jobage 14 --format table
bun run .agents/skills/careers-in-search/cli/src/cli.ts search --level intern --format table
bun run .agents/skills/linkedin-search/cli/src/cli.ts   search -q "software engineer intern" -l "India" --jobage 7 --format table
```

If a plug-in returns nothing or garbled fields, run `/scrape health` and it will
tell you which portal is broken.
