import i18n from 'i18next';

/**
 * Nama negara dari kode ISO 3166-1 alpha-2 (mis. "ID" → "Indonesia"), sesuai bahasa UI.
 * Nilai yang bukan kode dua huruf (data lama berupa nama negara) dikembalikan apa adanya.
 * Hanya untuk tampilan — kode negara di data/filter/URL tidak diubah.
 * Tanpa argumen lang: memakai bahasa UI aktif (i18next).
 */
const cache = new Map();

const uiLang = () => (String(i18n.language || 'id').toLowerCase().startsWith('en') ? 'en' : 'id');

export function countryName(value, lang = uiLang()) {
  if (!value) return '';
  const v = String(value).trim();
  if (!/^[A-Za-z]{2}$/.test(v)) return v;
  const key = `${lang}:${v.toUpperCase()}`;
  if (cache.has(key)) return cache.get(key);
  let name = v.toUpperCase();
  try {
    name = new Intl.DisplayNames([lang, 'en'], { type: 'region' }).of(v.toUpperCase()) || name;
  } catch { /* browser lama: tampilkan kode */ }
  cache.set(key, name);
  return name;
}

/**
 * Teks lokasi berpisah koma (mis. "Tanjungpinang, ID") → bagian yang berupa kode negara
 * diganti nama lengkap ("Tanjungpinang, Indonesia"); bagian lain tidak diubah.
 */
export function placeName(text, lang = uiLang()) {
  if (!text) return '';
  return String(text).split(',').map((s) => {
    const v = s.trim();
    return /^[A-Z]{2}$/.test(v) ? countryName(v, lang) : v;
  }).filter(Boolean).join(', ');
}

export default countryName;
