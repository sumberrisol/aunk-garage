/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query } from 'firebase/firestore';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { Navbar } from './components/Navbar';
import { WorkshopMapModal } from './components/WorkshopMapModal';
import { DEFAULT_SITE_CONFIG, DEFAULT_WORKSHOP_SETTINGS, SERVICE_CATALOG } from './lib/data';
import { auth, db, googleProvider, testConnection } from './lib/firebase';
import {
  checkIsAdminUser,
  fetchTestimonials,
  fetchWorkshopSettings,
  mergeSiteConfig,
  SITE_MEDIA_SLOTS,
} from './lib/firestoreService';
import type {
  OrderType,
  PageRoute,
  ServiceCatalogItem,
  SiteConfig,
  SiteMediaDoc,
  SiteMediaMap,
  SiteMediaSlot,
  TestimonialItem,
  WorkshopSettings,
} from './lib/types';
import { AdminPage } from './pages/AdminPage';
import { BookingPage } from './pages/BookingPage';
import { DashboardPage } from './pages/DashboardPage';
import { HomePage } from './pages/HomePage';
import { ServicesPage } from './pages/ServicesPage';

function parseHashRoute(): PageRoute {
  const hash = window.location.hash.replace(/^#\/?/, '').split('?')[0];
  if (hash === 'layanan' || hash === 'booking' || hash === 'dashboard' || hash === 'admin') {
    return hash;
  }
  return 'beranda';
}

function getReadableAccentFg(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.56 ? '#141413' : '#FFFFFF';
}

function darkenHex(hex: string, factor = 0.82): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * factor));
  const g = Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * factor));
  const b = Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * factor));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function AppContent() {
  const [activePage, setActivePage] = useState<PageRoute>(() => parseHashRoute());
  const [settings, setSettings] = useState<WorkshopSettings>(DEFAULT_WORKSHOP_SETTINGS);
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [siteMedia, setSiteMedia] = useState<SiteMediaMap>({});
  const [services, setServices] = useState<ServiceCatalogItem[]>(SERVICE_CATALOG);
  const [isUsingDefaultServices, setIsUsingDefaultServices] = useState(true);
  const hasEverHadCloudServicesRef = useRef(false);
  const [testimonials, setTestimonials] = useState<TestimonialItem[]>([]);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const [bookingServiceId, setBookingServiceId] = useState<string | undefined>(undefined);
  const [bookingOrderType, setBookingOrderType] = useState<OrderType | undefined>(undefined);
  const [dashboardTrackingCode, setDashboardTrackingCode] = useState<string | undefined>(undefined);
  const [adminInitialTab, setAdminInitialTab] = useState<'orders' | 'services' | 'testimonials' | 'vouchers' | 'site_config' | 'integrations' | 'team' | 'settings'>('orders');
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    testConnection();
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        const adminFlag = await checkIsAdminUser(
          nextUser.uid,
          nextUser.email,
          nextUser.emailVerified
        );
        setIsAdmin(adminFlag);
      } else {
        setIsAdmin(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'workshop_settings', 'main'),
      (snap) => {
        if (snap.exists()) {
          setSettings(snap.data() as WorkshopSettings);
        }
      },
      () => {
        // Fallback silently to defaults if not seeded yet
      }
    );
    return unsub;
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'site_config', 'main'),
      (snap) => {
        if (snap.exists()) {
          setSiteConfig(mergeSiteConfig(snap.data() as Partial<SiteConfig>));
        }
      },
      () => {
        // Fallback silently to DEFAULT_SITE_CONFIG
      }
    );
    return unsub;
  }, []);

  // Real-time listeners for the 6 bounded uploaded image slots (public get only, no list)
  useEffect(() => {
    const unsubs = SITE_MEDIA_SLOTS.map((slot) =>
      onSnapshot(
        doc(db, 'site_media', slot),
        (snap) => {
          setSiteMedia((prev) => {
            if (snap.exists()) {
              return { ...prev, [slot]: snap.data() as SiteMediaDoc };
            }
            if (!(slot in prev)) return prev;
            const next = { ...prev };
            delete next[slot];
            return next;
          });
        },
        () => {
          // Ignore missing optional media slots
        }
      )
    );
    return () => {
      unsubs.forEach((u) => u());
    };
  }, []);

  // Real-time workshop services catalog (falls back to default catalog until admin saves/seeds)
  useEffect(() => {
    const q = query(collection(db, 'services'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (snap.empty) {
          if (hasEverHadCloudServicesRef.current) {
            setServices([]);
            setIsUsingDefaultServices(false);
          } else {
            setServices(SERVICE_CATALOG);
            setIsUsingDefaultServices(true);
          }
          return;
        }
        hasEverHadCloudServicesRef.current = true;
        setIsUsingDefaultServices(false);
        const list = snap.docs
          .map((d) => d.data() as ServiceCatalogItem)
          .sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99) || a.name.localeCompare(b.name));
        setServices(list);
      },
      () => {
        if (!hasEverHadCloudServicesRef.current) {
          setServices(SERVICE_CATALOG);
          setIsUsingDefaultServices(true);
        }
      }
    );
    return unsub;
  }, []);

  // Apply live theme preset, corner style, custom accent color, and document title
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', siteConfig.themePreset);
    root.setAttribute('data-corners', siteConfig.cornerStyle);

    const accent = siteConfig.customAccentHex.trim();
    if (/^#[0-9A-Fa-f]{6}$/.test(accent)) {
      root.style.setProperty('--color-brand-accent', accent);
      root.style.setProperty('--color-brand-accent-hover', darkenHex(accent));
      root.style.setProperty('--color-accent-fg', getReadableAccentFg(accent));
    } else {
      root.style.removeProperty('--color-brand-accent');
      root.style.removeProperty('--color-brand-accent-hover');
      root.style.removeProperty('--color-accent-fg');
    }

    document.title = `${siteConfig.brandName}${siteConfig.titleTagline ? ` ${siteConfig.titleTagline}` : ''}`;
  }, [siteConfig]);

  const refreshSettings = useCallback(async () => {
    const s = await fetchWorkshopSettings();
    if (s) setSettings(s);
  }, []);

  const refreshTestimonials = useCallback(async () => {
    const list = await fetchTestimonials();
    setTestimonials(list);
  }, []);

  useEffect(() => {
    refreshTestimonials();
  }, [refreshTestimonials]);

  useEffect(() => {
    const handleHashChange = () => {
      setActivePage(parseHashRoute());
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const handleNavigate = useCallback(
    (
      page: PageRoute,
      opts?: { serviceId?: string; orderType?: OrderType; trackingCode?: string }
    ) => {
      if (opts?.serviceId !== undefined) setBookingServiceId(opts.serviceId);
      if (opts?.orderType !== undefined) setBookingOrderType(opts.orderType);
      if (opts?.trackingCode !== undefined) setDashboardTrackingCode(opts.trackingCode);

      setActivePage(page);
      window.location.hash = page === 'beranda' ? '' : `#/${page}`;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const handleSignIn = useCallback(async (): Promise<User | null> => {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      return result.user;
    } catch (error) {
      console.error('Sign in failed:', error);
      return null;
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOut(auth);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <Navbar
        activePage={activePage}
        onNavigate={handleNavigate}
        isAdmin={isAdmin}
        user={user}
        onSignOut={handleSignOut}
        siteConfig={siteConfig}
        siteMedia={siteMedia}
        settings={settings}
      />

      <main className="flex-1">
        {activePage === 'beranda' && (
          <HomePage
            settings={settings}
            siteConfig={siteConfig}
            siteMedia={siteMedia}
            services={services}
            testimonials={testimonials}
            onRefreshTestimonials={refreshTestimonials}
            onNavigate={handleNavigate}
            onOpenMap={() => setMapModalOpen(true)}
            user={user}
            onSignIn={handleSignIn}
          />
        )}

        {activePage === 'layanan' && (
          <ServicesPage
            settings={settings}
            siteConfig={siteConfig}
            services={services}
            isAdmin={isAdmin}
            adminUid={user?.uid}
            isUsingDefaultServices={isUsingDefaultServices}
            onOpenAdminServices={() => {
              setAdminInitialTab('services');
              handleNavigate('admin');
            }}
            onNavigate={handleNavigate}
          />
        )}

        {activePage === 'booking' && (
          <BookingPage
            settings={settings}
            services={services}
            user={user}
            onSignIn={handleSignIn}
            initialServiceId={bookingServiceId}
            initialOrderType={bookingOrderType}
            onNavigate={handleNavigate}
          />
        )}

        {activePage === 'dashboard' && (
          <DashboardPage
            settings={settings}
            user={user}
            authReady={authReady}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            initialTrackingCode={dashboardTrackingCode}
            onNavigate={handleNavigate}
          />
        )}

        {activePage === 'admin' && (
          <AdminPage
            settings={settings}
            siteConfig={siteConfig}
            siteMedia={siteMedia}
            user={user}
            authReady={authReady}
            isAdmin={isAdmin}
            initialTab={adminInitialTab}
            onInitialTabHandled={() => setAdminInitialTab('orders')}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            onSettingsUpdated={refreshSettings}
            onSiteConfigUpdated={(next) => setSiteConfig(mergeSiteConfig(next))}
            onMediaUploaded={(docItem: SiteMediaDoc) =>
              setSiteMedia((prev) => ({ ...prev, [docItem.id]: docItem }))
            }
            onMediaDeleted={(slot: SiteMediaSlot) =>
              setSiteMedia((prev) => {
                const next = { ...prev };
                delete next[slot];
                return next;
              })
            }
            onTestimonialsUpdated={refreshTestimonials}
          />
        )}
      </main>

      <Footer
        settings={settings}
        onNavigate={handleNavigate}
        onOpenMap={() => setMapModalOpen(true)}
        isAdmin={isAdmin}
        siteConfig={siteConfig}
      />

      <WorkshopMapModal
        open={mapModalOpen}
        brandName={siteConfig.brandName}
        settings={settings}
        onClose={() => setMapModalOpen(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
