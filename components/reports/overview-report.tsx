"use client";

import { useMemo } from "react";
import {
  ComposedChart, Bar, Line,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts";
import { KpiCard } from "@/components/ui/kpi-card";
import { money } from "@/lib/format";
import { buildMonthlyReport, calcKpis } from "@/lib/reporting";
import { CategoryBreakdownPanel } from "@/components/reports/category-breakdown-panel";
import { PaymentBalancePanel } from "@/components/reports/payment-balance-panel";
import type { TxFilterState } from "@/components/reports/transactions-panel";
import type { MonthKey } from "@/lib/month-comparison";
import type { Bed, Booking, OrganizationStay, Room, Transaction, TransactionCategoryDef } from "@/lib/types";

export function OverviewReport({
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
  const pmCodes = useMemo(() => Object.keys(pmConfig), [pmConfig]);
  const revMonthlyData = useMemo(
    () => buildMonthlyReport(htxns, scopedBookings, scopedRooms, pmCodes, 6, scopedBeds, scopedOrgStays),
    [htxns, scopedBookings, scopedRooms, scopedBeds, scopedOrgStays, pmCodes]
  );
  const kpis = useMemo(
    () => calcKpis(htxns, scopedBookings, scopedRooms, pmCodes, scopedBeds, scopedOrgStays),
    [htxns, scopedBookings, scopedRooms, scopedBeds, scopedOrgStays, pmCodes]
  );

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <KpiCard label="Выручка" value={money(kpis.monthRevenue)} sub={monthToDateLabel} trend={kpis.revenueTrend ? `${kpis.revenueTrend > 0 ? "+" : ""}${kpis.revenueTrend}%` : undefined} trendDir={kpis.revenueTrend >= 0 ? "up" : "down"} accent="#F59E0B" />
        <KpiCard label="Загрузка" value={`${kpis.occupancy}%`} sub={monthToDateLabel} trend={kpis.occupancyTrend ? `${kpis.occupancyTrend > 0 ? "+" : ""}${kpis.occupancyTrend}%` : undefined} trendDir={kpis.occupancyTrend >= 0 ? "up" : "down"} spark={kpis.spark} accent="hsl(var(--primary))" />
        <KpiCard label="RevPAR" value={kpis.roomRevenueMonth ? money(kpis.revpar) : "—"} accent="hsl(var(--primary))" />
      </div>
      <PaymentBalancePanel
        transactions={htxns}
        bookings={scopedBookings}
        pmConfig={pmConfig}
        transactionCategories={transactionCategories}
        onOpenTransactions={onOpenTransactions}
      />
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <div className="lg:col-span-3 bg-card rounded-xl p-5 border border-border">
          <h3 className="text-[13px] font-bold text-foreground mb-4">Выручка и загрузка · 6 месяцев</h3>
          <ResponsiveContainer width="100%" height={240}>
            <ComposedChart data={revMonthlyData} margin={{ left: -10, right: 20 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="m" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis yAxisId="rev" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={(v) => (v / 1000).toFixed(0) + "k"} />
              <YAxis yAxisId="occ" orientation="right" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} domain={[0, 100]} tickFormatter={(v) => v + "%"} />
              <Tooltip formatter={(v, name) => [name === "Загрузка %" ? `${v}%` : money(Number(v)), name]} />
              <Bar yAxisId="rev" dataKey="rev" fill="hsl(var(--primary))" radius={[6, 6, 0, 0]} barSize={32} name="Выручка" />
              <Line yAxisId="occ" type="monotone" dataKey="occ" stroke="#10B981" strokeWidth={2.5} dot={{ r: 4, fill: "#10B981" }} name="Загрузка %" />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div className="lg:col-span-2">
          <CategoryBreakdownPanel
            transactions={htxns}
            bookings={scopedBookings}
            transactionCategories={transactionCategories}
            onCategoryClick={onOpenTransactionsByCategory}
          />
        </div>
      </div>
    </>
  );
}
