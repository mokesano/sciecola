import React from 'react';
import { Globe2 } from 'lucide-react';

/*
 * Pemilih kelompok negara: Global + blok (G7, G20, OECD, EU, BRICS, ASEAN, APEC) + lima benua.
 * groups: [{ id, kind: 'bloc'|'continent', count }] dari API (jumlah entitas yang tercatat).
 * Baris benua hanya tampil bila API mengirim kelompok benua (/leaderboard memilih benua lewat hero).
 */
const GroupFilter = ({ groups, value, onChange, allCount, labels, fmt }) => {
  const blocs = groups.filter((g) => g.kind === 'bloc');
  const continents = groups.filter((g) => g.kind === 'continent');
  const chip = (id, label, count, title) => {
    const on = value === id;
    return (
      <button key={id || 'all'} type="button" onClick={() => onChange(id)} aria-pressed={on} title={title}
        disabled={id !== '' && count === 0}
        className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
          on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'}`}>
        {id === '' && <Globe2 className="h-3.5 w-3.5" />}
        {label}
        <span className={`font-mono text-[11px] ${on ? 'text-slate-300' : 'text-slate-400'}`}>{fmt(count)}</span>
      </button>
    );
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 w-full font-mono text-[10px] uppercase tracking-[0.16em] text-slate-400 sm:w-auto">{labels.blocs}</span>
        {chip('', labels.all, allCount)}
        {blocs.map((g) => chip(g.id, labels.name(g.id), g.count, labels.desc(g.id)))}
      </div>
      {continents.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 w-full font-mono text-[10px] uppercase tracking-[0.16em] text-slate-400 sm:w-auto">{labels.continents}</span>
          {continents.map((g) => chip(g.id, labels.name(g.id), g.count, labels.desc(g.id)))}
        </div>
      )}
    </div>
  );
};

export default GroupFilter;