import { CHECKLIST_ITEMS } from '../data/defaultNotes';
import type { Currency } from '../types';
import { ChevronDown } from 'lucide-react';

interface CalculatorProps {
  cur: Currency;
  calcBal: number;
  setCalcBal: (v: number) => void;
  calcRiskPct: number;
  setCalcRiskPct: (v: number) => void;
  calcSl: number;
  setCalcSl: (v: number) => void;
  calcTp: number;
  setCalcTp: (v: number) => void;
  calcPrice: number;
  setCalcPrice: (v: number) => void;
  calcLev: number;
  setCalcLev: (v: number) => void;
  checklist: boolean[];
  setChecklist: (next: boolean[]) => void;
}

export default function Calculator({
  cur,
  calcBal,
  setCalcBal,
  calcRiskPct,
  setCalcRiskPct,
  calcSl,
  setCalcSl,
  calcTp,
  setCalcTp,
  calcPrice,
  setCalcPrice,
  calcLev,
  setCalcLev,
  checklist,
  setChecklist,
}: CalculatorProps) {
  const riskAmt = calcBal * (calcRiskPct / 100);
  const lotsRaw = calcSl > 0 ? riskAmt / (calcSl * 100) : 0;
  const lots = Math.floor(lotsRaw * 100) / 100;
  const rewardAmt = lots * calcTp * 100;
  const rr = calcSl > 0 ? calcTp / calcSl : 0;
  const reqMargin = (lots * 100 * calcPrice) / calcLev;
  const marginLvl = reqMargin > 0 ? (calcBal / reqMargin) * 100 : 0;
  const amountDecimals = cur === 'USC' ? 0 : 2;

  return (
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
          <div><label className="text-xs text-slate-400">Leverage</label><div className="relative mt-1"><select value={calcLev} onChange={e => setCalcLev(Number(e.target.value))} className="w-full appearance-none rounded-lg border border-navyLine bg-navyBg px-3 py-2 pr-10 text-sm text-white">{[100,200,500,1000,2000].map(l => <option key={l} value={l}>1:{l}</option>)}</select><ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /></div></div>
        </div>
        <div className="grid grid-cols-2 gap-3 pt-3 border-t border-navyLine">
          <div className="rounded-xl bg-navyBg p-3 border border-navyLine"><div className="text-[11px] text-slate-400">Recommended Lot</div><div className="text-xl font-bold text-mint tabular mt-1">{lots.toFixed(2)} lots</div></div>
          <div className="rounded-xl bg-navyBg p-3 border border-navyLine"><div className="text-[11px] text-slate-400">Risk Amount</div><div className="text-xl font-bold text-loss tabular mt-1">{riskAmt.toLocaleString('en-US', { minimumFractionDigits: amountDecimals, maximumFractionDigits: amountDecimals })} {cur}</div></div>
          <div className="rounded-xl bg-navyBg p-3 border border-navyLine"><div className="text-[11px] text-slate-400">Potential Reward (1:{rr.toFixed(2)})</div><div className="text-xl font-bold text-profit tabular mt-1">+{rewardAmt.toLocaleString('en-US', { minimumFractionDigits: amountDecimals, maximumFractionDigits: amountDecimals })} {cur}</div></div>
          <div className="rounded-xl bg-navyBg p-3 border border-navyLine"><div className="text-[11px] text-slate-400">Est. Margin Level</div><div className={`text-xl font-bold tabular mt-1 ${marginLvl>=300||reqMargin===0?'text-profit':'text-loss'}`}>{reqMargin>0?`${marginLvl.toLocaleString('en-US', { maximumFractionDigits: 0 })}%`:'—'}</div></div>
        </div>
      </div>
      <div className="xl:col-span-5 rounded-2xl border border-navyLine bg-navyCard p-5 space-y-2.5">
        <div className="flex justify-between items-center mb-2"><h2 className="text-sm font-semibold text-white">Pre-Trade Checklist</h2><span className="text-xs font-semibold text-mint">{checklist.filter(Boolean).length}/{CHECKLIST_ITEMS.length}</span></div>
        {CHECKLIST_ITEMS.map((txt, i) => (
          <label key={i} className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 cursor-pointer ${checklist[i] ? 'border-mint/45 bg-mint/10' : 'border-navyLine bg-navyBg/60'}`}>
            <input type="checkbox" checked={checklist[i]} onChange={e => { const next = [...checklist]; next[i] = e.target.checked; setChecklist(next); }} className="mt-0.5 accent-[#52D1B8]" />
            <span className={`text-xs ${checklist[i] ? 'text-teal-200 line-through' : 'text-slate-200'}`}>{txt}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
