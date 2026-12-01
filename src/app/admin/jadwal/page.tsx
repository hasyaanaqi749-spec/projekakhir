'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Calendar,
  Plus,
  Search,
  Trash2,
  X,
  Check,
  AlertCircle,
  Loader2,
  ArrowRight,
} from 'lucide-react';

interface StasiunItem {
  id: string;
  kodeStasiun: string;
  namaStasiun: string;
  kota: string;
}

interface KeretaItem {
  id: string;
  namaKereta: string;
  kodeKereta: string;
  gerbong?: Array<{ kelas: 'EKSEKUTIF' | 'BISNIS' | 'EKONOMI' }>;
}

interface TarifItem {
  id: string;
  kelas: 'EKSEKUTIF' | 'BISNIS' | 'EKONOMI';
  harga: number;
}

interface JadwalApiItem {
  id: string;
  waktuBerangkat: string;
  waktuTiba: string;
  kereta: KeretaItem;
  rute: {
    id: string;
    jarakKm: number;
    stasiunAsal: StasiunItem;
    stasiunTujuan: StasiunItem;
    tarif: TarifItem[];
  };
  _count?: {
    detailTiket: number;
  };
}

export default function MasterJadwalPage() {
  const [daftarStasiun, setDaftarStasiun] = useState<StasiunItem[]>([]);
  const [daftarKereta, setDaftarKereta] = useState<KeretaItem[]>([]);
  const [daftarJadwal, setDaftarJadwal] = useState<JadwalApiItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fetchError, setFetchError] = useState('');

  const [currentTime, setCurrentTime] = useState<number | null>(null);
  useEffect(() => {
    setCurrentTime(Date.now());
  }, []);

  const [searchKereta, setSearchKereta] = useState('');
  const [filterStasiunAsal, setFilterStasiunAsal] = useState('SEMUA');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [notification, setNotification] = useState<string | null>(null);

  // Form Create
  const [selectedKeretaId, setSelectedKeretaId] = useState('');
  const [stasiunAsalId, setStasiunAsalId] = useState('');
  const [stasiunTujuanId, setStasiunTujuanId] = useState('');
  const [jarakKm, setJarakKm] = useState(350);
  const [waktuBerangkat, setWaktuBerangkat] = useState('');
  const [waktuTiba, setWaktuTiba] = useState('');
  const [tarifEksekutif, setTarifEksekutif] = useState(450000);
  const [tarifBisnis, setTarifBisnis] = useState(300000);
  const [tarifEkonomi, setTarifEkonomi] = useState(180000);
  const [formError, setFormError] = useState<string | null>(null);

  // Konfirmasi Hapus
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; label: string } | null>(null);
  const [deleteError, setDeleteError] = useState('');

  const showToast = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3500);
  };

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    setFetchError('');
    try {
      const res = await fetch('/api/admin/jadwal', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFetchError(json.error || 'Gagal memuat data jadwal dari database.');
      } else {
        setDaftarJadwal(Array.isArray(json.data) ? json.data : []);
        setDaftarStasiun(Array.isArray(json.stasiunList) ? json.stasiunList : []);
        setDaftarKereta(Array.isArray(json.keretaList) ? json.keretaList : []);
      }
    } catch {
      setFetchError('Terjadi gangguan koneksi saat mengambil data jadwal.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const formatRupiah = (val: number) => {
    if (!val || val === 0) return '-';
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(val);
  };

  const formatWib = (iso: string) => {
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
  };

  const getJadwalStatus = (berangkatStr: string, tibaStr: string) => {
    if (!currentTime) {
      return {
        label: 'Akan Datang',
        color: 'bg-blue-500/10 text-blue-400 border border-blue-500/20',
      };
    }

    const berangkatTime = new Date(berangkatStr).getTime();
    const tibaTime = new Date(tibaStr).getTime();

    if (currentTime < berangkatTime) {
      return {
        label: 'Akan Datang',
        color: 'bg-blue-500/10 text-blue-400 border border-blue-500/20',
      };
    } else if (currentTime >= berangkatTime && currentTime <= tibaTime) {
      return {
        label: 'Berjalan',
        color: 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20',
      };
    } else {
      return {
        label: 'Selesai',
        color: 'bg-slate-500/10 text-slate-400 border border-slate-500/20',
      };
    }
  };

  const filteredJadwal = daftarJadwal.filter((item) => {
    const matchKereta =
      item.kereta.namaKereta.toLowerCase().includes(searchKereta.toLowerCase()) ||
      item.kereta.kodeKereta.toLowerCase().includes(searchKereta.toLowerCase());
    const matchAsal =
      filterStasiunAsal === 'SEMUA' ||
      item.rute.stasiunAsal.kodeStasiun === filterStasiunAsal;
    return matchKereta && matchAsal;
  });

  const selectedTrainClasses =
    daftarKereta
      .find((k) => k.id === selectedKeretaId)
      ?.gerbong?.map((g) => g.kelas)
      .filter((v, i, arr) => arr.indexOf(v) === i) || [];

  const handleSubmitJadwal = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (stasiunAsalId === stasiunTujuanId) {
      setFormError('Stasiun asal dan stasiun tujuan tidak boleh sama!');
      return;
    }

    const berangkat = new Date(waktuBerangkat).getTime();
    const tiba = new Date(waktuTiba).getTime();
    if (tiba <= berangkat) {
      setFormError('Waktu tiba harus lebih akhir daripada waktu keberangkatan!');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/admin/jadwal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keretaId: selectedKeretaId,
          stasiunAsalId,
          stasiunTujuanId,
          jarakKm,
          waktuBerangkat: new Date(waktuBerangkat).toISOString(),
          waktuTiba: new Date(waktuTiba).toISOString(),
          tarifEksekutif,
          tarifBisnis,
          tarifEkonomi,
        }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setFormError(json.error || 'Gagal menerbitkan jadwal baru.');
        return;
      }

      await fetchData();
      setIsModalOpen(false);
      showToast('Jadwal baru berhasil disimpan ke Supabase dan langsung tayang di Portal Penumpang.');
    } catch {
      setFormError('Terjadi kesalahan jaringan saat menyimpan jadwal.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsSubmitting(true);
    setDeleteError('');
    try {
      const res = await fetch(`/api/admin/jadwal?id=${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setDeleteError(json.error || 'Gagal menghapus jadwal.');
        return;
      }
      await fetchData();
      showToast(`Jadwal ${deleteTarget.label} berhasil dihapus.`);
      setDeleteTarget(null);
    } catch {
      setDeleteError('Gagal terhubung ke server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {notification && (
        <div className="fixed top-5 right-5 z-50 bg-emerald-500 text-slate-950 font-bold text-xs px-4 py-3 rounded-xl shadow-xl flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{notification}</span>
        </div>
      )}

      {/* Header */}
      <div className="bg-slate-900 border border-slate-800 p-5 sm:p-7 rounded-2xl shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="inline-block text-[10px] font-black uppercase tracking-wider bg-amber-500/10 text-amber-400 border border-amber-500/20 px-2.5 py-0.5 rounded-full mb-2">
            OPERASIONAL PERJALANAN
          </span>
          <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
            <Calendar className="w-6 h-6 text-amber-400 shrink-0" />
            <span>Master Rute &amp; Jadwal Keberangkatan</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Jadwal yang dibuat di sini otomatis terhubung ke Beranda &amp; Pencarian Tiket Penumpang di Supabase.
          </p>
        </div>
        <button
          onClick={() => {
            setFormError(null);
            setIsModalOpen(true);
          }}
          className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm rounded-xl transition shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2 shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Buat Jadwal Baru</span>
        </button>
      </div>

      {fetchError && (
        <div className="p-4 bg-red-950/60 border border-red-800 rounded-2xl text-red-300 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{fetchError}</span>
        </div>
      )}

      {/* Filter & Search */}
      <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl flex flex-col md:flex-row gap-4 justify-between items-center">
        <div className="relative w-full md:w-96">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchKereta}
            onChange={(e) => setSearchKereta(e.target.value)}
            placeholder="Cari nama kereta atau kode..."
            className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          <span className="text-xs text-slate-400 font-semibold whitespace-nowrap">Stasiun Asal:</span>
          <select
            value={filterStasiunAsal}
            onChange={(e) => setFilterStasiunAsal(e.target.value)}
            className="flex-1 md:flex-none px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-amber-500"
          >
            <option value="SEMUA">Semua Stasiun Asal</option>
            {daftarStasiun.map((st) => (
              <option key={st.id} value={st.kodeStasiun}>
                {st.namaStasiun} ({st.kodeStasiun})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-3">
        {isLoading ? (
          [1, 2, 3].map((n) => (
            <div key={n} className="p-4 bg-slate-900 border border-slate-800 rounded-2xl animate-pulse h-28" />
          ))
        ) : filteredJadwal.length === 0 ? (
          <div className="p-8 bg-slate-900 border border-slate-800 rounded-2xl text-center text-xs text-slate-500">
            Tidak ada jadwal yang cocok.
          </div>
        ) : (
          filteredJadwal.map((j) => {
            const status = getJadwalStatus(j.waktuBerangkat, j.waktuTiba);
            return (
              <div key={j.id} className="p-4 bg-slate-900 border border-slate-800 rounded-2xl space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-bold text-amber-400">{j.kereta.kodeKereta}</span>
                    <h3 className="text-sm font-bold text-white">{j.kereta.namaKereta}</h3>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${status.color}`}>
                    {status.label}
                  </span>
                </div>

                <div className="text-xs text-slate-300 flex items-center gap-1.5 flex-wrap">
                  <span>{j.rute.stasiunAsal.namaStasiun} ({j.rute.stasiunAsal.kodeStasiun})</span>
                  <ArrowRight className="w-3.5 h-3.5 text-amber-400" />
                  <span>{j.rute.stasiunTujuan.namaStasiun} ({j.rute.stasiunTujuan.kodeStasiun})</span>
                </div>

                <div className="text-[11px] font-mono text-slate-400 space-y-0.5">
                  <div className="text-emerald-400">Berangkat: {formatWib(j.waktuBerangkat)}</div>
                  <div className="text-amber-300">Tiba: {formatWib(j.waktuTiba)}</div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                  <span className="text-[11px] text-slate-400">
                    Tiket terjual: <strong className="text-white">{j._count?.detailTiket ?? 0}</strong>
                  </span>
                  <button
                    onClick={() => {
                      setDeleteTarget({ id: j.id, label: j.kereta.namaKereta });
                      setDeleteError('');
                    }}
                    className="px-3 py-1 bg-red-950/50 text-red-400 border border-red-800/40 rounded-lg text-xs font-bold"
                  >
                    Hapus
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-300">
            <thead className="bg-slate-950 text-xs font-semibold uppercase text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-5 py-4">Kereta Api</th>
                <th className="px-5 py-4">Relasi Rute</th>
                <th className="px-5 py-4">Waktu Berangkat / Tiba</th>
                <th className="px-5 py-4">Tarif per Kelas</th>
                <th className="px-5 py-4">Status</th>
                <th className="px-5 py-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-medium">
              {isLoading ? (
                [1, 2, 3].map((n) => (
                  <tr key={n} className="animate-pulse">
                    <td colSpan={6} className="px-5 py-5">
                      <div className="h-4 bg-slate-800 rounded w-full" />
                    </td>
                  </tr>
                ))
              ) : filteredJadwal.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-slate-500">
                    Tidak ada jadwal aktif yang cocok dengan filter pencarian.
                  </td>
                </tr>
              ) : (
                filteredJadwal.map((j) => {
                  const status = getJadwalStatus(j.waktuBerangkat, j.waktuTiba);
                  const tEks = j.rute.tarif.find((t) => t.kelas === 'EKSEKUTIF')?.harga || 0;
                  const tBis = j.rute.tarif.find((t) => t.kelas === 'BISNIS')?.harga || 0;
                  const tEko = j.rute.tarif.find((t) => t.kelas === 'EKONOMI')?.harga || 0;

                  return (
                    <tr key={j.id} className="hover:bg-slate-800/40 transition">
                      <td className="px-5 py-4">
                        <div className="font-bold text-white">{j.kereta.namaKereta}</div>
                        <div className="text-xs text-amber-400/90 font-mono">{j.kereta.kodeKereta}</div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="text-xs text-slate-200">
                          {j.rute.stasiunAsal.namaStasiun} ({j.rute.stasiunAsal.kodeStasiun})
                        </div>
                        <div className="text-[11px] text-slate-500">Menuju ({j.rute.jarakKm} km)</div>
                        <div className="text-xs text-slate-200">
                          {j.rute.stasiunTujuan.namaStasiun} ({j.rute.stasiunTujuan.kodeStasiun})
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="text-xs text-emerald-400 font-mono">
                          Brkt: {formatWib(j.waktuBerangkat)}
                        </div>
                        <div className="text-xs text-amber-300 font-mono mt-0.5">
                          Tiba: {formatWib(j.waktuTiba)}
                        </div>
                      </td>
                      <td className="px-5 py-4 text-xs font-mono">
                        {tEks > 0 && (
                          <div>
                            <span className="text-amber-400 font-bold">Eks:</span> {formatRupiah(tEks)}
                          </div>
                        )}
                        {tBis > 0 && (
                          <div>
                            <span className="text-blue-400 font-bold">Bis:</span> {formatRupiah(tBis)}
                          </div>
                        )}
                        {tEko > 0 && (
                          <div>
                            <span className="text-emerald-400 font-bold">Eko:</span> {formatRupiah(tEko)}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <span className={`px-2.5 py-1 rounded-md text-xs font-bold ${status.color}`}>
                          {status.label}
                        </span>
                        <div className="text-[11px] text-slate-500 mt-1">
                          {j._count?.detailTiket ?? 0} tiket terbit
                        </div>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <button
                          onClick={() => {
                            setDeleteTarget({ id: j.id, label: j.kereta.namaKereta });
                            setDeleteError('');
                          }}
                          className="px-2.5 py-1.5 bg-red-950/40 hover:bg-red-900/60 text-red-400 text-xs font-bold rounded-lg border border-red-800/40 transition cursor-pointer"
                        >
                          Hapus
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Tambah Jadwal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 w-full max-w-lg rounded-2xl p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-800">
              <h2 className="text-lg font-black text-white">Buat Jadwal Keberangkatan Baru</h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 p-3 bg-red-950/60 border border-red-800 text-red-300 text-xs rounded-xl">
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmitJadwal} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Pilih Kereta</label>
                <select
                  required
                  value={selectedKeretaId}
                  onChange={(e) => setSelectedKeretaId(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-amber-500"
                >
                  <option value="">-- Pilih Armada Kereta --</option>
                  {daftarKereta.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.namaKereta} ({k.kodeKereta})
                    </option>
                  ))}
                </select>
                {selectedTrainClasses.length > 0 && (
                  <p className="text-[11px] text-emerald-400 mt-1">
                    Gerbong tersedia pada kereta ini: {selectedTrainClasses.join(', ')}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">Stasiun Asal</label>
                  <select
                    required
                    value={stasiunAsalId}
                    onChange={(e) => setStasiunAsalId(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="">-- Asal --</option>
                    {daftarStasiun.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.namaStasiun} ({s.kodeStasiun})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">Stasiun Tujuan</label>
                  <select
                    required
                    value={stasiunTujuanId}
                    onChange={(e) => setStasiunTujuanId(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="">-- Tujuan --</option>
                    {daftarStasiun.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.namaStasiun} ({s.kodeStasiun})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">
                  Jarak Tempuh Rute (km)
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={jarakKm}
                  onChange={(e) => setJarakKm(Number(e.target.value) || 1)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white font-mono focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">Waktu Berangkat</label>
                  <input
                    type="datetime-local"
                    required
                    value={waktuBerangkat}
                    onChange={(e) => setWaktuBerangkat(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-amber-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">Waktu Tiba</label>
                  <input
                    type="datetime-local"
                    required
                    value={waktuTiba}
                    onChange={(e) => setWaktuTiba(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-amber-500 font-mono"
                  />
                </div>
              </div>

              <div className="border-t border-slate-800 pt-3">
                <p className="text-xs font-bold text-slate-300 uppercase mb-2">
                  Tarif per Kelas di Supabase (0 = tidak aktif)
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] text-amber-400 font-semibold mb-1">Eksekutif</label>
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      value={tarifEksekutif}
                      onChange={(e) => setTarifEksekutif(parseInt(e.target.value) || 0)}
                      className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-blue-400 font-semibold mb-1">Bisnis</label>
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      value={tarifBisnis}
                      onChange={(e) => setTarifBisnis(parseInt(e.target.value) || 0)}
                      className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-emerald-400 font-semibold mb-1">Ekonomi</label>
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      value={tarifEkonomi}
                      onChange={(e) => setTarifEkonomi(parseInt(e.target.value) || 0)}
                      className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>

              <div className="flex gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-sm rounded-xl transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-bold text-sm rounded-xl transition shadow-lg shadow-amber-500/20 flex items-center justify-center gap-1.5"
                >
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Simpan &amp; Terbitkan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 w-full max-w-sm rounded-2xl p-6 shadow-2xl text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-red-950/60 border border-red-800/50 text-red-400 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-base font-black text-white">Hapus Jadwal?</h4>
              <p className="text-xs text-slate-400 mt-1">
                Hapus jadwal keberangkatan kereta <strong className="text-white">{deleteTarget.label}</strong>?
              </p>
            </div>
            {deleteError && (
              <div className="p-2.5 bg-red-950/60 border border-red-800 rounded-xl text-red-300 text-xs font-semibold">
                {deleteError}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold rounded-xl"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleConfirmDelete}
                className="py-2.5 px-4 bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5"
              >
                {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Ya, Hapus</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}