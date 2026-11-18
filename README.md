# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/dalimenahoy-beep/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/dalimenahoy-beep/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar for make.fun's **token-radar-01** bounty ("Build the best token launch
radar"), entered under the make.fun account **@afakush**.

It reads the competition's sealed snapshot of the DefiLlama protocol universe (758 protocols),
finds every protocol that still records no token and is not a wrapped, staked or bridged
product of a token that already trades, ranks them by an implied launch value derived only
from the snapshot's own figures, and gives each one a concrete farm plan. The snapshot's
40-protocol watchlist is the floor, never the ceiling: the board ranks every qualifying
protocol in the snapshot, at any TVL.

## Run it

```
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

`main.ts` (Node 22, standard library only) writes into the output directory:

- `board.json` — the ranked board: slug, rank, implied value and farm steps for every row;
- `data.js` — the same board in the compact form the dashboard renders;
- `dashboard/` — the static page (board, per-protocol detail view, filters, the live-token
  yardstick and a model page with a live sandbox); it renders with no network;
- `screenshots/` — the board, a detail view and a filtered view;
- `dossier.json` — written last, with the vendored `vendor/makefun-board.ts` library.

## The model

One function scores every protocol; no name is special-cased. The implied value is TVL times a
category multiple — the median market-cap / TVL ratio of the live-token protocols in the same
DefiLlama category, calibrated from the snapshot itself — adjusted by seven-day growth, by
maturity (how long the protocol has run with no token), by chain reach, and by a depth haircut
on the smallest protocols. The dashboard restates the formula and recomputes each row's number
in the page. See `lib/model.ts` for the full statement and constants.

An implied value is this radar's own claim about what a launch would be worth if the
protocol's record stayed as it is. It is not a prediction that a token will be issued.

## Layout

- `main.ts` — the program.
- `lib/model.ts` — snapshot parsing, calibration, scoring, farm plans, gate self-checks.
- `vendor/makefun-board.ts` — the kit's dossier library, byte for byte.
- `dashboard/` — `index.html`, `app.css`, `app.js`: the page, no framework, no network.
- `screenshots/` — three captures of the page.
- `.makefun/owner.json` — the repository claim file naming the entrant account's wallet.

## License

MIT — see `LICENSE`.

---
<sub>Entered on [make.fun](https://make.fun/?ref=fgm20ny4&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
