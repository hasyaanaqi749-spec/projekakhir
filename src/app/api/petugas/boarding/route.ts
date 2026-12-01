import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireRole } from '@/lib/auth';

// 1. GET: Cek / Verifikasi Tiket Sebelum Boarding (Khusus PETUGAS / ADMIN)
export async function GET(request: Request) {
  try {
    await requireRole(['PETUGAS', 'ADMIN']);
  } catch (authErr) {
    const msg = authErr instanceof Error ? authErr.message : '';
    return NextResponse.json(
      {
        success: false,
        message:
          msg === 'FORBIDDEN'
            ? 'Akses ditolak. Khusus Petugas atau Admin.'
            : 'Silakan login sebagai Petugas atau Admin.',
      },
      { status: msg === 'FORBIDDEN' ? 403 : 401 }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const kodeBooking = searchParams.get('kodeBooking');

    if (!kodeBooking) {
      const listTiket = await prisma.pemesanan.findMany({
        where: {
          statusPembayaran: 'PAID',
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
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
      });

      return NextResponse.json({ success: true, data: listTiket });
    }

    const cleanKode = kodeBooking.trim().toUpperCase();
    const booking = await prisma.pemesanan.findUnique({
      where: {
        kodeBooking: cleanKode,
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
        },
      },
    });

    if (!booking) {
      return NextResponse.json(
        { success: false, message: `Kode booking "${cleanKode}" tidak ditemukan di sistem.` },
        { status: 404 }
      );
    }

    if (booking.statusPembayaran !== 'PAID') {
      return NextResponse.json(
        {
          success: false,
          message: `Tiket belum dapat di-boarding karena status pembayaran masih ${booking.statusPembayaran}. Harap lunasi pembayaran terlebih dahulu.`,
          data: booking,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Tiket valid dan siap untuk proses boarding.',
      data: booking,
    });
  } catch (error: unknown) {
    console.error('Error checking boarding ticket:', error);
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : 'Gagal memeriksa data boarding.',
      },
      { status: 500 }
    );
  }
}

// 2. POST: Eksekusi Boarding (Khusus PETUGAS / ADMIN)
export async function POST(request: Request) {
  try {
    await requireRole(['PETUGAS', 'ADMIN']);
  } catch (authErr) {
    const msg = authErr instanceof Error ? authErr.message : '';
    return NextResponse.json(
      {
        success: false,
        message:
          msg === 'FORBIDDEN'
            ? 'Akses ditolak. Khusus Petugas atau Admin.'
            : 'Silakan login sebagai Petugas atau Admin.',
      },
      { status: msg === 'FORBIDDEN' ? 403 : 401 }
    );
  }

  try {
    const body = await request.json();
    const kodeBooking = body.kodeBooking ? String(body.kodeBooking).trim().toUpperCase() : '';

    if (!kodeBooking) {
      return NextResponse.json(
        { success: false, message: 'Kode booking wajib diisi.' },
        { status: 400 }
      );
    }

    const booking = await prisma.pemesanan.findUnique({
      where: {
        kodeBooking,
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
        },
      },
    });

    if (!booking) {
      return NextResponse.json(
        { success: false, message: `Tiket dengan kode booking "${kodeBooking}" tidak ditemukan.` },
        { status: 404 }
      );
    }

    if (booking.statusPembayaran !== 'PAID') {
      return NextResponse.json(
        {
          success: false,
          message: `Boarding ditolak: Status tiket masih ${booking.statusPembayaran}. Tiket harus berstatus PAID (Lunas).`,
        },
        { status: 400 }
      );
    }

    const semuaSudahBoarding =
      booking.detailTiket.length > 0 &&
      booking.detailTiket.every((t) => t.statusTiket === 'BOARDED');

    if (semuaSudahBoarding) {
      return NextResponse.json(
        {
          success: false,
          message: `Tiket ${booking.kodeBooking} (${booking.user.nama}) sudah pernah di-boarding sebelumnya. Tidak dapat digunakan dua kali.`,
        },
        { status: 400 }
      );
    }

    await prisma.detailTiket.updateMany({
      where: {
        pemesananId: booking.id,
      },
      data: {
        statusTiket: 'BOARDED',
      },
    });

    const namaPenumpang = booking.detailTiket[0]?.penumpangNama || booking.user.nama;

    return NextResponse.json({
      success: true,
      message: `Tiket ${booking.kodeBooking} (${namaPenumpang}) BERHASIL DI-BOARDING! Silakan masuk ke gerbong.`,
      data: {
        kodeBooking: booking.kodeBooking,
        penumpang: namaPenumpang,
        kereta: booking.jadwal.kereta.namaKereta,
        rute: `${booking.jadwal.rute.stasiunAsal.namaStasiun} \u2192 ${booking.jadwal.rute.stasiunTujuan.namaStasiun}`,
        statusTiket: 'BOARDED',
        waktuBoarding: new Date().toISOString(),
      },
    });
  } catch (error: unknown) {
    console.error('Error boarding ticket:', error);
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : 'Gagal memproses boarding tiket.',
      },
      { status: 500 }
    );
  }
}