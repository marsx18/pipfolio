import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, ChevronDown, Image as ImageIcon, Lightbulb, Search, ShieldCheck, Sparkles } from 'lucide-react';
import type { NoteLang, TradingNote } from '../types';
import { NOTE_CATS } from './shared';
import ChartAnimation, { type AnimationKey } from './ChartAnimation';

const NOTE_ANIMATIONS: Record<string, AnimationKey[]> = {
  n4: ['structure'],
  n5: ['fvg', 'ifvg'],
  n6: ['msnr', 'sbr_rbs'],
  n7: ['qm'],
  n8: ['sessions'],
  n9: ['rr'],
};

const NOTE_VISUAL_CARDS = new Set(['n1', 'n2', 'n9', 'n11']);

function noteVisualCount(note: TradingNote): number {
  return (NOTE_ANIMATIONS[note.id]?.length || 0)
    + (note.charts?.length || 0)
    + (NOTE_VISUAL_CARDS.has(note.id) ? 1 : 0);
}

function categoryLabel(category: string, lang: NoteLang): string {
  if (lang !== 'BM') return category;
  const labels: Record<string, string> = {
    All: 'Semua',
    Curriculum: 'Kurikulum',
    'Malaysian SNR': 'SNR Malaysia',
    'Risk & Psych': 'Risiko & Psikologi',
    Personal: 'Peribadi',
  };
  return labels[category] || category;
}

function NoteVisualCard({ noteId, lang }: { noteId: string; lang: NoteLang }) {
  const bm = lang === 'BM';
  const card = 'mb-5 rounded-xl border border-navyLine bg-navySidebar/70 p-4';
  const title = 'mb-3 text-xs font-semibold uppercase tracking-wide text-mint';
  if (noteId === 'n1') {
    const stages = bm
      ? [['01', 'Asas', 'Fahami pasaran & lindungi modal'], ['02', 'Struktur', 'Baca liquidity dan aliran harga'], ['03', 'Ketepatan', 'Tunggu setup dan pengesahan'], ['04', 'Data', 'Backtest, jurnal & disiplin']]
      : [['01', 'Foundations', 'Understand markets & protect capital'], ['02', 'Structure', 'Read liquidity and price flow'], ['03', 'Precision', 'Wait for setups and confirmation'], ['04', 'Data', 'Backtest, journal & stay disciplined']];
    return (
      <section className={card} aria-label={bm ? 'Pelan pembelajaran empat tahap' : 'Four-stage learning roadmap'}>
        <h3 className={title}>{bm ? 'Pelan pembelajaran 4 tahap' : '4-stage trading roadmap'}</h3>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {stages.map(([number, name, detail]) => (
            <div key={number} className="rounded-lg border border-navyLine bg-navyBg/80 p-3">
              <span className="text-[10px] font-bold text-mint">{number}</span>
              <h4 className="mt-1 text-sm font-semibold text-white">{name}</h4>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{detail}</p>
            </div>
          ))}
        </div>
      </section>
    );
  }
  if (noteId === 'n2') {
    return (
      <section className={card} aria-label={bm ? 'Perbandingan saiz lot USD dan USC' : 'USD and USC lot-size comparison'}>
        <h3 className={title}>{bm ? 'Saiz lot & tahap margin' : 'Lot size & margin level'}</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[400px] text-left text-[11px]">
            <thead className="border-b border-navyLine text-slate-400">
              <tr><th className="pb-2 pr-3">{bm ? 'Akaun' : 'Account'}</th><th className="pb-2 px-2">1.00 lot</th><th className="pb-2 pl-2">0.01 lot</th></tr>
            </thead>
            <tbody className="divide-y divide-navyLine/70 text-slate-200">
              <tr><th className="py-2 pr-3 font-medium text-white">USD Standard</th><td className="px-2 py-2">100 oz · $100 / $1</td><td className="py-2 pl-2">1 oz · $1 / $1</td></tr>
              <tr><th className="py-2 pr-3 font-medium text-white">USC Cent</th><td className="px-2 py-2">1 oz · 100 USC / $1</td><td className="py-2 pl-2">0.01 oz · 1 USC / $1</td></tr>
            </tbody>
          </table>
        </div>
        <p className="mt-1 text-[10px] text-slate-500">{bm ? 'Pergerakan harga emas $1 · saiz kontrak berbeza mengikut broker.' : '$1 gold-price move · contract sizing can vary by broker.'}</p>
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-200">{bm ? 'Bateri tahap margin' : 'Margin-level battery'}</span>
            <span className="text-[10px] text-slate-500">{bm ? 'Lebih tinggi lebih selamat' : 'Higher is safer'}</span>
          </div>
          <div className="flex h-3 overflow-hidden rounded-full border border-navyLine bg-navyBg" role="img" aria-label={bm ? '500%+ sihat, 100% margin call, 20–50% stop out' : '500%+ healthy, 100% margin call, 20–50% stop out'}>
            <span className="w-1/5 bg-loss" /><span className="w-1/5 bg-amber-400" /><span className="w-3/5 bg-mint" />
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2 text-[10px]">
            <span className="text-loss">20–50% · Stop Out</span>
            <span className="text-center text-amber-300">100% · Margin Call</span>
            <span className="text-right text-mint">500%+ · {bm ? 'Sihat' : 'Healthy'}</span>
          </div>
        </div>
      </section>
    );
  }
  if (noteId === 'n9') {
    const rows = [['-10%', '+11.1%'], ['-25%', '+33.3%'], ['-50%', '+100%'], ['-80%', '+400%']];
    return (
      <section className={card} aria-label={bm ? 'Rujukan pemulihan drawdown' : 'Drawdown recovery quick reference'}>
        <h3 className={title}>{bm ? 'Pemulihan drawdown' : 'Drawdown recovery quick reference'}</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {rows.map(([loss, recovery]) => (
            <div key={loss} className="rounded-lg border border-navyLine bg-navyBg/80 p-3 text-center">
              <div className="text-[10px] font-medium text-loss">{loss}</div>
              <div className="my-0.5 text-[10px] text-slate-500">→</div>
              <div className="text-lg font-bold tabular text-mint">{recovery}</div>
              <div className="text-[10px] text-slate-500">{bm ? 'untuk pulih' : 'to recover'}</div>
            </div>
          ))}
        </div>
      </section>
    );
  }
  if (noteId === 'n11') {
    const bands = bm
      ? [['<1.0', 'Rugi', 'bg-loss/15 text-loss'], ['1.2–1.5', 'Menguntungkan', 'bg-emerald-500/15 text-emerald-300'], ['>1.8', 'Sangat kukuh', 'bg-mint/15 text-mint']]
      : [['<1.0', 'Losing', 'bg-loss/15 text-loss'], ['1.2–1.5', 'Profitable', 'bg-emerald-500/15 text-emerald-300'], ['>1.8', 'Very strong', 'bg-mint/15 text-mint']];
    return (
      <section className={card} aria-label={bm ? 'Tolok profit factor' : 'Profit Factor gauge'}>
        <h3 className={title}>{bm ? 'Tolok Profit Factor' : 'Profit Factor gauge'}</h3>
        <div className="flex items-center gap-1.5" role="img" aria-label={bm ? 'Bawah 1.0 rugi, 1.2 hingga 1.5 menguntungkan, melebihi 1.8 sangat kukuh' : 'Below 1.0 losing, 1.2 to 1.5 profitable, above 1.8 very strong'}>
          <span className="h-2.5 flex-1 rounded-l-full bg-loss" />
          <span className="h-2.5 flex-1 bg-emerald-400" />
          <span className="h-2.5 flex-1 rounded-r-full bg-mint" />
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {bands.map(([range, label, colors]) => (
            <div key={range} className={`rounded-lg px-2 py-2 text-center ${colors}`}>
              <div className="text-sm font-bold tabular">{range}</div>
              <div className="mt-0.5 text-[10px]">{label}</div>
            </div>
          ))}
        </div>
      </section>
    );
  }
  return null;
}

type CalloutKind = 'rule' | 'example' | 'tip';
function calloutKind(line: string): CalloutKind | null {
  const s = line.trim().toLowerCase();
  if (/^(golden rule|peraturan emas|important mindset shift|anjakan minda penting|beginner safety rule|peraturan selamat beginner)\b/.test(s)) return 'rule';
  if (/^(your signature|setup a\+|realistic xauusd example|contoh sebenar|putting it together|rantaian lengkapnya)\b/.test(s)) return 'example';
  if (/^(remember|ingat|beginner tip|tip|nota|note)\s*:/.test(s)) return 'tip';
  return null;
}

const CALLOUTS: Record<CalloutKind, { box: string; icon: string; Icon: React.ComponentType<{ className?: string }> }> = {
  rule: { box: 'border-mint/20 border-l-mint bg-mint/5', icon: 'text-mint', Icon: ShieldCheck },
  example: { box: 'border-info/20 border-l-info bg-info/5', icon: 'text-info', Icon: Sparkles },
  tip: { box: 'border-amber-300/20 border-l-amber-300 bg-amber-300/5', icon: 'text-amber-300', Icon: Lightbulb },
};

function renderProse(text: string): React.ReactNode {
  const parts = text.split(' → ');
  return parts.map((part, i) => {
    const m = i === 0 ? part.match(/^([^:]{2,42}):\s+(.+)$/) : null;
    return (
      <React.Fragment key={i}>
        {i > 0 && <span className="mx-1 font-semibold text-mint">→</span>}
        {m ? <><strong className="font-semibold text-slate-50">{m[1]}:</strong> {m[2]}</> : part}
      </React.Fragment>
    );
  });
}

function renderBulletText(text: string): React.ReactNode {
  const parts = text.split(' → ');
  if (parts.length > 1) {
    return parts.map((part, i) => {
      const m = i === 0 ? part.match(/^([^:]{2,64}):\s*(.+)$/) : null;
      return (
        <React.Fragment key={i}>
          {i > 0 && <span className="mx-1 font-semibold text-mint">→</span>}
          {m ? <><strong className="font-semibold text-slate-50">{m[1]}:</strong> {m[2]}</> : <>{part}</>}
        </React.Fragment>
      );
    });
  }
  const m = text.match(/^([^:]{2,64}):\s+(.+)$/);
  return m ? <><strong className="font-semibold text-slate-50">{m[1]}:</strong> {m[2]}</> : text;
}

function renderFormattedBody(text: string) {
  const lines = String(text || '').split('\n');
  const blocks: React.ReactNode[] = [];
  let bullets: string[] = [];

  const flushBullets = (key: string) => {
    if (!bullets.length) return;
    blocks.push(
      <ul key={key} className="my-3.5 space-y-2.5 pl-4 marker:text-mint">
        {bullets.map((b, i) => {
          const [first, ...rest] = b.split('\n');
          return (
            <li key={i} className="break-words pl-1 text-sm leading-7 text-slate-300 sm:text-[15px]">
                {renderBulletText(first)}
                {rest.map((r, j) => <span key={j} className="mt-1.5 block border-l border-navyLine pl-3 text-slate-400">{renderBulletText(r)}</span>)}
            </li>
          );
        })}
      </ul>
    );
    bullets = [];
  };

  lines.forEach((raw, idx) => {
    const line = raw.trim();
    if (!line) { flushBullets(`b-${idx}`); return; }
    if (raw.startsWith('  ') && bullets.length) { bullets[bullets.length - 1] += `\n${line}`; return; }
    if (line.startsWith('- ')) { bullets.push(line.slice(2)); return; }
    flushBullets(`b-${idx}`);
    const isQmHeading = line === 'What Is a Quasimodo (QM / QML)?' || line === 'Apa Itu Quasimodo (QM / QML)?';
    const isHeading = isQmHeading || (line.length < 90 && !/[.!?]$/.test(line) && /^[A-Z0-9]/.test(line) && !line.includes('→') && !line.includes('=') && !line.includes('÷') && line.split(/\s+/).length <= 11);
    if (isHeading) {
      blocks.push(
        <h3 key={`h-${idx}`} className="mb-2.5 mt-7 flex items-center gap-2 text-[14px] font-semibold tracking-tight text-mint sm:text-[15px]">
          <span className="h-3.5 w-1 shrink-0 rounded-full bg-mint/80" />{line}
        </h3>
      );
      return;
    }
    const kind = calloutKind(line);
    if (kind) {
      const c = CALLOUTS[kind];
      blocks.push(
        <div key={`c-${idx}`} className={`my-4 flex gap-2.5 rounded-xl border border-l-2 px-3.5 py-3 text-[13px] leading-7 text-slate-200 sm:text-[13.5px] ${c.box}`}>
          <c.Icon className={`mt-1 h-4 w-4 shrink-0 ${c.icon}`} />
          <p className="min-w-0 break-words">{renderProse(line)}</p>
        </div>
      );
      return;
    }
    blocks.push(
      <p key={`p-${idx}`} className="my-3.5 break-words text-sm leading-7 text-slate-300 sm:text-[15px]">
        {renderProse(line)}
      </p>
    );
  });
  flushBullets('end');
  return blocks;
}

interface NotesProps {
  allNotes: TradingNote[];
  noteCat: string;
  setNoteCat: (cat: string) => void;
  noteSearch: string;
  setNoteSearch: (q: string) => void;
  selectedNoteId: string;
  setSelectedNoteId: (id: string) => void;
  nLang: NoteLang;
  onChangeLang: (lang: NoteLang) => void;
  onNewNote: () => void;
  onEditNote: (note: TradingNote) => void;
  onDeleteNote: (note: TradingNote) => void;
}

export default function Notes({
  allNotes, noteCat, setNoteCat, noteSearch, setNoteSearch, selectedNoteId, setSelectedNoteId,
  nLang, onChangeLang, onNewNote, onEditNote, onDeleteNote,
}: NotesProps) {
  const noteReaderRef = useRef<HTMLDivElement>(null);
  const noteListRef = useRef<HTMLDivElement>(null);
  const [noteListHasMore, setNoteListHasMore] = useState(false);

  const filteredNotes = allNotes.filter(n => {
    if (noteCat !== 'All' && n.category !== noteCat) return false;
    const q = noteSearch.trim().toLowerCase();
    if (q && !(n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q) || (n.title_bm || '').toLowerCase().includes(q) || (n.body_bm || '').toLowerCase().includes(q))) return false;
    return true;
  });
  const activeNote = allNotes.find(n => n.id === selectedNoteId) || filteredNotes[0] || null;
  const animations = activeNote ? (NOTE_ANIMATIONS[activeNote.id] || []) : [];
  const bodyText = activeNote ? (nLang === 'BM' && activeNote.body_bm ? activeNote.body_bm : activeNote.body) : '';

  useEffect(() => {
    const list = noteListRef.current;
    if (!list) return;
    const updateIndicator = () => setNoteListHasMore(list.scrollHeight - list.clientHeight - list.scrollTop > 1);
    updateIndicator();
    list.addEventListener('scroll', updateIndicator, { passive: true });
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateIndicator) : null;
    observer?.observe(list);
    return () => {
      list.removeEventListener('scroll', updateIndicator);
      observer?.disconnect();
    };
  }, [filteredNotes.length]);

  const scrollToReader = () => {
    if (window.innerWidth < 1024) {
      setTimeout(() => noteReaderRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 40);
    }
  };

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={noteSearch} onChange={e => setNoteSearch(e.target.value)} placeholder={nLang === 'BM' ? 'Cari nota (USC, IFVG, SBR, RBS, QM, NFP)...' : 'Search notes (USC, IFVG, SBR, RBS, QM, NFP)...'} className="w-full rounded-xl border border-navyLine bg-navyCard py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-mint/60 focus:outline-none focus:ring-2 focus:ring-mint/20" />
        </div>
        <button onClick={onNewNote} className="rounded-xl bg-mint px-3.5 py-2.5 text-xs font-semibold text-navySidebar transition hover:bg-mintDark">+ New Note</button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {NOTE_CATS.map(c => (
            <button key={c} onClick={() => setNoteCat(c)} aria-pressed={noteCat === c} className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${noteCat === c ? 'border-mint bg-mint/15 text-mint' : 'border-navyLine bg-navyCard text-slate-400 hover:text-slate-200'}`}>{categoryLabel(c, nLang)}</button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="relative min-w-0 lg:col-span-4">
        <div ref={noteListRef} className="min-w-0 space-y-2 pr-1 scroll-mt-20 lg:max-h-[760px] lg:overflow-y-auto">
          {filteredNotes.length === 0 && (
            <div className="rounded-xl border border-dashed border-navyLine p-4 text-center text-xs text-slate-400">{nLang === 'BM' ? 'Tiada nota sepadan dengan carian anda.' : 'No notes match your search.'}</div>
          )}
          {filteredNotes.map(n => {
            const active = activeNote?.id === n.id;
            const count = noteVisualCount(n);
            return (
              <button key={n.id} onClick={() => { setSelectedNoteId(n.id); scrollToReader(); }} aria-current={active ? 'true' : undefined} className={`w-full rounded-xl border p-3 text-left transition ${active ? 'border-mint bg-mint/10 shadow-[0_0_0_1px_rgba(82,209,184,0.12)]' : 'border-navyLine bg-navyCard hover:border-slate-500/60 hover:bg-navyHover'}`}>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${active ? 'bg-mint/15 text-mint' : 'bg-navyBg text-mint/90'}`}>{categoryLabel(n.category, nLang)}</span>
                  {count > 0 && <span className="flex items-center gap-1 text-[10px] text-slate-400"><ImageIcon className="h-3 w-3 text-mint" />{count}</span>}
                </div>
                <div className={`text-[13px] font-semibold leading-snug ${active ? 'text-white' : 'text-slate-200'}`}>{nLang === 'BM' && n.title_bm ? n.title_bm : n.title}</div>
              </button>
            );
          })}
        </div>
        {noteListHasMore && <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-10 hidden h-8 bg-gradient-to-t from-navyBg/90 to-transparent lg:block" />}
        </div>

        <div ref={noteReaderRef} className="min-w-0 scroll-mt-20 rounded-2xl border border-navyLine bg-navyCard p-4 sm:p-6 lg:col-span-8">
          {activeNote ? (
            <>
              <button type="button" onClick={() => noteListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="mb-3 inline-flex items-center gap-1 rounded-lg border border-navyLine bg-navyBg px-2.5 py-1.5 text-xs font-medium text-mint transition hover:border-mint lg:hidden">
                <ArrowUp className="h-3.5 w-3.5" /> {nLang === 'BM' ? 'Kembali ke nota' : 'Back to notes'}
              </button>
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-navyLine pb-4">
                <div className="min-w-0 flex-1 basis-[220px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md border border-mint/30 bg-mint/15 px-2 py-0.5 text-[11px] font-semibold text-mint">{categoryLabel(activeNote.category, nLang)}</span>
                    {activeNote.updated && <span className="text-[11px] text-slate-500">· {activeNote.updated}</span>}
                  </div>
                  <h2 className="mt-2 break-words text-lg font-bold leading-snug text-white sm:text-xl">{nLang === 'BM' && activeNote.title_bm ? activeNote.title_bm : activeNote.title}</h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex rounded-lg border border-navyLine bg-navyBg p-0.5" role="group" aria-label="Note language">
                    <button type="button" onClick={() => onChangeLang('EN')} aria-pressed={nLang === 'EN'} className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${nLang === 'EN' ? 'bg-mint text-navySidebar' : 'text-slate-400 hover:text-white'}`}>EN</button>
                    <button type="button" onClick={() => onChangeLang('BM')} aria-pressed={nLang === 'BM'} className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${nLang === 'BM' ? 'bg-mint text-navySidebar' : 'text-slate-400 hover:text-white'}`}>BM</button>
                  </div>
                  {!activeNote.isDefault && (
                    <>
                      <button onClick={() => onEditNote(activeNote)} className="rounded-lg border border-navyLine px-2.5 py-1.5 text-xs text-slate-200 transition hover:border-mint/60">Edit</button>
                      <button onClick={() => onDeleteNote(activeNote)} className="rounded-lg border border-navyLine px-2.5 py-1.5 text-xs text-loss transition hover:border-loss/60">Delete</button>
                    </>
                  )}
                </div>
              </div>

              <NoteVisualCard noteId={activeNote.id} lang={nLang} />

              {animations.length > 0 && (
                <div className="mb-5 space-y-3">
                  {animations.map(anim => <ChartAnimation key={`${activeNote.id}-${anim}`} animation={anim} lang={nLang} />)}
                </div>
              )}

              {activeNote.charts && activeNote.charts.length > 0 && (
                <details key={activeNote.id} open={animations.length === 0} className="group mb-5 rounded-xl border border-navyLine bg-navyBg/50">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-semibold text-slate-300 transition hover:text-white [&::-webkit-details-marker]:hidden">
                    <span className="flex items-center gap-2"><ImageIcon className="h-3.5 w-3.5 text-mint" />{nLang === 'BM' ? 'Lihat rajah statik' : 'View static diagram'}<span className="text-[10px] font-normal text-slate-500">({activeNote.charts.length})</span></span>
                    <ChevronDown className="h-4 w-4 text-slate-400 transition group-open:rotate-180" />
                  </summary>
                  <div className="space-y-3 border-t border-navyLine px-3 py-3.5">
                    {activeNote.charts.map((ch, idx) => (
                      <figure key={`${activeNote.id}-${ch.src}`} className="rounded-xl border border-navyLine bg-navySidebar p-2.5 sm:p-3">
                        <img key={`${activeNote.id}-${idx}`} src={ch.src} alt={nLang === 'BM' && ch.caption_bm ? ch.caption_bm : ch.caption} loading="lazy" className="h-auto w-full rounded-lg bg-white p-1.5" />
                        <figcaption className="mt-2 px-1 pb-1 text-center text-[11px] font-medium leading-relaxed text-slate-300">{nLang === 'BM' && ch.caption_bm ? ch.caption_bm : ch.caption}</figcaption>
                      </figure>
                    ))}
                  </div>
                </details>
              )}

              <div>{renderFormattedBody(bodyText)}</div>
            </>
          ) : (
            <div className="text-sm text-slate-400">{nLang === 'BM' ? 'Pilih nota untuk dibaca.' : 'Select a note to read.'}</div>
          )}
        </div>
      </div>
    </div>
  );
}

