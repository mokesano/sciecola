import React, { useEffect, useMemo, useState } from 'react';
import worldMap from './worldmap.svg';

/*
 * Peta dunia SVG lokal untuk titik berkoordinat (lat/lng) — tanpa ubin peta atau API eksternal.
 * Memakai berkas yang sama dengan hero /researcher-distribution (components/shared/worldmap.svg,
 * viewBox 800 × 500, path negara ber-atribut data-alpha2).
 *
 * Proyeksi berkas itu adalah Mercator (dicocokkan dengan batas negara-negara yang dikenal,
 * galat < 1,5 satuan viewBox):  x = 400 + R·λ,  y = 355.6 − R·ln(tan(π/4 + φ/2)),  R ≈ 123.
 *
 * points: [{ id, lat, lng, count, color, content }] — `content` adalah isi tooltip (ReactNode).
 * Titik dengan urutan lebih akhir digambar di atas.
 */

const R = 123;
const CX = 400;
const CY = 355.6;
const MAX_LAT = 84;

export const projectLatLng = (lat, lng) => {
  const phi = (Math.max(-MAX_LAT, Math.min(MAX_LAT, Number(lat))) * Math.PI) / 180;
  const lam = (Math.max(-180, Math.min(180, Number(lng))) * Math.PI) / 180;
  return { x: CX + R * lam, y: CY - R * Math.log(Math.tan(Math.PI / 4 + phi / 2)) };
};

const useCountryPaths = () => {
  const [paths, setPaths] = useState(null);
  useEffect(() => {
    let alive = true;
    const parse = (txt) => {
      const doc = new DOMParser().parseFromString(txt, 'image/svg+xml');
      const out = [...doc.querySelectorAll('path[data-alpha2]')].map((p) => ({
        iso: String(p.getAttribute('data-alpha2')).toUpperCase(),
        d: p.getAttribute('d') || '',
      }));
      if (alive) setPaths(out);
    };
    const src = String(worldMap);
    if (src.trim().startsWith('<svg')) parse(src);
    else fetch(src).then((r) => r.text()).then(parse).catch(() => alive && setPaths([]));
    return () => { alive = false; };
  }, []);
  return paths;
};

/** Jari-jari titik (satuan viewBox) dari `count`: rumus lama penanda Leaflet (count / 90, 5–14 px), diskalakan ke viewBox. */
const radiusOf = (count) => Math.max(5, Math.min(14, Math.floor((Number(count) || 0) / 90))) * 0.55;

const WorldPointMap = ({ points = [], ariaLabel = '' }) => {
  const paths = useCountryPaths();
  const [hover, setHover] = useState(null);
  const placed = useMemo(() => points
    .filter((p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)))
    .map((p) => ({ ...p, ...projectLatLng(p.lat, p.lng), r: radiusOf(p.count) })), [points]);
  const h = hover ? placed.find((p) => p.id === hover) : null;

  return (
    <div className="relative" onMouseLeave={() => setHover(null)}>
      <svg viewBox="0 0 800 500" className="block h-auto w-full" role="img" aria-label={ariaLabel}>
        <rect x="0" y="0" width="800" height="500" fill="#f8fafc" />
        {(paths ?? []).map((s, i) => (
          <path key={s.iso + i} d={s.d} fill="#e2e8f0" stroke="#ffffff" strokeWidth={0.5} />
        ))}
        {placed.map((p) => (
          <g key={p.id} className="cursor-pointer" onMouseEnter={() => setHover(p.id)}>
            <circle cx={p.x} cy={p.y} r={p.r} fill={p.color} fillOpacity="0.6" pointerEvents="none">
              <animate attributeName="r" values={`${p.r};${p.r * 2.5}`} dur="2.5s" repeatCount="indefinite" />
              <animate attributeName="fill-opacity" values="0.6;0" dur="2.5s" repeatCount="indefinite" />
            </circle>
            <circle cx={p.x} cy={p.y} r={p.r} fill={p.color} stroke={hover === p.id ? '#0f172a' : '#ffffff'} strokeWidth={0.8} />
          </g>
        ))}
      </svg>
      {h && (
        <div className="pointer-events-none absolute z-20 w-max max-w-[260px] rounded-xl border border-white/60 bg-white/80 px-3 py-2 shadow-lg backdrop-blur-sm"
          style={{
            left: `${Math.min(85, Math.max(15, (h.x / 800) * 100))}%`,
            top: `${(h.y / 500) * 100}%`,
            transform: h.y < 120 ? 'translate(-50%, 14px)' : 'translate(-50%, calc(-100% - 14px))',
          }}>
          <div className="min-w-[160px]">{h.content}</div>
        </div>
      )}
    </div>
  );
};

export default WorldPointMap;
