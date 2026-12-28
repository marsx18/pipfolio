import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip, Cell, ComposedChart, Line, ReferenceLine
} from 'recharts';
import type { Currency, TradingDay } from '../types';
import {
  MONTHS,
  ChartTooltip,
  fmtAxisTick,
  fmtMoney,
  fmtMonthShort,
  type MonthlyChartPoint,
  type SessionChartPoint,
  type StrategyRow,
} from './shared';

interface AnalyticsProps {
  selectedMonth: number;
  selectedYear: number;
  setSelectedMonth: (m: number) => void;
  setSelectedYear: (y: number) => void;
  years: number[];
  cur: Currency;
  monthEntries: TradingDay[];
  sessionData: SessionChartPoint[];
  bestSession: SessionChartPoint | null;
  strategyRows: StrategyRow[];
  allMonthsData: MonthlyChartPoint[];
}

export default function Analytics({
  selectedMonth,
  selectedYear,
  setSelectedMonth,
  setSelectedYear,
  years,
  cur,
  monthEntries,
  sessionData,
  bestSession,
  strategyRows,
  allMonthsData,
}: AnalyticsProps) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-400">Monthly &amp; historical breakdown across all saved records.</p>
        <div className="flex gap-2">
          <select value={selectedMonth} onChange={e => setSelectedMonth(Number(e.target.value))} className="rounded-lg border border-navyLine bg-navyCard px-3 py-1.5 text-sm text-white">{MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}</select>
          <select value={selectedYear} onChange={e => setSelectedYear(Number(e.target.value))} className="rounded-lg border border-navyLine bg-navyCard px-3 py-1.5 text-sm text-white">{years.map(y => <option key={y} value={y}>{y}</option>)}</select>
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="min-w-0 rounded-2xl border border-navyLine bg-navyCard p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold text-white">Performance by Session ({cur})</h2>
            {bestSession && (
              <span className={`rounded-md border px-2 py-0.5 text-[10.5px] font-semibold ${bestSession.pnl >= 0 ? 'border-mint/30 bg-mint/10 text-mint' : 'border-loss/30 bg-rose-500/10 text-loss'}`}>
                Top: {bestSession.session}
              </span>
            )}
          </div>
          <div className="h-56 sm:h-64 min-w-0">
            {monthEntries.length === 0 ? (
              <div className="h-full flex items-center justify-center rounded-xl border border-dashed border-navyLine bg-navyBg/40 px-4 text-center text-sm text-slate-400">
                No session data for {MONTHS[selectedMonth]} {selectedYear}.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={sessionData} margin={{ top: 8, right: 8, left: -6, bottom: 0 }}>
                  <CartesianGrid stroke="#23364C" strokeDasharray="3 3" vertical={false} opacity={0.45} />
                  <XAxis dataKey="session" stroke="#64748B" tick={{ fill: '#94A3B8', fontSize: 12 }} tickLine={false} axisLine={{ stroke: '#23364C' }} />
                  <YAxis width={48} stroke="#64748B" tick={{ fill: '#94A3B8', fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={v => fmtAxisTick(Number(v), cur)} />
                  <ReferenceLine y={0} stroke="#334E68" strokeWidth={1} />
                  <Tooltip
                    cursor={{ fill: '#52D1B8', fillOpacity: 0.06 }}
                    content={<ChartTooltip cur={cur} labelMap={{ pnl: 'Session P/L' }} titleFormatter={lbl => `${String(lbl)} Session`} />}
                  />
                  <Bar dataKey="pnl" maxBarSize={56} radius={[6, 6, 0, 0]}>
                    {sessionData.map((s, i) => <Cell key={i} fill={s.pnl > 0 ? '#52D1B8' : s.pnl < 0 ? '#F87171' : '#64748B'} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
        <div className="min-w-0 rounded-2xl border border-navyLine bg-navyCard p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-white mb-3">Strategy Breakdown</h2>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="text-[11px] uppercase text-slate-400 border-b border-navyLine"><tr><th className="py-2 pr-2 text-left">Strategy</th><th className="py-2 px-2 text-center">Days</th><th className="py-2 px-2 text-center">Win %</th><th className="py-2 pl-2 text-right whitespace-nowrap">Net P/L</th></tr></thead>
              <tbody className="divide-y divide-navyLine/60">
                {strategyRows.length === 0 ? <tr><td colSpan={4} className="py-6 text-center text-slate-400 text-xs">No data this month.</td></tr> : strategyRows.map(([name, s]) => (
                  <tr key={name}>
                    <td className="py-2.5 pr-2 text-slate-200">{name}</td>
                    <td className="py-2.5 px-2 text-center tabular text-slate-400">{s.days}</td>
                    <td className="py-2.5 px-2 text-center tabular">{s.wins + s.losses > 0 ? ((s.wins / (s.wins + s.losses)) * 100).toFixed(1) : '0.0'}%</td>
                    <td className={`py-2.5 pl-2 text-right font-semibold tabular whitespace-nowrap ${s.pnl >= 0 ? 'text-profit' : 'text-loss'}`}>{fmtMoney(s.pnl, cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <div className="min-w-0 rounded-2xl border border-navyLine bg-navyCard p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-semibold text-white">Cumulative Monthly Trend ({cur})</h2>
          <div className="flex items-center gap-3 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-mint" /> Monthly</span>
            <span className="inline-flex items-center gap-1"><span className="h-0.5 w-3 rounded bg-mint" /> Cumulative</span>
          </div>
        </div>
        <div className="h-56 sm:h-64 min-w-0">
          {allMonthsData.length === 0 ? (
            <div className="h-full flex items-center justify-center rounded-xl border border-dashed border-navyLine bg-navyBg/40 px-4 text-center text-sm text-slate-400">
              Log trades across months to see your cumulative trend.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={allMonthsData} margin={{ top: 8, right: 8, left: -6, bottom: 0 }}>
                <CartesianGrid stroke="#23364C" strokeDasharray="3 3" vertical={false} opacity={0.45} />
                <XAxis dataKey="label" stroke="#64748B" tick={{ fill: '#94A3B8', fontSize: 11 }} tickLine={false} axisLine={{ stroke: '#23364C' }} minTickGap={16} />
                <YAxis width={48} stroke="#64748B" tick={{ fill: '#94A3B8', fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={v => fmtAxisTick(Number(v), cur)} />
                <ReferenceLine y={0} stroke="#334E68" strokeWidth={1} />
                <Tooltip
                  cursor={{ fill: '#52D1B8', fillOpacity: 0.06 }}
                  content={<ChartTooltip cur={cur} labelMap={{ monthly: 'Monthly P/L', cumulative: 'Cumulative' }} titleFormatter={(lbl, row) => row?.month ? `${fmtMonthShort(row.month)} (${row.month})` : String(lbl || '')} />}
                />
                <Bar dataKey="monthly" maxBarSize={44} radius={[4, 4, 0, 0]}>
                  {allMonthsData.map((d, i) => <Cell key={i} fill={d.monthly >= 0 ? '#52D1B8' : '#F87171'} />)}
                </Bar>
                <Line type="monotone" dataKey="cumulative" stroke="#52D1B8" strokeWidth={2.5} dot={{ r: 3.5, fill: '#52D1B8', stroke: '#0A1522', strokeWidth: 1.5 }} activeDot={{ r: 5, fill: '#52D1B8', stroke: '#0A1522', strokeWidth: 2 }} />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
}
