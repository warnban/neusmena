import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { syncScheduledCleaning, hkTimeNow, formatHkPlaceLabel } from "@/lib/housekeeping";
import { assertHotelAccess } from "@/lib/permissions";
import { mskDateKey, parseMskDateKey } from "@/lib/msk-time";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session?.seatId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const hotelId = req.nextUrl.searchParams.get("hotelId");

  let hotelIds: string[];
  if (session.role === "owner") {
    const hotels = await prisma.hotel.findMany({ where: { seatId: session.seatId }, select: { id: true } });
    hotelIds = hotels.map((h) => h.id);
  } else {
    const staff = await prisma.staff.findFirst({
      where: { userId: session.userId, seatId: session.seatId },
      include: { hotels: true },
    });
    hotelIds = staff?.hotels.map((h) => h.hotelId) ?? [];
  }
  if (hotelId && hotelId !== "all" && !hotelIds.includes(hotelId)) {
    return NextResponse.json({ error: "Нет доступа к отелю" }, { status: 403 });
  }

  const filter = {
    hotelId: hotelId && hotelId !== "all" ? hotelId : { in: hotelIds },
  };

  await syncScheduledCleaning(
    prisma,
    hotelId && hotelId !== "all" ? [hotelId] : hotelIds
  );

  const tasks = await prisma.hkTask.findMany({
    where: filter,
    orderBy: [{ status: "asc" }, { time: "asc" }],
  });

  return NextResponse.json({ tasks });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.seatId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const hotelId = String(body.hotelId ?? "");
  const roomId = body.roomId ? String(body.roomId) : null;
  const bedId = body.bedId ? String(body.bedId) : null;
  const resetsCycle = body.resetsCycle !== false;
  let roomNumber = body.roomNumber ? String(body.roomNumber).trim() : "";
  const type = body.type ? String(body.type).trim() : resetsCycle ? "Внеплановый перестил" : "Перестил без сдвига срока";

  if (!hotelId || (!roomNumber && !roomId)) {
    return NextResponse.json({ error: "Заполните обязательные поля" }, { status: 400 });
  }

  const access = await assertHotelAccess(session, hotelId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  if (!roomNumber && roomId) {
    const room = await prisma.room.findUnique({ where: { id: roomId }, select: { number: true } });
    const bed = bedId ? await prisma.bed.findUnique({ where: { id: bedId }, select: { label: true } }) : null;
    roomNumber = room ? (bed ? formatHkPlaceLabel(room.number, bed.label) : room.number) : "";
  }
  if (!roomNumber) return NextResponse.json({ error: "Место не найдено" }, { status: 400 });

  const open = await prisma.hkTask.findFirst({
    where: {
      hotelId,
      roomId,
      bedId,
      status: { in: ["pending", "in_progress"] },
    },
  });
  if (open) {
    return NextResponse.json({ error: "На это место уже есть задача в списке на сегодня" }, { status: 400 });
  }

  const task = await prisma.hkTask.create({
    data: {
      hotelId,
      roomId,
      bedId,
      roomNumber,
      type,
      category: "scheduled",
      assignee: "—",
      priority: "normal",
      time: hkTimeNow(),
      est: "45 мин",
      dueOn: parseMskDateKey(mskDateKey()),
      resetsCycle,
    },
  });

  return NextResponse.json({ ok: true, task });
}
