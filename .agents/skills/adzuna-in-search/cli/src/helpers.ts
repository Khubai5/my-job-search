// Adzuna's official Jobs API, India market (country code "in").
// Docs: https://developer.adzuna.com/  - free key (app_id + app_key) on sign-up.
import { CliError, htmlToText, isoDate, oneLine, type BaseResult } from "./common.js"

export const API_BASE = "https://api.adzuna.com/v1/api/jobs/in/search"
export const SITE_BASE = "https://www.adzuna.in"
export const UA = "Mozilla/5.0 (compatible; adzuna-in-cli/1.0)"
export const AGENT_TOKEN = "adzuna-in-cli"

export interface AdzunaJob {
  id?: string | number
  title?: string
  description?: string
  created?: string
  redirect_url?: string
  company?: { display_name?: string }
  location?: { display_name?: string; area?: string[] }
  salary_min?: number
  salary_max?: number
  salary_is_predicted?: string | number
  contract_time?: string
  contract_type?: string
  category?: { label?: string }
}

export interface AdzunaResponse {
  count?: number
  results?: AdzunaJob[]
}

export interface SearchParams {
  appId: string
  appKey: string
  query?: string
  exclude?: string
  location?: string
  jobage?: number
  page: number
  perPage: number
  fullTime?: boolean
  partTime?: boolean
  contract?: boolean
  permanent?: boolean
  salaryMin?: number
  sort?: string
}

export function buildSearchUrl(p: SearchParams): string {
  const q = new URLSearchParams()
  q.set("app_id", p.appId)
  q.set("app_key", p.appKey)
  q.set("results_per_page", String(p.perPage))
  q.set("content-type", "application/json")
  if (p.query) q.set("what", p.query)
  if (p.exclude) q.set("what_exclude", p.exclude)
  if (p.location) q.set("where", p.location)
  if (p.jobage !== undefined) q.set("max_days_old", String(p.jobage))
  if (p.fullTime) q.set("full_time", "1")
  if (p.partTime) q.set("part_time", "1")
  if (p.contract) q.set("contract", "1")
  if (p.permanent) q.set("permanent", "1")
  if (p.salaryMin !== undefined) q.set("salary_min", String(p.salaryMin))
  if (p.sort) q.set("sort_by", p.sort)
  return `${API_BASE}/${p.page}?${q.toString()}`
}

function salary(j: AdzunaJob): string | null {
  const lo = typeof j.salary_min === "number" ? Math.round(j.salary_min) : null
  const hi = typeof j.salary_max === "number" ? Math.round(j.salary_max) : null
  if (lo === null && hi === null) return null
  const fmt = (n: number) => "₹" + n.toLocaleString("en-IN")
  const range = lo !== null && hi !== null && lo !== hi ? `${fmt(lo)} - ${fmt(hi)}` : fmt((lo ?? hi) as number)
  const predicted = String(j.salary_is_predicted) === "1"
  return `${range} per year${predicted ? " (Adzuna estimate, not from the posting)" : ""}`
}

/** One API result -> the contract's result shape. */
export function toResult(j: AdzunaJob): BaseResult | null {
  if (j.id === undefined || j.id === null || String(j.id).trim() === "") return null
  const id = String(j.id).trim()
  if (!/^\d+$/.test(id)) return null
  return {
    id,
    title: oneLine(j.title),
    company: oneLine(j.company?.display_name),
    location: oneLine(j.location?.display_name),
    date: isoDate(j.created ?? null),
    // Canonical, tracking-free URL so /scrape dedupes the same posting across runs.
    url: `${SITE_BASE}/details/${id}`,
    applyUrl: j.redirect_url ?? null,
    salary: salary(j),
    contractTime: j.contract_time ?? null,
    contractType: j.contract_type ?? null,
    category: oneLine(j.category?.label),
    // Adzuna's API only returns a snippet (roughly 500 characters).
    snippet: htmlToText(j.description),
  }
}

export function parseSearch(json: AdzunaResponse | null): { total: number | null; results: BaseResult[] } {
  if (!json || !Array.isArray(json.results)) return { total: null, results: [] }
  const out: BaseResult[] = []
  const seen = new Set<string>()
  for (const j of json.results) {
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
  return { total: typeof json.count === "number" ? json.count : null, results: out }
}

/** Accept a bare numeric id or an adzuna.in /details/<id> or /land/ad/<id> URL. */
export function parseDetailId(input: string): string {
  const s = input.trim()
  if (/^\d+$/.test(s)) return s
  let u: URL
  try {
    u = new URL(s)
  } catch {
    throw new CliError(`"${input}" is not an Adzuna job id or adzuna.in URL`, "BAD_ARG")
  }
  if (!/(^|\.)adzuna\.in$/i.test(u.hostname)) {
    throw new CliError(`detail only reads adzuna.in postings, got host ${u.hostname}`, "BAD_ARG")
  }
  const m = u.pathname.match(/\/(?:details|land\/ad)\/(\d+)/)
  if (!m) throw new CliError(`no Adzuna job id in ${u.pathname}`, "BAD_ARG")
  return m[1]
}

interface JsonLdPosting {
  "@type"?: string | string[]
  title?: string
  description?: string
  datePosted?: string
  validThrough?: string
  employmentType?: string | string[]
  hiringOrganization?: { name?: string }
  jobLocation?: unknown
}

function findPosting(node: unknown): JsonLdPosting | null {
  if (!node || typeof node !== "object") return null
  if (Array.isArray(node)) {
    for (const n of node) {
      const f = findPosting(n)
      if (f) return f
    }
    return null
  }
  const o = node as Record<string, unknown>
  const t = o["@type"]
  if (t === "JobPosting" || (Array.isArray(t) && t.includes("JobPosting"))) return o as JsonLdPosting
  if (o["@graph"]) return findPosting(o["@graph"])
  return null
}

function jsonLdLocation(loc: unknown): string | null {
  const list = Array.isArray(loc) ? loc : loc ? [loc] : []
  const parts: string[] = []
  for (const l of list) {
    const a = (l as { address?: Record<string, string> })?.address
    if (!a) continue
    const s = [a.addressLocality, a.addressRegion].filter(Boolean).join(", ")
    if (s) parts.push(s)
  }
  return parts.length ? parts.join("; ") : null
}

/** Parse an adzuna.in details page. Prefers schema.org JSON-LD; falls back to the page body. */
export function parseDetailPage(html: string, id: string): BaseResult & { description: string | null } {
  let posting: JsonLdPosting | null = null
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      posting = findPosting(JSON.parse(m[1]))
    } catch {
      continue
    }
    if (posting) break
  }
  const url = `${SITE_BASE}/details/${id}`
  if (posting) {
    const et = posting.employmentType
    return {
      id,
      title: oneLine(posting.title),
      company: oneLine(posting.hiringOrganization?.name),
      location: jsonLdLocation(posting.jobLocation),
      date: isoDate(posting.datePosted ?? null),
      url,
      deadline: isoDate(posting.validThrough ?? null),
      employmentType: Array.isArray(et) ? et.join(", ") : et ?? null,
      description: htmlToText(posting.description),
    }
  }
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)
  const body =
    html.match(/<section[^>]*class="[^"]*adp-body[^"]*"[^>]*>([\s\S]*?)<\/section>/i) ??
    html.match(/<div[^>]*class="[^"]*adp-body[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/i)
  if (!h1 && !body) throw new CliError("page loaded but no job posting data was found in it", "PARSE_FAILED")
  return {
    id,
    title: oneLine(h1?.[1]),
    company: null,
    location: null,
    date: null,
    url,
    deadline: null,
    employmentType: null,
    description: htmlToText(body?.[1]),
  }
}
