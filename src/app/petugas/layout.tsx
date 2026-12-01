'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ClipboardList, Loader2, QrCode, ShieldCheck } from 'lucide-react';

interface PetugasUser {
  id: string;
  nama: string;
  email: string;
  role: 'PETUGAS' | 'ADMIN' | 'PENUMPANG';
}

export default function PetugasLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [user, setUser] = useState<PetugasUser | null>(null);

  useEffect(() => {
    let active = true;
    const verifyRole = async () => {
      try {
        const res = await fetch('/api/auth/me', { cache: 'no-store' });
        if (!res.ok) {
          router.replace('/login?redirect=' + encodeURIComponent(pathname || '/petugas'));
          return;
        }
        const json = await res.json();
        const current = json?.user as PetugasUser | undefined;
        if (!current) {
          router.replace('/login?redirect=' + encodeURIComponent(pathname || '/petugas'));
          return;
        }
        if (!['PETUGAS', 'ADMIN'].includes(current.role)) {
          router.replace('/unauthorized');
          return;
        }
        if (active) {
          setUser(current);
          setChecking(false);
        }
      } catch {
        router.replace('/login?redirect=' + encodeURIComponent(pathname || '/petugas'));
      }
    };

    verifyRole();
    return () => {
      active = false;
    };
  }, [pathname, router]);

  if (checking) {
    return (
      <div className="flex min-h-[75vh] flex-col items-center justify-center bg-slate-950 text-slate-200">
        <Loader2 className="mb-3 h-8 w-8 animate-spin text-emerald-400" />
        <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
          Memverifikasi Akses Petugas Gate...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="border-b border-slate-800 bg-slate-900/70">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              Portal Petugas Gate
            </span>
            {user && (
              <span className="truncate text-xs text-slate-300">
                Petugas: <strong className="text-white">{user.nama}</strong>
              </span>
            )}
          </div>

          <nav className="flex items-center gap-2">
            <Link
              href="/petugas"
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                pathname === '/petugas'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'border border-slate-800 bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <ClipboardList className="h-3.5 w-3.5" />
              <span>Manifest Perjalanan</span>
            </Link>
            <Link
              href="/petugas/validasi"
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                pathname === '/petugas/validasi'
                  ? 'bg-amber-500 text-slate-950'
                  : 'border border-slate-800 bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>Scanner Gate &amp; Riwayat</span>
            </Link>
          </nav>
        </div>
      </div>

      {children}
    </div>
  );
}