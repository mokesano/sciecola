import { cleanDoi } from './doi';
import { ORCID_PATTERN, orcidChecksumOk } from './orcid';

/*
 * Pengenal jenis ID peneliti/artikel dari teks bebas — dipakai kotak pencarian beranda
 * (ikon berganti sesuai jenis saat mengetik, lalu tujuan saat dikirim).
 *
 *   detectResearchId('https://doi.org/10.1016/j.marpol.2024.106')
 *     → { type: 'doi', value: '10.1016/j.marpol.2024.106', complete: true }
 *
 * Jenis: orcid · scopus · sinta · researcherid · doi · numeric (angka 8–9 digit: bisa Scopus
 * atau SINTA, pengguna diminta memilih). complete=false berarti jenisnya sudah terbaca dari
 * awalan tetapi isinya belum lengkap (ikon tetap tampil, belum bisa dikirim).
 *
 * DOI mengikuti aturan server (api/wrapper/article_profile.php & src/Citation/CitationStore.php):
 * awalan https://doi.org/, https://dx.doi.org/, "doi:" dibuang, lalu harus berbentuk
 * 10.<registran ≥4 digit>/<sufiks>. Bentuk tautan lain yang lazim ikut dikenali di sini
 * (www.doi.org, http, %2F hasil salin dari alamat), lalu dikirim dalam bentuk baku.
 */

const DOI_FULL = /^10\.\d{4,}\/\S+$/;
const RID_FULL = /^[A-Z]{1,3}-\d{4}-\d{4}$/i;

/** Rapikan tautan/teks DOI ke bentuk baku "10.xxxx/…" (tanpa awalan tautan). */
export function normalizeDoi(raw) {
  let s = String(raw ?? '').trim();
  if (/%2F/i.test(s)) {
    try { s = decodeURIComponent(s); } catch { /* biarkan */ }
  }
  s = s.replace(/^https?:\/\/(www\.)?(dx\.)?doi\.org\//i, '').replace(/^(www\.)?(dx\.)?doi\.org\//i, '');
  return cleanDoi(s).replace(/\s+/g, '');
}

/** Angka dari tautan profil Scopus / SINTA bila yang ditempel berupa alamat. */
const fromUrl = (s) => {
  const scopus = s.match(/scopus\.com\/.*authorId=(\d{5,15})/i);
  if (scopus) return { type: 'scopus', value: scopus[1], complete: true };
  const sinta = s.match(/sinta\.(?:kemdikbud|kemdiktisaintek)\.go\.id\/authors\/(?:profile|detail)[/?](?:id=)?(\d{3,10})/i);
  if (sinta) return { type: 'sinta', value: sinta[1], complete: true };
  const orcid = s.match(/orcid\.org\/(\d{4}-\d{4}-\d{4}-\d{3}[\dX])/i);
  if (orcid) return { type: 'orcid', value: orcid[1].toUpperCase(), complete: true, checksumOk: orcidChecksumOk(orcid[1].toUpperCase()) };
  return null;
};

export function detectResearchId(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return { type: null, value: '', complete: false };

  const url = fromUrl(s);
  if (url) return url;

  // DOI: tautan doi.org, awalan doi:, atau diawali "10."
  if (/^(https?:\/\/)?(www\.)?(dx\.)?doi\.org\//i.test(s) || /^doi:/i.test(s) || /^10\./.test(s)) {
    const value = normalizeDoi(s);
    return { type: 'doi', value, complete: DOI_FULL.test(value) };
  }

  // ORCID: 0000-0000-0000-000X (lengkap) atau sudah berpola 4 digit + tanda hubung
  const up = s.toUpperCase();
  if (ORCID_PATTERN.test(up)) return { type: 'orcid', value: up, complete: true, checksumOk: orcidChecksumOk(up) };
  if (/^\d{4}-\d{0,4}(-\d{0,4}){0,2}(-\d{0,3}[\dX]?)?$/.test(up) && up.includes('-')) {
    return { type: 'orcid', value: up, complete: false };
  }

  // ResearcherID (Web of Science): A-1234-2010
  if (RID_FULL.test(s)) return { type: 'researcherid', value: up, complete: true };
  if (/^[A-Z]{1,3}-\d{0,4}(-\d{0,4})?$/i.test(s) && /-/.test(s)) return { type: 'researcherid', value: up, complete: false };

  // Angka: Scopus Author ID 10–11 digit, SINTA ID ≤7 digit, 8–9 digit bisa keduanya
  if (/^\d+$/.test(s)) {
    if (s.length >= 10 && s.length <= 12) return { type: 'scopus', value: s, complete: true };
    if (s.length >= 4 && s.length <= 7) return { type: 'sinta', value: s, complete: true };
    if (s.length === 8 || s.length === 9) return { type: 'numeric', value: s, complete: true };
    return { type: 'numeric', value: s, complete: false };
  }

  return { type: null, value: s, complete: false };
}
