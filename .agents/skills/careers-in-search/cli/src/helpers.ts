// Company career boards hosted on Greenhouse, Lever and Ashby. All three publish an
// official, unauthenticated JSON API for their customers' public job boards:
//   Greenhouse  https://boards-api.greenhouse.io/v1/boards/<slug>/jobs?content=true
//   Lever       https://api.lever.co/v0/postings/<slug>?mode=json
//   Ashby       https://api.ashbyhq.com/posting-api/job-board/<slug>
// A board returns every open role of one company, worldwide; this module keeps the
// ones located in India (or remote roles open to India) and matches keywords locally.
import { CliError, htmlToText, isoDate, oneLine, type BaseResult } from "./common.js"

export const UA = "Mozilla/5.0 (compatible; careers-in-cli/1.0)"

export type Ats = "greenhouse" | "lever" | "ashby"

export interface Company {
  name: string
  ats: Ats
  slug: string
  tags?: string[]
}

export interface Posting extends BaseResult {
  description: string | null
  department: string | null
  employmentType: string | null
  remote: boolean
}

export function boardUrl(c: Pick<Company, "ats" | "slug">): string {
  const slug = encodeURIComponent(c.slug)
  switch (c.ats) {
    case "greenhouse":
      return `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`
    case "lever":
      return `https://api.lever.co/v0/postings/${slug}?mode=json`
    case "ashby":
      return `https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`
  }
}

/** Ids are "<ats>:<slug>:<job id>" so detail can find the board again. */
export function makeId(ats: Ats, slug: string, jobId: string | number): string {
  return `${ats}:${slug}:${jobId}`
}

export function parseId(id: string): { ats: Ats; slug: string; jobId: string } {
  const m = id.trim().match(/^(greenhouse|lever|ashby):([A-Za-z0-9._-]+):([A-Za-z0-9-]+)$/)
  if (!m) {
    throw new CliError(`"${id}" is not a careers-in id - expected <ats>:<company slug>:<job id> as printed by search`, "BAD_ARG")
  }
  return { ats: m[1] as Ats, slug: m[2], jobId: m[3] }
}

// ------------------------------------------------------------ India location filter

const INDIA_PLACES = [
  "india", "bengaluru", "bangalore", "mumbai", "navi mumbai", "pune", "hyderabad", "chennai", "delhi",
  "new delhi", "ncr", "gurugram", "gurgaon", "noida", "kolkata", "ahmedabad", "jaipur", "kochi", "cochin",
  "thiruvananthapuram", "trivandrum", "coimbatore", "chandigarh", "indore", "mysuru", "mysore", "nagpur",
  "bhubaneswar", "vadodara", "surat", "lucknow", "goa", "visakhapatnam", "mohali",
]
const INDIA_RE = new RegExp(`\\b(${INDIA_PLACES.map((p) => p.replace(/ /g, "\\s+")).join("|")})\\b`, "i")
// Remote roles that name a region India belongs to.
const REGION_RE = /\b(apac|asia|asia[-\s]pacific|south\s+asia|anywhere|worldwide|global)\b/i

/** True when a posting's locations put it in India, or make it a remote role open to India. */
export function isIndiaLocation(locations: (string | null | undefined)[], remote: boolean): boolean {
  const locs = locations.filter((l): l is string => !!l && !!l.trim())
  if (locs.some((l) => INDIA_RE.test(l))) return true
  if (remote && locs.some((l) => REGION_RE.test(l))) return true
  return false
}

/** Optional city narrowing, matched against the location text (Bangalore = Bengaluru, Gurgaon = Gurugram). */
export function matchesCity(location: string | null, city: string | undefined): boolean {
  if (!city) return true
  if (!location) return false
  const aliases: Record<string, string[]> = {
    bengaluru: ["bengaluru", "bangalore"], bangalore: ["bengaluru", "bangalore"],
    gurugram: ["gurugram", "gurgaon"], gurgaon: ["gurugram", "gurgaon"],
    delhi: ["delhi", "ncr", "gurugram", "gurgaon", "noida"], ncr: ["delhi", "ncr", "gurugram", "gurgaon", "noida"],
    mumbai: ["mumbai", "navi mumbai", "thane"], kochi: ["kochi", "cochin"],
    remote: ["remote"],
  }
  const key = city.trim().toLowerCase()
  const options = aliases[key] ?? [key]
  const loc = location.toLowerCase()
  return options.some((o) => loc.includes(o))
}

// ------------------------------------------------------------ keyword match

/**
 * Every word of the query must appear in the title (or, with inDescription, in title
 * or description). A double-quoted query must appear as that exact phrase.
 */
export function matchesQuery(p: Pick<Posting, "title" | "description" | "department">, query: string | undefined, inDescription: boolean): boolean {
  if (!query) return true
  const hay = [p.title ?? "", inDescription ? p.description ?? "" : "", inDescription ? p.department ?? "" : ""]
    .join(" \n ")
    .toLowerCase()
  const q = query.trim().toLowerCase()
  const phrase = q.match(/^"(.+)"$/)
  if (phrase) return hay.includes(phrase[1].trim())
  const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  return q.split(/\s+/).filter(Boolean).every((w) => new RegExp(`(^|[^a-z0-9])${esc(w)}`, "i").test(hay))
}

const SENIOR_RE = /\b(senior|sr\.?|staff|principal|lead|manager|head|director|vp|vice president|architect|chief)\b/i
const ENTRY_RE = /\b(intern|internship|trainee|graduate|fresher|new grad|entry[-\s]level|junior|jr\.?|associate|apprentice|campus)\b/i

export type Level = "intern" | "entry" | "any"

export function matchesLevel(title: string | null, level: Level): boolean {
  if (level === "any" || !title) return level === "any"
  if (level === "intern") return /\b(intern|internship|trainee|apprentice)\b/i.test(title)
  // entry: not senior, and either explicitly entry-level or carrying no seniority word at all
  if (SENIOR_RE.test(title)) return false
  return ENTRY_RE.test(title) || !/\b(ii|iii|iv|2|3|4)\b/i.test(title)
}

// ------------------------------------------------------------ per-ATS parsers

interface GhJob {
  id?: number
  title?: string
  updated_at?: string
  first_published?: string
  absolute_url?: string
  location?: { name?: string }
  offices?: { name?: string; location?: string | null }[]
  departments?: { name?: string }[]
  content?: string
}

interface LeverPosting {
  id?: string
  text?: string
  createdAt?: number
  hostedUrl?: string
  workplaceType?: string
  categories?: { location?: string; allLocations?: string[]; team?: string; department?: string; commitment?: string }
  descriptionPlain?: string
  description?: string
  lists?: { text?: string; content?: string }[]
  additionalPlain?: string
}

interface AshbyJob {
  id?: string
  title?: string
  location?: string
  secondaryLocations?: { location?: string }[]
  department?: string
  team?: string
  isRemote?: boolean
  workplaceType?: string
  employmentType?: string
  publishedAt?: string
  jobUrl?: string
  descriptionPlain?: string
  descriptionHtml?: string
  isListed?: boolean
}

function safeEach<T>(items: unknown, fn: (x: T) => Posting | null): Posting[] {
  if (!Array.isArray(items)) return []
  const out: Posting[] = []
  for (const it of items) {
    try {
      const p = fn(it as T)
      if (p) out.push(p)
    } catch {
      // one malformed posting never breaks the rest of the board
    }
  }
  return out
}

export function parseGreenhouse(json: unknown, c: Company, india = true): Posting[] {
  const jobs = (json as { jobs?: unknown })?.jobs
  return safeEach<GhJob>(jobs, (j) => {
    if (j.id === undefined || !j.title) return null
    const locs = [j.location?.name, ...(j.offices ?? []).flatMap((o) => [o.name, o.location ?? undefined])]
    const remote = locs.some((l) => !!l && /remote/i.test(l))
    if (india && !isIndiaLocation(locs, remote)) return null
    return {
      id: makeId("greenhouse", c.slug, j.id),
      title: oneLine(j.title),
      company: c.name,
      location: oneLine(j.location?.name),
      date: isoDate(j.first_published ?? j.updated_at ?? null),
      url: j.absolute_url ?? null,
      description: htmlToText(j.content),
      department: oneLine(j.departments?.[0]?.name),
      employmentType: null,
      remote,
    }
  })
}

function leverDescription(p: LeverPosting): string | null {
  const parts = [p.descriptionPlain ?? htmlToText(p.description) ?? ""]
  for (const l of p.lists ?? []) parts.push(`${oneLine(l.text) ?? ""}\n${htmlToText(l.content) ?? ""}`)
  if (p.additionalPlain) parts.push(p.additionalPlain)
  const t = parts.join("\n\n").trim()
  return t || null
}

export function parseLever(json: unknown, c: Company, india = true): Posting[] {
  return safeEach<LeverPosting>(json, (p) => {
    if (!p.id || !p.text) return null
    const locs = [p.categories?.location, ...(p.categories?.allLocations ?? [])]
    const remote = p.workplaceType === "remote" || locs.some((l) => !!l && /remote/i.test(l))
    if (india && !isIndiaLocation(locs, remote)) return null
    return {
      id: makeId("lever", c.slug, p.id),
      title: oneLine(p.text),
      company: c.name,
      location: oneLine(p.categories?.location),
      date: isoDate(p.createdAt ?? null),
      url: p.hostedUrl ?? null,
      description: leverDescription(p),
      department: oneLine(p.categories?.team ?? p.categories?.department),
      employmentType: oneLine(p.categories?.commitment),
      remote,
    }
  })
}

export function parseAshby(json: unknown, c: Company, india = true): Posting[] {
  const jobs = (json as { jobs?: unknown })?.jobs
  return safeEach<AshbyJob>(jobs, (j) => {
    if (!j.id || !j.title || j.isListed === false) return null
    const locs = [j.location, ...(j.secondaryLocations ?? []).map((s) => s.location)]
    const remote = j.isRemote === true || j.workplaceType === "Remote"
    if (india && !isIndiaLocation(locs, remote)) return null
    return {
      id: makeId("ashby", c.slug, j.id),
      title: oneLine(j.title),
      company: c.name,
      location: oneLine([j.location, ...(j.secondaryLocations ?? []).map((s) => s.location)].filter(Boolean).join("; ")),
      date: isoDate(j.publishedAt ?? null),
      url: j.jobUrl ?? null,
      description: j.descriptionPlain ?? htmlToText(j.descriptionHtml),
      department: oneLine(j.department ?? j.team),
      employmentType: oneLine(j.employmentType),
      remote,
    }
  })
}

export function parseBoard(json: unknown, c: Company, india = true): Posting[] {
  switch (c.ats) {
    case "greenhouse":
      return parseGreenhouse(json, c, india)
    case "lever":
      return parseLever(json, c, india)
    case "ashby":
      return parseAshby(json, c, india)
  }
}

// ------------------------------------------------------------ company list

export function validateCompanies(raw: unknown): Company[] {
  const list = (raw as { companies?: unknown })?.companies
  if (!Array.isArray(list)) throw new CliError('companies.json must hold { "companies": [ ... ] }', "BAD_CONFIG")
  const out: Company[] = []
  for (const [i, c] of list.entries()) {
    const o = c as Partial<Company>
    if (!o || typeof o.name !== "string" || typeof o.slug !== "string" || !["greenhouse", "lever", "ashby"].includes(String(o.ats))) {
      throw new CliError(`companies.json entry ${i + 1} needs "name", "slug" and "ats" (greenhouse|lever|ashby)`, "BAD_CONFIG")
    }
    if (!/^[A-Za-z0-9._-]+$/.test(o.slug)) throw new CliError(`companies.json entry ${i + 1}: bad slug "${o.slug}"`, "BAD_CONFIG")
    out.push({ name: o.name, ats: o.ats as Ats, slug: o.slug, tags: Array.isArray(o.tags) ? o.tags.map(String) : [] })
  }
  return out
}
