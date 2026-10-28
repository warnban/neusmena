import type { Booking, Transaction } from "@/lib/types";

export const RECENT_OPS_LIMIT = 12;

export type RecentOpKind = "checkin" | "booking" | "transaction";

export type RecentOp = {
  id: string;
  kind: RecentOpKind;
  at: Date;
  bookingId?: string;
  transactionId?: string;
};

function asDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Последние заселения, создания броней и транзакции, от новых к старым. */
export function buildRecentOps(
  bookings: Booking[],
  transactions: Transaction[],
  limit = RECENT_OPS_LIMIT
): RecentOp[] {
  const items: RecentOp[] = [];

  for (const booking of bookings) {
    const created = asDate(booking.createdAt);
    if (created) {
      items.push({ id: `booking:${booking.id}`, kind: "booking", at: created, bookingId: booking.id });
    }
    const checkedIn = asDate(booking.checkedInAt);
    if (checkedIn) {
      items.push({ id: `checkin:${booking.id}`, kind: "checkin", at: checkedIn, bookingId: booking.id });
    }
  }

  for (const tx of transactions) {
    if (tx.cancelledAt) continue;
    const at = asDate(tx.date);
    if (!at) continue;
    items.push({
      id: `tx:${tx.id}`,
      kind: "transaction",
      at,
      bookingId: tx.bookingId ?? undefined,
      transactionId: tx.id,
    });
  }

  items.sort((a, b) => b.at.getTime() - a.at.getTime() || a.id.localeCompare(b.id));
  return items.slice(0, Math.max(0, limit));
}
