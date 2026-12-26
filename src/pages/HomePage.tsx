import { useState } from 'react';
import type { User } from 'firebase/auth';
import { ArrowRight, Clock, MapPin, Star } from 'lucide-react';
import { SafeImage } from '../components/SafeImage';
import { TurnstileWidget } from '../components/TurnstileWidget';
import {
  PORTFOLIO_CASES,
  SEED_TESTIMONIALS,
} from '../lib/data';
import { createTestimonial, resolveMediaSrc } from '../lib/firestoreService';
import type { PageRoute, ServiceCatalogItem, SiteConfig, SiteMediaMap, TestimonialItem, WorkshopSettings } from '../lib/types';
import { getWorkshopOpenState, sanitizePhoneForWa } from '../lib/workshop';

interface HomePageProps {
  settings: WorkshopSettings;
  siteConfig: SiteConfig;
  siteMedia: SiteMediaMap;
  services: ServiceCatalogItem[];
  testimonials: TestimonialItem[];
  onRefreshTestimonials: () => void;
  onNavigate: (
    page: PageRoute,
    opts?: { serviceId?: string; orderType?: 'onsite' | 'out_of_town'; trackingCode?: string }
  ) => void;
  onOpenMap: () => void;
  user: User | null;
  onSignIn: () => void;
}

const SHIPPING_STEPS = [
  { num: '01', title: 'Buat Booking & Terima Alamat Bengkel', desc: 'Isi data motor, layanan, dan alamat kirim balik lalu dapatkan Kode Booking unik.' },
  { num: '02', title: 'Input Nomor Resi Pengiriman Masuk', desc: 'Masukkan nama ekspedisi dan nomor resi agar tim bengkel dapat melacak posisi paket menuju Bandung.' },
  { num: '03', title: 'Pantau Pengerjaan & Notifikasi Real-Time', desc: 'Setiap perubahan tahap mulai dari paket diterima, inspeksi, pengerjaan, hingga dyno QC memicu notifikasi.' },
  { num: '04', title: 'Kirim Balik & Terima Resi Balik', desc: 'Setelah lolos uji kualitas, barang dipacking ulang dan admin menginput resi pengiriman balik ke alamat Anda.' },
];

export function HomePage({
  settings,
  siteConfig,
  siteMedia,
  services,
  testimonials,
  onRefreshTestimonials,
  onNavigate,
  onOpenMap,
  user,
  onSignIn,
}: HomePageProps) {
  const openState = getWorkshopOpenState(settings);
  const { copy, sections, layoutTemplate } = siteConfig;
  const images = {
    heroDyno: resolveMediaSrc('heroDyno', siteMedia, siteConfig.images.heroDyno),
    ecuTuning: resolveMediaSrc('ecuTuning', siteMedia, siteConfig.images.ecuTuning),
    customMod: resolveMediaSrc('customMod', siteMedia, siteConfig.images.customMod),
    engineRebuild: resolveMediaSrc('engineRebuild', siteMedia, siteConfig.images.engineRebuild),
    outOfTownCrate: resolveMediaSrc('outOfTownCrate', siteMedia, siteConfig.images.outOfTownCrate),
  };

  const [quickCode, setQuickCode] = useState('');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [reviewForm, setReviewForm] = useState({
    authorName: '',
    motorModel: '',
    city: '',
    serviceType: 'Dyno Tuning & Remap ECU',
    rating: 5,
    outcome: '',
    comment: '',
  });

  const displayTestimonials: Array<
    Pick<
      TestimonialItem,
      'authorName' | 'motorModel' | 'city' | 'serviceType' | 'rating' | 'comment' | 'outcome'
    > & { id: string }
  > =
    testimonials.length > 0
      ? testimonials
      : SEED_TESTIMONIALS.map((t, i) => ({ ...t, id: `sample-${i}` }));

  const portfolioItems = [
    { ...PORTFOLIO_CASES[0], image: images.ecuTuning },
    { ...PORTFOLIO_CASES[1], image: images.customMod },
    { ...PORTFOLIO_CASES[2], image: images.engineRebuild },
  ];

  const activeServices = services.filter((s) => s.isActive !== false);
  const featuredPool = activeServices.filter((s) => s.featured);
  const topThreeServices = (featuredPool.length >= 3 ? featuredPool : activeServices).slice(0, 3);
  const fallbackImgs = [images.ecuTuning, images.customMod, images.engineRebuild];

  const serviceHighlights = topThreeServices.map((svc, idx) => {
    const imgByCat =
      svc.category === 'Custom Modifikasi'
        ? images.customMod
        : svc.category === 'Mesin & Bore Up'
        ? images.engineRebuild
        : svc.category === 'Paket Luar Kota'
        ? images.outOfTownCrate
        : images.ecuTuning;
    return {
      num: String(idx + 1).padStart(2, '0'),
      id: svc.id,
      category: `${svc.category} · ${svc.priceLabel}`,
      title: svc.name,
      desc: svc.summary,
      cta: svc.category === 'Paket Luar Kota' ? 'Booking luar kota' : 'Pilih layanan ini',
      image: imgByCat || fallbackImgs[idx % fallbackImgs.length],
    };
  });

  const waConsultUrl = `https://wa.me/${sanitizePhoneForWa(settings.whatsappNumber)}?text=${encodeURIComponent(
    `Halo ${siteConfig.brandName}, saya ingin konsultasi mengenai jadwal tuning motor / custom modifikasi.`
  )}`;

  const handleQuickTrack = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = quickCode.trim().toUpperCase();
    onNavigate('dashboard', cleaned ? { trackingCode: cleaned } : undefined);
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onSignIn();
      return;
    }
    if (reviewForm.comment.trim().length < 10) {
      setReviewFeedback('Ulasan minimal 10 karakter.');
      return;
    }
    setReviewSubmitting(true);
    setReviewFeedback('');
    try {
      const verifyRes = await fetch('/api/turnstile/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: turnstileToken }),
      });
      const verifyData = (await verifyRes.json().catch(() => ({}))) as {
        verified?: boolean;
        error?: string;
      };
      if (!verifyRes.ok || !verifyData.verified) {
        setTurnstileToken('');
        setTurnstileResetKey((k) => k + 1);
        setReviewFeedback(
          verifyData.error ||
            'Verifikasi keamanan Turnstile gagal atau kedaluwarsa. Silakan centang ulang.'
        );
        return;
      }

      await createTestimonial({
        ownerUid: user.uid,
        authorName: reviewForm.authorName || user.displayName || 'Pelanggan',
        motorModel: reviewForm.motorModel,
        city: reviewForm.city,
        serviceType: reviewForm.serviceType,
        rating: reviewForm.rating,
        comment: reviewForm.comment,
        outcome: reviewForm.outcome,
      });
      setReviewForm({
        authorName: '',
        motorModel: '',
        city: '',
        serviceType: 'Dyno Tuning & Remap ECU',
        rating: 5,
        outcome: '',
        comment: '',
      });
      setReviewOpen(false);
      setReviewFeedback('Terima kasih, ulasan Anda sudah tampil.');
      setTurnstileToken('');
      setTurnstileResetKey((k) => k + 1);
      onRefreshTestimonials();
    } catch {
      setTurnstileToken('');
      setTurnstileResetKey((k) => k + 1);
      setReviewFeedback('Gagal menyimpan ulasan. Pastikan akun Google Anda terverifikasi.');
    } finally {
      setReviewSubmitting(false);
    }
  };

  return (
    <div className="bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      {/* HERO SECTION (adapts structure to layoutTemplate) */}
      <section className="relative bg-[var(--bg-band-dark)] text-white overflow-hidden">
        <div className="absolute inset-0">
          <SafeImage
            src={images.heroDyno}
            alt={`Ruang dyno tuning ${siteConfig.brandName}`}
            className="w-full h-full object-cover object-center opacity-50"
            fallbackTitle={`${siteConfig.brandName} Dyno Room`}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(to top, var(--bg-band-dark), rgba(15,16,18,0.72), rgba(15,16,18,0.48))',
            }}
          />
        </div>

        <div
          className={`relative max-w-7xl mx-auto px-5 sm:px-8 ${
            layoutTemplate === 'compact_industrial'
              ? 'pt-6 pb-14 lg:pb-20'
              : 'pt-6 pb-20 lg:pb-24'
          }`}
        >
          {/* Workshop Hours & Location moved directly inside banner beneath header status button */}
          <div
            className={`mb-10 lg:mb-14 pb-4 border-b border-white/15 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs sm:text-sm text-[#E6E5DF] ${
              layoutTemplate === 'centered_showcase' ? 'justify-center text-center' : 'justify-start'
            }`}
          >
            <div className="inline-flex items-center gap-2">
              <Clock className="w-4 h-4 text-[var(--color-brand-accent-on-dark)] shrink-0" />
              <span>
                <strong className="font-semibold text-white">Jam Buka:</strong>{' '}
                {settings.openDays}, {settings.openTime}–{settings.closeTime} WIB
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenMap}
              className="inline-flex items-center gap-2 text-left hover:text-white underline underline-offset-4 decoration-white/40 hover:decoration-white transition-colors cursor-pointer"
            >
              <MapPin className="w-4 h-4 text-[var(--color-brand-accent-on-dark)] shrink-0" />
              <span>
                <strong className="font-semibold text-white">Lokasi:</strong>{' '}
                {settings.address}, {settings.city}
              </span>
            </button>
          </div>

          {layoutTemplate === 'centered_showcase' ? (
            <div className="max-w-3xl mx-auto text-center space-y-6">
              <h1 className="font-display text-[clamp(2.75rem,6vw,4.75rem)] leading-[0.98] font-bold tracking-tight text-white">
                {copy.heroTitle}
              </h1>

              <p className="text-base sm:text-lg text-[#D4D3CC] max-w-2xl mx-auto leading-relaxed">
                {copy.heroSubtitle}
              </p>

              <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('booking')}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copy.heroPrimaryCta}
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('booking', { orderType: 'out_of_town' })}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white border border-white/30 hover:bg-white/10 rounded-[var(--radius-control)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copy.heroSecondaryCta}
                </button>
                {copy.heroWaLinkLabel && (
                  <a
                    href={waConsultUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-medium text-[var(--color-brand-accent-on-dark)] hover:text-white underline underline-offset-4 whitespace-nowrap shrink-0 transition-colors"
                  >
                    {copy.heroWaLinkLabel}
                  </a>
                )}
              </div>
            </div>
          ) : layoutTemplate === 'compact_industrial' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-5">
                <h1 className="font-display text-[clamp(2.4rem,5vw,3.9rem)] leading-[0.98] font-bold tracking-tight text-white">
                  {copy.heroTitle}
                </h1>
                <p className="text-sm sm:text-base text-[#D4D3CC] max-w-xl leading-relaxed">
                  {copy.heroSubtitle}
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate('booking')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copy.heroPrimaryCta}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('booking', { orderType: 'out_of_town' })}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white border border-white/30 hover:bg-white/10 rounded-[var(--radius-control)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copy.heroSecondaryCta}
                  </button>
                </div>
              </div>

              <div className="lg:col-span-5 bg-[var(--bg-surface)] text-[var(--text-ink)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
                  <p className="text-sm font-bold">Lacak Order & Status Cepat</p>
                  <span
                    className="text-xs font-semibold"
                    style={{ color: openState.isOpen ? 'var(--color-status-open)' : 'var(--color-status-closed)' }}
                  >
                    {openState.label}
                  </span>
                </div>
                <form onSubmit={handleQuickTrack} className="space-y-3">
                  <input
                    type="text"
                    value={quickCode}
                    onChange={(e) => setQuickCode(e.target.value.toUpperCase())}
                    placeholder="Kode booking, mis. AG-2026-4812"
                    className="w-full px-3.5 py-2.5 text-sm font-mono-num bg-[var(--bg-canvas)] border border-[var(--border-hairline)] rounded-[var(--radius-control)] text-[var(--text-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-accent)]/30"
                  />
                  <button
                    type="submit"
                    className="w-full py-2.5 text-sm font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] transition-colors cursor-pointer"
                  >
                    Cek Status Real-Time
                  </button>
                </form>
                <div className="flex items-center justify-between text-xs text-[var(--text-ink-muted)] pt-1">
                  <span>WA: +{settings.whatsappNumber}</span>
                  {copy.heroWaLinkLabel && (
                    <a
                      href={waConsultUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[var(--color-brand-accent)] hover:underline"
                    >
                      {copy.heroWaLinkLabel}
                    </a>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="max-w-3xl space-y-6">
              <h1 className="font-display text-[clamp(2.75rem,6vw,4.75rem)] leading-[0.98] font-bold tracking-tight text-white max-w-2xl">
                {copy.heroTitle}
              </h1>

              <p className="text-base sm:text-lg text-[#D4D3CC] max-w-xl leading-relaxed">
                {copy.heroSubtitle}
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('booking')}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copy.heroPrimaryCta}
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('booking', { orderType: 'out_of_town' })}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white border border-white/30 hover:bg-white/10 rounded-[var(--radius-control)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copy.heroSecondaryCta}
                </button>
                {copy.heroWaLinkLabel && (
                  <a
                    href={waConsultUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-medium text-[var(--color-brand-accent-on-dark)] hover:text-white underline underline-offset-4 whitespace-nowrap shrink-0 transition-colors"
                  >
                    {copy.heroWaLinkLabel}
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Quick Tracking & Contact Strip */}
      {sections.quickTrack && layoutTemplate !== 'compact_industrial' && (
        <section className="bg-[var(--bg-surface)] border-b border-[var(--border-hairline)]">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div>
                <p className="text-xs font-medium text-[var(--text-ink-muted)]">Konfirmasi Cepat</p>
                <a
                  href={waConsultUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-base font-semibold font-mono-num text-[var(--text-ink)] hover:text-[var(--color-brand-accent)] mt-0.5 transition-colors"
                >
                  +{settings.whatsappNumber}
                </a>
                <p className="text-xs text-[var(--text-ink-muted)] mt-0.5">Terhubung otomatis ke WhatsApp</p>
              </div>
              <div>
                <p className="text-xs font-medium text-[var(--text-ink-muted)]">Pengiriman Luar Kota</p>
                <p className="text-base font-semibold text-[var(--text-ink)] mt-0.5">Seluruh Indonesia</p>
                <p className="text-xs text-[var(--text-ink-muted)] mt-0.5">Input resi masuk & terima resi balik</p>
              </div>
            </div>

            <form onSubmit={handleQuickTrack} className="lg:col-span-5 flex flex-col sm:flex-row gap-2">
              <label htmlFor="quick-track-input" className="sr-only">
                Kode Booking untuk Lacak Servis
              </label>
              <input
                id="quick-track-input"
                type="text"
                value={quickCode}
                onChange={(e) => setQuickCode(e.target.value.toUpperCase())}
                placeholder="Cek kode booking, mis. AG-2026-4812"
                className="flex-1 px-3.5 py-2.5 text-sm font-mono-num bg-[var(--bg-canvas)] border border-[var(--border-hairline)] rounded-[var(--radius-control)] text-[var(--text-ink)] placeholder:text-[var(--text-ink-muted)]/70 focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-accent)]/30 focus:border-[var(--color-brand-accent)]"
              />
              <button
                type="submit"
                className="px-5 py-2.5 text-sm font-semibold bg-[var(--bg-band-dark)] hover:opacity-90 text-white rounded-[var(--radius-control)] transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              >
                Lacak Status
              </button>
            </form>
          </div>
        </section>
      )}

      {/* Core Capabilities */}
      {sections.services && (
        <section className="max-w-7xl mx-auto px-5 sm:px-8 py-20 lg:py-24 space-y-12">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-[var(--border-hairline)] pb-8">
            <div className="space-y-2 max-w-2xl">
              {copy.servicesKicker && (
                <p className="text-xs font-semibold text-[var(--color-brand-accent)]">{copy.servicesKicker}</p>
              )}
              <h2 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[var(--text-ink)]">
                {copy.servicesTitle}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('layanan')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text-ink)] hover:text-[var(--color-brand-accent)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Lihat semua layanan & harga
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {layoutTemplate === 'centered_showcase' ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {serviceHighlights.map((svc) => (
                <article
                  key={svc.id}
                  className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] overflow-hidden flex flex-col"
                >
                  <div className="aspect-[4/3] bg-[var(--bg-band-dark)] overflow-hidden">
                    <SafeImage
                      src={svc.image}
                      alt={svc.title}
                      className="w-full h-full object-cover"
                      fallbackTitle={svc.title}
                    />
                  </div>
                  <div className="p-6 flex-1 flex flex-col justify-between gap-5">
                    <div className="space-y-2">
                      <p className="text-xs text-[var(--text-ink-muted)] font-mono-num">
                        {svc.num} · {svc.category}
                      </p>
                      <h3 className="text-lg font-bold text-[var(--text-ink)]">{svc.title}</h3>
                      <p className="text-sm text-[var(--text-ink-muted)] leading-relaxed">{svc.desc}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('booking', { serviceId: svc.id })}
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--color-brand-accent)] hover:text-[var(--color-brand-accent-hover)] self-start transition-colors cursor-pointer"
                    >
                      {svc.cta}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : layoutTemplate === 'compact_industrial' ? (
            <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] rounded-[var(--radius-card)] overflow-hidden">
              {serviceHighlights.map((svc) => (
                <article key={svc.id} className="grid grid-cols-1 md:grid-cols-12 items-center gap-6 p-5 sm:p-6">
                  <div className="md:col-span-3 aspect-[16/10] bg-[var(--bg-band-dark)] rounded-[var(--radius-control)] overflow-hidden">
                    <SafeImage
                      src={svc.image}
                      alt={svc.title}
                      className="w-full h-full object-cover"
                      fallbackTitle={svc.title}
                    />
                  </div>
                  <div className="md:col-span-6 space-y-1.5">
                    <p className="text-xs font-mono-num text-[var(--text-ink-muted)]">
                      {svc.num} · {svc.category}
                    </p>
                    <h3 className="text-xl font-bold text-[var(--text-ink)]">{svc.title}</h3>
                    <p className="text-sm text-[var(--text-ink-muted)] leading-relaxed">{svc.desc}</p>
                  </div>
                  <div className="md:col-span-3 md:text-right">
                    <button
                      type="button"
                      onClick={() => onNavigate('booking', { serviceId: svc.id })}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[var(--bg-surface-muted)] hover:bg-[var(--color-brand-accent)] hover:text-[var(--color-accent-fg)] text-[var(--text-ink)] rounded-[var(--radius-control)] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {svc.cta}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <article className="lg:col-span-7 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] overflow-hidden flex flex-col">
                <div className="aspect-[16/10] bg-[var(--bg-band-dark)] overflow-hidden">
                  <SafeImage
                    src={serviceHighlights[0].image}
                    alt={serviceHighlights[0].title}
                    className="w-full h-full object-cover"
                    fallbackTitle={serviceHighlights[0].title}
                  />
                </div>
                <div className="p-6 sm:p-8 flex-1 flex flex-col justify-between gap-6">
                  <div className="space-y-2.5">
                    <p className="text-xs text-[var(--text-ink-muted)] font-mono-num">
                      {serviceHighlights[0].num} · {serviceHighlights[0].category}
                    </p>
                    <h3 className="text-2xl font-bold tracking-tight text-[var(--text-ink)]">
                      {serviceHighlights[0].title}
                    </h3>
                    <p className="text-sm sm:text-base text-[var(--text-ink-muted)] leading-relaxed">
                      {serviceHighlights[0].desc}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('booking', { serviceId: serviceHighlights[0].id })}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--color-brand-accent)] hover:text-[var(--color-brand-accent-hover)] self-start transition-colors cursor-pointer"
                  >
                    {serviceHighlights[0].cta}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </article>

              <div className="lg:col-span-5 flex flex-col gap-6">
                {serviceHighlights.slice(1).map((svc) => (
                  <article
                    key={svc.id}
                    className="flex-1 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 sm:p-8 flex flex-col justify-between gap-5"
                  >
                    <div className="space-y-2.5">
                      <p className="text-xs text-[var(--text-ink-muted)] font-mono-num">
                        {svc.num} · {svc.category}
                      </p>
                      <h3 className="text-xl font-bold tracking-tight text-[var(--text-ink)]">
                        {svc.title}
                      </h3>
                      <p className="text-sm text-[var(--text-ink-muted)] leading-relaxed">
                        {svc.desc}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('booking', { serviceId: svc.id })}
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--color-brand-accent)] hover:text-[var(--color-brand-accent-hover)] transition-colors self-start cursor-pointer"
                    >
                      {svc.cta}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </article>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Out-of-Town Shipping Workflow */}
      {sections.outOfTown && (
        <section className="bg-[var(--bg-band-dark)] text-white">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 py-20 lg:py-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
              <div className="lg:col-span-6 space-y-8 flex flex-col justify-between">
                <div className="space-y-4">
                  {copy.outOfTownKicker && (
                    <p className="text-xs font-semibold text-[var(--color-brand-accent-on-dark)]">
                      {copy.outOfTownKicker}
                    </p>
                  )}
                  <h2 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-white">
                    {copy.outOfTownTitle}
                  </h2>
                  <p className="text-sm sm:text-base text-[#D4D3CC] leading-relaxed max-w-xl">
                    {copy.outOfTownSubtitle}
                  </p>
                </div>

                <div className="divide-y divide-[var(--border-dark)] border-t border-b border-[var(--border-dark)]">
                  {SHIPPING_STEPS.map((step) => (
                    <div key={step.num} className="py-4 flex items-start gap-4">
                      <span className="font-mono-num text-xs font-semibold text-[var(--color-brand-accent-on-dark)] pt-1 shrink-0">
                        {step.num}
                      </span>
                      <div>
                        <h3 className="text-sm font-semibold text-white">{step.title}</h3>
                        <p className="text-xs sm:text-sm text-[#A8A7A0] mt-0.5 leading-relaxed">
                          {step.desc}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => onNavigate('booking', { orderType: 'out_of_town' })}
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copy.outOfTownCta}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6 flex">
                <div className="w-full rounded-[var(--radius-card)] overflow-hidden border border-[var(--border-dark)] bg-[var(--bg-band-dark-elevated)]">
                  <SafeImage
                    src={images.outOfTownCrate}
                    alt="Motor terikat rapi dan peti kayu berisi komponen mesin siap dikirim ke luar kota"
                    className="w-full h-full object-cover min-h-[340px]"
                    fallbackTitle="Pengiriman Luar Kota Aman"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Portfolio / Proof of Work */}
      {sections.portfolio && (
        <section className="max-w-7xl mx-auto px-5 sm:px-8 py-20 lg:py-24 space-y-10">
          <div className="space-y-2 max-w-2xl">
            {copy.portfolioKicker && (
              <p className="text-xs font-semibold text-[var(--color-brand-accent)]">
                {copy.portfolioKicker}
              </p>
            )}
            <h2 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[var(--text-ink)]">
              {copy.portfolioTitle}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {portfolioItems.map((item) => (
              <article
                key={item.id}
                className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] bg-[var(--bg-band-dark)] overflow-hidden">
                  <SafeImage
                    src={item.image}
                    alt={item.title}
                    className="w-full h-full object-cover"
                    fallbackTitle={item.title}
                  />
                </div>
                <div className="p-6 flex-1 flex flex-col gap-3">
                  <p className="text-xs text-[var(--text-ink-muted)]">{item.location}</p>
                  <h3 className="text-lg font-bold text-[var(--text-ink)] leading-snug">{item.title}</h3>
                  <p className="text-sm text-[var(--text-ink-muted)] leading-relaxed flex-1">
                    {item.description}
                  </p>
                  <div className="pt-3 border-t border-[var(--border-hairline)] space-y-0.5">
                    <p className="text-sm font-semibold font-mono-num text-[var(--color-brand-accent)]">
                      {item.metric}
                    </p>
                    <p className="text-xs font-mono-num text-[var(--text-ink-muted)]">
                      {item.beforeAfter}
                    </p>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Testimonials */}
      {sections.testimonials && (
        <section id="testimoni" className="bg-[var(--bg-surface)] border-t border-[var(--border-hairline)]">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 py-20 lg:py-24 space-y-10">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-8">
              <div className="space-y-2 max-w-2xl">
                {copy.testimonialsKicker && (
                  <p className="text-xs font-semibold text-[var(--color-brand-accent)]">
                    {copy.testimonialsKicker}
                  </p>
                )}
                <h2 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[var(--text-ink)]">
                  {copy.testimonialsTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!user) {
                    onSignIn();
                  } else {
                    setReviewOpen((v) => !v);
                  }
                }}
                className="px-4 py-2 text-sm font-semibold border border-[var(--text-ink)] text-[var(--text-ink)] hover:bg-[var(--text-ink)] hover:text-[var(--bg-canvas)] rounded-[var(--radius-control)] transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
              >
                {reviewOpen ? 'Tutup Form Ulasan' : 'Tulis Testimoni'}
              </button>
            </div>

            {reviewFeedback && (
              <p className="text-sm font-medium text-[#166534] bg-[#F0FDF4] border border-[#BBF7D0] px-4 py-3 rounded-[var(--radius-control)]">
                {reviewFeedback}
              </p>
            )}

            {reviewOpen && (
              <form
                onSubmit={handleReviewSubmit}
                className="bg-[var(--bg-canvas)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 sm:p-8 space-y-5"
              >
                <h3 className="text-lg font-bold text-[var(--text-ink)]">Bagikan Pengalaman Anda</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-ink-muted)] mb-1">Nama</label>
                    <input
                      required
                      maxLength={80}
                      value={reviewForm.authorName}
                      onChange={(e) => setReviewForm({ ...reviewForm, authorName: e.target.value })}
                      placeholder={user?.displayName || 'Nama Anda'}
                      className="w-full px-3 py-2 text-sm bg-[var(--bg-surface)] text-[var(--text-ink)] border border-[var(--border-hairline)] rounded-[var(--radius-control)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-ink-muted)] mb-1">Motor</label>
                    <input
                      required
                      maxLength={80}
                      value={reviewForm.motorModel}
                      onChange={(e) => setReviewForm({ ...reviewForm, motorModel: e.target.value })}
                      placeholder="Contoh: Yamaha NMAX 2023"
                      className="w-full px-3 py-2 text-sm bg-[var(--bg-surface)] text-[var(--text-ink)] border border-[var(--border-hairline)] rounded-[var(--radius-control)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-ink-muted)] mb-1">Kota Asal</label>
                    <input
                      required
                      maxLength={60}
                      value={reviewForm.city}
                      onChange={(e) => setReviewForm({ ...reviewForm, city: e.target.value })}
                      placeholder="Contoh: Semarang"
                      className="w-full px-3 py-2 text-sm bg-[var(--bg-surface)] text-[var(--text-ink)] border border-[var(--border-hairline)] rounded-[var(--radius-control)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-ink-muted)] mb-1">Layanan</label>
                    <select
                      value={reviewForm.serviceType}
                      onChange={(e) => setReviewForm({ ...reviewForm, serviceType: e.target.value })}
                      className="w-full px-3 py-2 text-sm bg-[var(--bg-surface)] text-[var(--text-ink)] border border-[var(--border-hairline)] rounded-[var(--radius-control)]"
                    >
                      {activeServices.map((svc) => (
                        <option key={svc.id} value={svc.name}>
                          {svc.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[var(--text-ink-muted)] mb-1">
                      Hasil Singkat (Opsional)
                    </label>
                    <input
                      maxLength={120}
                      value={reviewForm.outcome}
                      onChange={(e) => setReviewForm({ ...reviewForm, outcome: e.target.value })}
                      placeholder="Contoh: Tarikan bawah jauh lebih padat"
                      className="w-full px-3 py-2 text-sm bg-[var(--bg-surface)] text-[var(--text-ink)] border border-[var(--border-hairline)] rounded-[var(--radius-control)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-ink-muted)] mb-1">Rating</label>
                    <select
                      value={reviewForm.rating}
                      onChange={(e) => setReviewForm({ ...reviewForm, rating: Number(e.target.value) })}
                      className="w-full px-3 py-2 text-sm bg-[var(--bg-surface)] text-[var(--text-ink)] border border-[var(--border-hairline)] rounded-[var(--radius-control)]"
                    >
                      <option value={5}>5 dari 5</option>
                      <option value={4}>4 dari 5</option>
                      <option value={3}>3 dari 5</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-ink-muted)] mb-1">Ulasan</label>
                  <textarea
                    required
                    minLength={10}
                    maxLength={500}
                    rows={3}
                    value={reviewForm.comment}
                    onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })}
                    placeholder="Ceritakan pengalaman pengerjaan atau pengiriman Anda..."
                    className="w-full px-3 py-2 text-sm bg-[var(--bg-surface)] text-[var(--text-ink)] border border-[var(--border-hairline)] rounded-[var(--radius-control)]"
                  />
                </div>
                <div className="pt-2 border-t border-[var(--border-hairline)] space-y-1">
                  <p className="text-xs text-[var(--text-ink-muted)]">
                    Verifikasi keamanan untuk mencegah spam otomatis.
                  </p>
                  <TurnstileWidget
                    action="testimonial_submit"
                    resetKey={turnstileResetKey}
                    onTokenChange={(token) => {
                      setTurnstileToken(token);
                      if (token && reviewFeedback.includes('Turnstile')) {
                        setReviewFeedback('');
                      }
                    }}
                  />
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="submit"
                    disabled={reviewSubmitting}
                    className="px-5 py-2.5 text-sm font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] disabled:opacity-60 cursor-pointer"
                  >
                    {reviewSubmitting ? 'Menyimpan...' : 'Kirim Testimoni'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewOpen(false)}
                    className="px-4 py-2.5 text-sm font-medium text-[var(--text-ink-muted)] hover:text-[var(--text-ink)] cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {displayTestimonials.slice(0, 6).map((item) => (
                <blockquote
                  key={item.id}
                  className="bg-[var(--bg-canvas)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 sm:p-8 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-3">
                    <div
                      className="flex items-center gap-1 text-[var(--color-brand-accent)]"
                      aria-label={`Rating ${item.rating} dari 5`}
                    >
                      {Array.from({ length: Math.min(5, Math.max(1, item.rating)) }).map((_, i) => (
                        <Star key={i} className="w-4 h-4 fill-current" />
                      ))}
                    </div>
                    <p className="text-sm sm:text-base text-[var(--text-ink)] leading-relaxed">
                      “{item.comment}”
                    </p>
                    {item.outcome && (
                      <p
                        className="text-xs font-medium"
                        style={{ color: 'var(--color-status-open)' }}
                      >
                        Hasil: {item.outcome}
                      </p>
                    )}
                  </div>
                  <footer className="pt-4 border-t border-[var(--border-hairline)] text-xs text-[var(--text-ink-muted)] flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-[var(--text-ink)]">{item.authorName}</span>
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      <span>{item.motorModel}</span>
                    </div>
                    <div>
                      <span>{item.city}</span>
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      <span>{item.serviceType}</span>
                    </div>
                  </footer>
                </blockquote>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Bottom CTA Banner */}
      {sections.ctaBanner && (
        <section className="bg-[var(--bg-surface-muted)] border-t border-[var(--border-hairline)]">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 py-16 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="space-y-1.5 max-w-xl">
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[var(--text-ink)]">
                {copy.ctaBannerTitle}
              </h2>
              <p className="text-sm text-[var(--text-ink-muted)]">
                {settings.announcement}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('booking')}
                className="px-6 py-3 text-sm font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copy.ctaBannerPrimary}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="px-5 py-3 text-sm font-semibold bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--text-ink)] text-[var(--text-ink)] rounded-[var(--radius-control)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copy.ctaBannerSecondary}
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
