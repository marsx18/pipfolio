-- =========================================================================
-- PIPFOLIO — SUPABASE (POSTGRESQL) DATABASE SCHEMA + ROW LEVEL SECURITY
-- Paste this entire script into: Supabase Dashboard -> SQL Editor -> Run
-- =========================================================================

-- 1. Enable UUID generator
create extension if not exists "pgcrypto";

-- 2. User Preferences (USC vs USD display unit, Note language EN/BM)
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_currency text not null default 'USC' check (display_currency in ('USC', 'USD')),
  note_language text not null default 'EN' check (note_language in ('EN', 'BM')),
  allow_multi_session boolean not null default false,
  updated_at timestamptz not null default now()
);

-- 3. Daily Trading Journal Records (stored internally in USC; 100 USC = $1.00 USD)
create table if not exists public.trading_days (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  trade_date date not null,
  instrument text not null default 'XAUUSD',
  net_pnl_usc numeric(14, 2) not null default 0,
  winning_trades int not null default 0 check (winning_trades >= 0),
  losing_trades int not null default 0 check (losing_trades >= 0),
  breakeven_trades int not null default 0 check (breakeven_trades >= 0),
  trading_session text not null default 'New York' check (trading_session in ('Asian', 'London', 'New York')),
  margin_call boolean not null default false,
  strategy text default '',
  psychology text default 'Calm & Disciplined',
  mistakes text default '',
  lessons text default '',
  notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Helpful index for fast monthly/yearly queries
create index if not exists idx_trading_days_user_date
  on public.trading_days (user_id, trade_date desc);

-- 4. Knowledge Base & Custom Trading Notes (supports EN + Bahasa Melayu)
create table if not exists public.trading_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  title_bm text default '',
  category text not null default 'Personal' check (category in ('Curriculum', 'ICT / SMC', 'Malaysian SNR', 'Risk & Psych', 'Personal')),
  body text not null default '',
  body_bm text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_trading_notes_user_cat
  on public.trading_notes (user_id, category);

-- 5. Automatic monthly summary view (calculated live from saved records)
create or replace view public.monthly_summary as
select
  user_id,
  date_trunc('month', trade_date)::date as month_start,
  count(*) as total_days,
  count(*) filter (where net_pnl_usc > 0) as winning_days,
  count(*) filter (where net_pnl_usc < 0) as losing_days,
  count(*) filter (where net_pnl_usc = 0) as breakeven_days,
  sum(net_pnl_usc) as net_pnl_usc,
  sum(winning_trades) as total_wins,
  sum(losing_trades) as total_losses,
  sum(breakeven_trades) as total_be,
  count(*) filter (where margin_call = true) as margin_calls,
  max(net_pnl_usc) as best_day_usc,
  min(net_pnl_usc) as worst_day_usc
from public.trading_days
group by user_id, date_trunc('month', trade_date);

-- =========================================================================
-- ROW LEVEL SECURITY (RLS) — Only YOU can ever read or edit your own data!
-- =========================================================================
alter table public.user_settings enable row level security;
alter table public.trading_days enable row level security;
alter table public.trading_notes enable row level security;

-- user_settings policies
create policy "Users manage own settings"
  on public.user_settings
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- trading_days policies
create policy "Users read own trading days"
  on public.trading_days for select using (auth.uid() = user_id);
create policy "Users insert own trading days"
  on public.trading_days for insert with check (auth.uid() = user_id);
create policy "Users update own trading days"
  on public.trading_days for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users delete own trading days"
  on public.trading_days for delete using (auth.uid() = user_id);

-- trading_notes policies
create policy "Users read own notes"
  on public.trading_notes for select using (auth.uid() = user_id);
create policy "Users insert own notes"
  on public.trading_notes for insert with check (auth.uid() = user_id);
create policy "Users update own notes"
  on public.trading_notes for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users delete own notes"
  on public.trading_notes for delete using (auth.uid() = user_id);