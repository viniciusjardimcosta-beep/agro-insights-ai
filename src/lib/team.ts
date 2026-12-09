// Equipe e permissões: regras puras (o banco aplica as mesmas; aqui servem para a tela e para os testes).

export const PERMISSIONS = [
  "lancar_custos",
  "importar_planilha",
  "lancar_vendas",
  "ver_lancamentos",
  "ver_resultados",
  "usar_ia",
  "editar_cadastros",
  "editar_alheios",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const PROFILES = ["lancador", "gerente", "contador", "socio", "personalizado"] as const;
export type TeamProfile = (typeof PROFILES)[number];

/** Permissões que já têm efeito nesta fase. As outras ficam marcadas "em breve" na tela. */
export const ACTIVE_PERMISSIONS: Permission[] = [
  "lancar_custos",
  "lancar_vendas",
  "ver_lancamentos",
  "importar_planilha",
  "ver_resultados",
  "editar_alheios",
];

export const PERMISSION_INFO: Record<Permission, { label: string; hint: string }> = {
  lancar_custos: { label: "Lançar custos", hint: "Por voz, foto do caderno ou digitando." },
  importar_planilha: { label: "Importar planilha", hint: "Lançar vários custos de uma vez a partir de uma planilha (Excel ou CSV), conferindo antes de confirmar." },
  lancar_vendas: { label: "Lançar vendas e baixas", hint: "Venda de safra, venda de gado e baixas de animais." },
  ver_lancamentos: { label: "Ver todos os lançamentos", hint: "Enxerga os valores lançados por todos. Sem isso, vê só o que ele mesmo lançou." },
  ver_resultados: { label: "Ver resultados", hint: "Resultado por talhão e por lote, custos e vendas, só para ler. A pessoa também passa a ver todos os lançamentos." },
  usar_ia: { label: "Usar o Consultor IA", hint: "Conversar com o Consultor sobre os números da propriedade." },
  editar_cadastros: { label: "Editar cadastros", hint: "Fazendas, talhões, lotes e preços." },
  editar_alheios: { label: "Corrigir lançamentos de outros", hint: "Editar e apagar lançamentos de qualquer pessoa, inclusive do dono." },
};

export const PROFILE_INFO: Record<TeamProfile, { label: string; hint: string }> = {
  lancador: { label: "Lançador", hint: "Só lança custos e vendas. Não vê lucro nem relatórios." },
  gerente: { label: "Gerente", hint: "Lança, vê todos os lançamentos e corrige. Sem acesso a assinatura e equipe." },
  contador: { label: "Contador", hint: "Só vê lançamentos e resultados. Não lança nada." },
  socio: { label: "Sócio", hint: "Tudo, menos assinatura, equipe e dados da conta." },
  personalizado: { label: "Personalizado", hint: "Você marca uma a uma." },
};

/** Completa as dependências: quem vê resultados vê lançamentos; quem importa planilha lança custos. */
export function normalizePerms(input: readonly string[]): Permission[] {
  const set = new Set<Permission>();
  for (const p of input) {
    if (!(PERMISSIONS as readonly string[]).includes(p)) throw new Error("invalid_permission");
    set.add(p as Permission);
  }
  if (set.has("ver_resultados")) set.add("ver_lancamentos");
  if (set.has("editar_alheios")) set.add("ver_lancamentos");
  if (set.has("importar_planilha")) set.add("lancar_custos");
  return [...set].sort();
}

export function profilePerms(profile: TeamProfile, custom: readonly string[] = []): Permission[] {
  switch (profile) {
    case "lancador": return normalizePerms(["lancar_custos", "lancar_vendas"]);
    case "gerente": return normalizePerms(["lancar_custos", "importar_planilha", "lancar_vendas", "ver_lancamentos", "usar_ia", "editar_cadastros", "editar_alheios"]);
    case "contador": return normalizePerms(["ver_lancamentos", "ver_resultados"]);
    case "socio": return normalizePerms(PERMISSIONS);
    case "personalizado": return normalizePerms(custom);
  }
}

export function can(perms: readonly string[] | null | undefined, p: Permission): boolean {
  return !!perms && perms.includes(p);
}

/** O funcionário só lança (nada de telas de leitura)? */
export function isEntryOnly(perms: readonly string[]): boolean {
  return !can(perms, "ver_resultados") && !can(perms, "ver_lancamentos") && !can(perms, "editar_cadastros");
}

export const TEAM_ERRORS: Record<string, string> = {
  invalid_property: "Uma das fazendas escolhidas não foi encontrada na sua conta.",
  seat_limit: "Sua conta já usou todas as vagas de equipe. Remova alguém ou espere um convite vencer.",
  invalid_name: "Escreva um nome de até 60 letras.",
  invalid_profile: "Escolha um perfil válido.",
  invalid_permission: "Uma das permissões escolhidas não existe.",
  empty_permissions: "Marque pelo menos uma permissão.",
  member_cannot_invite: "Quem faz parte de uma equipe não pode convidar outras pessoas.",
  invite_invalid: "Este convite não vale mais. Peça um novo ao dono da conta.",
  own_invite: "Você não pode aceitar o convite da sua própria conta.",
  already_member: "Esta conta já faz parte de uma equipe.",
  is_owner_of_team: "Esta conta já tem pessoas na equipe e não pode virar funcionária.",
  has_own_data: "Esta conta já tem fazendas ou lotes cadastrados. Crie uma conta nova só para trabalhar na equipe.",
  not_allowed: "Você não tem permissão para isso. Fale com o dono da conta.",
  no_heads: "Não há tantas cabeças restantes neste lote.",
  invite_not_found: "Não encontrei esse convite.",
  not_found: "Não encontrei essa pessoa na equipe.",
  not_member: "Você não faz parte de nenhuma equipe.",
};

/** Traduz o erro do banco (código dentro da mensagem) em texto para o usuário. */
export function teamErrorMessage(message: string | null | undefined): string {
  const m = message ?? "";
  for (const k of Object.keys(TEAM_ERRORS)) if (m.includes(k)) return TEAM_ERRORS[k];
  return "Não deu para concluir agora. Tente de novo em instantes.";
}

export function inviteLink(origin: string, token: string): string {
  return `${origin.replace(/\/$/, "")}/auth?convite=${encodeURIComponent(token)}`;
}

export const INVITE_STORAGE_KEY = "agrointel:convite";

export function inviteWhatsappText(name: string, link: string): string {
  const first = name.trim().split(/\s+/)[0] || "";
  return `Oi${first ? " " + first : ""}! Te dei acesso ao Da Porteira da minha fazenda para você lançar os custos. Crie sua conta por este link (vale 7 dias, serve para uma pessoa só) e use um e-mail que ainda não tenha conta no Da Porteira: ${link}`;
}

/** Texto curto do limite por fazenda. null/vazio = todas. */
export function scopeLabel(propertyIds: readonly string[] | null | undefined, farms: readonly { id: string; name: string }[]): string {
  if (!propertyIds || propertyIds.length === 0) return "Todas as fazendas";
  const names = propertyIds.map((id) => farms.find((f) => f.id === id)?.name).filter((n): n is string => !!n);
  return names.length > 0 ? `Só: ${names.join(", ")}` : "Fazenda removida";
}
