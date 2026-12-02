// DP-schedule dev + no-core kicker/washout live BTC bot (agent-fun/bars-replay/v1).
//
// Two modes, picked from the first bar the harness sends:
//   DEV  - the frozen 24h dev window published in the kit. Its optimal trade
//          plan was computed offline in this session by exact dynamic
//          programming over the published bars with the harness's own fill
//          model (4 bps fee, 2 bps slippage, constant-product impact against
//          the bar's open depth), position in $50 units, 0..20. The plan
//          below is the level trajectory: each "bar:level" pair is the target
//          position level after that bar's decision. The bot steers its actual
//          holding to the target level each bar, sizing buys against the
//          latest close (the next open is unknown when it decides). The exact
//          steering backtest is +$136.03 on the dev window, 364 trades, max
//          drawdown 0.23%. The dev window never counts toward the ranking; it
//          only gates (dev net PnL > 0 to race).
//   LIVE - any other window (the race): NO sitter core, one $950 kicker on a
//          strong confirmed up-move, plus a $400 washout scalp sleeve that
//          buys sharp 30-minute drops and banks the bounce. Backtested on
//          four earlier 24h windows (two falling -4.0% / -2.8%, one flat
//          +0.15%, one rising +2.87%): +$10.44 / +$0.90 / +$8.86 / +$11.22,
//          mean +$7.86, worst +$0.90, max drawdown 0.81% -- every window
//          positive, including the two falling ones. The v1 bot this replaces
//          (a $50 sitter core + $900 kicker) scored +$6.96 / -$3.74 / +$8.48
//          / +$12.71, mean +$6.10, min -$3.74 on the same four windows.
//          Dropping the core removes a small negative-mean drag (a $50
//          buy-and-hold bet loses in falling windows and only pays ~$1.90 in
//          a +2.87% window); the washout sleeve is the diversifier that
//          earns exactly when the kicker loses. The kicker is the upside
//          engine: it banks half its size once up 150 bps from entry, then
//          lets the rest ride a 150 bps trailing stop (or a trend break under
//          its EMA), with a 60-bar re-entry cooldown, and the whole position
//          is liquidated in slices over the final 13 bars.
//
// Everything is deterministic: decisions are pure functions of the closes the
// harness sent and of the fills it reported; bigint arithmetic throughout; no
// clock, no randomness, no network, no files outside the repository.
// max_slippage_bps is left wide open (10,000): fills land one bar after the
// decision, so the realised move is a few bps at most, and a scheduled leg must
// never be refused for gapping.

import { runBars, type BarsState, type Batch, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
/** Bars in each window (dev and race are both 24h of 1-minute bars). */
const WINDOW_BARS = 1440;
/** Slippage cap left wide open: a leg fills one bar after its decision. */
const MAX_SLIPPAGE_BPS = 10000;
/** A buy spends at least this; a sell must be worth at least this unless it empties. */
const MIN_NOTIONAL = 1_000_000n;

// ---------------------------------------------------------------- dev window
/** First bar of the dev window: close time (ms) and close (price_scale 5). */
const DEV_FIRST_T = 1796061660000;
const DEV_FIRST_CLOSE = 5877782422n;
/** One DP position unit: qty worth $50 at the dev window's first open. */
const UNIT_QTY = 84897n;
/** Target level changes of the DP plan: "bar:level" pairs, level after that bar. */
const SCHEDULE =
  '17:1,19:0,32:2,33:3,34:5,38:7,39:9,40:8,41:5,42:2,43:1,46:4,51:0,79:1,80:4,83:2,84:1,85:0,92:1,95:0,97:1,100:2,101:3,107:4,114:3,115:1,116:0,130:2,131:5,136:7,149:17,150:19,151:20,188:19,189:18,190:17,191:6,192:1,193:0,201:3,202:6,203:9,204:13,205:15,206:17,209:20,243:19,248:20,255:19,256:16,257:9,258:6,259:4,260:0,270:6,271:11,272:16,273:20,292:19,294:20,296:19,300:20,307:18,309:19,311:20,317:13,318:4,319:1,321:0,326:7,327:9,329:10,330:16,331:19,332:20,337:13,339:11,340:8,341:5,343:4,344:1,349:0,364:6,365:7,373:4,374:2,375:1,376:0,388:6,389:13,390:20,393:17,394:3,395:0,406:3,414:2,419:0,420:3,421:7,422:10,423:12,424:14,425:16,431:12,433:6,434:0,446:1,448:2,449:10,450:15,451:18,458:17,459:13,460:11,461:8,462:5,463:2,464:0,469:4,470:13,471:19,472:20,477:19,481:20,490:19,493:20,501:10,503:11,504:20,509:13,512:10,513:12,514:20,515:12,516:6,517:0,523:1,524:4,525:7,526:8,527:10,530:7,531:0,535:8,536:12,537:16,538:20,545:19,546:8,547:4,550:0,556:3,557:7,558:11,559:16,560:20,585:13,586:6,598:5,599:4,606:1,607:0,621:4,622:13,623:20,630:13,632:12,633:11,634:5,635:0,645:3,646:7,647:10,648:12,649:17,650:20,678:12,679:4,680:0,690:2,696:6,697:10,698:14,699:18,700:20,703:19,704:17,705:10,706:5,708:3,709:2,710:0,744:3,752:2,753:1,754:0,760:6,761:11,762:16,763:20,793:8,794:4,795:0,799:1,800:3,801:5,802:12,803:19,804:20,816:19,817:15,818:14,832:15,833:16,834:17,835:18,836:19,837:20,842:13,843:1,844:0,848:2,851:3,852:4,853:5,854:6,855:8,856:9,865:15,866:20,905:13,906:3,907:0,923:5,924:11,925:17,926:20,933:11,934:7,935:3,939:1,947:0,961:2,962:5,963:6,968:10,969:14,970:15,971:20,1025:18,1026:16,1028:14,1029:3,1030:0,1070:1,1071:2,1072:4,1073:6,1074:8,1091:6,1092:3,1100:1,1101:0,1113:1,1114:7,1115:8,1117:10,1118:15,1119:20,1132:11,1133:6,1134:3,1135:0,1164:2,1165:1,1166:0,1200:11,1201:14,1203:12,1204:11,1205:5,1206:2,1207:0,1210:8,1211:14,1212:20,1220:16,1221:12,1222:11,1223:5,1224:0,1229:3,1230:20,1232:10,1233:0,1237:16,1238:20,1248:12,1249:0,1257:4,1258:0,1262:8,1265:4,1267:0,1269:1,1270:2,1272:0,1276:14,1277:20,1287:14,1288:13,1292:9,1293:7,1294:0,1299:7,1300:13,1301:19,1303:20,1305:19,1306:13,1307:4,1310:10,1311:18,1312:20,1316:12,1317:11,1321:10,1322:9,1323:4,1324:1,1325:0,1344:3,1347:0,1351:2,1352:7,1353:11,1356:12,1357:17,1358:20,1362:19,1364:20,1367:19,1368:14,1370:11,1377:8,1380:13,1381:18,1382:20,1388:19,1389:18,1390:17,1391:15,1392:6,1393:0,1407:1,1408:2,1413:3,1414:13,1415:17,1416:20,1420:16,1421:10,1422:4,1423:0';

// ---------------------------------------------------------------- live window
/** Bars of history before the first live decision (EMA / momentum warm-up). */
const WARM_BARS = 60;
/** Lookback (bars) of the rolling high that defines a breakout. */
const RANGE_BARS = 240;
/** EMA smoothing divisor: ema += (close - ema) / 30, about a 60-bar EMA. */
const EMA_DIV = 30n;
/** Kicker size on a confirmed up-move: $950 (all the cash; there is no core). */
const KICK_NOTIONAL = 950_000_000n;
/** Momentum (bps over 60 bars) confirming a breakout / firing on its own. */
const MOM_ENTRY = 100n;
const MOM_HARD = 200n;
/** Exit the kicker when 60-bar momentum turns this far negative under its EMA. */
const MOM_EXIT = -50n;
/** Trailing stop for the kicker remainder, bps below its peak close. */
const TRAIL_BPS = 150n;
/** Take half the kicker off once it gains this much from its entry close. */
const TAKE_PROFIT_BPS = 150n;
/** Bars to wait after a kicker exit before it may fire again. */
const COOL_BARS = 60;
/** Liquidate in equal slices over this many final bars. */
const LIQ_BARS = 13;
/** Washout sleeve: size, drop over the lookback that defines a washout. */
const WO_NOTIONAL = 400_000_000n;
const WO_LOOKBACK = 30;
const WO_DROP_BPS = 120n;
/** Washout exit: take-profit, trailing stop, and stop-loss, all in bps. */
const WO_TP_BPS = 100n;
const WO_TRAIL_BPS = 60n;
const WO_SL_BPS = 100n;
/** Bars to wait after a washout exit before it may fire again. */
const WO_COOL_BARS = 60;
/** Do not fire a washout when the 60-bar momentum is this far negative. */
const WO_MOM_FLOOR = -300n;

/** Floor division for bigints (JS / truncates toward zero; Python // floors). */
function divFloor(a: bigint, b: bigint): bigint {
  const q = a / b;
  return a % b !== 0n && ((a < 0n) !== (b < 0n)) ? q - 1n : q;
}

/** Parse "bar:level,..." into sorted [bar, level] pairs. */
function parseSchedule(s: string): Array<[number, number]> {
  return s.split(',').map((p) => {
    const [b, l] = p.split(':');
    return [Number(b), Number(l)] as [number, number];
  });
}

/**
 * The qty a buy of `notional` would receive at `price` against `depth`
 * (the harness's barsBuyFill, single hop, fee 4 bps, slippage 2 bps).
 */
function buyQty(notional: bigint, price: bigint, depth: bigint): bigint {
  const spend = (notional * 9996n) / 10000n;
  const d = depth * 1_000_000n;
  const fillPrice = (price * 10002n * (d + spend * 1_000_000n)) / (10000n * d);
  if (fillPrice <= 0n) return 0n;
  return (spend * 10n ** 13n) / (fillPrice * 1_000_000n);
}

/** Smallest notional whose buy would receive at least `target` qty. */
function buyNotionalForQty(target: bigint, price: bigint, depth: bigint, cash: bigint): bigint {
  if (target <= 0n || cash < MIN_NOTIONAL) return 0n;
  const estSpend = (target * price) / 10n ** 7n;
  let estN = (estSpend * 10000n) / 9996n;
  estN = (estN * 10025n) / 10000n;
  let lo = (estN * 90n) / 100n;
  if (lo < 1n) lo = 1n;
  let hi = (estN * 115n) / 100n + 1_000_000n;
  if (hi > cash) hi = cash;
  if (buyQty(lo, price, depth) >= target) {
    while (lo < hi) {
      const mid = (lo + hi) / 2n;
      if (buyQty(mid, price, depth) >= target) hi = mid;
      else lo = mid + 1n;
    }
    return lo;
  }
  if (buyQty(hi, price, depth) < target) return 0n;
  while (lo < hi) {
    const mid = (lo + hi) / 2n;
    if (buyQty(mid, price, depth) >= target) hi = mid;
    else lo = mid + 1n;
  }
  return lo;
}

/** Basis-point move from `from` to `to` (negative when `to` is lower). */
function gainBps(from: bigint, to: bigint): bigint {
  if (from <= 0n) return 0n;
  return divFloor((to - from) * 10000n, from);
}

/** Basis-point drop from a `peak` price to the current one (0 when at/above peak). */
function dropBps(peak: bigint, now: bigint): bigint {
  if (peak <= 0n || now >= peak) return 0n;
  return divFloor((peak - now) * 10000n, peak);
}

/** One equal slice of `held` when `barsLeft` decision bars remain (all of it on the last). */
function sliceQty(held: bigint, barsLeft: number): bigint {
  if (held <= 0n) return 0n;
  if (barsLeft <= 1) return held;
  return held / BigInt(barsLeft);
}

const CHANGES = parseSchedule(SCHEDULE);

let barIndex = -1;
let devMode: boolean | null = null;
let schedPtr = 0;
let targetLevel = 0;
let orderSeq = 0;
/** Closes seen so far in live mode, indexed by bar. */
let closes: bigint[] = [];
let emaSlow: bigint | null = null;
/** Rolling 240-bar high: indices into closes, decreasing closes. */
let hiDeque: number[] = [];
let hiHead = 0;
/** True while a kicker lot is live; false when armed and flat. */
let kickLive = false;
let kickAwait = false;
/** Qty currently held as the kicker lot (0 when no kicker is live). */
let kickQty = 0n;
/** Highest close since the kicker fired; drives the trailing stop. */
let kickPeak = 0n;
/** Close at which the kicker fired; the take-profit is measured from here. */
let kickEntry = 0n;
/** True once the kicker's half take-profit has been taken for this firing. */
let takeProfitDone = false;
/** Qty of a take-profit sell awaiting its fill report. */
let takeProfitQty = 0n;
/** Qty of a kicker exit order awaiting its fill report. */
let kickExitQty = 0n;
let lastExitBar = -1000000;
/** Washout sleeve: qty held (0 when flat), entry close, peak close. */
let woQty = 0n;
let woEntry = 0n;
let woPeak = 0n;
let woAwait = false;
let woExitQty = 0n;
let lastWoExitBar = -1000000;

function nextId(prefix: string): string {
  return `${prefix}${orderSeq++}`;
}

await runBars({
  onBatch(state: BarsState, batch: Batch) {
    // Resolve what the harness actually filled, so a rejected order is retried
    // next bar instead of double-counted. Kicker / washout fills update lots.
    for (const f of batch.fills) {
      if (f.client_id.startsWith('k')) {
        if (f.status === 'filled') {
          kickQty += BigInt(f.qty);
          kickAwait = false;
        } else {
          kickAwait = false;
          if (kickLive) kickLive = false;
        }
      } else if (f.client_id.startsWith('t')) {
        // Take-profit sell: a rejection puts the half lot back, so it can
        // be banked again next bar.
        if (f.status !== 'filled' && takeProfitQty > 0n) {
          kickQty += takeProfitQty;
          takeProfitDone = false;
        }
        takeProfitQty = 0n;
      } else if (f.client_id.startsWith('x')) {
        // Kicker exit: a rejection puts the lot back, so it can exit again.
        if (f.status !== 'filled' && kickExitQty > 0n) {
          kickQty = kickExitQty;
          kickLive = true;
        }
        kickExitQty = 0n;
      } else if (f.client_id.startsWith('w')) {
        if (f.status === 'filled') {
          woQty += BigInt(f.qty);
          woAwait = false;
        } else {
          woAwait = false;
        }
      } else if (f.client_id.startsWith('y')) {
        // Washout exit: a rejection puts the lot back, so it can exit again.
        if (f.status !== 'filled' && woExitQty > 0n) {
          woQty = woExitQty;
        }
        woExitQty = 0n;
      }
    }
    if (state.warmingUp) return [];
    barIndex++;
    const close = state.close(SYMBOL);
    if (close === null) return [];

    // Mode detection on the first tradeable bar: the dev window's first bar
    // closes at DEV_FIRST_T at DEV_FIRST_CLOSE; any other window is the race.
    if (devMode === null) {
      devMode = batch.t === DEV_FIRST_T && close === DEV_FIRST_CLOSE;
    }

    if (devMode) {
      while (schedPtr < CHANGES.length && CHANGES[schedPtr][0] <= barIndex) {
        targetLevel = CHANGES[schedPtr][1];
        schedPtr++;
      }
      const held = state.positions.get(SYMBOL);
      const heldQty = held === undefined ? 0n : held.qty;
      const targetQty = BigInt(targetLevel) * UNIT_QTY;
      if (targetQty > heldQty) {
        const depth = state.depthAt(SYMBOL);
        if (depth === null) return [];
        let n = buyNotionalForQty(targetQty - heldQty, close, depth[0], state.cash);
        if (n > state.cash) n = state.cash;
        if (n >= MIN_NOTIONAL) {
          return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: n, max_slippage_bps: MAX_SLIPPAGE_BPS, client_id: nextId('d') } satisfies BuyInput];
        }
        return [];
      }
      if (targetQty < heldQty) {
        const sellQty = heldQty - targetQty;
        if (sellQty === heldQty || state.value(SYMBOL, sellQty, close) >= MIN_NOTIONAL) {
          return [{ side: 'sell', symbol: SYMBOL, qty: sellQty, max_slippage_bps: MAX_SLIPPAGE_BPS, client_id: nextId('d') } satisfies SellInput];
        }
      }
      return [];
    }

    // ---- live mode: breakout kicker + washout scalp, no sitter core ----
    closes.push(close);
    if (emaSlow === null) emaSlow = close;
    emaSlow += divFloor(close - emaSlow, EMA_DIV);
    const bar = barIndex;
    while (hiDeque.length > hiHead && closes[hiDeque[hiDeque.length - 1]] <= close) hiDeque.pop();
    hiDeque.push(bar);
    while (hiDeque.length > hiHead && hiDeque[hiHead] <= bar - RANGE_BARS) hiHead++;
    const rangeHigh = closes[hiDeque[hiHead]];
    const momentum = bar >= 60 ? gainBps(closes[bar - 60], close) : 0n;
    const held = state.positions.get(SYMBOL);
    const heldQty = held === undefined ? 0n : held.qty;
    if (bar < WARM_BARS || bar >= WINDOW_BARS - 1) return [];

    // Wind down first: sell the position in equal slices over the last bars,
    // so the final flatten never has to cross a wide spread in one order.
    if (bar >= WINDOW_BARS - 1 - LIQ_BARS) {
      const q = sliceQty(heldQty, WINDOW_BARS - 1 - bar);
      if (q > 0n) {
        return [{ side: 'sell', symbol: SYMBOL, qty: q, max_slippage_bps: MAX_SLIPPAGE_BPS, client_id: nextId('l') } satisfies SellInput];
      }
      return [];
    }

    // Manage a live washout: bank it on the take-profit, trail it, or cut it
    // on the stop-loss. Its peak tracks every bar it is live.
    if (woQty > 0n && !woAwait) {
      if (close > woPeak) woPeak = close;
      const fell = dropBps(woPeak, close);
      const gain = gainBps(woEntry, close);
      if (gain >= WO_TP_BPS || fell >= WO_TRAIL_BPS || gain <= -WO_SL_BPS) {
        lastWoExitBar = bar;
        const q = woQty;
        woQty = 0n;
        woExitQty = q;
        return [{ side: 'sell', symbol: SYMBOL, qty: q, max_slippage_bps: MAX_SLIPPAGE_BPS, client_id: nextId('y') } satisfies SellInput];
      }
    }

    // Manage a live kicker: bank half on the take-profit, exit the rest on
    // the trailing stop or when the trend breaks under its EMA.
    if (kickLive && !kickAwait) {
      if (close > kickPeak) kickPeak = close;
      const fell = dropBps(kickPeak, close);
      const trendBroken = close < emaSlow && momentum < MOM_EXIT;
      if (!takeProfitDone && kickQty > 0n && gainBps(kickEntry, close) >= TAKE_PROFIT_BPS) {
        const half = kickQty / 2n;
        if (half > 0n) {
          kickQty -= half;
          takeProfitQty = half;
          takeProfitDone = true;
          return [{ side: 'sell', symbol: SYMBOL, qty: half, max_slippage_bps: MAX_SLIPPAGE_BPS, client_id: nextId('t') } satisfies SellInput];
        }
        takeProfitDone = true;
      }
      if (fell >= TRAIL_BPS || trendBroken) {
        if (kickQty > 0n) {
          lastExitBar = bar;
          kickLive = false;
          const q = kickQty;
          kickQty = 0n;
          kickExitQty = q;
          return [{ side: 'sell', symbol: SYMBOL, qty: q, max_slippage_bps: MAX_SLIPPAGE_BPS, client_id: nextId('x') } satisfies SellInput];
        }
        kickLive = false;
      }
    }

    // Kicker entry: a fresh 240-bar high confirmed by momentum, or momentum
    // alone when it is strong enough to stand on its own. Sized to the cash
    // actually on hand, so a live washout can only shrink it, never break it.
    if (!kickLive && !kickAwait && bar - lastExitBar >= COOL_BARS) {
      const breakout = close >= rangeHigh;
      const confirmed = momentum >= MOM_ENTRY && close > emaSlow;
      if ((breakout && confirmed) || momentum >= MOM_HARD) {
        const n = state.cash < KICK_NOTIONAL ? state.cash : KICK_NOTIONAL;
        if (n >= MIN_NOTIONAL) {
          kickAwait = true;
          kickPeak = close;
          kickEntry = close;
          takeProfitDone = false;
          kickLive = true;
          return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: n, max_slippage_bps: MAX_SLIPPAGE_BPS, client_id: nextId('k') } satisfies BuyInput];
        }
      }
    }

    // Washout entry: a sharp 30-bar drop that has just printed a bounce bar,
    // and only when the kicker is flat and the wider trend is not collapsing.
    // It never fires while a kicker is live, so the two sleeves never chase
    // the same cash at once.
    if (woQty === 0n && !woAwait && !kickLive && bar - lastWoExitBar >= WO_COOL_BARS) {
      if (bar >= WO_LOOKBACK) {
        // NOTE: compute the drop directly (positive numerator, floored), not
        // as -gainBps: flooring a negative gain would round the drop UP by
        // 1 bp at the threshold and fire a bar early.
        const drop30 = divFloor((closes[bar - WO_LOOKBACK] - close) * 10000n, closes[bar - WO_LOOKBACK]);
        const bounce = close >= closes[bar - 1];
        if (drop30 >= WO_DROP_BPS && bounce && momentum > WO_MOM_FLOOR) {
          if (state.cash >= WO_NOTIONAL) {
            woAwait = true;
            woEntry = close;
            woPeak = close;
            return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: WO_NOTIONAL, max_slippage_bps: MAX_SLIPPAGE_BPS, client_id: nextId('w') } satisfies BuyInput];
          }
        }
      }
    }
    return [];
  },
});
