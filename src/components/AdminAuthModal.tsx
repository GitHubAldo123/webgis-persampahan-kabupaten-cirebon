import { useEffect, useState, type FormEvent } from 'react';
import { Lock, X } from 'lucide-react';

interface AdminAuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (token: string, username: string) => void;
}

interface AuthStatus {
  configured: boolean;
  source: 'env' | 'claimed' | 'none';
  needsClaim: boolean;
  authenticated: boolean;
  username: string | null;
}

export function AdminAuthModal({ open, onClose, onAuthenticated }: AdminAuthModalProps) {
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [username, setUsername] = useState('admin_dlh');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPassword('');
    setConfirmPassword('');
    fetch('/api/auth/status')
      .then((res) => res.json())
      .then((data: AuthStatus) => setStatus(data))
      .catch(() => setError('Gagal memeriksa status autentikasi server.'));
  }, [open]);

  if (!open) return null;

  const isClaim = status?.needsClaim === true;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isClaim) {
      if (password.length < 6) {
        setError('Kata sandi admin minimal 6 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Konfirmasi kata sandi tidak cocok.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint = isClaim ? '/api/auth/setup' : '/api/auth/login';
      const payload = isClaim ? { username: username.trim(), password } : { password };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error ?? 'Autentikasi gagal.');
      }
      onAuthenticated(body.token, body.username);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-dialog-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-md p-6">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800">
              <Lock className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="auth-dialog-title" className="text-base font-semibold text-slate-900">
                {isClaim ? 'Setup Awal Akun Admin DLH' : 'Masuk Panel Admin DLH'}
              </h2>
              <p className="text-xs text-slate-500">
                {isClaim
                  ? 'Tetapkan kata sandi admin pertama kali untuk mengunci akses perubahan data.'
                  : 'Masukkan kata sandi administrator untuk mengelola fasilitas dan impor CSV.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Tutup dialog login"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-800 rounded hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {status === null && !error ? (
          <div className="py-6 text-center text-xs text-slate-500">Memeriksa status keamanan server...</div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
            {isClaim && (
              <div>
                <label htmlFor="admin-username" className="block text-xs font-medium text-slate-700 mb-1">
                  Nama pengguna
                </label>
                <input
                  id="admin-username"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700/30 focus:border-emerald-700"
                />
              </div>
            )}

            <div>
              <label htmlFor="admin-password" className="block text-xs font-medium text-slate-700 mb-1">
                {isClaim ? 'Buat kata sandi admin (min. 6 karakter)' : 'Kata sandi admin'}
              </label>
              <input
                id="admin-password"
                type="password"
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700/30 focus:border-emerald-700"
              />
            </div>

            {isClaim && (
              <div>
                <label htmlFor="admin-password-confirm" className="block text-xs font-medium text-slate-700 mb-1">
                  Ulangi kata sandi
                </label>
                <input
                  id="admin-password-confirm"
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700/30 focus:border-emerald-700"
                />
              </div>
            )}

            {error && (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium text-white bg-emerald-800 rounded-md hover:bg-emerald-900 disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Memproses...' : isClaim ? 'Simpan & Masuk' : 'Masuk'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
