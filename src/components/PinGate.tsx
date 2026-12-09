import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { apiFetch, setInMemoryAuthToken } from '../utils/api';

interface PinGateProps {
  needsSetup: boolean;
  onUnlocked: () => void;
}

export const PinGate: React.FC<PinGateProps> = ({ needsSetup, onUnlocked }) => {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pin.trim();
    if (!clean) {
      setError('Lütfen PIN kodunu girin.');
      return;
    }
    if (needsSetup) {
      if (clean.length < 4) {
        setError('PIN en az 4 karakter olmalıdır.');
        return;
      }
      if (clean !== confirmPin.trim()) {
        setError('Girilen PIN kodları eşleşmiyor.');
        return;
      }
    }

    setLoading(true);
    setError('');
    try {
      const endpoint = needsSetup ? '/api/auth/setup' : '/api/auth/verify';
      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: clean })
      });
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        token?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(payload?.error || 'PIN doğrulanamadı.');
        return;
      }
      if (payload.token) {
        setInMemoryAuthToken(payload.token);
      }
      setPin('');
      setConfirmPin('');
      onUnlocked();
    } catch {
      setError('Sunucuya bağlanılamadı. Lütfen tekrar deneyin.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f7f5] flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white border border-slate-200/90 rounded-2xl shadow-lg overflow-hidden">
        <div className="bg-gradient-to-r from-emerald-950 via-slate-900 to-emerald-900 px-6 py-5 text-white">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
              {needsSetup ? (
                <KeyRound className="w-4 h-4 text-emerald-300" />
              ) : (
                <Lock className="w-4 h-4 text-emerald-300" />
              )}
            </div>
            <div>
              <h1 className="text-base font-display font-bold tracking-tight">
                Spor Toto Analiz
              </h1>
              <p className="text-[11px] text-emerald-200/90">
                {needsSetup ? 'İlk Kurulum PIN Belirleme' : 'Kişisel Kasa & Kupon Girişi'}
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            {needsSetup
              ? 'Verilerinizi ve API uç noktalarını korumak için bir erişim PIN kodu belirleyin. Telefon ve bilgisayar aynı PIN ile ortak kuponlara erişebilir.'
              : 'Kayıtlı kuponlarınıza, canlı takip ekranına ve senkronize kasaya erişmek için PIN kodunuzu girin.'}
          </p>

          <div className="space-y-1.5">
            <label htmlFor="app-pin-input" className="block text-xs font-semibold text-slate-700">
              {needsSetup ? 'Yeni PIN Kodu' : 'PIN Kodu'}
            </label>
            <div className="relative">
              <input
                id="app-pin-input"
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete={needsSetup ? 'new-password' : 'current-password'}
                autoFocus
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value);
                  if (error) setError('');
                }}
                placeholder="••••"
                className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-300 bg-slate-50 text-sm font-mono tracking-widest text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPin((v) => !v)}
                aria-label={showPin ? 'PIN gizle' : 'PIN göster'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {needsSetup && (
            <div className="space-y-1.5">
              <label htmlFor="app-pin-confirm" className="block text-xs font-semibold text-slate-700">
                PIN Tekrar
              </label>
              <input
                id="app-pin-confirm"
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete="new-password"
                value={confirmPin}
                onChange={(e) => {
                  setConfirmPin(e.target.value);
                  if (error) setError('');
                }}
                placeholder="••••"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-sm font-mono tracking-widest text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-none"
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white shadow-xs transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>
              {loading
                ? 'Doğrulanıyor...'
                : needsSetup
                  ? 'PIN Belirle ve Giriş Yap'
                  : 'Kilidi Aç'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
};
