import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, ArrowDownRight, ArrowUpRight, Bot, ChevronDown, Pause, Play,
  RotateCcw, SkipForward, Trash2,
} from 'lucide-react';
import {
  CandlestickSeries, ColorType, CrosshairMode, LineStyle, createChart,
  type CandlestickData, type IChartApi, type IPriceLine, type ISeriesApi, type Time, type UTCTimestamp,
} from 'lightweight-charts';
import {
  BOT_METHODS, BOT_TIMEFRAMES, createSimulationCandles, detectSetups, mergeSetups,
  nextSimulationCandle, updateSetupWithCandle,
  type BotMethod, type BotTimeframe, type Candle, type Setup, type SetupDetectionOptions, type SetupStatus,
} from '../utils/setupDetector';

const SETUPS_STORAGE_KEY = 'pipfolio.entry-bot.setups.v1';
const API_KEY_STORAGE_KEY = 'pipfolio.entry-bot.twelvedata-key.v1';
const TIMEFRAME_API: Record<BotTimeframe, string> = { M5: '5min', M15: '15min', H1: '1h', H4: '4h' };
const TIMEFRAME_MS: Record<BotTimeframe, number> = { M5: 5 * 60_000, M15: 15 * 60_000, H1: 60 * 60_000, H4: 4 * 60 * 60_000 };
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

function localPrice(value: number): string {
  return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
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

function CandleChart({
  candles,
  setups,
}: {
  candles: Candle[];
  setups: Setup[];
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const firstTimeRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number | null>(null);
  const [crosshairData, setCrosshairData] = useState<CandlestickData<Time> | null>(null);
  const latest = candles[candles.length - 1];

  useEffect(() => {
    if (!containerRef.current) return undefined;
    const container = containerRef.current;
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
        scaleMargins: { top: 0.1, bottom: 0.12 },
      },
      leftPriceScale: { visible: false },
      timeScale: {
        visible: true,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 6,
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
    });
    const onCrosshairMove = (param: Parameters<typeof chart.subscribeCrosshairMove>[0] extends (arg: infer P) => void ? P : never) => {
      const data = param.seriesData.get(series);
      setCrosshairData(data && 'open' in data ? data as CandlestickData<Time> : null);
    };
    chart.subscribeCrosshairMove(onCrosshairMove);
    chartRef.current = chart;
    seriesRef.current = series;

    return () => {
      chart.unsubscribeCrosshairMove(onCrosshairMove);
      priceLinesRef.current.forEach(line => series.removePriceLine(line));
      priceLinesRef.current = [];
      chart.remove();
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

    if (firstTimeRef.current === null) {
      series.setData(data);
      chart.timeScale().fitContent();
    } else if (firstTime !== firstTimeRef.current || lastTime < (lastTimeRef.current ?? 0)) {
      series.setData(data);
    } else {
      const nextBars = data.filter(bar => Number(bar.time) > (lastTimeRef.current ?? 0));
      if (nextBars.length) nextBars.forEach(bar => series.update(bar));
      else if (lastTime === lastTimeRef.current) series.update(data[data.length - 1]);
    }

    firstTimeRef.current = firstTime;
    lastTimeRef.current = lastTime;
  }, [candles]);

  useEffect(() => {
    const series = seriesRef.current;
    if (!series || !latest) return;
    priceLinesRef.current.forEach(line => series.removePriceLine(line));
    priceLinesRef.current = [];

    setups.slice(0, 2).forEach(setup => {
      const levels = [
        { name: setup.status === 'TP1 HIT' ? 'Entry / SL → BE' : 'Entry', value: setup.entry, color: setup.status === 'TP1 HIT' ? '#52D1B8' : '#60A5FA', style: LineStyle.Solid },
        ...(setup.status === 'TP1 HIT' ? [] : [{ name: 'SL', value: setup.sl, color: '#F87171', style: LineStyle.Dashed }]),
        { name: 'TP1', value: setup.tp1, color: '#52D1B8', style: LineStyle.Dotted },
        { name: 'TP2', value: setup.tp2, color: '#52D1B8', style: LineStyle.Dashed },
        { name: 'TP3', value: setup.tp3, color: '#4ADE80', style: LineStyle.Solid },
      ];
      levels.forEach(level => priceLinesRef.current.push(series.createPriceLine({
        price: level.value,
        color: level.color,
        lineWidth: 1,
        lineStyle: level.style,
        axisLabelVisible: true,
        axisLabelColor: level.color,
        axisLabelTextColor: '#0A1522',
        title: `${setup.direction} ${level.name}`,
      })));
    });
  }, [latest, setups]);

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
  const [setups, setSetups] = useState<Setup[]>(loadStoredSetups);
  const [enabledMethods, setEnabledMethods] = useState<BotMethod[]>(DEFAULT_METHODS);
  const [minConfluence, setMinConfluence] = useState<3 | 4 | 5>(4);
  const [newsClearConfirmed, setNewsClearConfirmed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [apiKey, setApiKey] = useState(() => loadStoredApiKey(''));
  const [manualOverride, setManualOverride] = useState(!normalizedEnvApiKey);
  const [live, setLive] = useState(false);
  const [liveStatus, setLiveStatus] = useState<'SIMULATION' | 'LIVE · REST' | 'LIVE · WS'>('SIMULATION');
  const [liveConnection, setLiveConnection] = useState<{ key: string; timeframe: BotTimeframe } | null>(null);
  const [loadingLive, setLoadingLive] = useState(false);
  const [error, setError] = useState('');
  const [methodFilter, setMethodFilter] = useState<BotMethod | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<SetupStatus | 'ALL'>('ALL');
  const candlesRef = useRef(candles);
  const setupsRef = useRef(setups);
  const liveLastTime = useRef(0);
  const autoConnectTried = useRef(false);
  const socketRef = useRef<WebSocket | null>(null);
  const simulationIndex = useRef(80);
  const activeLiveKey = manualOverride ? apiKey.trim() : normalizedEnvApiKey;

  useEffect(() => {
    candlesRef.current = candles;
  }, [candles]);

  useEffect(() => {
    setupsRef.current = setups;
    try {
      window.localStorage.setItem(SETUPS_STORAGE_KEY, JSON.stringify(setups.slice(-500)));
    } catch {
      setError('Signal history could not be saved in this browser.');
    }
  }, [setups]);

  useEffect(() => {
    try {
      if (apiKey.trim()) window.localStorage.setItem(API_KEY_STORAGE_KEY, apiKey.trim());
      else window.localStorage.removeItem(API_KEY_STORAGE_KEY);
    } catch {
      setError('The Twelve Data key could not be saved in this browser.');
    }
  }, [apiKey]);

  const detectionOptions = (existingSetups: Setup[]): SetupDetectionOptions => ({
    minConfluence,
    newsClearConfirmed,
    enabledMethods,
    existingSetups,
    cooldownBars: 8,
    maxActiveSetups: 2,
  });
  const detectionOptionsRef = useRef(detectionOptions);
  detectionOptionsRef.current = detectionOptions;

  const advanceOne = useCallback(() => {
    if (live) return;
    const current = candlesRef.current;
    const next = nextSimulationCandle(current[current.length - 1], simulationIndex.current, timeframe);
    simulationIndex.current += 1;
    const expanded = [...current.slice(-119), next];
    let updated = setupsRef.current.map(setup => updateSetupWithCandle(setup, next, timeframe));
    updated = mergeSetups(updated, detectSetups(expanded, timeframe, detectionOptions(updated)));
    candlesRef.current = expanded;
    setupsRef.current = updated;
    setCandles(expanded);
    setSetups(updated);
  }, [enabledMethods, live, minConfluence, newsClearConfirmed, timeframe]);

  const connectLive = useCallback(async (key: string, selectedTimeframe = timeframe) => {
    if (!key.trim()) {
      setError('Enter a Twelve Data API key, or continue in Simulation mode.');
      return;
    }
    setLiveConnection(null);
    setLiveStatus(live ? 'LIVE · REST' : 'SIMULATION');
    setLoadingLive(true);
    setError('');
    try {
      const loaded = await requestLiveCandles(key.trim(), selectedTimeframe);
      let updated = setupsRef.current;
      const newCandles = loaded.filter(candle => candle.time > liveLastTime.current);
      if (liveLastTime.current === 0) {
        updated = mergeSetups(updated, detectSetups(loaded, selectedTimeframe, detectionOptions(updated)));
      } else {
        for (const candle of newCandles) {
          updated = updated.map(setup => updateSetupWithCandle(setup, candle, selectedTimeframe));
          const throughCandle = loaded.filter(item => item.time <= candle.time);
          updated = mergeSetups(updated, detectSetups(throughCandle, selectedTimeframe, detectionOptions(updated)));
        }
      }
      liveLastTime.current = loaded[loaded.length - 1].time;
      candlesRef.current = loaded;
      setupsRef.current = updated;
      setCandles(loaded);
      setSetups(updated);
      setLive(true);
      setLiveStatus('LIVE · REST');
      setLiveConnection({ key: key.trim(), timeframe: selectedTimeframe });
      setPlaying(false);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Live candle request failed.';
      setError(`${message} Switched to Simulation mode.`);
      liveLastTime.current = 0;
      setLive(false);
      setLiveStatus('SIMULATION');
      setLiveConnection(null);
      setPlaying(false);
      const simulation = createSimulationCandles(80, selectedTimeframe);
      candlesRef.current = simulation;
      setCandles(simulation);
    } finally {
      setLoadingLive(false);
    }
  }, [enabledMethods, live, minConfluence, newsClearConfirmed, timeframe]);

  useEffect(() => {
    if (autoConnectTried.current) return;
    autoConnectTried.current = true;
    const key = normalizedEnvApiKey || loadStoredApiKey('');
    if (key) void connectLive(key, timeframe);
  }, [connectLive, normalizedEnvApiKey, timeframe]);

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
        updated = updated.map(setup => updateSetupWithCandle(setup, previous, liveConnection.timeframe));
        updated = mergeSetups(updated, detectSetups(previousCandles, liveConnection.timeframe, detectionOptionsRef.current(updated)));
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

      const nextCandles = candleTime > previous.time
        ? [...previousCandles.slice(-199), nextCandle]
        : [...previousCandles.slice(0, -1), nextCandle];
      candlesRef.current = nextCandles;
      setCandles(nextCandles);
      if (updated !== setupsRef.current) {
        setupsRef.current = updated;
        setSetups(updated);
      }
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
  }, [live, liveConnection]);

  useEffect(() => {
    if (!playing || live) return undefined;
    const timer = window.setInterval(advanceOne, 1000 / speed);
    return () => window.clearInterval(timer);
  }, [advanceOne, live, playing, speed]);

  const activeSetups = useMemo(
    () => setups.filter(setup => isActive(setup) && enabledMethods.includes(setup.method)),
    [enabledMethods, setups],
  );
  const lastPrice = candles[candles.length - 1]?.close ?? 0;

  const stats = useMemo(() => {
    const wins = setups.filter(setup => setup.status === 'TP2 HIT' || setup.status === 'TP3 HIT').length;
    const losses = setups.filter(setup => setup.status === 'CUT LOSS' && (setup.resultR ?? -1) < 0).length;
    const breakeven = setups.filter(setup => setup.status === 'CUT LOSS' && setup.resultR === 0).length;
    const closed = setups.filter(setup => typeof setup.resultR === 'number');
    const expectancy = closed.length ? closed.reduce((sum, setup) => sum + (setup.resultR || 0), 0) / closed.length : 0;
    const resolved = wins + losses + breakeven;
    return {
      total: setups.length,
      ongoing: setups.filter(isActive).length,
      wins,
      losses,
      breakeven,
      winPercent: resolved ? (wins / resolved) * 100 : 0,
      expectancy,
    };
  }, [setups]);

  const filteredHistory = useMemo(() => setups
    .filter(setup => methodFilter === 'ALL' || setup.method === methodFilter)
    .filter(setup => statusFilter === 'ALL' || setup.status === statusFilter)
    .slice()
    .reverse(), [methodFilter, setups, statusFilter]);

  const resetSimulation = () => {
    setPlaying(false);
    setLive(false);
    setLiveStatus('SIMULATION');
    setLiveConnection(null);
    liveLastTime.current = 0;
    const next = createSimulationCandles(80, timeframe);
    simulationIndex.current = 80;
    candlesRef.current = next;
    setCandles(next);
  };

  const chooseTimeframe = (nextTimeframe: BotTimeframe) => {
    setTimeframe(nextTimeframe);
    setPlaying(false);
    liveLastTime.current = 0;
    if (live && activeLiveKey) {
      void connectLive(activeLiveKey, nextTimeframe);
    } else {
      setLive(false);
      setLiveStatus('SIMULATION');
      setLiveConnection(null);
      const next = createSimulationCandles(80, nextTimeframe);
      simulationIndex.current = 80;
      candlesRef.current = next;
      setCandles(next);
    }
  };

  const toggleMethod = (method: BotMethod) => {
    setEnabledMethods(current => current.includes(method)
      ? current.filter(item => item !== method)
      : [...current, method]);
  };

  const clearSimData = () => {
    setupsRef.current = [];
    setSetups([]);
    try {
      window.localStorage.removeItem(SETUPS_STORAGE_KEY);
    } catch {
      setError('Signal history could not be cleared from this browser.');
    }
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
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5" aria-label="Chart timeframe">
                {BOT_TIMEFRAMES.map(item => (
                  <button key={item} onClick={() => chooseTimeframe(item)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${timeframe === item ? 'bg-mint text-navySidebar' : 'border border-navyLine bg-navyBg text-slate-400 hover:text-white'}`}>{item}</button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button onClick={() => setPlaying(true)} disabled={playing || live} className="inline-flex items-center gap-1.5 rounded-lg border border-navyLine bg-navyBg px-2.5 py-1.5 text-xs text-slate-200 hover:border-mint/50 disabled:opacity-40"><Play className="h-3.5 w-3.5" /> Play</button>
                <button onClick={() => setPlaying(false)} disabled={!playing} className="inline-flex items-center gap-1.5 rounded-lg border border-navyLine bg-navyBg px-2.5 py-1.5 text-xs text-slate-200 hover:border-mint/50 disabled:opacity-40"><Pause className="h-3.5 w-3.5" /> Pause</button>
                <button onClick={advanceOne} disabled={live} className="inline-flex items-center gap-1.5 rounded-lg border border-navyLine bg-navyBg px-2.5 py-1.5 text-xs text-slate-200 hover:border-mint/50 disabled:opacity-40"><SkipForward className="h-3.5 w-3.5" /> Next</button>
                <button onClick={resetSimulation} className="inline-flex items-center gap-1.5 rounded-lg border border-navyLine bg-navyBg px-2.5 py-1.5 text-xs text-slate-200 hover:border-mint/50"><RotateCcw className="h-3.5 w-3.5" /> Reset</button>
                {!live && (
                  <label className="ml-1 inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                    Speed
                    <select value={speed} onChange={event => setSpeed(Number(event.target.value))} className="rounded-md border border-navyLine bg-navyBg px-1.5 py-1 text-xs text-white">
                      <option value={1}>1×</option><option value={2}>2×</option><option value={4}>4×</option>
                    </select>
                  </label>
                )}
              </div>
            </div>
            <CandleChart candles={candles} setups={activeSetups} />
            <div className="mt-3 flex min-w-0 flex-col gap-2">
              <div className="flex flex-wrap gap-1.5" aria-label="Toggle chart setup methods">
                {BOT_METHODS.map(method => (
                  <button
                    key={method}
                    onClick={() => toggleMethod(method)}
                    aria-pressed={enabledMethods.includes(method)}
                    className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold transition ${enabledMethods.includes(method) ? 'border-mint/40 bg-mint/10 text-mint' : 'border-navyLine bg-navyBg text-slate-500'}`}
                  >{method}</button>
                ))}
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <label className="flex items-center gap-2 text-[11px] text-slate-400">
                  Min Confluence
                  <select value={minConfluence} onChange={event => setMinConfluence(Number(event.target.value) as 3 | 4 | 5)} className="rounded-lg border border-navyLine bg-navyBg px-2 py-1.5 text-xs text-white">
                    <option value={3}>3/5</option><option value={4}>4/5</option><option value={5}>5/5</option>
                  </select>
                </label>
                <label className="inline-flex items-center gap-2 text-[10px] text-slate-400">
                  <input type="checkbox" checked={newsClearConfirmed} onChange={event => setNewsClearConfirmed(event.target.checked)} className="accent-[#52D1B8]" />
                  I checked the calendar; no high-impact news
                </label>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                {normalizedEnvApiKey && !manualOverride ? (
                  <div className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-profit/20 bg-profit/5 px-3 py-2">
                    <span className="truncate text-[11px] font-medium text-profit">{live ? 'Connected via env key' : loadingLive ? 'Connecting via env key…' : 'Environment key configured'}</span>
                    <button onClick={() => setManualOverride(true)} className="shrink-0 text-[11px] text-slate-400 underline underline-offset-2 hover:text-white">Use manual key</button>
                  </div>
                ) : (
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <label htmlFor="entry-bot-api-key" className="shrink-0 text-[11px] text-slate-500">Twelve Data key</label>
                    <input id="entry-bot-api-key" type="password" autoComplete="off" value={apiKey} onChange={event => setApiKey(event.target.value)} placeholder="Optional" className="min-w-0 flex-1 rounded-lg border border-navyLine bg-navyBg px-2.5 py-1.5 text-xs text-white placeholder:text-slate-600" />
                    <button onClick={() => void connectLive(activeLiveKey)} disabled={loadingLive || !activeLiveKey} className="shrink-0 rounded-lg border border-navyLine bg-navyBg px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-mint/50 disabled:opacity-40">{loadingLive ? 'Loading…' : 'Connect Live'}</button>
                    {normalizedEnvApiKey && manualOverride && (
                      <button onClick={() => { setManualOverride(false); void connectLive(normalizedEnvApiKey); }} disabled={loadingLive} className="shrink-0 text-[11px] text-slate-400 underline underline-offset-2 hover:text-white">Use env key</button>
                    )}
                  </div>
                )}
              </div>
              {!live && !(normalizedEnvApiKey && !manualOverride) && (
                <p className="text-[10px] leading-relaxed text-slate-500">
                  For real live XAUUSD candles, <a href="https://twelvedata.com/pricing" target="_blank" rel="noreferrer" className="text-mint underline underline-offset-2">get a free Twelve Data API key</a>, paste it above, then connect. The key stays in this browser&apos;s localStorage.
                </p>
              )}
              {error && <p role="status" className="text-[11px] text-amber-300">{error}</p>}
              <p className="text-[10px] text-slate-500">Signals are paper-only and stored in this browser. Live data requires your Twelve Data key; without it, the chart stays in Simulation mode. News-clear uses your manual calendar check; no news feed is connected.</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
            {[
              ['Total Setups', stats.total, 'text-white'],
              ['Ongoing', stats.ongoing, 'text-amber-300'],
              ['Wins', stats.wins, 'text-profit'],
              ['Losses', stats.losses, 'text-loss'],
              ['Breakeven', stats.breakeven, 'text-slate-300'],
              ['Win %', `${stats.winPercent.toFixed(1)}%`, 'text-mint'],
              ['Expectancy', `${stats.expectancy >= 0 ? '+' : ''}${stats.expectancy.toFixed(2)}R`, 'text-mint'],
            ].map(([label, value, color]) => (
              <div key={String(label)} className="min-w-0 rounded-xl border border-navyLine bg-navyCard px-3 py-2.5">
                <div className="truncate text-[10px] text-slate-500">{label}</div>
                <div className={`mt-1 text-lg font-bold tabular-nums ${color}`}>{value}</div>
              </div>
            ))}
          </div>
        </div>

        <aside className="min-w-0 space-y-4">
          <div className="rounded-2xl border border-navyLine bg-navyCard p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">Active Setups</h2>
              <span className="rounded-full bg-navyBg px-2 py-0.5 text-[10px] text-slate-400">{activeSetups.length}</span>
            </div>
            {activeSetups.length === 0 ? (
              <div className="rounded-xl border border-dashed border-navyLine px-3 py-6 text-center text-xs text-slate-500">No active setups yet. Let the simulation run or connect live candles.</div>
            ) : (
              <div className="space-y-3">
                {activeSetups.slice().reverse().slice(0, 5).map(setup => {
                  const risk = Math.abs(setup.entry - setup.initialSl) || 1;
                  const progressR = setup.direction === 'BUY' ? (lastPrice - setup.entry) / risk : (setup.entry - lastPrice) / risk;
                  const score = Object.values(setup.confluence).filter(Boolean).length;
                  return (
                    <article key={setup.id} className="min-w-0 rounded-xl border border-navyLine bg-navyBg p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          {setup.direction === 'BUY' ? <ArrowUpRight className="h-4 w-4 shrink-0 text-profit" /> : <ArrowDownRight className="h-4 w-4 shrink-0 text-loss" />}
                          <span className="truncate text-xs font-semibold text-white">{setup.method} · {setup.timeframe}</span>
                        </div>
                        <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${statusStyle(setup.status)}`}>{setup.status}</span>
                      </div>
                      <div className="mt-3 grid grid-cols-3 gap-x-2 gap-y-2 text-[10px]">
                        {[['Entry', setup.entry], ['SL', setup.sl], ['TP1', setup.tp1], ['TP2', setup.tp2], ['TP3', setup.tp3]].map(([label, value]) => (
                          <div key={String(label)} className="min-w-0"><span className="text-slate-500">{label}</span><div className="truncate font-semibold tabular-nums text-slate-200">{localPrice(Number(value))}</div></div>
                        ))}
                        <div><span className="text-slate-500">Progress</span><div className={`font-semibold tabular-nums ${progressR >= 0 ? 'text-profit' : 'text-loss'}`}>{progressR >= 0 ? '+' : ''}{progressR.toFixed(2)}R</div></div>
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
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </div>

      <section className="min-w-0 rounded-2xl border border-navyLine bg-navyCard p-3 sm:p-4">
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 className="text-sm font-semibold text-white">Signal History</h2><p className="text-[10px] text-slate-500">Paper signals only · saved locally</p></div>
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
            <button onClick={clearSimData} className="inline-flex items-center gap-1.5 rounded-lg border border-loss/30 bg-loss/5 px-2.5 py-1.5 text-xs text-loss hover:bg-loss/10"><Trash2 className="h-3.5 w-3.5" /> Clear Sim Data</button>
          </div>
        </div>
        <div className="hidden min-w-0 overflow-x-auto sm:block">
          <table className="w-full min-w-[1120px] table-fixed text-left text-[11px]">
            <thead className="border-b border-navyLine text-slate-500">
              <tr>{historyColumns.map(column => <th key={column} className="px-2 py-2 font-medium">{column === 'Score' ? 'Score (x/5)' : column}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-navyLine/70">
              {filteredHistory.length ? filteredHistory.slice(0, 30).map(setup => (
                <tr key={setup.id} className="text-slate-300">
                  <td className="truncate px-2 py-2">{setup.method}</td>
                  <td className={`truncate px-2 py-2 ${setup.direction === 'BUY' ? 'text-profit' : 'text-loss'}`}>{setup.direction}</td>
                  <td className="truncate px-2 py-2 tabular-nums">{localPrice(setup.entry)}</td>
                  <td className="truncate px-2 py-2 tabular-nums">{localPrice(setup.sl)}</td>
                  <td className="truncate px-2 py-2 tabular-nums">{localPrice(setup.tp1)}</td>
                  <td className="truncate px-2 py-2 tabular-nums">{localPrice(setup.tp2)}</td>
                  <td className="truncate px-2 py-2 tabular-nums">{localPrice(setup.tp3)}</td>
                  <td className="truncate px-2 py-2 tabular-nums">{localPrice(Math.abs(setup.entry - (setup.initialSl ?? setup.sl)))}</td>
                  <td className="truncate px-2 py-2">{Object.values(setup.confluence).filter(Boolean).length}/5</td>
                  <td className="truncate px-2 py-2"><span className={`rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${statusStyle(setup.status)}`}>{setup.status}</span></td>
                  <td className="truncate px-2 py-2 tabular-nums text-slate-500">{new Date(setup.createdAt).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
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
                <span className="truncate text-xs font-semibold text-white">{setup.method} · <span className={setup.direction === 'BUY' ? 'text-profit' : 'text-loss'}>{setup.direction}</span></span>
                <span className={`rounded-full border px-2 py-0.5 text-[9px] ${statusStyle(setup.status)}`}>{setup.status}</span>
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
