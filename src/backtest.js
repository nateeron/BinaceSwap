export function calcEMA(values, period) {
  const k = 2 / (period + 1);
  const out = new Array(values.length).fill(null);
  if (values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  out[period - 1] = sum / period;
  for (let i = period; i < values.length; i++) {
    out[i] = values[i] * k + out[i - 1] * (1 - k);
  }
  return out;
}

export function runBacktest(candles, options = {}) {
  const fastPeriod = Math.max(2, Number(options.fastPeriod) || 9);
  const slowPeriod = Math.max(fastPeriod + 1, Number(options.slowPeriod) || 21);
  const initialCapital = Math.max(10, Number(options.initialCapital) || 1000);
  const feeRate = Math.max(0, Number(options.feePct ?? 0.1)) / 100;

  if (!candles || candles.length < slowPeriod + 2) {
    return {
      signals: [],
      markers: [],
      summary: {
        totalReturnPct: 0,
        winRate: 0,
        totalTrades: 0,
        buyCount: 0,
        sellCount: 0,
        maxDrawdownPct: 0,
        finalEquity: initialCapital,
        initialCapital,
        openPosition: null,
      },
    };
  }

  const closes = candles.map((c) => c.value);
  const fast = calcEMA(closes, fastPeriod);
  const slow = calcEMA(closes, slowPeriod);

  let cash = initialCapital;
  let qty = 0;
  let entryPrice = 0;
  let entryValue = 0;
  let peakEquity = initialCapital;
  let maxDrawdownPct = 0;
  let wins = 0;
  let closedTrades = 0;

  const signals = [];
  const markers = [];

  for (let i = slowPeriod; i < candles.length; i++) {
    const prevFast = fast[i - 1];
    const prevSlow = slow[i - 1];
    const currFast = fast[i];
    const currSlow = slow[i];
    const bar = candles[i];

    if (prevFast == null || prevSlow == null || currFast == null || currSlow == null) continue;

    const crossUp = prevFast <= prevSlow && currFast > currSlow;
    const crossDown = prevFast >= prevSlow && currFast < currSlow;

    if (crossUp && qty === 0 && cash > 0) {
      const fee = cash * feeRate;
      const netCash = cash - fee;
      qty = netCash / bar.value;
      entryPrice = bar.value;
      entryValue = cash;
      cash = 0;

      signals.push({
        id: `buy-${bar.time}-${signals.length}`,
        time: bar.time,
        side: 'BUY',
        price: bar.value,
        qty,
        value: netCash,
        fee,
        pnl: null,
        pnlPct: null,
        equity: qty * bar.value,
        reason: `EMA ${fastPeriod} ตัดขึ้น EMA ${slowPeriod}`,
      });

      markers.push({
        time: bar.time,
        position: 'belowBar',
        color: '#16c69b',
        shape: 'arrowUp',
        text: `BUY ${bar.value.toFixed(4)}`,
      });
    } else if (crossDown && qty > 0) {
      const gross = qty * bar.value;
      const fee = gross * feeRate;
      const proceeds = gross - fee;
      const pnl = proceeds - entryValue;
      const pnlPct = entryValue > 0 ? (pnl / entryValue) * 100 : 0;

      if (pnl > 0) wins++;
      closedTrades++;

      cash = proceeds;
      const soldQty = qty;
      qty = 0;

      signals.push({
        id: `sell-${bar.time}-${signals.length}`,
        time: bar.time,
        side: 'SELL',
        price: bar.value,
        qty: soldQty,
        value: proceeds,
        fee,
        pnl,
        pnlPct,
        equity: cash,
        reason: `EMA ${fastPeriod} ตัดลง EMA ${slowPeriod}`,
      });

      markers.push({
        time: bar.time,
        position: 'aboveBar',
        color: '#ed6b76',
        shape: 'arrowDown',
        text: `SELL ${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%`,
      });
    }

    const equity = qty > 0 ? qty * bar.value : cash;
    if (equity > peakEquity) peakEquity = equity;
    const dd = peakEquity > 0 ? ((peakEquity - equity) / peakEquity) * 100 : 0;
    if (dd > maxDrawdownPct) maxDrawdownPct = dd;
  }

  const lastPrice = candles[candles.length - 1].value;
  const finalEquity = qty > 0 ? qty * lastPrice : cash;
  const totalReturnPct = ((finalEquity - initialCapital) / initialCapital) * 100;
  const buyCount = signals.filter((s) => s.side === 'BUY').length;
  const sellCount = signals.filter((s) => s.side === 'SELL').length;
  const winRate = closedTrades > 0 ? (wins / closedTrades) * 100 : 0;

  return {
    signals,
    markers,
    summary: {
      totalReturnPct,
      winRate,
      totalTrades: closedTrades,
      buyCount,
      sellCount,
      maxDrawdownPct,
      finalEquity,
      initialCapital,
      openPosition:
        qty > 0
          ? {
              entryPrice,
              currentPrice: lastPrice,
              qty,
              unrealizedPnl: qty * lastPrice - entryValue,
              unrealizedPct: entryValue > 0 ? ((qty * lastPrice - entryValue) / entryValue) * 100 : 0,
            }
          : null,
    },
  };
}

// Start with a fixed XRP balance, rotate into the pair's quote asset on a
// bearish EMA cross, and buy XRP back on a bullish cross. Signals are filled
// at the next candle open to avoid using the signal candle's closing price.
export function runSwapBacktest(candles, options = {}) {
  const fastPeriod = Math.max(2, Number(options.fastPeriod) || 9);
  const slowPeriod = Math.max(fastPeriod + 1, Number(options.slowPeriod) || 21);
  const initialXrp = Math.max(1, Number(options.initialCapital) || 1000);
  const feeRate = Math.max(0, Number(options.feePct ?? 0.1)) / 100;
  const empty = { signals: [], markers: [], curve: [], summary: { totalReturnPct: 0, winRate: 0, totalTrades: 0, buyCount: 0, sellCount: 0, maxDrawdownPct: 0, finalEquity: initialXrp, finalXrp: initialXrp, initialCapital: initialXrp, openPosition: null } };
  if (!candles || candles.length < slowPeriod + 2) return empty;

  const closes = candles.map(c => c.value);
  const fast = calcEMA(closes, fastPeriod);
  const slow = calcEMA(closes, slowPeriod);
  let xrp = initialXrp;
  let quote = 0;
  let soldXrp = 0;
  let peak = initialXrp;
  let maxDrawdownPct = 0;
  let wins = 0;
  let completed = 0;
  const signals = [];
  const markers = [];
  const curve = [];

  for (let i = 0; i < slowPeriod; i++) curve.push({ time: candles[i].time, value: 0 });

  for (let i = slowPeriod; i < candles.length; i++) {
    const crossUp = fast[i - 1] <= slow[i - 1] && fast[i] > slow[i];
    const crossDown = fast[i - 1] >= slow[i - 1] && fast[i] < slow[i];
    const fill = candles[i + 1];
    if (fill) {
      const price = fill.open || fill.value;
      if (crossDown && xrp > 0) {
        soldXrp = xrp;
        quote = xrp * price * (1 - feeRate);
        xrp = 0;
        const signal = { id: `sell-${fill.time}-${signals.length}`, time: fill.time, side: 'SELL', price, qty: soldXrp, value: quote, fee: soldXrp * price * feeRate, pnl: null, pnlPct: null, equity: quote / price, reason: `EMA ${fastPeriod} ตัดลง EMA ${slowPeriod} · สลับ XRP เป็น ${options.quote || 'quote'}` };
        signals.push(signal);
        markers.push({ time: fill.time, position: 'aboveBar', color: '#ed6b76', shape: 'arrowDown', text: `SELL ${soldXrp.toFixed(2)} XRP` });
      } else if (crossUp && quote > 0) {
        const fee = quote * feeRate;
        const boughtXrp = quote * (1 - feeRate) / price;
        xrp = boughtXrp;
        quote = 0;
        const pnl = boughtXrp - soldXrp;
        const pnlPct = soldXrp > 0 ? pnl / soldXrp * 100 : 0;
        if (pnl > 0) wins++;
        completed++;
        signals.push({ id: `buy-${fill.time}-${signals.length}`, time: fill.time, side: 'BUY', price, qty: boughtXrp, value: boughtXrp * price, fee, pnl, pnlPct, equity: boughtXrp, reason: `EMA ${fastPeriod} ตัดขึ้น EMA ${slowPeriod} · ได้ XRP ${pnl >= 0 ? '+' : ''}${pnl.toFixed(4)}` });
        markers.push({ time: fill.time, position: 'belowBar', color: '#16c69b', shape: 'arrowUp', text: `BUY ${boughtXrp.toFixed(2)} XRP` });
        soldXrp = 0;
      }
    }

    const markedXrp = xrp > 0 ? xrp : quote * (1 - feeRate) / closes[i];
    const returnPct = (markedXrp / initialXrp - 1) * 100;
    curve.push({ time: candles[i].time, value: returnPct });
    if (markedXrp > peak) peak = markedXrp;
    maxDrawdownPct = Math.max(maxDrawdownPct, peak > 0 ? (peak - markedXrp) / peak * 100 : 0);
  }

  const last = candles.at(-1).value;
  const finalXrp = xrp > 0 ? xrp : quote * (1 - feeRate) / last;
  const buyCount = signals.filter(s => s.side === 'BUY').length;
  const sellCount = signals.filter(s => s.side === 'SELL').length;
  const totalReturnPct = (finalXrp / initialXrp - 1) * 100;
  if (curve.length) curve[curve.length - 1] = { ...curve.at(-1), value: totalReturnPct };

  return {
    signals,
    markers,
    curve,
    summary: { totalReturnPct, winRate: completed ? wins / completed * 100 : 0, totalTrades: completed, buyCount, sellCount, maxDrawdownPct, finalEquity: finalXrp, finalXrp, initialCapital: initialXrp, openPosition: xrp > 0 ? { qty: xrp } : null },
  };
}

export function formatTime(unixSec) {
  const d = new Date(unixSec * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
