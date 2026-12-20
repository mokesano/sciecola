import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router';
import { useTranslation, Trans } from 'react-i18next';
import toast from 'react-hot-toast';
import { ArrowUpRight, Check, ChevronDown, Gem } from 'lucide-react';
import MetricHero, { Eyebrow, Panel } from '../components/layout/MetricHero';

/* ─── constants ─────────────────────────────────────────────────────────── */

// Aksen per tier: titik, garis atas kartu, dan chip.
const TIER_STYLE = {
  platinum: { dot: 'bg-cyan-300',   line: 'from-indigo-500 via-cyan-400 to-emerald-400', chip: 'bg-indigo-50 text-indigo-700 ring-indigo-200' },
  gold:     { dot: 'bg-amber-300',  line: 'from-amber-500 to-yellow-300',               chip: 'bg-amber-50 text-amber-700 ring-amber-200' },
  silver:   { dot: 'bg-slate-300',  line: 'from-slate-400 to-slate-200',                chip: 'bg-slate-100 text-slate-700 ring-slate-200' },
  bronze:   { dot: 'bg-orange-300', line: 'from-orange-500 to-amber-300',               chip: 'bg-orange-50 text-orange-700 ring-orange-200' },
};

const ORG_TYPES = ['government','academic','corporate','ngo','international','other'];

const COUNTRY_CODES = [
  'indonesia','malaysia','singapore','thailand','philippines',
  'vietnam','australia','japan','south-korea','other',
];

const COUNTRY_LABELS = {
  indonesia:'Indonesia',  malaysia:'Malaysia',   singapore:'Singapore',
  thailand:'Thailand',    philippines:'Philippines', vietnam:'Vietnam',
  australia:'Australia',  japan:'Japan',         'south-korea':'South Korea',
  other:'Other',
};

const BENEFIT_ICONS = {
  global:      'M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  credibility: 'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z',
  data_access: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z',
};

const TIER_ORDER = ['platinum', 'gold', 'silver', 'bronze'];
const MAX_MESSAGE = 1000;
const EMPTY_FORM = {
  organizationName: '', organizationType: '', contactName: '',
  email: '', phone: '', website: '', country: '',
  tier: '', message: '', newsletter: false, privacy: false, companyUrl: '',
};

const inputCls = (err) =>
  `w-full rounded-xl border bg-slate-50/70 px-4 py-2.5 text-[15px] text-slate-900 placeholder-slate-400 transition-all focus:bg-white focus:outline-none focus:ring-2 ${
    err ? 'border-rose-300 focus:ring-rose-400' : 'border-slate-200 focus:border-indigo-400 focus:ring-indigo-400/40'
  }`;

/* ─── component ──────────────────────────────────────────────────────────── */

const BecomeSponsor = () => {
  const { t } = useTranslation('become_sponsor');

  /* ── data from API ─────────────────────────────────────────────── */
  const [tiers,        setTiers]        = useState([]);
  const [tiersLoading, setTiersLoading] = useState(true);
  const [testimonials, setTestimonials] = useState([]);
  const [testiLoading, setTestiLoading] = useState(true);
  const [stats,        setStats]        = useState(null);
  const [statsState,   setStatsState]   = useState('loading'); // loading | ok | error

  const fetchTiers = useCallback(async () => {
    setTiersLoading(true);
    try {
      const r = await fetch('/api/wrapper/become_sponsor.php?action=tiers');
      const j = await r.json();
      if (j.status === 'success') setTiers(j.data ?? []);
    } catch { /* keep empty → empty state */ }
    finally { setTiersLoading(false); }
  }, []);

  const fetchTestimonials = useCallback(async () => {
    setTestiLoading(true);
    try {
      const r = await fetch('/api/wrapper/become_sponsor.php?action=testimonials&limit=3');
      const j = await r.json();
      if (j.status === 'success') setTestimonials(j.data ?? []);
    } catch { /* keep empty */ }
    finally { setTestiLoading(false); }
  }, []);

  const fetchStats = useCallback(async () => {
    try {
      const r = await fetch('/api/wrapper/become_sponsor.php?action=stats');
      const j = await r.json();
      if (j.status === 'success') { setStats(j.data); setStatsState('ok'); } else setStatsState('error');
    } catch { setStatsState('error'); }
  }, []);

  useEffect(() => {
    fetchTiers();
    fetchTestimonials();
    fetchStats();
  }, [fetchTiers, fetchTestimonials, fetchStats]);

  /* ── form state ────────────────────────────────────────────────── */
  const [formData, setFormData]         = useState(EMPTY_FORM);
  const [errors, setErrors]             = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeStep, setActiveStep]     = useState(1);
  const [submitted, setSubmitted]       = useState(false);
  const [expandedFaq, setExpandedFaq]   = useState(null);

  const selectTier = (tierId) => {
    setFormData(prev => ({ ...prev, tier: tierId }));
    setTimeout(() => {
      document.getElementById('sponsor-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    if (errors[name]) setErrors(prev => ({ ...prev, [name]: null }));
  };

  const validateStep = (step) => {
    const errs = {};
    if (step === 1) {
      if (!formData.organizationName.trim()) errs.organizationName = 'required';
      if (!formData.organizationType)        errs.organizationType = 'required';
      if (!formData.contactName.trim())      errs.contactName      = 'required';
      if (!formData.email.trim())            errs.email = 'required';
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) errs.email = 'email';
      if (formData.website.trim() && !/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(formData.website.trim())) errs.website = 'website';
    }
    if (step === 2) {
      const len = formData.message.trim().length;
      if (!len)                    errs.message = 'required';
      else if (len < 20)           errs.message = 'message';
      else if (len > MAX_MESSAGE)  errs.message = 'too_long';
      if (!formData.privacy)       errs.privacy = 'privacy';
    }
    return errs;
  };

  const handleNext = () => {
    const errs = validateStep(activeStep);
    if (Object.keys(errs).length) { setErrors(errs); return; }
    setErrors({});
    setActiveStep(prev => Math.min(prev + 1, 2));
  };

  const handleBack = () => {
    setErrors({});
    setActiveStep(prev => Math.max(prev - 1, 1));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errs = validateStep(2);
    if (Object.keys(errs).length) { setErrors(errs); return; }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/wrapper/become_sponsor.php?action=apply', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organization_name: formData.organizationName,
          organization_type: formData.organizationType,
          contact_name:      formData.contactName,
          email:             formData.email.trim(),
          phone:             formData.phone,
          website:           formData.website.trim(),
          country:           formData.country,
          tier:              formData.tier,
          message:           formData.message,
          newsletter:        formData.newsletter,
          privacy:           formData.privacy,
          company_url:       formData.companyUrl, // honeypot
        }),
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok || json.status !== 'success') {
        if (json.errors) {
          const mapped = mapServerErrors(json.errors);
          setErrors(mapped);
          // Galat di langkah 1 → kembali ke langkah 1 agar terlihat.
          if (['organizationName', 'organizationType', 'contactName', 'email', 'website'].some(k => mapped[k])) setActiveStep(1);
          if (mapped.tier) setFormData(p => ({ ...p, tier: '' }));
        }
        const key = { RATE_LIMIT: 'rate_limit', STORE: 'store' }[json.code];
        toast.error(t(`form.errors.${key ?? 'server'}`));
        return;
      }

      setSubmitted(true);
      toast.success(t('success.title'));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      toast.error(t('form.errors.server'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetForm = () => {
    setFormData(EMPTY_FORM);
    setActiveStep(1);
    setErrors({});
    setSubmitted(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const orderedTiers = [...tiers].sort((a, b) => TIER_ORDER.indexOf(a.id) - TIER_ORDER.indexOf(b.id));
  const selectedTierObj = tiers.find(tt => tt.id === formData.tier);
  const faqs = t('faq.items', { returnObjects: true, defaultValue: [] });

  // Panel hero: angka langsung dari ?action=stats.
  const fmt = (v) => statsState === 'loading' ? '…' : statsState === 'error' ? '—' : (v ?? 0).toLocaleString();
  const heroMetrics = [
    { label: t('stats.active_sponsors'),  value: fmt(stats?.active_sponsors), live: statsState === 'ok' },
    { label: t('stats.researcher_reach'), value: fmt(stats?.researcher_reach) },
    { label: t('stats.countries'),        value: fmt(stats?.countries_count) },
    { label: t('stats.publications'),     value: fmt(stats?.publications) },
  ];

  const errText = (code) => t(`form.errors.${code === 'email' || code === 'website' || code === 'message' || code === 'too_long' || code === 'privacy' ? code : 'required'}`);

  /* ── render ────────────────────────────────────────────────────── */
  return (
    <main className="w-full bg-slate-50/50 pb-16">
      <MetricHero
        homeLabel={t('breadcrumb.home')}
        trail={[{ to: '/sponsors', label: t('breadcrumb.sponsors') }]}
        breadcrumb={t('breadcrumb.current')}
        kicker={{ Icon: Gem, text: t('hero.kicker') }}
        title={t('header.title')}
        accent={t('hero.accent')}
        subtitle={t('header.subtitle')}
        panelTitle={t('hero.panel')}
        metrics={heroMetrics}
      />

      <div className="relative z-10 mx-auto -mt-8 max-w-7xl space-y-14 px-4 sm:px-6 lg:px-8">
        {submitted ? (
          /* ── Success State ───────────────────────────────────────── */
          <Panel className="mx-auto max-w-2xl p-8 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-slate-900 text-emerald-300">
              <Check className="h-7 w-7" />
            </div>
            <h2 className="text-2xl font-semibold text-slate-900">{t('success.title')}</h2>
            <p className="mt-2 text-slate-600">{t('success.subtitle')}</p>
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <Link to="/sponsors" className="rounded-xl bg-slate-900 px-6 py-3 font-semibold text-white transition-colors hover:bg-indigo-600">
                {t('success.view_sponsors')}
              </Link>
              <button onClick={resetForm}
                className="rounded-xl border border-slate-200 bg-white px-6 py-3 font-medium text-slate-700 transition-colors hover:bg-slate-50">
                {t('success.submit_another')}
              </button>
            </div>
          </Panel>
        ) : (
          <>
            {/* B-01 Manfaat */}
            <Panel className="p-6 sm:p-8">
              <Eyebrow code="B-01">{t('benefits.title')}</Eyebrow>
              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
                {['global', 'credibility', 'data_access'].map((key) => (
                  <div key={key} className="rounded-xl border border-slate-200 p-5 transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md">
                    <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-lg bg-slate-900 text-cyan-300">
                      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d={BENEFIT_ICONS[key]} />
                      </svg>
                    </div>
                    <h3 className="font-semibold text-slate-900">{t(`benefits.${key}.title`)}</h3>
                    <p className="mt-1 text-[15px] leading-relaxed text-slate-600">{t(`benefits.${key}.description`)}</p>
                  </div>
                ))}
              </div>
            </Panel>

            {/* T-02 Tier */}
            {!formData.tier && (
              <section>
                <Eyebrow code="T-02">{t('form.step_tier')}</Eyebrow>
                <h2 className="text-2xl font-semibold text-slate-900">{t('tiers.title')}</h2>
                <p className="mt-2 max-w-3xl text-[15px] text-slate-600">{t('tiers.subtitle')}</p>

                {tiersLoading ? (
                  <Panel className="mt-6 flex items-center justify-center gap-3 py-12 text-slate-500">
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-500" />
                    {t('tiers.loading')}
                  </Panel>
                ) : orderedTiers.length === 0 ? (
                  <Panel className="mt-6 py-10 text-center text-slate-500">{t('tiers.empty')}</Panel>
                ) : (
                  <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
                    {orderedTiers.map((tier, i) => {
                      const style    = TIER_STYLE[tier.id] ?? TIER_STYLE.bronze;
                      const features = t(`tier_features.${tier.id}`, { returnObjects: true, defaultValue: [] });
                      const dark     = !!tier.highlight;
                      return (
                        <div key={tier.id}
                          className={`relative flex flex-col overflow-hidden rounded-2xl border p-6 transition-all hover:-translate-y-0.5 hover:shadow-lg ${
                            dark ? 'border-slate-800 bg-slate-950 text-white shadow-lg shadow-indigo-500/20' : 'border-slate-200 bg-white'
                          }`}>
                          <div className={`pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${style.line}`} />
                          {dark && <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-cyan-500/20 blur-2xl" />}
                          <p className={`relative font-mono text-[10px] uppercase tracking-[0.18em] ${dark ? 'text-slate-400' : 'text-slate-400'}`}>
                            {`TIER-${String(i + 1).padStart(2, '0')}`}
                          </p>
                          <h3 className="relative mt-1 flex items-center gap-2 text-xl font-semibold capitalize">
                            <span className={`h-2.5 w-2.5 rounded-full ${style.dot}`} /> {tier.name}
                          </h3>
                          <p className={`relative mt-2 text-2xl font-semibold ${dark ? 'text-cyan-300' : 'text-indigo-600'}`}>{t('tiers.price_custom')}</p>
                          <p className={`relative mt-1 font-mono text-[12px] ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {t('tiers.active_count', { count: tier.sponsor_count })}
                          </p>
                          <ul className="relative mb-5 mt-5 flex-1 space-y-2">
                            {Array.isArray(features) && features.map((f, k) => (
                              <li key={k} className={`flex gap-2 text-[14px] ${dark ? 'text-slate-200' : 'text-slate-700'}`}>
                                <Check className={`mt-0.5 h-4 w-4 flex-shrink-0 ${dark ? 'text-emerald-300' : 'text-emerald-500'}`} />
                                <span>{f}</span>
                              </li>
                            ))}
                          </ul>
                          <button type="button" onClick={() => selectTier(tier.id)}
                            className={`relative mt-auto rounded-xl px-4 py-2.5 text-[15px] font-semibold transition-colors ${
                              dark ? 'bg-white text-slate-900 hover:bg-cyan-50' : 'bg-slate-900 text-white hover:bg-indigo-600'
                            }`}>
                            {t('tiers.select', { tier: tier.name })}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* F-03 Formulir */}
            {formData.tier && (
              <section id="sponsor-form" className="mx-auto max-w-4xl scroll-mt-24">
                {/* Step indicator */}
                <div className="mb-6 flex items-center justify-center gap-3">
                  {[1, 2].map((num, idx) => (
                    <React.Fragment key={num}>
                      <div className="flex items-center gap-2">
                        <div className={`flex h-8 w-8 items-center justify-center rounded-lg font-mono text-[13px] font-semibold transition-colors ${
                          activeStep >= num ? 'bg-slate-900 text-cyan-300' : 'bg-slate-200 text-slate-500'
                        }`}>
                          {activeStep > num ? <Check className="h-4 w-4" /> : `0${num}`}
                        </div>
                        <span className={`hidden text-[14px] font-medium sm:inline ${activeStep >= num ? 'text-slate-900' : 'text-slate-500'}`}>
                          {num === 1 ? t('form.step_org') : t('form.step_review')}
                        </span>
                      </div>
                      {idx === 0 && (
                        <div className={`h-px w-12 sm:w-24 ${activeStep > 1 ? 'bg-gradient-to-r from-indigo-500 to-cyan-400' : 'bg-slate-200'}`} />
                      )}
                    </React.Fragment>
                  ))}
                </div>

                <Panel className="p-6 lg:p-8">
                  <form onSubmit={handleSubmit} noValidate>
                    {/* Honeypot: tersembunyi dari pengguna, biasanya diisi bot. */}
                    <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                      <label htmlFor="companyUrl">Company URL</label>
                      <input id="companyUrl" name="companyUrl" tabIndex={-1} autoComplete="off" value={formData.companyUrl} onChange={handleChange} />
                    </div>

                    {/* Step 1 */}
                    {activeStep === 1 && (
                      <div className="space-y-6">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <Eyebrow code="F-03">{t('form.step_org')}</Eyebrow>
                            <h2 className="text-xl font-semibold text-slate-900">{t('form.section_org')}</h2>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold capitalize ring-1 ${TIER_STYLE[formData.tier]?.chip ?? ''}`}>
                              <span className={`h-2 w-2 rounded-full ${TIER_STYLE[formData.tier]?.dot ?? ''}`} />
                              {t('form.selected_tier', { tier: selectedTierObj?.name ?? formData.tier })}
                            </span>
                            <button type="button" onClick={() => setFormData(p => ({ ...p, tier: '' }))}
                              className="text-sm text-indigo-600 underline hover:text-indigo-700">
                              {t('form.change_tier')}
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                          <Field label={t('form.field.organization_name')} name="organizationName"
                            value={formData.organizationName} onChange={handleChange} maxLength={200}
                            placeholder={t('form.placeholder.organization_name')} error={errors.organizationName && errText(errors.organizationName)} />

                          <SelectField label={t('form.field.organization_type')} name="organizationType"
                            value={formData.organizationType} onChange={handleChange} error={errors.organizationType && errText('required')}
                            options={[
                              { value: '', label: t('form.org_type.placeholder') },
                              ...ORG_TYPES.map(v => ({ value: v, label: t(`form.org_type.${v}`) })),
                            ]} />

                          <Field label={t('form.field.contact_name')} name="contactName" autoComplete="name"
                            value={formData.contactName} onChange={handleChange} maxLength={120}
                            placeholder={t('form.placeholder.contact_name')} error={errors.contactName && errText(errors.contactName)} />

                          <Field label={t('form.field.email')} name="email" type="email" autoComplete="email"
                            value={formData.email} onChange={handleChange} maxLength={190}
                            placeholder={t('form.placeholder.email')} error={errors.email && errText(errors.email)} />

                          <Field label={t('form.field.phone')} name="phone" type="tel" autoComplete="tel"
                            value={formData.phone} onChange={handleChange} maxLength={40}
                            placeholder={t('form.placeholder.phone')} />

                          <Field label={t('form.field.website')} name="website" type="url" autoComplete="url"
                            value={formData.website} onChange={handleChange} maxLength={300}
                            placeholder={t('form.placeholder.website')} error={errors.website && errText('website')} />

                          <SelectField label={t('form.field.country')} name="country"
                            value={formData.country} onChange={handleChange}
                            options={[
                              { value: '', label: t('form.country.placeholder') },
                              ...COUNTRY_CODES.map(v => ({ value: v, label: COUNTRY_LABELS[v] })),
                            ]} />
                        </div>
                      </div>
                    )}

                    {/* Step 2 */}
                    {activeStep === 2 && (
                      <div className="space-y-6">
                        <div>
                          <Eyebrow code="F-04">{t('form.step_review')}</Eyebrow>
                          <h2 className="text-xl font-semibold text-slate-900">{t('form.section_review')}</h2>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5">
                          <p className="mb-4 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">{t('form.summary_title')}</p>
                          <div className="grid grid-cols-1 gap-4 text-[15px] md:grid-cols-2">
                            <SummaryRow label={t('form.summary_org')}     value={formData.organizationName} />
                            <SummaryRow label={t('form.summary_type')}    value={formData.organizationType ? t(`form.org_type.${formData.organizationType}`) : '-'} />
                            <SummaryRow label={t('form.summary_contact')} value={`${formData.contactName} • ${formData.email}`} />
                            <SummaryRow label={t('form.summary_tier')}    value={selectedTierObj?.name ?? formData.tier} capitalize />
                          </div>
                        </div>

                        <div>
                          <label htmlFor="message" className="mb-1.5 flex items-center justify-between text-[13px] font-medium text-slate-700">
                            <span>{t('form.field.message')}</span>
                            <span className={`font-mono text-[11px] ${formData.message.length > MAX_MESSAGE * 0.9 ? 'text-amber-600' : 'text-slate-400'}`}>
                              {t('form.char_count', { count: formData.message.length })}
                            </span>
                          </label>
                          <textarea id="message" name="message" rows={5}
                            value={formData.message} onChange={handleChange}
                            maxLength={MAX_MESSAGE}
                            placeholder={t('form.placeholder.message')}
                            className={`${inputCls(errors.message)} resize-y`} />
                          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-100">
                            <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all"
                              style={{ width: `${Math.min(100, (formData.message.length / MAX_MESSAGE) * 100)}%` }} />
                          </div>
                          {errors.message && <p className="mt-1 text-sm text-rose-600">{errText(errors.message)}</p>}
                        </div>

                        <div className="space-y-3 rounded-xl border border-slate-100 bg-slate-50/60 p-4">
                          <label className="flex cursor-pointer items-start gap-3">
                            <input type="checkbox" name="newsletter" checked={formData.newsletter} onChange={handleChange}
                              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
                            <span className="text-[14px] text-slate-600">{t('form.field.newsletter')}</span>
                          </label>

                          <label className="flex cursor-pointer items-start gap-3">
                            <input type="checkbox" name="privacy" checked={formData.privacy} onChange={handleChange}
                              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
                            <span className="text-[14px] text-slate-600">
                              <Trans t={t} i18nKey="form.field.privacy">
                                I agree to <Link to="/privacy" className="font-medium text-indigo-600 hover:underline">{t('legal.privacy')}</Link> and <Link to="/terms" className="font-medium text-indigo-600 hover:underline">{t('legal.terms')}</Link> *
                              </Trans>
                            </span>
                          </label>
                          {errors.privacy && <p className="text-sm text-rose-600">{t('form.errors.privacy')}</p>}
                        </div>
                      </div>
                    )}

                    {/* Buttons */}
                    <div className="mt-8 flex justify-between border-t border-slate-200 pt-6">
                      <button type="button" onClick={handleBack} disabled={activeStep === 1}
                        className={`rounded-xl px-6 py-3 font-medium transition-colors ${
                          activeStep === 1 ? 'cursor-not-allowed text-slate-400' : 'text-slate-700 hover:bg-slate-100'
                        }`}>
                        {t('form.back')}
                      </button>

                      {activeStep < 2 ? (
                        <button type="button" onClick={handleNext}
                          className="rounded-xl bg-slate-900 px-8 py-3 font-semibold text-white transition-colors hover:bg-indigo-600">
                          {t('form.next')}
                        </button>
                      ) : (
                        <button type="submit" disabled={isSubmitting}
                          className="flex items-center gap-2 rounded-xl bg-slate-900 px-8 py-3 font-semibold text-white shadow-lg shadow-indigo-500/20 transition-colors hover:bg-indigo-600 disabled:cursor-not-allowed disabled:opacity-70">
                          {isSubmitting && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />}
                          {isSubmitting ? t('form.submitting') : t('form.submit')}
                        </button>
                      )}
                    </div>
                  </form>
                </Panel>
              </section>
            )}

            {/* T-05 Testimoni (dari deskripsi sponsor aktif) */}
            <section>
              <Eyebrow code="T-05">{t('breadcrumb.sponsors')}</Eyebrow>
              <h2 className="mb-6 text-2xl font-semibold text-slate-900">{t('testimonials.title')}</h2>
              {testiLoading ? (
                <Panel className="flex items-center justify-center gap-3 py-8 text-slate-500">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-500" />
                  {t('testimonials.loading')}
                </Panel>
              ) : testimonials.length === 0 ? (
                <Panel className="py-10 text-center text-slate-500">{t('testimonials.empty')}</Panel>
              ) : (
                <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
                  {testimonials.map(ts => <Testimonial key={ts.id} ts={ts} t={t} />)}
                </div>
              )}
            </section>

            {/* Q/A */}
            {Array.isArray(faqs) && faqs.length > 0 && (
              <section>
                <Eyebrow code="Q/A">{t('faq.title')}</Eyebrow>
                <div className="mt-4 grid items-start gap-3 md:grid-cols-2">
                  {faqs.map((faq, idx) => {
                    const open = expandedFaq === idx;
                    return (
                      <div key={idx} className={`rounded-xl border bg-white transition-colors ${open ? 'border-indigo-300 shadow-sm' : 'border-slate-200'}`}>
                        <button type="button" onClick={() => setExpandedFaq(open ? null : idx)} aria-expanded={open}
                          className="flex w-full items-start gap-3 px-5 py-4 text-left">
                          <span className="mt-0.5 font-mono text-[11px] text-indigo-500">{`Q.${String(idx + 1).padStart(2, '0')}`}</span>
                          <span className="flex-grow font-medium text-slate-900">{faq.q}</span>
                          <ChevronDown className={`mt-0.5 h-5 w-5 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
                        </button>
                        {open && <p className="border-t border-slate-100 px-5 pb-4 pl-14 pt-3 text-[15px] leading-relaxed text-slate-600">{faq.a}</p>}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
};

/* ─── sub-components ─────────────────────────────────────────────────────── */

const Testimonial = ({ ts, t }) => {
  const [imgErr, setImgErr] = useState(false);
  const style = TIER_STYLE[ts.tier] ?? TIER_STYLE.bronze;
  return (
    <div className="relative flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className={`pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r ${style.line}`} />
      <div className="mb-4 flex items-start gap-3">
        <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-900 font-mono font-semibold text-cyan-300">
          {ts.logo && !imgErr
            ? <img src={ts.logo} alt={ts.organization} onError={() => setImgErr(true)} className="h-12 w-12 bg-white object-contain p-1" />
            : (ts.organization?.[0] ?? '?')}
        </div>
        <div>
          <p className="text-[15px] font-semibold leading-tight text-slate-900">{ts.organization}</p>
          {ts.since > 0 && <p className="mt-0.5 font-mono text-[11px] text-slate-500">{t('testimonials.since', { year: ts.since })}</p>}
        </div>
      </div>
      <p className="mb-4 flex-1 text-[15px] italic text-slate-600">&ldquo;{ts.quote}&rdquo;</p>
      <div className="flex items-center justify-between">
        <span className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ring-1 ${style.chip}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
          {t('testimonials.tier_badge', { tier: ts.tier })}
        </span>
        {ts.website && (
          <a href={ts.website} target="_blank" rel="noopener noreferrer" className="text-slate-400 hover:text-indigo-600" aria-label={ts.organization}>
            <ArrowUpRight className="h-4 w-4" />
          </a>
        )}
      </div>
    </div>
  );
};

const Field = ({ label, name, type = 'text', value, onChange, placeholder, error, maxLength, autoComplete }) => (
  <div>
    <label htmlFor={name} className="mb-1.5 block text-[13px] font-medium text-slate-700">{label}</label>
    <input id={name} name={name} type={type} value={value} onChange={onChange} placeholder={placeholder}
      maxLength={maxLength} autoComplete={autoComplete} className={inputCls(error)} />
    {error && <p className="mt-1 text-sm text-rose-600">{error}</p>}
  </div>
);

const SelectField = ({ label, name, value, onChange, options, error }) => (
  <div>
    <label htmlFor={name} className="mb-1.5 block text-[13px] font-medium text-slate-700">{label}</label>
    <div className="relative">
      <select id={name} name={name} value={value} onChange={onChange} className={`${inputCls(error)} cursor-pointer appearance-none pr-10`}>
        {options.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
    </div>
    {error && <p className="mt-1 text-sm text-rose-600">{error}</p>}
  </div>
);

const SummaryRow = ({ label, value, capitalize }) => (
  <div>
    <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400">{label}</p>
    <p className={`font-medium text-slate-900 ${capitalize ? 'capitalize' : ''}`}>{value || '-'}</p>
  </div>
);

/* ─── helpers ────────────────────────────────────────────────────────────── */

/** Kode galat server → kode galat formulir. */
function mapServerErrors(serverErrors) {
  const map = {
    organization_name: 'organizationName',
    organization_type: 'organizationType',
    contact_name:      'contactName',
    email:             'email',
    website:           'website',
    tier:              'tier',
    message:           'message',
    privacy:           'privacy',
  };
  const out = {};
  Object.entries(serverErrors).forEach(([k, v]) => {
    const key = map[k] ?? k;
    out[key] = k === 'email' && v === 'invalid' ? 'email'
             : k === 'website' ? 'website'
             : v === 'too_short' ? 'message'
             : v === 'too_long' ? 'too_long'
             : k === 'privacy' ? 'privacy'
             : 'required';
  });
  return out;
}

export default BecomeSponsor;
