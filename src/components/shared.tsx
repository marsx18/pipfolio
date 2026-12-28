import type { Currency, TradingDay } from '../types';

export const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
export const MONTHS_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
export const NOTE_CATS = ['All', 'Curriculum', 'ICT / SMC', 'Malaysian SNR', 'Risk & Psych', 'Personal'];

export interface DashboardStats {
  netPnl: number;
  winDays: number;
  lossDays: number;
  beDays: number;
  totalDays: number;
  dayWinRate: number;
  marginCalls: number;
  bestDay: number;
  worstDay: number;
  totalWins: number;
  totalLosses: number;
  totalBe: number;
  totalTrades: number;
  grossProfit: number;
  grossLoss: number;
  avgWinDay: number;
  avgLossDay: number;
  profitFactor: number;
  expectancy: number;
  maxDD: number;
}

export interface DailyChartPoint {
  day: string;
  fullDate: string;
  eq: number;
  pnl: number;
  trades: number;
}

export interface SessionChartPoint {
  session: string;
  pnl: number;
  days: number;
}

export interface MonthlyChartPoint {
  month: string;
  label: string;
  monthly: number;
  cumulative: number;
  days: number;
}

export type StrategyRow = [string, { days: number; wins: number; losses: number; pnl: number }];

export function getLocalIsoDate(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function fmtMoney(uscVal: number, cur: Currency, withSign = true): string {
  const raw = cur === 'USC' ? Number(uscVal || 0) : Number(uscVal || 0) / 100;
  const sign = withSign ? (raw > 0 ? '+' : raw < 0 ? '-' : '') : (raw < 0 ? '-' : '');
  if (cur === 'USC') {
    const abs = Math.abs(raw);
    return `${sign}${abs.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} USC`;
  }
  return `${sign}$${(Math.round(Math.abs(Number(uscVal || 0))) / 100).toFixed(2)}`;
}

export function fmtDisplayMoney(val: number, cur: Currency, withSign = true): string {
  const raw = Number(val || 0);
  const sign = withSign ? (raw > 0 ? '+' : raw < 0 ? '-' : '') : (raw < 0 ? '-' : '');
  const abs = Math.abs(raw);
  if (cur === 'USC') {
    return `${sign}${abs.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} USC`;
  }
  return `${sign}$${(Math.round(abs * 100) / 100).toFixed(2)}`;
}

export function fmtCompactNum(raw: number, cur: Currency, includeSymbol = true): string {
  const sign = raw > 0 ? '+' : raw < 0 ? '-' : '';
  const abs = Math.abs(raw);
  const sym = includeSymbol && cur === 'USD' ? '$' : '';
  if (abs >= 1_000_000) return `${sign}${sym}${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (abs >= 1000) return `${sign}${sym}${(abs / 1000).toFixed(abs >= 10000 ? 0 : 1).replace(/\.0$/, '')}k`;
  if (cur === 'USD') {
    if (abs === 0) return includeSymbol ? '$0' : '0';
    return `${sign}${sym}${abs >= 10 ? abs.toFixed(0) : abs.toFixed(abs % 1 === 0 ? 0 : 1)}`;
  }
  return `${sign}${abs >= 100 ? Math.round(abs) : abs.toFixed(abs % 1 === 0 ? 0 : 1)}`;
}

export function fmtCompactPnl(uscVal: number, cur: Currency): string {
  const raw = cur === 'USC' ? Number(uscVal || 0) : Number(uscVal || 0) / 100;
  return fmtCompactNum(raw, cur, true);
}

export function fmtAxisTick(val: number, cur: Currency): string {
  const n = Number(val || 0);
  if (n === 0) return cur === 'USD' ? '$0' : '0';
  return fmtCompactNum(n, cur, true);
}

export function fmtMonthShort(ym: string): string {
  const [y, m] = (ym || '').split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return ym;
  return `${MONTHS_SHORT[m - 1]} '${String(y).slice(2)}`;
}

export function fmtSecondary(uscVal: number, cur: Currency): string {
  const num = Number(uscVal || 0);
  if (cur === 'USC') return `≈ ${num >= 0 ? '+' : '-'}$${Math.abs(num / 100).toFixed(2)} USD`;
  return `≈ ${num >= 0 ? '+' : '-'}${Math.abs(num).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} USC`;
}

export function computeStats(list: TradingDay[]): DashboardStats {
  const netPnl = list.reduce((s, e) => s + Number(e.net_pnl_usc || 0), 0);
  const winDays = list.filter(e => Number(e.net_pnl_usc) > 0).length;
  const lossDays = list.filter(e => Number(e.net_pnl_usc) < 0).length;
  const beDays = list.filter(e => Number(e.net_pnl_usc) === 0).length;
  const totalDays = list.length;
  const decided = winDays + lossDays;
  const dayWinRate = decided > 0 ? (winDays / decided) * 100 : 0;
  const marginCalls = list.filter(e => e.margin_call).length;
  const pnls = list.map(e => Number(e.net_pnl_usc || 0));
  const bestDay = pnls.length ? Math.max(...pnls) : 0;
  const worstDay = pnls.length ? Math.min(...pnls) : 0;
  const totalWins = list.reduce((s, e) => s + Number(e.winning_trades || 0), 0);
  const totalLosses = list.reduce((s, e) => s + Number(e.losing_trades || 0), 0);
  const totalBe = list.reduce((s, e) => s + Number(e.breakeven_trades || 0), 0);
  const totalTrades = totalWins + totalLosses + totalBe;
  const grossProfit = list.filter(e => Number(e.net_pnl_usc) > 0).reduce((s, e) => s + Number(e.net_pnl_usc), 0);
  const grossLoss = Math.abs(list.filter(e => Number(e.net_pnl_usc) < 0).reduce((s, e) => s + Number(e.net_pnl_usc), 0));
  const avgWinDay = winDays > 0 ? grossProfit / winDays : 0;
  const avgLossDay = lossDays > 0 ? grossLoss / lossDays : 0;
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : (grossProfit > 0 ? Infinity : 0);
  const expectancy = totalDays > 0 ? netPnl / totalDays : 0;
  let peak = 0, run = 0, maxDD = 0;
  list.forEach(e => {
    run += Number(e.net_pnl_usc || 0);
    if (run > peak) peak = run;
    if (peak - run > maxDD) maxDD = peak - run;
  });
  return { netPnl, winDays, lossDays, beDays, totalDays, dayWinRate, marginCalls, bestDay, worstDay, totalWins, totalLosses, totalBe, totalTrades, grossProfit, grossLoss, avgWinDay, avgLossDay, profitFactor, expectancy, maxDD };
}

export interface ChartTooltipProps {
  active?: boolean;
  payload?: Array<{ dataKey?: string; value?: number; payload?: Record<string, any> }>;
  label?: string | number;
  cur: Currency;
  labelMap?: Record<string, string>;
  titleFormatter?: (label: string | number | undefined, row?: Record<string, any>) => string;
  showDayPnlOnEq?: boolean;
}

export function ChartTooltip({ active, payload, label, cur, labelMap, titleFormatter, showDayPnlOnEq }: ChartTooltipProps) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0]?.payload;
  const heading = titleFormatter ? titleFormatter(label, row) : String(label ?? '');
  return (
    <div className="rounded-xl border border-navyLine bg-navySidebar/95 px-3 py-2 shadow-2xl text-xs min-w-[140px]">
      {heading && <div className="font-semibold text-slate-200 mb-1.5 border-b border-navyLine/70 pb-1">{heading}</div>}
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const key = String(entry.dataKey || idx);
          const val = Number(entry.value || 0);
          const lbl = labelMap?.[key] || key;
          const colorClass = key === 'eq' || key === 'cumulative'
            ? (val >= 0 ? 'text-mint' : 'text-loss')
            : val > 0 ? 'text-profit' : val < 0 ? 'text-loss' : 'text-slate-300';
          return (
            <div key={key} className="flex items-center justify-between gap-4">
              <span className="text-slate-400">{lbl}</span>
              <span className={`font-semibold tabular ${colorClass}`}>{fmtDisplayMoney(val, cur)}</span>
            </div>
          );
        })}
        {showDayPnlOnEq && row && row.fullDate && typeof row.pnl === 'number' && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-400">Day P/L</span>
            <span className={`font-semibold tabular ${row.pnl > 0 ? 'text-profit' : row.pnl < 0 ? 'text-loss' : 'text-slate-300'}`}>
              {fmtDisplayMoney(row.pnl, cur)}
            </span>
          </div>
        )}
        {row && typeof row.trades === 'number' && row.trades > 0 && (
          <div className="flex items-center justify-between gap-4 pt-1 border-t border-navyLine/50 text-[11px]">
            <span className="text-slate-500">Trades</span>
            <span className="text-slate-300 tabular">{row.trades}</span>
          </div>
        )}
        {row && typeof row.days === 'number' && (
          <div className="flex items-center justify-between gap-4 pt-1 border-t border-navyLine/50 text-[11px]">
            <span className="text-slate-500">Days</span>
            <span className="text-slate-300 tabular">{row.days}</span>
          </div>
        )}
      </div>
    </div>
  );
}
