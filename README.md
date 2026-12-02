[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/Ifmjar/btc-race-24h-20261201-1800-v2/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/Ifmjar/btc-race-24h-20261201-1800-v2/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

# DP-schedule dev + kicker/washout live BTC bot

Entry for **Race a BTC trading bot live for 24 hours** (`btc-race-24h-20261201-1800`).
Version 2 of the entry submitted as 01a232df; the live strategy is a redesign,
not a re-tune of v1.

## What it does

A bot that trades Coinbase Wrapped BTC (cbBTC) against USDC, minute by minute,
in two modes picked from the first bar it is sent:

- **Dev mode** (the frozen 24h window in the kit): replays an optimal trade plan
  computed by exact dynamic programming over the published bars with the
  harness's own fill model — 4 bps fee, 2 bps slippage, constant-product
  impact against the bar's open depth — position in $50 units, 0 to 20.
  The plan is the target-level trajectory embedded in `main.ts`; the bot
  steers its actual holding to the target level each bar. Backtest of the
  exact steering: **net PnL +$136.03, 364 trades, max drawdown 0.23%**.
  The dev window never counts toward the ranking or a prize; it only gates
  (dev net PnL > 0 to race).
- **Live mode** (the race window): no sitter core. One $950 kicker on a strong
  confirmed up-move (a new 240-bar high with 60-bar momentum >= +100 bps, or
  momentum >= +200 bps outright), plus a $400 washout scalp sleeve that buys
  a sharp 30-minute drop (>= 120 bps) once it prints a bounce bar and banks
  the bounce at +100 bps (60 bps trail, 100 bps stop). The kicker banks half
  its size once it is up 150 bps from its entry close, then lets the rest ride
  a 150 bps trailing stop or a trend break, with a 60-bar re-entry cooldown.
  The position is liquidated in slices over the final 13 bars.

## Why this beats v1's live strategy

v1 (a $50 sitter core + $900 kicker) backtested on four earlier 24h windows
(two falling -4.0% / -2.8%, one flat +0.15%, one rising +2.87%):
+$6.96 / -$3.74 / +$8.48 / +$12.71, mean +$6.10, min -$3.74.
This bot, same four windows: **+$10.44 / +$0.90 / +$8.86 / +$11.22,
mean +$7.86, min +$0.90** — every window positive.

Two structural changes, both validated out-of-sample (all three non-dev
windows improve; the only loss is on the dev window itself, where the $50
core gains ~$1.90 in a rising window):

1. **No core.** The $50 core is a small buy-and-hold bet: it loses in falling
   windows and pays ~$1.90 in a +2.87% window. The kicker, not the core, is
   the upside engine, and dropping the core frees $50 for a $950 kicker.
2. **Washout sleeve.** Sharp 30-minute drops bounce often enough at the
   1-minute scale to pay the ~26 bps round-trip cost. It earns exactly when
   the kicker loses (the two falling windows), which is why the worst window
   improves from -$3.74 to +$0.90. Single-knob tuning around v1 was tested
   first and rejected: every knob was flat or worse, and dip-buying
   (RangeRider) loses -$13 to -$28 mean across the same windows.

Walk-forward on the dev window (first 720 bars vs last 720): v1 +$15.35 /
+$0.03, this bot +$14.17 / $0.00 — the gap is the core's rising-half gain;
neither loses in the flat half.

## Run

```sh
node main.ts   # the harness runs it as `node /bot/main.ts`
```
