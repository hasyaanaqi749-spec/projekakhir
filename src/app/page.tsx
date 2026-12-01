'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Train,
  ArrowLeftRight,
  Calendar,
  MapPin,
  Ticket,
  QrCode,
  Clock,
  Award,
  CreditCard,
  ShieldCheck,
  ChevronRight,
  Search,
  Users,
  Sparkles,
  Luggage,
  AlertCircle,
  LogIn,
  UserPlus,
} from 'lucide-react';

interface StasiunItem {
  id: string;
  kodeStasiun: string;
  namaStasiun: string;
  kota: string;
}

interface KelasTersediaItem {
  kelas: 'EKSEKUTIF' | 'BISNIS' | 'EKONOMI';
  harga: number;
  sisaKursi: number;
}

interface TarifRawItem {
  kelas: 'EKSEKUTIF' | 'BISNIS' | 'EKONOMI';
  harga: number;
  sisaKursi?: number;
}

interface JadwalItem {
  id: string;
  waktuBerangkat: string;
  waktuTiba: string;
  kereta: {
    id: string;
    namaKereta: string;
    kodeKereta: string;
  };
  rute: {
    id: string;
    jarakKm: number;
    stasiunAsal: StasiunItem;
    stasiunTujuan: StasiunItem;
    tarif?: TarifRawItem[];
  };
  kelasTersedia?: KelasTersediaItem[];
  tarif?: TarifRawItem[];
  sisaKursiPerKelas?: Record<string, number>;
}

interface SessionUser {
  id?: string;
  nama: string;
  email: string;
  role: 'PENUMPANG' | 'PETUGAS' | 'ADMIN';
}

interface UserBookingSummary {
  id: string;
  kodeBooking: string;
  statusPembayaran: 'PENDING' | 'PAID' | 'CANCELLED';
  totalBayar: number;
  expiredAt: string;
  jadwal: {
    waktuBerangkat: string;
    kereta: {
      namaKereta: string;
      kodeKereta: string;
    };
    rute: {
      stasiunAsal: StasiunItem;
      stasiunTujuan: StasiunItem;
    };
  };
  detailTiket: Array<{
    id: string;
    penumpangNama: string;
    statusTiket: 'BOOKED' | 'BOARDED';
  }>;
}

function formatRupiah(nominal: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(nominal);
}

function formatJamWib(iso: string) {
  const date = new Date(iso);
  return (
    date.toLocaleTimeString('id-ID', {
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
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });
}

function hitungDurasi(berangkat: string, tiba: string) {
  const diffMs = Math.max(0, new Date(tiba).getTime() - new Date(berangkat).getTime());
  const totalMenit = Math.floor(diffMs / 60000);
  const jam = Math.floor(totalMenit / 60);
  const menit = totalMenit % 60;
  return `${jam}j ${menit}m`;
}

function extractKelasList(item: JadwalItem): KelasTersediaItem[] {
  if (Array.isArray(item.kelasTersedia) && item.kelasTersedia.length > 0) {
    return item.kelasTersedia;
  }
  const rawTarif: TarifRawItem[] = Array.isArray(item.tarif)
    ? item.tarif
    : Array.isArray(item.rute?.tarif)
      ? item.rute.tarif
      : [];

  return rawTarif.map((t) => ({
    kelas: t.kelas,
    harga: Number(t.harga),
    sisaKursi:
      typeof t.sisaKursi === 'number'
        ? t.sisaKursi
        : (item.sisaKursiPerKelas?.[t.kelas] ?? 40),
  }));
}

function HomeContent() {
  const router = useRouter();
  const [stasiunList, setStasiunList] = useState<StasiunItem[]>([]);
  const [jadwalList, setJadwalList] = useState<JadwalItem[]>([]);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [userBookings, setUserBookings] = useState<UserBookingSummary[]>([]);

  const [activeTab, setActiveTab] = useState<'ANTARKOTA' | 'CEK_KODE' | 'STASIUN'>('ANTARKOTA');
  const [asalId, setAsalId] = useState('');
  const [tujuanId, setTujuanId] = useState('');
  const [tanggal, setTanggal] = useState('');
  const [todayDate, setTodayDate] = useState('');
  const [tomorrowDate, setTomorrowDate] = useState('');
  const [lusaDate, setLusaDate] = useState('');
  const [nowMs, setNowMs] = useState<number>(0);
  const [jumlahPenumpang, setJumlahPenumpang] = useState(1);
  const [kodeBookingInput, setKodeBookingInput] = useState('');
  const [filterKelasBeranda, setFilterKelasBeranda] = useState<
    'SEMUA' | 'EKSEKUTIF' | 'BISNIS' | 'EKONOMI'
  >('SEMUA');

  const [loadingStasiun, setLoadingStasiun] = useState(true);
  const [loadingJadwal, setLoadingJadwal] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const now = new Date();
    const todayWib = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const tomorrowWib = tomorrow.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
    const lusa = new Date(now.getTime() + 48 * 60 * 60 * 1000);
    const lusaWib = lusa.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
    setNowMs(now.getTime());
    setTodayDate(todayWib);
    setTomorrowDate(tomorrowWib);
    setLusaDate(lusaWib);
    setTanggal(todayWib);
  }, []);

  const fetchUserAndBookings = useCallback(async () => {
    try {
      const meRes = await fetch('/api/auth/me', { cache: 'no-store' });
      if (!meRes.ok) {
        setUser(null);
        setUserBookings([]);
        return;
      }
      const meJson = await meRes.json();
      const resolvedUser: SessionUser | null = meJson?.user ?? null;
      if (!resolvedUser) {
        setUser(null);
        setUserBookings([]);
        return;
      }
      setUser(resolvedUser);

      const bookingRes = await fetch('/api/pemesanan', { cache: 'no-store' });
      if (bookingRes.ok) {
        const bookingJson = await bookingRes.json();
        setUserBookings(Array.isArray(bookingJson?.data) ? bookingJson.data : []);
      }
    } catch {
      setUser(null);
      setUserBookings([]);
    }
  }, []);

  const fetchStasiun = useCallback(async () => {
    setLoadingStasiun(true);
    try {
      const res = await fetch('/api/stasiun', { cache: 'no-store' });
      const json = await res.json();
      const rows = Array.isArray(json) ? json : (json?.data ?? []);
      setStasiunList(rows);
    } catch {
      setStasiunList([]);
    } finally {
      setLoadingStasiun(false);
    }
  }, []);

  const fetchJadwal = useCallback(async (selectedTanggal?: string) => {
    setLoadingJadwal(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      if (selectedTanggal) params.set('tanggal', selectedTanggal);
      const url = `/api/jadwal${params.toString() ? `?${params.toString()}` : ''}`;

      const res = await fetch(url, { cache: 'no-store' });
      const json = await res.json();
      let rows: JadwalItem[] = Array.isArray(json) ? json : (json?.data ?? []);

      if (rows.length === 0 && selectedTanggal) {
        const fallbackRes = await fetch('/api/jadwal', { cache: 'no-store' });
        const fallbackJson = await fallbackRes.json();
        rows = Array.isArray(fallbackJson) ? fallbackJson : (fallbackJson?.data ?? []);
      }

      setJadwalList(rows);
    } catch {
      setErrorMsg('Gagal memuat jadwal perjalanan. Silakan coba muat ulang.');
    } finally {
      setLoadingJadwal(false);
    }
  }, []);

  useEffect(() => {
    fetchUserAndBookings();
    fetchStasiun();
  }, [fetchUserAndBookings, fetchStasiun]);

  useEffect(() => {
    if (tanggal) {
      fetchJadwal(tanggal);
    }
  }, [tanggal, fetchJadwal]);

  const handleSwapStations = () => {
    const temp = asalId;
    setAsalId(tujuanId);
    setTujuanId(temp);
  };

  const handleCariTiket = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (asalId) params.set('asalId', asalId);
    if (tujuanId) params.set('tujuanId', tujuanId);
    if (tanggal) params.set('tanggal', tanggal);
    if (jumlahPenumpang > 1) params.set('penumpang', String(jumlahPenumpang));
    router.push(`/jadwal${params.toString() ? `?${params.toString()}` : ''}`);
  };

  const handleCekKodeBooking = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = kodeBookingInput.trim().toUpperCase();
    if (!cleaned) return;
    router.push(`/booking/${encodeURIComponent(cleaned)}`);
  };

  const paidBookings = useMemo(
    () => userBookings.filter((b) => b.statusPembayaran === 'PAID'),
    [userBookings]
  );
  const pendingBookings = useMemo(
    () =>
      userBookings.filter(
        (b) =>
          b.statusPembayaran === 'PENDING' &&
          (nowMs === 0 || new Date(b.expiredAt).getTime() > nowMs)
      ),
    [userBookings, nowMs]
  );
  const railpoints = useMemo(
    () =>
      paidBookings.reduce(
        (sum, b) => sum + Math.floor(Number(b.totalBayar) / 10000),
        0
      ),
    [paidBookings]
  );
  const activePaidTicket = paidBookings[0] || null;
  const activePendingTicket = pendingBookings[0] || null;

  const rutePopuler = useMemo(() => {
    const map = new Map<
      string,
      {
        ruteId: string;
        asal: StasiunItem;
        tujuan: StasiunItem;
        jarakKm: number;
        hargaTermurah: number;
        jumlahJadwal: number;
      }
    >();

    for (const j of jadwalList) {
      const kelasList = extractKelasList(j);
      const minHarga =
        kelasList.length > 0 ? Math.min(...kelasList.map((k) => k.harga)) : 0;
      const existing = map.get(j.rute.id);
      if (!existing) {
        map.set(j.rute.id, {
          ruteId: j.rute.id,
          asal: j.rute.stasiunAsal,
          tujuan: j.rute.stasiunTujuan,
          jarakKm: Number(j.rute.jarakKm),
          hargaTermurah: minHarga,
          jumlahJadwal: 1,
        });
      } else {
        existing.jumlahJadwal += 1;
        if (
          minHarga > 0 &&
          (existing.hargaTermurah === 0 || minHarga < existing.hargaTermurah)
        ) {
          existing.hargaTermurah = minHarga;
        }
      }
    }

    return Array.from(map.values()).slice(0, 4);
  }, [jadwalList]);

  const filteredJadwalBeranda = useMemo(() => {
    const list =
      filterKelasBeranda === 'SEMUA'
        ? jadwalList
        : jadwalList.filter((j) =>
            extractKelasList(j).some((k) => k.kelas === filterKelasBeranda)
          );
    return list.slice(0, 6);
  }, [jadwalList, filterKelasBeranda]);

  const userRole = user?.role;
  const quickGridColsClass =
    !user || userRole === 'ADMIN'
      ? 'lg:grid-cols-6'
      : userRole === 'PETUGAS'
        ? 'lg:grid-cols-5'
        : 'sm:grid-cols-4 lg:grid-cols-4';

  return (
    <div className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 sm:px-6 sm:py-8 space-y-6">
      {/* 1. KARTU MEMBER & TIKET AKTIF GAYA ACCESS BY KAI */}
      <section className="rounded-2xl border border-slate-800 bg-gradient-to-r from-slate-900 via-slate-900 to-amber-950/30 p-4 sm:p-6 shadow-xl">
        {user ? (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[11px] font-bold text-amber-400">
                  <Sparkles className="w-3 h-3" /> Access Railink Member
                </span>
                <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-bold text-slate-300">
                  {user.role}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold text-white">
                Selamat Datang, {user.nama}
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950/80 border border-slate-800 px-3 py-1.5">
                  <Award className="w-4 h-4 text-amber-400" />
                  <span>
                    <strong className="text-amber-400 font-mono">
                      {railpoints.toLocaleString('id-ID')}
                    </strong>{' '}
                    Railpoin
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950/80 border border-slate-800 px-3 py-1.5">
                  <Ticket className="w-4 h-4 text-emerald-400" />
                  <span>
                    <strong className="text-white">{paidBookings.length}</strong> Tiket Lunas
                  </span>
                </span>
                {pendingBookings.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-1.5 text-amber-300">
                    <Clock className="w-4 h-4 text-amber-400" />
                    <span>
                      <strong>{pendingBookings.length}</strong> Menunggu Bayar
                    </span>
                  </span>
                )}
              </div>
            </div>

            <div className="w-full lg:w-auto lg:min-w-[340px]">
              {activePendingTicket ? (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase text-amber-400">
                      Menunggu Pembayaran {'\u2022'} {activePendingTicket.kodeBooking}
                    </p>
                    <p className="text-sm font-bold text-white truncate">
                      {activePendingTicket.jadwal.kereta.namaKereta} (
                      {activePendingTicket.jadwal.rute.stasiunAsal.kodeStasiun} {'\u2192'}{' '}
                      {activePendingTicket.jadwal.rute.stasiunTujuan.kodeStasiun})
                    </p>
                    <p className="text-xs text-slate-300 font-mono">
                      {formatRupiah(activePendingTicket.totalBayar)}
                    </p>
                  </div>
                  <Link
                    href={`/pembayaran?kode=${encodeURIComponent(activePendingTicket.kodeBooking)}`}
                    className="shrink-0 rounded-xl bg-amber-500 hover:bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition"
                  >
                    Bayar
                  </Link>
                </div>
              ) : activePaidTicket ? (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase text-emerald-400">
                      E-Tiket Aktif {'\u2022'} {activePaidTicket.kodeBooking}
                    </p>
                    <p className="text-sm font-bold text-white truncate">
                      {activePaidTicket.jadwal.kereta.namaKereta} (
                      {activePaidTicket.jadwal.rute.stasiunAsal.kodeStasiun} {'\u2192'}{' '}
                      {activePaidTicket.jadwal.rute.stasiunTujuan.kodeStasiun})
                    </p>
                    <p className="text-xs text-slate-300">
                      {formatTanggalId(activePaidTicket.jadwal.waktuBerangkat)} {'\u2022'}{' '}
                      {formatJamWib(activePaidTicket.jadwal.waktuBerangkat)}
                    </p>
                  </div>
                  <Link
                    href={`/booking/${activePaidTicket.kodeBooking}`}
                    className="shrink-0 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition flex items-center gap-1"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>E-Tiket</span>
                  </Link>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-white">Belum ada perjalanan aktif</p>
                    <p className="text-[11px] text-slate-400">
                      Pesan tiket untuk mengumpulkan Railpoin.
                    </p>
                  </div>
                  <Link
                    href="/jadwal"
                    className="shrink-0 rounded-xl bg-amber-500 hover:bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition"
                  >
                    Pesan Tiket
                  </Link>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[11px] font-bold text-amber-400 mb-2">
                <Sparkles className="w-3 h-3" /> Access Railink Portal
              </span>
              <h2 className="text-lg sm:text-xl font-extrabold text-white">
                Pesan Tiket Kereta &amp; Boarding Lebih Praktis
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 mt-1">
                Masuk atau daftar akun penumpang untuk menyimpan riwayat e-tiket dan mengumpulkan Railpoin.
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <Link
                href="/login"
                className="rounded-xl bg-amber-500 hover:bg-amber-400 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-950 transition"
              >
                Masuk
              </Link>
              <Link
                href="/register"
                className="rounded-xl border border-slate-700 bg-slate-950 hover:bg-slate-800 px-4 py-2.5 text-xs sm:text-sm font-bold text-white transition"
              >
                Daftar Akun
              </Link>
            </div>
          </div>
        )}
      </section>

      {/* 2. HERO & WIDGET PENCARIAN TIKET ALA ACCESS BY KAI */}
      <section className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 p-5 shadow-2xl sm:rounded-3xl sm:p-8">
        <div className="max-w-3xl">
          <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-4xl">
            Perjalanan Kereta Api Lebih Mudah &amp; Nyaman
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-300 sm:text-base">
            Cari rute keberangkatan resmi, pilih gerbong dan nomor kursi sesuai keinginan, lalu terbitkan e-tiket secara instan.
          </p>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('ANTARKOTA')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition cursor-pointer ${
              activeTab === 'ANTARKOTA'
                ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20'
                : 'bg-slate-950/80 text-slate-300 border border-slate-800 hover:border-slate-700'
            }`}
          >
            <Train className="w-4 h-4" />
            <span>Kereta Antar Kota</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('CEK_KODE')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition cursor-pointer ${
              activeTab === 'CEK_KODE'
                ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20'
                : 'bg-slate-950/80 text-slate-300 border border-slate-800 hover:border-slate-700'
            }`}
          >
            <QrCode className="w-4 h-4" />
            <span>Cek E-Tiket / Kode Booking</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('STASIUN')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition cursor-pointer ${
              activeTab === 'STASIUN'
                ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20'
                : 'bg-slate-950/80 text-slate-300 border border-slate-800 hover:border-slate-700'
            }`}
          >
            <MapPin className="w-4 h-4" />
            <span>Info Stasiun ({stasiunList.length})</span>
          </button>
        </div>

        {activeTab === 'ANTARKOTA' && (
          <form
            onSubmit={handleCariTiket}
            className="mt-4 rounded-2xl border border-slate-800 bg-slate-950/80 p-4 sm:p-5 space-y-4"
          >
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_auto_1fr_1fr_auto] lg:items-end">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Stasiun Asal
                </label>
                <select
                  value={asalId}
                  onChange={(e) => setAsalId(e.target.value)}
                  disabled={loadingStasiun}
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-white outline-none transition focus:border-amber-500"
                >
                  <option value="">
                    {loadingStasiun ? 'Memuat stasiun...' : 'Semua Stasiun Asal'}
                  </option>
                  {stasiunList.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.namaStasiun} ({st.kodeStasiun}) - {st.kota}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-center lg:pb-0.5">
                <button
                  type="button"
                  onClick={handleSwapStations}
                  title="Tukar Stasiun Asal & Tujuan"
                  className="flex h-[44px] w-full lg:w-[44px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 text-amber-400 hover:bg-slate-800 hover:border-amber-500/50 transition cursor-pointer"
                >
                  <ArrowLeftRight className="w-4 h-4" />
                  <span className="text-xs font-bold lg:hidden">Tukar Stasiun</span>
                </button>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Stasiun Tujuan
                </label>
                <select
                  value={tujuanId}
                  onChange={(e) => setTujuanId(e.target.value)}
                  disabled={loadingStasiun}
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-white outline-none transition focus:border-amber-500"
                >
                  <option value="">
                    {loadingStasiun ? 'Memuat stasiun...' : 'Semua Stasiun Tujuan'}
                  </option>
                  {stasiunList.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.namaStasiun} ({st.kodeStasiun}) - {st.kota}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Tanggal
                  </label>
                  <div className="flex gap-1 text-[11px]">
                    {todayDate && (
                      <button
                        type="button"
                        onClick={() => setTanggal(todayDate)}
                        className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                          tanggal === todayDate
                            ? 'bg-amber-500/20 text-amber-400'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Hari Ini
                      </button>
                    )}
                    {tomorrowDate && (
                      <button
                        type="button"
                        onClick={() => setTanggal(tomorrowDate)}
                        className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                          tanggal === tomorrowDate
                            ? 'bg-amber-500/20 text-amber-400'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Besok
                      </button>
                    )}
                    {lusaDate && (
                      <button
                        type="button"
                        onClick={() => setTanggal(lusaDate)}
                        className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                          tanggal === lusaDate
                            ? 'bg-amber-500/20 text-amber-400'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Lusa
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="date"
                  value={tanggal}
                  onChange={(e) => setTanggal(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-white outline-none transition focus:border-amber-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Penumpang
                </label>
                <div className="relative">
                  <Users className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    value={jumlahPenumpang}
                    onChange={(e) => setJumlahPenumpang(Number(e.target.value))}
                    className="min-h-[44px] w-full lg:w-36 rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 text-sm text-white outline-none transition focus:border-amber-500"
                  >
                    <option value={1}>1 Penumpang</option>
                    <option value={2}>2 Penumpang</option>
                    <option value={3}>3 Penumpang</option>
                    <option value={4}>4 Penumpang</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <p className="text-xs text-slate-400">
                Maksimal 4 kursi per transaksi pemesanan dengan pemilihan kursi langsung pada denah gerbong.
              </p>
              <button
                type="submit"
                className="min-h-[44px] w-full sm:w-auto rounded-xl bg-amber-500 px-6 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Search className="w-4 h-4" />
                <span>Cari &amp; Pesan Tiket</span>
              </button>
            </div>
          </form>
        )}

        {activeTab === 'CEK_KODE' && (
          <form
            onSubmit={handleCekKodeBooking}
            className="mt-4 rounded-2xl border border-slate-800 bg-slate-950/80 p-4 sm:p-5 flex flex-col sm:flex-row gap-3 sm:items-end"
          >
            <div className="flex-1">
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                Masukkan Kode Booking Anda
              </label>
              <input
                type="text"
                required
                placeholder="Contoh: RLK-I9RFW atau KAI-D58PB"
                value={kodeBookingInput}
                onChange={(e) => setKodeBookingInput(e.target.value.toUpperCase())}
                className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-900 px-4 text-sm font-mono font-bold uppercase text-white placeholder-slate-500 outline-none focus:border-amber-500"
              />
            </div>
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 px-6 py-2.5 text-sm font-bold text-slate-950 transition cursor-pointer shrink-0"
            >
              Buka E-Tiket
            </button>
          </form>
        )}

        {activeTab === 'STASIUN' && (
          <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-950/80 p-4 sm:p-5">
            {stasiunList.length === 0 ? (
              <p className="text-xs text-slate-400">Memuat daftar stasiun operasional...</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                {stasiunList.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setAsalId(st.id);
                      setActiveTab('ANTARKOTA');
                    }}
                    className="rounded-xl border border-slate-800 bg-slate-900 hover:border-amber-500/50 p-3 text-left transition cursor-pointer"
                  >
                    <span className="inline-block font-mono text-[11px] font-black text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded">
                      {st.kodeStasiun}
                    </span>
                    <p className="mt-1.5 text-xs font-bold text-white truncate">
                      {st.namaStasiun}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">{st.kota}</p>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. GRID LAYANAN CEPAT (DISESUAIKAN DENGAN ROLE PENGGUNA) */}
      <section className={`grid grid-cols-2 gap-3 sm:grid-cols-3 ${quickGridColsClass}`}>
        <Link
          href="/jadwal"
          className="group rounded-2xl border border-slate-800 bg-slate-900/80 p-4 transition hover:border-amber-500/50 hover:bg-slate-900"
        >
          <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <Train className="w-5 h-5" />
          </div>
          <p className="text-sm font-bold text-white">Antar Kota</p>
          <p className="mt-0.5 text-xs text-slate-400">Cari jadwal &amp; kursi</p>
        </Link>

        <Link
          href="/dashboard"
          className="group rounded-2xl border border-slate-800 bg-slate-900/80 p-4 transition hover:border-amber-500/50 hover:bg-slate-900"
        >
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/15 text-blue-400">
              <Ticket className="w-5 h-5" />
            </div>
            {userBookings.length > 0 && (
              <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-black text-slate-950">
                {userBookings.length}
              </span>
            )}
          </div>
          <p className="text-sm font-bold text-white">Tiket Saya</p>
          <p className="mt-0.5 text-xs text-slate-400">Riwayat &amp; status</p>
        </Link>

        <Link
          href="/tiket"
          className="group rounded-2xl border border-slate-800 bg-slate-900/80 p-4 transition hover:border-amber-500/50 hover:bg-slate-900"
        >
          <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <QrCode className="w-5 h-5" />
          </div>
          <p className="text-sm font-bold text-white">Cek E-Tiket</p>
          <p className="mt-0.5 text-xs text-slate-400">Cari kode booking</p>
        </Link>

        <Link
          href={
            activePendingTicket
              ? `/pembayaran?kode=${encodeURIComponent(activePendingTicket.kodeBooking)}`
              : '/dashboard'
          }
          className="group rounded-2xl border border-slate-800 bg-slate-900/80 p-4 transition hover:border-amber-500/50 hover:bg-slate-900"
        >
          <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-purple-500/15 text-purple-400">
            <CreditCard className="w-5 h-5" />
          </div>
          <p className="text-sm font-bold text-white">Pembayaran</p>
          <p className="mt-0.5 text-xs text-slate-400">Konfirmasi lunas</p>
        </Link>

        {!user && (
          <>
            <Link
              href="/login"
              className="group rounded-2xl border border-slate-800 bg-slate-900/80 p-4 transition hover:border-amber-500/50 hover:bg-slate-900"
            >
              <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                <LogIn className="w-5 h-5" />
              </div>
              <p className="text-sm font-bold text-white">Masuk Akun</p>
              <p className="mt-0.5 text-xs text-slate-400">Akses tiket Anda</p>
            </Link>

            <Link
              href="/register"
              className="group rounded-2xl border border-slate-800 bg-slate-900/80 p-4 transition hover:border-emerald-500/50 hover:bg-slate-900"
            >
              <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                <UserPlus className="w-5 h-5" />
              </div>
              <p className="text-sm font-bold text-white">Daftar Akun</p>
              <p className="mt-0.5 text-xs text-slate-400">Buat akun member</p>
            </Link>
          </>
        )}

        {(userRole === 'PETUGAS' || userRole === 'ADMIN') && (
          <Link
            href="/petugas"
            className="group rounded-2xl border border-slate-800 bg-slate-900/80 p-4 transition hover:border-emerald-500/50 hover:bg-slate-900"
          >
            <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <p className="text-sm font-bold text-emerald-400">Gate Petugas</p>
            <p className="mt-0.5 text-xs text-slate-400">Validasi boarding</p>
          </Link>
        )}

        {userRole === 'ADMIN' && (
          <Link
            href="/admin"
            className="group rounded-2xl border border-slate-800 bg-slate-900/80 p-4 transition hover:border-amber-500/50 hover:bg-slate-900"
          >
            <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <Calendar className="w-5 h-5" />
            </div>
            <p className="text-sm font-bold text-amber-400">Portal Admin</p>
            <p className="mt-0.5 text-xs text-slate-400">Rute, jadwal &amp; tarif</p>
          </Link>
        )}
      </section>

      {/* 4. RUTE POPULER & TARIF TERBAIK */}
      {rutePopuler.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-white sm:text-xl">
                Rute Favorit &amp; Tarif Mulai Dari
              </h2>
              <p className="text-xs text-slate-400 sm:text-sm">
                Klik rute untuk langsung melihat seluruh jadwal keberangkatan yang tersedia.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {rutePopuler.map((r) => (
              <Link
                key={r.ruteId}
                href={`/jadwal?asalId=${r.asal.id}&tujuanId=${r.tujuan.id}`}
                className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 transition hover:border-amber-500/60 hover:bg-slate-900 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between text-xs font-mono font-bold text-amber-400">
                    <span>
                      {r.asal.kodeStasiun} {'\u2192'} {r.tujuan.kodeStasiun}
                    </span>
                    <span className="text-slate-400 font-sans font-semibold">
                      {r.jumlahJadwal} Jadwal
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-bold text-white">
                    {r.asal.namaStasiun} {'\u2013'} {r.tujuan.namaStasiun}
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Jarak tempuh {r.jarakKm} km
                  </p>
                </div>

                <div className="flex items-center justify-between border-t border-slate-800 pt-2.5">
                  <div>
                    <span className="block text-[10px] uppercase text-slate-500 font-bold">
                      Mulai dari
                    </span>
                    <span className="text-sm font-extrabold text-emerald-400">
                      {r.hargaTermurah > 0 ? formatRupiah(r.hargaTermurah) : 'Cek Tarif'}
                    </span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 5. JADWAL KEBERANGKATAN TERSEDIA (FITUR WAJIB BERANDA) */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-white sm:text-xl">
              Jadwal Keberangkatan Tersedia
            </h2>
            <p className="text-xs text-slate-400 sm:text-sm">
              Pilih kelas layanan untuk langsung menuju pemilihan nomor kursi pada denah gerbong.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['SEMUA', 'EKSEKUTIF', 'BISNIS', 'EKONOMI'] as const).map((kls) => (
              <button
                key={kls}
                type="button"
                onClick={() => setFilterKelasBeranda(kls)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  filterKelasBeranda === kls
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-900 border border-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                {kls}
              </button>
            ))}
            <Link
              href="/jadwal"
              className="ml-1 text-xs sm:text-sm font-semibold text-amber-400 transition hover:text-amber-300"
            >
              Semua Jadwal {'\u2192'}
            </Link>
          </div>
        </div>

        {loadingJadwal ? (
          <div className="grid grid-cols-1 gap-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-36 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60"
              />
            ))}
          </div>
        ) : errorMsg ? (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 text-center space-y-2">
            <AlertCircle className="w-6 h-6 text-rose-400 mx-auto" />
            <p className="text-sm text-rose-300">{errorMsg}</p>
            <button
              type="button"
              onClick={() => fetchJadwal(tanggal)}
              className="mt-2 rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              Muat Ulang
            </button>
          </div>
        ) : filteredJadwalBeranda.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center">
            <p className="text-sm text-slate-300">
              Belum ada jadwal keberangkatan yang tersedia untuk filter ini.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredJadwalBeranda.map((item) => {
              const kelasList = extractKelasList(item);
              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 transition hover:border-slate-700 sm:p-6"
                >
                  <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-white sm:text-lg">
                          {item.kereta.namaKereta}
                        </h3>
                        <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-bold text-amber-400 font-mono">
                          {item.kereta.kodeKereta}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">
                        Jarak Tempuh: {Number(item.rute.jarakKm)} km {'\u2022'} Estimasi Durasi:{' '}
                        {hitungDurasi(item.waktuBerangkat, item.waktuTiba)}
                      </p>
                    </div>

                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/80 p-3 sm:gap-5 sm:px-5">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white sm:text-base">
                          {formatJamWib(item.waktuBerangkat)}
                        </p>
                        <p className="truncate text-xs font-semibold text-amber-400">
                          {item.rute.stasiunAsal.namaStasiun} ({item.rute.stasiunAsal.kodeStasiun})
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {formatTanggalId(item.waktuBerangkat)}
                        </p>
                      </div>

                      <div className="text-center text-slate-500 font-bold">{'\u2192'}</div>

                      <div className="min-w-0 text-right">
                        <p className="text-sm font-bold text-white sm:text-base">
                          {formatJamWib(item.waktuTiba)}
                        </p>
                        <p className="truncate text-xs font-semibold text-emerald-400">
                          {item.rute.stasiunTujuan.namaStasiun} ({item.rute.stasiunTujuan.kodeStasiun})
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {formatTanggalId(item.waktuTiba)}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {kelasList.map((k) => (
                      <div
                        key={k.kelas}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
                      >
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            {k.kelas}
                          </p>
                          <p className="text-base font-extrabold text-amber-400">
                            {formatRupiah(k.harga)}
                          </p>
                          <p
                            className={`text-xs font-medium ${
                              k.sisaKursi === 0
                                ? 'text-rose-400'
                                : k.sisaKursi <= 5
                                  ? 'text-amber-400'
                                  : 'text-emerald-400'
                            }`}
                          >
                            {k.sisaKursi === 0
                              ? 'Habis'
                              : k.sisaKursi <= 5
                                ? `Hampir habis (${k.sisaKursi} kursi)`
                                : `Tersedia ${k.sisaKursi} kursi`}
                          </p>
                        </div>

                        <Link
                          href={
                            k.sisaKursi > 0
                              ? `/pesan?jadwalId=${item.id}&kelas=${k.kelas}`
                              : '#'
                          }
                          aria-disabled={k.sisaKursi <= 0}
                          className={`flex min-h-[40px] items-center justify-center rounded-xl px-4 py-2 text-xs font-bold transition ${
                            k.sisaKursi > 0
                              ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                              : 'pointer-events-none bg-slate-800 text-slate-500'
                          }`}
                        >
                          {k.sisaKursi > 0 ? 'Pesan Tiket' : 'Penuh'}
                        </Link>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 6. INFORMASI STANDAR LAYANAN KERETA API */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 flex items-start gap-3">
          <div className="rounded-xl bg-amber-500/15 p-2.5 text-amber-400 shrink-0">
            <QrCode className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">E-Boarding Gate Digital</h3>
            <p className="mt-1 text-xs text-slate-400 leading-relaxed">
              Siapkan kode booking e-tiket dan KTP/Paspor asli minimal 30 menit sebelum keberangkatan.
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 flex items-start gap-3">
          <div className="rounded-xl bg-emerald-500/15 p-2.5 text-emerald-400 shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Kunci Kursi 15 Menit</h3>
            <p className="mt-1 text-xs text-slate-400 leading-relaxed">
              Kursi terkunci otomatis untuk menghindari penjualan ganda dan dibatalkan bila melewati batas bayar.
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 flex items-start gap-3">
          <div className="rounded-xl bg-blue-500/15 p-2.5 text-blue-400 shrink-0">
            <Luggage className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Ketentuan Bagasi 20 kg</h3>
            <p className="mt-1 text-xs text-slate-400 leading-relaxed">
              Setiap penumpang berhak membawa bagasi kabin tanpa biaya tambahan hingga maksimal 20 kg.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center py-20 text-sm text-slate-400">
            Memuat beranda Railink...
          </div>
        }
      >
        <HomeContent />
      </Suspense>
    </div>
  );
}