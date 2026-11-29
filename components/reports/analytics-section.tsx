"use client";

import dynamic from "next/dynamic";
import { TableSkeleton } from "@/components/ui/primitives";
import { MonthComparisonPanel } from "@/components/reports/month-comparison-panel";
import { useSectionTab } from "@/components/shell/use-section-tab";
import type { TxFilterState } from "@/components/reports/transactions-panel";
import type { MonthKey } from "@/lib/month-comparison";
import type { Bed, Booking, Hotel, OrganizationStay, Room, Transaction, TransactionCategoryDef } from "@/lib/types";

const OverviewReport = dynamic(
  () => import("@/components/reports/overview-report").then((m) => m.OverviewReport),
  { loading: () => <TableSkeleton rows={6} cols={3} /> }
);

export function AnalyticsSection({
  hotels,
  hotelId,
  setHotelId,
  transactions,
  bookings,
  htxns,
  scopedBookings,
  scopedRooms,
  scopedBeds,
  scopedOrgStays,
  pmConfig,
  transactionCategories,
  monthToDateLabel,
  onOpenTransactions,
  onOpenTransactionsByCategory,
}: {
  hotels: Hotel[];
  hotelId: string | "all";
  setHotelId: (id: string | "all") => void;
  transactions: Transaction[];
  bookings: Booking[];
  htxns: Transaction[];
  scopedBookings: Booking[];
  scopedRooms: Room[];
  scopedBeds: Bed[];
  scopedOrgStays: OrganizationStay[];
  pmConfig: Record<string, { label: string; color: string; bg: string; icon: string }>;
  transactionCategories: TransactionCategoryDef[];
  monthToDateLabel: string;
  onOpenTransactions: (preset: Partial<TxFilterState>) => void;
  onOpenTransactionsByCategory: (direction: "income" | "expense", category: string, month: MonthKey) => void;
}) {
  const [analyticsView, setAnalyticsView] = useSectionTab("view", ["comparison", "overview"], "comparison");

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {([["comparison", "Сравнение"], ["overview", "Обзор"]] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setAnalyticsView(key)}
            className={`px-4 py-2 rounded-full text-[12px] font-bold transition-colors ${
              analyticsView === key
                ? "bg-foreground text-background"
                : "bg-muted text-muted-foreground hover:text-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {analyticsView === "comparison" ? (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-muted-foreground uppercase mr-1">Отель</span>
            {hotels.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => setHotelId(h.id)}
                className={`px-3 py-1.5 rounded-lg text-[12px] font-bold border transition-colors ${
                  hotelId === h.id
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                {h.name}
              </button>
            ))}
          </div>
          {hotelId === "all" ? (
            <div className="rounded-xl border border-border bg-card p-8 text-center">
              <p className="text-[14px] font-bold text-foreground">Выберите отель</p>
              <p className="text-[12px] text-muted-foreground mt-2 max-w-md mx-auto">
                Месяцы сравниваются по каждому отелю отдельно.
              </p>
            </div>
          ) : (
            <MonthComparisonPanel
              hotelId={hotelId}
              hotelName={hotels.find((h) => h.id === hotelId)?.name ?? ""}
              transactions={transactions}
              bookings={bookings}
              pmConfig={pmConfig}
              transactionCategories={transactionCategories}
              onOpenTransactions={onOpenTransactions}
            />
          )}
        </>
      ) : (
        <OverviewReport
          htxns={htxns}
          scopedBookings={scopedBookings}
          scopedRooms={scopedRooms}
          scopedBeds={scopedBeds}
          scopedOrgStays={scopedOrgStays}
          pmConfig={pmConfig}
          transactionCategories={transactionCategories}
          monthToDateLabel={monthToDateLabel}
          onOpenTransactions={onOpenTransactions}
          onOpenTransactionsByCategory={onOpenTransactionsByCategory}
        />
      )}
    </>
  );
}
