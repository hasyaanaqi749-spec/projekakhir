import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSessionUser } from '@/lib/auth';

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user || !user.id) {
      return NextResponse.json(
        {
          success: false,
          error: 'Silakan login terlebih dahulu untuk mengaktifkan notifikasi.',
        },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { endpoint, keys } = body;

    if (!endpoint || !keys || !keys.p256dh || !keys.auth) {
      return NextResponse.json(
        { success: false, error: 'Payload PushSubscription tidak lengkap.' },
        { status: 400 }
      );
    }

    const existingSubscription = await prisma.pushSubscription.findFirst({
      where: { endpoint },
    });

    let subscription;

    if (existingSubscription) {
      subscription = await prisma.pushSubscription.update({
        where: { id: existingSubscription.id },
        data: {
          keysP256dh: keys.p256dh,
          keysAuth: keys.auth,
          userId: user.id,
        },
      });
    } else {
      subscription = await prisma.pushSubscription.create({
        data: {
          endpoint,
          keysP256dh: keys.p256dh,
          keysAuth: keys.auth,
          userId: user.id,
        },
      });
    }

    return NextResponse.json({
      success: true,
      message: 'Notifikasi perjalanan berhasil diaktifkan.',
      subscriptionId: subscription.id,
    });
  } catch (err: unknown) {
    console.error('Error POST /api/push/subscribe:', err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan langganan notifikasi ke server.',
      },
      { status: 500 }
    );
  }
}