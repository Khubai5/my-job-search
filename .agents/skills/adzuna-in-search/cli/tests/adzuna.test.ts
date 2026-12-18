import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { buildSearchUrl, parseDetailId, parseDetailPage, parseSearch } from "../src/helpers.js"
import { errorCode, parseJSON, runCLI, runWithFixtures } from "./helpers.js"

const FIX = join(import.meta.dir, "fixtures")
const search = await Bun.file(join(FIX, "search.json")).json()
const detailHtml = await Bun.file(join(FIX, "detail.html")).text()
const ENV = { ADZUNA_APP_ID: "test-id", ADZUNA_API_TOKEN: "test-key" }

describe("parsing", () => {
  test("search results map to the contract shape, deduped, malformed skipped", () => {
    const { total, results } = parseSearch(search)
    expect(total).toBe(1342)
    expect(results.map((r) => r.id)).toEqual(["5012345678", "5012345679"])
    const r = results[0]
    expect(r.title).toBe("Junior Python Developer")
    expect(r.company).toBe("Acme Tech Pvt Ltd")
    expect(r.location).toBe("Bengaluru, Karnataka")
    expect(r.date).toBe("2026-12-15")
    expect(r.url).toBe("https://www.adzuna.in/details/5012345678")
    expect(r.salary).toBe("₹4,00,000 - ₹6,00,000 per year")
    expect(results[1].salary).toContain("Adzuna estimate")
  })
  test("search URL carries India market and filters", () => {
    const u = new URL(buildSearchUrl({ appId: "a", appKey: "k", query: "python", location: "Pune", jobage: 7, page: 2, perPage: 20, fullTime: true, exclude: "senior" }))
    expect(u.pathname).toBe("/v1/api/jobs/in/search/2")
    expect(u.searchParams.get("what")).toBe("python")
    expect(u.searchParams.get("where")).toBe("Pune")
    expect(u.searchParams.get("max_days_old")).toBe("7")
    expect(u.searchParams.get("full_time")).toBe("1")
    expect(u.searchParams.get("what_exclude")).toBe("senior")
  })
  test("detail id accepts ids and adzuna.in URLs only", () => {
    expect(parseDetailId("5012345678")).toBe("5012345678")
    expect(parseDetailId("https://www.adzuna.in/land/ad/5012345678?se=x")).toBe("5012345678")
    expect(() => parseDetailId("https://evil.example/details/1")).toThrow()
  })
  test("detail page reads JSON-LD", () => {
    const d = parseDetailPage(detailHtml, "5012345678")
    expect(d.company).toBe("Acme Tech Pvt Ltd")
    expect(d.location).toBe("Bengaluru, Karnataka")
    expect(d.deadline).toBe("2027-01-15")
    expect(d.description).toBe("Build APIs in Python.\n\n• 0-1 years\n• Django")
  })
})

describe("CLI", () => {
  test("missing credentials exit 1 with MISSING_CREDENTIALS", async () => {
    const r = await runCLI(["search", "-q", "python"])
    expect(r.exitCode).toBe(1)
    expect(errorCode(r)).toBe("MISSING_CREDENTIALS")
  })
  test("unknown flag is rejected", async () => {
    const r = await runCLI(["search", "--bogus", "x"], ENV)
    expect(r.exitCode).toBe(1)
    expect(errorCode(r)).toBe("UNKNOWN_FLAG")
  })
  test("switch given a value is rejected", async () => {
    const r = await runCLI(["search", "--fresher=no"], ENV)
    expect(errorCode(r)).toBe("BAD_ARG")
  })
  test("search against a saved response, --jobage re-filtered client-side", async () => {
    const { result, requests } = await runWithFixtures(
      ["search", "-q", "python", "-l", "Bengaluru", "--jobage", "30", "--fresher"],
      { "api.adzuna.com/v1/api/jobs/in/search/1": search },
      ENV,
    )
    const out = parseJSON<{ meta: { count: number; total: number }; results: { id: string }[] }>(result)
    expect(out.results.map((r) => r.id)).toEqual(["5012345678"])
    expect(out.meta.total).toBe(1342)
    expect(requests[0].url.searchParams.get("what_exclude")).toContain("senior")
  })
  test("detail honours robots.txt", async () => {
    const { result } = await runWithFixtures(
      ["detail", "5012345678"],
      { "www.adzuna.in/robots.txt": "User-agent: *\nDisallow: /details/\n", "www.adzuna.in/details/": detailHtml },
    )
    expect(errorCode(result)).toBe("ROBOTS_DISALLOWED")
  })
  test("detail reads the posting when allowed", async () => {
    const { result } = await runWithFixtures(
      ["detail", "5012345678"],
      { "www.adzuna.in/robots.txt": "User-agent: *\nDisallow: /api/\n", "www.adzuna.in/details/": detailHtml },
    )
    expect(parseJSON<{ title: string }>(result).title).toBe("Junior Python Developer")
  })
})
