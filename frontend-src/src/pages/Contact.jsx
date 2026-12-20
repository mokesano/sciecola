import toast from 'react-hot-toast';
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  Activity, AlertCircle, ArrowUpRight, BookOpen, Bot, CheckCircle, ChevronDown, Clock, Code,
  LifeBuoy, Mail, MapPin, MessageSquare, Phone, Radio, Send, ShieldCheck, Timer, Users,
} from 'lucide-react';
import Turnstile from '../components/auth/Turnstile';

/**
 * Halaman Kontak.
 *
 * Semua informasi kontak berasal dari Admin → Sistem → Kontak (GET /api/contact.php);
 * saluran yang belum diisi tidak ditampilkan, jadi tidak ada data contoh di halaman ini.
 * Formulir dikirim ke POST /api/contact.php: disimpan di database lalu diteruskan ke
 * email tim (src/Support/ContactInbox.php).
 */

const DEFAULT_MAX = 2000;
const INQUIRY_TYPES = ['general', 'technical', 'data', 'api', 'partnership', 'demo', 'research', 'media', 'other'];
const EMPTY_FORM = {
  name: '', email: '', organization: '', inquiryType: '', subject: '', message: '',
  newsletter: false, privacy: false, website: '',
};

const QUICK_LINKS = [
  { key: 'help',      to: '/help',                  Icon: LifeBuoy },
  { key: 'docs',      to: '/docs/documentation',    Icon: BookOpen },
  { key: 'api',       to: '/docs/api-reference',    Icon: Code },
  { key: 'community', to: '/collaboration',         Icon: Users },
];

// Ikon merek digambar sendiri (lucide tidak lagi menyediakan logo merek).
const SOCIALS = [
  { key: 'linkedinUrl',  name: 'LinkedIn',  d: 'M16 8a6 6 0 016 6v7h-4v-7a2 2 0 00-4 0v7h-4v-7a6 6 0 016-6zM2 9h4v12H2zM4 6a2 2 0 100-4 2 2 0 000 4z' },
  { key: 'xUrl',         name: 'X',         d: 'M4 4l16 16M20 4L4 20' },
  { key: 'githubUrl',    name: 'GitHub',    d: 'M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 00-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0020 4.77 5.07 5.07 0 0019.91 1S18.73.65 16 2.48a13.38 13.38 0 00-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 005 4.77a5.44 5.44 0 00-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 009 18.13V22' },
  { key: 'youtubeUrl',   name: 'YouTube',   d: 'M22.54 6.42a2.78 2.78 0 00-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 00-1.94 2A29 29 0 001 11.75a29 29 0 00.46 5.33A2.78 2.78 0 003.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 001.94-2 29 29 0 00.46-5.25 29 29 0 00-.46-5.33zM9.75 15.02V8.48l5.75 3.27-5.75 3.27z' },
  { key: 'instagramUrl', name: 'Instagram', d: 'M7 2h10a5 5 0 015 5v10a5 5 0 01-5 5H7a5 5 0 01-5-5V7a5 5 0 015-5zM16 11.37A4 4 0 1112.63 8 4 4 0 0116 11.37zM17.5 6.5h.01' },
  { key: 'facebookUrl',  name: 'Facebook',  d: 'M18 2h-3a5 5 0 00-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 011-1h3z' },
  { key: 'blueskyUrl',   name: 'Bluesky',   d: 'M12 11C10 7 6.5 4 4 4c-1.5 0-2 1-2 2.5S3 12 5 13c-2 1-2.5 3-1 4.5S8 19 12 14c4 5 7.5 5 9 3.5s1-3.5-1-4.5c2-1 3-5 3-6.5S22.5 4 21 4c-2.5 0-6 3-9 7z' },
  { key: 'mastodonUrl',  name: 'Mastodon',  d: 'M21 12.5c0 4-2.5 5.5-6 6-2 .3-4.5 0-6-.5 0 1.5 1.5 2.5 4 2.5 1 0 2-.1 3-.4M3 9c0-4 2.5-6 9-6s9 2 9 6v3.5M8 13V9a2 2 0 014 0v3m0-3a2 2 0 014 0v4' },
];

/** Panel kartu bergaris tipis dengan aksen gradien di tepi atas. */
const Panel = ({ children, className = '' }) => (
  <div className={`relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${className}`}>
    <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-500/60 to-transparent" />
    {children}
  </div>
);

/** Label kecil bergaya instrumen: kode + judul. */
const Eyebrow = ({ code, children }) => (
  <p className="mb-3 flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
    <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-cyan-300">{code}</span>
    {children}
  </p>
);

const Field = ({ id, label, error, required, children, hint }) => (
  <div>
    <label htmlFor={id} className="mb-1.5 flex items-center justify-between text-[13px] font-medium text-slate-700">
      <span>{label}{required && <span className="ml-0.5 text-rose-500">*</span>}</span>
      {hint}
    </label>
    {children}
    {error && <p className="mt-1 text-sm text-rose-600">{error}</p>}
  </div>
);

const inputCls = (err) =>
  `w-full rounded-xl border bg-slate-50/70 px-4 py-2.5 text-[15px] text-slate-900 placeholder-slate-400 transition-all focus:bg-white focus:outline-none focus:ring-2 ${
    err ? 'border-rose-300 focus:ring-rose-400' : 'border-slate-200 focus:border-indigo-400 focus:ring-indigo-400/40'
  }`;

const openChat = () => window.dispatchEvent(new Event('sciecola:open-chat'));

const Contact = () => {
  const { t } = useTranslation('contact');

  const [info, setInfo]         = useState(null);   // respons GET /api/contact.php
  const [infoError, setInfoErr] = useState(false);
  const [form, setForm]         = useState(EMPTY_FORM);
  const [errors, setErrors]     = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus]     = useState(null);   // { type: 'success'|'error', text }
  const [captcha, setCaptcha]   = useState(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const [openFaq, setOpenFaq]   = useState(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/contact.php', { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((d) => { if (alive) { if (d?.status === 'success') setInfo(d); else setInfoErr(true); } })
      .catch(() => alive && setInfoErr(true));
    return () => { alive = false; };
  }, []);

  const c       = info?.contact || {};
  const maxLen  = info?.max_message || DEFAULT_MAX;
  const formOn  = info ? info.form_enabled !== false : true;
  const siteKey = info?.turnstile_site_key || null;

  // Saluran yang benar-benar diisi admin.
  const channels = useMemo(() => {
    const list = [];
    if (c.email) list.push({ key: 'email', Icon: Mail, value: c.email, href: `mailto:${c.email}` });
    if (c.phone) list.push({ key: 'phone', Icon: Phone, value: c.phone, href: `tel:${c.phone.replace(/[^\d+]/g, '')}` });
    if (c.whatsapp) {
      const digits = c.whatsapp.replace(/\D/g, '');
      list.push({ key: 'whatsapp', Icon: MessageSquare, value: c.whatsapp, href: `https://wa.me/${digits}`, external: true });
    }
    if (c.address) {
      list.push({ key: 'address', Icon: MapPin, value: c.address,
        href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.address)}`, external: true });
    }
    return list;
  }, [c.email, c.phone, c.whatsapp, c.address]);

  const socials = SOCIALS.filter((s) => c[s.key]);
  const faqs = t('faqs', { returnObjects: true });
  const faqList = Array.isArray(faqs) ? faqs : [];

  const set = (name, value) => {
    setForm((p) => ({ ...p, [name]: value }));
    if (errors[name]) setErrors((p) => ({ ...p, [name]: null }));
  };
  const onChange = (e) => {
    const { name, value, type, checked } = e.target;
    set(name, type === 'checkbox' ? checked : value);
  };

  const validate = () => {
    const e = {};
    if (!form.name.trim()) e.name = 'name_required';
    if (!form.email.trim()) e.email = 'email_required';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) e.email = 'email_invalid';
    if (!form.subject.trim()) e.subject = 'subject_required';
    const len = form.message.trim().length;
    if (!len) e.message = 'message_required';
    else if (len < 10) e.message = 'message_too_short';
    else if (len > maxLen) e.message = 'message_too_long';
    if (!form.privacy) e.privacy = 'privacy_required';
    return e;
  };

  const onSubmit = async (ev) => {
    ev.preventDefault();
    const e = validate();
    if (Object.keys(e).length) { setErrors(e); return; }
    setSubmitting(true);
    setStatus(null);
    try {
      const r = await fetch('/api/contact.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, inquiryType: form.inquiryType || 'general', captcha_token: captcha }),
      });
      const d = await r.json().catch(() => null);
      if (r.ok && d?.status === 'success') {
        setStatus({ type: 'success', text: t('status.success_body') });
        toast.success(t('toast.success'));
        setForm(EMPTY_FORM);
        setErrors({});
      } else if (d?.code === 'VALIDATION' && d.errors) {
        setErrors(d.errors);
      } else {
        const key = { RATE_LIMIT: 'rate_limit', CAPTCHA: 'captcha', FORM_DISABLED: 'form_disabled' }[d?.code];
        const text = key ? t(`status.${key}`) : t('status.error_body');
        setStatus({ type: 'error', text });
        toast.error(text);
      }
    } catch {
      setStatus({ type: 'error', text: t('status.error_body') });
      toast.error(t('status.error_body'));
    } finally {
      setSubmitting(false);
      setCaptcha(null);
      setCaptchaKey((k) => k + 1);
    }
  };

  const err = (name) => (errors[name] ? t(`errors.${errors[name]}`) : null);
  const len = form.message.length;

  // Indikator di bagian atas — hanya fakta yang benar-benar diketahui halaman ini.
  const telemetry = [
    { label: t('telemetry.form'), value: !info && !infoError ? '…' : formOn ? t('telemetry.online') : t('telemetry.offline'), live: formOn && !!info },
    { label: t('telemetry.channels'), value: info ? String(channels.length + (formOn ? 1 : 0)) : '…' },
    { label: t('telemetry.assistant'), value: t('telemetry.assistant_value'), live: true },
    ...(c.responseTime ? [{ label: t('telemetry.response'), value: c.responseTime }] : []),
  ];

  return (
    <main className="w-full pb-16">
      {/* ── HERO ─────────────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden bg-slate-950 pt-[68px] text-white">
        <div
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            backgroundImage:
              'linear-gradient(rgba(148,163,184,.12) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,.12) 1px, transparent 1px)',
            backgroundSize: '44px 44px',
            maskImage: 'radial-gradient(ellipse at 30% 0%, black 30%, transparent 75%)',
            WebkitMaskImage: 'radial-gradient(ellipse at 30% 0%, black 30%, transparent 75%)',
          }}
        />
        <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-indigo-600/30 blur-3xl" />
        <div className="pointer-events-none absolute right-0 top-10 h-72 w-72 rounded-full bg-cyan-500/20 blur-3xl" />

        <div className="relative mx-auto max-w-7xl px-4 pb-16 pt-8 sm:px-6 lg:px-8">
          <nav className="mb-10 flex items-center gap-2 font-mono text-[12px] uppercase tracking-widest text-slate-400">
            <Link to="/" className="transition-colors hover:text-cyan-300">{t('breadcrumb.home')}</Link>
            <span className="text-slate-600">/</span>
            <span className="text-slate-200">{t('breadcrumb.current')}</span>
          </nav>

          <div className="grid items-end gap-10 lg:grid-cols-[1.3fr_1fr]">
            <div>
              <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.2em] text-cyan-300">
                <Radio className="h-3.5 w-3.5" /> {t('hero.kicker')}
              </p>
              <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
                {t('title')}
                {/* Separuh ukuran judul, dengan jarak jelas ke judul dan ke paragraf di bawahnya. */}
                <span className="mt-4 block bg-gradient-to-r from-indigo-300 via-cyan-300 to-emerald-300 bg-clip-text pb-1 text-lg font-medium leading-relaxed tracking-normal text-transparent sm:text-2xl">
                  {t('hero.accent')}
                </span>
              </h1>
              <p className="mt-6 max-w-2xl text-[17px] leading-relaxed text-slate-300">{t('subtitle')}</p>
            </div>

            {/* Panel status */}
            <div className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur">
              <p className="mb-4 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-slate-400">
                <Activity className="h-3.5 w-3.5 text-emerald-400" /> {t('telemetry.title')}
              </p>
              <dl className="grid grid-cols-2 gap-3">
                {telemetry.map((m) => (
                  <div key={m.label} className="rounded-xl border border-white/10 bg-slate-900/60 px-4 py-3">
                    <dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-500">{m.label}</dt>
                    <dd className="mt-1 flex items-center gap-2 text-lg font-semibold text-white">
                      {m.live && (
                        <span className="relative flex h-2 w-2">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                        </span>
                      )}
                      <span className="truncate">{m.value}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto -mt-8 max-w-7xl px-4 sm:px-6 lg:px-8">
        {status && (
          <div className={`relative z-10 mb-6 flex items-start gap-3 rounded-xl border p-4 shadow-sm ${
            status.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
            {status.type === 'success' ? <CheckCircle className="mt-0.5 h-5 w-5 shrink-0" /> : <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />}
            <div>
              <p className="font-semibold">{status.type === 'success' ? t('status.success_title') : t('status.error_title')}</p>
              <p className="text-[15px]">{status.text}</p>
            </div>
          </div>
        )}

        <div className="relative z-10 grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* ── FORMULIR ──────────────────────────────────────────────────── */}
          <Panel className="p-6 sm:p-8 lg:col-span-2">
            <Eyebrow code="TX-01">{t('form.eyebrow')}</Eyebrow>
            <h2 className="mb-1 text-2xl font-semibold text-slate-900">{t('form.title')}</h2>
            <p className="mb-6 text-[15px] text-slate-500">{t('form.lead')}</p>

            {!formOn ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-[15px] text-amber-800">
                {t('status.form_disabled')}
                {c.email && <> — <a className="font-medium underline" href={`mailto:${c.email}`}>{c.email}</a></>}
              </div>
            ) : (
              <form onSubmit={onSubmit} noValidate className="space-y-5">
                {/* Honeypot: tersembunyi dari pengguna, biasanya diisi bot. */}
                <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                  <label htmlFor="website">Website</label>
                  <input id="website" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={onChange} />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field id="name" label={t('form.name')} required error={err('name')}>
                    <input id="name" name="name" autoComplete="name" maxLength={120} value={form.name} onChange={onChange}
                      className={inputCls(errors.name)} placeholder={t('form.name_ph')} />
                  </Field>
                  <Field id="email" label={t('form.email')} required error={err('email')}>
                    <input id="email" name="email" type="email" autoComplete="email" maxLength={190} value={form.email} onChange={onChange}
                      className={inputCls(errors.email)} placeholder={t('form.email_ph')} />
                  </Field>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field id="organization" label={t('form.organization')}>
                    <input id="organization" name="organization" autoComplete="organization" maxLength={200} value={form.organization} onChange={onChange}
                      className={inputCls(false)} placeholder={t('form.organization_ph')} />
                  </Field>
                  <Field id="inquiryType" label={t('form.inquiry_type')}>
                    <div className="relative">
                      <select id="inquiryType" name="inquiryType" value={form.inquiryType} onChange={onChange}
                        className={`${inputCls(false)} cursor-pointer appearance-none pr-10`}>
                        <option value="">{t('inquiry_types.placeholder')}</option>
                        {INQUIRY_TYPES.map((k) => <option key={k} value={k}>{t(`inquiry_types.${k}`)}</option>)}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    </div>
                  </Field>
                </div>

                <Field id="subject" label={t('form.subject')} required error={err('subject')}>
                  <input id="subject" name="subject" maxLength={200} value={form.subject} onChange={onChange}
                    className={inputCls(errors.subject)} placeholder={t('form.subject_ph')} />
                </Field>

                <Field id="message" label={t('form.message')} required error={err('message')}
                  hint={(
                    <span className={`font-mono text-[11px] ${len > maxLen * 0.9 ? 'text-amber-600' : 'text-slate-400'}`}>
                      {len}/{maxLen}
                    </span>
                  )}>
                  <textarea id="message" name="message" rows={7} maxLength={maxLen} value={form.message} onChange={onChange}
                    className={`${inputCls(errors.message)} resize-y`} placeholder={t('form.message_ph')} />
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all"
                      style={{ width: `${Math.min(100, (len / maxLen) * 100)}%` }} />
                  </div>
                </Field>

                <div className="space-y-3 rounded-xl border border-slate-100 bg-slate-50/60 p-4">
                  <label className="flex cursor-pointer items-start gap-3">
                    <input type="checkbox" name="newsletter" checked={form.newsletter} onChange={onChange}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
                    <span className="text-[14px] text-slate-600">{t('form.newsletter')}</span>
                  </label>
                  <label className="flex cursor-pointer items-start gap-3">
                    <input type="checkbox" name="privacy" checked={form.privacy} onChange={onChange}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
                    <span className="text-[14px] text-slate-600">
                      {t('form.privacy_prefix')}{' '}
                      <Link to="/privacy" className="font-medium text-indigo-600 hover:underline">{t('form.privacy_link')}</Link>
                      <span className="ml-0.5 text-rose-500">*</span>
                    </span>
                  </label>
                  {err('privacy') && <p className="text-sm text-rose-600">{err('privacy')}</p>}
                </div>

                {siteKey && <Turnstile key={captchaKey} siteKey={siteKey} onToken={setCaptcha} resetKey={captchaKey} />}

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="flex items-center gap-2 text-[13px] text-slate-500">
                    <ShieldCheck className="h-4 w-4 text-emerald-500" /> {t('form.secure_note')}
                  </p>
                  <button type="submit" disabled={submitting || (siteKey && !captcha)}
                    className="group inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-7 py-3 font-semibold text-white shadow-lg shadow-indigo-500/20 transition-all hover:bg-indigo-600 disabled:cursor-not-allowed disabled:opacity-60">
                    {submitting
                      ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> {t('form.submitting')}</>
                      : <><Send className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /> {t('form.submit')}</>}
                  </button>
                </div>
              </form>
            )}
          </Panel>

          {/* ── SAMPING ───────────────────────────────────────────────────── */}
          <div className="space-y-6">
            <Panel className="p-6">
              <Eyebrow code="CH">{t('sidebar.contact_title')}</Eyebrow>
              {!info && !infoError && <p className="text-[15px] text-slate-500">{t('sidebar.loading')}</p>}
              {infoError && <p className="text-[15px] text-slate-500">{t('sidebar.load_error')}</p>}
              {info && channels.length === 0 && <p className="text-[15px] text-slate-500">{t('sidebar.no_channels')}</p>}
              <ul className="space-y-2">
                {channels.map((ch, i) => (
                  <li key={ch.key}>
                    <a href={ch.href} {...(ch.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                      className="group flex items-start gap-3 rounded-xl border border-transparent p-3 transition-colors hover:border-indigo-100 hover:bg-indigo-50/50">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-cyan-300">
                        <ch.Icon className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 flex-grow">
                        <span className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.18em] text-slate-400">
                          {`CH-${String(i + 1).padStart(2, '0')} · ${t(`channels.${ch.key}`)}`}
                          <ArrowUpRight className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
                        </span>
                        <span className="block whitespace-pre-line break-words text-[15px] font-medium text-slate-900">{ch.value}</span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
              {c.officeHours && (
                <div className="mt-4 flex items-start gap-3 rounded-xl bg-slate-50 p-3">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-400">{t('sidebar.office_hours')}</p>
                    <p className="text-[14px] text-slate-700">{c.officeHours}</p>
                  </div>
                </div>
              )}
              {c.responseTime && (
                <div className="mt-3 flex items-start gap-3 rounded-xl bg-slate-50 p-3">
                  <Timer className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-400">{t('telemetry.response')}</p>
                    <p className="text-[14px] text-slate-700">{c.responseTime}</p>
                  </div>
                </div>
              )}
            </Panel>

            {/* Asisten bantuan otomatis (Chatbot di pojok halaman) */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-600 via-indigo-700 to-slate-900 p-6 text-white shadow-lg">
              <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-cyan-400/30 blur-2xl" />
              <p className="relative mb-2 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-cyan-200">
                <Bot className="h-4 w-4" /> {t('assistant.eyebrow')}
              </p>
              <h3 className="relative text-lg font-semibold">{t('assistant.title')}</h3>
              <p className="relative mt-1 text-[14px] text-indigo-100">{t('assistant.body')}</p>
              <button type="button" onClick={openChat}
                className="relative mt-4 inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-[14px] font-semibold text-indigo-700 transition-colors hover:bg-cyan-50">
                <MessageSquare className="h-4 w-4" /> {t('assistant.button')}
              </button>
            </div>

            <Panel className="p-6">
              <Eyebrow code="NAV">{t('sidebar.quick_links')}</Eyebrow>
              <div className="grid grid-cols-2 gap-2">
                {QUICK_LINKS.map(({ key, to, Icon }) => (
                  <Link key={key} to={to}
                    className="group rounded-xl border border-slate-200 p-3 transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md">
                    <Icon className="mb-2 h-5 w-5 text-slate-400 transition-colors group-hover:text-indigo-600" />
                    <span className="block text-[14px] font-medium text-slate-800">{t(`quick_links.${key}`)}</span>
                  </Link>
                ))}
              </div>
            </Panel>

            {socials.length > 0 && (
              <Panel className="p-6">
                <Eyebrow code="NET">{t('sidebar.follow_us')}</Eyebrow>
                <div className="flex flex-wrap gap-2">
                  {socials.map((s) => (
                    <a key={s.key} href={c[s.key]} target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-[14px] font-medium text-slate-700 transition-colors hover:border-indigo-300 hover:text-indigo-700">
                      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={s.d} /></svg>
                      {s.name}
                    </a>
                  ))}
                </div>
              </Panel>
            )}
          </div>
        </div>

        {/* ── FAQ ───────────────────────────────────────────────────────── */}
        {faqList.length > 0 && (
          <section className="mt-14">
            <Eyebrow code="Q/A">{t('faq_eyebrow')}</Eyebrow>
            <h2 className="mb-6 text-2xl font-semibold text-slate-900">{t('faq_title')}</h2>
            <div className="grid items-start gap-3 md:grid-cols-2">
              {faqList.map((f, i) => {
                const open = openFaq === i;
                return (
                  <div key={i} className={`rounded-xl border bg-white transition-colors ${open ? 'border-indigo-300 shadow-sm' : 'border-slate-200'}`}>
                    <button type="button" onClick={() => setOpenFaq(open ? null : i)} aria-expanded={open}
                      className="flex w-full items-start gap-3 px-5 py-4 text-left">
                      <span className="mt-0.5 font-mono text-[11px] text-indigo-500">{`Q.${String(i + 1).padStart(2, '0')}`}</span>
                      <span className="flex-grow font-medium text-slate-900">{f.q}</span>
                      <ChevronDown className={`mt-0.5 h-5 w-5 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
                    </button>
                    {open && <p className="border-t border-slate-100 px-5 pb-4 pl-14 pt-3 text-[15px] leading-relaxed text-slate-600">{f.a}</p>}
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </main>
  );
};

export default Contact;
