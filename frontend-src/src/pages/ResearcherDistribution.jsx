import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Globe2, LayoutGrid, List, X } from 'lucide-react';
import { Eyebrow, Panel } from '../components/layout/MetricHero';
import { CountUp, HBars, Reveal, Segmented, at } from '../components/shared/Viz';
import { ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts';
import { countryFlag } from '../components/rankings/countryFlag';
import { countryName } from '../utils/countryName';
import useMediaQuery from '../hooks/useMediaQuery';
import worldMap from '../components/shared/worldmap.svg';

/*
 * Sebaran Peneliti (/researcher-distribution) — api/wrapper/researcher_distribution.php (atlas).
 *   Hero : peta dunia — warna negara = jumlah peneliti (skala akar), garis = kolaborasi antarnegara
 *          (karya dengan penulis ber-ORCID dari dua negara).
 *   D-01 : Indeks negara (Kartu/Daftar).   D-02 : Detail negara terpilih.
 *   D-03 : Lima benua.   D-04 : Pasangan kolaborasi.   D-05 : Matriks negara × 17 SDG.
 *   D-06 : Institusi.    D-07 : Metode.
 */

const SDG_COLORS = {
  1: '#e5243b', 2: '#dda63a', 3: '#4c9f38', 4: '#c5192d', 5: '#ff3a21', 6: '#26bde2', 7: '#fcc30b', 8: '#a21942', 9: '#fd6925',
  10: '#dd1367', 11: '#fd9d24', 12: '#bf8b2e', 13: '#3f7e44', 14: '#0a97d9', 15: '#56c02b', 16: '#00689d', 17: '#19486a',
};
const CONTINENTS = ['asia', 'europe', 'africa', 'america', 'oceania'];
const CONTINENT_COLOR = { asia: '#22d3ee', europe: '#818cf8', africa: '#f59e0b', america: '#34d399', oceania: '#f472b6' };
const BLOCS = ['g7', 'g20', 'oecd', 'eu', 'brics', 'asean', 'apec'];
const SORTS = ['researchers', 'works', 'cpp', 'wizdam', 'intl'];

/* ─── Peta (hero) ────────────────────────────────────────────────────────── */

/** Pusat tampilan negara: kotak batas sub-jalur terbesar (negara yang terbelah garis tanggal tidak melenceng). */
const centerOf = (d) => {
  let best = null;
  for (const part of d.split(/(?=M)/)) {
    const nums = part.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];
    if (nums.length < 4) continue;
    let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity;
    for (let i = 0; i + 1 < nums.length; i += 2) {
      x0 = Math.min(x0, nums[i]); x1 = Math.max(x1, nums[i]); y0 = Math.min(y0, nums[i + 1]); y1 = Math.max(y1, nums[i + 1]);
    }
    const area = (x1 - x0) * (y1 - y0);
    if (!best || area > best.area) best = { area, x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  }
  return best;
};

const useWorld = () => {
  const [shapes, setShapes] = useState(null);
  useEffect(() => {
    let alive = true;
    const parse = (txt) => {
      const doc = new DOMParser().parseFromString(txt, 'image/svg+xml');
      const out = [...doc.querySelectorAll('path[data-alpha2]')].map((p) => {
        const d = p.getAttribute('d') || '';
        return { iso: String(p.getAttribute('data-alpha2')).toUpperCase(), d, c: centerOf(d) };
      });
      if (alive) setShapes(out);
    };
    const src = String(worldMap);
    if (src.trim().startsWith('<svg')) parse(src);
    else fetch(src).then((r) => r.text()).then(parse).catch(() => alive && setShapes([]));
    return () => { alive = false; };
  }, []);
  return shapes;
};

const WorldMap = ({ shapes, countries, links, selected, onSelect, labels, fmt, fmt1, lang }) => {
  const [hover, setHover] = useState(null);
  const byIso = useMemo(() => Object.fromEntries(countries.map((c) => [c.iso, c])), [countries]);
  const centers = useMemo(() => Object.fromEntries((shapes ?? []).filter((s) => s.c).map((s) => [s.iso, s.c])), [shapes]);
  const max = Math.max(1, ...countries.map((c) => c.researchers));
  const fill = (iso) => {
    const c = byIso[iso];
    if (!c) return 'rgba(148,163,184,0.10)';
    const r = Math.sqrt(c.researchers / max);
    return `rgba(34,211,238,${(0.22 + r * 0.73).toFixed(3)})`;
  };
  const linkMax = Math.max(1, ...links.map((l) => l.works));
  const h = hover ? byIso[hover] : null;
  const hc = hover ? centers[hover] : null;

  return (
    <div className="relative" onMouseLeave={() => setHover(null)}>
      <svg viewBox="0 0 800 500" className="block h-auto w-full" role="img" aria-label={labels.aria}>
        {(shapes ?? []).map((s) => (
          <path key={s.iso + s.d.length} d={s.d} fill={fill(s.iso)}
            stroke={selected === s.iso ? '#fff' : hover === s.iso ? 'rgba(255,255,255,0.7)' : 'rgba(5,11,22,0.9)'} strokeWidth={selected === s.iso ? 1.4 : 0.5}
            className={byIso[s.iso] ? 'cursor-pointer' : ''} onMouseEnter={() => setHover(s.iso)}
            onClick={() => byIso[s.iso] && onSelect(s.iso)} />
        ))}
        {links.map((l) => {
          const a = centers[l.a];
          const b = centers[l.b];
          if (!a || !b) return null;
          const mx = (a.x + b.x) / 2;
          const my = Math.min(a.y, b.y) - Math.abs(a.x - b.x) * 0.22 - 8;
          const on = !hover || hover === l.a || hover === l.b;
          return (
            <path key={`${l.a}-${l.b}`} d={`M${a.x},${a.y} Q${mx},${my} ${b.x},${b.y}`} fill="none" pointerEvents="none"
              stroke="#fbbf24" strokeOpacity={on ? 0.25 + (l.works / linkMax) * 0.6 : 0.06} strokeWidth={0.6 + (l.works / linkMax) * 2.2} />
          );
        })}
        {countries.slice(0, 12).map((c) => centers[c.iso] && (
          <circle key={c.iso} cx={centers[c.iso].x} cy={centers[c.iso].y} r={1.6 + Math.sqrt(c.researchers / max) * 4}
            fill="#fff" fillOpacity="0.9" pointerEvents="none" />
        ))}
      </svg>
      {h && hc && (
        <div className="pointer-events-none absolute z-20 w-max max-w-[240px] rounded-xl border border-white/10 bg-slate-950/95 px-3.5 py-2.5 text-[13px] text-slate-200 shadow-xl"
          style={{ left: `${Math.min(82, Math.max(18, (hc.x / 800) * 100))}%`, top: `${(hc.y / 500) * 100}%`, transform: 'translate(-50%, calc(-100% - 10px))' }}>
          <p className="font-semibold text-white">{countryFlag(h.iso)} {countryName(h.iso, lang)}</p>
          <p className="mt-1 font-mono text-[12px] text-slate-400">{labels.readout(h)}</p>
        </div>
      )}
    </div>
  );
};

/* ─── Komponen kecil ─────────────────────────────────────────────────────── */

const SdgIcon = ({ n, className = 'h-6 w-6' }) => (
  <span className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded font-mono text-[10px] font-bold text-white ${className}`} style={{ backgroundColor: SDG_COLORS[n] }}>
    {n}
    <img src={`/assets/sdgs/icons/sdg-${n}.svg`} alt="" className="absolute inset-0 h-full w-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
  </span>
);

const ViewToggle = ({ view, setView, t }) => (
  <div className="inline-flex shrink-0 rounded-xl border border-slate-200 bg-white p-0.5" role="radiogroup" aria-label={t('view.label')}>
    {[{ v: 'grid', Icon: LayoutGrid }, { v: 'list', Icon: List }].map(({ v, Icon }) => (
      <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors ${view === v ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'}`}>
        <Icon className="h-4 w-4" /> {t(`view.${v}`)}
      </button>
    ))}
  </div>
);

const Empty = ({ children }) => <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-[14px] text-slate-500">{children}</p>;

/* ─── Matriks negara × SDG (Recharts ScatterChart sebagai peta panas) ─────── */

const HEAT_ROW = 40;
const HEAT_LABEL = 168;
const CountrySdgHeat = ({ rows, onSelect, cname, fmt, fmt1, t }) => {
  const [width, setWidth] = useState(0);
  const cells = useMemo(() => rows.flatMap((row, r) => {
    const rmax = Math.max(1, ...row.shares);
    return row.shares.map((v, i) => ({ x: i + 1, y: r, v, k: v / rmax, iso: row.iso }));
  }), [rows]);
  const step = width ? (width - HEAT_LABEL) / 17 : 34;
  const tickX = ({ x, y, payload }) => {
    const n = payload.value;
    return (
      <g>
        <title>{t(`sdg_names.${n}`)}</title>
        <rect x={x - 14} y={y - 30} width={28} height={28} rx={4} fill={SDG_COLORS[n]} />
        <text x={x} y={y - 12} textAnchor="middle" fontSize={10} fontWeight={700} fill="#fff" fontFamily="ui-monospace, monospace">{n}</text>
      </g>
    );
  };
  const tickY = ({ x, y, payload }) => {
    const row = rows[payload.value];
    if (!row) return null;
    return (
      <g cursor="pointer" onClick={() => onSelect(row.iso)}>
        <text x={x - HEAT_LABEL + 8} y={y - 2} fontSize={12} fontWeight={500} fill="#334155">{countryFlag(row.iso)} {cname(row.iso)}</text>
        <text x={x - HEAT_LABEL + 8} y={y + 12} fontSize={10} fill="#94a3b8" fontFamily="ui-monospace, monospace">{t('matrix.works', { n: fmt(row.works) })}</text>
      </g>
    );
  };
  return (
    <ResponsiveContainer width="100%" height={rows.length * HEAT_ROW + 40} onResize={(w) => setWidth(w)}>
      <ScatterChart margin={{ top: 36, right: 0, bottom: 0, left: 0 }}>
        <XAxis type="number" dataKey="x" domain={[0.5, 17.5]} ticks={Array.from({ length: 17 }, (_, i) => i + 1)} interval={0} orientation="top" tickLine={false} axisLine={false} tick={tickX} />
        <YAxis type="number" dataKey="y" domain={[-0.5, rows.length - 0.5]} reversed ticks={rows.map((_, i) => i)} interval={0} width={HEAT_LABEL} tickLine={false} axisLine={false} tick={tickY} />
        <Tooltip cursor={false} wrapperStyle={{ outline: 'none', zIndex: 30 }} content={({ active, payload }) => {
          const c = active && payload?.[0]?.payload;
          return c ? <div className="rounded-xl border border-white/10 bg-slate-950/95 px-3 py-2 text-[12px] text-slate-200 shadow-xl">{cname(c.iso)} · SDG {c.x}: {fmt1(c.v)}%</div> : null;
        }} />
        <Scatter data={cells} isAnimationActive={false}
          shape={({ cx, cy, payload: c }) => {
            const w = Math.max(6, step - 3); const h = HEAT_ROW - 4;
            return (
              <g>
                <rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} rx={4}
                  fill={c.v > 0 ? SDG_COLORS[c.x] : '#f1f5f9'} fillOpacity={c.v > 0 ? 0.08 + c.k * 0.84 : 1} />
                {c.v > 0 && <text x={cx} y={cy + 3.5} textAnchor="middle" fontSize={10} fontFamily="ui-monospace, monospace" fill={c.k > 0.55 ? '#fff' : '#334155'}>{Math.round(c.v)}</text>}
              </g>
            );
          }} />
      </ScatterChart>
    </ResponsiveContainer>
  );
};

/* ─── Halaman ────────────────────────────────────────────────────────────── */

const ResearcherDistribution = () => {
  const { t, i18n } = useTranslation('researcher_distribution');
  const lang = i18n.language === 'en' ? 'en' : 'id';
  const locale = lang === 'id' ? 'id-ID' : 'en-US';
  const fmt = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale));
  const fmt1 = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { maximumFractionDigits: 1 }));
  const fmt2 = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const cname = (iso) => countryName(iso, lang);
  const wide = useMediaQuery('(min-width: 1024px)');
  const shapes = useWorld();

  const [continent, setContinent] = useState('');
  const [group, setGroup] = useState('');
  const [sdg, setSdg] = useState(0);
  const [sort, setSort] = useState('researchers');
  const [view, setView] = useState('grid');
  const [selected, setSelected] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const detailRef = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const q = new URLSearchParams();
      if (continent) q.set('continent', continent);
      if (group) q.set('group', group);
      if (sdg) q.set('sdg', String(sdg));
      const r = await fetch(`/api/researcher_distribution.php?${q}`);
      const json = await r.json();
      if (json.status !== 'success' || !json.atlas) throw new Error(json.message);
      setData(json.atlas);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [continent, group, sdg]);
  useEffect(() => { load(); }, [load]);

  const s = data?.summary;
  const countries = data?.countries ?? [];
  const sorted = useMemo(() => [...countries].sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1) || b.researchers - a.researchers), [countries, sort]);
  const sel = selected ? countries.find((c) => c.iso === selected) : null;
  useEffect(() => { if (selected && data && !countries.some((c) => c.iso === selected)) setSelected(null); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const maxR = Math.max(1, ...countries.map((c) => c.researchers));

  const choose = (iso) => {
    setSelected((cur) => (cur === iso ? null : iso));
    requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const filtered = Boolean(continent || group || sdg);
  const scopeLabel = [continent && t(`continents.${continent}`), group && t(`blocs.${group}`), sdg && `SDG ${sdg}`].filter(Boolean).join(' · ') || t('scope.global');

  const readout = [
    { k: 'researchers', v: s?.researchers },
    { k: 'countries', v: s?.countries },
    { k: 'institutions', v: s?.institutions },
    { k: 'continents', v: s?.continents, suffix: '/5' },
    { k: 'top5', v: s?.top5_share, pct: true },
    { k: 'intl', v: s?.intl_share, pct: true },
    { k: 'unplaced', v: s?.unplaced },
  ];
  const mapLabels = {
    aria: t('map.aria'),
    readout: (c) => t('map.readout', { r: fmt(c.researchers), s: fmt1(c.share), w: fmt(c.works) }),
  };
  const linksOf = (iso) => (data?.links ?? []).filter((l) => l.a === iso || l.b === iso);

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      {/* ── Hero: peta sebaran ── */}
      <section className="relative overflow-hidden bg-[#050b16] pt-[60px] text-white">
        <div className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(ellipse at 70% 40%, rgba(34,211,238,0.14), transparent 55%), radial-gradient(ellipse at 5% 10%, rgba(129,140,248,0.14), transparent 45%), radial-gradient(ellipse at 95% 95%, rgba(251,191,36,0.08), transparent 40%)' }} />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:items-center lg:px-8 lg:py-14">
          <div className="min-w-0">
            <nav className="mb-8 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">
              <Link to="/" className="hover:text-cyan-300">{t('breadcrumb.home')}</Link>
              <span className="text-slate-700">/</span>
              <Link to="/analytics" className="hover:text-cyan-300">{t('breadcrumb.analytics')}</Link>
              <span className="text-slate-700">/</span>
              <span className="text-slate-300">{t('breadcrumb.current')}</span>
            </nav>
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-[13px] font-medium text-cyan-200">
              <Globe2 className="h-4 w-4" /> {t('hero.kicker')}
            </p>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{t('hero.title')}</h1>
            <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-slate-300">{t('hero.subtitle')}</p>
            <div className="mt-8 space-y-4">
              <div>
                <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">{t('filter.continent')}</p>
                <div className="inline-flex max-w-full overflow-x-auto rounded-xl border border-white/10 bg-white/[0.04] p-1" role="radiogroup" aria-label={t('filter.continent')}>
                  {['', ...CONTINENTS].map((c) => (
                    <button key={c || 'all'} type="button" role="radio" aria-checked={continent === c} onClick={() => setContinent(c)}
                      className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-[13px] font-semibold transition-colors ${continent === c ? 'bg-white text-slate-900' : 'text-slate-300 hover:text-white'}`}>
                      {c ? t(`continents.${c}`) : t('scope.global')}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row">
                <label className="sm:w-48">
                  <span className="sr-only">{t('filter.group')}</span>
                  <select value={group} onChange={(e) => setGroup(e.target.value)}
                    className="h-11 w-full rounded-xl border border-white/10 bg-[#0b1324] px-3 text-[14px] text-white focus:border-cyan-400/60 focus:outline-none">
                    <option value="">{t('filter.group_all')}</option>
                    {BLOCS.map((g) => <option key={g} value={g}>{t(`blocs.${g}`)}</option>)}
                  </select>
                </label>
                <label className="flex-1">
                  <span className="sr-only">{t('filter.sdg')}</span>
                  <select value={sdg} onChange={(e) => setSdg(Number(e.target.value))}
                    className="h-11 w-full rounded-xl border border-white/10 bg-[#0b1324] px-3 text-[14px] text-white focus:border-cyan-400/60 focus:outline-none">
                    <option value={0}>{t('filter.sdg_all')}</option>
                    {Array.from({ length: 17 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>SDG {n} · {t(`sdg_names.${n}`)}</option>)}
                  </select>
                </label>
              </div>
              {filtered && (
                <button type="button" onClick={() => { setContinent(''); setGroup(''); setSdg(0); }} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-cyan-300 hover:text-cyan-200">
                  <X className="h-3.5 w-3.5" /> {t('filter.reset')}
                </button>
              )}
            </div>
          </div>
          <div className="min-w-0 rounded-2xl border border-white/10 bg-slate-950/40 p-4 sm:p-6">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">{t('map.title')}</p>
              <p className="font-mono text-[11px] text-slate-500">{scopeLabel}</p>
            </div>
            {shapes && data ? (
              <WorldMap shapes={shapes} countries={countries} links={(data.links ?? []).slice(0, 14)} selected={selected} onSelect={choose}
                labels={mapLabels} fmt={fmt} fmt1={fmt1} lang={lang} />
            ) : <p className="py-32 text-center text-slate-500">{failed ? t('error') : t('loading')}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-2">{t('map.fewer')}<span className="h-2 w-24 rounded-full" style={{ background: 'linear-gradient(90deg, rgba(34,211,238,0.22), rgba(34,211,238,0.95))' }} />{t('map.more')}</span>
              <span className="inline-flex items-center gap-2"><span className="h-0.5 w-6 rounded bg-amber-400" />{t('map.links')}</span>
            </div>
          </div>
        </div>
        <div className="relative border-t border-white/10">
          <Reveal className="mx-auto grid max-w-7xl grid-cols-2 px-4 sm:grid-cols-4 sm:px-6 lg:grid-cols-7 lg:px-8">
            {readout.map((r, i) => (
              <div key={r.k} className="viz-fade border-white/10 py-5 pr-4 lg:border-l lg:pl-5 lg:first:border-l-0 lg:first:pl-0" style={at(i * 70, 500)} title={t(`stats_desc.${r.k}`)}>
                <p className="font-mono text-[24px] font-semibold leading-none text-white">
                  {r.v === null || r.v === undefined ? '—' : r.pct ? `${fmt1(r.v)}%` : <CountUp value={r.v} format={fmt} />}
                  {r.suffix && <span className="text-[14px] text-slate-500">{r.suffix}</span>}
                </p>
                <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">{t(`stats.${r.k}`)}</p>
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-10 sm:px-6 lg:px-8">
        {failed && (
          <Panel className="p-6 text-center">
            <p className="text-rose-700">{t('error')}</p>
            <button type="button" onClick={load} className="mt-3 rounded-xl bg-slate-900 px-5 py-2.5 text-[14px] font-semibold text-white">{t('retry')}</button>
          </Panel>
        )}

        {/* D-01 Indeks negara */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="D-01">{t('eyebrow.countries')}</Eyebrow>
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">{t('countries.title')}</h2>
              <p className="mt-1 max-w-2xl text-[14px] text-slate-500">{t('countries.lead')}</p>
            </div>
            <div className="max-w-full overflow-x-auto">
              <Segmented label={t('sort.label')} value={sort} onChange={setSort} options={SORTS.map((k) => ({ value: k, label: t(`sort.${k}`) }))} />
            </div>
          </div>
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">{t('countries.showing', { n: fmt(countries.length), scope: scopeLabel })}</p>
            <ViewToggle view={view} setView={setView} t={t} />
          </div>
          {loading && !data ? (
            <div className="flex items-center gap-3 py-16 text-slate-500"><div className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" /> {t('loading')}</div>
          ) : countries.length === 0 ? <Empty>{t('empty')}</Empty> : view === 'grid' ? (
            <Reveal key={`g-${sort}-${continent}-${group}-${sdg}`} className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${loading ? 'opacity-60' : ''}`}>
              {sorted.map((c, i) => {
                const on = selected === c.iso;
                return (
                  <button key={c.iso} type="button" onClick={() => choose(c.iso)} aria-pressed={on}
                    className={`viz-fade relative flex flex-col overflow-hidden rounded-2xl border bg-white p-4 text-left transition-all hover:shadow-lg ${on ? 'border-slate-900 shadow-md' : 'border-slate-200 hover:border-slate-300'}`}
                    style={at(Math.min(i, 12) * 35, 420)}>
                    <span className="absolute inset-x-0 top-0 h-1" style={{ backgroundColor: CONTINENT_COLOR[c.continent] ?? '#94a3b8' }} />
                    <div className="flex items-start gap-3">
                      <span className="text-[28px] leading-none">{countryFlag(c.iso)}</span>
                      <div className="min-w-0 flex-1">
                        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-slate-400">#{i + 1} · {c.continent ? t(`continents.${c.continent}`) : '—'}</p>
                        <p className="truncate text-[15px] font-semibold text-slate-900">{cname(c.iso)}</p>
                      </div>
                    </div>
                    <div className="mt-4 flex items-end justify-between gap-2">
                      <div>
                        <p className="font-mono text-[24px] font-semibold leading-none text-slate-900">{fmt(c.researchers)}</p>
                        <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.12em] text-slate-400">{t('cols.researchers')} · {fmt1(c.share)}%</p>
                      </div>
                      <div className="flex gap-1">{c.top_sdgs.map((x) => <SdgIcon key={x.sdg} n={x.sdg} className="h-6 w-6" />)}</div>
                    </div>
                    <span className="mt-3 block h-1.5 rounded-full bg-slate-100"><span className="block h-full rounded-full bg-cyan-500" style={{ width: `${Math.max(2, (c.researchers / maxR) * 100)}%` }} /></span>
                    <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3">
                      {[['works', fmt(c.works)], ['cpp', fmt2(c.cpp)], ['intl', c.intl != null ? `${fmt1(c.intl)}%` : '—']].map(([k, v]) => (
                        <div key={k}><dt className="truncate font-mono text-[9px] uppercase tracking-[0.1em] text-slate-400">{t(`cols.${k}`)}</dt><dd className="font-mono text-[13px] font-semibold text-slate-800">{v}</dd></div>
                      ))}
                    </dl>
                  </button>
                );
              })}
            </Reveal>
          ) : (
            <Reveal key={`l-${sort}-${continent}-${group}-${sdg}`} as="ol" className={`divide-y divide-slate-100 ${loading ? 'opacity-60' : ''}`}>
              {sorted.map((c, i) => {
                const on = selected === c.iso;
                return (
                  <li key={c.iso} className="viz-fade" style={at(Math.min(i, 12) * 25, 380)}>
                    <button type="button" onClick={() => choose(c.iso)} aria-pressed={on}
                      className={`grid w-full items-center gap-x-4 gap-y-1 rounded-xl px-2 py-2.5 text-left hover:bg-slate-50 ${on ? 'bg-slate-50 ring-1 ring-inset ring-slate-300' : ''}`}
                      style={{ gridTemplateColumns: wide ? '28px 32px minmax(0, 1.4fr) minmax(0, 1.4fr) 72px 72px 72px 72px' : '32px minmax(0, 1fr) auto' }}>
                      {wide && <span className="font-mono text-[13px] text-slate-400">{i + 1}</span>}
                      <span className="text-[22px] leading-none">{countryFlag(c.iso)}</span>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-slate-900">{cname(c.iso)}</span>
                        <span className="block truncate font-mono text-[11px] text-slate-400">{t('countries.row_meta', { i: fmt(c.institutions), c: c.continent ? t(`continents.${c.continent}`) : '—' })}</span>
                      </span>
                      {wide ? (
                        <>
                          <span className="flex items-center gap-2">
                            <span className="h-1.5 flex-1 rounded-full bg-slate-100"><span className="block h-full rounded-full bg-cyan-500" style={{ width: `${Math.max(2, (c.researchers / maxR) * 100)}%` }} /></span>
                            <span className="w-12 text-right font-mono text-[14px] font-semibold text-slate-900">{fmt(c.researchers)}</span>
                          </span>
                          {[['works', fmt(c.works)], ['cpp', fmt2(c.cpp)], ['wizdam', fmt2(c.wizdam)], ['intl', c.intl != null ? `${fmt1(c.intl)}%` : '—']].map(([k, v]) => (
                            <span key={k} className="text-right"><span className="block font-mono text-[13px] text-slate-800">{v}</span><span className="block font-mono text-[9px] uppercase tracking-[0.1em] text-slate-400">{t(`cols.${k}`)}</span></span>
                          ))}
                        </>
                      ) : (
                        <span className="text-right"><span className="block font-mono text-[15px] font-semibold text-slate-900">{fmt(c.researchers)}</span><span className="block font-mono text-[9px] uppercase text-slate-400">{fmt1(c.share)}%</span></span>
                      )}
                    </button>
                  </li>
                );
              })}
            </Reveal>
          )}
          {s?.unplaced > 0 && <p className="mt-4 text-[13px] text-slate-500">{t('countries.unplaced', { n: fmt(s.unplaced) })}</p>}
        </Panel>

        {/* D-02 Detail negara */}
        <div ref={detailRef} className="scroll-mt-24" />
        {sel && (
          <Panel className="p-6 sm:p-8">
            <span className="absolute inset-x-0 top-0 h-1" style={{ backgroundColor: CONTINENT_COLOR[sel.continent] ?? '#94a3b8' }} />
            <Eyebrow code="D-02">{t('eyebrow.detail')}</Eyebrow>
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-4">
                <span className="text-[44px] leading-none">{countryFlag(sel.iso)}</span>
                <div>
                  <h2 className="text-2xl font-semibold text-slate-900">{cname(sel.iso)}</h2>
                  <p className="text-[14px] text-slate-500">{[sel.continent && t(`continents.${sel.continent}`), scopeLabel].filter(Boolean).join(' · ')}</p>
                </div>
              </div>
              <button type="button" onClick={() => setSelected(null)} aria-label={t('detail.close')} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="h-5 w-5" /></button>
            </div>
            <dl className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-8">
              {[['researchers', fmt(sel.researchers)], ['share', `${fmt1(sel.share)}%`], ['institutions', fmt(sel.institutions)], ['works', fmt(sel.works)],
                ['citations', fmt(sel.citations)], ['cpp', fmt2(sel.cpp)], ['median_h', fmt1(sel.median_h)], ['wizdam', fmt2(sel.wizdam)]].map(([k, v]) => (
                <div key={k}><dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-slate-400">{t(`cols.${k}`)}</dt><dd className="mt-1 font-mono text-[18px] font-semibold text-slate-900">{v}</dd></div>
              ))}
            </dl>
            <div className="mt-8 grid gap-8 lg:grid-cols-3">
              <div>
                <h3 className="mb-3 text-[14px] font-semibold text-slate-900">{t('detail.sdgs')}</h3>
                {sel.top_sdgs.length === 0 ? <p className="text-[14px] text-slate-500">—</p> : (
                  <ul className="space-y-2">
                    {sel.top_sdgs.map((x) => (
                      <li key={x.sdg} className="flex items-center gap-3">
                        <SdgIcon n={x.sdg} className="h-8 w-8" />
                        <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium text-slate-800">{t(`sdg_names.${x.sdg}`)}</span>
                          <span className="block font-mono text-[11px] text-slate-400">{t('detail.sdg_meta', { w: fmt(x.works), p: fmt1(x.share) })}</span></span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <h3 className="mb-3 text-[14px] font-semibold text-slate-900">{t('detail.institutions')}</h3>
                {(() => {
                  const list = (data?.institutions ?? []).filter((x) => x.country === sel.iso).slice(0, 6);
                  return list.length === 0 ? <p className="text-[14px] text-slate-500">—</p> : (
                    <ul className="space-y-2">
                      {list.map((x) => (
                        <li key={x.name} className="flex items-baseline justify-between gap-3 text-[13px]">
                          {x.code ? <Link to={`/institutions/${x.code}`} className="truncate font-medium text-slate-800 hover:text-indigo-600">{x.name}</Link> : <span className="truncate font-medium text-slate-800">{x.name}</span>}
                          <span className="shrink-0 font-mono text-slate-500">{t('detail.inst_meta', { n: fmt(x.researchers) })}</span>
                        </li>
                      ))}
                    </ul>
                  );
                })()}
              </div>
              <div>
                <h3 className="mb-3 text-[14px] font-semibold text-slate-900">{t('detail.partners')}</h3>
                {linksOf(sel.iso).length === 0 ? <p className="text-[14px] text-slate-500">{t('detail.no_partners')}</p> : (
                  <ul className="space-y-2">
                    {linksOf(sel.iso).slice(0, 6).map((l) => {
                      const other = l.a === sel.iso ? l.b : l.a;
                      return (
                        <li key={other} className="flex items-baseline justify-between gap-3 text-[13px]">
                          <button type="button" onClick={() => choose(other)} className="truncate text-left font-medium text-slate-800 hover:text-indigo-600">{countryFlag(other)} {cname(other)}</button>
                          <span className="shrink-0 font-mono text-slate-500">{t('links.works', { n: fmt(l.works) })}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          </Panel>
        )}

        <div className="grid items-start gap-8 lg:grid-cols-[1fr_1.4fr]">
          {/* D-03 Benua */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="D-03">{t('eyebrow.continents')}</Eyebrow>
            <h2 className="text-xl font-semibold text-slate-900">{t('continents_panel.title')}</h2>
            <p className="mt-1 text-[14px] text-slate-500">{t('continents_panel.lead')}</p>
            <div className="mt-6">
              <HBars max={100} labelWidth={110} activeKey={continent} onSelect={(row) => setContinent((cur) => (cur === row.key ? '' : row.key))}
                data={(data?.continents ?? []).map((c) => ({ key: c.id, label: t(`continents.${c.id}`), value: c.share, color: CONTINENT_COLOR[c.id], display: `${fmt1(c.share)}%`, row: c }))}
                renderTip={(d) => <span>{d.label}: {t('continents_panel.meta', { r: fmt(d.row.researchers), c: fmt(d.row.countries) })} · {d.display}</span>} />
            </div>
            <p className="mt-4 text-[13px] text-slate-500">{t('continents_panel.note')}</p>
          </Panel>

          {/* D-04 Kolaborasi antarnegara */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="D-04">{t('eyebrow.links')}</Eyebrow>
            <h2 className="text-xl font-semibold text-slate-900">{t('links.title')}</h2>
            <p className="mt-1 text-[14px] text-slate-500">{t('links.lead', { n: fmt(s?.intl_works), p: fmt1(s?.intl_share) })}</p>
            {(data?.links ?? []).length === 0 ? <div className="mt-6"><Empty>{t('links.empty')}</Empty></div> : (
              <div className="mt-5">
                <HBars labelWidth={wide ? 260 : 170} color="#fbbf24" rowHeight={30}
                  data={data.links.slice(0, 16).map((l, i) => ({ key: `${l.a}-${l.b}`, label: `${i + 1}. ${countryFlag(l.a)} ${cname(l.a)} ↔ ${countryFlag(l.b)} ${cname(l.b)}`, value: l.works, display: fmt(l.works) }))}
                  renderTip={(d) => <span>{d.label}: {t('links.tip', { n: d.display })}</span>} />
              </div>
            )}
          </Panel>
        </div>

        {/* D-05 Matriks negara × SDG */}
        {(data?.matrix ?? []).length > 0 && (
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="D-05">{t('eyebrow.matrix')}</Eyebrow>
            <h2 className="text-xl font-semibold text-slate-900">{t('matrix.title')}</h2>
            <p className="mt-1 max-w-3xl text-[14px] text-slate-500">{t('matrix.lead')}</p>
            <div className="mt-6 overflow-x-auto">
              <div className="min-w-[760px]">
                <CountrySdgHeat rows={data.matrix} onSelect={choose} cname={cname} fmt={fmt} fmt1={fmt1} t={t} />
              </div>
            </div>
            <p className="mt-4 text-[13px] text-slate-500">{t('matrix.note')}</p>
          </Panel>
        )}

        {/* D-06 Institusi */}
        {(data?.institutions ?? []).length > 0 && (
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="D-06">{t('eyebrow.institutions')}</Eyebrow>
            <h2 className="text-xl font-semibold text-slate-900">{t('institutions.title')}</h2>
            <p className="mt-1 text-[14px] text-slate-500">{t('institutions.lead', { shown: fmt(data.institutions.length), n: fmt(s?.institutions) })}</p>
            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-[14px]">
                <thead>
                  <tr className="border-b border-slate-200 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">
                    <th className="py-2 pr-3 text-left font-medium">#</th>
                    <th className="py-2 pr-3 text-left font-medium">{t('institutions.name')}</th>
                    <th className="py-2 pr-3 text-left font-medium">{t('institutions.country')}</th>
                    <th className="py-2 pr-3 text-right font-medium">{t('cols.researchers')}</th>
                    <th className="py-2 pr-3 text-right font-medium">{t('cols.median_h')}</th>
                    <th className="py-2 text-right font-medium">{t('cols.wizdam')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.institutions.map((x, i) => (
                    <tr key={x.name}>
                      <td className="py-2 pr-3 font-mono text-[12px] text-slate-400">{i + 1}</td>
                      <td className="py-2 pr-3 font-medium text-slate-800">{x.code ? <Link to={`/institutions/${x.code}`} className="hover:text-indigo-600">{x.name}</Link> : x.name}</td>
                      <td className="whitespace-nowrap py-2 pr-3 text-slate-600">{x.country ? `${countryFlag(x.country)} ${cname(x.country)}` : '—'}</td>
                      <td className="py-2 pr-3 text-right font-mono font-semibold text-slate-900">{fmt(x.researchers)}</td>
                      <td className="py-2 pr-3 text-right font-mono text-slate-700">{fmt1(x.median_h)}</td>
                      <td className="py-2 text-right font-mono text-slate-700">{fmt2(x.wizdam)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )}

        {/* D-07 Metode */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="D-07">{t('eyebrow.method')}</Eyebrow>
          <h2 className="text-xl font-semibold text-slate-900">{t('method.title')}</h2>
          <div className="mt-5 grid gap-6 text-[14px] leading-relaxed text-slate-600 md:grid-cols-3">
            {['scope', 'works', 'links'].map((k) => (
              <div key={k}><h3 className="mb-2 font-semibold text-slate-900">{t(`method.${k}.title`)}</h3><p>{t(`method.${k}.body`)}</p></div>
            ))}
          </div>
        </Panel>
      </div>
    </main>
  );
};

export default ResearcherDistribution;