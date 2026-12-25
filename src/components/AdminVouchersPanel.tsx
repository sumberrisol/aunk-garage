import { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, query } from 'firebase/firestore';
import { Copy, Eye, EyeOff, RefreshCw, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  createVoucher,
  deleteVoucher,
  updateVoucherFlags,
} from '../lib/firestoreService';
import type { VoucherItem } from '../lib/types';
import {
  formatShortDate,
  formatVoucherDiscount,
  generateVoucherCode,
} from '../lib/workshop';

interface AdminVouchersPanelProps {
  adminUid: string;
}

export function AdminVouchersPanel({ adminUid }: AdminVouchersPanelProps) {
  const [vouchers, setVouchers] = useState<VoucherItem[]>([]);
  const [copiedCode, setCopiedCode] = useState('');
  const [code, setCode] = useState(() => generateVoucherCode('AUNK'));
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<'percent' | 'fixed'>('percent');
  const [discountValue, setDiscountValue] = useState('10');
  const [minOrderNote, setMinOrderNote] = useState('Berlaku semua layanan');
  const [maxUses, setMaxUses] = useState('50');
  const [expiresAt, setExpiresAt] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [showOnBooking, setShowOnBooking] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const q = query(collection(db, 'vouchers'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as VoucherItem)
          .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
        setVouchers(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'vouchers')
    );
    return unsub;
  }, []);

  const handleGenerate = () => {
    setCode(generateVoucherCode('AUNK'));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const numericValue = Number(discountValue);
    if (!Number.isFinite(numericValue) || numericValue <= 0) {
      setFeedback({ type: 'err', text: 'Nilai potongan harus berupa angka lebih dari 0.' });
      return;
    }
    if (discountType === 'percent' && numericValue > 100) {
      setFeedback({ type: 'err', text: 'Potongan persentase maksimal 100%.' });
      return;
    }
    if (discountType === 'fixed' && numericValue < 1000) {
      setFeedback({ type: 'err', text: 'Potongan nominal minimal Rp 1.000.' });
      return;
    }

    setSaving(true);
    try {
      await createVoucher({
        code,
        title,
        description,
        discountType,
        discountValue: numericValue,
        minOrderNote,
        maxUses: Number(maxUses) || 0,
        expiresAt,
        isActive,
        showOnBooking,
        adminUid,
      });
      setFeedback({
        type: 'ok',
        text: `Voucher ${code.toUpperCase()} berhasil dibuat${showOnBooking ? ' dan langsung ditampilkan di halaman Booking.' : '.'}`,
      });
      setCode(generateVoucherCode('AUNK'));
      setTitle('');
      setDescription('');
      setExpiresAt('');
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuat voucher.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = (val: string) => {
    navigator.clipboard?.writeText(val).catch(() => undefined);
    setCopiedCode(val);
    setTimeout(() => setCopiedCode(''), 1800);
  };

  const handleToggleActive = async (v: VoucherItem) => {
    try {
      await updateVoucherFlags(v.code, { isActive: !v.isActive });
    } catch {
      setFeedback({ type: 'err', text: 'Gagal mengubah status aktif voucher.' });
    }
  };

  const handleToggleShow = async (v: VoucherItem) => {
    try {
      await updateVoucherFlags(v.code, { showOnBooking: !v.showOnBooking });
    } catch {
      setFeedback({ type: 'err', text: 'Gagal mengubah tampilan promo voucher.' });
    }
  };

  const handleDelete = async (v: VoucherItem) => {
    try {
      await deleteVoucher(v.code);
      setFeedback({ type: 'ok', text: `Voucher ${v.code} dihapus.` });
    } catch {
      setFeedback({ type: 'err', text: 'Gagal menghapus voucher.' });
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Create / Generate Voucher Form */}
      <form
        onSubmit={handleCreate}
        className="lg:col-span-5 bg-white border border-[#E0DFD9] rounded-lg p-6 space-y-5"
      >
        <div>
          <h2 className="text-lg font-bold text-[#141413]">Buat / Generate Voucher</h2>
          <p className="text-xs text-[#52524E] mt-0.5">
            Kode dapat dibuat otomatis atau ditulis manual, lalu dipilih tampil sebagai promo di halaman Atur Jadwal.
          </p>
        </div>

        <div>
          <label htmlFor="voucher-code" className="block text-xs font-medium text-[#52524E] mb-1">
            Kode Voucher *
          </label>
          <div className="flex gap-2">
            <input
              id="voucher-code"
              required
              minLength={4}
              maxLength={24}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))}
              placeholder="AUNK-PROMO"
              className="flex-1 px-3 py-2 text-sm font-mono-num font-semibold bg-[#F6F6F4] border border-[#E0DFD9] rounded-md"
            />
            <button
              type="button"
              onClick={handleGenerate}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-[#E0DFD9] hover:border-[#141413] text-[#141413] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Acak Kode
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="voucher-title" className="block text-xs font-medium text-[#52524E] mb-1">
            Nama Promo *
          </label>
          <input
            id="voucher-title"
            required
            minLength={2}
            maxLength={80}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Contoh: Promo Dyno Tuning Akhir Bulan"
            className="w-full px-3 py-2 text-sm bg-white border border-[#E0DFD9] rounded-md"
          />
        </div>

        <div>
          <label htmlFor="voucher-desc" className="block text-xs font-medium text-[#52524E] mb-1">
            Keterangan Singkat
          </label>
          <input
            id="voucher-desc"
            maxLength={180}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Berlaku untuk datang ke bengkel & kirim luar kota"
            className="w-full px-3 py-2 text-sm bg-white border border-[#E0DFD9] rounded-md"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="voucher-type" className="block text-xs font-medium text-[#52524E] mb-1">
              Tipe Potongan
            </label>
            <select
              id="voucher-type"
              value={discountType}
              onChange={(e) => {
                const next = e.target.value as 'percent' | 'fixed';
                setDiscountType(next);
                setDiscountValue(next === 'percent' ? '10' : '100000');
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-[#E0DFD9] rounded-md"
            >
              <option value="percent">Persentase (%)</option>
              <option value="fixed">Nominal (Rp)</option>
            </select>
          </div>

          <div>
            <label htmlFor="voucher-value" className="block text-xs font-medium text-[#52524E] mb-1">
              {discountType === 'percent' ? 'Besar Diskon (%) *' : 'Potongan (Rp) *'}
            </label>
            <input
              id="voucher-value"
              type="number"
              required
              min={discountType === 'percent' ? 1 : 1000}
              max={discountType === 'percent' ? 100 : 50000000}
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono-num bg-white border border-[#E0DFD9] rounded-md"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="voucher-quota" className="block text-xs font-medium text-[#52524E] mb-1">
              Batas Kuota (0 = tanpa batas)
            </label>
            <input
              id="voucher-quota"
              type="number"
              min={0}
              max={100000}
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono-num bg-white border border-[#E0DFD9] rounded-md"
            />
          </div>
          <div>
            <label htmlFor="voucher-exp" className="block text-xs font-medium text-[#52524E] mb-1">
              Berlaku Sampai (Opsional)
            </label>
            <input
              id="voucher-exp"
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono-num bg-white border border-[#E0DFD9] rounded-md"
            />
          </div>
        </div>

        <div>
          <label htmlFor="voucher-min" className="block text-xs font-medium text-[#52524E] mb-1">
            Catatan Syarat
          </label>
          <input
            id="voucher-min"
            maxLength={100}
            value={minOrderNote}
            onChange={(e) => setMinOrderNote(e.target.value)}
            placeholder="Contoh: Min. transaksi Rp 500.000"
            className="w-full px-3 py-2 text-sm bg-white border border-[#E0DFD9] rounded-md"
          />
        </div>

        <div className="space-y-2.5 pt-1">
          <label className="flex items-center gap-2.5 text-sm text-[#141413] cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="w-4 h-4 accent-[#C2410C]"
            />
            <span>Aktifkan voucher ini sekarang</span>
          </label>
          <label className="flex items-center gap-2.5 text-sm text-[#141413] cursor-pointer">
            <input
              type="checkbox"
              checked={showOnBooking}
              onChange={(e) => setShowOnBooking(e.target.checked)}
              className="w-4 h-4 accent-[#C2410C]"
            />
            <span>Tampilkan di halaman Atur Jadwal sebagai promo</span>
          </label>
        </div>

        {feedback && (
          <p
            className={`text-xs px-3.5 py-2.5 rounded-md border ${
              feedback.type === 'ok'
                ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
            }`}
          >
            {feedback.text}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="w-full px-5 py-2.5 text-sm font-semibold bg-[#C2410C] hover:bg-[#9A3412] text-white rounded-md transition-colors disabled:opacity-60 cursor-pointer"
        >
          {saving ? 'Menyimpan Voucher...' : 'Simpan & Generate Voucher'}
        </button>
      </form>

      {/* Voucher List */}
      <div className="lg:col-span-7 bg-white border border-[#E0DFD9] rounded-lg p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFEFEB] pb-4">
          <div>
            <h2 className="text-lg font-bold text-[#141413]">Daftar Voucher ({vouchers.length})</h2>
            <p className="text-xs text-[#52524E] mt-0.5">
              Voucher bertanda &ldquo;Tampil di Promo&rdquo; otomatis muncul di halaman Booking untuk dipakai pelanggan.
            </p>
          </div>
        </div>

        {vouchers.length === 0 ? (
          <p className="text-sm text-[#52524E] py-8 text-center">
            Belum ada voucher promo. Buat voucher pertama Anda di formulir sebelah kiri.
          </p>
        ) : (
          <div className="divide-y divide-[#EFEFEB]">
            {vouchers.map((v) => {
              const quotaLabel = v.maxUses === 0 ? `${v.usedCount} dipakai · Tanpa batas` : `${v.usedCount}/${v.maxUses} dipakai`;
              return (
                <div key={v.code} className="py-4 flex flex-col gap-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-num text-base font-bold text-[#141413] tracking-tight">
                          {v.code}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy(v.code)}
                          className="inline-flex items-center gap-1 text-xs text-[#52524E] hover:text-[#141413] cursor-pointer"
                          title="Salin kode voucher"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {copiedCode === v.code ? 'Tersalin' : 'Salin'}
                        </button>
                      </div>
                      <p className="text-sm font-semibold text-[#141413]">{v.title}</p>
                      <p className="text-xs text-[#52524E]">
                        <span className="font-semibold text-[#C2410C] font-mono-num">
                          {formatVoucherDiscount(v)}
                        </span>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        <span className="font-mono-num">{quotaLabel}</span>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        <span>{v.expiresAt ? `s/d ${formatShortDate(v.expiresAt)}` : 'Tanpa kedaluwarsa'}</span>
                      </p>
                      {v.minOrderNote && (
                        <p className="text-xs text-[#787770]">{v.minOrderNote}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(v)}
                        className={`px-3 py-1.5 rounded-md border font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          v.isActive
                            ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]'
                            : 'border-[#E0DFD9] bg-[#F6F6F4] text-[#52524E]'
                        }`}
                      >
                        {v.isActive ? 'Aktif' : 'Nonaktif'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleShow(v)}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md border font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          v.showOnBooking
                            ? 'border-[#FED7AA] bg-[#FFF7ED] text-[#9A3412]'
                            : 'border-[#E0DFD9] bg-white text-[#52524E]'
                        }`}
                      >
                        {v.showOnBooking ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        {v.showOnBooking ? 'Tampil di Promo' : 'Disembunyikan'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDelete(v)}
                        aria-label={`Hapus voucher ${v.code}`}
                        className="p-1.5 text-[#52524E] hover:text-[#B91C1C] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
