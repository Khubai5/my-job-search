---
name: jooble-in-search
version: 1.0.0
description: >
  Use this skill to search Indian job listings through Jooble's official REST API.
  Jooble aggregates postings from Indian job boards (Naukri, Indeed, Shine, company
  sites and more), so it reaches roles the other India portals miss. Needs a free Jooble
  API key. Trigger phrases: jobs in India, India job search, naukri jobs, fresher jobs
  India, jobs in Bengaluru, jobs in Bangalore, jobs in Chennai, jobs in Hyderabad, jobs
  in Noida, jobs in Gurugram, jooble, internship India.
context: fork
enabled: true  # set to false to keep this portal installed but have /scrape skip it
allowed-tools: Bash(bun run .agents/skills/jooble-in-search/cli/src/cli.ts *)
---

# Jooble India Search Skill

Searches Indian job listings through **[Jooble's official API](https://jooble.org/api/about)**.
Jooble is an aggregator, so each result names the board it came from
(`originalSource`). Zero runtime dependencies.

## Setup

1. Request a free API key at **jooble.org/api/about** (fill in the form; the key arrives by email).
2. Export it before running Claude Code:
   ```bash
   export JOOBLE_API_TOKEN="your-key"
   ```
   Without it every call exits 1 with code `MISSING_CREDENTIALS`. The key travels in
   the request path (Jooble's design); the CLI never prints it, even in errors.

## Commands

```bash
bun run .agents/skills/jooble-in-search/cli/src/cli.ts search [-q "<keywords>"] [flags]
bun run .agents/skills/jooble-in-search/cli/src/cli.ts detail <id|url>   # always DETAIL_UNAVAILABLE
```

Query syntax: not verified live. Pass words bare, no quotes, no `OR`; adding `fresher` or `intern` to the words narrows to those roles.

| Flag | Meaning |
|---|---|
| `--query`, `-q <text>` | Keywords. |
| `--location`, `-l <text>` | Indian city, or `India` (the default). |
| `--jobage <days>` | Posted within N days (sent as `datecreatedfrom`, re-checked client-side). |
| `--salary-min <rupees>` | Minimum salary. |
| `--page <n>` | 1-indexed page. |
| `--limit`, `-n <n>` | Results per page, 1-100 (default 20). |
| `--format <fmt>` | `json` (default), `table`, `plain`. |

## Usage examples

```bash
bun run .agents/skills/jooble-in-search/cli/src/cli.ts search -q "react developer fresher" -l Bengaluru --jobage 14 --format table
bun run .agents/skills/jooble-in-search/cli/src/cli.ts search -q "data science internship" --jobage 7 --format table
bun run .agents/skills/jooble-in-search/cli/src/cli.ts search -q "java developer" -l Chennai --format table
bun run .agents/skills/jooble-in-search/cli/src/cli.ts search -q "python" -l Noida --jobage 14 --page 2 --format table
```

## Output formats

| Format | Best for |
|---|---|
| `json` (default) | `/scrape` and `/rank` read this. |
| `table` | Scanning in a terminal. |
| `plain` | Reading results as text. |

Results carry the contract fields plus `salary`, `employmentType`, `originalSource`
and `snippet`. `meta.total` is Jooble's `totalCount`. Errors go to stderr as
`{ "error": "...", "code": "..." }` with exit code 1.

## Notes and quirks

- **No `detail`.** Jooble's API has no detail endpoint, and its robots.txt disallows
  `/desc/` and `/away/` (read 2026-11-30), so this skill never fetches posting pages.
  `detail` exits with `DETAIL_UNAVAILABLE`. Work from the `snippet`; for `/apply`, open
  the `url` in a browser, find the original posting, and paste that link or the text.
- **Exact ids.** Jooble ids are 64-bit integers that JSON rounds, so the id is read from
  the link path (`/desc/<id>`), which is exact.
- **`url` is canonical** (`https://jooble.org/desc/<id>`, tracking parameters dropped) so
  `/scrape` dedupes the same posting across runs.
- **Duplicates across portals.** The same Naukri posting can appear here and in Adzuna;
  `/scrape` dedupes by company and title.
