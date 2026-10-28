import type { Bed, Booking, Guest, Room, Transaction } from "@/lib/types";
import { formatDormPlaceLabel } from "@/lib/dorm";
import type { PaymentMethodDef } from "@/lib/payment-methods";
import { money, fmtDateRu } from "@/lib/format";
import { liveOccupancySnapshot, sellableUnits } from "@/lib/occupancy-capacity";
import {
  calcCashBalance,
  expenseAmount,
  isExpenseType,
  mergePaymentCodes,
  revenueAmount,
  transactionOnReportMskDay,
} from "@/lib/finance";
import { mskDateKey, parseMskDateKey, fmtMskDateTime } from "@/lib/msk-time";
import { txCategoryLabel } from "@/lib/tx-categories";
import { filterPaymentDueBookings, paymentDueInfo } from "@/lib/booking-payment-due";

const ACCOMMODATION = "accommodation";
const MS_DAY = 86_400_000;

export type DailyPmBreakdown = {
  code: string;
  accommodation: number;
  total: number;
};

export type DailyExpenseLine = {
  amount: number;
  label: string;
};

export type DailyGuestMoveLine = {
  place: string;
  name: string;
};

export type DailyForeignerMoves = {
  arrivals: DailyGuestMoveLine[];
  departures: DailyGuestMoveLine[];
};

/**
 * Заезды — иностранцы, заселённые в этот день по МСК (для старых броней без отметки времени — по дате заезда).
 * Выезды — иностранцы, которых в этот день отметили выехавшими.
 */
export function foreignerMovesForDay(
  bookings: Booking[],
  guests: Pick<Guest, "id" | "name" | "lastName" | "firstName" | "middleName" | "isForeigner">[],
  rooms: Pick<Room, "id" | "number">[],
  beds: Pick<Bed, "id" | "label">[],
  hotelId: string,
  dateKey: string
): DailyForeignerMoves {
  const guestById = new Map(guests.map((g) => [g.id, g]));
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const bedById = new Map(beds.map((b) => [b.id, b]));

  const line = (b: Booking): DailyGuestMoveLine => {
    const guest = b.guestId ? guestById.get(b.guestId) : undefined;
    const fio = guest ? [guest.lastName, guest.firstName, guest.middleName].filter(Boolean).join(" ") : "";
    const roomNumber = roomById.get(b.roomId)?.number ?? "";
    const bedLabel = b.bedId ? bedById.get(b.bedId)?.label ?? "" : "";
    return {
      place: bedLabel ? formatDormPlaceLabel(roomNumber, bedLabel) : roomNumber,
      name: fio || guest?.name || b.guestName,
    };
  };
  const byPlace = (a: DailyGuestMoveLine, b: DailyGuestMoveLine) =>
    a.place.localeCompare(b.place, "ru", { numeric: true });

  const foreign = bookings.filter(
    (b) => b.hotelId === hotelId && b.guestId && guestById.get(b.guestId)?.isForeigner
  );
  const arrivals = foreign
    .filter(
      (b) =>
        (b.status === "checkedin" || b.status === "checkedout") &&
        mskDateKey(new Date(b.checkedInAt ?? b.checkIn)) === dateKey
    )
    .map(line)
    .sort(byPlace);
  const departures = foreign
    .filter((b) => b.status === "checkedout" && b.checkedOutAt && mskDateKey(new Date(b.checkedOutAt)) === dateKey)
    .map(line)
    .sort(byPlace);
  return { arrivals, departures };
}

export type DailyDebtorLine = {
  bookingId: string;
  place: string;
  name: string;
  debt: number;
  nights: number;
};

/** Гости, которые на этот день не оплатили наступившие сутки — те же, что «Ожидается оплата сегодня» на дашборде. */
export function debtorsForDay(
  bookings: Booking[],
  rooms: Pick<Room, "id" | "number">[],
  beds: Pick<Bed, "id" | "label">[],
  transactions: Transaction[],
  dateKey: string
): DailyDebtorLine[] {
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const bedById = new Map(beds.map((b) => [b.id, b]));
  return filterPaymentDueBookings(bookings, dateKey, transactions)
    .map((b) => {
      const { debt, debtNights } = paymentDueInfo(b, dateKey, transactions);
      const roomNumber = roomById.get(b.roomId)?.number ?? "";
      const bedLabel = b.bedId ? bedById.get(b.bedId)?.label ?? "" : "";
      return {
        bookingId: b.id,
        place: bedLabel ? formatDormPlaceLabel(roomNumber, bedLabel) : roomNumber || "—",
        name: b.guestName,
        debt,
        nights: debtNights,
      };
    })
    .sort((a, b) => a.place.localeCompare(b.place, "ru", { numeric: true }));
}

export type DailyReportData = {
  occupancy: number;
  occupied: number;
  capacity: number;
  soldNights: number;
  availableNights: number;
  accommodationTotal: number;
  grandTotal: number;
  expensesTotal: number;
  expenseOnlyTotal: number;
  encashmentTotal: number;
  cashOpening: number;
  cashClosing: number;
  byPayment: DailyPmBreakdown[];
  expenseLines: DailyExpenseLine[];
  debtors: DailyDebtorLine[];
  dayAdminName: string;
  nightAdminName: string;
};

function sameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

function countDayOccupancy(
  bookings: Booking[],
  rooms: Room[],
  beds: Bed[],
  dateKey: string
): { pct: number; occupied: number; capacity: number } {
  // Сегодня — та же цифра, что на дашборде: фактический статус номеров и коек.
  if (dateKey === mskDateKey()) {
    const live = liveOccupancySnapshot(rooms, beds);
    return { pct: live.pct, occupied: live.occupied, capacity: live.capacity };
  }
  const capacity = sellableUnits(rooms, beds);
  const occupied = bookings.filter((b) => {
    if (b.status !== "checkedin" && b.status !== "checkedout") return false;
    return mskDateKey(b.checkIn) <= dateKey && mskDateKey(b.checkOut) > dateKey;
  }).length;
  const pct = capacity > 0 ? Math.round((occupied / capacity) * 100) : 0;
  return { pct, occupied, capacity };
}

function previousDateKey(dateKey: string): string {
  const d = parseMskDateKey(dateKey);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function buildDailyCloseReport(
  transactions: Transaction[],
  bookings: Booking[],
  rooms: Room[],
  dateKey: string,
  paymentMethods: PaymentMethodDef[],
  shift?: { dayAdminName: string; nightAdminName: string },
  beds: Bed[] = []
): DailyReportData {
  const date = parseMskDateKey(dateKey);
  const dayTx = transactions.filter((t) => transactionOnReportMskDay(t, bookings, dateKey));

  const revenueTx = dayTx.filter((t) => !isExpenseType(t.type));
  const expenseTx = dayTx.filter((t) => t.type === "expense" || t.type === "refund");
  const encashmentTx = dayTx.filter((t) => t.type === "encashment");

  const codes = mergePaymentCodes(paymentMethods, revenueTx);

  const byPayment: DailyPmBreakdown[] = codes.map((code) => {
    const acc = revenueTx
      .filter((t) => t.paymentMethod === code && t.category === ACCOMMODATION)
      .reduce((s, t) => s + revenueAmount(t), 0);
    const total = revenueTx
      .filter((t) => t.paymentMethod === code)
      .reduce((s, t) => s + revenueAmount(t), 0);
    return { code, accommodation: acc, total };
  });

  const accommodationTotal = revenueTx
    .filter((t) => t.category === ACCOMMODATION)
    .reduce((s, t) => s + revenueAmount(t), 0);

  const expenseLines: DailyExpenseLine[] = [...expenseTx, ...encashmentTx]
    .map((t) => ({
      amount: expenseAmount(t),
      label: t.note?.trim() || txCategoryLabel(t.category),
    }))
    .filter((line) => line.amount > 0);

  const expenseOnlyTotal = expenseTx.reduce((s, t) => s + expenseAmount(t), 0);
  const encashmentTotal = encashmentTx.reduce((s, t) => s + expenseAmount(t), 0);
  const expensesTotal = expenseOnlyTotal + encashmentTotal;
  const grandTotal = revenueTx.reduce((s, t) => s + revenueAmount(t), 0);

  const cashOpening = calcCashBalance(transactions, bookings, previousDateKey(dateKey));
  const cashClosing = calcCashBalance(transactions, bookings, dateKey);

  const dayOccupancy = countDayOccupancy(bookings, rooms, beds, dateKey);

  const soldNights = bookings.reduce((s, b) => {
    if (b.status === "cancelled") return s;
    if (sameDay(b.checkIn, date)) {
      const nights = Math.max(1, Math.ceil((b.checkOut.getTime() - b.checkIn.getTime()) / MS_DAY));
      return s + nights;
    }
    return s;
  }, 0);

  return {
    occupancy: dayOccupancy.pct,
    occupied: dayOccupancy.occupied,
    capacity: dayOccupancy.capacity,
    soldNights,
    availableNights: sellableUnits(rooms, beds),
    accommodationTotal,
    grandTotal,
    expensesTotal,
    expenseOnlyTotal,
    encashmentTotal,
    cashOpening,
    cashClosing,
    byPayment,
    expenseLines,
    debtors: debtorsForDay(bookings, rooms, beds, transactions, dateKey),
    dayAdminName: shift?.dayAdminName ?? "",
    nightAdminName: shift?.nightAdminName ?? "",
  };
}

export type StoredDailyReport = {
  id: string;
  hotelId: string;
  date: string;
  dayAdminName: string;
  nightAdminName: string;
  occupancy: number;
  cashOpening: number;
  cashClosing: number;
  accommodationTotal: number;
  grandTotal: number;
  expensesTotal: number;
  encashmentTotal: number;
  expenseOnlyTotal: number;
  byPayment: DailyPmBreakdown[];
  /** Нет у отчётов, закрытых до появления раздела. */
  debtors?: DailyDebtorLine[];
  closedAt: string;
};

export function storedReportFromDb(row: {
  id: string;
  hotelId: string;
  date: Date;
  dayAdminName: string;
  nightAdminName: string;
  occupancy: number;
  cashOpening: number;
  cashClosing: number;
  accommodationTotal: number;
  grandTotal: number;
  expensesTotal: number;
  encashmentTotal: number;
  byPayment: unknown;
  debtors?: unknown;
  closedAt: Date;
}): StoredDailyReport {
  const byPayment = Array.isArray(row.byPayment) ? (row.byPayment as DailyPmBreakdown[]) : [];
  const debtors = Array.isArray(row.debtors) ? (row.debtors as DailyDebtorLine[]) : undefined;
  const expenseOnlyTotal = row.expensesTotal - row.encashmentTotal;
  return {
    id: row.id,
    hotelId: row.hotelId,
    date: row.date.toISOString().slice(0, 10),
    dayAdminName: row.dayAdminName,
    nightAdminName: row.nightAdminName,
    occupancy: row.occupancy,
    cashOpening: row.cashOpening,
    cashClosing: row.cashClosing,
    accommodationTotal: row.accommodationTotal,
    grandTotal: row.grandTotal,
    expensesTotal: row.expensesTotal,
    encashmentTotal: row.encashmentTotal,
    expenseOnlyTotal,
    byPayment,
    debtors,
    closedAt: row.closedAt.toISOString(),
  };
}

export function formatDailyReportText(
  hotelName: string,
  dateKey: string,
  report: Pick<
    DailyReportData,
    | "occupancy"
    | "dayAdminName"
    | "nightAdminName"
    | "accommodationTotal"
    | "grandTotal"
    | "expensesTotal"
    | "cashClosing"
    | "byPayment"
  > & {
    encashmentTotal?: number;
    expenseOnlyTotal?: number;
    expenseLines?: DailyExpenseLine[];
    debtors?: DailyDebtorLine[];
    foreigners?: DailyForeignerMoves;
  },
  paymentLabels: Record<string, string>,
  closedAt?: string
): string {
  const lines: string[] = [
    "ЕЖЕДНЕВНЫЙ ОТЧЁТ",
    `Отель: ${hotelName}`,
    `Дата: ${fmtDateRu(parseMskDateKey(dateKey))}`,
  ];
  if (closedAt) lines.push(`Закрыт: ${fmtMskDateTime(new Date(closedAt))} (МСК)`);
  lines.push(
    `Загрузка: ${report.occupancy}%`,
    `День: ${report.dayAdminName || "—"}`,
    `Ночь: ${report.nightAdminName || "—"}`,
    "",
    "ВЫРУЧКА ПО СПОСОБАМ ОПЛАТЫ"
  );
  for (const row of report.byPayment) {
    if (row.accommodation === 0 && row.total === 0) continue;
    const label = paymentLabels[row.code] ?? row.code;
    lines.push(`${label}: гости ${money(row.accommodation)}, всего ${money(row.total)}`);
  }
  lines.push(
    "",
    `Выручка гости: ${money(report.accommodationTotal)}`,
    `Общая выручка: ${money(report.grandTotal)}`,
    "",
    `Расходы: −${money(report.expensesTotal)}`
  );
  for (const line of report.expenseLines ?? []) {
    lines.push(`−${money(line.amount)} (${line.label})`);
  }
  if ((report.encashmentTotal ?? 0) > 0) {
    let detail = `в т.ч. инкассация −${money(report.encashmentTotal ?? 0)}`;
    if ((report.expenseOnlyTotal ?? 0) > 0) {
      detail += `, прочие расходы −${money(report.expenseOnlyTotal ?? 0)}`;
    }
    lines.push(detail);
  }
  lines.push("", `Итого денег в кассе: ${money(report.cashClosing)}`);
  if (report.debtors) {
    const total = report.debtors.reduce((s, d) => s + d.debt, 0);
    lines.push("", report.debtors.length ? `Должники (${money(total)}):` : "Должники: нет");
    for (const d of report.debtors) {
      lines.push(`${d.place} — ${d.name}: ${money(d.debt)}${d.nights > 0 ? ` (${d.nights} сут.)` : ""}`);
    }
  }
  if (report.foreigners) {
    const section = (title: string, rows: DailyGuestMoveLine[]) => {
      lines.push("", rows.length ? `${title}:` : `${title}: нет`);
      for (const row of rows) lines.push(`${row.place} — ${row.name}`);
    };
    section("Заезды иностранцев", report.foreigners.arrivals);
    section("Выезды иностранцев", report.foreigners.departures);
  }
  return lines.join("\n");
}

export function reportDataToStored(
  hotelId: string,
  dateKey: string,
  data: DailyReportData
): Omit<StoredDailyReport, "id" | "closedAt"> {
  return {
    hotelId,
    date: dateKey,
    dayAdminName: data.dayAdminName,
    nightAdminName: data.nightAdminName,
    occupancy: data.occupancy,
    cashOpening: data.cashOpening,
    cashClosing: data.cashClosing,
    accommodationTotal: data.accommodationTotal,
    grandTotal: data.grandTotal,
    expensesTotal: data.expensesTotal,
    encashmentTotal: data.encashmentTotal,
    expenseOnlyTotal: data.expenseOnlyTotal,
    byPayment: data.byPayment,
    debtors: data.debtors,
  };
}
