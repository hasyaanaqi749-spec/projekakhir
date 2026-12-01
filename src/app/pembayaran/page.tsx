'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  QrCode,
  Building2,
  Smartphone,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Copy,
  Check,
  X,
  Loader2,
  ArrowRight,
  AlertCircle,
  Train,
} from 'lucide-react';

interface DetailTiketItem {
  id: string;
  penumpangNama: string;
  penumpangIdentitas: string;
  kursi: {
    nomorKursi: string;
    gerbong: { namaGerbong: string; kelas: string };
  };
}

interface PemesananData {
  id: string;
  kodeBooking: string;
  statusPembayaran: 'PENDING' | 'PAID' | 'CANCELLED';
  totalBayar: number | string;
  expiredAt: string;
  jadwal: {
    waktuBerangkat: string;
    waktuTiba: string;
    kereta: { namaKereta: string; kodeKereta: string };
    rute: {
      stasiunAsal: { namaStasiun: string; kodeStasiun: string };
      stasiunTujuan: { namaStasiun: string; kodeStasiun: string };
    };
  };
  detailTiket: DetailTiketItem[];
}

type PaymentCategory = 'QRIS' | 'VA' | 'EWALLET';

const VA_BANKS = [
  { id: 'BCA_VA', name: 'BCA Virtual Account', prefix: '80777', badge: 'BCA' },
  { id: 'MANDIRI_VA', name: 'Mandiri Bill Payment', prefix: '89022', badge: 'MANDIRI' },
  { id: 'BRI_VA', name: 'BRI Virtual Account', prefix: '88810', badge: 'BRI' },
  { id: 'BNI_VA', name: 'BNI Virtual Account', prefix: '88080', badge: 'BNI' },
];

const EWALLET_APPS = [
  { id: 'GOPAY', name: 'GoPay', desc: 'Konfirmasi instan via aplikasi Gojek' },
  { id: 'SHOPEEPAY', name: 'ShopeePay', desc: 'Bayar cepat dengan saldo ShopeePay' },
  { id: 'DANA', name: 'DANA', desc: 'Otorisasi langsung dompet digital DANA' },
];

function formatRupiah(nominal: number | string) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(nominal));
}

function formatTanggalWib(iso: string) {
  return new Date(iso).toLocaleDateString('id-ID', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });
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

function formatDurasi(startIso: string, endIso: string) {
  const diffMin = Math.max(
    0,
    Math.round((new Date(endIso).getTime() - new Date(startIso).getTime()) / 60000)
  );
  const jam = Math.floor(diffMin / 60);
  const menit = diffMin % 60;
  return `${jam}j ${menit}m`;
}

function generateVaNumber(prefix: string, kodeBooking: string) {
  let hash = 0;
  for (let i = 0; i < kodeBooking.length; i++) {
    hash = (hash * 31 + kodeBooking.charCodeAt(i)) % 10000000000;
  }
  const suffix = String(hash).padStart(10, '4');
  return `${prefix}${suffix}`;
}

function generateQrPattern(seedText: string): boolean[][] {
  const size = 19;
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const drawFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        grid[r0 + r][c0 + c] =
          r === 0 || r === 4 || c === 0 || c === 4 || (r === 2 && c === 2);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 5);
  drawFinder(size - 5, 0);

  let seed = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    seed ^= seedText.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if ((r < 6 && c < 6) || (r < 6 && c >= size - 6) || (r >= size - 6 && c < 6)) continue;
      seed ^= (r * 29 + c * 13) & 0xff;
      seed = Math.imul(seed, 16777619) >>> 0;
      grid[r][c] = (seed & 1) === 1;
    }
  }
  return grid;
}

function PembayaranContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const kode = searchParams.get('kode') || '';

  const [booking, setBooking] = useState<PemesananData | null>(null);
  const [category, setCategory] = useState<PaymentCategory>('QRIS');
  const [selectedBank, setSelectedBank] = useState(VA_BANKS[0]);
  const [selectedWallet, setSelectedWallet] = useState(EWALLET_APPS[0]);
  const [sisaDetik, setSisaDetik] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [isSnapOpen, setIsSnapOpen] = useState(false);
  const [snapStage, setSnapStage] = useState<'DETAIL' | 'PROCESSING' | 'SUCCESS'>('DETAIL');
  const [copiedVa, setCopiedVa] = useState(false);
  const [ewalletPhone, setEwalletPhone] = useState('081234567890');
  const [transactionRef, setTransactionRef] = useState('');
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const expiredSyncDoneRef = useRef(false);

  const fetchDetail = useCallback(async () => {
    if (!kode) {
      setLoading(false);
      setErrorMsg('Kode booking tidak ditemukan.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`/api/pemesanan/${encodeURIComponent(kode)}`, {
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || 'Pemesanan tidak ditemukan.');
      }
      setBooking(json?.data ?? json);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat data pembayaran.');
    } finally {
      setLoading(false);
    }
  }, [kode]);

  useEffect(() => {
    fetchDetail();
  }, [fetchDetail]);

  useEffect(() => {
    const loadUserPhone = async () => {
      try {
        const res = await fetch('/api/auth/me', { cache: 'no-store' });
        if (!res.ok) return;
        const json = await res.json();
        if (json?.user?.phone) {
          setEwalletPhone(String(json.user.phone));
        }
      } catch {
        // Abaikan jika gagal mengambil nomor HP akun
      }
    };
    loadUserPhone();
  }, []);

  useEffect(() => {
    if (!booking || booking.statusPembayaran !== 'PENDING') return;
    expiredSyncDoneRef.current = false;

    const updateTimer = () => {
      const diff = Math.max(
        0,
        Math.floor((new Date(booking.expiredAt).getTime() - Date.now()) / 1000)
      );
      setSisaDetik(diff);
      if (diff === 0 && !expiredSyncDoneRef.current) {
        expiredSyncDoneRef.current = true;
        setIsSnapOpen(false);
        fetchDetail();
      }
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [booking, fetchDetail]);

  const activeChannelLabel = useMemo(() => {
    if (category === 'QRIS') return 'Midtrans QRIS';
    if (category === 'VA') return `Midtrans ${selectedBank.name}`;
    return `Midtrans ${selectedWallet.name}`;
  }, [category, selectedBank, selectedWallet]);

  const vaNumber = useMemo(() => {
    if (!booking) return '';
    return generateVaNumber(selectedBank.prefix, booking.kodeBooking);
  }, [booking, selectedBank]);

  const qrisPattern = useMemo(
    () => generateQrPattern(`MIDTRANS-${booking?.kodeBooking || kode}`),
    [booking?.kodeBooking, kode]
  );

  const handleCopyVa = async () => {
    try {
      await navigator.clipboard.writeText(vaNumber);
      setCopiedVa(true);
      setTimeout(() => setCopiedVa(false), 2000);
    } catch {
      // Abaikan jika browser membatasi clipboard
    }
  };

  const handleOpenMidtransSnap = () => {
    if (sisaDetik !== null && sisaDetik <= 0) {
      setErrorMsg('Batas waktu pembayaran sudah berakhir. Silakan buat pemesanan baru.');
      return;
    }
    setErrorMsg(null);
    setSnapStage('DETAIL');
    setIsSnapOpen(true);
  };

  const handleSimulateMidtransSettlement = async () => {
    if (!booking) return;
    setSnapStage('PROCESSING');
    setProcessing(true);
    setErrorMsg(null);

    try {
      await new Promise((resolve) => setTimeout(resolve, 1000));

      const res = await fetch(
        `/api/pemesanan/${encodeURIComponent(booking.kodeBooking)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'PAY',
            metodePembayaran: activeChannelLabel,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || 'Gagal memproses settlement pembayaran.');
      }

      setTransactionRef(
        `MID-${booking.kodeBooking.replace(/[^A-Z0-9]/g, '')}-${Date.now().toString().slice(-5)}`
      );
      setSnapStage('SUCCESS');
      await fetchDetail();
    } catch (err) {
      setIsSnapOpen(false);
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan transaksi.');
    } finally {
      setProcessing(false);
    }
  };

  const handleCancelBooking = async () => {
    if (!booking) return;
    setProcessing(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/pemesanan/${encodeURIComponent(booking.kodeBooking)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'CANCEL' }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || 'Gagal membatalkan pemesanan.');
      }
      setConfirmCancelOpen(false);
      await fetchDetail();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membatalkan transaksi.');
    } finally {
      setProcessing(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center text-sm text-slate-400">
        Memuat detail tagihan...
      </div>
    );
  }

  if (!booking) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12 text-center">
        <p className="text-sm text-rose-400">{errorMsg || 'Data transaksi tidak ditemukan.'}</p>
        <Link
          href="/jadwal"
          className="mt-4 inline-block rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950"
        >
          Cari Jadwal Kereta
        </Link>
      </div>
    );
  }

  const menit = sisaDetik !== null ? Math.floor(sisaDetik / 60) : 0;
  const detik = sisaDetik !== null ? sisaDetik % 60 : 0;
  const isExpiredPending =
    booking.statusPembayaran === 'PENDING' && sisaDetik !== null && sisaDetik <= 0;

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6 sm:py-10 space-y-5">
      {/* Stepper ala Access by KAI */}
      <div className="grid grid-cols-3 gap-2 rounded-2xl border border-slate-800 bg-slate-900/80 p-3 text-center text-[11px] font-bold">
        <div className="flex items-center justify-center gap-1.5 text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>1. Pilih Kursi</span>
        </div>
        <div
          className={`flex items-center justify-center gap-1.5 ${
            booking.statusPembayaran === 'PAID' ? 'text-emerald-400' : 'text-amber-400'
          }`}
        >
          <span className="h-2 w-2 rounded-full bg-current shrink-0" />
          <span>2. Pembayaran</span>
        </div>
        <div
          className={`flex items-center justify-center gap-1.5 ${
            booking.statusPembayaran === 'PAID' ? 'text-amber-400' : 'text-slate-500'
          }`}
        >
          <span>3. E-Tiket Terbit</span>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 shadow-xl sm:p-8 space-y-6">
        {/* Header Tagihan */}
        <div className="flex flex-col gap-3 border-b border-slate-800 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Checkout Pembayaran {'\u2022'} Kode Booking
            </p>
            <h1 className="text-2xl font-extrabold tracking-wide text-amber-400 font-mono">
              {booking.kodeBooking}
            </h1>
          </div>
          <span
            className={`inline-flex w-fit rounded-lg px-3 py-1 text-xs font-bold ${
              booking.statusPembayaran === 'PAID'
                ? 'bg-emerald-500/20 text-emerald-300'
                : booking.statusPembayaran === 'CANCELLED' || isExpiredPending
                  ? 'bg-rose-500/20 text-rose-300'
                  : 'bg-amber-500/20 text-amber-300'
            }`}
          >
            {isExpiredPending ? 'KEDALUWARSA' : booking.statusPembayaran}
          </span>
        </div>

        {booking.statusPembayaran === 'PENDING' && sisaDetik !== null && (
          <div
            className={`rounded-xl border p-3 flex items-center justify-center gap-2 text-xs font-semibold sm:text-sm ${
              isExpiredPending
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0" />
            <span>
              {isExpiredPending
                ? 'Batas waktu 15 menit berakhir. Kursi dilepas kembali untuk penumpang lain.'
                : `Selesaikan Pembayaran Dalam: ${String(menit).padStart(2, '0')}:${String(detik).padStart(2, '0')}`}
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200 sm:text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Info Perjalanan ala Access by KAI */}
        <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
                <Train className="w-4 h-4" />
              </span>
              <div>
                <p className="font-bold text-white text-sm sm:text-base">
                  {booking.jadwal.kereta.namaKereta} ({booking.jadwal.kereta.kodeKereta})
                </p>
                <p className="text-[11px] text-slate-400">
                  {formatTanggalWib(booking.jadwal.waktuBerangkat)}
                </p>
              </div>
            </div>
            <span className="w-fit rounded-md bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-300">
              Durasi {formatDurasi(booking.jadwal.waktuBerangkat, booking.jadwal.waktuTiba)}
            </span>
          </div>

          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-xl border border-slate-800/80 bg-slate-900/60 p-3">
            <div>
              <p className="text-base sm:text-lg font-black text-white">
                {booking.jadwal.rute.stasiunAsal.kodeStasiun}
              </p>
              <p className="text-xs text-slate-400 truncate">
                {booking.jadwal.rute.stasiunAsal.namaStasiun}
              </p>
              <p className="mt-0.5 text-xs font-semibold text-amber-400">
                {formatJamWib(booking.jadwal.waktuBerangkat)}
              </p>
            </div>

            <div className="flex flex-col items-center text-slate-500 px-1">
              <span className="text-xs font-bold text-amber-400">{'\u2192'}</span>
            </div>

            <div className="text-right">
              <p className="text-base sm:text-lg font-black text-white">
                {booking.jadwal.rute.stasiunTujuan.kodeStasiun}
              </p>
              <p className="text-xs text-slate-400 truncate">
                {booking.jadwal.rute.stasiunTujuan.namaStasiun}
              </p>
              <p className="mt-0.5 text-xs font-semibold text-amber-400">
                {formatJamWib(booking.jadwal.waktuTiba)}
              </p>
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-800 pt-3">
            {booking.detailTiket.map((t, idx) => (
              <div
                key={t.id}
                className="flex flex-col justify-between gap-1 text-xs sm:flex-row sm:items-center"
              >
                <span className="text-slate-200">
                  {idx + 1}. {t.penumpangNama} ({t.penumpangIdentitas})
                </span>
                <span className="font-semibold text-amber-400">
                  {t.kursi.gerbong.kelas} {'\u2022'} {t.kursi.gerbong.namaGerbong} {'\u2022'} Kursi{' '}
                  {t.kursi.nomorKursi}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Pilihan Metode Pembayaran Midtrans */}
        {booking.statusPembayaran === 'PENDING' && !isExpiredPending && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Metode Pembayaran
              </p>
              <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 border border-sky-500/30 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                <ShieldCheck className="w-3 h-3" /> Midtrans Snap Gateway
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => setCategory('QRIS')}
                className={`flex items-center gap-2.5 rounded-xl border p-3.5 text-left transition cursor-pointer ${
                  category === 'QRIS'
                    ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                    : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
                }`}
              >
                <QrCode className="w-5 h-5 shrink-0" />
                <div>
                  <p className="text-xs font-bold">QRIS</p>
                  <p className="text-[11px] opacity-80">Scan semua bank &amp; e-wallet</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setCategory('VA')}
                className={`flex items-center gap-2.5 rounded-xl border p-3.5 text-left transition cursor-pointer ${
                  category === 'VA'
                    ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                    : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
                }`}
              >
                <Building2 className="w-5 h-5 shrink-0" />
                <div>
                  <p className="text-xs font-bold">Virtual Account</p>
                  <p className="text-[11px] opacity-80">BCA, Mandiri, BRI, BNI</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setCategory('EWALLET')}
                className={`flex items-center gap-2.5 rounded-xl border p-3.5 text-left transition cursor-pointer ${
                  category === 'EWALLET'
                    ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                    : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
                }`}
              >
                <Smartphone className="w-5 h-5 shrink-0" />
                <div>
                  <p className="text-xs font-bold">E-Wallet</p>
                  <p className="text-[11px] opacity-80">GoPay, ShopeePay, DANA</p>
                </div>
              </button>
            </div>

            {category === 'VA' && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {VA_BANKS.map((bank) => (
                  <button
                    key={bank.id}
                    type="button"
                    onClick={() => setSelectedBank(bank)}
                    className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition cursor-pointer ${
                      selectedBank.id === bank.id
                        ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                        : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
                    }`}
                  >
                    {bank.badge} VA
                  </button>
                ))}
              </div>
            )}

            {category === 'EWALLET' && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {EWALLET_APPS.map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => setSelectedWallet(app)}
                    className={`rounded-xl border px-3 py-2.5 text-left transition cursor-pointer ${
                      selectedWallet.id === app.id
                        ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                        : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
                    }`}
                  >
                    <p className="text-xs font-bold">{app.name}</p>
                    <p className="text-[10px] opacity-75">{app.desc}</p>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Total & Tombol Aksi */}
        <div className="border-t border-slate-800 pt-5">
          <div className="space-y-1.5 text-xs text-slate-400 mb-3">
            <div className="flex justify-between">
              <span>Subtotal Tiket ({booking.detailTiket.length} Penumpang)</span>
              <span className="font-mono text-slate-200">{formatRupiah(booking.totalBayar)}</span>
            </div>
            <div className="flex justify-between">
              <span>Biaya Layanan Pembayaran</span>
              <span className="font-mono text-emerald-400">Gratis (Rp 0)</span>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-300">Total Tagihan</span>
            <span className="text-2xl font-extrabold text-amber-400 font-mono">
              {formatRupiah(booking.totalBayar)}
            </span>
          </div>

          {booking.statusPembayaran === 'PENDING' && !isExpiredPending ? (
            <div className="mt-5 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                disabled={processing}
                onClick={handleOpenMidtransSnap}
                className="min-h-[46px] flex-1 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400 disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Lanjut Bayar via {activeChannelLabel}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={processing}
                onClick={() => setConfirmCancelOpen(true)}
                className="min-h-[46px] rounded-xl border border-rose-500/40 bg-rose-500/10 px-5 py-3 text-sm font-bold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-60 cursor-pointer"
              >
                Batalkan
              </button>
            </div>
          ) : booking.statusPembayaran === 'PAID' ? (
            <Link
              href={`/booking/${encodeURIComponent(booking.kodeBooking)}`}
              className="mt-5 flex min-h-[46px] w-full items-center justify-center rounded-xl bg-emerald-500 hover:bg-emerald-400 text-sm font-bold text-slate-950 transition"
            >
              Lihat E-Tiket &amp; QR Boarding Pass
            </Link>
          ) : (
            <Link
              href="/jadwal"
              className="mt-5 flex min-h-[46px] w-full items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-sm font-bold text-white hover:bg-slate-700 transition"
            >
              Cari Jadwal Lain
            </Link>
          )}
        </div>
      </div>

      {/* MODAL SIMULATOR MIDTRANS SNAP */}
      {isSnapOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-700 bg-white text-slate-900 shadow-2xl">
            <div className="bg-[#002855] px-5 py-4 text-white flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-black tracking-wide">MIDTRANS</span>
                  <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                    SIMULASI SNAP
                  </span>
                </div>
                <p className="text-[11px] text-sky-200 mt-0.5">
                  PT RAILINK KAI {'\u2022'} Order #{booking.kodeBooking}
                </p>
              </div>
              {snapStage === 'DETAIL' && (
                <button
                  type="button"
                  onClick={() => setIsSnapOpen(false)}
                  className="rounded-lg p-1 text-sky-200 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>

            <div className="border-b border-slate-200 bg-slate-50 px-5 py-3 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Total Pembayaran</span>
              <span className="text-lg font-black text-[#002855] font-mono">
                {formatRupiah(booking.totalBayar)}
              </span>
            </div>

            <div className="p-5 space-y-4">
              {snapStage === 'DETAIL' && (
                <>
                  {category === 'QRIS' && (
                    <div className="text-center space-y-3">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Scan QRIS Simulator
                      </p>
                      <div className="mx-auto w-fit rounded-2xl border-2 border-slate-200 bg-white p-3 shadow-sm">
                        <svg viewBox="0 0 19 19" className="h-40 w-40" shapeRendering="crispEdges">
                          <rect width="19" height="19" fill="#FFFFFF" />
                          {qrisPattern.map((row, r) =>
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
                      <p className="text-xs text-slate-500">
                        Gunakan tombol di bawah untuk menyimulasikan pembayaran QRIS berhasil.
                      </p>
                    </div>
                  )}

                  {category === 'VA' && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-700">{selectedBank.name}</span>
                        <span className="rounded bg-sky-100 px-2 py-0.5 text-[10px] font-black text-sky-800">
                          {selectedBank.badge}
                        </span>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex items-center justify-between gap-2">
                        <div>
                          <p className="text-[10px] uppercase font-bold text-slate-400">
                            Nomor Virtual Account
                          </p>
                          <p className="text-base font-black font-mono tracking-wider text-slate-900">
                            {vaNumber}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleCopyVa}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center gap-1 cursor-pointer"
                        >
                          {copiedVa ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedVa ? 'Disalin' : 'Salin'}</span>
                        </button>
                      </div>
                      <ol className="text-[11px] text-slate-500 space-y-1 list-decimal list-inside">
                        <li>Buka m-Banking {selectedBank.badge} / ATM terdekat.</li>
                        <li>Pilih menu Transfer Virtual Account dan masukkan nomor di atas.</li>
                        <li>Klik tombol di bawah untuk mengonfirmasi pelunasan otomatis.</li>
                      </ol>
                    </div>
                  )}

                  {category === 'EWALLET' && (
                    <div className="space-y-3">
                      <p className="text-xs font-bold text-slate-700">
                        Pembayaran via {selectedWallet.name}
                      </p>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Nomor HP Terdaftar ({selectedWallet.name})
                        </label>
                        <input
                          type="tel"
                          value={ewalletPhone}
                          onChange={(e) => setEwalletPhone(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-mono font-bold text-slate-900 focus:border-[#002855] focus:outline-none"
                        />
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Klik tombol konfirmasi di bawah untuk menyimulasikan otorisasi {selectedWallet.name}.
                      </p>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleSimulateMidtransSettlement}
                    className="w-full rounded-xl bg-[#002855] hover:bg-[#003b7a] py-3 text-sm font-bold text-white shadow-md transition cursor-pointer"
                  >
                    Simulasikan Pembayaran Berhasil
                  </button>
                </>
              )}

              {snapStage === 'PROCESSING' && (
                <div className="py-10 text-center space-y-3">
                  <Loader2 className="w-10 h-10 text-[#002855] animate-spin mx-auto" />
                  <p className="text-sm font-bold text-slate-900">
                    Memproses Settlement Midtrans...
                  </p>
                  <p className="text-xs text-slate-500">
                    Sedang memverifikasi pembayaran dan mengonfirmasi status tiket Anda.
                  </p>
                </div>
              )}

              {snapStage === 'SUCCESS' && (
                <div className="py-4 text-center space-y-4">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-slate-900">Pembayaran Berhasil!</h3>
                    <p className="text-xs text-slate-500 mt-1">
                      Status tiket {booking.kodeBooking} telah resmi LUNAS (PAID).
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-left text-xs space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Ref Midtrans</span>
                      <span className="font-mono font-bold text-slate-800">{transactionRef}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Metode</span>
                      <span className="font-bold text-slate-800">{activeChannelLabel}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Status</span>
                      <span className="font-bold text-emerald-600">SETTLEMENT (PAID)</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      router.push(`/booking/${encodeURIComponent(booking.kodeBooking)}`)
                    }
                    className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 py-3 text-sm font-bold text-white transition cursor-pointer"
                  >
                    Buka E-Tiket &amp; QR Boarding Pass
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL KONFIRMASI BATAL PESANAN */}
      {confirmCancelOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center space-y-4 shadow-2xl">
            <h3 className="text-base font-black text-white">Batalkan Pemesanan?</h3>
            <p className="text-xs text-slate-400">
              Kursi yang Anda pilih pada kode{' '}
              <strong className="text-white">{booking.kodeBooking}</strong> akan dilepas kembali
              untuk penumpang lain.
            </p>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmCancelOpen(false)}
                className="rounded-xl bg-slate-800 hover:bg-slate-700 py-2.5 text-xs font-bold text-slate-300 cursor-pointer"
              >
                Kembali
              </button>
              <button
                type="button"
                disabled={processing}
                onClick={handleCancelBooking}
                className="rounded-xl bg-rose-600 hover:bg-rose-500 py-2.5 text-xs font-bold text-white cursor-pointer"
              >
                {processing ? 'Membatalkan...' : 'Ya, Batalkan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default function PembayaranPage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center py-20 text-sm text-slate-400">
            Menyiapkan halaman pembayaran...
          </div>
        }
      >
        <PembayaranContent />
      </Suspense>
    </div>
  );
}