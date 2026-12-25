import { useState } from 'react';
import { LogOut, Menu, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { PageRoute, SiteConfig, SiteMediaMap, WorkshopSettings } from '../lib/types';
import { getWorkshopOpenState } from '../lib/workshop';

interface NavbarProps {
  activePage: PageRoute;
  onNavigate: (page: PageRoute) => void;
  isAdmin: boolean;
  user: User | null;
  onSignOut: () => void;
  siteConfig: SiteConfig;
  siteMedia: SiteMediaMap;
  settings: WorkshopSettings;
}

function safeImageUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('/')) {
    return trimmed;
  }
  return '';
}

export function Navbar({ activePage, onNavigate, isAdmin, user, onSignOut, siteConfig, siteMedia, settings }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { header } = siteConfig;

  const navItems: { id: PageRoute; label: string }[] = [
    { id: 'beranda', label: siteConfig.navLabels.beranda },
  ];

  if (siteConfig.visiblePages.layanan) {
    navItems.push({ id: 'layanan', label: siteConfig.navLabels.layanan });
  }
  if (siteConfig.visiblePages.booking) {
    navItems.push({ id: 'booking', label: siteConfig.navLabels.booking });
  }
  if (siteConfig.visiblePages.dashboard) {
    navItems.push({ id: 'dashboard', label: siteConfig.navLabels.dashboard });
  }
  if (isAdmin) {
    navItems.push({ id: 'admin', label: 'Admin' });
  }

  const handleNav = (id: PageRoute) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  const logoSrc = siteMedia.logo?.dataUrl || safeImageUrl(header.logoUrl);
  const topBarText = header.announcementText.trim() || settings.announcement;
  const showCta = siteConfig.visiblePages.booking && header.showCtaButton;
  const openState = getWorkshopOpenState(settings);

  return (
    <header
      className={`${header.isSticky ? 'sticky top-0' : 'relative'} z-40 backdrop-blur-sm border-b border-[var(--border-hairline)]`}
      style={{ backgroundColor: 'var(--bg-header)' }}
    >
      {header.showAnnouncementBar && topBarText && (
        <div className="bg-[var(--bg-band-dark)] text-white text-xs py-2 px-5 sm:px-8 text-center border-b border-[var(--border-dark)]">
          <p className="max-w-7xl mx-auto truncate">{topBarText}</p>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-5 sm:px-8 py-2.5 flex items-center justify-between gap-6">
        <div className="inline-flex flex-col shrink-0">
          <button
            type="button"
            onClick={() => handleNav('beranda')}
            className="inline-flex items-center font-display text-2xl font-bold leading-none tracking-tight text-[var(--text-ink)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-accent)] rounded-sm"
          >
            {logoSrc ? (
              <img
                src={logoSrc}
                alt={siteConfig.brandName}
                className="h-7 w-auto max-w-[160px] object-contain block"
              />
            ) : (
              siteConfig.brandName
            )}
          </button>

          <div className="relative w-full h-[22px] mt-1">
            <button
              type="button"
              onClick={() => handleNav('beranda')}
              title={openState.detail}
              className={`absolute inset-0 w-full h-full inline-flex items-center justify-center px-1.5 text-[10px] font-bold leading-none tracking-[0.06em] uppercase text-white rounded-[var(--radius-control)] transition-opacity hover:opacity-90 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-[var(--color-brand-accent)] ${
                openState.isOpen ? 'bg-[#166534]' : 'bg-[#B91C1C]'
              }`}
            >
              {openState.label}
            </button>
          </div>
        </div>

        <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-7">
          {navItems.map((item) => {
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-0.5 border-b ${
                  active
                    ? 'text-[var(--text-ink)] border-[var(--color-brand-accent)]'
                    : 'text-[var(--text-ink-muted)] border-transparent hover:text-[var(--text-ink)] hover:border-[var(--text-ink-muted)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          {showCta && (
            <button
              type="button"
              onClick={() => handleNav('booking')}
              className="hidden md:inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-[var(--color-accent-fg)] bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] rounded-[var(--radius-control)] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--color-brand-accent)]"
            >
              {siteConfig.navLabels.ctaButton}
            </button>
          )}

          {user && (
            <button
              type="button"
              onClick={onSignOut}
              title={`Keluar (${user.email || 'akun Google'})`}
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-[var(--text-ink-muted)] hover:text-[#B91C1C] rounded-[var(--radius-control)] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-accent)]"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Tutup menu' : 'Buka menu'}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 text-[var(--text-ink)] hover:bg-[var(--bg-surface-muted)] rounded-[var(--radius-control)] transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden bg-[var(--bg-surface)] border-t border-[var(--border-hairline)] px-5 py-4 space-y-1">
          {navItems.map((item) => {
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`w-full text-left px-3 py-2.5 text-sm font-medium rounded-[var(--radius-control)] transition-colors ${
                  active
                    ? 'bg-[var(--bg-surface-muted)] text-[var(--text-ink)]'
                    : 'text-[var(--text-ink-muted)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-ink)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          {showCta && (
            <button
              type="button"
              onClick={() => handleNav('booking')}
              className="w-full mt-2 px-4 py-2.5 text-sm font-semibold text-[var(--color-accent-fg)] bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] rounded-[var(--radius-control)] transition-colors"
            >
              {siteConfig.navLabels.ctaButton}
            </button>
          )}
          {user && (
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onSignOut();
              }}
              className="w-full mt-1 inline-flex items-center gap-2 px-3 py-2.5 text-sm font-medium text-[var(--text-ink-muted)] hover:text-[#B91C1C] rounded-[var(--radius-control)] transition-colors"
            >
              <LogOut className="w-4 h-4" />
              Keluar ({user.email || 'Akun Google'})
            </button>
          )}
        </div>
      )}
    </header>
  );
}
