import React, { useState } from 'react';

/*
 * Potret anggota tim — dipakai bersama oleh /about/teams (galeri) dan /about/teams/:slug (hero),
 * agar foto yang sama tampil di kedua halaman. Sumber foto: team_members.photo_url (URL Foto di
 * /admin/teams). Tanpa foto: bidang gelap bergrid dengan inisial bergradien.
 * Ukuran & rasio ditentukan pembungkus (mis. aspect-[4/5]); komponen ini mengisi penuh.
 */

export const initials = (name) => (name ?? '').replace(/^(Dr\.|Prof\.|Drs\.|Ir\.)\s+/i, '')
  .split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

const TeamPortrait = ({ name, photo, className = '', initialsClassName = 'text-6xl', hover = true, eager = false }) => {
  const [err, setErr] = useState(false);
  if (photo && !err) {
    return (
      <img src={photo} alt={name} loading={eager ? 'eager' : 'lazy'} onError={() => setErr(true)}
        className={`h-full w-full object-cover ${hover ? 'grayscale-[35%] transition duration-500 group-hover:scale-[1.03] group-hover:grayscale-0' : ''} ${className}`} />
    );
  }
  return (
    <div role="img" aria-label={name}
      className={`relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 ${className}`}>
      <div className="pointer-events-none absolute inset-0 opacity-50"
        style={{
          backgroundImage: 'linear-gradient(rgba(148,163,184,.10) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,.10) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }} />
      <div className="pointer-events-none absolute -bottom-10 -right-10 h-40 w-40 rounded-full bg-cyan-500/20 blur-3xl" />
      <span className={`relative select-none bg-gradient-to-br from-indigo-300 via-cyan-300 to-emerald-300 bg-clip-text font-mono font-semibold tracking-tight text-transparent ${hover ? 'transition-transform duration-500 group-hover:scale-105' : ''} ${initialsClassName}`}>
        {initials(name)}
      </span>
    </div>
  );
};

export default TeamPortrait;
