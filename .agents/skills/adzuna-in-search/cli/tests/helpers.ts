import { join } from "node:path"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"

const CLI_PATH = join(import.meta.dir, "../src/cli.ts")
const NO_NETWORK = join(import.meta.dir, "no-network.ts")

export interface CLIResult {
  stdout: string
  stderr: string
  exitCode: number
}

export async function runCLI(args: string[], env: Record<string, string> = {}, preload = NO_NETWORK): Promise<CLIResult> {
  const proc = Bun.spawn(["bun", "run", "--preload", preload, CLI_PATH, ...args], {
    stdout: "pipe",
    stderr: "pipe",
    env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", ...env },
  })
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])
  return { stdout: stdout.trim(), stderr: stderr.trim(), exitCode }
}

export interface Seen {
  url: URL
  method: string
  body: string
}

/**
 * Run the real CLI against saved responses. `routes` maps "host/path-prefix" to a
 * fixture body (object -> JSON, string -> as-is, null -> 404). Requests to any other
 * host fail, so a test can never reach a live portal.
 */
export async function runWithFixtures(
  args: string[],
  routes: Record<string, unknown>,
  env: Record<string, string> = {},
): Promise<{ result: CLIResult; requests: Seen[] }> {
  const requests: Seen[] = []
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const u = new URL(req.url)
      const realHost = req.headers.get("x-real-host") ?? ""
      const real = new URL(`https://${realHost}${u.pathname}${u.search}`)
      requests.push({ url: real, method: req.method, body: await req.text() })
      const key = Object.keys(routes)
        .filter((k) => `${real.host}${real.pathname}`.startsWith(k))
        .sort((a, b) => b.length - a.length)[0]
      if (key === undefined) return new Response("no fixture", { status: 404 })
      const body = routes[key]
      if (body === null) return new Response("not found", { status: 404 })
      return typeof body === "string"
        ? new Response(body, { headers: { "content-type": "text/html" } })
        : Response.json(body)
    },
  })
  const hosts = [...new Set(Object.keys(routes).map((k) => k.split("/")[0]))]
  const dir = mkdtempSync(join(tmpdir(), "portal-fixture-"))
  const preload = join(dir, "fetch.ts")
  writeFileSync(
    preload,
    `
    const originalFetch = globalThis.fetch;
    const hosts = ${JSON.stringify(hosts)};
    globalThis.fetch = (input, init = {}) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.protocol !== "https:" || !hosts.includes(url.host)) {
        throw new Error("Unexpected request to " + url.host);
      }
      const headers = new Headers(init.headers ?? {});
      headers.set("x-real-host", url.host);
      return originalFetch(${JSON.stringify(server.url.origin)} + url.pathname + url.search, { ...init, headers });
    };
  `,
  )
  try {
    return { result: await runCLI(args, env, preload), requests }
  } finally {
    server.stop(true)
    rmSync(dir, { recursive: true, force: true })
  }
}

export function parseJSON<T = unknown>(result: CLIResult): T {
  if (result.exitCode !== 0) throw new Error(`CLI exited with code ${result.exitCode}. stderr: ${result.stderr}`)
  return JSON.parse(result.stdout) as T
}

export function errorCode(result: CLIResult): string | null {
  try {
    return (JSON.parse(result.stderr.split("\n").pop() ?? "") as { code?: string }).code ?? null
  } catch {
    return null
  }
}
