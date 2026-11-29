import { describe, expect, it } from "vitest";
import {
  isCheckoutTomorrow,
  isPaymentDueToday,
  isValidPaidThrough,
  nightsDueThrough,
  nightsFromFirstUnpaidToPaidThrough,
  paidThroughAfterNights,
  paidThroughNote,
  paymentDueInfo,
} from "@/lib/booking-payment-due";
import { formatStayNightPeriod } from "@/lib/booking-transaction-notes";
import type { Booking, Transaction } from "@/lib/types";

describe("paid-through convention (day of checkout until 12:00)", () => {
  it("one night from 30.09 is paid until 01.10", () => {
    expect(paidThroughAfterNights("2026-09-30", 1)).toBe("2026-10-01");
    expect(nightsFromFirstUnpaidToPaidThrough("2026-09-30", "2026-10-01")).toBe(1);
    expect(paidThroughNote("2026-10-01")).toBe("Оплачено до 01.10.2026 12:00");
  });

  it("round-trips nights and dates", () => {
    const key = paidThroughAfterNights("2026-09-30", 5);
    expect(nightsFromFirstUnpaidToPaidThrough("2026-09-30", key)).toBe(5);
  });

  it("rejects the first unpaid day itself and dates after checkout", () => {
    expect(isValidPaidThrough("2026-09-30", "2026-09-30", "2026-10-05")).toBe(false);
    expect(isValidPaidThrough("2026-10-01", "2026-09-30", "2026-10-05")).toBe(true);
    expect(isValidPaidThrough("2026-10-05", "2026-09-30", "2026-10-05")).toBe(true);
    expect(isValidPaidThrough("2026-10-06", "2026-09-30", "2026-10-05")).toBe(false);
  });

  it("payment note period ends on the checkout-style day", () => {
    expect(formatStayNightPeriod("2026-09-30T00:00:00", 1, 1)).toBe("30.09.2026 — 01.10.2026");
    expect(formatStayNightPeriod("2026-09-30T00:00:00", 2, 3)).toBe("01.10.2026 — 03.10.2026");
  });
});

describe("nights due before and after 12:00", () => {
  const booking = {
    id: "b1",
    status: "checkedin",
    checkIn: new Date("2026-09-30T00:00:00"),
    checkOut: new Date("2026-10-05T00:00:00"),
    amount: 6000,
    paid: 1200,
  } as Booking;

  it("the next night is not due until 12:00 MSK", () => {
    expect(nightsDueThrough(booking, "2026-10-01", new Date("2026-10-01T02:29:00+03:00"))).toBe(1);
    expect(nightsDueThrough(booking, "2026-10-01", new Date("2026-10-01T11:59:00+03:00"))).toBe(1);
    expect(nightsDueThrough(booking, "2026-10-01", new Date("2026-10-01T12:00:00+03:00"))).toBe(2);
  });

  it("an early check-in still owes the first night", () => {
    expect(nightsDueThrough(booking, "2026-09-30", new Date("2026-09-30T03:00:00+03:00"))).toBe(1);
  });

  it("explicit past dates are counted as whole days", () => {
    expect(nightsDueThrough(booking, "2026-10-01", new Date("2026-10-03T02:00:00+03:00"))).toBe(2);
  });
});

describe("last unpaid night before checkout", () => {
  const stay = {
    id: "b2",
    status: "checkedin",
    checkIn: new Date("2026-09-01T00:00:00+03:00"),
    checkOut: new Date("2026-09-04T00:00:00+03:00"),
    amount: 3000,
    paid: 2000,
  } as Booking;

  it("a guest leaving tomorrow with tonight unpaid is a debtor today", () => {
    expect(isPaymentDueToday(stay, "2026-09-03")).toBe(true);
    const due = paymentDueInfo(stay, "2026-09-03");
    expect(due.debtNights).toBe(1);
    expect(due.debt).toBe(1000);
  });

  it("is not a debtor when the last night is paid or on the checkout day", () => {
    expect(isPaymentDueToday({ ...stay, paid: 3000 }, "2026-09-03")).toBe(false);
    expect(isPaymentDueToday(stay, "2026-09-04")).toBe(false);
  });
});

describe("unpaid last night on the day before checkout", () => {
  const stay = {
    id: "b-dec",
    status: "checkedin",
    checkIn: new Date("2026-12-01T00:00:00.000Z"),
    checkOut: new Date("2026-12-03T00:00:00.000Z"),
    amount: 2000,
    paid: 1000,
  } as Booking;

  const tx = {
    id: "t",
    hotelId: "h",
    bookingId: "b-dec",
    date: new Date("2026-12-01T15:00:00+03:00"),
    type: "payment",
    category: "accommodation",
    paymentMethod: "cash",
    amount: 1000,
    paymentNights: 1,
    cancelledAt: null,
    stayExtra: null,
  } as Transaction;

  it("after 12:00 on 02.12 the unpaid night is due, even though checkout is tomorrow", () => {
    const afternoon = new Date("2026-12-02T15:00:00+03:00");
    expect(nightsDueThrough(stay, "2026-12-02", afternoon)).toBe(2);
    expect(isPaymentDueToday(stay, "2026-12-02", [tx])).toBe(true);
    expect(isCheckoutTomorrow(stay, "2026-12-02")).toBe(true);
  });

  it("before 12:00 on 02.12 the paid night is still current", () => {
    const morning = new Date("2026-12-02T10:00:00+03:00");
    expect(nightsDueThrough(stay, "2026-12-02", morning)).toBe(1);
  });
});

describe("partial night payment", () => {
  const stay = {
    id: "b3",
    status: "checkedin",
    checkIn: new Date("2026-09-01T00:00:00+03:00"),
    checkOut: new Date("2026-09-04T00:00:00+03:00"),
    amount: 6000,
    paid: 500,
  } as Booking;

  const partial = (amount: number): Transaction =>
    ({
      id: `p-${amount}`,
      hotelId: "h",
      bookingId: "b3",
      date: new Date("2026-09-01T12:00:00+03:00"),
      type: "payment",
      category: "accommodation",
      paymentMethod: "cash",
      amount,
      paymentNights: 0,
      cancelledAt: null,
      stayExtra: null,
    }) as Transaction;

  it("leaves the night open and the rest of the tariff as debt", () => {
    const txs = [partial(500)];
    expect(isPaymentDueToday(stay, "2026-09-01", txs)).toBe(true);
    const due = paymentDueInfo(stay, "2026-09-01", txs);
    expect(due.prepaidNights).toBe(0);
    expect(due.nightly).toBe(2000);
    expect(due.debt).toBe(1500);
  });

  it("closes the night once partial payments reach the tariff", () => {
    const txs = [partial(1000), partial(1000)];
    const paidStay = { ...stay, paid: 2000 };
    expect(paymentDueInfo(paidStay, "2026-09-01", txs).prepaidNights).toBe(1);
    expect(isPaymentDueToday(paidStay, "2026-09-01", txs)).toBe(false);
    const nextDay = paymentDueInfo(paidStay, "2026-09-02", txs);
    expect(nextDay.debtNights).toBe(1);
    expect(nextDay.debt).toBe(2000);
  });
});
