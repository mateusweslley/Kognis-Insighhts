"use client";

import { useState } from "react";
import { Pause, Play, QrCode, Star, TicketPercent, TrendingUp } from "lucide-react";

import { BrandMark } from "@/components/marketing/brand-mark";

/**
 * Motion novo da landing: quadrado 1:1, silencioso, em loop, animado na
 * própria página (QR na mesa → cliente responde → cupom → painel do dono →
 * logo/slogan). Pausável e com fallback estático em prefers-reduced-motion
 * (ver .kognis-motion em globals.css).
 */
export function LandingMotion() {
  const [paused, setPaused] = useState(false);

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[520px] min-w-0">
      <div
        className={`kognis-motion relative h-full w-full overflow-hidden rounded-3xl border border-border bg-surface shadow-card ${
          paused ? "kognis-motion-paused" : ""
        }`}
        role="img"
        aria-label="Animação: QR Code na mesa, cliente responde em 1 minuto, ganha cupom de retorno e o dono vê a saúde da casa no painel Kognis."
      >
        <div className="absolute inset-0 bg-gradient-to-br from-brand-soft via-surface to-surface" />

        {/* Cena 1 — QR na mesa */}
        <div className="kognis-motion-scene" style={{ animationDelay: "0s" }}>
          <div className="rounded-2xl border border-border bg-surface p-6 text-center shadow-card">
            <QrCode className="mx-auto h-24 w-24 text-brand sm:h-28 sm:w-28" strokeWidth={1.4} />
            <p className="mt-4 text-base font-semibold text-text-primary">QR na mesa</p>
            <p className="mt-1 text-sm text-text-muted">O cliente aponta a câmera. Sem baixar nada.</p>
          </div>
        </div>

        {/* Cena 2 — cliente responde */}
        <div className="kognis-motion-scene" style={{ animationDelay: "2.4s" }}>
          <div className="w-full max-w-[300px] rounded-2xl border border-border bg-surface p-6 shadow-card">
            <p className="text-sm font-medium text-text-muted">Como foi sua experiência?</p>
            <div className="mt-3 flex gap-1" aria-hidden="true">
              {[1, 2, 3, 4, 5].map((star) => (
                <Star
                  key={star}
                  className={`h-8 w-8 ${star <= 4 ? "fill-warning text-warning" : "text-border"}`}
                />
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <span className="rounded-full bg-brand-soft px-3 py-1 text-sm font-medium text-brand">
                Tempo de espera
              </span>
              <span className="rounded-full bg-surface-muted px-3 py-1 text-sm text-text-secondary">
                Voltaria: sim
              </span>
            </div>
            <p className="mt-4 text-sm text-text-muted">Respondido em cerca de 1 minuto.</p>
          </div>
        </div>

        {/* Cena 3 — cupom de retorno */}
        <div className="kognis-motion-scene" style={{ animationDelay: "4.8s" }}>
          <div className="w-full max-w-[300px] rounded-2xl border border-dashed border-brand/50 bg-brand-soft p-6 text-center">
            <TicketPercent className="mx-auto h-12 w-12 text-brand" />
            <p className="mt-3 text-sm font-medium text-text-secondary">Um motivo para voltar</p>
            <p className="mt-1 text-3xl font-bold tracking-wide text-brand">VOLTA10</p>
            <p className="mt-2 text-sm text-text-muted">Cupom de retorno, com limite definido pela casa.</p>
          </div>
        </div>

        {/* Cena 4 — painel do dono */}
        <div className="kognis-motion-scene" style={{ animationDelay: "7.2s" }}>
          <div className="w-full max-w-[320px] rounded-2xl border border-border bg-surface p-6 shadow-card">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium text-text-muted">Saúde da casa</p>
              <span className="rounded-full bg-success-soft px-3 py-1 text-sm font-semibold text-success">
                Excelente
              </span>
            </div>
            <p className="mt-3 flex items-end gap-2 text-4xl font-bold text-text-primary">
              4,1<span className="pb-1 text-base font-medium text-text-muted">/5 · n=28</span>
            </p>
            <div className="mt-4 space-y-2 text-sm">
              <p className="flex items-center justify-between gap-3">
                <span className="text-text-muted">O que mais pesou</span>
                <span className="font-medium text-text-primary">Tempo de espera</span>
              </p>
              <p className="flex items-center justify-between gap-3">
                <span className="text-text-muted">Voltaria aqui</span>
                <span className="inline-flex items-center gap-1 font-medium text-success">
                  <TrendingUp className="h-4 w-4" /> 71%
                </span>
              </p>
            </div>
            <p className="mt-4 text-xs text-text-muted">Dados de exemplo da demonstração.</p>
          </div>
        </div>

        {/* Cena 5 — logo e slogan (também é o fallback estático) */}
        <div className="kognis-motion-scene kognis-motion-scene-final" style={{ animationDelay: "9.6s" }}>
          <div className="text-center">
            <BrandMark className="justify-center" />
            <p className="mx-auto mt-5 max-w-[280px] text-xl font-semibold leading-snug text-text-primary">
              Você cuida da casa.
              <br />
              A Kognis escuta a mesa.
            </p>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setPaused((value) => !value)}
        aria-label={paused ? "Reproduzir animação" : "Pausar animação"}
        className="absolute bottom-3 right-3 z-10 grid h-11 w-11 place-items-center rounded-full border border-border bg-surface/95 text-text-secondary shadow-subtle transition hover:text-brand"
      >
        {paused ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}
      </button>
    </div>
  );
}
