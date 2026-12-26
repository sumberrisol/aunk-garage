import { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, query } from 'firebase/firestore';
import { Download, Edit3, Plus, Search, Star, Trash2, X } from 'lucide-react';
import { SEED_TESTIMONIALS } from '../lib/data';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  createTestimonial,
  deleteTestimonial,
  seedDefaultTestimonials,
  updateTestimonial,
} from '../lib/firestoreService';
import type { TestimonialItem } from '../lib/types';

interface AdminTestimonialsPanelProps {
  adminUid: string;
  onTestimonialsUpdated: () => void;
}

interface TestimonialDraft {
  authorName: string;
  motorModel: string;
  city: string;
  serviceType: string;
  rating: number;
  outcome: string;
  comment: string;
}

const EMPTY_DRAFT: TestimonialDraft = {
  authorName: '',
  motorModel: '',
  city: '',
  serviceType: '',
  rating: 5,
  outcome: '',
  comment: '',
};

type RatingFilter = 'all' | '5' | '4' | 'low';

export function AdminTestimonialsPanel({
  adminUid,
  onTestimonialsUpdated,
}: AdminTestimonialsPanelProps) {
  const [items, setItems] = useState<TestimonialItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>('all');
  const [seeding, setSeeding] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<TestimonialItem | null>(null);
  const [draft, setDraft] = useState<TestimonialDraft>(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');

  useEffect(() => {
    const q = query(collection(db, 'testimonials'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<TestimonialItem, 'id'>) }))
          .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
        setItems(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'testimonials')
    );
    return unsub;
  }, []);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filtered = items.filter((item) => {
    const matchRating =
      ratingFilter === 'all' ||
      (ratingFilter === '5' && item.rating >= 5) ||
      (ratingFilter === '4' && item.rating === 4) ||
      (ratingFilter === 'low' && item.rating <= 3);
    const matchSearch =
      !normalizedQuery ||
      item.authorName.toLowerCase().includes(normalizedQuery) ||
      item.motorModel.toLowerCase().includes(normalizedQuery) ||
      item.city.toLowerCase().includes(normalizedQuery) ||
      item.serviceType.toLowerCase().includes(normalizedQuery) ||
      item.comment.toLowerCase().includes(normalizedQuery) ||
      (item.outcome || '').toLowerCase().includes(normalizedQuery);
    return matchRating && matchSearch;
  });

  const openCreateModal = () => {
    setEditingItem(null);
    setDraft(EMPTY_DRAFT);
    setModalError('');
    setModalOpen(true);
    setFeedback(null);
  };

  const openEditModal = (item: TestimonialItem) => {
    setEditingItem(item);
    setDraft({
      authorName: item.authorName,
      motorModel: item.motorModel,
      city: item.city,
      serviceType: item.serviceType,
      rating: item.rating,
      outcome: item.outcome || '',
      comment: item.comment,
    });
    setModalError('');
    setModalOpen(true);
    setFeedback(null);
  };

  const closeModal = () => {
    if (saving) return;
    setModalOpen(false);
    setEditingItem(null);
    setModalError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setModalError('');
    setFeedback(null);
    try {
      if (editingItem) {
        await updateTestimonial(editingItem.id, draft);
        setFeedback({
          kind: 'ok',
          text: `Testimoni dari "${draft.authorName.trim()}" berhasil diperbarui.`,
        });
      } else {
        const cleanAuthor = draft.authorName.trim();
        if (cleanAuthor.length < 2) throw new Error('Nama pelanggan minimal 2 karakter.');
        if (draft.motorModel.trim().length < 2) throw new Error('Model motor minimal 2 karakter.');
        if (draft.city.trim().length < 2) throw new Error('Kota pelanggan minimal 2 karakter.');
        if (draft.serviceType.trim().length < 2) throw new Error('Jenis layanan minimal 2 karakter.');
        if (draft.comment.trim().length < 10) throw new Error('Isi testimoni minimal 10 karakter.');

        await createTestimonial({
          ownerUid: adminUid,
          authorName: draft.authorName,
          motorModel: draft.motorModel,
          city: draft.city,
          serviceType: draft.serviceType,
          rating: draft.rating,
          comment: draft.comment,
          outcome: draft.outcome,
        });
        setFeedback({
          kind: 'ok',
          text: `Testimoni baru dari "${cleanAuthor}" berhasil ditambahkan.`,
        });
      }
      onTestimonialsUpdated();
      setModalOpen(false);
      setEditingItem(null);
    } catch (err) {
      setModalError(
        err instanceof Error && err.message
          ? err.message
          : 'Gagal menyimpan testimoni. Periksa kembali isian formulir.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: TestimonialItem) => {
    setFeedback(null);
    try {
      await deleteTestimonial(item.id);
      setConfirmDeleteId(null);
      onTestimonialsUpdated();
      setFeedback({
        kind: 'ok',
        text: `Testimoni dari "${item.authorName}" telah dihapus.`,
      });
    } catch (err) {
      console.error(err);
      setFeedback({ kind: 'err', text: 'Gagal menghapus testimoni.' });
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    setFeedback(null);
    try {
      await seedDefaultTestimonials(adminUid);
      onTestimonialsUpdated();
      setFeedback({
        kind: 'ok',
        text: `${SEED_TESTIMONIALS.length} testimoni contoh berhasil dimuat ke database dan siap diedit.`,
      });
    } catch (err) {
      console.error(err);
      setFeedback({ kind: 'err', text: 'Gagal memuat testimoni contoh.' });
    } finally {
      setSeeding(false);
    }
  };

  return (
    <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
        <div>
          <h2 className="text-lg font-bold text-[var(--text-ink)]">
            Kelola Testimoni ({items.length})
          </h2>
          <p className="text-xs text-[var(--text-ink-muted)] mt-0.5">
            Tambah, edit, atau hapus ulasan pelanggan yang ditampilkan di halaman Beranda.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {items.length === 0 && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeed}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-[var(--border-hairline)] hover:border-[var(--text-ink)] text-[var(--text-ink)] rounded-[var(--radius-control)] cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {seeding ? 'Memuat...' : `Muat ${SEED_TESTIMONIALS.length} Testimoni Contoh`}
            </button>
          )}
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Testimoni
          </button>
        </div>
      </div>

      {items.length > 0 && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[var(--bg-surface-muted)] rounded-[var(--radius-card)] w-fit">
            {[
              { id: 'all' as const, label: 'Semua' },
              { id: '5' as const, label: '5 Bintang' },
              { id: '4' as const, label: '4 Bintang' },
              { id: 'low' as const, label: '≤ 3 Bintang' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRatingFilter(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-[var(--radius-control)] transition-colors cursor-pointer whitespace-nowrap ${
                  ratingFilter === opt.id
                    ? 'bg-[var(--bg-surface)] text-[var(--text-ink)] shadow-sm'
                    : 'text-[var(--text-ink-muted)] hover:text-[var(--text-ink)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-[var(--text-ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama, motor, kota, ulasan..."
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

      {items.length === 0 ? (
        <div className="bg-[var(--bg-canvas)] border border-[var(--border-hairline)] rounded-[var(--radius-control)] p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-[var(--text-ink)]">
            Belum ada testimoni di database
          </p>
          <p className="text-xs text-[var(--text-ink-muted)] max-w-md mx-auto leading-relaxed">
            Saat ini halaman Beranda masih menampilkan {SEED_TESTIMONIALS.length} testimoni bawaan. Klik <strong>Muat {SEED_TESTIMONIALS.length} Testimoni Contoh</strong> untuk mengimpornya ke database agar dapat diedit atau dihapus, atau klik <strong>Tambah Testimoni</strong>.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-[var(--bg-canvas)] border border-[var(--border-hairline)] rounded-[var(--radius-control)] p-8 text-center">
          <p className="text-sm text-[var(--text-ink-muted)]">
            Tidak ada testimoni yang cocok dengan filter pencarian.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[var(--border-hairline)]">
          {filtered.map((item) => {
            const isConfirming = confirmDeleteId === item.id;
            return (
              <div
                key={item.id}
                className="py-4 flex flex-col lg:flex-row lg:items-start justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-ink-muted)]">
                    <span className="inline-flex items-center gap-0.5 text-[#D97706]">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={`w-3.5 h-3.5 ${
                            i < item.rating ? 'fill-current' : 'text-[var(--border-hairline)]'
                          }`}
                        />
                      ))}
                    </span>
                    <span>·</span>
                    <span className="font-medium text-[var(--text-ink)]">{item.serviceType}</span>
                    <span>·</span>
                    <span>{item.motorModel}</span>
                    <span>·</span>
                    <span>{item.city}</span>
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-[var(--text-ink)]">
                    {item.authorName}
                  </h3>
                  <p className="text-xs sm:text-sm text-[var(--text-ink-muted)] leading-relaxed max-w-3xl">
                    “{item.comment}”
                  </p>
                  {item.outcome && (
                    <p className="text-xs font-medium text-[var(--color-brand-accent)]">
                      Hasil: {item.outcome}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditModal(item)}
                    className="inline-flex items-center gap-1.5 px-3 h-8 text-xs font-semibold border border-[var(--border-hairline)] rounded-[var(--radius-control)] text-[var(--text-ink)] hover:border-[var(--color-brand-accent)] transition-colors cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>

                  {isConfirming ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleDelete(item)}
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
                      title="Hapus testimoni"
                      onClick={() => setConfirmDeleteId(item.id)}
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

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="testimonial-modal-title"
        >
          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-xl">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
              <h3
                id="testimonial-modal-title"
                className="text-lg font-bold text-[var(--text-ink)]"
              >
                {editingItem ? 'Edit Testimoni Pelanggan' : 'Tambah Testimoni Baru'}
              </h3>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Tutup"
                className="inline-flex items-center justify-center w-8 h-8 rounded-[var(--radius-control)] border border-[var(--border-hairline)] text-[var(--text-ink-muted)] hover:text-[var(--text-ink)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-ink-muted)] mb-1">
                    Nama Pelanggan
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={80}
                    value={draft.authorName}
                    onChange={(e) => setDraft({ ...draft, authorName: e.target.value })}
                    placeholder="Contoh: Dimas Pratama"
                    className="w-full px-3 py-2 text-sm bg-[var(--bg-canvas)] text-[var(--text-ink)] border border-[var(--border-hairline)] rounded-[var(--radius-control)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-ink-muted)] mb-1">
                    Kota
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={60}
                    value={draft.city}
                    onChange={(e) => setDraft({ ...draft, city: e.target.value })}
                    placeholder="Contoh: Bandung"
                    className="w-full px-3 py-2 text-sm bg-[var(--bg-canvas)] text-[var(--text-ink)] border border-[var(--border-hairline)] rounded-[var(--radius-control)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-ink-muted)] mb-1">
                    Model Motor
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={80}
                    value={draft.motorModel}
                    onChange={(e) => setDraft({ ...draft, motorModel: e.target.value })}
                    placeholder="Contoh: Yamaha XMAX 250"
                    className="w-full px-3 py-2 text-sm bg-[var(--bg-canvas)] text-[var(--text-ink)] border border-[var(--border-hairline)] rounded-[var(--radius-control)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-ink-muted)] mb-1">
                    Jenis Layanan
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={80}
                    value={draft.serviceType}
                    onChange={(e) => setDraft({ ...draft, serviceType: e.target.value })}
                    placeholder="Contoh: Dyno Tuning & Remap ECU"
                    className="w-full px-3 py-2 text-sm bg-[var(--bg-canvas)] text-[var(--text-ink)] border border-[var(--border-hairline)] rounded-[var(--radius-control)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-ink-muted)] mb-1">
                    Rating
                  </label>
                  <div className="flex items-center gap-1.5 py-1.5">
                    {[1, 2, 3, 4, 5].map((starVal) => (
                      <button
                        key={starVal}
                        type="button"
                        onClick={() => setDraft({ ...draft, rating: starVal })}
                        aria-label={`Rating ${starVal} bintang`}
                        className="cursor-pointer p-0.5"
                      >
                        <Star
                          className={`w-6 h-6 transition-colors ${
                            starVal <= draft.rating
                              ? 'fill-[#D97706] text-[#D97706]'
                              : 'text-[var(--border-hairline)]'
                          }`}
                        />
                      </button>
                    ))}
                    <span className="text-xs font-mono-num text-[var(--text-ink-muted)] ml-1">
                      {draft.rating}/5
                    </span>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-ink-muted)] mb-1">
                    Hasil Singkat (Opsional)
                  </label>
                  <input
                    maxLength={120}
                    value={draft.outcome}
                    onChange={(e) => setDraft({ ...draft, outcome: e.target.value })}
                    placeholder="Contoh: +3.1 HP, tarikan halus"
                    className="w-full px-3 py-2 text-sm bg-[var(--bg-canvas)] text-[var(--text-ink)] border border-[var(--border-hairline)] rounded-[var(--radius-control)]"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[var(--text-ink-muted)]">
                    Isi Ulasan / Testimoni
                  </label>
                  <span className="text-[11px] font-mono-num text-[var(--text-ink-muted)]">
                    {draft.comment.length}/500
                  </span>
                </div>
                <textarea
                  required
                  minLength={10}
                  maxLength={500}
                  rows={4}
                  value={draft.comment}
                  onChange={(e) => setDraft({ ...draft, comment: e.target.value })}
                  placeholder="Tulis pengalaman pelanggan (minimal 10 karakter)..."
                  className="w-full px-3 py-2 text-sm bg-[var(--bg-canvas)] text-[var(--text-ink)] border border-[var(--border-hairline)] rounded-[var(--radius-control)]"
                />
              </div>

              {modalError && (
                <p className="text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 rounded-[var(--radius-control)]">
                  {modalError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={closeModal}
                  className="px-4 py-2 text-xs font-semibold border border-[var(--border-hairline)] hover:border-[var(--text-ink)] text-[var(--text-ink)] rounded-[var(--radius-control)] cursor-pointer disabled:opacity-60"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-semibold bg-[var(--color-brand-accent)] hover:bg-[var(--color-brand-accent-hover)] text-[var(--color-accent-fg)] rounded-[var(--radius-control)] cursor-pointer disabled:opacity-60"
                >
                  {saving
                    ? 'Menyimpan...'
                    : editingItem
                    ? 'Simpan Perubahan'
                    : 'Tambah Testimoni'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
