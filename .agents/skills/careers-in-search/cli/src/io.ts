import { join } from "node:path"

import { existsSync, readFileSync } from "node:fs"

import { UA, boardUrl, parseBoard, validateCompanies, type Company, type Posting } from "./helpers.js"

import { CliError, fetchJson } from "./common.js"

const DEFAULT_COMPANIES = join(import.meta.dir, "..", "..", "companies.json")

export function loadCompanies(path: string | undefined): Company[] {
  const p = path ?? DEFAULT_COMPANIES
  if (!existsSync(p)) throw new CliError(`company list not found at ${p}`, "BAD_CONFIG")
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(p, "utf8"))
  } catch {
    throw new CliError(`${p} is not valid JSON`, "BAD_CONFIG")
  }
  return validateCompanies(raw)
}

export interface BoardResult {
  company: Company
  postings: Posting[]
  error: string | null
  missing: boolean
}

export async function fetchBoard(c: Company, india = true): Promise<BoardResult> {
  try {
    const json = await fetchJson<unknown>(boardUrl(c), UA)
    if (json === null) return { company: c, postings: [], error: "board not found (404) - check the slug", missing: true }
    return { company: c, postings: parseBoard(json, c, india), error: null, missing: false }
  } catch (e) {
    return { company: c, postings: [], error: e instanceof Error ? e.message : String(e), missing: false }
  }
}

/** Fetch boards a few at a time: one request per company, never a crawl. */
export async function fetchBoards(list: Company[], india = true, concurrency = 6): Promise<BoardResult[]> {
  const out: BoardResult[] = new Array(list.length)
  let next = 0
  const worker = async () => {
    while (next < list.length) {
      const i = next++
      out[i] = await fetchBoard(list[i], india)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, worker))
  return out
}

