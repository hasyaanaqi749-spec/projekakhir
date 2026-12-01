'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Ticket, Search, ArrowRight, AlertCircle } from 'lucide-react';

export default function CekTiketPage() {
  const router = useRouter();
  const [kodeBooking, setKodeBooking] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCari = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = kodeBooking.trim().toUpperCase();
    if (!cleaned) {
      setErrorMsg('Masukkan kode booking terlebih dahulu.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/pemesanan/${encodeURIComponent(cleaned)}`,
        { cache: 'no-store' }
      );
      const json = await res.json();
      if (!res.ok) {
        throw new Error(
          json?.error || 'Kode booking tidak ditemukan atau Anda tidak memiliki akses.'
        );
      }
      router.push(`/booking/${encodeURIComponent(cleaned)}`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Kode booking tidak ditemukan.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-slate-950 text-slate-100">
      <main className="mx-auto flex w-full max-w-xl items-center px-4 py-12 sm:px-6">
        <div className="w-full rounded-3xl border border-slate-800 bg-slate-900/90 p-6 shadow-2xl sm:p-8">
          <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
            <Ticket className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-extrabold text-white">Cek E-Tiket</h1>
          <p className="mt-1 text-sm text-slate-400">
            Masukkan kode booking Anda untuk melihat status pembayaran dan boarding pass.
          </p>

          <form onSubmit={handleCari} className="mt-6 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                Kode Booking
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  placeholder="Contoh: KAI-7A89X"
                  value={kodeBooking}
                  onChange={(e) => setKodeBooking(e.target.value)}
                  className="min-h-[46px] w-full rounded-xl border border-slate-700 bg-slate-950 pl-10 pr-4 text-base uppercase tracking-wider text-white placeholder-slate-500 outline-none focus:border-amber-500 sm:text-sm"
                />
              </div>
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
            >
              <span>{loading ? 'Memeriksa Kode Booking...' : 'Tampilkan E-Tiket'}</span>
              {!loading && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-4 text-xs text-slate-400">
            <Link href="/dashboard" className="font-semibold text-amber-400 hover:underline">
              Lihat Semua Tiket Saya {'\u2192'}
            </Link>
            <Link href="/jadwal" className="hover:text-slate-200">
              Cari Jadwal Lain
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}