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
 *                                            <jats:p>, <jats:sec>, <jats:title>, <jats:list>);
 *                                            baris baru tunggal = spasi, baris kosong = paragraf baru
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

/*
 * Baris baru di metadata Crossref/JATS hampir selalu lekukan XML, bukan baris baru penulis:
 *   "...Survey in the\n        <jats:italic>Hubble</jats:italic>\n        Ultra Deep Field..."
 * Jadi baris baru tunggal + lekukan diperlakukan sebagai spasi biasa (whitespace normal HTML),
 * dan spasi yang menempel pada tanda kurung/tanda baca dibuang: "(\n  z ∼ 1−3)" → "(z ∼ 1−3)".
 * Hanya baris kosong yang dianggap pemisah paragraf.
 */
const tidy = (s) => s
  .replace(/\r\n?/g, '\n')
  .replace(/([(\[])[ \t]*\n\s*/g, '$1')
  .replace(/\s*\n\s*([)\],.;:!?])/g, '$1');

const nodesOf = (s, block) => {
  if (!looksLikeMarkup(s)) return [s, false];
  const body = parse(s);
  if (!body) return [s.replace(/<[^>]*>/g, ''), false];
  const hasBlocks = block && Array.from(body.querySelectorAll('*')).some((n) => BLOCK[tagOf(n)] || tagOf(n) === 'list');
  return [Array.from(body.childNodes).map((c, k) => build(c, k, hasBlocks)), hasBlocks];
};

const RichText = ({ text, as: Tag = React.Fragment, block = false, className, ...rest }) => {
  const s = String(text ?? '');
  const content = useMemo(() => {
    if (!block) return nodesOf(s, false)[0];
    const src = tidy(s);
    const flat = (x) => x.replace(/\s*\n\s*/g, ' ').trim(); // baris baru tunggal → satu spasi
    const [nodes, structured] = nodesOf(flat(src), true);
    if (structured) return nodes;
    // tanpa paragraf JATS: pisahkan paragraf hanya pada baris kosong
    const paras = src.split(/\n[ \t]*\n\s*/).map(flat).filter(Boolean);
    if (paras.length < 2) return nodes;
    return paras.map((x, k) => <p key={k} className="mb-3 last:mb-0">{nodesOf(x, false)[0]}</p>);
  }, [s, block]);
  if (Tag === React.Fragment) return <>{content}</>;
  return <Tag className={className} {...rest}>{content}</Tag>;
};

export default RichText;