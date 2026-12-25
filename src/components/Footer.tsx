import { MapPin } from 'lucide-react';
import type { PageRoute, SiteConfig, WorkshopSettings } from '../lib/types';
import { sanitizePhoneForWa } from '../lib/workshop';

interface FooterProps {
  settings: WorkshopSettings;
  onNavigate: (page: PageRoute) => void;
  onOpenMap: () => void;
  isAdmin: boolean;
  siteConfig: SiteConfig;
}

function safeExternalUrl(url: string): string {
  const trimmed = url.trim();
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  return '';
}

export function Footer({ settings, onNavigate, onOpenMap, isAdmin, siteConfig }: FooterProps) {
  const { footer } = siteConfig;
  const waHref = `https://wa.me/${sanitizePhoneForWa(settings.whatsappNumber)}?text=${encodeURIComponent(
    `Halo ${siteConfig.brandName}, saya ingin konsultasi jadwal tuning atau pengiriman luar kota.`
  )}`;

  const socialLinks = [
    { label: 'Instagram', url: safeExternalUrl(footer.instagramUrl) },
    { label: 'TikTok', url: safeExternalUrl(footer.tiktokUrl) },
    { label: 'YouTube', url: safeExternalUrl(footer.youtubeUrl) },
  ].filter((item) => item.url !== '');

  const copyrightLine =
    footer.copyrightText.trim() ||
    `© ${new Date().getFullYear()} ${siteConfig.brandName}. Seluruh hak cipta dilindungi.`;

  return (
    <footer className="bg-[var(--bg-band-dark)] text-[#E6E5DF] border-t border-[var(--border-dark)]">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-[var(--border-dark)]">
          <div className="md:col-span-5 space-y-3">
            <p className="font-display text-3xl font-bold tracking-tight text-white">
              {siteConfig.brandName}
            </p>
            {footer.description && (
              <p className="text-sm text-[#A8A7A0] max-w-sm leading-relaxed">
                {footer.description}
              </p>
            )}
            {socialLinks.length > 0 && (
              <div className="flex flex-wrap items-center gap-4 pt-2">
                {socialLinks.map((social) => (
                  <a
                    key={social.label}
                    href={social.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold text-[#D4D3CC] hover:text-white underline underline-offset-4 transition-colors"
                  >
                    {social.label}
                  </a>
                ))}
              </div>
            )}
          </div>

          <div className="md:col-span-3 space-y-3">
            <p className="text-xs font-semibold text-[#A8A7A0]">{footer.pagesHeading}</p>
            <div className="flex flex-col items-start gap-2 text-sm">
              <button
                type="button"
                onClick={() => onNavigate('beranda')}
                className="hover:text-white transition-colors cursor-pointer"
              >
                {siteConfig.navLabels.beranda}
              </button>
              {siteConfig.visiblePages.layanan && (
                <button
                  type="button"
                  onClick={() => onNavigate('layanan')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  {siteConfig.navLabels.layanan}
                </button>
              )}
              {siteConfig.visiblePages.booking && (
                <button
                  type="button"
                  onClick={() => onNavigate('booking')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  {siteConfig.navLabels.booking}
                </button>
              )}
              {siteConfig.visiblePages.dashboard && (
                <button
                  type="button"
                  onClick={() => onNavigate('dashboard')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  {siteConfig.navLabels.dashboard}
                </button>
              )}
              {(footer.showAdminLink || isAdmin) && (
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  {isAdmin ? 'Panel Bengkel (Admin)' : 'Masuk Staff Bengkel'}
                </button>
              )}
            </div>
          </div>

          <div className="md:col-span-4 space-y-3">
            <p className="text-xs font-semibold text-[#A8A7A0]">{footer.contactHeading}</p>
            <div className="space-y-1.5 text-sm text-[#D4D3CC]">
              <button
                type="button"
                onClick={onOpenMap}
                className="text-left hover:text-white underline underline-offset-4 decoration-white/30 hover:decoration-white transition-colors cursor-pointer space-y-0.5"
              >
                <span className="block">{settings.address}</span>
                <span className="block">{settings.city}</span>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-brand-accent-on-dark)] pt-1">
                  <MapPin className="w-3.5 h-3.5" />
                  Buka Peta Google Maps
                </span>
              </button>
              <p className="font-mono-num pt-1 text-[#A8A7A0]">
                {settings.openDays} · {settings.openTime}–{settings.closeTime} WIB
              </p>
              <div className="pt-2">
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center text-sm font-medium text-[var(--color-brand-accent-on-dark)] hover:text-white underline underline-offset-4 transition-colors"
                >
                  {footer.waLinkLabel} (+{settings.whatsappNumber})
                </a>
              </div>
            </div>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[#8E8D86]">
          <p>{copyrightLine}</p>
          {footer.bottomTagline && <p>{footer.bottomTagline}</p>}
        </div>
      </div>
    </footer>
  );
}
