import React, { useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard, BookOpenCheck, BarChart3, Library, Calculator as CalculatorIcon,
  Plus, Download, LogOut, Menu, X, ShieldAlert, Upload, ChevronDown, Bot, Eye, EyeOff
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from './lib/supabase';
import { DEFAULT_NOTES, CHECKLIST_ITEMS } from './data/defaultNotes';
import { decodeMT5File, parseMT5Report, type ParsedMT5Day } from './utils/mt5Parser';
import type { Currency, NoteLang, SessionType, TradingDay, TradingNote, UserSettings } from './types';
import Overview from './components/Overview';
import Journal from './components/Journal';
import Analytics from './components/Analytics';
import Notes from './components/Notes';
import Calculator from './components/Calculator';
import EntryBot from './components/EntryBot';
import ProfileModal from './components/ProfileModal';
import MT5ImportModal from './components/MT5ImportModal';
import { NOTE_CATS, computeStats, fmtMonthShort, type StrategyRow } from './components/shared';

type Tab = 'dashboard' | 'entry-bot' | 'journal' | 'analytics' | 'notes' | 'calculator';

export default function App() {
  const [session, setSession] = useState<any>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [signupName, setSignupName] = useState('');
  const [welcomeSplash, setWelcomeSplash] = useState<{ name: string; signup: boolean } | null>(null);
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
  const [resettingPassword, setResettingPassword] = useState(false);

  const [tab, setTab] = useState<Tab>('dashboard');
  const [entryBotMounted, setEntryBotMounted] = useState(false);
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

  const openEntryBot = () => {
    setEntryBotMounted(true);
    setTab('entry-bot');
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
    if (!welcomeSplash) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => {
      setWelcomeSplash(null);
      setTab('dashboard');
    }, reducedMotion ? 120 : 1000);
    return () => window.clearTimeout(timer);
  }, [welcomeSplash]);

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
    setAuthSubmitting(true);
    try {
      if (authMode === 'login') {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) setAuthErr(error.message);
        else if (data.session) {
          const displayName = (data.user.user_metadata?.display_name || '').trim() || data.user.email?.split('@')[0] || 'Trader';
          setWelcomeSplash({ name: displayName, signup: false });
        }
      } else {
        const cleanName = signupName.trim();
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { display_name: cleanName } },
        });
        if (error) setAuthErr(error.message);
        else if (data.session) {
          setWelcomeSplash({ name: cleanName || 'Trader', signup: true });
        } else {
          setAuthMsg('Your account is ready. Check your email to confirm your address, then sign in.');
        }
      }
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handlePasswordReset() {
    setAuthErr('');
    setAuthMsg('');
    if (!email.trim()) {
      setAuthErr('Enter your email address above and we’ll send you a reset link.');
      return;
    }
    setResettingPassword(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: window.location.origin,
      });
      if (error) setAuthErr('We couldn’t send the reset email. Check the address and try again.');
      else setAuthMsg('If an account exists for that email, a password reset link is on its way.');
    } catch {
      setAuthErr('We couldn’t send the reset email right now. Please try again in a moment.');
    } finally {
      setResettingPassword(false);
    }
  }

  const passwordStrength = (() => {
    if (!password) return 0;
    return [
      password.length >= 8,
      /[A-Z]/.test(password) && /[a-z]/.test(password),
      /\d/.test(password),
      /[^A-Za-z0-9]/.test(password),
    ].filter(Boolean).length;
  })();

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

  const strategyRows = useMemo<StrategyRow[]>(() => {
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

  if (welcomeSplash) {
    return (
      <div className="auth-splash" role="status" aria-live="polite">
        <div className="auth-splash-content">
          <img src="/favicon.svg?v=3" alt="" className="auth-brand-icon" />
          <div className="text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-mint">Pipfolio</p>
            <h1 className="mt-2 text-2xl font-semibold text-white sm:text-3xl">
              {welcomeSplash.signup ? 'Welcome' : 'Welcome back'}, {welcomeSplash.name}
            </h1>
          </div>
          <div className="auth-progress-track" aria-hidden="true"><span /></div>
        </div>
      </div>
    );
  }

  // ---------- Clean Auth Screen ----------
  if (!session || authSubmitting) {
    return (
      <main className="auth-screen">
        <div className="auth-grid" aria-hidden="true" />
        <div className="auth-glow" aria-hidden="true" />
        <section className="auth-card">
          <header className="flex items-center gap-4">
            <img src="/favicon.svg?v=3" alt="" className="auth-brand-icon" />
            <div>
              <h1 className="text-2xl font-bold text-white tracking-tight">Pip<span className="text-mint">folio</span></h1>
              <p className="text-sm text-slate-400 mt-1">Sign in to sync your trades &amp; notes securely.</p>
            </div>
          </header>
          <div className="grid grid-cols-2 rounded-xl bg-navyBg/80 p-1 border border-navyLine">
            <button type="button" onClick={() => { setAuthMode('login'); setAuthErr(''); setAuthMsg(''); }} className={`min-h-11 rounded-lg text-sm font-medium transition ${authMode === 'login' ? 'bg-mint text-navySidebar font-semibold' : 'text-slate-400 hover:text-white'}`}>Sign In</button>
            <button type="button" onClick={() => { setAuthMode('signup'); setAuthErr(''); setAuthMsg(''); }} className={`min-h-11 rounded-lg text-sm font-medium transition ${authMode === 'signup' ? 'bg-mint text-navySidebar font-semibold' : 'text-slate-400 hover:text-white'}`}>Create Account</button>
          </div>
          <form onSubmit={handleAuth} className="space-y-4">
            {authMode === 'signup' && (
              <div>
                <label htmlFor="auth-name" className="block text-xs text-slate-400 mb-1.5">Name</label>
                <input id="auth-name" type="text" autoComplete="name" required value={signupName} onChange={e => setSignupName(e.target.value)} className="auth-input" placeholder="Your name" />
              </div>
            )}
            <div>
              <label htmlFor="auth-email" className="block text-xs text-slate-400 mb-1.5">Email</label>
              <input id="auth-email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} className="auth-input" placeholder="you@example.com" />
            </div>
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="auth-password" className="block text-xs text-slate-400">Password</label>
                {authMode === 'login' && (
                  <button type="button" onClick={handlePasswordReset} disabled={resettingPassword} className="min-h-11 px-1 text-xs font-medium text-mint transition hover:text-white disabled:opacity-60">
                    {resettingPassword ? 'Sending…' : 'Forgot password?'}
                  </button>
                )}
              </div>
              <div className="relative">
                <input id="auth-password" type={showPassword ? 'text' : 'password'} autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} required minLength={6} value={password} onChange={e => setPassword(e.target.value)} className="auth-input pr-12" placeholder="Min. 6 characters" />
                <button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} className="absolute inset-y-0 right-1 flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-400 transition hover:text-white">
                  {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
              {authMode === 'signup' && (
                <div className="mt-2.5" aria-label={`Password strength ${passwordStrength} of 4`}>
                  <div className="flex gap-1" aria-hidden="true">
                    {[0, 1, 2, 3].map(index => <span key={index} className={`h-1 flex-1 rounded-full transition-colors ${index < passwordStrength ? (passwordStrength >= 3 ? 'bg-mint' : 'bg-amber-400') : 'bg-navyLine'}`} />)}
                  </div>
                  <p className="mt-1 text-[10px] text-slate-500">{password ? (passwordStrength >= 3 ? 'Strong password' : 'Use 8+ characters with a mix of letters, numbers, and symbols') : 'Password strength'}</p>
                </div>
              )}
            </div>
            {authErr && <div className="rounded-lg border border-loss/40 bg-loss/10 px-3 py-2 text-xs text-red-200">{authErr}</div>}
            {authMsg && <div className="rounded-lg border border-mint/40 bg-mint/10 px-3 py-2 text-xs text-teal-200">{authMsg}</div>}
            <button type="submit" disabled={authSubmitting} className="min-h-11 w-full rounded-lg bg-mint px-4 text-sm font-semibold text-navySidebar hover:bg-mintDark transition disabled:cursor-wait disabled:opacity-70">
              {authSubmitting ? 'Please wait…' : authMode === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          </form>
        </section>
      </main>
    );
  }

  const nLang: NoteLang = settings.note_language || 'EN';

  const navItems: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: 'entry-bot', label: 'Entry Bot', icon: <Bot className="h-4 w-4" /> },
    { id: 'journal', label: 'Daily Journal', icon: <BookOpenCheck className="h-4 w-4" /> },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="h-4 w-4" /> },
    { id: 'notes', label: 'Knowledge Base', icon: <Library className="h-4 w-4" /> },
    { id: 'calculator', label: 'Lot Calculator', icon: <CalculatorIcon className="h-4 w-4" /> },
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
              onClick={() => { if (item.id === 'entry-bot') setEntryBotMounted(true); setTab(item.id); setDrawerOpen(false); }}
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
    <div className="auth-main-enter flex min-h-screen bg-navyBg">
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
          {tab === 'dashboard' && (
            <Overview
              selectedMonth={selectedMonth}
              selectedYear={selectedYear}
              setSelectedMonth={setSelectedMonth}
              setSelectedYear={setSelectedYear}
              shiftMonth={shiftMonth}
              years={years}
              stats={stats}
              cur={cur}
              dashSub={dashSub}
              setDashSub={setDashSub}
              dailyChartData={dailyChartData}
              equityData={equityData}
              entries={entries}
              monthEntries={monthEntries}
              allowMultiSession={settings.allow_multi_session}
              openNewEntry={openNewEntry}
              openEditEntry={openEditEntry}
              onOpenEntryBot={openEntryBot}
            />
          )}

          {entryBotMounted && <div className={tab === 'entry-bot' ? 'block' : 'hidden'}><EntryBot /></div>}

          {tab === 'journal' && (
            <Journal
              entries={entries}
              years={years}
              cur={cur}
              allowMultiSession={settings.allow_multi_session}
              onToggleMultiSession={checked => saveSettings({ ...settings, allow_multi_session: checked })}
              jMonth={jMonth}
              setJMonth={setJMonth}
              jYear={jYear}
              setJYear={setJYear}
              jSearch={jSearch}
              setJSearch={setJSearch}
              openEditEntry={openEditEntry}
              deleteEntry={deleteEntry}
            />
          )}

          {tab === 'analytics' && (
            <Analytics
              selectedMonth={selectedMonth}
              selectedYear={selectedYear}
              setSelectedMonth={setSelectedMonth}
              setSelectedYear={setSelectedYear}
              years={years}
              cur={cur}
              monthEntries={monthEntries}
              sessionData={sessionData}
              bestSession={bestSession}
              strategyRows={strategyRows}
              allMonthsData={allMonthsData}
            />
          )}

          {tab === 'notes' && (
            <Notes
              allNotes={allNotes}
              noteCat={noteCat}
              setNoteCat={setNoteCat}
              noteSearch={noteSearch}
              setNoteSearch={setNoteSearch}
              selectedNoteId={selectedNoteId}
              setSelectedNoteId={setSelectedNoteId}
              nLang={nLang}
              onChangeLang={lang => saveSettings({ ...settings, note_language: lang })}
              onNewNote={() => { setEditingNote(null); setFormNote({ title: '', category: 'Personal', body: '' }); setNoteModal(true); }}
              onEditNote={note => { setEditingNote(note); setFormNote({ title: note.title, category: note.category, body: note.body }); setNoteModal(true); }}
              onDeleteNote={deleteCustomNote}
            />
          )}

          {tab === 'calculator' && (
            <Calculator
              cur={cur}
              calcBal={calcBal}
              setCalcBal={setCalcBal}
              calcRiskPct={calcRiskPct}
              setCalcRiskPct={setCalcRiskPct}
              calcSl={calcSl}
              setCalcSl={setCalcSl}
              calcTp={calcTp}
              setCalcTp={setCalcTp}
              calcPrice={calcPrice}
              setCalcPrice={setCalcPrice}
              calcLev={calcLev}
              setCalcLev={setCalcLev}
              checklist={checklist}
              setChecklist={setChecklist}
            />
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
              <div><label className="text-xs text-slate-400">Margin Call?</label><div className="relative mt-1"><select value={formEntry.margin_call ? 'Yes' : 'No'} onChange={e => setFormEntry({ ...formEntry, margin_call: e.target.value === 'Yes' })} className="w-full appearance-none rounded-lg border border-navyLine bg-navyBg px-3 py-2 pr-10 text-sm text-white"><option>No</option><option>Yes</option></select><ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /></div></div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div><label className="text-xs text-slate-400">Session</label><div className="relative mt-1"><select value={formEntry.trading_session} onChange={e => setFormEntry({ ...formEntry, trading_session: e.target.value as SessionType })} className="w-full appearance-none rounded-lg border border-navyLine bg-navyBg px-3 py-2 pr-10 text-sm text-white"><option>Asian</option><option>London</option><option>New York</option></select><ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /></div></div>
              <div><label className="text-xs text-slate-400">Strategy</label><input value={formEntry.strategy} onChange={e => setFormEntry({ ...formEntry, strategy: e.target.value })} placeholder="MSNR RBS + IFVG" className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white" /></div>
              <div><label className="text-xs text-slate-400">Psychology</label><div className="relative mt-1"><select value={formEntry.psychology} onChange={e => setFormEntry({ ...formEntry, psychology: e.target.value })} className="w-full appearance-none rounded-lg border border-navyLine bg-navyBg px-3 py-2 pr-10 text-sm text-white"><option>Calm &amp; Disciplined</option><option>Patient</option><option>Confident</option><option>FOMO</option><option>Revenge Trading</option><option>Overtraded</option></select><ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /></div></div>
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
              <div><label className="text-xs text-slate-400">Category</label><div className="relative mt-1"><select value={formNote.category} onChange={e => setFormNote({ ...formNote, category: e.target.value })} className="w-full appearance-none rounded-lg border border-navyLine bg-navyBg px-3 py-2 pr-10 text-sm text-white">{NOTE_CATS.filter(c => c !== 'All').map(c => <option key={c}>{c}</option>)}</select><ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /></div></div>
            </div>
            <div><label className="text-xs text-slate-400">Content *</label><textarea required rows={8} value={formNote.body} onChange={e => setFormNote({ ...formNote, body: e.target.value })} className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white" /></div>
            <div className="flex justify-end gap-2 pt-2 border-t border-navyLine">
              <button type="button" onClick={() => setNoteModal(false)} className="rounded-lg border border-navyLine px-4 py-2 text-sm">Cancel</button>
              <button type="submit" className="rounded-lg bg-mint px-5 py-2 text-sm font-semibold text-navySidebar">Save Note</button>
            </div>
          </form>
        </div>
      )}

      {profileModal && (
        <ProfileModal
          editProfileName={editProfileName}
          setEditProfileName={setEditProfileName}
          onSubmit={saveProfileName}
          onClose={() => setProfileModal(false)}
        />
      )}

      {mt5Modal && (
        <MT5ImportModal
          cur={cur}
          allowMultiSession={settings.allow_multi_session}
          mt5Unit={mt5Unit}
          setMt5Unit={setMt5Unit}
          mt5Offset={mt5Offset}
          setMt5Offset={setMt5Offset}
          mt5FileName={mt5FileName}
          mt5RawText={mt5RawText}
          mt5Parsed={mt5Parsed}
          mt5Err={mt5Err}
          mt5Importing={mt5Importing}
          runMt5Parse={runMt5Parse}
          handleMt5File={handleMt5File}
          commitMt5Import={commitMt5Import}
          onClose={() => setMt5Modal(false)}
        />
      )}

      {toast && <div className="fixed bottom-5 right-5 z-50 rounded-xl border border-mint/40 bg-navySidebar px-4 py-2.5 text-sm text-teal-100 shadow-xl">{toast}</div>}
    </div>
  );
}
