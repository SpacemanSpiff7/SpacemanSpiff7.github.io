# SL Cut play counter

A small Cloudflare Worker that counts plays of The SL Cut. The page sends one
cookie-free `POST https://simonelongo.com/count` per play event.

## What it stores

One row per UTC day, event, mission and country, with a running count:

| column | value |
|--------|-------|
| day | UTC date, `YYYY-MM-DD` |
| event | `new`, `resume` or `mission` |
| mission | known mission id, `(other)` for any other id, or empty for non-mission events |
| country | two letters, or `ZZ` when unknown |
| n | how many |

It does not store or log an IP address, user agent, referrer, cookie, visitor id,
or any time finer than the day. The visitor's address is passed to Cloudflare's
rate limiter as a key and nowhere else. Extra fields in a request are ignored.
Workers Logs are switched off in `wrangler.toml` (Cloudflare turns them on by
default for new Workers).

## Contract

`POST /count`, JSON text body of at most 200 bytes, any Content-Type:

- `e`: `new`, `resume` or `mission` (required)
- `m`: mission id, required for `mission` only; `^[a-z0-9]+(-[a-z0-9]+)*$`, 40 characters at most
- `c`: `1` if the visitor accepted the analytics banner
- `h`: `1` if this re-sends play from before the visitor accepted

Checks run in this order: wrong path 404, not POST 405 (`Allow: POST`), `Origin`
not `https://simonelongo.com` 403, `Sec-Fetch-Site` present and not `same-origin`
403, rate limited 429, body over 200 bytes 413, bad JSON or fields 400.
Responses have no body or cookie and are `Cache-Control: no-store`:
204 counted, 202 valid but deliberately not counted (see below), 503 database write failed.

## When a play is counted

- Opt-in regions: counted only when `c` is 1 (held or not).
- Everywhere else: counted unless `h` is 1, because the first send was already counted.
- Unknown country (`ZZ`) is treated as opt-in.
- Mission ids: the Worker knows the story missions (`MISSIONS` in `src/counter.js`: `delicate`, `dirty-money`).
  Any other well-formed id is still counted, together, as `(other)`, so junk ids cannot grow the table.
  When the game gains a story mission, add its id to `MISSIONS` and redeploy; until then its
  completions show as `(other)` and nothing is lost.

Opt-in regions: AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT
RO SK SI ES SE, IS LI NO, GB, AX GF GP MQ RE YT MF, GI JE GG IM, and ZZ.

## First deploy (owner, once)

Run these from this folder. Needs Node and a Cloudflare account that has the
`simonelongo.com` zone.

```
npx wrangler login
npm run deploy
npx wrangler d1 execute DB --remote --file schema.sql
```

The first `npm run deploy` creates the D1 database for the `DB` binding and
writes its `database_id` into `wrangler.toml`. Commit that change. (If it does
not, run `npx wrangler d1 create slcut-plays`, then paste the printed
`database_id` under `database_name` in `wrangler.toml`.) Until the schema
command has run, the Worker answers 503.

Two things in `wrangler.toml` could not be confirmed from Cloudflare's docs when
this was written (2026-12-24), so check them on the first deploy:

- The rate limiter (`[[ratelimits]]`) needs wrangler 4.36.0 or later, and the docs
  do not say whether it is included in the free plan. If the deploy refuses that
  block, delete it and deploy again: the Worker skips the limit when the binding
  is absent, and every other check still applies.
- A database created automatically may be given a name with the Worker's name in
  front. The `report` script uses the binding name `DB`, so it works either way.

The Worker has been tested in Node against a real SQLite database and driven by the
real game page in Chrome, but as of 2026-12-24 it has never run under Cloudflare's own
runtime. Before the first deploy, `npx wrangler deploy --dry-run` checks
`wrangler.toml` and the bundle without publishing anything, and `npx wrangler dev`
runs it locally. After the deploy, follow "Checking after a deploy" in
`docs/analytics-reporting.md`.

The page side must go live after the Worker, never before: until the Worker
answers, the static host answers `POST /count` with 405.

## Reading the numbers

```
npm run report
```

Prints weekly totals (weeks start Monday, last 8 weeks) by event and mission,
then totals by country for the last 28 days. `ZZ` is unknown country. Counts are
plays, not people: the same visitor playing twice counts twice, and visitors in
opt-in regions who decline are not counted at all.

## Tests

```
npm test
```

Uses `node:test` and `node:sqlite`; no packages and no Cloudflare account needed.
