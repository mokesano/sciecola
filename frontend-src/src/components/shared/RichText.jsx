import React, { useMemo } from 'react';

/*
 * Teks berformat dari metadata (judul artikel Crossref/ORCID, dll.), mis.
 *   "Effectiveness of clove oil … <i>Abudefduf vaigiensis</i> (Quoy &amp; Gaimard, 1825)"
 *
 * Tag format umum ditampilkan sebagai elemen HTML aslinya; tag lain dibuang tetapi teksnya
 * dipertahankan (mis. <mml:math>, <jats:title>, <span>). Tidak memakai dangerouslySetInnerHTML:
 * teks diurai dengan DOMParser lalu dibangun ulang sebagai elemen React, jadi atribut, skrip,
 * dan handler event dari sumber tidak pernah ikut dirender.
 *
 *   <RichText text={a.title} />            → elemen berformat
 *   <RichText block as="div" text={a.abstract} />
 *                                          → juga paragraf, subjudul, dan daftar (abstrak JATS:
 *                                            <jats:p>, <jats:sec>, <jats:title>, <jats:list>)
 *   plainText(a.title)                     → teks polos (untuk aria-label, title, pelacakan)
 */

// tag sumber → elemen yang dirender
const ALLOWED = {
  i: 'i', em: 'em', b: 'b', strong: 'strong', u: 'u', sup: 'sup', sub: 'sub', small: 'small',
  br: 'br', s: 's', del: 'del', mark: 'mark', code: 'code', q: 'q', abbr: 'abbr',
  // JATS / Crossref
  italic: 'i', bold: 'b', underline: 'u', sc: 'scp', scp: 'scp',
};
const SKIP = new Set(['script', 'style', 'template', 'iframe', 'object', 'embed', 'noscript']);

// mode blok (abstrak): tag struktur → elemen + kelas jarak
const BLOCK = {
  p: ['p', 'mb-3 last:mb-0'],
  sec: ['div', 'mb-4 last:mb-0'],
  div: ['div', 'mb-3 last:mb-0'],
  title: ['p', 'mb-1 font-semibold text-slate-900'],
  h1: ['p', 'mb-1 font-semibold text-slate-900'],
  h2: ['p', 'mb-1 font-semibold text-slate-900'],
  h3: ['p', 'mb-1 font-semibold text-slate-900'],
  h4: ['p', 'mb-1 font-semibold text-slate-900'],
  ul: ['ul', 'mb-3 list-disc space-y-1 pl-6 last:mb-0'],
  ol: ['ol', 'mb-3 list-decimal space-y-1 pl-6 last:mb-0'],
  li: ['li', ''],
  'list-item': ['li', ''],
  blockquote: ['blockquote', 'mb-3 border-l-2 border-slate-300 pl-4 italic last:mb-0'],
  'disp-quote': ['blockquote', 'mb-3 border-l-2 border-slate-300 pl-4 italic last:mb-0'],
};
// judul "Abstract" bawaan JATS dibuang: halaman sudah punya judul bagiannya sendiri
const REDUNDANT_TITLE = /^\s*(abstract|abstrak|summary|ringkasan)\s*[.:]?\s*$/i;

const looksLikeMarkup = (s) => /<\/?[a-z][\w:.-]*[^>]*>|&[#\w]+;/i.test(s);

let parser = null;
const parse = (s) => {
  if (typeof DOMParser === 'undefined') return null;
  parser ??= new DOMParser();
  return parser.parseFromString(`<!doctype html><body>${s}`, 'text/html').body;
};

const tagOf = (node) => node.localName.replace(/^.*:/, '').toLowerCase(); // buang awalan namespace (mml:, jats:)

const build = (node, key, block = false) => {
  if (node.nodeType === 3) {
    // spasi/baris baru di antara elemen blok (lekukan XML) tidak berarti apa-apa
    if (block && !node.nodeValue.trim()) {
      const parent = node.parentNode;
      if (parent && (parent.localName === 'body' || BLOCK[tagOf(parent)]?.[0] === 'div'
        || ['ul', 'ol'].includes(BLOCK[tagOf(parent)]?.[0]) || tagOf(parent) === 'list')) return null;
    }
    return node.nodeValue;
  }
  if (node.nodeType !== 1) return null;
  const tag = tagOf(node);
  if (SKIP.has(tag)) return null;
  if (block && tag === 'title' && REDUNDANT_TITLE.test(node.textContent ?? '')) return null;
  const kids = Array.from(node.childNodes).map((c, k) => build(c, k, block));
  if (block) {
    if (tag === 'list') {
      const ordered = /^(order|number|arabic|alpha|roman)/i.test(node.getAttribute('list-type') ?? '');
      const [el, cls] = BLOCK[ordered ? 'ol' : 'ul'];
      return React.createElement(el, { key, className: cls }, kids);
    }
    if (BLOCK[tag]) {
      const [el, cls] = BLOCK[tag];
      return React.createElement(el, { key, className: cls || undefined }, kids);
    }
  }
  const el = ALLOWED[tag];
  if (el === 'br') return <br key={key} />;
  if (el === 'scp') return <span key={key} style={{ fontVariant: 'small-caps' }}>{kids}</span>;
  if (el) return React.createElement(el, { key }, kids);
  return <React.Fragment key={key}>{kids}</React.Fragment>;
};

/** Teks polos dari teks berformat (tag dibuang, entitas didekode). */
export const plainText = (text) => {
  const s = String(text ?? '');
  if (!looksLikeMarkup(s)) return s;
  const body = parse(s);
  return body ? (body.textContent ?? '').replace(/\s+/g, ' ').trim() : s.replace(/<[^>]*>/g, '');
};

const RichText = ({ text, as: Tag = React.Fragment, block = false, className, ...rest }) => {
  const s = String(text ?? '');
  const [content, structured] = useMemo(() => {
    if (!looksLikeMarkup(s)) return [s, false];
    const body = parse(s);
    if (!body) return [s.replace(/<[^>]*>/g, ''), false];
    const hasBlocks = block && Array.from(body.querySelectorAll('*')).some((n) => BLOCK[tagOf(n)] || tagOf(n) === 'list');
    return [Array.from(body.childNodes).map((c, k) => build(c, k, hasBlocks)), hasBlocks];
  }, [s, block]);
  if (Tag === React.Fragment) return <>{content}</>;
  // teks tanpa paragraf berformat: pertahankan baris baru aslinya
  const cls = [className, block && !structured ? 'whitespace-pre-line' : ''].filter(Boolean).join(' ') || undefined;
  return <Tag className={cls} {...rest}>{content}</Tag>;
};

export default RichText;