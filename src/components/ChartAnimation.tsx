import React, { useEffect, useRef, useState } from 'react';
import { LineChart as LineChartIcon, Maximize2, Pause, Play, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import type { NoteLang } from '../types';

export type AnimationKey = 'sessions' | 'structure' | 'fvg' | 'ifvg' | 'msnr' | 'sbr_rbs' | 'qm' | 'rr';

export const ANIMATION_TITLES: Record<AnimationKey, Record<NoteLang, string>> = {
  sessions: { EN: 'Trading Sessions & Killzones (MYT)', BM: 'Sesi Trading & Killzone (MYT)' },
  structure: { EN: 'Market Structure · BOS vs CHoCH / MSS', BM: 'Struktur Pasaran · BOS vs CHoCH / MSS' },
  fvg: { EN: 'Fair Value Gap (FVG)', BM: 'Jurang Nilai Saksama (FVG)' },
  ifvg: { EN: 'Inverse Fair Value Gap (IFVG)', BM: 'IFVG (Pembalikan)' },
  msnr: { EN: 'Malaysian SNR · A-Level, V-Level & OCL', BM: 'Malaysian SNR · Aras A, Aras V & OCL' },
  sbr_rbs: { EN: 'SBR & RBS · Role Reversal', BM: 'SBR & RBS · Pertukaran Peranan' },
  qm: { EN: 'Quasimodo (QM) · Buy & Sell', BM: 'Quasimodo (QM) · Beli & Jual' },
  rr: { EN: 'Risk-to-Reward & Breakeven Win Rate', BM: 'Risk-to-Reward & Kadar Menang Pulang Modal' },
};

const W = 440, H = 292, L = 16, R = 378, TOP = 34, BOT = 222, PW = R - L, PH = BOT - TOP;
const MINT = '#52D1B8', GREEN = '#4ADE80', RED = '#F87171', BLUE = '#60A5FA', AMBER = '#FBBF24', VIOLET = '#A78BFA', SLATE = '#94A3B8';

type Anchor = 'start' | 'middle' | 'end';
interface Candle { o: number; h: number; l: number; c: number }
type Over =
  | { k: 'line'; y: number; x1?: number; x2?: number; color?: string; dash?: string; w?: number; label?: string; lx?: number; anchor?: Anchor; lc?: string; labelDy?: number }
  | { k: 'zone'; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; dash?: string; rx?: number; op?: number; label?: string; lc?: string; lx?: number; anchor?: Anchor; labelY?: number }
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

function localizeOverlayLabel(label: string, lang: NoteLang): string {
  if (lang !== 'BM') return label;
  const exact: Record<string, string> = {
    BUY: 'BELI',
    SELL: 'JUAL',
    'QML retest': 'Uji semula QML',
    'Fresh retest': 'Uji semula Fresh',
    'BREAKEVEN WIN RATE': 'KADAR MENANG PULANG MODAL',
    'NY expansion': 'Lonjakan NY',
  };
  if (exact[label]) return exact[label];
  if (label.startsWith('Breakeven = ')) return `Pulang modal = ${label.slice('Breakeven = '.length)}`;
  const pace = label.match(/^Breakeven pace: 1 win per (\d+) loss(?:es)?$/);
  if (pace) return `Kadar pulang modal: 1 kemenangan bagi setiap ${pace[1]} kerugian`;
  if (label.startsWith('Risk ')) return `Risiko ${label.slice(5)}`;
  if (label.startsWith('Reward ')) return `Ganjaran ${label.slice(7)}`;
  if (label.startsWith('Buy entry ')) return `Entry beli ${label.slice(10)}`;
  if (label.startsWith('Sell entry ')) return `Entry jual ${label.slice(11)}`;
  return label;
}

function buildSessions(): Def {
  const candles: Candle[] = [
    { o: 2634, c: 2635.5, h: 2636.5, l: 2633.2 }, { o: 2635.5, c: 2633.8, h: 2636.2, l: 2633 }, { o: 2633.8, c: 2635.8, h: 2636.8, l: 2633.4 },
    { o: 2635.8, c: 2634.4, h: 2636.6, l: 2633.7 }, { o: 2634.4, c: 2635, h: 2635.8, l: 2633.9 },
    { o: 2635, c: 2632.2, h: 2635.6, l: 2631.4 }, { o: 2632.2, c: 2639, h: 2639.8, l: 2631.8 }, { o: 2639, c: 2644, h: 2645, l: 2638 },
    { o: 2644, c: 2642, h: 2645.5, l: 2640.5 }, { o: 2642, c: 2646, h: 2647, l: 2641.5 },
    { o: 2646, c: 2650, h: 2651, l: 2645 }, { o: 2650, c: 2655, h: 2656, l: 2649 }, { o: 2655, c: 2652, h: 2656.5, l: 2651 },     { o: 2652, c: 2654, h: 2655, l: 2650.5 }, { o: 2654, c: 2657, h: 2658, l: 2653 }, { o: 2657, c: 2655, h: 2659, l: 2654 },
  ];
  const Y = mkY(2626, 2661);
  const total = candles.length, step = PW / total;
  const sx = [L + 1, L + step * 5 + 1, L + step * 10 + 1], sw = [step * 5 - 2, step * 5 - 2, step * 6 - 1];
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
      { visible: total, hi: [10, 11, 12, 13, 14, 15], over: [backdrop(2), mark(cx(12, total), Y(2656.5), 'down', 'NY expansion', VIOLET), ...bands(2)], en: 'The New York overlap (20:00–23:00 MYT) brings peak volatility and USD news, so wait for confirmation instead of chasing candles.', bm: 'Pertindihan New York (20:00–23:00 MYT) membawa volatility kemuncak dan berita USD, jadi tunggu pengesahan daripada mengejar candle.' },
    ],
  };
}

function buildStructure(): Def {
  const candles: Candle[] = [
    { o: 2630, c: 2633, h: 2634, l: 2629 }, { o: 2633, c: 2631.5, h: 2635.2, l: 2631 }, { o: 2631.5, c: 2636, h: 2637, l: 2631 },
    { o: 2636, c: 2634.5, h: 2637.5, l: 2633.5 }, { o: 2634.5, c: 2640, h: 2640.8, l: 2634 }, { o: 2640, c: 2642, h: 2643.5, l: 2639 },
    { o: 2642, c: 2638.5, h: 2642.2, l: 2637.8 }, { o: 2638.5, c: 2644.5, h: 2645.5, l: 2638 }, { o: 2644.5, c: 2641.5, h: 2645, l: 2640.5 },
    { o: 2641.5, c: 2636.5, h: 2642, l: 2635.6 }, { o: 2636.5, c: 2632.4, h: 2637.2, l: 2631.8 },
  ];
  const Y = mkY(2628, 2650), n = candles.length;
  return {
    domain: [2628, 2650], candles, scenes: [
      { visible: 4, hi: [1, 2, 3], over: [mark(cx(2, n), Y(2637), 'down', 'HH'), mark(cx(3, n), Y(2633.5), 'up', 'HL', GREEN)], en: 'In an uptrend, Gold climbs like stairs: each Higher High (HH) is followed by a Higher Low (HL).', bm: 'Dalam uptrend, Gold naik macam tangga: setiap Higher High (HH) diikuti Higher Low (HL).' },
      { visible: 6, hi: [4], over: [line(Y(2637), { color: GREEN, label: 'BOS · body close above HH' }), mark(cx(5, n), Y(2643.5), 'down', 'new HH')], en: 'A Break of Structure (BOS) is a full candle body closing above the last HH, telling you buyers are still in control.', bm: 'Break of Structure (BOS) ialah badan candle tutup penuh di atas HH terakhir, tanda pembeli masih mengawal pasaran.' },
      { visible: 8, hi: [7], over: [line(Y(2637.8), { color: BLUE, dash: '3 3', label: 'Protected HL' }), line(Y(2643.5), { color: GREEN, label: 'BOS · trend continues' }), mark(cx(7, n), Y(2645.5), 'down', 'HH')], en: 'As long as each pullback holds above the protected HL and bodies keep closing above prior highs, the uptrend continues.', bm: 'Selagi setiap pullback kekal di atas HL yang dilindungi dan badan candle tutup di atas high sebelumnya, uptrend diteruskan.' },
      { visible: n, hi: [9, 10], over: [line(Y(2637.8), { color: RED }), text(L + 5, TOP + 18, 'CHoCH / MSS · body close below HL', { color: RED, size: 8, weight: 800 })], en: 'When a candle body closes below the protected Higher Low instead, it prints a CHoCH / MSS, the first warning that sellers are taking over.', bm: 'Bila badan candle tutup di bawah Higher Low yang dilindungi, ia cetuskan CHoCH / MSS, amaran awal penjual mula mengambil alih.' },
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
      { visible: n, hi: [5], over: [gap({ fill: MINT, stroke: MINT, op: 0.12, label: 'Bullish FVG' }), line(Y(2637), { color: MINT, label: 'Entry 2637 · CE', labelDy: -12 }), line(Y(2633), { color: RED, label: 'SL 2633', lc: RED, labelDy: 12 }), line(Y(2649.5), { color: GREEN, label: 'TP 2649.5 · 1:3', lc: GREEN, labelDy: -12 }), pill(cx(5, n) + 22, Y(2645), 'BUY', MINT)], en: 'After the retest holds, buyers enter near CE with a stop below the gap and target the next high for roughly 1:3 reward.', bm: 'Selepas retest kekal, pembeli masuk dekat CE dengan SL bawah gap dan target high seterusnya untuk ganjaran kira-kira 1:3.' },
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
      { visible: n, hi: [7], over: [gap({ fill: MINT, stroke: MINT, op: 0.13, label: 'Bullish IFVG · support', lx: L + 8, labelY: TOP + 14 }), line(Y(2639.5), { color: MINT, label: 'Entry 2639.5', lx: R - 4, anchor: 'end', labelDy: -12 }), line(Y(2636.2), { color: RED, label: 'SL 2636.2', lc: RED, lx: R - 4, anchor: 'end', labelDy: 12 }), line(Y(2647.5), { color: GREEN, label: 'TP 2647.5', lc: GREEN, labelDy: -12 }), pill(cx(8, n) + 18, Y(2644.5), 'BUY', MINT), mark(cx(7, n), Y(2637), 'up', 'Retest', MINT, -18)], en: 'Price pulls back into the flipped zone for a buy entry, with a stop below the sweep and a target at the next high.', bm: 'Harga pullback ke zon yang bertukar peranan untuk entry buy, dengan SL bawah sweep dan target di high seterusnya.' },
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
  const ocl = line(Y(2644.15), { color: VIOLET, dash: '3 3', label: 'OCL · close 2644 → open 2644.3', lc: VIOLET, labelDy: -12 });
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
      { visible: n, hi: [9, 10], over: [line(Y(entry), { color: AMBER, label: `${buy ? 'Buy' : 'Sell'} entry ${entry.toFixed(1)}`, lc: AMBER }), line(Y(sl), { color: RED, label: `SL ${sl.toFixed(1)}`, lc: RED }), line(Y(tp), { color: GREEN, label: `TP ${tp.toFixed(1)}`, lc: GREEN }), pill(cx(10, n) + 18, TOP + 18, buy ? 'BUY' : 'SELL', buy ? MINT : RED), mark(cx(9, n), Y(f(2643.5)), buy ? 'up' : 'down', 'QML retest', buy ? MINT : AMBER, -12)], en: buy ? 'Buy the QML retest with a stop below the Head and a target at the new high for a strong reward-to-risk trade.' : 'Sell the QML retest with a stop above the Head and a target at the new low for a strong reward-to-risk trade.', bm: buy ? 'Buy semasa retest QML dengan SL bawah Head dan TP di high baharu untuk trade reward-to-risk yang kukuh.' : 'Sell semasa retest QML dengan SL di atas Head dan TP di low baharu untuk trade reward-to-risk yang kukuh.' },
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
        bar(60, 139, 240, 8, '#334155', 4), bar(60, 139, 240 * (pct / 50), 8, MINT, 4),
        text(60, 158, '0%', { color: SLATE, size: 8, anchor: 'start' }), text(300, 158, '50%', { color: SLATE, size: 8, anchor: 'end' }),
        text(180, 181, `Breakeven = 1 ÷ (1 + ${r}) = ${pctStr}`, { color: '#CBD5E1', size: 9.5, anchor: 'middle' }),
        text(180, 198, `Breakeven pace: 1 win per ${r} ${r === 1 ? 'loss' : 'losses'}`, { color: '#94A3B8', size: 8.5, anchor: 'middle' }),
      ], en, bm,
    };
  });
  return { domain: [0, 1], candles: [], scenes };
}

function renderOverlay(o: Over, lang: NoteLang) {
  switch (o.k) {
    case 'line':
      return (
        <g>
          <line x1={o.x1 ?? L} x2={o.x2 ?? R} y1={o.y} y2={o.y} stroke={o.color || MINT} strokeWidth={o.w ?? 1.3} strokeDasharray={o.dash} strokeLinecap="round" />
          {o.label && (
            <text x={o.lx ?? R - 3} y={Math.min(BOT - 2, Math.max(TOP + 7, o.y + (o.labelDy ?? -5)))} textAnchor={o.anchor ?? 'end'} fill={o.lc || o.color || MINT} fontSize={8} fontWeight={700} paintOrder="stroke" stroke="#0A1522" strokeWidth={3.5} strokeLinejoin="round" dominantBaseline="middle">
              {localizeOverlayLabel(o.label, lang)}
            </text>
          )}
        </g>
      );
    case 'zone':
      return (
        <g>
          <rect x={o.x} y={o.y} width={Math.max(0, o.w)} height={Math.max(0, o.h)} rx={o.rx ?? 3} fill={o.fill || MINT} fillOpacity={o.op ?? 0.16} stroke={o.stroke} strokeOpacity={o.stroke ? 0.7 : undefined} strokeWidth={o.stroke ? 1 : undefined} strokeDasharray={o.dash} />
          {o.label && (
            <text x={o.lx ?? o.x + 6} y={o.labelY ?? (o.y + Math.min(11, Math.max(8, o.h / 2)))} textAnchor={o.anchor ?? 'start'} fill={o.lc || o.stroke || MINT} fontSize={8} fontWeight={700} paintOrder="stroke" stroke="#0A1522" strokeWidth={3.5} strokeLinejoin="round" dominantBaseline="middle">
              {localizeOverlayLabel(o.label, lang)}
            </text>
          )}
        </g>
      );
    case 'text':
      return (
        <text x={o.x} y={o.y} textAnchor={o.anchor ?? 'start'} fill={o.color || '#E2E8F0'} fontSize={o.size ?? 9} fontWeight={o.weight ?? 500} dominantBaseline="middle">
          {localizeOverlayLabel(o.t, lang)}
        </text>
      );
    case 'pill': {
      const label = localizeOverlayLabel(o.t, lang);
      const w = Math.max(30, label.length * 5.2 + 12), x = o.anchor === 'middle' ? o.x - w / 2 : o.anchor === 'end' ? o.x - w : o.x;
      return (
        <g>
          <rect x={x} y={o.y - 7} width={w} height={15} rx={4} fill={o.fill} />
          <text x={x + w / 2} y={o.y + 0.5} textAnchor="middle" fill={o.color || '#0A1522'} fontSize={8} fontWeight={800} dominantBaseline="middle">{label}</text>
        </g>
      );
    }
    case 'marker': {
      const col = o.color || MINT, x = o.x, lx = o.x + (o.dx ?? 0);
      const label = o.label ? localizeOverlayLabel(o.label, lang) : '';
      if (o.dir === 'down') {
        return (
          <g>
            <polygon points={`${x},${o.y - 13} ${x - 4.5},${o.y - 5} ${x + 4.5},${o.y - 5}`} fill={col} />
            <text x={lx} y={Math.max(TOP + 6, o.y - 20)} textAnchor="middle" fill={col} fontSize={8} fontWeight={800} paintOrder="stroke" stroke="#0A1522" strokeWidth={3.5} strokeLinejoin="round" dominantBaseline="middle">{label}</text>
          </g>
        );
      }
      return (
        <g>
          <polygon points={`${x},${o.y + 13} ${x - 4.5},${o.y + 5} ${x + 4.5},${o.y + 5}`} fill={col} />
          <text x={lx} y={Math.min(BOT - 4, o.y + 21)} textAnchor="middle" fill={col} fontSize={8} fontWeight={800} paintOrder="stroke" stroke="#0A1522" strokeWidth={3.5} strokeLinejoin="round" dominantBaseline="middle">{label}</text>
        </g>
      );
    }
    case 'band':
      return (
        <g>
          <rect x={o.x} y={o.y} width={o.w} height={o.h} rx={4} fill={o.fill} fillOpacity={o.active ? 0.96 : 0.82} stroke="#0A1522" strokeOpacity={0.75} strokeWidth={1} />
          {o.label && <text x={o.x + o.w / 2} y={o.y + o.h / 2 + 0.5} textAnchor="middle" fill={o.active ? '#0A1522' : '#F8FAFC'} fontSize={8.5} fontWeight={800} textRendering="geometricPrecision" paintOrder="stroke" stroke="#0A1522" strokeWidth={2} dominantBaseline="middle">{o.label}</text>}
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

function formCandle(candle: Candle, progress: number, index: number): Candle {
  const p = Math.max(0, Math.min(1, progress));
  const wave = Math.sin(p * Math.PI * 4 + index * 1.7) * 0.07 * Math.sin(Math.PI * p);
  const closeProgress = Math.max(0, Math.min(1, p + wave));
  const close = candle.o + (candle.c - candle.o) * closeProgress;
  const wickMotion = Math.abs(Math.sin(p * Math.PI * 3 + index)) * (candle.h - candle.l) * 0.12 * Math.sin(Math.PI * p);
  const high = Math.max(candle.o, close, Math.min(candle.h, candle.o + (candle.h - candle.o) * p + wickMotion));
  const low = Math.min(candle.o, close, Math.max(candle.l, candle.o + (candle.l - candle.o) * p - wickMotion));
  return { o: candle.o, c: close, h: high, l: low };
}

function ChartSvg({
  def, scene, sceneIndex, candleProgress, zoom, panX, lang, onZoomChange, onPanChange, onResetView,
}: {
  def: Def;
  scene: Scene;
  sceneIndex: number;
  candleProgress: number;
  zoom: number;
  panX: number;
  lang: NoteLang;
  onZoomChange: (zoom: number) => void;
  onPanChange: (panX: number) => void;
  onResetView: () => void;
}) {
  const Y = mkY(def.domain[0], def.domain[1]), total = def.candles.length;
  const completeCount = Math.min(total, Math.floor(candleProgress));
  const formingProgress = candleProgress - completeCount;
  const vis = def.candles.slice(0, completeCount);
  if (formingProgress > 0 && completeCount < total) {
    vis.push(formCandle(def.candles[completeCount], formingProgress, completeCount));
  }
  const bw = total ? Math.max(5, Math.min(18, (PW / total) * 0.52)) : 0;
  const hi = new Set(scene.hi || []);
  const yTicks = Array.from({ length: 5 }, (_, i) => def.domain[1] - ((def.domain[1] - def.domain[0]) * i) / 4);
  const current = vis[vis.length - 1];
  const currentColor = current ? (current.c >= current.o ? GREEN : RED) : MINT;
  const drag = useRef<{ pointerId: number; startX: number; panX: number } | null>(null);
  const [crosshair, setCrosshair] = useState<{ index: number; x: number; y: number } | null>(null);
  const clipId = `chart-plot-${React.useId().replace(/:/g, '')}`;
  useEffect(() => setCrosshair(null), [sceneIndex]);
  const clampPan = (value: number, scale = zoom) => {
    const limit = Math.abs(scale - 1) * PW / 2;
    return Math.max(-limit, Math.min(limit, value));
  };
  const setZoom = (value: number) => {
    const next = Math.max(0.75, Math.min(3, value));
    onZoomChange(next);
    onPanChange(clampPan(panX, next));
  };
  const handleWheel = (event: React.WheelEvent<SVGSVGElement>) => {
    if (!total) return;
    event.preventDefault();
    setZoom(zoom * (event.deltaY < 0 ? 1.12 : 0.89));
  };
  const handlePointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0 || zoom === 1 || !total) return;
    setCrosshair(null);
    drag.current = { pointerId: event.pointerId, startX: event.clientX, panX };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const scale = W / event.currentTarget.getBoundingClientRect().width;
    if (drag.current && drag.current.pointerId === event.pointerId) {
      onPanChange(clampPan(drag.current.panX + (event.clientX - drag.current.startX) * scale));
      return;
    }
    if (!total) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) * (W / rect.width);
    const y = (event.clientY - rect.top) * (H / rect.height);
    if (x < L || x > R || y < TOP || y > BOT) { setCrosshair(null); return; }
    const dataX = (x - (L + R) / 2 - panX) / zoom + (L + R) / 2;
    const index = Math.max(0, Math.min(vis.length - 1, Math.floor(((dataX - L) / PW) * total)));
    setCrosshair({ index, x: cx(index, total), y });
  };
  const handlePointerUp = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!drag.current || drag.current.pointerId !== event.pointerId) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const handlePointerLeave = () => { if (!drag.current) setCrosshair(null); };
  const plotTransform = `translate(${(L + R) / 2 + panX} 0) scale(${zoom} 1) translate(${-(L + R) / 2} 0)`;
  const hoverCandle = crosshair ? vis[crosshair.index] : undefined;
  const readout = hoverCandle || current;
  const crosshairPrice = crosshair ? Math.max(def.domain[0], Math.min(def.domain[1], def.domain[1] - ((crosshair.y - TOP) / PH) * (def.domain[1] - def.domain[0]))) : 0;
  const priceColor = readout ? (readout.c >= readout.o ? GREEN : RED) : MINT;
  return (
    <div className="overflow-hidden bg-[#0A1522]">
      <div className="flex items-center justify-between border-b border-slate-700/70 bg-[#0E1B2A] px-3 py-1.5 text-[10px] text-slate-300">
        <span>{def.candles.length ? `${zoom.toFixed(1)}× · ${def.lineView ? 'Line' : 'Candles'} · 15m` : (lang === 'BM' ? 'Risiko-ganjaran' : 'Risk-to-reward')}</span>
        <div className="flex items-center gap-1">
          {total > 0 && <>
            <button type="button" onClick={() => setZoom(zoom * 0.85)} disabled={zoom <= 0.75} aria-label={lang === 'BM' ? 'Zum keluar' : 'Zoom out'} title={lang === 'BM' ? 'Zum keluar' : 'Zoom out'} className="rounded p-1 text-slate-300 hover:bg-slate-700 disabled:opacity-40"><ZoomOut className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={() => setZoom(zoom * 1.18)} disabled={zoom >= 3} aria-label={lang === 'BM' ? 'Zum masuk' : 'Zoom in'} title={lang === 'BM' ? 'Zum masuk' : 'Zoom in'} className="rounded p-1 text-slate-300 hover:bg-slate-700 disabled:opacity-40"><ZoomIn className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={onResetView} aria-label={lang === 'BM' ? 'Reset paparan carta' : 'Reset chart view'} title={lang === 'BM' ? 'Reset paparan' : 'Reset chart view'} className="rounded p-1 text-slate-300 hover:bg-slate-700"><Maximize2 className="h-3.5 w-3.5" /></button>
          </>}
        </div>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className={`block h-auto w-full max-w-full select-none ${zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'}`}
        role="img"
        aria-label={lang === 'BM' ? 'Carta simulasi interaktif. Skrol untuk zum dan seret untuk gerak.' : 'Interactive illustrative trading chart. Scroll to zoom and drag to pan.'}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        style={{ touchAction: 'pan-y' }}
      >
        <defs>
          <clipPath id={clipId}><rect x={L} y={TOP} width={PW} height={PH} /></clipPath>
        </defs>
        <rect width={W} height={H} fill="#0A1522" />
        {readout && (
          <text x={L} y={16} fill="#94A3B8" fontSize={9} fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace">
            <tspan fill="#CBD5E1">O {readout.o.toFixed(2)}</tspan>
            <tspan dx={10} fill="#CBD5E1">H {readout.h.toFixed(2)}</tspan>
            <tspan dx={10} fill="#CBD5E1">L {readout.l.toFixed(2)}</tspan>
            <tspan dx={10} fill={priceColor}>C {readout.c.toFixed(2)}</tspan>
          </text>
        )}
        {def.candles.length > 0 && yTicks.map((tick, i) => {
          const y = Y(tick);
          return (
            <g key={`y-${i}`}>
              <text x={R + 7} y={y} fill="#94A3B8" fontSize={9} fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" dominantBaseline="middle">{tick.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</text>
            </g>
          );
        })}
        <line x1={R + 2} x2={R + 2} y1={TOP} y2={BOT} stroke="#475569" strokeOpacity={0.9} />
        <line x1={L} x2={W - 5} y1={250} y2={250} stroke="#475569" strokeOpacity={0.9} />
        <g clipPath={`url(#${clipId})`} transform={plotTransform}>
          <rect x={L} y={TOP} width={PW} height={PH} fill="#0E1B2A" />
          {yTicks.map((tick, i) => <line key={`y-grid-${i}`} x1={L} x2={R} y1={Y(tick)} y2={Y(tick)} stroke="#334155" strokeOpacity={i === 4 ? 0.9 : 0.7} strokeDasharray="1 4" />)}
          {Array.from({ length: 7 }, (_, i) => {
            const x = L + (PW * i) / 6;
            return <line key={`x-${i}`} x1={x} x2={x} y1={TOP} y2={BOT} stroke="#334155" strokeOpacity={0.7} strokeDasharray="1 4" />;
          })}
          {vis.map((_, i) => hi.has(i) ? <rect key={`hi-${i}`} x={cx(i, total) - bw} y={TOP + 1} width={bw * 2} height={PH - 2} rx={3} fill={MINT} fillOpacity={0.12} /> : null)}
          {scene.over.filter(o => o.k === 'zone').map((o, i) => <React.Fragment key={`under-${i}`}>{renderOverlay(o, lang)}</React.Fragment>)}
          {def.lineView ? (
            <>
              <polyline points={vis.map((c, i) => `${cx(i, total)},${Y(c.c)}`).join(' ')} fill="none" stroke={MINT} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {vis.map((c, i) => <circle key={i} cx={cx(i, total)} cy={Y(c.c)} r={2.7} fill="#0E1B2A" stroke={MINT} strokeWidth={1.6} />)}
            </>
          ) : (
            vis.map((c, i) => <CandleShape key={i} c={c} x={cx(i, total)} Y={Y} bw={bw} />)
          )}
          {current && <line x1={L} x2={R} y1={Y(current.c)} y2={Y(current.c)} stroke={currentColor} strokeOpacity={0.55} strokeDasharray="3 3" />}
          {scene.over.filter(o => o.k !== 'zone' && o.k !== 'band').map((o, i) => <React.Fragment key={`over-${i}`}>{renderOverlay(o, lang)}</React.Fragment>)}
          {scene.over.filter(o => o.k === 'band').map((o, i) => <React.Fragment key={`band-${i}`}>{renderOverlay(o, lang)}</React.Fragment>)}
          {crosshair && <line x1={crosshair.x} x2={crosshair.x} y1={TOP} y2={BOT} stroke="#475569" strokeOpacity={0.75} strokeDasharray="2 3" pointerEvents="none" />}
        </g>
        {crosshair && <line x1={L} x2={R} y1={crosshair.y} y2={crosshair.y} stroke="#475569" strokeOpacity={0.75} strokeDasharray="2 3" pointerEvents="none" />}
        {current && (
          <g>
            <rect x={R + 4} y={Y(current.c) - 8} width={W - R - 9} height={16} rx={2} fill={currentColor} />
            <text x={R + 7} y={Y(current.c)} fill="#FFFFFF" fontSize={8} fontWeight={700} fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" dominantBaseline="middle">{current.c.toFixed(2)}</text>
          </g>
        )}
        {crosshair && <g pointerEvents="none">
          <circle cx={crosshair.x} cy={crosshair.y} r={3.5} fill="#FFFFFF" stroke="#334155" strokeWidth={1.2} />
          <rect x={R + 4} y={crosshair.y - 8} width={W - R - 9} height={16} rx={2} fill="#475569" />
          <text x={R + 7} y={crosshair.y} fill="#FFFFFF" fontSize={8} fontWeight={700} fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" dominantBaseline="middle">{crosshairPrice.toFixed(2)}</text>
        </g>}
        <text x={L} y={271} fill="#94A3B8" fontSize={8} fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace">{def.candles.length === 0 ? (lang === 'BM' ? 'Risiko' : 'Risk') : lang === 'BM' ? 'Awal' : 'Earlier'}</text>
        <text x={R} y={271} textAnchor="end" fill="#94A3B8" fontSize={8} fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace">{def.candles.length === 0 ? (lang === 'BM' ? 'Ganjaran' : 'Reward') : lang === 'BM' ? 'Terkini' : 'Latest'}</text>
      </svg>
    </div>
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
  const [playhead, setPlayhead] = useState(100);
  const [playing, setPlaying] = useState(false);
  const [mode, setMode] = useState<ModeKey>(() => DEFAULT_MODE[animation] || 'default');
  const [zoom, setZoom] = useState(0.9);
  const [panX, setPanX] = useState(0);
  const modes = MODES[animation];
  const def = buildDef(animation, mode);
  const total = def.scenes.length;
  const scenePosition = (playhead / 100) * (total - 1);
  const safeStep = Math.min(Math.floor(scenePosition), total - 1);
  const scene = def.scenes[safeStep];
  const progressWithinScene = scenePosition - safeStep;
  const startVisible = safeStep === 0 ? 0 : def.scenes[safeStep - 1].visible;
  const candleProgress = def.candles.length
    ? Math.max(0, startVisible + (scene.visible - startVisible) * progressWithinScene)
    : 0;
  const caption = lang === 'BM' ? scene.bm : scene.en;
  const replayLabel = animation === 'rr'
    ? (lang === 'BM' ? 'Carta nisbah R:R · kadar pulang modal' : 'Risk-to-reward ratio chart · breakeven rate')
    : (lang === 'BM' ? 'Carta replay · simulasi 15m' : 'Chart replay · illustrative 15m');
  const colorKey = animation === 'rr'
    ? [
      { label: lang === 'BM' ? 'Risiko' : 'Risk', color: RED },
      { label: lang === 'BM' ? 'Ganjaran' : 'Reward', color: MINT },
      { label: lang === 'BM' ? 'Pulang modal' : 'Breakeven', color: AMBER },
    ]
    : [
      { label: lang === 'BM' ? 'Naik / TP' : 'Bullish / TP', color: GREEN },
      { label: lang === 'BM' ? 'Turun / SL' : 'Bearish / SL', color: RED },
      { label: lang === 'BM' ? 'Entry / zon' : 'Entry / zone', color: MINT },
      { label: lang === 'BM' ? 'Kecairan' : 'Liquidity', color: BLUE },
      { label: lang === 'BM' ? 'Aras utama' : 'Key level', color: AMBER },
      { label: lang === 'BM' ? 'Sesi / pembalikan' : 'Session / reversal', color: VIOLET },
    ];

  useEffect(() => {
    setMode(DEFAULT_MODE[animation] || 'default');
    setPlayhead(100);
    setPlaying(false);
    setZoom(0.9);
    setPanX(0);
  }, [animation]);

  useEffect(() => {
    if (!playing) return;
    const durationMs = 18000;
    const startedAt = performance.now() - (playhead / 100) * durationMs;
    let frameId = 0;
    const animate = (now: number) => {
      const progress = Math.min(100, ((now - startedAt) / durationMs) * 100);
      setPlayhead(progress);
      if (progress >= 100) {
        setPlaying(false);
        return;
      }
      frameId = window.requestAnimationFrame(animate);
    };
    frameId = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(frameId);
  }, [playing]);

  const togglePlay = () => {
    if (playing) { setPlaying(false); return; }
    if (playhead >= 100) setPlayhead(0);
    setPlaying(true);
  };
  const restart = () => { setPlaying(false); setPlayhead(0); };
  const changeMode = (next: ModeKey) => { setMode(next); setPlayhead(100); setPlaying(false); };

  return (
    <article className="max-w-full overflow-hidden rounded-2xl border border-navyLine bg-navyCard">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 pb-2 pt-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-mint/25 bg-mint/10 text-mint"><LineChartIcon className="h-3.5 w-3.5" /></span>
          <div className="min-w-0">
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-mint/80">{replayLabel}</p>
            <h4 className="text-[13px] font-semibold leading-snug text-white">{ANIMATION_TITLES[animation][lang]}</h4>
          </div>
        </div>
        {modes && (
          <div className="flex rounded-lg border border-navyLine bg-navyBg p-0.5">
            {modes.map(m => (
              <button key={m.key} type="button" onClick={() => changeMode(m.key)} aria-pressed={mode === m.key} className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${mode === m.key ? 'bg-mint text-navySidebar' : 'text-slate-400 hover:text-white'}`}>{lang === 'BM' ? ({ default: 'Default', candle: 'Lilin', line: 'Garisan', rbs: 'RBS', sbr: 'SBR', buy: 'QM Beli', sell: 'QM Jual' } as Record<ModeKey, string>)[m.key] : m.label}</button>
            ))}
          </div>
        )}
      </div>
      <div className="border-y border-navyLine bg-[#0A1522]">
        <ChartSvg
          def={def}
          scene={scene}
          sceneIndex={safeStep}
          candleProgress={candleProgress}
          zoom={zoom}
          panX={panX}
          lang={lang}
          onZoomChange={setZoom}
          onPanChange={setPanX}
          onResetView={() => { setZoom(0.9); setPanX(0); }}
        />
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1.5 border-b border-navyLine bg-[#0E1B2A] px-3.5 py-2 text-[10px] text-slate-300 sm:px-4" aria-label={lang === 'BM' ? 'Petunjuk warna carta' : 'Chart color key'}>
        {colorKey.map(item => (
          <span key={item.label} className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />
            {item.label}
          </span>
        ))}
      </div>
      <div className="px-3.5 pb-3 pt-3 sm:px-4">
        <p className="text-[12.5px] leading-relaxed text-slate-200 sm:text-[13px]" aria-live="polite">{caption}</p>
      </div>
      <div className="border-t border-navyLine/70 px-3.5 py-3 sm:px-4">
        <label className="sr-only" htmlFor={`replay-${animation}`}>{lang === 'BM' ? 'Seret untuk replay carta' : 'Scrub chart replay'}</label>
        <input
          id={`replay-${animation}`}
          type="range"
          min="0"
          max="100"
          step="0.5"
          value={playhead}
          onChange={event => { setPlaying(false); setPlayhead(Number(event.target.value)); }}
          aria-valuetext={caption}
          className="h-5 w-full cursor-ew-resize accent-[#089981]"
        />
        <div className="mt-1 flex items-center justify-between gap-3">
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" onClick={togglePlay} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-mint px-3 text-xs font-semibold text-navySidebar transition hover:bg-mintDark" aria-label={playing ? 'Pause replay' : 'Play replay'}>
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing ? (lang === 'BM' ? 'Jeda' : 'Pause') : (lang === 'BM' ? 'Main' : 'Play')}
            </button>
            <button type="button" onClick={restart} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-navyLine bg-navyCard text-slate-300 transition hover:border-mint/60 hover:text-white" aria-label={lang === 'BM' ? 'Mula semula replay' : 'Restart replay'} title={lang === 'BM' ? 'Mula semula' : 'Restart'}>
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
          <span className="min-w-0 truncate text-right text-[10px] text-slate-500">{lang === 'BM' ? 'Seret bar untuk cari bahagian' : 'Drag the bar to seek'}</span>
        </div>
      </div>
    </article>
  );
}

