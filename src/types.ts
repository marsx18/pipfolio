export type Currency = 'USC' | 'USD';
export type NoteLang = 'EN' | 'BM';
export type SessionType = 'Asian' | 'London' | 'New York';

export interface TradingDay {
  id: string;
  user_id?: string;
  trade_date: string;
  instrument: string;
  net_pnl_usc: number;
  winning_trades: number;
  losing_trades: number;
  breakeven_trades: number;
  trading_session: SessionType;
  margin_call: boolean;
  strategy: string;
  psychology: string;
  mistakes: string;
  lessons: string;
  notes: string;
}

export interface NoteChart {
  src: string;
  caption: string;
  caption_bm?: string;
}

export interface TradingNote {
  id: string;
  user_id?: string;
  title: string;
  title_bm?: string;
  category: string;
  body: string;
  body_bm?: string;
  charts?: NoteChart[];
  updated_at?: string;
  updated?: string;
  isDefault?: boolean;
}

export interface UserSettings {
  display_currency: Currency;
  note_language: NoteLang;
  allow_multi_session: boolean;
}
