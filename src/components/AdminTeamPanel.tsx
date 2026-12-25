import { ShieldCheck, Users } from 'lucide-react';
import { ADMIN_EMAIL, CO_ADMIN_EMAIL } from '../lib/firebase';

interface AdminTeamPanelProps {
  currentAdminEmail: string;
}

const AUTHORIZED_ACCOUNTS = [
  {
    email: ADMIN_EMAIL,
    roleLabel: 'Pemilik Utama',
    description: 'Pemilik resmi website · Akses penuh & tidak dapat dihapus',
  },
  {
    email: CO_ADMIN_EMAIL,
    roleLabel: 'Co-Admin',
    description: 'Pengelola pendamping · Akses penuh mengelola konten, layanan, order, resi, voucher & pengaturan',
  },
];

export function AdminTeamPanel({ currentAdminEmail }: AdminTeamPanelProps) {
  const normalizedCurrent = currentAdminEmail.trim().toLowerCase();

  return (
    <div className="max-w-3xl space-y-6">
      <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 space-y-5">
        <div className="flex items-center justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[var(--color-brand-accent)]" />
            <h2 className="text-base font-bold text-[var(--text-ink)]">Daftar Akun Admin Resmi</h2>
          </div>
          <span className="text-xs font-mono-num text-[var(--text-ink-muted)]">
            {AUTHORIZED_ACCOUNTS.length} akun
          </span>
        </div>

        <div className="divide-y divide-[var(--border-hairline)]">
          {AUTHORIZED_ACCOUNTS.map((account) => {
            const isSelf = normalizedCurrent === account.email.toLowerCase();
            return (
              <div
                key={account.email}
                className="py-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-bold text-[var(--text-ink)] truncate">
                    {account.email}
                    {isSelf && (
                      <span className="ml-2 text-xs font-normal text-[var(--text-ink-muted)]">
                        (Anda)
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-[var(--text-ink-muted)]">{account.description}</p>
                </div>
                <span className="text-xs font-semibold text-[var(--color-brand-accent)] whitespace-nowrap shrink-0">
                  {account.roleLabel}
                </span>
              </div>
            );
          })}
        </div>

        <div className="bg-[var(--bg-canvas)] border border-[var(--border-hairline)] rounded-[var(--radius-control)] p-4 flex items-start gap-3 text-xs text-[var(--text-ink-muted)] leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-[var(--color-brand-accent)] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p>
              <strong className="text-[var(--text-ink)]">Akses dikunci khusus 2 akun di atas.</strong>{' '}
              Seluruh akun Google di luar kedua email tersebut otomatis hanya berperan sebagai{' '}
              <strong className="text-[var(--text-ink)]">Pelanggan</strong> (hanya dapat membuat booking order, melacak progres servis, dan menerima notifikasi milik sendiri).
            </p>
            <p>
              Cara masuk panel admin: buka <strong>#/admin</strong> atau klik{' '}
              <strong>Masuk Staff Bengkel</strong> di footer, lalu login menggunakan salah satu dari 2 akun Gmail resmi di atas.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
