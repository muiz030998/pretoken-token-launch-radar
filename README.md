# PRETOKEN — what a launch would be worth, and how to farm it

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/muiz030998/pretoken-token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/muiz030998/pretoken-token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar for make.fun's **Build the best token launch radar**
bounty, built on one refusal: **a flat multiple is a lie.** `TVL × 0.25`
pretends a risk curator stewarding other people's vaults, a permissioned RWA
issuer and a perps exchange all turn a dollar of TVL into token value at the
same rate. The sealed snapshot disproves that itself — it carries 119
protocols whose token already trades, with both TVL and market cap, at a
median of **0.246x** and a 25th–75th percentile spread wide enough to
reprice any board that ignores it.

So the multiple is measured, and everything after it is a named factor
printed on the page.

## What it does

From 758 protocols in the sealed DefiLlama snapshot (2026-11-14):

- **40/40 house watchlist covered**, plus **138 early protocols** below the
  $50M floor that pass the same strict screen: no token, no ticker, no market
  cap recorded; not a bridge, liquid-staking wrapper, restaked-BTC product,
  exchange product or versioned pool.
- **19 above-floor absences stay absent.** They clear $50M, record no token
  and are still not on the watchlist — and the snapshot has no
  `parentProtocol` field, so their absence is the evidence. They are named in
  Method rather than ranked on a guess.
- Every row gets an implied launch value, a bear/bull dispersion band, a
  separate 0–100 launch signal, structural risk flags, and a seven-step farm
  plan with costs, times and an exit rule.

## The model (`lib/model.ts`)

```
implied = TVL
  × peer multiple   median mcap/TVL of live tokens in the category, log-space,
                    winsorised [0.005, 6], shrunk to the global median by n/(n+6)
  × capture         how much reported TVL is this protocol's own fee base
                    (risk curators 0.32, allocators 0.52, RWA 0.58, … printed in full)
  × momentum        7-day TVL change winsorised to ±35%, damped 0.62 in logs —
                    this snapshot contains a +4,448% week; it does not buy rank
  × survival        0.72 + 0.28(1 − e^(−age/540d))
  × reach           +1.5% per extra chain, capped at nine
  × evidence        1.00 watchlist · 0.88 below the floor
```

**Value and likelihood are separate numbers.** Implied value answers "what if
it launches"; the signal (size, launch-age bell around eighteen months,
momentum, reach, category token propensity, evidence) answers "does it look
like it will". Blending them hides both, so the board sorts by either.

Thin peer sets cannot print narrow bands: under four peers, the bear/bull
band borrows the global dispersion. A band is peer dispersion, never a
confidence interval.

### Where it can be wrong

TVL is the only size in the snapshot; fees would be better. A high-TVL,
zero-revenue protocol is overvalued here and a perps venue with modest TVL
and enormous volume is undervalued. The capture table is judgement, stated
so it can be argued with. DefiLlama recording no token is evidence, not
proof. Most rows will never pay anyone, and the dashboard says so on the
board, on every detail page and in the calculator, whose most likely single
outcome is printed as **$0**.

## The dashboard (`dashboard/`, no framework, no network)

Board with search, category, chain, evidence tier, TVL and signal sliders,
seven sort orders, filter chips and CSV export of the current view; a log-log
launch-window scatter you can click; a detail page per protocol with the
valuation bridge line by line and a running total, "what could make this
worth zero" flags, the priced plan, same-category neighbours and a scenario
calculator whose assumptions belong to the reader; a Live peers view showing
exactly where every multiple came from; and Method & receipts. Pin up to
three protocols to compare. Deep links: `?slug=veda`, `?tier=early&chain=Solana`,
`?view=method`. System fonts only, works from `file://`, printable.

Farm plans are category-specific — two-sided lending at 25% LTV, maker orders
on perps, minting rather than buying a CDP dollar, KYC checks before RWA,
unbonding periods before restaking — priced by chain gas and position size,
one genuine wallet, distinct active days, and step 7 is always an exit rule
decided before depositing.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
# then open out/dashboard/index.html
```

Node 22.18+, standard library only, deterministic bytes, no network. In the
grader it reads `/input/snapshot.json` and writes `/output/board.json`,
`data.js`, `dashboard/`, `screenshots/` and `dossier.json` (via the kit's
vendored `vendor/makefun-board.ts`, byte for byte). The gate's rules are
checked in `boardIssue()` before a byte is written.

**Dynamic by construction:** re-running on a newer snapshot re-measures the
peers, re-screens the universe and re-ranks the board with no code change.
That is how it finds launches that do not exist yet, early — a protocol
crossing $5M TVL with no token appears on the early board the same run, priced
by whatever its category trades at that day.

## Layout

```
main.ts                  entrypoint: snapshot in, board + dashboard + dossier out
lib/model.ts             screening, peer multiples, valuation, signal, flags, farm plans
vendor/makefun-board.ts  the kit's dossier library, unmodified
dashboard/               index.html, app.css, app.js — under 64 KB, offline
screenshots/             board, Veda detail, early-Solana filtered view (1440×900)
```

MIT. Not financial advice. Implied value is this model's claim, not
DefiLlama's and not make.fun's.
