'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Ticket, Search, Clock, QrCode, Award, CheckCircle2 } from 'lucide-react';

interface BookingSummary {
  id: string;
  kodeBooking: string;
  statusPembayaran: 'PENDING' | 'PAID' | 'CANCELLED';
  totalBayar: number | string;
  createdAt: string;
  jadwal: {
    waktuBerangkat: string;
    waktuTiba: string;
    kereta: { namaKereta: string; kodeKereta: string };
    rute: {
      stasiunAsal: { namaStasiun: string; kodeStasiun: string };
      stasiunTujuan: { namaStasiun: string; kodeStasiun: string };
    };
  };
  detailTiket: Array<{
    id: string;
    penumpangNama: string;
    statusTiket: 'BOOKED' | 'BOARDED';
    kursi?: { nomorKursi: string };
  }>;
}

function formatRupiah(nominal: number | string) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(nominal));
}

function formatJadwalWib(iso: string) {
  return (
    new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Jakarta',
    }) + ' WIB'
  );
}

function DashboardContent() {
  const [bookings, setBookings] = useState<BookingSummary[]>([]);
  const [filterStatus, setFilterStatus] = useState<string>('SEMUA');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [needLogin, setNeedLogin] = useState(false);

  useEffect(() => {
    const loadBookings = async () => {
      setLoading(true);
      try {
        const res = await fetch('/api/pemesanan', { cache: 'no-store' });
        if (res.status === 401) {
          setNeedLogin(true);
          return;
        }
        const json = await res.json();
        setBookings(Array.isArray(json) ? json : (json?.data ?? []));
      } catch {
        setBookings([]);
      } finally {
        setLoading(false);
      }
    };
    loadBookings();
  }, []);

  const stats = useMemo(() => {
    const paid = bookings.filter((b) => b.statusPembayaran === 'PAID');
    const pending = bookings.filter((b) => b.statusPembayaran === 'PENDING');
    const poin = paid.reduce((acc, b) => acc + Math.floor(Number(b.totalBayar) / 10000), 0);
    return {
      total: bookings.length,
      paidCount: paid.length,
      pendingCount: pending.length,
      poin,
    };
  }, [bookings]);

  const filtered = bookings.filter((b) => {
    const matchStatus = filterStatus === 'SEMUA' ? true : b.statusPembayaran === filterStatus;
    const q = searchQuery.trim().toLowerCase();
    const matchQuery =
      !q ||
      b.kodeBooking.toLowerCase().includes(q) ||
      b.jadwal.kereta.namaKereta.toLowerCase().includes(q) ||
      b.detailTiket.some((t) => t.penumpangNama.toLowerCase().includes(q));
    return matchStatus && matchQuery;
  });

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-white">Tiket Saya</h1>
          <p className="text-sm text-slate-400">
            Riwayat pemesanan, status pembayaran, dan boarding pass e-tiket Anda.
          </p>
        </div>
        <Link
          href="/jadwal"
          className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-amber-500 hover:bg-amber-400 px-4 py-2 text-sm font-bold text-slate-950 transition"
        >
          + Pesan Tiket Baru
        </Link>
      </div>

      {/* Ringkasan Akun Penumpang */}
      {!needLogin && !loading && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-400">
              <Ticket className="w-3.5 h-3.5 text-blue-400" />
              <span>Total Pesanan</span>
            </div>
            <p className="mt-1 text-xl font-black text-white">{stats.total}</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-400">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>Tiket Lunas</span>
            </div>
            <p className="mt-1 text-xl font-black text-emerald-400">{stats.paidCount}</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-400">
              <Clock className="w-3.5 h-3.5 text-amber-400" />
              <span>Menunggu Bayar</span>
            </div>
            <p className="mt-1 text-xl font-black text-amber-400">{stats.pendingCount}</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-400">
              <Award className="w-3.5 h-3.5 text-amber-400" />
              <span>Railpoin</span>
            </div>
            <p className="mt-1 text-xl font-black text-amber-400 font-mono">
              {stats.poin.toLocaleString('id-ID')}
            </p>
          </div>
        </div>
      )}

      {/* Search & Filter Status */}
      {!needLogin && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari kode booking, kereta, nama..."
              className="w-full rounded-xl border border-slate-800 bg-slate-900 pl-10 pr-4 py-2 text-xs sm:text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1">
            {['SEMUA', 'PAID', 'PENDING', 'CANCELLED'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilterStatus(st)}
                className={`shrink-0 rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
                  filterStatus === st
                    ? 'bg-amber-500 text-slate-950'
                    : 'border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-32 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60"
            />
          ))}
        </div>
      ) : needLogin ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-8 text-center">
          <p className="text-sm text-slate-300">
            Silakan masuk terlebih dahulu untuk melihat riwayat tiket Anda.
          </p>
          <Link
            href="/login?redirect=/dashboard"
            className="mt-4 inline-block rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950"
          >
            Masuk ke Akun
          </Link>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-8 text-center">
          <p className="text-sm text-slate-400">
            Belum ada pemesanan tiket pada kategori ini.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:flex-row sm:items-center sm:p-5"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-extrabold text-amber-400">
                    {item.kodeBooking}
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                      item.statusPembayaran === 'PAID'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : item.statusPembayaran === 'CANCELLED'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {item.statusPembayaran}
                  </span>
                </div>
                <p className="text-base font-bold text-white">
                  {item.jadwal.kereta.namaKereta} ({item.jadwal.kereta.kodeKereta})
                </p>
                <p className="text-xs text-slate-300">
                  {item.jadwal.rute.stasiunAsal.namaStasiun} ({item.jadwal.rute.stasiunAsal.kodeStasiun}) →{' '}
                  {item.jadwal.rute.stasiunTujuan.namaStasiun} ({item.jadwal.rute.stasiunTujuan.kodeStasiun}) •{' '}
                  {formatJadwalWib(item.jadwal.waktuBerangkat)}
                </p>
                <p className="text-xs text-slate-400 truncate">
                  Penumpang:{' '}
                  {item.detailTiket
                    .map((t) =>
                      t.kursi?.nomorKursi
                        ? `${t.penumpangNama} (${t.kursi.nomorKursi})`
                        : t.penumpangNama
                    )
                    .join(', ')}
                </p>
              </div>

              <div className="flex flex-col gap-2 sm:items-end shrink-0">
                <p className="text-base font-extrabold text-amber-400 font-mono">
                  {formatRupiah(item.totalBayar)}
                </p>
                {item.statusPembayaran === 'PENDING' ? (
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/pembayaran?kode=${encodeURIComponent(item.kodeBooking)}`}
                      className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950 transition"
                    >
                      Bayar Sekarang
                    </Link>
                    <Link
                      href={`/booking/${encodeURIComponent(item.kodeBooking)}`}
                      className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-white hover:bg-slate-700 transition"
                    >
                      Detail
                    </Link>
                  </div>
                ) : (
                  <Link
                    href={`/booking/${encodeURIComponent(item.kodeBooking)}`}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 transition"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>Buka E-Tiket &amp; QR</span>
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}

export default function DashboardPage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center py-20 text-sm text-slate-400">
            Memuat riwayat tiket...
          </div>
        }
      >
        <DashboardContent />
      </Suspense>
    </div>
  );
}