import { parseId } from "../helpers.js"

import { checkPositionals, CliError, formatFlag, stringFlag, writeDetail } from "../common.js"

import { fetchBoard, loadCompanies } from "../io.js"
import type { Flags } from "../common.js"

export async function runDetail(flags: Flags): Promise<number> {
const companies = loadCompanies(stringFlag(flags, "companies"))

  const raw = flags._[1]
  if (!raw) throw new CliError("detail requires an <id> as printed by search", "NO_ID")
  checkPositionals(flags, 2)
  const format = formatFlag(flags, ["json", "plain"])
  const { ats, slug, jobId } = parseId(raw)
  const company = companies.find((c) => c.ats === ats && c.slug === slug) ?? { name: slug, ats, slug }
  // Re-read the board (one request) rather than a per-job endpoint: identical shape
  // for all three ATSs, and the posting's absence means it has closed.
  const board = await fetchBoard(company, false)
  if (board.missing) throw new CliError(`board ${ats}:${slug} not found`, "NOT_FOUND")
  if (board.error) throw new CliError(board.error, "DETAIL_FAILED")
  const posting = board.postings.find((p) => p.id === `${ats}:${slug}:${jobId}`)
  if (!posting) throw new CliError(`posting ${raw} is no longer on ${company.name}'s board (closed or filled)`, "NOT_FOUND")
  writeDetail({ ...posting, isActive: true }, format)
  return 0

}
