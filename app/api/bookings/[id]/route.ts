import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { assertBookingWrite } from "@/lib/booking-auth.server";
import { canManageSettings } from "@/lib/permissions";

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await assertBookingWrite(await getSession(), params.id);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!canManageSettings(auth.session.role)) {
    return NextResponse.json({ error: "Удалять брони могут только владелец или управляющий" }, { status: 403 });
  }

  const booking = auth.booking;
  if (booking.status === "checkedin") {
    return NextResponse.json({ error: "Гость проживает — сначала выселите его" }, { status: 400 });
  }

  const [activePayments, refunds] = await Promise.all([
    prisma.transaction.count({ where: { bookingId: booking.id, cancelledAt: null } }),
    prisma.refundRecord.count({ where: { bookingId: booking.id } }),
  ]);
  if (activePayments > 0 || refunds > 0) {
    return NextResponse.json(
      {
        error: refunds > 0
          ? "По брони оформлен возврат — удалить её нельзя, отмените бронь"
          : "По брони есть оплаты — сначала отмените их во вкладке «История»",
      },
      { status: 400 }
    );
  }

  await prisma.$transaction([
    prisma.transaction.updateMany({ where: { bookingId: booking.id }, data: { bookingId: null } }),
    prisma.serviceSale.updateMany({ where: { bookingId: booking.id }, data: { bookingId: null } }),
    prisma.hkTask.updateMany({ where: { bookingId: booking.id }, data: { bookingId: null } }),
    prisma.booking.delete({ where: { id: booking.id } }),
  ]);

  return NextResponse.json({ ok: true });
}
