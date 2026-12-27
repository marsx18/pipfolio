import React, { useRef } from 'react';
import { ArrowUp, ChevronDown, Clock, Image as ImageIcon, Lightbulb, Search, ShieldCheck, Sparkles } from 'lucide-react';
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

function animationsForNote(note: TradingNote): AnimationKey[] {
  if (NOTE_ANIMATIONS[note.id]) return NOTE_ANIMATIONS[note.id];
  const hay = `${note.title} ${note.body}`.toLowerCase();
  const found: AnimationKey[] = [];
  if (/quasimodo|\bqm\b/.test(hay)) found.push('qm');
  if (/ifvg|inverse fair value/.test(hay)) found.push('ifvg');
  if (/fvg|fair value gap/.test(hay)) found.push('fvg');
  if (/sbr|rbs/.test(hay)) found.push('sbr_rbs');
  if (/malaysian snr|msnr/.test(hay)) found.push('msnr');
  if (/market structure|\bbos\b|choch/.test(hay)) found.push('structure');
  if (/session|killzone/.test(hay)) found.push('sessions');
  if (/risk-to-reward|risk to reward|breakeven win|r:r/.test(hay)) found.push('rr');
  return found.slice(0, 2);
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
  let seenText = false;

  const flushBullets = (key: string) => {
    if (!bullets.length) return;
    blocks.push(
      <ul key={key} className="my-3.5 space-y-2">
        {bullets.map((b, i) => {
          const [first, ...rest] = b.split('\n');
          return (
            <li key={i} className="flex gap-2.5 rounded-lg border border-navyLine/45 bg-navyBg/35 px-3 py-2 text-[13px] leading-6 text-slate-300 sm:text-[13.5px] sm:leading-7">
              <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-mint/80" />
              <span className="min-w-0 break-words">
                {renderBulletText(first)}
                {rest.map((r, j) => <span key={j} className="mt-1.5 block border-l border-navyLine pl-2.5 text-slate-400">{renderBulletText(r)}</span>)}
              </span>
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
    const isHeading = line.length < 90 && !/[.!?]$/.test(line) && /^[A-Z0-9]/.test(line) && !line.includes('→') && !line.includes('=') && !line.includes('÷') && line.split(/\s+/).length <= 11;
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
    const lead = !seenText;
    seenText = true;
    blocks.push(
      <p key={`p-${idx}`} className={lead ? 'my-3 break-words text-[14px] leading-7 text-slate-200 sm:text-[15px]' : 'my-3 break-words text-[13px] leading-7 text-slate-300 sm:text-[13.5px]'}>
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

  const filteredNotes = allNotes.filter(n => {
    if (noteCat !== 'All' && n.category !== noteCat) return false;
    const q = noteSearch.trim().toLowerCase();
    if (q && !(n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q) || (n.title_bm || '').toLowerCase().includes(q))) return false;
    return true;
  });
  const activeNote = allNotes.find(n => n.id === selectedNoteId) || filteredNotes[0] || null;
  const animations = activeNote ? animationsForNote(activeNote) : [];
  const bodyText = activeNote ? (nLang === 'BM' && activeNote.body_bm ? activeNote.body_bm : activeNote.body) : '';
  const minutes = Math.max(1, Math.round(bodyText.split(/\s+/).filter(Boolean).length / 200));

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
          <input value={noteSearch} onChange={e => setNoteSearch(e.target.value)} placeholder="Search notes (USC, IFVG, SBR, RBS, QM, NFP)..." className="w-full rounded-xl border border-navyLine bg-navyCard py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-mint/60 focus:outline-none focus:ring-2 focus:ring-mint/20" />
        </div>
        <button onClick={onNewNote} className="rounded-xl bg-mint px-3.5 py-2.5 text-xs font-semibold text-navySidebar transition hover:bg-mintDark">+ New Note</button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {NOTE_CATS.map(c => (
            <button key={c} onClick={() => setNoteCat(c)} aria-pressed={noteCat === c} className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${noteCat === c ? 'border-mint bg-mint/15 text-mint' : 'border-navyLine bg-navyCard text-slate-400 hover:text-slate-200'}`}>{c}</button>
          ))}
        </div>
        <span className="px-1 text-[11px] font-medium text-slate-500">{filteredNotes.length} {nLang === 'BM' ? 'nota' : filteredNotes.length === 1 ? 'note' : 'notes'}</span>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div ref={noteListRef} className="min-w-0 space-y-2 pr-1 scroll-mt-20 lg:col-span-4 lg:max-h-[760px] lg:overflow-y-auto">
          {filteredNotes.length === 0 && (
            <div className="rounded-xl border border-dashed border-navyLine p-4 text-center text-xs text-slate-400">{nLang === 'BM' ? 'Tiada nota sepadan dengan carian anda.' : 'No notes match your search.'}</div>
          )}
          {filteredNotes.map(n => {
            const active = activeNote?.id === n.id;
            return (
              <button key={n.id} onClick={() => { setSelectedNoteId(n.id); scrollToReader(); }} aria-current={active ? 'true' : undefined} className={`w-full rounded-xl border p-3 text-left transition ${active ? 'border-mint bg-mint/10 shadow-[0_0_0_1px_rgba(82,209,184,0.12)]' : 'border-navyLine bg-navyCard hover:border-slate-500/60 hover:bg-navyHover'}`}>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${active ? 'bg-mint/15 text-mint' : 'bg-navyBg text-mint/90'}`}>{n.category}</span>
                  {n.charts && n.charts.length > 0 && <span className="flex items-center gap-1 text-[10px] text-slate-400"><ImageIcon className="h-3 w-3 text-mint" />{n.charts.length}</span>}
                </div>
                <div className={`text-[13px] font-semibold leading-snug ${active ? 'text-white' : 'text-slate-200'}`}>{nLang === 'BM' && n.title_bm ? n.title_bm : n.title}</div>
              </button>
            );
          })}
        </div>

        <div ref={noteReaderRef} className="min-w-0 scroll-mt-20 rounded-2xl border border-navyLine bg-navyCard p-4 sm:p-6 lg:col-span-8">
          {activeNote ? (
            <>
              <button type="button" onClick={() => noteListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="mb-3 inline-flex items-center gap-1 rounded-lg border border-navyLine bg-navyBg px-2.5 py-1.5 text-xs font-medium text-mint transition hover:border-mint lg:hidden">
                <ArrowUp className="h-3.5 w-3.5" /> Back to notes
              </button>
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-navyLine pb-4">
                <div className="min-w-0 flex-1 basis-[220px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md border border-mint/30 bg-mint/15 px-2 py-0.5 text-[11px] font-semibold text-mint">{activeNote.category}</span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-400"><Clock className="h-3 w-3" />{minutes} {nLang === 'BM' ? 'min bacaan' : 'min read'}</span>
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

              {animations.length > 0 && (
                <div className="mb-5 space-y-3">
                  {animations.map(anim => <ChartAnimation key={`${activeNote.id}-${anim}`} animation={anim} lang={nLang} />)}
                </div>
              )}

              {activeNote.charts && activeNote.charts.length > 0 && (
                <details open={animations.length === 0} className="group mb-5 rounded-xl border border-navyLine bg-navyBg/50">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-semibold text-slate-300 transition hover:text-white [&::-webkit-details-marker]:hidden">
                    <span className="flex items-center gap-2"><ImageIcon className="h-3.5 w-3.5 text-mint" />{nLang === 'BM' ? 'Lihat rajah statik' : 'View static diagram'}<span className="text-[10px] font-normal text-slate-500">({activeNote.charts.length})</span></span>
                    <ChevronDown className="h-4 w-4 text-slate-400 transition group-open:rotate-180" />
                  </summary>
                  <div className="space-y-3 border-t border-navyLine px-3 py-3.5">
                    {activeNote.charts.map((ch, idx) => (
                      <figure key={idx} className="rounded-xl border border-navyLine bg-white p-2.5">
                        <img src={ch.src} alt={ch.caption} loading="lazy" className="h-auto w-full rounded" />
                        <figcaption className="mt-2 px-1 pb-1 text-center text-[11px] font-medium leading-relaxed text-slate-600">{ch.caption}</figcaption>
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

