// Shared plumbing for this portal CLI: flag parsing, errors, fetching with
// backoff, output hygiene and output formats. Copied verbatim into each India
// portal skill so every skill folder stays self-contained (portal-skill contract).

export function writeError(error: string, code: string): void {
  process.stderr.write(JSON.stringify({ error, code }) + "\n")
}

export class CliError extends Error {
  constructor(message: string, public code: string) {
    super(message)
  }
}

// ---------------------------------------------------------------- flags

export interface Flags {
  _: string[]
  [k: string]: string | boolean | string[]
}

export function parseFlags(argv: string[], alias: Record<string, string>): Flags {
  const flags: Flags = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith("-") && a.length > 1 && !/^-\d/.test(a)) {
      let raw = a.replace(/^-+/, "")
      let inline: string | undefined
      const eq = raw.indexOf("=")
      if (eq !== -1) {
        inline = raw.slice(eq + 1)
        raw = raw.slice(0, eq)
      }
      const key = alias[raw] ?? raw
      if (inline !== undefined) {
        flags[key] = inline
        continue
      }
      const next = argv[i + 1]
      if (next === undefined || (next.startsWith("-") && next.length > 1 && !/^-\d/.test(next))) {
        flags[key] = true
      } else {
        flags[key] = next
        i++
      }
    } else {
      ;(flags._ as string[]).push(a)
    }
  }
  return flags
}

/** Reject flags the command does not know: a discarded filter silently changes results. */
export function checkKnownFlags(flags: Flags, known: Set<string>, cmd: string): void {
  for (const key of Object.keys(flags)) {
    if (key === "_" || known.has(key)) continue
    throw new CliError(
      `unknown flag --${key} for '${cmd}' - flags are never silently ignored; see --help for the supported flags`,
      "UNKNOWN_FLAG",
    )
  }
}

export function stringFlag(flags: Flags, name: string): string | undefined {
  const v = flags[name]
  if (v === undefined) return undefined
  if (typeof v !== "string" || !v.trim()) {
    throw new CliError(`--${name} requires a non-empty value`, "BAD_ARG")
  }
  return v.trim()
}

export function boolFlag(flags: Flags, name: string): boolean {
  const v = flags[name]
  if (v === undefined) return false
  if (v !== true) throw new CliError(`--${name} is a switch and takes no value, got "${v}"`, "BAD_ARG")
  return true
}

export function intFlag(flags: Flags, name: string, min: number, max: number): number | undefined {
  const raw = flags[name]
  if (raw === undefined) return undefined
  const val = typeof raw === "string" ? Number(raw.trim()) : NaN
  if (!Number.isInteger(val) || val < min || val > max) {
    throw new CliError(`--${name} must be a whole number from ${min} to ${max}, got "${raw}"`, "BAD_ARG")
  }
  return val
}

export function formatFlag(flags: Flags, allowed: string[]): string {
  const fmt = flags.format !== undefined ? String(flags.format) : "json"
  if (!allowed.includes(fmt)) {
    throw new CliError(`--format must be one of ${allowed.join("|")}, got "${fmt}"`, "BAD_ARG")
  }
  return fmt
}

/** No stray positional arguments after the command (and its id, for detail). */
export function checkPositionals(flags: Flags, expected: number): void {
  const extra = (flags._ as string[]).slice(expected)
  if (extra.length) {
    throw new CliError(`unexpected argument "${extra[0]}" - quote multi-word values`, "BAD_ARG")
  }
}

// ---------------------------------------------------------------- fetching

export async function fetchWithBackoff(url: string, ua: string, init: RequestInit = {}): Promise<Response | null> {
  const maxRetries = 6
  let delay = 500
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const response = await fetch(url, {
      ...init,
      headers: { "User-Agent": ua, Accept: "application/json, text/html;q=0.9, */*;q=0.8", ...(init.headers ?? {}) },
      redirect: "follow",
      signal: AbortSignal.timeout(20000),
    })
    if (response.status === 429 || response.status >= 500) {
      if (attempt === maxRetries) throw new Error(`Request failed: ${response.status} ${response.statusText}`)
      const jitter = Math.floor(Math.random() * 500)
      await new Promise((r) => setTimeout(r, delay + jitter))
      delay = Math.min(delay * 2, 8000)
      continue
    }
    if (response.status === 404) return null
    if (response.status === 401 || response.status === 403) {
      throw new CliError(`Request refused: ${response.status} ${response.statusText} - check your API credentials`, "AUTH_FAILED")
    }
    if (!response.ok) throw new Error(`Request failed: ${response.status} ${response.statusText}`)
    return response
  }
  throw new Error("Request failed after max retries")
}

export async function fetchJson<T>(url: string, ua: string, init: RequestInit = {}): Promise<T | null> {
  const res = await fetchWithBackoff(url, ua, init)
  if (!res) return null
  const text = await res.text()
  try {
    return JSON.parse(text) as T
  } catch {
    throw new CliError(`expected JSON from ${new URL(url).host}, got something else`, "PARSE_FAILED")
  }
}

export function requireEnv(name: string): string {
  const v = process.env[name]
  if (!v || !v.trim()) {
    throw new CliError(`environment variable ${name} is not set - see this skill's SKILL.md "Setup" section`, "MISSING_CREDENTIALS")
  }
  return v.trim()
}

// ---------------------------------------------------------------- text hygiene

function numericEntity(cp: number): string {
  return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : ""
}

const NAMED_ENTITIES: Record<string, string> = {
  lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", amp: "&", ndash: "–", mdash: "—",
  rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", bull: "•", hellip: "…", rupee: "₹",
}

export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([a-zA-Z]+));/g, (m, dec, hex, name) =>
    dec ? numericEntity(parseInt(dec, 10)) : hex ? numericEntity(parseInt(hex, 16)) : Object.hasOwn(NAMED_ENTITIES, name) ? NAMED_ENTITIES[name] : m,
  )
}

/**
 * Characters a reader of the posting never sees but a model reading this output does
 * (controls, bidi, zero-width, BOM, variation selectors, Unicode tag characters).
 */
const INVISIBLE_CHARS =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFE00-\uFE0F\uFEFF\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/gu

export function stripInvisible<T>(value: T): T {
  if (typeof value === "string") return value.replace(INVISIBLE_CHARS, "") as T
  if (Array.isArray(value)) return value.map(stripInvisible) as T
  if (value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, stripInvisible(v)])) as T
  }
  return value
}

const ATTRS = String.raw`(?:[^>"']|"[^"]*"|'[^']*')*`
const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"])

function isHiddenTag(attrs: string): boolean {
  for (const m of attrs.matchAll(/([^\s"'=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    const name = m[1].toLowerCase()
    const value = m[2] ?? m[3] ?? m[4] ?? ""
    if (name === "hidden") return true
    if (name === "style" && /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden|mso-hide\s*:\s*all)\b/i.test(value)) return true
  }
  return false
}

/** Drop markup a browser never renders (comments, script/style/template, hidden elements). */
export function visibleHtml(html: string): string {
  const src = html
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .replace(/<(script|style|template)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, "")
  const open = new RegExp(`<([a-zA-Z][a-zA-Z0-9-]*)(\\s${ATTRS})?>`, "g")
  const kept: string[] = []
  let from = 0
  let m: RegExpExecArray | null
  while ((m = open.exec(src)) !== null) {
    if (!m[2] || !isHiddenTag(m[2])) continue
    const tag = m[1].toLowerCase()
    let end = open.lastIndex
    if (!VOID_TAGS.has(tag)) {
      const same = new RegExp(`<(/?)([a-zA-Z][a-zA-Z0-9-]*)${ATTRS}>`, "g")
      same.lastIndex = end
      end = src.length
      let depth = 1
      let s: RegExpExecArray | null
      while ((s = same.exec(src)) !== null) {
        if (s[2].toLowerCase() !== tag) continue
        if (s[1]) depth--
        else depth++
        if (depth === 0) {
          end = same.lastIndex
          break
        }
      }
    }
    kept.push(src.slice(from, m.index))
    from = end
    open.lastIndex = end
  }
  kept.push(src.slice(from))
  return kept.join("")
}

/** HTML fragment -> readable text, keeping paragraph and list breaks. */
export function htmlToText(html: string | null | undefined): string | null {
  if (!html) return null
  // Some APIs (Greenhouse) return the HTML itself entity-escaped.
  let src = html
  if (/&lt;\/?[a-z]/i.test(src) && !/<\/?[a-z]/i.test(src)) src = decodeHtmlEntities(src)
  const text = visibleHtml(src)
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\s*li\b[^>]*>/gi, "\n• ")
    .replace(/<\/\s*li\s*>/gi, "")
    .replace(/<\/\s*(p|div|h[1-6]|ul|ol|tr|section)\s*>/gi, "\n")
    .replace(new RegExp(`<${ATTRS}>`, "g"), " ")
  return decodeHtmlEntities(text)
    .replace(/[ \t\u00A0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim() || null
}

/** Collapse to one line (titles, companies, locations). */
export function oneLine(text: string | null | undefined): string | null {
  if (text === null || text === undefined) return null
  const t = decodeHtmlEntities(String(text).replace(new RegExp(`<${ATTRS}>`, "g"), " ")).replace(/\s+/g, " ").trim()
  return t || null
}

// ---------------------------------------------------------------- dates

/** Any parseable timestamp (ISO string or epoch ms) -> YYYY-MM-DD, else null. */
export function isoDate(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined || value === "") return null
  // A string that starts with a calendar date means that date, whatever the clock
  // time or zone after it (Jooble sends zone-less local times).
  if (typeof value === "string") {
    const m = value.trim().match(/^(\d{4}-\d{2}-\d{2})(?:$|[T ])/)
    if (m) return m[1]
  }
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)
}

/** Keep results dated within `days`; a result with no date is kept (check for null). */
export function withinDays(date: string | null, days: number | undefined, now = Date.now()): boolean {
  if (days === undefined || !date) return true
  const t = Date.parse(date)
  if (Number.isNaN(t)) return true
  return now - t <= days * 86_400_000 + 86_400_000 // inclusive of the whole oldest day
}

// ---------------------------------------------------------------- output

export interface BaseResult {
  id: string
  title: string | null
  company: string | null
  location: string | null
  date: string | null
  url: string | null
  [k: string]: unknown
}

function cell(v: unknown, n: number): string {
  const s = v === null || v === undefined || v === "" ? "—" : String(v)
  return (s.length > n ? s.slice(0, n - 1) + "…" : s).padEnd(n)
}

export function writeResults(
  results: BaseResult[],
  meta: Record<string, unknown>,
  format: string,
): void {
  const clean = stripInvisible(results)
  if (format === "table") {
    if (!clean.length) {
      process.stdout.write("No results.\n")
      return
    }
    const header = `${cell("ID", 24)} ${cell("TITLE", 40)} ${cell("COMPANY", 24)} ${cell("LOCATION", 22)} DATE`
    const rows = clean.map((r) => `${cell(r.id, 24)} ${cell(r.title, 40)} ${cell(r.company, 24)} ${cell(r.location, 22)} ${r.date ?? "—"}`)
    process.stdout.write([header, "-".repeat(header.length), ...rows].join("\n") + "\n")
  } else if (format === "plain") {
    process.stdout.write(
      (clean.length
        ? clean.map((r) => `${r.title ?? "—"}\n  ${r.company ?? "—"} · ${r.location ?? "—"} · ${r.date ?? "—"}\n  id: ${r.id}\n  ${r.url ?? "—"}`).join("\n\n")
        : "No results.") + "\n",
    )
  } else {
    process.stdout.write(JSON.stringify({ meta: stripInvisible(meta), results: clean }, null, 2) + "\n")
  }
}

export function writeDetail(detail: BaseResult & { description?: string | null }, format: string): void {
  const d = stripInvisible(detail)
  if (format === "plain") {
    const lines = [
      d.title ?? "—",
      `${d.company ?? "—"} · ${d.location ?? "—"} · ${d.date ?? "—"}`,
      `id: ${d.id}`,
      `url: ${d.url ?? "—"}`,
    ]
    for (const [k, v] of Object.entries(d)) {
      if (["id", "title", "company", "location", "date", "url", "description"].includes(k)) continue
      if (v !== null && v !== undefined && v !== "") lines.push(`${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`)
    }
    lines.push("", d.description ?? "(no description)")
    process.stdout.write(lines.join("\n") + "\n")
  } else {
    process.stdout.write(JSON.stringify(d, null, 2) + "\n")
  }
}

/** Run main, mapping errors to the contract's stderr JSON + exit 1. */
export function run(main: () => Promise<number>): void {
  main()
    .then((code) => process.exit(code))
    .catch((e) => {
      if (e instanceof CliError) writeError(e.message, e.code)
      else writeError(e instanceof Error ? e.message : String(e), "INTERNAL_ERROR")
      process.exit(1)
    })
}

// ---------------------------------------------------------------- robots.txt

function robotsPatternToRegex(p: string): RegExp {
  const anchored = p.endsWith("$")
  const body = (anchored ? p.slice(0, -1) : p).replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")
  return new RegExp("^" + body + (anchored ? "$" : ""))
}

/**
 * Whether robots.txt lets `agentToken` fetch `path` (path + query). The group naming
 * the token wins over `*`; within a group the longest matching rule wins, Allow on a tie.
 */
export function robotsAllows(robotsTxt: string, agentToken: string, path: string): boolean {
  const groups: { agents: string[]; rules: { allow: boolean; pattern: string }[] }[] = []
  let current: (typeof groups)[number] | null = null
  let lastWasAgent = false
  for (const rawLine of robotsTxt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, "").trim()
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/)
    if (!m) continue
    const field = m[1].toLowerCase()
    const value = m[2].trim()
    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] }
        groups.push(current)
      }
      current.agents.push(value.toLowerCase())
      lastWasAgent = true
    } else if ((field === "allow" || field === "disallow") && current) {
      if (value) current.rules.push({ allow: field === "allow", pattern: value })
      lastWasAgent = false
    } else {
      lastWasAgent = false
    }
  }
  const token = agentToken.toLowerCase()
  const named = groups.filter((g) => g.agents.some((a) => a !== "*" && token.includes(a)))
  const chosen = named.length ? named : groups.filter((g) => g.agents.includes("*"))
  let best: { allow: boolean; len: number } | null = null
  for (const g of chosen) {
    for (const r of g.rules) {
      if (!robotsPatternToRegex(r.pattern).test(path)) continue
      const len = r.pattern.length
      if (!best || len > best.len || (len === best.len && r.allow)) best = { allow: r.allow, len }
    }
  }
  return best ? best.allow : true
}

/** Fetch the host's robots.txt and refuse the URL if it is disallowed. A missing robots.txt allows. */
export async function assertRobotsAllowed(url: string, ua: string, agentToken: string): Promise<void> {
  const u = new URL(url)
  let res: Response | null
  try {
    res = await fetchWithBackoff(`${u.origin}/robots.txt`, ua, { headers: { Accept: "text/plain" } })
  } catch (e) {
    // A 401/403 on robots.txt itself means "no rules published" (RFC 9309 treats 4xx as allow-all).
    if (e instanceof CliError && e.code === "AUTH_FAILED") return
    throw e
  }
  if (!res) return
  const txt = await res.text()
  if (!robotsAllows(txt, agentToken, u.pathname + u.search)) {
    throw new CliError(`${u.host}/robots.txt disallows ${u.pathname} for this tool - open the link in your browser instead`, "ROBOTS_DISALLOWED")
  }
}
