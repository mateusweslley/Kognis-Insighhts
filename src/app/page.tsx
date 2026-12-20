import type { Metadata } from "next";

import { LandingHero } from "@/components/marketing/landing-hero";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Kognis — Você cuida da casa. A Kognis escuta a mesa.",
  description:
    "Plataforma de experiência do cliente para restaurantes: QR na mesa, resposta em 1 minuto, cupom de retorno e painel do dono. Piloto gratuito para os primeiros restaurantes.",
};

export default async function HomePage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return <LandingHero isAuthenticated={Boolean(user)} />;
}
