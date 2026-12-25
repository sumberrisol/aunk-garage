import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  Plus,
  Settings,
  Star,
  Trash2,
} from 'lucide-react';
import { ServiceFormModal, type ServiceModalMode } from '../components/ServiceFormModal';
import { deleteServiceItem, saveServiceItem } from '../lib/firestoreService';
import type { PageRoute, ServiceCatalogItem, SiteConfig, WorkshopSettings } from '../lib/types';
import { sanitizePhoneForWa } from '../lib/workshop';

interface ServicesPageProps {
  settings: WorkshopSettings;
  siteConfig: SiteConfig;
  services: ServiceCatalogItem[];
  isAdmin?: boolean;
  adminUid?: string;
  isUsingDefaultServices?: boolean;
  onOpenAdminServices?: () => void;
  onNavigate: (page: PageRoute, opts?: { serviceId?: string; orderType?: 'onsite' | 'out_of_town' }) => void;
}

const CATEGORIES: Array<'Semua' | ServiceCatalogItem['category']> = [
  'Semua',
  'Tuning & ECU',
  'Mesin & Bore Up',
  'Custom Modifikasi',
  'Paket Luar Kota',
];

export function ServicesPage({
  settings,
  siteConfig,
  services,
  isAdmin = false,
  adminUid,
  isUsingDefaultServices = false,
  onOpenAdminServices,
  onNavigate,
}: ServicesPageProps) {
  const [filter, setFilter] = useState<'Semua' | ServiceCatalogItem['category']>('Semua');
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<ServiceModalMode>('create');
  const [selectedService, setSelectedService] = useState<ServiceCatalogItem | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const canManage = Boolean(isAdmin && adminUid);
  const visibleServices = canManage ? services : services.filter((s) => s.isActive !== false);
  const filtered =
    filter === 'Semua'
      ? visibleServices
      : visibleServices.filter((s) => s.category === filter);

  const hiddenCount = canManage ? services.filter((s) => s.isActive === false).length : 0;

  const openCreateModal = () => {
    setSelectedService(null);
    setModalMode('create');
    setModalOpen(true);
    setFeedback(null);
  };

  const openEditModal = (svc: ServiceCatalogItem) => {
    setSelectedService(svc);
    setModalMode('edit');
    setModalOpen(true);
    setFeedback(null);
  };

  const openDuplicateModal = (svc: ServiceCatalogItem) => {
    setSelectedService(svc);
    setModalMode('duplicate');
    setModalOpen(true);
    setFeedback(null);
  };

  const handleToggleFlag = async (svc: ServiceCatalogItem, key: 'isActive' | 'featured') => {
    if (!adminUid) return;
    setFeedback(null);
    try {
      await saveServiceItem(
        {
          id: svc.id,
          category: svc.category,
          name: svc.name,
          priceLabel: svc.priceLabel,
          durationLabel: svc.durationLabel,
          summary: svc.summary,
          includes: svc.includes,
          supportsOutOfTown: Boolean(svc.supportsOutOfTown),
          featured: key === 'featured' ? !svc.featured : Boolean(svc.featured),
          isActive: key === 'isActive' ? !(svc.isActive !== false) : svc.isActive !== false,
          sortOrder: svc.sortOrder ?? 10,
        },
        adminUid,
        { bootstrapDefaultsIfEmpty: isUsingDefaultServices }
      );
      setFeedback({
        kind: 'ok',
        text:
          key === 'featured'
            ? !svc.featured
              ? `"${svc.name}" ditandai sebagai layanan unggulan Beranda.`
              : `"${svc.name}" dilepas dari layanan unggulan Beranda.`
            : svc.isActive === false
            ? `"${svc.name}" ditampilkan kembali ke pelanggan.`
            : `"${svc.name}" disembunyikan dari halaman publik.`,
      });
    } catch (err) {
      console.error(err);
      setFeedback({ kind: 'err', text: 'Gagal mengubah status layanan.' });
    }
  };

  const handleDelete = async (svc: ServiceCatalogItem) => {
    if (!adminUid) return;
    setFeedback(null);
    try {
      await deleteServiceItem(svc.id, {
        bootstrapDefaultsIfEmpty: isUsingDefaultServices,
        adminUid,
      });
      setConfirmDeleteId(null);
      setFeedback({ kind: 'ok', text: `Layanan "${svc.name}" telah dihapus.` });
    } catch (err) {
      console.error(err);
      setFeedback({ kind: 'err', text: 'Gagal menghapus layanan.' });
    }
  };

  return (
    <div className="bg-[var(--bg-canvas)] text-[var(--text-ink)] min-h-[calc(100vh-4rem)]">
      <section className="bg-[var(--bg-surface)] border-b border-[var(--border-hairline)]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 sm:py-16 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-4">
              <p className="text-xs font-semibold text-[var(--color-brand-accent)]">Katalog Layanan</p>
              <h1 className="font-display text-4xl sm:text-6xl font-bold tracking-tight text-[var(--text-ink)] max-w-3xl">
                Tuning Profesional, Mesin Harian & Custom Build
              </h1>
              <p className="text-sm sm:text-base text-[var(--text-ink-muted)] max-w-2xl leading-relaxed">
                Pilih paket pengerjaan sesuai kebutuhan motor Anda. Seluruh layanan mendukung booking jadwal di tempat maupun pengiriman part/unit dari luar kota dengan pelacakan resi real-time.
              </p>
            </div>

            {canManage && (
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Tambah Layanan
                </button>
                {onOpenAdminServices && (
                  <button
                    type="button"
                    onClick={onOpenAdminServices}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border border-[var(--border-hairline)] hover:border-[var(--text-ink)] text-[var(--text-ink)] rounded-[var(--radius-control)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Settings className="w-4 h-4" />
                    Kelola di Admin
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[var(--bg-surface-muted)] rounded-[var(--radius-card)] w-fit">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFilter(cat)}
                  className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-[var(--radius-control)] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filter === cat
                      ? 'bg-[var(--bg-surface)] text-[var(--text-ink)] shadow-sm'
                      : 'text-[var(--text-ink-muted)] hover:text-[var(--text-ink)]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {canManage && (
              <p className="text-xs font-mono-num text-[var(--text-ink-muted)]">
                Mode Admin · {services.length} layanan{hiddenCount > 0 ? ` (${hiddenCount} disembunyikan)` : ''}
              </p>
            )}
          </div>

          {feedback && (
            <p
              className={`text-xs font-medium px-4 py-2.5 rounded-[var(--radius-control)] border ${
                feedback.kind === 'ok'
                  ? 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]'
                  : 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
              }`}
            >
              {feedback.text}
            </p>
          )}
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-5 sm:px-8 py-14">
        {filtered.length === 0 ? (
          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-10 text-center space-y-4">
            <p className="text-sm text-[var(--text-ink-muted)]">
              Belum ada layanan pada kategori ini.
            </p>
            {canManage && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Tambah Layanan Pertama
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {filtered.map((svc, idx) => {
              const active = svc.isActive !== false;
              const isOutOfTownOnly = svc.category === 'Paket Luar Kota';
              const isConfirmingDelete = confirmDeleteId === svc.id;
              const waUrl = `https://wa.me/${sanitizePhoneForWa(settings.whatsappNumber)}?text=${encodeURIComponent(
                `Halo ${siteConfig.brandName}, saya ingin bertanya tentang layanan "${svc.name}".`
              )}`;

              return (
                <article
                  key={svc.id}
                  className={`bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 sm:p-8 flex flex-col justify-between gap-6 transition-opacity ${
                    active ? '' : 'opacity-65'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-ink-muted)]">
                      <span className="font-mono-num">
                        {String(idx + 1).padStart(2, '0')} · {svc.category}
                        {canManage && svc.featured && (
                          <span className="ml-2 font-semibold text-[var(--color-brand-accent)]">
                            · Unggulan
                          </span>
                        )}
                        {canManage && !active && (
                          <span className="ml-2 font-semibold text-[#B91C1C]">
                            · Disembunyikan
                          </span>
                        )}
                      </span>
                      <span className="font-mono-num">Estimasi {svc.durationLabel}</span>
                    </div>

                    <div>
                      <h2 className="text-xl sm:text-2xl font-bold text-[var(--text-ink)] tracking-tight">
                        {svc.name}
                      </h2>
                      <p className="text-base font-semibold font-mono-num text-[var(--color-brand-accent)] mt-1">
                        {svc.priceLabel}
                      </p>
                    </div>

                    <p className="text-sm text-[var(--text-ink-muted)] leading-relaxed">
                      {svc.summary}
                    </p>

                    {svc.includes.length > 0 && (
                      <ul className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
                        {svc.includes.map((inc) => (
                          <li key={inc} className="flex items-start gap-2.5 text-sm text-[var(--text-ink)]">
                            <Check
                              className="w-4 h-4 shrink-0 mt-0.5"
                              style={{ color: 'var(--color-status-open)' }}
                            />
                            <span>{inc}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="space-y-3 pt-4 border-t border-[var(--border-hairline)]">
                    <div className="flex flex-wrap items-center gap-4">
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate('booking', {
                            serviceId: svc.id,
                            orderType: isOutOfTownOnly ? 'out_of_town' : 'onsite',
                          })
                        }
                        className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isOutOfTownOnly ? 'Booking Luar Kota' : 'Pilih & Booking'}
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm font-medium text-[var(--text-ink-muted)] hover:text-[var(--text-ink)] underline underline-offset-4 whitespace-nowrap shrink-0 transition-colors"
                      >
                        Tanya via WhatsApp
                      </a>
                    </div>

                    {canManage && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-dashed border-[var(--border-hairline)]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(svc)}
                            className="inline-flex items-center gap-1.5 px-3 h-8 text-xs font-semibold border border-[var(--border-hairline)] hover:border-[var(--color-brand-accent)] text-[var(--text-ink)] rounded-[var(--radius-control)] transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => openDuplicateModal(svc)}
                            title="Duplikat layanan"
                            className="inline-flex items-center gap-1 px-2.5 h-8 text-xs font-medium border border-[var(--border-hairline)] hover:border-[var(--text-ink)] text-[var(--text-ink-muted)] hover:text-[var(--text-ink)] rounded-[var(--radius-control)] transition-colors cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            Duplikat
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleFlag(svc, 'featured')}
                            title={svc.featured ? 'Hapus dari unggulan beranda' : 'Jadikan unggulan beranda'}
                            className={`inline-flex items-center justify-center w-8 h-8 border rounded-[var(--radius-control)] transition-colors cursor-pointer ${
                              svc.featured
                                ? 'border-[var(--color-brand-accent)] bg-[var(--color-brand-accent-soft)] text-[var(--color-brand-accent)]'
                                : 'border-[var(--border-hairline)] text-[var(--text-ink-muted)] hover:text-[var(--text-ink)]'
                            }`}
                          >
                            <Star className={`w-3.5 h-3.5 ${svc.featured ? 'fill-current' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleFlag(svc, 'isActive')}
                            title={active ? 'Sembunyikan layanan' : 'Tampilkan layanan'}
                            className="inline-flex items-center justify-center w-8 h-8 border border-[var(--border-hairline)] text-[var(--text-ink-muted)] hover:text-[var(--text-ink)] rounded-[var(--radius-control)] transition-colors cursor-pointer"
                          >
                            {active ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          </button>
                        </div>

                        {isConfirmingDelete ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDelete(svc)}
                              className="px-2.5 h-8 text-xs font-semibold bg-[#B91C1C] hover:bg-[#991B1B] text-white rounded-[var(--radius-control)] cursor-pointer"
                            >
                              Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 h-8 text-xs text-[var(--text-ink-muted)] cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(svc.id)}
                            title="Hapus layanan"
                            className="inline-flex items-center justify-center w-8 h-8 border border-[var(--border-hairline)] text-[var(--text-ink-muted)] hover:text-[#B91C1C] hover:border-[#FCA5A5] rounded-[var(--radius-control)] transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {canManage && adminUid && (
        <ServiceFormModal
          open={modalOpen}
          mode={modalMode}
          initialService={selectedService}
          defaultSortOrder={(services.length + 1) * 10}
          adminUid={adminUid}
          bootstrapDefaultsIfEmpty={isUsingDefaultServices}
          onClose={() => setModalOpen(false)}
          onSaved={(message) => setFeedback({ kind: 'ok', text: message })}
          onDeleted={(message) => setFeedback({ kind: 'ok', text: message })}
        />
      )}
    </div>
  );
}
