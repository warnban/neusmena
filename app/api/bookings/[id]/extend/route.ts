import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { bookingStayNights, prepaidNights } from "@/lib/booking-payment-due";
import { contractAfterStayNightDelta, unpaidNightTariff } from "@/lib/stay-contract";
import { assertHotelWrite } from "@/lib/permissions";
import { mskDateKey, mskDayAfter, mskNightDiff, parseMskDateKey } from "@/lib/msk-time";
import { apiErrorMessage } from "@/lib/api-error";
import { assertPlaceFreeInTx, hasBookingDateOverlap, PlaceTakenError } from "@/lib/booking-availability.server";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session?.seatId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const booking = await prisma.booking.findUnique({
      where: { id: params.id },
      include: { room: true, hotel: true },
    });
    if (!booking || booking.hotel.seatId !== session.seatId) {
      return NextResponse.json({ error: "Бронь не найдена" }, { status: 404 });
    }
    if (booking.status === "cancelled" || booking.status === "checkedout") {
      return NextResponse.json({ error: "Нельзя изменить срок этой брони" }, { status: 400 });
    }

    const auth = await assertHotelWrite(session, booking.hotelId);
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const body = await req.json();
    const prevCheckInKey = mskDateKey(booking.checkIn);
    const prevCheckOutKey = mskDateKey(booking.checkOut);
    const notCheckedIn = booking.status === "new" || booking.status === "confirmed";

    const requestedCheckIn = body.checkIn ? String(body.checkIn).slice(0, 10) : prevCheckInKey;
    if (requestedCheckIn !== prevCheckInKey && !notCheckedIn) {
      return NextResponse.json({ error: "Дату заезда можно изменить только до заселения" }, { status: 400 });
    }
    if (requestedCheckIn !== prevCheckInKey && requestedCheckIn < mskDateKey()) {
      return NextResponse.json({ error: "Дата заезда не может быть в прошлом" }, { status: 400 });
    }
    const checkInKey = requestedCheckIn;
    const checkInChanged = checkInKey !== prevCheckInKey;

    let newCheckOutKey: string;
    if (body.checkOut) {
      newCheckOutKey = String(body.checkOut).slice(0, 10);
    } else if (checkInChanged && !body.days) {
      // Перенос заезда без новой даты выезда — сохраняем количество ночей.
      const base = parseMskDateKey(checkInKey);
      base.setUTCDate(base.getUTCDate() + mskNightDiff(prevCheckInKey, prevCheckOutKey));
      newCheckOutKey = base.toISOString().slice(0, 10);
    } else {
      const days = Math.round(Number(body.days) || 0);
      if (!days) {
        return NextResponse.json({ error: "Укажите дату выезда или количество дней" }, { status: 400 });
      }
      const base = parseMskDateKey(prevCheckOutKey);
      base.setUTCDate(base.getUTCDate() + days);
      newCheckOutKey = base.toISOString().slice(0, 10);
    }

    const minCheckOutKey = mskDayAfter(checkInKey);

    if (newCheckOutKey < minCheckOutKey) {
      return NextResponse.json({ error: "Дата выезда должна быть позже даты заезда" }, { status: 400 });
    }

    if (newCheckOutKey === prevCheckOutKey && !checkInChanged) {
      return NextResponse.json(
        { error: notCheckedIn ? "Выберите другие даты" : "Выберите другую дату выезда" },
        { status: 400 }
      );
    }

    // Перенос заезда проверяет весь новый период, продление — только добавленные ночи.
    const needsPlaceCheck = checkInChanged || newCheckOutKey > prevCheckOutKey;
    if (needsPlaceCheck) {
      const conflict = await hasBookingDateOverlap({
        hotelId: booking.hotelId,
        checkIn: checkInKey,
        checkOut: newCheckOutKey,
        roomId: booking.bedId ? undefined : booking.roomId,
        bedId: booking.bedId ?? undefined,
        excludeBookingId: booking.id,
      });
      if (conflict) {
        const blocking = await prisma.booking.findFirst({
          where: {
            hotelId: booking.hotelId,
            id: { not: booking.id },
            status: { in: ["new", "confirmed"] },
            checkIn: { lt: parseMskDateKey(newCheckOutKey) },
            checkOut: { gt: parseMskDateKey(checkInChanged ? checkInKey : prevCheckOutKey) },
            ...(booking.bedId ? { bedId: booking.bedId } : { bedId: null, roomId: booking.roomId }),
          },
          orderBy: { checkIn: "asc" },
          select: { id: true, guestName: true, checkIn: true },
        });
        return NextResponse.json(
          {
            error: blocking
              ? `Место занято: с ${mskDateKey(blocking.checkIn).split("-").reverse().join(".")} забронировано гостем ${blocking.guestName}`
              : "На эти даты уже есть другая бронь или размещение организации",
            blockingBooking: blocking
              ? { id: blocking.id, guestName: blocking.guestName, checkIn: blocking.checkIn }
              : null,
          },
          { status: 409 }
        );
      }
    }

    const newCheckIn = parseMskDateKey(checkInKey);
    const newCheckOut = parseMskDateKey(newCheckOutKey);
    const extendTx = await prisma.transaction.findMany({
      where: { bookingId: booking.id, category: "accommodation", cancelledAt: null },
    });
    const prevNights = mskNightDiff(prevCheckInKey, prevCheckOutKey);
    const nightDelta = mskNightDiff(checkInKey, newCheckOutKey) - prevNights;
    const extendTariff = unpaidNightTariff({
      amount: booking.amount,
      paid: booking.paid,
      stayNights: bookingStayNights(booking),
      prepaidNights: prepaidNights(booking, undefined, extendTx),
      fallbackTariff: Math.max(0, booking.room.price),
    });
    const newAmount = contractAfterStayNightDelta(booking.amount, nightDelta, extendTariff);
    const amountDelta = newAmount - booking.amount;

    const saved = await prisma.$transaction(async (tx) => {
      if (needsPlaceCheck) {
        await assertPlaceFreeInTx(tx, {
          hotelId: booking.hotelId,
          roomId: booking.roomId,
          bedId: booking.bedId,
          checkIn: checkInKey,
          checkOut: newCheckOutKey,
          excludeBookingId: booking.id,
        });
      }
      const updated = await tx.booking.update({
        where: { id: booking.id },
        data: {
          checkIn: newCheckIn,
          checkOut: newCheckOut,
          amount: newAmount,
        },
      });
      // Доп. соглашение — только к уже подписанному при заселении договору.
      const stayAmendment = notCheckedIn
        ? null
        : await tx.stayAmendment.create({
            data: {
              bookingId: booking.id,
              prevCheckOut: booking.checkOut,
              prevAmount: booking.amount,
              prevNights,
              newCheckOut,
              newAmount,
              nightDelta,
              amountDelta,
            },
          });
      return { updated, stayAmendment };
    }).catch((e) => {
      if (e instanceof PlaceTakenError) return null;
      throw e;
    });
    if (!saved) {
      return NextResponse.json({ error: new PlaceTakenError().message }, { status: 409 });
    }
    const { updated, stayAmendment } = saved;

    return NextResponse.json({
      ok: true,
      booking: updated,
      stayAmendment,
      previousCheckIn: booking.checkIn.toISOString(),
      previousCheckOut: booking.checkOut.toISOString(),
      previousCheckOutKey: prevCheckOutKey,
      previousAmount: booking.amount,
      previousNights: prevNights,
      nightDelta,
      amountDelta,
      extended: newCheckOutKey > prevCheckOutKey,
    });
  } catch (e) {
    console.error("[extend]", e);
    return NextResponse.json({ error: apiErrorMessage(e, "Не удалось изменить срок проживания") }, { status: 500 });
  }
}
