import React from 'react';
import { Search } from 'lucide-react';

/*
 * Ikon di kotak pencarian beranda yang berganti sesuai jenis ID yang terdeteksi
 * (utils/researchId.js). ORCID dan Scopus memakai berkas logo yang sudah ada di aplikasi
 * (public/assets/icon/icon/ORCID_iD.svg, public/assets/logo/Scopus.svg). Untuk SINTA,
 * ResearcherID, dan DOI aplikasi belum punya berkas logonya, jadi dipakai lencana SVG
 * berwarna bertuliskan nama sumbernya. Bila berkas logo resmi ditambahkan nanti, cukup isi
 * `img` pada entri SOURCE di bawah.
 */

export const SOURCE = {
  orcid:        { img: '/assets/icon/icon/ORCID_iD.svg', label: 'ORCID iD', w: 20 },
  scopus:       { img: '/assets/logo/Scopus.svg', label: 'Scopus Author ID', w: 50 },
  sinta:        { badge: 'SINTA', color: '#1D4ED8', label: 'SINTA ID' },
  researcherid: { badge: 'RID', color: '#5E33BF', label: 'ResearcherID (Web of Science)' },
  doi:          { badge: 'DOI', color: '#C2410C', label: 'DOI' },
  numeric:      { badge: '123', color: '#475569', label: 'Scopus / SINTA' },
};

const badgeWidth = (text) => Math.max(26, Math.round(text.length * 7.4 + 10));

/** Lebar ikon (px) untuk jenis ID — dipakai kotak input mengatur jarak teks dari ikon. */
export const idIconWidth = (type) => {
  const s = SOURCE[type];
  if (!s) return 16;
  return s.img ? s.w : badgeWidth(s.badge);
};

const Badge = ({ text, color }) => {
  const w = badgeWidth(text);
  return (
    <svg viewBox={`0 0 ${w} 18`} width={w} height="18" aria-hidden className="sc-idicon__badge">
      <rect x=".5" y=".5" width={w - 1} height="17" rx="5" fill={color} />
      <text x={w / 2} y="12.6" textAnchor="middle" fill="#fff"
        style={{ font: '700 10.5px/1 ui-sans-serif, system-ui, sans-serif', letterSpacing: '.04em' }}>{text}</text>
    </svg>
  );
};

export default function IdTypeIcon({ type }) {
  const src = type ? SOURCE[type] : null;
  return (
    <span className={`sc-idicon${src ? ' sc-idicon_on' : ''}`} aria-hidden>
      {!src && <Search className="sc-search__icon" />}
      {src?.img && <img key={type} src={src.img} alt="" width={src.w} height="20" className="sc-idicon__img" style={{ width: src.w }} />}
      {src?.badge && <span key={type} className="sc-idicon__pop"><Badge text={src.badge} color={src.color} /></span>}
    </span>
  );
}
