import { detailUnavailable } from "../helpers.js"

import { CliError } from "../common.js"

import type { Flags } from "../common.js"

export async function runDetail(flags: Flags): Promise<number> {
  if (!flags._[1]) throw new CliError("detail requires an <id|url>", "NO_ID")
  detailUnavailable()

return 1
}
