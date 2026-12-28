import { Search } from 'lucide-react';
import type { Currency, TradingDay } from '../types';
import { MONTHS, fmtMoney, fmtSecondary } from './shared';

interface JournalProps {
  entries: TradingDay[];
  years: number[];
  cur: Currency;
  allowMultiSession: boolean;
  onToggleMultiSession: (checked: boolean) => void;
  jMonth: string;
  setJMonth: (v: string) => void;
  jYear: string;
  setJYear: (v: string) => void;
  jSearch: string;
  setJSearch: (v: string) => void;
  openEditEntry: (rec: TradingDay) => void;
  deleteEntry: (rec: TradingDay) => void;
}

export default function Journal({
  entries,
  years,
  cur,
  allowMultiSession,
  onToggleMultiSession,
  jMonth,
  setJMonth,
  jYear,
  setJYear,
  jSearch,
  setJSearch,
  openEditEntry,
  deleteEntry,
}: JournalProps) {
  const filteredJournal = entries.filter(e => {
    const [y, m] = (e.trade_date || '').split('-').map(Number);
    if (jYear !== 'all' && y !== Number(jYear)) return false;
    if (jMonth !== 'all' && m - 1 !== Number(jMonth)) return false;
    const q = jSearch.trim().toLowerCase();
    if (q && ![e.trade_date, e.instrument, e.strategy, e.psychology, e.notes].some(x => (x || '').toLowerCase().includes(q))) return false;
    return true;
  }).slice().reverse();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 rounded-lg border border-navyLine bg-navyCard px-3 py-1.5 text-xs text-slate-300 cursor-pointer">
          <input type="checkbox" checked={allowMultiSession} onChange={e => onToggleMultiSession(e.target.checked)} className="accent-[#52D1B8]" />
          Allow multiple entries/day
        </label>
        <div className="flex flex-wrap gap-2">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={jSearch} onChange={e => setJSearch(e.target.value)} placeholder="Search..." className="rounded-lg border border-navyLine bg-navyCard pl-9 pr-3 py-1.5 text-sm text-white" />
          </div>
          <select value={jMonth} onChange={e => setJMonth(e.target.value)} className="rounded-lg border border-navyLine bg-navyCard px-3 py-1.5 text-sm text-white">
            <option value="all">All Months</option>
            {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
          </select>
          <select value={jYear} onChange={e => setJYear(e.target.value)} className="rounded-lg border border-navyLine bg-navyCard px-3 py-1.5 text-sm text-white">
            <option value="all">All Years</option>
            {years.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-navyLine bg-navyCard">
        <table className="min-w-full divide-y divide-navyLine text-sm text-left">
          <thead className="bg-navySidebar/80 text-[11px] uppercase text-slate-400">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-3 py-3">Pair</th>
              <th className="px-3 py-3">Session</th>
              <th className="px-3 py-3 text-right">Net P/L</th>
              <th className="px-3 py-3 text-center">W / L / BE</th>
              <th className="px-3 py-3">Strategy</th>
              <th className="px-3 py-3">Psychology</th>
              <th className="px-3 py-3 text-center">MC</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-navyLine/60">
            {filteredJournal.length === 0 ? (
              <tr><td colSpan={9} className="px-4 py-10 text-center text-slate-400">No trades logged yet. Click <strong>Log Day</strong> to save your first trade!</td></tr>
            ) : filteredJournal.map(rec => (
              <tr key={rec.id} className="hover:bg-navyHover/60">
                <td className="px-4 py-3 text-white font-medium tabular whitespace-nowrap">{rec.trade_date}</td>
                <td className="px-3 py-3 text-mint font-semibold">{rec.instrument}</td>
                <td className="px-3 py-3"><span className="rounded bg-navyBg border border-navyLine px-2 py-0.5 text-xs">{rec.trading_session}</span></td>
                <td className="px-3 py-3 text-right tabular whitespace-nowrap">
                  <div className={`font-bold ${Number(rec.net_pnl_usc) > 0 ? 'text-profit' : Number(rec.net_pnl_usc) < 0 ? 'text-loss' : 'text-slate-300'}`}>{fmtMoney(rec.net_pnl_usc, cur)}</div>
                  <div className="text-[10px] text-slate-500">{fmtSecondary(rec.net_pnl_usc, cur)}</div>
                </td>
                <td className="px-3 py-3 text-center tabular text-xs"><span className="text-profit">{rec.winning_trades}</span> / <span className="text-loss">{rec.losing_trades}</span> / <span className="text-slate-400">{rec.breakeven_trades}</span></td>
                <td className="px-3 py-3 text-xs text-slate-300">{rec.strategy || '—'}</td>
                <td className="px-3 py-3 text-xs text-slate-300">{rec.psychology || '—'}</td>
                <td className="px-3 py-3 text-center">{rec.margin_call ? <span className="rounded bg-loss/20 px-1.5 py-0.5 text-[10px] font-bold text-loss">YES</span> : 'No'}</td>
                <td className="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                  <button onClick={() => openEditEntry(rec)} className="rounded border border-navyLine px-2 py-1 text-xs hover:border-mint hover:text-mint">Edit</button>
                  <button onClick={() => deleteEntry(rec)} className="rounded border border-navyLine px-2 py-1 text-xs text-loss hover:border-loss">Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
