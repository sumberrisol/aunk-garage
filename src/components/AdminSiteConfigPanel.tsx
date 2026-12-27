import { useEffect, useState } from 'react';
import { Image as ImageIcon, Layers, LayoutTemplate as LayoutIcon, Menu, Palette, PanelTop, Plus, RotateCcw, Save, Trash2, Type } from 'lucide-react';
import {
  CORNER_STYLES,
  DEFAULT_SITE_CONFIG,
  LAYOUT_TEMPLATES,
  PRESET_IMAGE_GALLERY,
  THEME_PRESETS,
} from '../lib/data';
import { mergeSiteConfig, saveSiteConfig } from '../lib/firestoreService';
import type { PortfolioCaseItem, ShippingStepItem, SiteConfig, SiteMediaDoc, SiteMediaMap, SiteMediaSlot } from '../lib/types';
import { ImageDropField } from './ImageDropField';
import { ImageUploadField } from './ImageUploadField';

function formatSaveConfigError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  let detail = raw;
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (typeof parsed?.error === 'string' && parsed.error.trim()) {
      detail = parsed.error.trim();
    }
  } catch {
    // Not a JSON-wrapped Firestore error
  }
  const lower = detail.toLowerCase();
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return 'Gagal menyimpan: akses ditolak oleh server database. Pastikan Anda login dengan akun Google admin yang sudah terverifikasi.';
  }
  if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
    return 'Gagal menyimpan: koneksi ke database sedang terputus. Periksa internet Anda lalu coba simpan lagi.';
  }
  if (detail) {
    return `Gagal menyimpan konfigurasi: ${detail.slice(0, 180)}`;
  }
  return 'Gagal menyimpan konfigurasi. Silakan coba lagi atau periksa koneksi Anda.';
}

interface AdminSiteConfigPanelProps {
  siteConfig: SiteConfig;
  siteMedia: SiteMediaMap;
  adminUid: string;
  onSaved: (nextConfig: SiteConfig) => void;
  onMediaUploaded: (docItem: SiteMediaDoc) => void;
  onMediaDeleted: (slot: SiteMediaSlot) => void;
}

type SubTab = 'theme' | 'header_footer' | 'menu' | 'copy' | 'media' | 'content_manage';

const IMAGE_SLOTS: Array<{ key: keyof SiteConfig['images']; label: string; hint: string }> = [
  { key: 'heroDyno', label: 'Banner Utama (Hero)', hint: 'Otomatis dikompresi maks 1600 px WebP/JPEG terang & tajam.' },
  { key: 'ecuTuning', label: 'Foto Layanan Tuning & ECU', hint: 'Otomatis dikompresi maks 1280 px WebP/JPEG untuk web.' },
  { key: 'customMod', label: 'Foto Custom Modifikasi', hint: 'Otomatis dikompresi maks 1280 px WebP/JPEG untuk web.' },
  { key: 'engineRebuild', label: 'Foto Mesin & Bore Up', hint: 'Otomatis dikompresi maks 1280 px WebP/JPEG untuk web.' },
  { key: 'outOfTownCrate', label: 'Foto Pengiriman Luar Kota', hint: 'Otomatis dikompresi maks 1280 px WebP/JPEG untuk web.' },
];

export function AdminSiteConfigPanel({
  siteConfig,
  siteMedia,
  adminUid,
  onSaved,
  onMediaUploaded,
  onMediaDeleted,
}: AdminSiteConfigPanelProps) {
  const [subTab, setSubTab] = useState<SubTab>('theme');
  const [form, setForm] = useState<SiteConfig>(() => mergeSiteConfig(siteConfig));
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setForm(mergeSiteConfig(siteConfig));
  }, [siteConfig]);

  const saveConfig = async (target: SiteConfig, successText: string) => {
    const rawHex = (target.customAccentHex || '').trim();
    if (rawHex && !/^#[0-9A-Fa-f]{6}$/.test(rawHex)) {
      setFeedback({
        kind: 'err',
        text: 'Format warna aksen kustom belum valid. Gunakan format #RRGGBB (contoh: #C2410C) atau kosongkan.',
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const normalized = mergeSiteConfig({
        ...target,
        customAccentHex: rawHex ? rawHex.toUpperCase() : '',
      });
      await saveSiteConfig(normalized, adminUid);
      onSaved(normalized);
      setFeedback({ kind: 'ok', text: successText });
    } catch (err) {
      console.error(err);
      setFeedback({ kind: 'err', text: formatSaveConfigError(err) });
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    await saveConfig(
      form,
      'Perubahan konten, label tombol, menu, foto, layout, dan tema berhasil disimpan & aktif di seluruh halaman.'
    );
  };

  const savePortfolioCard = async (idx: number) => {
    const base = mergeSiteConfig(siteConfig);
    base.portfolioCases = form.portfolioCases.map((c, i) =>
      i === idx ? { ...c } : (base.portfolioCases[i] ?? c)
    );
    await saveConfig(base, `Kartu proyek #${idx + 1} berhasil disimpan & aktif di beranda.`);
  };

  const saveShippingStep = async (idx: number) => {
    const base = mergeSiteConfig(siteConfig);
    base.shippingSteps = form.shippingSteps.map((s, i) =>
      i === idx ? { ...s } : (base.shippingSteps[i] ?? s)
    );
    await saveConfig(base, `Langkah #${idx + 1} berhasil disimpan & aktif di beranda.`);
  };

  const handleResetDefault = () => {
    setForm({
      ...DEFAULT_SITE_CONFIG,
      navLabels: { ...DEFAULT_SITE_CONFIG.navLabels },
      visiblePages: { ...DEFAULT_SITE_CONFIG.visiblePages },
      sections: { ...DEFAULT_SITE_CONFIG.sections },
      copy: { ...DEFAULT_SITE_CONFIG.copy },
      images: { ...DEFAULT_SITE_CONFIG.images },
      header: { ...DEFAULT_SITE_CONFIG.header },
      footer: { ...DEFAULT_SITE_CONFIG.footer },
    });
    setFeedback({
      kind: 'ok',
      text: 'Nilai dikembalikan ke bawaan pabrik di formulir. Klik "Simpan Tampilan & Konten" untuk menerapkan.',
    });
  };

  const inputClass =
    'w-full px-3 py-2 text-sm bg-[var(--bg-canvas)] text-[var(--text-ink)] border border-[var(--border-hairline)] rounded-[var(--radius-control)] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-accent)]/30 focus:border-[var(--color-brand-accent)]';
  const labelClass = 'block text-xs font-medium text-[var(--text-ink-muted)] mb-1';

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Sub-navigation bar */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'theme' as SubTab, label: 'Tema & Layout', icon: Palette },
            { id: 'header_footer' as SubTab, label: 'Header & Footer', icon: PanelTop },
            { id: 'menu' as SubTab, label: 'Menu & Halaman', icon: Menu },
            { id: 'copy' as SubTab, label: 'Konten & Tombol', icon: Type },
            { id: 'media' as SubTab, label: 'Foto & Media', icon: ImageIcon },
            { id: 'content_manage' as SubTab, label: 'Portofolio & Alur Kirim', icon: Layers },
          ].map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-[var(--radius-control)] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[var(--color-brand-accent)] text-[var(--color-accent-fg)]'
                    : 'bg-[var(--bg-surface-muted)] text-[var(--text-ink-muted)] hover:text-[var(--text-ink)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleResetDefault}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-[var(--border-hairline)] text-[var(--text-ink)] hover:bg-[var(--bg-surface-muted)] rounded-[var(--radius-control)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Default
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Menyimpan...' : 'Simpan Tampilan & Konten'}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 text-sm font-medium rounded-[var(--radius-control)] border ${
            feedback.kind === 'ok'
              ? 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]'
              : 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* TAB 1: THEME & LAYOUT */}
      {subTab === 'theme' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            {/* Theme Presets */}
            <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-[var(--color-brand-accent)]" />
                <h2 className="text-base font-bold text-[var(--text-ink)]">Preset Tema Warna</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {THEME_PRESETS.map((preset) => {
                  const selected = form.themePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setForm({ ...form, themePreset: preset.id })}
                      className={`text-left p-4 rounded-[var(--radius-control)] border transition-colors cursor-pointer space-y-2.5 ${
                        selected
                          ? 'border-[var(--color-brand-accent)] bg-[var(--color-brand-accent-soft)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--text-ink-muted)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[var(--text-ink)]">{preset.name}</span>
                        <div className="flex items-center gap-1">
                          {preset.swatches.map((hex) => (
                            <span
                              key={hex}
                              className="w-4 h-4 rounded-sm border border-black/15"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      </div>
                      <p className="text-xs text-[var(--text-ink-muted)] leading-relaxed">
                        {preset.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Custom Accent & Corner Style */}
            <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="space-y-2">
                  <label className={labelClass}>Gaya Sudut Komponen</label>
                  <div className="grid grid-cols-3 gap-2">
                    {CORNER_STYLES.map((cs) => {
                      const active = form.cornerStyle === cs.id;
                      return (
                        <button
                          key={cs.id}
                          type="button"
                          onClick={() => setForm({ ...form, cornerStyle: cs.id })}
                          className={`py-2.5 px-2 text-xs font-semibold border transition-colors cursor-pointer ${cs.previewClass} ${
                            active
                              ? 'border-[var(--color-brand-accent)] bg-[var(--color-brand-accent-soft)] text-[var(--text-ink)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-ink-muted)]'
                          }`}
                        >
                          {cs.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <label htmlFor="custom-accent-hex" className={labelClass}>
                    Warna Aksen Kustom (Opsional)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label="Pilih warna aksen"
                      value={/^#[0-9A-Fa-f]{6}$/.test(form.customAccentHex) ? form.customAccentHex : '#C2410C'}
                      onChange={(e) => setForm({ ...form, customAccentHex: e.target.value.toUpperCase() })}
                      className="w-10 h-9 p-0.5 bg-[var(--bg-canvas)] border border-[var(--border-hairline)] rounded-[var(--radius-control)] cursor-pointer shrink-0"
                    />
                    <input
                      id="custom-accent-hex"
                      type="text"
                      maxLength={7}
                      value={form.customAccentHex}
                      onChange={(e) => setForm({ ...form, customAccentHex: e.target.value.toUpperCase() })}
                      placeholder="Bawaan tema"
                      className={`${inputClass} font-mono-num`}
                    />
                    {form.customAccentHex && (
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, customAccentHex: '' })}
                        className="px-2.5 py-2 text-xs font-medium text-[var(--text-ink-muted)] hover:text-[var(--text-ink)] border border-[var(--border-hairline)] rounded-[var(--radius-control)] cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Layout Templates */}
          <div className="lg:col-span-5">
            <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 space-y-4">
              <div className="flex items-center gap-2">
                <LayoutIcon className="w-4 h-4 text-[var(--color-brand-accent)]" />
                <h2 className="text-base font-bold text-[var(--text-ink)]">Template Layout Beranda</h2>
              </div>
              <div className="space-y-3">
                {LAYOUT_TEMPLATES.map((tpl) => {
                  const selected = form.layoutTemplate === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setForm({ ...form, layoutTemplate: tpl.id })}
                      className={`w-full text-left p-4 rounded-[var(--radius-control)] border transition-colors cursor-pointer space-y-3 ${
                        selected
                          ? 'border-[var(--color-brand-accent)] bg-[var(--color-brand-accent-soft)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--text-ink-muted)]'
                      }`}
                    >
                      {/* Mini wireframe preview */}
                      <div className="h-16 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-control)] p-2 flex flex-col gap-1.5">
                        {tpl.id === 'editorial_split' && (
                          <>
                            <div className="h-5 bg-[var(--bg-band-dark)]/85 rounded-sm w-full flex items-center px-2">
                              <div className="h-1.5 w-16 bg-white/80 rounded-full" />
                            </div>
                            <div className="flex-1 grid grid-cols-12 gap-1.5">
                              <div className="col-span-7 bg-[var(--bg-surface-muted)] rounded-sm" />
                              <div className="col-span-5 flex flex-col gap-1">
                                <div className="flex-1 bg-[var(--bg-surface-muted)] rounded-sm" />
                                <div className="flex-1 bg-[var(--bg-surface-muted)] rounded-sm" />
                              </div>
                            </div>
                          </>
                        )}
                        {tpl.id === 'centered_showcase' && (
                          <>
                            <div className="h-6 bg-[var(--bg-band-dark)]/85 rounded-sm w-full flex flex-col items-center justify-center gap-1">
                              <div className="h-1.5 w-20 bg-white/80 rounded-full" />
                              <div className="h-1 w-10 bg-[var(--color-brand-accent)] rounded-full" />
                            </div>
                            <div className="flex-1 grid grid-cols-3 gap-1.5">
                              <div className="bg-[var(--bg-surface-muted)] rounded-sm" />
                              <div className="bg-[var(--bg-surface-muted)] rounded-sm" />
                              <div className="bg-[var(--bg-surface-muted)] rounded-sm" />
                            </div>
                          </>
                        )}
                        {tpl.id === 'compact_industrial' && (
                          <>
                            <div className="flex-1 grid grid-cols-12 gap-1.5">
                              <div className="col-span-8 bg-[var(--bg-band-dark)]/85 rounded-sm p-1.5 flex flex-col justify-center gap-1">
                                <div className="h-1.5 w-14 bg-white/80 rounded-full" />
                                <div className="h-1 w-10 bg-white/40 rounded-full" />
                              </div>
                              <div className="col-span-4 bg-[var(--color-brand-accent)]/25 border border-[var(--color-brand-accent)]/40 rounded-sm" />
                            </div>
                            <div className="h-3 grid grid-cols-3 gap-1">
                              <div className="bg-[var(--bg-surface-muted)] rounded-sm" />
                              <div className="bg-[var(--bg-surface-muted)] rounded-sm" />
                              <div className="bg-[var(--bg-surface-muted)] rounded-sm" />
                            </div>
                          </>
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-[var(--text-ink)]">{tpl.name}</p>
                        <p className="text-xs text-[var(--text-ink-muted)] mt-0.5 leading-relaxed">
                          {tpl.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: HEADER & FOOTER */}
      {subTab === 'header_footer' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 space-y-5">
            <h2 className="text-base font-bold text-[var(--text-ink)]">Pengaturan Header</h2>

            <ImageUploadField
              slot="logo"
              label="Logo Header (Opsional)"
              hint="PNG/WebP transparan disarankan. Otomatis dikompresi tajam maks 640 px."
              currentMedia={siteMedia.logo}
              fallbackSrc=""
              adminUid={adminUid}
              onUploaded={onMediaUploaded}
              onDeleted={(slot) => {
                onMediaDeleted(slot);
                setForm((prev) => ({ ...prev, header: { ...prev.header, logoUrl: '' } }));
              }}
              isLogo
            />

            <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded-[var(--radius-control)]">
              <label className="flex items-center justify-between gap-4 px-4 py-3 cursor-pointer">
                <span className="text-sm font-medium text-[var(--text-ink)]">Header Menempel Saat Scroll (Sticky)</span>
                <input
                  type="checkbox"
                  checked={form.header.isSticky}
                  onChange={(e) =>
                    setForm({ ...form, header: { ...form.header, isSticky: e.target.checked } })
                  }
                  className="w-4 h-4 accent-[var(--color-brand-accent)] cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between gap-4 px-4 py-3 cursor-pointer">
                <span className="text-sm font-medium text-[var(--text-ink)]">Tampilkan Tombol CTA di Kanan Header</span>
                <input
                  type="checkbox"
                  checked={form.header.showCtaButton}
                  onChange={(e) =>
                    setForm({ ...form, header: { ...form.header, showCtaButton: e.target.checked } })
                  }
                  className="w-4 h-4 accent-[var(--color-brand-accent)] cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between gap-4 px-4 py-3 cursor-pointer">
                <span className="text-sm font-medium text-[var(--text-ink)]">Tampilkan Bar Pengumuman di Atas Header</span>
                <input
                  type="checkbox"
                  checked={form.header.showAnnouncementBar}
                  onChange={(e) =>
                    setForm({ ...form, header: { ...form.header, showAnnouncementBar: e.target.checked } })
                  }
                  className="w-4 h-4 accent-[var(--color-brand-accent)] cursor-pointer"
                />
              </label>
            </div>

            <div>
              <label className={labelClass}>Teks Bar Pengumuman Atas (kosongkan untuk memakai pengumuman bengkel)</label>
              <input
                type="text"
                maxLength={140}
                value={form.header.announcementText}
                onChange={(e) =>
                  setForm({ ...form, header: { ...form.header, announcementText: e.target.value } })
                }
                placeholder="Contoh: Promo dyno tuning minggu ini diskon 15% pakai kode AUNK15"
                className={inputClass}
              />
            </div>
          </section>

          <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 space-y-4">
            <h2 className="text-base font-bold text-[var(--text-ink)]">Pengaturan Footer</h2>

            <div>
              <label className={labelClass}>Deskripsi Profil di Footer</label>
              <textarea
                rows={3}
                maxLength={240}
                value={form.footer.description}
                onChange={(e) =>
                  setForm({ ...form, footer: { ...form.footer, description: e.target.value } })
                }
                className={inputClass}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Judul Kolom Halaman</label>
                <input
                  maxLength={40}
                  value={form.footer.pagesHeading}
                  onChange={(e) =>
                    setForm({ ...form, footer: { ...form.footer, pagesHeading: e.target.value } })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Judul Kolom Kontak</label>
                <input
                  maxLength={40}
                  value={form.footer.contactHeading}
                  onChange={(e) =>
                    setForm({ ...form, footer: { ...form.footer, contactHeading: e.target.value } })
                  }
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label className={labelClass}>Label Tautan WhatsApp di Footer</label>
              <input
                maxLength={60}
                value={form.footer.waLinkLabel}
                onChange={(e) =>
                  setForm({ ...form, footer: { ...form.footer, waLinkLabel: e.target.value } })
                }
                className={inputClass}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Teks Hak Cipta (kosong = otomatis)</label>
                <input
                  maxLength={120}
                  value={form.footer.copyrightText}
                  onChange={(e) =>
                    setForm({ ...form, footer: { ...form.footer, copyrightText: e.target.value } })
                  }
                  placeholder={`© ${new Date().getFullYear()} ${form.brandName}`}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Teks Slogan Kanan Bawah</label>
                <input
                  maxLength={100}
                  value={form.footer.bottomTagline}
                  onChange={(e) =>
                    setForm({ ...form, footer: { ...form.footer, bottomTagline: e.target.value } })
                  }
                  className={inputClass}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={labelClass}>Link Instagram</label>
                <input
                  maxLength={200}
                  value={form.footer.instagramUrl}
                  onChange={(e) =>
                    setForm({ ...form, footer: { ...form.footer, instagramUrl: e.target.value } })
                  }
                  placeholder="https://instagram.com/..."
                  className={`${inputClass} text-xs`}
                />
              </div>
              <div>
                <label className={labelClass}>Link TikTok</label>
                <input
                  maxLength={200}
                  value={form.footer.tiktokUrl}
                  onChange={(e) =>
                    setForm({ ...form, footer: { ...form.footer, tiktokUrl: e.target.value } })
                  }
                  placeholder="https://tiktok.com/@..."
                  className={`${inputClass} text-xs`}
                />
              </div>
              <div>
                <label className={labelClass}>Link YouTube</label>
                <input
                  maxLength={200}
                  value={form.footer.youtubeUrl}
                  onChange={(e) =>
                    setForm({ ...form, footer: { ...form.footer, youtubeUrl: e.target.value } })
                  }
                  placeholder="https://youtube.com/@..."
                  className={`${inputClass} text-xs`}
                />
              </div>
            </div>

            <label className="flex items-center justify-between gap-4 px-4 py-3 border border-[var(--border-hairline)] rounded-[var(--radius-control)] cursor-pointer">
              <span className="text-sm font-medium text-[var(--text-ink)]">Tampilkan Tautan "Masuk Staff Bengkel"</span>
              <input
                type="checkbox"
                checked={form.footer.showAdminLink}
                onChange={(e) =>
                  setForm({ ...form, footer: { ...form.footer, showAdminLink: e.target.checked } })
                }
                className="w-4 h-4 accent-[var(--color-brand-accent)] cursor-pointer"
              />
            </label>
          </section>
        </div>
      )}

      {/* TAB 3: MENU, BRAND & VISIBILITY */}
      {subTab === 'menu' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-6 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 space-y-5">
            <h2 className="text-base font-bold text-[var(--text-ink)]">Identitas & Label Menu Navigasi</h2>
            <div>
              <label className={labelClass}>Nama Brand (Header & Footer)</label>
              <input
                required
                minLength={2}
                maxLength={40}
                value={form.brandName}
                onChange={(e) => setForm({ ...form, brandName: e.target.value })}
                className={inputClass}
              />
            </div>
            <div className="mt-4">
              <label className={labelClass}>Tagline Judul Tab Browser</label>
              <input
                maxLength={80}
                value={form.titleTagline}
                onChange={(e) => setForm({ ...form, titleTagline: e.target.value })}
                placeholder="— Tuning Motor & Custom Modifikasi"
                className={inputClass}
              />
              <p className="mt-1 text-xs text-[var(--text-ink-muted)]">
                Muncul setelah nama brand di judul tab browser. Kosongkan jika tidak ingin tagline.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Menu Beranda</label>
                <input
                  required
                  maxLength={24}
                  value={form.navLabels.beranda}
                  onChange={(e) =>
                    setForm({ ...form, navLabels: { ...form.navLabels, beranda: e.target.value } })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Menu Layanan</label>
                <input
                  required
                  maxLength={24}
                  value={form.navLabels.layanan}
                  onChange={(e) =>
                    setForm({ ...form, navLabels: { ...form.navLabels, layanan: e.target.value } })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Menu Booking</label>
                <input
                  required
                  maxLength={24}
                  value={form.navLabels.booking}
                  onChange={(e) =>
                    setForm({ ...form, navLabels: { ...form.navLabels, booking: e.target.value } })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Menu Dashboard Pelanggan</label>
                <input
                  required
                  maxLength={24}
                  value={form.navLabels.dashboard}
                  onChange={(e) =>
                    setForm({ ...form, navLabels: { ...form.navLabels, dashboard: e.target.value } })
                  }
                  className={inputClass}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>Label Tombol Utama Header (CTA)</label>
                <input
                  required
                  maxLength={24}
                  value={form.navLabels.ctaButton}
                  onChange={(e) =>
                    setForm({ ...form, navLabels: { ...form.navLabels, ctaButton: e.target.value } })
                  }
                  className={inputClass}
                />
              </div>
            </div>
          </section>

          <div className="lg:col-span-6 space-y-6">
            <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 space-y-4">
              <h2 className="text-base font-bold text-[var(--text-ink)]">Visibilitas Halaman di Menu</h2>
              <p className="text-xs text-[var(--text-ink-muted)]">
                Sembunyikan sementara tautan halaman tertentu dari navigasi atas dan footer. Beranda & Panel Admin tetap aktif.
              </p>
              <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded-[var(--radius-control)]">
                {[
                  { key: 'layanan' as const, label: 'Halaman Layanan & Harga' },
                  { key: 'booking' as const, label: 'Halaman Booking & Tombol Header' },
                  { key: 'dashboard' as const, label: 'Halaman Dashboard Lacak Servis' },
                ].map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between gap-4 px-4 py-3 cursor-pointer hover:bg-[var(--bg-surface-muted)]/60 transition-colors"
                  >
                    <span className="text-sm font-medium text-[var(--text-ink)]">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={form.visiblePages[item.key]}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          visiblePages: { ...form.visiblePages, [item.key]: e.target.checked },
                        })
                      }
                      className="w-4 h-4 accent-[var(--color-brand-accent)] cursor-pointer"
                    />
                  </label>
                ))}
              </div>
            </section>

            <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 space-y-4">
              <h2 className="text-base font-bold text-[var(--text-ink)]">Seksi yang Ditampilkan di Beranda</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {[
                  { key: 'quickTrack' as const, label: 'Bar Status & Lacak Cepat' },
                  { key: 'services' as const, label: 'Seksi Layanan Utama' },
                  { key: 'outOfTown' as const, label: 'Alur Order Luar Kota' },
                  { key: 'portfolio' as const, label: 'Hasil Pengerjaan / Proyek' },
                  { key: 'testimonials' as const, label: 'Testimoni Pelanggan' },
                  { key: 'ctaBanner' as const, label: 'Banner CTA Bawah' },
                ].map((sec) => (
                  <label
                    key={sec.key}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 border border-[var(--border-hairline)] rounded-[var(--radius-control)] bg-[var(--bg-canvas)] cursor-pointer"
                  >
                    <span className="text-xs font-medium text-[var(--text-ink)]">{sec.label}</span>
                    <input
                      type="checkbox"
                      checked={form.sections[sec.key]}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          sections: { ...form.sections, [sec.key]: e.target.checked },
                        })
                      }
                      className="w-4 h-4 accent-[var(--color-brand-accent)] cursor-pointer"
                    />
                  </label>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 3: CONTENT COPY & BUTTON LABELS */}
      {subTab === 'copy' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 space-y-4">
            <h2 className="text-base font-bold text-[var(--text-ink)]">Hero & Tombol Utama</h2>
            <div>
              <label className={labelClass}>Judul Utama Hero</label>
              <input
                required
                maxLength={120}
                value={form.copy.heroTitle}
                onChange={(e) =>
                  setForm({ ...form, copy: { ...form.copy, heroTitle: e.target.value } })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Subjudul / Deskripsi Hero</label>
              <textarea
                rows={3}
                maxLength={320}
                value={form.copy.heroSubtitle}
                onChange={(e) =>
                  setForm({ ...form, copy: { ...form.copy, heroSubtitle: e.target.value } })
                }
                className={inputClass}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={labelClass}>Tombol Utama</label>
                <input
                  required
                  maxLength={40}
                  value={form.copy.heroPrimaryCta}
                  onChange={(e) =>
                    setForm({ ...form, copy: { ...form.copy, heroPrimaryCta: e.target.value } })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Tombol Kedua</label>
                <input
                  required
                  maxLength={40}
                  value={form.copy.heroSecondaryCta}
                  onChange={(e) =>
                    setForm({ ...form, copy: { ...form.copy, heroSecondaryCta: e.target.value } })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Tautan WhatsApp</label>
                <input
                  maxLength={40}
                  value={form.copy.heroWaLinkLabel}
                  onChange={(e) =>
                    setForm({ ...form, copy: { ...form.copy, heroWaLinkLabel: e.target.value } })
                  }
                  className={inputClass}
                />
              </div>
            </div>
          </section>

          <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 space-y-4">
            <h2 className="text-base font-bold text-[var(--text-ink)]">Order Luar Kota</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Label Atas (Kicker)</label>
                <input
                  maxLength={40}
                  value={form.copy.outOfTownKicker}
                  onChange={(e) =>
                    setForm({ ...form, copy: { ...form.copy, outOfTownKicker: e.target.value } })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Label Tombol Luar Kota</label>
                <input
                  required
                  maxLength={40}
                  value={form.copy.outOfTownCta}
                  onChange={(e) =>
                    setForm({ ...form, copy: { ...form.copy, outOfTownCta: e.target.value } })
                  }
                  className={inputClass}
                />
              </div>
            </div>
            <div>
              <label className={labelClass}>Judul Seksi Luar Kota</label>
              <input
                required
                maxLength={120}
                value={form.copy.outOfTownTitle}
                onChange={(e) =>
                  setForm({ ...form, copy: { ...form.copy, outOfTownTitle: e.target.value } })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Deskripsi Luar Kota</label>
              <textarea
                rows={3}
                maxLength={320}
                value={form.copy.outOfTownSubtitle}
                onChange={(e) =>
                  setForm({ ...form, copy: { ...form.copy, outOfTownSubtitle: e.target.value } })
                }
                className={inputClass}
              />
            </div>
          </section>

          <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 space-y-4">
            <h2 className="text-base font-bold text-[var(--text-ink)]">Judul Seksi Layanan, Proyek & Testimoni</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={labelClass}>Kicker Layanan</label>
                <input
                  maxLength={40}
                  value={form.copy.servicesKicker}
                  onChange={(e) =>
                    setForm({ ...form, copy: { ...form.copy, servicesKicker: e.target.value } })
                  }
                  className={inputClass}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>Judul Layanan</label>
                <input
                  required
                  maxLength={120}
                  value={form.copy.servicesTitle}
                  onChange={(e) =>
                    setForm({ ...form, copy: { ...form.copy, servicesTitle: e.target.value } })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Kicker Proyek</label>
                <input
                  maxLength={40}
                  value={form.copy.portfolioKicker}
                  onChange={(e) =>
                    setForm({ ...form, copy: { ...form.copy, portfolioKicker: e.target.value } })
                  }
                  className={inputClass}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>Judul Proyek</label>
                <input
                  required
                  maxLength={120}
                  value={form.copy.portfolioTitle}
                  onChange={(e) =>
                    setForm({ ...form, copy: { ...form.copy, portfolioTitle: e.target.value } })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Kicker Testimoni</label>
                <input
                  maxLength={40}
                  value={form.copy.testimonialsKicker}
                  onChange={(e) =>
                    setForm({ ...form, copy: { ...form.copy, testimonialsKicker: e.target.value } })
                  }
                  className={inputClass}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>Judul Testimoni</label>
                <input
                  required
                  maxLength={120}
                  value={form.copy.testimonialsTitle}
                  onChange={(e) =>
                    setForm({ ...form, copy: { ...form.copy, testimonialsTitle: e.target.value } })
                  }
                  className={inputClass}
                />
              </div>
            </div>
          </section>

          <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 space-y-4">
            <h2 className="text-base font-bold text-[var(--text-ink)]">Banner CTA Bawah</h2>
            <div>
              <label className={labelClass}>Judul Banner</label>
              <input
                required
                maxLength={120}
                value={form.copy.ctaBannerTitle}
                onChange={(e) =>
                  setForm({ ...form, copy: { ...form.copy, ctaBannerTitle: e.target.value } })
                }
                className={inputClass}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Label Tombol Utama</label>
                <input
                  required
                  maxLength={40}
                  value={form.copy.ctaBannerPrimary}
                  onChange={(e) =>
                    setForm({ ...form, copy: { ...form.copy, ctaBannerPrimary: e.target.value } })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Label Tombol Kedua</label>
                <input
                  required
                  maxLength={40}
                  value={form.copy.ctaBannerSecondary}
                  onChange={(e) =>
                    setForm({ ...form, copy: { ...form.copy, ctaBannerSecondary: e.target.value } })
                  }
                  className={inputClass}
                />
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 5: IMAGES & MEDIA (UPLOAD & AUTO-COMPRESS) */}
      {subTab === 'media' && (
        <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 space-y-5">
          <div>
            <h2 className="text-base font-bold text-[var(--text-ink)]">Unggah Foto & Media Website</h2>
            <p className="text-xs text-[var(--text-ink-muted)] mt-1">
              Pilih atau seret file JPG, PNG, atau WebP langsung dari perangkat Anda. Gambar otomatis dikompresi ke format web ringan dengan kualitas tetap terang dan tajam lalu langsung aktif di website.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {IMAGE_SLOTS.map((slot) => (
              <ImageUploadField
                key={slot.key}
                slot={slot.key}
                label={slot.label}
                hint={slot.hint}
                currentMedia={siteMedia[slot.key]}
                fallbackSrc={form.images[slot.key]}
                adminUid={adminUid}
                onUploaded={onMediaUploaded}
                onDeleted={onMediaDeleted}
                presets={PRESET_IMAGE_GALLERY}
                selectedPresetUrl={form.images[slot.key]}
                onSelectPreset={(url) =>
                  setForm((prev) => ({ ...prev, images: { ...prev.images, [slot.key]: url } }))
                }
              />
            ))}
          </div>
        </section>
      )}

      {/* TAB 6: PORTFOLIO & SHIPPING STEPS CRUD */}
      {subTab === 'content_manage' && (
        <div className="space-y-6">
          {/* Shipping steps */}
          <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[var(--text-ink)]">Alur Order Luar Kota (Maks 8)</h2>
                <p className="text-xs text-[var(--text-ink-muted)] mt-0.5">
                  Langkah bernomor yang tampil di seksi &ldquo;Kirim Unit atau Part dari Kota Mana Saja&rdquo;.
                </p>
              </div>
              <button
                type="button"
                disabled={form.shippingSteps.length >= 8}
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    shippingSteps: [
                      ...prev.shippingSteps,
                      {
                        num: String(prev.shippingSteps.length + 1).padStart(2, '0'),
                        title: 'Langkah Baru',
                        desc: '',
                      },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold border border-[var(--border-hairline)] rounded-[var(--radius-control)] hover:bg-[var(--bg-surface-muted)] cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Langkah
              </button>
            </div>

            <div className="space-y-3">
              {form.shippingSteps.map((step, idx) => (
                <div
                  key={`step-${idx}`}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start p-3 border border-[var(--border-hairline)] rounded-[var(--radius-control)] bg-[var(--bg-canvas)]"
                >
                  <div className="sm:col-span-1">
                    <label className={labelClass}>No.</label>
                    <input
                      maxLength={8}
                      value={step.num}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          shippingSteps: prev.shippingSteps.map((s, i) =>
                            i === idx ? { ...s, num: e.target.value } : s
                          ),
                        }))
                      }
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <label className={labelClass}>Judul Langkah</label>
                    <input
                      maxLength={120}
                      value={step.title}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          shippingSteps: prev.shippingSteps.map((s, i) =>
                            i === idx ? { ...s, title: e.target.value } : s
                          ),
                        }))
                      }
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <label className={labelClass}>Deskripsi</label>
                    <input
                      maxLength={320}
                      value={step.desc}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          shippingSteps: prev.shippingSteps.map((s, i) =>
                            i === idx ? { ...s, desc: e.target.value } : s
                          ),
                        }))
                      }
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-1 flex flex-col items-stretch gap-1 sm:pt-6">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void saveShippingStep(idx)}
                      className="inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                      title="Simpan langkah ini"
                    >
                      <Save className="w-3 h-3" /> Simpan
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          shippingSteps: prev.shippingSteps.filter((_, i) => i !== idx),
                        }))
                      }
                      className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] rounded cursor-pointer flex justify-center"
                      title="Hapus langkah"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              {form.shippingSteps.length === 0 && (
                <p className="text-xs text-[var(--text-ink-muted)]">Belum ada langkah. Klik Tambah Langkah.</p>
              )}
            </div>
          </section>

          {/* Portfolio cases */}
          <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[var(--text-ink)]">Catatan Proyek / Portofolio (Maks 12)</h2>
                <p className="text-xs text-[var(--text-ink-muted)] mt-0.5">
                  Kartu proyek di seksi &ldquo;Hasil Pengerjaan&rdquo;. Foto bisa pilih preset atau isi URL/path kustom.
                </p>
              </div>
              <button
                type="button"
                disabled={form.portfolioCases.length >= 12}
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    portfolioCases: [
                      ...prev.portfolioCases,
                      {
                        id: `case-${Date.now()}`,
                        title: 'Proyek Baru',
                        metric: '',
                        beforeAfter: '',
                        location: '',
                        image: '',
                        description: '',
                      },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold border border-[var(--border-hairline)] rounded-[var(--radius-control)] hover:bg-[var(--bg-surface-muted)] cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Proyek
              </button>
            </div>

            <div className="space-y-4">
              {form.portfolioCases.map((item: PortfolioCaseItem, idx: number) => (
                <div
                  key={item.id || `case-${idx}`}
                  className="p-4 border border-[var(--border-hairline)] rounded-[var(--radius-control)] bg-[var(--bg-canvas)] space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--text-ink-muted)]">Proyek #{idx + 1}</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void savePortfolioCard(idx)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] disabled:opacity-60 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" /> Simpan Kartu
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            portfolioCases: prev.portfolioCases.filter((_, i) => i !== idx),
                          }))
                        }
                        className="p-2 text-[#B91C1C] hover:bg-[#FEF2F2] rounded cursor-pointer"
                        title="Hapus proyek"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={labelClass}>Judul Proyek</label>
                      <input
                        maxLength={120}
                        value={item.title}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            portfolioCases: prev.portfolioCases.map((c, i) =>
                              i === idx ? { ...c, title: e.target.value } : c
                            ),
                          }))
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Lokasi &amp; Durasi</label>
                      <input
                        maxLength={80}
                        value={item.location}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            portfolioCases: prev.portfolioCases.map((c, i) =>
                              i === idx ? { ...c, location: e.target.value } : c
                            ),
                          }))
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Metrik Utama (contoh: +6,4 HP)</label>
                      <input
                        maxLength={80}
                        value={item.metric}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            portfolioCases: prev.portfolioCases.map((c, i) =>
                              i === idx ? { ...c, metric: e.target.value } : c
                            ),
                          }))
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Detail Sebelum/Sesudah</label>
                      <input
                        maxLength={80}
                        value={item.beforeAfter}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            portfolioCases: prev.portfolioCases.map((c, i) =>
                              i === idx ? { ...c, beforeAfter: e.target.value } : c
                            ),
                          }))
                        }
                        className={inputClass}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className={labelClass}>Deskripsi Proyek</label>
                      <textarea
                        maxLength={400}
                        rows={2}
                        value={item.description}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            portfolioCases: prev.portfolioCases.map((c, i) =>
                              i === idx ? { ...c, description: e.target.value } : c
                            ),
                          }))
                        }
                        className={inputClass}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <ImageDropField
                        label="Foto Proyek (Upload / Drag & Drop)"
                        value={item.image}
                        onChange={(dataUrl) =>
                          setForm((prev) => ({
                            ...prev,
                            portfolioCases: prev.portfolioCases.map((c, i) =>
                              i === idx ? { ...c, image: dataUrl } : c
                            ),
                          }))
                        }
                      />
                    </div>
                  </div>
                </div>
              ))}
              {form.portfolioCases.length === 0 && (
                <p className="text-xs text-[var(--text-ink-muted)]">Belum ada proyek. Klik Tambah Proyek.</p>
              )}
            </div>
          </section>
        </div>
      )}
    </form>
  );
}
