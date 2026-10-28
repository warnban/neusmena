"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Check, ChevronRight, ClipboardList, Plus } from "lucide-react";
import { useApp } from "@/components/providers/app-data";
import { TaskDetailModal } from "@/components/tasks/task-detail-modal";
import { TaskFormModal } from "@/components/tasks/task-form-modal";
import { useOpsTasks } from "@/components/tasks/use-ops-tasks";
import { fmtMskDateTime } from "@/lib/msk-time";
import { isOpsTaskOverdue, type OpsTask } from "@/lib/ops-tasks";

/** Открытые поручения смены на дашборде. */
export function OpsTasksCard({ className = "" }: { className?: string }) {
  const { hotelId, currentUser, canWriteHotelOps } = useApp();
  const { tasks, loading, error, reload, upsert, remove, toggleDone } = useOpsTasks(hotelId);
  const [formOpen, setFormOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState("");
  const [actionError, setActionError] = useState("");

  const open = useMemo(
    () =>
      tasks
        .filter((t) => t.status === "open")
        .sort(
          (a, b) =>
            Number(isOpsTaskOverdue(b)) - Number(isOpsTaskOverdue(a)) ||
            Number(b.priority === "high") - Number(a.priority === "high") ||
            (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999")
        ),
    [tasks]
  );
  const overdueCount = open.filter((t) => isOpsTaskOverdue(t)).length;
  const detailTask = detailId ? tasks.find((t) => t.id === detailId) ?? null : null;

  const canToggle = (t: OpsTask) => canWriteHotelOps || (currentUser != null && t.assigneeId === currentUser.id);

  async function toggle(t: OpsTask) {
    setBusyId(t.id);
    setActionError("");
    try {
      setActionError(await toggleDone(t));
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className={`bg-card rounded-lg p-4 border border-border flex flex-col ${className}`}>
      <div className="flex items-center justify-between gap-2 border-b border-border pb-1.5 mb-3 flex-wrap">
        <div className="min-w-0">
          <h3 className="eyebrow">Поручения</h3>
          {overdueCount > 0 && (
            <p className="text-[10px] text-destructive font-semibold mt-0.5">просрочено: {overdueCount}</p>
          )}
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          <span className="tabular text-[12px] font-semibold text-foreground mr-1">{open.length}</span>
          {canWriteHotelOps && (
            <button
              type="button"
              onClick={() => setFormOpen(true)}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border border-border text-foreground hover:bg-muted"
            >
              <Plus size={12} /> Поручение
            </button>
          )}
          <Link
            href="/tasks"
            className="inline-flex items-center px-1.5 py-1 text-[11px] font-semibold rounded-md text-muted-foreground hover:bg-muted"
            aria-label="Все задачи"
          >
            Все <ChevronRight size={12} />
          </Link>
        </div>
      </div>

      {(error || actionError) && (
        <p role="alert" className="text-[11px] font-semibold text-destructive mb-2">
          {error || actionError}{" "}
          {error && (
            <button type="button" onClick={() => void reload()} className="underline">
              Повторить
            </button>
          )}
        </p>
      )}

      <div className="flex-1 max-h-80 overflow-y-auto custom-scrollbar">
        {loading ? (
          <p className="text-[12px] text-muted-foreground/70 py-4">Загрузка…</p>
        ) : open.length === 0 ? (
          <div className="py-6 flex flex-col items-center text-center gap-1.5">
            <ClipboardList size={20} className="text-muted-foreground/50" />
            <p className="text-[12px] text-muted-foreground/70">Открытых поручений нет.</p>
          </div>
        ) : (
          open.map((t) => {
            const overdue = isOpsTaskOverdue(t);
            const meta = [
              t.assigneeName || "Не назначено",
              t.roomNumber ? `№${t.roomNumber}` : null,
              t.guestName || null,
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <div key={t.id} className="flex items-center gap-2.5 py-2 border-b border-border last:border-0">
                {canToggle(t) ? (
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={false}
                    aria-label={`Отметить выполненным: ${t.title}`}
                    onClick={() => void toggle(t)}
                    disabled={busyId === t.id}
                    className="w-5 h-5 rounded-md border-2 border-border hover:border-primary flex items-center justify-center flex-shrink-0 transition-colors disabled:opacity-50 group"
                  >
                    <Check size={12} strokeWidth={3} className="opacity-0 group-hover:opacity-40 text-primary" />
                  </button>
                ) : (
                  <span className="w-5 h-5 flex-shrink-0" />
                )}
                <button
                  type="button"
                  onClick={() => setDetailId(t.id)}
                  className="flex-1 min-w-0 text-left rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {t.priority === "high" && (
                      <span className="text-[9px] font-bold uppercase tracking-wide text-destructive flex-shrink-0">срочно</span>
                    )}
                    <span className="text-[12px] font-medium text-foreground truncate">{t.title}</span>
                  </div>
                  <div className="text-[10px] text-muted-foreground truncate">
                    {meta}
                    {t.dueAt && (
                      <span className={overdue ? "text-destructive font-semibold" : ""}>
                        {" · "}
                        {overdue ? "просрочено · " : "до "}
                        {fmtMskDateTime(new Date(t.dueAt))}
                      </span>
                    )}
                  </div>
                </button>
              </div>
            );
          })
        )}
      </div>

      {formOpen && <TaskFormModal onClose={() => setFormOpen(false)} onSaved={upsert} />}
      {detailTask && (
        <TaskDetailModal task={detailTask} onClose={() => setDetailId(null)} onChanged={upsert} onDeleted={remove} />
      )}
    </div>
  );
}
