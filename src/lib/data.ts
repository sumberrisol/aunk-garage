import type {
  CornerStyle,
  LayoutTemplate,
  OrderStatus,
  ServiceCatalogItem,
  ShippingStepItem,
  SiteConfig,
  TestimonialItem,
  ThemePreset,
  WorkshopSettings,
} from './types';

export const IMAGES = {
  heroDyno: '/src/assets/images/hero_bara_moto_dyno_1798011466560.jpg',
  ecuTuning: '/src/assets/images/service_ecu_tuning_1798011466803.jpg',
  customMod: '/src/assets/images/service_custom_mod_1798011465080.jpg',
  engineRebuild: '/src/assets/images/service_engine_rebuild_1798011467573.jpg',
  outOfTownCrate: '/src/assets/images/service_out_of_town_crate_1798011466615.jpg',
} as const;

export const DEFAULT_WORKSHOP_SETTINGS: WorkshopSettings = {
  isOpenOverride: 'auto',
  openTime: '09:00',
  closeTime: '18:00',
  openDays: 'Senin – Sabtu',
  whatsappNumber: '6281234567890',
  address: 'Jl. Setiabudi Industri No. 48, Sukasari',
  city: 'Bandung, Jawa Barat 40154',
  announcement: 'Slot dyno tuning minggu ini tersisa 4 jadwal. Layanan kirim luar kota tersedia setiap hari kerja.',
  mapLat: '',
  mapLng: '',
  holidayStartDate: '',
  holidayEndDate: '',
  holidayStartTime: '',
  holidayEndTime: '',
  holidayNote: '',
};

export const TIME_SLOTS = ['09:00', '10:30', '13:00', '14:30', '16:00'];

export const COURIER_OPTIONS = [
  'JNE Trucking (JTR)',
  'J&T Cargo',
  'Indah Logistik Cargo',
  'Towing Khusus Motor (Door-to-Door)',
  'KIB Cepat / Kalog',
  'Pos Indonesia Kargo',
  'SiCepat Gokil',
  'Kurir Lainnya',
];

export const SERVICE_CATALOG: ServiceCatalogItem[] = [
  {
    id: 'dyno-remap-ecu',
    category: 'Tuning & ECU',
    name: 'Dyno Tuning & Remap ECU',
    priceLabel: 'Mulai Rp 850.000',
    durationLabel: '3–4 jam',
    summary: 'Kalibrasi AFR, timing pengapian, dan bukaan throttle di atas dynamometer untuk akselerasi halus serta tenaga optimal.',
    includes: ['Laporan grafik dyno sebelum & sesudah', 'Kalibrasi AFR & ignition map', 'Penyesuaian limiter RPM aman', 'Uji jalan & pengecekan suhu mesin'],
    supportsOutOfTown: true,
    featured: true,
  },
  {
    id: 'ecu-stand-alone',
    category: 'Tuning & ECU',
    name: 'Setting ECU Standalone / Piggyback',
    priceLabel: 'Mulai Rp 1.450.000',
    durationLabel: '1 hari kerja',
    summary: 'Pemasangan dan pemetaan penuh ECU aftermarket (aRacer, Juken, BRT, Vortex) khusus harian kencang atau track day.',
    includes: ['Wiring rapi sesuai jalur standar', 'Dual map (Harian & Performa)', 'Quickshifter & launch control calibration', 'Backup file map untuk pelanggan'],
    supportsOutOfTown: true,
  },
  {
    id: 'bore-up-harian',
    category: 'Mesin & Bore Up',
    name: 'Paket Bore Up & Porting CNC Harian',
    priceLabel: 'Mulai Rp 3.200.000',
    durationLabel: '4–6 hari kerja',
    summary: 'Peningkatan kapasitas silinder presisi dengan piston forged, porting Polish head, dan kalkulasi kompresi harian aman.',
    includes: ['Pengukuran dial bore & clearance piston', 'Porting & balancing noken as', 'Upgrade kopling/CVT pendukung', 'Running-in & cetak hasil dyno'],
    supportsOutOfTown: true,
    featured: true,
  },
  {
    id: 'cvt-tune-matic',
    category: 'Mesin & Bore Up',
    name: 'Tuning CVT & Kirian Presisi',
    priceLabel: 'Mulai Rp 450.000',
    durationLabel: '2 jam',
    summary: 'Bubut derajat pulley, penyesuaian bobot roller, dan per CVT untuk tarikan bawah responsif tanpa getaran gredeg.',
    includes: ['Pembersihan menyeluruh area CVT', 'Bubut jalur roller & kemiringan pulley', 'Cek kampas ganda & mangkok', 'Garansi setel ulang 14 hari'],
    supportsOutOfTown: true,
  },
  {
    id: 'custom-body-fab',
    category: 'Custom Modifikasi',
    name: 'Custom Modifikasi & Fabrikasi Frame',
    priceLabel: 'Mulai Rp 8.500.000',
    durationLabel: '3–5 minggu',
    summary: 'Konsep cafe racer, scrambler, tracker, atau bobber dengan pengelasan TIG rapi, tangki pelat custom, dan pengecatan oven.',
    includes: ['Sketsa proporsi & konsultasi ergonomi', 'Subframe & bracket las TIG stainless', 'Custom jok kulit & sistem kelistrikan baru', 'Laporan progres berkala di dashboard'],
    supportsOutOfTown: true,
    featured: true,
  },
  {
    id: 'custom-exhaust-tig',
    category: 'Custom Modifikasi',
    name: 'Header & Knalpot Full System TIG',
    priceLabel: 'Mulai Rp 1.800.000',
    durationLabel: '3–4 hari kerja',
    summary: 'Pembuatan leher knalpot bending & las cacing stainless 304 disesuaikan spesifikasi cc dan karakter suara yang diinginkan.',
    includes: ['Fitting langsung sesuai lekuk mesin', 'Las TIG argon purging rapi', 'Uji db & karakter torsi menengah', 'Finishing satin brushed atau sandblast'],
    supportsOutOfTown: true,
  },
  {
    id: 'kirim-ecu-luar-kota',
    category: 'Paket Luar Kota',
    name: 'Mail-In Remap ECU / Kirim Part Mesin',
    priceLabel: 'Mulai Rp 750.000',
    durationLabel: '2–3 hari di bengkel',
    summary: 'Cukup kirim ECU, cylinder head, atau blok mesin via ekspedisi kargo. Lacak posisi resi masuk, pengerjaan, dan resi balik secara real-time.',
    includes: ['Packing ulang busa tebal & kayu opsional', 'Update foto & video QC di dashboard', 'Input resi pengiriman balik otomatis', 'Notifikasi real-time setiap tahap'],
    supportsOutOfTown: true,
    featured: true,
  },
  {
    id: 'kirim-unit-towing',
    category: 'Paket Luar Kota',
    name: 'Towing Motor Luar Kota (Full Build / Tuning)',
    priceLabel: 'Sesuai jarak',
    durationLabel: 'Sesuai paket',
    summary: 'Terima pengiriman motor utuh dari seluruh Indonesia menggunakan towing atau kargo khusus lengkap dengan pengecekan fisik saat tiba.',
    includes: ['Berita acara & cek fisik saat unit diterima', 'Penyimpanan indoor beratap & aman', 'Pelacakan status pengerjaan langkah demi langkah', 'Koordinasi penjemputan & resi balik'],
    supportsOutOfTown: true,
  },
];

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; shortLabel: string; progress: number; tone: 'neutral' | 'amber' | 'pine' | 'accent' | 'crimson' }
> = {
  menunggu_konfirmasi: { label: 'Menunggu Konfirmasi', shortLabel: 'Konfirmasi', progress: 10, tone: 'amber' },
  terjadwal: { label: 'Jadwal Dikonfirmasi', shortLabel: 'Terjadwal', progress: 20, tone: 'neutral' },
  menunggu_pengiriman: { label: 'Menunggu Resi Pengiriman', shortLabel: 'Tunggu Resi', progress: 12, tone: 'amber' },
  paket_dikirim: { label: 'Paket Dalam Perjalanan', shortLabel: 'Transit Masuk', progress: 25, tone: 'amber' },
  paket_diterima: { label: 'Paket / Unit Diterima', shortLabel: 'Diterima', progress: 38, tone: 'neutral' },
  inspeksi_awal: { label: 'Inspeksi Awal & Diagnosa', shortLabel: 'Inspeksi', progress: 48, tone: 'neutral' },
  proses_pengerjaan: { label: 'Proses Pengerjaan', shortLabel: 'Dikerjakan', progress: 65, tone: 'accent' },
  uji_dyno_qc: { label: 'Uji Dyno & Quality Control', shortLabel: 'Dyno & QC', progress: 80, tone: 'accent' },
  siap_diambil: { label: 'Siap Diambil di Bengkel', shortLabel: 'Siap Ambil', progress: 92, tone: 'pine' },
  siap_kirim_balik: { label: 'Packing & Siap Kirim Balik', shortLabel: 'Siap Kirim', progress: 90, tone: 'pine' },
  dikirim_balik: { label: 'Dikirim Balik (Resi Tersedia)', shortLabel: 'Kirim Balik', progress: 96, tone: 'pine' },
  selesai: { label: 'Selesai', shortLabel: 'Selesai', progress: 100, tone: 'pine' },
  dibatalkan: { label: 'Dibatalkan', shortLabel: 'Batal', progress: 0, tone: 'crimson' },
};

export const ONSITE_STEPS: OrderStatus[] = [
  'menunggu_konfirmasi',
  'terjadwal',
  'inspeksi_awal',
  'proses_pengerjaan',
  'uji_dyno_qc',
  'siap_diambil',
  'selesai',
];

export const OUT_OF_TOWN_STEPS: OrderStatus[] = [
  'menunggu_pengiriman',
  'paket_dikirim',
  'paket_diterima',
  'inspeksi_awal',
  'proses_pengerjaan',
  'uji_dyno_qc',
  'siap_kirim_balik',
  'dikirim_balik',
  'selesai',
];

export const DEFAULT_SHIPPING_STEPS: ShippingStepItem[] = [
  { num: '01', title: 'Buat Booking & Terima Alamat Bengkel', desc: 'Isi data motor, layanan, dan alamat kirim balik lalu dapatkan Kode Booking unik.' },
  { num: '02', title: 'Input Nomor Resi Pengiriman Masuk', desc: 'Masukkan nama ekspedisi dan nomor resi agar tim bengkel dapat melacak posisi paket menuju Bandung.' },
  { num: '03', title: 'Pantau Pengerjaan & Notifikasi Real-Time', desc: 'Setiap perubahan tahap mulai dari paket diterima, inspeksi, pengerjaan, hingga dyno QC memicu notifikasi.' },
  { num: '04', title: 'Kirim Balik & Terima Resi Balik', desc: 'Setelah lolos uji kualitas, barang dipacking ulang dan admin menginput resi pengiriman balik ke alamat Anda.' },
];

export const PORTFOLIO_CASES = [
  {
    id: 'case-zx25r',
    title: 'Kawasaki Ninja ZX-25R — Remap ECU & Full System',
    metric: '+6,4 HP di 15.200 RPM',
    beforeAfter: '41,2 HP → 47,6 HP (ban belakang)',
    location: 'Bandung · Pengerjaan 1 hari',
    image: IMAGES.ecuTuning,
    description: 'Kalibrasi ulang AFR untuk bensin RON 95 dan karakter knalpot full system titanium, memperbaiki titik lembah torsi di putaran 7.000–9.000 RPM.',
  },
  {
    id: 'case-r80-cafe',
    title: 'Boxer Twin Cafe Racer — Custom Frame & Tangki',
    metric: '18 minggu fabrikasi penuh',
    beforeAfter: 'Bobot turun 14 kg dari standar',
    location: 'Jakarta → Towing Bandung',
    image: IMAGES.customMod,
    description: 'Tangki aluminium gosok manual, subframe las TIG, kelistrikan tersembunyi di bawah jok kulit cokelat tua, dan penyetelan karburator ganda.',
  },
  {
    id: 'case-crf-boreup',
    title: 'Honda CRF150L — Paket Bore Up 190cc Harian',
    metric: '+5,8 Nm torsi puncak',
    beforeAfter: '12,1 HP → 18,4 HP (harian aman)',
    location: 'Surabaya → Kirim Blok & Head',
    image: IMAGES.engineRebuild,
    description: 'Pelanggan luar kota mengirimkan blok silinder dan head melalui kargo. Dikembalikan dengan packing kayu dan panduan pemasangan serta file map ECU.',
  },
];

export const SEED_TESTIMONIALS: Omit<TestimonialItem, 'id' | 'createdAt' | 'ownerUid'>[] = [
  {
    authorName: 'Rendra Pratama',
    motorModel: 'Yamaha R25 2021',
    city: 'Surabaya',
    serviceType: 'Mail-In Remap ECU',
    rating: 5,
    comment: 'Awalnya ragu kirim ECU dari Surabaya ke Bandung, tapi karena bisa input resi masuk dan dapat notifikasi tiap progres di dashboard, semuanya terasa jelas. Saat resi balik muncul langsung ada notif.',
    outcome: 'Tarikan menengah jauh lebih isi, AFR stabil 12,8.',
  },
  {
    authorName: 'Dimas Saputra',
    motorModel: 'Kawasaki ZX-25R',
    city: 'Bandung',
    serviceType: 'Dyno Tuning & Remap ECU',
    rating: 5,
    comment: 'Booking lewat web langsung masuk ke WhatsApp dengan detail motor lengkap. Pengerjaan tepat waktu dan grafik dyno dijelaskan satu per satu oleh mekaniknya.',
    outcome: 'Naik +6,4 HP dengan suhu mesin tetap adem di macet.',
  },
  {
    authorName: 'Bagus Hendrawan',
    motorModel: 'Honda CRF150L',
    city: 'Makassar',
    serviceType: 'Paket Bore Up & Porting CNC',
    rating: 5,
    comment: 'Kirim blok dan head pakai kargo. Tiap tahap inspeksi, bubut, sampai siap kirim balik diupdate real-time. Packing kayu baliknya sangat rapi dan aman sampai Makassar.',
    outcome: 'Torsi naik drastis untuk jalur tanjakan & touring.',
  },
  {
    authorName: 'Taufik Hidayatullah',
    motorModel: 'Yamaha XSR 155',
    city: 'Jakarta Selatan',
    serviceType: 'Custom Modifikasi & Knalpot TIG',
    rating: 5,
    comment: 'Posisi riding dibuat ulang sesuai postur tubuh saya. Las cacing knalpot stainlessnya rapi sekali, suara bulat tidak pecah di RPM tinggi.',
    outcome: 'Pengerjaan 3 minggu sesuai estimasi awal.',
  },
];

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  themePreset: 'stone_copper',
  layoutTemplate: 'editorial_split',
  cornerStyle: 'rounded',
  customAccentHex: '',
  brandName: 'AUNK GARAGE',
  titleTagline: '— Tuning Motor & Custom Modifikasi',
  navLabels: {
    beranda: 'Beranda',
    layanan: 'Layanan',
    booking: 'Booking',
    dashboard: 'Lacak Servis',
    ctaButton: 'Booking Jadwal',
  },
  visiblePages: {
    layanan: true,
    booking: true,
    dashboard: true,
  },
  sections: {
    quickTrack: true,
    services: true,
    outOfTown: true,
    portfolio: true,
    testimonials: true,
    ctaBanner: true,
  },
  copy: {
    heroTitle: 'Tuning Presisi dan Custom Modifikasi Tanpa Tebakan',
    heroSubtitle:
      'Dari remap ECU di atas dyno hingga bangun ulang bodi dan mesin. Booking jadwal servis langsung dari web, terima konfirmasi otomatis ke WhatsApp, dan pantau progres pengerjaan atau resi pengiriman luar kota secara real-time.',
    heroPrimaryCta: 'Booking Jadwal Servis',
    heroSecondaryCta: 'Order Luar Kota (Kirim Resi)',
    heroWaLinkLabel: 'Tanya via WhatsApp',
    servicesKicker: 'Layanan Utama',
    servicesTitle: 'Dikerjakan Berdasarkan Data, Bukan Perkiraan',
    outOfTownKicker: 'Order Luar Kota',
    outOfTownTitle: 'Kirim Unit atau Part dari Kota Mana Saja',
    outOfTownSubtitle:
      'Pelanggan di luar Bandung tidak perlu datang langsung. Cukup buat booking order luar kota, kirim ECU, blok mesin, atau unit motor utuh via kargo atau towing, lalu pantau seluruh perjalanan paket dan progres bengkel dalam satu dashboard real-time.',
    outOfTownCta: 'Buat Order Luar Kota',
    portfolioKicker: 'Hasil Pengerjaan',
    portfolioTitle: 'Catatan Proyek & Pengukuran Nyata',
    testimonialsKicker: 'Testimoni Pelanggan',
    testimonialsTitle: 'Kata Pengguna dari Bandung hingga Luar Kota',
    ctaBannerTitle: 'Siap Atur Jadwal Tuning atau Kirim Motor Anda?',
    ctaBannerPrimary: 'Booking Sekarang',
    ctaBannerSecondary: 'Buka Dashboard Pelanggan',
  },
  images: {
    heroDyno: IMAGES.heroDyno,
    ecuTuning: IMAGES.ecuTuning,
    customMod: IMAGES.customMod,
    engineRebuild: IMAGES.engineRebuild,
    outOfTownCrate: IMAGES.outOfTownCrate,
  },
  shippingSteps: DEFAULT_SHIPPING_STEPS.map((s) => ({ ...s })),
  portfolioCases: PORTFOLIO_CASES.map((c) => ({
    id: c.id,
    title: c.title,
    metric: c.metric,
    beforeAfter: c.beforeAfter,
    location: c.location,
    image: c.image,
    description: c.description,
  })),
  header: {
    showAnnouncementBar: false,
    announcementText: '',
    isSticky: true,
    showCtaButton: true,
    logoUrl: '',
  },
  footer: {
    description:
      'Bengkel tuning motor profesional dan custom modifikasi di Bandung. Melayani pengerjaan di tempat maupun kirim unit dan part dari seluruh Indonesia.',
    pagesHeading: 'Halaman',
    contactHeading: 'Lokasi & Jam Operasional',
    waLinkLabel: 'Hubungi via WhatsApp',
    copyrightText: '',
    bottomTagline: 'Booking Online · Pelacakan Servis Real-Time · Kirim Luar Kota',
    showAdminLink: true,
    instagramUrl: '',
    tiktokUrl: '',
    youtubeUrl: '',
  },
};

export const THEME_PRESETS: Array<{
  id: ThemePreset;
  name: string;
  description: string;
  swatches: [string, string, string];
  isDark?: boolean;
}> = [
  {
    id: 'stone_copper',
    name: 'Stone & Copper',
    description: 'Latar batu hangat terang dengan aksen tembaga bengkel klasik.',
    swatches: ['#F6F6F4', '#141413', '#C2410C'],
  },
  {
    id: 'obsidian_amber',
    name: 'Obsidian & Amber',
    description: 'Mode gelap industrial karbon dengan aksen amber berenergi.',
    swatches: ['#0F1012', '#181A1E', '#D97706'],
    isDark: true,
  },
  {
    id: 'slate_cobalt',
    name: 'Slate & Cobalt',
    description: 'Nuansa teknis bersih abu-abu baja dengan aksen biru kobalt.',
    swatches: ['#F4F6F9', '#0F172A', '#1D4ED8'],
  },
  {
    id: 'ivory_pine',
    name: 'Ivory & Pine',
    description: 'Gaya heritage balap klasik krem gading dan hijau pinus.',
    swatches: ['#F5F6F1', '#142119', '#166534'],
  },
];

export const LAYOUT_TEMPLATES: Array<{
  id: LayoutTemplate;
  name: string;
  description: string;
}> = [
  {
    id: 'editorial_split',
    name: 'Editorial Asimetris',
    description: 'Hero kiri editorial, layanan utama 1 kartu besar + 2 kartu bertumpuk, dan alur luar kota dua kolom.',
  },
  {
    id: 'centered_showcase',
    name: 'Showcase Terpusat',
    description: 'Hero terpusat sinematik, 3 kolom kartu layanan sejajar dengan foto di setiap kartu, dan alur bertumpuk rapi.',
  },
  {
    id: 'compact_industrial',
    name: 'Industrial Kompak',
    description: 'Header ringkas teknis dengan panel cek resi langsung di sisi kanan hero serta daftar layanan horizontal padat.',
  },
];

export const CORNER_STYLES: Array<{
  id: CornerStyle;
  name: string;
  previewClass: string;
}> = [
  { id: 'sharp', name: 'Tegas (Tajam)', previewClass: 'rounded-[2px]' },
  { id: 'rounded', name: 'Standar', previewClass: 'rounded-md' },
  { id: 'soft', name: 'Halus (Membulat)', previewClass: 'rounded-2xl' },
];

export const PRESET_IMAGE_GALLERY: Array<{ label: string; url: string }> = [
  { label: 'Ruang Dyno Tuning', url: IMAGES.heroDyno },
  { label: 'Diagnosa & Remap ECU', url: IMAGES.ecuTuning },
  { label: 'Custom Cafe Racer', url: IMAGES.customMod },
  { label: 'Bore Up & Mesin', url: IMAGES.engineRebuild },
  { label: 'Packing Luar Kota', url: IMAGES.outOfTownCrate },
];

