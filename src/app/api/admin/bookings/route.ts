import { NextResponse } from 'next/server';
import { Prisma, StatusBayar } from '@prisma/client';
import prisma from '@/lib/prisma';
import { requireRole } from '@/lib/auth';

async function checkAdmin() {
  try {
    await requireRole(['ADMIN']);
    return null;
  } catch (authErr) {
    const msg = authErr instanceof Error ? authErr.message : '';
    return NextResponse.json(
      {
        success: false,
        error:
          msg === 'FORBIDDEN'
            ? 'Akses ditolak. Khusus Admin.'
            : 'Silakan login sebagai Admin.',
      },
      { status: msg === 'FORBIDDEN' ? 403 : 401 }
    );
  }
}

// GET: Mengambil seluruh riwayat pemesanan tiket untuk admin
export async function GET(request: Request) {
  const denied = await checkAdmin();
  if (denied) return denied;

  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');
    const search = searchParams.get('search');

    const whereClause: Prisma.PemesananWhereInput = {};

    if (status && status !== 'SEMUA') {
      whereClause.statusPembayaran = status as StatusBayar;
    }

    if (search) {
      whereClause.OR = [
        { kodeBooking: { contains: search, mode: 'insensitive' } },
        { user: { nama: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const bookings = await prisma.pemesanan.findMany({
      where: whereClause,
      include: {
        user: {
          select: {
            id: true,
            nama: true,
            email: true,
            phone: true,
          },
        },
        jadwal: {
          include: {
            kereta: true,
            rute: {
              include: {
                stasiunAsal: true,
                stasiunTujuan: true,
              },
            },
          },
        },
        detailTiket: {
          include: {
            kursi: {
              include: {
                gerbong: true,
              },
            },
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return NextResponse.json({
      success: true,
      data: bookings,
    });
  } catch (error) {
    console.error('Error GET /api/admin/bookings:', error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : 'Gagal mengambil data pemesanan.',
      },
      { status: 500 }
    );
  }
}

// POST: Membuat data pemesanan tiket baru oleh Admin
export async function POST(request: Request) {
  const denied = await checkAdmin();
  if (denied) return denied;

  try {
    const body = await request.json();
    const {
      userId,
      jadwalId,
      penumpangNama,
      penumpangIdentitas,
      kursiId,
      totalBayar,
    } = body;

    let targetUserId = userId;
    if (!targetUserId) {
      const defaultUser = await prisma.user.findFirst();
      if (!defaultUser) {
        return NextResponse.json(
          { success: false, error: 'Belum ada data user terdaftar.' },
          { status: 400 }
        );
      }
      targetUserId = defaultUser.id;
    }

    let targetJadwalId = jadwalId;
    if (!targetJadwalId) {
      const defaultJadwal = await prisma.jadwal.findFirst();
      if (!defaultJadwal) {
        return NextResponse.json(
          { success: false, error: 'Belum ada jadwal kereta tersedia.' },
          { status: 400 }
        );
      }
      targetJadwalId = defaultJadwal.id;
    }

    let targetKursiId = kursiId;
    if (!targetKursiId) {
      const defaultKursi = await prisma.kursi.findFirst();
      if (!defaultKursi) {
        return NextResponse.json(
          { success: false, error: 'Belum ada data kursi tersedia.' },
          { status: 400 }
        );
      }
      targetKursiId = defaultKursi.id;
    }

    const kodeBooking = `RLK-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
    const expiredAt = new Date(Date.now() + 15 * 60 * 1000);

    const result = await prisma.pemesanan.create({
      data: {
        kodeBooking,
        userId: targetUserId,
        jadwalId: targetJadwalId,
        statusPembayaran: 'PAID',
        totalBayar: totalBayar || 550000,
        expiredAt,
        detailTiket: {
          create: {
            jadwalId: targetJadwalId,
            penumpangNama: penumpangNama || 'Penumpang Railink',
            penumpangIdentitas: penumpangIdentitas || '3201234567890001',
            kursiId: targetKursiId,
            statusTiket: 'BOOKED',
          },
        },
      },
      include: {
        detailTiket: true,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Pemesanan berhasil dibuat.',
      data: result,
    });
  } catch (error) {
    console.error('Error POST /api/admin/bookings:', error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : 'Gagal membuat pemesanan tiket.',
      },
      { status: 500 }
    );
  }
}