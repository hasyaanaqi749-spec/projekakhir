'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  QrCode,
  Printer,
  Train,
  Clock,
  CheckCircle2,
  Lock,
  Copy,
  Check,
  Info,
} from 'lucide-react';

interface DetailTiketItem {
  id: string;
  penumpangNama: string;
  penumpangIdentitas: string;
  statusTiket: 'BOOKED' | 'BOARDED';
  kursi: {
    nomorKursi: string;
    gerbong: { namaGerbong: string; kelas: string };
  };
}

interface BookingDetail {
  id: string;
  kodeBooking: string;
  statusPembayaran: 'PENDING' | 'PAID' | 'CANCELLED';
  totalBayar: number | string;
  jadwal: {
    waktuBerangkat: string;
    waktuTiba: string;
    kereta: { namaKereta: string; kodeKereta: string };
    rute: {
      jarakKm?: number | string;
      stasiunAsal: { namaStasiun: string; kodeStasiun: string; kota: string };
      stasiunTujuan: { namaStasiun: string; kodeStasiun: string; kota: string };
    };
  };
  detailTiket: DetailTiketItem[];
}

function formatJamWib(iso: string) {
  return (
    new Date(iso).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Jakarta',
    }) + ' WIB'
  );
}

function formatTanggalId(iso: string) {
  return new Date(iso).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });
}

function formatRupiah(nominal: number | string) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(nominal));
}

function hitungDurasi(berangkat: string, tiba: string) {
  const diffMs = Math.max(0, new Date(tiba).getTime() - new Date(berangkat).getTime());
  const totalMenit = Math.floor(diffMs / 60000);
  const jam = Math.floor(totalMenit / 60);
  const menit = totalMenit % 60;
  return `${jam}j ${menit}m`;
}

// Generator matriks QR 21x21 deterministik berbasis kodeBooking
function generateQrMatrix(code: string): boolean[][] {
  const size = 21;
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const drawFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r][c0 + c] = isBorder || isCenter;
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    grid[6][i] = i % 2 === 0;
    grid[i][6] = i % 2 === 0;
  }

  let seed = 2166136261;
  for (let i = 0; i < code.length; i++) {
    seed ^= code.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft || r === 6 || c === 6) continue;

      seed ^= (r * 31 + c * 17) & 0xff;
      seed = Math.imul(seed, 16777619) >>> 0;
      grid[r][c] = (seed & 1) === 1;
    }
  }

  return grid;
}

function BookingDetailContent() {
  const params = useParams<{ kodeBooking: string }>();
  const kodeBooking = params?.kodeBooking || '';

  const [booking, setBooking] = useState<BookingDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (!kodeBooking) return;
    const load = async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/pemesanan/${encodeURIComponent(kodeBooking)}`,
          { cache: 'no-store' }
        );
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json?.error || 'E-Tiket tidak ditemukan.');
        }
        setBooking(json?.data ?? json);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat e-tiket.');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [kodeBooking]);

  const qrMatrix = useMemo(
    () => generateQrMatrix(booking?.kodeBooking || kodeBooking || 'RAILINK'),
    [booking?.kodeBooking, kodeBooking]
  );

  const handleCopyKode = async () => {
    if (!booking?.kodeBooking) return;
    try {
      await navigator.clipboard.writeText(booking.kodeBooking);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Abaikan jika browser membatasi clipboard
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center text-sm text-slate-400">
        Memuat Boarding Pass...
      </div>
    );
  }

  if (!booking) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12 text-center">
        <p className="text-sm text-rose-400">
          {errorMsg || 'Kode booking tidak ditemukan.'}
        </p>
        <Link
          href="/tiket"
          className="mt-4 inline-block rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950"
        >
          Cek Kode Lain
        </Link>
      </div>
    );
  }

  const kelasUtama = booking.detailTiket[0]?.kursi?.gerbong?.kelas || 'KOMERSIAL';
  const allBoarded =
    booking.statusPembayaran === 'PAID' &&
    booking.detailTiket.length > 0 &&
    booking.detailTiket.every((t) => t.statusTiket === 'BOARDED');

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
      <div className="overflow-hidden rounded-3xl border border-slate-800 bg-slate-900 shadow-2xl print:border-slate-300 print:bg-white print:text-slate-900 print:shadow-none">
        {/* Header Boarding Pass */}
        <div className="flex flex-col gap-3 bg-gradient-to-r from-amber-500 to-amber-400 p-5 text-slate-950 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-widest opacity-80">
              Railink Official E-Tiket &amp; Boarding Pass
            </p>
            <div className="mt-0.5 flex items-center gap-2">
              <h1 className="text-2xl font-black tracking-wider sm:text-3xl font-mono">
                {booking.kodeBooking}
              </h1>
              <button
                type="button"
                onClick={handleCopyKode}
                title="Salin kode booking"
                className="inline-flex items-center gap-1 rounded-lg bg-slate-950/15 px-2 py-1 text-[11px] font-bold hover:bg-slate-950/25 transition cursor-pointer print:hidden"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCode ? 'Disalin' : 'Salin'}</span>
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex rounded-xl bg-slate-950/15 px-3 py-1.5 text-xs font-extrabold uppercase">
              {kelasUtama}
            </span>
            <span
              className={`inline-flex rounded-xl px-3.5 py-1.5 text-xs font-extrabold ${
                allBoarded
                  ? 'bg-sky-950 text-sky-300'
                  : booking.statusPembayaran === 'PAID'
                    ? 'bg-emerald-950 text-emerald-300'
                    : booking.statusPembayaran === 'CANCELLED'
                      ? 'bg-rose-950 text-rose-300'
                      : 'bg-slate-950 text-amber-400'
              }`}
            >
              {allBoarded
                ? 'SUDAH BOARDING'
                : booking.statusPembayaran === 'PAID'
                  ? `LUNAS ${'\u2022'} SIAP BOARDING`
                  : booking.statusPembayaran}
            </span>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-6">
          {/* Info Kereta + QR Code Boarding */}
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-5 items-center border-b border-dashed border-slate-700 pb-6 print:border-slate-300">
            <div className="space-y-4">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Train className="w-5 h-5 text-amber-400 print:text-amber-600" />
                  <h2 className="text-lg sm:text-xl font-bold text-white print:text-slate-900">
                    {booking.jadwal.kereta.namaKereta}{' '}
                    <span className="text-amber-400 print:text-amber-700 font-mono">
                      ({booking.jadwal.kereta.kodeKereta})
                    </span>
                  </h2>
                </div>
                <p className="mt-1 text-xs text-slate-400 print:text-slate-600 flex flex-wrap items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  <span>
                    {formatTanggalId(booking.jadwal.waktuBerangkat)} {'\u2022'} Estimasi Durasi{' '}
                    {hitungDurasi(booking.jadwal.waktuBerangkat, booking.jadwal.waktuTiba)}
                    {booking.jadwal.rute.jarakKm
                      ? ` ${'\u2022'} Jarak ${booking.jadwal.rute.jarakKm} km`
                      : ''}
                  </span>
                </p>
              </div>

              {/* Rute Timeline */}
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-2xl border border-slate-800 bg-slate-950 p-4 print:border-slate-300 print:bg-slate-50">
                <div className="min-w-0">
                  <p className="text-base font-extrabold text-white sm:text-xl print:text-slate-900">
                    {formatJamWib(booking.jadwal.waktuBerangkat)}
                  </p>
                  <p className="truncate text-xs font-bold text-amber-400 sm:text-sm print:text-amber-700">
                    {booking.jadwal.rute.stasiunAsal.namaStasiun} (
                    {booking.jadwal.rute.stasiunAsal.kodeStasiun})
                  </p>
                  <p className="text-[11px] text-slate-400 print:text-slate-600">
                    {booking.jadwal.rute.stasiunAsal.kota}
                  </p>
                </div>
                <div className="text-amber-400 font-bold print:text-slate-600">{'\u2192'}</div>
                <div className="min-w-0 text-right">
                  <p className="text-base font-extrabold text-white sm:text-xl print:text-slate-900">
                    {formatJamWib(booking.jadwal.waktuTiba)}
                  </p>
                  <p className="truncate text-xs font-bold text-emerald-400 sm:text-sm print:text-emerald-700">
                    {booking.jadwal.rute.stasiunTujuan.namaStasiun} (
                    {booking.jadwal.rute.stasiunTujuan.kodeStasiun})
                  </p>
                  <p className="text-[11px] text-slate-400 print:text-slate-600">
                    {booking.jadwal.rute.stasiunTujuan.kota}
                  </p>
                </div>
              </div>
            </div>

            {/* Panel QR Boarding Pass */}
            <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-slate-950 p-4 print:border-slate-300 print:bg-white">
              {booking.statusPembayaran === 'PAID' ? (
                <>
                  <div className="rounded-xl bg-white p-2.5 shadow-md border border-slate-200">
                    <svg
                      viewBox="0 0 21 21"
                      className="h-28 w-28"
                      shapeRendering="crispEdges"
                      aria-label={`QR Code ${booking.kodeBooking}`}
                    >
                      <rect width="21" height="21" fill="#FFFFFF" />
                      {qrMatrix.map((row, r) =>
                        row.map((filled, c) =>
                          filled ? (
                            <rect
                              key={`${r}-${c}`}
                              x={c}
                              y={r}
                              width="1"
                              height="1"
                              fill="#0F172A"
                            />
                          ) : null
                        )
                      )}
                    </svg>
                  </div>
                  <p className="mt-2 font-mono text-xs font-black tracking-wider text-amber-400 print:text-slate-900">
                    {booking.kodeBooking}
                  </p>
                  <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400 print:text-emerald-700">
                    <QrCode className="w-3 h-3" /> Tunjukkan di Gate Petugas
                  </span>
                </>
              ) : (
                <div className="flex h-36 w-36 flex-col items-center justify-center text-center p-2">
                  <Lock className="w-7 h-7 text-amber-400 mb-2" />
                  <p className="text-xs font-bold text-white print:text-slate-900">
                    QR Terkunci
                  </p>
                  <p className="text-[10px] text-slate-400 mt-1">
                    {booking.statusPembayaran === 'PENDING'
                      ? 'Selesaikan pembayaran untuk menerbitkan QR Boarding.'
                      : 'Pemesanan telah dibatalkan.'}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Manifest Penumpang */}
          <div>
            <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400 print:text-slate-600">
              Manifest Penumpang ({booking.detailTiket.length} Orang)
            </p>
            <div className="space-y-2.5">
              {booking.detailTiket.map((t, idx) => (
                <div
                  key={t.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 p-3.5 sm:flex-row sm:items-center print:border-slate-300 print:bg-slate-50"
                >
                  <div>
                    <p className="text-sm font-bold text-white print:text-slate-900">
                      {idx + 1}. {t.penumpangNama}
                    </p>
                    <p className="text-xs text-slate-400 font-mono print:text-slate-600">
                      NIK / Paspor: {t.penumpangIdentitas}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-300 print:bg-amber-100 print:text-amber-900">
                      {t.kursi.gerbong.namaGerbong} {'\u2022'} Kursi {t.kursi.nomorKursi}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                        t.statusTiket === 'BOARDED'
                          ? 'bg-emerald-500/20 text-emerald-300 print:bg-emerald-100 print:text-emerald-800'
                          : 'bg-sky-500/20 text-sky-300 print:bg-sky-100 print:text-sky-800'
                      }`}
                    >
                      {t.statusTiket === 'BOARDED' && <CheckCircle2 className="w-3.5 h-3.5" />}
                      <span>{t.statusTiket}</span>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Panduan Boarding Stasiun ala Access by KAI */}
          {booking.statusPembayaran === 'PAID' && (
            <div className="flex items-start gap-2.5 rounded-xl border border-sky-500/25 bg-sky-950/30 p-3.5 text-xs text-sky-200 print:border-slate-300 print:bg-slate-50 print:text-slate-700">
              <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5 print:text-sky-700" />
              <p className="leading-relaxed">
                Harap hadir di stasiun keberangkatan minimal <strong>30 menit sebelum jadwal</strong> dan siapkan kartu identitas asli (KTP/Paspor) sesuai nama penumpang untuk pemeriksaan di gate boarding.
              </p>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-slate-800 pt-4 text-sm print:border-slate-300">
            <span className="text-slate-400 print:text-slate-600">Total Pembayaran</span>
            <span className="text-lg font-extrabold text-amber-400 print:text-slate-900 font-mono">
              {formatRupiah(booking.totalBayar)}
            </span>
          </div>

          {/* Tombol Aksi */}
          <div className="flex flex-col gap-3 sm:flex-row print:hidden">
            {booking.statusPembayaran === 'PENDING' && (
              <Link
                href={`/pembayaran?kode=${encodeURIComponent(booking.kodeBooking)}`}
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 text-sm font-bold text-slate-950 transition"
              >
                Lanjutkan Pembayaran
              </Link>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 hover:bg-amber-400 transition cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak / Simpan PDF E-Tiket</span>
            </button>
            <Link
              href="/dashboard"
              className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 px-4 text-sm font-bold text-white hover:bg-slate-700 transition"
            >
              Tiket Saya
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}

export default function BookingDetailPage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100 print:bg-white">
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center py-20 text-sm text-slate-400">
            Memuat e-tiket...
          </div>
        }
      >
        <BookingDetailContent />
      </Suspense>
    </div>
  );
}