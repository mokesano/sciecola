import React, { useState } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Sector } from 'recharts';
import { SDG_COLORS } from '../collaboration/NetworkCanvas';

/*
 * Cincin SDG untuk hero halaman detail jurnal (/journals/:issn), Recharts PieChart.
 *
 *  - satu ruas = satu SDG; panjang ruas ∝ jumlah artikel jurnal yang dipetakan ke SDG itu
 *    (satu artikel bisa membawa lebih dari satu SDG, jadi ruas dibandingkan satu sama lain,
 *    bukan dengan total artikel)
 *  - cincin dalam (tipis) = bagian artikel jurnal yang sudah dipetakan ke SDG mana pun
 *  - ruas tumbuh berurutan saat muncul; sorot ruas → ruas menonjol, pusat menampilkan SDG,
 *    jumlah artikel, dan persentase artikel; klik ruas → onSelect(sdg)
 *  - 17 tanda di tepi luar = 17 SDG; tanda SDG yang ada pada jurnal menyala
 */

/**
 * Recharts PieChart: cincin luar = pangsa tiap SDG (juring terpilih menonjol), cincin dalam tipis =
 * bagian artikel yang sudah dipetakan, 17 tanda = Pie 17 juring sama besar (menyala bila SDG ada).
 */
const SdgRing = ({ items, totalArticles, mappedArticles, labels, onSelect, className = '' }) => {
  const [hover, setHover] = useState(null);
  const anim = !(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const mappedShare = totalArticles > 0 ? mappedArticles / totalArticles : 0;
  const present = new Set(items.map((it) => it.sdg));
  const h = hover != null ? items.find((s) => s.sdg === hover) : null;
  const ticks = Array.from({ length: 17 }, (_, k) => ({ sdg: k + 1, one: 1 }));
  const mapped = [{ k: 'm', v: Math.max(0, Math.min(1, mappedShare)) }, { k: 'r', v: Math.max(0, 1 - mappedShare) }];

  return (
    <div className={`relative ${className}`}>
      <div className="h-full w-full" role="img" aria-label={labels.aria}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            {/* 17 tanda SDG di tepi luar */}
            <Pie data={ticks} dataKey="one" startAngle={90} endAngle={-270} innerRadius="88%" outerRadius="93%" paddingAngle={14} stroke="none" isAnimationActive={false}>
              {ticks.map((t) => <Cell key={t.sdg} fill={present.has(t.sdg) ? SDG_COLORS[t.sdg] : 'rgba(148,163,184,0.35)'} fillOpacity={hover != null && hover !== t.sdg ? 0.35 : 1} />)}
            </Pie>
            {/* ruas SDG */}
            <Pie data={items} dataKey="count" nameKey="sdg" startAngle={90} endAngle={-270} innerRadius="61%" outerRadius="83%"
              paddingAngle={items.length > 1 ? 1.4 : 0} stroke="none" isAnimationActive={anim}
              onMouseEnter={(d) => setHover((d.payload ?? d).sdg)} onMouseLeave={() => setHover(null)} onClick={(d) => onSelect?.((d.payload ?? d).sdg)}
              shape={(p) => {
                const lit = hover === p.payload.sdg;
                return <Sector {...p} outerRadius={p.outerRadius + (lit ? 6 : 0)} innerRadius={p.innerRadius - (lit ? 2 : 0)}
                  fill={SDG_COLORS[p.payload.sdg] ?? '#64748b'} fillOpacity={hover != null && !lit ? 0.4 : 1} cursor="pointer" />;
              }} />
            {/* cincin dalam: bagian artikel yang sudah dipetakan */}
            <Pie data={mapped} dataKey="v" startAngle={90} endAngle={-270} innerRadius="52%" outerRadius="54%" stroke="none" isAnimationActive={anim}>
              <Cell fill="#2dd4bf" />
              <Cell fill="rgba(148,163,184,0.15)" />
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </div>

      {/* pusat */}
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        {h ? (
          <>
            <span className="rounded-md px-2 py-0.5 font-mono text-[12px] font-bold text-white" style={{ backgroundColor: SDG_COLORS[h.sdg] }}>SDG {h.sdg}</span>
            <span className="mt-2 font-mono text-[40px] font-semibold leading-none text-white">{h.count.toLocaleString()}</span>
            <span className="mt-1 text-[13px] text-slate-400">{labels.articles}</span>
            <span className="mt-1 font-mono text-[12px] text-teal-300">{labels.share(h)}</span>
          </>
        ) : (
          <>
            <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">{labels.center_kicker}</span>
            <span className="mt-2 font-mono text-[44px] font-semibold leading-none text-white">{totalArticles.toLocaleString()}</span>
            <span className="mt-1 text-[13px] text-slate-400">{labels.articles}</span>
            <span className="mt-2 font-mono text-[12px] text-teal-300">{labels.mapped(Math.round(mappedShare * 100))}</span>
          </>
        )}
      </div>
    </div>
  );
};

export default SdgRing;