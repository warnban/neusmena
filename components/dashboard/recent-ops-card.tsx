"use client";

import { useMemo, useState } from "react";
import { CalendarPlus, ChevronRight, History, UserCheck, Wallet } from "lucide-react";
import { TransactionDetailSheet } from "@/components/reports/transaction-detail-sheet";
import { money } from "@/lib/format";
import { guestStayPlace } from "@/lib/dorm";
import { mskDateKey, fmtMskDateKey } from "@/lib/msk-time";
import { buildRecentOps, type RecentOp } from "@/lib/recent-ops";
import { txCategoryLabel } from "@/lib/tx-categories";
import { txIsOutflow, txTypeLabel } from "@/lib/transaction-display";
import type { Bed, Booking, Hotel, Room, Transaction, TransactionCategoryDef } from "@/lib/types";

const KIND_LABEL: Record<RecentOp["kind"], string> = {
  checkin: "Заселение",
  booking: "Бронь",
  transaction: "Транзакция",
};

function opTime(date: Date): string {
  const time = date.toLocaleTimeString("ru-RU", {
    timeZone: "Europe/Moscow",
    hour: "2-digit",
    minute: "2-digit",
  });
  const key = mskDateKey(date);
  if (key === mskDateKey()) return time;
  return `${fmtMskDateKey(key, true)}, ${time}`;
}

function stayDates(booking: Booking): string {
  return `${fmtMskDateKey(mskDateKey(booking.checkIn), true)} — ${fmtMskDateKey(mskDateKey(booking.checkOut), true)}`;
}

export function RecentOpsCard({
  bookings,
  transactions,
  rooms,
  beds,
  hotels,
  hotelId,
  pmConfig,
  transactionCategories,
  canManage,
  canCancel,
  onRefresh,
  onOpenBooking,
}: {
  bookings: Booking[];
  transactions: Transaction[];
  rooms: Room[];
  beds: Bed[];
  hotels: Hotel[];
  hotelId: string;
  pmConfig: Record<string, { label: string; color: string; bg: string; icon: string }>;
  transactionCategories: TransactionCategoryDef[];
  canManage: boolean;
  canCancel: boolean;
  onRefresh: () => Promise<void>;
  onOpenBooking: (booking: Booking, tab: "details" | "payment") => void;
}) {
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [error, setError] = useState("");

  const ops = useMemo(() => buildRecentOps(bookings, transactions), [bookings, transactions]);
  const bookingById = useMemo(() => new Map(bookings.map((b) => [b.id, b])), [bookings]);
  const txById = useMemo(() => new Map(transactions.map((t) => [t.id, t])), [transactions]);

  function placeOf(booking: Booking): string {
    const room = rooms.find((r) => r.id === booking.roomId);
    const bed = booking.bedId ? beds.find((b) => b.id === booking.bedId) : undefined;
    return guestStayPlace(room?.number, bed?.label);
  }

  function open(op: RecentOp) {
    if (op.kind === "transaction" && op.transactionId) {
      const tx = txById.get(op.transactionId);
      if (tx) setSelectedTx(tx);
      return;
    }
    if (!op.bookingId) return;
    const booking = bookingById.get(op.bookingId);
    if (!booking) return;
    onOpenBooking(booking, "details");
  }

  async function cancelTx(id: string) {
    setCancelBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/transactions/${id}/cancel`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "Не удалось отменить транзакцию");
        return;
      }
      setSelectedTx(null);
      await onRefresh();
    } finally {
      setCancelBusy(false);
    }
  }

  return (
    <div className="bg-card rounded-lg p-4 border border-border flex flex-col">
      <div className="flex items-center justify-between border-b border-border pb-1.5 mb-3">
        <h3 className="eyebrow">Последние операции</h3>
        <History size={14} className="text-muted-foreground" />
      </div>

      {error && (
        <p role="alert" className="text-[11px] font-semibold text-destructive mb-2">
          {error}
        </p>
      )}

      <div className="flex-1 max-h-80 overflow-y-auto custom-scrollbar">
        {ops.length === 0 ? (
          <p className="text-[12px] text-muted-foreground/70 py-8">Пока нет операций.</p>
        ) : (
          ops.map((op) => {
            const booking = op.bookingId ? bookingById.get(op.bookingId) : undefined;
            const tx = op.transactionId ? txById.get(op.transactionId) : undefined;
            const icon =
              op.kind === "checkin" ? (
                <UserCheck size={13} />
              ) : op.kind === "booking" ? (
                <CalendarPlus size={13} />
              ) : (
                <Wallet size={13} />
              );
            let title = KIND_LABEL[op.kind];
            let subtitle = "";
            if (booking && op.kind !== "transaction") {
              title = `${KIND_LABEL[op.kind]} · ${booking.guestName}`;
              const bits = [placeOf(booking), stayDates(booking)];
              if (hotelId === "all") {
                const hotel = hotels.find((h) => h.id === booking.hotelId)?.name;
                if (hotel) bits.unshift(hotel);
              }
              if (booking.status === "cancelled") bits.push("отменена");
              subtitle = bits.filter(Boolean).join(" · ");
            } else if (tx) {
              const amount = `${txIsOutflow(tx) ? "−" : ""}${money(tx.amount)}`;
              title = `${txTypeLabel(tx.type)} · ${amount}`;
              const who = tx.guestName?.trim() || booking?.guestName || "";
              const category = tx.category === "accommodation" ? "Проживание" : txCategoryLabel(tx.category, transactionCategories);
              const bits = [
                pmConfig[tx.paymentMethod]?.label ?? tx.paymentMethod,
                category,
                who,
                tx.roomNumber ? `№${tx.roomNumber}` : booking ? placeOf(booking) : "",
              ];
              if (hotelId === "all") {
                const hotel = hotels.find((h) => h.id === tx.hotelId)?.name;
                if (hotel) bits.unshift(hotel);
              }
              subtitle = bits.filter(Boolean).join(" · ");
            }

            return (
              <button
                key={op.id}
                type="button"
                onClick={() => open(op)}
                className="w-full flex items-center gap-2.5 py-2 border-b border-border last:border-0 text-left rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring hover:bg-muted/60"
              >
                <span className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 bg-secondary text-secondary-foreground border border-border">
                  {icon}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[12px] font-medium text-foreground truncate">{title}</span>
                  <span className="block text-[10px] text-muted-foreground truncate">{subtitle}</span>
                </span>
                <span className="flex items-center gap-0.5 flex-shrink-0 text-[10px] tabular text-muted-foreground">
                  {opTime(op.at)}
                  <ChevronRight size={12} />
                </span>
              </button>
            );
          })
        )}
      </div>

      <TransactionDetailSheet
        tx={selectedTx}
        pmConfig={pmConfig}
        hotelName={selectedTx && hotelId === "all" ? hotels.find((h) => h.id === selectedTx.hotelId)?.name : undefined}
        transactionCategories={transactionCategories}
        canManage={canManage}
        canCancel={canCancel}
        cancelBusy={cancelBusy}
        onClose={() => setSelectedTx(null)}
        onCancel={cancelTx}
        onUpdated={onRefresh}
      />
    </div>
  );
}
