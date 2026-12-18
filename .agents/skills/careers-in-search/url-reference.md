# Company career boards - endpoint reference

| ATS | Board (all jobs) | Fields used |
|---|---|---|
| Greenhouse | `GET https://boards-api.greenhouse.io/v1/boards/<slug>/jobs?content=true` | `jobs[].id, title, first_published, updated_at, absolute_url, location.name, offices[].name/location, departments[].name, content` (HTML, entity-escaped) |
| Lever | `GET https://api.lever.co/v0/postings/<slug>?mode=json` | `[].id, text, createdAt (epoch ms), hostedUrl, workplaceType, categories.location/allLocations/team/commitment, descriptionPlain, lists[].text/content, additionalPlain` |
| Ashby | `GET https://api.ashbyhq.com/posting-api/job-board/<slug>?includeCompensation=true` | `jobs[].id, title, location, secondaryLocations[].location, department, team, isRemote, workplaceType, employmentType, publishedAt, jobUrl, descriptionPlain, isListed` |

All three are the vendors' documented public job-board APIs, meant for companies'
own sites and for job seekers; no key. A 404 means the slug is wrong or the company
left that ATS. EU-hosted Lever boards (`api.eu.lever.co`) are not supported.

Field names follow the vendors' public API documentation; written without live access
(2026-12-18). Run `check` to verify the bundled company list.
