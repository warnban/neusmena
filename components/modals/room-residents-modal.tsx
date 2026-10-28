"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Building2, ChevronRight, Edit2, LogIn, X } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { BookingModal } from "@/components/modals/booking-modal";
import { useApp } from "@/components/providers/app-data";
import { ROOM_STATUS } from "@/lib/constants";
import { money, fmtDate } from "@/lib/format";
import { mskDateKey, mskNightDiff } from "@/lib/msk-time";
import { isPaymentDueToday, paymentDueInfo, paymentSoonInfo } from "@/lib/booking-payment-due";
import type { Booking, Room } from "@/lib/types";

function fmtKey(key: string) {
  const [, m, d] = key.split("-");
  return `${d}.${m}`;
}

export function RoomResidentsModal({
  room,
  onClose,
  onEdit,
}: {
  room: Room;
  onClose: () => void;
  /** Нет — у пользователя нет прав редактировать номер. */
  onEdit?: () => void;
}) {
  const { bookings, beds, transactions, organizations, organizationStays } = useApp();
  const [openBooking, setOpenBooking] = useState<Booking | null>(null);
  const todayKey = mskDateKey();
  const isDorm = room.kind === "dorm";
  const rs = ROOM_STATUS[room.status] ?? ROOM_STATUS.available!;

  const { bedLabel, byBed } = useMemo(() => {
    const map = new Map(beds.filter((b) => b.roomId === room.id).map((b) => [b.id, b.label]));
    const label = (bedId: string | null | undefined) => (bedId ? map.get(bedId) ?? "" : "");
    return {
      bedLabel: label,
      byBed: (a: { bedId?: string | null }, b: { bedId?: string | null }) =>
        label(a.bedId).localeCompare(label(b.bedId), "ru", { numeric: true }),
    };
  }, [beds, room.id]);

  const residents = useMemo(
    () => bookings.filter((b) => b.roomId === room.id && b.status === "checkedin").sort(byBed),
    [bookings, room.id, byBed]
  );

  const arrivals = useMemo(
    () =>
      bookings
        .filter((b) => b.roomId === room.id && (b.status === "new" || b.status === "confirmed") && mskDateKey(b.checkIn) <= todayKey)
        .sort(byBed),
    [bookings, room.id, todayKey, byBed]
  );

  const orgOccupants = useMemo(() => {
    const rows: { id: string; orgName: string; bedId: string | null; checkOut: Date }[] = [];
    for (const stay of organizationStays) {
      if (stay.status !== "active") continue;
      for (const r of stay.rooms) {
        if (r.roomId !== room.id || r.status !== "active") continue;
        rows.push({
          id: r.id,
          orgName: organizations.find((o) => o.id === stay.organizationId)?.name ?? "Организация",
          bedId: r.bedId ?? null,
          checkOut: r.checkOut,
        });
      }
    }
    return rows.sort(byBed);
  }, [organizationStays, organizations, room.id, byBed]);

  const placeLabel = (bedId: string | null | undefined) => {
    const label = bedLabel(bedId);
    return label ? `Место ${label}` : "";
  };

  function residentRow(b: Booking, arrival = false) {
    const due = !arrival && isPaymentDueToday(b, todayKey, transactions);
    const debt = due ? paymentDueInfo(b, todayKey, transactions).debt : 0;
    const paidThrough = !arrival && !due ? paymentSoonInfo(b, todayKey, transactions).paidThroughKey : null;
    const nights = mskNightDiff(b.checkIn, b.checkOut);
    const place = placeLabel(b.bedId);
    return (
      <button
        key={b.id}
        type="button"
        onClick={() => setOpenBooking(b)}
        className="w-full text-left px-4 py-3 flex items-center gap-3 hover:bg-muted/50 transition-colors"
      >
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[13px] font-bold text-foreground truncate">{b.guestName}</span>
            {place && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-muted text-muted-foreground shrink-0">{place}</span>}
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            {fmtDate(b.checkIn, true)} → {fmtDate(b.checkOut, true)} · {nights} ноч.
          </div>
        </div>
        <div className="text-right shrink-0">
          {arrival ? (
            <span className="text-[11px] font-bold text-primary">Ожидает заселения</span>
          ) : due ? (
            <span className="text-[11px] font-bold text-destructive">Долг {money(debt)}</span>
          ) : paidThrough ? (
            <span className="text-[11px] font-semibold text-success">Оплачено до {fmtKey(paidThrough)}</span>
          ) : (
            <span className="text-[11px] font-semibold text-muted-foreground">{money(b.paid)} из {money(b.amount)}</span>
          )}
        </div>
        <ChevronRight size={15} className="text-muted-foreground shrink-0" />
      </button>
    );
  }

  const empty = residents.length === 0 && arrivals.length === 0 && orgOccupants.length === 0;

  return (
    <>
      <Modal onClose={onClose} className="max-w-[520px]" sheetOnMobile>
        <div className="px-5 py-4 flex items-start justify-between gap-3 border-b border-border">
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold text-foreground">{isDorm ? room.number : `Номер ${room.number}`}</h2>
            <p className="text-[12px] text-muted-foreground mt-0.5 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full shrink-0" style={{ background: rs.color }} />
              {rs.label} · {room.floor} этаж
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onEdit && (
              <button
                type="button"
                onClick={onEdit}
                className="flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-bold rounded-lg border border-border text-foreground hover:bg-muted"
              >
                <Edit2 size={12} /> Настройки номера
              </button>
            )}
            <button type="button" onClick={onClose} aria-label="Закрыть" className="p-1.5 rounded-lg text-muted-foreground hover:bg-muted">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">
          {empty ? (
            <p className="text-[13px] text-muted-foreground text-center py-10">Сейчас в комнате никто не живёт</p>
          ) : (
            <>
              {residents.length > 0 && (
                <section>
                  <h3 className="px-4 pt-3 pb-1 text-[11px] font-bold text-muted-foreground uppercase">
                    Проживают <span className="text-foreground">{residents.length}</span>
                  </h3>
                  <div className="divide-y divide-border/40">{residents.map((b) => residentRow(b))}</div>
                </section>
              )}
              {arrivals.length > 0 && (
                <section className="border-t border-border/60">
                  <h3 className="px-4 pt-3 pb-1 text-[11px] font-bold text-muted-foreground uppercase flex items-center gap-1.5">
                    <LogIn size={11} /> Заезд сегодня <span className="text-foreground">{arrivals.length}</span>
                  </h3>
                  <div className="divide-y divide-border/40">{arrivals.map((b) => residentRow(b, true))}</div>
                </section>
              )}
              {orgOccupants.length > 0 && (
                <section className="border-t border-border/60">
                  <h3 className="px-4 pt-3 pb-1 text-[11px] font-bold text-muted-foreground uppercase flex items-center gap-1.5">
                    <Building2 size={11} /> Организации
                  </h3>
                  <div className="divide-y divide-border/40">
                    {orgOccupants.map((o) => (
                      <Link
                        key={o.id}
                        href="/organizations"
                        className="px-4 py-3 flex items-center gap-3 hover:bg-muted/50 transition-colors"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[13px] font-bold text-foreground truncate">{o.orgName}</span>
                            {placeLabel(o.bedId) && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-muted text-muted-foreground shrink-0">{placeLabel(o.bedId)}</span>
                            )}
                          </div>
                          <div className="text-[11px] text-muted-foreground mt-0.5">до {fmtDate(o.checkOut, true)}</div>
                        </div>
                        <ChevronRight size={15} className="text-muted-foreground shrink-0" />
                      </Link>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </Modal>
      {openBooking && <BookingModal booking={openBooking} onClose={() => setOpenBooking(null)} />}
    </>
  );
}
