import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

/*
 * Kerangka panel samping kanan yang dipakai bersama (kurva Hirsch, rekan penulis, fokus SDG):
 * latar redup (klik = tutup), Esc menutup, gulir halaman dikunci selama panel terbuka,
 * fokus awal pada tombol tutup. Isi panel digulir sendiri; `toolbar` (opsional) tetap di bawah kepala.
 */
export default function SideDrawer({ eyebrow, title, subtitle, icon = null, onClose, closeLabel, toolbar = null, width = 'max-w-[640px]', labelId, children }) {
  const closeRef = useRef(null);
  const id = labelId || 'side-drawer-title';

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[80]" role="presentation">
      <div className="absolute inset-0 bg-slate-950/40 backdrop-blur-[1px]" onClick={onClose} aria-hidden="true" />
      <aside role="dialog" aria-modal="true" aria-labelledby={id}
        className={`absolute inset-y-0 right-0 flex w-full ${width} flex-col bg-slate-50 shadow-2xl`}>
        <header className="border-b border-slate-200 bg-white px-5 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              {icon}
              <div className="min-w-0">
                {eyebrow && <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-cyan-700">{eyebrow}</p>}
                <h2 id={id} className="mt-1 truncate text-lg font-semibold text-slate-900">{title}</h2>
                {subtitle && <p className="text-[12px] text-slate-500">{subtitle}</p>}
              </div>
            </div>
            <button ref={closeRef} type="button" onClick={onClose} aria-label={closeLabel}
              className="shrink-0 rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"><X className="h-5 w-5" /></button>
          </div>
          {toolbar && <div className="mt-3">{toolbar}</div>}
        </header>
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
      </aside>
    </div>
  );
}

/** Kartu fitur premium di dalam panel: judul, penjelasan, tombol ke /premium. */
export const DrawerLock = ({ title, desc, cta, href = '/premium', icon = null }) => (
  <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-white p-5" role="status">
    <p className="flex items-center gap-2 font-semibold text-amber-900">{icon}{title}</p>
    <p className="mt-1.5 text-[14px] leading-relaxed text-amber-800">{desc}</p>
    <a href={href} className="mt-4 inline-flex rounded-lg bg-amber-500 px-4 py-2 text-[14px] font-semibold text-white hover:bg-amber-600">{cta}</a>
  </div>
);
