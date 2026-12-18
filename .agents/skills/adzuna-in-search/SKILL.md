---
name: adzuna-in-search
version: 1.0.0
description: >
  Use this skill to search Indian job listings through Adzuna's official Jobs API
  (adzuna.in), which aggregates postings from Indian job boards and company sites
  across every sector, with filters for city, posting age, fresher-level, salary and
  contract type. Needs a free Adzuna API key. Trigger phrases: jobs in India, India job
  search, jobs in Bengaluru, jobs in Bangalore, jobs in Pune, jobs in Hyderabad, jobs in
  Mumbai, jobs in Delhi NCR, fresher jobs, entry level jobs India, naukri, adzuna,
  internship India.
context: fork
enabled: true  # set to false to keep this portal installed but have /scrape skip it
allowed-tools: Bash(bun run .agents/skills/adzuna-in-search/cli/src/cli.ts *)
---

# Adzuna India Search Skill

Searches live Indian job listings through **[Adzuna's official API](https://developer.adzuna.com/)**
(India market, country code `in`). Adzuna aggregates postings from many Indian boards
and employer sites, so this is the broad, high-volume source. Zero runtime dependencies.

## Setup

1. Register at **developer.adzuna.com** (free) and create an app. You get an
   *Application ID* and an *Application Key*.
2. Export both before running Claude Code (never put them in a file that is committed):
   ```bash
   export ADZUNA_APP_ID="your-app-id"
   export ADZUNA_API_TOKEN="your-app-key"
   ```
   Without them every call exits 1 with code `MISSING_CREDENTIALS`.

The free tier is rate-limited by Adzuna (a few hundred calls a day at the time of
writing - check your dashboard). One `/scrape` run makes one call per search term.

## Commands

```bash
bun run .agents/skills/adzuna-in-search/cli/src/cli.ts search [-q "<keywords>"] [flags]
bun run .agents/skills/adzuna-in-search/cli/src/cli.ts detail <id|adzuna.in url> [--format json|plain]
```

Query syntax: not verified live. Adzuna's `what` parameter requires every word to appear (title or description); pass words bare, no quotes, no `OR`.

| Flag | Meaning |
|---|---|
| `--query`, `-q <text>` | Keywords. |
| `--location`, `-l <text>` | Indian city or state: `Bengaluru`, `Pune`, `Hyderabad`, `Mumbai`, `Delhi`. Omit for all of India. |
| `--jobage <days>` | Posted within N days (Adzuna `max_days_old`), re-checked client-side. |
| `--fresher` | Excludes senior titles (senior, sr, lead, manager, principal, staff, architect, head, director, vp). |
| `--exclude <words>` | Space-separated words results must not contain. |
| `--full-time`, `--part-time`, `--contract`, `--permanent` | Contract filters. |
| `--salary-min <rupees>` | Minimum yearly salary, INR. |
| `--sort <by>` | `date`, `relevance` or `salary`. |
| `--page <n>` | 1-indexed page. |
| `--limit`, `-n <n>` | Results per page, 1-50 (default 20). |
| `--format <fmt>` | `json` (default), `table`, `plain`. |

## Usage examples

```bash
bun run .agents/skills/adzuna-in-search/cli/src/cli.ts search -q "python developer" -l Bengaluru --jobage 14 --fresher --format table
bun run .agents/skills/adzuna-in-search/cli/src/cli.ts search -q "data analyst" -l Hyderabad --jobage 7 --format table
bun run .agents/skills/adzuna-in-search/cli/src/cli.ts search -q "software engineer intern" --jobage 14 --format table
bun run .agents/skills/adzuna-in-search/cli/src/cli.ts search -q "react developer" -l Pune --full-time --sort date --format table
bun run .agents/skills/adzuna-in-search/cli/src/cli.ts detail 5012345678 --format plain
```

## Output formats

| Format | Best for |
|---|---|
| `json` (default) | `/scrape` and `/rank` read this. |
| `table` | Scanning in a terminal. |
| `plain` | Reading one posting. |

Search results carry the contract fields plus `applyUrl` (Adzuna's redirect to the
original posting), `salary`, `contractTime`, `contractType`, `category` and `snippet`.
`meta.total` is Adzuna's own match count. Errors go to stderr as
`{ "error": "...", "code": "..." }` with exit code 1.

## Notes and quirks

- **`url` is canonical, `applyUrl` is not.** Adzuna's `redirect_url` carries
  per-request tracking parameters, so the same posting would get a new URL on every
  call and `/scrape` could not dedupe it. `url` is `https://www.adzuna.in/details/<id>`.
- **Search returns a snippet only** (about 500 characters). `detail` fetches the
  adzuna.in details page and reads its schema.org JSON-LD for the full text and the
  deadline. It checks adzuna.in's robots.txt first and refuses (`ROBOTS_DISALLOWED`)
  if the page is disallowed. The details-page parser was written without live access:
  if it returns `PARSE_FAILED`, open `applyUrl` instead and tell the maintainer.
- **Salaries marked "Adzuna estimate"** were predicted by Adzuna, not stated by the
  employer. Never quote them as the posting's pay.
- **Recruiters and aggregators.** `company` can be an agency or a reposting board.
  Read the description before treating it as the employer.
- **Internships** have no dedicated filter: put `intern` or `internship` in `--query`.
