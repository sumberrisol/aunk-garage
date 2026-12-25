import { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  Check,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  LogOut,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { GoogleConnectButton } from './GoogleConnectButton';
import { ADMIN_EMAIL, CO_ADMIN_EMAIL } from '../lib/firebase';
import {
  saveIntegrationConfig,
  saveOrderCalendarLink,
} from '../lib/firestoreService';
import {
  buildCalendarEventPayload,
  buildCustomerSheetRows,
  createBookingSpreadsheet,
  createCalendarEvent,
  exportOrdersToSpreadsheet,
  extractSpreadsheetId,
  fetchSpreadsheetMeta,
  isSafeHttpsUrl,
  listUserCalendars,
  updateCalendarEvent,
  WorkspaceApiError,
  type CalendarOption,
} from '../lib/googleWorkspace';
import {
  clearWorkspaceAccessToken,
  connectGoogleWorkspace,
  getWorkspaceAccessToken,
} from '../lib/workspaceAuth';
import type { IntegrationConfig, OrderRecord, WorkshopSettings } from '../lib/types';
import { formatTimestamp } from '../lib/workshop';

interface AdminIntegrationsPanelProps {
  adminUid: string;
  adminEmail: string;
  settings: WorkshopSettings;
  orders: OrderRecord[];
  config: IntegrationConfig;
  workspaceConnected: boolean;
  onConfigChanged: (next: IntegrationConfig) => void;
}

interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
}

export function AdminIntegrationsPanel({
  adminUid,
  adminEmail,
  settings,
  orders,
  config,
  workspaceConnected,
  onConfigChanged,
}: AdminIntegrationsPanelProps) {
  const [connecting, setConnecting] = useState(false);
  const [calendars, setCalendars] = useState<CalendarOption[]>([]);
  const [loadingCalendars, setLoadingCalendars] = useState(false);
  const [selectedCalendarId, setSelectedCalendarId] = useState(config.calendarId || 'primary');
  const [inviteBothAdmins, setInviteBothAdmins] = useState(config.inviteBothAdmins);
  const [autoSyncCalendar, setAutoSyncCalendar] = useState(config.autoSyncCalendar);

  const [sheetUrlInput, setSheetUrlInput] = useState('');
  const [newSheetTitle, setNewSheetTitle] = useState('AUNK GARAGE — Data Booking & Pelanggan');

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  useEffect(() => {
    setSelectedCalendarId(config.calendarId || 'primary');
    setInviteBothAdmins(config.inviteBothAdmins);
    setAutoSyncCalendar(config.autoSyncCalendar);
  }, [config.calendarId, config.inviteBothAdmins, config.autoSyncCalendar]);

  const onsiteBookings = orders.filter(
    (o) => o.orderType === 'onsite' && /^\d{4}-\d{2}-\d{2}$/.test(o.scheduledDate || '') && o.status !== 'dibatalkan'
  );
  const unsyncedOnsiteCount = onsiteBookings.filter((o) => !o.calendarEventId).length;
  const syncedOnsiteCount = onsiteBookings.length - unsyncedOnsiteCount;
  const uniqueCustomerCount = buildCustomerSheetRows(orders).customerCount;

  const handleApiError = useCallback((err: unknown, fallback: string) => {
    if (err instanceof WorkspaceApiError && err.status === 401) {
      clearWorkspaceAccessToken();
      setCalendars([]);
      setFeedback({ kind: 'err', text: err.message });
      return;
    }
    setFeedback({
      kind: 'err',
      text: err instanceof Error ? err.message : fallback,
    });
  }, []);

  const loadCalendars = useCallback(async () => {
    const token = getWorkspaceAccessToken();
    if (!token) return;
    setLoadingCalendars(true);
    try {
      const list = await listUserCalendars(token);
      setCalendars(list);
    } catch (err) {
      handleApiError(err, 'Gagal memuat daftar kalender.');
    } finally {
      setLoadingCalendars(false);
    }
  }, [handleApiError]);

  useEffect(() => {
    if (workspaceConnected) {
      loadCalendars();
    } else {
      setCalendars([]);
    }
  }, [workspaceConnected, loadCalendars]);

  const handleConnect = async () => {
    setConnecting(true);
    setFeedback(null);
    try {
      await connectGoogleWorkspace();
      setFeedback({
        kind: 'ok',
        text: 'Berhasil terhubung ke Google Calendar dan Google Sheets.',
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Koneksi dibatalkan atau pop-up diblokir. Izinkan pop-up lalu coba lagi.',
      });
    } finally {
      setConnecting(false);
    }
  };

  const handleSaveCalendarPrefs = async (nextOverrides?: Partial<IntegrationConfig>) => {
    const targetId = nextOverrides?.calendarId ?? selectedCalendarId;
    const matchCal = calendars.find((c) => c.id === targetId);
    const nextConfig: IntegrationConfig = {
      ...config,
      calendarId: targetId,
      calendarName: matchCal?.summary || (targetId === 'primary' ? 'Kalender Utama' : config.calendarName || targetId),
      inviteBothAdmins: nextOverrides?.inviteBothAdmins ?? inviteBothAdmins,
      autoSyncCalendar: nextOverrides?.autoSyncCalendar ?? autoSyncCalendar,
    };

    setBusyAction('save_cal');
    setFeedback(null);
    try {
      await saveIntegrationConfig(nextConfig, adminUid);
      onConfigChanged(nextConfig);
      setFeedback({ kind: 'ok', text: 'Pengaturan Google Calendar tersimpan.' });
    } catch (err) {
      handleApiError(err, 'Gagal menyimpan pengaturan Calendar.');
    } finally {
      setBusyAction(null);
    }
  };

  const requestToggleAutoSync = (checked: boolean) => {
    if (!checked) {
      setAutoSyncCalendar(false);
      handleSaveCalendarPrefs({ autoSyncCalendar: false });
      return;
    }
    const calLabel =
      calendars.find((c) => c.id === selectedCalendarId)?.summary ||
      config.calendarName ||
      'Kalender Utama';
    setConfirmDialog({
      title: 'Aktifkan Sinkronisasi Otomatis?',
      description: `Saat diaktifkan, setiap jadwal booking baru yang belum tersinkronisasi (${unsyncedOnsiteCount} booking saat ini) akan otomatis ditambahkan ke "${calLabel}" lengkap dengan pengingat notifikasi HP (1 hari, 2 jam, dan 30 menit sebelumnya) selama panel admin ini terbuka.`,
      confirmLabel: 'Aktifkan Sinkronisasi Otomatis',
      onConfirm: async () => {
        setAutoSyncCalendar(true);
        await handleSaveCalendarPrefs({ autoSyncCalendar: true });
      },
    });
  };

  const executeSyncAllBookings = async () => {
    const token = getWorkspaceAccessToken();
    if (!token) {
      setFeedback({ kind: 'err', text: 'Hubungkan akun Google terlebih dahulu.' });
      return;
    }
    if (onsiteBookings.length === 0) {
      setFeedback({ kind: 'err', text: 'Belum ada jadwal booking di tempat yang aktif untuk disinkronkan.' });
      return;
    }

    setBusyAction('sync_cal');
    setFeedback(null);
    let created = 0;
    let updated = 0;
    try {
      for (const order of onsiteBookings) {
        const payload = buildCalendarEventPayload(order, settings, {
          inviteBothAdmins,
          organizerEmail: adminEmail,
        });
        if (order.calendarEventId) {
          try {
            const res = await updateCalendarEvent(
              token,
              selectedCalendarId,
              order.calendarEventId,
              payload,
              inviteBothAdmins ? 'all' : 'none'
            );
            await saveOrderCalendarLink({
              orderId: order.id,
              calendarEventId: res.id,
              calendarEventLink: res.htmlLink || order.calendarEventLink || '',
            });
            updated += 1;
          } catch (err) {
            if (err instanceof WorkspaceApiError && err.status === 404) {
              const res = await createCalendarEvent(
                token,
                selectedCalendarId,
                payload,
                inviteBothAdmins ? 'all' : 'none'
              );
              await saveOrderCalendarLink({
                orderId: order.id,
                calendarEventId: res.id,
                calendarEventLink: res.htmlLink,
              });
              created += 1;
            } else {
              throw err;
            }
          }
        } else {
          const res = await createCalendarEvent(
            token,
            selectedCalendarId,
            payload,
            inviteBothAdmins ? 'all' : 'none'
          );
          await saveOrderCalendarLink({
            orderId: order.id,
            calendarEventId: res.id,
            calendarEventLink: res.htmlLink,
          });
          created += 1;
        }
      }

      const calName =
        calendars.find((c) => c.id === selectedCalendarId)?.summary ||
        config.calendarName ||
        'Kalender Utama';
      const nextConfig: IntegrationConfig = {
        ...config,
        calendarId: selectedCalendarId,
        calendarName: calName,
        inviteBothAdmins,
        autoSyncCalendar,
      };
      await saveIntegrationConfig(nextConfig, adminUid, { stampCalendarSync: true });
      onConfigChanged(nextConfig);
      setFeedback({
        kind: 'ok',
        text: `Sinkronisasi selesai: ${created} jadwal baru ditambahkan, ${updated} jadwal diperbarui di Google Calendar.`,
      });
    } catch (err) {
      handleApiError(err, 'Sebagian atau seluruh jadwal gagal disinkronkan ke Calendar.');
    } finally {
      setBusyAction(null);
    }
  };

  const requestSyncAllBookings = () => {
    const calLabel =
      calendars.find((c) => c.id === selectedCalendarId)?.summary ||
      config.calendarName ||
      'Kalender Utama';
    setConfirmDialog({
      title: 'Sinkronkan Semua Jadwal Booking?',
      description: `Aplikasi akan menambahkan ${unsyncedOnsiteCount} jadwal baru dan memperbarui ${syncedOnsiteCount} jadwal yang sudah ada di "${calLabel}"${
        inviteBothAdmins
          ? ` serta mengundang ${ADMIN_EMAIL} dan ${CO_ADMIN_EMAIL}`
          : ''
      }.`,
      confirmLabel: 'Ya, Sinkronkan Sekarang',
      onConfirm: executeSyncAllBookings,
    });
  };

  const executeCreateSpreadsheet = async () => {
    const token = getWorkspaceAccessToken();
    if (!token) {
      setFeedback({ kind: 'err', text: 'Hubungkan akun Google terlebih dahulu.' });
      return;
    }

    setBusyAction('create_sheet');
    setFeedback(null);
    try {
      const meta = await createBookingSpreadsheet(token, newSheetTitle);
      const exportResult = await exportOrdersToSpreadsheet(token, meta.spreadsheetId, orders);
      const nextConfig: IntegrationConfig = {
        ...config,
        spreadsheetId: meta.spreadsheetId,
        spreadsheetTitle: exportResult.title,
        spreadsheetUrl: exportResult.spreadsheetUrl,
        lastSheetBookingCount: exportResult.bookingCount,
        lastSheetCustomerCount: exportResult.customerCount,
      };
      await saveIntegrationConfig(nextConfig, adminUid, { stampSheetExport: true });
      onConfigChanged(nextConfig);
      setFeedback({
        kind: 'ok',
        text: `Spreadsheet "${exportResult.title}" dibuat dan diisi ${exportResult.bookingCount} booking serta ${exportResult.customerCount} pelanggan.`,
      });
    } catch (err) {
      handleApiError(err, 'Gagal membuat Google Spreadsheet baru.');
    } finally {
      setBusyAction(null);
    }
  };

  const requestCreateSpreadsheet = () => {
    setConfirmDialog({
      title: 'Buat Spreadsheet Baru?',
      description: `Aplikasi akan membuat Google Spreadsheet baru berjudul "${newSheetTitle.trim() || 'Data Booking & Pelanggan'}" dengan tab "Data Booking" (${orders.length} baris) dan "Data Pelanggan" (${uniqueCustomerCount} baris).`,
      confirmLabel: 'Buat & Export Data',
      onConfirm: executeCreateSpreadsheet,
    });
  };

  const handleLinkExistingSpreadsheet = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getWorkspaceAccessToken();
    if (!token) {
      setFeedback({ kind: 'err', text: 'Hubungkan akun Google terlebih dahulu.' });
      return;
    }
    const id = extractSpreadsheetId(sheetUrlInput);
    if (!id) {
      setFeedback({
        kind: 'err',
        text: 'Masukkan URL Google Spreadsheet atau Spreadsheet ID yang valid.',
      });
      return;
    }

    setBusyAction('link_sheet');
    setFeedback(null);
    try {
      const meta = await fetchSpreadsheetMeta(token, id);
      const nextConfig: IntegrationConfig = {
        ...config,
        spreadsheetId: meta.spreadsheetId,
        spreadsheetTitle: meta.title,
        spreadsheetUrl: meta.spreadsheetUrl,
      };
      await saveIntegrationConfig(nextConfig, adminUid);
      onConfigChanged(nextConfig);
      setSheetUrlInput('');
      setFeedback({
        kind: 'ok',
        text: `Spreadsheet "${meta.title}" berhasil ditautkan. Klik Export Data untuk mengisi tab Data Booking & Data Pelanggan.`,
      });
    } catch (err) {
      handleApiError(err, 'Tidak dapat menautkan Spreadsheet. Pastikan URL benar dan akun memiliki akses edit.');
    } finally {
      setBusyAction(null);
    }
  };

  const executeExportSpreadsheet = async () => {
    const token = getWorkspaceAccessToken();
    if (!token) {
      setFeedback({ kind: 'err', text: 'Hubungkan akun Google terlebih dahulu.' });
      return;
    }
    if (!config.spreadsheetId) {
      setFeedback({ kind: 'err', text: 'Buat atau tautkan Google Spreadsheet terlebih dahulu.' });
      return;
    }

    setBusyAction('export_sheet');
    setFeedback(null);
    try {
      const res = await exportOrdersToSpreadsheet(token, config.spreadsheetId, orders);
      const nextConfig: IntegrationConfig = {
        ...config,
        spreadsheetTitle: res.title,
        spreadsheetUrl: res.spreadsheetUrl,
        lastSheetBookingCount: res.bookingCount,
        lastSheetCustomerCount: res.customerCount,
      };
      await saveIntegrationConfig(nextConfig, adminUid, { stampSheetExport: true });
      onConfigChanged(nextConfig);
      setFeedback({
        kind: 'ok',
        text: `Export berhasil: ${res.bookingCount} data booking dan ${res.customerCount} data pelanggan diperbarui di "${res.title}".`,
      });
    } catch (err) {
      handleApiError(err, 'Gagal mengekspor data ke Google Spreadsheet.');
    } finally {
      setBusyAction(null);
    }
  };

  const requestExportSpreadsheet = () => {
    setConfirmDialog({
      title: 'Perbarui Isi Google Spreadsheet?',
      description: `Isi tab "Data Booking" dan "Data Pelanggan" di "${config.spreadsheetTitle || config.spreadsheetId}" akan diperbarui dengan ${orders.length} data booking dan ${uniqueCustomerCount} data pelanggan terbaru.`,
      confirmLabel: 'Ya, Export Sekarang',
      onConfirm: executeExportSpreadsheet,
    });
  };

  const inputClass =
    'w-full px-3.5 py-2.5 text-sm bg-[var(--bg-canvas)] text-[var(--text-ink)] border border-[var(--border-hairline)] rounded-[var(--radius-control)] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-accent)]/30 focus:border-[var(--color-brand-accent)]';

  return (
    <div className="space-y-6">
      {/* Connection Card */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h2 className="text-base font-bold text-[var(--text-ink)]">
            Koneksi Google Calendar & Google Sheets
          </h2>
          <p className="text-xs text-[var(--text-ink-muted)] leading-relaxed">
            {workspaceConnected
              ? `Terhubung selama sesi ini sebagai ${adminEmail}. Izin akses disimpan hanya di memori sementara demi keamanan akun Anda.`
              : 'Hubungkan akun Google admin untuk mengisi jadwal booking otomatis ke Google Calendar (lengkap dengan pengingat notifikasi HP) dan mengekspor data pelanggan serta booking ke Google Sheets.'}
          </p>
        </div>

        <div className="shrink-0 flex items-center gap-2">
          {workspaceConnected ? (
            <button
              type="button"
              onClick={() => {
                clearWorkspaceAccessToken();
                setFeedback({ kind: 'ok', text: 'Koneksi Google Calendar & Sheets diputuskan untuk sesi ini.' });
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border border-[var(--border-hairline)] text-[var(--text-ink-muted)] hover:text-[var(--text-ink)] hover:border-[var(--text-ink)] rounded-[var(--radius-control)] cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Putuskan Sesi
            </button>
          ) : (
            <GoogleConnectButton
              label="Hubungkan Google Calendar & Sheets"
              onClick={handleConnect}
              loading={connecting}
            />
          )}
        </div>
      </section>

      {feedback && (
        <p
          className={`text-sm font-medium px-4 py-3 rounded-[var(--radius-control)] border ${
            feedback.kind === 'ok'
              ? 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]'
              : 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
          }`}
        >
          {feedback.text}
        </p>
      )}

      {!workspaceConnected ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-[var(--text-ink)]">
            Belum terhubung ke Google Workspace
          </p>
          <p className="text-xs text-[var(--text-ink-muted)] max-w-lg mx-auto leading-relaxed">
            Klik tombol <strong>Hubungkan Google Calendar & Sheets</strong> di atas untuk memilih kalender tujuan, mengaktifkan pengingat jadwal HP, dan membuat atau memperbarui spreadsheet laporan booking.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Google Calendar Card */}
          <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
              <div className="flex items-center gap-2.5">
                <Calendar className="w-5 h-5 text-[var(--color-brand-accent)] shrink-0" />
                <div>
                  <h3 className="text-base font-bold text-[var(--text-ink)]">
                    Google Calendar (Notifikasi HP)
                  </h3>
                  <p className="text-xs text-[var(--text-ink-muted)]">
                    Pengingat otomatis: 1 hari, 2 jam & 30 menit sebelum servis
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={loadCalendars}
                disabled={loadingCalendars}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-[var(--border-hairline)] rounded-[var(--radius-control)] hover:border-[var(--text-ink)] cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3 h-3 ${loadingCalendars ? 'animate-spin' : ''}`} />
                Muat
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="bg-[var(--bg-canvas)] border border-[var(--border-hairline)] rounded-[var(--radius-control)] p-3">
                <p className="text-[var(--text-ink-muted)]">Belum Tersinkron</p>
                <p className="font-mono-num text-xl font-bold text-[var(--color-brand-accent)] mt-0.5">
                  {unsyncedOnsiteCount}
                </p>
              </div>
              <div className="bg-[var(--bg-canvas)] border border-[var(--border-hairline)] rounded-[var(--radius-control)] p-3">
                <p className="text-[var(--text-ink-muted)]">Sudah di Kalender</p>
                <p className="font-mono-num text-xl font-bold text-[#166534] mt-0.5">
                  {syncedOnsiteCount}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="calendar-select"
                  className="block text-xs font-medium text-[var(--text-ink-muted)] mb-1"
                >
                  Kalender Tujuan
                </label>
                <select
                  id="calendar-select"
                  value={selectedCalendarId}
                  onChange={(e) => setSelectedCalendarId(e.target.value)}
                  className={inputClass}
                >
                  {calendars.length === 0 && (
                    <option value={selectedCalendarId}>
                      {config.calendarName || 'Kalender Utama (primary)'}
                    </option>
                  )}
                  {calendars.map((cal) => (
                    <option key={cal.id} value={cal.id}>
                      {cal.summary}
                      {cal.primary ? ' (Utama)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-[var(--text-ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={inviteBothAdmins}
                  onChange={(e) => {
                    setInviteBothAdmins(e.target.checked);
                  }}
                  className="mt-0.5 accent-[var(--color-brand-accent)]"
                />
                <span>
                  Undang kedua admin (<strong>{ADMIN_EMAIL}</strong> & <strong>{CO_ADMIN_EMAIL}</strong>) ke setiap jadwal agar notifikasi masuk ke kedua handphone.
                </span>
              </label>

              <label className="flex items-start gap-2.5 text-xs text-[var(--text-ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSyncCalendar}
                  onChange={(e) => requestToggleAutoSync(e.target.checked)}
                  className="mt-0.5 accent-[var(--color-brand-accent)]"
                />
                <span>
                  <strong>Otomatis tambahkan booking jadwal baru</strong> ke kalender selama tab panel admin ini terbuka.
                </span>
              </label>
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => handleSaveCalendarPrefs()}
                disabled={busyAction !== null}
                className="px-4 py-2.5 text-xs font-semibold border border-[var(--border-hairline)] hover:border-[var(--text-ink)] text-[var(--text-ink)] rounded-[var(--radius-control)] cursor-pointer disabled:opacity-60"
              >
                {busyAction === 'save_cal' ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </button>
              <button
                type="button"
                onClick={requestSyncAllBookings}
                disabled={busyAction !== null || onsiteBookings.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] cursor-pointer disabled:opacity-60"
              >
                <Calendar className="w-3.5 h-3.5" />
                {busyAction === 'sync_cal'
                  ? 'Menyinkronkan...'
                  : `Sinkronkan ${onsiteBookings.length} Jadwal`}
              </button>
            </div>

            {config.lastCalendarSyncAt && (
              <p className="text-xs text-[var(--text-ink-muted)] font-mono-num">
                Sinkronisasi terakhir: {formatTimestamp(config.lastCalendarSyncAt)}
              </p>
            )}
          </section>

          {/* Google Sheets Card */}
          <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 space-y-5">
            <div className="flex items-center gap-2.5 border-b border-[var(--border-hairline)] pb-4">
              <FileSpreadsheet className="w-5 h-5 text-[#166534] shrink-0" />
              <div>
                <h3 className="text-base font-bold text-[var(--text-ink)]">
                  Google Sheets (Export Pelanggan & Booking)
                </h3>
                <p className="text-xs text-[var(--text-ink-muted)]">
                  Otomatis memisahkan tab Data Booking ({orders.length} baris) & Data Pelanggan ({uniqueCustomerCount} baris)
                </p>
              </div>
            </div>

            {config.spreadsheetId ? (
              <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-[var(--radius-control)] p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-[#166534] font-medium flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      Spreadsheet Tertaut
                    </p>
                    <p className="text-sm font-bold text-[#141413] truncate mt-0.5">
                      {config.spreadsheetTitle || config.spreadsheetId}
                    </p>
                  </div>
                  {isSafeHttpsUrl(config.spreadsheetUrl) && (
                    <a
                      href={config.spreadsheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-[#BBF7D0] text-[#166534] hover:border-[#166534] rounded-[var(--radius-control)] whitespace-nowrap shrink-0"
                    >
                      Buka
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                {config.lastSheetExportAt && (
                  <p className="text-xs text-[#166534]/80 font-mono-num">
                    Export terakhir: {formatTimestamp(config.lastSheetExportAt)} ·{' '}
                    {config.lastSheetBookingCount ?? 0} booking ·{' '}
                    {config.lastSheetCustomerCount ?? 0} pelanggan
                  </p>
                )}
                <button
                  type="button"
                  onClick={requestExportSpreadsheet}
                  disabled={busyAction !== null}
                  className="w-full py-2.5 text-xs font-semibold bg-[#166534] hover:bg-[#14532D] text-white rounded-[var(--radius-control)] transition-colors cursor-pointer disabled:opacity-60"
                >
                  {busyAction === 'export_sheet'
                    ? 'Mengekspor ke Spreadsheet...'
                    : `Export / Perbarui Data (${orders.length} Booking · ${uniqueCustomerCount} Pelanggan)`}
                </button>
              </div>
            ) : (
              <p className="text-xs text-[var(--text-ink-muted)] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] rounded-[var(--radius-control)] p-4">
                Belum ada Google Spreadsheet yang ditautkan. Buat spreadsheet baru atau tempel URL spreadsheet Anda di bawah ini.
              </p>
            )}

            {/* Create new spreadsheet */}
            <div className="space-y-2.5 pt-2 border-t border-[var(--border-hairline)]">
              <label
                htmlFor="new-sheet-title"
                className="block text-xs font-medium text-[var(--text-ink-muted)]"
              >
                Buat Spreadsheet Baru
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="new-sheet-title"
                  type="text"
                  maxLength={140}
                  value={newSheetTitle}
                  onChange={(e) => setNewSheetTitle(e.target.value)}
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={requestCreateSpreadsheet}
                  disabled={busyAction !== null}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[var(--text-ink)] hover:bg-[var(--color-brand-accent)] text-white rounded-[var(--radius-control)] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {busyAction === 'create_sheet' ? 'Membuat...' : 'Buat Baru'}
                </button>
              </div>
            </div>

            {/* Link existing spreadsheet */}
            <form
              onSubmit={handleLinkExistingSpreadsheet}
              className="space-y-2.5 pt-2 border-t border-[var(--border-hairline)]"
            >
              <label
                htmlFor="link-sheet-input"
                className="block text-xs font-medium text-[var(--text-ink-muted)]"
              >
                Atau Tautkan Spreadsheet yang Sudah Ada (URL / ID)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="link-sheet-input"
                  type="text"
                  value={sheetUrlInput}
                  onChange={(e) => setSheetUrlInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className={inputClass}
                />
                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold border border-[var(--border-hairline)] hover:border-[var(--text-ink)] text-[var(--text-ink)] rounded-[var(--radius-control)] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  {busyAction === 'link_sheet' ? 'Menautkan...' : 'Tautkan'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Explicit Confirmation Modal for Mutating Workspace Operations */}
      {confirmDialog && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="workspace-confirm-title"
        >
          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3
              id="workspace-confirm-title"
              className="text-lg font-bold text-[var(--text-ink)]"
            >
              {confirmDialog.title}
            </h3>
            <p className="text-sm text-[var(--text-ink-muted)] leading-relaxed">
              {confirmDialog.description}
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="px-4 py-2 text-xs font-semibold border border-[var(--border-hairline)] hover:border-[var(--text-ink)] text-[var(--text-ink)] rounded-[var(--radius-control)] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  const action = confirmDialog.onConfirm;
                  setConfirmDialog(null);
                  await action();
                }}
                className="px-4 py-2 text-xs font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] cursor-pointer"
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
