import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSessionUser } from '@/lib/auth';

// GET: Ambil detail pemesanan berdasarkan kodeBooking (Hanya pemilik, Petugas, atau Admin)
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ kodeBooking: string }> }
) {
  try {
    const sessionUser = await getSessionUser();
    if (!sessionUser) {
      return NextResponse.json(
        {
          success: false,
          error: 'Silakan login terlebih dahulu untuk melihat detail e-tiket.',
        },
        { status: 401 }
      );
    }

    const { kodeBooking } = await context.params;
    const cleanCode = decodeURIComponent(kodeBooking).trim().toUpperCase();

    const pemesanan = await prisma.pemesanan.findUnique({
      where: { kodeBooking: cleanCode },
      include: {
        user: {
          select: { id: true, nama: true, email: true, phone: true },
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
              include: { gerbong: true },
            },
          },
        },
      },
    });

    if (!pemesanan) {
      return NextResponse.json(
        { success: false, error: `Kode booking ${cleanCode} tidak ditemukan.` },
        { status: 404 }
      );
    }

    const userRole = String(sessionUser.role || '').toUpperCase();
    const currentUserId = sessionUser.id;
    const isStaff = userRole === 'ADMIN' || userRole === 'PETUGAS';
    const isOwner = Boolean(currentUserId && pemesanan.userId === currentUserId);

    if (!isStaff && !isOwner) {
      return NextResponse.json(
        {
          success: false,
          error: 'Akses ditolak. Anda hanya dapat melihat tiket milik akun Anda sendiri.',
        },
        { status: 403 }
      );
    }

    let finalStatus = pemesanan.statusPembayaran;
    let finalDetailTiket = pemesanan.detailTiket;

    // Jika masih PENDING namun sudah lewat batas waktu bayar, batalkan & lepaskan kursi
    if (
      pemesanan.statusPembayaran === 'PENDING' &&
      new Date(pemesanan.expiredAt).getTime() < Date.now()
    ) {
      await prisma.$transaction(async (tx) => {
        await tx.pemesanan.update({
          where: { id: pemesanan.id },
          data: { statusPembayaran: 'CANCELLED' },
        });
        await tx.detailTiket.deleteMany({
          where: { pemesananId: pemesanan.id },
        });
      });
      finalStatus = 'CANCELLED';
      finalDetailTiket = [];
    }

    return NextResponse.json({
      success: true,
      data: {
        ...pemesanan,
        statusPembayaran: finalStatus,
        detailTiket: finalDetailTiket,
        totalBayar: Number(pemesanan.totalBayar),
        jadwal: {
          ...pemesanan.jadwal,
          rute: {
            ...pemesanan.jadwal.rute,
            jarakKm: Number(pemesanan.jadwal.rute.jarakKm),
          },
        },
      },
    });
  } catch (error) {
    console.error('Error GET /api/pemesanan/[kodeBooking]:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Gagal memuat data e-tiket.',
      },
      { status: 500 }
    );
  }
}

// PATCH: Konfirmasi Pembayaran (PENDING -> PAID) atau Pembatalan (PENDING -> CANCELLED + lepas kursi)
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ kodeBooking: string }> }
) {
  try {
    const sessionUser = await getSessionUser();
    if (!sessionUser) {
      return NextResponse.json(
        { success: false, error: 'Silakan login terlebih dahulu.' },
        { status: 401 }
      );
    }

    const { kodeBooking } = await context.params;
    const cleanCode = decodeURIComponent(kodeBooking).trim().toUpperCase();
    const body = await request.json().catch(() => ({}));
    const action = body?.action || 'PAY';

    const existing = await prisma.pemesanan.findUnique({
      where: { kodeBooking: cleanCode },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, error: 'Kode booking tidak ditemukan.' },
        { status: 404 }
      );
    }

    const userRole = String(sessionUser.role || '').toUpperCase();
    const currentUserId = sessionUser.id;
    const isAdmin = userRole === 'ADMIN';
    const isOwner = Boolean(currentUserId && existing.userId === currentUserId);

    if (!isAdmin && !isOwner) {
      return NextResponse.json(
        {
          success: false,
          error: 'Akses ditolak. Anda tidak berhak mengubah pemesanan ini.',
        },
        { status: 403 }
      );
    }

    if (action === 'CANCEL') {
      if (existing.statusPembayaran === 'PAID') {
        return NextResponse.json(
          {
            success: false,
            error: 'Pesanan yang sudah dibayar tidak dapat dibatalkan di sini.',
          },
          { status: 400 }
        );
      }

      const cancelled = await prisma.$transaction(async (tx) => {
        const updatedOrder = await tx.pemesanan.update({
          where: { id: existing.id },
          data: { statusPembayaran: 'CANCELLED' },
        });
        await tx.detailTiket.deleteMany({
          where: { pemesananId: existing.id },
        });
        return updatedOrder;
      });

      return NextResponse.json({
        success: true,
        message: 'Pemesanan telah dibatalkan dan kursi dilepas kembali.',
        data: { ...cancelled, totalBayar: Number(cancelled.totalBayar) },
      });
    }

    if (existing.statusPembayaran === 'CANCELLED') {
      return NextResponse.json(
        { success: false, error: 'Pesanan ini sudah kedaluwarsa atau dibatalkan.' },
        { status: 400 }
      );
    }

    if (existing.statusPembayaran === 'PAID') {
      return NextResponse.json({
        success: true,
        message: `Pembayaran untuk kode booking ${cleanCode} sudah lunas sebelumnya.`,
        data: {
          ...existing,
          totalBayar: Number(existing.totalBayar),
        },
      });
    }

    if (new Date(existing.expiredAt).getTime() < Date.now()) {
      await prisma.$transaction(async (tx) => {
        await tx.pemesanan.update({
          where: { id: existing.id },
          data: { statusPembayaran: 'CANCELLED' },
        });
        await tx.detailTiket.deleteMany({
          where: { pemesananId: existing.id },
        });
      });

      return NextResponse.json(
        {
          success: false,
          error:
            'Batas waktu pembayaran (15 menit) telah habis. Pesanan dibatalkan dan kursi telah dilepas kembali.',
        },
        { status: 400 }
      );
    }

    const updated = await prisma.pemesanan.update({
      where: { id: existing.id },
      data: { statusPembayaran: 'PAID' },
    });

    return NextResponse.json({
      success: true,
      message: `Pembayaran untuk kode booking ${cleanCode} berhasil dikonfirmasi!`,
      data: {
        ...updated,
        totalBayar: Number(updated.totalBayar),
      },
    });
  } catch (error) {
    console.error('Error PATCH /api/pemesanan/[kodeBooking]:', error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : 'Gagal memproses pembayaran.',
      },
      { status: 500 }
    );
  }
}