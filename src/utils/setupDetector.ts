export type BotMethod = 'FVG' | 'IFVG' | 'MSNR' | 'SBR/RBS' | 'BOS/CHoCH' | 'QM';
export type BotTimeframe = 'M5' | 'M15' | 'H1' | 'H4';
export type BotDirection = 'BUY' | 'SELL';
export type SetupStatus = 'PENDING' | 'ONGOING' | 'TP1 HIT' | 'TP2 HIT' | 'TP3 HIT' | 'CUT LOSS' | 'EXPIRED';
export type SetupFeedMode = 'LIVE' | 'SIMULATION';
export const SPREAD_BUFFER_USD = 0.30;

export type HistorySetupStatus = SetupStatus | 'BREAKEVEN';

export function getHistorySetupStatus(setup: Setup): HistorySetupStatus {
  if (
    setup.status === 'CUT LOSS' &&
    (setup.resultR === 0 || (setup.resultR === undefined && Math.abs(setup.sl - setup.entry) <= 0.05))
  ) return 'BREAKEVEN';
  return setup.status;
}

export function setupEntryFilled(setup: Setup, candle: Candle): boolean {
  // Candles are bid-priced: BUY limits fill only when the ask-side range (bid + spread) crosses Entry.
  const askLow = candle.low + SPREAD_BUFFER_USD;
  const askHigh = candle.high + SPREAD_BUFFER_USD;
  return setup.direction === 'BUY'
    ? askLow <= setup.entry && askHigh >= setup.entry
    : candle.low <= setup.entry && candle.high >= setup.entry;
}

export function setupStopHit(setup: Setup, candle: Candle, stop = setup.sl): boolean {
  // BUY exits sell at bid; SELL exits buy at ask (bid + spread).
  return setup.direction === 'BUY'
    ? candle.low <= stop
    : candle.high + SPREAD_BUFFER_USD >= stop;
}

export function setupTargetHit(setup: Setup, candle: Candle, target: number): boolean {
  // BUY targets are reached at bid; SELL targets are reached at ask (bid + spread).
  return setup.direction === 'BUY'
    ? candle.high >= target
    : candle.low + SPREAD_BUFFER_USD <= target;
}

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface ConfluenceChecklist {
  htfBias: boolean;
  freshZone: boolean;
  killzone: boolean;
  rrAtLeast2: boolean;
  newsClear: boolean;
}

export interface SetupAnnotationPoint {
  time: number;
  price: number;
  tag: string;
}

export type SetupAnnotation =
  | {
    kind: 'box';
    label: 'FVG' | 'IFVG';
    startTime: number;
    endTime: number;
    top: number;
    bottom: number;
    side: BotDirection;
  }
  | {
    kind: 'level';
    label: 'MSNR' | 'SBR' | 'RBS';
    startTime: number;
    price: number;
    side: BotDirection;
  }
  | {
    kind: 'break';
    label: 'BOS' | 'CHoCH';
    startTime: number;
    endTime: number;
    price: number;
    side: BotDirection;
  }
  | {
    kind: 'qm';
    label: 'QM';
    points: SetupAnnotationPoint[];
    necklinePrice: number;
    side: BotDirection;
  };

export interface Setup {
  id: string;
  direction: BotDirection;
  method: BotMethod;
  timeframe: BotTimeframe;
  entry: number;
  sl: number;
  initialSl: number;
  tp1: number;
  tp2: number;
  tp3: number;
  confluence: ConfluenceChecklist;
  status: SetupStatus;
  createdAt: number;
  zone?: { low: number; high: number };
  annotation?: SetupAnnotation;
  resultR?: number;
  feedMode?: SetupFeedMode;
}

export interface SetupDetectionOptions {
  minConfluence?: 3 | 4 | 5;
  newsClearConfirmed?: boolean;
  enabledMethods?: BotMethod[];
  allowedDirections?: BotDirection[];
  scanBaselineMs?: number;
  entryTimeframes?: BotTimeframe[];
  existingSetups?: Setup[];
  cooldownBars?: number;
  maxActiveSetups?: number;
  focusMode?: boolean;
  compareSetups?: (a: Setup, b: Setup) => number;
}

export const BOT_METHODS: BotMethod[] = ['FVG', 'IFVG', 'MSNR', 'SBR/RBS', 'BOS/CHoCH', 'QM'];
export const BOT_TIMEFRAMES: BotTimeframe[] = ['M5', 'M15', 'H1', 'H4'];

export const timeframeMilliseconds: Record<BotTimeframe, number> = {
  M5: 5 * 60_000,
  M15: 15 * 60_000,
  H1: 60 * 60_000,
  H4: 4 * 60 * 60_000,
};

const STOP_DISTANCE: Record<BotTimeframe, { min: number; max: number }> = {
  M5: { min: 3, max: 10 },
  M15: { min: 4, max: 16 },
  H1: { min: 6, max: 22 },
  H4: { min: 10, max: 35 },
};

function averageTrueRange(candles: Candle[]): number {
  const recent = candles.slice(-14);
  if (!recent.length) return 1;
  return recent.reduce((sum, candle, index) => {
    const previousClose = recent[index - 1]?.close ?? candle.open;
    return sum + Math.max(
      candle.high - candle.low,
      Math.abs(candle.high - previousClose),
      Math.abs(candle.low - previousClose),
    );
  }, 0) / recent.length;
}

function makeSetup(
  candles: Candle[],
  timeframe: BotTimeframe,
  method: BotMethod,
  direction: BotDirection,
  entry: number,
  sl: number,
  zone?: { low: number; high: number },
  annotation?: SetupAnnotation,
): Setup | null {
  const last = candles[candles.length - 1];
  if (!last || !Number.isFinite(entry) || !Number.isFinite(sl)) return null;
  const atr = averageTrueRange(candles);
  const swing = candles.slice(-8);
  const swingLow = Math.min(...swing.map(candle => candle.low));
  const swingHigh = Math.max(...swing.map(candle => candle.high));
  const atrBuffer = Math.max(atr * 0.25, 0.3);
  const adjustedSl = direction === 'BUY'
    ? Math.min(sl, swingLow - atrBuffer, entry - STOP_DISTANCE[timeframe].min)
    : Math.max(sl, swingHigh + atrBuffer, entry + STOP_DISTANCE[timeframe].min);

  const htfGroupSize: Record<BotTimeframe, number> = { M5: 3, M15: 4, H1: 4, H4: 6 };
  const closedCandles = candles.slice(0, -1);
  const groupedHtfCloses = closedCandles
    .filter((_, index) => (index + 1) % htfGroupSize[timeframe] === 0)
    .map(candle => candle.close)
    .slice(-20);
  const htfCloses = groupedHtfCloses.length
    ? groupedHtfCloses
    : closedCandles.slice(-20).map(candle => candle.close);
  const mean = htfCloses.reduce((sum, close) => sum + close, 0) / Math.max(1, htfCloses.length);
  const mytHour = new Date(last.time + 8 * 60 * 60_000).getUTCHours();
  const killzone = (mytHour >= 15 && mytHour < 18) || (mytHour >= 20 && mytHour < 23);
  const sign = direction === 'BUY' ? 1 : -1;
  const roundedEntry = roundPrice(entry);
  const roundedSl = roundPrice(adjustedSl);
  const riskDistance = Math.abs(roundedEntry - roundedSl);
  if (riskDistance < STOP_DISTANCE[timeframe].min || riskDistance > STOP_DISTANCE[timeframe].max) return null;
  if (!zone || roundedEntry < zone.low || roundedEntry > zone.high) return null;
  if (direction === 'BUY' ? roundedEntry >= last.close - 0.5 : roundedEntry <= last.close + 0.5) return null;

  return {
    id: `${method}:${direction}:${last.time}:${Math.round(roundedEntry * 100)}`,
    direction,
    method,
    timeframe,
    entry: roundedEntry,
    sl: roundedSl,
    initialSl: roundedSl,
    tp1: roundPrice(roundedEntry + sign * riskDistance * 1.5),
    tp2: roundPrice(roundedEntry + sign * riskDistance * 2.5),
    tp3: roundPrice(roundedEntry + sign * riskDistance * 3.5),
    confluence: {
      htfBias: direction === 'BUY' ? last.close >= mean : last.close <= mean,
      freshZone: Boolean(zone),
      killzone,
      rrAtLeast2: true,
      newsClear: false,
    },
    status: 'PENDING',
    createdAt: last.time,
    zone: zone && { low: roundPrice(zone.low), high: roundPrice(zone.high) },
    annotation,
  };
}

function roundPrice(value: number): number {
  return Math.round(value * 100) / 100;
}

function detectFvg(candles: Candle[], timeframe: BotTimeframe): Setup | null {
  if (candles.length < 3) return null;
  const [first, , third] = candles.slice(-3);
  const buffer = Math.max(0.12, averageTrueRange(candles) * 0.18);
  if (first.high < third.low) {
    const zone = { low: first.high, high: third.low };
    const annotation: SetupAnnotation = {
      kind: 'box',
      label: 'FVG',
      startTime: first.time,
      endTime: third.time,
      top: zone.high,
      bottom: zone.low,
      side: 'BUY',
    };
    return makeSetup(candles, timeframe, 'FVG', 'BUY', (zone.low + zone.high) / 2, zone.low - buffer, zone, annotation);
  }
  if (first.low > third.high) {
    const zone = { low: third.high, high: first.low };
    const annotation: SetupAnnotation = {
      kind: 'box',
      label: 'FVG',
      startTime: first.time,
      endTime: third.time,
      top: zone.high,
      bottom: zone.low,
      side: 'SELL',
    };
    return makeSetup(candles, timeframe, 'FVG', 'SELL', (zone.low + zone.high) / 2, zone.high + buffer, zone, annotation);
  }
  return null;
}

function detectIfvg(candles: Candle[], timeframe: BotTimeframe): Setup | null {
  if (candles.length < 5) return null;
  const lastIndex = candles.length - 1;
  const last = candles[lastIndex];
  const previous = candles[lastIndex - 1];
  const start = Math.max(0, candles.length - 12);
  const buffer = Math.max(0.12, averageTrueRange(candles) * 0.18);

  for (let index = lastIndex - 3; index >= start; index -= 1) {
    const first = candles[index];
    const third = candles[index + 2];
    if (first.high < third.low && previous.close >= first.high && last.close < first.high) {
      const zone = { low: first.high, high: third.low };
      const annotation: SetupAnnotation = {
        kind: 'box',
        label: 'IFVG',
        startTime: first.time,
        endTime: last.time,
        top: zone.high,
        bottom: zone.low,
        side: 'SELL',
      };
      return makeSetup(candles, timeframe, 'IFVG', 'SELL', zone.low, zone.high + buffer, zone, annotation);
    }
    if (first.low > third.high && previous.close <= first.low && last.close > first.low) {
      const zone = { low: third.high, high: first.low };
      const annotation: SetupAnnotation = {
        kind: 'box',
        label: 'IFVG',
        startTime: first.time,
        endTime: last.time,
        top: zone.high,
        bottom: zone.low,
        side: 'BUY',
      };
      return makeSetup(candles, timeframe, 'IFVG', 'BUY', zone.high, zone.low - buffer, zone, annotation);
    }
  }
  return null;
}

function detectMsnr(candles: Candle[], timeframe: BotTimeframe): Setup | null {
  if (candles.length < 2) return null;
  const previous = candles[candles.length - 2];
  const last = candles[candles.length - 1];
  const buffer = Math.max(0.12, averageTrueRange(candles) * 0.18);
  const previousBull = previous.close >= previous.open;
  const currentBull = last.close >= last.open;

  if (previousBull && !currentBull) {
    const zone = { low: previous.close - buffer * 0.25, high: previous.close + buffer * 0.25 };
    return makeSetup(candles, timeframe, 'MSNR', 'SELL', previous.close, Math.max(previous.high, last.high) + buffer, zone, {
      kind: 'level', label: 'MSNR', startTime: previous.time, price: previous.close, side: 'SELL',
    });
  }
  if (!previousBull && currentBull) {
    const zone = { low: previous.close - buffer * 0.25, high: previous.close + buffer * 0.25 };
    return makeSetup(candles, timeframe, 'MSNR', 'BUY', previous.close, Math.min(previous.low, last.low) - buffer, zone, {
      kind: 'level', label: 'MSNR', startTime: previous.time, price: previous.close, side: 'BUY',
    });
  }
  if (previousBull === currentBull && Math.abs(last.open - previous.close) <= buffer) {
    const direction = currentBull ? 'BUY' : 'SELL';
    const zone = { low: previous.close - buffer * 0.25, high: previous.close + buffer * 0.25 };
    return makeSetup(
      candles,
      timeframe,
      'MSNR',
      direction,
      previous.close,
      currentBull ? Math.min(previous.low, last.low) - buffer : Math.max(previous.high, last.high) + buffer,
      zone,
      { kind: 'level', label: 'MSNR', startTime: previous.time, price: previous.close, side: direction },
    );
  }
  return null;
}

function detectSbrRbs(candles: Candle[], timeframe: BotTimeframe): Setup | null {
  if (candles.length < 8) return null;
  const last = candles[candles.length - 1];
  const breakout = candles[candles.length - 2];
  const prior = candles.slice(-8, -3);
  const resistance = Math.max(...prior.map(candle => candle.high));
  const support = Math.min(...prior.map(candle => candle.low));
  const tolerance = Math.max(0.15, averageTrueRange(candles) * 0.2);
  const buffer = Math.max(0.12, averageTrueRange(candles) * 0.18);

  if (breakout.close > resistance && last.low <= resistance + tolerance && last.close > resistance) {
    return makeSetup(candles, timeframe, 'SBR/RBS', 'BUY', resistance, Math.min(last.low, resistance) - buffer, { low: resistance - tolerance, high: resistance + tolerance }, {
      kind: 'level', label: 'RBS', startTime: breakout.time, price: resistance, side: 'BUY',
    });
  }
  if (breakout.close < support && last.high >= support - tolerance && last.close < support) {
    return makeSetup(candles, timeframe, 'SBR/RBS', 'SELL', support, Math.max(last.high, support) + buffer, { low: support - tolerance, high: support + tolerance }, {
      kind: 'level', label: 'SBR', startTime: breakout.time, price: support, side: 'SELL',
    });
  }
  return null;
}

function detectStructureBreak(candles: Candle[], timeframe: BotTimeframe): Setup | null {
  if (candles.length < 8) return null;
  const last = candles[candles.length - 1];
  const previous = candles[candles.length - 2];
  const swing = candles.slice(-8, -1);
  const high = Math.max(...swing.map(candle => candle.high));
  const low = Math.min(...swing.map(candle => candle.low));
  const buffer = Math.max(0.12, averageTrueRange(candles) * 0.18);
  const tolerance = Math.max(0.15, averageTrueRange(candles) * 0.2);

  if (last.close > high && previous.close <= high) {
    const priorTrend: BotDirection = swing[swing.length - 1].close >= swing[0].close ? 'BUY' : 'SELL';
    const annotation: SetupAnnotation = {
      kind: 'break',
      label: priorTrend === 'BUY' ? 'BOS' : 'CHoCH',
      startTime: swing[0].time,
      endTime: last.time,
      price: high,
      side: 'BUY',
    };
    return makeSetup(candles, timeframe, 'BOS/CHoCH', 'BUY', high, Math.min(last.low, high) - buffer, { low: high - tolerance, high: high + tolerance }, annotation);
  }
  if (last.close < low && previous.close >= low) {
    const priorTrend: BotDirection = swing[swing.length - 1].close >= swing[0].close ? 'BUY' : 'SELL';
    const annotation: SetupAnnotation = {
      kind: 'break',
      label: priorTrend === 'SELL' ? 'BOS' : 'CHoCH',
      startTime: swing[0].time,
      endTime: last.time,
      price: low,
      side: 'SELL',
    };
    return makeSetup(candles, timeframe, 'BOS/CHoCH', 'SELL', low, Math.max(last.high, low) + buffer, { low: low - tolerance, high: low + tolerance }, annotation);
  }
  return null;
}

function detectQuasimodo(candles: Candle[], timeframe: BotTimeframe): Setup | null {
  if (candles.length < 8) return null;
  const left = candles[candles.length - 8];
  const leftInner = candles[candles.length - 7];
  const head = candles[candles.length - 6];
  const rightInner = candles[candles.length - 5];
  const necklineBars = candles.slice(-4, -2);
  const bos = candles[candles.length - 2];
  const retest = candles[candles.length - 1];
  const necklineHigh = Math.max(...necklineBars.map(candle => candle.high));
  const necklineLow = Math.min(...necklineBars.map(candle => candle.low));
  const tolerance = Math.max(0.2, averageTrueRange(candles) * 0.24);
  const buffer = Math.max(0.12, averageTrueRange(candles) * 0.18);

  const bullishHeadSweep = left.low < leftInner.low && head.low < left.low - tolerance && rightInner.low > head.low;
  if (
    bullishHeadSweep && candles[candles.length - 3].close <= necklineHigh && bos.close > necklineHigh &&
    retest.low <= necklineHigh + tolerance && retest.close > necklineHigh
  ) {
    return makeSetup(candles, timeframe, 'QM', 'BUY', necklineHigh, Math.min(head.low, retest.low) - buffer, { low: necklineHigh - tolerance, high: necklineHigh + tolerance }, {
      kind: 'qm',
      label: 'QM',
      points: [
        { time: left.time, price: left.low, tag: 'L' },
        { time: leftInner.time, price: leftInner.low, tag: 'HL' },
        { time: head.time, price: head.low, tag: 'QM' },
        { time: rightInner.time, price: rightInner.low, tag: 'HL' },
        { time: bos.time, price: necklineHigh, tag: 'BOS' },
        { time: retest.time, price: necklineHigh, tag: 'Retest' },
      ],
      necklinePrice: necklineHigh,
      side: 'BUY',
    });
  }

  const bearishHeadSweep = left.high > leftInner.high && head.high > left.high + tolerance && rightInner.high < head.high;
  if (
    bearishHeadSweep && candles[candles.length - 3].close >= necklineLow && bos.close < necklineLow &&
    retest.high >= necklineLow - tolerance && retest.close < necklineLow
  ) {
    return makeSetup(candles, timeframe, 'QM', 'SELL', necklineLow, Math.max(head.high, retest.high) + buffer, { low: necklineLow - tolerance, high: necklineLow + tolerance }, {
      kind: 'qm',
      label: 'QM',
      points: [
        { time: left.time, price: left.high, tag: 'H' },
        { time: leftInner.time, price: leftInner.high, tag: 'LH' },
        { time: head.time, price: head.high, tag: 'QM' },
        { time: rightInner.time, price: rightInner.high, tag: 'LH' },
        { time: bos.time, price: necklineLow, tag: 'BOS' },
        { time: retest.time, price: necklineLow, tag: 'Retest' },
      ],
      necklinePrice: necklineLow,
      side: 'SELL',
    });
  }
  return null;
}

export function detectSetups(
  candles: Candle[],
  timeframe: BotTimeframe,
  options: SetupDetectionOptions = {},
): Setup[] {
  if (candles.length < 2 || (options.entryTimeframes && !options.entryTimeframes.includes(timeframe))) return [];
  const last = candles[candles.length - 1];
  if (options.scanBaselineMs !== undefined && last.time + timeframeMilliseconds[timeframe] <= options.scanBaselineMs) return [];
  const candidates = [
    detectFvg(candles, timeframe),
    detectIfvg(candles, timeframe),
    detectMsnr(candles, timeframe),
    detectSbrRbs(candles, timeframe),
    detectStructureBreak(candles, timeframe),
    detectQuasimodo(candles, timeframe),
  ].filter((setup): setup is Setup => setup !== null)
    .map(setup => ({
      ...setup,
      confluence: { ...setup.confluence, newsClear: options.newsClearConfirmed ?? false },
    }))
    .filter(setup => !options.enabledMethods || options.enabledMethods.includes(setup.method))
    .filter(setup => !options.allowedDirections || options.allowedDirections.includes(setup.direction))
    .filter(setup => Object.values(setup.confluence).filter(Boolean).length >= (options.minConfluence ?? 4))
    .sort(options.focusMode && options.compareSetups
      ? options.compareSetups
      : (a, b) => Object.values(b.confluence).filter(Boolean).length - Object.values(a.confluence).filter(Boolean).length);

  const existing = options.existingSetups ?? [];
  if (options.focusMode && existing.some(setup => setup.status === 'PENDING' || setup.status === 'ONGOING')) return [];
  const activeStatuses: SetupStatus[] = ['PENDING', 'ONGOING', 'TP1 HIT'];
  let activeCount = options.focusMode ? 0 : existing.filter(setup =>
    setup.timeframe === timeframe && activeStatuses.includes(setup.status),
  ).length;
  const maxActive = options.focusMode ? 1 : options.maxActiveSetups ?? 2;
  const cooldown = options.cooldownBars ?? 8;
  const lastTime = candles[candles.length - 1].time;
  const accepted: Setup[] = [];

  for (const candidate of candidates) {
    if (activeCount >= maxActive) break;
    const hasSameCandleSignal = existing.some(setup =>
      setup.timeframe === candidate.timeframe && setup.createdAt === candidate.createdAt,
    ) || accepted.some(setup =>
      setup.timeframe === candidate.timeframe && setup.createdAt === candidate.createdAt,
    );
    if (hasSameCandleSignal) continue;

    const coolingDown = existing.some(setup =>
      setup.method === candidate.method &&
      setup.timeframe === candidate.timeframe &&
      lastTime - setup.createdAt < timeframeMilliseconds[timeframe] * cooldown,
    );
    if (coolingDown) continue;

    accepted.push(candidate);
    activeCount += 1;
  }
  return options.focusMode ? accepted.slice(0, 1) : accepted;
}

export function updateSetupWithCandle(setup: Setup, candle: Candle, timeframe: BotTimeframe): Setup {
  if (['TP2 HIT', 'TP3 HIT', 'CUT LOSS', 'EXPIRED'].includes(setup.status)) return setup;
  const isBuy = setup.direction === 'BUY';
  if (setup.status === 'PENDING') {
    const interval = timeframeMilliseconds[timeframe];
    if (candle.time <= setup.createdAt) return setup;
    const risk = Math.abs(setup.entry - setup.initialSl);
    const touchedEntry = setupEntryFilled(setup, candle);
    const movedOneR = isBuy
      ? setupTargetHit(setup, candle, setup.entry + risk)
      : setupTargetHit(setup, candle, setup.entry - risk);
    if (candle.time - setup.createdAt > interval * 12 || (!touchedEntry && movedOneR)) {
      return { ...setup, status: 'EXPIRED' };
    }
    if (!touchedEntry) return setup;
  }

  const active = setup.status === 'PENDING' ? { ...setup, status: 'ONGOING' as const } : setup;
  const stopped = setupStopHit(active, candle, active.sl);
  if (stopped) {
    const breakeven = active.status === 'TP1 HIT' || active.status === 'TP2 HIT';
    return { ...active, status: 'CUT LOSS', resultR: breakeven ? 0 : -1 };
  }

  const hit = (target: number) => setupTargetHit(active, candle, target);
  if (hit(active.tp3)) return { ...active, status: 'TP3 HIT', resultR: 3.5 };
  if (hit(active.tp2)) return { ...active, status: 'TP2 HIT', sl: active.entry, resultR: 2.5 };
  if (hit(active.tp1)) return { ...active, status: 'TP1 HIT', sl: active.entry };
  return active;
}

function hashNoise(index: number, salt: number): number {
  const value = Math.sin((index + 1) * 127.1 + salt * 311.7) * 43_758.5453;
  return value - Math.floor(value);
}

export function nextSimulationCandle(previous: Candle, index: number, timeframe: BotTimeframe): Candle {
  const drift = Math.sin(index / 8) * 0.18;
  const gap = index % 19 === 0 ? (Math.floor(index / 19) % 2 === 0 ? 2.4 : -2.4) : 0;
  const open = previous.close + gap + (hashNoise(index, 1) - 0.5) * 0.24;
  const close = open + (hashNoise(index, 2) - 0.48) * 1.6 + drift;
  const wick = 0.25 + hashNoise(index, 3) * 0.7;
  const interval = timeframeMilliseconds[timeframe];
  return {
    time: previous.time + interval,
    open: roundPrice(open),
    close: roundPrice(close),
    high: roundPrice(Math.max(open, close) + wick),
    low: roundPrice(Math.min(open, close) - wick * (0.7 + hashNoise(index, 4) * 0.5)),
  };
}

export function createSimulationCandles(count: number, timeframe: BotTimeframe): Candle[] {
  const interval = timeframeMilliseconds[timeframe];
  const now = Math.floor(Date.now() / interval) * interval;
  let candles: Candle[] = [{
    time: now - (count - 1) * interval,
    open: 2648.2,
    close: 2649.1,
    high: 2649.8,
    low: 2647.7,
  }];
  for (let index = 1; index < count; index += 1) {
    candles = [...candles, nextSimulationCandle(candles[candles.length - 1], index, timeframe)];
  }
  return candles;
}

export function mergeSetups(current: Setup[], detected: Setup[]): Setup[] {
  const known = new Set(current.map(setup => setup.id));
  return [...current, ...detected.filter(setup => !known.has(setup.id))].slice(-500);
}
