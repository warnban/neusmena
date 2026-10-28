"use client";

import { useState } from "react";
import { Edit2, Eye, Plus, Trash2, Upload, Users } from "lucide-react";
import type { Organization, OrganizationDocument } from "@/lib/types";

export function OrganizationEmployeesCard({
  org,
  onPreview,
  onChanged,
}: {
  org: Organization;
  onPreview: (doc: OrganizationDocument) => void;
  onChanged: () => Promise<void>;
}) {
  const [fullName, setFullName] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const base = `/api/organizations/${org.id}`;

  async function run(id: string, action: () => Promise<Response>) {
    setBusyId(id);
    setError("");
    try {
      const res = await action();
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(String(data.error ?? "Не удалось сохранить"));
        return false;
      }
      await onChanged();
      return true;
    } finally {
      setBusyId(null);
    }
  }

  async function addEmployee() {
    const name = fullName.trim();
    if (!name) return;
    const ok = await run("new", () =>
      fetch(`${base}/employees`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: name }),
      })
    );
    if (ok) setFullName("");
  }

  async function renameEmployee(id: string, current: string) {
    const next = prompt("ФИО сотрудника", current)?.trim();
    if (!next || next === current) return;
    await run(id, () =>
      fetch(`${base}/employees/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: next }),
      })
    );
  }

  async function deleteEmployee(id: string, name: string) {
    if (!confirm(`Удалить сотрудника ${name} вместе с паспортом?`)) return;
    await run(id, () => fetch(`${base}/employees/${id}`, { method: "DELETE" }));
  }

  async function uploadPassport(id: string, name: string, files: FileList) {
    const list = Array.from(files);
    const fd = new FormData();
    list.forEach((file) => fd.append("file", file));
    fd.append("names", JSON.stringify(list.map((_, i) => (list.length > 1 ? `Паспорт — ${name} (${i + 1})` : `Паспорт — ${name}`))));
    fd.append("employeeId", id);
    await run(id, () => fetch(`${base}/documents`, { method: "POST", body: fd }));
  }

  async function deleteDoc(employeeId: string, docId: string) {
    if (!confirm("Удалить скан паспорта?")) return;
    await run(employeeId, () => fetch(`${base}/documents/${docId}`, { method: "DELETE" }));
  }

  return (
    <div className="bg-card rounded-xl overflow-hidden border border-border">
      <div className="px-4 py-3 flex items-center gap-2 bg-muted border-b border-border">
        <Users size={13} className="text-muted-foreground" />
        <h3 className="text-[13px] font-bold">Сотрудники</h3>
        <span className="text-[11px] text-muted-foreground">{org.employees.length}</span>
      </div>

      <form
        className="px-4 py-3 flex gap-2 border-b border-border/60"
        onSubmit={(e) => {
          e.preventDefault();
          addEmployee();
        }}
      >
        <input
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Фамилия Имя Отчество"
          className="flex-1 min-w-0 px-3 py-2 text-[12px] rounded-lg border border-border bg-muted outline-none focus:ring-2 focus:ring-ring"
        />
        <button
          type="submit"
          disabled={!fullName.trim() || busyId === "new"}
          className="flex items-center gap-1 px-3 py-2 text-[12px] font-bold rounded-lg text-white disabled:opacity-50"
          style={{ background: "hsl(var(--primary))" }}
        >
          <Plus size={13} /> Добавить
        </button>
      </form>

      {error && <p className="px-4 pt-2 text-[12px] text-destructive font-semibold">{error}</p>}

      {org.employees.length === 0 ? (
        <p className="text-[12px] text-muted-foreground text-center py-6">Сотрудников пока нет</p>
      ) : (
        <div className="divide-y divide-border/40 max-h-[420px] overflow-y-auto custom-scrollbar">
          {org.employees.map((emp) => {
            const passports = org.documents.filter((d) => d.employeeId === emp.id);
            const busy = busyId === emp.id;
            return (
              <div key={emp.id} className={`px-4 py-3 ${busy ? "opacity-60" : ""}`}>
                <div className="flex items-center gap-2">
                  <span className="flex-1 min-w-0 text-[13px] font-semibold text-foreground truncate">{emp.fullName}</span>
                  <label
                    className={`flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-lg border cursor-pointer ${
                      passports.length ? "border-border text-muted-foreground hover:bg-muted" : "border-primary/30 text-primary hover:bg-accent"
                    }`}
                  >
                    <Upload size={11} /> {passports.length ? "Ещё скан" : "Паспорт"}
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      multiple
                      className="hidden"
                      disabled={busy}
                      onChange={async (e) => {
                        const files = e.target.files;
                        if (files?.length) await uploadPassport(emp.id, emp.fullName, files);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  <button type="button" onClick={() => renameEmployee(emp.id, emp.fullName)} disabled={busy} aria-label="Изменить ФИО" className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground">
                    <Edit2 size={13} />
                  </button>
                  <button type="button" onClick={() => deleteEmployee(emp.id, emp.fullName)} disabled={busy} aria-label="Удалить сотрудника" className="p-1.5 rounded-lg hover:bg-destructive/10 text-destructive">
                    <Trash2 size={13} />
                  </button>
                </div>
                {passports.length === 0 ? (
                  <p className="text-[11px] text-warning mt-1">Паспорт не загружен</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {passports.map((doc) => (
                      <span key={doc.id} className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-md bg-accent text-[11px] font-semibold text-foreground">
                        <button type="button" onClick={() => onPreview(doc)} className="inline-flex items-center gap-1 hover:text-primary">
                          <Eye size={11} /> {doc.name.replace(`Паспорт — ${emp.fullName}`, "Паспорт")}
                        </button>
                        <button type="button" onClick={() => deleteDoc(emp.id, doc.id)} aria-label="Удалить скан" className="p-0.5 rounded hover:bg-destructive/10 text-destructive">
                          <Trash2 size={10} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
