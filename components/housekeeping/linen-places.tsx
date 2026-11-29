"use client";

import { useMemo, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { fmtMskDateKey, mskDateKey } from "@/lib/msk-time";
import { planLinenPlaces, type LinenPlace, type LinenStay, type LinenTask } from "@/lib/linen-cycle";
import type { HkTask } from "@/lib/types";

function dayLabel(key: string | null): string {
  if (!key) return "—";
  return fmtMskDateKey(key);
}

export function LinenPlaces({
  places,
  stays,
  tasks,
  history,
  busy,
  onCreate,
}: {
  places: LinenPlace[];
  stays: LinenStay[];
  tasks: LinenTask[];
  history: HkTask[];
  busy: boolean;
  onCreate: (place: LinenPlace, resetsCycle: boolean) => Promise<string | null>;
}) {
  const today = mskDateKey();
  const rows = useMemo(
    () =>
      planLinenPlaces(places, stays, tasks, today).sort((a, b) => {
        if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
        if (a.turnoverDue !== b.turnoverDue) return a.turnoverDue ? -1 : 1;
        if (a.nextDue && b.nextDue && a.nextDue !== b.nextDue) return a.nextDue.localeCompare(b.nextDue);
        if (!a.nextDue && b.nextDue) return 1;
        if (a.nextDue && !b.nextDue) return -1;
        return a.label.localeCompare(b.label, "ru", { numeric: true });
      }),
    [places, stays, tasks, today]
  );
  const [picked, setPicked] = useState<(typeof rows)[number] | null>(null);
  const [error, setError] = useState("");

  const pickedHistory = picked
    ? history
        .filter((task) => (picked.bedId ? task.bedId === picked.bedId : !task.bedId && task.roomId === picked.roomId))
        .sort((a, b) => (b.completedAt || b.createdAt || "").localeCompare(a.completedAt || a.createdAt || ""))
    : [];
  const openOnPicked = picked
    ? history.some(
        (task) =>
          task.status !== "done" &&
          (picked.bedId ? task.bedId === picked.bedId : !task.bedId && task.roomId === picked.roomId)
      )
    : false;

  async function create(resetsCycle: boolean) {
    if (!picked) return;
    setError("");
    const message = await onCreate(picked, resetsCycle);
    if (message) setError(message);
    else setPicked(null);
  }

  return (
    <>
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-[11px] text-muted-foreground border-b border-border">
              <th className="text-left font-semibold px-4 py-2">Место</th>
              <th className="text-left font-semibold px-2 py-2">Кто живёт</th>
              <th className="text-left font-semibold px-2 py-2">Проживание</th>
              <th className="text-left font-semibold px-2 py-2">Следующий перестил</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => (
              <tr
                key={`${row.roomId}:${row.bedId ?? ""}`}
                className="cursor-pointer hover:bg-muted/40"
                onClick={() => {
                  setError("");
                  setPicked(row);
                }}
              >
                <td className="px-4 py-2.5 font-black">№{row.label}</td>
                <td className="px-2 py-2.5">{row.occupantName ?? "свободно"}</td>
                <td className="px-2 py-2.5 text-muted-foreground">
                  {row.stayFrom ? `${dayLabel(row.stayFrom)} — ${dayLabel(row.stayTo)}` : "—"}
                </td>
                <td className={`px-2 py-2.5 ${row.overdue || row.turnoverDue ? "font-bold text-destructive" : ""}`}>
                  {row.turnoverDue ? "сегодня, смена жильца" : row.nextDue ? dayLabel(row.nextDue) : "—"}
                  {row.overdue && !row.turnoverDue ? " · просрочен" : ""}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-[12px] text-muted-foreground">
                  Нет мест
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {picked && (
        <Modal onClose={() => setPicked(null)} className="max-w-lg" ariaLabel="Перестил">
          <div className="px-5 py-4 border-b border-border">
            <h2 className="text-[15px] font-bold">№{picked.label}</h2>
            <p className="text-[12px] text-muted-foreground mt-1">
              {picked.occupantName ? `${picked.occupantName}, ${dayLabel(picked.stayFrom)} — ${dayLabel(picked.stayTo)}` : "Свободно"}
              {picked.nextDue ? ` · следующий перестил ${dayLabel(picked.nextDue)}` : ""}
            </p>
          </div>
          <div className="p-5 space-y-4">
            {openOnPicked ? (
              <p className="text-[13px]">Эта койка уже стоит в списке на сегодня.</p>
            ) : (
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void create(true)}
                  className="px-3 py-2 text-[12px] font-semibold rounded-lg bg-primary text-primary-foreground disabled:opacity-50"
                >
                  Перестелить, 7 дней от сегодня
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void create(false)}
                  className="px-3 py-2 text-[12px] font-semibold rounded-lg border border-border disabled:opacity-50"
                >
                  Перестелить, дату не менять
                </button>
              </div>
            )}
            {error && <p className="text-[12px] text-destructive font-semibold">{error}</p>}
            <div>
              <h3 className="text-[12px] font-bold text-muted-foreground mb-2">История</h3>
              {pickedHistory.length === 0 ? (
                <p className="text-[12px] text-muted-foreground">Перестилов ещё не было.</p>
              ) : (
                <ul className="space-y-1.5 max-h-64 overflow-y-auto">
                  {pickedHistory.map((task) => (
                    <li key={task.id} className="text-[12.5px] flex justify-between gap-3">
                      <span>
                        {task.type}
                        {task.resetsCycle === false ? " · срок не сдвинут" : ""}
                      </span>
                      <span className="text-muted-foreground shrink-0">
                        {task.status === "done"
                          ? dayLabel(task.completedAt ? mskDateKey(new Date(task.completedAt)) : null)
                          : "в списке"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
