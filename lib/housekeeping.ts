import type { Prisma, PrismaClient } from "@prisma/client";
import type { HkTaskCategory } from "@/lib/types";
import { formatDormPlaceLabel } from "@/lib/dorm";
import { startOfDay } from "@/lib/housekeeping-utils";
import {
  hasSameGuestContinuation,
  openTurnoverTaskIdsToCancel,
  planLinenPlaces,
  type LinenPlace,
  type LinenStay,
  type LinenTask,
} from "@/lib/linen-cycle";
import { mskDateKey, parseMskDateKey } from "@/lib/msk-time";

/** Сколько часов убранный номер остаётся в списке уборки */
export const HK_DONE_VISIBLE_HOURS = 12;

export function formatHkPlaceLabel(roomNumber: string, bedLabel?: string | null): string {
  if (!bedLabel?.trim()) return roomNumber;
  return formatDormPlaceLabel(roomNumber, bedLabel);
}

export function formatHkDoneAge(completedAt: Date | string | null | undefined, updatedAt: Date | string): string {
  const d = completedAt ? new Date(completedAt) : new Date(updatedAt);
  if (Number.isNaN(d.getTime())) return "";
  const hours = Math.floor((Date.now() - d.getTime()) / 3600000);
  if (hours < 1) return "только что";
  if (hours < 24) return `${hours} ч`;
  const days = Math.floor(hours / 24);
  return `${days} д`;
}

export function isHkDoneVisible(
  completedAt: Date | string | null | undefined,
  updatedAt: Date | string,
  nowMs = Date.now()
): boolean {
  const d = completedAt ? new Date(completedAt) : new Date(updatedAt);
  if (Number.isNaN(d.getTime())) return false;
  return nowMs - d.getTime() < HK_DONE_VISIBLE_HOURS * 3600000;
}

export const HK_CATEGORY_LABELS: Record<HkTaskCategory, string> = {
  checkout: "Выезд",
  relocation: "Переселение",
  scheduled: "Плановая уборка",
};

export const HK_CATEGORY_TYPES: Record<HkTaskCategory, string> = {
  checkout: "Уборка после выезда",
  relocation: "Уборка после переселения",
  scheduled: "Плановая уборка (7 дней)",
};

export function hkTimeNow(): string {
  return new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}

export { startOfDay };

type Db = PrismaClient | Prisma.TransactionClient;

function linenStayFromBooking(row: {
  id: string;
  guestId: string | null;
  guestName: string;
  roomId: string;
  bedId: string | null;
  checkIn: Date;
  checkOut: Date;
  status: string;
}): LinenStay {
  return {
    id: row.id,
    identity: row.guestId ? `guest:${row.guestId}` : `booking:${row.id}`,
    name: row.guestName,
    roomId: row.roomId,
    bedId: row.bedId,
    checkIn: mskDateKey(row.checkIn),
    checkOut: mskDateKey(row.checkOut),
    occupied: row.status === "checkedin",
    skipWeekly: false,
  };
}

function linenTaskFromRow(row: {
  id: string;
  roomId: string | null;
  bedId: string | null;
  bookingId: string | null;
  organizationStayRoomId: string | null;
  category: "checkout" | "relocation" | "scheduled";
  status: "pending" | "in_progress" | "done";
  resetsCycle: boolean;
  dueOn: Date | null;
  completedAt: Date | null;
  createdAt: Date;
}): LinenTask {
  const completedOn =
    row.status === "done" ? mskDateKey(row.completedAt ?? row.createdAt) : null;
  return {
    id: row.id,
    roomId: row.roomId,
    bedId: row.bedId,
    bookingId: row.bookingId,
    stayId: row.bookingId ?? row.organizationStayRoomId,
    category: row.category,
    status: row.status,
    resetsCycle: row.resetsCycle,
    dueOn: row.dueOn ? mskDateKey(row.dueOn) : null,
    completedOn,
    createdOn: mskDateKey(row.createdAt),
  };
}

/** Не ставить перестил выезда, если на это место сразу остаётся тот же гость. */
export async function sameGuestKeepsBed(
  db: Db,
  leaving: { id: string; guestId: string | null; guestName: string; roomId: string; bedId: string | null; checkIn: Date; checkOut: Date }
): Promise<boolean> {
  if (!leaving.guestId) return false;
  const others = await db.booking.findMany({
    where: {
      id: { not: leaving.id },
      roomId: leaving.roomId,
      bedId: leaving.bedId,
      guestId: leaving.guestId,
      status: { in: ["new", "confirmed", "checkedin"] },
    },
    select: { id: true, guestId: true, guestName: true, roomId: true, bedId: true, checkIn: true, checkOut: true, status: true },
  });
  const stays = [linenStayFromBooking({ ...leaving, status: "checkedin" }), ...others.map((row) => linenStayFromBooking(row))];
  return hasSameGuestContinuation(stays[0]!, stays);
}

/** Снимает невыполненный перестил выезда, если тот же гость заселяется снова. */
export async function cancelSameGuestTurnover(db: Db, booking: {
  id: string;
  guestId: string | null;
  guestName: string;
  roomId: string;
  bedId: string | null;
  checkIn: Date;
  checkOut: Date;
}): Promise<void> {
  if (!booking.guestId) return;
  const [others, tasks] = await Promise.all([
    db.booking.findMany({
      where: {
        roomId: booking.roomId,
        bedId: booking.bedId,
        guestId: booking.guestId,
        status: { not: "cancelled" },
      },
      select: { id: true, guestId: true, guestName: true, roomId: true, bedId: true, checkIn: true, checkOut: true, status: true },
    }),
    db.hkTask.findMany({
      where: {
        roomId: booking.roomId,
        bedId: booking.bedId,
        status: { in: ["pending", "in_progress"] },
        category: { in: ["checkout", "relocation"] },
      },
    }),
  ]);
  const stays = others.map((row) => linenStayFromBooking(row));
  const incoming = linenStayFromBooking({ ...booking, status: "checkedin" });
  const ids = openTurnoverTaskIdsToCancel(incoming, stays, tasks.map(linenTaskFromRow));
  if (ids.length) await db.hkTask.deleteMany({ where: { id: { in: ids } } });
}

/** Создаёт задачи перестила по койкам: смена жильца и каждые 7 дней. */
export async function syncScheduledCleaning(prisma: PrismaClient, hotelIds: string[]) {
  if (!hotelIds.length) return;
  const today = mskDateKey();

  const [rooms, beds, bookings, orgRooms, tasks] = await Promise.all([
    prisma.room.findMany({
      where: { hotelId: { in: hotelIds } },
      select: { id: true, hotelId: true, number: true, kind: true },
    }),
    prisma.bed.findMany({
      where: { hotelId: { in: hotelIds } },
      select: { id: true, roomId: true, hotelId: true, label: true },
    }),
    prisma.booking.findMany({
      where: { hotelId: { in: hotelIds }, status: { not: "cancelled" } },
      select: {
        id: true,
        hotelId: true,
        guestId: true,
        guestName: true,
        roomId: true,
        bedId: true,
        checkIn: true,
        checkOut: true,
        status: true,
      },
    }),
    prisma.organizationStayRoom.findMany({
      where: { organizationStay: { hotelId: { in: hotelIds }, status: { not: "cancelled" } } },
      select: {
        id: true,
        roomId: true,
        bedId: true,
        roomNumber: true,
        checkIn: true,
        checkOut: true,
        status: true,
        organizationStayId: true,
        organizationStay: {
          select: {
            id: true,
            hotelId: true,
            organizationId: true,
            organization: { select: { name: true, skipWeeklyCleaning: true } },
          },
        },
      },
    }).catch(() => []),
    prisma.hkTask.findMany({ where: { hotelId: { in: hotelIds } } }),
  ]);

  const stays: LinenStay[] = [
    ...bookings.map((row) => linenStayFromBooking(row)),
    ...orgRooms.map((row) => ({
      id: row.id,
      identity: `org:${row.organizationStay.organizationId}`,
      name: row.organizationStay.organization.name,
      roomId: row.roomId,
      bedId: row.bedId,
      checkIn: mskDateKey(row.checkIn),
      checkOut: mskDateKey(row.checkOut),
      occupied: row.status === "active",
      skipWeekly: row.organizationStay.organization.skipWeeklyCleaning,
    })),
  ];
  const linenTasks = tasks.map(linenTaskFromRow);
  const roomById = new Map(rooms.map((room) => [room.id, room]));
  const places: (LinenPlace & { hotelId: string })[] = [];
  for (const room of rooms) {
    if (room.kind === "dorm") {
      for (const bed of beds.filter((item) => item.roomId === room.id)) {
        places.push({
          roomId: room.id,
          bedId: bed.id,
          hotelId: room.hotelId,
          label: formatHkPlaceLabel(room.number, bed.label),
        });
      }
    } else {
      places.push({ roomId: room.id, bedId: null, hotelId: room.hotelId, label: room.number });
    }
  }

  const plans = planLinenPlaces(places, stays, linenTasks, today);
  const autoTypes = new Set<string>([HK_CATEGORY_TYPES.checkout, HK_CATEGORY_TYPES.scheduled]);
  for (const plan of plans) {
    const wanted = plan.need?.kind === "scheduled" ? "scheduled" : plan.need ? "checkout" : null;
    const openAuto = tasks.filter(
      (task) =>
        (plan.bedId ? task.bedId === plan.bedId : !task.bedId && task.roomId === plan.roomId) &&
        (task.status === "pending" || task.status === "in_progress") &&
        autoTypes.has(task.type)
    );
    const drop = plan.occupantName ? openAuto.filter((task) => task.category !== wanted) : [];
    if (drop.length) {
      await prisma.hkTask.deleteMany({ where: { id: { in: drop.map((task) => task.id) } } });
    }
    const manualOpen = tasks.some(
      (task) =>
        (plan.bedId ? task.bedId === plan.bedId : !task.bedId && task.roomId === plan.roomId) &&
        (task.status === "pending" || task.status === "in_progress") &&
        !autoTypes.has(task.type)
    );
    const kept = openAuto.length - drop.length;
    const keepId = openAuto.find((task) => task.category === wanted)?.id;
    if (wanted && plan.occupantName && keepId) {
      await prisma.hkTask.deleteMany({
        where: {
          roomId: plan.roomId,
          bedId: plan.bedId,
          status: { in: ["pending", "in_progress"] },
          category: wanted,
          type: { in: Array.from(autoTypes) },
          id: { not: keepId },
        },
      });
    }
    if (!plan.need || kept > 0 || manualOpen) continue;
    const already = await prisma.hkTask.findFirst({
      where: {
        roomId: plan.roomId,
        bedId: plan.bedId,
        status: { in: ["pending", "in_progress"] },
        category: wanted ?? undefined,
        type: { in: Array.from(autoTypes) },
      },
      select: { id: true },
    });
    if (already) continue;
    const hotelId = places.find((item) => item.roomId === plan.roomId && item.bedId === plan.bedId)?.hotelId;
    const room = roomById.get(plan.roomId);
    if (!hotelId || !room) continue;
    const turnover = plan.need.kind === "turnover";
    const linked = turnover
      ? stays.find((stay) => stay.id === plan.turnoverStayId)
      : stays.find(
          (stay) => stay.occupied && stay.roomId === plan.roomId && (stay.bedId ?? null) === plan.bedId
        );
    const orgStay = orgRooms.find((row) => row.id === linked?.id);
    const guestStay = linked && !orgStay ? linked : null;
    await prisma.hkTask.create({
      data: {
        hotelId,
        roomId: plan.roomId,
        bedId: plan.bedId,
        bookingId: guestStay?.id ?? null,
        organizationStayId: orgStay?.organizationStayId ?? null,
        organizationStayRoomId: orgStay?.id ?? null,
        roomNumber: plan.label,
        type: turnover || plan.need.kind === "departure" ? HK_CATEGORY_TYPES.checkout : HK_CATEGORY_TYPES.scheduled,
        category: turnover || plan.need.kind === "departure" ? "checkout" : "scheduled",
        assignee: "—",
        priority: turnover ? "high" : "normal",
        status: "pending",
        time: hkTimeNow(),
        est: turnover ? "60 мин" : "45 мин",
        dueOn: parseMskDateKey(plan.need.dueOn),
        resetsCycle: true,
      },
    });
  }
}
