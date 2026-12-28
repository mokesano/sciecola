import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY } from 'd3-force';

/*
 * Tata letak jejaring ego rekan penulis dengan d3-force (dipakai CoauthorNetwork.jsx).
 *   · titik 0 = peneliti, dipaku di tengah
 *   · forceLink: garis ke peneliti makin pendek bila karya bersama makin banyak; garis antar-rekan
 *     menarik rekan yang menulis bersama agar berkelompok
 *   · forceManyBody: titik saling menolak · forceCollide: titik (dan ruang labelnya) tidak bertumpuk
 *   · forceX/forceY lemah: jejaring tidak melebar keluar bingkai
 * Simulasi dihitung di muka (TICKS langkah) agar grafik langsung tampil di posisi akhirnya;
 * hasilnya deterministik (posisi awal d3 = pola filotaksis, tanpa acak).
 */

export const W = 640;
export const H = 520;
export const TICKS = 300;

export const radius = (works, maxW) => 5 + Math.sqrt(works / Math.max(1, maxW)) * 13;

export function buildSimulation(nodes, links) {
  const maxW = Math.max(1, ...nodes.map((c) => c.works));
  const simNodes = [{ id: 0, ego: true, r: 24, fx: W / 2, fy: H / 2 }]
    .concat(nodes.map((c, i) => ({ id: i + 1, r: radius(c.works, maxW), works: c.works })));
  const simLinks = links.map((l) => ({ source: l.source, target: l.target, works: l.works }));
  const maxL = Math.max(1, ...links.filter((l) => l.source !== 0).map((l) => l.works));

  const sim = forceSimulation(simNodes)
    .force('link', forceLink(simLinks).id((d) => d.id)
      .distance((l) => (l.source.id === 0 ? 60 + 170 * (1 - Math.sqrt(l.works / maxW)) : 55))
      .strength((l) => (l.source.id === 0 ? 0.5 : 0.05 + 0.25 * (l.works / maxL))))
    .force('charge', forceManyBody().strength((d) => (d.ego ? -300 : -70)).distanceMax(320))
    .force('collide', forceCollide((d) => d.r + 9).iterations(2))
    .force('x', forceX(W / 2).strength(0.05))
    .force('y', forceY(H / 2).strength(0.06))
    .stop();
  sim.tick(TICKS);
  return { sim, simNodes, simLinks, maxL };
}

/** Transformasi awal agar seluruh jejaring masuk bingkai (tanpa memperbesar di atas 1×). */
export function fitTransform(simNodes, pad = 28) {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  simNodes.forEach((n) => {
    x0 = Math.min(x0, n.x - n.r); y0 = Math.min(y0, n.y - n.r);
    x1 = Math.max(x1, n.x + n.r); y1 = Math.max(y1, n.y + n.r + 14);
  });
  const k = Math.min(1, (W - pad * 2) / Math.max(1, x1 - x0), (H - pad * 2) / Math.max(1, y1 - y0));
  return { k, x: W / 2 - k * ((x0 + x1) / 2), y: H / 2 - k * ((y0 + y1) / 2) };
}
