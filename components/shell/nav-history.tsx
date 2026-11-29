"use client";

import { Suspense, createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { placeLabel } from "@/lib/section-trail";

type NavHistoryValue = {
  back: (() => void) | null;
  backLabel: string | null;
};

const NavHistoryContext = createContext<NavHistoryValue>({ back: null, backLabel: null });

export function useNavHistory(): NavHistoryValue {
  return useContext(NavHistoryContext);
}

function HrefReporter({ onHref }: { onHref: (href: string) => void }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  const href = query ? `${pathname}?${query}` : pathname;

  useEffect(() => {
    onHref(href);
  }, [href, onHref]);

  return null;
}

function NavHistoryState({ href, children }: { href: string | null; children: React.ReactNode }) {
  const router = useRouter();
  const stack = useRef<string[]>([]);
  const pending = useRef<{ to: string; from: string } | null>(null);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    if (!href) return;
    const step = pending.current;
    if (step) {
      if (href === step.to) pending.current = null;
      else if (href !== step.from) pending.current = null;
      else return;
    }
    const last = stack.current[stack.current.length - 1];
    if (last === href) return;
    stack.current.push(href);
    setGeneration((n) => n + 1);
  }, [href]);

  const canBack = generation > 0 && stack.current.length > 1;
  const previous = canBack ? stack.current[stack.current.length - 2]! : null;

  const back = useCallback(() => {
    if (pending.current || stack.current.length < 2) return;
    const from = stack.current[stack.current.length - 1]!;
    stack.current.pop();
    const to = stack.current[stack.current.length - 1];
    if (!to) return;
    pending.current = { to, from };
    router.push(to);
  }, [router]);

  const value: NavHistoryValue = {
    back: canBack ? back : null,
    backLabel: previous ? placeLabel(previous) : null,
  };

  return <NavHistoryContext.Provider value={value}>{children}</NavHistoryContext.Provider>;
}

/** Куда пользователь заходил в этой вкладке. После обновления страницы список пустой. */
export function NavHistoryProvider({ children }: { children: React.ReactNode }) {
  const [href, setHref] = useState<string | null>(null);
  const onHref = useCallback((next: string) => setHref(next), []);

  return (
    <NavHistoryState href={href}>
      <Suspense fallback={null}>
        <HrefReporter onHref={onHref} />
      </Suspense>
      {children}
    </NavHistoryState>
  );
}
