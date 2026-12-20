"use client";

import { CheckCircle2, X } from "lucide-react";
import { useEffect } from "react";

type ActionToastProps = {
  message: string | null;
  onDismiss: () => void;
};

export function ActionToast({ message, onDismiss }: ActionToastProps) {
  useEffect(() => {
    if (!message) return;
    const timeout = window.setTimeout(onDismiss, 5000);
    return () => window.clearTimeout(timeout);
  }, [message, onDismiss]);

  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 z-[90] flex items-center gap-3 rounded-xl border border-success/25 bg-surface px-4 py-3 text-sm font-medium text-text-primary shadow-floating sm:left-auto sm:max-w-md"
    >
      <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />
      <span className="min-w-0 flex-1">{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Fechar confirmação"
        className="rounded-md p-1 text-muted-foreground transition hover:bg-surface-muted hover:text-text-primary"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
