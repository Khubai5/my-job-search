import { checkPositionals, formatFlag, stringFlag, stripInvisible } from "../common.js"

import { fetchBoards, loadCompanies } from "../io.js"
import type { Flags } from "../common.js"

export async function runCheck(flags: Flags): Promise<number> {
const companies = loadCompanies(stringFlag(flags, "companies"))

  checkPositionals(flags, 1)
  const format = formatFlag(flags, ["json", "table"])
  const boards = await fetchBoards(companies, true)
  const rows = boards.map((b) => ({
    company: b.company.name, ats: b.company.ats, slug: b.company.slug,
    ok: !b.error, indiaOpenings: b.error ? null : b.postings.length, error: b.error,
  }))
  if (format === "table") {
    for (const r of rows) {
      process.stdout.write(`${r.ok ? "ok  " : "FAIL"} ${r.company.padEnd(22)} ${r.ats.padEnd(10)} ${r.slug.padEnd(30)} ${r.ok ? `${r.indiaOpenings} India openings` : r.error}\n`)
    }
  } else {
    process.stdout.write(JSON.stringify(stripInvisible({ boards: rows }), null, 2) + "\n")
  }
  return 0

}
