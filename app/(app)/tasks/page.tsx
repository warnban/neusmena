"use client";

import { Suspense, useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, ShieldCheck } from "lucide-react";
import { TopBar } from "@/components/shell/topbar";
import { TableSkeleton, EmptyState, ErrorState } from "@/components/ui/primitives";
import { StatusDot } from "@/components/ui/status";
import { Select } from "@/components/ui/select";
import { Icon } from "@/components/icon";
import { useApp } from "@/components/providers/app-data";
import { MigRegModal } from "@/components/modals/mig-reg-modal";
import { TaskFormModal } from "@/components/tasks/task-form-modal";
import { TaskDetailModal } from "@/components/tasks/task-detail-modal";
import { useSectionTab } from "@/components/shell/use-section-tab";
import { useOpsTasks } from "@/components/tasks/use-ops-tasks";
import { effectiveMigStatus } from "@/lib/guest-form";
import { fmtMskDateTime, mskDateKey } from "@/lib/msk-time";
import { isOpsTaskOverdue, type OpsTask } from "@/lib/ops-tasks";
import type { Guest } from "@/lib/types";

type Priority = "high" | "med" | "low";
type Kind = "manual" | "mvd";
type View = "active" | "mine" | "overdue" | "done";

type RowAction = { type: "mvd"; guest: Guest };

interface Row {
  id: string;
  kind: Kind;
  priority: Priority;
  title: string;
  subtitle: string;
  due?: string;
  overdue: boolean;
  icon: string;
  href?: string;
  manual?: OpsTask;
  assigneeName?: string;
  assigneeId?: string | null;
  actions: RowAction[];
  done?: boolean;
}

const PRIORITY_TONE: Record<Priority, string> = {
  high: "#B23B32",
  med: "#B07A1E",
  low: "#5C625A",
};

const PRIORITY_RANK: Record<Priority, number> = { high: 0, med: 1, low: 2 };

const KIND_LABEL: Record<Kind, string> = {
  manual: "Поручение",
  mvd: "Миграционный учёт",
};

const KIND_FILTERS: { id: "all" | Kind; label: string }[] = [
  { id: "all", label: "Все" },
  { id: "manual", label: "Поручения" },
  { id: "mvd", label: "МВД" },
];

const VIEWS: { id: View; label: string }[] = [
  { id: "active", label: "Активные" },
  { id: "mine", label: "Мои" },
  { id: "overdue", label: "Просроченные" },
  { id: "done", label: "Выполнено сегодня" },
];

function commentCount(t: OpsTask): number {
  return t.comments.filter((c) => c.kind === "comment").length;
}

function ruDateToKey(ru: string): string {
  const m = ru.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
}

function TasksPage() {
  const { bookings, guests, hotelId, loading, staff, currentUser, canWriteHotelOps, refreshSilent } = useApp();
  const router = useRouter();
  const [view, setView] = useSectionTab("tab", ["active", "mine", "overdue", "done"], "active");
  const [kindFilter, setKindFilter] = useState<"all" | Kind>("all");
  const [staffFilter, setStaffFilter] = useState("");

  const {
    tasks: manual,
    loading: manualLoading,
    error: manualError,
    reload: loadManual,
    upsert: upsertManual,
    remove: removeManual,
    toggleDone,
  } = useOpsTasks(hotelId);

  const [formOpen, setFormOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [mvdGuest, setMvdGuest] = useState<Guest | null>(null);
  const [busyRow, setBusyRow] = useState("");
  const [actionError, setActionError] = useState("");

  const scopedBookings = useMemo(
    () => (hotelId === "all" ? bookings : bookings.filter((b) => b.hotelId === hotelId)),
    [bookings, hotelId]
  );

  const todayKey = mskDateKey();

  /** Открытые задачи: поручения + уведомления в МВД. */
  const activeRows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const scopedGuestIds = new Set<string>();
    for (const b of scopedBookings) {
      if (b.guestId) scopedGuestIds.add(b.guestId);
    }

    for (const g of guests) {
      if (!g.isForeigner || (hotelId !== "all" && !scopedGuestIds.has(g.id))) continue;
      const status = effectiveMigStatus(g.migRegStatus, g.migRegDeadline);
      if (status === "overdue" || status === "pending") {
        out.push({
          id: `mvd-${g.id}`,
          kind: "mvd",
          priority: status === "overdue" ? "high" : "med",
          title: `Подать уведомление в МВД — ${g.name}`,
          subtitle: status === "overdue" ? "Просрочено" : "Ожидает подачи",
          due: g.migRegDeadline,
          overdue: status === "overdue",
          icon: "ShieldAlert",
          href: "/guests",
          actions: canWriteHotelOps ? [{ type: "mvd", guest: g }] : [],
        });
      }
    }

    for (const t of manual) {
      if (t.status !== "open") continue;
      const overdue = isOpsTaskOverdue(t);
      out.push({
        id: `task-${t.id}`,
        kind: "manual",
        priority: t.priority === "high" || overdue ? "high" : t.priority === "low" ? "low" : "med",
        title: t.title,
        subtitle: [
          t.assigneeName || "Не назначено",
          t.roomNumber ? `№${t.roomNumber}` : null,
          t.guestName || null,
          commentCount(t) ? `комментариев: ${commentCount(t)}` : null,
        ]
          .filter(Boolean)
          .join(" · "),
        due: t.dueAt ? fmtMskDateTime(new Date(t.dueAt)) : undefined,
        overdue,
        icon: "ClipboardList",
        manual: t,
        assigneeId: t.assigneeId,
        assigneeName: t.assigneeName,
        actions: [],
      });
    }

    return out.sort(
      (a, b) =>
        Number(b.overdue) - Number(a.overdue) ||
        PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
    );
  }, [scopedBookings, guests, manual, hotelId, canWriteHotelOps]);

  /** Что уже сделано сегодня — чтобы управляющая видела работу смены. */
  const doneRows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const isToday = (d: Date | string | null | undefined) => Boolean(d) && mskDateKey(new Date(d as string)) === todayKey;

    for (const t of manual) {
      if (t.status === "done" && isToday(t.completedAt)) {
        out.push({
          id: `task-${t.id}`,
          kind: "manual",
          priority: "low",
          title: t.title,
          subtitle: `Выполнил(а): ${t.completedByName || "—"}`,
          due: t.completedAt ? fmtMskDateTime(new Date(t.completedAt)) : undefined,
          overdue: false,
          icon: "ClipboardCheck",
          manual: t,
          assigneeId: t.assigneeId,
          assigneeName: t.assigneeName,
          actions: [],
          done: true,
        });
      }
    }
    for (const g of guests) {
      if (g.isForeigner && g.migRegStatus === "submitted" && ruDateToKey(g.migRegSubmittedAt) === todayKey) {
        out.push({
          id: `mvd-${g.id}`,
          kind: "mvd",
          priority: "low",
          title: `Уведомление в МВД подано — ${g.name}`,
          subtitle: g.migRegNotifNumber ? `№${g.migRegNotifNumber}` : "Без номера уведомления",
          overdue: false,
          icon: "ShieldCheck",
          href: "/guests",
          actions: [],
          done: true,
        });
      }
    }
    return out.sort((a, b) => (b.due ?? "").localeCompare(a.due ?? ""));
  }, [manual, guests, todayKey]);

  const selectedStaff = staff.find((s) => s.id === staffFilter) ?? null;

  const belongsTo = useCallback(
    (r: Row, person: { id: string; name: string } | null) => {
      if (!person) return true;
      return r.kind === "manual" && r.assigneeId === person.id;
    },
    []
  );

  const viewRows = useMemo(() => {
    let rows = view === "done" ? doneRows : activeRows;
    if (view === "mine") rows = rows.filter((r) => belongsTo(r, currentUser));
    if (view === "overdue") rows = rows.filter((r) => r.overdue);
    if (selectedStaff) rows = rows.filter((r) => belongsTo(r, selectedStaff));
    return rows;
  }, [view, doneRows, activeRows, currentUser, selectedStaff, belongsTo]);

  const kindCounts = useMemo(() => {
    const c: Record<string, number> = { all: viewRows.length };
    for (const r of viewRows) c[r.kind] = (c[r.kind] ?? 0) + 1;
    return c;
  }, [viewRows]);

  const filtered = kindFilter === "all" ? viewRows : viewRows.filter((r) => r.kind === kindFilter);

  const viewCounts: Record<View, number> = {
    active: activeRows.length,
    mine: activeRows.filter((r) => belongsTo(r, currentUser)).length,
    overdue: activeRows.filter((r) => r.overdue).length,
    done: doneRows.length,
  };

  const staffOptions = useMemo(
    () => [
      { value: "", label: "Все сотрудники" },
      ...staff
        .filter((s) => hotelId === "all" || s.role === "owner" || s.hotelIds.includes(hotelId))
        .map((s) => ({ value: s.id, label: s.name })),
    ],
    [staff, hotelId]
  );

  function runAction(action: RowAction) {
    setActionError("");
    setMvdGuest(action.guest);
  }

  async function toggleManual(task: OpsTask) {
    setBusyRow(`task-${task.id}`);
    setActionError("");
    try {
      setActionError(await toggleDone(task));
    } finally {
      setBusyRow("");
    }
  }

  const detailTask = detailId ? manual.find((t) => t.id === detailId) ?? null : null;
  const isLoading = loading || manualLoading;

  return (
    <>
      <TopBar
        title="Задачи"
        subtitle={`${activeRows.length} активных${viewCounts.overdue ? ` · ${viewCounts.overdue} просрочено` : ""}${doneRows.length ? ` · ${doneRows.length} сделано сегодня` : ""}`}
      >
        {canWriteHotelOps && (
          <button
            type="button"
            onClick={() => setFormOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 text-[12px] font-semibold rounded-xl text-primary-foreground bg-primary hover:bg-primary/90 transition-colors"
          >
            <Plus size={14} /> Новая задача
          </button>
        )}
      </TopBar>

      <div className="flex-1 overflow-auto p-4 md:p-6 space-y-4 min-w-0">
        {isLoading ? (
          <TableSkeleton rows={8} cols={3} />
        ) : (
          <>
            <div className="flex flex-col lg:flex-row lg:items-center gap-3">
              <div role="tablist" aria-label="Вид списка" className="inline-flex flex-wrap gap-1 p-1 rounded-lg border border-border bg-card">
                {VIEWS.map((v) => {
                  const on = view === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      role="tab"
                      aria-selected={on}
                      onClick={() => {
                        setView(v.id);
                        setKindFilter("all");
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-semibold rounded-md transition-colors ${
                        on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      {v.label}
                      <span className={`tabular text-[11px] ${on ? "opacity-90" : "opacity-70"}`}>{viewCounts[v.id]}</span>
                    </button>
                  );
                })}
              </div>
              <div className="lg:ml-auto w-full lg:w-56">
                <Select size="sm" value={staffFilter} onChange={setStaffFilter} options={staffOptions} />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5" aria-label="Тип задачи">
              {KIND_FILTERS.map((f) => {
                const on = kindFilter === f.id;
                const n = kindCounts[f.id] ?? 0;
                if (f.id !== "all" && n === 0) return null;
                return (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setKindFilter(f.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-md border transition-colors ${
                      on ? "bg-accent border-border text-accent-foreground" : "bg-card border-border text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    {f.label}
                    <span className="tabular text-[11px] opacity-70">{n}</span>
                  </button>
                );
              })}
            </div>

            {manualError && <ErrorState description={manualError} onRetry={loadManual} />}
            {actionError && (
              <p role="alert" className="text-[12px] font-semibold text-destructive">
                {actionError}
              </p>
            )}

            {filtered.length === 0 ? (
              <EmptyState
                title={view === "done" ? "Сегодня пока ничего не закрыто" : "Задач нет"}
                description={
                  view === "mine"
                    ? "На вас сейчас ничего не назначено."
                    : view === "overdue"
                      ? "Просроченных задач нет."
                      : view === "done"
                        ? "Здесь появятся выполненные поручения и поданные уведомления в МВД."
                        : "Поручений и уведомлений в МВД по текущему отелю нет."
                }
              />
            ) : (
              <ul className="rounded-lg border border-border bg-card overflow-hidden divide-y divide-border">
                {filtered.map((r) => (
                  <TaskRow
                    key={r.id}
                    row={r}
                    busy={busyRow === r.id}
                    canToggleManual={Boolean(
                      r.manual && (canWriteHotelOps || (currentUser && r.manual.assigneeId === currentUser.id))
                    )}
                    onOpen={() => (r.manual ? setDetailId(r.manual.id) : r.href ? router.push(r.href) : undefined)}
                    onToggleManual={() => r.manual && toggleManual(r.manual)}
                    onAction={runAction}
                  />
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      {formOpen && <TaskFormModal onClose={() => setFormOpen(false)} onSaved={upsertManual} />}
      {detailTask && (
        <TaskDetailModal
          task={detailTask}
          onClose={() => setDetailId(null)}
          onChanged={upsertManual}
          onDeleted={removeManual}
        />
      )}
      {mvdGuest && (
        <MigRegModal
          guestName={mvdGuest.name}
          onClose={() => setMvdGuest(null)}
          onSubmit={async (notifNumber) => {
            const res = await fetch(`/api/guests/${mvdGuest.id}/mig-reg`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ notifNumber }),
            });
            if (!res.ok) {
              const data = await res.json().catch(() => ({}));
              setActionError(data.error ?? "Не удалось отметить подачу в МВД");
              return;
            }
            await refreshSilent();
          }}
        />
      )}
    </>
  );
}

const ACTION_META: Record<RowAction["type"], { label: string; icon: React.ReactNode }> = {
  mvd: { label: "МВД подано", icon: <ShieldCheck size={13} /> },
};

function TaskRow({
  row,
  busy,
  canToggleManual,
  onOpen,
  onToggleManual,
  onAction,
}: {
  row: Row;
  busy: boolean;
  canToggleManual: boolean;
  onOpen: () => void;
  onToggleManual: () => void;
  onAction: (a: RowAction) => void;
}) {
  const clickable = Boolean(row.manual || row.href);
  const isManualDone = row.manual?.status === "done";

  return (
    <li className={`flex items-center gap-3 px-4 py-3 ${row.done ? "bg-muted/30" : ""}`}>
      {row.manual && canToggleManual ? (
        <button
          type="button"
          role="checkbox"
          aria-checked={isManualDone}
          aria-label={isManualDone ? `Вернуть в работу: ${row.title}` : `Отметить выполненной: ${row.title}`}
          onClick={onToggleManual}
          disabled={busy}
          className={`w-5 h-5 rounded-md border-2 flex items-center justify-center flex-shrink-0 transition-colors disabled:opacity-50 ${
            isManualDone ? "bg-success border-success text-white" : "border-border hover:border-primary"
          }`}
        >
          {isManualDone && <Check size={12} strokeWidth={3} />}
        </button>
      ) : (
        <StatusDot color={row.done ? "hsl(var(--success))" : PRIORITY_TONE[row.priority]} size={7} />
      )}

      <button
        type="button"
        onClick={onOpen}
        disabled={!clickable}
        className="flex-1 min-w-0 flex items-center gap-3 text-left rounded-md disabled:cursor-default outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="hidden sm:flex items-center justify-center w-8 h-8 rounded-md border border-border bg-secondary text-muted-foreground flex-shrink-0">
          <Icon name={row.icon} size={15} strokeWidth={1.75} />
        </span>
        <span className="flex-1 min-w-0">
          <span className={`block text-[13px] font-medium truncate ${row.done ? "text-muted-foreground" : "text-foreground"}`}>
            {row.title}
          </span>
          <span className="block text-[11px] text-muted-foreground truncate">{row.subtitle}</span>
        </span>
        <span className="hidden md:flex flex-col items-end flex-shrink-0 gap-0.5">
          <span className="eyebrow">{KIND_LABEL[row.kind]}</span>
          {row.due && (
            <span className={`tabular text-[11px] ${row.overdue ? "text-destructive font-semibold" : "text-muted-foreground"}`}>
              {row.overdue && row.kind === "manual" ? "просрочено · " : ""}
              {row.due}
            </span>
          )}
        </span>
      </button>

      {row.actions.length > 0 && (
        <div className="flex flex-shrink-0 gap-1.5">
          {row.actions.map((a, i) => {
            const meta = ACTION_META[a.type];
            return (
              <button
                key={i}
                type="button"
                onClick={() => onAction(a)}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] font-semibold rounded-md transition-colors disabled:opacity-50 border border-border text-foreground hover:bg-muted"
              >
                {meta.icon}
                <span className="hidden sm:inline">{meta.label}</span>
                <span className="sr-only sm:hidden">{meta.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </li>
  );
}

export default function TasksPageEntry() {
  return (
    <Suspense fallback={null}>
      <TasksPage />
    </Suspense>
  );
}
