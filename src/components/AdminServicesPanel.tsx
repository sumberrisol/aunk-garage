import { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, query } from 'firebase/firestore';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Plus,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import { SERVICE_CATALOG } from '../lib/data';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  deleteServiceItem,
  saveServiceItem,
  seedDefaultServices,
  swapServiceOrder,
} from '../lib/firestoreService';
import type { ServiceCatalogItem } from '../lib/types';
import { ServiceFormModal, type ServiceModalMode } from './ServiceFormModal';

interface AdminServicesPanelProps {
  adminUid: string;
}

const CATEGORIES: Array<'Semua' | ServiceCatalogItem['category']> = [
  'Semua',
  'Tuning & ECU',
  'Mesin & Bore Up',
  'Custom Modifikasi',
  'Paket Luar Kota',
];

export function AdminServicesPanel({ adminUid }: AdminServicesPanelProps) {
  const [services, setServices] = useState<ServiceCatalogItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'Semua' | ServiceCatalogItem['category']>('Semua');
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<ServiceModalMode>('create');
  const [selectedService, setSelectedService] = useState<ServiceCatalogItem | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const q = query(collection(db, 'services'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as ServiceCatalogItem)
          .sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99) || a.name.localeCompare(b.name));
        setServices(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'services')
    );
    return unsub;
  }, []);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filtered = services.filter((svc) => {
    const matchCat = categoryFilter === 'Semua' || svc.category === categoryFilter;
    const matchSearch =
      !normalizedQuery ||
      svc.name.toLowerCase().includes(normalizedQuery) ||
      svc.category.toLowerCase().includes(normalizedQuery) ||
      svc.priceLabel.toLowerCase().includes(normalizedQuery) ||
      svc.summary.toLowerCase().includes(normalizedQuery);
    return matchCat && matchSearch;
  });

  const canReorder = categoryFilter === 'Semua' && !normalizedQuery;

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
    setFeedback(null);
    try {
      await saveServiceItem(
        {
          ...svc,
          isActive: key === 'isActive' ? !(svc.isActive !== false) : svc.isActive !== false,
          featured: key === 'featured' ? !svc.featured : Boolean(svc.featured),
        },
        adminUid
      );
    } catch (err) {
      console.error(err);
      setFeedback({ kind: 'err', text: 'Gagal mengubah status layanan.' });
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= services.length) return;
    setFeedback(null);
    try {
      await swapServiceOrder(services[index], services[targetIndex], adminUid);
    } catch (err) {
      console.error(err);
      setFeedback({ kind: 'err', text: 'Gagal mengubah urutan layanan.' });
    }
  };

  const handleDelete = async (id: string, name: string) => {
    setFeedback(null);
    try {
      await deleteServiceItem(id);
      setConfirmDeleteId(null);
      setFeedback({ kind: 'ok', text: `Layanan "${name}" telah dihapus.` });
    } catch (err) {
      console.error(err);
      setFeedback({ kind: 'err', text: 'Gagal menghapus layanan.' });
    }
  };

  const handleSeedDefaults = async () => {
    setSeeding(true);
    setFeedback(null);
    try {
      await seedDefaultServices(adminUid);
      setFeedback({
        kind: 'ok',
        text: `${SERVICE_CATALOG.length} paket layanan bawaan berhasil dimuat ke database dan siap diedit.`,
      });
    } catch (err) {
      console.error(err);
      setFeedback({ kind: 'err', text: 'Gagal memuat daftar layanan bawaan.' });
    } finally {
      setSeeding(false);
    }
  };

  return (
    <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
        <div>
          <h2 className="text-lg font-bold text-[var(--text-ink)]">
            Kelola Layanan ({services.length})
          </h2>
          <p className="text-xs text-[var(--text-ink-muted)] mt-0.5">
            Tambah, edit lewat popup, duplikat, atur urutan, atau hapus layanan. Semua perubahan langsung tampil di halaman Layanan, Booking, dan Beranda.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {services.length === 0 && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedDefaults}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-[var(--border-hairline)] hover:border-[var(--text-ink)] text-[var(--text-ink)] rounded-[var(--radius-control)] cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {seeding ? 'Memuat...' : `Muat ${SERVICE_CATALOG.length} Layanan Bawaan`}
            </button>
          )}
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Layanan
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      {services.length > 0 && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[var(--bg-surface-muted)] rounded-[var(--radius-card)] w-fit">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-[var(--radius-control)] transition-colors cursor-pointer whitespace-nowrap ${
                  categoryFilter === cat
                    ? 'bg-[var(--bg-surface)] text-[var(--text-ink)] shadow-sm'
                    : 'text-[var(--text-ink-muted)] hover:text-[var(--text-ink)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-[var(--text-ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama, kategori, atau harga..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[var(--bg-canvas)] text-[var(--text-ink)] border border-[var(--border-hairline)] rounded-[var(--radius-control)] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-accent)]/30 focus:border-[var(--color-brand-accent)]"
            />
          </div>
        </div>
      )}

      {feedback && (
        <p
          className={`text-xs font-medium px-3.5 py-2.5 rounded-[var(--radius-control)] border ${
            feedback.kind === 'ok'
              ? 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]'
              : 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
          }`}
        >
          {feedback.text}
        </p>
      )}

      {services.length === 0 ? (
        <div className="bg-[var(--bg-canvas)] border border-[var(--border-hairline)] rounded-[var(--radius-control)] p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-[var(--text-ink)]">
            Belum ada layanan di database
          </p>
          <p className="text-xs text-[var(--text-ink-muted)] max-w-md mx-auto leading-relaxed">
            Saat ini website masih menampilkan {SERVICE_CATALOG.length} layanan bawaan. Klik <strong>Muat {SERVICE_CATALOG.length} Layanan Bawaan</strong> untuk mengimpor semuanya ke database, atau klik <strong>Tambah Layanan</strong> untuk membuat paket baru.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-[var(--bg-canvas)] border border-[var(--border-hairline)] rounded-[var(--radius-control)] p-8 text-center">
          <p className="text-sm text-[var(--text-ink-muted)]">
            Tidak ada layanan yang cocok dengan filter pencarian.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[var(--border-hairline)]">
          {filtered.map((svc, idx) => {
            const active = svc.isActive !== false;
            const isConfirming = confirmDeleteId === svc.id;
            return (
              <div
                key={svc.id}
                className={`py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                  active ? '' : 'opacity-60'
                }`}
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num text-[var(--text-ink-muted)]">
                    <span>#{svc.sortOrder ?? 10}</span>
                    <span>·</span>
                    <span>{svc.category}</span>
                    <span>·</span>
                    <span>{svc.durationLabel}</span>
                    {svc.supportsOutOfTown && (
                      <>
                        <span>·</span>
                        <span>Luar Kota</span>
                      </>
                    )}
                    {svc.featured && (
                      <>
                        <span>·</span>
                        <span className="font-semibold text-[var(--color-brand-accent)]">Unggulan</span>
                      </>
                    )}
                    {!active && (
                      <>
                        <span>·</span>
                        <span className="font-semibold text-[#B91C1C]">Disembunyikan</span>
                      </>
                    )}
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-[var(--text-ink)]">{svc.name}</h3>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <span className="font-semibold font-mono-num text-[var(--color-brand-accent)]">
                      {svc.priceLabel}
                    </span>
                    <span className="text-[var(--text-ink-muted)] font-mono-num">
                      {svc.includes.length} poin rincian
                    </span>
                  </div>
                  {svc.summary && (
                    <p className="text-xs text-[var(--text-ink-muted)] line-clamp-2 max-w-2xl">
                      {svc.summary}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {canReorder && (
                    <>
                      <button
                        type="button"
                        disabled={idx === 0}
                        title="Naikkan urutan"
                        onClick={() => handleMove(idx, -1)}
                        className="inline-flex items-center justify-center w-8 h-8 border border-[var(--border-hairline)] rounded-[var(--radius-control)] text-[var(--text-ink-muted)] hover:text-[var(--text-ink)] transition-colors cursor-pointer disabled:opacity-30"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === services.length - 1}
                        title="Turunkan urutan"
                        onClick={() => handleMove(idx, 1)}
                        className="inline-flex items-center justify-center w-8 h-8 border border-[var(--border-hairline)] rounded-[var(--radius-control)] text-[var(--text-ink-muted)] hover:text-[var(--text-ink)] transition-colors cursor-pointer disabled:opacity-30"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    title={svc.featured ? 'Hapus dari unggulan beranda' : 'Jadikan unggulan beranda'}
                    onClick={() => handleToggleFlag(svc, 'featured')}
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
                    title={active ? 'Sembunyikan layanan' : 'Tampilkan layanan'}
                    onClick={() => handleToggleFlag(svc, 'isActive')}
                    className="inline-flex items-center justify-center w-8 h-8 border border-[var(--border-hairline)] rounded-[var(--radius-control)] text-[var(--text-ink-muted)] hover:text-[var(--text-ink)] transition-colors cursor-pointer"
                  >
                    {active ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    title="Duplikat layanan"
                    onClick={() => openDuplicateModal(svc)}
                    className="inline-flex items-center justify-center w-8 h-8 border border-[var(--border-hairline)] rounded-[var(--radius-control)] text-[var(--text-ink-muted)] hover:text-[var(--text-ink)] transition-colors cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Edit layanan lewat popup"
                    onClick={() => openEditModal(svc)}
                    className="inline-flex items-center gap-1.5 px-3 h-8 text-xs font-semibold border border-[var(--border-hairline)] rounded-[var(--radius-control)] text-[var(--text-ink)] hover:border-[var(--color-brand-accent)] transition-colors cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>

                  {isConfirming ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleDelete(svc.id, svc.name)}
                        className="px-2.5 h-8 text-xs font-semibold bg-[#B91C1C] text-white rounded-[var(--radius-control)] cursor-pointer"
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
                      title="Hapus layanan"
                      onClick={() => setConfirmDeleteId(svc.id)}
                      className="inline-flex items-center justify-center w-8 h-8 border border-[var(--border-hairline)] rounded-[var(--radius-control)] text-[var(--text-ink-muted)] hover:text-[#B91C1C] hover:border-[#FCA5A5] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ServiceFormModal
        open={modalOpen}
        mode={modalMode}
        initialService={selectedService}
        defaultSortOrder={(services.length + 1) * 10}
        adminUid={adminUid}
        onClose={() => setModalOpen(false)}
        onSaved={(message) => setFeedback({ kind: 'ok', text: message })}
        onDeleted={(message) => setFeedback({ kind: 'ok', text: message })}
      />
    </section>
  );
}
