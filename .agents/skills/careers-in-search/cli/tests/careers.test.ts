import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { isIndiaLocation, matchesCity, matchesLevel, matchesQuery, parseAshby, parseGreenhouse, parseId, parseLever, validateCompanies } from "../src/helpers.js"
import { errorCode, parseJSON, runCLI, runWithFixtures } from "./helpers.js"

const FIX = join(import.meta.dir, "fixtures")
const gh = await Bun.file(join(FIX, "greenhouse.json")).json()
const lever = await Bun.file(join(FIX, "lever.json")).json()
const ashby = await Bun.file(join(FIX, "ashby.json")).json()
const COMPANIES = join(FIX, "companies.json")
const ROUTES = {
  "boards-api.greenhouse.io/v1/boards/acme/jobs": gh,
  "boards-api.greenhouse.io/v1/boards/gone/jobs": null,
  "api.lever.co/v0/postings/beta": lever,
  "api.ashbyhq.com/posting-api/job-board/gamma": ashby,
}
const ACME = { name: "Acme", ats: "greenhouse" as const, slug: "acme" }

describe("location and matching", () => {
  test("India detection", () => {
    expect(isIndiaLocation(["Bengaluru, India"], false)).toBe(true)
    expect(isIndiaLocation(["Gurgaon"], false)).toBe(true)
    expect(isIndiaLocation(["San Francisco, CA"], false)).toBe(false)
    expect(isIndiaLocation(["Remote", "APAC"], true)).toBe(true)
    expect(isIndiaLocation(["APAC"], false)).toBe(false)
    expect(isIndiaLocation(["Indianapolis, IN"], false)).toBe(false)
  })
  test("city aliases", () => {
    expect(matchesCity("Bangalore", "Bengaluru")).toBe(true)
    expect(matchesCity("Gurgaon", "delhi")).toBe(true)
    expect(matchesCity("Pune", "Bengaluru")).toBe(false)
  })
  test("query words must all appear; quotes make a phrase", () => {
    const p = { title: "Data Analyst Intern", description: "SQL and Python", department: null }
    expect(matchesQuery(p, "analyst intern", false)).toBe(true)
    expect(matchesQuery(p, "python", false)).toBe(false)
    expect(matchesQuery(p, "python", true)).toBe(true)
    expect(matchesQuery(p, '"intern analyst"', false)).toBe(false)
    expect(matchesQuery(p, "ai", false)).toBe(false) // no substring match inside "Data"... words only
  })
  test("levels", () => {
    expect(matchesLevel("Software Engineer - New Grad", "entry")).toBe(true)
    expect(matchesLevel("Senior Software Engineer", "entry")).toBe(false)
    expect(matchesLevel("Software Engineer III", "entry")).toBe(false)
    expect(matchesLevel("Data Analyst Intern", "intern")).toBe(true)
    expect(matchesLevel("Backend Engineer I", "entry")).toBe(true)
  })
})

describe("board parsers", () => {
  test("greenhouse keeps India + APAC-remote, decodes and hides hidden text", () => {
    const r = parseGreenhouse(gh, ACME)
    expect(r.map((p) => p.id)).toEqual(["greenhouse:acme:7001", "greenhouse:acme:7002", "greenhouse:acme:7004"])
    expect(r[0].date).toBe("2026-12-10")
    expect(r[0].description).toBe("Work on Python services.")
    expect(r[0].department).toBe("Engineering")
  })
  test("lever", () => {
    const r = parseLever(lever, { name: "Beta", ats: "lever", slug: "beta" })
    expect(r.length).toBe(2)
    expect(r[0].date).toBe("2025-12-16")
    expect(r[0].description).toContain("• Go or Java")
    expect(r[0].employmentType).toBe("Full-time")
  })
  test("ashby skips unlisted roles and joins locations", () => {
    const r = parseAshby(ashby, { name: "Gamma", ats: "ashby", slug: "gamma" })
    expect(r.length).toBe(1)
    expect(r[0].location).toBe("Bengaluru; Mumbai")
  })
  test("ids round-trip and reject junk", () => {
    expect(parseId("lever:beta:a1b2c3d4-0000-1111-2222-333344445555").slug).toBe("beta")
    expect(() => parseId("../../etc")).toThrow()
  })
  test("company list validation", () => {
    expect(() => validateCompanies({ companies: [{ name: "x", ats: "workday", slug: "x" }] })).toThrow()
    expect(() => validateCompanies({ companies: [{ name: "x", ats: "lever", slug: "../x" }] })).toThrow()
  })
})

describe("CLI", () => {
  test("search merges boards, filters level and reports failed boards", async () => {
    const { result } = await runWithFixtures(["search", "-q", "engineer", "--level", "entry", "--companies", COMPANIES], ROUTES)
    const out = parseJSON<{ meta: { boardsFailed: { slug: string }[]; total: number }; results: { id: string; title: string }[] }>(result)
    expect(out.results.map((r) => r.id)).toEqual(["greenhouse:acme:7001", "lever:beta:a1b2c3d4-0000-1111-2222-333344445555"])
    expect(out.meta.boardsFailed.map((b) => b.slug)).toEqual(["gone"])
  })
  test("intern search across all boards, newest first", async () => {
    const { result } = await runWithFixtures(["search", "--level", "intern", "--companies", COMPANIES], ROUTES)
    const out = parseJSON<{ results: { id: string }[] }>(result)
    expect(out.results.map((r) => r.id)).toEqual(["ashby:gamma:9b1e0c2a-aaaa-bbbb-cccc-111122223333", "greenhouse:acme:7004"])
  })
  test("--location narrows to a city", async () => {
    const { result } = await runWithFixtures(["search", "-l", "Bengaluru", "--companies", COMPANIES], ROUTES)
    const ids = parseJSON<{ results: { id: string }[] }>(result).results.map((r) => r.id)
    expect(ids).toContain("greenhouse:acme:7002")
    expect(ids).not.toContain("lever:beta:a1b2c3d4-0000-1111-2222-333344445555")
  })
  test("detail returns the full description", async () => {
    const { result } = await runWithFixtures(["detail", "greenhouse:acme:7001", "--companies", COMPANIES], ROUTES)
    const d = parseJSON<{ description: string; isActive: boolean }>(result)
    expect(d.description).toBe("Work on Python services.")
    expect(d.isActive).toBe(true)
  })
  test("detail of a closed posting is NOT_FOUND", async () => {
    const { result } = await runWithFixtures(["detail", "greenhouse:acme:9999", "--companies", COMPANIES], ROUTES)
    expect(errorCode(result)).toBe("NOT_FOUND")
  })
  test("check lists failing boards", async () => {
    const { result } = await runWithFixtures(["check", "--companies", COMPANIES], ROUTES)
    const rows = parseJSON<{ boards: { slug: string; ok: boolean }[] }>(result).boards
    expect(rows.find((b) => b.slug === "gone")?.ok).toBe(false)
    expect(rows.filter((b) => b.ok).length).toBe(3)
  })
  test("unknown flag and bad level are rejected", async () => {
    expect(errorCode(await runCLI(["search", "--bogus", "--companies", COMPANIES]))).toBe("UNKNOWN_FLAG")
    expect(errorCode(await runCLI(["search", "--level", "senior", "--companies", COMPANIES]))).toBe("BAD_ARG")
  })
  test("bundled companies.json is valid", async () => {
    const raw = await Bun.file(join(import.meta.dir, "..", "..", "companies.json")).json()
    expect(validateCompanies(raw).length).toBeGreaterThan(10)
  })
})
