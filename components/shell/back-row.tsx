"use client";

import { ArrowLeft } from "lucide-react";

export function BackRow({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-primary hover:underline"
    >
      <ArrowLeft size={15} />
      {label}
    </button>
  );
}
