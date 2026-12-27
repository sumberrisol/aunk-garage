import type { Timestamp } from 'firebase/firestore';

export type PageRoute = 'beranda' | 'layanan' | 'booking' | 'dashboard' | 'admin';

export type OrderType = 'onsite' | 'out_of_town';

export type OrderStatus =
  | 'menunggu_konfirmasi'
  | 'terjadwal'
  | 'menunggu_pengiriman'
  | 'paket_dikirim'
  | 'paket_diterima'
  | 'inspeksi_awal'
  | 'proses_pengerjaan'
  | 'uji_dyno_qc'
  | 'siap_diambil'
  | 'siap_kirim_balik'
  | 'dikirim_balik'
  | 'selesai'
  | 'dibatalkan';

export interface WorkshopSettings {
  isOpenOverride: 'auto' | 'open' | 'closed';
  openTime: string;
  closeTime: string;
  openDays: string;
  whatsappNumber: string;
  address: string;
  city: string;
  announcement: string;
  mapLat?: string;
  mapLng?: string;
  holidayStartDate?: string;
  holidayEndDate?: string;
  holidayStartTime?: string;
  holidayEndTime?: string;
  holidayNote?: string;
  updatedAt?: Timestamp;
  updatedBy?: string;
}

export interface OrderRecord {
  id: string;
  bookingCode: string;
  ownerUid: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  customerAddress: string;
  customerCity: string;
  motorModel: string;
  plateNumber: string;
  orderType: OrderType;
  serviceId: string;
  serviceName: string;
  servicePriceLabel: string;
  notes: string;
  scheduledDate: string;
  scheduledTime: string;
  status: OrderStatus;
  progressPercent: number;
  courierIn: string;
  resiIn: string;
  shippingInStatus: string;
  courierOut: string;
  resiOut: string;
  shippingOutStatus: string;
  mechanicNote: string;
  estimatedDone: string;
  voucherCode?: string;
  discountLabel?: string;
  calendarEventId?: string;
  calendarEventLink?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PublicTrackingRecord {
  bookingCode: string;
  orderId: string;
  ownerUid: string;
  motorModel: string;
  orderType: OrderType;
  serviceName: string;
  status: OrderStatus;
  progressPercent: number;
  courierIn: string;
  resiIn: string;
  shippingInStatus: string;
  courierOut: string;
  resiOut: string;
  shippingOutStatus: string;
  scheduledDate: string;
  scheduledTime: string;
  mechanicNote: string;
  estimatedDone: string;
  updatedAt?: Timestamp;
}

export interface TimelineEvent {
  id: string;
  title: string;
  detail: string;
  status: OrderStatus;
  actorRole: 'customer' | 'admin' | 'system';
  ownerUid: string;
  createdAt?: Timestamp;
}

export interface NotificationItem {
  id: string;
  recipientUid: string;
  orderId: string;
  bookingCode: string;
  title: string;
  message: string;
  type: 'booking' | 'status' | 'shipping_in' | 'shipping_out';
  isRead: boolean;
  createdAt?: Timestamp;
}

export interface TestimonialItem {
  id: string;
  ownerUid: string;
  authorName: string;
  motorModel: string;
  city: string;
  serviceType: string;
  rating: number;
  comment: string;
  outcome: string;
  createdAt?: Timestamp;
}

export interface ServiceCatalogItem {
  id: string;
  category: 'Tuning & ECU' | 'Mesin & Bore Up' | 'Custom Modifikasi' | 'Paket Luar Kota';
  name: string;
  priceLabel: string;
  durationLabel: string;
  summary: string;
  includes: string[];
  supportsOutOfTown: boolean;
  featured?: boolean;
  isActive?: boolean;
  sortOrder?: number;
  updatedAt?: Timestamp;
  updatedBy?: string;
}

export interface VoucherItem {
  code: string;
  title: string;
  description: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  minOrderNote: string;
  maxUses: number;
  usedCount: number;
  expiresAt: string;
  isActive: boolean;
  showOnBooking: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type ThemePreset = 'stone_copper' | 'obsidian_amber' | 'slate_cobalt' | 'ivory_pine';
export type LayoutTemplate = 'editorial_split' | 'centered_showcase' | 'compact_industrial';
export type CornerStyle = 'sharp' | 'rounded' | 'soft';

export interface ShippingStepItem {
  num: string;
  title: string;
  desc: string;
}

export interface PortfolioCaseItem {
  id: string;
  title: string;
  metric: string;
  beforeAfter: string;
  location: string;
  image: string;
  description: string;
}

export interface SiteConfig {
  themePreset: ThemePreset;
  layoutTemplate: LayoutTemplate;
  cornerStyle: CornerStyle;
  customAccentHex: string;
  brandName: string;
  titleTagline: string;
  navLabels: {
    beranda: string;
    layanan: string;
    booking: string;
    dashboard: string;
    ctaButton: string;
  };
  visiblePages: {
    layanan: boolean;
    booking: boolean;
    dashboard: boolean;
  };
  sections: {
    quickTrack: boolean;
    services: boolean;
    outOfTown: boolean;
    portfolio: boolean;
    testimonials: boolean;
    ctaBanner: boolean;
  };
  copy: {
    heroTitle: string;
    heroSubtitle: string;
    heroPrimaryCta: string;
    heroSecondaryCta: string;
    heroWaLinkLabel: string;
    servicesKicker: string;
    servicesTitle: string;
    outOfTownKicker: string;
    outOfTownTitle: string;
    outOfTownSubtitle: string;
    outOfTownCta: string;
    portfolioKicker: string;
    portfolioTitle: string;
    testimonialsKicker: string;
    testimonialsTitle: string;
    ctaBannerTitle: string;
    ctaBannerPrimary: string;
    ctaBannerSecondary: string;
  };
  images: {
    heroDyno: string;
    ecuTuning: string;
    customMod: string;
    engineRebuild: string;
    outOfTownCrate: string;
  };
  shippingSteps: ShippingStepItem[];
  portfolioCases: PortfolioCaseItem[];
  header: {
    showAnnouncementBar: boolean;
    announcementText: string;
    isSticky: boolean;
    showCtaButton: boolean;
    logoUrl: string;
  };
  footer: {
    description: string;
    pagesHeading: string;
    contactHeading: string;
    waLinkLabel: string;
    copyrightText: string;
    bottomTagline: string;
    showAdminLink: boolean;
    instagramUrl: string;
    tiktokUrl: string;
    youtubeUrl: string;
  };
  updatedAt?: Timestamp;
  updatedBy?: string;
}

export type SiteMediaSlot = 'logo' | 'heroDyno' | 'ecuTuning' | 'customMod' | 'engineRebuild' | 'outOfTownCrate';

export interface SiteMediaDoc {
  id: SiteMediaSlot;
  dataUrl: string;
  mimeType: 'image/webp' | 'image/jpeg' | 'image/png';
  width: number;
  height: number;
  sizeBytes: number;
  updatedAt?: Timestamp;
  updatedBy?: string;
}

export type SiteMediaMap = Partial<Record<SiteMediaSlot, SiteMediaDoc>>;

export interface AdminEmailEntry {
  email: string;
  name: string;
  role: 'owner' | 'admin';
  addedBy: string;
  addedAt?: Timestamp;
}

export interface IntegrationConfig {
  calendarId: string;
  calendarName: string;
  inviteBothAdmins: boolean;
  autoSyncCalendar: boolean;
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  lastCalendarSyncAt?: Timestamp;
  lastSheetExportAt?: Timestamp;
  lastSheetBookingCount?: number;
  lastSheetCustomerCount?: number;
  updatedAt?: Timestamp;
  updatedBy?: string;
}
