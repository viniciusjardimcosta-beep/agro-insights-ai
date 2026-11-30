export const SHARE_URL = "https://agrointelai.com.br";
export const SHARE_TEXT = "Estou usando o AgroIntel AI para controlar custos e lucro da lavoura e do gado. Dá para testar de graça:";

/** Abre o compartilhamento do celular; sem ele, cai no WhatsApp. */
export async function shareApp(): Promise<void> {
  try {
    if (typeof navigator !== "undefined" && navigator.share) {
      await navigator.share({ title: "AgroIntel AI", text: SHARE_TEXT, url: SHARE_URL });
      return;
    }
  } catch (e) {
    if ((e as Error).name === "AbortError") return;
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(`${SHARE_TEXT} ${SHARE_URL}`)}`, "_blank", "noopener");
}
