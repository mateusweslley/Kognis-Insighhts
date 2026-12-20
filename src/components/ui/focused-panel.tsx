"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";
import {
  isTopFocusedPanel,
  openFocusedPanelCount,
  registerFocusedPanel,
} from "@/components/ui/focused-panel-stack";
import { cn } from "@/lib/utils";

type FocusedPanelProps = {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  closeLabel?: string;
  disableClose?: boolean;
  size?: "md" | "lg" | "xl";
  layer?: number;
};

const sizeClasses = {
  md: "sm:max-w-xl",
  lg: "sm:max-w-3xl",
  xl: "sm:max-w-5xl",
} as const;

export function FocusedPanel({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  closeLabel = "Fechar",
  disableClose = false,
  size = "lg",
  layer = 50,
}: FocusedPanelProps) {
  const panelRef = useRef<HTMLElement>(null);
  const panelId = useId();
  const titleId = useId();
  const descriptionId = useId();
  const onCloseRef = useRef(onClose);
  const disableCloseRef = useRef(disableClose);
  onCloseRef.current = onClose;
  disableCloseRef.current = disableClose;

  useEffect(() => {
    if (!open) return;

    const previouslyFocused = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;
    const previousOverflow = document.body.style.overflow;
    const unregisterPanel = registerFocusedPanel(panelId, layer);
    document.body.style.overflow = "hidden";

    const frame = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel || !isTopFocusedPanel(panelId)) return;
      const firstField = panel.querySelector<HTMLElement>(
        "[data-autofocus], input:not([type='hidden']):not([disabled]), select:not([disabled]), textarea:not([disabled])",
      );
      (firstField ?? panel).focus({ preventScroll: true });
    });

    function handleKeyDown(event: KeyboardEvent) {
      // Painéis embaixo do topo ignoram o teclado: Esc fecha só o superior
      // e o Tab fica preso no painel que o usuário está vendo.
      if (!isTopFocusedPanel(panelId)) return;
      if (event.key === "Escape" && !disableCloseRef.current) {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(
          "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])",
        ),
      ).filter((element) => element.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", handleKeyDown);
      const wasTop = isTopFocusedPanel(panelId);
      unregisterPanel();
      const panelsRemain = openFocusedPanelCount() > 0;
      if (!panelsRemain) {
        document.body.style.overflow = previousOverflow;
      }
      // Só o painel do topo devolve foco/scroll. Se ainda há um workspace
      // embaixo, o foco volta para o controle que abriu este painel dentro
      // dele, sem mexer no scroll da página nem fechar o workspace.
      if (wasTop) {
        if (!panelsRemain) window.scrollTo(scrollX, scrollY);
        if (previouslyFocused?.isConnected) {
          previouslyFocused.focus({ preventScroll: true });
        }
      }
    };
  }, [open, panelId, layer]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0" style={{ zIndex: layer }} role="presentation">
      <button
        type="button"
        aria-label={closeLabel}
        className="absolute inset-0 h-full w-full cursor-default bg-slate-950/45 backdrop-blur-[2px]"
        onClick={() => {
          if (!disableClose && isTopFocusedPanel(panelId)) onClose();
        }}
        tabIndex={-1}
      />
      <section
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cn(
          "absolute inset-0 flex h-full w-full flex-col bg-surface shadow-floating outline-none",
          "sm:inset-y-0 sm:left-auto sm:right-0 sm:border-l sm:border-border",
          sizeClasses[size],
        )}
      >
        <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-border bg-surface/95 px-4 py-4 backdrop-blur sm:px-6">
          <div className="min-w-0">
            <h2 id={titleId} className="truncate text-lg font-bold tracking-tight text-text-primary">
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="mt-1 text-sm leading-6 text-muted-foreground">
                {description}
              </p>
            ) : null}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            disabled={disableClose}
            aria-label={closeLabel}
            className="shrink-0"
          >
            <X className="h-5 w-5" />
          </Button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">{children}</div>
        {footer ? (
          <footer className="sticky bottom-0 border-t border-border bg-surface/95 px-4 py-4 backdrop-blur sm:px-6">
            {footer}
          </footer>
        ) : null}
      </section>
    </div>,
    document.body,
  );
}
