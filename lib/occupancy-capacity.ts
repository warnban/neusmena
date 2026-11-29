import type { Bed, Booking, Room, RoomStatus } from "@/lib/types";
import { mskAddDays, mskDateKey, parseMskDateKey } from "@/lib/msk-time";

const LIVE_OCCUPIED_STATUSES: RoomStatus[] = ["occupied", "checkin", "checkout"];

function isLiveOccupied(status: RoomStatus): boolean {
  return LIVE_OCCUPIED_STATUSES.includes(status);
}

function bedsInRoom(roomId: string, beds: Bed[]): number {
  return beds.filter((b) => b.roomId === roomId).length;
}

/** Продаваемые единицы: отдельный номер = 1, общая комната = число коек. */
export function sellableUnits(rooms: Room[], beds: Bed[] = []): number {
  return rooms.reduce((sum, room) => {
    if (room.kind === "dorm") {
      const count = bedsInRoom(room.id, beds);
      return sum + (count > 0 ? count : 0);
    }
    return sum + 1;
  }, 0);
}

const MS_DAY = 86_400_000;

function dayIndex(key: string): number {
  return Math.round(parseMskDateKey(key).getTime() / MS_DAY);
}

function asDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function stayEndKey(checkIn: Date | string, checkOut: Date | string, actualOut?: Date | string | null): string {
  const planned = mskDateKey(asDate(checkOut));
  if (!actualOut) return planned;
  const actual = mskDateKey(asDate(actualOut));
  if (actual >= planned) return planned;
  const start = mskDateKey(asDate(checkIn));
  return actual < start ? start : actual;
}

export type OccupancyOrganizationStay = {
  status: string;
  hotelId: string;
  /** Конец договора. Продление проживания раньше не сдвигало даты комнат. */
  checkOut?: Date | string;
  rooms: {
    roomId: string;
    bedId?: string | null;
    status?: string;
    checkIn: Date | string;
    checkOut: Date | string;
    checkedOutAt?: Date | string | null;
  }[];
};

function orgRoomStillIn(roomStay: { status?: string; checkedOutAt?: Date | string | null }): boolean {
  if (roomStay.checkedOutAt) return false;
  if (roomStay.status && roomStay.status !== "active") return false;
  return true;
}

/**
 * Активная комната, у которой свой выезд уже прошёл, а договор ещё идёт,
 * занимает место до выезда проживания. Так бывает после «Продлить»:
 * дата проживания сдвигается, а строки комнат остаются со старым выездом.
 * Будущий выезд комнаты короче договора не трогаем — его поставили отдельно.
 */
function plannedOrgCheckOut(
  stay: OccupancyOrganizationStay,
  roomStay: OccupancyOrganizationStay["rooms"][number],
  today: string
): Date | string {
  if (stay.status !== "active" || !stay.checkOut || !orgRoomStillIn(roomStay)) return roomStay.checkOut;
  const roomOut = mskDateKey(asDate(roomStay.checkOut));
  const stayOut = mskDateKey(asDate(stay.checkOut));
  if (roomOut < stayOut && roomOut < today) return stay.checkOut;
  return roomStay.checkOut;
}

/** Новая дата выезда комнаты, когда двигают выезд всего проживания. null — комнату не трогать. */
export function nextOrganizationRoomCheckOut(
  previousStayCheckOut: Date | string,
  nextStayCheckOut: Date | string,
  room: { status?: string; checkOut: Date | string; checkedOutAt?: Date | string | null }
): Date | string | null {
  if (!orgRoomStillIn(room)) return null;
  const prev = mskDateKey(asDate(previousStayCheckOut));
  const next = mskDateKey(asDate(nextStayCheckOut));
  const roomOut = mskDateKey(asDate(room.checkOut));
  if (next > prev && roomOut === prev) return nextStayCheckOut;
  if (next < prev && roomOut > next) return nextStayCheckOut;
  return null;
}

function unitsForOrgPlace(roomStay: OccupancyOrganizationStay["rooms"][number], rooms: Room[], beds: Bed[]): number {
  if (roomStay.bedId) return 1;
  const room = rooms.find((item) => item.id === roomStay.roomId);
  if (room?.kind !== "dorm") return 1;
  const count = beds.filter((bed) => bed.roomId === room.id).length;
  return count > 0 ? count : 1;
}

export type OccupancySpan = { checkIn: string; checkOut: string; units: number };

/** Неотменённые брони и размещения организаций. Выезд раньше плана обрезает ночи. */
export function occupancySpans(
  bookings: Booking[],
  organizationStays: OccupancyOrganizationStay[] = [],
  rooms: Room[] = [],
  beds: Bed[] = [],
  today = mskDateKey()
): OccupancySpan[] {
  const spans: OccupancySpan[] = [];
  for (const booking of bookings) {
    if (booking.status === "cancelled") continue;
    const checkIn = mskDateKey(asDate(booking.checkIn));
    const checkOut = stayEndKey(
      booking.checkIn,
      booking.checkOut,
      booking.status === "checkedout" ? booking.checkedOutAt : null
    );
    if (checkOut > checkIn) spans.push({ checkIn, checkOut, units: 1 });
  }
  for (const stay of organizationStays) {
    if (stay.status === "cancelled") continue;
    for (const roomStay of stay.rooms) {
      const checkIn = mskDateKey(asDate(roomStay.checkIn));
      const plannedOut = plannedOrgCheckOut(stay, roomStay, today);
      const checkOut = stayEndKey(roomStay.checkIn, plannedOut, roomStay.checkedOutAt);
      if (checkOut <= checkIn) continue;
      spans.push({ checkIn, checkOut, units: unitsForOrgPlace(roomStay, rooms, beds) });
    }
  }
  return spans;
}

export function countOccupiedNights(spans: OccupancySpan[], from: string, to: string): number {
  let nights = 0;
  for (const span of spans) {
    const start = span.checkIn > from ? span.checkIn : from;
    const end = span.checkOut < to ? span.checkOut : to;
    if (end > start) nights += (dayIndex(end) - dayIndex(start)) * span.units;
  }
  return nights;
}

export function occupancyOnDate(
  bookings: Booking[],
  rooms: Room[],
  beds: Bed[],
  date: Date | string,
  organizationStays: OccupancyOrganizationStay[] = [],
  today = mskDateKey()
): { occupied: number; capacity: number; pct: number } {
  const key = typeof date === "string" ? date : mskDateKey(date);
  const capacity = sellableUnits(rooms, beds);
  const occupied = countOccupiedNights(
    occupancySpans(bookings, organizationStays, rooms, beds, today),
    key,
    mskAddDays(key, 1)
  );
  const pct = capacity > 0 ? Math.min(100, Math.round((occupied / capacity) * 100)) : 0;
  return { occupied, capacity, pct };
}

export function isActiveBookingOnDate(booking: Booking, date: Date): boolean {
  return countOccupiedUnits([booking], date) > 0;
}

/** Занятые единицы на дату: неотменённая бронь на эту ночь, ещё без заезда тоже. */
export function countOccupiedUnits(bookings: Booking[], date: Date): number {
  return occupancyOnDate(bookings, [], [], date).occupied;
}

export function calcOccupancyPct(
  bookings: Booking[],
  rooms: Room[],
  beds: Bed[],
  date: Date
): number {
  return occupancyOnDate(bookings, rooms, beds, date).pct;
}

export function calcOccupancyPctByDateKey(
  bookings: Booking[],
  rooms: Room[],
  beds: Bed[],
  dateKey: string
): number {
  return occupancyOnDate(bookings, rooms, beds, dateKey).pct;
}

export function occupancySnapshot(
  bookings: Booking[],
  rooms: Room[],
  beds: Bed[],
  date: Date = new Date()
): { occupied: number; capacity: number; pct: number } {
  return occupancyOnDate(bookings, rooms, beds, date);
}

/** Занятые единицы «прямо сейчас» по статусам номеров и коек. */
export function countLiveOccupiedUnits(rooms: Room[], beds: Bed[]): number {
  let occupied = 0;
  for (const room of rooms) {
    if (room.kind === "dorm") {
      occupied += beds.filter(
        (b) => b.roomId === room.id && isLiveOccupied(b.status)
      ).length;
    } else if (isLiveOccupied(room.status)) {
      occupied += 1;
    }
  }
  return occupied;
}

export function liveOccupancySnapshot(
  rooms: Room[],
  beds: Bed[]
): { occupied: number; capacity: number; pct: number } {
  const capacity = sellableUnits(rooms, beds);
  const occupied = countLiveOccupiedUnits(rooms, beds);
  const pct = capacity > 0 ? Math.round((occupied / capacity) * 100) : 0;
  return { occupied, capacity, pct };
}

export function occupancyCapacityLabel(occupied: number, capacity: number): string {
  return `${occupied}/${capacity} мест`;
}
