export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SuperTrendResult {
  time: number;
  value: number;
  direction: 'up' | 'down';
}

/**
 * Calculates Average True Range (ATR)
 */
function calculateATR(candles: Candle[], period: number): number[] {
  const tr: number[] = [];
  for (let i = 0; i < candles.length; i++) {
    if (i === 0) {
      tr.push(candles[i].high - candles[i].low);
    } else {
      const hl = candles[i].high - candles[i].low;
      const hpc = Math.abs(candles[i].high - candles[i].close - 1);
      const lpc = Math.abs(candles[i].low - candles[i].close - 1);
      tr.push(Math.max(hl, hpc, lpc));
    }
  }

  const atr: number[] = [];
  let sum = 0;
  for (let i = 0; i < candles.length; i++) {
    sum += tr[i];
    if (i >= period) {
      sum -= tr[i - period];
      atr.push(sum / period);
    } else if (i === period - 1) {
      atr.push(sum / period);
    } else {
      atr.push(NaN);
    }
  }
  
  // Pad with NaNs to match original length
  const paddedAtr = new Array(period - 1).fill(NaN).concat(atr);
  return paddedAtr;
}

/**
 * Calculates SuperTrend Indicator
 */
export function calculateSuperTrend(
  candles: Candle[],
  period: number = 10,
  multiplier: number = 3
): SuperTrendResult[] {
  if (candles.length < period) return [];

  const atr = calculateATR(candles, period);
  const results: SuperTrendResult[] = [];

  let prevUpperBand = 0;
  let prevLowerBand = 0;
  let prevSuperTrend = 0;
  let prevDirection: 'up' | 'down' = 'up';

  for (let i = 0; i < candles.length; i++) {
    if (isNaN(atr[i])) {
      results.push({ time: candles[i].time, value: NaN, direction: 'up' });
      continue;
    }

    const hl2 = (candles[i].high + candles[i].low) / 2;
    const basicUpperBand = hl2 + multiplier * atr[i];
    const basicLowerBand = hl2 - multiplier * atr[i];

    let upperBand = basicUpperBand;
    if (basicUpperBand < prevUpperBand || candles[i - 1]?.close > prevUpperBand) {
      upperBand = basicUpperBand;
    } else {
      upperBand = prevUpperBand;
    }

    let lowerBand = basicLowerBand;
    if (basicLowerBand > prevLowerBand || candles[i - 1]?.close < prevLowerBand) {
      lowerBand = basicLowerBand;
    } else {
      lowerBand = prevLowerBand;
    }

    let direction: 'up' | 'down' = prevDirection;
    let superTrend = 0;

    if (prevSuperTrend === prevUpperBand) {
      direction = candles[i].close > upperBand ? 'up' : 'down';
    } else {
      direction = candles[i].close < lowerBand ? 'down' : 'up';
    }

    if (direction === 'up') {
      superTrend = lowerBand;
    } else {
      superTrend = upperBand;
    }

    results.push({
      time: candles[i].time,
      value: superTrend,
      direction,
    });

    prevUpperBand = upperBand;
    prevLowerBand = lowerBand;
    prevSuperTrend = superTrend;
    prevDirection = direction;
  }

  return results;
}
