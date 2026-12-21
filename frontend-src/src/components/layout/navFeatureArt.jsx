import React from 'react';

/*
 * Gambar kartu unggulan mega-menu. Ilustrasi saja (tanpa angka atau data), memakai
 * warna resmi SDG dan palet gelap indigo/cyan halaman yang sudah di-rebranding.
 * Ukuran kanvas 288×160; mengisi penuh kotak kartu.
 */
const SDG = {
  1: '#E5243B', 3: '#4C9F38', 4: '#C5192D', 5: '#FF3A21', 6: '#26BDE2', 7: '#FCC30B',
  9: '#FD6925', 11: '#FD9D24', 13: '#3F7E44', 14: '#0A97D9', 15: '#56C02B', 17: '#19486A',
};

const Backdrop = ({ id }) => (
  <>
    <defs>
      <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#1e1b4b" />
        <stop offset=".55" stopColor="#0f172a" />
        <stop offset="1" stopColor="#083344" />
      </linearGradient>
      <radialGradient id={`${id}-glow`} cx=".8" cy=".1" r=".7">
        <stop offset="0" stopColor="#6366f1" stopOpacity=".45" />
        <stop offset="1" stopColor="#6366f1" stopOpacity="0" />
      </radialGradient>
      <pattern id={`${id}-grid`} width="16" height="16" patternUnits="userSpaceOnUse">
        <path d="M16 0H0V16" fill="none" stroke="#fff" strokeOpacity=".06" />
      </pattern>
    </defs>
    <rect width="288" height="160" fill={`url(#${id}-bg)`} />
    <rect width="288" height="160" fill={`url(#${id}-grid)`} />
    <rect width="288" height="160" fill={`url(#${id}-glow)`} />
  </>
);

/** Jelajahi: kolom pencarian ORCID/Scopus/SINTA/DOI dan hasil peneliti berlabel SDG. */
export const ExploreArt = ({ className = '' }) => (
  <svg viewBox="0 0 288 160" className={className} role="img" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
    <Backdrop id="nfx" />
    {/* kolom pencarian */}
    <rect x="22" y="20" width="244" height="30" rx="15" fill="#fff" fillOpacity=".08" stroke="#fff" strokeOpacity=".16" />
    <circle cx="40" cy="35" r="5" fill="none" stroke="#67e8f9" strokeWidth="1.8" />
    <path d="m43.8 38.8 3.2 3.2" stroke="#67e8f9" strokeWidth="1.8" strokeLinecap="round" />
    <rect x="54" y="32" width="88" height="6" rx="3" fill="#fff" fillOpacity=".35" />
    <rect x="216" y="25" width="44" height="20" rx="10" fill="#6366f1" />
    <path d="m233 35 4 4 7-7" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    {/* jenis pengenal */}
    {[['ORCID', 22, 44], ['Scopus', 70, 48], ['SINTA', 122, 42], ['DOI', 168, 32]].map(([label, x, w]) => (
      <g key={label}>
        <rect x={x} y="58" width={w} height="16" rx="8" fill="#fff" fillOpacity=".06" stroke="#fff" strokeOpacity=".14" />
        <text x={x + w / 2} y="69" textAnchor="middle" fontSize="8.5" fontWeight="600" fill="#cbd5e1"
          fontFamily="ui-sans-serif, system-ui, sans-serif">{label}</text>
      </g>
    ))}
    {/* hasil */}
    {[[86, [SDG[3], SDG[6], SDG[13]], 110], [118, [SDG[4], SDG[7], SDG[9], SDG[14]], 92]].map(([y, dots, w]) => (
      <g key={y}>
        <rect x="22" y={y} width="244" height="26" rx="8" fill="#fff" fillOpacity=".05" stroke="#fff" strokeOpacity=".1" />
        <circle cx="38" cy={y + 13} r="7" fill="#818cf8" fillOpacity=".55" />
        <rect x="52" y={y + 7} width={w} height="5" rx="2.5" fill="#fff" fillOpacity=".55" />
        <rect x="52" y={y + 16} width={w * 0.6} height="4" rx="2" fill="#fff" fillOpacity=".22" />
        {dots.map((c, i) => <rect key={c} x={198 + i * 15} y={y + 7} width="12" height="12" rx="3" fill={c} />)}
      </g>
    ))}
  </svg>
);

/** Analitik: cincin sebaran 17 SDG, batang per SDG, dan garis tren. */
export const AnalyticsArt = ({ className = '' }) => {
  const ring = [SDG[1], SDG[3], SDG[4], SDG[6], SDG[7], SDG[9], SDG[11], SDG[13], SDG[14], SDG[15], SDG[17]];
  const share = [.07, .14, .11, .09, .08, .12, .07, .1, .09, .07, .06];
  const r = 34; const C = 2 * Math.PI * r;
  let acc = 0;
  const bars = [[SDG[3], 58], [SDG[4], 44], [SDG[9], 70], [SDG[13], 50], [SDG[14], 36], [SDG[7], 62], [SDG[6], 40]];
  return (
    <svg viewBox="0 0 288 160" className={className} role="img" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
      <Backdrop id="nfa" />
      {/* cincin sebaran */}
      <g transform="rotate(-90 70 82)">
        {ring.map((c, i) => {
          const len = share[i] * C;
          const seg = <circle key={c} cx="70" cy="82" r={r} fill="none" stroke={c} strokeWidth="13"
            strokeDasharray={`${Math.max(len - 2, 1)} ${C}`} strokeDashoffset={-acc} />;
          acc += len;
          return seg;
        })}
      </g>
      <circle cx="70" cy="82" r="22" fill="#0f172a" />
      <rect x="58" y="76" width="24" height="5" rx="2.5" fill="#fff" fillOpacity=".6" />
      <rect x="62" y="85" width="16" height="4" rx="2" fill="#fff" fillOpacity=".25" />
      {/* panel batang */}
      <rect x="128" y="24" width="140" height="116" rx="10" fill="#fff" fillOpacity=".05" stroke="#fff" strokeOpacity=".1" />
      {[52, 76, 100].map((y) => <path key={y} d={`M140 ${y}h116`} stroke="#fff" strokeOpacity=".08" />)}
      {bars.map(([c, h], i) => (
        <rect key={c} x={142 + i * 16} y={126 - h} width="10" height={h} rx="2.5" fill={c} />
      ))}
      <path d="M147 96 163 88 179 92 195 70 211 76 227 58 243 52" fill="none" stroke="#67e8f9" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="243" cy="52" r="3.5" fill="#0f172a" stroke="#67e8f9" strokeWidth="2" />
    </svg>
  );
};

export const FEATURE_ART = { explore: ExploreArt, analytics: AnalyticsArt };
