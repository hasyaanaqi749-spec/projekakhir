import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSessionUser } from '@/lib/auth';

export async function GET(request: Request) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json(
        { success: false, error: 'Sesi login telah berakhir. Silakan login kembali.' },
        { status: 401 }
      );
    }

    if (!['PETUGAS', 'ADMIN'].includes(session.role)) {
      return NextResponse.json(
        { success: false, error: 'Akses Ditolak (403 Forbidden): Fitur ini khusus Petugas Gate dan Admin.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const action = searchParams.get('action');
    const query = searchParams.get('q') || searchParams.get('code') || '';

    if (action === 'history') {
      const todayWibStr = new Date().toLocaleDateString('en-CA', {
        timeZone: 'Asia/Jakarta',
      });
      const todayStart = new Date(`${todayWibStr}T00:00:00+07:00`);

      const boardedToday = await prisma.detailTiket.findMany({
        where: {
          statusTiket: 'BOARDED',
          pemesanan: {
            statusPembayaran: 'PAID',
          },
          createdAt: {
            gte: todayStart,
          },
        },
        include: {
          pemesanan: {
            select: {
              kodeBooking: true,
              statusPembayaran: true,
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
          kursi: {
            include: {
              gerbong: true,
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
        take: 50,
      });

      return NextResponse.json({
        success: true,
        data: boardedToday,
      });
    }

    if (!query.trim()) {
      return NextResponse.json(
        { success: false, error: 'Parameter kode booking atau nomor identitas wajib diisi.' },
        { status: 400 }
      );
    }

    const cleanCode = query.trim().toUpperCase();

    const booking = await prisma.pemesanan.findFirst({
      where: {
        OR: [
          { kodeBooking: cleanCode },
          { id: query },
          {
            detailTiket: {
              some: {
                OR: [
                  { id: query },
                  { penumpangIdentitas: query.trim() },
                ],
              },
            },
          },
        ],
      },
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
          orderBy: {
            penumpangNama: 'asc',
          },
        },
      },
    });

    if (!booking) {
      return NextResponse.json(
        { success: false, error: `Tiket dengan kode booking / identitas "${query}" tidak ditemukan.` },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: booking,
    });
  } catch (err: unknown) {
    console.error('Error GET /api/petugas/validasi:', err);
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Terjadi kesalahan sistem di server.',
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json(
        { success: false, error: 'Sesi berakhir atau tidak terautentikasi.' },
        { status: 401 }
      );
    }

    if (!['PETUGAS', 'ADMIN'].includes(session.role)) {
      return NextResponse.json(
        { success: false, error: 'Akses Ditolak: Hanya Petugas Gate atau Admin yang dapat memvalidasi tiket.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { detailTiketId, kodeBooking, all } = body;

    if (!detailTiketId && !kodeBooking) {
      return NextResponse.json(
        { success: false, error: 'detailTiketId atau kodeBooking wajib disertakan.' },
        { status: 400 }
      );
    }

    if (detailTiketId) {
      const ticket = await prisma.detailTiket.findUnique({
        where: { id: String(detailTiketId) },
        include: {
          pemesanan: true,
        },
      });

      if (!ticket) {
        return NextResponse.json(
          { success: false, error: 'Data tiket tidak ditemukan di sistem.' },
          { status: 404 }
        );
      }

      if (ticket.pemesanan.statusPembayaran !== 'PAID') {
        return NextResponse.json(
          {
            success: false,
            error: `Tiket belum lunas (status ${ticket.pemesanan.statusPembayaran}). Penumpang harus menyelesaikan pembayaran sebelum boarding.`,
          },
          { status: 400 }
        );
      }

      if (ticket.statusTiket === 'BOARDED') {
        return NextResponse.json(
          { success: false, error: 'Penumpang ini sudah melakukan boarding sebelumnya.' },
          { status: 400 }
        );
      }

      const updated = await prisma.detailTiket.update({
        where: { id: String(detailTiketId) },
        data: {
          statusTiket: 'BOARDED',
        },
      });

      return NextResponse.json({
        success: true,
        message: `Penumpang ${updated.penumpangNama} berhasil check-in (BOARDED).`,
        data: updated,
      });
    }

    if (kodeBooking && all) {
      const cleanKode = String(kodeBooking).toUpperCase().trim();
      const booking = await prisma.pemesanan.findUnique({
        where: { kodeBooking: cleanKode },
        include: { detailTiket: true },
      });

      if (!booking) {
        return NextResponse.json(
          { success: false, error: 'Kode booking tidak ditemukan.' },
          { status: 404 }
        );
      }

      if (booking.statusPembayaran !== 'PAID') {
        return NextResponse.json(
          {
            success: false,
            error: `Pemesanan ini berstatus ${booking.statusPembayaran}. Boarding ditolak karena belum lunas.`,
          },
          { status: 400 }
        );
      }

      const updatedBatch = await prisma.detailTiket.updateMany({
        where: {
          pemesananId: booking.id,
          statusTiket: 'BOOKED',
        },
        data: {
          statusTiket: 'BOARDED',
        },
      });

      return NextResponse.json({
        success: true,
        message: `Berhasil check-in ${updatedBatch.count} penumpang untuk kode booking ${booking.kodeBooking}.`,
        count: updatedBatch.count,
      });
    }

    return NextResponse.json({ success: false, error: 'Parameter permintaan tidak valid.' }, { status: 400 });
  } catch (err: unknown) {
    console.error('Error POST /api/petugas/validasi:', err);
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Gagal memproses validasi tiket.',
      },
      { status: 500 }
    );
  }
}