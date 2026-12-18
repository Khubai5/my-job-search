# Adzuna India - endpoint reference

## Search (official API)

`GET https://api.adzuna.com/v1/api/jobs/in/search/<page>`

| Parameter | Use |
|---|---|
| `app_id`, `app_key` | Credentials (from `ADZUNA_APP_ID`, `ADZUNA_API_TOKEN`). |
| `results_per_page` | 1-50. |
| `what` / `what_exclude` | Keywords to require / exclude. |
| `where` | City or state. |
| `max_days_old` | Posting age in days. |
| `full_time`, `part_time`, `contract`, `permanent` | `1` to filter. |
| `salary_min` | INR per year. |
| `sort_by` | `date`, `relevance`, `salary`. |
| `content-type` | `application/json`. |

Response: `{ count, mean, results: [ { id, title, description, created, redirect_url,
company.display_name, location.display_name, location.area[], salary_min, salary_max,
salary_is_predicted, contract_time, contract_type, category.label } ] }`.
`title` and `description` can carry `<strong>` highlight tags.

## Detail (public page)

`GET https://www.adzuna.in/details/<id>` - HTML with a schema.org `JobPosting` JSON-LD
block (title, description, datePosted, validThrough, employmentType,
hiringOrganization.name, jobLocation.address). Fallback anchors: the first `<h1>` and a
`adp-body` section. robots.txt is checked before each detail fetch.

Field mapping and markup assumptions were written from Adzuna's documentation without
live access (2026-12-18). Verify with a live search and one detail call.
