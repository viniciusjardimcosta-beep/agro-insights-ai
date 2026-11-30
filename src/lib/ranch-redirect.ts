/** Telas de lavoura: quem só cria gado não tem o que fazer nelas (abre por ícone antigo, link ou histórico). */
const LAVOURA_ONLY_PATHS: readonly string[] = ["/custos", "/talhoes", "/precos", "/relatorios", "/diagnostico", "/simulador", "/inteligencia", "/alertas"];

export function isLavouraOnlyPath(pathname: string): boolean {
  return LAVOURA_ONLY_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** Para onde mandar quem só cria gado quando cai numa tela de lavoura; null = pode ficar. */
export function ranchRedirect(pathname: string, lavoura: boolean): "/pecuaria" | "/dashboard" | null {
  if (lavoura) return null;
  if (!LAVOURA_ONLY_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;
  return pathname.startsWith("/custos") ? "/pecuaria" : "/dashboard";
}
