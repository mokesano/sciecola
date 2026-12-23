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

const looksLikeMarkup = (s) => /<\/?[a-z][\w:.-]*[^>]*>|&[#\w]+;/i.test(s);

let parser = null;
const parse = (s) => {
  if (typeof DOMParser === 'undefined') return null;
  parser ??= new DOMParser();
  return parser.parseFromString(`<!doctype html><body>${s}`, 'text/html').body;
};

const build = (node, key) => {
  if (node.nodeType === 3) return node.nodeValue;
  if (node.nodeType !== 1) return null;
  const tag = node.localName.replace(/^.*:/, '').toLowerCase(); // buang awalan namespace (mml:, jats:)
  if (SKIP.has(tag)) return null;
  const kids = Array.from(node.childNodes).map((c, k) => build(c, k));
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

const RichText = ({ text, as: Tag = React.Fragment, ...rest }) => {
  const s = String(text ?? '');
  const content = useMemo(() => {
    if (!looksLikeMarkup(s)) return s;
    const body = parse(s);
    return body ? Array.from(body.childNodes).map((c, k) => build(c, k)) : s.replace(/<[^>]*>/g, '');
  }, [s]);
  return Tag === React.Fragment ? <>{content}</> : <Tag {...rest}>{content}</Tag>;
};

export default RichText;