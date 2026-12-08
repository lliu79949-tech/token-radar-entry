# token-radar-entry

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/lliu79949-tech/token-radar-entry/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/lliu79949-tech/token-radar-entry/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

**Token Launch Radar** — a dark-terminal dashboard that ranks 180 pre-token protocols by implied
token value and gives each one a concrete, costed farm plan. Built entirely from the sealed
DefiLlama snapshot: no outside data, no hardcoded names, no network at render time.

## The model

```
implied = TVL × category multiple × momentum × tenure × breadth × (1 − risk/420)
```

- **Category multiple** — the median market-cap / TVL of same-category protocols whose token
  already trades in the snapshot (ratios clipped to 0.004–1.5×), shrunk toward the global
  median with weight n/(n+10) so one mania print cannot price a whole category.
- **Momentum** — 7-day TVL change through a bounded tanh curve (0.74–1.24×).
- **Tenure** — time running while recording no token (0.82× newborn → ~1.16× overdue).
- **Breadth** — +1.8% per extra chain, capped at six.
- **Risk** — 0–100 from TVL volatility, youth, single-chain concentration and size;
  discounts value by risk/420.

The board covers all 40 house-watchlist protocols plus 140 early finds the watchlist leaves
out. Wrapped/staked/bridged products, exchange balance sheets and versioned re-deploys are
excluded; the 416 live-token protocols appear only as pricing comps, never as rows.

## The dashboard

- **Board** — sortable, searchable, filterable by category and tier (watchlist / early finds),
  with signal bars, momentum bars, risk badges and farm cost → estimated reward per row;
  category implied-value bars, 7-day movers and coverage donut in the rail.
- **Detail** — per-protocol value waterfall showing every factor, a six-step farm plan with
  deposit size, gas budget, cadence and exit rules, airdrop scenarios at $1K/$10K/$50K,
  a plain-language risk read, and category peers.
- **Method** — the formula, the comp table behind every multiple, and the model's limits.

Farm plans are category playbooks (lending, DEXs, RWA, risk curators, derivatives, CDPs…)
sized by TVL tier, with reward scenarios modelled as a 5% community pool split across a
modelled eligible-wallet count (800 + TVL/$500K, capped at 25,000), sublinear in deposit,
after a 0.6 dilution haircut — sizing guidance, never a promise. Implied value is this board's own
claim about what a token would be worth if the record stayed as it is; it does not predict
whether or when any protocol launches one.

## Run it

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
# then open out/dashboard/index.html in a browser
```

Node 22+, standard library only. Writes `board.json` (180 ranked rows), `data.js`, the
dashboard, screenshots and `dossier.json` — byte-identical across runs.

---

<sub>Entered on [make.fun](https://make.fun/?ref=lin-4&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
