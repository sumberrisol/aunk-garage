import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { ArrowRight, Calendar, Check, Copy, ExternalLink, MapPin, Package, Tag, Wrench, X } from 'lucide-react';
import { COURIER_OPTIONS, TIME_SLOTS } from '../lib/data';
import {
  createBookingOrder,
  fetchPublicPromoVouchers,
  lookupVoucherByCode,
} from '../lib/firestoreService';
import type { OrderType, PageRoute, ServiceCatalogItem, VoucherItem, WorkshopSettings } from '../lib/types';
import {
  buildCustomerBookingWaUrl,
  formatShortDate,
  formatVoucherDiscount,
} from '../lib/workshop';
import { TurnstileWidget, type TurnstileMode } from '../components/TurnstileWidget';
import { buildCustomerAddToCalendarUrl } from '../lib/googleWorkspace';

interface BookingPageProps {
  settings: WorkshopSettings;
  services: ServiceCatalogItem[];
  user: User | null;
  onSignIn: () => Promise<User | null>;
  initialServiceId?: string;
  initialOrderType?: OrderType;
  onNavigate: (page: PageRoute, opts?: { trackingCode?: string }) => void;
}

function getTodayPlusOne(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().split('T')[0];
}

export function BookingPage({
  settings,
  services,
  user,
  onSignIn,
  initialServiceId,
  initialOrderType,
  onNavigate,
}: BookingPageProps) {
  const activeServices = services.filter((s) => s.isActive !== false);
  const [orderType, setOrderType] = useState<OrderType>(initialOrderType ?? 'onsite');
  const [serviceId, setServiceId] = useState(
    initialServiceId || activeServices[0]?.id || 'dyno-remap-ecu'
  );
  const [customerName, setCustomerName] = useState(user?.displayName || '');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerCity, setCustomerCity] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [motorModel, setMotorModel] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [scheduledDate, setScheduledDate] = useState(getTodayPlusOne());
  const [scheduledTime, setScheduledTime] = useState(TIME_SLOTS[0]);
  const [courierIn, setCourierIn] = useState(COURIER_OPTIONS[0]);
  const [resiIn, setResiIn] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [turnstileMode, setTurnstileMode] = useState<TurnstileMode | null>(null);

  // Promo voucher state
  const [promoVouchers, setPromoVouchers] = useState<VoucherItem[]>([]);
  const [voucherInput, setVoucherInput] = useState('');
  const [appliedVoucher, setAppliedVoucher] = useState<VoucherItem | null>(null);
  const [voucherChecking, setVoucherChecking] = useState(false);
  const [voucherMessage, setVoucherMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [confirmation, setConfirmation] = useState<{
    bookingCode: string;
    waUrl: string;
    calendarUrl?: string;
    orderType: OrderType;
    serviceName: string;
    motorModel: string;
    voucherCode?: string;
    discountLabel?: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetchPublicPromoVouchers().then((list) => {
      if (active) setPromoVouchers(list);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleApplyVoucher = async (rawCode?: string) => {
    const target = (rawCode ?? voucherInput).trim().toUpperCase();
    setVoucherMessage(null);
    if (!target) {
      setVoucherMessage({ type: 'err', text: 'Masukkan kode voucher terlebih dahulu.' });
      return;
    }
    setVoucherChecking(true);
    try {
      const { voucher, error } = await lookupVoucherByCode(target);
      if (!voucher) {
        setAppliedVoucher(null);
        setVoucherMessage({ type: 'err', text: error || 'Kode voucher tidak berlaku.' });
      } else {
        setVoucherInput(voucher.code);
        setAppliedVoucher(voucher);
        setVoucherMessage({
          type: 'ok',
          text: `Voucher ${voucher.code} aktif — ${formatVoucherDiscount(voucher)}.`,
        });
      }
    } catch {
      setVoucherMessage({ type: 'err', text: 'Tidak dapat memverifikasi kode voucher saat ini.' });
    } finally {
      setVoucherChecking(false);
    }
  };

  const handleRemoveVoucher = () => {
    setAppliedVoucher(null);
    setVoucherInput('');
    setVoucherMessage(null);
  };

  const selectedService =
    activeServices.find((s) => s.id === serviceId) ??
    activeServices[0] ?? {
      id: 'konsultasi-umum',
      category: 'Tuning & ECU' as const,
      name: 'Konsultasi & Tuning',
      priceLabel: 'Sesuai konsultasi',
      durationLabel: '1 hari kerja',
      summary: '',
      includes: [],
      supportsOutOfTown: true,
    };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (turnstileMode === 'misconfigured') {
      setErrorMsg('Verifikasi keamanan Turnstile belum lengkap di server. Hubungi admin bengkel.');
      return;
    }

    if (!turnstileToken) {
      setErrorMsg('Silakan selesaikan verifikasi keamanan Cloudflare Turnstile terlebih dahulu.');
      return;
    }

    let activeUser = user;
    if (!activeUser) {
      activeUser = await onSignIn();
      if (!activeUser) {
        setErrorMsg('Silakan masuk dengan akun Google terlebih dahulu agar progres booking & notifikasi real-time tersimpan ke akun Anda.');
        return;
      }
    }

    const cleanPhone = customerPhone.replace(/[^0-9+\-\s]/g, '').trim();
    if (cleanPhone.length < 8 || cleanPhone.length > 20) {
      setErrorMsg('Nomor WhatsApp minimal 8 digit dan maksimal 20 karakter (angka, +, -, spasi).');
      return;
    }

    const cleanName = (customerName.trim() || activeUser.displayName || 'Pelanggan').trim();
    if (cleanName.length < 2) {
      setErrorMsg('Nama lengkap minimal 2 karakter.');
      return;
    }

    const cleanMotor = motorModel.trim();
    if (cleanMotor.length < 2) {
      setErrorMsg('Model motor minimal 2 karakter.');
      return;
    }

    if (orderType === 'out_of_town' && customerAddress.trim().length < 10) {
      setErrorMsg('Mohon lengkapi alamat pengiriman balik untuk order luar kota.');
      return;
    }

    setSubmitting(true);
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
        setErrorMsg(
          verifyData.error ||
            'Verifikasi keamanan Turnstile gagal atau kedaluwarsa. Silakan centang ulang.'
        );
        return;
      }

      const payload = {
        ownerUid: activeUser.uid,
        customerName: cleanName,
        customerPhone: cleanPhone,
        customerEmail: activeUser.email || '',
        customerAddress: orderType === 'out_of_town' ? customerAddress.trim() : '',
        customerCity: orderType === 'out_of_town' ? customerCity.trim() : 'Bandung',
        motorModel: cleanMotor,
        plateNumber: plateNumber.trim(),
        orderType,
        serviceId: selectedService.id,
        serviceName: selectedService.name,
        servicePriceLabel: selectedService.priceLabel,
        notes: notes.trim(),
        scheduledDate: orderType === 'onsite' ? scheduledDate : '',
        scheduledTime: orderType === 'onsite' ? scheduledTime : '',
        courierIn: orderType === 'out_of_town' ? courierIn : '',
        resiIn: orderType === 'out_of_town' ? resiIn.trim().toUpperCase() : '',
        voucherCode: appliedVoucher?.code || '',
        discountLabel: appliedVoucher ? formatVoucherDiscount(appliedVoucher) : '',
      };

      const res = await createBookingOrder(payload);
      const waUrl = buildCustomerBookingWaUrl(settings.whatsappNumber, {
        bookingCode: res.bookingCode,
        customerName: payload.customerName,
        motorModel: payload.motorModel,
        orderType: payload.orderType,
        serviceName: payload.serviceName,
        scheduledDate: payload.scheduledDate,
        scheduledTime: payload.scheduledTime,
        courierIn: payload.courierIn,
        resiIn: payload.resiIn,
        customerCity: payload.customerCity,
        notes: payload.notes,
        voucherCode: payload.voucherCode,
        discountLabel: payload.discountLabel,
      });

      const calendarUrl =
        payload.orderType === 'onsite' && payload.scheduledDate
          ? buildCustomerAddToCalendarUrl({
              bookingCode: res.bookingCode,
              motorModel: payload.motorModel,
              serviceName: payload.serviceName,
              scheduledDate: payload.scheduledDate,
              scheduledTime: payload.scheduledTime,
              location: [settings.address, settings.city].filter(Boolean).join(', '),
              notes: payload.notes,
            })
          : undefined;

      setConfirmation({
        bookingCode: res.bookingCode,
        waUrl,
        calendarUrl,
        orderType: payload.orderType,
        serviceName: payload.serviceName,
        motorModel: payload.motorModel,
        voucherCode: payload.voucherCode,
        discountLabel: payload.discountLabel,
      });
    } catch (err) {
      console.error(err);
      setTurnstileToken('');
      setTurnstileResetKey((k) => k + 1);
      const raw = err instanceof Error ? err.message : String(err || '');
      let detail = raw;
      try {
        const parsed = JSON.parse(raw) as { error?: string };
        if (typeof parsed?.error === 'string' && parsed.error.trim()) {
          detail = parsed.error.trim();
        }
      } catch {
        // Not JSON wrapped
      }
      const lower = detail.toLowerCase();
      if (lower.includes('permission') || lower.includes('insufficient')) {
        setErrorMsg('Gagal menyimpan booking: izin database ditolak. Pastikan akun Google Anda sudah terverifikasi dan coba lagi.');
      } else if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
        setErrorMsg('Gagal menyimpan booking: koneksi ke database terputus. Periksa internet Anda lalu coba lagi.');
      } else if (detail) {
        setErrorMsg(`Gagal menyimpan booking order: ${detail.slice(0, 180)}`);
      } else {
        setErrorMsg('Gagal menyimpan booking order. Periksa kembali data yang Anda isi dan coba lagi.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (confirmation) {
    return (
      <div className="bg-[#F6F6F4] min-h-[calc(100vh-4rem)] py-16 px-5 sm:px-8">
        <div className="max-w-2xl mx-auto bg-white border border-[#E0DFD9] rounded-lg p-8 sm:p-10 space-y-6">
          <div className="flex items-center gap-3 text-[#166534]">
            <Check className="w-6 h-6" />
            <h1 className="text-2xl font-bold tracking-tight text-[#141413]">
              Booking Order Berhasil Dibuat
            </h1>
          </div>

          <p className="text-sm sm:text-base text-[#52524E] leading-relaxed">
            Simpan kode booking di bawah ini untuk melacak status pengerjaan secara real-time. Klik tombol WhatsApp untuk langsung mengirim ringkasan booking otomatis ke admin AUNK GARAGE.
          </p>

          <div className="bg-[#F6F6F4] border border-[#E0DFD9] rounded-md p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[#52524E]">Kode Booking Anda</p>
              <p className="font-mono-num text-2xl sm:text-3xl font-bold text-[#141413] tracking-tight mt-0.5">
                {confirmation.bookingCode}
              </p>
              <p className="text-xs text-[#52524E] mt-1">
                {confirmation.motorModel} · {confirmation.serviceName}
              </p>
              {confirmation.voucherCode && (
                <p className="text-xs font-semibold text-[#166534] mt-1 font-mono-num">
                  Voucher Promo: {confirmation.voucherCode} ({confirmation.discountLabel})
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => handleCopyCode(confirmation.bookingCode)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-white border border-[#E0DFD9] hover:border-[#141413] rounded-md text-[#141413] transition-colors cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              {copied ? 'Tersalin' : 'Salin Kode'}
            </button>
          </div>

          {confirmation.orderType === 'out_of_town' && (
            <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-md p-5 space-y-1.5 text-sm text-[#7C2D12]">
              <p className="font-semibold">Alamat Pengiriman Unit / Part ke Bengkel:</p>
              <p>Penerima: AUNK GARAGE (UP: Divisi Luar Kota · {confirmation.bookingCode})</p>
              <p>{settings.address}, {settings.city}</p>
              <p className="font-mono-num">WA Penerima: +{settings.whatsappNumber}</p>
              <p className="text-xs pt-1 text-[#9A3412]">
                Jika Anda belum menginput nomor resi pengiriman, Anda dapat memasukkannya kapan saja melalui Dashboard Pelanggan.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <a
              href={confirmation.waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold bg-[#166534] hover:bg-[#14532D] text-white rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Konfirmasi Otomatis via WhatsApp
              <ExternalLink className="w-4 h-4" />
            </a>
            {confirmation.calendarUrl && (
              <a
                href={confirmation.calendarUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold bg-white border border-[#E0DFD9] hover:border-[#141413] text-[#141413] rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Calendar className="w-4 h-4 text-[#C2410C]" />
                Simpan ke Kalender HP
              </a>
            )}
            <button
              type="button"
              onClick={() => onNavigate('dashboard', { trackingCode: confirmation.bookingCode })}
              className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold bg-[#141413] hover:bg-[#2A2A27] text-white rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Buka Dashboard Pelanggan
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#F6F6F4] min-h-[calc(100vh-4rem)]">
      <section className="bg-white border-b border-[#E0DFD9]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-12 space-y-3">
          <p className="text-xs font-semibold text-[#C2410C]">Booking Order</p>
          <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#141413]">
            Atur Jadwal Servis atau Pengiriman Luar Kota
          </h1>
          <p className="text-sm sm:text-base text-[#52524E] max-w-2xl">
            Pilih metode datang langsung ke bengkel Bandung atau kirim motor/komponen dari luar kota menggunakan nomor resi ekspedisi.
          </p>
        </div>
      </section>

      {promoVouchers.length > 0 && (
        <section className="max-w-7xl mx-auto px-5 sm:px-8 pt-8">
          <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-lg p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#9A3412]">
              <Tag className="w-4 h-4 shrink-0" />
              <p className="text-sm font-bold">Promo Voucher Potongan Harga Tersedia</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {promoVouchers.map((v) => {
                const isUsed = appliedVoucher?.code === v.code;
                return (
                  <div
                    key={v.code}
                    className={`bg-white border rounded-md p-4 flex flex-col justify-between gap-3 ${
                      isUsed ? 'border-[#166534]' : 'border-[#FED7AA]'
                    }`}
                  >
                    <div className="space-y-1">
                      <p className="font-mono-num text-sm font-bold text-[#C2410C]">
                        {formatVoucherDiscount(v)}
                      </p>
                      <p className="text-sm font-semibold text-[#141413]">{v.title}</p>
                      {v.description && (
                        <p className="text-xs text-[#52524E] leading-relaxed">{v.description}</p>
                      )}
                      <p className="text-xs text-[#787770] font-mono-num">
                        Kode: <strong className="text-[#141413]">{v.code}</strong>
                        {v.expiresAt ? ` · s/d ${formatShortDate(v.expiresAt)}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleApplyVoucher(v.code)}
                      disabled={isUsed || voucherChecking}
                      className={`w-full px-3 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                        isUsed
                          ? 'bg-[#F0FDF4] text-[#166534] border border-[#BBF7D0]'
                          : 'bg-[#141413] hover:bg-[#C2410C] text-white'
                      }`}
                    >
                      {isUsed ? 'Sudah Digunakan' : 'Pakai Voucher Ini'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      <section className="max-w-7xl mx-auto px-5 sm:px-8 py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form onSubmit={handleSubmit} className="lg:col-span-8 bg-white border border-[#E0DFD9] rounded-lg p-6 sm:p-8 space-y-8">
          {/* Segmented Order Mode Switch */}
          <div className="space-y-2.5">
            <label className="block text-sm font-semibold text-[#141413]">Metode Pengerjaan</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setOrderType('onsite')}
                className={`p-4 rounded-md border text-left transition-colors cursor-pointer flex items-start gap-3 ${
                  orderType === 'onsite'
                    ? 'border-[#C2410C] bg-[#FFF7ED]/70'
                    : 'border-[#E0DFD9] hover:border-[#141413]/40'
                }`}
              >
                <Wrench className={`w-5 h-5 shrink-0 mt-0.5 ${orderType === 'onsite' ? 'text-[#C2410C]' : 'text-[#52524E]'}`} />
                <div>
                  <p className="text-sm font-semibold text-[#141413]">Datang ke Bengkel</p>
                  <p className="text-xs text-[#52524E] mt-0.5">Pilih tanggal & jam kedatangan di Bandung</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setOrderType('out_of_town')}
                className={`p-4 rounded-md border text-left transition-colors cursor-pointer flex items-start gap-3 ${
                  orderType === 'out_of_town'
                    ? 'border-[#C2410C] bg-[#FFF7ED]/70'
                    : 'border-[#E0DFD9] hover:border-[#141413]/40'
                }`}
              >
                <Package className={`w-5 h-5 shrink-0 mt-0.5 ${orderType === 'out_of_town' ? 'text-[#C2410C]' : 'text-[#52524E]'}`} />
                <div>
                  <p className="text-sm font-semibold text-[#141413]">Order Luar Kota (Resi)</p>
                  <p className="text-xs text-[#52524E] mt-0.5">Kirim part/unit via ekspedisi & lacak resi balik</p>
                </div>
              </button>
            </div>
          </div>

          {/* Service Selection */}
          <div className="space-y-4 pt-6 border-t border-[#EFEFEB]">
            <h2 className="text-base font-bold text-[#141413]">01. Layanan & Data Kendaraan</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="service-select" className="block text-xs font-medium text-[#52524E] mb-1.5">
                  Paket Layanan
                </label>
                <select
                  id="service-select"
                  value={serviceId}
                  onChange={(e) => setServiceId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F6F6F4] border border-[#E0DFD9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30 focus:border-[#C2410C]"
                >
                  {activeServices.map((svc) => (
                    <option key={svc.id} value={svc.id}>
                      {svc.name} — {svc.priceLabel} ({svc.durationLabel})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="motor-model" className="block text-xs font-medium text-[#52524E] mb-1.5">
                  Merek, Tipe & Tahun Motor *
                </label>
                <input
                  id="motor-model"
                  required
                  minLength={2}
                  maxLength={100}
                  value={motorModel}
                  onChange={(e) => setMotorModel(e.target.value)}
                  placeholder="Contoh: Kawasaki ZX-25R 2023"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E0DFD9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30 focus:border-[#C2410C]"
                />
              </div>
              <div>
                <label htmlFor="plate-number" className="block text-xs font-medium text-[#52524E] mb-1.5">
                  Nomor Polisi (Opsional untuk kirim part)
                </label>
                <input
                  id="plate-number"
                  maxLength={20}
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(e.target.value.toUpperCase())}
                  placeholder="Contoh: D 4812 AG"
                  className="w-full px-3.5 py-2.5 text-sm font-mono-num bg-white border border-[#E0DFD9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30 focus:border-[#C2410C]"
                />
              </div>
            </div>
          </div>

          {/* Schedule OR Out-of-Town Shipping */}
          {orderType === 'onsite' ? (
            <div className="space-y-4 pt-6 border-t border-[#EFEFEB]">
              <h2 className="text-base font-bold text-[#141413]">02. Pilih Jadwal Kedatangan</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="sched-date" className="block text-xs font-medium text-[#52524E] mb-1.5">
                    Tanggal Servis *
                  </label>
                  <input
                    id="sched-date"
                    type="date"
                    required
                    value={scheduledDate}
                    min={new Date().toISOString().split('T')[0]}
                    onChange={(e) => setScheduledDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-mono-num bg-white border border-[#E0DFD9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30 focus:border-[#C2410C]"
                  />
                </div>
                <div>
                  <span className="block text-xs font-medium text-[#52524E] mb-1.5">Slot Jam (WIB) *</span>
                  <div className="flex flex-wrap gap-2">
                    {TIME_SLOTS.map((slot) => (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setScheduledTime(slot)}
                        className={`px-3 py-2 text-xs font-mono-num font-semibold rounded-md border transition-colors cursor-pointer ${
                          scheduledTime === slot
                            ? 'bg-[#141413] text-white border-[#141413]'
                            : 'bg-white text-[#52524E] border-[#E0DFD9] hover:border-[#141413]'
                        }`}
                      >
                        {slot}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4 pt-6 border-t border-[#EFEFEB]">
              <h2 className="text-base font-bold text-[#141413]">02. Data Pengiriman Luar Kota</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="courier-in" className="block text-xs font-medium text-[#52524E] mb-1.5">
                    Ekspedisi / Towing Pengiriman Masuk
                  </label>
                  <select
                    id="courier-in"
                    value={courierIn}
                    onChange={(e) => setCourierIn(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E0DFD9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30 focus:border-[#C2410C]"
                  >
                    {COURIER_OPTIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="resi-in" className="block text-xs font-medium text-[#52524E] mb-1.5">
                    Nomor Resi Masuk (Bisa menyusul di Dashboard)
                  </label>
                  <input
                    id="resi-in"
                    maxLength={64}
                    value={resiIn}
                    onChange={(e) => setResiIn(e.target.value.toUpperCase())}
                    placeholder="Contoh: JTR0092817263"
                    className="w-full px-3.5 py-2.5 text-sm font-mono-num bg-white border border-[#E0DFD9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30 focus:border-[#C2410C]"
                  />
                </div>
                <div>
                  <label htmlFor="customer-city" className="block text-xs font-medium text-[#52524E] mb-1.5">
                    Kota Asal / Tujuan Kirim Balik *
                  </label>
                  <input
                    id="customer-city"
                    required
                    maxLength={80}
                    value={customerCity}
                    onChange={(e) => setCustomerCity(e.target.value)}
                    placeholder="Contoh: Surabaya, Jawa Timur"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E0DFD9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30 focus:border-[#C2410C]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="customer-address" className="block text-xs font-medium text-[#52524E] mb-1.5">
                    Alamat Lengkap untuk Pengiriman Balik *
                  </label>
                  <textarea
                    id="customer-address"
                    required
                    rows={2}
                    maxLength={280}
                    value={customerAddress}
                    onChange={(e) => setCustomerAddress(e.target.value)}
                    placeholder="Nama jalan, nomor rumah, RT/RW, kecamatan, kode pos"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E0DFD9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30 focus:border-[#C2410C]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Customer Contact */}
          <div className="space-y-4 pt-6 border-t border-[#EFEFEB]">
            <h2 className="text-base font-bold text-[#141413]">03. Kontak Pemesan & Keluhan</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cust-name" className="block text-xs font-medium text-[#52524E] mb-1.5">
                  Nama Lengkap *
                </label>
                <input
                  id="cust-name"
                  required
                  minLength={2}
                  maxLength={80}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Nama lengkap sesuai WhatsApp"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E0DFD9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30 focus:border-[#C2410C]"
                />
              </div>
              <div>
                <label htmlFor="cust-phone" className="block text-xs font-medium text-[#52524E] mb-1.5">
                  Nomor WhatsApp Aktif *
                </label>
                <input
                  id="cust-phone"
                  required
                  type="tel"
                  maxLength={20}
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Contoh: 081234567890"
                  className="w-full px-3.5 py-2.5 text-sm font-mono-num bg-white border border-[#E0DFD9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30 focus:border-[#C2410C]"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="cust-notes" className="block text-xs font-medium text-[#52524E] mb-1.5">
                  Spesifikasi Modifikasi / Keluhan / Target Tenaga
                </label>
                <textarea
                  id="cust-notes"
                  rows={3}
                  maxLength={600}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Misal: knalpot sudah full system, filter racing, minta setingan aman untuk bensin RON 92."
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E0DFD9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30 focus:border-[#C2410C]"
                />
              </div>
            </div>
          </div>

          {/* Voucher Discount Code */}
          <div className="space-y-3 pt-6 border-t border-[#EFEFEB]">
            <h2 className="text-base font-bold text-[#141413]">04. Voucher Potongan Harga (Opsional)</h2>
            <p className="text-xs text-[#52524E]">
              Punya kode promo dari AUNK GARAGE? Masukkan di sini atau klik salah satu promo di atas untuk langsung diterapkan.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <label htmlFor="booking-voucher-input" className="sr-only">
                Kode Voucher Potongan Harga
              </label>
              <input
                id="booking-voucher-input"
                type="text"
                maxLength={24}
                disabled={Boolean(appliedVoucher)}
                value={voucherInput}
                onChange={(e) =>
                  setVoucherInput(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))
                }
                placeholder="Masukkan kode voucher, mis. AUNK-PROMO"
                className="flex-1 px-3.5 py-2.5 text-sm font-mono-num bg-[#F6F6F4] border border-[#E0DFD9] rounded-md disabled:opacity-70 focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30 focus:border-[#C2410C]"
              />
              {appliedVoucher ? (
                <button
                  type="button"
                  onClick={handleRemoveVoucher}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold border border-[#E0DFD9] hover:border-[#B91C1C] text-[#52524E] hover:text-[#B91C1C] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                  Hapus
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleApplyVoucher()}
                  disabled={voucherChecking}
                  className="px-5 py-2.5 text-sm font-semibold bg-[#141413] hover:bg-[#C2410C] text-white rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
                >
                  {voucherChecking ? 'Memeriksa...' : 'Terapkan'}
                </button>
              )}
            </div>
            {voucherMessage && (
              <p
                className={`text-xs font-medium ${
                  voucherMessage.type === 'ok' ? 'text-[#166534]' : 'text-[#B91C1C]'
                }`}
              >
                {voucherMessage.text}
              </p>
            )}
          </div>

          {/* Cloudflare Turnstile Verification */}
          <div className="space-y-2.5 pt-6 border-t border-[#EFEFEB]">
            <h2 className="text-base font-bold text-[#141413]">05. Verifikasi Keamanan</h2>
            <p className="text-xs text-[#52524E]">
              Selesaikan verifikasi di bawah ini untuk melindungi form booking dari spam otomatis.
            </p>
            <TurnstileWidget
              action="booking_submit"
              resetKey={turnstileResetKey}
              onModeDetected={setTurnstileMode}
              onTokenChange={(token) => {
                setTurnstileToken(token);
                if (token && errorMsg.includes('Turnstile')) {
                  setErrorMsg('');
                }
              }}
            />
          </div>

          {errorMsg && (
            <p className="text-sm font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 rounded-md">
              {errorMsg}
            </p>
          )}

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-xs text-[#52524E]">
              {user
                ? `Masuk sebagai ${user.email}`
                : 'Saat menekan kirim, Anda akan diminta masuk dengan Google agar tracking & notifikasi terhubung ke akun Anda.'}
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold bg-[#C2410C] hover:bg-[#9A3412] text-white rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Menyimpan Booking...' : 'Kirim Booking & Lanjut WA'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>

        {/* Right Summary Panel */}
        <aside className="lg:col-span-4 space-y-6">
          <div className="bg-white border border-[#E0DFD9] rounded-lg p-6 space-y-4">
            <p className="text-xs font-semibold text-[#52524E]">Ringkasan Paket</p>
            <div>
              <h3 className="text-lg font-bold text-[#141413]">{selectedService.name}</h3>
              <p className="text-base font-semibold font-mono-num text-[#C2410C] mt-1">
                {selectedService.priceLabel}
              </p>
              <p className="text-xs text-[#52524E] mt-1 font-mono-num">
                Estimasi durasi: {selectedService.durationLabel}
              </p>
            </div>
            <p className="text-sm text-[#52524E] leading-relaxed">{selectedService.summary}</p>
            <ul className="space-y-2 pt-3 border-t border-[#EFEFEB]">
              {selectedService.includes.map((inc) => (
                <li key={inc} className="text-xs text-[#141413] flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-[#166534] shrink-0 mt-0.5" />
                  <span>{inc}</span>
                </li>
              ))}
            </ul>
            {appliedVoucher && (
              <div className="pt-3 border-t border-[#EFEFEB] space-y-0.5">
                <p className="text-xs text-[#52524E]">Voucher Diterapkan</p>
                <p className="text-sm font-bold font-mono-num text-[#166534]">
                  {appliedVoucher.code} · {formatVoucherDiscount(appliedVoucher)}
                </p>
                {appliedVoucher.minOrderNote && (
                  <p className="text-xs text-[#787770]">{appliedVoucher.minOrderNote}</p>
                )}
              </div>
            )}
          </div>

          <div className="bg-[#141413] text-white rounded-lg p-6 space-y-3">
            <div className="flex items-center gap-2 text-[#FDBA74]">
              <MapPin className="w-4 h-4 shrink-0" />
              <p className="text-xs font-semibold">Alamat Bengkel & Tujuan Kirim</p>
            </div>
            <p className="text-sm text-[#E6E5DF] leading-relaxed">
              AUNK GARAGE
              <br />
              {settings.address}
              <br />
              {settings.city}
            </p>
            <p className="text-xs font-mono-num text-[#A8A7A0]">
              {settings.openDays} · {settings.openTime}–{settings.closeTime} WIB
            </p>
          </div>
        </aside>
      </section>
    </div>
  );
}
