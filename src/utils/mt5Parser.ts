import type { Currency, SessionType } from '../types';

export interface ParsedMT5Day {
  trade_date: string;
  instrument: string;
  net_pnl_usc: number;
  winning_trades: number;
  losing_trades: number;
  breakeven_trades: number;
  trading_session: SessionType;
  trades_count: number;
}

interface RawTrade {
  dateTime: string; // e.g. "2026.12.24 14:35:10" or "2026-12-24 14:35"
  symbol: string;
  profit: number;
}

function cleanNumber(raw: string): number {
  const cleaned = (raw || '').replace(/\s+/g, '').replace(/,/g, '').replace(/[^\d.\-+]/g, '');
  const n = parseFloat(cleaned);
  return isNaN(n) ? 0 : n;
}

function normalizeSymbol(sym: string): string {
  const s = (sym || '').trim().toUpperCase();
  if (s.startsWith('XAUUSD')) return 'XAUUSD';
  return s || 'XAUUSD';
}

function parseDateParts(raw: string, serverOffsetToMytHours: number): { dateIso: string; mytHour: number } | null {
  const m = (raw || '').trim().match(/(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2}))?/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const hour = m[4] ? Number(m[4]) : 12;
  const minute = m[5] ? Number(m[5]) : 0;

  const dt = new Date(Date.UTC(year, month, day, hour + serverOffsetToMytHours, minute));
  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return { dateIso: `${y}-${mo}-${d}`, mytHour: dt.getUTCHours() };
}

function hourToSession(mytHour: number): SessionType {
  if (mytHour >= 20 || mytHour < 4) return 'New York';
  if (mytHour >= 14 && mytHour < 20) return 'London';
  return 'Asian';
}

function parseHtmlReport(html: string): RawTrade[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const rows = Array.from(doc.querySelectorAll('tr'));
  const trades: RawTrade[] = [];

  let section: 'none' | 'positions' | 'deals' = 'none';

  for (const tr of rows) {
    const text = (tr.textContent || '').trim().toLowerCase();
    if (text === 'positions') { section = 'positions'; continue; }
    if (text === 'orders') { section = 'none'; continue; }
    if (text === 'deals') { section = 'deals'; continue; }
    if (text === 'open positions' || text === 'results') { section = 'none'; continue; }

    const cells = Array.from(tr.querySelectorAll('td, th')).map(c => (c.textContent || '').trim());
    if (cells.length < 8) continue;

    // Skip header rows
    if (cells[0].toLowerCase() === 'time') continue;

    if (section === 'positions') {
      // Standard MT5 Positions columns (13+ cells):
      // Time, Position, Symbol, Type, Volume, Price, S/L, T/P, CloseTime, ClosePrice, Commission, Swap, Profit
      const typeCell = (cells[3] || '').toLowerCase();
      if (typeCell !== 'buy' && typeCell !== 'sell') continue;

      const closeTime = cells.length >= 10 && /\d{4}[.\-/]\d{2}[.\-/]\d{2}/.test(cells[8]) ? cells[8] : cells[0];
      const symbol = cells[2] || 'XAUUSD';
      const profitVal = cleanNumber(cells[cells.length - 1]);
      const swapVal = cells.length >= 13 ? cleanNumber(cells[cells.length - 2]) : 0;
      const commVal = cells.length >= 13 ? cleanNumber(cells[cells.length - 3]) : 0;
      trades.push({ dateTime: closeTime, symbol, profit: profitVal + swapVal + commVal });
    } else if (section === 'deals' && trades.length === 0) {
      // Fallback: only read Deals table if Positions section wasn't found
      // MT5 Deals: Time, Deal, Symbol, Type, Direction, Volume, Price, Order, Commission, Fee, Swap, Profit, Balance, Comment
      const typeCell = (cells[3] || '').toLowerCase();
      const dirCell = (cells[4] || '').toLowerCase();
      if ((typeCell !== 'buy' && typeCell !== 'sell') || (dirCell && dirCell !== 'out' && dirCell !== 'in/out')) continue;

      const symbol = cells[2] || 'XAUUSD';
      const commVal = cells.length >= 12 ? cleanNumber(cells[8]) : 0;
      const feeVal = cells.length >= 12 ? cleanNumber(cells[9]) : 0;
      const swapVal = cells.length >= 12 ? cleanNumber(cells[10]) : 0;
      const profitVal = cells.length >= 12 ? cleanNumber(cells[11]) : cleanNumber(cells[cells.length - 1]);
      trades.push({ dateTime: cells[0], symbol, profit: profitVal + commVal + feeVal + swapVal });
    }
  }

  return trades;
}

function parseCsvReport(text: string): RawTrade[] {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];

  const delim = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
  const splitLine = (line: string) => line.split(delim).map(c => c.replace(/^"|"$/g, '').trim());

  const headers = splitLine(lines[0]).map(h => h.toLowerCase());
  const timeIdx = headers.findIndex(h => h.includes('close') && h.includes('time'));
  const fallbackTimeIdx = headers.findIndex(h => h.includes('time') || h.includes('date'));
  const symIdx = headers.findIndex(h => h.includes('symbol') || h.includes('item') || h.includes('instrument'));
  const typeIdx = headers.findIndex(h => h === 'type' || h.includes('side'));
  const profitIdx = headers.findIndex(h => h === 'profit' || h.includes('pnl') || h.includes('p/l'));
  const commIdx = headers.findIndex(h => h.includes('commission'));
  const swapIdx = headers.findIndex(h => h.includes('swap'));

  const useTime = timeIdx >= 0 ? timeIdx : fallbackTimeIdx;
  if (useTime < 0 || profitIdx < 0) return [];

  const trades: RawTrade[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitLine(lines[i]);
    if (cols.length <= Math.max(useTime, profitIdx)) continue;
    if (typeIdx >= 0) {
      const t = (cols[typeIdx] || '').toLowerCase();
      if (t && !t.includes('buy') && !t.includes('sell')) continue;
    }
    const profit =
      cleanNumber(cols[profitIdx]) +
      (commIdx >= 0 ? cleanNumber(cols[commIdx]) : 0) +
      (swapIdx >= 0 ? cleanNumber(cols[swapIdx]) : 0);

    trades.push({
      dateTime: cols[useTime],
      symbol: symIdx >= 0 ? cols[symIdx] : 'XAUUSD',
      profit,
    });
  }
  return trades;
}

export function decodeMT5File(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  // MT5 HTML reports are very often UTF-16LE with BOM (0xFF 0xFE)
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(buffer);
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(buffer);
  }
  // Heuristic: many null bytes in first 200 bytes => UTF-16LE without BOM
  const sample = bytes.slice(0, Math.min(200, bytes.length));
  let nulls = 0;
  for (let i = 0; i < sample.length; i++) if (sample[i] === 0) nulls++;
  if (sample.length > 10 && nulls / sample.length > 0.25) {
    return new TextDecoder('utf-16le').decode(buffer);
  }
  return new TextDecoder('utf-8').decode(buffer);
}

export function parseMT5Report(
  content: string,
  fileName: string,
  reportUnit: Currency,
  serverOffsetToMytHours: number
): ParsedMT5Day[] {
  const lowerName = fileName.toLowerCase();
  const isHtml = lowerName.endsWith('.html') || lowerName.endsWith('.htm') || /<html|<table/i.test(content.slice(0, 1000));
  const rawTrades = isHtml ? parseHtmlReport(content) : parseCsvReport(content);
  if (!rawTrades.length) return [];

  const multiplier = reportUnit === 'USD' ? 100 : 1;
  const groups = new Map<
    string,
    {
      netUsc: number;
      wins: number;
      losses: number;
      be: number;
      count: number;
      symCounts: Record<string, number>;
      sessCounts: Record<SessionType, number>;
    }
  >();

  for (const t of rawTrades) {
    const parsed = parseDateParts(t.dateTime, serverOffsetToMytHours);
    if (!parsed) continue;
    const { dateIso, mytHour } = parsed;
    const sym = normalizeSymbol(t.symbol);
    const sess = hourToSession(mytHour);
    const pnlUsc = t.profit * multiplier;

    if (!groups.has(dateIso)) {
      groups.set(dateIso, {
        netUsc: 0,
        wins: 0,
        losses: 0,
        be: 0,
        count: 0,
        symCounts: {},
        sessCounts: { Asian: 0, London: 0, 'New York': 0 },
      });
    }
    const g = groups.get(dateIso)!;
    g.netUsc += pnlUsc;
    g.count += 1;
    if (t.profit > 0) g.wins += 1;
    else if (t.profit < 0) g.losses += 1;
    else g.be += 1;
    g.symCounts[sym] = (g.symCounts[sym] || 0) + 1;
    g.sessCounts[sess] += 1;
  }

  return Array.from(groups.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([trade_date, g]) => {
      const topSym = Object.entries(g.symCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'XAUUSD';
      const topSess = (Object.entries(g.sessCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'New York') as SessionType;
      return {
        trade_date,
        instrument: topSym,
        net_pnl_usc: Number(g.netUsc.toFixed(2)),
        winning_trades: g.wins,
        losing_trades: g.losses,
        breakeven_trades: g.be,
        trading_session: topSess,
        trades_count: g.count,
      };
    });
}
