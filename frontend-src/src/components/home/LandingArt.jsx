import React, { useEffect, useId, useMemo, useState } from 'react';
import useInView from '../../hooks/useInView';

/*
 * Ilustrasi beranda publik — SVG beranimasi, tanpa gambar raster dan tanpa pustaka tambahan.
 * Gaya & keyframes: styles/landing.css (kelas sc-art*, sc-pipe*, sc-heroflow*, sc-net*, sc-term*,
 * sc-wheel*). Gaya dasarnya satu: jalur + aliran putus-putus + partikel (sc-pipe) — dipakai hero
 * dan seksi Cara Kerja.
 *
 * Kinerja: setiap ilustrasi dibungkus ArtFrame — animasi CSS dijeda (animation-play-state)
 * dan animasi SMIL dijeda (svg.pauseAnimations) selama ilustrasi tidak terlihat di layar,
 * serta dimatikan bila pengguna memilih "kurangi gerakan" (prefers-reduced-motion).
 * Semua koordinat deterministik (tanpa Math.random) agar tampilan stabil antar-render.
 */

export const SDG_COLORS = [
  '#E5243B', '#DDA63A', '#4C9F38', '#C5192D', '#FF3A21', '#26BDE2', '#FCC30B', '#A21942', '#FD6925',
  '#DD1367', '#FD9D24', '#BF8B2E', '#3F7E44', '#0A97D9', '#56C02B', '#00689D', '#19486A',
];

const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** id unik yang aman dipakai di url(#…) (useId React berisi karakter « » :). */
const useSvgId = (p) => `${p}${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

/** Bilangan acak semu berbenih — posisi bintang/simpul selalu sama. */
const seeded = (seed) => () => {
  let t = (seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const polar = (cx, cy, r, deg) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
};

/* ─── Bingkai: jeda saat tak terlihat ───────────────────────────────── */

export const ArtFrame = ({ viewBox, label, className = '', children }) => {
  const [ref, inView] = useInView({ rootMargin: '160px' });
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const svg = ref.current;
    if (inView) setEntered(true);
    if (!svg || typeof svg.pauseAnimations !== 'function') return;
    if (inView && !reduceMotion()) svg.unpauseAnimations();
    else svg.pauseAnimations();
  }, [inView, ref]);
  return (
    <svg ref={ref} viewBox={viewBox} preserveAspectRatio="xMidYMid meet"
      className={`sc-art ${inView ? '' : 'sc-art_paused'} ${entered ? 'sc-art_in' : ''} ${className}`}
      role={label ? 'img' : undefined} aria-label={label || undefined} aria-hidden={label ? undefined : true}>
      {children}
    </svg>
  );
};

/* ─── Bagian bersama: mesin AI & cincin 17 SDG ──────────────────────── */

/** Heksagon mesin Sciecola dengan jaringan saraf berkedip; berpusat di (0,0). */
const EngineHex = ({ gid }) => (
  <>
    <polygon points="0,-86 74.5,-43 74.5,43 0,86 -74.5,43 -74.5,-43" className="sc-pipe__hex" />
    <polygon points="0,-62 53.7,-31 53.7,31 0,62 -53.7,31 -53.7,-31" fill={`url(#${gid}-eng)`} className="sc-pipe__hexIn" />
    <circle r="70" className="sc-pipe__spin" />
    {[[-26, -18], [0, -30], [26, -18], [-26, 14], [0, 2], [26, 14], [-13, 32], [13, 32]].map(([x, y], i, arr) => (
      <g key={i}>
        {i < arr.length - 1 && <line x1={x} y1={y} x2={arr[i + 1][0]} y2={arr[i + 1][1]} className="sc-pipe__syn" />}
        <circle cx={x} cy={y} r="4" className="sc-pipe__neuron" style={{ animationDelay: `${i * 0.18}s` }} />
      </g>
    ))}
  </>
);

/** Cincin 17 warna SDG yang berputar pelan dengan tanda centang; berpusat di (0,0). */
const SdgRing = () => (
  <>
    <circle r="78" className="sc-pipe__plate" />
    <g className="sc-pipe__ringSpin">
      {SDG_COLORS.map((c, i) => {
        const a0 = (360 / 17) * i + 1.5;
        const a1 = (360 / 17) * (i + 1) - 1.5;
        const [x0, y0] = polar(0, 0, 58, a0);
        const [x1, y1] = polar(0, 0, 58, a1);
        return <path key={c} d={`M ${x0.toFixed(2)} ${y0.toFixed(2)} A 58 58 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`} stroke={c} className="sc-pipe__seg" />;
      })}
    </g>
    <circle r="34" className="sc-pipe__check" />
    <path d="M -13 1 L -4 10 L 14 -9" className="sc-pipe__tick" />
  </>
);

const SourceChip = ({ text, color, delay = 0 }) => (
  <g className="sc-pipe__chip" style={{ animationDelay: `${delay}s` }}>
    <rect x="-52" y="-13" width="104" height="26" rx="8" className="sc-pipe__chipBox" />
    <circle cx="-36" cy="0" r="5" fill={color} />
    <text x="-24" y="4.5" className="sc-pipe__chipTxt">{text}</text>
  </g>
);

const FlowDefs = ({ gid, paths }) => (
  <defs>
    <linearGradient id={`${gid}-flow`} x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stopColor="#22D3EE" />
      <stop offset="100%" stopColor="#FB923C" />
    </linearGradient>
    <radialGradient id={`${gid}-eng`} cx="50%" cy="40%" r="60%">
      <stop offset="0%" stopColor="#FDBA74" stopOpacity=".9" />
      <stop offset="60%" stopColor="#EA580C" stopOpacity=".55" />
      <stop offset="100%" stopColor="#7C2D12" stopOpacity=".2" />
    </radialGradient>
    {paths.map((d, i) => <path key={i} id={`${gid}-p${i}`} d={d} />)}
  </defs>
);

/** Jalur + aliran putus-putus + partikel yang bergerak di sepanjang jalur. */
const FlowPaths = ({ gid, paths, dots }) => (
  <>
    {paths.map((d) => (
      <g key={d}>
        <path d={d} className="sc-pipe__track" />
        <path d={d} stroke={`url(#${gid}-flow)`} className="sc-pipe__flow" />
      </g>
    ))}
    {dots.map(({ p, color, begin, dur = 2.8 }, k) => (
      <circle key={k} r="4.5" fill={color} className="sc-pipe__dot">
        <animateMotion dur={`${dur}s`} begin={`-${begin.toFixed(2)}s`} repeatCount="indefinite">
          <mpath href={`#${gid}-p${p}`} />
        </animateMotion>
      </circle>
    ))}
  </>
);

/* ─── 1. Hero: graf pengetahuan (versi gelap animasi Direktori) ───── */

const HERO_HUBS = [
  { x: 132, y: 128, c: '#A6CE39' }, { x: 430, y: 108, c: '#22D3EE' },
  { x: 474, y: 344, c: '#FB923C' }, { x: 118, y: 368, c: '#F472B6' },
];
const HERO_CORE = { x: 286, y: 248 };

export const HeroNetworkArt = ({ label, hubs = [] }) => {
  const g = useSvgId('hnet');
  const { nodes, edges, pulses, spokes } = useMemo(() => {
    const rnd = seeded(91);
    const ns = Array.from({ length: 30 }, (_, i) => {
      const a = rnd() * Math.PI * 2;
      const d = 0.28 + Math.sqrt(rnd()) * 0.72;
      return { i, x: HERO_CORE.x + Math.cos(a) * d * 250, y: HERO_CORE.y + Math.sin(a) * d * 215, r: 3 + rnd() * 5, c: SDG_COLORS[i % 17] };
    }).filter((n) => Math.hypot(n.x - HERO_CORE.x, n.y - HERO_CORE.y) > 78
      && HERO_HUBS.every((h) => Math.hypot(n.x - h.x, n.y - h.y) > 52));
    const near = (p, k) => ns.map((m) => ({ m, d: Math.hypot(m.x - p.x, m.y - p.y) }))
      .filter(({ m }) => m !== p).sort((x, y) => x.d - y.d).slice(0, k).map(({ m }) => m);
    const es = [];
    const add = (a, b) => { if (!es.some((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a))) es.push({ a, b }); };
    ns.forEach((n) => near(n, 2).forEach((m) => add(n, m)));
    HERO_HUBS.forEach((h) => near(h, 4).forEach((m) => add(h, m)));
    // denyut berjalan dari simpul menuju hub (data terkumpul), lalu dari hub ke inti SDG
    const ps = HERO_HUBS.flatMap((h) => near(h, 2).map((m) => ({ a: m, b: h })));
    return { nodes: ns, edges: es, pulses: ps, spokes: HERO_HUBS };
  }, []);
  const seg = (a, b) => `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;

  return (
    <ArtFrame viewBox="0 0 560 500" label={label} className="sc-net sc-hnet">
      <defs>
        <radialGradient id={`${g}-bg`} cx="50%" cy="50%" r="55%">
          <stop offset="0%" stopColor="#FB923C" stopOpacity=".18" />
          <stop offset="60%" stopColor="#7C3AED" stopOpacity=".06" />
          <stop offset="100%" stopColor="#050B16" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${g}-flow`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#22D3EE" />
          <stop offset="100%" stopColor="#FB923C" />
        </linearGradient>
      </defs>
      <ellipse cx={HERO_CORE.x} cy={HERO_CORE.y} rx="275" ry="240" fill={`url(#${g}-bg)`} />
      {[95, 165, 235].map((r) => (
        <ellipse key={r} cx={HERO_CORE.x} cy={HERO_CORE.y} rx={r * 1.12} ry={r * 0.94} className="sc-hnet__orbit" />
      ))}

      {edges.map((e, k) => <line key={k} x1={e.a.x} y1={e.a.y} x2={e.b.x} y2={e.b.y} className="sc-hnet__edge" />)}
      {spokes.map((h, k) => (
        <path key={`s${k}`} d={seg(h, HERO_CORE)} stroke={`url(#${g}-flow)`} className="sc-hnet__spoke" />
      ))}

      {pulses.map((e, k) => (
        <circle key={`p${k}`} r="2.8" className="sc-net__pulse">
          <animateMotion dur={`${1.8 + (k % 3) * 0.5}s`} begin={`-${(k * 0.37).toFixed(2)}s`} repeatCount="indefinite" path={seg(e.a, e.b)} />
        </circle>
      ))}
      {spokes.map((h, k) => (
        <circle key={`c${k}`} r="4" fill={h.c} className="sc-pipe__dot">
          <animateMotion dur="2.4s" begin={`-${(k * 0.6).toFixed(2)}s`} repeatCount="indefinite" path={seg(h, HERO_CORE)} />
        </circle>
      ))}

      {nodes.map((n) => (
        <g key={n.i}>
          <circle cx={n.x} cy={n.y} r={n.r + 6} fill={n.c} className="sc-net__halo" style={{ animationDelay: `${(n.i * 0.29).toFixed(2)}s` }} />
          <circle cx={n.x} cy={n.y} r={n.r} fill={n.c} stroke="rgba(255,255,255,.85)" strokeWidth="1.2" />
        </g>
      ))}

      {/* hub: peneliti, artikel, jurnal, institusi */}
      {HERO_HUBS.map((h, i) => (
        <g key={i} transform={`translate(${h.x} ${h.y})`}>
          <circle r="22" fill={h.c} className="sc-net__halo" style={{ animationDelay: `${i * 0.7}s` }} />
          <circle r="11" fill={h.c} stroke="#fff" strokeWidth="2" />
          {hubs[i] && (
            <g transform={`translate(0 ${h.y > HERO_CORE.y ? 36 : -34})`}>
              <rect x={-(hubs[i].length * 3.9 + 14)} y="-12" width={hubs[i].length * 7.8 + 28} height="24" rx="12" className="sc-pipe__chipBox" />
              <text y="4.5" textAnchor="middle" className="sc-pipe__chipTxt">{hubs[i]}</text>
            </g>
          )}
        </g>
      ))}

      {/* inti: peta 17 SDG */}
      <g transform={`translate(${HERO_CORE.x} ${HERO_CORE.y}) scale(.78)`}><SdgRing /></g>
      {hubs[4] && (
        <text x={HERO_CORE.x} y={HERO_CORE.y + 86} textAnchor="middle" className="sc-hnet__coreLbl">{hubs[4]}</text>
      )}
    </ArtFrame>
  );
};

/* ─── 2. Alur kerja: masukan → mesin AI → peta SDG (horizontal) ────── */

const PIPE_PATHS = ['M 232 150 C 300 70, 360 230, 420 150', 'M 580 150 C 640 70, 700 230, 768 150'];

export const PipelineArt = ({ labels = [] }) => {
  const g = useSvgId('pipe');
  return (
    <ArtFrame viewBox="0 0 1000 300" className="sc-pipe" label={labels.join(' → ')}>
      <FlowDefs gid={g} paths={PIPE_PATHS} />
      <FlowPaths gid={g} paths={PIPE_PATHS} dots={[0, 1].flatMap((p) => [0, 1, 2].map((i) => ({
        p, color: i === 1 ? '#22D3EE' : '#FDBA74', begin: i * 0.93,
      })))} />

      {/* 1 · masukan: kartu identitas bertumpuk */}
      <g className="sc-pipe__station" transform="translate(150 150)">
        <circle r="78" className="sc-pipe__plate" />
        {[['ORCID', '#A6CE39', -34], ['DOI', '#22D3EE', 0], ['Scopus', '#FB923C', 34]].map(([t, c, y], i) => (
          <g key={t} transform={`translate(0 ${y})`}><SourceChip text={t} color={c} delay={i * 0.4} /></g>
        ))}
      </g>
      {/* 2 · mesin */}
      <g className="sc-pipe__station" transform="translate(500 150)"><EngineHex gid={g} /></g>
      {/* 3 · keluaran */}
      <g className="sc-pipe__station" transform="translate(850 150)"><SdgRing /></g>

      {labels.map((l, i) => (
        <text key={l} x={[150, 500, 850][i]} y="282" textAnchor="middle" className="sc-pipe__lbl">{l}</text>
      ))}
    </ArtFrame>
  );
};

/* ─── 3. Jaringan peneliti/institusi (direktori) ───────────────────── */

export const NetworkArt = ({ label }) => {
  const g = useSvgId('net');
  const { nodes, edges, pulses } = useMemo(() => {
    const rnd = seeded(42);
    const ns = Array.from({ length: 24 }, (_, i) => {
      const a = rnd() * Math.PI * 2;
      const d = 40 + Math.sqrt(rnd()) * 175;
      return { i, x: 300 + Math.cos(a) * d * 1.25, y: 220 + Math.sin(a) * d * 0.85, r: 4 + rnd() * 6, c: SDG_COLORS[i % 17] };
    });
    const es = [];
    ns.forEach((n) => {
      ns.map((m) => ({ m, d: Math.hypot(m.x - n.x, m.y - n.y) }))
        .filter(({ m }) => m.i !== n.i)
        .sort((a, b) => a.d - b.d)
        .slice(0, 2)
        .forEach(({ m }) => { if (!es.some((e) => (e.a === m.i && e.b === n.i) || (e.a === n.i && e.b === m.i))) es.push({ a: n.i, b: m.i }); });
    });
    return { nodes: ns, edges: es, pulses: es.filter((_, k) => k % 4 === 0).slice(0, 8) };
  }, []);

  return (
    <ArtFrame viewBox="0 0 600 440" label={label} className="sc-net">
      <defs>
        <radialGradient id={`${g}-bg`} cx="50%" cy="50%" r="55%">
          <stop offset="0%" stopColor="#FB923C" stopOpacity=".16" />
          <stop offset="100%" stopColor="#FB923C" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="300" cy="220" rx="290" ry="210" fill={`url(#${g}-bg)`} />
      {[80, 140, 200].map((r) => (
        <ellipse key={r} cx="300" cy="220" rx={r * 1.3} ry={r * 0.9} className="sc-net__orbit" />
      ))}
      {edges.map((e) => (
        <line key={`${e.a}-${e.b}`} x1={nodes[e.a].x} y1={nodes[e.a].y} x2={nodes[e.b].x} y2={nodes[e.b].y} className="sc-net__edge" />
      ))}
      {pulses.map((e, k) => (
        <circle key={`p${k}`} r="3.2" className="sc-net__pulse">
          <animateMotion dur={`${2.2 + (k % 3) * 0.6}s`} begin={`-${(k * 0.45).toFixed(2)}s`} repeatCount="indefinite"
            path={`M ${nodes[e.a].x.toFixed(1)} ${nodes[e.a].y.toFixed(1)} L ${nodes[e.b].x.toFixed(1)} ${nodes[e.b].y.toFixed(1)}`} />
        </circle>
      ))}
      {nodes.map((n) => (
        <g key={n.i}>
          <circle cx={n.x} cy={n.y} r={n.r + 6} fill={n.c} className="sc-net__halo" style={{ animationDelay: `${(n.i * 0.29).toFixed(2)}s` }} />
          <circle cx={n.x} cy={n.y} r={n.r} fill={n.c} stroke="#fff" strokeWidth="1.5" />
        </g>
      ))}
    </ArtFrame>
  );
};

/* ─── 5. Terminal API ───────────────────────────────────────────────── */

const TERM_LINES = [
  ['p', '$ curl -X POST https://api.sangia.org/api/v1/sdg/classify \\'],
  ['m', '    -H "X-API-Key: sk_live_…" -d \'{"doi":"10.1016/j.marpol…"}\''],
  ['o', '{'],
  ['k', '  "status": "success",'],
  ['k', '  "sdgs": ['],
  ['s', '    { "sdg": 14, "label": "Life Below Water", "score": 0.92 },'],
  ['s', '    { "sdg": 13, "label": "Climate Action",   "score": 0.71 }'],
  ['k', '  ]'],
  ['o', '}'],
];

export const TerminalArt = ({ label }) => (
  <ArtFrame viewBox="0 0 640 330" label={label} className="sc-term">
    <rect x="1" y="1" width="638" height="328" rx="16" className="sc-term__win" />
    <rect x="1" y="1" width="638" height="40" rx="16" className="sc-term__bar" />
    <rect x="1" y="26" width="638" height="15" className="sc-term__bar" />
    {['#F87171', '#FBBF24', '#34D399'].map((c, i) => <circle key={c} cx={26 + i * 20} cy="21" r="6" fill={c} />)}
    <text x="320" y="26" textAnchor="middle" className="sc-term__title">sangia-api · REST</text>
    {TERM_LINES.map(([k, txt], i) => (
      <g key={i} className="sc-term__line" style={{ '--d': `${(i * 0.55).toFixed(2)}s` }}>
        <text x="26" y={76 + i * 27} className={`sc-term__txt sc-term__txt_${k}`}>{txt}</text>
      </g>
    ))}
    <rect x="26" y={76 + TERM_LINES.length * 27 - 14} width="9" height="17" className="sc-term__cursor" />
  </ArtFrame>
);

/* ─── 6. Roda 17 SDG (interaktif) ──────────────────────────────────── */

export const SdgWheel = ({ items = [], label, onPick }) => {
  const [hover, setHover] = useState(null);
  const byId = useMemo(() => Object.fromEntries(items.map((s) => [Number(s.sdg), s])), [items]);
  const active = hover ?? null;
  const info = active ? byId[active] : null;
  return (
    <div className="sc-wheel">
      <ArtFrame viewBox="0 0 400 400" label={label} className="sc-wheel__svg">
        <circle cx="200" cy="200" r="196" className="sc-wheel__outer" />
        {SDG_COLORS.map((c, i) => {
          const n = i + 1;
          const a0 = (360 / 17) * i + 0.9;
          const a1 = (360 / 17) * (i + 1) - 0.9;
          const big = 0;
          const [ox0, oy0] = polar(200, 200, 182, a0);
          const [ox1, oy1] = polar(200, 200, 182, a1);
          const [ix1, iy1] = polar(200, 200, 114, a1);
          const [ix0, iy0] = polar(200, 200, 114, a0);
          const [tx, ty] = polar(200, 200, 150, (a0 + a1) / 2);
          return (
            <g key={n} className={`sc-wheel__seg${active === n ? ' sc-wheel__seg_on' : ''}${active && active !== n ? ' sc-wheel__seg_dim' : ''}`}
              style={{ '--i': i }} onMouseEnter={() => setHover(n)} onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(n)} onBlur={() => setHover(null)}
              onClick={() => onPick?.(n)} role="button" tabIndex={0} aria-label={byId[n]?.name ? `SDG ${n}: ${byId[n].name}` : `SDG ${n}`}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick?.(n); } }}>
              <path d={`M ${ox0} ${oy0} A 182 182 0 ${big} 1 ${ox1} ${oy1} L ${ix1} ${iy1} A 114 114 0 ${big} 0 ${ix0} ${iy0} Z`} fill={c} />
              <text x={tx} y={ty + 5} textAnchor="middle" className="sc-wheel__num">{n}</text>
            </g>
          );
        })}
        <circle cx="200" cy="200" r="104" className="sc-wheel__hub" />
        <circle cx="200" cy="200" r="96" className="sc-wheel__hubRing" />
      </ArtFrame>
      <div className="sc-wheel__center" aria-hidden>
        {info ? (
          <>
            <span className="sc-wheel__big" style={{ color: SDG_COLORS[active - 1] }}>{active}</span>
            <span className="sc-wheel__name">{info.name}</span>
          </>
        ) : (
          <>
            <span className="sc-wheel__big">17</span>
            <span className="sc-wheel__name">{label}</span>
          </>
        )}
      </div>
    </div>
  );
};
