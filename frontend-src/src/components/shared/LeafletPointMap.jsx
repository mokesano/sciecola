import React, { useEffect, useMemo, useState } from 'react';
import { CRS } from 'leaflet';
import { MapContainer, SVGOverlay, CircleMarker, Tooltip, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import './LeafletPointMap.css';
import worldMap from './worldmap.svg';
import { projectLatLng } from './WorldPointMap';

/*
 * Peta titik interaktif berbasis Leaflet (react-leaflet) — geser (seret), zoom (scroll / tombol + −,
 * cubit di layar sentuh), tooltip Leaflet. Tetap TANPA ubin/API peta eksternal: latarnya peta dunia
 * SVG lokal yang sama dengan WorldPointMap (components/shared/worldmap.svg, viewBox 800 × 500,
 * Mercator) dipasang sebagai SVGOverlay pada CRS.Simple, jadi batas negara tetap tajam di setiap
 * tingkat zoom. Koordinat titik diproyeksikan dengan projectLatLng() milik WorldPointMap.
 *
 * points: [{ id, lat, lng, count, color, content }] — `content` = isi tooltip (ReactNode).
 * Mengisi tinggi pembungkusnya (h-full); atur tinggi dari luar.
 */

const W = 800;
const H = 500;
const BOUNDS = [[0, 0], [H, W]];               // CRS.Simple: [y, x], y ke atas
const toLatLng = ({ x, y }) => [H - y, x];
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

/** Paskan peta dunia ke kotak saat dimuat & saat ukuran berubah; zoom-out tidak lebih jauh dari itu. */
const FitWorld = () => {
  const map = useMap();
  useEffect(() => {
    const fit = () => {
      map.invalidateSize();
      const z = map.getBoundsZoom(BOUNDS, false);
      map.setMinZoom(z);
      // Batas zoom-in relatif terhadap tampilan seluruh dunia (16x): lebih dalam dari
      // itu garis negara SVG sudah kasar dan peta tampak kosong.
      map.setMaxZoom(z + 4);
      map.fitBounds(BOUNDS, { animate: false });
    };
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    ro?.observe(map.getContainer());
    return () => ro?.disconnect();
  }, [map]);
  return null;
};

const LeafletPointMap = ({ points = [], ariaLabel = '' }) => {
  const paths = useCountryPaths();
  const placed = useMemo(() => points
    .filter((p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)))
    .map((p) => ({ ...p, pos: toLatLng(projectLatLng(p.lat, p.lng)), r: radiusOf(p.count) })), [points]);

  return (
    <MapContainer
      crs={CRS.Simple}
      bounds={BOUNDS}
      maxBounds={[[-H * 0.25, -W * 0.25], [H * 1.25, W * 1.25]]}
      maxBoundsViscosity={0.8}
      zoomSnap={0.25}
      zoomDelta={0.5}
      wheelPxPerZoomLevel={90}
      maxZoom={6}
      attributionControl={false}
      className="lpm-map h-full w-full"
      aria-label={ariaLabel}
    >
      <FitWorld />
      <SVGOverlay bounds={BOUNDS} attributes={{ viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none' }}>
        {paths.map((s, i) => (
          <path key={s.iso + i} d={s.d} fill="#e2e8f0" stroke="#ffffff" strokeWidth={0.5} vectorEffect="non-scaling-stroke" />
        ))}
      </SVGOverlay>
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
