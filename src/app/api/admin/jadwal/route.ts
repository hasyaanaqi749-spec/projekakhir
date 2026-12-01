// src/app/api/admin/jadwal/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSessionUser } from '@/lib/auth';
import { z } from 'zod';

const createJadwalSchema = z.object({
  keretaId: z.string().uuid('Pilih armada kereta yang valid.'),
  stasiunAsalId: z.string().uuid('Pilih stasiun asal yang valid.'),
  stasiunTujuanId: z.string().uuid('Pilih stasiun tujuan yang valid.'),
  jarakKm: z.coerce.number().positive('Jarak km harus lebih dari 0.').default(350),
  waktuBerangkat: z.string().min(1, 'Waktu berangkat wajib diisi.'),
  waktuTiba: z.string().min(1, 'Waktu tiba wajib diisi.'),
  tarifEksekutif: z.coerce.number().min(0).default(0),
  tarifBisnis: z.coerce.number().min(0).default(0),
  tarifEkonomi: z.coerce.number().min(0).default(0),
});

async function verifyAdmin() {
  let user: { id?: string; userId?: string; role?: string } | null = null;
  try {
    user = await getSessionUser();
  } catch {
    user = null;
  }

  if (!user) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized. Silakan login terlebih dahulu.' },
      { status: 401 }
    );
  }
  if (user.role !== 'ADMIN') {
    return NextResponse.json(
      { success: false, error: 'Forbidden. Akses khusus Administrator.' },
      { status: 403 }
    );
  }
  return null;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const asalId = searchParams.get('asalId');
  const tujuanId = searchParams.get('tujuanId');

  const authError = await verifyAdmin();
  if (authError) return authError;

  try {
    const whereClause: {
      rute?: { stasiunAsalId?: string; stasiunTujuanId?: string };
    } = {};

    if (asalId || tujuanId) {
      whereClause.rute = {};
      if (asalId) whereClause.rute.stasiunAsalId = asalId;
      if (tujuanId) whereClause.rute.stasiunTujuanId = tujuanId;
    }

    const [jadwalList, stasiunList, keretaList] = await Promise.all([
      prisma.jadwal.findMany({
        where: whereClause,
        include: {
          kereta: true,
          rute: {
            include: {
              stasiunAsal: true,
              stasiunTujuan: true,
              tarif: true,
            },
          },
          _count: {
            select: { detailTiket: true },
          },
        },
        orderBy: {
          waktuBerangkat: 'asc',
        },
      }),
      prisma.stasiun.findMany({
        orderBy: { namaStasiun: 'asc' },
      }),
      prisma.kereta.findMany({
        orderBy: { kodeKereta: 'asc' },
        include: {
          gerbong: {
            select: { kelas: true },
          },
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      data: jadwalList.map((j) => ({
        ...j,
        rute: {
          ...j.rute,
          jarakKm: Number(j.rute.jarakKm),
          tarif: j.rute.tarif.map((t) => ({
            ...t,
            harga: Number(t.harga),
          })),
        },
      })),
      stasiunList,
      keretaList,
    });
  } catch (error: unknown) {
    const err = error as { digest?: string; message?: string };
    if (err?.digest === 'NEXT_PRERENDER_INTERRUPTED') {
      throw error;
    }

    console.error('[API ADMIN JADWAL ERROR]:', error);
    return NextResponse.json(
      { success: false, error: err?.message || 'Gagal mengambil jadwal.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const authError = await verifyAdmin();
  if (authError) return authError;

  try {
    const body = await request.json();
    const parsed = createJadwalSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || 'Input jadwal tidak valid.' },
        { status: 400 }
      );
    }

    const {
      keretaId,
      stasiunAsalId,
      stasiunTujuanId,
      jarakKm,
      waktuBerangkat,
      waktuTiba,
      tarifEksekutif,
      tarifBisnis,
      tarifEkonomi,
    } = parsed.data;

    if (stasiunAsalId === stasiunTujuanId) {
      return NextResponse.json(
        { success: false, error: 'Stasiun asal dan stasiun tujuan tidak boleh sama.' },
        { status: 400 }
      );
    }

    const berangkatDate = new Date(waktuBerangkat);
    const tibaDate = new Date(waktuTiba);

    if (isNaN(berangkatDate.getTime()) || isNaN(tibaDate.getTime())) {
      return NextResponse.json(
        { success: false, error: 'Format waktu berangkat / tiba tidak valid.' },
        { status: 400 }
      );
    }

    if (tibaDate <= berangkatDate) {
      return NextResponse.json(
        { success: false, error: 'Waktu tiba harus lebih akhir daripada waktu berangkat.' },
        { status: 400 }
      );
    }

    if (tarifEksekutif <= 0 && tarifBisnis <= 0 && tarifEkonomi <= 0) {
      return NextResponse.json(
        { success: false, error: 'Minimal isi 1 tarif kelas layanan lebih dari Rp 0.' },
        { status: 400 }
      );
    }

    const created = await prisma.$transaction(async (tx) => {
      let rute = await tx.rute.findUnique({
        where: {
          stasiunAsalId_stasiunTujuanId: {
            stasiunAsalId,
            stasiunTujuanId,
          },
        },
      });

      if (!rute) {
        rute = await tx.rute.create({
          data: {
            stasiunAsalId,
            stasiunTujuanId,
            jarakKm,
          },
        });
      }

      const tarifEntries: Array<{ kelas: 'EKSEKUTIF' | 'BISNIS' | 'EKONOMI'; harga: number }> = [];
      if (tarifEksekutif > 0) tarifEntries.push({ kelas: 'EKSEKUTIF', harga: tarifEksekutif });
      if (tarifBisnis > 0) tarifEntries.push({ kelas: 'BISNIS', harga: tarifBisnis });
      if (tarifEkonomi > 0) tarifEntries.push({ kelas: 'EKONOMI', harga: tarifEkonomi });

      for (const entry of tarifEntries) {
        await tx.tarif.upsert({
          where: {
            ruteId_kelas: {
              ruteId: rute.id,
              kelas: entry.kelas,
            },
          },
          update: {
            harga: entry.harga,
          },
          create: {
            ruteId: rute.id,
            kelas: entry.kelas,
            harga: entry.harga,
          },
        });
      }

      return tx.jadwal.create({
        data: {
          keretaId,
          ruteId: rute.id,
          waktuBerangkat: berangkatDate,
          waktuTiba: tibaDate,
        },
        include: {
          kereta: true,
          rute: {
            include: {
              stasiunAsal: true,
              stasiunTujuan: true,
              tarif: true,
            },
          },
        },
      });
    });

    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/admin/jadwal error:', error);
    return NextResponse.json(
      { success: false, error: 'Gagal menyimpan jadwal perjalanan ke database.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const authError = await verifyAdmin();
  if (authError) return authError;

  try {
    const id = request.nextUrl.searchParams.get('id');
    if (!id) {
      return NextResponse.json(
        { success: false, error: 'ID jadwal tidak ditemukan.' },
        { status: 400 }
      );
    }

    await prisma.jadwal.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const prismaCode = (error as { code?: string })?.code;
    if (prismaCode === 'P2003') {
      return NextResponse.json(
        {
          success: false,
          error: 'Jadwal tidak bisa dihapus karena sudah memiliki data pemesanan tiket penumpang.',
        },
        { status: 400 }
      );
    }
    console.error('DELETE /api/admin/jadwal error:', error);
    return NextResponse.json(
      { success: false, error: 'Gagal menghapus jadwal.' },
      { status: 500 }
    );
  }
}