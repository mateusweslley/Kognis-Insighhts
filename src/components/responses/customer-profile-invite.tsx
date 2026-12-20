"use client";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CONSENT_LABELS, CONSENT_TEXT_VERSION, validateCustomerProfileInput } from "@/lib/customer-profiles";
import { createClient } from "@/lib/supabase/client";
import { consentPurposes, type CustomerConsents } from "@/types/customer-profile";

export function CustomerProfileInvite({ surveyId, responseId }: { surveyId?: string; responseId?: string | null }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [email, setEmail] = useState("");
  const [consents, setConsents] = useState<CustomerConsents>({ coupon: false, surveys: false, offers: false });
  if (!surveyId || !responseId || skipped) return null;
  if (done) return <p className="rounded-md border border-success/20 bg-success-soft px-3 py-2 text-sm text-success">Perfil salvo. Você pode pedir para sair a qualquer momento.</p>;
  if (!open) return (
    <div className="space-y-3 border-t border-border pt-4">
      <div><p className="font-semibold text-text-primary">Quer ficar por perto?</p>
      <p className="text-sm leading-6 text-text-secondary">Opcional: deixe seu contato e escolha exatamente o que esta empresa pode enviar. Sua resposta e cupom não dependem disso.</p></div>
      <div className="flex flex-wrap gap-2"><Button type="button" onClick={() => setOpen(true)}>Criar meu perfil</Button>
      <Button type="button" variant="secondary" onClick={() => setSkipped(true)}>Agora não</Button></div>
    </div>
  );
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(null);
    const validation = validateCustomerProfileInput({ name, whatsapp, email, consents });
    if (validation.error) { setError(validation.error); return; }
    setLoading(true);
    const supabase = createClient();
    const { error: rpcError } = await supabase.rpc("register_customer_profile", {
      p_survey_id: surveyId, p_response_id: responseId, p_name: name.trim(),
      p_whatsapp: validation.whatsapp, p_email: validation.email, p_consents: consents,
      p_consent_text: CONSENT_TEXT_VERSION, p_source: "survey_completion",
    });
    setLoading(false);
    if (rpcError) { setError("Não foi possível salvar seu perfil agora. Sua resposta e cupom continuam registrados."); return; }
    setDone(true);
  }
  return <form className="space-y-4 border-t border-border pt-4" onSubmit={submit}>
    <div><p className="font-semibold text-text-primary">Criar perfil nesta empresa</p>
    <p className="text-sm text-text-secondary">Usaremos seus dados só para as permissões marcadas.</p></div>
    <div className="space-y-2"><Label htmlFor="profile-name">Nome</Label><Input id="profile-name" value={name} onChange={(e)=>setName(e.target.value)} autoComplete="name" /></div>
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2"><Label htmlFor="profile-whatsapp">WhatsApp</Label><Input id="profile-whatsapp" value={whatsapp} onChange={(e)=>setWhatsapp(e.target.value)} placeholder="(85) 99999-9999" autoComplete="tel" /></div>
      <div className="space-y-2"><Label htmlFor="profile-email">E-mail</Label><Input id="profile-email" type="email" value={email} onChange={(e)=>setEmail(e.target.value)} autoComplete="email" /></div>
    </div>
    <fieldset className="space-y-2"><legend className="text-sm font-medium text-text-primary">Permissões</legend>
      {consentPurposes.map((purpose)=><label key={purpose} className="flex items-start gap-3 rounded-md border border-border bg-surface-muted px-3 py-3 text-sm text-text-primary">
        <input type="checkbox" className="mt-0.5 h-4 w-4" checked={consents[purpose]} onChange={(e)=>setConsents(c=>({...c,[purpose]:e.target.checked}))} />
        <span>{CONSENT_LABELS[purpose]}</span></label>)}
    </fieldset>
    {error ? <p className="rounded-md border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm text-red-700">{error}</p> : null}
    <div className="flex flex-wrap gap-2"><Button type="submit" disabled={loading}>{loading?"Salvando...":"Salvar perfil"}</Button>
    <Button type="button" variant="secondary" onClick={()=>setSkipped(true)}>Agora não</Button></div>
  </form>;
}
