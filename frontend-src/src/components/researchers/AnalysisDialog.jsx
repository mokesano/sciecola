import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, ListOrdered, MoonStar, Play } from 'lucide-react';

/**
 * Analisis karya ORCID yang berjalan setelah profil dibuka (api/wrapper/profile_analysis.php,
 * logika server di src/Sdg/ProfileAnalysis.php).
 *
 * Selama analisis berjalan dialog tetap tampil dan halaman ikut mendorong analisis (aksi "step")
 * bila tidak ada proses server yang sedang mengerjakannya. Pengunjung bisa memilih:
 *   - Lanjutkan di latar belakang → server meneruskan; halaman memantau dan ikut mendorong
 *                                    bila proses server terhenti
 *   - Masukkan ke antrean         → sisa analisis dititipkan ke antrean crawl (cron aplikasi)
 * Bila halaman ditutup, server meneruskan sampai batas waktunya lalu sisanya masuk antrean.
 * Analisis yang sudah di antrean bisa dibawa kembali ("Analisis sekarang").
 */

const API = '/api/profile_analysis.php';
const ACTIVE = ['running', 'queued'];

async function call(orcid, action) {
  const res = action === 'status'
    ? await fetch(`${API}?orcid=${encodeURIComponent(orcid)}`, { credentials: 'same-origin' })
    : await fetch(API, {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, orcid }),
    });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.status !== 'success') throw new Error(json.message || `HTTP ${res.status}`);
  return json;
}

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

/**
 * @param {string} orcid
 * @param {object|null} initial  analysis dari respons profil: { state, mode, analyzed, total, complete }
 * @param {() => void} onDone    dipanggil sekali saat analisis tuntas (muat ulang profil)
 */
export function useProfileAnalysis(orcid, initial, onDone) {
  const startActive = !!initial && ACTIVE.includes(initial.state);
  const [st, setSt] = useState(() => (startActive ? {
    state: initial.state, mode: initial.mode ?? null, analyzed: initial.analyzed ?? 0, total: initial.total ?? 0, worker: false, error: null,
  } : null));
  const [open, setOpen] = useState(startActive);
  const [busy, setBusy] = useState(false);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const finished = useRef(false);

  // Profil dimuat setelah hook pertama kali jalan: ambil status awal dari respons profil.
  const initState = initial?.state;
  useEffect(() => {
    if (!orcid || !initial || !ACTIVE.includes(initial.state)) return;
    finished.current = false;
    setSt({ state: initial.state, mode: initial.mode ?? null, analyzed: initial.analyzed ?? 0, total: initial.total ?? 0, worker: false, error: null });
    setOpen(true);
  }, [orcid, initState]); // eslint-disable-line react-hooks/exhaustive-deps

  const apply = useCallback((a) => {
    if (!a) return;
    setSt(a);
    if (!finished.current && !ACTIVE.includes(a.state)) {
      finished.current = true;
      setOpen(false);
      doneRef.current?.();
    }
  }, []);

  const state = st?.state;
  const live = open && state === 'running';

  // Dialog terbuka + analisis berjalan → halaman mendorong (satu permintaan pada satu waktu).
  // Selain itu hanya memantau: latar belakang tiap 15 detik, antrean tiap 30 detik.
  useEffect(() => {
    if (!orcid || !state || !ACTIVE.includes(state)) return undefined;
    let alive = true;
    (async () => {
      while (alive) {
        try {
          if (live) {
            const j = await call(orcid, 'step');
            if (!alive) return;
            apply(j.analysis);
            if (!ACTIVE.includes(j.analysis?.state)) return;
            if (!j.worked) await wait(4000); // proses server sedang mengerjakan: cukup pantau
          } else {
            await wait(state === 'queued' ? 30000 : 15000);
            if (!alive) return;
            const j = await call(orcid, 'status');
            if (!alive) return;
            apply(j.analysis);
            if (!ACTIVE.includes(j.analysis?.state)) return;
            // Latar belakang tetapi proses server terhenti (atau server tidak bisa bekerja
            // setelah respons): halaman yang masih terbuka ikut mendorong.
            if (j.analysis.state === 'running' && !j.analysis.worker) {
              const k = await call(orcid, 'step');
              if (!alive) return;
              apply(k.analysis);
              if (!ACTIVE.includes(k.analysis?.state)) return;
            }
          }
        } catch {
          await wait(8000);
        }
      }
    })();
    return () => { alive = false; };
  }, [orcid, state, live, apply]);

  const act = useCallback(async (action, keepOpen) => {
    setBusy(true);
    try {
      const j = await call(orcid, action);
      apply(j.analysis);
      setOpen(keepOpen && ACTIVE.includes(j.analysis?.state));
    } catch (e) {
      setSt((s) => (s ? { ...s, error: e.message } : s));
    } finally {
      setBusy(false);
    }
  }, [orcid, apply]);

  return {
    st,
    open,
    busy,
    active: !!st && ACTIVE.includes(st.state),
    reopen: () => setOpen(true),
    background: () => act('background', false),
    enqueue: () => act('enqueue', false),
    resume: () => act('resume', true),
    keepQueued: () => setOpen(false),
  };
}

const pctOf = (st) => (st?.total > 0 ? Math.min(100, Math.round((st.analyzed / st.total) * 100)) : 0);

/** Lencana di hero: kini mencerminkan proses yang benar-benar berjalan. Klik → buka dialog. */
export function AnalysisBadge({ an, t }) {
  if (!an?.active) return null;
  const queued = an.st.state === 'queued';
  return (
    <button type="button" onClick={an.reopen}
      className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-[12px] text-amber-200 hover:bg-amber-400/20">
      {queued ? <ListOrdered className="h-3.5 w-3.5" /> : <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />}
      {queued ? t('analysis.badge_queued', { p: pctOf(an.st) }) : t('analysis.badge_running', { p: pctOf(an.st) })}
    </button>
  );
}

export default function AnalysisDialog({ an, t, locale }) {
  if (!an?.open || !an.active) return null;
  const { st } = an;
  const queued = st.state === 'queued';
  const p = pctOf(st);
  const n = (v) => Number(v ?? 0).toLocaleString(locale);

  return (
    <div role="dialog" aria-modal="false" aria-labelledby="an-title"
      style={{ width: 'min(420px, calc(100vw - 2rem))' }}
      className="fixed bottom-4 right-4 z-50 rounded-2xl border border-slate-200 bg-white p-5 text-slate-800 shadow-2xl">
      <div className="flex items-start gap-3">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${queued ? 'bg-amber-50 text-amber-700' : 'bg-indigo-50 text-indigo-700'}`}>
          {queued ? <ListOrdered className="h-5 w-5" /> : <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="an-title" className="text-[16px] font-semibold text-slate-900">{t(queued ? 'analysis.title_queued' : 'analysis.title')}</h2>
          <p className="mt-1 text-[14px] leading-snug text-slate-600">{t(queued ? 'analysis.lead_queued' : 'analysis.lead')}</p>
        </div>
      </div>

      <div className="mt-4" aria-live="polite">
        <div className="flex items-baseline justify-between text-[13px] text-slate-600">
          <span>{t('analysis.progress', { a: n(st.analyzed), b: n(st.total) })}</span>
          <span className="font-mono font-semibold text-slate-900">{p}%</span>
        </div>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p}>
          <div className={`h-full rounded-full transition-[width] duration-700 ${queued ? 'bg-amber-500' : 'bg-indigo-600'}`} style={{ width: `${p}%` }} />
        </div>
        {!queued && <p className="mt-1.5 text-[12px] text-slate-500">{t(st.worker ? 'analysis.by_server' : 'analysis.by_page')}</p>}
        {st.error && <p className="mt-1.5 text-[12px] text-red-600">{st.error}</p>}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {queued ? (
          <>
            <button type="button" onClick={an.resume} disabled={an.busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-[14px] font-medium text-white hover:bg-slate-800 disabled:opacity-60">
              <Play className="h-4 w-4" /> {t('analysis.resume')}
            </button>
            <button type="button" onClick={an.keepQueued} disabled={an.busy}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-[14px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60">
              {t('analysis.keep_queued')}
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={an.background} disabled={an.busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-[14px] font-medium text-white hover:bg-slate-800 disabled:opacity-60">
              <MoonStar className="h-4 w-4" /> {t('analysis.background')}
            </button>
            <button type="button" onClick={an.enqueue} disabled={an.busy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-[14px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60">
              <ListOrdered className="h-4 w-4" /> {t('analysis.enqueue')}
            </button>
          </>
        )}
      </div>
      <p className="mt-3 text-[12px] leading-snug text-slate-500">{t(queued ? 'analysis.note_queued' : 'analysis.note')}</p>
    </div>
  );
}
