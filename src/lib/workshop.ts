import type { OrderRecord, OrderStatus, PublicTrackingRecord, VoucherItem, WorkshopSettings } from './types';
import { ORDER_STATUS_META } from './data';

/**
 * Hitung status buka/tutup bengkel berdasarkan zona waktu WIB (UTC+7)
 * kecuali admin mengatur override manual 'open' atau 'closed'.
 */
export function getWorkshopOpenState(settings: WorkshopSettings): {
  isOpen: boolean;
  label: string;
  detail: string;
} {
  if (settings.isOpenOverride === 'open') {
    return {
      isOpen: true,
      label: 'SEDANG BUKA',
      detail: `Jadwal reguler ${settings.openDays}, ${settings.openTime}–${settings.closeTime} WIB`,
    };
  }
  if (settings.isOpenOverride === 'closed') {
    return {
      isOpen: false,
      label: 'SEDANG TUTUP',
      detail: `Buka kembali sesuai jadwal ${settings.openDays}, ${settings.openTime}–${settings.closeTime} WIB`,
    };
  }

  // Hitung jam sekarang di WIB (Asia/Jakarta)
  try {
    const now = new Date();
    const wibFormatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = wibFormatter.formatToParts(now);
    const weekday = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '10');
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');

    const [openH, openM] = settings.openTime.split(':').map(Number);
    const [closeH, closeM] = settings.closeTime.split(':').map(Number);
    const currentTotal = hour * 60 + minute;
    const openTotal = openH * 60 + openM;
    const closeTotal = closeH * 60 + closeM;

    const isSunday = weekday === 'Sun';
    const isWithinHours = currentTotal >= openTotal && currentTotal < closeTotal;

    if (!isSunday && isWithinHours) {
      return {
        isOpen: true,
        label: 'SEDANG BUKA',
        detail: `Tutup pukul ${settings.closeTime} WIB · ${settings.openDays}`,
      };
    }

    return {
      isOpen: false,
      label: 'SEDANG TUTUP',
      detail: isSunday
        ? `Libur hari Minggu · Buka Senin ${settings.openTime} WIB`
        : `Jam operasional ${settings.openDays}, ${settings.openTime}–${settings.closeTime} WIB`,
    };
  } catch {
    return {
      isOpen: true,
      label: 'SEDANG BUKA',
      detail: `${settings.openDays}, ${settings.openTime}–${settings.closeTime} WIB`,
    };
  }
}

export function generateBookingCode(): string {
  const year = new Date().getFullYear();
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `AG-${year}-${rand}`;
}

export function generateVoucherCode(prefix = 'AUNK'): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  const cleanPrefix = prefix.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'AUNK';
  return `${cleanPrefix}-${suffix}`;
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatVoucherDiscount(v: Pick<VoucherItem, 'discountType' | 'discountValue'>): string {
  if (v.discountType === 'percent') {
    return `Diskon ${v.discountValue}%`;
  }
  return `Potongan ${formatRupiah(v.discountValue)}`;
}

export function getVoucherEligibility(v: VoucherItem): { valid: boolean; reason?: string } {
  if (!v.isActive) {
    return { valid: false, reason: 'Voucher sedang tidak aktif.' };
  }
  if (v.maxUses > 0 && v.usedCount >= v.maxUses) {
    return { valid: false, reason: 'Kuota penggunaan voucher sudah habis.' };
  }
  if (v.expiresAt) {
    const todayStr = new Date().toISOString().split('T')[0];
    if (v.expiresAt < todayStr) {
      return { valid: false, reason: `Voucher sudah kedaluwarsa (${formatShortDate(v.expiresAt)}).` };
    }
  }
  return { valid: true };
}

export function makeSafeId(prefix: string): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function formatTimestamp(ts?: { toDate?: () => Date } | null): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Baru saja';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(ts.toDate());
  } catch {
    return '—';
  }
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr) return 'Fleksibel';
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d) return dateStr;
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date(y, m - 1, d));
  } catch {
    return dateStr;
  }
}

export function sanitizePhoneForWa(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('62')) return digits;
  return digits;
}

export function buildCustomerBookingWaUrl(
  workshopWa: string,
  order: Pick<
    OrderRecord,
    | 'bookingCode'
    | 'customerName'
    | 'motorModel'
    | 'orderType'
    | 'serviceName'
    | 'scheduledDate'
    | 'scheduledTime'
    | 'courierIn'
    | 'resiIn'
    | 'customerCity'
    | 'notes'
    | 'voucherCode'
    | 'discountLabel'
  >
): string {
  const cleanWa = sanitizePhoneForWa(workshopWa);
  const lines = [
    `Halo AUNK GARAGE, saya ingin konfirmasi booking order:`,
    ``,
    `Kode Booking: ${order.bookingCode}`,
    `Nama: ${order.customerName}`,
    `Jenis Order: ${order.orderType === 'out_of_town' ? 'Luar Kota (Kirim Ekspedisi)' : 'Datang ke Bengkel'}`,
    `Motor: ${order.motorModel}`,
    `Layanan: ${order.serviceName}`,
  ];

  if (order.voucherCode) {
    lines.push(`Voucher Promo: ${order.voucherCode}${order.discountLabel ? ` (${order.discountLabel})` : ''}`);
  }

  if (order.orderType === 'onsite') {
    lines.push(`Jadwal: ${formatShortDate(order.scheduledDate)} pukul ${order.scheduledTime} WIB`);
  } else {
    lines.push(`Kota Asal: ${order.customerCity || '-'}`);
    lines.push(`Kurir Masuk: ${order.courierIn || 'Belum ditentukan'}`);
    lines.push(`Resi Masuk: ${order.resiIn || 'Menyusul di Dashboard'}`);
  }

  if (order.notes) {
    lines.push(`Catatan: ${order.notes}`);
  }

  lines.push(``, `Mohon konfirmasi jadwal dan instruksi selanjutnya. Terima kasih.`);
  return `https://wa.me/${cleanWa}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function buildAdminToCustomerWaUrl(
  order: OrderRecord
): string {
  const cleanWa = sanitizePhoneForWa(order.customerPhone);
  const statusLabel = ORDER_STATUS_META[order.status]?.label ?? order.status;
  const lines = [
    `Halo ${order.customerName}, ini update terbaru dari AUNK GARAGE.`,
    ``,
    `Kode Booking: ${order.bookingCode}`,
    `Motor: ${order.motorModel}`,
    `Status Terbaru: ${statusLabel} (${order.progressPercent}%)`,
  ];

  if (order.mechanicNote) {
    lines.push(`Catatan Mekanik: ${order.mechanicNote}`);
  }
  if (order.resiOut) {
    lines.push(`Pengiriman Balik: ${order.courierOut || 'Ekspedisi'} — Resi: ${order.resiOut}`);
  }
  if (order.estimatedDone) {
    lines.push(`Estimasi Selesai: ${order.estimatedDone}`);
  }

  lines.push(``, `Pantau progres lengkap kapan saja melalui Dashboard Pelanggan dengan kode ${order.bookingCode}.`);
  return `https://wa.me/${cleanWa}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function buildTrackingShareWaUrl(
  workshopWa: string,
  tracking: PublicTrackingRecord
): string {
  const cleanWa = sanitizePhoneForWa(workshopWa);
  const statusLabel = ORDER_STATUS_META[tracking.status]?.label ?? tracking.status;
  const text = `Halo AUNK GARAGE, saya ingin menanyakan progres order ${tracking.bookingCode} (${tracking.motorModel} — ${tracking.serviceName}). Status di web saat ini: ${statusLabel}.`;
  return `https://wa.me/${cleanWa}?text=${encodeURIComponent(text)}`;
}

export function getStatusToneClass(status: OrderStatus): string {
  const tone = ORDER_STATUS_META[status]?.tone ?? 'neutral';
  switch (tone) {
    case 'pine':
      return 'text-[#166534]';
    case 'amber':
      return 'text-[#B45309]';
    case 'accent':
      return 'text-[#C2410C]';
    case 'crimson':
      return 'text-[#B91C1C]';
    default:
      return 'text-[#52524E]';
  }
}

export function buildCourierCheckUrl(courier: string, resi: string): string | null {
  if (!resi.trim()) return null;
  const lower = courier.toLowerCase();
  if (lower.includes('jne')) return `https://www.jne.co.id/tracking-package`;
  if (lower.includes('j&t')) return `https://jet.co.id/track`;
  if (lower.includes('pos')) return `https://www.posindonesia.co.id/id/tracking`;
  if (lower.includes('sicepat')) return `https://www.sicepat.com/checkAwb`;
  if (lower.includes('indah')) return `https://www.indahonline.com/tracking`;
  return null;
}
