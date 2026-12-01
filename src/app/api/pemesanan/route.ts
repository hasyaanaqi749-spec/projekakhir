import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSessionUser } from '@/lib/auth';
import { z } from 'zod';

const createBookingSchema = z.object({
  jadwalId: z.string().uuid('Format jadwalId tidak valid.'),
  kelas: z.enum(['EKSEKUTIF', 'BISNIS', 'EKONOMI']),
  penumpang: z
    .array(
      z.object({
        nama: z.string().min(3, 'Nama penumpang minimal 3 karakter.').max(150),
        identitas: z
          .string()
          .min(10, 'Nomor identitas (NIK / Paspor) minimal 10 karakter.')
          .max(50),
        kursiId: z.string().uuid('Format kursiId tidak valid.'),
      })
    )
    .min(1, 'Minimal harus ada 1 penumpang.')
    .max(4, 'Maksimal 4 penumpang dalam 1 pemesanan.'),
});

// GET: Ambil riwayat pemesanan milik user login (atau berdasarkan kodeBooking dengan proteksi hak akses)
export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const kodeBooking = searchParams.get('kodeBooking');

  try {
    const sessionUser = await getSessionUser();
    const activeUserId = sessionUser?.id;

    if (!sessionUser || !activeUserId) {
      return NextResponse.json(
        {
          success: false,
          error: 'Silakan login untuk melihat riwayat pemesanan Anda.',
        },
        { status: 401 }
      );
    }

    if (kodeBooking) {
      const booking = await prisma.pemesanan.findUnique({
        where: { kodeBooking: kodeBooking.trim().toUpperCase() },
        include: {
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

      if (!booking) {
        return NextResponse.json(
          { success: false, error: 'Kode booking tidak ditemukan.' },
          { status: 404 }
        );
      }

      const role = String(sessionUser.role || '').toUpperCase();
      if (role !== 'ADMIN' && role !== 'PETUGAS' && booking.userId !== activeUserId) {
        return NextResponse.json(
          {
            success: false,
            error: 'Akses ditolak. Anda hanya dapat melihat tiket milik sendiri.',
          },
          { status: 403 }
        );
      }

      return NextResponse.json({
        success: true,
        data: {
          ...booking,
          totalBayar: Number(booking.totalBayar),
        },
      });
    }

    const bookings = await prisma.pemesanan.findMany({
      where: { userId: activeUserId },
      include: {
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
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({
      success: true,
      data: bookings.map((b) => ({
        ...b,
        totalBayar: Number(b.totalBayar),
      })),
    });
  } catch (error) {
    console.error('Error GET /api/pemesanan:', error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : 'Gagal mengambil riwayat pemesanan.',
      },
      { status: 500 }
    );
  }
}

// POST: Buat pemesanan tiket baru secara atomik (Anti Double-Booking + Auto-Release Expired Locks)
export async function POST(request: NextRequest) {
  try {
    const sessionUser = await getSessionUser();
    const activeUserId = sessionUser?.id;

    if (!activeUserId) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Sesi login tidak ditemukan. Silakan masuk terlebih dahulu sebelum memesan tiket.',
        },
        { status: 401 }
      );
    }

    const body = await request.json();
    const parsed = createBookingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || 'Data pemesanan tidak valid.',
        },
        { status: 400 }
      );
    }

    const { jadwalId, kelas, penumpang } = parsed.data;

    const kursiIds = penumpang.map((p) => p.kursiId);
    if (new Set(kursiIds).size !== kursiIds.length) {
      return NextResponse.json(
        {
          success: false,
          error: 'Tidak boleh memilih kursi yang sama untuk dua penumpang.',
        },
        { status: 400 }
      );
    }

    const jadwal = await prisma.jadwal.findUnique({
      where: { id: jadwalId },
      include: {
        rute: {
          include: { tarif: true },
        },
      },
    });

    if (!jadwal) {
      return NextResponse.json(
        { success: false, error: 'Jadwal keberangkatan tidak ditemukan.' },
        { status: 404 }
      );
    }

    const tarifKelas = jadwal.rute.tarif.find((t) => t.kelas === kelas);
    if (!tarifKelas) {
      return NextResponse.json(
        {
          success: false,
          error: `Tarif untuk kelas ${kelas} pada rute ini tidak tersedia.`,
        },
        { status: 400 }
      );
    }

    const kursiRecords = await prisma.kursi.findMany({
      where: {
        id: { in: kursiIds },
        gerbong: {
          keretaId: jadwal.keretaId,
          kelas,
        },
      },
    });

    if (kursiRecords.length !== kursiIds.length) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Salah satu kursi tidak sesuai dengan kereta atau kelas yang dipilih.',
        },
        { status: 400 }
      );
    }

    const hargaSatuan = Number(tarifKelas.harga);
    const totalBayar = hargaSatuan * penumpang.length;
    const kodeBooking = `RLK-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
    const now = new Date();
    const expiredAt = new Date(now.getTime() + 15 * 60 * 1000);

    const createdBooking = await prisma.$transaction(async (tx) => {
      // Lepaskan kursi dari pemesanan PENDING yang sudah melewati batas waktu bayar (15 menit)
      const expiredPending = await tx.pemesanan.findMany({
        where: {
          jadwalId,
          statusPembayaran: 'PENDING',
          expiredAt: { lt: now },
        },
        select: { id: true },
      });

      if (expiredPending.length > 0) {
        const expiredIds = expiredPending.map((o) => o.id);
        await tx.pemesanan.updateMany({
          where: { id: { in: expiredIds } },
          data: { statusPembayaran: 'CANCELLED' },
        });
        await tx.detailTiket.deleteMany({
          where: { pemesananId: { in: expiredIds } },
        });
      }

      // Cek ketersediaan kursi di dalam transaksi
      const bentrok = await tx.detailTiket.findFirst({
        where: {
          jadwalId,
          kursiId: { in: kursiIds },
          pemesanan: {
            statusPembayaran: {
              not: 'CANCELLED',
            },
          },
        },
        include: { kursi: true },
      });

      if (bentrok) {
        throw new Error(
          `CONFLICT:Kursi ${bentrok.kursi.nomorKursi} baru saja dipesan oleh penumpang lain.`
        );
      }

      return tx.pemesanan.create({
        data: {
          kodeBooking,
          userId: activeUserId,
          jadwalId,
          statusPembayaran: 'PENDING',
          totalBayar,
          expiredAt,
          detailTiket: {
            create: penumpang.map((p) => ({
              jadwalId,
              penumpangNama: p.nama.trim(),
              penumpangIdentitas: p.identitas.trim(),
              kursiId: p.kursiId,
              statusTiket: 'BOOKED',
            })),
          },
        },
        include: {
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
              kursi: { include: { gerbong: true } },
            },
          },
        },
      });
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Pemesanan tiket berhasil dibuat.',
        data: {
          ...createdBooking,
          totalBayar: Number(createdBooking.totalBayar),
        },
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    const errObj = error as { message?: string; code?: string };
    if (errObj?.message?.startsWith('CONFLICT:')) {
      return NextResponse.json(
        { success: false, error: errObj.message.replace('CONFLICT:', '') },
        { status: 409 }
      );
    }

    if (errObj?.code === 'P2002') {
      return NextResponse.json(
        {
          success: false,
          error: 'Kursi yang dipilih sudah terpesan oleh pengguna lain.',
        },
        { status: 409 }
      );
    }

    console.error('Error POST /api/pemesanan:', error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : 'Gagal menyimpan pemesanan tiket.',
      },
      { status: 500 }
    );
  }
}