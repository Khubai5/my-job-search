# careers-in-search CLI

Zero-runtime-dependency Bun CLI behind the `careers-in-search` skill. See `../SKILL.md` for
usage and `../url-reference.md` for the endpoints.

```bash
bun install          # dev types only
bun run typecheck
bun run test         # offline: fixtures + a local server, never the live portal
```

`src/common.ts` is shared verbatim across the India portal skills (adzuna-in-search,
jooble-in-search, careers-in-search). Each skill keeps its own copy so its folder stays
self-contained; change it in one, copy it to the others.
