# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/dalimenahoy-beep/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/dalimenahoy-beep/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar for make.fun's **token-radar-01** bounty ("Build the best token launch
radar"), entered under the make.fun account **@afakush**.

It reads the competition's sealed snapshot of the DefiLlama protocol universe (758 protocols),
finds every protocol that still records no token and is not a wrapped, staked or bridged
product of a token that already trades, and ranks them by **expected launch value**: what a
launch would be worth, weighted by how launch-ready the protocol's record looks. Each row
carries a costed farm plan graded FARM / MARGINAL / SKIP. The snapshot's 40-protocol watchlist
is the floor, never the ceiling: the board ranks 198 protocols, and the output accounts for
all 758 exactly once (416 record a token, 342 pre-token, 144 of those excluded as products of
traded tokens, 198 ranked).

## Run it

```
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

`main.ts` (Node 22, standard library only, ~0.7s, deterministic — folds hash by slug and the
bootstrap is seeded) writes into the output directory:

- `board.json` — the ranked board: rank, expected value (as `implied_value_usd`), launch
  value, launch odds, bootstrap rank band, farm verdict and farm steps for every row;
- `data.js` — the same dataset in the compact form the dashboard renders;
- `dashboard/` — the static page (board, per-protocol detail view, filters incl. verdict,
  the live-token calibration set, and a model page with the validation evidence and a live
  sandbox); it renders with no network;
- `screenshots/` — the board, a detail view and a filtered view;
- `dossier.json` — written last, with the vendored `vendor/makefun-board.ts` library.

## The model (v2)

Two fitted models replace v1's category-median multiple; no name is special-cased and every
input is one of the snapshot's own fields. See `lib/model.ts` for the full statement.

- **Launch value** — a log-log size curve fitted on the 128 live protocols that record a
  market cap: `log10(mcap) = 3.1148 + 0.5128·log10(TVL) + category offset`, offsets shrunk
  toward zero by sample size, times bounded growth (7-day TVL change) and maturity terms.
  Held-out evidence, computed at run time: 5-fold CV median error **0.585 log10** (about
  ×3.8; RMSE 0.933, 44.5% within 3×), walk-forward (fit oldest 70% of launches by listing
  date, test newest 30%) median **0.511 log10**. The v1 category-median rule on the identical
  folds: 0.731 log10, 32.0% within 3×.
- **Launch odds** — logistic regression for "records a token" over the 442 non-product
  protocols (size, age, age-unknown, chain reach, growth, category launched share computed
  fold-safely). Held-out **AUC 0.789**, **Brier 0.185** against 0.247 for the base rate.
  Odds are launch-readiness — resemblance to launched peers — not a forecast of issuance.
- **Expected value** = launch value × odds; the board ranks by it. A parametric bootstrap
  (300 reps, seeded) perturbs each row by the value model's held-out error and reports a
  10–90% rank band per row.
- **Farm verdict** — each plan is costed end to end: capital by TVL tier, gas per transaction
  on its chain, weekly follow-ups over the hold, hours of effort, capital opportunity cost,
  against an explicit allocation-share assumption (qualifying farmers commit 10% of TVL and
  split expected value pro-rata, one wallet capped at 0.05%). FARM ≥ $20/hour net,
  MARGINAL ≥ $4/hour, else SKIP. Current split: 99 FARM / 49 MARGINAL / 50 SKIP.

An expected value is this radar's own model claim about what a launch would be worth if the
protocol's record stayed as it is. It is not a prediction that a token will be issued.

## Layout

- `main.ts` — the program.
- `lib/model.ts` — snapshot parsing, both fitted models and their validation, board
  membership and accounting, costed farm verdicts and plans, gate self-checks.
- `vendor/makefun-board.ts` — the kit's dossier library, byte for byte.
- `dashboard/` — `index.html`, `app.css`, `app.js`: the page, no framework, no network.
  A link may carry the opening view (`?verdict=FARM&set=watchlist&sort=odds`).
- `screenshots/` — three captures of the page.
- `.makefun/owner.json` — the repository claim file naming the entrant account's wallet.

## License

MIT — see `LICENSE`.

---
<sub>Entered on [make.fun](https://make.fun/?ref=fgm20ny4&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
