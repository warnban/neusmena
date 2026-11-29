"use client";

import { useMemo, useState } from "react";
import {
  Plus, ShoppingBag, ArrowRightLeft, Search,
} from "lucide-react";
import { TopBar } from "@/components/shell/topbar";
import { Section, TableSkeleton } from "@/components/ui/primitives";
import { NewBookingModal } from "@/components/modals/new-booking-modal";
import { CheckInModal } from "@/components/modals/check-in-modal";
import { BookingModal } from "@/components/modals/booking-modal";
import { SaleModal } from "@/components/modals/sale-modal";
import { RelocateModal } from "@/components/modals/relocate-modal";
import { QuickLookupModal } from "@/components/modals/quick-lookup-modal";
import { OpsTasksCard } from "@/components/tasks/ops-tasks-card";
import { RecentOpsCard } from "@/components/dashboard/recent-ops-card";
import {
  buildStayReminders,
  filterPaymentDueBookings,
  paymentDueInfo,
  paymentSoonInfo,
  type StayReminderKind,
} from "@/lib/booking-payment-due";
import { mskDayAfter, mskDateKey, parseMskDateKey } from "@/lib/msk-time";
import { isAwaitingCheckIn } from "@/lib/booking-arrivals";
import { guestStayPlace } from "@/lib/dorm";
import { useApp } from "@/components/providers/app-data";
import { money, fmtDate, inits } from "@/lib/format";
import { occupancyOnDate } from "@/lib/occupancy-capacity";
import type { Booking } from "@/lib/types";

const STAY_REMINDER_LABEL: Record<StayReminderKind, string> = {
  paymentSoon: "скоро оплата",
  checkout: "выезд",
};

/** Компактная кнопка действия смены (тихий язык). */
function ActionButton({
  icon,
  label,
  count,
  primary,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  count?: number;
  primary?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-2 px-3.5 py-2 text-[13px] font-semibold rounded-md transition-colors ${
        primary
          ? "bg-primary text-primary-foreground hover:bg-primary/90"
          : "bg-card text-foreground border border-border hover:bg-muted"
      }`}
    >
      {icon}
      {label}
      {count != null && count > 0 && (
        <span className={`tabular text-[11px] ${primary ? "opacity-80" : "text-muted-foreground"}`}>{count}</span>
      )}
    </button>
  );
}

function GuestRow({
  booking,
  roomNumber,
  subline,
  sublineWarn,
  btnLabel,
  primary,
  onAction,
  secondaryLabel,
  onSecondary,
}: {
  booking: Booking;
  roomNumber?: string;
  subline?: string;
  sublineWarn?: boolean;
  btnLabel: string;
  primary?: boolean;
  onAction: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
}) {
  return (
    <div className="flex items-center gap-2.5 py-2 border-b border-border last:border-0">
      <div className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-semibold flex-shrink-0 bg-secondary text-secondary-foreground border border-border">
        {inits(booking.guestName)}
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-[12px] font-medium text-foreground truncate">{booking.guestName}</div>
        <div className={`text-[10px] truncate ${sublineWarn ? "text-warning font-medium" : "text-muted-foreground"}`}>
          {roomNumber || ""}
          {subline ? `${roomNumber ? " · " : ""}${subline}` : ""}
        </div>
      </div>
      <div className="flex items-center gap-1 flex-shrink-0">
        {secondaryLabel && onSecondary && (
          <button
            type="button"
            onClick={onSecondary}
            className="px-2 py-1 text-[11px] font-semibold rounded-md text-destructive hover:bg-destructive/10"
          >
            {secondaryLabel}
          </button>
        )}
        <button
          type="button"
          onClick={onAction}
          className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
            primary
              ? "bg-primary text-primary-foreground hover:bg-primary/90"
              : "border border-border text-foreground hover:bg-muted"
          }`}
        >
          {btnLabel}
        </button>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const {
    bookings, rooms, beds, hotels, hotelId, transactions, organizationStays, loading, refresh,
    pmConfig, transactionCategories, canManageSettings, canWriteHotelOps,
  } = useApp();
  const [showNewBooking, setShowNewBooking] = useState(false);
  const [checkInBooking, setCheckInBooking] = useState<Booking | null>(null);
  const [selBooking, setSelBooking] = useState<Booking | null>(null);
  const [bookingTab, setBookingTab] = useState<"details" | "payment" | "history">("details");
  const [showSale, setShowSale] = useState(false);
  const [showRelocate, setShowRelocate] = useState(false);
  const [showLookup, setShowLookup] = useState(false);

  const TODAY = useMemo(() => new Date(), []);
  const tomorrowKey = useMemo(() => mskDayAfter(mskDateKey(TODAY)), [TODAY]);
  const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

  const scopedBookings = useMemo(
    () => (hotelId === "all" ? bookings : bookings.filter((b) => b.hotelId === hotelId)),
    [bookings, hotelId]
  );
  const scopedTxns = useMemo(
    () => (hotelId === "all" ? transactions : transactions.filter((t) => t.hotelId === hotelId)),
    [transactions, hotelId]
  );

  const todayKey = mskDateKey(TODAY);
  const arrivals = scopedBookings
    .filter((b) => isAwaitingCheckIn(b, todayKey))
    .sort((a, b) => mskDateKey(a.checkIn).localeCompare(mskDateKey(b.checkIn)) || a.guestName.localeCompare(b.guestName, "ru"));

  async function cancelArrival(booking: Booking) {
    if (!window.confirm(`Отменить бронь ${booking.guestName}?`)) return;
    const res = await fetch(`/api/bookings/${booking.id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "cancelled" }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      window.alert(typeof data.error === "string" ? data.error : "Не удалось отменить бронь");
      return;
    }
    await refresh();
  }
  const departures = scopedBookings.filter(
    (b) => sameDay(b.checkOut, TODAY) && b.status === "checkedin"
  );
  const payDue = useMemo(
    () => filterPaymentDueBookings(scopedBookings, mskDateKey(), scopedTxns),
    [scopedBookings, scopedTxns]
  );
  const payDueTotal = useMemo(
    () => payDue.reduce((s, b) => s + paymentDueInfo(b, mskDateKey(), scopedTxns).debt, 0),
    [payDue, scopedTxns]
  );
  const stayReminders = useMemo(
    () => buildStayReminders(scopedBookings, mskDateKey(), scopedTxns),
    [scopedBookings, scopedTxns]
  );

  const modals = (
    <>
      {showNewBooking && <NewBookingModal onClose={() => setShowNewBooking(false)} />}
      {checkInBooking && <CheckInModal booking={checkInBooking} onClose={() => setCheckInBooking(null)} />}
      {selBooking && <BookingModal booking={selBooking} initialTab={bookingTab} onClose={() => setSelBooking(null)} />}
      {showSale && <SaleModal onClose={() => setShowSale(false)} />}
      {showRelocate && <RelocateModal onClose={() => setShowRelocate(false)} />}
      {showLookup && <QuickLookupModal onClose={() => setShowLookup(false)} />}
    </>
  );

  if (loading) {
    return (
      <>
        <TopBar title="Смена" />
        <div className="flex-1 p-4 md:p-6">
          <TableSkeleton rows={8} cols={5} />
        </div>
        {modals}
      </>
    );
  }

  return (
    <>
      <TopBar title={hotelId === "all" ? "Смена · Все отели" : "Смена"} subtitle={fmtDate(TODAY)} />
      <div className="flex-1 overflow-auto p-4 md:p-6 space-y-5 min-w-0">
        {/* Действия смены — один primary + тихие вторичные */}
        <div className="flex flex-wrap gap-2">
          <ActionButton icon={<Plus size={15} />} label="Новое бронирование" primary onClick={() => setShowNewBooking(true)} />
          <ActionButton icon={<Search size={15} />} label="Найти гостя" onClick={() => setShowLookup(true)} />
          <ActionButton icon={<ArrowRightLeft size={15} />} label="Переселить" onClick={() => setShowRelocate(true)} />
          <ActionButton icon={<ShoppingBag size={15} />} label="Продажа" onClick={() => setShowSale(true)} />
        </div>

        {hotelId === "all" && (
          <Section title="Объекты">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {hotels.map((h) => {
                const hR = rooms.filter((r) => r.hotelId === h.id);
                const hBeds = beds.filter((b) => b.hotelId === h.id);
                const hBookings = bookings.filter((b) => b.hotelId === h.id);
                const hOrgs = organizationStays.filter((s) => s.hotelId === h.id);
                const hOcc = occupancyOnDate(hBookings, hR, hBeds, TODAY, hOrgs);
                return (
                  <div key={h.id} className="bg-card rounded-lg p-4 border border-border">
                    <div className="flex items-center gap-2.5 mb-3">
                      <div className="w-8 h-8 rounded-md flex items-center justify-center bg-secondary text-secondary-foreground text-[11px] font-semibold tabular border border-border">
                        {h.stars}★
                      </div>
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-foreground truncate">{h.name}</div>
                        <div className="text-[11px] text-muted-foreground">{h.city}</div>
                      </div>
                    </div>
                    <div className="flex justify-between text-[12px]">
                      <div>
                        <div className="font-display font-semibold text-[18px] text-primary tabular">{hOcc.pct}%</div>
                        <div className="text-muted-foreground">загрузка</div>
                      </div>
                      <div className="text-right">
                        <div className="font-display font-semibold text-[18px] text-foreground tabular">{hOcc.occupied}/{hOcc.capacity}</div>
                        <div className="text-muted-foreground">занято</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </Section>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="bg-card rounded-lg p-4 border border-border flex flex-col">
            <div className="flex items-center justify-between border-b border-border pb-1.5 mb-3">
              <h3 className="eyebrow">Ожидается оплата сегодня</h3>
              <span className="tabular text-[12px] font-semibold text-destructive">{payDue.length}</span>
            </div>
            {payDueTotal > 0 && (
              <p className="text-[11px] text-muted-foreground mb-2">Долг: <span className="tabular">{money(payDueTotal)}</span></p>
            )}
            <div className="flex-1 space-y-0 min-h-[120px] max-h-80 overflow-y-auto custom-scrollbar">
              {payDue.map((b) => {
                const room = rooms.find((r) => r.id === b.roomId);
                const place = guestStayPlace(room?.number, b.bedId ? beds.find((bd) => bd.id === b.bedId)?.label : null);
                const due = paymentDueInfo(b, mskDateKey(), scopedTxns);
                const fromLabel = due.firstUnpaidNightKey
                  ? fmtDate(parseMskDateKey(due.firstUnpaidNightKey))
                  : "";
                return (
                  <GuestRow
                    key={b.id}
                    booking={b}
                    roomNumber={place}
                    subline={`${money(due.debt)}${due.debtNights > 0 ? ` · ${due.debtNights} н.` : ""}${fromLabel ? ` · с ${fromLabel}` : ""}`}
                    btnLabel="Оплатить"
                    primary
                    onAction={() => { setSelBooking(b); setBookingTab("payment"); }}
                  />
                );
              })}
              {payDue.length === 0 && (
                <p className="text-[12px] text-muted-foreground/70 py-8">Нет должников на сегодня.</p>
              )}
            </div>
          </div>

          <OpsTasksCard />
          <RecentOpsCard
            bookings={scopedBookings}
            transactions={scopedTxns}
            rooms={rooms}
            beds={beds}
            hotels={hotels}
            hotelId={hotelId}
            pmConfig={pmConfig}
            transactionCategories={transactionCategories}
            canManage={canManageSettings}
            canCancel={canWriteHotelOps}
            onRefresh={refresh}
            onOpenBooking={(booking, tab) => {
              setSelBooking(booking);
              setBookingTab(tab);
            }}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-card rounded-lg p-4 border border-border">
            <div className="flex items-center justify-between border-b border-border pb-1.5 mb-3">
              <div>
                <h3 className="eyebrow">Заезды</h3>
                <p className="text-[10px] text-muted-foreground mt-0.5">сегодня и не заселённые раньше</p>
              </div>
              <span className="tabular text-[12px] font-semibold text-warning">{arrivals.length}</span>
            </div>
            <div className="max-h-80 overflow-y-auto custom-scrollbar">
              {arrivals.map((b) => {
                const room = rooms.find((r) => r.id === b.roomId);
                const place = guestStayPlace(room?.number, b.bedId ? beds.find((bd) => bd.id === b.bedId)?.label : null);
                const late = mskDateKey(b.checkIn) < todayKey;
                return (
                  <GuestRow
                    key={b.id}
                    booking={b}
                    roomNumber={place}
                    subline={late ? `заезд ${fmtDate(b.checkIn)}` : "сегодня"}
                    sublineWarn={late}
                    btnLabel="Заселить"
                    primary
                    onAction={() => setCheckInBooking(b)}
                    secondaryLabel="Отменить"
                    onSecondary={() => cancelArrival(b)}
                  />
                );
              })}
              {arrivals.length === 0 && <p className="text-[12px] text-muted-foreground/70 py-4">Нет записей.</p>}
            </div>
          </div>

          <div className="bg-card rounded-lg p-4 border border-border">
            <div className="flex items-center justify-between border-b border-border pb-1.5 mb-3">
              <h3 className="eyebrow">Выезды сегодня</h3>
              <span className="tabular text-[12px] font-semibold text-primary">{departures.length}</span>
            </div>
            <div className="max-h-80 overflow-y-auto custom-scrollbar">
              {departures.map((b) => {
                const room = rooms.find((r) => r.id === b.roomId);
                const place = guestStayPlace(room?.number, b.bedId ? beds.find((bd) => bd.id === b.bedId)?.label : null);
                return (
                  <GuestRow key={b.id} booking={b} roomNumber={place} btnLabel="Выселить" onAction={() => { setSelBooking(b); setBookingTab("details"); }} />
                );
              })}
              {departures.length === 0 && <p className="text-[12px] text-muted-foreground/70 py-4">Нет записей.</p>}
            </div>
          </div>

          <div className="bg-card rounded-lg p-4 border border-border">
            <div className="flex items-center justify-between border-b border-border pb-1.5 mb-3">
              <div>
                <h3 className="eyebrow">Скоро оплата / выезд завтра</h3>
                <p className="text-[10px] text-muted-foreground mt-0.5">{fmtDate(parseMskDateKey(tomorrowKey))}</p>
              </div>
              <span className="tabular text-[12px] font-semibold text-muted-foreground">{stayReminders.length}</span>
            </div>
            <div className="max-h-80 overflow-y-auto custom-scrollbar">
              {stayReminders.map(({ booking: b, kinds }) => {
                const room = rooms.find((r) => r.id === b.roomId);
                const place = guestStayPlace(room?.number, b.bedId ? beds.find((bd) => bd.id === b.bedId)?.label : null);
                const kindLabels = kinds.map((k) => STAY_REMINDER_LABEL[k]).join(" · ");
                const soon = kinds.includes("paymentSoon") ? paymentSoonInfo(b, mskDateKey(), scopedTxns) : null;
                const dueNow = paymentDueInfo(b, mskDateKey(), scopedTxns);
                const subline = [
                  kindLabels,
                  dueNow.debt > 0 ? `долг ${money(dueNow.debt)}` : "",
                  soon?.paidThroughKey
                    ? `до ${fmtDate(parseMskDateKey(soon.paidThroughKey))} 12:00`
                    : "",
                ].filter(Boolean).join(" · ");
                const payFirst = kinds.includes("paymentSoon") || dueNow.debt > 0;
                return (
                  <GuestRow
                    key={b.id}
                    booking={b}
                    roomNumber={place}
                    subline={subline}
                    btnLabel={payFirst ? "Оплатить" : "Бронь"}
                    primary={payFirst}
                    onAction={() => {
                      setSelBooking(b);
                      setBookingTab(payFirst ? "payment" : "details");
                    }}
                  />
                );
              })}
              {stayReminders.length === 0 && (
                <p className="text-[12px] text-muted-foreground/70 py-4">Нет записей.</p>
              )}
            </div>
          </div>
        </div>
      </div>
      {modals}
    </>
  );
}
