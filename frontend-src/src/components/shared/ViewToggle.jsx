import React from 'react';
import { LayoutGrid, List } from 'lucide-react';

/** Pilihan tampilan Kartu/Daftar — diletakkan sebaris dengan teks jumlah item, rata kanan. */
export default function ViewToggle({ view, setView, labels, size = 'md' }) {
  const pad = size === 'sm' ? 'px-2.5 py-1.5 text-[13px]' : 'px-3 py-2 text-[14px]';
  return (
    <div className="inline-flex shrink-0 rounded-xl border border-slate-200 bg-white p-0.5" role="radiogroup" aria-label={labels.label}>
      {[{ v: 'grid', Icon: LayoutGrid }, { v: 'list', Icon: List }].map(({ v, Icon }) => (
        <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)} title={labels[v]} aria-label={labels[v]}
          className={`inline-flex items-center gap-1.5 rounded-lg font-medium transition-colors ${pad} ${view === v ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'}`}>
          <Icon className="h-4 w-4" /><span className="hidden sm:inline">{labels[v]}</span>
        </button>
      ))}
    </div>
  );
}
