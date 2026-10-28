"use client";

import { useCallback, useEffect, useState } from "react";
import type { OpsTask } from "@/lib/ops-tasks";

/** Поручения (созданные вручную задачи) текущего отеля: загрузка, локальное обновление, закрытие. */
export function useOpsTasks(hotelId: string) {
  const [tasks, setTasks] = useState<OpsTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    setError("");
    try {
      const res = await fetch(`/api/tasks?hotelId=${encodeURIComponent(hotelId)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Не удалось загрузить задачи");
        return;
      }
      setTasks(data.tasks ?? []);
    } finally {
      setLoading(false);
    }
  }, [hotelId]);

  useEffect(() => {
    setLoading(true);
    void reload();
  }, [reload]);

  const upsert = useCallback(
    (task: OpsTask) => {
      setTasks((prev) => {
        if (prev.some((t) => t.id === task.id)) return prev.map((t) => (t.id === task.id ? task : t));
        if (hotelId !== "all" && task.hotelId !== hotelId) return prev;
        return [task, ...prev];
      });
    },
    [hotelId]
  );

  const remove = useCallback((id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
  }, []);

  /** Переключает «выполнено / в работе». Возвращает текст ошибки или пустую строку. */
  const toggleDone = useCallback(
    async (task: OpsTask): Promise<string> => {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: task.status === "done" ? "open" : "done" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return data.error ?? "Не удалось изменить задачу";
      upsert(data.task);
      return "";
    },
    [upsert]
  );

  return { tasks, loading, error, reload, upsert, remove, toggleDone };
}
