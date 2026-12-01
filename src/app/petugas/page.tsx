'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ShieldCheck,
  Train,
  QrCode,
  Search,
  RefreshCw,
  CheckCircle2,
  Clock,
  Users,
  AlertCircle,
} from 'lucide-react';

interface PassengerTicket {
  id: string;
  jadwalId?: string;
  penumpangNama?: string;
  nama?: string;
  penumpangIdentitas?: string;
  identitas?: string;
  nik?: string;
  kodeBooking?: string;
  nomorKursi?: string;
  kursi?: string;
  kelas?: string;
  gerbong?: string;
  namaKereta?: string;
  kodeKereta?: string;
  waktuBerangkat?: string | null;
  rute?: string;
  statusTiket?: 'BOOKED' | 'BOARDED' | string;
}

interface AssignedTrip {
  id: string;
  kodeKereta: string;
  namaKereta: string;
  waktuBerangkat: string;
  rute: string;
  totalPenumpang: number;
  boardedCount: number;
}

function formatWib(iso?: string | null) {
  if (!iso) return '-';
  return (
    new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Jakarta',
    }) + ' WIB'
  );
}

export default function PortalPetugasPage() {
  const [tickets, setTickets] = useState<PassengerTicket[]>([]);
  const [assignedTrips, setAssignedTrips] = useState<AssignedTrip[]>([]);
  const [selectedJadwalId, setSelectedJadwalId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'BOOKED' | 'BOARDED'>('ALL');

  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [scanCode, setScanCode] = useState<string>('');
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [isValidatingCode, setIsValidatingCode] = useState<boolean>(false);

  const fetchTickets = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/petugas', { cache: 'no-store' });
      const json = await res.json();

      if (!res.ok || json.success === false) {
        throw new Error(json.error || 'Gagal memuat manifest penumpang.');
      }

      const list: PassengerTicket[] = Array.isArray(json.data)
        ? json.data
        : Array.isArray(json)
          ? json
          : [];

      setTickets(list);
      setAssignedTrips(Array.isArray(json.assignedTrips) ? json.assignedTrips : []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyambung ke server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  const handleCheckInTicket = async (ticket: PassengerTicket) => {
    if (!ticket.id) return;

    setProcessingId(ticket.id);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch('/api/petugas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: ticket.id }),
      });

      const json = await res.json();
      if (!res.ok || json.success === false) {
        throw new Error(json.error || 'Gagal check-in.');
      }

      setSuccessMsg(
        `Penumpang ${ticket.penumpangNama || ticket.nama || 'ini'} berhasil divalidasi Check-in (BOARDED).`
      );

      await fetchTickets();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses check-in.');
    } finally {
      setProcessingId(null);
    }
  };

  const handleValidateBookingCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = scanCode.trim().toUpperCase();
    if (!code) return;

    setIsValidatingCode(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch('/api/petugas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kodeBooking: code }),
      });

      const json = await res.json();
      if (!res.ok || json.success === false) {
        throw new Error(json.error || `Kode booking ${code} tidak valid.`);
      }

      setSuccessMsg(json.message || `Kode booking ${code} valid & berhasil check-in!`);
      setScanCode('');
      await fetchTickets();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memvalidasi tiket.');
    } finally {
      setIsValidatingCode(false);
    }
  };

  const tripFilteredTickets = useMemo(() => {
    return selectedJadwalId === 'ALL'
      ? tickets
      : tickets.filter((t) => t.jadwalId === selectedJadwalId);
  }, [tickets, selectedJadwalId]);

  const visibleTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tripFilteredTickets.filter((t) => {
      const matchStatus =
        filterStatus === 'ALL' ? true : t.statusTiket === filterStatus;
      const name = (t.penumpangNama || t.nama || '').toLowerCase();
      const nik = (t.penumpangIdentitas || t.nik || t.identitas || '').toLowerCase();
      const kode = (t.kodeBooking || '').toLowerCase();
      const matchQuery = !q || name.includes(q) || nik.includes(q) || kode.includes(q);
      return matchStatus && matchQuery;
    });
  }, [tripFilteredTickets, filterStatus, searchQuery]);

  const totalCount = tripFilteredTickets.length;
  const boardedCount = tripFilteredTickets.filter((t) => t.statusTiket === 'BOARDED').length;
  const unboardedCount = totalCount - boardedCount;
  const boardedPercent = totalCount > 0 ? Math.round((boardedCount / totalCount) * 100) : 0;

  const selectedTripInfo = assignedTrips.find((tr) => tr.id === selectedJadwalId) || null;

  return (
    <div className="min-h-screen bg-slate-950 p-4 text-slate-100 md:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {errorMsg && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-500/40 bg-rose-950/60 p-4 text-rose-200 shadow-lg">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="shrink-0 rounded-lg bg-rose-500/20 px-3 py-1 text-xs font-bold text-rose-200 hover:bg-rose-500/30 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        )}

        {successMsg && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-950/60 p-4 text-emerald-200 shadow-lg">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>{successMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setSuccessMsg(null)}
              className="shrink-0 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-xs font-bold text-emerald-200 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Header Portal Petugas */}
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl md:flex-row md:items-center md:p-7">
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" /> PETUGAS GATE STASIUN
              </span>
            </div>
            <h1 className="text-xl font-black tracking-tight text-white sm:text-2xl">
              Portal Validasi Boarding &amp; Manifest Perjalanan
            </h1>
            <p className="mt-1 text-xs text-slate-400 sm:text-sm">
              Pilih perjalanan kereta yang ditugaskan, periksa daftar penumpang lunas, dan validasi check-in keberangkatan.
            </p>
          </div>

          <button
            type="button"
            onClick={fetchTickets}
            disabled={loading}
            className="min-h-[42px] rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 text-xs font-bold text-slate-200 transition hover:border-amber-500/50 hover:text-white flex items-center justify-center gap-2 shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Memuat...' : 'Refresh Manifest'}</span>
          </button>
        </div>

        {/* Pilih Perjalanan yang Ditugaskan */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-3 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Train className="w-4 h-4 text-amber-400" />
              <span>Perjalanan Kereta yang Ditugaskan</span>
            </label>
            {selectedTripInfo && (
              <span className="text-xs font-semibold text-emerald-400">
                Jadwal: {formatWib(selectedTripInfo.waktuBerangkat)}
              </span>
            )}
          </div>

          <select
            value={selectedJadwalId}
            onChange={(e) => setSelectedJadwalId(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm font-semibold text-white focus:border-amber-500 focus:outline-none"
          >
            <option value="ALL">
              Semua Perjalanan Bertugas ({tickets.length} Penumpang Lunas)
            </option>
            {assignedTrips.map((tr) => (
              <option key={tr.id} value={tr.id}>
                {tr.kodeKereta} - {tr.namaKereta} | {tr.rute} | {formatWib(tr.waktuBerangkat)} ({tr.boardedCount}/{tr.totalPenumpang} Boarded)
              </option>
            ))}
          </select>
        </div>

        {/* Input / Scan Kode Booking */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl">
          <label className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
            <QrCode className="w-4 h-4 text-amber-400" />
            <span>Scan / Input Kode Booking E-Tiket</span>
          </label>
          <form onSubmit={handleValidateBookingCode} className="flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={scanCode}
              onChange={(e) => setScanCode(e.target.value.toUpperCase())}
              placeholder="CONTOH: RLK-I9RFW"
              className="min-h-[46px] flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 font-mono text-base uppercase tracking-wider text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none sm:text-sm"
            />
            <button
              type="submit"
              disabled={isValidatingCode || !scanCode.trim()}
              className="min-h-[46px] shrink-0 rounded-xl bg-amber-500 px-8 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 cursor-pointer"
            >
              {isValidatingCode ? 'Memvalidasi...' : 'Validasi Check-in'}
            </button>
          </form>
        </div>

        {/* Daftar Penumpang Perjalanan */}
        <div className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl md:p-6">
          <div className="flex flex-col justify-between gap-4 border-b border-slate-800 pb-4 lg:flex-row lg:items-center">
            <div>
              <h2 className="text-lg font-bold text-white">
                Manifest Penumpang Siap Boarding
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                {selectedTripInfo
                  ? `${selectedTripInfo.namaKereta} (${selectedTripInfo.kodeKereta}) ${'\u2022'} ${selectedTripInfo.rute}`
                  : 'Menampilkan seluruh manifest penumpang bertiket lunas.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-950 px-3 py-1 text-xs font-bold text-slate-200">
                <Users className="w-3.5 h-3.5 text-blue-400" /> Total: {totalCount}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-bold text-amber-300">
                <Clock className="w-3.5 h-3.5" /> Belum: {unboardedCount}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5" /> Boarded: {boardedCount} ({boardedPercent}%)
              </span>
            </div>
          </div>

          {totalCount > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
                <span>Progres Boarding Keberangkatan</span>
                <span className="font-mono text-emerald-400">
                  {boardedCount}/{totalCount} ({boardedPercent}%)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-950 border border-slate-800">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${boardedPercent}%` }}
                />
              </div>
            </div>
          )}

          {/* Search & Filter Status */}
          <div className="flex flex-col sm:flex-row gap-3 justify-between">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama penumpang, NIK, atau kode booking..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 pl-10 pr-4 py-2 text-xs sm:text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="flex gap-2">
              {([
                { key: 'ALL', label: 'Semua' },
                { key: 'BOOKED', label: 'Belum Check-in' },
                { key: 'BOARDED', label: 'Sudah Boarded' },
              ] as const).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilterStatus(tab.key)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                    filterStatus === tab.key
                      ? 'bg-amber-500 text-slate-950'
                      : 'border border-slate-800 bg-slate-950 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="py-12 text-center text-sm text-slate-400">
              Memuat manifest penumpang...
            </div>
          ) : visibleTickets.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              Tidak ada penumpang yang sesuai untuk perjalanan atau filter ini.
            </div>
          ) : (
            <div className="space-y-3">
              {visibleTickets.map((t, idx) => {
                const passengerName = t.penumpangNama || t.nama || `Penumpang #${idx + 1}`;
                const bookingCode = t.kodeBooking || '-';
                const seatNumber = t.nomorKursi || t.kursi || '1A';
                const carriage = t.gerbong || 'Gerbong 1';
                const isBoarded = t.statusTiket === 'BOARDED';
                const isUpdating = processingId === t.id;

                return (
                  <div
                    key={t.id || idx}
                    className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950 p-4 transition hover:border-slate-700 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold text-white">{passengerName}</span>
                        {(t.penumpangIdentitas || t.nik || t.identitas) && (
                          <span className="rounded bg-slate-900 border border-slate-800 px-2 py-0.5 font-mono text-xs text-slate-300">
                            NIK: {t.penumpangIdentitas || t.nik || t.identitas}
                          </span>
                        )}
                        {t.kelas && (
                          <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                            {t.kelas}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span>
                          Kode:{' '}
                          <strong className="font-mono text-amber-400">{bookingCode}</strong>
                        </span>
                        <span>{'\u2022'}</span>
                        <span>
                          Kursi:{' '}
                          <strong className="font-semibold text-white">{seatNumber}</strong> ({carriage})
                        </span>
                        {t.namaKereta && (
                          <>
                            <span>{'\u2022'}</span>
                            <span className="text-emerald-400 font-medium">
                              {t.namaKereta} ({t.rute})
                            </span>
                          </>
                        )}
                        {t.waktuBerangkat && (
                          <>
                            <span>{'\u2022'}</span>
                            <span>{formatWib(t.waktuBerangkat)}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0">
                      {isBoarded ? (
                        <div className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/15 px-4 py-2.5 text-xs font-bold text-emerald-300">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>SUDAH BOARDING</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleCheckInTicket(t)}
                          disabled={isUpdating}
                          className="flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-xs font-bold text-slate-950 shadow-md transition hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 sm:w-auto"
                        >
                          {isUpdating ? 'Memproses...' : `Validasi Check-in ${'\u2192'}`}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}