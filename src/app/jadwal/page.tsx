'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeftRight,
  Clock,
  Search,
  Train,
  Users,
  AlertCircle,
  CheckCircle2,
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

const FASILITAS_KELAS: Record<'EKSEKUTIF' | 'BISNIS' | 'EKONOMI', string> = {
  EKSEKUTIF: 'Reclining Seat 2-2 \u2022 Stopkontak \u2022 Bagasi 20 kg',
  BISNIS: 'Kursi 2-2 AC \u2022 Ruang Kaki Lega \u2022 Bagasi 20 kg',
  EKONOMI: 'Kursi 2-2 Hemat \u2022 AC \u2022 Bagasi 20 kg',
};

function formatRupiah(nominal: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(nominal);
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

function getJamWibHour(iso: string) {
  const jamStr = new Date(iso).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  });
  return Number(jamStr) || 0;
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

function JadwalContent() {
  const searchParams = useSearchParams();
  const initialPenumpang = Math.min(4, Math.max(1, Number(searchParams.get('penumpang')) || 1));

  const [stasiunList, setStasiunList] = useState<StasiunItem[]>([]);
  const [jadwalList, setJadwalList] = useState<JadwalItem[]>([]);
  const [asalId, setAsalId] = useState(searchParams.get('asalId') || '');
  const [tujuanId, setTujuanId] = useState(searchParams.get('tujuanId') || '');
  const [tanggal, setTanggal] = useState(searchParams.get('tanggal') || '');
  const [jumlahPenumpang, setJumlahPenumpang] = useState<number>(initialPenumpang);
  const [searchKereta, setSearchKereta] = useState('');
  const [kelasFilter, setKelasFilter] = useState<
    'SEMUA' | 'EKSEKUTIF' | 'BISNIS' | 'EKONOMI'
  >('SEMUA');
  const [waktuFilter, setWaktuFilter] = useState<'SEMUA' | 'PAGI' | 'SIANG' | 'MALAM'>('SEMUA');
  const [sortBy, setSortBy] = useState<'BERANGKAT' | 'TERMURAH'>('BERANGKAT');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [todayDate, setTodayDate] = useState('');
  const [tomorrowDate, setTomorrowDate] = useState('');
  const [dayAfterDate, setDayAfterDate] = useState('');

  useEffect(() => {
    const now = new Date();
    setTodayDate(now.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }));
    setTomorrowDate(
      new Date(now.getTime() + 86400000).toLocaleDateString('en-CA', {
        timeZone: 'Asia/Jakarta',
      })
    );
    setDayAfterDate(
      new Date(now.getTime() + 2 * 86400000).toLocaleDateString('en-CA', {
        timeZone: 'Asia/Jakarta',
      })
    );
  }, []);

  useEffect(() => {
    const loadStasiun = async () => {
      try {
        const res = await fetch('/api/stasiun', { cache: 'no-store' });
        const json = await res.json();
        setStasiunList(Array.isArray(json) ? json : (json?.data ?? []));
      } catch {
        setStasiunList([]);
      }
    };
    loadStasiun();
  }, []);

  const fetchJadwal = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      if (asalId) params.set('asalId', asalId);
      if (tujuanId) params.set('tujuanId', tujuanId);
      if (tanggal) params.set('tanggal', tanggal);

      const res = await fetch(
        `/api/jadwal${params.toString() ? `?${params.toString()}` : ''}`,
        { cache: 'no-store' }
      );
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || 'Gagal memuat jadwal kereta.');
      }
      setJadwalList(Array.isArray(json) ? json : (json?.data ?? []));
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Terjadi kesalahan saat memuat jadwal.'
      );
    } finally {
      setLoading(false);
    }
  }, [asalId, tujuanId, tanggal]);

  useEffect(() => {
    fetchJadwal();
  }, [fetchJadwal]);

  const handleSwapStations = () => {
    const temp = asalId;
    setAsalId(tujuanId);
    setTujuanId(temp);
  };

  const filteredJadwal = useMemo(() => {
    const q = searchKereta.trim().toLowerCase();
    const list = jadwalList.filter((item) => {
      if (q) {
        const matchKereta =
          item.kereta.namaKereta.toLowerCase().includes(q) ||
          item.kereta.kodeKereta.toLowerCase().includes(q) ||
          item.rute.stasiunAsal.namaStasiun.toLowerCase().includes(q) ||
          item.rute.stasiunTujuan.namaStasiun.toLowerCase().includes(q);
        if (!matchKereta) return false;
      }

      if (kelasFilter !== 'SEMUA') {
        const kelasList = extractKelasList(item);
        if (!kelasList.some((k) => k.kelas === kelasFilter)) {
          return false;
        }
      }

      if (waktuFilter !== 'SEMUA') {
        const jam = getJamWibHour(item.waktuBerangkat);
        if (waktuFilter === 'PAGI' && jam >= 12) return false;
        if (waktuFilter === 'SIANG' && (jam < 12 || jam >= 18)) return false;
        if (waktuFilter === 'MALAM' && jam < 18) return false;
      }

      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'TERMURAH') {
        const minA = Math.min(
          ...extractKelasList(a).map((k) => k.harga || Number.MAX_SAFE_INTEGER)
        );
        const minB = Math.min(
          ...extractKelasList(b).map((k) => k.harga || Number.MAX_SAFE_INTEGER)
        );
        return minA - minB;
      }
      return (
        new Date(a.waktuBerangkat).getTime() -
        new Date(b.waktuBerangkat).getTime()
      );
    });
  }, [jadwalList, searchKereta, kelasFilter, waktuFilter, sortBy]);

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchJadwal();
  };

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-4 py-6 sm:px-6 sm:py-8">
      {/* Booking Stepper ala Access by KAI */}
      <div className="grid grid-cols-4 gap-2 rounded-2xl border border-slate-800 bg-slate-900/70 p-3 text-[11px] font-bold sm:text-xs">
        <div className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-2 py-2 text-slate-950">
          <span>1. Pilih Kereta</span>
        </div>
        <div className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-950/80 px-2 py-2 text-slate-400">
          <span>2. Data &amp; Kursi</span>
        </div>
        <div className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-950/80 px-2 py-2 text-slate-400">
          <span>3. Pembayaran</span>
        </div>
        <div className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-950/80 px-2 py-2 text-slate-400">
          <span>4. E-Tiket</span>
        </div>
      </div>

      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold text-white sm:text-3xl">
            Jadwal &amp; Tarif Kereta Api
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Pilih jadwal perjalanan, bandingkan tarif per kelas, dan tentukan kursi untuk{' '}
            <strong className="text-amber-400">{jumlahPenumpang} penumpang</strong>.
          </p>
        </div>
      </div>

      {/* Filter Bar Responsif dengan Swap & Penumpang */}
      <form
        onSubmit={handleFilterSubmit}
        className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_auto_1fr_1fr_auto_auto] lg:items-end">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Stasiun Asal
            </label>
            <select
              value={asalId}
              onChange={(e) => setAsalId(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-white outline-none focus:border-amber-500"
            >
              <option value="">Semua Asal</option>
              {stasiunList.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.namaStasiun} ({st.kodeStasiun})
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-center lg:pb-0.5">
            <button
              type="button"
              onClick={handleSwapStations}
              title="Tukar Stasiun Asal & Tujuan"
              className="flex h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-950 text-amber-400 transition hover:border-amber-500/50 hover:bg-slate-800 lg:w-[44px]"
            >
              <ArrowLeftRight className="h-4 w-4" />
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
              className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-white outline-none focus:border-amber-500"
            >
              <option value="">Semua Tujuan</option>
              {stasiunList.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.namaStasiun} ({st.kodeStasiun})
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
                    className={`cursor-pointer rounded px-1.5 py-0.5 font-bold ${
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
                    className={`cursor-pointer rounded px-1.5 py-0.5 font-bold ${
                      tanggal === tomorrowDate
                        ? 'bg-amber-500/20 text-amber-400'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Besok
                  </button>
                )}
                {dayAfterDate && (
                  <button
                    type="button"
                    onClick={() => setTanggal(dayAfterDate)}
                    className={`cursor-pointer rounded px-1.5 py-0.5 font-bold ${
                      tanggal === dayAfterDate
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
              className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-white outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Penumpang
            </label>
            <div className="relative">
              <Users className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <select
                value={jumlahPenumpang}
                onChange={(e) => setJumlahPenumpang(Number(e.target.value))}
                className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-950 pl-9 pr-4 text-sm text-white outline-none focus:border-amber-500 lg:w-40"
              >
                <option value={1}>1 Penumpang</option>
                <option value={2}>2 Penumpang</option>
                <option value={3}>3 Penumpang</option>
                <option value={4}>4 Penumpang</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-amber-400 lg:w-auto"
          >
            <Search className="h-4 w-4" />
            <span>Terapkan</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-slate-800/80 pt-3 sm:grid-cols-2 lg:flex lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              placeholder="Cari nama kereta, kode KA, atau kota..."
              value={searchKereta}
              onChange={(e) => setSearchKereta(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-slate-950 pl-9 pr-3 text-xs text-white placeholder-slate-500 outline-none focus:border-amber-500 sm:text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {([
              { key: 'SEMUA', label: 'Semua Jam' },
              { key: 'PAGI', label: 'Pagi (<12:00)' },
              { key: 'SIANG', label: 'Siang (12-18)' },
              { key: 'MALAM', label: 'Malam (>18:00)' },
            ] as const).map((w) => (
              <button
                key={w.key}
                type="button"
                onClick={() => setWaktuFilter(w.key)}
                className={`cursor-pointer rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  waktuFilter === w.key
                    ? 'bg-sky-500 text-slate-950'
                    : 'border border-slate-800 bg-slate-950 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>
        </div>
      </form>

      {/* Filter Kelas & Urutan */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(['SEMUA', 'EKSEKUTIF', 'BISNIS', 'EKONOMI'] as const).map((kls) => (
            <button
              key={kls}
              type="button"
              onClick={() => setKelasFilter(kls)}
              className={`cursor-pointer rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                kelasFilter === kls
                  ? 'bg-amber-500 text-slate-950'
                  : 'border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {kls === 'SEMUA' ? 'Semua Kelas' : kls}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-400">Urutkan:</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'BERANGKAT' | 'TERMURAH')}
            className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-semibold text-white outline-none focus:border-amber-500"
          >
            <option value="BERANGKAT">Berangkat Paling Awal</option>
            <option value="TERMURAH">Tarif Termurah</option>
          </select>
        </div>
      </div>

      {/* Hasil Jadwal */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-40 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60"
            />
          ))}
        </div>
      ) : errorMsg ? (
        <div className="space-y-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center">
          <AlertCircle className="mx-auto h-6 w-6 text-rose-400" />
          <p className="text-sm text-rose-300">{errorMsg}</p>
        </div>
      ) : filteredJadwal.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center">
          <p className="text-sm font-medium text-slate-300">
            Tidak ada jadwal yang cocok dengan filter Anda.
          </p>
          <button
            type="button"
            onClick={() => {
              setAsalId('');
              setTujuanId('');
              setTanggal('');
              setSearchKereta('');
              setKelasFilter('SEMUA');
              setWaktuFilter('SEMUA');
            }}
            className="mt-4 cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
          >
            Reset Filter
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredJadwal.map((item) => {
            const kelasList = extractKelasList(item).filter(
              (k) => kelasFilter === 'SEMUA' || k.kelas === kelasFilter
            );
            return (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:p-6"
              >
                <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Train className="h-4 w-4 text-amber-400" />
                      <h2 className="text-lg font-bold text-white">
                        {item.kereta.namaKereta}
                      </h2>
                      <span className="rounded-md bg-amber-500/15 px-2.5 py-0.5 font-mono text-xs font-bold text-amber-400">
                        {item.kereta.kodeKereta}
                      </span>
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
                      <Clock className="h-3.5 w-3.5" />
                      <span>
                        Jarak Tempuh: {Number(item.rute.jarakKm)} km {'\u2022'} Estimasi Durasi:{' '}
                        {hitungDurasi(item.waktuBerangkat, item.waktuTiba)}
                      </span>
                    </p>
                  </div>

                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/80 p-3 sm:gap-6 sm:px-5">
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

                    <div className="font-bold text-slate-500">{'\u2192'}</div>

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
                  {kelasList.map((k) => {
                    const cukupUntukPenumpang = k.sisaKursi >= jumlahPenumpang;
                    const pesanHref = `/pesan?jadwalId=${item.id}&kelas=${k.kelas}&penumpang=${jumlahPenumpang}`;

                    return (
                      <div
                        key={k.kelas}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                {k.kelas}
                              </p>
                              {k.sisaKursi > 0 && k.sisaKursi <= 5 && (
                                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                                  Hampir habis
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-base font-extrabold text-amber-400">
                              {formatRupiah(k.harga)}
                            </p>
                            <p
                              className={`text-xs font-medium ${
                                k.sisaKursi <= 0
                                  ? 'text-rose-400'
                                  : !cukupUntukPenumpang
                                    ? 'text-amber-300'
                                    : 'text-emerald-400'
                              }`}
                            >
                              {k.sisaKursi <= 0
                                ? 'Habis'
                                : !cukupUntukPenumpang
                                  ? `Sisa ${k.sisaKursi} kursi (kurang dari ${jumlahPenumpang})`
                                  : `Sisa ${k.sisaKursi} kursi`}
                            </p>
                          </div>

                          <Link
                            href={cukupUntukPenumpang ? pesanHref : '#'}
                            aria-disabled={!cukupUntukPenumpang}
                            className={`flex min-h-[40px] shrink-0 items-center justify-center rounded-xl px-4 py-2 text-xs font-bold transition ${
                              cukupUntukPenumpang
                                ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                                : 'pointer-events-none bg-slate-800 text-slate-500'
                            }`}
                          >
                            {k.sisaKursi <= 0
                              ? 'Penuh'
                              : !cukupUntukPenumpang
                                ? 'Kursi Kurang'
                                : 'Pilih'}
                          </Link>
                        </div>

                        <p className="flex items-center gap-1 border-t border-slate-800/70 pt-2 text-[10px] text-slate-400">
                          <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                          <span>{FASILITAS_KELAS[k.kelas]}</span>
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}

export default function JadwalPage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center py-20 text-sm text-slate-400">
            Memuat jadwal kereta...
          </div>
        }
      >
        <JadwalContent />
      </Suspense>
    </div>
  );
}