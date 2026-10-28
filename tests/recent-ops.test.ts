import { describe, expect, it } from "vitest";
import { buildRecentOps } from "@/lib/recent-ops";
import type { Booking, Transaction } from "@/lib/types";

function booking(partial: Partial<Booking> & Pick<Booking, "id">): Booking {
  return {
    hotelId: "h1",
    roomId: "r1",
    guestId: null,
    guestName: "Гость",
    checkIn: new Date("2026-10-01T00:00:00Z"),
    checkOut: new Date("2026-10-02T00:00:00Z"),
    checkInHour: 14,
    checkOutHour: 12,
    source: "direct",
    status: "new",
    amount: 1000,
    guests: 1,
    paid: 0,
    notes: "",
    ...partial,
  };
}

function tx(partial: Partial<Transaction> & Pick<Transaction, "id" | "date">): Transaction {
  return {
    hotelId: "h1",
    type: "payment",
    category: "accommodation",
    paymentMethod: "cash",
    amount: 1000,
    ...partial,
  };
}

describe("buildRecentOps", () => {
  it("ставит новые действия выше и отбрасывает отменённые транзакции", () => {
    const ops = buildRecentOps(
      [
        booking({ id: "b1", createdAt: "2026-10-02T10:00:00Z", checkedInAt: "2026-10-02T12:00:00Z" }),
        booking({ id: "b2", createdAt: "2026-10-03T09:00:00Z" }),
      ],
      [
        tx({ id: "t1", date: new Date("2026-10-03T08:00:00Z") }),
        tx({ id: "t2", date: new Date("2026-10-04T08:00:00Z"), cancelledAt: new Date("2026-10-04T09:00:00Z") }),
      ]
    );
    expect(ops.map((op) => op.id)).toEqual(["booking:b2", "tx:t1", "checkin:b1", "booking:b1"]);
  });

  it("не считает заселением бронь без отметки времени", () => {
    const ops = buildRecentOps([booking({ id: "b1", status: "checkedin", createdAt: "2026-10-01T10:00:00Z" })], []);
    expect(ops.map((op) => op.kind)).toEqual(["booking"]);
  });

  it("обрезает ленту до лимита", () => {
    const bookings = Array.from({ length: 5 }, (_, i) =>
      booking({ id: `b${i}`, createdAt: new Date(Date.UTC(2026, 9, i + 1, 10)) })
    );
    expect(buildRecentOps(bookings, [], 2)).toHaveLength(2);
    expect(buildRecentOps(bookings, [], 2)[0]?.bookingId).toBe("b4");
  });
});
