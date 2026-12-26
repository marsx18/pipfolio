import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard, BookOpenCheck, BarChart3, Library, Calculator,
  Plus, Download, LogOut, Menu, X, TrendingUp, TrendingDown,
  BarChart2, PieChart, Search, Image as ImageIcon, ShieldAlert, Upload,
  ChevronLeft, ChevronRight
} from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip, Cell, ComposedChart, Line, ReferenceLine
} from 'recharts';
import { supabase, isSupabaseConfigured } from './lib/supabase';
import { DEFAULT_NOTES, CHECKLIST_ITEMS } from './data/defaultNotes';
import { decodeMT5File, parseMT5Report, type ParsedMT5Day } from './utils/mt5Parser';
import type { Currency, NoteLang, SessionType, TradingDay, TradingNote, UserSettings } from './types';

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const MONTHS_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const NOTE_CATS = ['All', 'Curriculum', 'ICT / SMC', 'Malaysian SNR', 'Risk & Psych', 'Personal'];

type Tab = 'dashboard' | 'journal' | 'analytics' | 'notes' | 'calculator';

function getLocalIsoDate(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fmtMoney(uscVal: number, cur: Currency, withSign = true): string {
  const raw = cur === 'USC' ? Number(uscVal || 0) : Number(uscVal || 0) / 100;
  const sign = withSign ? (raw > 0 ? '+' : raw < 0 ? '-' : '') : (raw < 0 ? '-' : '');
  if (cur === 'USC') {
    const abs = Math.abs(raw);
    return `${sign}${abs >= 1000 ? abs.toLocaleString('en-US', { maximumFractionDigits: 1 }) : abs.toFixed(abs % 1 === 0 ? 0 : 1)} USC`;
  }
  return `${sign}$${Math.abs(raw).toFixed(2)}`;
}

function fmtDisplayMoney(val: number, cur: Currency, withSign = true): string {
  const raw = Number(val || 0);
  const sign = withSign ? (raw > 0 ? '+' : raw < 0 ? '-' : '') : (raw < 0 ? '-' : '');
  const abs = Math.abs(raw);
  if (cur === 'USC') {
    return `${sign}${abs >= 1000 ? abs.toLocaleString('en-US', { maximumFractionDigits: 1 }) : abs.toFixed(abs % 1 === 0 ? 0 : 1)} USC`;
  }
  return `${sign}$${abs.toFixed(2)}`;
}

function fmtCompactNum(raw: number, cur: Currency, includeSymbol = true): string {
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

function fmtCompactPnl(uscVal: number, cur: Currency): string {
  const raw = cur === 'USC' ? Number(uscVal || 0) : Number(uscVal || 0) / 100;
  return fmtCompactNum(raw, cur, true);
}

function fmtAxisTick(val: number, cur: Currency): string {
  const n = Number(val || 0);
  if (n === 0) return cur === 'USD' ? '$0' : '0';
  return fmtCompactNum(n, cur, true);
}

function fmtMonthShort(ym: string): string {
  const [y, m] = (ym || '').split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return ym;
  return `${MONTHS_SHORT[m - 1]} '${String(y).slice(2)}`;
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: Array<{ dataKey?: string; value?: number; payload?: Record<string, any> }>;
  label?: string | number;
  cur: Currency;
  labelMap?: Record<string, string>;
  titleFormatter?: (label: string | number | undefined, row?: Record<string, any>) => string;
  showDayPnlOnEq?: boolean;
}

function ChartTooltip({ active, payload, label, cur, labelMap, titleFormatter, showDayPnlOnEq }: ChartTooltipProps) {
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

function fmtSecondary(uscVal: number, cur: Currency): string {
  const num = Number(uscVal || 0);
  if (cur === 'USC') return `≈ ${num >= 0 ? '+' : '-'}$${Math.abs(num / 100).toFixed(2)} USD`;
  return `≈ ${num >= 0 ? '+' : '-'}${Math.abs(num).toFixed(0)} USC`;
}

function computeStats(list: TradingDay[]) {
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

function renderFormattedBody(text: string) {
  const lines = String(text || '').split('\n');
  const blocks: React.ReactNode[] = [];
  let bullets: string[] = [];
  const flushBullets = (key: string) => {
    if (bullets.length) {
      blocks.push(
        <ul key={key} className="list-disc pl-5 space-y-1.5 my-2 text-slate-300 text-sm">
          {bullets.map((b, i) => <li key={i}>{b}</li>)}
        </ul>
      );
      bullets = [];
    }
  };
  lines.forEach((raw, idx) => {
    const line = raw.trim();
    if (!line) { flushBullets(`b-${idx}`); return; }
    if (line.startsWith('- ')) { bullets.push(line.slice(2)); return; }
    flushBullets(`b-${idx}`);
    const isHeading = line.length < 75 && !line.endsWith('.') && /^[A-Z0-9]/.test(line) && !line.includes('→') && !line.includes('=');
    blocks.push(
      isHeading
        ? <h3 key={`h-${idx}`} className="text-mint font-semibold text-sm mt-5 mb-1.5">{line}</h3>
        : <p key={`p-${idx}`} className="text-slate-300 text-sm leading-relaxed my-1.5">{line}</p>
    );
  });
  flushBullets('end');
  return blocks;
}

export default function App() {
  const [session, setSession] = useState<any>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [signupName, setSignupName] = useState('');
  const [profileModal, setProfileModal] = useState(false);
  const [editProfileName, setEditProfileName] = useState('');
  const [mt5Modal, setMt5Modal] = useState(false);
  const [mt5Unit, setMt5Unit] = useState<Currency>('USC');
  const [mt5Offset, setMt5Offset] = useState(5);
  const [mt5FileName, setMt5FileName] = useState('');
  const [mt5RawText, setMt5RawText] = useState('');
  const [mt5Parsed, setMt5Parsed] = useState<ParsedMT5Day[]>([]);
  const [mt5Err, setMt5Err] = useState('');
  const [mt5Importing, setMt5Importing] = useState(false);
  const [authMsg, setAuthMsg] = useState('');
  const [authErr, setAuthErr] = useState('');

  const [tab, setTab] = useState<Tab>('dashboard');
  const [dashSub, setDashSub] = useState<'perf' | 'cal' | 'risk'>('perf');
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [settings, setSettings] = useState<UserSettings>({
    display_currency: 'USC',
    note_language: 'EN',
    allow_multi_session: false,
  });
  const [entries, setEntries] = useState<TradingDay[]>([]);
  const [customNotes, setCustomNotes] = useState<TradingNote[]>([]);
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth());
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [jMonth, setJMonth] = useState<string>('all');
  const [jYear, setJYear] = useState<string>('all');
  const [jSearch, setJSearch] = useState('');

  const [noteCat, setNoteCat] = useState('All');
  const [noteSearch, setNoteSearch] = useState('');
  const [selectedNoteId, setSelectedNoteId] = useState<string>('n5');
  const noteReaderRef = useRef<HTMLDivElement>(null);
  const noteListRef = useRef<HTMLDivElement>(null);

  const [entryModal, setEntryModal] = useState(false);
  const [editingEntry, setEditingEntry] = useState<TradingDay | null>(null);
  const [entryErr, setEntryErr] = useState('');
  const [formEntry, setFormEntry] = useState({
    trade_date: new Date().toISOString().slice(0, 10),
    instrument: 'XAUUSD',
    pnl_input: '',
    winning_trades: 0,
    losing_trades: 0,
    breakeven_trades: 0,
    trading_session: 'New York' as SessionType,
    margin_call: false,
    strategy: '',
    psychology: 'Calm & Disciplined',
    mistakes: '',
    lessons: '',
    notes: '',
  });

  const [noteModal, setNoteModal] = useState(false);
  const [editingNote, setEditingNote] = useState<TradingNote | null>(null);
  const [formNote, setFormNote] = useState({ title: '', category: 'Personal', body: '' });

  const [calcBal, setCalcBal] = useState(10000);
  const [calcRiskPct, setCalcRiskPct] = useState(1);
  const [calcSl, setCalcSl] = useState(5);
  const [calcTp, setCalcTp] = useState(15);
  const [calcPrice, setCalcPrice] = useState(2650);
  const [calcLev, setCalcLev] = useState(500);
  const [checklist, setChecklist] = useState<boolean[]>(CHECKLIST_ITEMS.map(() => false));
  const [toast, setToast] = useState('');

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2600);
  };

  useEffect(() => {
    if (!isSupabaseConfigured) { setAuthLoading(false); return; }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session?.user?.id) loadUserData(session.user.id);
  }, [session?.user?.id]);

  async function loadUserData(userId: string) {
    const [{ data: setRow }, { data: days }, { data: nRows }] = await Promise.all([
      supabase.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
      supabase.from('trading_days').select('*').eq('user_id', userId).order('trade_date', { ascending: true }),
      supabase.from('trading_notes').select('*').eq('user_id', userId).order('updated_at', { ascending: false }),
    ]);
    if (setRow) {
      setSettings({
        display_currency: setRow.display_currency || 'USC',
        note_language: setRow.note_language || 'EN',
        allow_multi_session: Boolean(setRow.allow_multi_session),
      });
    }
    if (days) setEntries(days as TradingDay[]);
    if (nRows) setCustomNotes(nRows as TradingNote[]);
  }

  async function saveSettings(next: UserSettings) {
    setSettings(next);
    if (!session?.user?.id) return;
    await supabase.from('user_settings').upsert({
      user_id: session.user.id,
      display_currency: next.display_currency,
      note_language: next.note_language,
      allow_multi_session: next.allow_multi_session,
      updated_at: new Date().toISOString(),
    });
  }

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    setAuthErr(''); setAuthMsg('');
    if (authMode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setAuthErr(error.message);
    } else {
      const cleanName = signupName.trim();
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { display_name: cleanName } },
      });
      if (error) setAuthErr(error.message);
      else setAuthMsg('Account created! If email confirmation is enabled, check your inbox, otherwise switch to Sign In.');
    }
  }

  async function saveProfileName(e: React.FormEvent) {
    e.preventDefault();
    const clean = editProfileName.trim();
    if (!clean) return;
    const { data, error } = await supabase.auth.updateUser({ data: { display_name: clean } });
    if (error) { notify(error.message); return; }
    if (data.user && session) {
      setSession({ ...session, user: data.user });
    }
    setProfileModal(false);
    notify('Profile name updated!');
  }

  function runMt5Parse(text: string, fName: string, unit: Currency, offset: number) {
    setMt5Err('');
    const days = parseMT5Report(text, fName, unit, offset);
    setMt5Parsed(days);
    if (!days.length) {
      setMt5Err('No closed buy/sell trades found. Export your MT5 History Report as HTML or CSV and try again.');
    }
  }

  async function handleMt5File(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const text = decodeMT5File(buf);
    setMt5FileName(file.name);
    setMt5RawText(text);
    runMt5Parse(text, file.name, mt5Unit, mt5Offset);
    e.target.value = '';
  }

  async function commitMt5Import() {
    if (!session?.user?.id || !mt5Parsed.length) return;
    setMt5Importing(true);
    setMt5Err('');
    let added = 0;
    let updated = 0;
    for (const day of mt5Parsed) {
      const existing = entries.find(x => x.trade_date === day.trade_date);
      const payload = {
        user_id: session.user.id,
        trade_date: day.trade_date,
        instrument: day.instrument,
        net_pnl_usc: day.net_pnl_usc,
        winning_trades: day.winning_trades,
        losing_trades: day.losing_trades,
        breakeven_trades: day.breakeven_trades,
        trading_session: day.trading_session,
        margin_call: false,
        strategy: existing?.strategy || '',
        psychology: existing?.psychology || 'Calm & Disciplined',
        mistakes: existing?.mistakes || '',
        lessons: existing?.lessons || '',
        notes: existing?.notes || `Imported from MT5 (${day.trades_count} trade${day.trades_count === 1 ? '' : 's'})`,
        updated_at: new Date().toISOString(),
      };
      if (existing && !settings.allow_multi_session) {
        const { error } = await supabase.from('trading_days').update(payload).eq('id', existing.id);
        if (error) { setMt5Err(error.message); setMt5Importing(false); return; }
        updated++;
      } else {
        const { error } = await supabase.from('trading_days').insert(payload);
        if (error) { setMt5Err(error.message); setMt5Importing(false); return; }
        added++;
      }
    }
    await loadUserData(session.user.id);
    setMt5Importing(false);
    setMt5Modal(false);
    setMt5Parsed([]);
    setMt5RawText('');
    setMt5FileName('');
    notify(`MT5 import done: ${added} added, ${updated} updated!`);
  }

  const allNotes = useMemo<TradingNote[]>(() => {
    return [...customNotes, ...DEFAULT_NOTES.map(n => ({ ...n, isDefault: true }))];
  }, [customNotes]);

  const years = useMemo(() => {
    const s = new Set([2025, 2026, 2027, new Date().getFullYear()]);
    entries.forEach(e => { const y = parseInt((e.trade_date || '').slice(0, 4), 10); if (!isNaN(y)) s.add(y); });
    return Array.from(s).sort((a, b) => b - a);
  }, [entries]);

  const monthEntries = useMemo(() => entries.filter(e => {
    const [y, m] = (e.trade_date || '').split('-').map(Number);
    return y === selectedYear && m - 1 === selectedMonth;
  }).sort((a, b) => a.trade_date.localeCompare(b.trade_date)), [entries, selectedMonth, selectedYear]);

  const stats = useMemo(() => computeStats(monthEntries), [monthEntries]);
  const cur = settings.display_currency;
  const toVal = (usc: number) => Number(((cur === 'USC' ? usc : usc / 100)).toFixed(2));

  const dailyChartData = useMemo(() => {
    const map: Record<string, { pnlUsc: number; trades: number }> = {};
    monthEntries.forEach(e => {
      if (!map[e.trade_date]) map[e.trade_date] = { pnlUsc: 0, trades: 0 };
      map[e.trade_date].pnlUsc += Number(e.net_pnl_usc || 0);
      map[e.trade_date].trades += Number(e.winning_trades || 0) + Number(e.losing_trades || 0) + Number(e.breakeven_trades || 0);
    });
    let run = 0;
    return Object.keys(map).sort().map(date => {
      const dayPnl = toVal(map[date].pnlUsc);
      run += dayPnl;
      return {
        day: date.slice(8),
        fullDate: date,
        eq: Number(run.toFixed(2)),
        pnl: dayPnl,
        trades: map[date].trades,
      };
    });
  }, [monthEntries, cur]);

  const equityData = useMemo(() => {
    if (dailyChartData.length === 0) return [];
    if (dailyChartData.length <= 2) {
      return [{ day: 'Start', fullDate: '', eq: 0, pnl: 0, trades: 0 }, ...dailyChartData];
    }
    return dailyChartData;
  }, [dailyChartData]);

  const sessionData = useMemo(() => (['Asian', 'London', 'New York'] as SessionType[]).map(s => {
    const rows = monthEntries.filter(e => e.trading_session === s);
    return {
      session: s,
      pnl: toVal(rows.reduce((acc, e) => acc + Number(e.net_pnl_usc || 0), 0)),
      days: rows.length,
    };
  }), [monthEntries, cur]);

  const bestSession = useMemo(() => {
    const active = sessionData.filter(s => s.days > 0);
    if (!active.length) return null;
    return active.reduce((best, s) => (s.pnl > best.pnl ? s : best), active[0]);
  }, [sessionData]);

  const strategyRows = useMemo(() => {
    const map: Record<string, { days: number; wins: number; losses: number; pnl: number }> = {};
    monthEntries.forEach(e => {
      const k = e.strategy || 'Unspecified';
      if (!map[k]) map[k] = { days: 0, wins: 0, losses: 0, pnl: 0 };
      map[k].days++;
      if (Number(e.net_pnl_usc) > 0) map[k].wins++;
      else if (Number(e.net_pnl_usc) < 0) map[k].losses++;
      map[k].pnl += Number(e.net_pnl_usc);
    });
    return Object.entries(map).sort((a, b) => b[1].pnl - a[1].pnl);
  }, [monthEntries]);

  const allMonthsData = useMemo(() => {
    const map: Record<string, { pnlUsc: number; days: number }> = {};
    entries.forEach(e => {
      const ym = (e.trade_date || '').slice(0, 7);
      if (!ym) return;
      if (!map[ym]) map[ym] = { pnlUsc: 0, days: 0 };
      map[ym].pnlUsc += Number(e.net_pnl_usc || 0);
      map[ym].days += 1;
    });
    let cum = 0;
    return Object.keys(map).sort().map(k => {
      const m = toVal(map[k].pnlUsc);
      cum += m;
      return { month: k, label: fmtMonthShort(k), monthly: m, cumulative: Number(cum.toFixed(2)), days: map[k].days };
    });
  }, [entries, cur]);

  function shiftMonth(delta: number) {
    const next = new Date(selectedYear, selectedMonth + delta, 1);
    setSelectedYear(next.getFullYear());
    setSelectedMonth(next.getMonth());
  }

  function openNewEntry(prefillDate?: string) {
    setEditingEntry(null); setEntryErr('');
    setFormEntry({
      trade_date: prefillDate || new Date().toISOString().slice(0, 10),
      instrument: 'XAUUSD',
      pnl_input: '',
      winning_trades: 0, losing_trades: 0, breakeven_trades: 0,
      trading_session: 'New York', margin_call: false,
      strategy: '', psychology: 'Calm & Disciplined',
      mistakes: '', lessons: '', notes: '',
    });
    setEntryModal(true);
  }

  function openEditEntry(rec: TradingDay) {
    setEditingEntry(rec); setEntryErr('');
    setFormEntry({
      trade_date: rec.trade_date,
      instrument: rec.instrument,
      pnl_input: String(cur === 'USC' ? rec.net_pnl_usc : (rec.net_pnl_usc / 100).toFixed(2)),
      winning_trades: rec.winning_trades,
      losing_trades: rec.losing_trades,
      breakeven_trades: rec.breakeven_trades,
      trading_session: rec.trading_session,
      margin_call: rec.margin_call,
      strategy: rec.strategy || '',
      psychology: rec.psychology || 'Calm & Disciplined',
      mistakes: rec.mistakes || '',
      lessons: rec.lessons || '',
      notes: rec.notes || '',
    });
    setEntryModal(true);
  }

  async function saveEntry(e: React.FormEvent) {
    e.preventDefault();
    if (!session?.user?.id) return;
    if (!settings.allow_multi_session) {
      const dup = entries.find(x => x.trade_date === formEntry.trade_date && x.id !== editingEntry?.id);
      if (dup) {
        setEntryErr(`A record for ${formEntry.trade_date} already exists. Edit it or turn on "Allow multiple entries/day".`);
        return;
      }
    }
    const val = parseFloat(formEntry.pnl_input) || 0;
    const payload = {
      user_id: session.user.id,
      trade_date: formEntry.trade_date,
      instrument: formEntry.instrument.toUpperCase().trim() || 'XAUUSD',
      net_pnl_usc: cur === 'USC' ? val : val * 100,
      winning_trades: Number(formEntry.winning_trades) || 0,
      losing_trades: Number(formEntry.losing_trades) || 0,
      breakeven_trades: Number(formEntry.breakeven_trades) || 0,
      trading_session: formEntry.trading_session,
      margin_call: formEntry.margin_call,
      strategy: formEntry.strategy.trim(),
      psychology: formEntry.psychology,
      mistakes: formEntry.mistakes.trim(),
      lessons: formEntry.lessons.trim(),
      notes: formEntry.notes.trim(),
      updated_at: new Date().toISOString(),
    };
    if (editingEntry) {
      const { error } = await supabase.from('trading_days').update(payload).eq('id', editingEntry.id);
      if (error) { setEntryErr(error.message); return; }
      notify('Trading record updated!');
    } else {
      const { error } = await supabase.from('trading_days').insert(payload);
      if (error) { setEntryErr(error.message); return; }
      notify('Trading day saved to Supabase!');
    }
    const [ry, rm] = formEntry.trade_date.split('-').map(Number);
    if (!isNaN(ry) && !isNaN(rm)) { setSelectedYear(ry); setSelectedMonth(rm - 1); }
    setEntryModal(false);
    await loadUserData(session.user.id);
  }

  async function deleteEntry(rec: TradingDay) {
    if (!window.confirm(`Delete ${rec.instrument} record on ${rec.trade_date}?`)) return;
    await supabase.from('trading_days').delete().eq('id', rec.id);
    notify('Record deleted.');
    await loadUserData(session.user.id);
  }

  async function saveCustomNote(e: React.FormEvent) {
    e.preventDefault();
    if (!session?.user?.id) return;
    const payload = {
      user_id: session.user.id,
      title: formNote.title.trim(),
      category: formNote.category,
      body: formNote.body.trim(),
      updated_at: new Date().toISOString(),
    };
    if (editingNote && !editingNote.isDefault) {
      await supabase.from('trading_notes').update(payload).eq('id', editingNote.id);
      notify('Note updated!');
    } else {
      const { data } = await supabase.from('trading_notes').insert(payload).select().single();
      if (data) setSelectedNoteId(data.id);
      notify('Note saved to Supabase!');
    }
    setNoteModal(false);
    await loadUserData(session.user.id);
  }

  async function deleteCustomNote(n: TradingNote) {
    if (n.isDefault) return;
    if (!window.confirm(`Delete note "${n.title}"?`)) return;
    await supabase.from('trading_notes').delete().eq('id', n.id);
    setSelectedNoteId('n5');
    notify('Note deleted.');
    await loadUserData(session.user.id);
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify({ entries, customNotes, settings }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'pipfolio_backup.json';
    a.click();
    URL.revokeObjectURL(a.href);
    notify('Backup exported!');
  }

  // ---------- Missing Env Setup Helper ----------
  if (!isSupabaseConfigured) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-navyBg">
        <div className="max-w-lg w-full rounded-2xl border border-navyLine bg-navyCard p-6 space-y-3">
          <h1 className="text-xl font-bold text-white">Pip<span className="text-mint">folio</span> — Almost Ready!</h1>
          <p className="text-sm text-slate-300">Add these two Environment Variables in Vercel (or a local <code className="text-mint">.env</code> file) and redeploy:</p>
          <pre className="rounded-lg bg-navyBg border border-navyLine p-3 text-xs text-slate-200 overflow-x-auto">{`VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_ANON_PUBLIC_KEY`}</pre>
        </div>
      </div>
    );
  }

  if (authLoading) {
    return <div className="min-h-screen flex items-center justify-center bg-navyBg text-slate-400 text-sm">Loading Pipfolio...</div>;
  }

  // ---------- Clean Auth Screen ----------
  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-navyBg p-4">
        <div className="w-full max-w-md rounded-2xl border border-navyLine bg-navyCard p-6 sm:p-8 shadow-2xl space-y-5">
          <div>
            <h1 className="text-2xl font-bold text-white tracking-tight">Pip<span className="text-mint">folio</span></h1>
            <p className="text-sm text-slate-400 mt-1">Sign in to sync your trades &amp; notes securely.</p>
          </div>
          <div className="grid grid-cols-2 rounded-lg bg-navyBg p-1 border border-navyLine">
            <button type="button" onClick={() => setAuthMode('login')} className={`rounded-md py-1.5 text-sm font-medium transition ${authMode === 'login' ? 'bg-mint text-navySidebar font-semibold' : 'text-slate-400'}`}>Sign In</button>
            <button type="button" onClick={() => setAuthMode('signup')} className={`rounded-md py-1.5 text-sm font-medium transition ${authMode === 'signup' ? 'bg-mint text-navySidebar font-semibold' : 'text-slate-400'}`}>Create Account</button>
          </div>
          <form onSubmit={handleAuth} className="space-y-3.5">
            {authMode === 'signup' && (
              <div>
                <label className="block text-xs text-slate-400 mb-1">Name</label>
                <input type="text" required value={signupName} onChange={e => setSignupName(e.target.value)} className="w-full rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white focus:border-mint focus:outline-none" placeholder="e.g. Ammar" />
              </div>
            )}
            <div>
              <label className="block text-xs text-slate-400 mb-1">Email</label>
              <input type="email" required value={email} onChange={e => setEmail(e.target.value)} className="w-full rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white focus:border-mint focus:outline-none" placeholder="you@example.com" />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Password</label>
              <input type="password" required minLength={6} value={password} onChange={e => setPassword(e.target.value)} className="w-full rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white focus:border-mint focus:outline-none" placeholder="Min. 6 characters" />
            </div>
            {authErr && <div className="rounded-lg border border-loss/40 bg-loss/10 px-3 py-2 text-xs text-red-200">{authErr}</div>}
            {authMsg && <div className="rounded-lg border border-mint/40 bg-mint/10 px-3 py-2 text-xs text-teal-200">{authMsg}</div>}
            <button type="submit" className="w-full rounded-lg bg-mint py-2.5 text-sm font-semibold text-navySidebar hover:bg-mintDark transition">
              {authMode === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ---------- Calendar Helper ----------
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

  // ---------- Journal Filtered Rows ----------
  const filteredJournal = entries.filter(e => {
    const [y, m] = (e.trade_date || '').split('-').map(Number);
    if (jYear !== 'all' && y !== Number(jYear)) return false;
    if (jMonth !== 'all' && m - 1 !== Number(jMonth)) return false;
    const q = jSearch.trim().toLowerCase();
    if (q && ![e.trade_date, e.instrument, e.strategy, e.psychology, e.notes].some(x => (x || '').toLowerCase().includes(q))) return false;
    return true;
  }).slice().reverse();

  // ---------- Notes Filtering ----------
  const filteredNotes = allNotes.filter(n => {
    if (noteCat !== 'All' && n.category !== noteCat) return false;
    const q = noteSearch.trim().toLowerCase();
    if (q && !(n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q) || (n.title_bm || '').toLowerCase().includes(q))) return false;
    return true;
  });
  const activeNote = allNotes.find(n => n.id === selectedNoteId) || filteredNotes[0] || null;
  const nLang: NoteLang = settings.note_language || 'EN';

  // ---------- Calculator Math ----------
  const riskAmt = calcBal * (calcRiskPct / 100);
  const lotsRaw = calcSl > 0 ? riskAmt / (calcSl * 100) : 0;
  const lots = Math.floor(lotsRaw * 100) / 100;
  const rewardAmt = lots * calcTp * 100;
  const rr = calcSl > 0 ? calcTp / calcSl : 0;
  const reqMargin = (lots * 100 * calcPrice) / calcLev;
  const marginLvl = reqMargin > 0 ? (calcBal / reqMargin) * 100 : 0;

  const navItems: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: 'journal', label: 'Daily Journal', icon: <BookOpenCheck className="h-4 w-4" /> },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="h-4 w-4" /> },
    { id: 'notes', label: 'Knowledge Base', icon: <Library className="h-4 w-4" /> },
    { id: 'calculator', label: 'Lot Calculator', icon: <Calculator className="h-4 w-4" /> },
  ];

  const headerTitle = navItems.find(n => n.id === tab)?.label || 'Overview';

  const SidebarInner = () => (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center px-5 border-b border-navyLine/70">
        <span className="text-lg font-bold tracking-tight text-white">Pip<span className="text-mint">folio</span></span>
      </div>
      <nav className="flex-1 px-3 py-4 space-y-1">
        {navItems.map(item => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => { setTab(item.id); setDrawerOpen(false); }}
              className={`relative w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${active ? 'bg-mint/15 text-mint' : 'text-slate-400 hover:bg-navyHover/60 hover:text-slate-100'}`}
            >
              {active && <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-mint" />}
              {item.icon} {item.label}
            </button>
          );
        })}
      </nav>
      <div className="p-4 border-t border-navyLine/70 space-y-3">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">Account Unit</div>
          <div className="grid grid-cols-2 rounded-lg bg-navyCard p-1 border border-navyLine">
            <button onClick={() => saveSettings({ ...settings, display_currency: 'USC' })} className={`rounded-md py-1.5 text-xs font-semibold transition ${cur === 'USC' ? 'bg-mint text-navySidebar' : 'text-slate-400'}`}>USC</button>
            <button onClick={() => saveSettings({ ...settings, display_currency: 'USD' })} className={`rounded-md py-1.5 text-xs font-semibold transition ${cur === 'USD' ? 'bg-mint text-navySidebar' : 'text-slate-400'}`}>USD</button>
          </div>
          <p className="text-[10.5px] text-slate-500 mt-1.5">100 USC = $1.00 USD</p>
        </div>
        <button onClick={() => supabase.auth.signOut()} className="w-full flex items-center justify-center gap-2 rounded-lg border border-navyLine py-1.5 text-xs text-slate-400 hover:text-white hover:bg-navyHover transition">
          <LogOut className="h-3.5 w-3.5" /> Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-navyBg">
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 border-r border-navyLine bg-navySidebar z-30">
        <SidebarInner />
      </aside>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-60 h-full bg-navySidebar border-r border-navyLine relative">
            <button onClick={() => setDrawerOpen(false)} className="absolute right-3 top-4 text-slate-400 hover:text-white"><X className="h-5 w-5" /></button>
            <SidebarInner />
          </div>
          <div className="flex-1 bg-black/60" onClick={() => setDrawerOpen(false)} />
        </div>
      )}

      <div className="flex flex-1 flex-col lg:pl-60 min-w-0">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-navyLine bg-navyBg/95 backdrop-blur px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button onClick={() => setDrawerOpen(true)} className="lg:hidden rounded-lg border border-navyLine bg-navyCard p-2 text-slate-300"><Menu className="h-4 w-4" /></button>
            <h1 className="text-lg font-bold text-white">{headerTitle}</h1>
            <span className="rounded-md border border-mint/30 bg-mint/10 px-2 py-0.5 text-[10.5px] font-semibold text-mint">{cur}</span>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => { setMt5Unit(cur); setMt5Err(''); setMt5Modal(true); }} className="flex items-center gap-1.5 rounded-lg border border-navyLine bg-navyCard px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-navyHover">
              <Upload className="h-3.5 w-3.5 text-mint" /> <span className="hidden sm:inline">Import MT5</span><span className="sm:hidden">MT5</span>
            </button>
            <button onClick={exportJson} className="hidden sm:flex items-center gap-1.5 rounded-lg border border-navyLine bg-navyCard px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-navyHover">
              <Download className="h-3.5 w-3.5" /> Export
            </button>
            <button onClick={() => openNewEntry()} className="flex items-center gap-1.5 rounded-lg bg-mint px-3 py-1.5 text-xs sm:text-sm font-semibold text-navySidebar hover:bg-mintDark">
              <Plus className="h-4 w-4" /> Log Day
            </button>
            {(() => {
              const rawName = (session?.user?.user_metadata?.display_name || '').trim() || (session?.user?.email || 'U').split('@')[0];
              const parts = rawName.split(/\s+/).filter(Boolean);
              const initials = parts.length >= 2 ? (parts[0][0] + parts[1][0]).toUpperCase() : rawName.slice(0, 2).toUpperCase();
              return (
                <button
                  onClick={() => { setEditProfileName(rawName); setProfileModal(true); }}
                  title="Edit profile name"
                  className="ml-1 flex items-center gap-2 rounded-lg border border-transparent hover:border-navyLine hover:bg-navyCard px-2 py-1 transition"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-mint/15 border border-mint/40 text-[11px] font-bold text-mint">{initials}</span>
                  <span className="hidden md:inline text-sm font-medium text-slate-100">{rawName}</span>
                </button>
              );
            })()}
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 py-5 pb-16 space-y-5 min-w-0">
          {/* ---------- DASHBOARD ---------- */}
          {tab === 'dashboard' && (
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
              )}

              {dashSub === 'cal' && (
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
                        <div key={`e-${i}`} className="h-14 sm:h-20 rounded-lg bg-navyBg/35 border border-navyLine/30" />
                      ))}
                      {Array.from({ length: daysInMonth }).map((_, idx) => {
                        const d = idx + 1;
                        const iso = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                        const info = byDate[iso];
                        const isToday = iso === todayIso;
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
                              if (existing && !settings.allow_multi_session) openEditEntry(existing);
                              else openNewEntry(iso);
                            }}
                            className={`h-14 sm:h-20 rounded-lg border px-0.5 py-1 sm:p-1.5 flex flex-col justify-between items-start text-left overflow-hidden hover:border-mint transition ${cls} ${isToday ? 'ring-1 ring-mint/80' : ''}`}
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
                              <div className="w-full min-w-0">
                                <div className="sm:hidden text-[9px] font-bold tabular tracking-tighter leading-tight text-center truncate">{fmtCompactPnl(info.pnl, cur)}</div>
                                <div className="hidden sm:block text-[11px] font-bold tabular leading-tight truncate">{fmtCompactPnl(info.pnl, cur)}</div>
                                {info.trades > 0 && (
                                  <div className="hidden sm:block text-[10px] text-slate-400 tabular mt-0.5 truncate">{info.trades}t</div>
                                )}
                              </div>
                            ) : (
                              <span className="sr-only">No trades</span>
                            )}
                          </button>
                        );
                      })}
                      {Array.from({ length: trailingDays }).map((_, i) => (
                        <div key={`t-${i}`} className="h-14 sm:h-20 rounded-lg bg-navyBg/35 border border-navyLine/30" />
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
          )}

          {/* ---------- JOURNAL ---------- */}
          {tab === 'journal' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 rounded-lg border border-navyLine bg-navyCard px-3 py-1.5 text-xs text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={settings.allow_multi_session} onChange={e => saveSettings({ ...settings, allow_multi_session: e.target.checked })} />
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
          )}

          {/* ---------- ANALYTICS ---------- */}
          {tab === 'analytics' && (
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
                            <td className="py-2.5 px-2 text-center tabular">{s.wins + s.losses > 0 ? ((s.wins / (s.wins + s.losses)) * 100).toFixed(0) : 0}%</td>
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
                    <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-profit" /> Monthly</span>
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
                          {allMonthsData.map((d, i) => <Cell key={i} fill={d.monthly >= 0 ? '#4ADE80' : '#F87171'} />)}
                        </Bar>
                        <Line type="monotone" dataKey="cumulative" stroke="#52D1B8" strokeWidth={2.5} dot={{ r: 3.5, fill: '#52D1B8', stroke: '#0A1522', strokeWidth: 1.5 }} activeDot={{ r: 5, fill: '#52D1B8', stroke: '#0A1522', strokeWidth: 2 }} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ---------- KNOWLEDGE BASE (EN / BM + 8 CHARTS) ---------- */}
          {tab === 'notes' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input value={noteSearch} onChange={e => setNoteSearch(e.target.value)} placeholder="Search notes (USC, IFVG, SBR, RBS, QM, NFP)..." className="w-full rounded-lg border border-navyLine bg-navyCard pl-9 pr-3 py-2 text-sm text-white" />
                </div>
                <button onClick={() => { setEditingNote(null); setFormNote({ title: '', category: 'Personal', body: '' }); setNoteModal(true); }} className="rounded-lg bg-mint px-3 py-2 text-xs font-semibold text-navySidebar hover:bg-mintDark">+ New Note</button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {NOTE_CATS.map(c => (
                  <button key={c} onClick={() => setNoteCat(c)} className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${noteCat === c ? 'border-mint bg-mint/15 text-mint' : 'border-navyLine bg-navyCard text-slate-400'}`}>{c}</button>
                ))}
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div ref={noteListRef} className="lg:col-span-4 space-y-2 lg:max-h-[760px] lg:overflow-y-auto pr-1 scroll-mt-20">
                  {filteredNotes.map(n => (
                    <button key={n.id} onClick={() => {
                      setSelectedNoteId(n.id);
                      if (window.innerWidth < 1024) {
                        setTimeout(() => noteReaderRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 40);
                      }
                    }} className={`w-full text-left rounded-xl border p-3 transition ${activeNote?.id === n.id ? 'border-mint bg-mint/10' : 'border-navyLine bg-navyCard hover:bg-navyHover'}`}>
                      <div className="flex items-center justify-between mb-1">
                        <span className="rounded bg-navyBg px-1.5 py-0.5 text-[10px] font-medium text-mint">{n.category}</span>
                        {n.charts && n.charts.length > 0 && <span className="flex items-center gap-1 text-[10px] text-slate-400"><ImageIcon className="h-3 w-3 text-mint" />{n.charts.length}</span>}
                      </div>
                      <div className="text-sm font-semibold text-white leading-snug">{nLang === 'BM' && n.title_bm ? n.title_bm : n.title}</div>
                    </button>
                  ))}
                </div>
                <div ref={noteReaderRef} className="lg:col-span-8 rounded-2xl border border-navyLine bg-navyCard p-5 sm:p-6 scroll-mt-20">
                  {activeNote ? (
                    <>
                      <button
                        type="button"
                        onClick={() => noteListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                        className="lg:hidden mb-3 inline-flex items-center gap-1 rounded-lg border border-navyLine bg-navyBg px-2.5 py-1 text-xs font-medium text-mint hover:border-mint"
                      >
                        ↑ Back to notes
                      </button>
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-navyLine pb-3.5 mb-4">
                        <div>
                          <span className="rounded-md bg-mint/15 border border-mint/30 px-2 py-0.5 text-[11px] font-semibold text-mint">{activeNote.category}</span>
                          <h2 className="mt-2 text-lg sm:text-xl font-bold text-white">{nLang === 'BM' && activeNote.title_bm ? activeNote.title_bm : activeNote.title}</h2>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="flex rounded-lg border border-navyLine bg-navyBg p-0.5">
                            <button onClick={() => saveSettings({ ...settings, note_language: 'EN' })} className={`rounded px-2.5 py-1 text-[11px] font-semibold ${nLang === 'EN' ? 'bg-mint text-navySidebar' : 'text-slate-400'}`}>EN</button>
                            <button onClick={() => saveSettings({ ...settings, note_language: 'BM' })} className={`rounded px-2.5 py-1 text-[11px] font-semibold ${nLang === 'BM' ? 'bg-mint text-navySidebar' : 'text-slate-400'}`}>BM</button>
                          </div>
                          {!activeNote.isDefault && (
                            <>
                              <button onClick={() => { setEditingNote(activeNote); setFormNote({ title: activeNote.title, category: activeNote.category, body: activeNote.body }); setNoteModal(true); }} className="rounded-lg border border-navyLine px-2.5 py-1 text-xs">Edit</button>
                              <button onClick={() => deleteCustomNote(activeNote)} className="rounded-lg border border-navyLine px-2.5 py-1 text-xs text-loss">Delete</button>
                            </>
                          )}
                        </div>
                      </div>
                      {activeNote.charts && activeNote.charts.map((ch, idx) => (
                        <figure key={idx} className="my-4 rounded-xl border border-navyLine bg-white p-3">
                          <img src={ch.src} alt={ch.caption} className="w-full h-auto rounded" />
                          <figcaption className="mt-2 text-center text-xs text-slate-600 font-medium">{ch.caption}</figcaption>
                        </figure>
                      ))}
                      <div>{renderFormattedBody(nLang === 'BM' && activeNote.body_bm ? activeNote.body_bm : activeNote.body)}</div>
                    </>
                  ) : <div className="text-sm text-slate-400">Select a note to read.</div>}
                </div>
              </div>
            </div>
          )}

          {/* ---------- CALCULATOR ---------- */}
          {tab === 'calculator' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              <div className="xl:col-span-7 rounded-2xl border border-navyLine bg-navyCard p-5 space-y-4">
                <div className="rounded-xl border border-mint/25 bg-mint/10 p-3 text-xs text-slate-200">
                  <strong>{cur === 'USC' ? 'USC Cent Mode:' : 'USD Standard Mode:'}</strong> 100 USC = $1.00 USD. Always test a tiny 0.01 lot with your broker to verify contract size.
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div><label className="text-xs text-slate-400">Balance ({cur})</label><input type="number" value={calcBal} onChange={e => setCalcBal(Number(e.target.value))} className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white tabular" /></div>
                  <div><label className="text-xs text-slate-400">Risk (%)</label><input type="number" step="0.25" value={calcRiskPct} onChange={e => setCalcRiskPct(Number(e.target.value))} className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white tabular" /></div>
                  <div><label className="text-xs text-slate-400">SL Distance ($ move)</label><input type="number" step="0.5" value={calcSl} onChange={e => setCalcSl(Number(e.target.value))} className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white tabular" /></div>
                  <div><label className="text-xs text-slate-400">TP Distance ($ move)</label><input type="number" step="0.5" value={calcTp} onChange={e => setCalcTp(Number(e.target.value))} className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white tabular" /></div>
                  <div><label className="text-xs text-slate-400">Gold Price</label><input type="number" value={calcPrice} onChange={e => setCalcPrice(Number(e.target.value))} className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white tabular" /></div>
                  <div><label className="text-xs text-slate-400">Leverage</label><select value={calcLev} onChange={e => setCalcLev(Number(e.target.value))} className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white">{[100,200,500,1000,2000].map(l => <option key={l} value={l}>1:{l}</option>)}</select></div>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-navyLine">
                  <div className="rounded-xl bg-navyBg p-3 border border-navyLine"><div className="text-[11px] text-slate-400">Recommended Lot</div><div className="text-xl font-bold text-mint tabular mt-1">{lots.toFixed(2)} lots</div></div>
                  <div className="rounded-xl bg-navyBg p-3 border border-navyLine"><div className="text-[11px] text-slate-400">Risk Amount</div><div className="text-xl font-bold text-loss tabular mt-1">{riskAmt.toFixed(cur==='USC'?0:2)} {cur}</div></div>
                  <div className="rounded-xl bg-navyBg p-3 border border-navyLine"><div className="text-[11px] text-slate-400">Potential Reward (1:{rr.toFixed(2)})</div><div className="text-xl font-bold text-profit tabular mt-1">+{rewardAmt.toFixed(cur==='USC'?0:2)} {cur}</div></div>
                  <div className="rounded-xl bg-navyBg p-3 border border-navyLine"><div className="text-[11px] text-slate-400">Est. Margin Level</div><div className={`text-xl font-bold tabular mt-1 ${marginLvl>=300||reqMargin===0?'text-profit':'text-loss'}`}>{reqMargin>0?`${marginLvl.toFixed(0)}%`:'—'}</div></div>
                </div>
              </div>
              <div className="xl:col-span-5 rounded-2xl border border-navyLine bg-navyCard p-5 space-y-2.5">
                <div className="flex justify-between items-center mb-2"><h2 className="text-sm font-semibold text-white">Pre-Trade Checklist</h2><span className="text-xs font-semibold text-mint">{checklist.filter(Boolean).length}/{CHECKLIST_ITEMS.length}</span></div>
                {CHECKLIST_ITEMS.map((txt, i) => (
                  <label key={i} className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 cursor-pointer ${checklist[i] ? 'border-mint/45 bg-mint/10' : 'border-navyLine bg-navyBg/60'}`}>
                    <input type="checkbox" checked={checklist[i]} onChange={e => { const next = [...checklist]; next[i] = e.target.checked; setChecklist(next); }} className="mt-0.5" />
                    <span className={`text-xs ${checklist[i] ? 'text-teal-200 line-through' : 'text-slate-200'}`}>{txt}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ENTRY MODAL */}
      {entryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto">
          <form onSubmit={saveEntry} className="w-full max-w-2xl rounded-2xl border border-navyLine bg-navyCard p-5 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-navyLine pb-3"><h3 className="font-bold text-white">{editingEntry ? 'Edit Trading Record' : 'Log Trading Day'}</h3><button type="button" onClick={() => setEntryModal(false)}><X className="h-5 w-5 text-slate-400" /></button></div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div><label className="text-xs text-slate-400">Date *</label><input type="date" required value={formEntry.trade_date} onChange={e => setFormEntry({ ...formEntry, trade_date: e.target.value })} className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white" /></div>
              <div><label className="text-xs text-slate-400">Instrument</label><input value={formEntry.instrument} onChange={e => setFormEntry({ ...formEntry, instrument: e.target.value })} className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white uppercase" /></div>
              <div><label className="text-xs text-slate-400">Net P/L ({cur}) *</label><input type="number" step="0.01" required value={formEntry.pnl_input} onChange={e => setFormEntry({ ...formEntry, pnl_input: e.target.value })} className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white tabular" /></div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div><label className="text-xs text-slate-400">Wins</label><input type="number" min={0} value={formEntry.winning_trades} onChange={e => setFormEntry({ ...formEntry, winning_trades: Number(e.target.value) })} className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-profit" /></div>
              <div><label className="text-xs text-slate-400">Losses</label><input type="number" min={0} value={formEntry.losing_trades} onChange={e => setFormEntry({ ...formEntry, losing_trades: Number(e.target.value) })} className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-loss" /></div>
              <div><label className="text-xs text-slate-400">Breakeven</label><input type="number" min={0} value={formEntry.breakeven_trades} onChange={e => setFormEntry({ ...formEntry, breakeven_trades: Number(e.target.value) })} className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-slate-200" /></div>
              <div><label className="text-xs text-slate-400">Margin Call?</label><select value={formEntry.margin_call ? 'Yes' : 'No'} onChange={e => setFormEntry({ ...formEntry, margin_call: e.target.value === 'Yes' })} className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white"><option>No</option><option>Yes</option></select></div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div><label className="text-xs text-slate-400">Session</label><select value={formEntry.trading_session} onChange={e => setFormEntry({ ...formEntry, trading_session: e.target.value as SessionType })} className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white"><option>Asian</option><option>London</option><option>New York</option></select></div>
              <div><label className="text-xs text-slate-400">Strategy</label><input value={formEntry.strategy} onChange={e => setFormEntry({ ...formEntry, strategy: e.target.value })} placeholder="MSNR RBS + IFVG" className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white" /></div>
              <div><label className="text-xs text-slate-400">Psychology</label><select value={formEntry.psychology} onChange={e => setFormEntry({ ...formEntry, psychology: e.target.value })} className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white"><option>Calm &amp; Disciplined</option><option>Patient</option><option>Confident</option><option>FOMO</option><option>Revenge Trading</option><option>Overtraded</option></select></div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><label className="text-xs text-slate-400">Mistakes Made</label><textarea rows={2} value={formEntry.mistakes} onChange={e => setFormEntry({ ...formEntry, mistakes: e.target.value })} className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white" /></div>
              <div><label className="text-xs text-slate-400">Lessons Learned</label><textarea rows={2} value={formEntry.lessons} onChange={e => setFormEntry({ ...formEntry, lessons: e.target.value })} className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white" /></div>
            </div>
            <div><label className="text-xs text-slate-400">Additional Notes</label><textarea rows={2} value={formEntry.notes} onChange={e => setFormEntry({ ...formEntry, notes: e.target.value })} className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white" /></div>
            {entryErr && <div className="rounded-lg border border-loss/40 bg-loss/10 px-3 py-2 text-xs text-red-200 flex items-center gap-2"><ShieldAlert className="h-4 w-4 shrink-0" />{entryErr}</div>}
            <div className="flex justify-end gap-2 pt-2 border-t border-navyLine">
              <button type="button" onClick={() => setEntryModal(false)} className="rounded-lg border border-navyLine px-4 py-2 text-sm">Cancel</button>
              <button type="submit" className="rounded-lg bg-mint px-5 py-2 text-sm font-semibold text-navySidebar">Save Record</button>
            </div>
          </form>
        </div>
      )}

      {/* NOTE MODAL */}
      {noteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={saveCustomNote} className="w-full max-w-xl rounded-2xl border border-navyLine bg-navyCard p-5 space-y-4">
            <div className="flex justify-between items-center border-b border-navyLine pb-3"><h3 className="font-bold text-white">{editingNote ? 'Edit Note' : 'New Custom Note'}</h3><button type="button" onClick={() => setNoteModal(false)}><X className="h-5 w-5 text-slate-400" /></button></div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2"><label className="text-xs text-slate-400">Title *</label><input required value={formNote.title} onChange={e => setFormNote({ ...formNote, title: e.target.value })} className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white" /></div>
              <div><label className="text-xs text-slate-400">Category</label><select value={formNote.category} onChange={e => setFormNote({ ...formNote, category: e.target.value })} className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white">{NOTE_CATS.filter(c => c !== 'All').map(c => <option key={c}>{c}</option>)}</select></div>
            </div>
            <div><label className="text-xs text-slate-400">Content *</label><textarea required rows={8} value={formNote.body} onChange={e => setFormNote({ ...formNote, body: e.target.value })} className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white" /></div>
            <div className="flex justify-end gap-2 pt-2 border-t border-navyLine">
              <button type="button" onClick={() => setNoteModal(false)} className="rounded-lg border border-navyLine px-4 py-2 text-sm">Cancel</button>
              <button type="submit" className="rounded-lg bg-mint px-5 py-2 text-sm font-semibold text-navySidebar">Save Note</button>
            </div>
          </form>
        </div>
      )}

      {/* PROFILE NAME MODAL */}
      {profileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={saveProfileName} className="w-full max-w-sm rounded-2xl border border-navyLine bg-navyCard p-5 space-y-4">
            <div className="flex justify-between items-center border-b border-navyLine pb-3">
              <h3 className="font-bold text-white">Profile Name</h3>
              <button type="button" onClick={() => setProfileModal(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <div>
              <label className="text-xs text-slate-400">Display Name</label>
              <input required value={editProfileName} onChange={e => setEditProfileName(e.target.value)} placeholder="e.g. Ammar" className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white focus:border-mint focus:outline-none" />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-navyLine">
              <button type="button" onClick={() => setProfileModal(false)} className="rounded-lg border border-navyLine px-4 py-2 text-sm">Cancel</button>
              <button type="submit" className="rounded-lg bg-mint px-5 py-2 text-sm font-semibold text-navySidebar">Save</button>
            </div>
          </form>
        </div>
      )}

      {/* MT5 IMPORT MODAL */}
      {mt5Modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-navyLine bg-navyCard p-5 space-y-4">
            <div className="flex justify-between items-center border-b border-navyLine pb-3">
              <div>
                <h3 className="font-bold text-white">Import MT5 Report</h3>
                <p className="text-xs text-slate-400 mt-0.5">In MT5 Desktop: History tab → Right-click → Report → HTML (or CSV)</p>
              </div>
              <button type="button" onClick={() => setMt5Modal(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Report Profit Unit</label>
                <div className="grid grid-cols-2 rounded-lg bg-navyBg p-1 border border-navyLine">
                  {(['USC', 'USD'] as Currency[]).map(u => (
                    <button key={u} type="button" onClick={() => {
                      setMt5Unit(u);
                      if (mt5RawText) runMt5Parse(mt5RawText, mt5FileName, u, mt5Offset);
                    }} className={`rounded-md py-1.5 text-xs font-semibold transition ${mt5Unit === u ? 'bg-mint text-navySidebar' : 'text-slate-400'}`}>
                      {u === 'USC' ? 'USC (Cent)' : 'USD (×100)'}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">MT5 Server → Malaysia Time (MYT)</label>
                <select value={mt5Offset} onChange={e => {
                  const val = Number(e.target.value);
                  setMt5Offset(val);
                  if (mt5RawText) runMt5Parse(mt5RawText, mt5FileName, mt5Unit, val);
                }} className="w-full rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-xs sm:text-sm text-white">
                  <option value={5}>+5 hrs (Server GMT+3 → MYT)</option>
                  <option value={6}>+6 hrs (Server GMT+2 → MYT)</option>
                  <option value={8}>+8 hrs (Server UTC/GMT+0 → MYT)</option>
                  <option value={0}>0 hrs (Already MYT)</option>
                </select>
              </div>
            </div>

            <label className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-navyLine hover:border-mint/60 bg-navyBg/60 py-6 px-4 cursor-pointer transition">
              <Upload className="h-6 w-6 text-mint" />
              <span className="text-sm font-medium text-slate-200">{mt5FileName || 'Click to choose your MT5 Report (.html, .htm, .csv)'}</span>
              <span className="text-xs text-slate-500">Closed buy/sell trades are grouped by day automatically</span>
              <input type="file" accept=".html,.htm,.csv,.txt" onChange={handleMt5File} className="hidden" />
            </label>

            {mt5Err && <div className="rounded-lg border border-loss/40 bg-loss/10 px-3 py-2 text-xs text-red-200 flex items-center gap-2"><ShieldAlert className="h-4 w-4 shrink-0" />{mt5Err}</div>}

            {mt5Parsed.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-300">
                  <span>Detected <strong className="text-mint">{mt5Parsed.length}</strong> trading day{mt5Parsed.length === 1 ? '' : 's'}</span>
                  <span className="text-slate-400">{settings.allow_multi_session ? 'Adds new entries' : 'Updates matching dates'}</span>
                </div>
                <div className="overflow-x-auto rounded-lg border border-navyLine">
                  <table className="w-full text-xs">
                    <thead className="bg-navyBg text-slate-400">
                      <tr>
                        <th className="text-left px-3 py-2">Date</th>
                        <th className="text-left px-3 py-2">Symbol</th>
                        <th className="text-left px-3 py-2">Session</th>
                        <th className="text-center px-3 py-2">W/L/BE</th>
                        <th className="text-right px-3 py-2">Net P/L ({cur})</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navyLine/70">
                      {mt5Parsed.map(d => (
                        <tr key={d.trade_date} className="text-slate-200">
                          <td className="px-3 py-2 font-medium">{d.trade_date}</td>
                          <td className="px-3 py-2">{d.instrument}</td>
                          <td className="px-3 py-2">{d.trading_session}</td>
                          <td className="px-3 py-2 text-center tabular">{d.winning_trades}/{d.losing_trades}/{d.breakeven_trades}</td>
                          <td className={`px-3 py-2 text-right font-semibold tabular ${d.net_pnl_usc >= 0 ? 'text-profit' : 'text-loss'}`}>{fmtMoney(d.net_pnl_usc, cur)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-navyLine">
              <button type="button" onClick={() => setMt5Modal(false)} className="rounded-lg border border-navyLine px-4 py-2 text-sm">Cancel</button>
              <button type="button" disabled={!mt5Parsed.length || mt5Importing} onClick={commitMt5Import} className="rounded-lg bg-mint px-5 py-2 text-sm font-semibold text-navySidebar disabled:opacity-40">
                {mt5Importing ? 'Importing...' : `Import ${mt5Parsed.length || ''} Day${mt5Parsed.length === 1 ? '' : 's'}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="fixed bottom-5 right-5 z-50 rounded-xl border border-mint/40 bg-navySidebar px-4 py-2.5 text-sm text-teal-100 shadow-xl">{toast}</div>}
    </div>
  );
}
