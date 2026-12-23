/*
 * Alamat halaman artikel: /doi/{DOI} dengan garis miring DOI apa adanya.
 *
 *   doiPath('10.1016/j.heares.2026.109848') → '/doi/10.1016/j.heares.2026.109848'
 *
 * Tiap ruas di antara "/" tetap di-encode (mis. "<", "#", "?", spasi, "%"), jadi DOI yang
 * memuat karakter khusus tetap aman, tetapi "/" tidak lagi menjadi "%2F". Server sudah
 * meneruskan /doi/… (termasuk yang bergaris miring dan bertitik) ke aplikasi
 * (public/.htaccess, bagian ROUTE UNTUK HALAMAN APLIKASI).
 */

/** Rapikan masukan DOI: buang awalan https://doi.org/ atau "doi:", spasi di ujung. */
export const cleanDoi = (doi) => String(doi ?? '')
  .trim()
  .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
  .replace(/^doi:\s*/i, '');

/** Path halaman artikel untuk sebuah DOI. */
// Karakter yang sah di path URL (RFC 3986 pchar) dibiarkan apa adanya agar alamat tetap terbaca.
const encodeSegment = (seg) => encodeURIComponent(seg).replace(/%(3A|3B|40|2C|3D|2B|24|26)/gi, (m) => decodeURIComponent(m));

export const doiPath = (doi) => `/doi/${cleanDoi(doi).split('/').map(encodeSegment).join('/')}`;

/**
 * DOI dari pathname /doi/… . Menerima juga alamat lama yang memakai %2F
 * (/doi/10.1016%2Fj.x) — hasilnya DOI utuh yang sudah didekode.
 */
export const doiFromPath = (pathname) => {
  const rest = String(pathname ?? '').replace(/^\/doi\/?/, '');
  try {
    return cleanDoi(decodeURIComponent(rest));
  } catch {
    return cleanDoi(rest);
  }
};