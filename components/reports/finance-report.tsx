"use client";

import { useMemo, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { Icon } from "@/components/icon";
import { useApp } from "@/components/providers/app-data";
import { money } from "@/lib/format";
import { calcPaymentBalances } from "@/lib/finance";
import { buildMonthlyReport } from "@/lib/reporting";
import { OperationDateField } from "@/components/ui/operation-date-field";
import { Modal } from "@/components/ui/modal";
import { mskDateKey } from "@/lib/msk-time";
import type { TxFilterState } from "@/components/reports/transactions-panel";
import type { Bed, Booking, OrganizationStay, Room, Transaction } from "@/lib/types";

export function FinanceReport({
  htxns,
  scopedBookings,
  scopedRooms,
  scopedBeds,
  scopedOrgStays,
  pmConfig,
  onOpenTransactions,
}: {
  htxns: Transaction[];
  scopedBookings: Booking[];
  scopedRooms: Room[];
  scopedBeds: Bed[];
  scopedOrgStays: OrganizationStay[];
  pmConfig: Record<string, { label: string; color: string; bg: string; icon: string }>;
  onOpenTransactions: (preset: Partial<TxFilterState>) => void;
}) {
  const { hotelId, hotels, canManageSettings, refresh } = useApp();
  const [pmVis, setPmVis] = useState<Record<string, boolean>>({});
  const [encModal, setEncModal] = useState<string | null>(null);
  const [encAmount, setEncAmount] = useState("");
  const [encOperationDate, setEncOperationDate] = useState(() => mskDateKey());

  const pmEntries = useMemo(() => Object.entries(pmConfig), [pmConfig]);
  const pmCodes = useMemo(() => pmEntries.map(([code]) => code), [pmEntries]);
  const balances = useMemo(
    () => calcPaymentBalances(htxns, scopedBookings, pmCodes),
    [htxns, scopedBookings, pmCodes]
  );
  const revMonthlyData = useMemo(
    () => buildMonthlyReport(htxns, scopedBookings, scopedRooms, pmCodes, 6, scopedBeds, scopedOrgStays),
    [htxns, scopedBookings, scopedRooms, scopedBeds, scopedOrgStays, pmCodes]
  );

  const visible = useMemo(() => {
    const next: Record<string, boolean> = {};
    for (const code of pmCodes) next[code] = pmVis[code] !== false;
    return next;
  }, [pmCodes, pmVis]);

  async function submitEncashment() {
    if (!encModal) return;
    const amount = Math.round(Number(encAmount));
    if (!amount || amount <= 0) return;
    const hid = hotelId === "all" ? (hotels[0]?.id ?? "") : hotelId;
    await fetch("/api/encashment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        hotelId: hid,
        paymentMethod: encModal,
        amount,
        note: "Инкассация",
        operationDate: canManageSettings ? encOperationDate : undefined,
      }),
    });
    setEncModal(null);
    setEncAmount("");
    await refresh();
  }

  return (
    <>
      <div>
        <h3 className="text-[13px] font-bold text-foreground mb-3">Остатки по способам оплаты</h3>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
          {pmEntries.map(([k, cfg]) => {
            const bal = balances[k] ?? 0;
            return (
              <div
                key={k}
                role="button"
                tabIndex={0}
                onClick={() => onOpenTransactions({ method: k })}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onOpenTransactions({ method: k });
                  }
                }}
                className="bg-card rounded-xl p-4 border border-border text-left w-full hover:border-primary/40 hover:shadow-sm transition-all cursor-pointer"
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: cfg.bg }}><Icon name={cfg.icon} size={14} style={{ color: cfg.color }} /></div>
                  {bal > 0 && (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); setEncModal(k); setEncAmount(String(bal)); }}
                      className="text-[10px] font-bold px-2 py-1 rounded-lg text-white hover:opacity-90"
                      style={{ background: "#EF4444" }}
                    >
                      Инкасс.
                    </button>
                  )}
                </div>
                <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-wide mb-1">{cfg.label}</div>
                <div className="text-[22px] font-black leading-none" style={{ color: bal < 0 ? "#DC2626" : cfg.color }}>{money(bal)}</div>
                <div className="text-[10px] text-muted-foreground mt-2">Нажмите для транзакций</div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="bg-card rounded-xl p-5 border border-border">
        <h3 className="text-[13px] font-bold text-foreground mb-4">Поступления по способам оплаты · по месяцам</h3>
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={revMonthlyData} margin={{ left: -10, right: 10 }}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="m" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={(v) => v / 1000 + "k"} />
            <Tooltip formatter={(v) => [money(Number(v)), ""]} />
            {pmEntries.map(([k, cfg]) =>
              visible[k] ? <Line key={k} type="monotone" dataKey={k} stroke={cfg.color} strokeWidth={2.5} dot={{ r: 3, fill: cfg.color }} name={cfg.label} /> : null
            )}
          </LineChart>
        </ResponsiveContainer>
        <div className="flex flex-wrap items-center gap-2 mt-4">
          {pmEntries.map(([k, cfg]) => (
            <button key={k} onClick={() => setPmVis((v) => ({ ...v, [k]: v[k] === false }))} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-all border" style={{ background: visible[k] ? cfg.bg : undefined, color: visible[k] ? cfg.color : undefined, borderColor: visible[k] ? cfg.color + "60" : undefined }}>
              {visible[k] ? <Eye size={10} /> : <EyeOff size={10} />} {cfg.label}
            </button>
          ))}
        </div>
      </div>

      {encModal && (
        <Modal onClose={() => setEncModal(null)} className="max-w-[380px]" layerClassName="z-[60]">
          <div className="px-6 py-4 border-b border-border"><h2 className="text-[15px] font-bold text-foreground">Инкассация</h2><p className="text-[12px] text-muted-foreground">{pmConfig[encModal]?.label}</p></div>
          <div className="p-6 space-y-4">
            <div className="rounded-xl p-4 text-center border" style={{ background: pmConfig[encModal]?.bg, borderColor: pmConfig[encModal]?.color + "40" }}>
              <div className="text-[11px] font-bold uppercase text-muted-foreground mb-1">Текущий остаток</div>
              <div className="text-[28px] font-black" style={{ color: pmConfig[encModal]?.color }}>{money(balances[encModal] ?? 0)}</div>
            </div>
            <input type="number" value={encAmount} onChange={(e) => setEncAmount(e.target.value)} className="w-full px-3 py-2.5 text-[15px] font-bold rounded-xl outline-none focus:ring-2 focus:ring-ring border border-border bg-muted text-foreground" />
            <OperationDateField
              enabled={canManageSettings}
              value={encOperationDate}
              onChange={setEncOperationDate}
            />
          </div>
          <div className="px-6 py-4 flex gap-2 border-t border-border">
            <button onClick={submitEncashment} className="flex-1 py-2.5 text-white text-[13px] font-bold rounded-xl hover:opacity-90" style={{ background: "linear-gradient(135deg,#EF4444,#DC2626)" }}>Провести</button>
            <button onClick={() => setEncModal(null)} className="px-4 py-2.5 text-[13px] font-semibold rounded-xl bg-muted text-muted-foreground">Отмена</button>
          </div>
        </Modal>
      )}
    </>
  );
}
