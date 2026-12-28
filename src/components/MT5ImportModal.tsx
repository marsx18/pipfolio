import React from 'react';
import { X, Upload, ShieldAlert, ChevronDown } from 'lucide-react';
import type { ParsedMT5Day } from '../utils/mt5Parser';
import type { Currency } from '../types';
import { fmtMoney } from './shared';

interface MT5ImportModalProps {
  cur: Currency;
  allowMultiSession: boolean;
  mt5Unit: Currency;
  setMt5Unit: (u: Currency) => void;
  mt5Offset: number;
  setMt5Offset: (offset: number) => void;
  mt5FileName: string;
  mt5RawText: string;
  mt5Parsed: ParsedMT5Day[];
  mt5Err: string;
  mt5Importing: boolean;
  runMt5Parse: (text: string, fName: string, unit: Currency, offset: number) => void;
  handleMt5File: (e: React.ChangeEvent<HTMLInputElement>) => void;
  commitMt5Import: () => void;
  onClose: () => void;
}

export default function MT5ImportModal({
  cur,
  allowMultiSession,
  mt5Unit,
  setMt5Unit,
  mt5Offset,
  setMt5Offset,
  mt5FileName,
  mt5RawText,
  mt5Parsed,
  mt5Err,
  mt5Importing,
  runMt5Parse,
  handleMt5File,
  commitMt5Import,
  onClose,
}: MT5ImportModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-navyLine bg-navyCard p-5 space-y-4">
        <div className="flex justify-between items-center border-b border-navyLine pb-3">
          <div>
            <h3 className="font-bold text-white">Import MT5 Report</h3>
            <p className="text-xs text-slate-400 mt-0.5">In MT5 Desktop: History tab → Right-click → Report → HTML (or CSV)</p>
          </div>
          <button type="button" onClick={onClose}><X className="h-5 w-5 text-slate-400" /></button>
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
            <div className="relative">
            <select value={mt5Offset} onChange={e => {
              const val = Number(e.target.value);
              setMt5Offset(val);
              if (mt5RawText) runMt5Parse(mt5RawText, mt5FileName, mt5Unit, val);
            }} className="w-full appearance-none rounded-lg border border-navyLine bg-navyBg px-3 py-2 pr-10 text-xs sm:text-sm text-white">
              <option value={5}>+5 hrs (Server GMT+3 → MYT)</option>
              <option value={6}>+6 hrs (Server GMT+2 → MYT)</option>
              <option value={8}>+8 hrs (Server UTC/GMT+0 → MYT)</option>
              <option value={0}>0 hrs (Already MYT)</option>
            </select>
            <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            </div>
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
              <span className="text-slate-400">{allowMultiSession ? 'Adds new entries' : 'Updates matching dates'}</span>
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
          <button type="button" onClick={onClose} className="rounded-lg border border-navyLine px-4 py-2 text-sm">Cancel</button>
          <button type="button" disabled={!mt5Parsed.length || mt5Importing} onClick={commitMt5Import} className="rounded-lg bg-mint px-5 py-2 text-sm font-semibold text-navySidebar disabled:opacity-40">
            {mt5Importing ? 'Importing...' : `Import ${mt5Parsed.length || ''} Day${mt5Parsed.length === 1 ? '' : 's'}`}
          </button>
        </div>
      </div>
    </div>
  );
}
