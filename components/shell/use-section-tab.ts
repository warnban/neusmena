"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** Вкладка раздела в адресе страницы, чтобы обновление не сбрасывало её на первую. */
export function useSectionTab<T extends string>(
  param: string,
  allowed: readonly T[],
  fallback: T,
  clear: readonly string[] = []
): [T, (next: T) => void] {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const raw = searchParams.get(param);
  const value = raw && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;

  const clearKey = clear.join("\n");

  const setValue = useCallback(
    (next: T) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next === fallback) params.delete(param);
      else params.set(param, next);
      for (const key of clearKey.split("\n")) {
        if (key && key !== param) params.delete(key);
      }
      const q = params.toString();
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    },
    [searchParams, pathname, router, param, fallback, clearKey]
  );

  return [value, setValue];
}
