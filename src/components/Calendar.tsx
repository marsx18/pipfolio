import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Currency, TradingDay } from '../types';
import { MONTHS, fmtMoney, getLocalIsoDate, type DashboardStats } from './shared';

interface CalendarProps {
  selectedMonth: number;
  selectedYear: number;
  setSelectedMonth: (m: number) => void;
  setSelectedYear: (y: number) => void;
  shiftMonth: (delta: number) => void;
  entries: TradingDay[];
  monthEntries: TradingDay[];
  stats: DashboardStats;
  cur: Currency;
  allowMultiSession: boolean;
  openNewEntry: (prefillDate?: string) => void;
  openEditEntry: (rec: TradingDay) => void;
}

export default function Calendar({
  selectedMonth,
  selectedYear,
  setSelectedMonth,
  setSelectedYear,
  shiftMonth,
  entries,
  monthEntries,
  stats,
  cur,
  allowMultiSession,
  openNewEntry,
  openEditEntry,
}: CalendarProps) {
  const todayIso = getLocalIsoDate();
  const firstDay = new Date(selectedYear, selectedMonth, 1).getDay();
  const daysInMonth = new Date(selectedYear, selectedMonth + 1, 0).getDate();
  const totalGridCells = Math.ceil((firstDay + daysInMonth) / 7) * 7;
  const trailingDays = totalGridCells - (firstDay + daysInMonth);
  const byDate: Record<string, { pnl: number; mc: boolean; trades: number; entries: number }> = {};
  monthEntries.forEach(e => {
    if (!byDate[e.trade_date]) byDate[e.trade_date] = { pnl: 0, mc: false, trades: 0, entries: 0 };
    byDate[e.trade_date].pnl += Number(e.net_pnl_usc || 0);
    byDate[e.trade_date].trades += Number(e.winning_trades || 0) + Number(e.losing_trades || 0) + Number(e.breakeven_trades || 0);
    byDate[e.trade_date].entries += 1;
    if (e.margin_call) byDate[e.trade_date].mc = true;
  });
  const weekCount = totalGridCells / 7;
  const weeklyTotals = Array.from({ length: weekCount }, (_, w) => {
    let pnl = 0;
    let activeDays = 0;
    for (let c = 0; c < 7; c++) {
      const dayNum = w * 7 + c - firstDay + 1;
      if (dayNum < 1 || dayNum > daysInMonth) continue;
      const iso = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      const info = byDate[iso];
      if (info) {
        pnl += info.pnl;
        activeDays += 1;
      }
    }
    return { week: w + 1, pnl, activeDays };
  });

  return (
    <div className="rounded-2xl border border-navyLine bg-navyCard p-3 sm:p-5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h2 className="text-sm sm:text-base font-semibold text-white">{MONTHS[selectedMonth]} {selectedYear}</h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[10.5px] text-slate-400">
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-profit" /> Profit</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-loss" /> Loss</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-slate-400" /> BE</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-rose-700 ring-1 ring-loss" /> MC</span>
            <span className="text-slate-500">· Unit: {cur}</span>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => shiftMonth(-1)} aria-label="Previous month" className="rounded-lg border border-navyLine bg-navyBg p-1.5 text-slate-300 hover:border-mint hover:text-mint transition">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => { const now = new Date(); setSelectedYear(now.getFullYear()); setSelectedMonth(now.getMonth()); }} className="rounded-lg border border-navyLine bg-navyBg px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:border-mint hover:text-mint transition">
            Today
          </button>
          <button type="button" onClick={() => shiftMonth(1)} aria-label="Next month" className="rounded-lg border border-navyLine bg-navyBg p-1.5 text-slate-300 hover:border-mint hover:text-mint transition">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {monthEntries.length === 0 && (
        <div className="rounded-lg border border-dashed border-navyLine bg-navyBg/40 px-3 py-2 text-xs text-slate-400 text-center">
          No trades logged in {MONTHS[selectedMonth]} {selectedYear}. Tap any day to add one.
        </div>
      )}

      <div>
        <div className="grid grid-cols-7 gap-[3px] sm:gap-1.5 text-center text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1.5">
          {[['S','Sun'],['M','Mon'],['T','Tue'],['W','Wed'],['T','Thu'],['F','Fri'],['S','Sat']].map(([short, full], i) => (
            <div key={`${full}-${i}`}>
              <span className="sm:hidden">{short}</span>
              <span className="hidden sm:inline">{full}</span>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-[3px] sm:gap-1.5">
          {Array.from({ length: firstDay }).map((_, i) => (
            <div key={`e-${i}`} className="h-16 sm:h-20 rounded-lg bg-navyBg/35 border border-navyLine/30" />
          ))}
          {Array.from({ length: daysInMonth }).map((_, idx) => {
            const d = idx + 1;
            const iso = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            const info = byDate[iso];
            const isToday = iso === todayIso;
            const pnlText = info ? fmtMoney(info.pnl, cur) : '';
            const pnlUnit = cur === 'USC' ? 'USC' : '';
            const pnlMain = cur === 'USC' ? pnlText.replace(/ USC$/, '') : pnlText;
            const pnlMobileSize = pnlMain.length <= 6 ? 'text-[10px]' : pnlMain.length <= 8 ? 'text-[9px]' : 'text-[8px]';
            const pnlDesktopSize = pnlMain.length <= 6 ? 'sm:text-[13px]' : pnlMain.length <= 8 ? 'sm:text-[12px]' : 'sm:text-[10.5px]';
            const cls = !info
              ? 'bg-navyBg/80 border-navyLine/80 text-slate-400'
              : info.mc
                ? 'bg-rose-950/90 border-loss text-rose-200'
                : info.pnl > 0
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-profit'
                  : info.pnl < 0
                    ? 'bg-rose-500/15 border-rose-400/40 text-loss'
                    : 'bg-slate-600/20 border-slate-500/40 text-slate-200';
            const titleText = info
              ? `${iso}: ${fmtMoney(info.pnl, cur)}${info.trades ? ` · ${info.trades} trade${info.trades === 1 ? '' : 's'}` : ''}${info.mc ? ' · Margin Call' : ''}`
              : `${iso}: Tap to log trade`;
            return (
              <button
                key={iso}
                type="button"
                title={titleText}
                aria-label={titleText}
                onClick={() => {
                  const existing = entries.find(x => x.trade_date === iso);
                  if (existing && !allowMultiSession) openEditEntry(existing);
                  else openNewEntry(iso);
                }}
                className={`h-16 sm:h-20 rounded-lg border px-0.5 py-1.5 sm:p-1.5 flex flex-col justify-between items-start text-left overflow-hidden hover:border-mint transition ${cls} ${isToday ? 'ring-1 ring-mint/80' : ''}`}
              >
                <div className="w-full flex items-center justify-between gap-0.5 px-0.5 sm:px-0">
                  <span className={`text-[10px] sm:text-[11px] font-semibold leading-none ${isToday ? 'text-mint' : ''}`}>{d}</span>
                  {info?.mc && (
                    <span className="rounded bg-loss/25 px-0.5 sm:px-1 py-0.5 text-[7px] sm:text-[8px] font-bold leading-none text-rose-100">MC</span>
                  )}
                  {!info?.mc && info && info.entries > 1 && (
                    <span className="h-1.5 w-1.5 rounded-full bg-mint shrink-0" title={`${info.entries} entries`} />
                  )}
                </div>
                {info ? (
                  <div className="w-full min-w-0 flex flex-col items-center">
                    <div className="sm:hidden flex flex-col items-center justify-center w-full leading-none">
                      <span className={`${pnlMobileSize} font-bold tabular tracking-tight whitespace-nowrap`}>{pnlMain}</span>
                      {pnlUnit && (
                        <span className="mt-0.5 text-[7.5px] font-semibold uppercase tracking-wider opacity-75 leading-none">{pnlUnit}</span>
                      )}
                    </div>
                    <div className="hidden sm:flex items-baseline justify-center gap-1 w-full min-w-0">
                      <span className={`${pnlDesktopSize} font-bold tabular tracking-tight leading-none whitespace-nowrap`}>{pnlMain}</span>
                      {pnlUnit && (
                        <span className="text-[8.5px] font-semibold uppercase tracking-wide opacity-75 leading-none">{pnlUnit}</span>
                      )}
                    </div>
                    {info.trades > 0 && (
                      <div className="hidden sm:block text-[10px] text-slate-400/90 tabular leading-none mt-1 whitespace-nowrap">{info.trades}t</div>
                    )}
                  </div>
                ) : (
                  <span className="sr-only">No trades</span>
                )}
              </button>
            );
          })}
          {Array.from({ length: trailingDays }).map((_, i) => (
            <div key={`t-${i}`} className="h-16 sm:h-20 rounded-lg bg-navyBg/35 border border-navyLine/30" />
          ))}
        </div>
      </div>

      <div className="pt-3 border-t border-navyLine/70">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <span className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">Weekly Summary</span>
          <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold tabular ${stats.netPnl > 0 ? 'border-profit/30 bg-emerald-500/10 text-profit' : stats.netPnl < 0 ? 'border-loss/30 bg-rose-500/10 text-loss' : 'border-navyLine bg-navyBg text-slate-300'}`}>
            <span className="text-slate-400 font-medium">Month</span>
            {fmtMoney(stats.netPnl, cur)}
          </span>
        </div>
        <div className={`grid grid-cols-2 sm:grid-cols-3 gap-2 ${weekCount >= 6 ? 'lg:grid-cols-6' : weekCount === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-5'}`}>
          {weeklyTotals.map(w => (
            <div key={w.week} className="rounded-xl border border-navyLine/80 bg-navyBg/70 px-3 py-2 flex flex-col">
              <div className="flex items-center justify-between text-[10.5px] text-slate-400">
                <span>Week {w.week}</span>
                <span className="tabular text-slate-500">{w.activeDays}d</span>
              </div>
              <div className={`text-xs font-bold tabular mt-0.5 truncate ${w.activeDays === 0 ? 'text-slate-500' : w.pnl > 0 ? 'text-profit' : w.pnl < 0 ? 'text-loss' : 'text-slate-200'}`}>
                {w.activeDays === 0 ? '—' : fmtMoney(w.pnl, cur)}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
