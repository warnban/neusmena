import { describe, expect, it } from "vitest";
import { debtorsForDay, formatDailyReportText } from "@/lib/daily-report";
import { money } from "@/lib/format";
import type { Booking } from "@/lib/types";

const rooms = [{ id: "r1", number: "203" }, { id: "r2", number: "12" }];
const beds = [{ id: "bed2", label: "2" }];

function booking(p: Partial<Booking>): Booking {
  return {
    id: "x",
    hotelId: "h1",
    roomId: "r1",
    bedId: null,
    guestId: "g1",
    guestName: "Гость",
    checkIn: new Date("2026-09-01T00:00:00+03:00"),
    checkOut: new Date("2026-09-04T00:00:00+03:00"),
    checkInHour: 14,
    checkOutHour: 12,
    source: "direct",
    status: "checkedin",
    amount: 3000,
    guests: 1,
    paid: 2000,
    notes: "",
    ...p,
  } as Booking;
}

describe("debtorsForDay", () => {
  it("включает гостя с выездом завтра и неоплаченной ночью, сортирует по месту", () => {
    const rows = debtorsForDay(
      [
        booking({ id: "leavesTomorrow", bedId: "bed2", guestName: "Петров Пётр" }),
        booking({ id: "paid", paid: 3000 }),
        booking({ id: "other", roomId: "r2", guestName: "Сидоров", checkOut: new Date("2026-09-10T00:00:00+03:00"), amount: 9000, paid: 0 }),
        booking({ id: "notCheckedIn", status: "confirmed", paid: 0 }),
      ],
      rooms,
      beds,
      [],
      "2026-09-03"
    );
    expect(rows.map((r) => r.bookingId)).toEqual(["other", "leavesTomorrow"]);
    expect(rows[1]).toMatchObject({ place: "203/2", name: "Петров Пётр", debt: 1000, nights: 1 });
  });

  it("попадает в текст отчёта с итогом", () => {
    const text = formatDailyReportText(
      "Hostel",
      "2026-09-03",
      {
        occupancy: 50,
        dayAdminName: "",
        nightAdminName: "",
        accommodationTotal: 0,
        grandTotal: 0,
        expensesTotal: 0,
        cashClosing: 0,
        byPayment: [],
        debtors: [{ bookingId: "b", place: "203/2", name: "Петров Пётр", debt: 1000, nights: 1 }],
      },
      {}
    );
    expect(text).toContain(`Должники (${money(1000)}):\n203/2 — Петров Пётр: ${money(1000)} (1 сут.)`);
    expect(text).toContain("Остаток наличных с прошлого дня:");
  });

  it("пишет «нет», когда должников нет", () => {
    const text = formatDailyReportText(
      "Hostel",
      "2026-09-03",
      { occupancy: 0, dayAdminName: "", nightAdminName: "", accommodationTotal: 0, grandTotal: 0, expensesTotal: 0, cashClosing: 0, byPayment: [], debtors: [] },
      {}
    );
    expect(text).toContain("Должники: нет");
  });
});
