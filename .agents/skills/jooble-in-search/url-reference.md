# Jooble - endpoint reference

`POST https://jooble.org/api/<JOOBLE_API_TOKEN>` with `Content-Type: application/json`.

Body: `{ "keywords": "...", "location": "India|<city>", "page": "1", "ResultOnPage": "20",
"datecreatedfrom": "YYYY-MM-DD", "salary": "<min>" }` (values are strings).

Response: `{ totalCount, jobs: [ { id, title, location, snippet, salary, source, type,
link, company, updated } ] }`. `snippet` may hold `<b>` highlights and entities;
`updated` is a zone-less local timestamp; `id` is a 64-bit integer (use the one in
`link`'s `/desc/<id>` path).

robots.txt (read 2026-11-30) disallows `/desc/`, `/away/` and several query parameters
for `*`, so posting pages are never fetched. Field names were taken from Jooble's
published API examples without live access (2026-12-18); verify with a live search.
