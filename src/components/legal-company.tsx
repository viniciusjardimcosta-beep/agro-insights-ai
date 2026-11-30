import { COMPANY } from "@/lib/privacy";

/** Identificação do responsável pelo serviço (exigida em sites que vendem online). */
export function LegalCompany() {
  return (
    <section className="space-y-1 rounded-lg border p-4 text-sm text-muted-foreground">
      <p className="font-semibold text-foreground">Quem responde pelo serviço</p>
      <p>{COMPANY.brand}, operado por {COMPANY.legalName}.</p>
      {COMPANY.document && <p>{COMPANY.document}</p>}
      {COMPANY.address && <p>{COMPANY.address}</p>}
      <p>E-mail para dúvidas, reclamações, cancelamento e pedidos sobre seus dados: <a className="underline" href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a></p>
    </section>
  );
}
