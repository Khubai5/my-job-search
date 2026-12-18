// Jooble's official REST API. One POST per search: https://jooble.org/api/<key>
// Free key on request at https://jooble.org/api/about. Location "India" (or any Indian
// city) scopes results to India.
import { CliError, htmlToText, isoDate, oneLine, type BaseResult } from "./common.js"

export const API_BASE = "https://jooble.org/api/"
export const UA = "Mozilla/5.0 (compatible; jooble-in-cli/1.0)"

export interface JoobleJob {
  id?: string | number
  title?: string
  location?: string
  snippet?: string
  salary?: string
  source?: string
  type?: string
  link?: string
  company?: string
  updated?: string
}

export interface JoobleResponse {
  totalCount?: number
  jobs?: JoobleJob[]
}

export interface SearchBody {
  keywords: string
  location: string
  page: string
  ResultOnPage?: string
  datecreatedfrom?: string
  salary?: string
}

export function buildBody(p: {
  query?: string
  location?: string
  page: number
  perPage: number
  jobage?: number
  salaryMin?: number
  now?: number
}): SearchBody {
  const body: SearchBody = {
    keywords: p.query ?? "",
    location: p.location ?? "India",
    page: String(p.page),
    ResultOnPage: String(p.perPage),
  }
  if (p.jobage !== undefined) {
    const since = new Date((p.now ?? Date.now()) - p.jobage * 86_400_000)
    body.datecreatedfrom = since.toISOString().slice(0, 10)
  }
  if (p.salaryMin !== undefined) body.salary = String(p.salaryMin)
  return body
}

/**
 * A Jooble link carries per-request tracking parameters, so the same posting gets a
 * different URL on each call. Keep only the path (which holds the job id) so /scrape
 * dedupes it across runs.
 */
export function canonicalLink(link: string | undefined): string | null {
  if (!link) return null
  try {
    const u = new URL(link)
    if (!/(^|\.)jooble\.org$/i.test(u.hostname)) return null
    return `${u.origin}${u.pathname}`
  } catch {
    return null
  }
}

export function toResult(j: JoobleJob): BaseResult | null {
  // Jooble ids are 64-bit integers, which JSON.parse rounds. The link's path carries
  // the exact id, so prefer it and fall back to the (possibly rounded) number.
  const fromLink = j.link?.match(/\/desc\/(-?\d+)/)?.[1]
  const id = fromLink ?? (j.id === undefined || j.id === null ? "" : String(j.id).trim())
  if (!/^-?\d+$/.test(id)) return null
  return {
    id,
    title: oneLine(j.title),
    company: oneLine(j.company),
    location: oneLine(j.location),
    date: isoDate(j.updated ?? null),
    url: canonicalLink(j.link),
    salary: oneLine(j.salary),
    employmentType: oneLine(j.type),
    // The site Jooble aggregated this posting from (Naukri, Indeed, company site...).
    originalSource: oneLine(j.source),
    // Jooble's API returns a snippet only; its posting pages are robots-disallowed.
    snippet: htmlToText(j.snippet),
  }
}

export function parseSearch(json: JoobleResponse | null): { total: number | null; results: BaseResult[] } {
  if (!json || !Array.isArray(json.jobs)) return { total: null, results: [] }
  const out: BaseResult[] = []
  const seen = new Set<string>()
  for (const j of json.jobs) {
    try {
      const r = toResult(j)
      if (r && !seen.has(r.id)) {
        seen.add(r.id)
        out.push(r)
      }
    } catch {
      // one malformed result never breaks the rest
    }
  }
  return { total: typeof json.totalCount === "number" ? json.totalCount : null, results: out }
}

export function detailUnavailable(): never {
  throw new CliError(
    "Jooble has no detail endpoint and its /desc/ and /away/ pages are disallowed in its robots.txt, so this tool does not fetch them. Use the search result's snippet, or open the url in your browser.",
    "DETAIL_UNAVAILABLE",
  )
}
