"use client";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { CONSENT_LABELS, CONSENT_TEXT_VERSION, filterCustomerProfiles, manualInviteLinks } from "@/lib/customer-profiles";
import { createClient } from "@/lib/supabase/client";
import { consentPurposes, type CustomerProfileListItem } from "@/types/customer-profile";

export function CustomerManager({ initialProfiles, acceptance, responses30d, surveyUrl, initialError, highlightedProfileId = null }: {
  initialProfiles: CustomerProfileListItem[]; acceptance: number | null; responses30d: number;
  surveyUrl: string | null; initialError: string | null; highlightedProfileId?: string | null;
}) {
  const [profiles, setProfiles] = useState(initialProfiles);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const visible = useMemo(() => { const filtered = filterCustomerProfiles(profiles, query); return highlightedProfileId ? [...filtered].sort((a,b)=> (b.id===highlightedProfileId?1:0)-(a.id===highlightedProfileId?1:0)) : filtered; }, [profiles, query, highlightedProfileId]);
  async function optOut(profile: CustomerProfileListItem) {
    setBusy(profile.id); setMessage(null);
    const supabase = createClient();
    const now = new Date().toISOString();
    const { error } = await supabase.from("customer_profiles").update({ opt_out_at: now }).eq("id", profile.id).eq("company_id", profile.company_id);
    if (!error) {
      await supabase.from("customer_profile_consents").insert(consentPurposes.map((purpose) => ({
        profile_id: profile.id, company_id: profile.company_id, purpose, granted: false,
        consent_text: CONSENT_TEXT_VERSION, source: "owner_opt_out",
      })));
      setProfiles((current) => current.map((p) => p.id === profile.id ? { ...p, opt_out_at: now, consents: { coupon: false, surveys: false, offers: false } } : p));
      setMessage("Cliente removido dos convites e ofertas.");
    } else setMessage("Não foi possível registrar a saída agora.");
    setBusy(null);
  }
  return <div className="space-y-6">
    <PageHeader title="Clientes" description="Perfis criados com consentimento nesta empresa. Convites são manuais e individuais." />
    <div className="grid gap-4 sm:grid-cols-3">
      <Metric title="Perfis" value={String(profiles.length)} detail="clientes identificados" />
      <Metric title="Aceitação (30 dias)" value={acceptance === null ? "—" : `${acceptance}%`} detail={`perfis criados por resposta (${responses30d} respostas)`} />
      <Metric title="Podem receber pesquisa" value={String(profiles.filter(p=>p.consents.surveys&&!p.opt_out_at).length)} detail="consentimento ativo" />
    </div>
    {initialError ? <p className="rounded-md border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">{initialError}</p> : null}
    {message ? <p className="rounded-md border border-border bg-surface px-4 py-3 text-sm">{message}</p> : null}
    <Input value={query} onChange={(e)=>setQuery(e.target.value)} placeholder="Buscar por nome, e-mail, WhatsApp ou origem" aria-label="Buscar clientes" />
    {visible.length === 0 ? <Card><CardHeader><CardTitle>Nenhum cliente encontrado</CardTitle><CardDescription>Quando alguém aceitar criar perfil ao fim da pesquisa, aparece aqui.</CardDescription></CardHeader></Card> :
    <div className="grid gap-4 lg:grid-cols-2">{visible.map((profile)=>{
      const links = manualInviteLinks(profile, surveyUrl);
      return <Card key={profile.id} className={profile.id===highlightedProfileId ? "border-brand ring-2 ring-brand/30" : undefined}><CardHeader><CardTitle>{profile.name?.trim() || "Sem nome"}</CardTitle>
      <CardDescription>{profile.whatsapp_normalized ? `WhatsApp ${formatWhatsapp(profile.whatsapp_normalized)}` : ""}{profile.whatsapp_normalized&&profile.email_normalized?" · ":""}{profile.email_normalized??""}</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-3 gap-2 text-center text-sm">
          <Stat label="Respostas" value={profile.responsesCount}/><Stat label="Cupons" value={profile.couponsCount}/>
          <Stat label="Última" value={profile.lastResponseAt?new Date(profile.lastResponseAt).toLocaleDateString("pt-BR"):"—"}/>
        </div>
        <p className="text-xs text-text-secondary">Origem: {customerSourceLabel(profile.source)} · desde {new Date(profile.created_at).toLocaleDateString("pt-BR")}</p>
        <div className="flex flex-wrap gap-2">{consentPurposes.map((purpose)=><span key={purpose} className={`rounded-full px-2.5 py-1 text-xs font-medium ${profile.consents[purpose]&&!profile.opt_out_at?"bg-success-soft text-success":"bg-surface-muted text-text-muted"}`}>{CONSENT_LABELS[purpose]}: {profile.consents[purpose]&&!profile.opt_out_at?"sim":"não"}</span>)}</div>
        {profile.opt_out_at ? <p className="text-sm font-medium text-danger">Saiu dos contatos em {new Date(profile.opt_out_at).toLocaleDateString("pt-BR")}.</p> :
        <div className="flex flex-wrap gap-2">
          {links.whatsapp ? <Button asChild variant="secondary"><a href={links.whatsapp} target="_blank" rel="noreferrer">Convidar no WhatsApp</a></Button> : null}
          {links.email ? <Button asChild variant="secondary"><a href={links.email}>Convidar por e-mail</a></Button> : null}
          <Button type="button" variant="secondary" disabled={busy===profile.id} onClick={()=>optOut(profile)}>{busy===profile.id?"Registrando...":"Registrar saída"}</Button>
        </div>}
      </CardContent></Card>})}</div>}
  </div>;
}
function Metric({title,value,detail}:{title:string;value:string;detail:string}){return <Card><CardHeader><CardDescription>{title}</CardDescription><CardTitle className="text-3xl">{value}</CardTitle><CardDescription>{detail}</CardDescription></CardHeader></Card>}
function Stat({label,value}:{label:string;value:string|number}){return <div className="rounded-md bg-surface-muted p-2"><p className="font-semibold text-text-primary">{value}</p><p className="text-xs text-text-secondary">{label}</p></div>}
function formatWhatsapp(value:string){const local=value.slice(2);return `(${local.slice(0,2)}) ${local.slice(2,-4)}-${local.slice(-4)}`}

const CUSTOMER_SOURCE_LABELS: Record<string, string> = {
  survey_completion: "fim da pesquisa",
  coupon_claim: "resgate de cupom",
  manual: "cadastro manual",
  import: "importação",
};
function customerSourceLabel(source: string) {
  return CUSTOMER_SOURCE_LABELS[source] ?? "pesquisa";
}
