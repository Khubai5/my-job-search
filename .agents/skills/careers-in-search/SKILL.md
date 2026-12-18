---
name: careers-in-search
version: 1.0.0
description: >
  Use this skill to search India openings straight from company career boards hosted on
  Greenhouse, Lever and Ashby, for the companies listed in its companies.json (Indian
  startups like Razorpay, CRED, Meesho, PhonePe, Postman, and global companies hiring in
  India). Official public APIs, no key. Filters for intern and entry-level roles and for
  city. Trigger phrases: company career pages, startup jobs India, jobs at Razorpay,
  jobs at CRED, internships at startups, new grad jobs India, entry level software jobs
  Bengaluru, greenhouse, lever, ashby.
context: fork
enabled: true  # set to false to keep this portal installed but have /scrape skip it
allowed-tools: Bash(bun run .agents/skills/careers-in-search/cli/src/cli.ts *)
---

# Company Career Pages (India) Search Skill

Reads the public job boards of the companies in **`companies.json`** through the
official JSON APIs that Greenhouse, Lever and Ashby provide for them, keeps the roles
located in India (or remote roles open to APAC/worldwide), and filters them locally.
These are first-party postings - no aggregator, no recruiter reposts, never stale.
No key, zero runtime dependencies.

## Setup: your company list

`companies.json` (next to this file) holds `{ name, ats, slug, tags }` per company. To
add one, open its careers page: if job links go to `boards.greenhouse.io/<slug>`,
`job-boards.greenhouse.io/<slug>`, `jobs.lever.co/<slug>` or `jobs.ashbyhq.com/<slug>`,
add that `ats` and `slug`. Companies on Workday, SmartRecruiters, Darwinbox or their own
portals can't be added. After editing, run:

```bash
bun run .agents/skills/careers-in-search/cli/src/cli.ts check --format table
```

It shows each board's India openings, or `FAIL` with the reason (a 404 means a wrong
slug or a company that changed ATS). **The starter list was written without live
access, so run `check` once first and remove the failures.**

## Commands

```bash
bun run .agents/skills/careers-in-search/cli/src/cli.ts search [-q "<keywords>"] [flags]
bun run .agents/skills/careers-in-search/cli/src/cli.ts detail <id> [--format json|plain]
bun run .agents/skills/careers-in-search/cli/src/cli.ts check [--format json|table]
```

Query syntax: matched locally by this CLI (verified by its tests): every word must appear in the title as a word start; double quotes inside the argument make an exact phrase; no `OR`. `--in-description` widens the match to the description and team.

| Flag | Meaning |
|---|---|
| `--query`, `-q <text>` | Title keywords (see Query syntax). Omit to list every India opening. |
| `--in-description` | Also match description and team. |
| `--location`, `-l <city>` | One city: `Bengaluru`/`Bangalore`, `Gurugram`/`Gurgaon`, `Delhi` (all NCR), `Mumbai`, `Pune`, `Hyderabad`, `Chennai`, or `remote`. |
| `--level <lvl>` | `intern`, `entry` (drops senior/lead/manager/staff/II/III titles), or `any` (default). |
| `--company <slug>` | One company. |
| `--tag <tag>` | Companies with this tag, e.g. `fintech`, `india-hq`, `ai`. |
| `--jobage <days>` | Published within N days. |
| `--page <n>`, `--limit`, `-n <n>` | Paging over the merged newest-first list (default 20 per page). |
| `--format <fmt>` | `json` (default), `table`, `plain`. |
| `--companies <path>` | Use another company list. |

## Usage examples

```bash
bun run .agents/skills/careers-in-search/cli/src/cli.ts search -q engineer --level entry --jobage 30 --format table
bun run .agents/skills/careers-in-search/cli/src/cli.ts search --level intern -l Bengaluru --format table
bun run .agents/skills/careers-in-search/cli/src/cli.ts search -q "data analyst" --tag fintech --format table
bun run .agents/skills/careers-in-search/cli/src/cli.ts search -q backend -l Gurugram --level entry --format table
bun run .agents/skills/careers-in-search/cli/src/cli.ts detail greenhouse:postman:1234567 --format plain
```

## Output formats

| Format | Best for |
|---|---|
| `json` (default) | `/scrape` and `/rank` read this. |
| `table` | Scanning in a terminal. |
| `plain` | Reading one posting. |

Results carry the contract fields plus `department`, `employmentType`, `remote` and a
300-character `snippet`. `meta.total` counts all matches; `meta.boardsFailed` lists
boards that errored this run (the search still succeeds). `detail` returns the full
`description` and `isActive: true`; a posting no longer on the board gives
`NOT_FOUND`, which means it closed. Errors go to stderr as
`{ "error": "...", "code": "..." }` with exit code 1.

## Notes and quirks

- **One request per company per search**, six at a time. A 25-company list is 25
  small JSON requests - keep the list to companies you'd actually join.
- **Ids are `<ats>:<slug>:<job id>`** so `detail` knows which board to read.
- **`date` is the publish date** (Greenhouse `first_published`, Lever `createdAt`, Ashby
  `publishedAt`); a role reposted under the same id keeps its first date.
- **India matching** is by place name (India, plus the main Indian cities and their old names) in the posting's
  locations and offices. Remote roles count only when a location names APAC, Asia,
  "anywhere", "worldwide" or "global". A remote role saying only "Remote" is skipped,
  since it is usually US- or EU-only.
- **`--level entry` is a title heuristic.** Titles with no seniority word are kept, so
  some "Software Engineer" roles that want 3+ years get through. `/rank` reads the
  experience requirement properly.
