import React from 'react';
import { Link } from 'react-router';
import { Crown } from 'lucide-react';
import VerifiedBadge from '../researchers/VerifiedBadge';
import { at } from '../shared/Viz';

/*
 * Podium peringkat 1–3, dipisahkan dari tabel (tabel dimulai dari peringkat 4).
 * Susunan desktop 2 · 1 · 3 dengan alas bertingkat; di layar sempit 1 · 2 · 3 bertumpuk.
 *
 * items: [{ rank, key, title, href, verified, sub, meta, value, valueLabel, stats:[{label,value}], note }]
 */
const MEDAL = {
  1: { ring: 'ring-amber-300', chip: 'bg-gradient-to-br from-amber-300 to-amber-500 text-amber-950', bar: 'from-amber-300/90 to-amber-500/60', h: 'lg:h-[132px]' },
  2: { ring: 'ring-slate-300', chip: 'bg-gradient-to-br from-slate-200 to-slate-400 text-slate-900', bar: 'from-slate-200/90 to-slate-400/60', h: 'lg:h-[96px]' },
  3: { ring: 'ring-orange-300', chip: 'bg-gradient-to-br from-orange-300 to-orange-600 text-orange-950', bar: 'from-orange-300/90 to-orange-600/60', h: 'lg:h-[72px]' },
};


const Podium = ({ items, wide, verifiedTitle, emptyText }) => {
  if (!items.length) return <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-slate-500">{emptyText}</p>;
  const order = wide ? [items[1], items[0], items[2]].filter(Boolean) : items;
  return (
    <div className={`grid items-end gap-4 ${wide ? 'grid-cols-3' : 'grid-cols-1'}`}>
      {order.map((x, i) => {
        const m = MEDAL[x.rank];
        return (
          <div key={x.key} className="viz-fade flex flex-col" style={at((x.rank === 1 ? 0 : x.rank === 2 ? 1 : 2) * 120, 600)}>
            <article className={`relative rounded-2xl border border-slate-200 bg-white p-5 shadow-sm ring-1 ring-inset ${m.ring} ${x.rank === 1 ? 'lg:pb-7' : ''}`}>
              {x.rank === 1 && <Crown className="absolute -top-3 left-1/2 h-6 w-6 -translate-x-1/2 fill-amber-300 text-amber-500" aria-hidden="true" />}
              <div className="flex items-start gap-3">
                <span className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full font-mono text-[15px] font-bold shadow ${m.chip}`}>#{x.rank}</span>
                <div className="min-w-0 flex-1">
                  <h3 className="flex min-w-0 items-center gap-1.5 text-[17px] font-semibold leading-snug text-slate-900">
                    {x.href ? <Link to={x.href} className="truncate hover:text-indigo-700">{x.title}</Link> : <span className="truncate">{x.title}</span>}
                    <VerifiedBadge verified={x.verified} title={verifiedTitle} />
                  </h3>
                  {x.sub && <p className="mt-0.5 truncate text-[13px] text-slate-500">{x.sub}</p>}
                  {x.meta && <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400">{x.meta}</p>}
                </div>
              </div>
              <div className="mt-4 flex items-end justify-between gap-3">
                <div>
                  <p className="font-mono text-[30px] font-semibold leading-none text-slate-900">{x.value}</p>
                  <p className="mt-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">{x.valueLabel}</p>
                </div>
                {x.badge}
              </div>
              {x.stats?.length > 0 && (
                <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3">
                  {x.stats.map((s) => (
                    <div key={s.label}>
                      <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-slate-400">{s.label}</dt>
                      <dd className="font-mono text-[14px] font-semibold text-slate-800">{s.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {x.note && <div className="mt-3 border-t border-slate-100 pt-3 text-[13px] leading-snug text-slate-600">{x.note}</div>}
            </article>
            {wide && <div className={`mx-6 mt-0 rounded-b-xl bg-gradient-to-b ${m.bar} ${m.h}`} aria-hidden="true">
              <p className="pt-3 text-center font-mono text-[28px] font-bold text-white/90 drop-shadow">{x.rank}</p>
            </div>}
          </div>
        );
      })}
    </div>
  );
};

export default Podium;