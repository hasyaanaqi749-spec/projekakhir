'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  Scan,
  Search,
  CheckCircle,
  AlertTriangle,
  XCircle,
  Clock,
  User,
  Train,
  QrCode,
  Volume2,
  VolumeX,
  ArrowRight,
  CheckCircle2,
  History,
} from 'lucide-react';

interface Penumpang {
  id: string;
  penumpangNama?: string;
  penumpang_nama?: string;
  penumpangIdentitas?: string;
  penumpang_identitas?: string;
  statusTiket?: 'BOOKED' | 'BOARDED';
  status_tiket?: 'BOOKED' | 'BOARDED';
  createdAt?: string;
  kursi: {
    nomorKursi?: string;
    nomor_kursi?: string;
    gerbong: {
      namaGerbong?: string;
      nomorGerbong?: number | string;
      nomor_gerbong?: number | string;
      kelas: string;
    };
  };
}

interface BookingResult {
  id: string;
  kodeBooking?: string;
  kode_booking?: string;
  statusPembayaran?: 'PENDING' | 'PAID' | 'CANCELLED';
  status_pembayaran?: 'PENDING' | 'PAID' | 'CANCELLED';
  totalBayar?: number;
  jadwal: {
    waktuBerangkat?: string;
    waktuTiba?: string;
    kereta: {
      namaKereta?: string;
      nama_kereta?: string;
      kodeKereta?: string;
    };
    rute: {
      stasiunAsal?: { kodeStasiun?: string; namaStasiun?: string };
      stasiunTujuan?: { kodeStasiun?: string; namaStasiun?: string };
    };
  };
  detailTiket?: Penumpang[];
}

interface ValidationHistoryItem {
  id: string;
  penumpangNama?: string;
  penumpangIdentitas?: string;
  createdAt?: string;
  pemesanan?: {
    kodeBooking?: string;
  };
  jadwal?: {
    kereta?: {
      namaKereta?: string;
    };
  };
  kursi?: {
    nomorKursi?: string;
    gerbong?: {
      namaGerbong?: string;
      nomorGerbong?: number | string;
    };
  };
}

type AudioWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

export default function ValidasiPetugasPage() {
  const inputRef = useRef<HTMLInputElement>(null);

  const [inputCode, setInputCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [bookingData, setBookingData] = useState<BookingResult | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const [history, setHistory] = useState<ValidationHistoryItem[]>([]);
  const [currentTime, setCurrentTime] = useState<string>('');
  const [soundEnabled, setSoundEnabled] = useState(true);

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
          timeZone: 'Asia/Jakarta',
        }) + ' WIB'
      );
    };
    updateTime();
    const timer = setInterval(updateTime, 1000);
    return () => clearInterval(timer);
  }, []);

  const fetchHistory = async () => {
    try {
      const res = await fetch('/api/petugas/validasi?action=history', { cache: 'no-store' });
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setHistory(json.data);
      }
    } catch (err: unknown) {
      console.error('Gagal mengambil riwayat validasi:', err);
    }
  };

  useEffect(() => {
    fetchHistory();
    inputRef.current?.focus();
  }, []);

  const playBeep = (type: 'success' | 'error') => {
    if (!soundEnabled || typeof window === 'undefined') return;
    try {
      const win = window as AudioWindow;
      const AudioCtx = window.AudioContext || win.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.connect(gain);
      gain.connect(ctx.destination);

      if (type === 'success') {
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        osc.frequency.setValueAtTime(1174, ctx.currentTime + 0.1);
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25);
        osc.start();
        osc.stop(ctx.currentTime + 0.25);
      } else {
        osc.frequency.setValueAtTime(220, ctx.currentTime);
        osc.frequency.setValueAtTime(180, ctx.currentTime + 0.15);
        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);
        osc.start();
        osc.stop(ctx.currentTime + 0.35);
      }
    } catch {
      // Abaikan jika browser membatasi Web Audio API
    }
  };

  const handleSearch = async (e?: React.FormEvent, directCode?: string) => {
    if (e) e.preventDefault();
    const query = (directCode || inputCode).trim().toUpperCase();
    if (!query) return;

    setLoading(true);
    setFeedback(null);

    try {
      const res = await fetch(`/api/petugas/validasi?code=${encodeURIComponent(query)}`, {
        cache: 'no-store',
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setBookingData(null);
        setFeedback({
          type: 'error',
          text: json.error || 'Tiket tidak ditemukan dalam jadwal manifest.',
        });
        playBeep('error');
        return;
      }

      setBookingData(json.data);

      const statusBayar = json.data.statusPembayaran || json.data.status_pembayaran;
      const passengerList: Penumpang[] = json.data.detailTiket || [];

      if (statusBayar !== 'PAID') {
        setFeedback({
          type: 'error',
          text: `PERINGATAN: Status pembayaran masih ${statusBayar}. Penumpang DILARANG boarding sebelum lunas!`,
        });
        playBeep('error');
      } else {
        const allBoarded =
          passengerList.length > 0 &&
          passengerList.every((t) => (t.statusTiket || t.status_tiket) === 'BOARDED');
        if (allBoarded) {
          setFeedback({
            type: 'warning',
            text: 'Informasi: Seluruh penumpang pada kode booking ini sudah berstatus BOARDED.',
          });
          playBeep('success');
        } else {
          const trainName = json.data.jadwal?.kereta?.namaKereta || 'Kereta';
          setFeedback({
            type: 'success',
            text: `Tiket valid (${trainName}). Siap dilakukan boarding.`,
          });
          playBeep('success');
        }
      }
    } catch {
      setFeedback({
        type: 'error',
        text: 'Terjadi kendala jaringan saat menghubungi server.',
      });
      playBeep('error');
    } finally {
      setLoading(false);
    }
  };

  const handleBoardSingle = async (detailTiketId: string) => {
    setActionLoadingId(detailTiketId);
    try {
      const res = await fetch('/api/petugas/validasi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ detailTiketId }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({ type: 'error', text: json.error || 'Gagal memproses boarding.' });
        playBeep('error');
        return;
      }

      if (bookingData) {
        const currentList = bookingData.detailTiket || [];
        const updatedDetail = currentList.map((p) =>
          p.id === detailTiketId ? { ...p, statusTiket: 'BOARDED' as const } : p
        );
        setBookingData({ ...bookingData, detailTiket: updatedDetail });
      }

      setFeedback({ type: 'success', text: json.message || 'Check-in berhasil (BOARDED).' });
      playBeep('success');
      fetchHistory();
    } catch {
      setFeedback({ type: 'error', text: 'Gagal menghubungi server saat check-in.' });
      playBeep('error');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleBoardAll = async () => {
    if (!bookingData) return;
    const kode = bookingData.kodeBooking || bookingData.kode_booking;
    if (!kode) return;

    setActionLoadingId('all');

    try {
      const res = await fetch('/api/petugas/validasi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kodeBooking: kode, all: true }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({ type: 'error', text: json.error || 'Gagal check-in rombongan.' });
        playBeep('error');
        return;
      }

      const currentList = bookingData.detailTiket || [];
      const updatedDetail = currentList.map((p) => ({
        ...p,
        statusTiket: 'BOARDED' as const,
      }));
      setBookingData({ ...bookingData, detailTiket: updatedDetail });

      setFeedback({ type: 'success', text: json.message || 'Semua penumpang berhasil boarding!' });
      playBeep('success');
      fetchHistory();
    } catch {
      setFeedback({ type: 'error', text: 'Gagal menghubungi server.' });
      playBeep('error');
    } finally {
      setActionLoadingId(null);
    }
  };

  const passengerList: Penumpang[] = bookingData?.detailTiket || [];
  const kodeBookingStr = bookingData ? bookingData.kodeBooking || bookingData.kode_booking || '' : '';
  const statusBayarStr = bookingData
    ? bookingData.statusPembayaran || bookingData.status_pembayaran || 'PENDING'
    : 'PENDING';
  const namaKeretaStr = bookingData?.jadwal?.kereta?.namaKereta || '';
  const stasiunAsalNama = bookingData?.jadwal?.rute?.stasiunAsal?.namaStasiun || '';
  const stasiunAsalKode = bookingData?.jadwal?.rute?.stasiunAsal?.kodeStasiun || '';
  const stasiunTujuanNama = bookingData?.jadwal?.rute?.stasiunTujuan?.namaStasiun || '';
  const stasiunTujuanKode = bookingData?.jadwal?.rute?.stasiunTujuan?.kodeStasiun || '';

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-lg">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-slate-950 shadow-md shadow-amber-500/20">
              <Scan className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-white">
                  Scanner Gate &amp; Validasi Keberangkatan
                </h1>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-400">
                  Gate Aktif
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Pemeriksaan kode booking, NIK penumpang, dan validasi pelunasan sebelum naik kereta.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 font-mono text-xs text-amber-300">
              <Clock className="h-4 w-4 animate-pulse text-amber-400" />
              <span>{currentTime || '--:--:-- WIB'}</span>
            </div>
            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              className="cursor-pointer rounded-xl border border-slate-800 bg-slate-950 p-2 text-slate-300 transition-colors hover:text-white"
              title={soundEnabled ? 'Matikan Suara Beep' : 'Aktifkan Suara Beep'}
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <VolumeX className="h-4 w-4 text-slate-500" />
              )}
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
            <QrCode className="h-4 w-4 text-amber-400" />
            <span>Input Kode Booking / NIK / Scan Barcode</span>
          </label>
          <Link
            href="/petugas"
            className="text-xs font-semibold text-amber-400 hover:underline"
          >
            Lihat Manifest Perjalanan {'\u2192'}
          </Link>
        </div>

        <form onSubmit={handleSearch} className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
            <input
              ref={inputRef}
              type="text"
              value={inputCode}
              onChange={(e) => setInputCode(e.target.value)}
              placeholder="Ketik kode booking (misal: RLK-...) atau NIK penumpang..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 py-3 pl-11 pr-4 font-mono text-sm uppercase text-white transition-all placeholder:normal-case placeholder:text-slate-500 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !inputCode.trim()}
            className="flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-amber-500 px-6 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition-all hover:bg-amber-400 disabled:opacity-50"
          >
            {loading ? (
              <span>Memeriksa...</span>
            ) : (
              <>
                <Scan className="h-4 w-4" />
                <span>Cari Tiket</span>
              </>
            )}
          </button>
        </form>

        {feedback && (
          <div
            className={`flex items-center justify-between rounded-xl border p-4 text-xs ${
              feedback.type === 'success'
                ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300'
                : feedback.type === 'warning'
                  ? 'border-amber-500/40 bg-amber-950/40 text-amber-300'
                  : 'border-rose-500/40 bg-rose-950/40 text-rose-300'
            }`}
          >
            <div className="flex items-center gap-2.5 font-medium">
              {feedback.type === 'success' && (
                <CheckCircle className="h-4 w-4 shrink-0 text-emerald-400" />
              )}
              {feedback.type === 'warning' && (
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              )}
              {feedback.type === 'error' && (
                <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="ml-4 cursor-pointer text-xs text-slate-400 underline hover:text-white"
            >
              Tutup
            </button>
          </div>
        )}
      </div>

      {bookingData && (
        <div className="space-y-6 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-xl">
          <div className="flex flex-col justify-between gap-4 border-b border-slate-800 bg-slate-950/80 p-6 md:flex-row md:items-center">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xl font-extrabold tracking-wider text-amber-400">
                  {kodeBookingStr}
                </span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                    statusBayarStr === 'PAID'
                      ? 'border-emerald-500/30 bg-emerald-500/20 text-emerald-400'
                      : 'border-rose-500/30 bg-rose-500/20 text-rose-400'
                  }`}
                >
                  {statusBayarStr === 'PAID' ? 'LUNAS (PAID)' : `STATUS: ${statusBayarStr}`}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
                <Train className="h-4 w-4 text-amber-400" />
                <span className="font-bold text-white">{namaKeretaStr}</span>
                <span className="text-slate-500">{'\u2022'}</span>
                <span>
                  {stasiunAsalNama} ({stasiunAsalKode})
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
                <span>
                  {stasiunTujuanNama} ({stasiunTujuanKode})
                </span>
              </div>
            </div>

            {statusBayarStr === 'PAID' && (
              <button
                type="button"
                onClick={handleBoardAll}
                disabled={actionLoadingId === 'all'}
                className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-md shadow-emerald-600/20 transition-colors hover:bg-emerald-500 disabled:opacity-50"
              >
                <CheckCircle className="h-4 w-4" />
                <span>
                  {actionLoadingId === 'all' ? 'Memproses...' : 'Konfirmasi Semua Penumpang'}
                </span>
              </button>
            )}
          </div>

          <div className="space-y-3 px-6 pb-6">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
              <User className="h-4 w-4 text-amber-400" />
              <span>Manifest Penumpang ({passengerList.length} Orang)</span>
            </h3>

            <div className="space-y-3">
              {passengerList.map((p) => {
                const isBoarded = (p.statusTiket || p.status_tiket) === 'BOARDED';
                const namaPenumpang = p.penumpangNama || p.penumpang_nama || 'Penumpang';
                const identitas = p.penumpangIdentitas || p.penumpang_identitas || '-';
                const kursiNo = p.kursi?.nomorKursi || p.kursi?.nomor_kursi || '-';
                const gerbongLabel =
                  p.kursi?.gerbong?.namaGerbong ||
                  p.kursi?.gerbong?.nomorGerbong ||
                  '-';
                const kelas = p.kursi?.gerbong?.kelas || '';

                return (
                  <div
                    key={p.id}
                    className={`flex flex-col justify-between gap-4 rounded-xl border p-4 transition-all md:flex-row md:items-center ${
                      isBoarded
                        ? 'border-emerald-800/40 bg-emerald-950/20'
                        : 'border-slate-800 bg-slate-950 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-mono text-sm font-bold ${
                          isBoarded
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {kursiNo}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white">{namaPenumpang}</span>
                          <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                            NIK: {identitas}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs text-slate-400">
                          <span>
                            Gerbong: <strong>{gerbongLabel}</strong>
                          </span>
                          <span className="mx-2">{'\u2022'}</span>
                          <span>
                            Kelas: <strong className="text-amber-400">{kelas}</strong>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span
                        className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
                          isBoarded
                            ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-400'
                            : 'border-slate-700 bg-slate-800 text-slate-400'
                        }`}
                      >
                        {isBoarded ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                            <span>SUDAH BOARDING</span>
                          </>
                        ) : (
                          <>
                            <Clock className="h-3.5 w-3.5 text-slate-400" />
                            <span>BELUM BOARDING</span>
                          </>
                        )}
                      </span>

                      {!isBoarded && statusBayarStr === 'PAID' && (
                        <button
                          type="button"
                          onClick={() => handleBoardSingle(p.id)}
                          disabled={actionLoadingId === p.id}
                          className="cursor-pointer rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
                        >
                          {actionLoadingId === p.id ? 'Memproses...' : 'Check-In'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-emerald-400" />
            <h3 className="text-sm font-bold uppercase tracking-wide text-white">
              Riwayat Validasi Boarding Hari Ini
            </h3>
          </div>
          <span className="font-mono text-xs text-slate-400">
            Total Divalidasi:{' '}
            <strong className="text-emerald-400">{history.length} Penumpang</strong>
          </span>
        </div>

        {history.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            Belum ada data penumpang yang melakukan boarding pada hari ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Kode Booking</th>
                  <th className="px-3 py-2.5">Nama Penumpang</th>
                  <th className="px-3 py-2.5">Identitas (NIK)</th>
                  <th className="px-3 py-2.5">Kereta</th>
                  <th className="px-3 py-2.5">Gerbong / Kursi</th>
                  <th className="px-3 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono">
                {history.map((item) => {
                  const kodeBooking = item.pemesanan?.kodeBooking || '-';
                  const nama = item.penumpangNama || '-';
                  const nik = item.penumpangIdentitas || '-';
                  const kereta = item.jadwal?.kereta?.namaKereta || '-';
                  const gerbong =
                    item.kursi?.gerbong?.namaGerbong ||
                    item.kursi?.gerbong?.nomorGerbong ||
                    '-';
                  const kursi = item.kursi?.nomorKursi || '-';

                  return (
                    <tr key={item.id} className="hover:bg-slate-950/50">
                      <td className="px-3 py-2.5 font-bold text-amber-400">{kodeBooking}</td>
                      <td className="px-3 py-2.5 font-sans font-medium text-white">{nama}</td>
                      <td className="px-3 py-2.5 text-slate-400">{nik}</td>
                      <td className="px-3 py-2.5 font-sans text-slate-300">{kereta}</td>
                      <td className="px-3 py-2.5 text-slate-300">
                        {gerbong} / {kursi}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="rounded border border-emerald-500/30 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                          BOARDED
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}