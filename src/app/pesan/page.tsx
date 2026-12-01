'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Train,
  Clock,
  Users,
  AlertCircle,
  Armchair,
  ArrowRight,
  Trash2,
  Sparkles,
  ShieldCheck,
} from 'lucide-react';

interface KursiItem {
  id: string;
  nomorKursi: string;
  isBooked?: boolean;
  terisi?: boolean;
}

interface GerbongItem {
  id: string;
  namaGerbong: string;
  nomorGerbong: number;
  kelas: 'EKSEKUTIF' | 'BISNIS' | 'EKONOMI';
  kursi: KursiItem[];
}

interface TarifItem {
  kelas: string;
  harga: number | string;
}

interface JadwalDetail {
  id: string;
  waktuBerangkat: string;
  waktuTiba: string;
  kereta: {
    namaKereta: string;
    kodeKereta: string;
  };
  rute: {
    stasiunAsal: { namaStasiun: string; kodeStasiun: string };
    stasiunTujuan: { namaStasiun: string; kodeStasiun: string };
    tarif?: TarifItem[];
  };
  tarif?: TarifItem[];
  hargaPerKelas?: Record<string, number>;
}

interface PassengerForm {
  kursiId: string;
  labelKursi: string;
  penumpangNama: string;
  penumpangIdentitas: string;
}

function formatRupiah(nominal: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(nominal);
}

function formatWibTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

function formatWibDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function PesanContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const jadwalId = searchParams.get('jadwalId') || '';
  const initialKelas = (searchParams.get('kelas') || 'EKSEKUTIF') as
    | 'EKSEKUTIF'
    | 'BISNIS'
    | 'EKONOMI';
  const targetPenumpang = Math.min(
    4,
    Math.max(1, Number(searchParams.get('penumpang')) || 1)
  );

  const [jadwal, setJadwal] = useState<JadwalDetail | null>(null);
  const [gerbongList, setGerbongList] = useState<GerbongItem[]>([]);
  const [tarifMap, setTarifMap] = useState<Record<string, number>>({});
  const [selectedKelas, setSelectedKelas] = useState(initialKelas);
  const [activeGerbongId, setActiveGerbongId] = useState<string>('');
  const [passengers, setPassengers] = useState<PassengerForm[]>([]);
  const [isLoggedIn, setIsLoggedIn] = useState<boolean | null>(null);
  const [accountName, setAccountName] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const initialSelectionDone = useRef(false);

  useEffect(() => {
    const checkSession = async () => {
      try {
        const res = await fetch('/api/auth/me', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          const user = data?.user ?? (data?.id ? data : null);
          setIsLoggedIn(Boolean(user));
          if (user?.nama) {
            setAccountName(String(user.nama));
          }
        } else {
          setIsLoggedIn(false);
        }
      } catch {
        setIsLoggedIn(false);
      }
    };
    checkSession();
  }, []);

  const loadKursi = useCallback(
    async (silent = false) => {
      if (!jadwalId) {
        setLoading(false);
        setErrorMsg('Parameter jadwal perjalanan tidak ditemukan.');
        return;
      }

      if (!silent) {
        setLoading(true);
        setErrorMsg(null);
      }

      try {
        const res = await fetch(
          `/api/kursi?jadwalId=${encodeURIComponent(jadwalId)}`,
          { cache: 'no-store' }
        );
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json?.error || 'Gagal memuat data kursi.');
        }

        const payload = json?.data ?? json;
        const gList: GerbongItem[] =
          payload?.gerbong ?? payload?.gerbongList ?? [];
        const jDetail: JadwalDetail | null = payload?.jadwal ?? null;

        setJadwal(jDetail);
        setGerbongList(gList);

        const collectedTarif: Record<string, number> = {};
        const applyTarifArray = (arr?: TarifItem[]) => {
          if (!Array.isArray(arr)) return;
          for (const t of arr) {
            if (t?.kelas && Number(t.harga) > 0) {
              collectedTarif[t.kelas] = Number(t.harga);
            }
          }
        };

        applyTarifArray(payload?.tarif);
        applyTarifArray(jDetail?.tarif);
        applyTarifArray(jDetail?.rute?.tarif);

        if (payload?.hargaPerKelas) {
          Object.entries(payload.hargaPerKelas as Record<string, number>).forEach(
            ([k, v]) => {
              if (Number(v) > 0) collectedTarif[k] = Number(v);
            }
          );
        }
        if (jDetail?.hargaPerKelas) {
          Object.entries(jDetail.hargaPerKelas).forEach(([k, v]) => {
            if (Number(v) > 0) collectedTarif[k] = Number(v);
          });
        }

        if (Object.keys(collectedTarif).length === 0) {
          try {
            const jadwalRes = await fetch('/api/jadwal', { cache: 'no-store' });
            if (jadwalRes.ok) {
              const jadwalJson = await jadwalRes.json();
              const list = Array.isArray(jadwalJson)
                ? jadwalJson
                : (jadwalJson?.data ?? []);
              const foundJadwal = list.find(
                (item: { id: string }) => item.id === jadwalId
              );
              if (foundJadwal) {
                applyTarifArray(foundJadwal.kelasTersedia);
                applyTarifArray(foundJadwal.tarif);
                applyTarifArray(foundJadwal.rute?.tarif);
              }
            }
          } catch {
            // Abaikan jika fallback gagal
          }
        }

        setTarifMap(collectedTarif);

        if (!initialSelectionDone.current && gList.length > 0) {
          const firstMatching =
            gList.find((g) => g.kelas === initialKelas) ?? gList[0];
          if (firstMatching) {
            setSelectedKelas(firstMatching.kelas);
            setActiveGerbongId(firstMatching.id);
          }
          initialSelectionDone.current = true;
        }
      } catch (err) {
        if (!silent) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Gagal memuat layout kursi.'
          );
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [jadwalId, initialKelas]
  );

  useEffect(() => {
    initialSelectionDone.current = false;
    loadKursi(false);
  }, [loadKursi]);

  const gerbongFiltered = useMemo(
    () => gerbongList.filter((g) => g.kelas === selectedKelas),
    [gerbongList, selectedKelas]
  );

  const activeGerbong = useMemo(
    () =>
      gerbongFiltered.find((g) => g.id === activeGerbongId) ??
      gerbongFiltered[0] ??
      null,
    [gerbongFiltered, activeGerbongId]
  );

  const { seatRows, extraSeats } = useMemo(() => {
    if (!activeGerbong) {
      return {
        seatRows: [] as {
          rowNum: number;
          seats: Partial<Record<'A' | 'B' | 'C' | 'D', KursiItem>>;
        }[],
        extraSeats: [] as KursiItem[],
      };
    }

    const rowMap = new Map<
      number,
      Partial<Record<'A' | 'B' | 'C' | 'D', KursiItem>>
    >();
    const extras: KursiItem[] = [];

    for (const k of activeGerbong.kursi) {
      const match = /^(\d+)([A-D])$/i.exec(k.nomorKursi.trim());
      if (!match) {
        extras.push(k);
        continue;
      }
      const rowNum = Number(match[1]);
      const col = match[2].toUpperCase() as 'A' | 'B' | 'C' | 'D';
      if (!rowMap.has(rowNum)) {
        rowMap.set(rowNum, {});
      }
      rowMap.get(rowNum)![col] = k;
    }

    const sortedRows = Array.from(rowMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([rowNum, seats]) => ({ rowNum, seats }));

    return { seatRows: sortedRows, extraSeats: extras };
  }, [activeGerbong]);

  const availableClasses = useMemo(() => {
    const set = new Set(gerbongList.map((g) => g.kelas));
    return Array.from(set);
  }, [gerbongList]);

  const hargaSatuan = useMemo(() => {
    return tarifMap[selectedKelas] ?? 0;
  }, [tarifMap, selectedKelas]);

  const toggleSeat = (kursi: KursiItem, gerbong: GerbongItem) => {
    const booked = Boolean(kursi.isBooked ?? kursi.terisi);
    if (booked) return;

    const alreadySelected = passengers.some((p) => p.kursiId === kursi.id);
    if (!alreadySelected && passengers.length >= 4) {
      setErrorMsg('Maksimal 4 kursi/penumpang dalam 1 kali pemesanan.');
      return;
    }

    setErrorMsg(null);
    setPassengers((prev) => {
      const exists = prev.find((p) => p.kursiId === kursi.id);
      if (exists) {
        return prev.filter((p) => p.kursiId !== kursi.id);
      }
      const defaultName = prev.length === 0 && accountName ? accountName : '';
      return [
        ...prev,
        {
          kursiId: kursi.id,
          labelKursi: `${gerbong.namaGerbong} \u2022 ${kursi.nomorKursi}`,
          penumpangNama: defaultName,
          penumpangIdentitas: '',
        },
      ];
    });
  };

  const handleAutoSelectSeats = () => {
    setErrorMsg(null);
    const orderedGerbong = activeGerbong
      ? [activeGerbong, ...gerbongFiltered.filter((g) => g.id !== activeGerbong.id)]
      : gerbongFiltered;

    const selectedIds = new Set(passengers.map((p) => p.kursiId));
    const additions: PassengerForm[] = [];

    for (const g of orderedGerbong) {
      for (const k of g.kursi) {
        if (passengers.length + additions.length >= targetPenumpang) break;
        const booked = Boolean(k.isBooked ?? k.terisi);
        if (booked || selectedIds.has(k.id)) continue;

        selectedIds.add(k.id);
        const isFirst = passengers.length === 0 && additions.length === 0;
        additions.push({
          kursiId: k.id,
          labelKursi: `${g.namaGerbong} \u2022 ${k.nomorKursi}`,
          penumpangNama: isFirst && accountName ? accountName : '',
          penumpangIdentitas: '',
        });
      }
      if (passengers.length + additions.length >= targetPenumpang) break;
    }

    if (additions.length === 0) {
      setErrorMsg('Tidak ada kursi kosong tambahan pada kelas ini.');
      return;
    }

    setPassengers((prev) => [...prev, ...additions]);
  };

  const updatePassengerField = (
    kursiId: string,
    field: 'penumpangNama' | 'penumpangIdentitas',
    value: string
  ) => {
    setPassengers((prev) =>
      prev.map((p) => (p.kursiId === kursiId ? { ...p, [field]: value } : p))
    );
  };

  const handleKelasChange = (kelas: 'EKSEKUTIF' | 'BISNIS' | 'EKONOMI') => {
    setSelectedKelas(kelas);
    setPassengers([]);
    setErrorMsg(null);
    const match = gerbongList.find((g) => g.kelas === kelas);
    if (match) setActiveGerbongId(match.id);
  };

  const loginRedirectUrl = `/login?redirect=${encodeURIComponent(
    `/pesan?jadwalId=${jadwalId}&kelas=${selectedKelas}&penumpang=${targetPenumpang}`
  )}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (isLoggedIn === false) {
      setErrorMsg(
        'Silakan masuk ke akun Anda terlebih dahulu sebelum melanjutkan ke pembayaran.'
      );
      return;
    }

    if (passengers.length === 0) {
      setErrorMsg('Silakan pilih minimal 1 kursi terlebih dahulu.');
      return;
    }

    for (const p of passengers) {
      if (p.penumpangNama.trim().length < 3) {
        setErrorMsg(`Nama penumpang minimal 3 huruf untuk kursi ${p.labelKursi}.`);
        return;
      }
      if (p.penumpangIdentitas.trim().length < 10) {
        setErrorMsg(
          `NIK / No. Identitas minimal 10 karakter untuk kursi ${p.labelKursi}.`
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/pemesanan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jadwalId,
          kelas: selectedKelas,
          penumpang: passengers.map((p) => ({
            kursiId: p.kursiId,
            nama: p.penumpangNama.trim(),
            identitas: p.penumpangIdentitas.trim(),
          })),
        }),
      });

      const json = await res.json();
      if (res.status === 401) {
        setIsLoggedIn(false);
        setErrorMsg(
          'Sesi login belum aktif. Silakan masuk terlebih dahulu untuk melanjutkan pemesanan.'
        );
        return;
      }
      if (!res.ok) {
        if (res.status === 409) {
          loadKursi(true);
        }
        const detailErr =
          json?.error ||
          json?.message ||
          'Gagal membuat pemesanan tiket. Periksa kembali data Anda.';
        throw new Error(detailErr);
      }

      const kodeBooking =
        json?.data?.kodeBooking ?? json?.kodeBooking ?? json?.booking?.kodeBooking;
      if (!kodeBooking) {
        throw new Error('Kode booking tidak dikembalikan oleh server.');
      }

      router.push(`/pembayaran?kode=${encodeURIComponent(kodeBooking)}`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Terjadi kesalahan saat memesan.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 text-center text-sm text-slate-400">
        Memuat layout gerbong dan ketersediaan kursi...
      </div>
    );
  }

  if (!jadwal) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12 text-center">
        <p className="text-sm text-rose-400">
          {errorMsg || 'Data jadwal tidak ditemukan.'}
        </p>
        <Link
          href="/jadwal"
          className="mt-4 inline-block rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950"
        >
          Kembali ke Cari Jadwal
        </Link>
      </div>
    );
  }

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-4 py-6 sm:px-6 sm:py-8">
      {/* Booking Stepper 4 Tahap ala Access by KAI */}
      <div className="grid grid-cols-4 gap-2 rounded-2xl border border-slate-800 bg-slate-900/70 p-3 text-[11px] font-bold sm:text-xs">
        <div className="flex items-center justify-center rounded-xl bg-emerald-500/15 px-2 py-2 text-emerald-400">
          <span>1. Pilih Kereta</span>
        </div>
        <div className="flex items-center justify-center rounded-xl bg-amber-500 px-2 py-2 text-slate-950">
          <span>2. Data &amp; Kursi</span>
        </div>
        <div className="flex items-center justify-center rounded-xl bg-slate-950/80 px-2 py-2 text-slate-400">
          <span>3. Pembayaran</span>
        </div>
        <div className="flex items-center justify-center rounded-xl bg-slate-950/80 px-2 py-2 text-slate-400">
          <span>4. E-Tiket</span>
        </div>
      </div>

      {/* Header Ringkasan Jadwal */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
                <Train className="h-4 w-4" />
              </span>
              <h1 className="text-xl font-extrabold text-white sm:text-2xl">
                {jadwal.kereta.namaKereta}
              </h1>
              <span className="rounded-md bg-amber-500/15 px-2.5 py-0.5 font-mono text-xs font-bold text-amber-400">
                {jadwal.kereta.kodeKereta}
              </span>
            </div>
            <p className="text-sm font-medium text-slate-200">
              {jadwal.rute.stasiunAsal.namaStasiun} ({jadwal.rute.stasiunAsal.kodeStasiun}){' '}
              {'\u2192'} {jadwal.rute.stasiunTujuan.namaStasiun} (
              {jadwal.rute.stasiunTujuan.kodeStasiun})
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-amber-400" />
                {formatWibDate(jadwal.waktuBerangkat)} {'\u2022'}{' '}
                {formatWibTime(jadwal.waktuBerangkat)} {'\u2013'}{' '}
                {formatWibTime(jadwal.waktuTiba)} WIB
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-400">
                <ShieldCheck className="h-3.5 w-3.5" />
                Kunci Kursi Otomatis 15 Menit
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-2.5 sm:text-right">
            <p className="text-xs text-slate-400">Tarif {selectedKelas}</p>
            <p className="text-lg font-extrabold text-amber-400">
              {hargaSatuan > 0 ? formatRupiah(hargaSatuan) : 'Sesuai Tarif Rute'}{' '}
              {hargaSatuan > 0 && (
                <span className="text-xs font-normal text-slate-400">/ kursi</span>
              )}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Panel Kiri: Pilih Kelas, Gerbong & Kursi */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-white sm:text-lg">
              <Armchair className="h-4 w-4 text-amber-400" />
              <span>1. Pilih Kelas &amp; Kursi</span>
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {passengers.length < targetPenumpang && gerbongFiltered.length > 0 && (
                <button
                  type="button"
                  onClick={handleAutoSelectSeats}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-300 transition hover:bg-amber-500/25"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>Pilih Cepat ({targetPenumpang} Kursi)</span>
                </button>
              )}
              <span className="rounded-lg bg-slate-950 px-2.5 py-1 text-[11px] font-semibold text-amber-300">
                Terpilih: {passengers.length} / {targetPenumpang > 1 ? `${targetPenumpang} target` : '4 maks'}
              </span>
            </div>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Ketuk 1 sampai 4 kursi untuk menambah penumpang otomatis (1 kursi = 1 penumpang).
          </p>

          {/* Tabs Kelas */}
          <div className="mt-3 flex flex-wrap gap-2">
            {availableClasses.map((kls) => (
              <button
                key={kls}
                type="button"
                onClick={() => handleKelasChange(kls)}
                className={`min-h-[40px] cursor-pointer rounded-xl px-4 py-2 text-xs font-bold transition ${
                  selectedKelas === kls
                    ? 'bg-amber-500 text-slate-950'
                    : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {kls}
              </button>
            ))}
          </div>

          {/* Tabs Gerbong */}
          <div className="mt-4 flex gap-2 overflow-x-auto pb-2">
            {gerbongFiltered.map((g) => {
              const sisaKursi = g.kursi.filter(
                (k) => !(k.isBooked ?? k.terisi)
              ).length;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setActiveGerbongId(g.id)}
                  className={`shrink-0 cursor-pointer rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                    activeGerbong?.id === g.id
                      ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                      : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
                  }`}
                >
                  {g.namaGerbong} ({sisaKursi} kosong)
                </button>
              );
            })}
          </div>

          {/* Legend */}
          <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="h-3.5 w-3.5 rounded border border-slate-700 bg-slate-950" />
              Tersedia
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-3.5 w-3.5 rounded bg-amber-500" />
              Dipilih
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-3.5 w-3.5 rounded bg-slate-800 opacity-50" />
              Terisi
            </span>
          </div>

          {/* Grid Kursi Responsif Layout Kereta 2-2 dengan Lorong */}
          {activeGerbong && (
            <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-950 p-3 sm:p-5">
              <div className="mb-3 flex items-center justify-between text-[11px] font-medium text-slate-500">
                <span>Jendela Kiri</span>
                <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                  Arah Lokomotif {'\u2191'}
                </span>
                <span>Jendela Kanan</span>
              </div>

              <div className="mb-2 grid grid-cols-[1fr_1fr_32px_1fr_1fr] items-center gap-2 text-center text-[11px] font-bold text-slate-500">
                <span>A</span>
                <span>B</span>
                <span className="text-[10px] font-normal">Lorong</span>
                <span>C</span>
                <span>D</span>
              </div>

              <div className="space-y-2">
                {seatRows.map((row) => (
                  <div
                    key={row.rowNum}
                    className="grid grid-cols-[1fr_1fr_32px_1fr_1fr] items-center gap-2"
                  >
                    {(['A', 'B'] as const).map((col) => {
                      const kursi = row.seats[col];
                      if (!kursi) {
                        return <div key={col} className="min-h-[42px]" />;
                      }
                      const booked = Boolean(kursi.isBooked ?? kursi.terisi);
                      const selected = passengers.some(
                        (p) => p.kursiId === kursi.id
                      );
                      return (
                        <button
                          key={kursi.id}
                          type="button"
                          disabled={booked}
                          onClick={() => toggleSeat(kursi, activeGerbong)}
                          className={`flex min-h-[42px] items-center justify-center rounded-xl border text-xs font-bold transition ${
                            booked
                              ? 'cursor-not-allowed border-slate-800 bg-slate-900/50 text-slate-600 line-through'
                              : selected
                                ? 'cursor-pointer border-amber-400 bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                                : 'cursor-pointer border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-500/60'
                          }`}
                        >
                          {kursi.nomorKursi}
                        </button>
                      );
                    })}

                    <div className="flex items-center justify-center font-mono text-[11px] text-slate-500">
                      {row.rowNum}
                    </div>

                    {(['C', 'D'] as const).map((col) => {
                      const kursi = row.seats[col];
                      if (!kursi) {
                        return <div key={col} className="min-h-[42px]" />;
                      }
                      const booked = Boolean(kursi.isBooked ?? kursi.terisi);
                      const selected = passengers.some(
                        (p) => p.kursiId === kursi.id
                      );
                      return (
                        <button
                          key={kursi.id}
                          type="button"
                          disabled={booked}
                          onClick={() => toggleSeat(kursi, activeGerbong)}
                          className={`flex min-h-[42px] items-center justify-center rounded-xl border text-xs font-bold transition ${
                            booked
                              ? 'cursor-not-allowed border-slate-800 bg-slate-900/50 text-slate-600 line-through'
                              : selected
                                ? 'cursor-pointer border-amber-400 bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                                : 'cursor-pointer border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-500/60'
                          }`}
                        >
                          {kursi.nomorKursi}
                        </button>
                      );
                    })}
                  </div>
                ))}

                {extraSeats.length > 0 && (
                  <div className="grid grid-cols-4 gap-2 pt-2">
                    {extraSeats.map((kursi) => {
                      const booked = Boolean(kursi.isBooked ?? kursi.terisi);
                      const selected = passengers.some(
                        (p) => p.kursiId === kursi.id
                      );
                      return (
                        <button
                          key={kursi.id}
                          type="button"
                          disabled={booked}
                          onClick={() => toggleSeat(kursi, activeGerbong)}
                          className={`flex min-h-[42px] items-center justify-center rounded-xl border text-xs font-bold transition ${
                            booked
                              ? 'cursor-not-allowed border-slate-800 bg-slate-900/50 text-slate-600 line-through'
                              : selected
                                ? 'cursor-pointer border-amber-400 bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                                : 'cursor-pointer border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-500/60'
                          }`}
                        >
                          {kursi.nomorKursi}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Panel Kanan: Form Data Penumpang & Total */}
        <form
          onSubmit={handleSubmit}
          className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:p-6 lg:col-span-5"
        >
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-white sm:text-lg">
              <Users className="h-4 w-4 text-amber-400" />
              <span>2. Data Penumpang ({passengers.length}/4)</span>
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Isi nama lengkap dan NIK sesuai KTP/Paspor asli untuk verifikasi petugas saat boarding.
            </p>

            {isLoggedIn === false && (
              <div className="mt-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-200">
                <p className="font-semibold">Anda belum login ke akun penumpang.</p>
                <p className="mt-1 text-amber-300/90">
                  Masuk terlebih dahulu agar tiket tersimpan ke akun dan riwayat Anda.
                </p>
                <Link
                  href={loginRedirectUrl}
                  className="mt-2.5 inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  <span>Masuk Sekarang</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}

            {passengers.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
                Ketuk kursi yang tersedia atau tekan &ldquo;Pilih Cepat&rdquo; di sebelah kiri.
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {passengers.map((p, idx) => (
                  <div
                    key={p.kursiId}
                    className="rounded-xl border border-slate-800 bg-slate-950 p-3.5"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-bold text-amber-400">
                        Penumpang {idx + 1} {'\u2022'} {p.labelKursi}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPassengers((prev) =>
                            prev.filter((item) => item.kursiId !== p.kursiId)
                          )
                        }
                        className="inline-flex cursor-pointer items-center gap-1 text-xs text-rose-400 hover:underline"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Hapus</span>
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      <input
                        type="text"
                        required
                        placeholder="Nama Lengkap sesuai KTP"
                        value={p.penumpangNama}
                        onChange={(e) =>
                          updatePassengerField(
                            p.kursiId,
                            'penumpangNama',
                            e.target.value
                          )
                        }
                        className="min-h-[42px] w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-base text-white placeholder-slate-500 outline-none focus:border-amber-500 sm:text-sm"
                      />
                      <input
                        type="text"
                        required
                        placeholder="NIK 16 Digit / No. Paspor (min. 10 karakter)"
                        value={p.penumpangIdentitas}
                        onChange={(e) =>
                          updatePassengerField(
                            p.kursiId,
                            'penumpangIdentitas',
                            e.target.value
                          )
                        }
                        className="min-h-[42px] w-full rounded-lg border border-slate-700 bg-slate-900 px-3 font-mono text-base text-white placeholder-slate-500 outline-none focus:border-amber-500 sm:text-sm"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-6 border-t border-slate-800 pt-4">
            {hargaSatuan > 0 && passengers.length > 0 && (
              <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
                <span>
                  {passengers.length} Kursi {'\u00D7'} {formatRupiah(hargaSatuan)}
                </span>
                <span className="font-mono text-slate-200">
                  {formatRupiah(hargaSatuan * passengers.length)}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-400">
                Total ({passengers.length} tiket)
              </span>
              <span className="font-mono text-xl font-extrabold text-amber-400">
                {hargaSatuan > 0
                  ? formatRupiah(hargaSatuan * passengers.length)
                  : 'Dihitung saat checkout'}
              </span>
            </div>

            {errorMsg && (
              <div className="mt-3 flex flex-col gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>{errorMsg}</span>
                </div>
                {isLoggedIn === false && (
                  <Link
                    href={loginRedirectUrl}
                    className="w-fit rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950"
                  >
                    Masuk ke Akun
                  </Link>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || passengers.length === 0}
              className="mt-4 flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
            >
              <span>{submitting ? 'Menyimpan Pesanan...' : 'Lanjut ke Pembayaran'}</span>
              {!submitting && <ArrowRight className="h-4 w-4" />}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}

export default function PesanPage() {
  return (
    <div className="min-h-[calc(100vh-5rem)] bg-slate-950 text-slate-100">
      <Suspense
        fallback={
          <div className="flex items-center justify-center py-20 text-sm text-slate-400">
            Menyiapkan halaman pemesanan...
          </div>
        }
      >
        <PesanContent />
      </Suspense>
    </div>
  );
}