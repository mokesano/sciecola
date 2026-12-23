/** Bendera emoji dari kode ISO 3166-1 alpha-2 ("ID" → 🇮🇩); string kosong bila bukan kode. */
export const countryFlag = (iso) => (/^[A-Z]{2}$/.test(String(iso ?? ''))
  ? String.fromCodePoint(...[...iso].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
  : '');

export default countryFlag;