import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, ArrowDownRight, ArrowUpRight, Bot, ChevronDown, Pause, Play,
  RefreshCw, RotateCcw, SkipForward, Trash2,
} from 'lucide-react';
import {
  CandlestickSeries, ColorType, CrosshairMode, LineStyle, createChart,
  type CandlestickData, type IChartApi, type IPriceLine, type ISeriesApi, type Time, type UTCTimestamp,
} from 'lightweight-charts';
import {
  BOT_METHODS, BOT_TIMEFRAMES, createSimulationCandles, detectSetups, mergeSetups,
  getHistorySetupStatus, nextSimulationCandle, updateSetupWithCandle,
  type BotMethod, type BotTimeframe, type Candle, type Setup, type SetupAnnotation, type SetupDetectionOptions, type SetupFeedMode, type SetupStatus,
} from '../utils/setupDetector';
import {
  deleteBotSignals, loadBotSyncSnapshot, normalizeSyncedBotSettings,
  subscribeToBotSync, toSyncedBotSettings, upsertBotSettings, upsertBotSignals,
  type SyncedBotSettings,
} from '../utils/botSync';

const SETUPS_STORAGE_KEY = 'pipfolio.entry-bot.setups.v1';
const API_KEY_STORAGE_KEY = 'pipfolio.entry-bot.twelvedata-key.v1';
const BOT_SETTINGS_STORAGE_KEY = 'pipfolio.entry-bot.settings.v1';
const BOT_DATA_CHANGED_EVENT = 'pipfolio:bot-data-changed';
const TIMEFRAME_API: Record<BotTimeframe, string> = { M5: '5min', M15: '15min', H1: '1h', H4: '4h' };
const TIMEFRAME_MS: Record<BotTimeframe, number> = { M5: 5 * 60_000, M15: 15 * 60_000, H1: 60 * 60_000, H4: 4 * 60 * 60_000 };
const LIVE_REQUEST_INTERVAL_MS = 8_000;
const SCAN_TIMEFRAMES: BotTimeframe[] = ['H4', 'H1', 'M15', 'M5'];
const DEFAULT_ENTRY_TIMEFRAMES: BotTimeframe[] = ['M15', 'M5'];
type ScanInterval = 'manual' | '15m' | '30m';
interface BotSettings {
  enabled: boolean;
  interval: ScanInterval;
  focusMode: 'focus' | 'all';
  scanBaselineMs: number;
  lastScannedAt: number | null;
  nextScanAt: number | null;
  creditsDate: string;
  creditsToday: number;
  enabledMethods: BotMethod[];
  minConfluence: 3 | 4 | 5;
  newsClearConfirmed: boolean;
  withHtfBiasOnly: boolean;
  includeHigherTimeframeEntries: boolean;
  showZoneOverlay: boolean;
}

function scanIntervalMilliseconds(interval: ScanInterval): number | null {
  if (interval === '15m') return 15 * 60_000;
  if (interval === '30m') return 30 * 60_000;
  return null;
}

const DEFAULT_METHODS: BotMethod[] = ['FVG', 'IFVG', 'MSNR'];
const STATUS_OPTIONS: SetupStatus[] = ['PENDING', 'ONGOING', 'TP1 HIT', 'TP2 HIT', 'TP3 HIT', 'CUT LOSS', 'EXPIRED'];
const CONFLUENCE_LABELS = [
  ['htfBias', 'HTF bias'],
  ['freshZone', 'Fresh zone'],
  ['killzone', 'London / NY MYT killzone'],
  ['rrAtLeast2', 'R:R >= 1:2'],
  ['newsClear', 'News-clear'],
] as const;

function isSetup(value: unknown): value is Setup {
  if (!value || typeof value !== 'object') return false;
  const setup = value as Partial<Setup>;
  return typeof setup.id === 'string' &&
    typeof setup.entry === 'number' &&
    typeof setup.sl === 'number' &&
    typeof setup.createdAt === 'number' &&
    BOT_METHODS.includes(setup.method as BotMethod) &&
    BOT_TIMEFRAMES.includes(setup.timeframe as BotTimeframe);
}

function loadStoredSetups(): Setup[] {
  try {
    const raw = window.localStorage.getItem(SETUPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isSetup).slice(-500) : [];
  } catch {
    return [];
  }
}

function loadStoredApiKey(fallback: string): string {
  try {
    return window.localStorage.getItem(API_KEY_STORAGE_KEY) || fallback;
  } catch {
    return fallback;
  }
}

function mytDateKey(timestamp = Date.now()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(timestamp);
}

function formatMytTimestamp(timestamp: number | null): string {
  if (!timestamp) return '—';
  return new Intl.DateTimeFormat('en-MY', {
    timeZone: 'Asia/Kuala_Lumpur',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(timestamp);
}

function loadBotSettings(): BotSettings {
  const defaults: BotSettings = {
    enabled: false,
    interval: '15m',
    focusMode: 'focus',
    scanBaselineMs: Date.now(),
    lastScannedAt: null,
    nextScanAt: null,
    creditsDate: mytDateKey(),
    creditsToday: 0,
    enabledMethods: DEFAULT_METHODS,
    minConfluence: 4,
    newsClearConfirmed: false,
    withHtfBiasOnly: true,
    includeHigherTimeframeEntries: false,
    showZoneOverlay: true,
  };
  try {
    const raw = window.localStorage.getItem(BOT_SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const saved: unknown = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return defaults;
    const value = saved as Partial<BotSettings>;
    const today = mytDateKey();
    const synced: SyncedBotSettings = normalizeSyncedBotSettings({
      botEnabled: value.enabled,
      interval: value.interval,
      focusMode: value.focusMode,
      scanBaselineMs: value.scanBaselineMs,
      lastScannedMs: value.lastScannedAt,
      creditsUsed: value.creditsToday,
      creditsDate: value.creditsDate,
      enabledMethods: value.enabledMethods,
      minConfluence: value.minConfluence,
      newsClearConfirmed: value.newsClearConfirmed,
      withHtfBiasOnly: value.withHtfBiasOnly,
      includeHigherTimeframeEntries: value.includeHigherTimeframeEntries,
      showZoneOverlay: value.showZoneOverlay,
    }, toSyncedBotSettings(defaults, defaults));
    return {
      ...defaults,
      enabled: synced.botEnabled,
      interval: synced.interval,
      focusMode: synced.focusMode,
      scanBaselineMs: synced.scanBaselineMs,
      lastScannedAt: synced.lastScannedMs,
      creditsDate: today,
      creditsToday: synced.creditsDate === today ? synced.creditsUsed : 0,
      enabledMethods: synced.enabledMethods,
      minConfluence: synced.minConfluence,
      newsClearConfirmed: synced.newsClearConfirmed,
      withHtfBiasOnly: synced.withHtfBiasOnly,
      includeHigherTimeframeEntries: synced.includeHigherTimeframeEntries,
      showZoneOverlay: synced.showZoneOverlay,
    };
  } catch {
    return defaults;
  }
}

function localPrice(value: number): string {
  return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function setupEntryMatchesCandles(setup: Setup, candles: Candle[]): boolean {
  if (!candles.length) return false;
  const low = Math.min(...candles.map(candle => candle.low));
  const high = Math.max(...candles.map(candle => candle.high));
  const padding = Math.max((high - low) * 0.05, 20);
  return setup.entry >= low - padding && setup.entry <= high + padding;
}

function isActive(setup: Setup): boolean {
  return ['PENDING', 'ONGOING', 'TP1 HIT'].includes(setup.status);
}

function statusStyle(status: SetupStatus): string {
  if (status === 'TP2 HIT' || status === 'TP3 HIT') return 'border-mint/40 bg-mint/10 text-mint';
  if (status === 'CUT LOSS') return 'border-loss/40 bg-loss/10 text-loss';
  if (status === 'EXPIRED') return 'border-slate-500/40 bg-slate-500/10 text-slate-400';
  return 'border-amber-400/40 bg-amber-400/10 text-amber-300';
}

function historyStatusStyle(setup: Setup): string {
  return getHistorySetupStatus(setup) === 'BREAKEVEN'
    ? 'border-slate-400/30 bg-slate-400/10 text-slate-300'
    : statusStyle(setup.status);
}

function toLiveCandle(values: { datetime: string; open: string; high: string; low: string; close: string }): Candle {
  const time = Date.parse(`${values.datetime.replace(' ', 'T')}+08:00`);
  return {
    time,
    open: Number(values.open),
    high: Number(values.high),
    low: Number(values.low),
    close: Number(values.close),
  };
}

function formatMyTime(time: Time): string {
  const date = typeof time === 'number'
    ? new Date(time * 1000)
    : typeof time === 'string'
      ? new Date(`${time}T00:00:00Z`)
      : new Date(Date.UTC(time.year, time.month - 1, time.day));
  return new Intl.DateTimeFormat('en-MY', {
    timeZone: 'Asia/Kuala_Lumpur',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

type MarketBias = 'Bullish' | 'Bearish' | 'Ranging';

function getMarketBias(candles: Candle[] | undefined): MarketBias {
  if (!candles || candles.length < 21) return 'Ranging';
  const closes = candles.map(candle => candle.close);
  const ema = (period: number) => {
    const multiplier = 2 / (period + 1);
    return closes.slice(-period * 3).reduce((current, close, index) =>
      index === 0 ? close : close * multiplier + current * (1 - multiplier),
    closes[0]);
  };
  const fastEma = ema(9);
  const slowEma = ema(21);
  const last = closes[closes.length - 1];
  const previous = closes[closes.length - 6];
  if (last > fastEma && fastEma > slowEma && last > previous) return 'Bullish';
  if (last < fastEma && fastEma < slowEma && last < previous) return 'Bearish';
  return 'Ranging';
}

function setupConfluenceScore(setup: Setup): number {
  return Object.values(setup.confluence).filter(Boolean).length;
}

function isFocusLock(setup: Setup): boolean {
  return setup.status === 'PENDING' || setup.status === 'ONGOING';
}

function isAPlusAligned(setup: Setup, h4Bias: MarketBias, h1Bias: MarketBias): boolean {
  const expected = setup.direction === 'BUY' ? 'Bullish' : 'Bearish';
  return h4Bias === expected && h1Bias === expected && setupConfluenceScore(setup) >= 4;
}

function compareFocusSetups(
  a: Setup,
  b: Setup,
  h4Bias: MarketBias,
  h1Bias: MarketBias,
): number {
  const alignedRank = (setup: Setup) => Number(isAPlusAligned(setup, h4Bias, h1Bias));
  const timeframeRank: Record<BotTimeframe, number> = { M15: 3, M5: 2, H1: 1, H4: 0 };
  return alignedRank(b) - alignedRank(a) ||
    setupConfluenceScore(b) - setupConfluenceScore(a) ||
    Math.abs(a.entry - a.initialSl) - Math.abs(b.entry - b.initialSl) ||
    timeframeRank[b.timeframe] - timeframeRank[a.timeframe] ||
    b.createdAt - a.createdAt;
}

function getMytSession(timestamp: number): 'Asia' | 'London' | 'New York' {
  const hour = Number(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kuala_Lumpur',
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(timestamp));
  if (hour >= 8 && hour < 15) return 'Asia';
  if (hour >= 15 && hour < 20) return 'London';
  return 'New York';
}

async function requestLiveCandles(key: string, timeframe: BotTimeframe): Promise<Candle[]> {
  const params = new URLSearchParams({
    symbol: 'XAU/USD',
    interval: TIMEFRAME_API[timeframe],
    outputsize: '200',
    timezone: 'Asia/Kuala_Lumpur',
    apikey: key,
  });
  const response = await fetch(`https://api.twelvedata.com/time_series?${params}`);
  if (!response.ok) throw new Error(`Twelve Data request failed (${response.status}).`);
  const payload: unknown = await response.json();
  if (!payload || typeof payload !== 'object' || !('values' in payload) || !Array.isArray(payload.values)) {
    const message = payload && typeof payload === 'object' && 'message' in payload && typeof payload.message === 'string'
      ? payload.message
      : 'Twelve Data did not return candle data.';
    throw new Error(message);
  }
  const candles = payload.values
    .map(value => toLiveCandle(value as { datetime: string; open: string; high: string; low: string; close: string }))
    .filter(candle => Number.isFinite(candle.time) && Number.isFinite(candle.close))
    .sort((a, b) => a.time - b.time);
  if (candles.length < 3) throw new Error('Twelve Data returned too few candles.');
  return candles;
}

let lastLiveRequestAt = 0;

async function requestLiveCandlesThrottled(key: string, timeframe: BotTimeframe): Promise<Candle[]> {
  const wait = Math.max(0, LIVE_REQUEST_INTERVAL_MS - (Date.now() - lastLiveRequestAt));
  if (wait > 0) await new Promise(resolve => window.setTimeout(resolve, wait));
  lastLiveRequestAt = Date.now();
  return requestLiveCandles(key, timeframe);
}

function isSetupAnnotation(value: unknown): value is SetupAnnotation {
  if (!value || typeof value !== 'object') return false;
  const annotation = value as Record<string, unknown>;
  const validSide = annotation.side === 'BUY' || annotation.side === 'SELL';
  const finite = (item: unknown) => typeof item === 'number' && Number.isFinite(item);
  if (!validSide) return false;
  if (annotation.kind === 'box') {
    return (annotation.label === 'FVG' || annotation.label === 'IFVG') &&
      finite(annotation.startTime) && finite(annotation.endTime) &&
      finite(annotation.top) && finite(annotation.bottom);
  }
  if (annotation.kind === 'level') {
    return (annotation.label === 'MSNR' || annotation.label === 'SBR' || annotation.label === 'RBS') &&
      finite(annotation.startTime) && finite(annotation.price);
  }
  if (annotation.kind === 'break') {
    return (annotation.label === 'BOS' || annotation.label === 'CHoCH') &&
      finite(annotation.startTime) && finite(annotation.endTime) && finite(annotation.price);
  }
  if (annotation.kind === 'qm') {
    return annotation.label === 'QM' && finite(annotation.necklinePrice) &&
      Array.isArray(annotation.points) &&
      annotation.points.every(point => point && typeof point === 'object' &&
        finite((point as Record<string, unknown>).time) &&
        finite((point as Record<string, unknown>).price) &&
        typeof (point as Record<string, unknown>).tag === 'string');
  }
  return false;
}

function CandleChart({
  candles,
  setup,
  timeframe,
  showZoneOverlay,
}: {
  candles: Candle[];
  setup: Setup | null;
  timeframe: BotTimeframe;
  showZoneOverlay: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const firstTimeRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number | null>(null);
  const timeframeRef = useRef(timeframe);
  const setupLevelsRef = useRef<number[]>([]);
  const annotationRef = useRef<SetupAnnotation | null>(null);
  const drawOverlayRef = useRef<() => void>(() => undefined);
  const [crosshairData, setCrosshairData] = useState<CandlestickData<Time> | null>(null);
  const latest = candles[candles.length - 1];

  useEffect(() => {
    if (!containerRef.current) return undefined;
    const container = containerRef.current;
    const previousPosition = container.style.position;
    if (!previousPosition) container.style.position = 'relative';
    const chart = createChart(container, {
      width: container.clientWidth || 640,
      height: container.clientHeight || 360,
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: '#0A1522' },
        textColor: '#94A3B8',
        attributionLogo: true,
      },
      grid: {
        vertLines: { color: '#23364C' },
        horzLines: { color: '#23364C' },
      },
      rightPriceScale: {
        visible: true,
        autoScale: true,
        borderColor: '#23364C',
        scaleMargins: { top: 0.1, bottom: 0.18 },
      },
      leftPriceScale: { visible: false },
      timeScale: {
        visible: true,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 8,
        borderColor: '#23364C',
        tickMarkFormatter: (time: Time) => formatMyTime(time),
      },
      localization: {
        locale: 'en-MY',
        timeFormatter: (time: Time) => `${formatMyTime(time)} MYT`,
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: '#64748B', width: 1, style: LineStyle.Dashed, labelBackgroundColor: '#23364C' },
        horzLine: { color: '#64748B', width: 1, style: LineStyle.Dashed, labelBackgroundColor: '#23364C' },
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true },
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor: '#4ADE80',
      downColor: '#F87171',
      borderUpColor: '#4ADE80',
      borderDownColor: '#F87171',
      wickUpColor: '#4ADE80',
      wickDownColor: '#F87171',
      lastValueVisible: true,
      priceLineVisible: true,
      priceLineColor: '#52D1B8',
      priceLineStyle: LineStyle.Solid,
      priceLineWidth: 1,
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      autoscaleInfoProvider: original => {
        const info = original();
        const levels = setupLevelsRef.current;
        if (!info || levels.length === 0) return info;
        const minValue = Math.min(info.priceRange.minValue, ...levels);
        const maxValue = Math.max(info.priceRange.maxValue, ...levels);
        const padding = Math.max((maxValue - minValue) * 0.12, 0.5);
        return {
          ...info,
          priceRange: { minValue: minValue - padding, maxValue: maxValue + padding },
        };
      },
    });
    const onCrosshairMove = (param: Parameters<typeof chart.subscribeCrosshairMove>[0] extends (arg: infer P) => void ? P : never) => {
      const data = param.seriesData.get(series);
      setCrosshairData(data && 'open' in data ? data as CandlestickData<Time> : null);
    };
    chart.subscribeCrosshairMove(onCrosshairMove);
    const overlayCanvas = document.createElement('canvas');
    overlayCanvas.setAttribute('aria-hidden', 'true');
    overlayCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;';
    container.appendChild(overlayCanvas);
    const drawOverlay = () => {
      const context = overlayCanvas.getContext('2d');
      if (!context) return;
      const pixelRatio = window.devicePixelRatio || 1;
      const width = container.clientWidth;
      const height = container.clientHeight;
      overlayCanvas.width = Math.round(width * pixelRatio);
      overlayCanvas.height = Math.round(height * pixelRatio);
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      context.clearRect(0, 0, width, height);

      const annotation = annotationRef.current;
      if (!annotation || width === 0 || height === 0) return;
      const pane = chart.paneSize();
      const paneWidth = Math.min(width, pane.width);
      const paneHeight = Math.min(height, pane.height);
      const timeToX = (timestamp: number) => chart.timeScale().timeToCoordinate(
        Math.floor(timestamp / 1000) as UTCTimestamp,
      );
      const priceToY = (price: number) => series.priceToCoordinate(price);
      const color = annotation.side === 'BUY' ? '#52D1B8' : '#EF5F72';
      const fill = annotation.side === 'BUY' ? 'rgba(82, 209, 184, 0.14)' : 'rgba(239, 95, 114, 0.14)';
      const label = (text: string, x: number, y: number) => {
        context.font = '600 10px ui-sans-serif, system-ui, sans-serif';
        context.textBaseline = 'middle';
        const textWidth = context.measureText(text).width;
        const labelX = Math.max(3, Math.min(x, paneWidth - textWidth - 10));
        const labelY = Math.max(8, Math.min(y, paneHeight - 8));
        context.fillStyle = 'rgba(10, 21, 34, 0.92)';
        context.fillRect(labelX, labelY - 7, textWidth + 8, 14);
        context.fillStyle = color;
        context.fillText(text, labelX + 4, labelY);
      };

      context.save();
      context.beginPath();
      context.rect(0, 0, paneWidth, paneHeight);
      context.clip();
      context.lineWidth = 1.5;
      context.strokeStyle = color;
      context.fillStyle = fill;

      if (annotation.kind === 'box') {
        const x1 = timeToX(annotation.startTime);
        const x2 = timeToX(annotation.endTime);
        const y1 = priceToY(annotation.top);
        const y2 = priceToY(annotation.bottom);
        if (x1 !== null && x2 !== null && y1 !== null && y2 !== null) {
          const left = Math.min(x1, x2);
          const top = Math.min(y1, y2);
          const boxWidth = Math.max(2, Math.abs(x2 - x1));
          const boxHeight = Math.max(2, Math.abs(y2 - y1));
          context.fillRect(left, top, boxWidth, boxHeight);
          context.strokeRect(left, top, boxWidth, boxHeight);
          label(annotation.label, left + 4, top + 10);
        }
      } else if (annotation.kind === 'level') {
        const x1 = timeToX(annotation.startTime);
        const y = priceToY(annotation.price);
        if (x1 !== null && y !== null) {
          context.setLineDash([5, 4]);
          context.beginPath();
          context.moveTo(x1, y);
          context.lineTo(paneWidth - 2, y);
          context.stroke();
          context.setLineDash([]);
          label(annotation.label, x1 + 4, y - 10);
        }
      } else if (annotation.kind === 'break') {
        const x1 = timeToX(annotation.startTime);
        const x2 = timeToX(annotation.endTime);
        const y = priceToY(annotation.price);
        if (x1 !== null && x2 !== null && y !== null) {
          context.setLineDash([4, 3]);
          context.beginPath();
          context.moveTo(x1, y);
          context.lineTo(x2, y);
          context.stroke();
          context.setLineDash([]);
          label(annotation.label, x2 + 4, y - 10);
        }
      } else {
        const points = annotation.points
          .map(point => ({ ...point, x: timeToX(point.time), y: priceToY(point.price) }))
          .filter((point): point is typeof point & { x: number; y: number } => point.x !== null && point.y !== null);
        if (points.length) {
          context.beginPath();
          points.forEach((point, index) => {
            if (index === 0) context.moveTo(point.x, point.y);
            else context.lineTo(point.x, point.y);
          });
          context.stroke();
          points.forEach(point => {
            context.beginPath();
            context.arc(point.x, point.y, 3, 0, Math.PI * 2);
            context.fillStyle = color;
            context.fill();
            label(point.tag, point.x + 5, point.y + (annotation.side === 'BUY' ? 11 : -11));
          });
          const y = priceToY(annotation.necklinePrice);
          const first = points[0];
          if (y !== null) {
            context.setLineDash([5, 4]);
            context.beginPath();
            context.moveTo(first.x, y);
            context.lineTo(paneWidth - 2, y);
            context.stroke();
            context.setLineDash([]);
            label('QM neckline', first.x + 4, y - 10);
          }
        }
      }
      context.restore();
    };
    drawOverlayRef.current = drawOverlay;
    const onVisibleRangeChange = () => drawOverlay();
    chart.timeScale().subscribeVisibleLogicalRangeChange(onVisibleRangeChange);
    const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(drawOverlay);
    resizeObserver?.observe(container);
    chartRef.current = chart;
    seriesRef.current = series;

    return () => {
      chart.unsubscribeCrosshairMove(onCrosshairMove);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(onVisibleRangeChange);
      resizeObserver?.disconnect();
      priceLinesRef.current.forEach(line => series.removePriceLine(line));
      priceLinesRef.current = [];
      overlayCanvas.remove();
      drawOverlayRef.current = () => undefined;
      chart.remove();
      container.style.position = previousPosition;
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!chart || !series || candles.length === 0) return;
    const data: CandlestickData<Time>[] = candles.map(candle => ({
      time: Math.floor(candle.time / 1000) as UTCTimestamp,
      open: candle.open,
      high: candle.high,
      low: candle.low,
      close: candle.close,
    }));
    const firstTime = Number(data[0].time);
    const lastTime = Number(data[data.length - 1].time);

    if (firstTimeRef.current === null || timeframeRef.current !== timeframe) {
      series.setData(data);
      chart.timeScale().fitContent();
      chart.timeScale().setVisibleLogicalRange({ from: -5, to: data.length + 6 });
    } else if (firstTime !== firstTimeRef.current || lastTime < (lastTimeRef.current ?? 0)) {
      series.setData(data);
    } else {
      const nextBars = data.filter(bar => Number(bar.time) > (lastTimeRef.current ?? 0));
      if (nextBars.length) nextBars.forEach(bar => series.update(bar));
      else if (lastTime === lastTimeRef.current) series.update(data[data.length - 1]);
    }

    firstTimeRef.current = firstTime;
    lastTimeRef.current = lastTime;
    timeframeRef.current = timeframe;
    window.requestAnimationFrame(() => drawOverlayRef.current());
  }, [candles, timeframe]);

  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    priceLinesRef.current.forEach(line => series.removePriceLine(line));
    priceLinesRef.current = [];

    setupLevelsRef.current = setup
      ? [setup.entry, setup.sl, setup.tp1, setup.tp2, setup.tp3]
      : [];
    if (setup) {
      const currentSetup = setup;
      const levels = [
        { name: currentSetup.status === 'TP1 HIT' ? 'Entry / SL → BE' : 'Entry', value: currentSetup.entry, color: currentSetup.status === 'TP1 HIT' ? '#52D1B8' : '#60A5FA', style: LineStyle.Solid, axisLabelVisible: true },
        ...(currentSetup.status === 'TP1 HIT' ? [] : [{ name: 'SL', value: currentSetup.sl, color: '#F87171', style: LineStyle.Dashed, axisLabelVisible: true }]),
        { name: 'TP1', value: currentSetup.tp1, color: '#52D1B8', style: LineStyle.Dotted, axisLabelVisible: false },
        { name: 'TP2', value: currentSetup.tp2, color: '#52D1B8', style: LineStyle.Dashed, axisLabelVisible: false },
        { name: 'TP3', value: currentSetup.tp3, color: '#4ADE80', style: LineStyle.Solid, axisLabelVisible: false },
      ];
      levels.forEach(level => priceLinesRef.current.push(series.createPriceLine({
        price: level.value,
        color: level.color,
        lineWidth: 1,
        lineStyle: level.style,
        axisLabelVisible: level.axisLabelVisible,
        axisLabelColor: level.color,
        axisLabelTextColor: '#0A1522',
        title: `${currentSetup.direction} ${level.name}`,
      })));
    }
    chartRef.current?.priceScale('right').applyOptions({
      autoScale: true,
      scaleMargins: { top: 0.16, bottom: 0.2 },
    });
    window.requestAnimationFrame(() => drawOverlayRef.current());
  }, [setup]);

  useEffect(() => {
    annotationRef.current = showZoneOverlay && setup && setup.timeframe === timeframe &&
      isActive(setup) && isSetupAnnotation(setup.annotation)
      ? setup.annotation
      : null;
    drawOverlayRef.current();
  }, [setup, showZoneOverlay, timeframe]);

  return (
    <div className="w-full min-w-0 overflow-hidden rounded-xl border border-navyLine bg-[#0A1522]">
      <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1 px-3 pt-2 font-mono text-[10px] tabular-nums sm:text-[11px]">
        <span className="text-slate-500">{crosshairData ? formatMyTime(crosshairData.time) : latest ? formatMyTime(Math.floor(latest.time / 1000) as UTCTimestamp) : '—'} MYT</span>
        {(['open', 'high', 'low', 'close'] as const).map(field => (
          <span key={field} className="text-slate-300"><span className="text-slate-500">{field[0].toUpperCase()}</span> {((crosshairData || latest)?.[field] ?? 0).toFixed(2)}</span>
        ))}
      </div>
      <div ref={containerRef} className="h-[320px] w-full sm:h-[390px]" aria-label="Interactive XAUUSD candlestick chart" />
    </div>
  );
}
export default function EntryBot() {
  const envApiKey = import.meta.env.VITE_TWELVE_DATA_KEY as string | undefined;
  const normalizedEnvApiKey = envApiKey?.trim() || '';
  const [timeframe, setTimeframe] = useState<BotTimeframe>('M15');
  const [candles, setCandles] = useState<Candle[]>(() => createSimulationCandles(80, 'M15'));
  const [candleCache, setCandleCache] = useState<Partial<Record<BotTimeframe, Candle[]>>>(() => ({
    M15: createSimulationCandles(80, 'M15'),
  }));
  const [feedModes, setFeedModes] = useState<Partial<Record<BotTimeframe, SetupFeedMode>>>({});
  const [setups, setSetups] = useState<Setup[]>(loadStoredSetups);
  const [botSettings, setBotSettings] = useState<BotSettings>(loadBotSettings);
  const [withHtfBiasOnly, setWithHtfBiasOnly] = useState(() => botSettings.withHtfBiasOnly);
  const [clockNow, setClockNow] = useState(Date.now);
  const [selectedSetupId, setSelectedSetupId] = useState<string | null>(null);
  const [enabledMethods, setEnabledMethods] = useState<BotMethod[]>(() => botSettings.enabledMethods);
  const [includeHigherTimeframeEntries, setIncludeHigherTimeframeEntries] = useState(() => botSettings.includeHigherTimeframeEntries);
  const [minConfluence, setMinConfluence] = useState<3 | 4 | 5>(() => botSettings.minConfluence);
  const [newsClearConfirmed, setNewsClearConfirmed] = useState(() => botSettings.newsClearConfirmed);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [simulationToolsOpen, setSimulationToolsOpen] = useState(false);
  const [liveDataOpen, setLiveDataOpen] = useState(false);
  const [syncReady, setSyncReady] = useState(false);
  const [syncWarning, setSyncWarning] = useState(false);
  const [syncRefreshing, setSyncRefreshing] = useState(false);
  const [syncUserId, setSyncUserId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [apiKey, setApiKey] = useState(() => loadStoredApiKey(''));
  const [manualOverride, setManualOverride] = useState(!normalizedEnvApiKey);
  const [live, setLive] = useState(false);
  const [liveStatus, setLiveStatus] = useState<'SIMULATION' | 'LIVE · REST' | 'LIVE · WS'>('SIMULATION');
  const [liveConnection, setLiveConnection] = useState<{ key: string; timeframe: BotTimeframe } | null>(null);
  const [loadingLive, setLoadingLive] = useState(false);
  const [scanProgress, setScanProgress] = useState('');
  const [initialScanPending, setInitialScanPending] = useState(true);
  const [error, setError] = useState('');
  const [methodFilter, setMethodFilter] = useState<BotMethod | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<SetupStatus | 'ALL'>('ALL');
  const candlesRef = useRef(candles);
  const candleCacheRef = useRef(candleCache);
  const setupsRef = useRef(setups);
  const scanBaselineRef = useRef(botSettings.scanBaselineMs);
  const resetGenerationRef = useRef(0);
  const syncUserIdRef = useRef<string | null>(null);
  const syncLoadGenerationRef = useRef(0);
  const clearSyncQueueRef = useRef<Promise<void>>(Promise.resolve());
  const localDataRevisionRef = useRef(0);
  const syncedSignalsByIdRef = useRef(new Map<string, string>());
  const syncedSettingsHashRef = useRef('');
  const liveLastTime = useRef(0);
  const autoConnectTried = useRef(false);
  const socketRef = useRef<WebSocket | null>(null);
  const simulationIndex = useRef(80);
  const scanPromiseRef = useRef<Promise<boolean> | null>(null);
  const timeframeRef = useRef(timeframe);
  const activeLiveKey = manualOverride ? apiKey.trim() : normalizedEnvApiKey;
  timeframeRef.current = timeframe;
  const enqueueCloudSync = (operation: () => Promise<void>) => {
    clearSyncQueueRef.current = clearSyncQueueRef.current
      .then(operation)
      .catch(error => {
        console.error('Entry Bot cloud sync failed.', error);
        setSyncWarning(true);
      });
  };

  const applySyncedSettings = useCallback((settings: SyncedBotSettings) => {
    const scanIntervalMs = scanIntervalMilliseconds(settings.interval);
    const nextScanAt = settings.botEnabled && scanIntervalMs !== null
      ? (settings.lastScannedMs ?? Date.now()) + scanIntervalMs
      : null;
    const today = mytDateKey();
    const creditsToday = settings.creditsDate === today ? settings.creditsUsed : 0;
    setBotSettings(current => {
      if (
        current.enabled === settings.botEnabled &&
        current.interval === settings.interval &&
        current.scanBaselineMs === settings.scanBaselineMs &&
        current.lastScannedAt === settings.lastScannedMs &&
        current.nextScanAt === nextScanAt &&
        current.creditsToday === creditsToday &&
        current.creditsDate === today &&
        JSON.stringify(current.enabledMethods) === JSON.stringify(settings.enabledMethods) &&
        current.minConfluence === settings.minConfluence &&
        current.newsClearConfirmed === settings.newsClearConfirmed &&
        current.withHtfBiasOnly === settings.withHtfBiasOnly &&
        current.includeHigherTimeframeEntries === settings.includeHigherTimeframeEntries &&
        current.focusMode === settings.focusMode &&
        current.showZoneOverlay === settings.showZoneOverlay
      ) return current;
      return {
        ...current,
        enabled: settings.botEnabled,
        interval: settings.interval,
        scanBaselineMs: settings.scanBaselineMs,
        lastScannedAt: settings.lastScannedMs,
        nextScanAt,
        creditsToday,
        creditsDate: today,
        enabledMethods: settings.enabledMethods,
        minConfluence: settings.minConfluence,
        newsClearConfirmed: settings.newsClearConfirmed,
        withHtfBiasOnly: settings.withHtfBiasOnly,
        includeHigherTimeframeEntries: settings.includeHigherTimeframeEntries,
        focusMode: settings.focusMode,
        showZoneOverlay: settings.showZoneOverlay,
      };
    });
    scanBaselineRef.current = settings.scanBaselineMs;
    setEnabledMethods(settings.enabledMethods);
    setMinConfluence(settings.minConfluence);
    setNewsClearConfirmed(settings.newsClearConfirmed);
    setWithHtfBiasOnly(settings.withHtfBiasOnly);
    setIncludeHigherTimeframeEntries(settings.includeHigherTimeframeEntries);
  }, []);

  const refreshSyncSnapshot = useCallback(async () => {
    const generation = ++syncLoadGenerationRef.current;
    setSyncRefreshing(true);
    try {
      const snapshot = await loadBotSyncSnapshot();
      if (generation !== syncLoadGenerationRef.current) return;
      if (!snapshot.userId) {
        syncUserIdRef.current = null;
        setSyncUserId(null);
        setSyncWarning(false);
        setSyncReady(true);
        return;
      }

      syncUserIdRef.current = snapshot.userId;
      setSyncUserId(snapshot.userId);
      const storedSettings = loadBotSettings();
      const localFallback = toSyncedBotSettings(storedSettings, storedSettings);
      const resolvedSettings = normalizeSyncedBotSettings(snapshot.settings, localFallback);
      let settingsSyncFailed = snapshot.settingsError !== null;
      if (snapshot.settingsError) console.error('Unable to load Entry Bot settings from Supabase.', snapshot.settingsError);
      if (!snapshot.hasSettings && !settingsSyncFailed) {
        try {
          await upsertBotSettings(snapshot.userId, resolvedSettings);
        } catch (error) {
          console.error('Unable to initialize Entry Bot settings in Supabase.', error);
          settingsSyncFailed = true;
        }
      }
      if (generation !== syncLoadGenerationRef.current) return;

      const remoteSetups = snapshot.setups;
      const currentSignalsHash = JSON.stringify(setupsRef.current);
      const remoteSignalsHash = JSON.stringify(remoteSetups);
      const remoteSettingsHash = JSON.stringify(resolvedSettings);
      syncedSignalsByIdRef.current = new Map<string, string>(
        remoteSetups.map(setup => [setup.id, JSON.stringify(setup)]),
      );
      let localCacheFailed = false;
      if (
        remoteSignalsHash !== currentSignalsHash ||
        (syncedSettingsHashRef.current !== '' && remoteSettingsHash !== syncedSettingsHashRef.current)
      ) {
        resetGenerationRef.current += 1;
        localDataRevisionRef.current += 1;
      }
      if (remoteSignalsHash !== currentSignalsHash) {
        setupsRef.current = remoteSetups;
        setSetups(remoteSetups);
      }
      try {
        window.localStorage.setItem(SETUPS_STORAGE_KEY, JSON.stringify(remoteSetups));
      } catch (error) {
        console.error('Unable to cache synced Entry Bot signals locally.', error);
        localCacheFailed = true;
      }
      scanBaselineRef.current = resolvedSettings.scanBaselineMs;
      applySyncedSettings(resolvedSettings);
      syncedSettingsHashRef.current = remoteSettingsHash;
      setSyncWarning(localCacheFailed || settingsSyncFailed);
      setSyncReady(true);
      window.dispatchEvent(new Event(BOT_DATA_CHANGED_EVENT));
    } catch (error) {
      if (generation !== syncLoadGenerationRef.current) return;
      console.error('Unable to load Entry Bot data from Supabase.', error);
      setSyncWarning(true);
      setSyncReady(true);
    } finally {
      if (generation === syncLoadGenerationRef.current) setSyncRefreshing(false);
    }
  }, [applySyncedSettings]);

  useEffect(() => {
    void refreshSyncSnapshot();
    window.addEventListener('focus', refreshSyncSnapshot);
    return () => window.removeEventListener('focus', refreshSyncSnapshot);
  }, [refreshSyncSnapshot]);

  useEffect(() => {
    if (!syncUserId) return undefined;
    let refreshTimer: number | null = null;
    const scheduleRefresh = () => {
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        void refreshSyncSnapshot();
      }, 150);
    };
    const unsubscribe = subscribeToBotSync(
      syncUserId,
      scheduleRefresh,
      scheduleRefresh,
      () => {
        console.error('Entry Bot Supabase Realtime subscription failed.');
        setSyncWarning(true);
      },
    );
    return () => {
      unsubscribe();
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
    };
  }, [refreshSyncSnapshot, syncUserId]);

  useEffect(() => {
    candlesRef.current = candles;
  }, [candles]);

  const rememberCandles = useCallback((selectedTimeframe: BotTimeframe, nextCandles: Candle[]) => {
    const nextCache = { ...candleCacheRef.current, [selectedTimeframe]: nextCandles };
    candleCacheRef.current = nextCache;
    setCandleCache(nextCache);
    if (timeframeRef.current === selectedTimeframe) {
      candlesRef.current = nextCandles;
      setCandles(nextCandles);
    }
  }, []);

  useEffect(() => {
    setupsRef.current = setups;
    try {
      window.localStorage.setItem(SETUPS_STORAGE_KEY, JSON.stringify(setups));
      window.dispatchEvent(new Event(BOT_DATA_CHANGED_EVENT));
    } catch {
      setError('Signal history could not be saved in this browser.');
    }
  }, [setups]);

  useEffect(() => {
    setBotSettings(current => {
      if (
        current.enabledMethods === enabledMethods &&
        current.minConfluence === minConfluence &&
        current.newsClearConfirmed === newsClearConfirmed &&
        current.withHtfBiasOnly === withHtfBiasOnly &&
        current.includeHigherTimeframeEntries === includeHigherTimeframeEntries &&
        current.focusMode === botSettings.focusMode
      ) return current;
      return {
        ...current,
        enabledMethods,
        minConfluence,
        newsClearConfirmed,
        withHtfBiasOnly,
        includeHigherTimeframeEntries,
      };
    });
  }, [botSettings.focusMode, enabledMethods, includeHigherTimeframeEntries, minConfluence, newsClearConfirmed, withHtfBiasOnly]);

  useEffect(() => {
    try {
      window.localStorage.setItem(BOT_SETTINGS_STORAGE_KEY, JSON.stringify(botSettings));
      window.dispatchEvent(new Event(BOT_DATA_CHANGED_EVENT));
    } catch {
      setError('Bot settings could not be saved in this browser.');
    }
  }, [botSettings]);

  useEffect(() => {
    const userId = syncUserIdRef.current;
    if (!syncReady || !userId) return;
    const changedSetups = setups.filter(setup =>
      syncedSignalsByIdRef.current.get(setup.id) !== JSON.stringify(setup),
    );
    if (!changedSetups.length) return;
    enqueueCloudSync(async () => {
      if (userId !== syncUserIdRef.current) return;
      const latestSetups = setupsRef.current.filter(setup =>
        syncedSignalsByIdRef.current.get(setup.id) !== JSON.stringify(setup),
      );
      if (!latestSetups.length) return;
      await upsertBotSignals(userId, latestSetups);
      latestSetups.forEach(setup => {
        syncedSignalsByIdRef.current.set(setup.id, JSON.stringify(setup));
      });
      setSyncWarning(false);
      window.dispatchEvent(new Event(BOT_DATA_CHANGED_EVENT));
    });
  }, [setups, syncReady]);

  useEffect(() => {
    const userId = syncUserIdRef.current;
    if (!syncReady || !userId) return undefined;
    const synced = toSyncedBotSettings(botSettings, {
      enabledMethods,
      minConfluence,
      newsClearConfirmed,
      withHtfBiasOnly,
      includeHigherTimeframeEntries,
      focusMode: botSettings.focusMode,
      showZoneOverlay: botSettings.showZoneOverlay,
    });
    const settingsHash = JSON.stringify(synced);
    if (settingsHash === syncedSettingsHashRef.current) return undefined;
    const revision = localDataRevisionRef.current;
    const timer = window.setTimeout(() => {
      if (revision !== localDataRevisionRef.current) return;
      enqueueCloudSync(async () => {
        if (revision !== localDataRevisionRef.current || userId !== syncUserIdRef.current) return;
        if (settingsHash === syncedSettingsHashRef.current) return;
        await upsertBotSettings(userId, synced);
        syncedSettingsHashRef.current = settingsHash;
        setSyncWarning(false);
        window.dispatchEvent(new Event(BOT_DATA_CHANGED_EVENT));
      });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [botSettings, enabledMethods, includeHigherTimeframeEntries, minConfluence, newsClearConfirmed, syncReady, withHtfBiasOnly]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const today = mytDateKey(clockNow);
    if (botSettings.creditsDate !== today) {
      setBotSettings(current => ({ ...current, creditsDate: today, creditsToday: 0 }));
    }
  }, [botSettings.creditsDate, clockNow]);

  useEffect(() => {
    try {
      if (apiKey.trim()) window.localStorage.setItem(API_KEY_STORAGE_KEY, apiKey.trim());
      else window.localStorage.removeItem(API_KEY_STORAGE_KEY);
    } catch {
      setError('The Twelve Data key could not be saved in this browser.');
    }
  }, [apiKey]);

  const entryTimeframes = includeHigherTimeframeEntries ? BOT_TIMEFRAMES : DEFAULT_ENTRY_TIMEFRAMES;
  const detectionOptions = (existingSetups: Setup[]): SetupDetectionOptions => {
    const h4Bias = getMarketBias(candleCacheRef.current.H4);
    const h1Bias = getMarketBias(candleCacheRef.current.H1);
    const allowedDirections: SetupDetectionOptions['allowedDirections'] = !withHtfBiasOnly
      ? undefined
      : h4Bias === 'Bullish' ? ['BUY'] : h4Bias === 'Bearish' ? ['SELL'] : [];
    return {
      minConfluence,
      newsClearConfirmed,
      enabledMethods,
      allowedDirections,
      scanBaselineMs: scanBaselineRef.current,
      entryTimeframes,
      existingSetups,
      cooldownBars: 8,
      maxActiveSetups: 2,
      focusMode: botSettings.focusMode === 'focus',
      compareSetups: (a, b) => compareFocusSetups(a, b, h4Bias, h1Bias),
    };
  };
  const detectionOptionsRef = useRef(detectionOptions);
  detectionOptionsRef.current = detectionOptions;

  const advanceOne = useCallback(() => {
    if (live) return;
    const current = candlesRef.current;
    const next = nextSimulationCandle(current[current.length - 1], simulationIndex.current, timeframe);
    simulationIndex.current += 1;
    const expanded = [...current.slice(-119), next];
    let updated = setupsRef.current.map(setup => setup.timeframe === timeframe && setup.feedMode === 'SIMULATION'
      ? updateSetupWithCandle(setup, next, timeframe)
      : setup);
    const focusLockReleased = botSettings.focusMode === 'focus' &&
      setupsRef.current.some(isFocusLock) &&
      !updated.some(isFocusLock);
    if (!focusLockReleased) {
      updated = mergeSetups(updated, detectSetups(expanded, timeframe, detectionOptions(updated))
        .map(setup => ({ ...setup, feedMode: 'SIMULATION' })));
    }
    candlesRef.current = expanded;
    setupsRef.current = updated;
    setCandles(expanded);
    rememberCandles(timeframe, expanded);
    localDataRevisionRef.current += 1;
    setSetups(updated);
  }, [botSettings.focusMode, enabledMethods, entryTimeframes, live, minConfluence, newsClearConfirmed, rememberCandles, timeframe, withHtfBiasOnly]);

  const scanAllTimeframes = useCallback((providedKey = activeLiveKey): Promise<boolean> => {
    if (scanPromiseRef.current) return scanPromiseRef.current;
    const key = providedKey.trim();
    const scanGeneration = resetGenerationRef.current;
    const scan = async (): Promise<boolean> => {
      setLoadingLive(true);
      setPlaying(false);
      setLive(false);
      setLiveConnection(null);
      setLiveStatus('SIMULATION');
      setError('');
      let updated = setupsRef.current;
      const focusCandidates = new Map<BotTimeframe, Setup>();
      let focusUnlockedAt: number | null = updated.some(isFocusLock)
        ? null
        : Number.NEGATIVE_INFINITY;
      const successfulTimeframes = new Set<BotTimeframe>();
      const failures: string[] = [];

      try {
        for (let index = 0; index < SCAN_TIMEFRAMES.length; index += 1) {
          const currentTimeframe = SCAN_TIMEFRAMES[index];
          setScanProgress(`Scanning ${currentTimeframe} (${index + 1}/${SCAN_TIMEFRAMES.length})`);
          let loaded: Candle[];
          let feedMode: SetupFeedMode = 'SIMULATION';
          if (key) {
            try {
              loaded = await requestLiveCandlesThrottled(key, currentTimeframe);
              successfulTimeframes.add(currentTimeframe);
              feedMode = 'LIVE';
            } catch (reason) {
              const message = reason instanceof Error ? reason.message : 'Twelve Data request failed.';
              failures.push(`${currentTimeframe}: ${message}`);
              loaded = createSimulationCandles(80, currentTimeframe);
            }
          } else {
            loaded = createSimulationCandles(80, currentTimeframe);
          }

          if (scanGeneration !== resetGenerationRef.current) return false;
          const baseline = scanBaselineRef.current;
          const closedCandles = feedMode === 'LIVE'
            ? loaded.filter(candle => candle.time + TIMEFRAME_MS[currentTimeframe] <= Date.now())
            : [];
          const freshCandles = closedCandles.filter(candle =>
            candle.time + TIMEFRAME_MS[currentTimeframe] > baseline,
          );
          rememberCandles(currentTimeframe, loaded);
          updated = updated.map(setup => {
            if (setup.timeframe !== currentTimeframe) return setup;
            if (setup.feedMode && setup.feedMode !== feedMode) return setup;
            if (!setup.feedMode && !setupEntryMatchesCandles(setup, loaded)) return setup;
            return { ...setup, feedMode };
          });
          for (const candle of freshCandles) {
            const hadFocusLock = botSettings.focusMode === 'focus' && updated.some(isFocusLock);
            updated = updated.map(setup =>
              setup.timeframe === currentTimeframe &&
              setup.feedMode === feedMode &&
              isActive(setup) &&
              candle.time > setup.createdAt
                ? updateSetupWithCandle(setup, candle, currentTimeframe)
                : setup,
            );
            const lockReleased = hadFocusLock && !updated.some(isFocusLock);
            if (lockReleased) focusUnlockedAt = candle.time;

            if (botSettings.focusMode === 'focus') {
              const provisional = focusCandidates.get(currentTimeframe);
              let candidateClosedThisCandle = false;
              if (provisional && candle.time > provisional.createdAt) {
                const nextCandidate = updateSetupWithCandle(provisional, candle, currentTimeframe);
                if (isFocusLock(nextCandidate)) {
                  focusCandidates.set(currentTimeframe, nextCandidate);
                } else {
                  focusCandidates.delete(currentTimeframe);
                  candidateClosedThisCandle = true;
                }
              }
              if (
                !lockReleased &&
                focusUnlockedAt !== null &&
                candle.time > focusUnlockedAt &&
                !updated.some(isFocusLock) &&
                !focusCandidates.has(currentTimeframe) &&
                !candidateClosedThisCandle
              ) {
                const candleIndex = closedCandles.findIndex(item => item.time === candle.time);
                const detected = detectSetups(
                  closedCandles.slice(0, candleIndex + 1),
                  currentTimeframe,
                  detectionOptions(updated),
                )[0];
                if (detected) focusCandidates.set(currentTimeframe, { ...detected, feedMode });
              }
            } else {
              const candleIndex = closedCandles.findIndex(item => item.time === candle.time);
              updated = mergeSetups(updated, detectSetups(
                closedCandles.slice(0, candleIndex + 1),
                currentTimeframe,
                detectionOptions(updated),
              ).map(setup => ({ ...setup, feedMode })));
            }
          }
          setFeedModes(current => ({ ...current, [currentTimeframe]: feedMode }));
          setupsRef.current = updated;
          localDataRevisionRef.current += 1;
          setSetups(updated);
        }
        if (botSettings.focusMode === 'focus' && !updated.some(isFocusLock)) {
          const h4Bias = getMarketBias(candleCacheRef.current.H4);
          const h1Bias = getMarketBias(candleCacheRef.current.H1);
          const bestCandidate = [...focusCandidates.values()]
            .filter(isFocusLock)
            .sort((a, b) => compareFocusSetups(a, b, h4Bias, h1Bias))[0];
          if (bestCandidate) {
            updated = mergeSetups(updated, [bestCandidate]);
            setupsRef.current = updated;
            localDataRevisionRef.current += 1;
            setSetups(updated);
          }
        }
      } finally {
        const completedAt = Date.now();
        const creditsDate = mytDateKey(completedAt);
        setLoadingLive(false);
        setInitialScanPending(false);
        setScanProgress('');
        if (scanGeneration === resetGenerationRef.current) {
          setBotSettings(current => {
            const nextInterval = current.enabled ? scanIntervalMilliseconds(current.interval) : null;
            return {
              ...current,
              lastScannedAt: completedAt,
              nextScanAt: nextInterval === null ? null : completedAt + nextInterval,
              creditsDate,
              creditsToday: (current.creditsDate === creditsDate ? current.creditsToday : 0) +
                (key && successfulTimeframes.size === BOT_TIMEFRAMES.length ? BOT_TIMEFRAMES.length : 0),
            };
          });
          if (key && successfulTimeframes.has(timeframeRef.current)) {
            setLive(true);
            setLiveStatus('LIVE · REST');
            setLiveConnection({ key, timeframe: timeframeRef.current });
            liveLastTime.current = candleCacheRef.current[timeframeRef.current]?.slice(-1)[0]?.time ?? 0;
          } else {
            setLive(false);
            setLiveStatus('SIMULATION');
            setLiveConnection(null);
          }
          if (failures.length) setError(`Some timeframes used simulation fallback: ${failures.join(' · ')}`);
        }
      }
      return key.length > 0 && successfulTimeframes.size === BOT_TIMEFRAMES.length;
    };

    scanPromiseRef.current = scan().finally(() => {
      scanPromiseRef.current = null;
    });
    return scanPromiseRef.current;
  }, [activeLiveKey, botSettings.focusMode, enabledMethods, entryTimeframes, minConfluence, newsClearConfirmed, rememberCandles, withHtfBiasOnly]);

  useEffect(() => {
    if (!syncReady) return;
    if (autoConnectTried.current) return;
    autoConnectTried.current = true;
    const key = normalizedEnvApiKey || apiKey.trim() || loadStoredApiKey('');
    void scanAllTimeframes(key);
  }, [apiKey, normalizedEnvApiKey, scanAllTimeframes, syncReady]);

  useEffect(() => {
    const intervalMs = scanIntervalMilliseconds(botSettings.interval);
    if (!botSettings.enabled || intervalMs === null) {
      if (botSettings.nextScanAt !== null) {
        setBotSettings(current => ({ ...current, nextScanAt: null }));
      }
      return undefined;
    }
    if (botSettings.nextScanAt === null) {
      void scanAllTimeframes();
      return undefined;
    }
    const timer = window.setTimeout(
      () => { void scanAllTimeframes(); },
      Math.max(0, botSettings.nextScanAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [botSettings.enabled, botSettings.interval, botSettings.nextScanAt, scanAllTimeframes]);

  useEffect(() => {
    if (!live || !liveConnection) return undefined;
    const socket = new WebSocket(`wss://ws.twelvedata.com/v1/quotes/price?apikey=${encodeURIComponent(liveConnection.key)}`);
    socketRef.current = socket;

    socket.onopen = () => {
      if (socketRef.current !== socket) return;
      socket.send(JSON.stringify({ action: 'subscribe', params: { symbols: 'XAU/USD' } }));
      setLiveStatus('LIVE · WS');
    };

    socket.onmessage = event => {
      if (socketRef.current !== socket) return;
      let payload: unknown;
      try {
        payload = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (!payload || typeof payload !== 'object' || !('price' in payload)) return;
      const price = Number(payload.price);
      if (!Number.isFinite(price) || price <= 0) return;
      const rawTimestamp = 'timestamp' in payload ? Number(payload.timestamp) : Date.now();
      const timestamp = Number.isFinite(rawTimestamp) ? (rawTimestamp > 1e12 ? rawTimestamp : rawTimestamp * 1000) : Date.now();
      const interval = TIMEFRAME_MS[liveConnection.timeframe];
      const candleTime = Math.floor(timestamp / interval) * interval;
      const previousCandles = candlesRef.current;
      const previous = previousCandles[previousCandles.length - 1];
      if (!previous || candleTime < previous.time) return;

      let updated: Setup[] = setupsRef.current;
      let nextCandle: Candle;
      if (candleTime > previous.time) {
        const detectionOptions = detectionOptionsRef.current(updated);
        const hadFocusLock = detectionOptions.focusMode === true && updated.some(isFocusLock);
        updated = updated.map(setup => setup.timeframe === liveConnection.timeframe && setup.feedMode === 'LIVE'
          ? updateSetupWithCandle(setup, previous, liveConnection.timeframe)
          : setup);
        const lockReleased = hadFocusLock && !updated.some(isFocusLock);
        if (!lockReleased) {
          updated = mergeSetups(updated, detectSetups(previousCandles, liveConnection.timeframe, detectionOptionsRef.current(updated))
            .map(setup => ({ ...setup, feedMode: 'LIVE' })));
        }
        nextCandle = { time: candleTime, open: price, high: price, low: price, close: price };
      } else {
        nextCandle = {
          time: previous.time,
          open: previous.open,
          high: Math.max(previous.high, price),
          low: Math.min(previous.low, price),
          close: price,
        };
      }
      updated = updated.map(setup => setup.timeframe === liveConnection.timeframe && setup.feedMode === 'LIVE'
        ? updateSetupWithCandle(setup, nextCandle, liveConnection.timeframe)
        : setup);

      const nextCandles = candleTime > previous.time
        ? [...previousCandles.slice(-199), nextCandle]
        : [...previousCandles.slice(0, -1), nextCandle];
      candlesRef.current = nextCandles;
      setCandles(nextCandles);
      rememberCandles(liveConnection.timeframe, nextCandles);
      setupsRef.current = updated;
      localDataRevisionRef.current += 1;
      setSetups(updated);
    };

    socket.onerror = () => {
      if (socketRef.current !== socket) return;
      setLiveStatus('LIVE · REST');
      setError('WebSocket unavailable; using the last REST candle data.');
    };

    socket.onclose = () => {
      if (socketRef.current !== socket) return;
      socketRef.current = null;
      setLiveStatus('LIVE · REST');
    };

    return () => {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ action: 'unsubscribe', params: { symbols: 'XAU/USD' } }));
      }
      if (socketRef.current === socket) socketRef.current = null;
      socket.close();
    };
  }, [live, liveConnection, rememberCandles]);

  useEffect(() => {
    if (!playing || live) return undefined;
    const timer = window.setInterval(advanceOne, 1000 / speed);
    return () => window.clearInterval(timer);
  }, [advanceOne, live, playing, speed]);

  const activeSetups = useMemo(
    () => setups
      .filter(setup => isActive(setup) && enabledMethods.includes(setup.method))
      .filter(setup => entryTimeframes.includes(setup.timeframe))
      .filter(setup => setup.feedMode === feedModes[setup.timeframe])
      .sort((a, b) => b.createdAt - a.createdAt),
    [enabledMethods, entryTimeframes, feedModes, setups],
  );
  const marketBiases = useMemo(() => ({
    H4: getMarketBias(candleCache.H4),
    H1: getMarketBias(candleCache.H1),
    M15: getMarketBias(candleCache.M15),
    M5: getMarketBias(candleCache.M5),
  }), [candleCache]);
  const getSetupAlignment = (setup: Setup): 'aligned' | 'standard' | 'counter' => {
    const expected = setup.direction === 'BUY' ? 'Bullish' : 'Bearish';
    if (marketBiases.H4 !== 'Ranging' && marketBiases.H4 !== expected) return 'counter';
    if (isAPlusAligned(setup, marketBiases.H4, marketBiases.H1)) return 'aligned';
    return 'standard';
  };
  const rankedActiveSetups = useMemo(() => activeSetups.slice().sort((a, b) => {
    return compareFocusSetups(a, b, marketBiases.H4, marketBiases.H1);
  }), [activeSetups, marketBiases]);
  const focusLockedSetup = useMemo(() => setups
    .filter(isFocusLock)
    .filter(setup => setup.feedMode === feedModes[setup.timeframe])
    .sort((a, b) => compareFocusSetups(a, b, marketBiases.H4, marketBiases.H1))[0] ?? null,
  [feedModes, marketBiases, setups]);
  const visibleActiveSetups = botSettings.focusMode === 'focus'
    ? focusLockedSetup ? [focusLockedSetup] : []
    : rankedActiveSetups;
  const selectedSetup = botSettings.focusMode === 'focus'
    ? focusLockedSetup
    : activeSetups.find(setup => setup.id === selectedSetupId)
      ?? activeSetups.find(setup => setup.timeframe === timeframe)
      ?? null;
  const remainingMs = botSettings.nextScanAt === null ? null : Math.max(0, botSettings.nextScanAt - clockNow);
  const nextScanCountdown = remainingMs === null
    ? botSettings.interval === 'manual' ? 'Manual' : '—'
    : `${Math.floor(remainingMs / 60_000)}m ${String(Math.floor((remainingMs % 60_000) / 1000)).padStart(2, '0')}s`;

  const filteredHistory = useMemo(() => setups
    .filter(setup => methodFilter === 'ALL' || setup.method === methodFilter)
    .filter(setup => statusFilter === 'ALL' || setup.status === statusFilter)
    .slice()
    .reverse(), [methodFilter, setups, statusFilter]);

  const toggleBot = () => {
    localDataRevisionRef.current += 1;
    setBotSettings(current => ({
      ...current,
      enabled: !current.enabled,
      nextScanAt: null,
    }));
  };

  const changeScanInterval = (interval: ScanInterval) => {
    localDataRevisionRef.current += 1;
    setBotSettings(current => {
      const intervalMs = current.enabled ? scanIntervalMilliseconds(interval) : null;
      return {
        ...current,
        interval,
        nextScanAt: intervalMs === null ? null : Date.now() + intervalMs,
      };
    });
  };

  const changeFocusMode = (focusMode: 'focus' | 'all') => {
    if (focusMode === botSettings.focusMode) return;
    localDataRevisionRef.current += 1;
    resetGenerationRef.current += 1;
    setBotSettings(current => ({ ...current, focusMode }));
  };

  const clearSignalHistory = () => {
    const baseline = Date.now();
    localDataRevisionRef.current += 1;
    resetGenerationRef.current += 1;
    scanBaselineRef.current = baseline;
    setupsRef.current = [];
    setLoadingLive(false);
    setInitialScanPending(false);
    setScanProgress('');
    setSetups([]);
    setBotSettings(current => ({ ...current, scanBaselineMs: baseline }));
    try {
      window.localStorage.setItem(SETUPS_STORAGE_KEY, '[]');
      const clearedSettings = {
        ...botSettings,
        scanBaselineMs: baseline,
        lastScannedAt: botSettings.lastScannedAt,
      };
      window.localStorage.setItem(BOT_SETTINGS_STORAGE_KEY, JSON.stringify(clearedSettings));
      window.dispatchEvent(new Event(BOT_DATA_CHANGED_EVENT));
    } catch {
      setError('Signal history and scan baseline could not be saved in this browser.');
    }
    const userId = syncUserIdRef.current;
    if (userId) {
      const revision = localDataRevisionRef.current;
      const clearedBotSettings = { ...botSettings, scanBaselineMs: baseline };
      const synced = toSyncedBotSettings(clearedBotSettings, {
        enabledMethods,
        minConfluence,
        newsClearConfirmed,
        withHtfBiasOnly,
        includeHigherTimeframeEntries,
        focusMode: botSettings.focusMode,
        showZoneOverlay: botSettings.showZoneOverlay,
      });
      enqueueCloudSync(async () => {
        let failed = false;
        try {
          await deleteBotSignals(userId);
        } catch {
          failed = true;
        }
        try {
          await upsertBotSettings(userId, synced);
        } catch {
          failed = true;
        }
        if (!failed && revision === localDataRevisionRef.current) {
          syncedSignalsByIdRef.current.clear();
          syncedSettingsHashRef.current = JSON.stringify(synced);
        }
        setSyncWarning(failed);
        if (!failed) window.dispatchEvent(new Event(BOT_DATA_CHANGED_EVENT));
      });
    }
  };

  const resetSimulation = () => {
    setPlaying(false);
    setLive(false);
    setLiveStatus('SIMULATION');
    setLiveConnection(null);
    liveLastTime.current = 0;
    clearSignalHistory();
    const next = createSimulationCandles(80, timeframe);
    simulationIndex.current = 80;
    candlesRef.current = next;
    setCandles(next);
    rememberCandles(timeframe, next);
    setFeedModes(current => ({ ...current, [timeframe]: 'SIMULATION' }));
  };

  const chooseTimeframe = (nextTimeframe: BotTimeframe, preferredSetupId?: string) => {
    setTimeframe(nextTimeframe);
    setSelectedSetupId(preferredSetupId
      ?? activeSetups.find(setup => setup.id === selectedSetupId && setup.timeframe === nextTimeframe)?.id
      ?? activeSetups.find(setup => setup.timeframe === nextTimeframe)?.id
      ?? null);
    setPlaying(false);
    let nextCandles = candleCacheRef.current[nextTimeframe];
    if (!nextCandles) {
      nextCandles = createSimulationCandles(80, nextTimeframe);
      rememberCandles(nextTimeframe, nextCandles);
      candlesRef.current = nextCandles;
      setCandles(nextCandles);
      simulationIndex.current = 80;
    } else {
      candlesRef.current = nextCandles;
      setCandles(nextCandles);
    }
    liveLastTime.current = nextCandles[nextCandles.length - 1]?.time ?? 0;
    if (feedModes[nextTimeframe] === 'LIVE' && activeLiveKey) {
      setLive(true);
      setLiveStatus('LIVE · REST');
      setLiveConnection({ key: activeLiveKey, timeframe: nextTimeframe });
    } else {
      setLive(false);
      setLiveStatus('SIMULATION');
      setLiveConnection(null);
    }
  };

  const toggleMethod = (method: BotMethod) => {
    localDataRevisionRef.current += 1;
    setEnabledMethods(current => current.includes(method)
      ? current.filter(item => item !== method)
      : [...current, method]);
  };

  const clearSimData = () => {
    clearSignalHistory();
  };

  const historyColumns = ['Method', 'Side', 'Entry', 'SL', 'TP1', 'TP2', 'TP3', 'Risk ($)', 'Score', 'Status', 'Time'];

  return (
    <section className="w-full min-w-0 space-y-4">
      <header className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-mint/25 bg-mint/10 text-mint"><Bot className="h-5 w-5" /></div>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold text-white sm:text-xl">Entry Bot</h1>
            <p className="text-xs text-slate-400">XAUUSD indicator and paper-trade tracker</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-mint/30 bg-mint/10 px-2.5 py-1 text-[10px] font-bold tracking-wide text-mint"><Activity className="h-3 w-3" /> SIGNAL / PAPER MODE</span>
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold tracking-wide ${liveStatus === 'SIMULATION' ? 'border-violetSoft/30 bg-violetSoft/10 text-violetSoft' : 'border-profit/30 bg-profit/10 text-profit'}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${liveStatus === 'SIMULATION' ? 'bg-violetSoft' : 'bg-profit'}`} /> {liveStatus}
          </span>
        </div>
      </header>

      <div className="grid min-w-0 grid-cols-1 gap-4 2xl:grid-cols-[minmax(0,1.7fr)_minmax(290px,0.8fr)]">
        <div className="min-w-0 space-y-4">
          <div className="rounded-2xl border border-navyLine bg-navyCard p-3 sm:p-4">
            <div className="mb-3 rounded-xl border border-navyLine bg-navyBg/70 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-300">Auto-scan</span>
                <button
                  type="button"
                  aria-pressed={botSettings.enabled}
                  onClick={toggleBot}
                  className={`rounded-full border px-3 py-1 text-[10px] font-bold transition ${botSettings.enabled ? 'border-profit/40 bg-profit/10 text-profit' : 'border-navyLine bg-navyCard text-slate-400'}`}
                >Bot {botSettings.enabled ? 'ON' : 'OFF'}</button>
                <label className="flex items-center gap-1.5 text-[10px] text-slate-500">
                  Interval
                  <select value={botSettings.interval} onChange={event => changeScanInterval(event.target.value as ScanInterval)} className="rounded-md border border-navyLine bg-navyCard px-2 py-1 text-[10px] text-white">
                    <option value="manual">Manual</option><option value="15m">15m</option><option value="30m">30m</option>
                  </select>
                </label>
                <span className="ml-auto text-[10px] font-medium text-slate-500">Mode</span>
                <div className="inline-flex rounded-lg border border-navyLine bg-navyCard p-0.5" role="group" aria-label="Entry Bot mode">
                  {(['focus', 'all'] as const).map(mode => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={botSettings.focusMode === mode}
                      onClick={() => changeFocusMode(mode)}
                      className={`rounded-md px-2.5 py-1 text-[10px] font-semibold capitalize transition ${botSettings.focusMode === mode ? 'bg-mint text-navySidebar' : 'text-slate-400 hover:text-white'}`}
                    >{mode === 'focus' ? 'Focus' : 'All'}</button>
                  ))}
                </div>
                <span className="text-[10px] text-slate-500">Last scanned (MYT): <strong className="font-medium text-slate-300">{formatMytTimestamp(botSettings.lastScannedAt)}</strong></span>
                <span className="text-[10px] text-slate-500">Next scan: <strong className="font-medium text-slate-300">{botSettings.enabled ? nextScanCountdown : 'OFF'}</strong></span>
                <span className="text-[10px] text-slate-500">Credits today: <strong className="font-medium text-slate-300">{botSettings.creditsToday}</strong></span>
              </div>
            </div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5" aria-label="Chart timeframe">
                {BOT_TIMEFRAMES.map(item => (
                  <button key={item} onClick={() => chooseTimeframe(item)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${timeframe === item ? 'bg-mint text-navySidebar' : 'border border-navyLine bg-navyBg text-slate-400 hover:text-white'}`}>{item}</button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button onClick={() => void scanAllTimeframes()} disabled={loadingLive} className="inline-flex items-center gap-1.5 rounded-lg border border-mint/30 bg-mint/10 px-2.5 py-1.5 text-xs font-semibold text-mint hover:bg-mint/15 disabled:opacity-40">{loadingLive ? scanProgress || 'Scanning…' : 'Scan All TFs'}</button>
                <button onClick={() => void refreshSyncSnapshot()} disabled={syncRefreshing} className="inline-flex items-center gap-1 rounded-lg border border-navyLine bg-navyBg px-2 py-1.5 text-xs text-slate-300 hover:border-mint/40 hover:text-white disabled:opacity-40" aria-label="Refresh synced paper bot data" title="Refresh synced paper bot data"><RefreshCw className={`h-3.5 w-3.5 ${syncRefreshing ? 'animate-spin' : ''}`} /> Sync</button>
              </div>
            </div>
            <div className="mb-3 flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-navyLine bg-navyBg/70 px-2.5 py-2" aria-label="Market bias and current session">
              <span className="mr-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Market Bias</span>
              {(['H4', 'H1', 'M15', 'M5'] as const).map(item => {
                const bias = marketBiases[item];
                const color = bias === 'Bullish' ? 'text-profit' : bias === 'Bearish' ? 'text-loss' : 'text-slate-400';
                return <span key={item} className="rounded-md border border-navyLine bg-navyCard px-2 py-1 text-[10px]"><span className="mr-1 text-slate-500">{item}</span><span className={`font-semibold ${color}`}>{bias}</span></span>;
              })}
              <span className="ml-auto rounded-md border border-mint/20 bg-mint/5 px-2 py-1 text-[10px] text-mint">{getMytSession(clockNow)} · MYT</span>
            </div>
            {initialScanPending ? (
              <div className="flex h-[352px] items-center justify-center rounded-xl border border-navyLine bg-[#0A1522] text-xs text-slate-400 sm:h-[422px]" role="status">
                Loading and scanning market timeframes…
              </div>
            ) : <CandleChart candles={candles} setup={selectedSetup} timeframe={timeframe} showZoneOverlay={botSettings.showZoneOverlay} />}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setFiltersOpen(open => !open)} aria-expanded={filtersOpen} className={`rounded-lg border px-2.5 py-1.5 text-xs transition ${filtersOpen ? 'border-mint/40 bg-mint/10 text-mint' : 'border-navyLine bg-navyBg text-slate-300 hover:border-mint/40 hover:text-white'}`}>Filters {filtersOpen ? '−' : '+'}</button>
              <button type="button" onClick={() => setLiveDataOpen(open => !open)} aria-expanded={liveDataOpen} className="rounded-lg border border-navyLine bg-navyBg px-2.5 py-1.5 text-xs text-slate-300 hover:border-mint/40 hover:text-white">{liveDataOpen ? 'Hide Live Data' : 'Live Data'}</button>
              {!live && <button type="button" onClick={() => setSimulationToolsOpen(open => !open)} aria-expanded={simulationToolsOpen} className="rounded-lg border border-navyLine bg-navyBg px-2.5 py-1.5 text-xs text-slate-300 hover:border-mint/40 hover:text-white">{simulationToolsOpen ? 'Hide Tools' : 'Simulation Tools'}</button>}
              <span className="ml-auto text-[10px] text-slate-500">Includes $0.30 simulated spread.</span>
            </div>
            {filtersOpen && (
              <div className="mt-2 space-y-3 rounded-xl border border-navyLine bg-navyBg/70 p-3">
                <div>
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Methods</p>
                  <div className="flex flex-wrap gap-1.5">
                    {BOT_METHODS.map(method => (
                      <button
                        key={method}
                        onClick={() => toggleMethod(method)}
                        aria-pressed={enabledMethods.includes(method)}
                        className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold transition ${enabledMethods.includes(method) ? 'border-mint/40 bg-mint/10 text-mint' : 'border-navyLine bg-navyCard text-slate-500'}`}
                      >{method}</button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                  <label className="flex items-center gap-2 text-[11px] text-slate-400">
                    Min Confluence
                    <select value={minConfluence} onChange={event => {
                      localDataRevisionRef.current += 1;
                      setMinConfluence(Number(event.target.value) as 3 | 4 | 5);
                    }} className="rounded-lg border border-navyLine bg-navyCard px-2 py-1.5 text-xs text-white">
                      <option value={3}>3/5</option><option value={4}>4/5</option><option value={5}>5/5</option>
                    </select>
                  </label>
                  <label className="inline-flex items-center gap-2 text-[11px] text-slate-400">
                    <input type="checkbox" checked={withHtfBiasOnly} onChange={event => {
                      localDataRevisionRef.current += 1;
                      setWithHtfBiasOnly(event.target.checked);
                    }} className="accent-[#52D1B8]" />
                    With HTF Bias Only
                  </label>
                  <label className="inline-flex items-center gap-2 text-[11px] text-slate-400">
                    <input type="checkbox" checked={includeHigherTimeframeEntries} onChange={event => {
                      localDataRevisionRef.current += 1;
                      setIncludeHigherTimeframeEntries(event.target.checked);
                    }} className="accent-[#52D1B8]" />
                    Include H1/H4 entries
                  </label>
                  <label className="inline-flex items-center gap-2 text-[11px] text-slate-400">
                    <input type="checkbox" checked={botSettings.showZoneOverlay} onChange={event => {
                      localDataRevisionRef.current += 1;
                      setBotSettings(current => ({ ...current, showZoneOverlay: event.target.checked }));
                    }} className="accent-[#52D1B8]" />
                    Show zone overlay
                  </label>
                  <label className="inline-flex items-center gap-2 text-[11px] text-slate-400">
                    <input type="checkbox" checked={newsClearConfirmed} onChange={event => {
                      localDataRevisionRef.current += 1;
                      setNewsClearConfirmed(event.target.checked);
                    }} className="accent-[#52D1B8]" />
                    I checked the calendar; no high-impact news
                  </label>
                </div>
              </div>
            )}
            {liveDataOpen && (
              <div className="mt-2 space-y-2 rounded-xl border border-navyLine bg-navyBg/70 p-3">
                {normalizedEnvApiKey && !manualOverride ? (
                  <div className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-profit/20 bg-profit/5 px-3 py-2">
                    <span className="truncate text-[11px] font-medium text-profit">{live ? 'Connected via env key' : loadingLive ? 'Connecting via env key…' : 'Environment key configured'}</span>
                    <button onClick={() => setManualOverride(true)} className="shrink-0 text-[11px] text-slate-400 underline underline-offset-2 hover:text-white">Use manual key</button>
                  </div>
                ) : (
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <label htmlFor="entry-bot-api-key" className="shrink-0 text-[11px] text-slate-500">Twelve Data key</label>
                    <input id="entry-bot-api-key" type="password" autoComplete="off" value={apiKey} onChange={event => setApiKey(event.target.value)} placeholder="Optional" className="min-w-0 flex-1 rounded-lg border border-navyLine bg-navyCard px-2.5 py-1.5 text-xs text-white placeholder:text-slate-600" />
                    <button onClick={() => void scanAllTimeframes(activeLiveKey)} disabled={loadingLive || !activeLiveKey} className="rounded-lg border border-navyLine bg-navyCard px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-mint/50 disabled:opacity-40">{loadingLive ? 'Scanning…' : 'Connect Live'}</button>
                    {normalizedEnvApiKey && manualOverride && (
                      <button onClick={() => { setManualOverride(false); void scanAllTimeframes(normalizedEnvApiKey); }} disabled={loadingLive} className="shrink-0 text-[11px] text-slate-400 underline underline-offset-2 hover:text-white">Use env key</button>
                    )}
                  </div>
                )}
                {!live && !(normalizedEnvApiKey && !manualOverride) && (
                  <p className="text-[10px] leading-relaxed text-slate-500">
                    For real live XAUUSD candles, <a href="https://twelvedata.com/pricing" target="_blank" rel="noreferrer" className="text-mint underline underline-offset-2">get a free Twelve Data API key</a>, paste it above, then connect. The key stays in this browser&apos;s localStorage.
                  </p>
                )}
              </div>
            )}
            {simulationToolsOpen && !live && (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-navyLine bg-navyBg/70 p-3">
                <button onClick={() => setPlaying(true)} disabled={playing} className="inline-flex items-center gap-1.5 rounded-lg border border-navyLine bg-navyCard px-2.5 py-1.5 text-xs text-slate-200 hover:border-mint/50 disabled:opacity-40"><Play className="h-3.5 w-3.5" /> Play</button>
                <button onClick={() => setPlaying(false)} disabled={!playing} className="inline-flex items-center gap-1.5 rounded-lg border border-navyLine bg-navyCard px-2.5 py-1.5 text-xs text-slate-200 hover:border-mint/50 disabled:opacity-40"><Pause className="h-3.5 w-3.5" /> Pause</button>
                <button onClick={advanceOne} className="inline-flex items-center gap-1.5 rounded-lg border border-navyLine bg-navyCard px-2.5 py-1.5 text-xs text-slate-200 hover:border-mint/50"><SkipForward className="h-3.5 w-3.5" /> Next</button>
                <button onClick={resetSimulation} className="inline-flex items-center gap-1.5 rounded-lg border border-navyLine bg-navyCard px-2.5 py-1.5 text-xs text-slate-200 hover:border-mint/50"><RotateCcw className="h-3.5 w-3.5" /> Reset</button>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                  Speed
                  <select value={speed} onChange={event => setSpeed(Number(event.target.value))} className="rounded-md border border-navyLine bg-navyCard px-1.5 py-1 text-xs text-white">
                    <option value={1}>1×</option><option value={2}>2×</option><option value={4}>4×</option>
                  </select>
                </label>
              </div>
            )}
            {error && <p role="status" className="mt-2 text-[11px] text-amber-300">{error}</p>}
            {syncWarning && <p role="status" className="mt-2 text-[10px] text-slate-500">Cloud sync unavailable; using local data. Tap Sync to retry.</p>}
          </div>

        </div>

        <aside className="min-w-0 space-y-4">
          <div className="rounded-2xl border border-navyLine bg-navyCard p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">Active Setups</h2>
              <span className="rounded-full bg-navyBg px-2 py-0.5 text-[10px] text-slate-400">
                {botSettings.focusMode === 'focus' ? (focusLockedSetup ? 1 : 0) : activeSetups.length}
              </span>
            </div>
            {initialScanPending ? (
              <div className="rounded-xl border border-dashed border-navyLine px-3 py-6 text-center text-xs text-slate-500">Loading market candles and reconciling paper setups…</div>
            ) : visibleActiveSetups.length === 0 ? (
              <div className="rounded-xl border border-dashed border-navyLine px-3 py-6 text-center text-xs text-slate-500">
                {botSettings.focusMode === 'focus' ? 'No active setup — waiting for next clean signal.' : 'Waiting for next fresh setup…'}
              </div>
            ) : (
              <div className="space-y-3">
                {visibleActiveSetups.map(setup => {
                  const risk = Math.abs(setup.entry - setup.initialSl) || 1;
                  const setupCandles = candleCache[setup.timeframe] ?? [];
                  const setupPrice = setupCandles[setupCandles.length - 1]?.close ?? setup.entry;
                  const rawProgressR = setup.direction === 'BUY' ? (setupPrice - setup.entry) / risk : (setup.entry - setupPrice) / risk;
                  const progressR = Math.round(rawProgressR * 100) === 0 ? 0 : rawProgressR;
                  const score = Object.values(setup.confluence).filter(Boolean).length;
                  const alignment = getSetupAlignment(setup);
                  return (
                    <button
                      type="button"
                      key={setup.id}
                      onClick={() => {
                        if (timeframe !== setup.timeframe) chooseTimeframe(setup.timeframe, setup.id);
                        else setSelectedSetupId(setup.id);
                      }}
                      className={`block w-full min-w-0 rounded-xl border bg-navyBg p-3 text-left transition ${selectedSetup?.id === setup.id ? 'border-mint/50' : 'border-navyLine hover:border-mint/30'}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          {setup.direction === 'BUY' ? <ArrowUpRight className="h-4 w-4 shrink-0 text-profit" /> : <ArrowDownRight className="h-4 w-4 shrink-0 text-loss" />}
                          <span className="truncate text-xs font-semibold text-white">{setup.method} · {setup.timeframe}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          <span className={`rounded-full border px-1.5 py-0.5 text-[8px] font-bold ${alignment === 'aligned' ? 'border-mint/40 bg-mint/10 text-mint' : alignment === 'counter' ? 'border-loss/30 bg-loss/10 text-loss' : 'border-navyLine bg-navyCard text-slate-400'}`}>
                            {alignment === 'aligned' ? 'A+ ALIGNED' : alignment === 'counter' ? 'COUNTER-TREND' : 'STANDARD'}
                          </span>
                          <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${statusStyle(setup.status)}`}>{setup.status}</span>
                        </div>
                      </div>
                      <div className="mt-3 grid grid-cols-3 gap-x-2 gap-y-2 text-[10px]">
                        {[['Entry', setup.entry], ['SL', setup.sl], ['TP1', setup.tp1], ['TP2', setup.tp2], ['TP3', setup.tp3]].map(([label, value]) => (
                          <div key={String(label)} className="min-w-0"><span className="text-slate-500">{label}</span><div className="truncate font-semibold tabular-nums text-slate-200">{localPrice(Number(value))}</div></div>
                        ))}
                        <div><span className="text-slate-500">Progress</span><div className={`font-semibold tabular-nums ${progressR >= 0 ? 'text-profit' : 'text-loss'}`}>{progressR === 0 ? '0.00' : `${progressR > 0 ? '+' : ''}${progressR.toFixed(2)}`}R</div></div>
                      </div>
                      <div className="mt-3 border-t border-navyLine pt-2">
                        <div className="mb-1.5 flex justify-between text-[10px]"><span className="text-slate-500">Confluence</span><span className="font-semibold text-mint">{score}/5</span></div>
                        <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                          {CONFLUENCE_LABELS.map(([key, label]) => {
                            const passed = setup.confluence[key];
                            return <div key={key} className={`truncate text-[9px] ${passed ? 'text-mint' : 'text-slate-500'}`}>{passed ? '✓' : '○'} {label}</div>;
                          })}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </div>

      <section className="min-w-0 rounded-2xl border border-navyLine bg-navyCard p-3 sm:p-4">
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 className="text-sm font-semibold text-white">Signal History</h2><p className="text-[10px] text-slate-500">Paper signals only · synced to your account</p></div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative">
              <span className="sr-only">Filter by method</span>
              <select value={methodFilter} onChange={event => setMethodFilter(event.target.value as BotMethod | 'ALL')} className="appearance-none rounded-lg border border-navyLine bg-navyBg py-1.5 pl-2.5 pr-8 text-xs text-white">
                <option value="ALL">All methods</option>{BOT_METHODS.map(method => <option key={method}>{method}</option>)}
              </select><ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            </label>
            <label className="relative">
              <span className="sr-only">Filter by status</span>
              <select value={statusFilter} onChange={event => setStatusFilter(event.target.value as SetupStatus | 'ALL')} className="appearance-none rounded-lg border border-navyLine bg-navyBg py-1.5 pl-2.5 pr-8 text-xs text-white">
                <option value="ALL">All statuses</option>{STATUS_OPTIONS.map(status => <option key={status}>{status}</option>)}
              </select><ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            </label>
            <button onClick={clearSimData} className="inline-flex items-center gap-1.5 rounded-lg border border-loss/30 bg-loss/5 px-2.5 py-1.5 text-xs text-loss hover:bg-loss/10"><Trash2 className="h-3.5 w-3.5" /> Clear Signal History</button>
          </div>
        </div>
        <div className="hidden min-w-0 overflow-x-auto sm:block">
          <table className="w-full min-w-0 table-fixed text-left text-[10px]">
            <colgroup>
              <col style={{ width: '11%' }} /><col style={{ width: '6%' }} />
              <col style={{ width: '8%' }} /><col style={{ width: '8%' }} />
              <col style={{ width: '8%' }} /><col style={{ width: '8%' }} />
              <col style={{ width: '8%' }} /><col style={{ width: '8%' }} />
              <col style={{ width: '6%' }} /><col style={{ width: '12%' }} />
              <col style={{ width: '17%' }} />
            </colgroup>
            <thead className="border-b border-navyLine text-slate-500">
              <tr>{historyColumns.map(column => <th key={column} className="whitespace-nowrap px-1 py-1.5 font-medium">{column === 'Score' ? 'Score (x/5)' : column}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-navyLine/70">
              {filteredHistory.length ? filteredHistory.slice(0, 30).map(setup => (
                <tr key={setup.id} className="text-slate-300">
                  <td className="truncate px-1 py-1.5">{setup.method} · {setup.timeframe}</td>
                  <td className={`truncate px-1 py-1.5 ${setup.direction === 'BUY' ? 'text-profit' : 'text-loss'}`}>{setup.direction}</td>
                  <td className="truncate px-1 py-1.5 tabular-nums">{localPrice(setup.entry)}</td>
                  <td className="truncate px-1 py-1.5 tabular-nums">{localPrice(setup.sl)}</td>
                  <td className="truncate px-1 py-1.5 tabular-nums">{localPrice(setup.tp1)}</td>
                  <td className="truncate px-1 py-1.5 tabular-nums">{localPrice(setup.tp2)}</td>
                  <td className="truncate px-1 py-1.5 tabular-nums">{localPrice(setup.tp3)}</td>
                  <td className="truncate px-1 py-1.5 tabular-nums">{localPrice(Math.abs(setup.entry - (setup.initialSl ?? setup.sl)))}</td>
                  <td className="truncate px-1 py-1.5">{Object.values(setup.confluence).filter(Boolean).length}/5</td>
                  <td className="truncate px-1 py-1.5"><span className={`rounded-full border px-1 py-0.5 text-[9px] font-semibold ${historyStatusStyle(setup)}`}>{getHistorySetupStatus(setup)}</span></td>
                  <td className="truncate px-1 py-1.5 tabular-nums text-slate-500">{new Date(setup.createdAt).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                </tr>
              )) : (
                <tr><td colSpan={historyColumns.length} className="px-2 py-8 text-center text-xs text-slate-500">No signals match these filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="space-y-2 sm:hidden">
          {filteredHistory.length ? filteredHistory.slice(0, 30).map(setup => (
            <article key={setup.id} className="rounded-xl border border-navyLine bg-navyBg p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="truncate text-xs font-semibold text-white">{setup.method} · {setup.timeframe} · <span className={setup.direction === 'BUY' ? 'text-profit' : 'text-loss'}>{setup.direction}</span></span>
                <span className={`rounded-full border px-2 py-0.5 text-[9px] ${historyStatusStyle(setup)}`}>{getHistorySetupStatus(setup)}</span>
              </div>
              <div className="grid grid-cols-3 gap-x-2 gap-y-2 text-[10px]">
                {[
                  ['Entry', setup.entry], ['SL', setup.sl], ['TP1', setup.tp1], ['TP2', setup.tp2], ['TP3', setup.tp3],
                  ['Risk ($)', Math.abs(setup.entry - (setup.initialSl ?? setup.sl))],
                ].map(([label, value]) => <div key={String(label)} className="min-w-0"><span className="text-slate-500">{label}</span><div className="truncate font-medium tabular-nums text-slate-200">{localPrice(Number(value))}</div></div>)}
                <div><span className="text-slate-500">Score (x/5)</span><div className="font-medium text-mint">{Object.values(setup.confluence).filter(Boolean).length}/5</div></div>
                <div className="col-span-2 min-w-0"><span className="text-slate-500">Time</span><div className="truncate text-slate-300">{new Date(setup.createdAt).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</div></div>
              </div>
            </article>
          )) : <div className="py-8 text-center text-xs text-slate-500">No signals match these filters.</div>}
        </div>
      </section>
    </section>
  );
}
