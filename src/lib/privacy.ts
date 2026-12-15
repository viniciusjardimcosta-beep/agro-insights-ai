// Versionamento dos documentos legais.
// Ao publicar uma nova versão, incremente aqui: a arquitetura já grava a versão
// aceita por usuário (`profiles.terms_version` / `privacy_version`), o que
// permite, no futuro, exigir novo aceite comparando com estas constantes.
export const TERMS_VERSION = "2.2";
export const PRIVACY_VERSION = "2.3";
export const LEGAL_UPDATED = "15 de dezembro de 2026";

export const LEGAL_DISCLAIMER =
  "As análises do Da Porteira são ferramentas de apoio à decisão e não substituem orientação profissional agronômica, contábil, financeira ou jurídica.";

export const PRIVACY_CONTACT = "agrointelgerenciador@gmail.com";

/**
 * Quem está por trás do serviço. Preencha `document` (CNPJ ou CPF) e `address` assim que existirem:
 * o Decreto 7.962/2013 (art. 2º) manda o site de venda online mostrar nome, inscrição e endereço.
 * Enquanto vazios, as páginas legais simplesmente não mostram essas linhas.
 */
export const COMPANY = {
  brand: "Da Porteira",
  legalName: "Sistemas Inteligentes",
  email: PRIVACY_CONTACT,
  document: "", // ex.: "CNPJ 00.000.000/0001-00"
  address: "", // ex.: "Rua X, 100, Cidade/UF, CEP"
};

/** Verdadeiro quando o usuário ainda não aceitou a versão vigente. */
export function needsReacceptance(profile: {
  terms_version?: string | null;
  privacy_version?: string | null;
}): boolean {
  return profile.terms_version !== TERMS_VERSION || profile.privacy_version !== PRIVACY_VERSION;
}
