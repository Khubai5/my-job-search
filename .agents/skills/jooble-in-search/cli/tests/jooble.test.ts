import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { buildBody, canonicalLink, parseSearch } from "../src/helpers.js"
import { errorCode, parseJSON, runCLI, runWithFixtures } from "./helpers.js"

const search = await Bun.file(join(import.meta.dir, "fixtures", "search.json")).json()
const ENV = { JOOBLE_API_TOKEN: "test-key" }

describe("parsing", () => {
  test("results map to the contract shape", () => {
    const { total, results } = parseSearch(search)
    expect(total).toBe(873)
    expect(results.length).toBe(2)
    const r = results[0]
    expect(r.title).toBe("React Developer (Fresher)")
    expect(r.company).toBe("Gamma Labs")
    expect(r.date).toBe("2026-12-14")
    expect(r.url).toBe("https://jooble.org/desc/-1234567890123456789")
    expect(r.originalSource).toBe("naukri.com")
  })
  test("tracking parameters are stripped and only jooble.org links kept", () => {
    expect(canonicalLink("https://jooble.org/desc/1?ckey=a&pos=3")).toBe("https://jooble.org/desc/1")
    expect(canonicalLink("https://evil.example/desc/1")).toBeNull()
  })
  test("request body defaults to India and converts jobage to a date", () => {
    const b = buildBody({ page: 1, perPage: 20, jobage: 7, now: Date.parse("2026-12-18T00:00:00Z") })
    expect(b.location).toBe("India")
    expect(b.datecreatedfrom).toBe("2026-12-11")
  })
})

describe("CLI", () => {
  test("missing key exits 1 with MISSING_CREDENTIALS", async () => {
    expect(errorCode(await runCLI(["search", "-q", "react"]))).toBe("MISSING_CREDENTIALS")
  })
  test("detail is explicitly unavailable", async () => {
    expect(errorCode(await runCLI(["detail", "123"], ENV))).toBe("DETAIL_UNAVAILABLE")
  })
  test("search posts to the API and re-filters by date", async () => {
    const { result, requests } = await runWithFixtures(
      ["search", "-q", "react", "-l", "Bengaluru", "--jobage", "30"],
      { "jooble.org/api/": search },
      ENV,
    )
    const out = parseJSON<{ results: { id: string }[] }>(result)
    expect(out.results.map((r) => r.id)).toEqual(["-1234567890123456789"])
    expect(requests[0].method).toBe("POST")
    expect(JSON.parse(requests[0].body).location).toBe("Bengaluru")
    expect(result.stdout).not.toContain("test-key")
  })
})
