import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, ArrowDownRight, ArrowUpRight, Bot, ChevronDown, Pause, Play,
  RotateCcw, SkipForward, Trash2,
} from 'lucide-react';
import {
  BOT_METHODS, BOT_TIMEFRAMES, createSimulationCandles, detectSetups, mergeSetups,
  nextSimulationCandle, updateSetupWithCandle,
  type BotMethod, type BotTimeframe, type Candle, type Setup, type SetupStatus,
} from '../utils/setupDetector';

const SETUPS_STORAGE_KEY = 'pipfolio.entry-bot.setups.v1';
const TIMEFRAME_API: Record<BotTimeframe, string> = { M5: '5min', M15: '15min', H1: '1h', H4: '4h' };
const ALL_METHODS: BotMethod[] = [...BOT_METHODS];
const STATUS_OPTIONS: SetupStatus[] = ['PENDING', 'ONGOING', 'TP1 HIT', 'TP2 HIT', 'TP3 HIT', 'CUT LOSS', 'EXPIRED'];
const CONFLUENCE_LABELS = [
  ['htfBias', 'HTF bias'],
  ['freshZone', 'Fresh zone'],
  ['killzone', 'London / NY MYT killzone'],
  ['rrAtLeast2', 'R:R >= 1:2'],
  ['newsClear', 'News-clear (not checked)'],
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

async function requestLiveCandles(key: string, timeframe: BotTimeframe): Promise<Candle[]> {
  const params = new URLSearchParams({
    symbol: 'XAU/USD',
    interval: TIMEFRAME_API[timeframe],
    outputsize: '100',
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
  const width = 800, height = 340, left = 64, right = 18, top = 18, bottom = 28;
  const plotWidth = width - left - right, plotHeight = height - top - bottom;
  const visible = candles.slice(-64);
  const candleSetups = setups.slice(-2);
  const allPrices = [
    ...visible.flatMap(candle => [candle.low, candle.high]),
    ...candleSetups.flatMap(setup => [setup.entry, setup.sl, setup.tp1, setup.tp2, setup.tp3]),
  ];
  const rawMin = Math.min(...allPrices, 2640), rawMax = Math.max(...allPrices, 2660);
  const padding = Math.max((rawMax - rawMin) * 0.08, 0.7);
  const min = rawMin - padding, max = rawMax + padding;
  const y = (price: number) => top + ((max - price) / (max - min)) * plotHeight;
  const step = plotWidth / Math.max(visible.length, 1);
  const candleWidth = Math.max(3, Math.min(9, step * 0.55));
  const grid = Array.from({ length: 5 }, (_, index) => min + ((max - min) * index) / 4);
  const x = (index: number) => left + index * step + step / 2;

  return (
    <div className="w-full min-w-0 overflow-hidden rounded-xl border border-navyLine bg-[#0A1522]">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="XAUUSD candlestick chart" className="block h-auto w-full">
        <defs>
          <clipPath id="entry-bot-chart-clip">
            <rect x={left} y={top} width={plotWidth} height={plotHeight} />
          </clipPath>
        </defs>
        {grid.map((price, index) => (
          <g key={`grid-${index}`}>
            <line x1={left} x2={width - right} y1={y(price)} y2={y(price)} stroke="#23364C" strokeDasharray="3 5" />
            <text x={left - 8} y={y(price) + 3} textAnchor="end" fill="#94A3B8" fontSize="10">{price.toFixed(2)}</text>
          </g>
        ))}
        <g clipPath="url(#entry-bot-chart-clip)">
          {candleSetups.map(setup => setup.zone && (
            <rect
              key={`${setup.id}-zone`}
              x={left}
              y={y(setup.zone.high)}
              width={plotWidth}
              height={Math.max(1, y(setup.zone.low) - y(setup.zone.high))}
              fill={setup.direction === 'BUY' ? '#52D1B8' : '#F87171'}
              fillOpacity="0.11"
              stroke={setup.direction === 'BUY' ? '#52D1B8' : '#F87171'}
              strokeOpacity="0.45"
            />
          ))}
          {candleSetups.flatMap(setup => [
            { label: 'Entry', value: setup.entry, color: '#60A5FA' },
            { label: 'SL', value: setup.sl, color: '#F87171' },
            { label: 'TP1', value: setup.tp1, color: '#52D1B8' },
            { label: 'TP2', value: setup.tp2, color: '#52D1B8' },
            { label: 'TP3', value: setup.tp3, color: '#4ADE80' },
          ].map(level => (
            <g key={`${setup.id}-${level.label}`}>
              <line x1={left} x2={width - right} y1={y(level.value)} y2={y(level.value)} stroke={level.color} strokeWidth="1" strokeDasharray={level.label === 'Entry' ? '0' : '5 4'} opacity="0.8" />
              <text x={width - right - 4} y={y(level.value) - 3} textAnchor="end" fill={level.color} fontSize="9" paintOrder="stroke" stroke="#0A1522" strokeWidth="3">
                {level.label} {level.value.toFixed(2)}
              </text>
            </g>
          )))}
          {visible.map((candle, index) => {
            const bullish = candle.close >= candle.open;
            const color = bullish ? '#4ADE80' : '#F87171';
            const bodyY = y(Math.max(candle.open, candle.close));
            const bodyHeight = Math.max(1.5, Math.abs(y(candle.open) - y(candle.close)));
            return (
              <g key={`${candle.time}-${index}`}>
                <line x1={x(index)} x2={x(index)} y1={y(candle.high)} y2={y(candle.low)} stroke={color} strokeWidth="1.2" />
                <rect x={x(index) - candleWidth / 2} y={bodyY} width={candleWidth} height={bodyHeight} rx="0.8" fill={color} />
              </g>
            );
          })}
        </g>
        <text x={left} y={height - 8} fill="#64748B" fontSize="9">
          {visible[0] ? new Date(visible[0].time).toLocaleString('en-MY', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur' }) : '--:--'} MYT
        </text>
        <text x={width - right} y={height - 8} textAnchor="end" fill="#64748B" fontSize="9">
          {visible[visible.length - 1] ? new Date(visible[visible.length - 1].time).toLocaleString('en-MY', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur' }) : '--:--'} MYT
        </text>
        <text x={width - right} y={top + 2} textAnchor="end" fill="#52D1B8" fontSize="10" fontWeight="700">
          XAUUSD · {visible[visible.length - 1]?.close.toFixed(2) ?? '—'}
        </text>
      </svg>
    </div>
  );
}
export default function EntryBot() {
  const envApiKey = import.meta.env.VITE_TWELVE_DATA_KEY as string | undefined;
  const [timeframe, setTimeframe] = useState<BotTimeframe>('M15');
  const [candles, setCandles] = useState<Candle[]>(() => createSimulationCandles(80, 'M15'));
  const [setups, setSetups] = useState<Setup[]>(loadStoredSetups);
  const [enabledMethods, setEnabledMethods] = useState<BotMethod[]>(ALL_METHODS);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [apiKey, setApiKey] = useState(envApiKey || '');
  const [live, setLive] = useState(false);
  const [loadingLive, setLoadingLive] = useState(false);
  const [error, setError] = useState('');
  const [methodFilter, setMethodFilter] = useState<BotMethod | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<SetupStatus | 'ALL'>('ALL');
  const candlesRef = useRef(candles);
  const setupsRef = useRef(setups);
  const liveLastTime = useRef(0);
  const autoConnectTried = useRef(false);
  const simulationIndex = useRef(80);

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

  const advanceOne = useCallback(() => {
    if (live) return;
    const current = candlesRef.current;
    const next = nextSimulationCandle(current[current.length - 1], simulationIndex.current, timeframe);
    simulationIndex.current += 1;
    const expanded = [...current.slice(-119), next];
    let updated = setupsRef.current.map(setup => updateSetupWithCandle(setup, next, timeframe));
    updated = mergeSetups(updated, detectSetups(expanded, timeframe));
    candlesRef.current = expanded;
    setupsRef.current = updated;
    setCandles(expanded);
    setSetups(updated);
  }, [live, timeframe]);

  const connectLive = useCallback(async (key: string, selectedTimeframe = timeframe) => {
    if (!key.trim()) {
      setError('Enter a Twelve Data API key, or continue in Simulation mode.');
      return;
    }
    setLoadingLive(true);
    setError('');
    try {
      const loaded = await requestLiveCandles(key.trim(), selectedTimeframe);
      let updated = setupsRef.current;
      const newCandles = loaded.filter(candle => candle.time > liveLastTime.current);
      if (liveLastTime.current === 0) {
        updated = mergeSetups(updated, detectSetups(loaded, selectedTimeframe));
      } else {
        for (const candle of newCandles) {
          updated = updated.map(setup => updateSetupWithCandle(setup, candle, selectedTimeframe));
          const throughCandle = loaded.filter(item => item.time <= candle.time);
          updated = mergeSetups(updated, detectSetups(throughCandle, selectedTimeframe));
        }
      }
      liveLastTime.current = loaded[loaded.length - 1].time;
      candlesRef.current = loaded;
      setupsRef.current = updated;
      setCandles(loaded);
      setSetups(updated);
      setLive(true);
      setPlaying(false);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Live candle request failed.';
      setError(`${message} Switched to Simulation mode.`);
      liveLastTime.current = 0;
      setLive(false);
      setPlaying(false);
      const simulation = createSimulationCandles(80, selectedTimeframe);
      candlesRef.current = simulation;
      setCandles(simulation);
    } finally {
      setLoadingLive(false);
    }
  }, [timeframe]);

  useEffect(() => {
    if (!envApiKey || autoConnectTried.current) return;
    autoConnectTried.current = true;
    void connectLive(envApiKey, timeframe);
  }, [connectLive, envApiKey, timeframe]);

  useEffect(() => {
    if (!live || !apiKey) return undefined;
    const timer = window.setInterval(() => { void connectLive(apiKey, timeframe); }, 60_000);
    return () => window.clearInterval(timer);
  }, [apiKey, connectLive, live, timeframe]);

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
    if (live && apiKey.trim()) {
      void connectLive(apiKey, nextTimeframe);
    } else {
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

  const historyColumns = ['Method', 'Side', 'Entry', 'Status', 'Time'];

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
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold tracking-wide ${live ? 'border-profit/30 bg-profit/10 text-profit' : 'border-violetSoft/30 bg-violetSoft/10 text-violetSoft'}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${live ? 'bg-profit' : 'bg-violetSoft'}`} /> {live ? 'LIVE' : 'SIMULATION'}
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
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <label htmlFor="entry-bot-api-key" className="shrink-0 text-[11px] text-slate-500">Twelve Data key</label>
                  <input id="entry-bot-api-key" type="password" autoComplete="off" value={apiKey} onChange={event => setApiKey(event.target.value)} placeholder="Optional" className="min-w-0 flex-1 rounded-lg border border-navyLine bg-navyBg px-2.5 py-1.5 text-xs text-white placeholder:text-slate-600" />
                  <button onClick={() => void connectLive(apiKey)} disabled={loadingLive || !apiKey.trim()} className="shrink-0 rounded-lg border border-navyLine bg-navyBg px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-mint/50 disabled:opacity-40">{loadingLive ? 'Loading…' : 'Connect Live'}</button>
                </div>
              </div>
              {error && <p role="status" className="text-[11px] text-amber-300">{error}</p>}
              <p className="text-[10px] text-slate-500">Signals are paper-only and stored in this browser. Live data requires your Twelve Data key; without it, the chart stays in Simulation mode. News-clear is not verified without a news feed.</p>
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
        <div className="w-full min-w-0 overflow-hidden">
          <table className="w-full table-fixed text-left text-[10px] sm:text-xs">
            <thead className="border-b border-navyLine text-slate-500">
              <tr>{historyColumns.map(column => <th key={column} className="px-1.5 py-2 font-medium sm:px-2">{column}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-navyLine/70">
              {filteredHistory.length ? filteredHistory.slice(0, 30).map(setup => (
                <tr key={setup.id} className="text-slate-300">
                  <td className="truncate px-1.5 py-2 sm:px-2">{setup.method}</td>
                  <td className={`truncate px-1.5 py-2 sm:px-2 ${setup.direction === 'BUY' ? 'text-profit' : 'text-loss'}`}>{setup.direction}</td>
                  <td className="truncate px-1.5 py-2 tabular-nums sm:px-2">{localPrice(setup.entry)}</td>
                  <td className="truncate px-1.5 py-2 sm:px-2"><span className={`rounded-full border px-1.5 py-0.5 text-[8px] font-semibold sm:text-[9px] ${statusStyle(setup.status)}`}>{setup.status}</span></td>
                  <td className="truncate px-1.5 py-2 tabular-nums text-slate-500 sm:px-2">{new Date(setup.createdAt).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                </tr>
              )) : (
                <tr><td colSpan={historyColumns.length} className="px-2 py-8 text-center text-xs text-slate-500">No signals match these filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  );
}
