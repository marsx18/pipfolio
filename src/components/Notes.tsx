import React, { useRef } from 'react';
import { Search, Image as ImageIcon } from 'lucide-react';
import type { NoteLang, TradingNote } from '../types';
import { NOTE_CATS } from './shared';

function renderFormattedBody(text: string) {
  const lines = String(text || '').split('\n');
  const blocks: React.ReactNode[] = [];
  let bullets: string[] = [];
  const flushBullets = (key: string) => {
    if (bullets.length) {
      blocks.push(
        <ul key={key} className="list-disc pl-5 space-y-1.5 my-2 text-slate-300 text-sm">
          {bullets.map((b, i) => <li key={i}>{b}</li>)}
        </ul>
      );
      bullets = [];
    }
  };
  lines.forEach((raw, idx) => {
    const line = raw.trim();
    if (!line) { flushBullets(`b-${idx}`); return; }
    if (line.startsWith('- ')) { bullets.push(line.slice(2)); return; }
    flushBullets(`b-${idx}`);
    const isHeading = line.length < 75 && !line.endsWith('.') && /^[A-Z0-9]/.test(line) && !line.includes('→') && !line.includes('=');
    blocks.push(
      isHeading
        ? <h3 key={`h-${idx}`} className="text-mint font-semibold text-sm mt-5 mb-1.5">{line}</h3>
        : <p key={`p-${idx}`} className="text-slate-300 text-sm leading-relaxed my-1.5">{line}</p>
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
  allNotes,
  noteCat,
  setNoteCat,
  noteSearch,
  setNoteSearch,
  selectedNoteId,
  setSelectedNoteId,
  nLang,
  onChangeLang,
  onNewNote,
  onEditNote,
  onDeleteNote,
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={noteSearch} onChange={e => setNoteSearch(e.target.value)} placeholder="Search notes (USC, IFVG, SBR, RBS, QM, NFP)..." className="w-full rounded-lg border border-navyLine bg-navyCard pl-9 pr-3 py-2 text-sm text-white" />
        </div>
        <button onClick={onNewNote} className="rounded-lg bg-mint px-3 py-2 text-xs font-semibold text-navySidebar hover:bg-mintDark">+ New Note</button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {NOTE_CATS.map(c => (
          <button key={c} onClick={() => setNoteCat(c)} className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${noteCat === c ? 'border-mint bg-mint/15 text-mint' : 'border-navyLine bg-navyCard text-slate-400'}`}>{c}</button>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div ref={noteListRef} className="lg:col-span-4 space-y-2 lg:max-h-[760px] lg:overflow-y-auto pr-1 scroll-mt-20">
          {filteredNotes.map(n => (
            <button key={n.id} onClick={() => {
              setSelectedNoteId(n.id);
              if (window.innerWidth < 1024) {
                setTimeout(() => noteReaderRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 40);
              }
            }} className={`w-full text-left rounded-xl border p-3 transition ${activeNote?.id === n.id ? 'border-mint bg-mint/10' : 'border-navyLine bg-navyCard hover:bg-navyHover'}`}>
              <div className="flex items-center justify-between mb-1">
                <span className="rounded bg-navyBg px-1.5 py-0.5 text-[10px] font-medium text-mint">{n.category}</span>
                {n.charts && n.charts.length > 0 && <span className="flex items-center gap-1 text-[10px] text-slate-400"><ImageIcon className="h-3 w-3 text-mint" />{n.charts.length}</span>}
              </div>
              <div className="text-sm font-semibold text-white leading-snug">{nLang === 'BM' && n.title_bm ? n.title_bm : n.title}</div>
            </button>
          ))}
        </div>
        <div ref={noteReaderRef} className="lg:col-span-8 rounded-2xl border border-navyLine bg-navyCard p-5 sm:p-6 scroll-mt-20">
          {activeNote ? (
            <>
              <button
                type="button"
                onClick={() => noteListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="lg:hidden mb-3 inline-flex items-center gap-1 rounded-lg border border-navyLine bg-navyBg px-2.5 py-1 text-xs font-medium text-mint hover:border-mint"
              >
                ↑ Back to notes
              </button>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-navyLine pb-3.5 mb-4">
                <div>
                  <span className="rounded-md bg-mint/15 border border-mint/30 px-2 py-0.5 text-[11px] font-semibold text-mint">{activeNote.category}</span>
                  <h2 className="mt-2 text-lg sm:text-xl font-bold text-white">{nLang === 'BM' && activeNote.title_bm ? activeNote.title_bm : activeNote.title}</h2>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex rounded-lg border border-navyLine bg-navyBg p-0.5">
                    <button onClick={() => onChangeLang('EN')} className={`rounded px-2.5 py-1 text-[11px] font-semibold ${nLang === 'EN' ? 'bg-mint text-navySidebar' : 'text-slate-400'}`}>EN</button>
                    <button onClick={() => onChangeLang('BM')} className={`rounded px-2.5 py-1 text-[11px] font-semibold ${nLang === 'BM' ? 'bg-mint text-navySidebar' : 'text-slate-400'}`}>BM</button>
                  </div>
                  {!activeNote.isDefault && (
                    <>
                      <button onClick={() => onEditNote(activeNote)} className="rounded-lg border border-navyLine px-2.5 py-1 text-xs">Edit</button>
                      <button onClick={() => onDeleteNote(activeNote)} className="rounded-lg border border-navyLine px-2.5 py-1 text-xs text-loss">Delete</button>
                    </>
                  )}
                </div>
              </div>
              {activeNote.charts && activeNote.charts.map((ch, idx) => (
                <figure key={idx} className="my-4 rounded-xl border border-navyLine bg-white p-3">
                  <img src={ch.src} alt={ch.caption} className="w-full h-auto rounded" />
                  <figcaption className="mt-2 text-center text-xs text-slate-600 font-medium">{ch.caption}</figcaption>
                </figure>
              ))}
              <div>{renderFormattedBody(nLang === 'BM' && activeNote.body_bm ? activeNote.body_bm : activeNote.body)}</div>
            </>
          ) : <div className="text-sm text-slate-400">Select a note to read.</div>}
        </div>
      </div>
    </div>
  );
}
