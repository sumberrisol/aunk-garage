import { ORDER_STATUS_META } from './data';
import { ADMIN_EMAIL, CO_ADMIN_EMAIL } from './firebase';
import type { OrderRecord, WorkshopSettings } from './types';

export class WorkspaceApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'WorkspaceApiError';
    this.status = status;
  }
}

export function isSafeHttpsUrl(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export interface CalendarOption {
  id: string;
  summary: string;
  primary: boolean;
  accessRole: string;
}

export interface SpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheetTitles: string[];
}

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';
const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const JAKARTA_TZ = 'Asia/Jakarta';
const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;

export const BOOKING_SHEET_TAB = 'Data Booking';
export const CUSTOMER_SHEET_TAB = 'Data Pelanggan';

async function parseGoogleApiError(res: Response, fallback: string): Promise<never> {
  let detail = fallback;
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    if (body?.error?.message) {
      detail = body.error.message;
    }
  } catch {
    // Keep fallback message
  }
  if (res.status === 401) {
    throw new WorkspaceApiError(
      401,
      'Sesi izin Google telah berakhir. Klik tombol hubungkan ulang Google Calendar & Sheets.'
    );
  }
  if (res.status === 403) {
    throw new WorkspaceApiError(
      403,
      `Akses ditolak oleh Google API. Pastikan akun memiliki izin ke kalender/spreadsheet tersebut. (${detail})`
    );
  }
  throw new WorkspaceApiError(res.status, detail);
}

function normalizeTimeHHMM(raw?: string): { hh: number; mm: number } {
  const match = (raw || '').trim().match(/^(\d{1,2})[:.](\d{2})/);
  if (!match) return { hh: 9, mm: 0 };
  const hh = Math.min(23, Math.max(0, Number(match[1])));
  const mm = Math.min(59, Math.max(0, Number(match[2])));
  return { hh, mm };
}

function buildJakartaDateTimes(dateStr: string, timeStr: string, durationMinutes = 60): {
  startIso: string;
  endIso: string;
  startCompact: string;
  endCompact: string;
} {
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test((dateStr || '').trim())
    ? dateStr.trim()
    : new Date(Date.now() + JAKARTA_OFFSET_MS).toISOString().slice(0, 10);
  const [year, month, day] = validDate.split('-').map(Number);
  const { hh, mm } = normalizeTimeHHMM(timeStr);

  // Build UTC timestamp corresponding to Jakarta local time (+07:00)
  const startUtcMs = Date.UTC(year, month - 1, day, hh, mm, 0) - JAKARTA_OFFSET_MS;
  const endUtcMs = startUtcMs + durationMinutes * 60 * 1000;

  const formatOffset = (utcMs: number) => {
    const jkt = new Date(utcMs + JAKARTA_OFFSET_MS);
    const y = jkt.getUTCFullYear();
    const mo = String(jkt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(jkt.getUTCDate()).padStart(2, '0');
    const h = String(jkt.getUTCHours()).padStart(2, '0');
    const mi = String(jkt.getUTCMinutes()).padStart(2, '0');
    return `${y}-${mo}-${d}T${h}:${mi}:00+07:00`;
  };

  const formatUtcCompact = (utcMs: number) => {
    return new Date(utcMs).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  };

  return {
    startIso: formatOffset(startUtcMs),
    endIso: formatOffset(endUtcMs),
    startCompact: formatUtcCompact(startUtcMs),
    endCompact: formatUtcCompact(endUtcMs),
  };
}

// -------------------------------------------------------------------------
// Google Calendar Helpers
// -------------------------------------------------------------------------

export async function listUserCalendars(accessToken: string): Promise<CalendarOption[]> {
  const res = await fetch(`${CALENDAR_API_BASE}/users/me/calendarList?minAccessRole=writer`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    await parseGoogleApiError(res, 'Gagal memuat daftar Google Calendar.');
  }
  const data = (await res.json()) as {
    items?: Array<{ id?: string; summary?: string; primary?: boolean; accessRole?: string }>;
  };
  return (data.items || [])
    .filter((item) => Boolean(item.id))
    .map((item) => ({
      id: item.id || 'primary',
      summary: item.summary || item.id || 'Kalender Utama',
      primary: Boolean(item.primary),
      accessRole: item.accessRole || 'writer',
    }))
    .sort((a, b) => Number(b.primary) - Number(a.primary) || a.summary.localeCompare(b.summary));
}

export function buildCalendarEventPayload(
  order: OrderRecord,
  settings: WorkshopSettings,
  options: { inviteBothAdmins: boolean; organizerEmail?: string | null }
) {
  const { startIso, endIso } = buildJakartaDateTimes(order.scheduledDate, order.scheduledTime, 60);
  const statusLabel = ORDER_STATUS_META[order.status]?.label || order.status;
  const location = [settings.address, settings.city].filter(Boolean).join(', ');
  const descriptionLines = [
    `Kode Booking: ${order.bookingCode}`,
    `Status: ${statusLabel}`,
    `Pelanggan: ${order.customerName}`,
    `WhatsApp: ${order.customerPhone}`,
    order.customerEmail ? `Email: ${order.customerEmail}` : '',
    `Motor: ${order.motorModel}${order.plateNumber ? ` (${order.plateNumber})` : ''}`,
    `Layanan: ${order.serviceName} (${order.servicePriceLabel})`,
    order.voucherCode ? `Voucher: ${order.voucherCode} (${order.discountLabel || '-'})` : '',
    order.notes ? `Catatan Pelanggan: ${order.notes}` : '',
    order.mechanicNote ? `Catatan Mekanik: ${order.mechanicNote}` : '',
  ].filter(Boolean);

  const org = (options.organizerEmail || '').trim().toLowerCase();
  const attendeeEmails = options.inviteBothAdmins
    ? [ADMIN_EMAIL, CO_ADMIN_EMAIL].filter(
        (email, idx, arr) =>
          arr.indexOf(email) === idx && email.toLowerCase() !== org
      )
    : [];

  return {
    summary: `[${order.bookingCode}] ${order.motorModel} — ${order.serviceName}`.slice(0, 180),
    location: location.slice(0, 240),
    description: descriptionLines.join('\n').slice(0, 2000),
    start: {
      dateTime: startIso,
      timeZone: JAKARTA_TZ,
    },
    end: {
      dateTime: endIso,
      timeZone: JAKARTA_TZ,
    },
    attendees: attendeeEmails.map((email) => ({ email })),
    reminders: {
      useDefault: false,
      overrides: [
        { method: 'popup', minutes: 1440 }, // 1 hari sebelum (notifikasi HP)
        { method: 'popup', minutes: 120 },  // 2 jam sebelum
        { method: 'popup', minutes: 30 },   // 30 menit sebelum
      ],
    },
  };
}

export async function createCalendarEvent(
  accessToken: string,
  calendarId: string,
  payload: ReturnType<typeof buildCalendarEventPayload>,
  sendUpdates: 'all' | 'none' = 'all'
): Promise<{ id: string; htmlLink: string }> {
  const safeCalId = encodeURIComponent(calendarId || 'primary');
  const res = await fetch(
    `${CALENDAR_API_BASE}/calendars/${safeCalId}/events?sendUpdates=${sendUpdates}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    await parseGoogleApiError(res, 'Gagal menambahkan jadwal ke Google Calendar.');
  }
  const data = (await res.json()) as { id?: string; htmlLink?: string };
  return {
    id: data.id || '',
    htmlLink: isSafeHttpsUrl(data.htmlLink) ? String(data.htmlLink) : '',
  };
}

export async function updateCalendarEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
  payload: ReturnType<typeof buildCalendarEventPayload>,
  sendUpdates: 'all' | 'none' = 'all'
): Promise<{ id: string; htmlLink: string }> {
  const safeCalId = encodeURIComponent(calendarId || 'primary');
  const safeEventId = encodeURIComponent(eventId);
  const res = await fetch(
    `${CALENDAR_API_BASE}/calendars/${safeCalId}/events/${safeEventId}?sendUpdates=${sendUpdates}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    await parseGoogleApiError(res, 'Gagal memperbarui jadwal di Google Calendar.');
  }
  const data = (await res.json()) as { id?: string; htmlLink?: string };
  return {
    id: data.id || eventId,
    htmlLink: isSafeHttpsUrl(data.htmlLink) ? String(data.htmlLink) : '',
  };
}

export function buildCustomerAddToCalendarUrl(params: {
  bookingCode: string;
  motorModel: string;
  serviceName: string;
  scheduledDate: string;
  scheduledTime: string;
  location: string;
  notes?: string;
}): string {
  const { startCompact, endCompact } = buildJakartaDateTimes(
    params.scheduledDate,
    params.scheduledTime,
    60
  );
  const title = `Servis AUNK GARAGE — ${params.motorModel} (${params.bookingCode})`;
  const details = [
    `Kode Booking: ${params.bookingCode}`,
    `Layanan: ${params.serviceName}`,
    `Motor: ${params.motorModel}`,
    params.notes ? `Catatan: ${params.notes}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const query = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${startCompact}/${endCompact}`,
    details,
    location: params.location,
    ctz: JAKARTA_TZ,
  });
  return `https://calendar.google.com/calendar/render?${query.toString()}`;
}

// -------------------------------------------------------------------------
// Google Sheets Helpers
// -------------------------------------------------------------------------

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{15,})/);
  if (urlMatch) return urlMatch[1];
  if (/^[a-zA-Z0-9_-]{15,128}$/.test(trimmed)) return trimmed;
  return '';
}

export async function fetchSpreadsheetMeta(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMeta> {
  const safeId = encodeURIComponent(spreadsheetId);
  const res = await fetch(
    `${SHEETS_API_BASE}/${safeId}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    await parseGoogleApiError(res, 'Gagal membaca informasi Google Spreadsheet.');
  }
  const data = (await res.json()) as {
    spreadsheetId?: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  };
  return {
    spreadsheetId: data.spreadsheetId || spreadsheetId,
    title: data.properties?.title || 'Spreadsheet Booking',
    spreadsheetUrl: isSafeHttpsUrl(data.spreadsheetUrl)
      ? String(data.spreadsheetUrl)
      : `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    sheetTitles: (data.sheets || []).map((s) => s.properties?.title || '').filter(Boolean),
  };
}

export async function createBookingSpreadsheet(
  accessToken: string,
  title: string
): Promise<SpreadsheetMeta> {
  const res = await fetch(SHEETS_API_BASE, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title: title.trim().slice(0, 140) || 'Data Booking & Pelanggan Bengkel',
        locale: 'id_ID',
        timeZone: JAKARTA_TZ,
      },
      sheets: [
        {
          properties: {
            title: BOOKING_SHEET_TAB,
            gridProperties: { frozenRowCount: 1 },
          },
        },
        {
          properties: {
            title: CUSTOMER_SHEET_TAB,
            gridProperties: { frozenRowCount: 1 },
          },
        },
      ],
    }),
  });
  if (!res.ok) {
    await parseGoogleApiError(res, 'Gagal membuat Google Spreadsheet baru.');
  }
  const data = (await res.json()) as {
    spreadsheetId?: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
  };
  const spreadsheetId = data.spreadsheetId || '';
  return {
    spreadsheetId,
    title: data.properties?.title || title,
    spreadsheetUrl: isSafeHttpsUrl(data.spreadsheetUrl)
      ? String(data.spreadsheetUrl)
      : `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    sheetTitles: [BOOKING_SHEET_TAB, CUSTOMER_SHEET_TAB],
  };
}

async function ensureExportTabsExist(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMeta> {
  const meta = await fetchSpreadsheetMeta(accessToken, spreadsheetId);
  const missing = [BOOKING_SHEET_TAB, CUSTOMER_SHEET_TAB].filter(
    (tab) => !meta.sheetTitles.includes(tab)
  );
  if (missing.length === 0) return meta;

  const safeId = encodeURIComponent(spreadsheetId);
  const res = await fetch(`${SHEETS_API_BASE}/${safeId}:batchUpdate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      requests: missing.map((title) => ({
        addSheet: {
          properties: {
            title,
            gridProperties: { frozenRowCount: 1 },
          },
        },
      })),
    }),
  });
  if (!res.ok) {
    await parseGoogleApiError(res, 'Gagal menyiapkan tab Data Booking / Data Pelanggan.');
  }
  return {
    ...meta,
    sheetTitles: [...meta.sheetTitles, ...missing],
  };
}

function formatCreatedAtForSheet(order: OrderRecord): string {
  const sec = order.createdAt?.seconds;
  if (!sec) return '-';
  return new Date(sec * 1000).toLocaleString('id-ID', {
    timeZone: JAKARTA_TZ,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function buildBookingSheetRows(orders: OrderRecord[]): string[][] {
  const header = [
    'Kode Booking',
    'Waktu Order',
    'Metode Order',
    'Status',
    'Progres (%)',
    'Nama Pelanggan',
    'No. WhatsApp',
    'Email',
    'Kota',
    'Alamat',
    'Model Motor',
    'Nomor Polisi',
    'Paket Layanan',
    'Harga',
    'Tanggal Booking',
    'Jam Booking (WIB)',
    'Kurir Masuk',
    'Resi Masuk',
    'Kurir Keluar',
    'Resi Keluar',
    'Voucher',
    'Diskon',
    'Catatan Pelanggan',
    'Catatan Mekanik',
    'Estimasi Selesai',
  ];

  const rows = orders.map((o) => [
    o.bookingCode,
    formatCreatedAtForSheet(o),
    o.orderType === 'out_of_town' ? 'Luar Kota' : 'Datang ke Bengkel',
    ORDER_STATUS_META[o.status]?.label || o.status,
    String(o.progressPercent ?? 0),
    o.customerName,
    o.customerPhone,
    o.customerEmail,
    o.customerCity,
    o.customerAddress,
    o.motorModel,
    o.plateNumber,
    o.serviceName,
    o.servicePriceLabel,
    o.scheduledDate,
    o.scheduledTime,
    o.courierIn,
    o.resiIn,
    o.courierOut,
    o.resiOut,
    o.voucherCode || '',
    o.discountLabel || '',
    o.notes,
    o.mechanicNote,
    o.estimatedDone,
  ]);

  return [header, ...rows];
}

export function buildCustomerSheetRows(orders: OrderRecord[]): {
  rows: string[][];
  customerCount: number;
} {
  const header = [
    'Nama Pelanggan',
    'No. WhatsApp',
    'Email',
    'Kota',
    'Alamat Terakhir',
    'Total Booking',
    'Daftar Motor',
    'Kode Booking Terakhir',
    'Order Terakhir',
  ];

  interface CustomerAgg {
    name: string;
    phone: string;
    email: string;
    city: string;
    address: string;
    count: number;
    motors: Set<string>;
    latestCode: string;
    latestSeconds: number;
    latestFormatted: string;
  }

  const map = new Map<string, CustomerAgg>();
  for (const order of orders) {
    const emailKey = (order.customerEmail || '').trim().toLowerCase();
    const phoneKey = (order.customerPhone || '').replace(/\D/g, '');
    const key = emailKey || phoneKey || order.ownerUid || order.id;
    const sec = order.createdAt?.seconds ?? 0;

    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        name: order.customerName,
        phone: order.customerPhone,
        email: order.customerEmail,
        city: order.customerCity,
        address: order.customerAddress,
        count: 1,
        motors: new Set([order.motorModel].filter(Boolean)),
        latestCode: order.bookingCode,
        latestSeconds: sec,
        latestFormatted: formatCreatedAtForSheet(order),
      });
    } else {
      existing.count += 1;
      if (order.motorModel) existing.motors.add(order.motorModel);
      if (sec >= existing.latestSeconds) {
        existing.latestSeconds = sec;
        existing.latestCode = order.bookingCode;
        existing.latestFormatted = formatCreatedAtForSheet(order);
        if (order.customerName) existing.name = order.customerName;
        if (order.customerPhone) existing.phone = order.customerPhone;
        if (order.customerEmail) existing.email = order.customerEmail;
        if (order.customerCity) existing.city = order.customerCity;
        if (order.customerAddress) existing.address = order.customerAddress;
      }
    }
  }

  const aggregated = Array.from(map.values()).sort((a, b) => b.latestSeconds - a.latestSeconds);
  const rows = aggregated.map((c) => [
    c.name,
    c.phone,
    c.email,
    c.city,
    c.address,
    String(c.count),
    Array.from(c.motors).join(', '),
    c.latestCode,
    c.latestFormatted,
  ]);

  return { rows: [header, ...rows], customerCount: aggregated.length };
}

export async function exportOrdersToSpreadsheet(
  accessToken: string,
  spreadsheetId: string,
  orders: OrderRecord[]
): Promise<{
  title: string;
  spreadsheetUrl: string;
  bookingCount: number;
  customerCount: number;
}> {
  const meta = await ensureExportTabsExist(accessToken, spreadsheetId);
  const safeId = encodeURIComponent(spreadsheetId);
  const bookingRows = buildBookingSheetRows(orders);
  const { rows: customerRows, customerCount } = buildCustomerSheetRows(orders);

  const clearRes = await fetch(`${SHEETS_API_BASE}/${safeId}/values:batchClear`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      ranges: [`'${BOOKING_SHEET_TAB}'!A:Z`, `'${CUSTOMER_SHEET_TAB}'!A:Z`],
    }),
  });
  if (!clearRes.ok) {
    await parseGoogleApiError(clearRes, 'Gagal membersihkan rentang lama di Google Spreadsheet.');
  }

  // RAW prevents formula injection while preserving phone numbers (+62...) and text intact
  const writeRes = await fetch(`${SHEETS_API_BASE}/${safeId}/values:batchUpdate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      valueInputOption: 'RAW',
      data: [
        {
          range: `'${BOOKING_SHEET_TAB}'!A1`,
          values: bookingRows,
        },
        {
          range: `'${CUSTOMER_SHEET_TAB}'!A1`,
          values: customerRows,
        },
      ],
    }),
  });
  if (!writeRes.ok) {
    await parseGoogleApiError(writeRes, 'Gagal menulis data ke Google Spreadsheet.');
  }

  return {
    title: meta.title,
    spreadsheetUrl: meta.spreadsheetUrl,
    bookingCount: orders.length,
    customerCount,
  };
}
