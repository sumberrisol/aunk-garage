import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { ADMIN_EMAIL, auth, CO_ADMIN_EMAIL, db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_SITE_CONFIG,
  DEFAULT_WORKSHOP_SETTINGS,
  ORDER_STATUS_META,
  SEED_TESTIMONIALS,
  SERVICE_CATALOG,
} from './data';
import type {
  IntegrationConfig,
  NotificationItem,
  OrderRecord,
  OrderStatus,
  OrderType,
  PublicTrackingRecord,
  ServiceCatalogItem,
  SiteConfig,
  SiteMediaDoc,
  SiteMediaMap,
  SiteMediaSlot,
  TestimonialItem,
  TimelineEvent,
  VoucherItem,
  WorkshopSettings,
} from './types';
import { generateBookingCode, getVoucherEligibility, makeSafeId } from './workshop';

export async function checkIsAdminUser(
  _uid: string,
  email: string | null,
  emailVerified: boolean
): Promise<boolean> {
  if (!emailVerified) return false;
  const normalizedEmail = (email || '').trim().toLowerCase();
  return (
    normalizedEmail === ADMIN_EMAIL.toLowerCase() ||
    normalizedEmail === CO_ADMIN_EMAIL.toLowerCase()
  );
}

export async function fetchWorkshopSettings(): Promise<WorkshopSettings | null> {
  try {
    const snap = await getDoc(doc(db, 'workshop_settings', 'main'));
    if (!snap.exists()) return null;
    return snap.data() as WorkshopSettings;
  } catch {
    return null;
  }
}

export async function saveWorkshopSettings(
  settings: Omit<WorkshopSettings, 'updatedAt' | 'updatedBy'>,
  adminUid: string
): Promise<void> {
  const path = 'workshop_settings/main';
  const cleanLat = (settings.mapLat || '').trim().replace(',', '.').slice(0, 24);
  const cleanLng = (settings.mapLng || '').trim().replace(',', '.').slice(0, 24);
  const validLat = cleanLat === '' || /^-?[0-9]{1,2}(\.[0-9]{1,10})?$/.test(cleanLat);
  const validLng = cleanLng === '' || /^-?[0-9]{1,3}(\.[0-9]{1,10})?$/.test(cleanLng);
  if (!validLat || !validLng) {
    throw new Error('Format koordinat tidak valid. Gunakan angka desimal seperti -6.8685 dan 107.5938.');
  }
  if (cleanLat !== '' && (Number(cleanLat) < -90 || Number(cleanLat) > 90)) {
    throw new Error('Latitude harus di antara -90 dan 90.');
  }
  if (cleanLng !== '' && (Number(cleanLng) < -180 || Number(cleanLng) > 180)) {
    throw new Error('Longitude harus di antara -180 dan 180.');
  }

  const holidayStartDate = (settings.holidayStartDate || '').trim().slice(0, 10);
  const holidayEndDate = (settings.holidayEndDate || '').trim().slice(0, 10);
  const holidayStartTime = (settings.holidayStartTime || '').trim().slice(0, 5);
  const holidayEndTime = (settings.holidayEndTime || '').trim().slice(0, 5);
  const holidayNote = (settings.holidayNote || '').trim().slice(0, 120);

  const isValidDateStr = (val: string) => {
    if (val === '') return true;
    if (!/^[0-9]{4}-[0-1][0-9]-[0-3][0-9]$/.test(val)) return false;
    const [y, m, d] = val.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  };
  const isValidTimeStr = (val: string) => {
    if (val === '') return true;
    if (!/^[0-2][0-9]:[0-5][0-9]$/.test(val)) return false;
    const [h, m] = val.split(':').map(Number);
    return h >= 0 && h <= 23 && m >= 0 && m <= 59;
  };

  if (!isValidDateStr(holidayStartDate) || !isValidDateStr(holidayEndDate)) {
    throw new Error('Format tanggal libur tidak valid.');
  }
  if (!isValidTimeStr(holidayStartTime) || !isValidTimeStr(holidayEndTime)) {
    throw new Error('Format jam libur tidak valid. Gunakan format HH:MM (00:00–23:59).');
  }
  if ((holidayStartTime === '') !== (holidayEndTime === '')) {
    throw new Error('Isi jam mulai dan jam selesai libur secara lengkap, atau kosongkan keduanya untuk libur seharian.');
  }
  if (holidayStartTime !== '' && holidayStartTime === holidayEndTime) {
    throw new Error('Jam mulai dan jam selesai libur tidak boleh sama.');
  }
  if (holidayStartDate !== '' && holidayEndDate !== '' && holidayEndDate < holidayStartDate) {
    throw new Error('Tanggal selesai libur tidak boleh lebih awal dari tanggal mulai.');
  }

  try {
    await setDoc(doc(db, 'workshop_settings', 'main'), {
      isOpenOverride: settings.isOpenOverride,
      openTime: settings.openTime.trim().slice(0, 5),
      closeTime: settings.closeTime.trim().slice(0, 5),
      openDays: settings.openDays.trim().slice(0, 80),
      whatsappNumber: settings.whatsappNumber.replace(/\D/g, '').slice(0, 15),
      address: settings.address.trim().slice(0, 240),
      city: settings.city.trim().slice(0, 80),
      announcement: settings.announcement.trim().slice(0, 200),
      mapLat: cleanLat,
      mapLng: cleanLng,
      holidayStartDate,
      holidayEndDate,
      holidayStartTime,
      holidayEndTime,
      holidayNote,
      updatedAt: serverTimestamp(),
      updatedBy: adminUid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface CreateOrderInput {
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
  courierIn: string;
  resiIn: string;
  voucherCode?: string;
  discountLabel?: string;
}

export async function createBookingOrder(input: CreateOrderInput): Promise<{
  orderId: string;
  bookingCode: string;
  initialStatus: OrderStatus;
}> {
  const orderId = makeSafeId('ord');
  const bookingCode = generateBookingCode();
  const hasResi = input.orderType === 'out_of_town' && input.resiIn.trim().length > 0;
  const initialStatus: OrderStatus =
    input.orderType === 'onsite'
      ? 'menunggu_konfirmasi'
      : hasResi
      ? 'paket_dikirim'
      : 'menunggu_pengiriman';

  const progressPercent = ORDER_STATUS_META[initialStatus].progress;
  const shippingInStatus =
    input.orderType === 'out_of_town'
      ? hasResi
        ? `Resi ${input.resiIn.trim().slice(0, 64)} diinput — dalam perjalanan ke bengkel`
        : 'Menunggu pengiriman & input nomor resi dari pelanggan'
      : '';

  const eventId = makeSafeId('evt');
  const notifId = makeSafeId('ntf');
  const eventTitle =
    input.orderType === 'out_of_town'
      ? hasResi
        ? 'Booking Luar Kota & Resi Diterima'
        : 'Booking Luar Kota Dibuat'
      : 'Booking Jadwal Servis Dibuat';
  const eventDetail =
    input.orderType === 'out_of_town'
      ? hasResi
        ? `Paket dikirim via ${input.courierIn.trim() || 'ekspedisi'} dengan resi ${input.resiIn.trim()}.`
        : 'Silakan kirim motor/part ke alamat bengkel lalu input nomor resi di Dashboard Pelanggan.'
      : `Jadwal dipilih: ${input.scheduledDate || 'Fleksibel'} pukul ${input.scheduledTime || '-'} WIB.`;

  const batch = writeBatch(db);

  batch.set(doc(db, 'orders', orderId), {
    bookingCode,
    ownerUid: input.ownerUid,
    customerName: input.customerName.trim().slice(0, 80),
    customerPhone: input.customerPhone.trim().slice(0, 20),
    customerEmail: input.customerEmail.trim().slice(0, 120),
    customerAddress: input.customerAddress.trim().slice(0, 280),
    customerCity: input.customerCity.trim().slice(0, 80),
    motorModel: input.motorModel.trim().slice(0, 100),
    plateNumber: input.plateNumber.trim().toUpperCase().slice(0, 20),
    orderType: input.orderType,
    serviceId: input.serviceId.slice(0, 64),
    serviceName: input.serviceName.trim().slice(0, 120),
    servicePriceLabel: input.servicePriceLabel.trim().slice(0, 60),
    notes: input.notes.trim().slice(0, 600),
    scheduledDate: input.scheduledDate.trim().slice(0, 20),
    scheduledTime: input.scheduledTime.trim().slice(0, 16),
    status: initialStatus,
    progressPercent,
    courierIn: input.courierIn.trim().slice(0, 60),
    resiIn: input.resiIn.trim().slice(0, 64),
    shippingInStatus: shippingInStatus.slice(0, 120),
    courierOut: '',
    resiOut: '',
    shippingOutStatus: '',
    mechanicNote: '',
    estimatedDone: '',
    voucherCode: (input.voucherCode || '').trim().toUpperCase().slice(0, 24),
    discountLabel: (input.discountLabel || '').trim().slice(0, 80),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'public_tracking', bookingCode), {
    bookingCode,
    orderId,
    ownerUid: input.ownerUid,
    motorModel: input.motorModel.trim().slice(0, 100),
    orderType: input.orderType,
    serviceName: input.serviceName.trim().slice(0, 120),
    status: initialStatus,
    progressPercent,
    courierIn: input.courierIn.trim().slice(0, 60),
    resiIn: input.resiIn.trim().slice(0, 64),
    shippingInStatus: shippingInStatus.slice(0, 120),
    courierOut: '',
    resiOut: '',
    shippingOutStatus: '',
    scheduledDate: input.scheduledDate.trim().slice(0, 20),
    scheduledTime: input.scheduledTime.trim().slice(0, 16),
    mechanicNote: '',
    estimatedDone: '',
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'orders', orderId, 'timeline', eventId), {
    title: eventTitle.slice(0, 120),
    detail: eventDetail.slice(0, 320),
    status: initialStatus,
    actorRole: 'customer',
    ownerUid: input.ownerUid,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'public_tracking', bookingCode, 'events', eventId), {
    title: eventTitle.slice(0, 120),
    detail: eventDetail.slice(0, 320),
    status: initialStatus,
    actorRole: 'customer',
    ownerUid: input.ownerUid,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'notifications', notifId), {
    recipientUid: input.ownerUid,
    orderId,
    bookingCode,
    title: 'Booking Berhasil Dibuat',
    message: `${input.serviceName.trim()} untuk ${input.motorModel.trim()} terdaftar dengan kode ${bookingCode}.`.slice(0, 320),
    type: 'booking',
    isRead: false,
    createdAt: serverTimestamp(),
  });

  if (input.voucherCode && input.voucherCode.trim().length >= 4) {
    const cleanCode = input.voucherCode.trim().toUpperCase().slice(0, 24);
    batch.update(doc(db, 'vouchers', cleanCode), {
      usedCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return { orderId, bookingCode, initialStatus };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `orders/${orderId}`);
  }
}

export async function customerUpdateIncomingResi(params: {
  order: OrderRecord;
  courierIn: string;
  resiIn: string;
  shippingInStatus?: string;
}): Promise<void> {
  const { order } = params;
  const cleanCourier = params.courierIn.trim().slice(0, 60);
  const cleanResi = params.resiIn.trim().slice(0, 64);
  const cleanStatusText = (
    params.shippingInStatus?.trim() ||
    `Paket dikirim via ${cleanCourier || 'ekspedisi'} · Resi: ${cleanResi}`
  ).slice(0, 120);

  const eventId = makeSafeId('evt');
  const notifId = makeSafeId('ntf');
  const batch = writeBatch(db);

  batch.update(doc(db, 'orders', order.id), {
    courierIn: cleanCourier,
    resiIn: cleanResi,
    shippingInStatus: cleanStatusText,
    status: 'paket_dikirim',
    progressPercent: 25,
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'public_tracking', order.bookingCode), {
    courierIn: cleanCourier,
    resiIn: cleanResi,
    shippingInStatus: cleanStatusText,
    status: 'paket_dikirim',
    progressPercent: 25,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'orders', order.id, 'timeline', eventId), {
    title: 'Nomor Resi Pengiriman Diinput',
    detail: `${cleanCourier} · ${cleanResi} — paket sedang dikirim menuju AUNK GARAGE Bandung.`.slice(0, 320),
    status: 'paket_dikirim',
    actorRole: 'customer',
    ownerUid: order.ownerUid,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'public_tracking', order.bookingCode, 'events', eventId), {
    title: 'Nomor Resi Pengiriman Diinput',
    detail: `${cleanCourier} · ${cleanResi} — paket sedang dikirim menuju AUNK GARAGE Bandung.`.slice(0, 320),
    status: 'paket_dikirim',
    actorRole: 'customer',
    ownerUid: order.ownerUid,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'notifications', notifId), {
    recipientUid: order.ownerUid,
    orderId: order.id,
    bookingCode: order.bookingCode,
    title: `Resi Masuk Tersimpan (${order.bookingCode})`,
    message: `Nomor resi ${cleanResi} (${cleanCourier}) telah disimpan. Tim bengkel akan mengonfirmasi saat paket tiba.`.slice(0, 320),
    type: 'shipping_in',
    isRead: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function adminUpdateOrderStatus(params: {
  order: OrderRecord;
  status: OrderStatus;
  mechanicNote: string;
  estimatedDone: string;
  shippingInStatus: string;
  courierOut: string;
  resiOut: string;
  shippingOutStatus: string;
  eventTitle?: string;
  eventDetail?: string;
}): Promise<void> {
  const { order } = params;
  const progressPercent = ORDER_STATUS_META[params.status].progress;
  const statusLabel = ORDER_STATUS_META[params.status].label;

  const isShippingOutUpdate =
    params.resiOut.trim() !== '' && params.resiOut.trim() !== order.resiOut;
  const notifType = isShippingOutUpdate
    ? 'shipping_out'
    : params.shippingInStatus.trim() !== order.shippingInStatus
    ? 'shipping_in'
    : 'status';

  const eventTitle = (
    params.eventTitle?.trim() ||
    (isShippingOutUpdate ? `Resi Kirim Balik Tersedia` : statusLabel)
  ).slice(0, 120);

  const defaultDetailParts: string[] = [];
  if (params.mechanicNote.trim()) defaultDetailParts.push(params.mechanicNote.trim());
  if (isShippingOutUpdate) {
    defaultDetailParts.push(
      `Dikirim balik via ${params.courierOut.trim() || 'ekspedisi'} · Resi: ${params.resiOut.trim()}`
    );
  }
  if (params.shippingInStatus.trim() && params.shippingInStatus.trim() !== order.shippingInStatus) {
    defaultDetailParts.push(params.shippingInStatus.trim());
  }
  if (defaultDetailParts.length === 0) {
    defaultDetailParts.push(`Status diperbarui menjadi ${statusLabel}.`);
  }

  const eventDetail = (params.eventDetail?.trim() || defaultDetailParts.join(' · ')).slice(0, 320);

  const eventId = makeSafeId('evt');
  const notifId = makeSafeId('ntf');
  const batch = writeBatch(db);

  const cleanUpdates = {
    status: params.status,
    progressPercent,
    mechanicNote: params.mechanicNote.trim().slice(0, 400),
    estimatedDone: params.estimatedDone.trim().slice(0, 40),
    shippingInStatus: params.shippingInStatus.trim().slice(0, 120),
    courierOut: params.courierOut.trim().slice(0, 60),
    resiOut: params.resiOut.trim().slice(0, 64),
    shippingOutStatus: params.shippingOutStatus.trim().slice(0, 120),
    updatedAt: serverTimestamp(),
  };

  batch.update(doc(db, 'orders', order.id), cleanUpdates);
  batch.update(doc(db, 'public_tracking', order.bookingCode), cleanUpdates);

  batch.set(doc(db, 'orders', order.id, 'timeline', eventId), {
    title: eventTitle,
    detail: eventDetail,
    status: params.status,
    actorRole: 'admin',
    ownerUid: order.ownerUid,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'public_tracking', order.bookingCode, 'events', eventId), {
    title: eventTitle,
    detail: eventDetail,
    status: params.status,
    actorRole: 'admin',
    ownerUid: order.ownerUid,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'notifications', notifId), {
    recipientUid: order.ownerUid,
    orderId: order.id,
    bookingCode: order.bookingCode,
    title: `${eventTitle} (${order.bookingCode})`.slice(0, 120),
    message: eventDetail,
    type: notifType,
    isRead: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  const path = `notifications/${notifId}`;
  try {
    await updateDoc(doc(db, 'notifications', notifId), { isRead: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markAllNotificationsRead(notifications: NotificationItem[]): Promise<void> {
  const unread = notifications.filter((n) => !n.isRead);
  if (unread.length === 0) return;
  const batch = writeBatch(db);
  unread.slice(0, 50).forEach((n) => {
    batch.update(doc(db, 'notifications', n.id), { isRead: true });
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'notifications');
  }
}

export async function lookupPublicTracking(bookingCode: string): Promise<{
  tracking: PublicTrackingRecord | null;
  events: TimelineEvent[];
}> {
  const cleanCode = bookingCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (cleanCode.length < 6 || cleanCode.length > 20) {
    return { tracking: null, events: [] };
  }
  const path = `public_tracking/${cleanCode}`;
  try {
    const snap = await getDoc(doc(db, 'public_tracking', cleanCode));
    if (!snap.exists()) {
      return { tracking: null, events: [] };
    }
    const tracking = snap.data() as PublicTrackingRecord;
    const eventsSnap = await getDocs(
      query(
        collection(db, 'public_tracking', cleanCode, 'events'),
        orderBy('createdAt', 'desc'),
        limit(30)
      )
    );
    const events: TimelineEvent[] = eventsSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<TimelineEvent, 'id'>),
    }));
    return { tracking, events };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchTestimonials(): Promise<TestimonialItem[]> {
  const path = 'testimonials';
  try {
    const snap = await getDocs(
      query(collection(db, 'testimonials'), orderBy('createdAt', 'desc'), limit(12))
    );
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<TestimonialItem, 'id'>),
    }));
  } catch {
    return [];
  }
}

export async function createTestimonial(input: {
  ownerUid: string;
  authorName: string;
  motorModel: string;
  city: string;
  serviceType: string;
  rating: number;
  comment: string;
  outcome: string;
}): Promise<void> {
  const id = makeSafeId('rev');
  const path = `testimonials/${id}`;
  try {
    await setDoc(doc(db, 'testimonials', id), {
      ownerUid: input.ownerUid,
      authorName: input.authorName.trim().slice(0, 80),
      motorModel: input.motorModel.trim().slice(0, 80),
      city: input.city.trim().slice(0, 60),
      serviceType: input.serviceType.trim().slice(0, 80),
      rating: Math.min(5, Math.max(1, Math.round(input.rating))),
      comment: input.comment.trim().slice(0, 500),
      outcome: input.outcome.trim().slice(0, 120),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export interface TestimonialPayloadInput {
  authorName: string;
  motorModel: string;
  city: string;
  serviceType: string;
  rating: number;
  comment: string;
  outcome: string;
}

function normalizeTestimonialInput(input: TestimonialPayloadInput) {
  const authorName = input.authorName.trim().slice(0, 80);
  const motorModel = input.motorModel.trim().slice(0, 80);
  const city = input.city.trim().slice(0, 60);
  const serviceType = input.serviceType.trim().slice(0, 80);
  const rating = Math.min(5, Math.max(1, Math.round(Number(input.rating) || 5)));
  const comment = input.comment.trim().slice(0, 500);
  const outcome = input.outcome.trim().slice(0, 120);

  if (authorName.length < 2) {
    throw new Error('Nama pelanggan minimal 2 karakter.');
  }
  if (motorModel.length < 2) {
    throw new Error('Model motor minimal 2 karakter.');
  }
  if (city.length < 2) {
    throw new Error('Kota pelanggan minimal 2 karakter.');
  }
  if (serviceType.length < 2) {
    throw new Error('Jenis layanan minimal 2 karakter.');
  }
  if (comment.length < 10) {
    throw new Error('Isi testimoni minimal 10 karakter.');
  }

  return { authorName, motorModel, city, serviceType, rating, comment, outcome };
}

export async function updateTestimonial(
  id: string,
  input: TestimonialPayloadInput
): Promise<void> {
  const path = `testimonials/${id}`;
  const payload = normalizeTestimonialInput(input);
  try {
    await updateDoc(doc(db, 'testimonials', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTestimonial(id: string): Promise<void> {
  const path = `testimonials/${id}`;
  try {
    await deleteDoc(doc(db, 'testimonials', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedDefaultTestimonials(adminUid: string): Promise<void> {
  const batch = writeBatch(db);
  SEED_TESTIMONIALS.forEach((item, idx) => {
    batch.set(doc(db, 'testimonials', `seed_rev_${idx + 1}`), {
      ownerUid: adminUid,
      ...item,
      createdAt: serverTimestamp(),
    });
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'testimonials');
  }
}

export async function seedInitialWorkshopData(adminUid: string): Promise<void> {
  const batch = writeBatch(db);
  batch.set(doc(db, 'workshop_settings', 'main'), {
    ...DEFAULT_WORKSHOP_SETTINGS,
    updatedAt: serverTimestamp(),
    updatedBy: adminUid,
  });

  SEED_TESTIMONIALS.forEach((item, idx) => {
    batch.set(doc(db, 'testimonials', `seed_rev_${idx + 1}`), {
      ownerUid: adminUid,
      ...item,
      createdAt: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed_initial_data');
  }
}

export async function fetchOrderTimeline(orderId: string): Promise<TimelineEvent[]> {
  const path = `orders/${orderId}/timeline`;
  try {
    const snap = await getDocs(
      query(collection(db, 'orders', orderId, 'timeline'), orderBy('createdAt', 'desc'), limit(40))
    );
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<TimelineEvent, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchOrdersByOwner(uid: string): Promise<OrderRecord[]> {
  const path = 'orders';
  try {
    const snap = await getDocs(
      query(collection(db, 'orders'), where('ownerUid', '==', uid), limit(50))
    );
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) }))
      .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// -------------------------------------------------------------------------
// Voucher Management
// -------------------------------------------------------------------------

export async function fetchPublicPromoVouchers(): Promise<VoucherItem[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'vouchers'),
        where('isActive', '==', true),
        where('showOnBooking', '==', true),
        limit(12)
      )
    );
    return snap.docs
      .map((d) => d.data() as VoucherItem)
      .filter((v) => getVoucherEligibility(v).valid)
      .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
  } catch {
    return [];
  }
}

export async function lookupVoucherByCode(rawCode: string): Promise<{
  voucher: VoucherItem | null;
  error?: string;
}> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (code.length < 4 || code.length > 24) {
    return { voucher: null, error: 'Kode voucher harus 4–24 karakter (huruf, angka, atau tanda hubung).' };
  }
  const path = `vouchers/${code}`;
  try {
    const snap = await getDoc(doc(db, 'vouchers', code));
    if (!snap.exists()) {
      return { voucher: null, error: `Kode voucher "${code}" tidak ditemukan.` };
    }
    const voucher = snap.data() as VoucherItem;
    const check = getVoucherEligibility(voucher);
    if (!check.valid) {
      return { voucher: null, error: check.reason };
    }
    return { voucher };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export interface CreateVoucherInput {
  code: string;
  title: string;
  description: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  minOrderNote: string;
  maxUses: number;
  expiresAt: string;
  isActive: boolean;
  showOnBooking: boolean;
  adminUid: string;
}

export async function createVoucher(input: CreateVoucherInput): Promise<void> {
  const code = input.code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
  if (code.length < 4) {
    throw new Error('Kode voucher minimal 4 karakter.');
  }
  const path = `vouchers/${code}`;
  const existingSnap = await getDoc(doc(db, 'vouchers', code));
  if (existingSnap.exists()) {
    throw new Error(`Kode voucher "${code}" sudah terdaftar. Gunakan kode lain.`);
  }
  try {
    await setDoc(doc(db, 'vouchers', code), {
      code,
      title: input.title.trim().slice(0, 80),
      description: input.description.trim().slice(0, 180),
      discountType: input.discountType,
      discountValue:
        input.discountType === 'percent'
          ? Math.min(100, Math.max(1, Math.round(input.discountValue)))
          : Math.min(50000000, Math.max(1000, Math.round(input.discountValue))),
      minOrderNote: input.minOrderNote.trim().slice(0, 100),
      maxUses: Math.min(100000, Math.max(0, Math.round(input.maxUses))),
      usedCount: 0,
      expiresAt: input.expiresAt.trim().slice(0, 16),
      isActive: input.isActive,
      showOnBooking: input.showOnBooking,
      createdBy: input.adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateVoucherFlags(
  code: string,
  updates: Partial<Pick<VoucherItem, 'isActive' | 'showOnBooking'>>
): Promise<void> {
  const path = `vouchers/${code}`;
  try {
    await updateDoc(doc(db, 'vouchers', code), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVoucher(code: string): Promise<void> {
  const path = `vouchers/${code}`;
  try {
    await deleteDoc(doc(db, 'vouchers', code));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -------------------------------------------------------------------------
// Site Content, Layout & Theme CMS Config
// -------------------------------------------------------------------------

export function mergeSiteConfig(raw?: Partial<SiteConfig> | null): SiteConfig {
  if (!raw) return DEFAULT_SITE_CONFIG;
  return {
    themePreset: raw.themePreset ?? DEFAULT_SITE_CONFIG.themePreset,
    layoutTemplate: raw.layoutTemplate ?? DEFAULT_SITE_CONFIG.layoutTemplate,
    cornerStyle: raw.cornerStyle ?? DEFAULT_SITE_CONFIG.cornerStyle,
    customAccentHex: raw.customAccentHex ?? DEFAULT_SITE_CONFIG.customAccentHex,
    brandName: raw.brandName || DEFAULT_SITE_CONFIG.brandName,
    titleTagline: raw.titleTagline ?? DEFAULT_SITE_CONFIG.titleTagline,
    navLabels: { ...DEFAULT_SITE_CONFIG.navLabels, ...(raw.navLabels || {}) },
    visiblePages: { ...DEFAULT_SITE_CONFIG.visiblePages, ...(raw.visiblePages || {}) },
    sections: { ...DEFAULT_SITE_CONFIG.sections, ...(raw.sections || {}) },
    copy: { ...DEFAULT_SITE_CONFIG.copy, ...(raw.copy || {}) },
    images: { ...DEFAULT_SITE_CONFIG.images, ...(raw.images || {}) },
    shippingSteps: Array.isArray(raw.shippingSteps) && raw.shippingSteps.length > 0
      ? raw.shippingSteps.slice(0, 8).map((s) => ({
          num: String(s.num || '').slice(0, 8),
          title: String(s.title || '').slice(0, 120),
          desc: String(s.desc || '').slice(0, 320),
        }))
      : DEFAULT_SITE_CONFIG.shippingSteps.map((s) => ({ ...s })),
    portfolioCases: Array.isArray(raw.portfolioCases)
      ? raw.portfolioCases.slice(0, 12).map((c) => ({
          id: String(c.id || '').slice(0, 64),
          title: String(c.title || '').slice(0, 120),
          metric: String(c.metric || '').slice(0, 80),
          beforeAfter: String(c.beforeAfter || '').slice(0, 80),
          location: String(c.location || '').slice(0, 80),
          image: String(c.image || '').slice(0, 650_000),
          description: String(c.description || '').slice(0, 400),
        }))
      : DEFAULT_SITE_CONFIG.portfolioCases.map((c) => ({ ...c })),
    header: { ...DEFAULT_SITE_CONFIG.header, ...(raw.header || {}) },
    footer: { ...DEFAULT_SITE_CONFIG.footer, ...(raw.footer || {}) },
    updatedAt: raw.updatedAt,
    updatedBy: raw.updatedBy,
  };
}

function clampText(value: string | undefined | null, maxLen: number, fallback = ''): string {
  const trimmed = (typeof value === 'string' ? value : '').trim().slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : fallback;
}

function clampMinText(value: string | undefined | null, minLen: number, maxLen: number, fallback: string): string {
  const trimmed = (typeof value === 'string' ? value : '').trim().slice(0, maxLen);
  return trimmed.length >= minLen ? trimmed : fallback;
}

export async function fetchSiteConfig(): Promise<SiteConfig> {
  try {
    const res = await fetch('/api/site-config', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as Partial<SiteConfig>;
      return mergeSiteConfig(data);
    }
  } catch {
    // Fall back to Firestore / defaults below
  }
  try {
    const snap = await getDoc(doc(db, 'site_config', 'main'));
    if (!snap.exists()) return DEFAULT_SITE_CONFIG;
    return mergeSiteConfig(snap.data() as Partial<SiteConfig>);
  } catch {
    return DEFAULT_SITE_CONFIG;
  }
}

export async function saveSiteConfig(
  config: Omit<SiteConfig, 'updatedAt' | 'updatedBy'>,
  adminUid: string
): Promise<void> {
  const path = 'site_config/main';
  const rawHex = (config.customAccentHex || '').trim();
  const safeAccentHex = /^#[0-9A-Fa-f]{6}$/.test(rawHex) ? rawHex.toUpperCase() : '';

  const d = DEFAULT_SITE_CONFIG;
  const nav = config.navLabels || d.navLabels;
  const vp = config.visiblePages || d.visiblePages;
  const sec = config.sections || d.sections;
  const copy = config.copy || d.copy;
  const images = config.images || d.images;
  const header = config.header || d.header;
  const footer = config.footer || d.footer;

  const payload = {
    themePreset: config.themePreset || d.themePreset,
    layoutTemplate: config.layoutTemplate || d.layoutTemplate,
    cornerStyle: config.cornerStyle || d.cornerStyle,
    customAccentHex: safeAccentHex,
    brandName: clampMinText(config.brandName, 2, 40, d.brandName),
    titleTagline: (config.titleTagline ?? d.titleTagline).trim().slice(0, 80),
    navLabels: {
      beranda: clampText(nav.beranda, 24, d.navLabels.beranda),
      layanan: clampText(nav.layanan, 24, d.navLabels.layanan),
      booking: clampText(nav.booking, 24, d.navLabels.booking),
      dashboard: clampText(nav.dashboard, 24, d.navLabels.dashboard),
      ctaButton: clampText(nav.ctaButton, 24, d.navLabels.ctaButton),
    },
    visiblePages: {
      layanan: Boolean(vp.layanan),
      booking: Boolean(vp.booking),
      dashboard: Boolean(vp.dashboard),
    },
    sections: {
      quickTrack: Boolean(sec.quickTrack),
      services: Boolean(sec.services),
      outOfTown: Boolean(sec.outOfTown),
      portfolio: Boolean(sec.portfolio),
      testimonials: Boolean(sec.testimonials),
      ctaBanner: Boolean(sec.ctaBanner),
    },
    copy: {
      heroTitle: clampMinText(copy.heroTitle, 2, 120, d.copy.heroTitle),
      heroSubtitle: (copy.heroSubtitle || '').trim().slice(0, 320),
      heroPrimaryCta: clampText(copy.heroPrimaryCta, 40, d.copy.heroPrimaryCta),
      heroSecondaryCta: clampText(copy.heroSecondaryCta, 40, d.copy.heroSecondaryCta),
      heroWaLinkLabel: (copy.heroWaLinkLabel || '').trim().slice(0, 40),
      servicesKicker: (copy.servicesKicker || '').trim().slice(0, 40),
      servicesTitle: clampMinText(copy.servicesTitle, 2, 120, d.copy.servicesTitle),
      outOfTownKicker: (copy.outOfTownKicker || '').trim().slice(0, 40),
      outOfTownTitle: clampMinText(copy.outOfTownTitle, 2, 120, d.copy.outOfTownTitle),
      outOfTownSubtitle: (copy.outOfTownSubtitle || '').trim().slice(0, 320),
      outOfTownCta: clampText(copy.outOfTownCta, 40, d.copy.outOfTownCta),
      portfolioKicker: (copy.portfolioKicker || '').trim().slice(0, 40),
      portfolioTitle: clampMinText(copy.portfolioTitle, 2, 120, d.copy.portfolioTitle),
      testimonialsKicker: (copy.testimonialsKicker || '').trim().slice(0, 40),
      testimonialsTitle: clampMinText(copy.testimonialsTitle, 2, 120, d.copy.testimonialsTitle),
      ctaBannerTitle: clampMinText(copy.ctaBannerTitle, 2, 120, d.copy.ctaBannerTitle),
      ctaBannerPrimary: clampText(copy.ctaBannerPrimary, 40, d.copy.ctaBannerPrimary),
      ctaBannerSecondary: clampText(copy.ctaBannerSecondary, 40, d.copy.ctaBannerSecondary),
    },
    images: {
      heroDyno: clampText(images.heroDyno, 400, d.images.heroDyno),
      ecuTuning: clampText(images.ecuTuning, 400, d.images.ecuTuning),
      customMod: clampText(images.customMod, 400, d.images.customMod),
      engineRebuild: clampText(images.engineRebuild, 400, d.images.engineRebuild),
      outOfTownCrate: clampText(images.outOfTownCrate, 400, d.images.outOfTownCrate),
    },
    shippingSteps: (config.shippingSteps?.length ? config.shippingSteps : d.shippingSteps)
      .slice(0, 8)
      .map((s) => ({
        num: String(s.num || '').trim().slice(0, 8),
        title: String(s.title || '').trim().slice(0, 120),
        desc: String(s.desc || '').trim().slice(0, 320),
      })),
    portfolioCases: (config.portfolioCases || d.portfolioCases)
      .slice(0, 12)
      .map((c) => ({
        id: String(c.id || '').trim().slice(0, 64),
        title: String(c.title || '').trim().slice(0, 120),
        metric: String(c.metric || '').trim().slice(0, 80),
        beforeAfter: String(c.beforeAfter || '').trim().slice(0, 80),
        location: String(c.location || '').trim().slice(0, 80),
        image: String(c.image || '').trim().slice(0, 650_000),
        description: String(c.description || '').trim().slice(0, 400),
      })),
    header: {
      showAnnouncementBar: Boolean(header.showAnnouncementBar),
      announcementText: (header.announcementText || '').trim().slice(0, 140),
      isSticky: header.isSticky !== false,
      showCtaButton: header.showCtaButton !== false,
      logoUrl: (header.logoUrl || '').trim().slice(0, 400),
    },
    footer: {
      description: (footer.description ?? d.footer.description).trim().slice(0, 240),
      pagesHeading: clampText(footer.pagesHeading, 40, d.footer.pagesHeading),
      contactHeading: clampText(footer.contactHeading, 40, d.footer.contactHeading),
      waLinkLabel: clampText(footer.waLinkLabel, 60, d.footer.waLinkLabel),
      copyrightText: (footer.copyrightText || '').trim().slice(0, 120),
      bottomTagline: (footer.bottomTagline || '').trim().slice(0, 100),
      showAdminLink: footer.showAdminLink !== false,
      instagramUrl: (footer.instagramUrl || '').trim().slice(0, 200),
      tiktokUrl: (footer.tiktokUrl || '').trim().slice(0, 200),
      youtubeUrl: (footer.youtubeUrl || '').trim().slice(0, 200),
    },
    updatedAt: new Date().toISOString(),
    updatedBy: adminUid,
  };

  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    throw new Error('Sesi login berakhir. Silakan login ulang sebagai admin.');
  }
  const res = await fetch('/api/site-config', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const detail = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(detail.error || `Gagal menyimpan konfigurasi (HTTP ${res.status}).`);
  }
}

// -------------------------------------------------------------------------
// Uploaded Site Media (Compressed Logos & Photos)
// -------------------------------------------------------------------------

export const SITE_MEDIA_SLOTS: SiteMediaSlot[] = [
  'logo',
  'heroDyno',
  'ecuTuning',
  'customMod',
  'engineRebuild',
  'outOfTownCrate',
];

export function resolveMediaSrc(
  slot: SiteMediaSlot,
  siteMedia: SiteMediaMap,
  fallbackUrl: string
): string {
  const uploaded = siteMedia[slot]?.dataUrl;
  if (uploaded && uploaded.startsWith('data:image/')) {
    return uploaded;
  }
  return fallbackUrl;
}

export async function uploadSiteMedia(params: {
  slot: SiteMediaSlot;
  dataUrl: string;
  mimeType: 'image/webp' | 'image/jpeg' | 'image/png';
  width: number;
  height: number;
  sizeBytes: number;
  adminUid: string;
}): Promise<SiteMediaDoc> {
  const path = `site_media/${params.slot}`;
  const docData = {
    id: params.slot,
    dataUrl: params.dataUrl,
    mimeType: params.mimeType,
    width: Math.max(1, Math.min(4096, Math.round(params.width))),
    height: Math.max(1, Math.min(4096, Math.round(params.height))),
    sizeBytes: Math.max(100, Math.min(500000, Math.round(params.sizeBytes))),
    updatedAt: serverTimestamp(),
    updatedBy: params.adminUid,
  };

  try {
    await setDoc(doc(db, 'site_media', params.slot), docData);
    return {
      id: params.slot,
      dataUrl: params.dataUrl,
      mimeType: params.mimeType,
      width: docData.width,
      height: docData.height,
      sizeBytes: docData.sizeBytes,
      updatedBy: params.adminUid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSiteMedia(slot: SiteMediaSlot): Promise<void> {
  const path = `site_media/${slot}`;
  try {
    await deleteDoc(doc(db, 'site_media', slot));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -------------------------------------------------------------------------
// Services Catalog Management (Core Layanan)
// -------------------------------------------------------------------------

export function slugifyServiceId(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 48);
  return base.length >= 2 ? base : `layanan-${Date.now().toString(36)}`;
}

export async function saveServiceItem(
  item: Omit<ServiceCatalogItem, 'updatedAt' | 'updatedBy'>,
  adminUid: string,
  options?: { bootstrapDefaultsIfEmpty?: boolean }
): Promise<string> {
  const cleanId = slugifyServiceId(item.id || item.name);
  const path = `services/${cleanId}`;
  const cleanIncludes = item.includes
    .map((line) => line.trim().slice(0, 140))
    .filter((line) => line.length > 0)
    .slice(0, 12);

  const normalized = {
    id: cleanId,
    category: item.category,
    name: item.name.trim().slice(0, 120),
    priceLabel: item.priceLabel.trim().slice(0, 60) || 'Sesuai konsultasi',
    durationLabel: item.durationLabel.trim().slice(0, 40) || '1 hari kerja',
    summary: item.summary.trim().slice(0, 400),
    includes: cleanIncludes,
    supportsOutOfTown: Boolean(item.supportsOutOfTown),
    featured: Boolean(item.featured),
    isActive: item.isActive !== false,
    sortOrder: Math.max(0, Math.min(999, Math.round(item.sortOrder ?? 10))),
    updatedAt: serverTimestamp(),
    updatedBy: adminUid,
  };

  try {
    if (options?.bootstrapDefaultsIfEmpty) {
      const batch = writeBatch(db);
      SERVICE_CATALOG.forEach((svc, idx) => {
        if (svc.id === cleanId) return;
        batch.set(doc(db, 'services', svc.id), {
          id: svc.id,
          category: svc.category,
          name: svc.name,
          priceLabel: svc.priceLabel,
          durationLabel: svc.durationLabel,
          summary: svc.summary,
          includes: svc.includes.slice(0, 12),
          supportsOutOfTown: Boolean(svc.supportsOutOfTown),
          featured: Boolean(svc.featured),
          isActive: true,
          sortOrder: (idx + 1) * 10,
          updatedAt: serverTimestamp(),
          updatedBy: adminUid,
        });
      });
      batch.set(doc(db, 'services', cleanId), normalized);
      await batch.commit();
      return cleanId;
    }

    await setDoc(doc(db, 'services', cleanId), normalized);
    return cleanId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteServiceItem(
  serviceId: string,
  options?: { bootstrapDefaultsIfEmpty?: boolean; adminUid?: string }
): Promise<void> {
  const path = `services/${serviceId}`;
  try {
    if (options?.bootstrapDefaultsIfEmpty && options.adminUid) {
      const batch = writeBatch(db);
      SERVICE_CATALOG.forEach((svc, idx) => {
        if (svc.id === serviceId) return;
        batch.set(doc(db, 'services', svc.id), {
          id: svc.id,
          category: svc.category,
          name: svc.name,
          priceLabel: svc.priceLabel,
          durationLabel: svc.durationLabel,
          summary: svc.summary,
          includes: svc.includes.slice(0, 12),
          supportsOutOfTown: Boolean(svc.supportsOutOfTown),
          featured: Boolean(svc.featured),
          isActive: true,
          sortOrder: (idx + 1) * 10,
          updatedAt: serverTimestamp(),
          updatedBy: options.adminUid,
        });
      });
      await batch.commit();
      return;
    }
    await deleteDoc(doc(db, 'services', serviceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function swapServiceOrder(
  first: ServiceCatalogItem,
  second: ServiceCatalogItem,
  adminUid: string
): Promise<void> {
  const firstOrder = second.sortOrder ?? 10;
  const secondOrder = first.sortOrder ?? 10;
  const resolvedFirst = firstOrder === secondOrder ? Math.max(0, firstOrder - 1) : firstOrder;
  const resolvedSecond = firstOrder === secondOrder ? secondOrder + 1 : secondOrder;

  const batch = writeBatch(db);
  batch.set(doc(db, 'services', first.id), {
    id: first.id,
    category: first.category,
    name: first.name,
    priceLabel: first.priceLabel,
    durationLabel: first.durationLabel,
    summary: first.summary,
    includes: first.includes.slice(0, 12),
    supportsOutOfTown: Boolean(first.supportsOutOfTown),
    featured: Boolean(first.featured),
    isActive: first.isActive !== false,
    sortOrder: Math.max(0, Math.min(999, Math.round(resolvedFirst))),
    updatedAt: serverTimestamp(),
    updatedBy: adminUid,
  });
  batch.set(doc(db, 'services', second.id), {
    id: second.id,
    category: second.category,
    name: second.name,
    priceLabel: second.priceLabel,
    durationLabel: second.durationLabel,
    summary: second.summary,
    includes: second.includes.slice(0, 12),
    supportsOutOfTown: Boolean(second.supportsOutOfTown),
    featured: Boolean(second.featured),
    isActive: second.isActive !== false,
    sortOrder: Math.max(0, Math.min(999, Math.round(resolvedSecond))),
    updatedAt: serverTimestamp(),
    updatedBy: adminUid,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'services');
  }
}

export async function seedDefaultServices(adminUid: string): Promise<void> {
  const batch = writeBatch(db);
  SERVICE_CATALOG.forEach((svc, idx) => {
    batch.set(doc(db, 'services', svc.id), {
      id: svc.id,
      category: svc.category,
      name: svc.name,
      priceLabel: svc.priceLabel,
      durationLabel: svc.durationLabel,
      summary: svc.summary,
      includes: svc.includes.slice(0, 12),
      supportsOutOfTown: Boolean(svc.supportsOutOfTown),
      featured: Boolean(svc.featured),
      isActive: true,
      sortOrder: (idx + 1) * 10,
      updatedAt: serverTimestamp(),
      updatedBy: adminUid,
    });
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'services');
  }
}

// -------------------------------------------------------------------------
// Google Calendar & Sheets Integration Config (Admin Only)
// -------------------------------------------------------------------------

export const DEFAULT_INTEGRATION_CONFIG: IntegrationConfig = {
  calendarId: 'primary',
  calendarName: 'Kalender Utama',
  inviteBothAdmins: true,
  autoSyncCalendar: false,
  spreadsheetId: '',
  spreadsheetTitle: '',
  spreadsheetUrl: '',
};

export async function fetchIntegrationConfig(): Promise<IntegrationConfig> {
  const path = 'integration_config/main';
  try {
    const snap = await getDoc(doc(db, 'integration_config', 'main'));
    if (!snap.exists()) return DEFAULT_INTEGRATION_CONFIG;
    return { ...DEFAULT_INTEGRATION_CONFIG, ...(snap.data() as Partial<IntegrationConfig>) };
  } catch {
    return DEFAULT_INTEGRATION_CONFIG;
  }
}

export async function saveIntegrationConfig(
  config: Partial<IntegrationConfig>,
  adminUid: string,
  options?: { stampCalendarSync?: boolean; stampSheetExport?: boolean }
): Promise<void> {
  const path = 'integration_config/main';
  const rawUrl = (config.spreadsheetUrl || '').trim().slice(0, 400);
  const safeUrl = rawUrl.startsWith('https://') ? rawUrl : '';

  const payload: Record<string, unknown> = {
    calendarId: (config.calendarId ?? 'primary').trim().slice(0, 256),
    calendarName: (config.calendarName ?? 'Kalender Utama').trim().slice(0, 160),
    inviteBothAdmins: Boolean(config.inviteBothAdmins),
    autoSyncCalendar: Boolean(config.autoSyncCalendar),
    spreadsheetId: (config.spreadsheetId ?? '').trim().slice(0, 128),
    spreadsheetTitle: (config.spreadsheetTitle ?? '').trim().slice(0, 200),
    spreadsheetUrl: safeUrl,
    updatedAt: serverTimestamp(),
    updatedBy: adminUid,
  };

  if (options?.stampCalendarSync) {
    payload.lastCalendarSyncAt = serverTimestamp();
  } else if (config.lastCalendarSyncAt) {
    payload.lastCalendarSyncAt = config.lastCalendarSyncAt;
  }

  if (options?.stampSheetExport) {
    payload.lastSheetExportAt = serverTimestamp();
  } else if (config.lastSheetExportAt) {
    payload.lastSheetExportAt = config.lastSheetExportAt;
  }

  if (typeof config.lastSheetBookingCount === 'number') {
    payload.lastSheetBookingCount = Math.min(100000, Math.max(0, Math.round(config.lastSheetBookingCount)));
  }
  if (typeof config.lastSheetCustomerCount === 'number') {
    payload.lastSheetCustomerCount = Math.min(100000, Math.max(0, Math.round(config.lastSheetCustomerCount)));
  }

  try {
    await setDoc(doc(db, 'integration_config', 'main'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveOrderCalendarLink(params: {
  orderId: string;
  calendarEventId: string;
  calendarEventLink: string;
}): Promise<void> {
  const path = `orders/${params.orderId}`;
  const rawLink = (params.calendarEventLink || '').trim().slice(0, 300);
  const safeLink = rawLink.startsWith('https://') ? rawLink : '';
  try {
    await updateDoc(doc(db, 'orders', params.orderId), {
      calendarEventId: params.calendarEventId.trim().slice(0, 128),
      calendarEventLink: safeLink,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
