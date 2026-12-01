'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

interface PenumpangSummary {
  nama: string;
  identitas: string;
  kursi: string;
  statusTiket: string;
}

interface BookingSummary {
  id: string;
  kodeBooking: string;
  pemesanNama: string;
  pemesanEmail: string;
  penumpangList: PenumpangSummary[];
  namaKereta: string;
  rute: string;
  totalBayar: number;
  statusPembayaran: 'PENDING' | 'PAID' | 'CANCELLED';
  createdAt: string;
}

interface OverviewStats {
  totalPesanan: number;
  pendingCount: number;
  paidCount: number;
  totalPendapatan: number;
  totalStasiun: number;
  keretaAktif: number;
  stasiunSample: string;
  keretaSample: string;
}

function formatRupiah(val: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val);
}

function formatTanggal(iso: string) {
  return new Date(iso).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  });
}

export default function AdminOverviewPage() {
  const [stats, setStats] = useState<OverviewStats>({
    totalPesanan: 0,
    pendingCount: 0,
    paidCount: 0,
    totalPendapatan: 0,
    totalStasiun: 0,
    keretaAktif: 0,
    stasiunSample: '-',
    keretaSample: '-',
  });
  const [bookings, setBookings] = useState<BookingSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingCode, setProcessingCode] = useState<string | null>(null);
  const [notification, setNotification] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3500);
  };

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error || 'Gagal memuat ringkasan operasional.');
      }
      setStats(json.stats);
      setBookings(Array.isArray(json.bookings) ? json.bookings : []);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memuat data overview.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const handleUpdateBookingStatus = async (
    kodeBooking: string,
    action: 'PAY' | 'CANCEL'
  ) => {
    setProcessingCode(kodeBooking);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/pemesanan/${encodeURIComponent(kodeBooking)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error || 'Gagal memperbarui status pemesanan.');
      }
      showToast(
        action === 'PAY'
          ? `Pemesanan ${kodeBooking} dikonfirmasi LUNAS.`
          : `Pemesanan ${kodeBooking} dibatalkan dan kursi dilepas.`
      );
      await fetchOverview();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memproses aksi.'
      );
    } finally {
      setProcessingCode(null);
    }
  };

  const quickModules = [
    {
      title: 'Master Stasiun',
      desc: stats.stasiunSample,
      count: `${stats.totalStasiun} Stasiun`,
      href: '/admin/stasiun',
    },
    {
      title: 'Kereta & Gerbong',
      desc: stats.keretaSample,
      count: `${stats.keretaAktif} Armada`,
      href: '/admin/kereta',
    },
    {
      title: 'Rute & Jadwal',
      desc: 'Buat perjalanan baru agar tampil di Beranda',
      count: 'Atur Jadwal',
      href: '/admin/jadwal',
    },
    {
      title: 'Kelola Tarif',
      desc: 'Atur harga kelas Eksekutif, Bisnis, Ekonomi',
      count: 'Atur Harga',
      href: '/admin/tarif',
    },
  ];

  return (
    <div className="space-y-6">
      {notification && (
        <div className="fixed right-4 top-4 z-50 rounded-xl bg-emerald-500 px-4 py-3 text-xs font-bold text-slate-950 shadow-xl sm:text-sm">
          {notification}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-black tracking-tight text-white sm:text-2xl">
            Ringkasan Operasional Railink
          </h1>
          <p className="mt-1 text-xs text-slate-400 sm:text-sm">
            Pantau pendapatan tiket, armada kereta aktif, dan kelola seluruh pemesanan penumpang.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={fetchOverview}
            disabled={loading}
            className="min-h-[40px] rounded-xl border border-slate-700 bg-slate-800 px-4 text-xs font-bold text-slate-200 transition hover:bg-slate-700"
          >
            {loading ? 'Memuat...' : 'Refresh Data'}
          </button>
          <Link
            href="/admin/jadwal"
            className="flex min-h-[40px] items-center rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
          >
            + Buat Jadwal Perjalanan
          </Link>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* KPI Utama */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-xs font-semibold uppercase text-slate-400">
            Pendapatan Tiket Lunas
          </p>
          <p className="mt-1 font-mono text-2xl font-black text-emerald-400">
            {formatRupiah(stats.totalPendapatan)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {stats.paidCount} transaksi berstatus PAID
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-xs font-semibold uppercase text-slate-400">
            Total Pemesanan
          </p>
          <p className="mt-1 text-2xl font-black text-white">
            {stats.totalPesanan} Pesanan
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Menunggu pembayaran: {stats.pendingCount}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-xs font-semibold uppercase text-slate-400">
            Stasiun Terdaftar
          </p>
          <p className="mt-1 text-2xl font-black text-amber-400">
            {stats.totalStasiun} Stasiun
          </p>
          <p className="mt-1 truncate text-[11px] text-slate-500">
            {stats.stasiunSample}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-xs font-semibold uppercase text-slate-400">
            Armada Kereta Aktif
          </p>
          <p className="mt-1 text-2xl font-black text-blue-400">
            {stats.keretaAktif} Kereta
          </p>
          <p className="mt-1 truncate text-[11px] text-slate-500">
            {stats.keretaSample}
          </p>
        </div>
      </div>

      {/* Pintasan Master Data */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {quickModules.map((mod) => (
          <Link
            key={mod.href}
            href={mod.href}
            className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/80 p-4 transition hover:border-amber-500/50 hover:bg-slate-900"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-white">{mod.title}</h2>
                <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-400">
                  {mod.count}
                </span>
              </div>
              <p className="mt-1.5 truncate text-xs text-slate-400">{mod.desc}</p>
            </div>
            <span className="mt-3 text-xs font-bold text-amber-400">
              Kelola sekarang {'\u2192'}
            </span>
          </Link>
        ))}
      </div>

      {/* Rekap Pemesanan Terbaru */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white">
              Rekap Pemesanan Terbaru
            </h2>
            <p className="text-xs text-slate-400">
              Pantau transaksi penumpang atau konfirmasi/batalkan pesanan tertunda.
            </p>
          </div>
          <Link
            href="/admin/laporan"
            className="text-xs font-bold text-amber-400 hover:underline"
          >
            Lihat Laporan Lengkap {'\u2192'}
          </Link>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs text-slate-400">
            Memuat data pemesanan...
          </div>
        ) : bookings.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            Belum ada transaksi pemesanan masuk.
          </div>
        ) : (
          <div className="space-y-3">
            {bookings.slice(0, 8).map((order) => (
              <div
                key={order.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4 md:flex-row md:items-center"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-amber-500/15 px-2 py-0.5 font-mono text-xs font-bold text-amber-400">
                      {order.kodeBooking}
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                        order.statusPembayaran === 'PAID'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : order.statusPembayaran === 'PENDING'
                            ? 'bg-amber-500/15 text-amber-300'
                            : 'bg-rose-500/15 text-rose-400'
                      }`}
                    >
                      {order.statusPembayaran}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {formatTanggal(order.createdAt)} WIB
                    </span>
                  </div>
                  <p className="text-sm font-bold text-white">
                    {order.pemesanNama}{' '}
                    <span className="font-normal text-slate-400">
                      ({order.penumpangList.length || 1} tiket)
                    </span>
                  </p>
                  <p className="text-xs text-slate-400">
                    {order.namaKereta} {'\u2022'} {order.rute}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 md:justify-end">
                  <span className="font-mono text-sm font-black text-white">
                    {formatRupiah(order.totalBayar)}
                  </span>

                  {order.statusPembayaran === 'PENDING' && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={processingCode === order.kodeBooking}
                        onClick={() =>
                          handleUpdateBookingStatus(order.kodeBooking, 'PAY')
                        }
                        className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                      >
                        Konfirmasi Lunas
                      </button>
                      <button
                        type="button"
                        disabled={processingCode === order.kodeBooking}
                        onClick={() =>
                          handleUpdateBookingStatus(order.kodeBooking, 'CANCEL')
                        }
                        className="rounded-lg border border-rose-700/50 bg-rose-950/40 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-900/60 disabled:opacity-50"
                      >
                        Batalkan
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}