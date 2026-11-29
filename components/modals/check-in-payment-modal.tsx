"use client";

import { useMemo, useState } from "react";
import { X, CreditCard } from "lucide-react";
import { useApp } from "@/components/providers/app-data";
import { money } from "@/lib/format";
import { calcStayAmount } from "@/lib/booking-pricing";
import { hotelHasDiscountRules } from "@/lib/hotel-discount-rules";
import type { Booking } from "@/lib/types";
import type { GuestFormData } from "@/lib/guest-form";
import { formDisplayName } from "@/lib/guest-form";
import { BookingPaymentForm, type BookingPaymentPayload } from "@/components/bookings/booking-payment-form";
import { guestStayPlace } from "@/lib/dorm";
import { Modal } from "@/components/ui/modal";
import { prepaidNights, bookingStayNights } from "@/lib/booking-payment-due";

export function CheckInPaymentModal({
  booking,
  form,
  migRegSubmitted,
  migRegNotifNumber,
  onClose,
  onDone,
}: {
  booking: Booking;
  form: GuestFormData;
  migRegSubmitted: boolean;
  migRegNotifNumber: string;
  onClose: () => void;
  onDone?: () => void;
}) {
  const { rooms, beds, hotelDiscountRules, refresh, transactions } = useApp();
  const room = rooms.find((r) => r.id === booking.roomId);
  const bed = booking.bedId ? beds.find((b) => b.id === booking.bedId) : undefined;
  const roomPrice = room?.price ?? 0;
  const useRules = hotelHasDiscountRules(hotelDiscountRules, booking.hotelId);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const totalAmount = useMemo(
    () =>
      calcStayAmount({
        roomPrice,
        checkIn: booking.checkIn,
        checkOut: booking.checkOut,
        discountPercent: booking.discountPercent ?? 0,
        discountPerNight: booking.discountPerNight ?? 0,
      }),
    [roomPrice, booking]
  );

  const displayGuestName = useMemo(() => formDisplayName(form), [form]);
  const bookingTx = useMemo(
    () => transactions.filter((t) => t.bookingId === booking.id),
    [transactions, booking.id]
  );
  const nightsLeft = Math.max(0, bookingStayNights(booking) - prepaidNights(booking, booking.paid, bookingTx));
  const contractLeft = Math.max(0, booking.amount - booking.paid);
  const needsPayment = nightsLeft > 0 && contractLeft > 0;

  async function submitCheckIn(payload?: BookingPaymentPayload, forceSkip = false): Promise<boolean> {
    setError("");
    setBusy(true);
    const skipPayment = forceSkip || !needsPayment;
    try {
      const res = await fetch(`/api/bookings/${booking.id}/checkin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          form,
          regCardSigned: true,
          migRegSubmitted,
          migRegNotifNumber: migRegNotifNumber.trim() || undefined,
          skipPayment,
          ...(!skipPayment && payload
            ? {
                paymentMethod: payload.paymentMethod,
                paymentAmount: payload.amount,
                paymentNights: payload.nights,
                countNightPaid: payload.countNightPaid,
                paidThroughDate: payload.paidThroughDate,
                note: payload.note,
                channelId: payload.channelId,
                discountPercent: useRules ? 0 : payload.discountPercent,
                discountPerNight: useRules ? 0 : payload.discountPerNight,
                discountRuleId: payload.discountRuleId,
                operationDate: payload.operationDate,
                paymentSplits: payload.splits,
                stayExtras: payload.extras,
              }
            : {}),
        }),
      });
      const text = await res.text();
      let data: { error?: string } = {};
      if (text) {
        try {
          data = JSON.parse(text) as { error?: string };
        } catch {
          /* не JSON */
        }
      }
      if (!res.ok) {
        setError(data.error || `Ошибка сервера (${res.status})`);
        return false;
      }
      await refresh();
      onDone?.();
      onClose();
      return true;
    } finally {
      setBusy(false);
    }
  }

  async function handlePayment(payload: BookingPaymentPayload) {
    return submitCheckIn(payload);
  }

  async function handleCheckInWithoutPayment() {
    await submitCheckIn();
  }

  return (
    <Modal onClose={onClose} className="max-w-[520px]" layerClassName="z-[70]" backdropClassName="bg-black/50 backdrop-blur-sm">
        <div className="px-5 py-4 border-b border-border flex items-center justify-between sticky top-0 bg-card z-10">
          <div>
            <h2 className="text-[15px] font-bold text-foreground">Оплата проживания</h2>
            <p className="text-[12px] text-muted-foreground">
              {displayGuestName} · {guestStayPlace(room?.number, bed?.label)}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Закрыть" className="p-1.5 rounded-lg text-muted-foreground hover:bg-muted">
            <X size={16} />
          </button>
        </div>

        <div className="p-5">
          {needsPayment ? (
            <BookingPaymentForm
              booking={booking}
              roomPrice={roomPrice}
              transactions={bookingTx}
              onSubmit={handlePayment}
              busy={busy}
              showSubmit
            />
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl p-4 bg-muted border border-border text-center">
                <div className="text-[11px] font-bold text-muted-foreground uppercase mb-1">Проживание оплачено</div>
                <div className="text-[22px] font-black text-success">{money(totalAmount)}</div>
                <p className="text-[11px] text-muted-foreground mt-2">Можно заселить без дополнительной оплаты</p>
              </div>
              {error && <p className="text-[12px] text-destructive font-semibold">{error}</p>}
              <button
                type="button"
                onClick={handleCheckInWithoutPayment}
                disabled={busy}
                className="w-full flex items-center justify-center gap-2 py-2.5 text-white text-[13px] font-bold rounded-xl hover:opacity-90 disabled:opacity-50"
                style={{ background: "hsl(var(--success))" }}
              >
                <CreditCard size={14} /> {busy ? "Заселение…" : "Заселить"}
              </button>
            </div>
          )}
          {needsPayment && (
            <div className="mt-3 space-y-2">
              {error && <p className="text-[12px] text-destructive font-semibold">{error}</p>}
              <button
                type="button"
                onClick={() => void submitCheckIn(undefined, true)}
                disabled={busy}
                className="w-full py-2.5 text-[13px] font-bold rounded-xl border border-border text-foreground hover:bg-muted disabled:opacity-50"
              >
                {busy ? "Заселение…" : "Заселить без оплаты"}
              </button>
              <p className="text-[11px] text-muted-foreground text-center">
                Гость заселится, неоплаченные ночи останутся долгом.
              </p>
            </div>
          )}
        </div>
    </Modal>
  );
}
