"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { TopBar } from "@/components/shell/topbar";
import { TableSkeleton } from "@/components/ui/primitives";
import { useApp } from "@/components/providers/app-data";
import { useSectionTab } from "@/components/shell/use-section-tab";
import { fmtMskDateKey, mskDateKey } from "@/lib/msk-time";
import { monthDateRange, type MonthKey } from "@/lib/month-comparison";
import { TX_FOCUS_PARAM } from "@/lib/transaction-link";
import type { TxFilterState } from "@/components/reports/transactions-panel";

const chunkFallback = () => <TableSkeleton rows={6} cols={4} />;

const AnalyticsSection = dynamic(
  () => import("@/components/reports/analytics-section").then((m) => m.AnalyticsSection),
  { loading: chunkFallback }
);
const RevenueSlicePanel = dynamic(
  () => import("@/components/reports/revenue-slice-panel").then((m) => m.RevenueSlicePanel),
  { loading: chunkFallback }
);
const FinanceReport = dynamic(
  () => import("@/components/reports/finance-report").then((m) => m.FinanceReport),
  { loading: chunkFallback }
);
const ShiftHandoverPanel = dynamic(
  () => import("@/components/reports/shift-handover-panel").then((m) => m.ShiftHandoverPanel),
  { loading: chunkFallback }
);
const DailyReportPanel = dynamic(
  () => import("@/components/reports/daily-report-panel").then((m) => m.DailyReportPanel),
  { loading: chunkFallback }
);
const SalariesPanel = dynamic(
  () => import("@/components/reports/salaries-panel").then((m) => m.SalariesPanel),
  { loading: chunkFallback }
);
const TransactionsPanel = dynamic(
  () => import("@/components/reports/transactions-panel").then((m) => m.TransactionsPanel),
  { loading: chunkFallback }
);

const MANAGER_TABS = ["analytics", "revenue", "finance", "shift", "daily", "salaries", "transactions"] as const;
const ADMIN_TABS = ["shift", "daily", "salaries", "transactions"] as const;
type ReportTab = (typeof MANAGER_TABS)[number];

const TAB_LABEL: Record<ReportTab, string> = {
  analytics: "Аналитика",
  revenue: "Срез по выручке",
  finance: "Финансы",
  shift: "Пересменка",
  daily: "Ежедневный",
  salaries: "Зарплаты",
  transactions: "Транзакции",
};

function ReportsPage() {
  const {
    transactions, hotelId, setHotelId, bookings, rooms, beds, hotels, organizationStays,
    pmConfig, transactionCategories, refresh, loading, canManageSettings, canWriteHotelOps, session,
  } = useApp();
  const router = useRouter();
  const limited = session?.role === "admin";
  const allowed = limited ? ADMIN_TABS : MANAGER_TABS;
  const fallback: ReportTab = limited ? "shift" : "analytics";
  const [tab, setTab] = useSectionTab("tab", allowed, fallback, ["view", "pay"]);
  const [txPreset, setTxPreset] = useState<Partial<TxFilterState> | null>(null);
  const [focusTxId, setFocusTxId] = useState<string | null>(null);

  const activeHotelId = hotelId === "all" ? (hotels[0]?.id ?? "") : hotelId;
  const activeHotelName = hotels.find((h) => h.id === activeHotelId)?.name ?? "";

  useEffect(() => {
    if (loading) return;
    const raw = new URLSearchParams(window.location.search).get("tab");
    if (raw && !(allowed as readonly string[]).includes(raw)) setTab(fallback);
  }, [loading, allowed, fallback, setTab]);

  useEffect(() => {
    const txId = new URLSearchParams(window.location.search).get(TX_FOCUS_PARAM);
    if (!txId) return;
    setFocusTxId(txId);
    const params = new URLSearchParams(window.location.search);
    params.delete(TX_FOCUS_PARAM);
    const q = params.toString();
    router.replace(q ? `/reports?${q}` : "/reports", { scroll: false });
  }, [router]);

  useEffect(() => {
    if (!focusTxId || hotelId === "all") return;
    const tx = transactions.find((t) => t.id === focusTxId);
    if (tx && tx.hotelId !== hotelId) setHotelId(tx.hotelId);
  }, [focusTxId, transactions, hotelId, setHotelId]);

  function openTransactions(preset: Partial<TxFilterState>) {
    setTab("transactions");
    setTxPreset(preset);
  }

  function openTransactionsByCategory(direction: "income" | "expense", category: string, month: MonthKey) {
    const range = monthDateRange(month);
    openTransactions({ direction, category, dateFrom: range.from, dateTo: range.to, excludeOta: true });
  }

  useEffect(() => {
    if (tab !== "transactions") setTxPreset(null);
  }, [tab]);

  const htxns = useMemo(
    () => transactions.filter((t) => hotelId === "all" || t.hotelId === hotelId),
    [transactions, hotelId]
  );
  const scopedBookings = useMemo(
    () => (hotelId === "all" ? bookings : bookings.filter((b) => b.hotelId === hotelId)),
    [bookings, hotelId]
  );
  const scopedRooms = useMemo(
    () => (hotelId === "all" ? rooms : rooms.filter((r) => r.hotelId === hotelId)),
    [rooms, hotelId]
  );
  const scopedBeds = useMemo(
    () => (hotelId === "all" ? beds : beds.filter((b) => b.hotelId === hotelId)),
    [beds, hotelId]
  );
  const scopedOrgStays = useMemo(
    () => (hotelId === "all" ? organizationStays : organizationStays.filter((s) => s.hotelId === hotelId)),
    [organizationStays, hotelId]
  );

  const todayKey = mskDateKey();
  const monthToDateLabel = `с 1 по ${fmtMskDateKey(todayKey, true)}`;
  const visibleTabs = limited ? ADMIN_TABS : MANAGER_TABS;

  if (loading) {
    return (
      <>
        <TopBar title="Отчёты и аналитика" />
        <div className="flex-1 p-4 md:p-6"><TableSkeleton rows={8} cols={5} /></div>
      </>
    );
  }

  return (
    <>
      <TopBar title="Отчёты и аналитика" />
      <div className="bg-card px-6 flex gap-1 border-b border-border flex-wrap">
        {visibleTabs.map((id) => (
          <button key={id} onClick={() => setTab(id)} className={`px-4 py-3 text-[13px] font-semibold transition-all ${tab === id ? "text-primary border-b-2 border-primary" : "text-muted-foreground hover:text-foreground"}`}>{TAB_LABEL[id]}</button>
        ))}
      </div>
      <div className="flex-1 overflow-auto p-4 md:p-6 space-y-5 min-w-0">
        {tab === "analytics" && !limited && (
          <AnalyticsSection
            hotels={hotels}
            hotelId={hotelId}
            setHotelId={setHotelId}
            transactions={transactions}
            bookings={bookings}
            htxns={htxns}
            scopedBookings={scopedBookings}
            scopedRooms={scopedRooms}
            scopedBeds={scopedBeds}
            scopedOrgStays={scopedOrgStays}
            pmConfig={pmConfig}
            transactionCategories={transactionCategories}
            monthToDateLabel={monthToDateLabel}
            onOpenTransactions={openTransactions}
            onOpenTransactionsByCategory={openTransactionsByCategory}
          />
        )}
        {tab === "revenue" && !limited && (
          <RevenueSlicePanel transactions={transactions} hotels={hotels} />
        )}
        {tab === "finance" && !limited && (
          <FinanceReport
            htxns={htxns}
            scopedBookings={scopedBookings}
            scopedRooms={scopedRooms}
            scopedBeds={scopedBeds}
            scopedOrgStays={scopedOrgStays}
            pmConfig={pmConfig}
            onOpenTransactions={openTransactions}
          />
        )}
        {tab === "shift" && (
          activeHotelId ? (
            <ShiftHandoverPanel hotelId={activeHotelId} hotelName={activeHotelName} pmConfig={pmConfig} />
          ) : (
            <p className="text-sm text-muted-foreground">Выберите отель для пересменки</p>
          )
        )}
        {tab === "daily" && (
          activeHotelId ? (
            <DailyReportPanel
              hotelId={activeHotelId}
              hotelName={activeHotelName}
              pmConfig={pmConfig}
              canReopenReport={canManageSettings}
              onClosed={refresh}
            />
          ) : (
            <p className="text-sm text-muted-foreground">Выберите отель для ежедневного отчёта</p>
          )
        )}
        {tab === "salaries" && <SalariesPanel />}
        {tab === "transactions" && (
          <TransactionsPanel
            transactions={htxns}
            hotels={hotels}
            hotelId={hotelId}
            pmConfig={pmConfig}
            transactionCategories={transactionCategories}
            canManageSettings={canManageSettings}
            canCancelTransactions={canWriteHotelOps}
            onRefresh={refresh}
            preset={txPreset}
            focusTxId={focusTxId}
            onFocused={() => setFocusTxId(null)}
          />
        )}
      </div>
    </>
  );
}

export default function ReportsPageEntry() {
  return (
    <Suspense fallback={null}>
      <ReportsPage />
    </Suspense>
  );
}
