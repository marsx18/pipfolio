import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, LineChart as LineChartIcon, Pause, Play, RotateCcw } from 'lucide-react';
import type { NoteLang } from '../types';

export type AnimationKey = 'sessions' | 'structure' | 'fvg' | 'ifvg' | 'msnr' | 'sbr_rbs' | 'qm' | 'rr';

export const ANIMATION_TITLES: Record<AnimationKey, Record<NoteLang, string>> = {
  sessions: { EN: 'Trading Sessions & Killzones (MYT)', BM: 'Sesi Trading & Killzone (MYT)' },
  structure: { EN: 'Market Structure · BOS vs CHoCH / MSS', BM: 'Struktur Pasaran · BOS vs CHoCH / MSS' },
  fvg: { EN: 'Fair Value Gap (FVG)', BM: 'Fair Value Gap (FVG)' },
  ifvg: { EN: 'Inverse Fair Value Gap (IFVG)', BM: 'Inverse Fair Value Gap (IFVG)' },
  msnr: { EN: 'Malaysian SNR · A-Level, V-Level & OCL', BM: 'Malaysian SNR · Aras A, Aras V & OCL' },
  sbr_rbs: { EN: 'SBR & RBS · Role Reversal', BM: 'SBR & RBS · Pertukaran Peranan' },
  qm: { EN: 'Quasimodo (QM) · Buy & Sell', BM: 'Quasimodo (QM) · Buy & Sell' },
  rr: { EN: 'Risk-to-Reward & Breakeven Win Rate', BM: 'Risk-to-Reward & Kadar Menang Pulang Modal' },
};

const W = 400, H = 240, L = 14, R = 344, TOP = 24, BOT = 170, PW = R - L, PH = BOT - TOP;
const MINT = '#52D1B8', GREEN = '#089981', RED = '#F23645', BLUE = '#60A5FA', AMBER = '#FBBF24', VIOLET = '#A78BFA', SLATE = '#94A3B8';

type Anchor = 'start' | 'middle' | 'end';
interface Candle { o: number; h: number; l: number; c: number }
type Over =
  | { k: 'line'; y: number; x1?: number; x2?: number; color?: string; dash?: string; w?: number; label?: string; lx?: number; anchor?: Anchor; lc?: string }
  | { k: 'zone'; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; dash?: string; rx?: number; op?: number; label?: string; lc?: string }
  | { k: 'text'; x: number; y: number; t: string; color?: string; size?: number; anchor?: Anchor; weight?: number }
  | { k: 'pill'; x: number; y: number; t: string; fill: string; color?: string; anchor?: Anchor }
  | { k: 'marker'; x: number; y: number; dir: 'up' | 'down'; color?: string; label?: string; dx?: number }
  | { k: 'band'; x: number; y: number; w: number; h: number; fill: string; label?: string; active?: boolean }
  | { k: 'bar'; x: number; y: number; w: number; h: number; fill: string; rx?: number };
type Opt<T extends Over> = Omit<T, 'k'>;
interface Scene { en: string; bm: string; visible: number; over: Over[]; hi?: number[] }
interface Def { domain: [number, number]; candles: Candle[]; scenes: Scene[]; lineView?: boolean }
type ModeKey = 'default' | 'candle' | 'line' | 'rbs' | 'sbr' | 'buy' | 'sell';

const line = (y: number, o: Omit<Opt<Extract<Over, { k: 'line' }>>, 'y'> = {}): Over => ({ k: 'line', y, ...o });
const zone = (x: number, y: number, w: number, h: number, o: Omit<Opt<Extract<Over, { k: 'zone' }>>, 'x' | 'y' | 'w' | 'h'> = {}): Over => ({ k: 'zone', x, y, w, h, ...o });
const text = (x: number, y: number, t: string, o: Omit<Opt<Extract<Over, { k: 'text' }>>, 'x' | 'y' | 't'> = {}): Over => ({ k: 'text', x, y, t, ...o });
const pill = (x: number, y: number, t: string, fill: string, o: Omit<Opt<Extract<Over, { k: 'pill' }>>, 'x' | 'y' | 't' | 'fill'> = {}): Over => ({ k: 'pill', x, y, t, fill, ...o });
const mark = (x: number, y: number, dir: 'up' | 'down', label: string, color = MINT, dx = 0): Over => ({ k: 'marker', x, y, dir, label, color, dx });
const band = (x: number, y: number, w: number, h: number, fill: string, label?: string, active = false): Over => ({ k: 'band', x, y, w, h, fill, label, active });
const bar = (x: number, y: number, w: number, h: number, fill: string, rx = 4): Over => ({ k: 'bar', x, y, w, h, fill, rx });
const mkY = (min: number, max: number) => (p: number) => TOP + ((max - p) / (max - min)) * PH;
const cx = (i: number, total: number) => L + (i + 0.5) * (PW / total);
const mirror = (k: number) => (c: Candle): Candle => ({ o: k - c.o, c: k - c.c, h: k - c.l, l: k - c.h });

function buildSessions(): Def {
  const candles: Candle[] = [
    { o: 2634, c: 2635.5, h: 2636.5, l: 2633.2 }, { o: 2635.5, c: 2633.8, h: 2636.2, l: 2633 }, { o: 2633.8, c: 2635.8, h: 2636.8, l: 2633.4 },
    { o: 2635.8, c: 2634.4, h: 2636.6, l: 2633.7 }, { o: 2634.4, c: 2635, h: 2635.8, l: 2633.9 },
    { o: 2635, c: 2632.2, h: 2635.6, l: 2631.4 }, { o: 2632.2, c: 2639, h: 2639.8, l: 2631.8 }, { o: 2639, c: 2644, h: 2645, l: 2638 },
    { o: 2644, c: 2642, h: 2645.5, l: 2640.5 }, { o: 2642, c: 2646, h: 2647, l: 2641.5 },
    { o: 2646, c: 2650, h: 2651, l: 2645 }, { o: 2650, c: 2655, h: 2656, l: 2649 }, { o: 2655, c: 2652, h: 2656.5, l: 2651 }, { o: 2652, c: 2654, h: 2655, l: 2650.5 },
  ];
  const Y = mkY(2626, 2661);
  const total = candles.length, step = PW / total;
  const sx = [L + 1, L + step * 5 + 1, L + step * 10 + 1], sw = [step * 5 - 2, step * 5 - 2, step * 4 - 1];
  const bands = (active: number) => [
    band(sx[0], 175, sw[0], 19, BLUE, 'Asia', active === 0), band(sx[1], 175, sw[1], 19, MINT, 'London', active === 1), band(sx[2], 175, sw[2], 19, VIOLET, 'New York', active === 2),
  ];
  const backdrop = (i: number) => zone(sx[i], TOP, sw[i], PH, { fill: [BLUE, MINT, VIOLET][i], op: 0.06, rx: 4 });
  const ah = line(Y(2636.8), { color: BLUE, dash: '3 3', label: 'Asian High' });
  const al = line(Y(2633), { color: BLUE, dash: '3 3', label: 'Asian Low' });
  return {
    domain: [2626, 2661], candles, scenes: [
      { visible: 5, hi: [0, 1, 2, 3, 4], over: [backdrop(0), ah, al, ...bands(0)], en: 'Asian session (08:00–15:00 MYT) builds a tight box: mark its high and low before London arrives.', bm: 'Sesi Asia (08:00–15:00 MYT) membina kotak yang kemas: tandakan high dan low sebelum London masuk.' },
      { visible: 8, hi: [5], over: [backdrop(1), ah, al, mark(cx(5, total), Y(2631.4), 'up', 'Sweep SSL', BLUE), ...bands(1)], en: 'At the London open, price often fakes below the Asian Low to sweep liquidity and trap early sellers.', bm: 'Sebaik London buka, harga kerap menipu di bawah Asian Low untuk sapu liquidity dan perangkap seller awal.' },
      { visible: 10, hi: [6, 7], over: [backdrop(1), line(Y(2631.4), { color: BLUE, dash: '3 3', label: 'Sweep low' }), ...bands(1)], en: 'Between 15:00 and 17:00 MYT, London often reverses sharply after the sweep and delivers the first real expansion.', bm: 'Antara 15:00 hingga 17:00 MYT, London kerap membalikkan arah dengan tajam selepas sweep dan menghasilkan expansion sebenar pertama.' },
      { visible: total, hi: [11, 12], over: [backdrop(2), mark(cx(12, total), Y(2656.5), 'down', 'NY expansion', VIOLET), ...bands(2)], en: 'The New York overlap (20:00–23:00 MYT) brings peak volatility and USD news, so wait for confirmation instead of chasing candles.', bm: 'Pertindihan New York (20:00–23:00 MYT) membawa volatility kemuncak dan berita USD, jadi tunggu pengesahan daripada mengejar candle.' },
    ],
  };
}

function buildStructure(): Def {
  const candles: Candle[] = [
    { o: 2630, c: 2633, h: 2634, l: 2629 }, { o: 2633, c: 2631.5, h: 2635.2, l: 2631 }, { o: 2631.5, c: 2636, h: 2637, l: 2631 },
    { o: 2636, c: 2634.5, h: 2637.5, l: 2633.5 }, { o: 2634.5, c: 2640, h: 2640.8, l: 2634 }, { o: 2640, c: 2642, h: 2643.5, l: 2639 },
    { o: 2642, c: 2638.5, h: 2642.2, l: 2637.8 }, { o: 2638.5, c: 2644.5, h: 2645.5, l: 2638 }, { o: 2644.5, c: 2641.5, h: 2645, l: 2640.5 },
    { o: 2641.5, c: 2636.8, h: 2642, l: 2636 }, { o: 2636.8, c: 2633, h: 2637.5, l: 2632.5 },
  ];
  const Y = mkY(2628, 2650), n = candles.length;
  return {
    domain: [2628, 2650], candles, scenes: [
      { visible: 4, hi: [1, 2, 3], over: [mark(cx(2, n), Y(2637), 'down', 'HH'), mark(cx(3, n), Y(2633.5), 'up', 'HL', GREEN)], en: 'In an uptrend, Gold climbs like stairs: each Higher High (HH) is followed by a Higher Low (HL).', bm: 'Dalam uptrend, Gold naik macam tangga: setiap Higher High (HH) diikuti Higher Low (HL).' },
      { visible: 6, hi: [4], over: [line(Y(2637), { color: GREEN, label: 'BOS · body close above HH' }), mark(cx(5, n), Y(2643.5), 'down', 'new HH')], en: 'A Break of Structure (BOS) is a full candle body closing above the last HH, telling you buyers are still in control.', bm: 'Break of Structure (BOS) ialah badan candle tutup penuh di atas HH terakhir, tanda pembeli masih mengawal pasaran.' },
      { visible: 8, hi: [7], over: [line(Y(2637.8), { color: BLUE, dash: '3 3', label: 'Protected HL' }), line(Y(2643.5), { color: GREEN, label: 'BOS · trend continues' }), mark(cx(7, n), Y(2645.5), 'down', 'HH')], en: 'As long as each pullback holds above the protected HL and bodies keep closing above prior highs, the uptrend continues.', bm: 'Selagi setiap pullback kekal di atas HL yang dilindungi dan badan candle tutup di atas high sebelumnya, uptrend diteruskan.' },
      { visible: n, hi: [9], over: [line(Y(2637.8), { color: RED, label: 'CHoCH / MSS · body close below HL' }), text(cx(9, n) - 8, Y(2630.5), 'CHoCH', { color: RED, size: 9, weight: 800, anchor: 'middle' })], en: 'When a candle body closes below the protected Higher Low instead, it prints a CHoCH / MSS, the first warning that sellers are taking over.', bm: 'Bila badan candle tutup di bawah Higher Low yang dilindungi, ia cetuskan CHoCH / MSS, amaran awal penjual mula mengambil alih.' },
    ],
  };
}

function buildFvg(): Def {
  const candles: Candle[] = [
    { o: 2631, c: 2633, h: 2634, l: 2630 }, { o: 2633, c: 2642, h: 2644, l: 2632.5 }, { o: 2642, c: 2644, h: 2646, l: 2640 },
    { o: 2644, c: 2641.5, h: 2645, l: 2640.8 }, { o: 2641.5, c: 2637.2, h: 2642, l: 2636.7 }, { o: 2637.2, c: 2643, h: 2644.2, l: 2636.9 },
    { o: 2643, c: 2647, h: 2648, l: 2642.5 }, { o: 2647, c: 2649.5, h: 2650.5, l: 2646.2 },
  ];
  const Y = mkY(2628, 2652), n = candles.length;
  const gap = (o: Omit<Opt<Extract<Over, { k: 'zone' }>>, 'x' | 'y' | 'w' | 'h'>) => zone(L + 2, Y(2640), PW - 4, Y(2634) - Y(2640), o);
  return {
    domain: [2628, 2652], candles, scenes: [
      { visible: 3, hi: [0, 1, 2], over: [gap({ fill: MINT, stroke: MINT, dash: '4 3', op: 0.1, label: 'FVG · untouched gap', lc: MINT })], en: 'A three-candle impulse leaves a Fair Value Gap: the empty space between Candle 1 high and Candle 3 low.', bm: 'Impulse tiga candle meninggalkan Fair Value Gap: ruang kosong antara high Candle 1 dan low Candle 3.' },
      { visible: 3, hi: [0, 1, 2], over: [gap({ fill: MINT, stroke: MINT, op: 0.2, label: 'Bullish FVG (BISI)', lc: MINT })], en: 'That untraded gap is a Bullish FVG (BISI); the market often returns to rebalance it before continuing higher.', bm: 'Jurang yang belum didagangkan itu ialah Bullish FVG (BISI); pasaran kerap kembali untuk mengimbanginya sebelum naik semula.' },
      { visible: 5, hi: [4], over: [gap({ fill: MINT, stroke: MINT, op: 0.15, label: 'Bullish FVG' }), line(Y(2637), { color: AMBER, dash: '3 3', label: '50% CE midpoint', lc: AMBER }), mark(cx(4, n), Y(2636.7), 'up', 'Tap + bounce', MINT, 12)], en: 'The 50% Consequent Encroachment (CE) is the gap midpoint, and strong FVGs often bounce right after a wick taps it.', bm: '50% Consequent Encroachment (CE) ialah titik tengah gap, dan FVG kuat kerap melantun selepas wick menyentuhnya.' },
      { visible: n, hi: [5], over: [gap({ fill: MINT, stroke: MINT, op: 0.12, label: 'Bullish FVG' }), line(Y(2637), { color: MINT, label: 'Entry 2637 · CE' }), line(Y(2633), { color: RED, label: 'SL 2633', lc: RED }), line(Y(2649.5), { color: GREEN, label: 'TP 2649.5 · 1:3', lc: GREEN }), pill(cx(5, n) + 22, Y(2645), 'BUY', MINT)], en: 'After the retest holds, buyers enter near CE with a stop below the gap and target the next high for roughly 1:3 reward.', bm: 'Selepas retest kekal, pembeli masuk dekat CE dengan SL bawah gap dan target high seterusnya untuk ganjaran kira-kira 1:3.' },
    ],
  };
}

function buildIfvg(): Def {
  const candles: Candle[] = [
    { o: 2643, c: 2640, h: 2644, l: 2639.5 }, { o: 2640, c: 2632.5, h: 2641, l: 2631 }, { o: 2632.5, c: 2633, h: 2635, l: 2631.5 },
    { o: 2633, c: 2630.5, h: 2633.5, l: 2628.5 }, { o: 2630.5, c: 2634, h: 2635, l: 2630 }, { o: 2634, c: 2641, h: 2641.8, l: 2633.5 },
    { o: 2641, c: 2638.5, h: 2641.5, l: 2637.5 }, { o: 2638.5, c: 2642, h: 2642.5, l: 2638 }, { o: 2642, c: 2645.5, h: 2646, l: 2641.5 },
    { o: 2645.5, c: 2647, h: 2647.8, l: 2644.5 },
  ];
  const Y = mkY(2626, 2650), n = candles.length;
  const gap = (o: Omit<Opt<Extract<Over, { k: 'zone' }>>, 'x' | 'y' | 'w' | 'h'>) => zone(L + 2, Y(2639.5), PW - 4, Y(2635) - Y(2639.5), o);
  return {
    domain: [2626, 2650], candles, scenes: [
      { visible: 3, hi: [0, 1, 2], over: [gap({ fill: RED, stroke: RED, dash: '4 3', op: 0.1, label: 'Bearish FVG', lc: RED })], en: 'A three-candle drop leaves a Bearish FVG, a ceiling where sellers expect price to be pushed back down.', bm: 'Kejatuhan tiga candle meninggalkan Bearish FVG, siling di mana penjual jangkakan harga ditolak turun semula.' },
      { visible: 4, hi: [3], over: [gap({ fill: RED, stroke: RED, dash: '4 3', op: 0.12, label: 'Bearish FVG' }), line(Y(2629.2), { color: BLUE, dash: '3 3', label: 'SSL · Asian low', lc: BLUE }), mark(cx(3, n), Y(2628.5), 'up', 'Sweep SSL', BLUE)], en: 'Price first dips below the obvious low to sweep Sell-Side Liquidity (SSL), trapping late sellers at the bottom.', bm: 'Harga turun bawah low yang jelas dahulu untuk sapu Sell-Side Liquidity (SSL), memerangkap seller lewat di bawah.' },
      { visible: 6, hi: [5], over: [gap({ fill: MINT, stroke: MINT, op: 0.2, label: 'Bullish IFVG · flipped', lc: MINT }), line(Y(2639.5), { color: MINT, dash: '3 3', label: 'Body close above = flip' })], en: 'When a strong candle closes its full body above the bearish gap, the FVG is invalidated and flips into a Bullish IFVG.', bm: 'Bila candle kuat tutup badan penuh di atas gap bearish itu, FVG terbatal dan bertukar menjadi Bullish IFVG.' },
      { visible: n, hi: [6], over: [gap({ fill: MINT, stroke: MINT, op: 0.13, label: 'Bullish IFVG · support' }), line(Y(2639.5), { color: MINT, label: 'Entry 2639.5' }), line(Y(2636.2), { color: RED, label: 'SL 2636.2', lc: RED }), line(Y(2647.5), { color: GREEN, label: 'TP 2647.5', lc: GREEN }), pill(cx(6, n) + 20, Y(2644.5), 'BUY', MINT), mark(cx(6, n), Y(2637.5), 'up', 'Retest')], en: 'Price pulls back into the flipped zone for a buy entry, with a stop below the sweep and a target at the next high.', bm: 'Harga pullback ke zon yang bertukar peranan untuk entry buy, dengan SL bawah sweep dan target di high seterusnya.' },
    ],
  };
}

function buildMsnr(mode: ModeKey): Def {
  const candles: Candle[] = [
    { o: 2634, c: 2637, h: 2639, l: 2633 }, { o: 2637, c: 2635, h: 2638, l: 2634 }, { o: 2635, c: 2639, h: 2640.5, l: 2634.5 },
    { o: 2639, c: 2646, h: 2648, l: 2638.5 }, { o: 2646, c: 2641, h: 2647, l: 2640 }, { o: 2641, c: 2638, h: 2641.5, l: 2636 },
    { o: 2638, c: 2635, h: 2638.5, l: 2634 }, { o: 2635, c: 2641, h: 2642, l: 2634.5 }, { o: 2641, c: 2644, h: 2645, l: 2640.5 },
    { o: 2644.3, c: 2649, h: 2650.5, l: 2644 }, { o: 2649, c: 2647, h: 2650, l: 2646 }, { o: 2647, c: 2643, h: 2647.5, l: 2642 },
    { o: 2643, c: 2645, h: 2646, l: 2642.5 },
  ];
  const Y = mkY(2630, 2652), n = candles.length;
  const a = line(Y(2646), { color: AMBER, label: 'A-Level · close 2646', lc: AMBER });
  const v = line(Y(2635), { color: MINT, label: 'V-Level · close 2635' });
  const ocl = line(Y(2644.15), { color: VIOLET, dash: '3 3', label: 'OCL · close 2644 → open 2644.3', lc: VIOLET });
  return {
    domain: [2630, 2652], candles, lineView: mode === 'line', scenes: [
      { visible: 5, hi: [3, 4], over: [a], en: 'An A-Level forms when a bullish candle is followed by a bearish one: draw the line at the bullish candle close, not its wick.', bm: 'A-Level terbentuk bila candle bullish diikuti candle bearish: lukis garisan pada close candle bullish, bukan wick-nya.' },
      { visible: 8, hi: [6, 7], over: [a, v], en: 'A V-Level is the mirror image at a swing low, placed exactly at the bearish candle close where price turned up.', bm: 'V-Level ialah cermin di swing low, diletakkan tepat pada close candle bearish di mana harga berpaling naik.' },
      { visible: 10, hi: [8, 9], over: [a, v, ocl], en: 'When two same-colour candles appear back-to-back with momentum, mark the Open-Close Level (OCL) where Candle 1 closed and Candle 2 opened.', bm: 'Bila dua candle sama warna muncul berturut-turut dengan momentum, tanda Open-Close Level (OCL) di tempat Candle 1 tutup dan Candle 2 buka.' },
      { visible: n, hi: [3, 6, 8, 9], over: [a, v, ocl, text(L + 4, 24, { candle: 'CANDLE VIEW · opens & closes', line: 'LINE VIEW · closes only' }[mode === 'line' ? 'line' : 'candle'], { color: SLATE, size: 8, weight: 700 })], en: 'Toggle Line or Candle view: MSNR always reads candle closes and opens, so wicks never decide a level or a breakout.', bm: 'Tukar paparan Line atau Candle: MSNR sentiasa baca close dan open candle, jadi wick tidak pernah menentukan aras atau breakout.' },
    ],
  };
}

function buildSbrRbs(mode: ModeKey): Def {
  const base: Candle[] = [
    { o: 2634, c: 2638, h: 2639, l: 2633 }, { o: 2638, c: 2640, h: 2641.5, l: 2637.5 }, { o: 2640, c: 2636.5, h: 2640.5, l: 2635.5 },
    { o: 2636.5, c: 2639.2, h: 2641.8, l: 2636 }, { o: 2639.2, c: 2637.5, h: 2639.8, l: 2636.8 }, { o: 2637.5, c: 2642.5, h: 2643.5, l: 2637 },
    { o: 2642.5, c: 2640.3, h: 2642.8, l: 2639.5 }, { o: 2640.3, c: 2645, h: 2645.8, l: 2640 }, { o: 2645, c: 2648, h: 2648.8, l: 2644 }, { o: 2648, c: 2649, h: 2649.5, l: 2646.5 },
  ];
  const sbr = mode === 'sbr', f = (p: number) => (sbr ? 5281 - p : p), candles = sbr ? base.map(mirror(5281)) : base, Y = mkY(2630, 2651), n = base.length;
  const lvl = f(2640), sl = f(2636.5), tp = f(2648.8), poke = f(2641.8), retest = f(2639.5);
  const c1 = line(Y(lvl), { color: sbr ? MINT : RED, label: sbr ? 'V-Level support' : 'A-Level resistance' });
  return {
    domain: [2630, 2651], candles, scenes: [
      { visible: 3, hi: [1, 2], over: [c1], en: sbr ? 'Support forms at a candle-body close, giving a clean level to watch for a breakdown.' : 'Resistance forms at a candle-body close, giving a clean level to watch for a breakout.', bm: sbr ? 'Support terbentuk pada close badan candle, memberi aras kemas untuk pantau penembusan ke bawah.' : 'Resistance terbentuk pada close badan candle, memberi aras kemas untuk pantau penembusan ke atas.' },
      { visible: 5, hi: [3], over: [line(Y(lvl), { color: sbr ? MINT : RED, dash: '4 3', label: 'Wick poke ≠ breakout' }), mark(cx(3, n), Y(poke), sbr ? 'up' : 'down', 'Rejection wick', AMBER)], en: 'A wick poking through the level is only a rejection, not a breakout, and it uses up the old level.', bm: 'Wick yang menembusi aras cuma rejection, bukan breakout, dan ia telah menghabiskan aras lama itu.' },
      { visible: 6, hi: [5], over: [line(Y(lvl), { color: sbr ? RED : MINT, w: 1.8, label: sbr ? 'SBR · fresh resistance' : 'RBS · fresh support' })], en: sbr ? 'A full body close below the level breaks it and flips it into fresh Support Becomes Resistance (SBR).' : 'A full body close above the level breaks it and flips it into fresh Resistance Becomes Support (RBS).', bm: sbr ? 'Badan candle tutup penuh di bawah aras memecahkannya dan menukar peranan menjadi Support Becomes Resistance (SBR) yang fresh.' : 'Badan candle tutup penuh di atas aras memecahkannya dan menukar peranan menjadi Resistance Becomes Support (RBS) yang fresh.' },
      { visible: n, hi: [6], over: [line(Y(lvl), { color: sbr ? RED : MINT, label: sbr ? 'SBR retest · sell' : 'RBS retest · buy' }), line(Y(sl), { color: RED, label: `SL ${sl.toFixed(1)}`, lc: RED }), line(Y(tp), { color: GREEN, label: `TP ${tp.toFixed(1)}`, lc: GREEN }), pill(cx(6, n) + 22, Y(f(2644.5)), sbr ? 'SELL' : 'BUY', sbr ? RED : MINT), mark(cx(6, n), Y(retest), sbr ? 'down' : 'up', 'Fresh retest', sbr ? RED : MINT)], en: sbr ? 'Wait for a fresh retest of the flipped level to sell, with a stop above the swing and a target at the next support.' : 'Wait for a fresh retest of the flipped level to buy, with a stop below the swing and a target at the next resistance.', bm: sbr ? 'Tunggu retest fresh pada aras yang bertukar untuk sell, dengan SL di atas swing dan TP di support seterusnya.' : 'Tunggu retest fresh pada aras yang bertukar untuk buy, dengan SL di bawah swing dan TP di resistance seterusnya.' },
    ],
  };
}

function buildQm(mode: ModeKey): Def {
  const base: Candle[] = [
    { o: 2634, c: 2638, h: 2639.5, l: 2633.5 }, { o: 2638, c: 2642.5, h: 2643.5, l: 2637.5 }, { o: 2642.5, c: 2639, h: 2643, l: 2638 },
    { o: 2639, c: 2636.5, h: 2639.5, l: 2635.8 }, { o: 2636.5, c: 2641, h: 2641.5, l: 2636 }, { o: 2641, c: 2646.5, h: 2648, l: 2640.5 },
    { o: 2646.5, c: 2640, h: 2647, l: 2639.5 }, { o: 2640, c: 2634.5, h: 2640.5, l: 2633.5 }, { o: 2634.5, c: 2638.5, h: 2639, l: 2633.8 },
    { o: 2638.5, c: 2642.5, h: 2643.5, l: 2638 }, { o: 2642.5, c: 2637.5, h: 2642.8, l: 2637 }, { o: 2637.5, c: 2633, h: 2637.8, l: 2632.5 },
  ];
  const buy = mode === 'buy', f = (p: number) => (buy ? 5282 - p : p), candles = buy ? base.map(mirror(5282)) : base, Y = mkY(2628, 2654), n = base.length;
  const qml = f(2643), low = f(2635.8), entry = f(2642.8), sl = f(2648.6), tp = f(2631.5);
  const shoulder = buy ? 'Left Shoulder low' : 'Left Shoulder high', qmlZone = buy ? 'QML buy zone' : 'QML sell zone';
  return {
    domain: [2628, 2654], candles, scenes: [
      { visible: 2, hi: [1], over: [line(Y(qml), { color: AMBER, label: 'Left Shoulder → QML', lc: AMBER }), mark(cx(1, n), Y(f(2643.5)), buy ? 'up' : 'down', shoulder, AMBER)], en: 'A Quasimodo starts with a Left Shoulder, the swing high or low that later becomes the Quasimodo Level (QML).', bm: 'Quasimodo bermula dengan Left Shoulder, swing high atau low yang kemudiannya menjadi Quasimodo Level (QML).' },
      { visible: 6, hi: [5], over: [line(Y(qml), { color: AMBER, dash: '3 3', label: 'Left Shoulder liquidity', lc: AMBER }), mark(cx(5, n), Y(f(2648)), buy ? 'up' : 'down', 'Head · liquidity sweep', VIOLET)], en: buy ? 'Price bounces, then dips below the Left Shoulder to sweep Sell-Side Liquidity and form the Head.' : 'Price pulls back, then spikes above the Left Shoulder to sweep Buy-Side Liquidity and form the Head.', bm: buy ? 'Harga melantun, kemudian turun bawah Left Shoulder untuk sapu Sell-Side Liquidity dan membentuk Head.' : 'Harga pullback, kemudian melonjak atas Left Shoulder untuk sapu Buy-Side Liquidity dan membentuk Head.' },
      { visible: 8, hi: [7], over: [line(Y(low), { color: BLUE, dash: '3 3', label: buy ? 'Protected high' : 'Protected low', lc: BLUE }), text(cx(7, n), Y(f(2631.6)), 'BOS', { color: RED, size: 9.5, weight: 800, anchor: 'middle' })], en: buy ? 'When a body closes above the pullback high, structure breaks (BOS) and trapped breakdown sellers are left underwater.' : 'When a body closes below the pullback low, structure breaks (BOS) and trapped breakout buyers are left underwater.', bm: buy ? 'Bila badan candle tutup di atas high pullback, struktur pecah (BOS) dan seller yang terperangkap terus kerugian.' : 'Bila badan candle tutup di bawah low pullback, struktur pecah (BOS) dan buyer yang terperangkap terus kerugian.' },
      { visible: 10, hi: [9], over: [zone(cx(8, n) - 10, Math.min(Y(f(2644)), Y(f(2642))), R - cx(8, n) + 6, Math.abs(Y(f(2644)) - Y(f(2642))), { fill: AMBER, stroke: AMBER, dash: '3 3', op: 0.14, label: qmlZone, lc: AMBER }), line(Y(qml), { color: AMBER, dash: '3 3', label: 'QML' })], en: 'Price returns to the Left Shoulder, now the QML zone, where trapped traders exit and smart money looks to enter the reversal.', bm: 'Harga kembali ke Left Shoulder, kini zon QML, tempat trader terperangkap keluar dan smart money cari entry pembalikan.' },
      { visible: n, hi: [9, 10], over: [line(Y(entry), { color: AMBER, label: `${buy ? 'Buy' : 'Sell'} entry ${entry.toFixed(1)}`, lc: AMBER }), line(Y(sl), { color: RED, label: `SL ${sl.toFixed(1)}`, lc: RED }), line(Y(tp), { color: GREEN, label: `TP ${tp.toFixed(1)}`, lc: GREEN }), pill(cx(9, n) + 22, Y(f(2646)), buy ? 'BUY' : 'SELL', buy ? MINT : RED), mark(cx(9, n), Y(f(2643.5)), buy ? 'up' : 'down', 'QML retest', buy ? MINT : AMBER)], en: buy ? 'Buy the QML retest with a stop below the Head and a target at the new high for a strong reward-to-risk trade.' : 'Sell the QML retest with a stop above the Head and a target at the new low for a strong reward-to-risk trade.', bm: buy ? 'Buy semasa retest QML dengan SL bawah Head dan TP di high baharu untuk trade reward-to-risk yang kukuh.' : 'Sell semasa retest QML dengan SL di atas Head dan TP di low baharu untuk trade reward-to-risk yang kukuh.' },
    ],
  };
}

function buildRr(): Def {
  const rows: { r: number; en: string; bm: string }[] = [
    { r: 1, en: 'At 1:1 risk-to-reward you must win 50% of trades just to break even, before spreads and fees.', bm: 'Pada risk-to-reward 1:1 anda perlu menang 50% trade sekadar untuk pulang modal, sebelum spread dan caj.' },
    { r: 2, en: 'At 1:2 you only need about a 33.3% win rate to break even, so even a modest 40% win rate becomes profitable.', bm: 'Pada 1:2 anda hanya perlu kadar menang kira-kira 33.3% untuk pulang modal, jadi kadar menang 40% pun sudah untung.' },
    { r: 3, en: 'At 1:3 the breakeven win rate drops to 25%, which is why letting winners reach 3R matters more than winning every trade.', bm: 'Pada 1:3 kadar menang pulang modal turun ke 25%, sebab itu biarkan winner sampai 3R lebih penting daripada menang setiap trade.' },
    { r: 4, en: 'At 1:4 only 20% of trades need to win to break even; keep risk fixed at 1R and let the reward do the heavy lifting.', bm: 'Pada 1:4 hanya 20% trade perlu menang untuk pulang modal; kekalkan risiko 1R dan biar ganjaran buat kerja berat.' },
  ];
  const scenes: Scene[] = rows.map(({ r, en, bm }) => {
    const pct = 100 / (1 + r), pctStr = Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`, rw = 55 * r;
    return {
      visible: 0, over: [
        bar(40, 42, 55, 26, RED, 5), text(67.5, 55.5, 'Risk 1R', { color: '#0A1522', size: 8.5, weight: 800, anchor: 'middle' }),
        bar(105, 42, rw, 26, MINT, 5), text(105 + rw / 2, 55.5, `Reward ${r}R`, { color: '#0A1522', size: 8.5, weight: 800, anchor: 'middle' }),
        text(180, 90, 'BREAKEVEN WIN RATE', { color: SLATE, size: 8.5, weight: 700, anchor: 'middle' }),
        text(180, 118, pctStr, { color: MINT, size: 27, weight: 800, anchor: 'middle' }),
        bar(60, 139, 240, 8, '#23364C', 4), bar(60, 139, 240 * (pct / 50), 8, MINT, 4),
        text(60, 158, '0%', { color: SLATE, size: 8, anchor: 'start' }), text(300, 158, '50%', { color: SLATE, size: 8, anchor: 'end' }),
        text(180, 181, `Breakeven = 1 ÷ (1 + ${r}) = ${pctStr}`, { color: '#CBD5E1', size: 9.5, anchor: 'middle' }),
        text(180, 198, `Breakeven pace: 1 win per ${r} ${r === 1 ? 'loss' : 'losses'}`, { color: '#64748B', size: 8.5, anchor: 'middle' }),
      ], en, bm,
    };
  });
  return { domain: [0, 1], candles: [], scenes };
}

function renderOverlay(o: Over) {
  switch (o.k) {
    case 'line':
      return (
        <g>
          <line x1={o.x1 ?? L} x2={o.x2 ?? R} y1={o.y} y2={o.y} stroke={o.color || MINT} strokeWidth={o.w ?? 1.3} strokeDasharray={o.dash} strokeLinecap="round" />
          {o.label && (
            <text x={o.lx ?? R - 3} y={Math.min(BOT - 2, Math.max(TOP + 7, o.y - 5))} textAnchor={o.anchor ?? 'end'} fill={o.lc || o.color || MINT} fontSize={8} fontWeight={700} paintOrder="stroke" stroke="#0A1522" strokeWidth={3} strokeLinejoin="round" dominantBaseline="middle">
              {o.label}
            </text>
          )}
        </g>
      );
    case 'zone':
      return (
        <g>
          <rect x={o.x} y={o.y} width={Math.max(0, o.w)} height={Math.max(0, o.h)} rx={o.rx ?? 3} fill={o.fill || MINT} fillOpacity={o.op ?? 0.16} stroke={o.stroke} strokeOpacity={o.stroke ? 0.7 : undefined} strokeWidth={o.stroke ? 1 : undefined} strokeDasharray={o.dash} />
          {o.label && (
            <text x={o.x + 6} y={o.y + Math.min(11, Math.max(8, o.h / 2))} textAnchor="start" fill={o.lc || o.stroke || MINT} fontSize={8} fontWeight={700} paintOrder="stroke" stroke="#0A1522" strokeWidth={3} strokeLinejoin="round" dominantBaseline="middle">
              {o.label}
            </text>
          )}
        </g>
      );
    case 'text':
      return (
        <text x={o.x} y={o.y} textAnchor={o.anchor ?? 'start'} fill={o.color || '#E2E8F0'} fontSize={o.size ?? 9} fontWeight={o.weight ?? 500} dominantBaseline="middle">
          {o.t}
        </text>
      );
    case 'pill': {
      const w = Math.max(30, o.t.length * 5.2 + 12), x = o.anchor === 'middle' ? o.x - w / 2 : o.anchor === 'end' ? o.x - w : o.x;
      return (
        <g>
          <rect x={x} y={o.y - 7} width={w} height={15} rx={4} fill={o.fill} />
          <text x={x + w / 2} y={o.y + 0.5} textAnchor="middle" fill={o.color || '#0A1522'} fontSize={8} fontWeight={800} dominantBaseline="middle">{o.t}</text>
        </g>
      );
    }
    case 'marker': {
      const col = o.color || MINT, x = o.x, lx = o.x + (o.dx ?? 0);
      if (o.dir === 'down') {
        return (
          <g>
            <polygon points={`${x},${o.y - 13} ${x - 4.5},${o.y - 5} ${x + 4.5},${o.y - 5}`} fill={col} />
            <text x={lx} y={Math.max(TOP + 6, o.y - 20)} textAnchor="middle" fill={col} fontSize={8} fontWeight={800} paintOrder="stroke" stroke="#0A1522" strokeWidth={3} strokeLinejoin="round" dominantBaseline="middle">{o.label}</text>
          </g>
        );
      }
      return (
        <g>
          <polygon points={`${x},${o.y + 13} ${x - 4.5},${o.y + 5} ${x + 4.5},${o.y + 5}`} fill={col} />
          <text x={lx} y={Math.min(BOT - 4, o.y + 21)} textAnchor="middle" fill={col} fontSize={8} fontWeight={800} paintOrder="stroke" stroke="#0A1522" strokeWidth={3} strokeLinejoin="round" dominantBaseline="middle">{o.label}</text>
        </g>
      );
    }
    case 'band':
      return (
        <g>
          <rect x={o.x} y={o.y} width={o.w} height={o.h} rx={4} fill={o.fill} fillOpacity={o.active ? 0.92 : 0.14} />
          {o.label && <text x={o.x + o.w / 2} y={o.y + o.h / 2 + 0.5} textAnchor="middle" fill={o.active ? '#0A1522' : SLATE} fontSize={8} fontWeight={700} dominantBaseline="middle">{o.label}</text>}
        </g>
      );
    case 'bar':
      return <rect x={o.x} y={o.y} width={Math.max(0, o.w)} height={o.h} rx={o.rx ?? 4} fill={o.fill} />;
    default:
      return null;
  }
}

function CandleShape({ c, x, Y, bw }: { c: Candle; x: number; Y: (p: number) => number; bw: number }) {
  const bull = c.c >= c.o, col = bull ? GREEN : RED, yO = Y(c.o), yC = Y(c.c);
  const top = Math.min(yO, yC), h = Math.max(1.8, Math.abs(yC - yO));
  return (
    <g>
      <line x1={x} x2={x} y1={Y(c.h)} y2={Y(c.l)} stroke={col} strokeWidth={1.15} strokeLinecap="round" />
      <rect x={x - bw / 2} y={top} width={bw} height={h} rx={0.75} fill={col} stroke={col} strokeWidth={0.8} />
    </g>
  );
}

function ChartSvg({ def, scene }: { def: Def; scene: Scene }) {
  const Y = mkY(def.domain[0], def.domain[1]), total = def.candles.length, vis = def.candles.slice(0, scene.visible);
  const bw = total ? Math.max(5, Math.min(18, (PW / total) * 0.52)) : 0;
  const hi = new Set(scene.hi || []);
  const yTicks = Array.from({ length: 5 }, (_, i) => def.domain[1] - ((def.domain[1] - def.domain[0]) * i) / 4);
  const current = vis[vis.length - 1];
  const currentColor = current ? (current.c >= current.o ? GREEN : RED) : MINT;
  const xTicks = total ? Array.from({ length: 5 }, (_, i) => {
    const index = Math.round(((total - 1) * i) / 4);
    return { x: cx(index, total), label: i === 4 ? 'Latest' : `Bar ${index + 1}` };
  }) : [];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full max-w-full select-none" role="img" aria-label="Animated trading chart">
      <rect width={W} height={H} fill="#0A1522" />
      <rect x={L} y={TOP} width={PW} height={PH} fill="#0B1118" />
      {def.candles.length > 0 && yTicks.map((tick, i) => {
        const y = Y(tick);
        return (
          <g key={`y-${i}`}>
            <line x1={L} x2={R} y1={y} y2={y} stroke="#34404C" strokeOpacity={i === 4 ? 0.7 : 0.55} strokeDasharray="1 4" />
            <text x={R + 7} y={y} fill="#8994A3" fontSize={8.5} fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" dominantBaseline="middle">{tick.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</text>
          </g>
        );
      })}
      {Array.from({ length: 6 }, (_, i) => {
        const x = L + (PW * i) / 5;
        return <line key={`x-${i}`} x1={x} x2={x} y1={TOP} y2={BOT} stroke="#34404C" strokeOpacity={0.48} strokeDasharray="1 4" />;
      })}
      <line x1={R + 2} x2={R + 2} y1={TOP} y2={BOT} stroke="#34404C" strokeOpacity={0.75} />
      <line x1={L} x2={W - 5} y1={198} y2={198} stroke="#34404C" strokeOpacity={0.7} />
      {vis.map((_, i) => hi.has(i) ? <rect key={`hi-${i}`} x={cx(i, total) - bw} y={TOP + 1} width={bw * 2} height={PH - 2} rx={3} fill={MINT} fillOpacity={0.08} /> : null)}
      {scene.over.filter(o => o.k === 'zone' || o.k === 'band').map((o, i) => <React.Fragment key={`under-${i}`}>{renderOverlay(o)}</React.Fragment>)}
      {def.lineView ? (
        <>
          <polyline points={vis.map((c, i) => `${cx(i, total)},${Y(c.c)}`).join(' ')} fill="none" stroke={MINT} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {vis.map((c, i) => <circle key={i} cx={cx(i, total)} cy={Y(c.c)} r={2.7} fill="#0E1B2A" stroke={MINT} strokeWidth={1.6} />)}
        </>
      ) : (
        vis.map((c, i) => <CandleShape key={i} c={c} x={cx(i, total)} Y={Y} bw={bw} />)
      )}
      {current && (
        <g>
          <line x1={L} x2={R} y1={Y(current.c)} y2={Y(current.c)} stroke={currentColor} strokeOpacity={0.55} strokeDasharray="3 3" />
          <rect x={R + 4} y={Y(current.c) - 7} width={W - R - 9} height={14} rx={2} fill={currentColor} />
          <text x={R + 7} y={Y(current.c)} fill="#FFFFFF" fontSize={7.5} fontWeight={700} fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" dominantBaseline="middle">{current.c.toFixed(2)}</text>
        </g>
      )}
      {scene.over.filter(o => o.k !== 'zone' && o.k !== 'band').map((o, i) => <React.Fragment key={`over-${i}`}>{renderOverlay(o)}</React.Fragment>)}
      {current && (
        <text x={L} y={13} fill="#8994A3" fontSize={8} fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace">
          <tspan fill="#CBD5E1">O {current.o.toFixed(2)}</tspan>
          <tspan dx={8} fill="#CBD5E1">H {current.h.toFixed(2)}</tspan>
          <tspan dx={8} fill="#CBD5E1">L {current.l.toFixed(2)}</tspan>
          <tspan dx={8} fill={currentColor}>C {current.c.toFixed(2)}</tspan>
        </text>
      )}
      {xTicks.map((tick, i) => (
        <text key={`xt-${i}`} x={tick.x} y={216} textAnchor={i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'} fill="#8994A3" fontSize={8} fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace">{tick.label}</text>
      ))}
    </svg>
  );
}

const MODES: Partial<Record<AnimationKey, { key: ModeKey; label: string }[]>> = {
  msnr: [{ key: 'candle', label: 'Candle' }, { key: 'line', label: 'Line' }],
  sbr_rbs: [{ key: 'rbs', label: 'RBS' }, { key: 'sbr', label: 'SBR' }],
  qm: [{ key: 'buy', label: 'QM Buy' }, { key: 'sell', label: 'QM Sell' }],
};
const DEFAULT_MODE: Partial<Record<AnimationKey, ModeKey>> = { msnr: 'candle', sbr_rbs: 'rbs', qm: 'buy' };

function buildDef(animation: AnimationKey, mode: ModeKey): Def {
  switch (animation) {
    case 'sessions': return buildSessions();
    case 'structure': return buildStructure();
    case 'fvg': return buildFvg();
    case 'ifvg': return buildIfvg();
    case 'msnr': return buildMsnr(mode);
    case 'sbr_rbs': return buildSbrRbs(mode);
    case 'qm': return buildQm(mode);
    case 'rr': return buildRr();
  }
}

export default function ChartAnimation({ animation, lang }: { animation: AnimationKey; lang: NoteLang }) {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [mode, setMode] = useState<ModeKey>(() => DEFAULT_MODE[animation] || 'default');
  const modes = MODES[animation];
  const def = buildDef(animation, mode);
  const total = def.scenes.length;
  const safeStep = Math.min(step, total - 1);
  const scene = def.scenes[safeStep];
  const colorKey = animation === 'rr'
    ? [
      { label: lang === 'BM' ? 'Risiko' : 'Risk', color: RED },
      { label: lang === 'BM' ? 'Ganjaran' : 'Reward', color: MINT },
      { label: lang === 'BM' ? 'Pulang modal' : 'Breakeven', color: AMBER },
    ]
    : [
      { label: lang === 'BM' ? 'Bullish / TP' : 'Bullish / TP', color: GREEN },
      { label: lang === 'BM' ? 'Bearish / SL' : 'Bearish / SL', color: RED },
      { label: lang === 'BM' ? 'Entry / zon' : 'Entry / zone', color: MINT },
      { label: lang === 'BM' ? 'Liquidity' : 'Liquidity', color: BLUE },
      { label: lang === 'BM' ? 'Aras penting' : 'Key level', color: AMBER },
      { label: lang === 'BM' ? 'Sesi / reversal' : 'Session / reversal', color: VIOLET },
    ];

  useEffect(() => {
    setMode(DEFAULT_MODE[animation] || 'default');
    setStep(0);
    setPlaying(false);
  }, [animation]);

  useEffect(() => {
    if (!playing) return;
    if (safeStep >= total - 1) { setPlaying(false); return; }
    const id = window.setTimeout(() => setStep(s => Math.min(s + 1, total - 1)), 3300);
    return () => window.clearTimeout(id);
  }, [playing, safeStep, total]);

  const togglePlay = () => {
    if (playing) { setPlaying(false); return; }
    if (safeStep >= total - 1) setStep(0);
    setPlaying(true);
  };
  const go = (delta: number) => { setPlaying(false); setStep(Math.max(0, Math.min(total - 1, safeStep + delta))); };
  const restart = () => { setPlaying(false); setStep(0); };
  const changeMode = (next: ModeKey) => { setMode(next); setStep(0); setPlaying(false); };
  const btn = 'inline-flex h-8 w-8 items-center justify-center rounded-lg border border-navyLine bg-navyCard text-slate-300 transition hover:border-mint/60 hover:text-white disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-navyLine disabled:hover:text-slate-300';

  return (
    <article className="max-w-full overflow-hidden rounded-2xl border border-navyLine bg-navyCard">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 pb-2 pt-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-mint/25 bg-mint/10 text-mint"><LineChartIcon className="h-3.5 w-3.5" /></span>
          <div className="min-w-0">
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-mint/80">{lang === 'BM' ? 'Carta interaktif · simulasi 15m' : 'Interactive chart · illustrative 15m'}</p>
            <h4 className="text-[13px] font-semibold leading-snug text-white">{ANIMATION_TITLES[animation][lang]}</h4>
          </div>
        </div>
        {modes && (
          <div className="flex rounded-lg border border-navyLine bg-navyBg p-0.5">
            {modes.map(m => (
              <button key={m.key} type="button" onClick={() => changeMode(m.key)} aria-pressed={mode === m.key} className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${mode === m.key ? 'bg-mint text-navySidebar' : 'text-slate-400 hover:text-white'}`}>{m.label}</button>
            ))}
          </div>
        )}
      </div>
      <div className="border-y border-navyLine/70 bg-[#0A1522]"><ChartSvg def={def} scene={scene} /></div>
      <div className="flex flex-wrap gap-x-3 gap-y-1.5 border-b border-navyLine/70 bg-navyBg px-3.5 py-2 text-[10px] text-slate-400 sm:px-4" aria-label={lang === 'BM' ? 'Petunjuk warna carta' : 'Chart color key'}>
        {colorKey.map(item => (
          <span key={item.label} className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />
            {item.label}
          </span>
        ))}
      </div>
      <div className="px-3.5 pb-3 pt-3 sm:px-4" aria-live="polite">
        <p className="text-[12.5px] leading-relaxed text-slate-200 sm:text-[13px]">{lang === 'BM' ? scene.bm : scene.en}</p>
      </div>
      <div className="border-t border-navyLine/70 px-3.5 py-2.5 sm:px-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={restart} className={btn} aria-label="Restart animation" title="Restart"><RotateCcw className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={() => go(-1)} disabled={safeStep === 0} className={btn} aria-label="Previous step" title="Previous step"><ChevronLeft className="h-4 w-4" /></button>
            <button type="button" onClick={togglePlay} className="inline-flex h-8 w-9 items-center justify-center rounded-lg bg-mint text-navySidebar transition hover:bg-mintDark" aria-label={playing ? 'Pause animation' : 'Play animation'} title={playing ? 'Pause' : safeStep >= total - 1 ? 'Replay' : 'Play'}>
              {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </button>
            <button type="button" onClick={() => go(1)} disabled={safeStep === total - 1} className={btn} aria-label="Next step" title="Next step"><ChevronRight className="h-4 w-4" /></button>
          </div>
          <span className="tabular-nums text-[11px] font-semibold text-slate-300">Step {safeStep + 1}/{total}</span>
        </div>
        <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-navyLine/70">
          <div className="h-full rounded-full bg-mint transition-all duration-500" style={{ width: `${((safeStep + 1) / total) * 100}%` }} />
        </div>
      </div>
    </article>
  );
}

