import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  Bell,
  Check,
  Copy,
  ExternalLink,
  LogOut,
  Package,
  Search,
  Truck,
  Wrench,
} from 'lucide-react';
import {
  COURIER_OPTIONS,
  ONSITE_STEPS,
  ORDER_STATUS_META,
  OUT_OF_TOWN_STEPS,
} from '../lib/data';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  customerUpdateIncomingResi,
  lookupPublicTracking,
  markAllNotificationsRead,
  markNotificationRead,
} from '../lib/firestoreService';
import type {
  NotificationItem,
  OrderRecord,
  PageRoute,
  PublicTrackingRecord,
  TimelineEvent,
  WorkshopSettings,
} from '../lib/types';
import {
  buildCourierCheckUrl,
  buildTrackingShareWaUrl,
  formatShortDate,
  formatTimestamp,
  getStatusToneClass,
} from '../lib/workshop';

interface DashboardPageProps {
  settings: WorkshopSettings;
  user: User | null;
  authReady: boolean;
  onSignIn: () => Promise<User | null>;
  onSignOut: () => void;
  initialTrackingCode?: string;
  onNavigate: (page: PageRoute, opts?: { orderType?: 'onsite' | 'out_of_town' }) => void;
}

export function DashboardPage({
  settings,
  user,
  authReady,
  onSignIn,
  onSignOut,
  initialTrackingCode,
  onNavigate,
}: DashboardPageProps) {
  const [searchCode, setSearchCode] = useState(initialTrackingCode || '');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [publicResult, setPublicResult] = useState<PublicTrackingRecord | null>(null);
  const [publicEvents, setPublicEvents] = useState<TimelineEvent[]>([]);

  // Real-time customer workspace state
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string>('');
  const [selectedTimeline, setSelectedTimeline] = useState<TimelineEvent[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activeTab, setActiveTab] = useState<'orders' | 'notifications' | 'lookup'>(
    initialTrackingCode ? 'lookup' : 'orders'
  );

  // Incoming resi form
  const [courierInput, setCourierInput] = useState(COURIER_OPTIONS[0]);
  const [resiInput, setResiInput] = useState('');
  const [resiSaving, setResiSaving] = useState(false);
  const [resiFeedback, setResiFeedback] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  // Auto lookup when navigated with a tracking code
  useEffect(() => {
    if (initialTrackingCode) {
      setSearchCode(initialTrackingCode);
      setActiveTab('lookup');
      runLookup(initialTrackingCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTrackingCode]);

  // Real-time listener: customer orders
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) {
      setOrders([]);
      setSelectedOrderId('');
      return;
    }
    const q = query(
      collection(db, 'orders'),
      where('ownerUid', '==', uid),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) }))
          .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
        setOrders(list);
        setSelectedOrderId((prev) =>
          prev && list.some((o) => o.id === prev) ? prev : list[0]?.id || ''
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
    );
    return unsub;
  }, [authReady, uid]);

  // Real-time listener: customer notifications
  useEffect(() => {
    if (!authReady || !uid) {
      setNotifications([]);
      return;
    }
    const q = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', uid),
      limit(40)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationItem, 'id'>) }))
          .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
        setNotifications(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    );
    return unsub;
  }, [authReady, uid]);

  // Real-time listener: timeline for selected order
  useEffect(() => {
    if (!authReady || !uid || !selectedOrderId) {
      setSelectedTimeline([]);
      return;
    }
    const q = query(
      collection(db, 'orders', selectedOrderId, 'timeline'),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setSelectedTimeline(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TimelineEvent, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `orders/${selectedOrderId}/timeline`)
    );
    return unsub;
  }, [authReady, uid, selectedOrderId]);

  const selectedOrder = orders.find((o) => o.id === selectedOrderId) || null;
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  useEffect(() => {
    if (selectedOrder) {
      setCourierInput(selectedOrder.courierIn || COURIER_OPTIONS[0]);
      setResiInput(selectedOrder.resiIn || '');
      setResiFeedback('');
    }
  }, [selectedOrder?.id, selectedOrder?.resiIn, selectedOrder?.courierIn]);

  async function runLookup(code: string) {
    const clean = code.trim().toUpperCase();
    if (clean.length < 6) {
      setLookupError('Masukkan kode booking lengkap, contoh: AG-2026-4812.');
      setPublicResult(null);
      setPublicEvents([]);
      return;
    }
    setLookupLoading(true);
    setLookupError('');
    try {
      const { tracking, events } = await lookupPublicTracking(clean);
      if (!tracking) {
        setLookupError(`Kode booking "${clean}" tidak ditemukan. Periksa kembali huruf dan angka.`);
        setPublicResult(null);
        setPublicEvents([]);
      } else {
        setPublicResult(tracking);
        setPublicEvents(events);
      }
    } catch {
      setLookupError('Tidak dapat mengambil status saat ini. Pastikan kode booking valid.');
    } finally {
      setLookupLoading(false);
    }
  }

  const handleSaveResi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    if (resiInput.trim().length < 4) {
      setResiFeedback('Nomor resi minimal 4 karakter.');
      return;
    }
    setResiSaving(true);
    setResiFeedback('');
    try {
      await customerUpdateIncomingResi({
        order: selectedOrder,
        courierIn: courierInput,
        resiIn: resiInput.trim().toUpperCase(),
      });
      setResiFeedback('Nomor resi berhasil disimpan dan dikirim ke sistem bengkel.');
    } catch {
      setResiFeedback('Gagal memperbarui resi. Paket mungkin sudah berstatus diterima.');
    } finally {
      setResiSaving(false);
    }
  };

  const handleCopy = (key: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => undefined);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const renderProgressStepper = (order: Pick<OrderRecord, 'orderType' | 'status'>) => {
    const steps = order.orderType === 'out_of_town' ? OUT_OF_TOWN_STEPS : ONSITE_STEPS;
    const currentIndex = steps.indexOf(order.status);

    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        {steps.map((step, idx) => {
          const isCompleted = currentIndex >= 0 && idx < currentIndex;
          const isCurrent = idx === currentIndex;
          const meta = ORDER_STATUS_META[step];
          return (
            <div
              key={step}
              className={`px-3 py-2.5 rounded-md border text-xs transition-colors ${
                isCurrent
                  ? 'border-[#C2410C] bg-[#FFF7ED] text-[#9A3412] font-semibold'
                  : isCompleted
                  ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534] font-medium'
                  : 'border-[#E0DFD9] bg-[#F6F6F4] text-[#787770]'
              }`}
            >
              <span className="font-mono-num mr-1.5">{String(idx + 1).padStart(2, '0')}</span>
              <span>{meta.shortLabel}</span>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="bg-[#F6F6F4] min-h-[calc(100vh-4rem)]">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Sidebar Navigation */}
          <aside className="lg:col-span-3 space-y-5">
            <div className="bg-white border border-[#E0DFD9] rounded-lg p-5 space-y-4">
              <div>
                <p className="text-xs font-medium text-[#52524E]">Dashboard Pelanggan</p>
                <h1 className="font-display text-2xl font-bold tracking-tight text-[#141413] mt-0.5">
                  Pelacakan Servis Real-Time
                </h1>
              </div>

              <nav className="flex flex-col gap-1" aria-label="Menu dashboard">
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                    activeTab === 'orders'
                      ? 'bg-[#141413] text-white'
                      : 'text-[#52524E] hover:bg-[#F6F6F4] hover:text-[#141413]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Wrench className="w-4 h-4" />
                    Pesanan Saya
                  </span>
                  <span className="font-mono-num text-xs opacity-80">{orders.length}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('notifications')}
                  className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                    activeTab === 'notifications'
                      ? 'bg-[#141413] text-white'
                      : 'text-[#52524E] hover:bg-[#F6F6F4] hover:text-[#141413]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Bell className="w-4 h-4" />
                    Notifikasi
                  </span>
                  {unreadCount > 0 && (
                    <span className="font-mono-num text-xs font-semibold text-[#C2410C]">
                      {unreadCount} baru
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('lookup')}
                  className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                    activeTab === 'lookup'
                      ? 'bg-[#141413] text-white'
                      : 'text-[#52524E] hover:bg-[#F6F6F4] hover:text-[#141413]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Search className="w-4 h-4" />
                    Cek Kode Booking
                  </span>
                </button>
              </nav>

              <div className="pt-4 border-t border-[#EFEFEB]">
                {user ? (
                  <div className="space-y-3">
                    <div className="text-xs">
                      <p className="font-semibold text-[#141413] truncate">{user.displayName || 'Pelanggan'}</p>
                      <p className="text-[#52524E] truncate">{user.email}</p>
                    </div>
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52524E] hover:text-[#B91C1C] transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Keluar Akun
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <p className="text-xs text-[#52524E] leading-relaxed">
                      Masuk dengan Google untuk melihat seluruh pesanan, input resi, dan menerima notifikasi real-time.
                    </p>
                    <button
                      type="button"
                      onClick={onSignIn}
                      className="w-full px-3.5 py-2 text-xs font-semibold bg-[#C2410C] hover:bg-[#9A3412] text-white rounded-md transition-colors cursor-pointer"
                    >
                      Masuk dengan Google
                    </button>
                  </div>
                )}
              </div>
            </div>
          </aside>

          {/* Main Dashboard Area */}
          <div className="lg:col-span-9 space-y-6">
            {/* TAB: MY ORDERS */}
            {activeTab === 'orders' && (
              <>
                {!user ? (
                  <div className="bg-white border border-[#E0DFD9] rounded-lg p-8 sm:p-10 space-y-4">
                    <h2 className="text-xl font-bold text-[#141413]">Masuk untuk Melihat Pesanan & Notifikasi Anda</h2>
                    <p className="text-sm text-[#52524E] max-w-xl leading-relaxed">
                      Semua status pengerjaan, update mekanik, input resi pengiriman luar kota, dan resi kirim balik diperbarui secara real-time di akun Anda. Jika hanya ingin cek cepat tanpa login, gunakan tab Cek Kode Booking.
                    </p>
                    <div className="flex flex-wrap gap-3 pt-2">
                      <button
                        type="button"
                        onClick={onSignIn}
                        className="px-5 py-2.5 text-sm font-semibold bg-[#C2410C] hover:bg-[#9A3412] text-white rounded-md transition-colors cursor-pointer"
                      >
                        Masuk dengan Google
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('lookup')}
                        className="px-5 py-2.5 text-sm font-semibold border border-[#E0DFD9] hover:border-[#141413] text-[#141413] rounded-md transition-colors cursor-pointer"
                      >
                        Cek Pakai Kode Booking
                      </button>
                    </div>
                  </div>
                ) : orders.length === 0 ? (
                  <div className="bg-white border border-[#E0DFD9] rounded-lg p-8 sm:p-10 space-y-4">
                    <h2 className="text-xl font-bold text-[#141413]">Belum Ada Booking Order</h2>
                    <p className="text-sm text-[#52524E] max-w-md leading-relaxed">
                      Anda belum memiliki pesanan servis aktif. Buat booking jadwal bengkel atau pengiriman luar kota sekarang untuk mulai melacak progres secara real-time.
                    </p>
                    <div className="flex flex-wrap gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => onNavigate('booking', { orderType: 'onsite' })}
                        className="px-5 py-2.5 text-sm font-semibold bg-[#C2410C] hover:bg-[#9A3412] text-white rounded-md transition-colors cursor-pointer"
                      >
                        Booking Jadwal Servis
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('booking', { orderType: 'out_of_town' })}
                        className="px-5 py-2.5 text-sm font-semibold bg-[#141413] hover:bg-[#2A2A27] text-white rounded-md transition-colors cursor-pointer"
                      >
                        Order Luar Kota
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {/* Order selector list */}
                    <div className="bg-white border border-[#E0DFD9] rounded-lg p-4 overflow-x-auto">
                      <table className="w-full text-sm text-left min-w-[600px]">
                        <thead>
                          <tr className="text-xs text-[#52524E] border-b border-[#EFEFEB]">
                            <th className="py-2 pr-4 font-medium">Kode</th>
                            <th className="py-2 pr-4 font-medium">Motor</th>
                            <th className="py-2 pr-4 font-medium">Jenis</th>
                            <th className="py-2 pr-4 font-medium">Status</th>
                            <th className="py-2 text-right font-medium">Progres</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFEFEB]">
                          {orders.map((order) => {
                            const selected = order.id === selectedOrderId;
                            return (
                              <tr
                                key={order.id}
                                onClick={() => setSelectedOrderId(order.id)}
                                className={`cursor-pointer transition-colors ${
                                  selected ? 'bg-[#FFF7ED]/70' : 'hover:bg-[#F6F6F4]'
                                }`}
                              >
                                <td className="py-3 pr-4 font-mono-num font-semibold text-[#141413]">
                                  {order.bookingCode}
                                </td>
                                <td className="py-3 pr-4 text-[#141413]">{order.motorModel}</td>
                                <td className="py-3 pr-4 text-xs text-[#52524E]">
                                  {order.orderType === 'out_of_town' ? 'Luar Kota' : 'Di Tempat'}
                                </td>
                                <td className={`py-3 pr-4 text-xs font-semibold ${getStatusToneClass(order.status)}`}>
                                  {ORDER_STATUS_META[order.status].label}
                                </td>
                                <td className="py-3 text-right font-mono-num text-xs font-semibold text-[#141413]">
                                  {order.progressPercent}%
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Active Order Detail */}
                    {selectedOrder && (
                      <div className="bg-white border border-[#E0DFD9] rounded-lg p-6 sm:p-8 space-y-8">
                        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EFEFEB] pb-6">
                          <div className="space-y-1">
                            <p className="text-xs font-mono-num text-[#52524E]">
                              {selectedOrder.bookingCode} · {selectedOrder.orderType === 'out_of_town' ? 'Order Luar Kota' : 'Datang ke Bengkel'}
                            </p>
                            <h2 className="text-2xl font-bold tracking-tight text-[#141413]">
                              {selectedOrder.motorModel}
                            </h2>
                            <p className="text-sm text-[#52524E]">{selectedOrder.serviceName}</p>
                            {selectedOrder.voucherCode && (
                              <p className="text-xs font-mono-num font-semibold text-[#166534] pt-0.5">
                                Voucher: {selectedOrder.voucherCode}
                                {selectedOrder.discountLabel ? ` · ${selectedOrder.discountLabel}` : ''}
                              </p>
                            )}
                          </div>
                          <div className="text-left sm:text-right space-y-1">
                            <p className={`text-sm font-bold ${getStatusToneClass(selectedOrder.status)}`}>
                              {ORDER_STATUS_META[selectedOrder.status].label}
                            </p>
                            <p className="font-mono-num text-2xl font-bold text-[#141413]">
                              {selectedOrder.progressPercent}%
                            </p>
                            {selectedOrder.estimatedDone && (
                              <p className="text-xs text-[#52524E]">Estimasi selesai: {selectedOrder.estimatedDone}</p>
                            )}
                          </div>
                        </div>

                        {/* Progress bar */}
                        <div className="space-y-4">
                          <div className="h-2 bg-[#EFEFEB] rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#C2410C] transition-all duration-300"
                              style={{ width: `${selectedOrder.progressPercent}%` }}
                            />
                          </div>
                          {renderProgressStepper(selectedOrder)}
                        </div>

                        {/* Mechanic note */}
                        {selectedOrder.mechanicNote && (
                          <div className="bg-[#F6F6F4] border border-[#E0DFD9] rounded-md p-4 space-y-1">
                            <p className="text-xs font-semibold text-[#52524E]">Catatan Mekanik Terbaru</p>
                            <p className="text-sm text-[#141413] leading-relaxed">{selectedOrder.mechanicNote}</p>
                          </div>
                        )}

                        {/* Out-of-town Shipping Panels */}
                        {selectedOrder.orderType === 'out_of_town' && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                            {/* Incoming Resi Panel */}
                            <div className="border border-[#E0DFD9] rounded-lg p-5 space-y-4">
                              <div className="flex items-center gap-2 text-[#141413]">
                                <Package className="w-4 h-4 text-[#C2410C]" />
                                <h3 className="text-sm font-bold">Pengiriman Masuk (Ke Bengkel)</h3>
                              </div>

                              <div className="text-xs space-y-1 text-[#52524E]">
                                <p>Status posisi: <span className="font-medium text-[#141413]">{selectedOrder.shippingInStatus || 'Menunggu input resi'}</span></p>
                                {selectedOrder.resiIn && (
                                  <div className="flex flex-wrap items-center gap-2 pt-1">
                                    <span className="font-mono-num font-semibold text-[#141413]">
                                      {selectedOrder.courierIn} · {selectedOrder.resiIn}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleCopy('in', selectedOrder.resiIn)}
                                      className="inline-flex items-center gap-1 text-[#C2410C] hover:underline cursor-pointer"
                                    >
                                      <Copy className="w-3 h-3" />
                                      {copiedKey === 'in' ? 'Tersalin' : 'Salin'}
                                    </button>
                                  </div>
                                )}
                              </div>

                              {['menunggu_pengiriman', 'paket_dikirim', 'menunggu_konfirmasi'].includes(selectedOrder.status) && (
                                <form onSubmit={handleSaveResi} className="space-y-3 pt-3 border-t border-[#EFEFEB]">
                                  <div>
                                    <label className="block text-xs font-medium text-[#52524E] mb-1">Ekspedisi</label>
                                    <select
                                      value={courierInput}
                                      onChange={(e) => setCourierInput(e.target.value)}
                                      className="w-full px-3 py-2 text-xs bg-[#F6F6F4] border border-[#E0DFD9] rounded-md"
                                    >
                                      {COURIER_OPTIONS.map((c) => (
                                        <option key={c} value={c}>{c}</option>
                                      ))}
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-xs font-medium text-[#52524E] mb-1">Nomor Resi Pengiriman</label>
                                    <input
                                      required
                                      maxLength={64}
                                      value={resiInput}
                                      onChange={(e) => setResiInput(e.target.value.toUpperCase())}
                                      placeholder="Input nomor resi masuk"
                                      className="w-full px-3 py-2 text-xs font-mono-num bg-white border border-[#E0DFD9] rounded-md"
                                    />
                                  </div>
                                  <button
                                    type="submit"
                                    disabled={resiSaving}
                                    className="w-full px-4 py-2 text-xs font-semibold bg-[#141413] hover:bg-[#C2410C] text-white rounded-md transition-colors disabled:opacity-60 cursor-pointer"
                                  >
                                    {resiSaving ? 'Menyimpan...' : selectedOrder.resiIn ? 'Perbarui Resi Masuk' : 'Simpan Resi Masuk'}
                                  </button>
                                  {resiFeedback && (
                                    <p className="text-xs text-[#166534]">{resiFeedback}</p>
                                  )}
                                </form>
                              )}

                              {(() => {
                                const trackLink = buildCourierCheckUrl(selectedOrder.courierIn, selectedOrder.resiIn);
                                if (!trackLink) return null;
                                return (
                                  <a
                                    href={trackLink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C2410C] hover:underline"
                                  >
                                    Lacak di website ekspedisi
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                );
                              })()}
                            </div>

                            {/* Outgoing Return Resi Panel */}
                            <div className="border border-[#E0DFD9] rounded-lg p-5 space-y-4">
                              <div className="flex items-center gap-2 text-[#141413]">
                                <Truck className="w-4 h-4 text-[#166534]" />
                                <h3 className="text-sm font-bold">Pengiriman Balik (Ke Alamat Anda)</h3>
                              </div>

                              {selectedOrder.resiOut ? (
                                <div className="space-y-3 text-sm">
                                  <div>
                                    <p className="text-xs text-[#52524E]">Ekspedisi Balik</p>
                                    <p className="font-semibold text-[#141413]">{selectedOrder.courierOut || 'Ekspedisi'}</p>
                                  </div>
                                  <div>
                                    <p className="text-xs text-[#52524E]">Nomor Resi Balik</p>
                                    <div className="flex items-center gap-2 mt-0.5">
                                      <span className="font-mono-num text-lg font-bold text-[#166534]">
                                        {selectedOrder.resiOut}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleCopy('out', selectedOrder.resiOut)}
                                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#141413] hover:text-[#C2410C] cursor-pointer"
                                      >
                                        <Copy className="w-3.5 h-3.5" />
                                        {copiedKey === 'out' ? 'Tersalin' : 'Salin'}
                                      </button>
                                    </div>
                                  </div>
                                  {selectedOrder.shippingOutStatus && (
                                    <p className="text-xs text-[#52524E]">{selectedOrder.shippingOutStatus}</p>
                                  )}
                                  {(() => {
                                    const outUrl = buildCourierCheckUrl(selectedOrder.courierOut, selectedOrder.resiOut);
                                    if (!outUrl) return null;
                                    return (
                                      <a
                                        href={outUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#166534] hover:underline"
                                      >
                                        Lacak resi balik di ekspedisi
                                        <ExternalLink className="w-3 h-3" />
                                      </a>
                                    );
                                  })()}
                                </div>
                              ) : (
                                <p className="text-xs text-[#52524E] leading-relaxed">
                                  Nomor resi kirim balik akan otomatis muncul di sini disertai notifikasi real-time segera setelah unit/part selesai dikerjakan dan dikirim kembali ke alamat Anda di <strong className="text-[#141413]">{selectedOrder.customerCity || 'kota tujuan'}</strong>.
                                </p>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Schedule info for onsite */}
                        {selectedOrder.orderType === 'onsite' && (
                          <div className="flex flex-wrap items-center gap-6 text-sm border-t border-b border-[#EFEFEB] py-4">
                            <div>
                              <span className="text-xs text-[#52524E] block">Jadwal Kedatangan</span>
                              <span className="font-semibold text-[#141413]">
                                {formatShortDate(selectedOrder.scheduledDate)} · {selectedOrder.scheduledTime} WIB
                              </span>
                            </div>
                            {selectedOrder.plateNumber && (
                              <div>
                                <span className="text-xs text-[#52524E] block">Plat Nomor</span>
                                <span className="font-mono-num font-semibold text-[#141413]">{selectedOrder.plateNumber}</span>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Real-time timeline log */}
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-bold text-[#141413]">Riwayat Progres Real-Time</h3>
                            <a
                              href={buildTrackingShareWaUrl(settings.whatsappNumber, {
                                bookingCode: selectedOrder.bookingCode,
                                orderId: selectedOrder.id,
                                ownerUid: selectedOrder.ownerUid,
                                motorModel: selectedOrder.motorModel,
                                orderType: selectedOrder.orderType,
                                serviceName: selectedOrder.serviceName,
                                status: selectedOrder.status,
                                progressPercent: selectedOrder.progressPercent,
                                courierIn: selectedOrder.courierIn,
                                resiIn: selectedOrder.resiIn,
                                shippingInStatus: selectedOrder.shippingInStatus,
                                courierOut: selectedOrder.courierOut,
                                resiOut: selectedOrder.resiOut,
                                shippingOutStatus: selectedOrder.shippingOutStatus,
                                scheduledDate: selectedOrder.scheduledDate,
                                scheduledTime: selectedOrder.scheduledTime,
                                mechanicNote: selectedOrder.mechanicNote,
                                estimatedDone: selectedOrder.estimatedDone,
                              })}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#166534] hover:underline"
                            >
                              Tanyakan progres via WhatsApp
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>

                          <div className="divide-y divide-[#EFEFEB] border border-[#EFEFEB] rounded-md">
                            {selectedTimeline.length === 0 ? (
                              <p className="p-4 text-xs text-[#52524E]">Belum ada catatan riwayat tambahan.</p>
                            ) : (
                              selectedTimeline.map((evt) => (
                                <div key={evt.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                                  <div className="space-y-0.5">
                                    <p className="text-sm font-semibold text-[#141413]">{evt.title}</p>
                                    <p className="text-xs text-[#52524E] leading-relaxed">{evt.detail}</p>
                                  </div>
                                  <p className="text-xs font-mono-num text-[#787770] whitespace-nowrap shrink-0">
                                    {formatTimestamp(evt.createdAt)}
                                  </p>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {/* TAB: REAL-TIME NOTIFICATIONS */}
            {activeTab === 'notifications' && (
              <div className="bg-white border border-[#E0DFD9] rounded-lg p-6 sm:p-8 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFEFEB] pb-4">
                  <div>
                    <h2 className="text-xl font-bold text-[#141413]">Notifikasi Real-Time</h2>
                    <p className="text-xs text-[#52524E] mt-0.5">
                      Pembaruan otomatis saat paket diterima, progres pengerjaan berubah, atau resi kirim balik tersedia.
                    </p>
                  </div>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => markAllNotificationsRead(notifications)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C2410C] hover:underline cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Tandai semua dibaca
                    </button>
                  )}
                </div>

                {!user ? (
                  <p className="text-sm text-[#52524E]">
                    Silakan masuk dengan akun Google terlebih dahulu untuk menerima notifikasi real-time.
                  </p>
                ) : notifications.length === 0 ? (
                  <p className="text-sm text-[#52524E]">Belum ada notifikasi pada akun Anda.</p>
                ) : (
                  <div className="divide-y divide-[#EFEFEB]">
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
                          n.isRead ? 'opacity-75' : ''
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {!n.isRead && (
                              <span className="text-xs font-semibold text-[#C2410C]">Baru ·</span>
                            )}
                            <p className="text-sm font-semibold text-[#141413]">{n.title}</p>
                          </div>
                          <p className="text-xs text-[#52524E] leading-relaxed">{n.message}</p>
                          <p className="text-xs font-mono-num text-[#787770]">{formatTimestamp(n.createdAt)}</p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedOrderId(n.orderId);
                              setActiveTab('orders');
                              if (!n.isRead) markNotificationRead(n.id);
                            }}
                            className="text-xs font-semibold text-[#141413] hover:text-[#C2410C] underline underline-offset-4 cursor-pointer"
                          >
                            Lihat order
                          </button>
                          {!n.isRead && (
                            <button
                              type="button"
                              onClick={() => markNotificationRead(n.id)}
                              className="text-xs text-[#52524E] hover:text-[#141413] cursor-pointer"
                            >
                              Tandai dibaca
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB: PUBLIC TRACKING CODE LOOKUP */}
            {activeTab === 'lookup' && (
              <div className="space-y-6">
                <div className="bg-white border border-[#E0DFD9] rounded-lg p-6 sm:p-8 space-y-4">
                  <h2 className="text-xl font-bold text-[#141413]">Cek Status dengan Kode Booking</h2>
                  <p className="text-sm text-[#52524E]">
                    Masukkan kode booking Anda untuk melihat posisi pengerjaan serta nomor resi pengiriman tanpa menampilkan data pribadi.
                  </p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      runLookup(searchCode);
                    }}
                    className="flex flex-col sm:flex-row gap-2"
                  >
                    <input
                      type="text"
                      value={searchCode}
                      onChange={(e) => setSearchCode(e.target.value.toUpperCase())}
                      placeholder="Contoh: AG-2026-4812"
                      className="flex-1 px-4 py-2.5 text-sm font-mono-num bg-[#F6F6F4] border border-[#E0DFD9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30 focus:border-[#C2410C]"
                    />
                    <button
                      type="submit"
                      disabled={lookupLoading}
                      className="px-6 py-2.5 text-sm font-semibold bg-[#141413] hover:bg-[#C2410C] text-white rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {lookupLoading ? 'Mencari...' : 'Lacak'}
                    </button>
                  </form>
                  {lookupError && <p className="text-sm text-[#B91C1C]">{lookupError}</p>}
                </div>

                {publicResult && (
                  <div className="bg-white border border-[#E0DFD9] rounded-lg p-6 sm:p-8 space-y-6">
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EFEFEB] pb-5">
                      <div>
                        <p className="text-xs font-mono-num text-[#52524E]">
                          {publicResult.bookingCode} · {publicResult.orderType === 'out_of_town' ? 'Luar Kota' : 'Di Tempat'}
                        </p>
                        <h3 className="text-2xl font-bold text-[#141413] mt-0.5">{publicResult.motorModel}</h3>
                        <p className="text-sm text-[#52524E]">{publicResult.serviceName}</p>
                      </div>
                      <div className="text-left sm:text-right">
                        <p className={`text-sm font-bold ${getStatusToneClass(publicResult.status)}`}>
                          {ORDER_STATUS_META[publicResult.status].label}
                        </p>
                        <p className="font-mono-num text-2xl font-bold text-[#141413]">
                          {publicResult.progressPercent}%
                        </p>
                      </div>
                    </div>

                    {renderProgressStepper(publicResult)}

                    {publicResult.orderType === 'out_of_town' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm pt-2">
                        <div className="p-4 bg-[#F6F6F4] border border-[#E0DFD9] rounded-md space-y-1">
                          <p className="text-xs font-semibold text-[#52524E]">Resi Masuk</p>
                          <p className="font-mono-num font-semibold text-[#141413]">
                            {publicResult.resiIn ? `${publicResult.courierIn} · ${publicResult.resiIn}` : 'Belum diinput'}
                          </p>
                          {publicResult.shippingInStatus && (
                            <p className="text-xs text-[#52524E]">{publicResult.shippingInStatus}</p>
                          )}
                        </div>
                        <div className="p-4 bg-[#F6F6F4] border border-[#E0DFD9] rounded-md space-y-1">
                          <p className="text-xs font-semibold text-[#52524E]">Resi Kirim Balik</p>
                          <p className="font-mono-num font-semibold text-[#166534]">
                            {publicResult.resiOut ? `${publicResult.courierOut} · ${publicResult.resiOut}` : 'Belum dikirim balik'}
                          </p>
                          {publicResult.shippingOutStatus && (
                            <p className="text-xs text-[#52524E]">{publicResult.shippingOutStatus}</p>
                          )}
                        </div>
                      </div>
                    )}

                    {publicResult.mechanicNote && (
                      <div className="p-4 bg-[#F6F6F4] border border-[#E0DFD9] rounded-md space-y-1">
                        <p className="text-xs font-semibold text-[#52524E]">Catatan Mekanik</p>
                        <p className="text-sm text-[#141413]">{publicResult.mechanicNote}</p>
                      </div>
                    )}

                    {publicEvents.length > 0 && (
                      <div className="divide-y divide-[#EFEFEB] border border-[#EFEFEB] rounded-md">
                        {publicEvents.map((evt) => (
                          <div key={evt.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                            <div>
                              <p className="text-sm font-semibold text-[#141413]">{evt.title}</p>
                              <p className="text-xs text-[#52524E]">{evt.detail}</p>
                            </div>
                            <p className="text-xs font-mono-num text-[#787770] whitespace-nowrap shrink-0">
                              {formatTimestamp(evt.createdAt)}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    <a
                      href={buildTrackingShareWaUrl(settings.whatsappNumber, publicResult)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 text-sm font-semibold text-[#166534] hover:underline"
                    >
                      Konfirmasi via WhatsApp
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
