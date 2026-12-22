"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Check,
  EyeOff,
  HeartHandshake,
  Menu,
  MessageSquareText,
  QrCode,
  ShieldCheck,
  Star,
  TicketPercent,
  Timer,
  UserCheck,
  X,
} from "lucide-react";

import { BrandMark } from "@/components/marketing/brand-mark";
import { LandingMotion } from "@/components/marketing/landing-motion";
import { PilotLeadForm } from "@/components/marketing/pilot-lead-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { resolveLandingCtas } from "@/lib/landing-cta";

const DEMO_URL = "/participar/dd19d6f3-3618-4e42-92e5-3e161f0b9208";
const INSTAGRAM_URL = "https://www.instagram.com/kognisinsights/";

const navLinks = [
  { href: "#como-funciona", label: "Como funciona" },
  { href: "#o-que-voce-enxerga", label: "Resultados" },
  { href: "#para-quem-e", label: "Para quem é" },
  { href: "#piloto-gratuito", label: "Piloto gratuito" },
  { href: "#faq", label: "FAQ" },
];

const pains = [
  {
    title: "Você não sabe o motivo",
    text: "O cliente insatisfeito raramente reclama na hora. Ele só some — e você descobre tarde, quando o movimento já caiu.",
  },
  {
    title: "Depende de avaliação pública",
    text: "A nota que aparece para todo mundo chega depois do problema, sem dizer o que aconteceu na mesa naquele dia.",
  },
  {
    title: "Não tem como chamar de volta",
    text: "Sem ouvir o cliente no mesmo dia, não há motivo concreto para ele dar uma segunda chance à sua casa.",
  },
];

const steps = [
  {
    icon: QrCode,
    title: "Escute seus clientes",
    text: "QR Code na mesa ou link: o cliente abre no celular, sem baixar aplicativo e sem cadastro.",
  },
  {
    icon: Timer,
    title: "Entenda os resultados",
    text: "Resposta em cerca de 1 minuto: nota, motivo, intenção de retorno e comentário — direto da mesa.",
  },
  {
    icon: TicketPercent,
    title: "Incentive o retorno",
    text: "Cupom de retorno: um motivo concreto para voltar, com limite de emissão configurável pela casa.",
  },
  {
    icon: BarChart3,
    title: "Identifique oportunidades",
    text: "Painel do dono com saúde da casa, causa principal, comentários, alertas de nota baixa e cupons num lugar só.",
  },
];

const faqs = [
  {
    q: "Preciso instalar alguma coisa?",
    a: "Não. O cliente responde pelo QR ou link no próprio celular, e você acompanha tudo no painel pelo navegador.",
  },
  {
    q: "Funciona só no salão?",
    a: "O começo é o QR na mesa e o link. Delivery e integrações entram conforme a operação do piloto, sem promessa de automação pronta.",
  },
  {
    q: "Quem define o cupom?",
    a: "O restaurante: o benefício e o limite de cupons emitidos. Ao atingir o limite, a resposta continua sendo registrada e nenhum cupom novo é emitido até você aumentar.",
  },
  {
    q: "O cliente é obrigado a deixar contato?",
    a: "Não. A resposta pode ser anônima. Deixar nome e WhatsApp/e-mail é opcional, com consentimento separado para cupom, pesquisas futuras e ofertas.",
  },
  {
    q: "Quanto custa?",
    a: "Nesta fase, os primeiros restaurantes testam a Kognis gratuitamente, com acompanhamento próximo. Qualquer condição futura será apresentada antes de qualquer cobrança.",
  },
  {
    q: "Meus dados ficam com quem?",
    a: "Com o seu restaurante. A Kognis processa as respostas para entregar o painel, sem misturar os dados de uma casa com os de outra.",
  },
];

type LandingHeroProps = {
  isAuthenticated?: boolean;
};

export function LandingHero({ isAuthenticated = false }: LandingHeroProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const ctas = resolveLandingCtas(isAuthenticated);
  const openForm = () => {
    setMenuOpen(false);
    setFormOpen(true);
  };

  // CTA principal: deslogado abre o formulário do piloto; logado vai ao
  // painel (quem já é cliente não é empurrado para o formulário).
  const primaryCta = (className: string, size?: "lg") =>
    ctas.primary.action === "open-dashboard" ? (
      <Button asChild size={size} className={className}>
        <Link href="/dashboard">
          {ctas.primary.label} <ArrowRight className="h-4 w-4" />
        </Link>
      </Button>
    ) : (
      <Button size={size} className={className} onClick={openForm}>
        {ctas.primary.label} <ArrowRight className="h-4 w-4" />
      </Button>
    );

  return (
    <main className="min-h-screen overflow-x-hidden">
      {/* Topo */}
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/90 backdrop-blur">
        <nav className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/" aria-label="Kognis — início" className="shrink-0">
            <span className="sm:hidden">
              <BrandMark showText={false} />
            </span>
            <span className="hidden sm:block">
              <BrandMark />
            </span>
          </Link>
          <div className="hidden items-center gap-1 lg:flex">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="rounded-md px-3 py-2 text-sm font-medium text-text-secondary transition hover:bg-brand-soft hover:text-brand"
              >
                {link.label}
              </a>
            ))}
          </div>
          <div className="flex items-center gap-2">
            {ctas.headerSecondary ? (
              <Button asChild variant="ghost" className="min-h-11 whitespace-nowrap px-2 sm:px-4">
                <Link href={ctas.headerSecondary.href}>{ctas.headerSecondary.label}</Link>
              </Button>
            ) : null}
            {isAuthenticated ? (
              <Button asChild className="min-h-11 whitespace-nowrap px-3 sm:px-4">
                <Link href="/dashboard">Abrir painel</Link>
              </Button>
            ) : (
              <Button onClick={openForm} className="min-h-11 whitespace-nowrap px-3 sm:px-4">
                Quero participar do piloto
              </Button>
            )}
            <button
              type="button"
              className="grid h-11 w-11 place-items-center rounded-md text-text-secondary transition hover:bg-brand-soft hover:text-brand lg:hidden"
              aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((value) => !value)}
            >
              {menuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </button>
          </div>
        </nav>
        {menuOpen ? (
          <div className="border-t border-border/70 px-4 py-2 lg:hidden">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMenuOpen(false)}
                className="block rounded-md px-3 py-3 text-base font-medium text-text-secondary transition hover:bg-brand-soft hover:text-brand"
              >
                {link.label}
              </a>
            ))}
          </div>
        ) : null}
      </header>

      {/* Hero */}
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-10 sm:px-6 lg:grid-cols-2 lg:pt-16">
        <div className="min-w-0">
          <div className="mb-5 inline-flex max-w-full items-center rounded-full border border-border bg-surface px-3 py-1 text-sm text-text-secondary shadow-subtle">
            Plataforma de experiência do cliente para restaurantes
          </div>
          <h1 className="text-4xl font-semibold leading-tight text-text-primary sm:text-5xl lg:text-6xl">
            Ele não reclama. Ele só não volta.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-text-secondary">
            A Kognis escuta a mesa por QR Code, mostra por que o cliente não volta e
            entrega um cupom para ele voltar — tudo num painel simples para o dono
            decidir.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            {primaryCta("min-h-12", "lg")}
            <Button asChild size="lg" variant="secondary" className="min-h-12">
              <a href="#como-funciona">Ver como funciona</a>
            </Button>
          </div>
          {isAuthenticated ? (
            <p className="mt-4 text-sm text-text-muted">
              Você já tem conta na Kognis — seu painel está a um clique.
            </p>
          ) : null}
          <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-text-muted">
            {["Resposta em cerca de 1 minuto", "Sem instalar aplicativo", "QR na mesa"].map(
              (item) => (
                <li key={item} className="inline-flex items-center gap-1.5">
                  <Check className="h-4 w-4 text-success" /> {item}
                </li>
              ),
            )}
          </ul>
        </div>
        <LandingMotion />
      </section>

      {/* A dor */}
      <section className="border-y border-border/70 bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <h2 className="max-w-2xl text-3xl font-semibold leading-tight text-text-primary">
            A Kognis mostra por que o cliente não volta — e dá um motivo para ele voltar.
          </h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {pains.map((pain) => (
              <Card key={pain.title}>
                <CardContent className="p-5">
                  <h3 className="text-base font-semibold text-text-primary">{pain.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-text-muted">{pain.text}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Como funciona */}
      <section id="como-funciona" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6">
        <h2 className="text-3xl font-semibold text-text-primary">Como funciona</h2>
        <p className="mt-3 max-w-2xl leading-7 text-text-secondary">
          Do QR na mesa ao painel do dono, sem fricção para o cliente e sem planilha
          para você.
        </p>
        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step, index) => (
            <li key={step.title}>
              <Card className="h-full">
                <CardContent className="p-5">
                  <div className="flex items-center justify-between">
                    <step.icon className="h-6 w-6 text-brand" />
                    <span className="text-sm font-bold text-brand/50">{index + 1}</span>
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-text-primary">{step.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-text-muted">{step.text}</p>
                </CardContent>
              </Card>
            </li>
          ))}
        </ol>
      </section>

      {/* O que o dono enxerga */}
      <section id="o-que-voce-enxerga" className="border-y border-border/70 bg-surface">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2">
          <div className="min-w-0">
            <h2 className="text-3xl font-semibold leading-tight text-text-primary">
              Entenda os resultados
            </h2>
            <p className="mt-4 leading-7 text-text-secondary">
              Uma visão geral para decidir em 30 segundos — e análise profunda quando
              quiser explorar. Saúde da experiência, média e saldo, distribuição de
              notas, a causa que mais pesou, intenção de retorno, comentários,
              evolução e cupons com limite.
            </p>
            <p className="mt-4 leading-7 text-text-secondary">
              Sempre com amostra e confiança visíveis: número sem contexto não vira
              conclusão na Kognis.
            </p>
            <Button asChild variant="secondary" className="mt-6 min-h-12">
              <Link href={DEMO_URL}>
                Responder a pesquisa de demonstração <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>

          <Card className="min-w-0 overflow-hidden">
            <CardContent className="p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium text-text-muted">
                  Painel do dono · Restaurante Sabor da Casa
                </p>
                <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand">
                  Dados de exemplo
                </span>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-border bg-surface-muted p-4">
                  <p className="text-sm text-text-muted">Saúde da casa</p>
                  <p className="mt-1 text-xl font-bold text-success">Excelente</p>
                  <p className="mt-1 text-xs text-text-muted">saldo +64 · confiança baixa</p>
                </div>
                <div className="rounded-lg border border-border bg-surface-muted p-4">
                  <p className="text-sm text-text-muted">Nota média</p>
                  <p className="mt-1 inline-flex items-center gap-1 text-xl font-bold text-text-primary">
                    4,1/5 <Star className="h-4 w-4 fill-warning text-warning" />
                  </p>
                  <p className="mt-1 text-xs text-text-muted">n=28 respostas</p>
                </div>
                <div className="rounded-lg border border-border bg-surface-muted p-4">
                  <p className="text-sm text-text-muted">O que mais pesou</p>
                  <p className="mt-1 text-base font-semibold text-text-primary">Tempo de espera</p>
                  <p className="mt-1 text-xs text-text-muted">causa das notas baixas</p>
                </div>
                <div className="rounded-lg border border-border bg-surface-muted p-4">
                  <p className="text-sm text-text-muted">Voltaria aqui</p>
                  <p className="mt-1 text-xl font-bold text-text-primary">71%</p>
                  <p className="mt-1 text-xs text-text-muted">intenção de retorno</p>
                </div>
              </div>
              <div className="mt-4 rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="inline-flex items-center gap-2 font-medium text-text-primary">
                    <TicketPercent className="h-4 w-4 text-brand" /> Cupons de retorno
                  </span>
                  <span className="text-text-muted">28 de 200 emitidos</span>
                </div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-muted">
                  <div className="h-full w-[14%] rounded-full bg-brand" />
                </div>
                <p className="mt-3 inline-flex items-start gap-2 text-sm leading-6 text-text-muted">
                  <MessageSquareText className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                  “Comida ótima, só demorou um pouco no sábado.” — comentário de exemplo
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Clientes com consentimento */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-[1fr_1.2fr]">
          <div className="min-w-0">
            <UserCheck className="h-8 w-8 text-brand" />
            <h2 className="mt-4 text-3xl font-semibold leading-tight text-text-primary">
              Clientes que autorizam, sem misturar empresas
            </h2>
            <p className="mt-4 leading-7 text-text-secondary">
              Ao fim da pesquisa, o cliente pode deixar nome e WhatsApp/e-mail e
              escolher separadamente receber o cupom, pesquisas futuras ou ofertas.
              O perfil é da sua casa, com opt-out a qualquer momento.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              {
                title: "Cupom",
                text: "Consentimento só para receber a recompensa daquela resposta.",
              },
              {
                title: "Pesquisas futuras",
                text: "Autorização separada para ser convidado a responder de novo.",
              },
              {
                title: "Ofertas",
                text: "Só quem pedir recebe novidades e promoções da casa.",
              },
            ].map((item) => (
              <Card key={item.title}>
                <CardContent className="p-5">
                  <h3 className="text-base font-semibold text-text-primary">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-text-muted">{item.text}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Para quem é + piloto */}
      <section id="para-quem-e" className="border-y border-border/70 bg-surface">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2">
          <div className="min-w-0">
            <h2 className="text-3xl font-semibold leading-tight text-text-primary">
              Para quem é
            </h2>
            <p className="mt-4 leading-7 text-text-secondary">
              Restaurantes com salão e mesas que querem ouvir o cliente no mesmo dia
              e recuperar quem teve uma experiência ruim — antes de ele sumir de vez.
            </p>
            <p className="mt-4 leading-7 text-text-secondary">
              Os primeiros pilotos estão começando por Maracanaú e Fortaleza, com
              acompanhamento próximo. De outra cidade? Fala com a gente mesmo assim.
            </p>
          </div>
          <div id="piloto-gratuito" className="min-w-0 scroll-mt-24">
            <Card className="border-brand/30 bg-brand-soft/50">
              <CardContent className="p-6">
                <HeartHandshake className="h-8 w-8 text-brand" />
                <h2 className="mt-4 text-2xl font-semibold text-text-primary">
                  Piloto gratuito, com acompanhamento próximo
                </h2>
                <p className="mt-3 leading-7 text-text-secondary">
                  {isAuthenticated
                    ? "Você já está dentro. Continue a implantação do QR, da pesquisa e do cupom direto no seu painel."
                    : "Os primeiros restaurantes estão testando a Kognis gratuitamente. A gente ajuda a implantar o QR, a pesquisa e o cupom — em troca, você usa de verdade na operação e conta com sinceridade o que funcionou."}
                </p>
                {primaryCta("mt-6 min-h-12 w-full sm:w-auto", "lg")}
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* Confiança e privacidade */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <h2 className="text-3xl font-semibold text-text-primary">Confiança e privacidade</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {[
            {
              icon: EyeOff,
              title: "Anônimo continua possível",
              text: "Ninguém é obrigado a se identificar para responder. Contato só com consentimento, por finalidade.",
            },
            {
              icon: ShieldCheck,
              title: "Dados por restaurante",
              text: "As respostas da sua casa não se misturam com as de outro restaurante.",
            },
            {
              icon: UserCheck,
              title: "Contato protegido",
              text: "Nome e WhatsApp/e-mail do cliente não aparecem no dashboard nem no CSV de respostas.",
            },
          ].map((item) => (
            <Card key={item.title}>
              <CardContent className="p-5">
                <item.icon className="h-6 w-6 text-brand" />
                <h3 className="mt-4 text-base font-semibold text-text-primary">{item.title}</h3>
                <p className="mt-2 text-sm leading-6 text-text-muted">{item.text}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="border-t border-border/70 bg-surface">
        <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
          <h2 className="text-3xl font-semibold text-text-primary">Perguntas frequentes</h2>
          <div className="mt-8 space-y-3">
            {faqs.map((faq) => (
              <details
                key={faq.q}
                className="group rounded-lg border border-border bg-surface px-5 py-4"
              >
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 font-medium text-text-primary [&::-webkit-details-marker]:hidden">
                  {faq.q}
                  <span className="text-brand transition group-open:rotate-45" aria-hidden="true">
                    +
                  </span>
                </summary>
                <p className="mt-2 leading-7 text-text-secondary">{faq.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CTA final */}
      <section className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-6">
        <h2 className="mx-auto max-w-2xl text-3xl font-semibold leading-tight text-text-primary sm:text-4xl">
          Você cuida da casa. A Kognis escuta a mesa.
        </h2>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          {primaryCta("min-h-12", "lg")}
          <Button asChild size="lg" variant="secondary" className="min-h-12">
            <Link href={DEMO_URL}>Ver a demo</Link>
          </Button>
          <Button asChild size="lg" variant="ghost" className="min-h-12">
            <a href={INSTAGRAM_URL} target="_blank" rel="noreferrer">
              Falar no Instagram
            </a>
          </Button>
        </div>
      </section>

      {/* Rodapé */}
      <footer className="border-t border-border/70 bg-surface">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center">
          <div>
            <BrandMark />
            <p className="mt-3 text-sm text-text-muted">
              Plataforma de experiência do cliente para restaurantes.
            </p>
          </div>
          <nav className="flex flex-wrap gap-x-5 gap-y-3 text-sm font-medium text-text-secondary">
            <a href={INSTAGRAM_URL} target="_blank" rel="noreferrer" className="py-1 hover:text-brand">
              Instagram @kognisinsights
            </a>
            <Link href={DEMO_URL} className="py-1 hover:text-brand">
              Demo
            </Link>
            <Link href={isAuthenticated ? "/dashboard" : "/login"} className="py-1 hover:text-brand">
              {isAuthenticated ? "Abrir painel" : "Entrar"}
            </Link>
          </nav>
        </div>
      </footer>

      {!isAuthenticated ? (
        <PilotLeadForm open={formOpen} onClose={() => setFormOpen(false)} />
      ) : null}
    </main>
  );
}
