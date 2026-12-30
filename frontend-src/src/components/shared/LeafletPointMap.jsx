import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, SVGOverlay, CircleMarker, Tooltip, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import './LeafletPointMap.css';
import worldMap from './worldmap.svg';

/*
 * Peta titik interaktif berbasis Leaflet (react-leaflet): geser (seret), zoom (scroll / tombol + −,
 * cubit di layar sentuh), tooltip Leaflet.
 *
 * Peta dasar: ubin raster standar OpenStreetMap (tile.openstreetmap.org) — tanpa API key.
 * Wajib mengikuti Tile Usage Policy OSMF (operations.osmfoundation.org/policies/tiles/):
 * atribusi "© OpenStreetMap contributors" tampil, browser mengirim Referer (Referrer-Policy situs
 * strict-origin-when-cross-origin sudah memenuhi), tanpa header no-cache, tanpa unduhan massal.
 * Pemakaian halaman admin tergolong ringan. Warnanya diredam lewat CSS (LeafletPointMap.css)
 * agar senada dengan tampilan admin. (CARTO tidak dipakai: sejak 2026 wajib API key.)
 *
 * Cadangan (fallback): peta dunia SVG lokal (components/shared/worldmap.svg, viewBox 800 × 500,
 * Mercator x = 400 + 123·λ, y = 355.6 − 123·ln(tan(π/4 + φ/2))). SVG itu tampil seketika selagi
 * ubin dimuat; bila ubin OSM tidak selesai dalam TILE_TIMEOUT_MS, banyak yang gagal, atau
 * browser luring, ubin dilepas dan SVG dipakai seterusnya (sampai halaman dibuka lagi).
 * Karena proyeksi SVG juga Mercator dengan skala sama di kedua sumbu, ia dipasang sebagai
 * SVGOverlay pada CRS bawaan Leaflet (EPSG:3857) di batas geografis SVG_BOUNDS, sehingga
 * titik memakai lat/lng asli di kedua mode.
 *
 * points: [{ id, lat, lng, count, color, content }] — `content` = isi tooltip (ReactNode).
 * Mengisi tinggi pembungkusnya (h-full); atur tinggi dari luar.
 */

const W = 800;
const H = 500;
/** Batas geografis viewBox SVG (dihitung dari rumus proyeksi di atas untuk x 0..800, y 0..500). */
const SVG_BOUNDS = [[-55.6438, -186.3277], [83.6447, 186.3277]];
/** Bidang yang dipaskan saat peta dibuka / ukurannya berubah (tanpa Antartika). */
const WORLD_VIEW = [[-56, -170], [80, 180]];
const MAX_BOUNDS = [[-75, -230], [86, 230]];

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';
/** Batas tunggu ubin pertama selesai dimuat sebelum beralih ke peta SVG. */
const TILE_TIMEOUT_MS = 6000;
/** Jumlah ubin gagal (sebelum berhasil tampil) yang dianggap server ubin sedang bermasalah. */
const TILE_ERROR_LIMIT = 4;
const TILE_MAX_ZOOM = 19;

/** Jari-jari penanda (px layar), rumus penanda Leaflet lama: count / 90, 5–14 px. */
const radiusOf = (count) => Math.max(5, Math.min(14, Math.floor((Number(count) || 0) / 90)));

const useCountryPaths = () => {
  const [paths, setPaths] = useState([]);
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
    else fetch(src).then((r) => r.text()).then(parse).catch(() => {});
    return () => { alive = false; };
  }, []);
  return paths;
};

/**
 * Paskan dunia ke kotak saat dimuat & saat ukuran berubah; zoom-out tidak lebih jauh dari itu.
 * Zoom-in: sampai TILE_MAX_ZOOM dengan ubin OSM, atau 16x tampilan dunia pada peta SVG
 * (lebih dalam dari itu garis negara SVG sudah kasar).
 */
const FitWorld = ({ mode }) => {
  const map = useMap();
  const minZoomRef = useRef(0);
  useEffect(() => {
    map.attributionControl?.setPrefix(false);
    const fit = () => {
      map.invalidateSize();
      const z = map.getBoundsZoom(WORLD_VIEW, false);
      minZoomRef.current = z;
      map.setMinZoom(z);
      map.fitBounds(WORLD_VIEW, { animate: false });
    };
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    ro?.observe(map.getContainer());
    return () => ro?.disconnect();
  }, [map]);
  useEffect(() => {
    map.setMaxZoom(mode === 'fallback' ? minZoomRef.current + 4 : TILE_MAX_ZOOM);
  }, [map, mode]);
  return null;
};

const LeafletPointMap = ({ points = [], ariaLabel = '' }) => {
  const paths = useCountryPaths();
  // 'loading' → ubin OSM sedang dimuat (SVG menutupinya) · 'tiles' → OSM tampil · 'fallback' → SVG saja
  const [mode, setMode] = useState(() => (typeof navigator !== 'undefined' && navigator.onLine === false ? 'fallback' : 'loading'));
  const stats = useRef({ ok: 0, err: 0 });

  useEffect(() => {
    if (mode !== 'loading') return undefined;
    const id = setTimeout(() => setMode((m) => (m === 'loading' ? 'fallback' : m)), TILE_TIMEOUT_MS);
    return () => clearTimeout(id);
  }, [mode]);

  const tileEvents = useMemo(() => ({
    tileload: () => { stats.current.ok += 1; },
    tileerror: () => {
      stats.current.err += 1;
      if (stats.current.ok === 0 && stats.current.err >= TILE_ERROR_LIMIT) {
        setMode((m) => (m === 'loading' ? 'fallback' : m));
      }
    },
    // 'load' = semua ubin yang terlihat selesai (berhasil atau gagal).
    load: () => {
      const { ok, err } = stats.current;
      setMode((m) => (m !== 'loading' ? m : (ok > 0 && err <= ok ? 'tiles' : 'fallback')));
    },
  }), []);

  const placed = useMemo(() => points
    .filter((p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)))
    .map((p) => ({
      ...p,
      pos: [Math.max(-84, Math.min(84, Number(p.lat))), Math.max(-180, Math.min(180, Number(p.lng)))],
      r: radiusOf(p.count),
    })), [points]);

  return (
    <MapContainer
      bounds={WORLD_VIEW}
      maxBounds={MAX_BOUNDS}
      maxBoundsViscosity={0.8}
      zoomSnap={0.25}
      zoomDelta={0.5}
      wheelPxPerZoomLevel={90}
      worldCopyJump={false}
      className="lpm-map h-full w-full"
      aria-label={ariaLabel}
    >
      <FitWorld mode={mode} />
      {mode !== 'fallback' && (
        <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION}
          maxZoom={TILE_MAX_ZOOM} noWrap detectRetina={false} eventHandlers={tileEvents} />
      )}
      {mode !== 'tiles' && (
        <SVGOverlay bounds={SVG_BOUNDS} attributes={{ viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', class: 'lpm-svgbase' }}>
          <rect x="0" y="0" width={W} height={H} fill="#f8fafc" />
          {paths.map((s, i) => (
            <path key={s.iso + i} d={s.d} fill="#e2e8f0" stroke="#ffffff" strokeWidth={0.5} vectorEffect="non-scaling-stroke" />
          ))}
        </SVGOverlay>
      )}
      {placed.map((p) => (
        <React.Fragment key={p.id}>
          <CircleMarker center={p.pos} radius={p.r} interactive={false} className="lpm-pulse"
            pathOptions={{ stroke: false, fillColor: p.color, fillOpacity: 0.55 }} />
          <CircleMarker center={p.pos} radius={p.r}
            pathOptions={{ color: '#ffffff', weight: 1.5, fillColor: p.color, fillOpacity: 0.9 }}
            eventHandlers={{
              mouseover: (e) => e.target.setStyle({ color: '#0f172a' }),
              mouseout: (e) => e.target.setStyle({ color: '#ffffff' }),
            }}>
            <Tooltip direction="top" offset={[0, -p.r]} className="lpm-tip" opacity={1}>
              <div className="min-w-[160px]">{p.content}</div>
            </Tooltip>
          </CircleMarker>
        </React.Fragment>
      ))}
    </MapContainer>
  );
};

export default LeafletPointMap;
