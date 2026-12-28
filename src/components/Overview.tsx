import { useEffect, useState } from 'react';
import { TrendingUp, TrendingDown, BarChart2, PieChart } from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip, Cell, ReferenceLine
} from 'recharts';
import type { Currency, TradingDay } from '../types';
import type { Setup, SetupStatus } from '../utils/setupDetector';
import { loadBotSyncSnapshot } from '../utils/botSync';
import Calendar from './Calendar';
import {
  MONTHS,
  ChartTooltip,
  fmtAxisTick,
  fmtMoney,
  fmtSecondary,
  type DailyChartPoint,
  type DashboardStats,
} from './shared';

const BOT_SETUPS_STORAGE_KEY = 'pipfolio.entry-bot.setups.v1';
const BOT_SETTINGS_STORAGE_KEY = 'pipfolio.entry-bot.settings.v1';
const BOT_DATA_CHANGED_EVENT = 'pipfolio:bot-data-changed';
type BotScanInterval = 'manual' | '15m' | '30m';

interface StoredBotSettings {
  enabled: boolean;
  interval: BotScanInterval;
}

interface BotTrackerData {
  setups: Setup[];
  settings: StoredBotSettings;
}

function isPaperSetup(value: unknown): value is Setup {
  if (!value || typeof value !== 'object') return false;
  const setup = value as Partial<Setup>;
  return typeof setup.id === 'string' &&
    typeof setup.method === 'string' &&
    typeof setup.timeframe === 'string' &&
    typeof setup.entry === 'number' &&
    typeof setup.createdAt === 'number' &&
    typeof setup.status === 'string';
}

function loadBotTrackerData(): BotTrackerData {
  const defaults: BotTrackerData = {
    setups: [],
    settings: { enabled: false, interval: '15m' },
  };
  try {
    const rawSetups = window.localStorage.getItem(BOT_SETUPS_STORAGE_KEY);
    const parsedSetups: unknown = rawSetups ? JSON.parse(rawSetups) : [];
    const rawSettings = window.localStorage.getItem(BOT_SETTINGS_STORAGE_KEY);
    const parsedSettings: unknown = rawSettings ? JSON.parse(rawSettings) : {};
    const settings = parsedSettings && typeof parsedSettings === 'object'
      ? parsedSettings as Partial<StoredBotSettings>
      : {};
    return {
      setups: Array.isArray(parsedSetups) ? parsedSetups.filter(isPaperSetup) : [],
      settings: {
        enabled: settings.enabled === true,
        interval: settings.interval === 'manual' || settings.interval === '30m' ? settings.interval : '15m',
      },
    };
  } catch {
    return defaults;
  }
}

function statusIsClosed(status: SetupStatus): boolean {
  return status === 'TP2 HIT' || status === 'TP3 HIT' || status === 'CUT LOSS';
}

interface OverviewProps {
  selectedMonth: number;
  selectedYear: number;
  setSelectedMonth: (m: number) => void;
  setSelectedYear: (y: number) => void;
  shiftMonth: (delta: number) => void;
  years: number[];
  stats: DashboardStats;
  cur: Currency;
  dashSub: 'perf' | 'cal' | 'risk';
  setDashSub: (s: 'perf' | 'cal' | 'risk') => void;
  dailyChartData: DailyChartPoint[];
  equityData: DailyChartPoint[];
  entries: TradingDay[];
  monthEntries: TradingDay[];
  allowMultiSession: boolean;
  openNewEntry: (prefillDate?: string) => void;
  openEditEntry: (rec: TradingDay) => void;
  onOpenEntryBot: () => void;
}

export default function Overview({
  selectedMonth,
  selectedYear,
  setSelectedMonth,
  setSelectedYear,
  shiftMonth,
  years,
  stats,
  cur,
  dashSub,
  setDashSub,
  dailyChartData,
  equityData,
  entries,
  monthEntries,
  allowMultiSession,
  openNewEntry,
  openEditEntry,
  onOpenEntryBot,
}: OverviewProps) {
  const [botTracker, setBotTracker] = useState(loadBotTrackerData);
  useEffect(() => {
    let disposed = false;
    const refresh = async () => {
      const localFallback = loadBotTrackerData();
      setBotTracker(localFallback);
      try {
        const snapshot = await loadBotSyncSnapshot();
        if (disposed || !snapshot.userId) return;
        if (snapshot.setups.length || snapshot.hasSettings) {
          setBotTracker({
            setups: snapshot.setups,
            settings: {
              enabled: snapshot.settings?.botEnabled ?? localFallback.settings.enabled,
              interval: snapshot.settings?.interval ?? localFallback.settings.interval,
            },
          });
        }
      } catch {
        if (!disposed) setBotTracker(localFallback);
      }
    };
    void refresh();
    window.addEventListener('storage', refresh);
    window.addEventListener(BOT_DATA_CHANGED_EVENT, refresh);
    window.addEventListener('focus', refresh);
    return () => {
      disposed = true;
      window.removeEventListener('storage', refresh);
      window.removeEventListener(BOT_DATA_CHANGED_EVENT, refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  const paperSetups = botTracker.setups;
  const paperWins = paperSetups.filter(setup => setup.status === 'TP2 HIT' || setup.status === 'TP3 HIT').length;
  const paperLosses = paperSetups.filter(setup => setup.status === 'CUT LOSS' && (setup.resultR ?? -1) < 0).length;
  const paperBreakeven = paperSetups.filter(setup => setup.status === 'CUT LOSS' && setup.resultR === 0).length;
  const closedSetups = paperSetups.filter(setup => statusIsClosed(setup.status) && typeof setup.resultR === 'number');
  const totalR = closedSetups.reduce((sum, setup) => sum + (setup.resultR ?? 0), 0);
  const paperWinRate = paperWins + paperLosses + paperBreakeven
    ? paperWins / (paperWins + paperLosses + paperBreakeven) * 100
    : 0;
  const bestBy = (key: 'method' | 'timeframe') => {
    const groups = new Map<string, { wins: number; closed: number }>();
    closedSetups.forEach(setup => {
      const current = groups.get(setup[key]) ?? { wins: 0, closed: 0 };
      current.closed += 1;
      if (setup.status === 'TP2 HIT' || setup.status === 'TP3 HIT') current.wins += 1;
      groups.set(setup[key], current);
    });
    const best = [...groups.entries()].sort((a, b) =>
      (b[1].wins / b[1].closed) - (a[1].wins / a[1].closed) || b[1].closed - a[1].closed,
    )[0];
    return best ? `${best[0]} (${(best[1].wins / best[1].closed * 100).toFixed(0)}%)` : '—';
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-400">Performance metrics for <strong className="text-slate-200">{MONTHS[selectedMonth]} {selectedYear}</strong></p>
        <div className="flex gap-2">
          <select value={selectedMonth} onChange={e => setSelectedMonth(Number(e.target.value))} className="rounded-lg border border-navyLine bg-navyCard px-3 py-1.5 text-xs sm:text-sm text-white">
            {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
          </select>
          <select value={selectedYear} onChange={e => setSelectedYear(Number(e.target.value))} className="rounded-lg border border-navyLine bg-navyCard px-3 py-1.5 text-xs sm:text-sm text-white">
            {years.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-navyLine bg-navyCard p-4 flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 text-profit"><TrendingUp className="h-5 w-5" /></div>
          <div className="min-w-0">
            <div className={`text-xl font-bold tabular ${stats.netPnl >= 0 ? 'text-profit' : 'text-loss'}`}>{fmtMoney(stats.netPnl, cur)}</div>
            <div className="text-xs text-slate-400">Monthly Net P/L</div>
            <div className="text-[10.5px] text-slate-500">{fmtSecondary(stats.netPnl, cur)}</div>
          </div>
        </div>
        <div className="rounded-2xl border border-navyLine bg-navyCard p-4 flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-500/15 text-info"><BarChart2 className="h-5 w-5" /></div>
          <div>
            <div className="text-xl font-bold tabular text-white">{stats.profitFactor === Infinity ? '∞' : stats.profitFactor.toFixed(2)}</div>
            <div className="text-xs text-slate-400">Profit Factor</div>
            <div className="text-[10.5px] text-slate-500">{stats.totalTrades} total trades</div>
          </div>
        </div>
        <div className="rounded-2xl border border-navyLine bg-navyCard p-4 flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-500/15 text-loss"><TrendingDown className="h-5 w-5" /></div>
          <div>
            <div className={`text-xl font-bold tabular ${stats.maxDD > 0 ? 'text-loss' : 'text-slate-200'}`}>{stats.maxDD > 0 ? `-${fmtMoney(stats.maxDD, cur, false)}` : fmtMoney(0, cur, false)}</div>
            <div className="text-xs text-slate-400">Max Drawdown</div>
            <div className="text-[10.5px] text-slate-500">{stats.marginCalls} margin calls</div>
          </div>
        </div>
        <div className="rounded-2xl border border-navyLine bg-navyCard p-4 flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-500/15 text-violetSoft"><PieChart className="h-5 w-5" /></div>
          <div>
            <div className="text-xl font-bold tabular text-white">{stats.dayWinRate.toFixed(1)}%</div>
            <div className="text-xs text-slate-400">Win Rate (Days)</div>
            <div className="text-[10.5px] text-slate-500">{stats.winDays}W · {stats.lossDays}L · {stats.beDays}BE</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 rounded-xl border border-navyLine bg-navyCard p-1 gap-1">
        {(['perf', 'cal', 'risk'] as const).map(s => (
          <button key={s} onClick={() => setDashSub(s)} className={`rounded-lg py-2 px-1 text-xs sm:text-sm whitespace-nowrap transition ${dashSub === s ? 'bg-mint text-navySidebar font-semibold' : 'text-slate-400 hover:text-white'}`}>
            {s === 'perf' ? 'Performance' : s === 'cal' ? (<><span className="sm:hidden">Calendar</span><span className="hidden sm:inline">P/L Calendar</span></>) : (<><span className="sm:hidden">Daily P/L</span><span className="hidden sm:inline">Daily Breakdown</span></>)}
          </button>
        ))}
      </div>

      {dashSub === 'perf' && (
        <div className="space-y-4">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-7 min-w-0 rounded-2xl border border-navyLine bg-navyCard p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="text-sm sm:text-base font-semibold text-white">Portfolio Performance</h2>
              <span className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold tabular ${stats.netPnl > 0 ? 'border-profit/30 bg-emerald-500/10 text-profit' : stats.netPnl < 0 ? 'border-loss/30 bg-rose-500/10 text-loss' : 'border-navyLine bg-navyBg text-slate-300'}`}>
                {fmtMoney(stats.netPnl, cur)}
              </span>
            </div>
            <div className="h-56 sm:h-64 min-w-0">
              {equityData.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center rounded-xl border border-dashed border-navyLine bg-navyBg/40 px-4 text-center">
                  <p className="text-sm text-slate-400">No trades logged for {MONTHS[selectedMonth]} {selectedYear}.</p>
                  <button type="button" onClick={() => openNewEntry()} className="mt-3 rounded-lg border border-mint/40 bg-mint/10 px-3 py-1.5 text-xs font-semibold text-mint hover:bg-mint/20 transition">
                    + Log First Day
                  </button>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={equityData} margin={{ top: 8, right: 8, left: -6, bottom: 0 }}>
                    <defs>
                      <linearGradient id="eqGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#52D1B8" stopOpacity={0.32} />
                        <stop offset="95%" stopColor="#52D1B8" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="#23364C" strokeDasharray="3 3" vertical={false} opacity={0.45} />
                    <XAxis dataKey="day" stroke="#64748B" tick={{ fill: '#94A3B8', fontSize: 11 }} tickLine={false} axisLine={{ stroke: '#23364C' }} minTickGap={20} />
                    <YAxis width={48} stroke="#64748B" tick={{ fill: '#94A3B8', fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={v => fmtAxisTick(Number(v), cur)} />
                    <ReferenceLine y={0} stroke="#334E68" strokeDasharray="3 3" />
                    <Tooltip
                      cursor={{ stroke: '#52D1B8', strokeOpacity: 0.35, strokeDasharray: '3 3' }}
                      content={<ChartTooltip cur={cur} labelMap={{ eq: 'Equity' }} showDayPnlOnEq titleFormatter={(lbl, row) => row?.fullDate || String(lbl || 'Start')} />}
                    />
                    <Area type="monotone" dataKey="eq" stroke="#52D1B8" strokeWidth={2.5} fill="url(#eqGrad)" dot={equityData.length <= 15 ? { r: 3, fill: '#52D1B8', stroke: '#0A1522', strokeWidth: 1.5 } : false} activeDot={{ r: 5, fill: '#52D1B8', stroke: '#0A1522', strokeWidth: 2 }} />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 sm:gap-3 pt-4 mt-3 border-t border-navyLine/70">
              <div className="min-w-0"><div className="text-[11px] text-slate-400">Best Day</div><div className={`text-xs sm:text-sm font-bold tabular mt-0.5 truncate ${stats.bestDay >= 0 ? 'text-profit' : 'text-loss'}`}>{stats.totalDays ? fmtMoney(stats.bestDay, cur) : fmtMoney(0, cur, false)}</div></div>
              <div className="min-w-0"><div className="text-[11px] text-slate-400">Worst Day</div><div className={`text-xs sm:text-sm font-bold tabular mt-0.5 truncate ${stats.worstDay < 0 ? 'text-loss' : 'text-slate-200'}`}>{stats.totalDays ? fmtMoney(stats.worstDay, cur) : fmtMoney(0, cur, false)}</div></div>
              <div className="min-w-0"><div className="text-[11px] text-slate-400">Expectancy / Day</div><div className={`text-xs sm:text-sm font-bold tabular mt-0.5 truncate ${stats.expectancy >= 0 ? 'text-mint' : 'text-loss'}`}>{fmtMoney(stats.expectancy, cur)}</div></div>
            </div>
          </div>
          <div className="xl:col-span-5 min-w-0 rounded-2xl border border-navyLine bg-navyCard p-4 sm:p-5 flex flex-col justify-between">
            <h2 className="text-sm sm:text-base font-semibold text-white mb-4">Trade Statistics</h2>
            <div className="grid grid-cols-2 gap-4 mb-4">
              <div><div className="text-xs text-slate-400">Trading Days</div><div className="text-2xl font-bold text-white tabular mt-1">{stats.totalDays}</div></div>
              <div><div className="text-xs text-slate-400">Total Trades</div><div className="text-2xl font-bold text-white tabular mt-1">{stats.totalTrades}</div></div>
            </div>
            <div className="space-y-3 pt-3 border-t border-navyLine/70 text-sm">
              <div className="flex justify-between"><span className="text-slate-400">Winning Days</span><span className="font-semibold text-profit tabular">{stats.winDays}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Losing Days</span><span className="font-semibold text-loss tabular">{stats.lossDays}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Breakeven Days</span><span className="font-semibold text-slate-200 tabular">{stats.beDays}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Average Win Day</span><span className="font-semibold text-profit tabular">{fmtMoney(stats.avgWinDay, cur)}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Average Loss Day</span><span className="font-semibold text-loss tabular">{stats.avgLossDay ? fmtMoney(-stats.avgLossDay, cur) : fmtMoney(0, cur, false)}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Margin Calls</span><span className={`font-semibold tabular ${stats.marginCalls > 0 ? 'text-loss' : 'text-mint'}`}>{stats.marginCalls}</span></div>
            </div>
          </div>
        </div>
        <section className="rounded-2xl border border-navyLine bg-navyCard p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-white">Entry Bot Tracker</h2>
              <p className="mt-1 text-[10px] text-slate-500">Paper Mode · Separate from Journal</p>
            </div>
            <button type="button" onClick={onOpenEntryBot} className="rounded-lg border border-mint/30 bg-mint/10 px-3 py-1.5 text-xs font-semibold text-mint transition hover:bg-mint/20">Open Entry Bot</button>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-6">
            {[
              ['Bot Status', botTracker.settings.enabled ? `ON · ${botTracker.settings.interval}` : 'OFF', botTracker.settings.enabled ? 'text-profit' : 'text-slate-300'],
              ['Total Setups', String(paperSetups.length), 'text-white'],
              ['Ongoing', String(paperSetups.filter(setup => ['PENDING', 'ONGOING', 'TP1 HIT'].includes(setup.status)).length), 'text-amber-300'],
              ['Wins', String(paperWins), 'text-profit'],
              ['Losses', String(paperLosses), 'text-loss'],
              ['Breakeven', String(paperBreakeven), 'text-slate-300'],
              ['Win %', `${paperWinRate.toFixed(1)}%`, 'text-mint'],
              ['Expectancy (R)', closedSetups.length ? `${(totalR / closedSetups.length >= 0 ? '+' : '')}${(totalR / closedSetups.length).toFixed(2)}R` : '0.00R', 'text-mint'],
              ['Total R', `${totalR >= 0 ? '+' : ''}${totalR.toFixed(2)}R`, totalR >= 0 ? 'text-profit' : 'text-loss'],
              ['Best Method', bestBy('method'), 'text-slate-200'],
              ['Best Timeframe', bestBy('timeframe'), 'text-slate-200'],
            ].map(([label, value, color]) => (
              <div key={label} className="min-w-0 rounded-xl border border-navyLine bg-navyBg/70 px-3 py-2">
                <div className="truncate text-[10px] text-slate-500">{label}</div>
                <div className={`mt-1 truncate text-sm font-semibold tabular-nums ${color}`}>{value}</div>
              </div>
            ))}
          </div>
        </section>
        </div>
      )}

      {dashSub === 'cal' && (
        <Calendar
          selectedMonth={selectedMonth}
          selectedYear={selectedYear}
          setSelectedMonth={setSelectedMonth}
          setSelectedYear={setSelectedYear}
          shiftMonth={shiftMonth}
          entries={entries}
          monthEntries={monthEntries}
          stats={stats}
          cur={cur}
          allowMultiSession={allowMultiSession}
          openNewEntry={openNewEntry}
          openEditEntry={openEditEntry}
        />
      )}

      {dashSub === 'risk' && (
        <div className="min-w-0 rounded-2xl border border-navyLine bg-navyCard p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-sm sm:text-base font-semibold text-white">Daily Net P/L ({cur})</h2>
            <div className="flex items-center gap-3 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-profit" /> Profit</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-loss" /> Loss</span>
              <span className="tabular text-slate-500">{dailyChartData.length} day{dailyChartData.length === 1 ? '' : 's'}</span>
            </div>
          </div>
          <div className="h-60 sm:h-72 min-w-0">
            {dailyChartData.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center rounded-xl border border-dashed border-navyLine bg-navyBg/40 px-4 text-center">
                <p className="text-sm text-slate-400">No daily P/L data for {MONTHS[selectedMonth]} {selectedYear}.</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyChartData} margin={{ top: 8, right: 8, left: -6, bottom: 0 }}>
                  <CartesianGrid stroke="#23364C" strokeDasharray="3 3" vertical={false} opacity={0.45} />
                  <XAxis dataKey="day" stroke="#64748B" tick={{ fill: '#94A3B8', fontSize: 11 }} tickLine={false} axisLine={{ stroke: '#23364C' }} minTickGap={16} />
                  <YAxis width={48} stroke="#64748B" tick={{ fill: '#94A3B8', fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={v => fmtAxisTick(Number(v), cur)} />
                  <ReferenceLine y={0} stroke="#334E68" strokeWidth={1} />
                  <Tooltip
                    cursor={{ fill: '#52D1B8', fillOpacity: 0.06 }}
                    content={<ChartTooltip cur={cur} labelMap={{ pnl: 'Day P/L' }} titleFormatter={(lbl, row) => row?.fullDate || String(lbl || '')} />}
                  />
                  <Bar dataKey="pnl" maxBarSize={42} radius={[4, 4, 0, 0]}>
                    {dailyChartData.map((entry, idx) => <Cell key={idx} fill={entry.pnl > 0 ? '#4ADE80' : entry.pnl < 0 ? '#F87171' : '#64748B'} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
