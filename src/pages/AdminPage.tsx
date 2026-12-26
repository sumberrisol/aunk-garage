import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query } from 'firebase/firestore';
import { Calendar, ExternalLink, LogOut, MapPin, MessageSquareQuote, Palette, Settings, Ticket, Truck, Users, Wrench } from 'lucide-react';
import { AdminIntegrationsPanel } from '../components/AdminIntegrationsPanel';
import { AdminServicesPanel } from '../components/AdminServicesPanel';
import { AdminSiteConfigPanel } from '../components/AdminSiteConfigPanel';
import { AdminTeamPanel } from '../components/AdminTeamPanel';
import { AdminTestimonialsPanel } from '../components/AdminTestimonialsPanel';
import { AdminVouchersPanel } from '../components/AdminVouchersPanel';
import { WorkshopMapModal } from '../components/WorkshopMapModal';
import { COURIER_OPTIONS, ORDER_STATUS_META } from '../lib/data';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  adminUpdateOrderStatus,
  DEFAULT_INTEGRATION_CONFIG,
  saveIntegrationConfig,
  saveOrderCalendarLink,
  saveWorkshopSettings,
  seedDefaultTestimonials,
} from '../lib/firestoreService';
import {
  buildCalendarEventPayload,
  createCalendarEvent,
  isSafeHttpsUrl,
  updateCalendarEvent,
  WorkspaceApiError,
} from '../lib/googleWorkspace';
import {
  clearWorkspaceAccessToken,
  getWorkspaceAccessToken,
  subscribeWorkspaceToken,
} from '../lib/workspaceAuth';
import type {
  IntegrationConfig,
  OrderRecord,
  OrderStatus,
  SiteConfig,
  SiteMediaDoc,
  SiteMediaMap,
  SiteMediaSlot,
  WorkshopSettings,
} from '../lib/types';
import {
  buildAdminToCustomerWaUrl,
  formatShortDate,
  formatTimestamp,
  getStatusToneClass,
  getWorkshopHolidayState,
  getWorkshopOpenState,
} from '../lib/workshop';

interface AdminPageProps {
  settings: WorkshopSettings;
  siteConfig: SiteConfig;
  siteMedia: SiteMediaMap;
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  initialTab?: 'orders' | 'services' | 'testimonials' | 'vouchers' | 'site_config' | 'integrations' | 'team' | 'settings';
  onInitialTabHandled?: () => void;
  onSignIn: () => Promise<User | null>;
  onSignOut: () => void;
  onSettingsUpdated: () => void;
  onSiteConfigUpdated: (nextConfig: SiteConfig) => void;
  onMediaUploaded: (docItem: SiteMediaDoc) => void;
  onMediaDeleted: (slot: SiteMediaSlot) => void;
  onTestimonialsUpdated: () => void;
}

const ALL_STATUSES: OrderStatus[] = [
  'menunggu_konfirmasi',
  'terjadwal',
  'menunggu_pengiriman',
  'paket_dikirim',
  'paket_diterima',
  'inspeksi_awal',
  'proses_pengerjaan',
  'uji_dyno_qc',
  'siap_diambil',
  'siap_kirim_balik',
  'dikirim_balik',
  'selesai',
  'dibatalkan',
];

export function AdminPage({
  settings,
  siteConfig,
  siteMedia,
  user,
  authReady,
  isAdmin,
  initialTab,
  onInitialTabHandled,
  onSignIn,
  onSignOut,
  onSettingsUpdated,
  onSiteConfigUpdated,
  onMediaUploaded,
  onMediaDeleted,
  onTestimonialsUpdated,
}: AdminPageProps) {
  const [tab, setTab] = useState<'orders' | 'services' | 'testimonials' | 'vouchers' | 'site_config' | 'integrations' | 'team' | 'settings'>(initialTab || 'orders');

  useEffect(() => {
    if (initialTab && initialTab !== 'orders') {
      setTab(initialTab);
      onInitialTabHandled?.();
    }
  }, [initialTab, onInitialTabHandled]);
  const [filterType, setFilterType] = useState<'all' | 'onsite' | 'out_of_town'>('all');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [selectedId, setSelectedId] = useState('');

  // Order edit form
  const [status, setStatus] = useState<OrderStatus>('menunggu_konfirmasi');
  const [mechanicNote, setMechanicNote] = useState('');
  const [estimatedDone, setEstimatedDone] = useState('');
  const [shippingInStatus, setShippingInStatus] = useState('');
  const [courierOut, setCourierOut] = useState(COURIER_OPTIONS[0]);
  const [resiOut, setResiOut] = useState('');
  const [shippingOutStatus, setShippingOutStatus] = useState('');
  const [savingOrder, setSavingOrder] = useState(false);
  const [orderFeedback, setOrderFeedback] = useState('');

  // Settings form
  const [settingsForm, setSettingsForm] = useState<WorkshopSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsFeedback, setSettingsFeedback] = useState('');
  const [settingsFeedbackIsErr, setSettingsFeedbackIsErr] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [previewMapOpen, setPreviewMapOpen] = useState(false);

  // Google Calendar & Sheets integration state
  const [integrationConfig, setIntegrationConfig] = useState<IntegrationConfig>(DEFAULT_INTEGRATION_CONFIG);
  const [workspaceConnected, setWorkspaceConnected] = useState(false);
  const [syncingSingleOrderId, setSyncingSingleOrderId] = useState<string | null>(null);
  const [calendarConfirmOrder, setCalendarConfirmOrder] = useState<OrderRecord | null>(null);
  const autoSyncingIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setSettingsForm(settings);
  }, [settings]);

  // Listen to all orders for admin
  useEffect(() => {
    if (!authReady || !user || !isAdmin) {
      setOrders([]);
      return;
    }
    const q = query(collection(db, 'orders'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) }))
          .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
        setOrders(list);
        setSelectedId((prev) =>
          prev && list.some((o) => o.id === prev) ? prev : list[0]?.id || ''
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
    );
    return unsub;
  }, [authReady, user, isAdmin]);

  // Listen to admin-only integration config
  useEffect(() => {
    if (!authReady || !user || !isAdmin) {
      setIntegrationConfig(DEFAULT_INTEGRATION_CONFIG);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'integration_config', 'main'),
      (snap) => {
        if (snap.exists()) {
          setIntegrationConfig({
            ...DEFAULT_INTEGRATION_CONFIG,
            ...(snap.data() as Partial<IntegrationConfig>),
          });
        }
      },
      () => {
        // Ignore missing config doc until admin saves once
      }
    );
    return unsub;
  }, [authReady, user, isAdmin]);

  // Track in-memory Google Workspace access token
  useEffect(() => {
    return subscribeWorkspaceToken((connected) => {
      setWorkspaceConnected(connected);
    });
  }, []);

  // Auto-push brand-new unsynced onsite bookings to Google Calendar while connected & opted-in
  useEffect(() => {
    if (!isAdmin || !user || !workspaceConnected || !integrationConfig.autoSyncCalendar) {
      return;
    }
    const token = getWorkspaceAccessToken();
    if (!token) return;

    const candidates = orders.filter(
      (o) =>
        o.orderType === 'onsite' &&
        /^\d{4}-\d{2}-\d{2}$/.test(o.scheduledDate || '') &&
        o.status !== 'dibatalkan' &&
        !o.calendarEventId &&
        !autoSyncingIdsRef.current.has(o.id)
    );
    if (candidates.length === 0) return;

    let cancelled = false;
    (async () => {
      let syncedAny = false;
      for (const ord of candidates) {
        if (cancelled) break;
        autoSyncingIdsRef.current.add(ord.id);
        try {
          const payload = buildCalendarEventPayload(ord, settings, {
            inviteBothAdmins: integrationConfig.inviteBothAdmins,
            organizerEmail: user.email,
          });
          const res = await createCalendarEvent(
            token,
            integrationConfig.calendarId || 'primary',
            payload,
            integrationConfig.inviteBothAdmins ? 'all' : 'none'
          );
          await saveOrderCalendarLink({
            orderId: ord.id,
            calendarEventId: res.id,
            calendarEventLink: res.htmlLink,
          });
          syncedAny = true;
        } catch (err) {
          autoSyncingIdsRef.current.delete(ord.id);
          if (err instanceof WorkspaceApiError && err.status === 401) {
            clearWorkspaceAccessToken();
            break;
          }
          console.error('Auto Calendar sync error:', err);
        }
      }
      if (syncedAny && !cancelled) {
        saveIntegrationConfig(integrationConfig, user.uid, { stampCalendarSync: true }).catch(() => undefined);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    isAdmin,
    user,
    workspaceConnected,
    orders,
    settings,
    integrationConfig,
  ]);

  const selectedOrder = orders.find((o) => o.id === selectedId) || null;

  useEffect(() => {
    if (selectedOrder) {
      setStatus(selectedOrder.status);
      setMechanicNote(selectedOrder.mechanicNote || '');
      setEstimatedDone(selectedOrder.estimatedDone || '');
      setShippingInStatus(selectedOrder.shippingInStatus || '');
      setCourierOut(selectedOrder.courierOut || COURIER_OPTIONS[0]);
      setResiOut(selectedOrder.resiOut || '');
      setShippingOutStatus(selectedOrder.shippingOutStatus || '');
      setOrderFeedback('');
    }
  }, [selectedOrder?.id]);

  if (!user) {
    return (
      <div className="bg-[#F6F6F4] min-h-[calc(100vh-4rem)] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E0DFD9] rounded-lg p-8 space-y-5">
          <h1 className="font-display text-3xl font-bold text-[#141413]">Panel Pengelola Bengkel</h1>
          <p className="text-sm text-[#52524E] leading-relaxed">
            Masuk dengan akun Google admin bengkel untuk mengelola status buka/tutup, memperbarui progres pengerjaan, dan menginput nomor resi pengiriman balik pelanggan.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="w-full px-5 py-3 text-sm font-semibold bg-[#141413] hover:bg-[#C2410C] text-white rounded-md transition-colors cursor-pointer"
          >
            Masuk sebagai Admin
          </button>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="bg-[#F6F6F4] min-h-[calc(100vh-4rem)] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E0DFD9] rounded-lg p-8 space-y-4">
          <h1 className="text-xl font-bold text-[#141413]">Akses Terbatas</h1>
          <p className="text-sm text-[#52524E] leading-relaxed">
            Akun <strong>{user.email}</strong> terdaftar sebagai akun Pelanggan. Panel ini hanya dapat diakses oleh akun Pemilik Utama dan Co-Admin yang terdaftar.
          </p>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border border-[#E0DFD9] hover:border-[#141413] rounded-md cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Ganti Akun
          </button>
        </div>
      </div>
    );
  }

  const filteredOrders =
    filterType === 'all' ? orders : orders.filter((o) => o.orderType === filterType);

  const openState = getWorkshopOpenState(settingsForm);

  const handleSaveOrderUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setSavingOrder(true);
    setOrderFeedback('');
    try {
      await adminUpdateOrderStatus({
        order: selectedOrder,
        status,
        mechanicNote,
        estimatedDone,
        shippingInStatus,
        courierOut: resiOut.trim() ? courierOut : '',
        resiOut: resiOut.trim().toUpperCase(),
        shippingOutStatus: resiOut.trim()
          ? shippingOutStatus.trim() || `Dikirim balik via ${courierOut}`
          : shippingOutStatus.trim(),
      });
      setOrderFeedback('Progres & notifikasi real-time pelanggan berhasil dikirim.');
    } catch (err) {
      console.error(err);
      setOrderFeedback('Gagal menyimpan perubahan order.');
    } finally {
      setSavingOrder(false);
    }
  };

  const handleSyncSingleOrderCalendar = async (order: OrderRecord) => {
    const token = getWorkspaceAccessToken();
    if (!token) {
      setTab('integrations');
      setOrderFeedback('Hubungkan Google Calendar terlebih dahulu di tab Calendar & Sheets.');
      return;
    }
    setSyncingSingleOrderId(order.id);
    setOrderFeedback('');
    try {
      const payload = buildCalendarEventPayload(order, settings, {
        inviteBothAdmins: integrationConfig.inviteBothAdmins,
        organizerEmail: user.email,
      });
      const calId = integrationConfig.calendarId || 'primary';
      const sendUpdates = integrationConfig.inviteBothAdmins ? 'all' : 'none';
      const res = order.calendarEventId
        ? await updateCalendarEvent(token, calId, order.calendarEventId, payload, sendUpdates)
        : await createCalendarEvent(token, calId, payload, sendUpdates);
      await saveOrderCalendarLink({
        orderId: order.id,
        calendarEventId: res.id,
        calendarEventLink: res.htmlLink || order.calendarEventLink || '',
      });
      setOrderFeedback(
        order.calendarEventId
          ? 'Jadwal order berhasil diperbarui di Google Calendar.'
          : 'Jadwal order berhasil ditambahkan ke Google Calendar dengan pengingat HP.'
      );
    } catch (err) {
      if (err instanceof WorkspaceApiError && err.status === 401) {
        clearWorkspaceAccessToken();
      }
      setOrderFeedback(
        err instanceof Error ? err.message : 'Gagal menyinkronkan jadwal ke Google Calendar.'
      );
    } finally {
      setSyncingSingleOrderId(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsFeedback('');
    setSettingsFeedbackIsErr(false);
    try {
      await saveWorkshopSettings(settingsForm, user.uid);
      onSettingsUpdated();
      setSettingsFeedback('Pengaturan operasional, jadwal libur & koordinat peta berhasil disimpan.');
    } catch (err) {
      console.error(err);
      setSettingsFeedbackIsErr(true);
      setSettingsFeedback(
        err instanceof Error && err.message
          ? err.message
          : 'Gagal menyimpan pengaturan. Pastikan format jam HH:MM, nomor WA hanya angka, dan koordinat valid.'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    setSettingsFeedback('');
    setSettingsFeedbackIsErr(false);
    try {
      await seedDefaultTestimonials(user.uid);
      onTestimonialsUpdated();
      setSettingsFeedback('4 testimoni contoh berhasil dimuat ke Firestore tanpa mengubah pengaturan bengkel.');
    } catch (err) {
      console.error(err);
      setSettingsFeedbackIsErr(true);
      setSettingsFeedback('Gagal memuat testimoni contoh.');
    } finally {
      setSeeding(false);
    }
  };

  const outOfTownActiveCount = orders.filter(
    (o) => o.orderType === 'out_of_town' && !['selesai', 'dibatalkan'].includes(o.status)
  ).length;
  const activeCount = orders.filter((o) => !['selesai', 'dibatalkan'].includes(o.status)).length;

  return (
    <div className="bg-[var(--bg-canvas)] text-[var(--text-ink)] min-h-[calc(100vh-4rem)]">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 py-10 space-y-8">
        {/* Admin Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-6">
          <div>
            <p className="text-xs font-semibold text-[var(--color-brand-accent)]">Panel Bengkel</p>
            <h1 className="font-display text-4xl font-bold tracking-tight text-[var(--text-ink)]">
              Kelola Order, Resi & Status Bengkel
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2 p-1 bg-[var(--bg-surface-muted)] rounded-[var(--radius-card)] self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setTab('orders')}
              className={`px-4 py-2 text-xs font-semibold rounded-[var(--radius-control)] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'orders' ? 'bg-[var(--bg-surface)] text-[var(--text-ink)] shadow-sm' : 'text-[var(--text-ink-muted)]'
              }`}
            >
              Daftar Order ({orders.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('services')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-[var(--radius-control)] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'services' ? 'bg-[var(--bg-surface)] text-[var(--text-ink)] shadow-sm' : 'text-[var(--text-ink-muted)]'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              Layanan
            </button>
            <button
              type="button"
              onClick={() => setTab('testimonials')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-[var(--radius-control)] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'testimonials' ? 'bg-[var(--bg-surface)] text-[var(--text-ink)] shadow-sm' : 'text-[var(--text-ink-muted)]'
              }`}
            >
              <MessageSquareQuote className="w-3.5 h-3.5" />
              Testimoni
            </button>
            <button
              type="button"
              onClick={() => setTab('vouchers')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-[var(--radius-control)] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'vouchers' ? 'bg-[var(--bg-surface)] text-[var(--text-ink)] shadow-sm' : 'text-[var(--text-ink-muted)]'
              }`}
            >
              <Ticket className="w-3.5 h-3.5" />
              Voucher Promo
            </button>
            <button
              type="button"
              onClick={() => setTab('site_config')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-[var(--radius-control)] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'site_config' ? 'bg-[var(--bg-surface)] text-[var(--text-ink)] shadow-sm' : 'text-[var(--text-ink-muted)]'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
              Konten & Tema
            </button>
            <button
              type="button"
              onClick={() => setTab('integrations')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-[var(--radius-control)] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'integrations' ? 'bg-[var(--bg-surface)] text-[var(--text-ink)] shadow-sm' : 'text-[var(--text-ink-muted)]'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              Calendar & Sheets
            </button>
            <button
              type="button"
              onClick={() => setTab('team')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-[var(--radius-control)] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'team' ? 'bg-[var(--bg-surface)] text-[var(--text-ink)] shadow-sm' : 'text-[var(--text-ink-muted)]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Tim Admin
            </button>
            <button
              type="button"
              onClick={() => setTab('settings')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-[var(--radius-control)] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'settings' ? 'bg-[var(--bg-surface)] text-[var(--text-ink)] shadow-sm' : 'text-[var(--text-ink-muted)]'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              Status & Jam Bengkel
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-5">
            <p className="text-xs text-[var(--text-ink-muted)]">Status Halaman Depan</p>
            <p
              className="text-lg font-bold mt-1"
              style={{ color: openState.isOpen ? 'var(--color-status-open)' : 'var(--color-status-closed)' }}
            >
              {openState.label}
            </p>
            {openState.isHoliday && (
              <p className="text-[11px] text-[var(--text-ink-muted)] mt-0.5 line-clamp-2">
                {openState.detail}
              </p>
            )}
          </div>
          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-5">
            <p className="text-xs text-[var(--text-ink-muted)]">Order Aktif</p>
            <p className="text-2xl font-bold font-mono-num text-[var(--text-ink)] mt-0.5">{activeCount}</p>
          </div>
          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-5">
            <p className="text-xs text-[var(--text-ink-muted)]">Luar Kota Aktif</p>
            <p className="text-2xl font-bold font-mono-num text-[var(--color-brand-accent)] mt-0.5">{outOfTownActiveCount}</p>
          </div>
          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-5">
            <p className="text-xs text-[var(--text-ink-muted)]">Total Order</p>
            <p className="text-2xl font-bold font-mono-num text-[var(--text-ink)] mt-0.5">{orders.length}</p>
          </div>
        </div>

        {tab === 'orders' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Order list */}
            <div className="lg:col-span-5 bg-white border border-[#E0DFD9] rounded-lg p-4 space-y-4">
              <div className="flex items-center gap-1 p-1 bg-[#F6F6F4] rounded-md">
                {[
                  { id: 'all', label: 'Semua' },
                  { id: 'onsite', label: 'Di Tempat' },
                  { id: 'out_of_town', label: 'Luar Kota' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFilterType(opt.id as 'all' | 'onsite' | 'out_of_town')}
                    className={`flex-1 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                      filterType === opt.id ? 'bg-white text-[#141413] shadow-sm' : 'text-[#52524E]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {filteredOrders.length === 0 ? (
                <p className="text-sm text-[#52524E] p-4 text-center">Belum ada order pada kategori ini.</p>
              ) : (
                <div className="divide-y divide-[#EFEFEB] max-h-[640px] overflow-y-auto">
                  {filteredOrders.map((order) => (
                    <button
                      key={order.id}
                      type="button"
                      onClick={() => setSelectedId(order.id)}
                      className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                        selectedId === order.id ? 'bg-[#FFF7ED]/80' : 'hover:bg-[#F6F6F4]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-num text-xs font-bold text-[#141413]">
                          {order.bookingCode}
                        </span>
                        <span className={`text-xs font-semibold ${getStatusToneClass(order.status)}`}>
                          {ORDER_STATUS_META[order.status].shortLabel}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-[#141413] mt-1">{order.motorModel}</p>
                      <p className="text-xs text-[#52524E]">
                        {order.customerName} · {order.orderType === 'out_of_town' ? `Luar Kota (${order.customerCity || '-'})` : 'Di Tempat'}
                      </p>
                      {order.orderType === 'out_of_town' && (
                        <p className="text-xs font-mono-num text-[#787770] mt-1">
                          Resi masuk: {order.resiIn || 'Belum ada'}
                        </p>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Selected Order Editor */}
            <div className="lg:col-span-7 bg-white border border-[#E0DFD9] rounded-lg p-6 sm:p-8 space-y-6">
              {!selectedOrder ? (
                <p className="text-sm text-[#52524E]">Pilih salah satu order di sebelah kiri untuk memperbarui status atau resi.</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EFEFEB] pb-5">
                    <div className="space-y-1">
                      <p className="font-mono-num text-xs text-[#52524E]">
                        {selectedOrder.bookingCode} · Masuk {formatTimestamp(selectedOrder.createdAt)}
                      </p>
                      <h2 className="text-2xl font-bold text-[#141413]">{selectedOrder.motorModel}</h2>
                      <p className="text-sm text-[#52524E]">
                        {selectedOrder.serviceName} · {selectedOrder.servicePriceLabel}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {selectedOrder.orderType === 'onsite' && /^\d{4}-\d{2}-\d{2}$/.test(selectedOrder.scheduledDate || '') && (
                        <>
                          {isSafeHttpsUrl(selectedOrder.calendarEventLink) && (
                            <a
                              href={selectedOrder.calendarEventLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-[#E0DFD9] hover:border-[#141413] text-[#141413] rounded-md transition-colors whitespace-nowrap"
                            >
                              Buka Calendar
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={syncingSingleOrderId === selectedOrder.id}
                            onClick={() => {
                              if (!workspaceConnected) {
                                setTab('integrations');
                                return;
                              }
                              setCalendarConfirmOrder(selectedOrder);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-[#C2410C]/40 bg-[#FFF7ED] hover:bg-[#FFEDD5] text-[#9A3412] rounded-md transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                          >
                            <Calendar className="w-3.5 h-3.5" />
                            {syncingSingleOrderId === selectedOrder.id
                              ? 'Menyinkronkan...'
                              : selectedOrder.calendarEventId
                              ? 'Update Calendar'
                              : 'Simpan ke Calendar'}
                          </button>
                        </>
                      )}
                      <a
                        href={buildAdminToCustomerWaUrl(selectedOrder)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#166534] hover:bg-[#14532D] text-white rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        Kirim Update WA
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>

                  {/* Customer PII info (visible only to admin) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-[#F6F6F4] border border-[#E0DFD9] rounded-md p-4">
                    <div>
                      <p className="text-[#52524E]">Pelanggan</p>
                      <p className="font-semibold text-[#141413] mt-0.5">{selectedOrder.customerName}</p>
                      <p className="font-mono-num text-[#52524E]">{selectedOrder.customerPhone}</p>
                    </div>
                    <div>
                      <p className="text-[#52524E]">
                        {selectedOrder.orderType === 'out_of_town' ? 'Alamat Kirim Balik' : 'Jadwal Booking'}
                      </p>
                      {selectedOrder.orderType === 'out_of_town' ? (
                        <p className="text-[#141413] mt-0.5">
                          {selectedOrder.customerAddress}, {selectedOrder.customerCity}
                        </p>
                      ) : (
                        <p className="font-semibold text-[#141413] mt-0.5">
                          {formatShortDate(selectedOrder.scheduledDate)} · {selectedOrder.scheduledTime} WIB
                        </p>
                      )}
                    </div>
                    {selectedOrder.voucherCode && (
                      <div className="sm:col-span-2 pt-2 border-t border-[#E0DFD9]">
                        <p className="text-[#52524E]">Voucher Potongan Harga</p>
                        <p className="font-mono-num font-semibold text-[#166534] mt-0.5">
                          {selectedOrder.voucherCode}
                          {selectedOrder.discountLabel ? ` · ${selectedOrder.discountLabel}` : ''}
                        </p>
                      </div>
                    )}
                    {selectedOrder.notes && (
                      <div className="sm:col-span-2 pt-2 border-t border-[#E0DFD9]">
                        <p className="text-[#52524E]">Catatan Pelanggan</p>
                        <p className="text-[#141413] mt-0.5">{selectedOrder.notes}</p>
                      </div>
                    )}
                  </div>

                  <form onSubmit={handleSaveOrderUpdate} className="space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-[#52524E] mb-1.5">Status Pengerjaan</label>
                        <select
                          value={status}
                          onChange={(e) => setStatus(e.target.value as OrderStatus)}
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E0DFD9] rounded-md"
                        >
                          {ALL_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {ORDER_STATUS_META[s].label} ({ORDER_STATUS_META[s].progress}%)
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#52524E] mb-1.5">Estimasi Selesai</label>
                        <input
                          maxLength={40}
                          value={estimatedDone}
                          onChange={(e) => setEstimatedDone(e.target.value)}
                          placeholder="Contoh: 25 Des 2026"
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E0DFD9] rounded-md"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#52524E] mb-1.5">
                        Catatan Mekanik (tampil & dikirim sebagai notifikasi real-time ke pelanggan)
                      </label>
                      <textarea
                        rows={3}
                        maxLength={400}
                        value={mechanicNote}
                        onChange={(e) => setMechanicNote(e.target.value)}
                        placeholder="Contoh: AFR sudah disetel di 12,8. Lolos dyno test di 47,6 HP, lanjut packing."
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E0DFD9] rounded-md"
                      />
                    </div>

                    {selectedOrder.orderType === 'out_of_town' && (
                      <div className="space-y-4 pt-4 border-t border-[#EFEFEB]">
                        <div className="flex items-center gap-2 text-sm font-bold text-[#141413]">
                          <Truck className="w-4 h-4 text-[#C2410C]" />
                          Pelacakan Paket Masuk & Resi Kirim Balik
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#52524E] mb-1">
                            Posisi Paket Masuk ({selectedOrder.courierIn || 'Ekspedisi'} · Resi: {selectedOrder.resiIn || 'belum ada'})
                          </label>
                          <input
                            maxLength={120}
                            value={shippingInStatus}
                            onChange={(e) => setShippingInStatus(e.target.value)}
                            placeholder="Contoh: Tiba di gudang Bandung, menunggu kurir ke bengkel"
                            className="w-full px-3.5 py-2 text-sm bg-white border border-[#E0DFD9] rounded-md"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-medium text-[#52524E] mb-1">Ekspedisi Kirim Balik</label>
                            <select
                              value={courierOut}
                              onChange={(e) => setCourierOut(e.target.value)}
                              className="w-full px-3.5 py-2 text-sm bg-white border border-[#E0DFD9] rounded-md"
                            >
                              {COURIER_OPTIONS.map((c) => (
                                <option key={c} value={c}>{c}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#52524E] mb-1">Nomor Resi Kirim Balik</label>
                            <input
                              maxLength={64}
                              value={resiOut}
                              onChange={(e) => setResiOut(e.target.value.toUpperCase())}
                              placeholder="Input resi balik ke pelanggan"
                              className="w-full px-3.5 py-2 text-sm font-mono-num bg-white border border-[#E0DFD9] rounded-md"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#52524E] mb-1">Status Pengiriman Balik</label>
                          <input
                            maxLength={120}
                            value={shippingOutStatus}
                            onChange={(e) => setShippingOutStatus(e.target.value)}
                            placeholder="Contoh: Dipacking kayu & diserahkan ke kurir JTR Bandung"
                            className="w-full px-3.5 py-2 text-sm bg-white border border-[#E0DFD9] rounded-md"
                          />
                        </div>
                      </div>
                    )}

                    {orderFeedback && (
                      <p className="text-sm font-medium text-[#166534] bg-[#F0FDF4] border border-[#BBF7D0] px-4 py-2.5 rounded-md">
                        {orderFeedback}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={savingOrder}
                      className="px-6 py-3 text-sm font-semibold bg-[#C2410C] hover:bg-[#9A3412] text-white rounded-md transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      {savingOrder ? 'Menyimpan & Mengirim Notifikasi...' : 'Simpan Update & Kirim Notifikasi'}
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        ) : tab === 'services' ? (
          <AdminServicesPanel adminUid={user.uid} />
        ) : tab === 'testimonials' ? (
          <AdminTestimonialsPanel
            adminUid={user.uid}
            onTestimonialsUpdated={onTestimonialsUpdated}
          />
        ) : tab === 'vouchers' ? (
          <AdminVouchersPanel adminUid={user.uid} />
        ) : tab === 'site_config' ? (
          <AdminSiteConfigPanel
            siteConfig={siteConfig}
            siteMedia={siteMedia}
            adminUid={user.uid}
            onSaved={onSiteConfigUpdated}
            onMediaUploaded={onMediaUploaded}
            onMediaDeleted={onMediaDeleted}
          />
        ) : tab === 'integrations' ? (
          <AdminIntegrationsPanel
            adminUid={user.uid}
            adminEmail={user.email || ''}
            settings={settings}
            orders={orders}
            config={integrationConfig}
            workspaceConnected={workspaceConnected}
            onConfigChanged={setIntegrationConfig}
          />
        ) : tab === 'team' ? (
          <AdminTeamPanel currentAdminEmail={user.email || ''} />
        ) : (
          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 sm:p-8 max-w-2xl space-y-6">
            <h2 className="text-xl font-bold text-[#141413]">Pengaturan Status & Operasional Bengkel</h2>
            <form onSubmit={handleSaveSettings} className="space-y-5">
              <div>
                <label className="block text-xs font-medium text-[#52524E] mb-1.5">Status Bengkel di Halaman Depan</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { value: 'auto', label: 'Otomatis (Sesuai Jam)' },
                    { value: 'open', label: 'Paksa Buka' },
                    { value: 'closed', label: 'Tutup Sementara' },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        setSettingsForm({
                          ...settingsForm,
                          isOpenOverride: opt.value as 'auto' | 'open' | 'closed',
                        })
                      }
                      className={`py-2.5 px-3 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                        settingsForm.isOpenOverride === opt.value
                          ? 'bg-[#141413] text-white border-[#141413]'
                          : 'bg-white text-[#52524E] border-[#E0DFD9]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#52524E] mb-1">Jam Buka (HH:MM)</label>
                  <input
                    required
                    value={settingsForm.openTime}
                    onChange={(e) => setSettingsForm({ ...settingsForm, openTime: e.target.value })}
                    placeholder="09:00"
                    className="w-full px-3 py-2 text-sm font-mono-num border border-[#E0DFD9] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52524E] mb-1">Jam Tutup (HH:MM)</label>
                  <input
                    required
                    value={settingsForm.closeTime}
                    onChange={(e) => setSettingsForm({ ...settingsForm, closeTime: e.target.value })}
                    placeholder="18:00"
                    className="w-full px-3 py-2 text-sm font-mono-num border border-[#E0DFD9] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52524E] mb-1">Hari Buka</label>
                  <input
                    required
                    maxLength={80}
                    value={settingsForm.openDays}
                    onChange={(e) => setSettingsForm({ ...settingsForm, openDays: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#E0DFD9] rounded-md"
                  />
                </div>
              </div>

              {(() => {
                const holidayState = getWorkshopHolidayState(settingsForm);
                const hasAnyHolidayField = Boolean(
                  settingsForm.holidayStartDate ||
                    settingsForm.holidayEndDate ||
                    settingsForm.holidayStartTime ||
                    settingsForm.holidayEndTime ||
                    settingsForm.holidayNote
                );
                return (
                  <div className="space-y-3 pt-4 border-t border-[#EFEFEB]">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#141413]">
                          <Calendar className="w-3.5 h-3.5 text-[#C2410C]" />
                          Jadwal Libur Bengkel (Opsional)
                        </label>
                        <p className="text-[11px] text-[#52524E] mt-0.5">
                          Jika jadwal atau jam libur diisi dan sedang berlangsung (WIB), status bengkel di halaman depan otomatis menjadi <strong>TUTUP</strong>.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[11px] font-semibold px-2.5 py-1 rounded border whitespace-nowrap ${
                            holidayState.isActive
                              ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                              : holidayState.isConfigured
                              ? 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]'
                              : 'bg-[#F5F5F0] text-[#52524E] border-[#E0DFD9]'
                          }`}
                        >
                          {holidayState.isActive
                            ? 'Sedang Berlaku · TUTUP'
                            : holidayState.isConfigured
                            ? 'Terjadwal'
                            : 'Belum Diatur'}
                        </span>
                        {hasAnyHolidayField && (
                          <button
                            type="button"
                            onClick={() =>
                              setSettingsForm({
                                ...settingsForm,
                                holidayStartDate: '',
                                holidayEndDate: '',
                                holidayStartTime: '',
                                holidayEndTime: '',
                                holidayNote: '',
                              })
                            }
                            className="text-[11px] font-semibold px-2.5 py-1 border border-[#E0DFD9] hover:border-[#B91C1C] hover:text-[#B91C1C] text-[#52524E] rounded cursor-pointer whitespace-nowrap"
                          >
                            Hapus Jadwal Libur
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-[#52524E] mb-1">Tanggal Mulai Libur</label>
                        <input
                          type="date"
                          value={settingsForm.holidayStartDate || ''}
                          onChange={(e) =>
                            setSettingsForm({ ...settingsForm, holidayStartDate: e.target.value })
                          }
                          className="w-full px-3 py-2 text-sm font-mono-num border border-[#E0DFD9] rounded-md bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#52524E] mb-1">
                          Tanggal Selesai Libur <span className="text-[#8A8A82]">(opsional, 1 hari jika kosong)</span>
                        </label>
                        <input
                          type="date"
                          value={settingsForm.holidayEndDate || ''}
                          onChange={(e) =>
                            setSettingsForm({ ...settingsForm, holidayEndDate: e.target.value })
                          }
                          className="w-full px-3 py-2 text-sm font-mono-num border border-[#E0DFD9] rounded-md bg-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-[#52524E] mb-1">
                          Jam Mulai Libur <span className="text-[#8A8A82]">(WIB, opsional)</span>
                        </label>
                        <input
                          type="time"
                          value={settingsForm.holidayStartTime || ''}
                          onChange={(e) =>
                            setSettingsForm({ ...settingsForm, holidayStartTime: e.target.value })
                          }
                          className="w-full px-3 py-2 text-sm font-mono-num border border-[#E0DFD9] rounded-md bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#52524E] mb-1">
                          Jam Selesai Libur <span className="text-[#8A8A82]">(kosongkan = seharian)</span>
                        </label>
                        <input
                          type="time"
                          value={settingsForm.holidayEndTime || ''}
                          onChange={(e) =>
                            setSettingsForm({ ...settingsForm, holidayEndTime: e.target.value })
                          }
                          className="w-full px-3 py-2 text-sm font-mono-num border border-[#E0DFD9] rounded-md bg-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#52524E] mb-1">Keterangan Libur (Opsional)</label>
                      <input
                        maxLength={120}
                        value={settingsForm.holidayNote || ''}
                        onChange={(e) => setSettingsForm({ ...settingsForm, holidayNote: e.target.value })}
                        placeholder="Contoh: Libur Lebaran, Istirahat siang, atau Perawatan mesin dyno"
                        className="w-full px-3 py-2 text-sm border border-[#E0DFD9] rounded-md bg-white"
                      />
                    </div>

                    {holidayState.isConfigured && (
                      <p className="text-xs text-[#52524E] bg-[#FAFAF8] border border-[#E0DFD9] rounded-md px-3 py-2">
                        Pratinjau status libur: <strong className="text-[#141413]">{holidayState.detail}</strong>
                      </p>
                    )}
                  </div>
                );
              })()}

              <div>
                <label className="block text-xs font-medium text-[#52524E] mb-1">Nomor WhatsApp Admin (format 628...)</label>
                <input
                  required
                  value={settingsForm.whatsappNumber}
                  onChange={(e) => setSettingsForm({ ...settingsForm, whatsappNumber: e.target.value.replace(/\D/g, '') })}
                  placeholder="6281234567890"
                  className="w-full px-3 py-2 text-sm font-mono-num border border-[#E0DFD9] rounded-md"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#52524E] mb-1">Alamat Jalan</label>
                  <input
                    required
                    maxLength={240}
                    value={settingsForm.address}
                    onChange={(e) => setSettingsForm({ ...settingsForm, address: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#E0DFD9] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52524E] mb-1">Kota & Kode Pos</label>
                  <input
                    required
                    maxLength={80}
                    value={settingsForm.city}
                    onChange={(e) => setSettingsForm({ ...settingsForm, city: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#E0DFD9] rounded-md"
                  />
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-[#EFEFEB]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#141413]">
                      <MapPin className="w-3.5 h-3.5 text-[#C2410C]" />
                      Koordinat Lokasi Google Maps (Opsional)
                    </label>
                    <p className="text-[11px] text-[#52524E] mt-0.5">
                      Klik kanan titik lokasi di Google Maps → salin angka koordinat lalu tempel di kolom Latitude (format <span className="font-mono-num">-6.8685, 107.5938</span> otomatis terpisah).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewMapOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#E0DFD9] hover:border-[#141413] text-[#141413] rounded-md cursor-pointer whitespace-nowrap"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    Pratinjau Peta
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#52524E] mb-1">Latitude</label>
                    <input
                      maxLength={48}
                      value={settingsForm.mapLat || ''}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const pairMatch = raw.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
                        if (pairMatch) {
                          setSettingsForm({
                            ...settingsForm,
                            mapLat: pairMatch[1].slice(0, 24),
                            mapLng: pairMatch[2].slice(0, 24),
                          });
                        } else {
                          setSettingsForm({ ...settingsForm, mapLat: raw });
                        }
                      }}
                      placeholder="-6.868500"
                      className="w-full px-3 py-2 text-sm font-mono-num border border-[#E0DFD9] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#52524E] mb-1">Longitude</label>
                    <input
                      maxLength={24}
                      value={settingsForm.mapLng || ''}
                      onChange={(e) => setSettingsForm({ ...settingsForm, mapLng: e.target.value })}
                      placeholder="107.593800"
                      className="w-full px-3 py-2 text-sm font-mono-num border border-[#E0DFD9] rounded-md"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#52524E] mb-1">Pengumuman Singkat di Beranda</label>
                <textarea
                  rows={2}
                  maxLength={200}
                  value={settingsForm.announcement}
                  onChange={(e) => setSettingsForm({ ...settingsForm, announcement: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#E0DFD9] rounded-md"
                />
              </div>

              {settingsFeedback && (
                <p
                  className={`text-sm px-4 py-2.5 rounded-md border ${
                    settingsFeedbackIsErr
                      ? 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]'
                      : 'text-[#166534] bg-[#F0FDF4] border-[#BBF7D0]'
                  }`}
                >
                  {settingsFeedback}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-6 py-2.5 text-sm font-semibold bg-[#C2410C] hover:bg-[#9A3412] text-white rounded-md cursor-pointer"
                >
                  {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan'}
                </button>
                <button
                  type="button"
                  onClick={handleSeed}
                  disabled={seeding}
                  className="px-4 py-2.5 text-sm font-medium border border-[#E0DFD9] hover:border-[#141413] text-[#141413] rounded-md cursor-pointer"
                >
                  {seeding ? 'Memuat...' : 'Muat Testimoni Contoh'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

      <WorkshopMapModal
        open={previewMapOpen}
        brandName={siteConfig.brandName}
        settings={settingsForm}
        onClose={() => setPreviewMapOpen(false)}
      />

      {calendarConfirmOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="order-cal-confirm-title"
        >
          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 id="order-cal-confirm-title" className="text-lg font-bold text-[var(--text-ink)]">
              {calendarConfirmOrder.calendarEventId
                ? 'Perbarui Event Google Calendar?'
                : 'Simpan Jadwal ke Google Calendar?'}
            </h3>
            <p className="text-sm text-[var(--text-ink-muted)] leading-relaxed">
              Booking <strong>{calendarConfirmOrder.bookingCode}</strong> ({calendarConfirmOrder.motorModel} · {formatShortDate(calendarConfirmOrder.scheduledDate)} {calendarConfirmOrder.scheduledTime} WIB) akan{' '}
              {calendarConfirmOrder.calendarEventId ? 'diperbarui' : 'ditambahkan'} ke kalender{' '}
              <strong>{integrationConfig.calendarName || 'Kalender Utama'}</strong> dengan pengingat notifikasi HP (1 hari, 2 jam, dan 30 menit sebelumnya).
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setCalendarConfirmOrder(null)}
                className="px-4 py-2 text-xs font-semibold border border-[var(--border-hairline)] hover:border-[var(--text-ink)] text-[var(--text-ink)] rounded-[var(--radius-control)] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = calendarConfirmOrder;
                  setCalendarConfirmOrder(null);
                  await handleSyncSingleOrderCalendar(target);
                }}
                className="px-4 py-2 text-xs font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] cursor-pointer"
              >
                {calendarConfirmOrder.calendarEventId ? 'Ya, Perbarui' : 'Ya, Simpan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
