import { useEffect, useState } from 'react';
import { Trash2, Wrench, X } from 'lucide-react';
import { deleteServiceItem, saveServiceItem, slugifyServiceId } from '../lib/firestoreService';
import type { ServiceCatalogItem } from '../lib/types';

export type ServiceModalMode = 'create' | 'edit' | 'duplicate';

interface ServiceFormModalProps {
  open: boolean;
  mode: ServiceModalMode;
  initialService?: ServiceCatalogItem | null;
  defaultSortOrder?: number;
  adminUid: string;
  bootstrapDefaultsIfEmpty?: boolean;
  onClose: () => void;
  onSaved: (message: string, savedId: string) => void;
  onDeleted?: (message: string, deletedId: string) => void;
}

const CATEGORIES: ServiceCatalogItem['category'][] = [
  'Tuning & ECU',
  'Mesin & Bore Up',
  'Custom Modifikasi',
  'Paket Luar Kota',
];

export function ServiceFormModal({
  open,
  mode,
  initialService,
  defaultSortOrder = 10,
  adminUid,
  bootstrapDefaultsIfEmpty = false,
  onClose,
  onSaved,
  onDeleted,
}: ServiceFormModalProps) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ServiceCatalogItem['category']>('Tuning & ECU');
  const [sortOrder, setSortOrder] = useState(defaultSortOrder);
  const [priceLabel, setPriceLabel] = useState('');
  const [durationLabel, setDurationLabel] = useState('');
  const [summary, setSummary] = useState('');
  const [includesText, setIncludesText] = useState('');
  const [supportsOutOfTown, setSupportsOutOfTown] = useState(true);
  const [featured, setFeatured] = useState(false);
  const [isActive, setIsActive] = useState(true);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setConfirmDelete(false);
    setSaving(false);
    setDeleting(false);

    if ((mode === 'edit' || mode === 'duplicate') && initialService) {
      setName(mode === 'duplicate' ? `${initialService.name} (Salinan)` : initialService.name);
      setCategory(initialService.category);
      setSortOrder(
        mode === 'duplicate' ? (initialService.sortOrder ?? defaultSortOrder) + 5 : initialService.sortOrder ?? 10
      );
      setPriceLabel(initialService.priceLabel);
      setDurationLabel(initialService.durationLabel);
      setSummary(initialService.summary);
      setIncludesText(initialService.includes.join('\n'));
      setSupportsOutOfTown(Boolean(initialService.supportsOutOfTown));
      setFeatured(mode === 'duplicate' ? false : Boolean(initialService.featured));
      setIsActive(initialService.isActive !== false);
    } else {
      setName('');
      setCategory('Tuning & ECU');
      setSortOrder(defaultSortOrder);
      setPriceLabel('');
      setDurationLabel('');
      setSummary('');
      setIncludesText('');
      setSupportsOutOfTown(true);
      setFeatured(false);
      setIsActive(true);
    }
  }, [open, mode, initialService, defaultSortOrder]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving && !deleting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, saving, deleting, onClose]);

  if (!open) return null;

  const includeLines = includesText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setErrorMsg('Nama layanan minimal 2 karakter.');
      return;
    }
    if (!priceLabel.trim()) {
      setErrorMsg('Label harga wajib diisi.');
      return;
    }
    if (!durationLabel.trim()) {
      setErrorMsg('Estimasi durasi wajib diisi.');
      return;
    }

    setSaving(true);
    setErrorMsg('');
    try {
      const targetId =
        mode === 'edit' && initialService
          ? initialService.id
          : mode === 'duplicate'
          ? `${slugifyServiceId(name)}-${Date.now().toString(36).slice(-4)}`
          : slugifyServiceId(name);

      const savedId = await saveServiceItem(
        {
          id: targetId,
          category,
          name: name.trim(),
          priceLabel: priceLabel.trim(),
          durationLabel: durationLabel.trim(),
          summary: summary.trim(),
          includes: includeLines.slice(0, 12),
          supportsOutOfTown,
          featured,
          isActive,
          sortOrder: Number(sortOrder) || 10,
        },
        adminUid,
        { bootstrapDefaultsIfEmpty }
      );

      onSaved(
        mode === 'edit'
          ? `Layanan "${name.trim()}" berhasil diperbarui.`
          : mode === 'duplicate'
          ? `Salinan layanan "${name.trim()}" berhasil dibuat.`
          : `Layanan baru "${name.trim()}" berhasil ditambahkan.`,
        savedId
      );
      onClose();
    } catch (err) {
      console.error(err);
      setErrorMsg(
        err instanceof Error && err.message
          ? `Gagal menyimpan layanan: ${err.message.slice(0, 160)}`
          : 'Gagal menyimpan layanan. Pastikan koneksi stabil dan Anda login sebagai admin.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialService || mode !== 'edit') return;
    setDeleting(true);
    setErrorMsg('');
    try {
      await deleteServiceItem(initialService.id, {
        bootstrapDefaultsIfEmpty,
        adminUid,
      });
      onDeleted?.(`Layanan "${initialService.name}" telah dihapus.`, initialService.id);
      onClose();
    } catch (err) {
      console.error(err);
      setErrorMsg('Gagal menghapus layanan. Silakan coba lagi.');
    } finally {
      setDeleting(false);
    }
  };

  const inputClass =
    'w-full px-3.5 py-2.5 text-sm bg-[var(--bg-canvas)] text-[var(--text-ink)] border border-[var(--border-hairline)] rounded-[var(--radius-control)] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-accent)]/30 focus:border-[var(--color-brand-accent)]';
  const labelClass = 'block text-xs font-medium text-[var(--text-ink-muted)] mb-1.5';

  const modalTitle =
    mode === 'edit'
      ? 'Edit Layanan'
      : mode === 'duplicate'
      ? 'Duplikat Layanan'
      : 'Tambah Layanan Baru';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="service-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving && !deleting) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-[var(--bg-surface)] text-[var(--text-ink)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[var(--border-hairline)] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Wrench className="w-4 h-4 text-[var(--color-brand-accent)] shrink-0" />
            <h2 id="service-modal-title" className="text-base sm:text-lg font-bold truncate">
              {modalTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving || deleting}
            aria-label="Tutup popup"
            className="inline-flex items-center justify-center w-8 h-8 rounded-[var(--radius-control)] text-[var(--text-ink-muted)] hover:text-[var(--text-ink)] hover:bg-[var(--bg-surface-muted)] transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form id="service-modal-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {bootstrapDefaultsIfEmpty && (
            <p className="text-xs px-3.5 py-2.5 rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] text-[var(--text-ink-muted)] border border-[var(--border-hairline)]">
              Perubahan pertama akan otomatis menyimpan seluruh paket bawaan ke database agar layanan lain tetap tampil utuh.
            </p>
          )}

          <div>
            <label className={labelClass}>Nama Paket Layanan *</label>
            <input
              required
              autoFocus
              minLength={2}
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Dyno Tuning & Remap ECU"
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className={labelClass}>Kategori</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ServiceCatalogItem['category'])}
                className={inputClass}
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Urutan Tampil</label>
              <input
                type="number"
                min={0}
                max={999}
                value={sortOrder}
                onChange={(e) => setSortOrder(Number(e.target.value))}
                className={`${inputClass} font-mono-num`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Label Harga *</label>
              <input
                required
                maxLength={60}
                value={priceLabel}
                onChange={(e) => setPriceLabel(e.target.value)}
                placeholder="Mulai Rp 850.000"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Estimasi Durasi *</label>
              <input
                required
                maxLength={40}
                value={durationLabel}
                onChange={(e) => setDurationLabel(e.target.value)}
                placeholder="3–4 jam"
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-[var(--text-ink-muted)]">Deskripsi Singkat</label>
              <span className="text-[11px] font-mono-num text-[var(--text-ink-muted)]">{summary.length}/400</span>
            </div>
            <textarea
              rows={2}
              maxLength={400}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Jelaskan manfaat utama dan pengerjaan layanan ini..."
              className={inputClass}
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-[var(--text-ink-muted)]">
                Rincian Yang Didapat (1 baris = 1 poin)
              </label>
              <span
                className={`text-[11px] font-mono-num ${
                  includeLines.length > 12 ? 'text-[#B91C1C] font-semibold' : 'text-[var(--text-ink-muted)]'
                }`}
              >
                {includeLines.length}/12 poin
              </span>
            </div>
            <textarea
              rows={4}
              value={includesText}
              onChange={(e) => setIncludesText(e.target.value)}
              placeholder={'Laporan grafik dyno sebelum & sesudah\nKalibrasi AFR & ignition map\nUji jalan & cek suhu mesin'}
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
            <label className="flex items-center gap-2.5 p-3 border border-[var(--border-hairline)] rounded-[var(--radius-control)] bg-[var(--bg-canvas)] cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="w-4 h-4 accent-[var(--color-brand-accent)] cursor-pointer shrink-0"
              />
              <span className="text-xs font-medium text-[var(--text-ink)]">Aktif di Web</span>
            </label>
            <label className="flex items-center gap-2.5 p-3 border border-[var(--border-hairline)] rounded-[var(--radius-control)] bg-[var(--bg-canvas)] cursor-pointer">
              <input
                type="checkbox"
                checked={featured}
                onChange={(e) => setFeatured(e.target.checked)}
                className="w-4 h-4 accent-[var(--color-brand-accent)] cursor-pointer shrink-0"
              />
              <span className="text-xs font-medium text-[var(--text-ink)]">Unggulan Beranda</span>
            </label>
            <label className="flex items-center gap-2.5 p-3 border border-[var(--border-hairline)] rounded-[var(--radius-control)] bg-[var(--bg-canvas)] cursor-pointer">
              <input
                type="checkbox"
                checked={supportsOutOfTown}
                onChange={(e) => setSupportsOutOfTown(e.target.checked)}
                className="w-4 h-4 accent-[var(--color-brand-accent)] cursor-pointer shrink-0"
              />
              <span className="text-xs font-medium text-[var(--text-ink)]">Luar Kota</span>
            </label>
          </div>

          {errorMsg && (
            <p className="text-xs font-medium px-3.5 py-2.5 rounded-[var(--radius-control)] bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]">
              {errorMsg}
            </p>
          )}
        </form>

        {/* Modal Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] shrink-0">
          <div>
            {mode === 'edit' && initialService && onDeleted && (
              confirmDelete ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={deleting || saving}
                    onClick={handleDelete}
                    className="px-3 py-2 text-xs font-semibold bg-[#B91C1C] hover:bg-[#991B1B] text-white rounded-[var(--radius-control)] cursor-pointer disabled:opacity-60"
                  >
                    {deleting ? 'Menghapus...' : 'Ya, Hapus'}
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => setConfirmDelete(false)}
                    className="px-2.5 py-2 text-xs font-medium text-[var(--text-ink-muted)] hover:text-[var(--text-ink)] cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={saving || deleting}
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#B91C1C] border border-[#FECACA] hover:bg-[#FEF2F2] rounded-[var(--radius-control)] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus Layanan
                </button>
              )
            )}
          </div>

          <div className="flex items-center gap-2.5 ml-auto">
            <button
              type="button"
              disabled={saving || deleting}
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium border border-[var(--border-hairline)] hover:border-[var(--text-ink)] text-[var(--text-ink)] rounded-[var(--radius-control)] transition-colors cursor-pointer disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              form="service-modal-form"
              disabled={saving || deleting}
              className="px-5 py-2 text-sm font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] transition-colors cursor-pointer disabled:opacity-60"
            >
              {saving
                ? 'Menyimpan...'
                : mode === 'edit'
                ? 'Simpan Perubahan'
                : mode === 'duplicate'
                ? 'Buat Salinan'
                : 'Tambahkan Layanan'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
