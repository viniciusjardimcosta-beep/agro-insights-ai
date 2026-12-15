import { useEffect, useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { getConsent, initPixel, revokeTracking, setConsent, track, trackingConfigured } from "@/lib/tracking";

/**
 * Aviso de cookies (LGPD). Só aparece quando o rastreamento de anúncios está configurado
 * (META_PIXEL_ID preenchido em src/lib/tracking.ts). Sem ID, não renderiza nada.
 */
export function CookieBanner() {
  const router = useRouter();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!trackingConfigured()) return;
    const c = getConsent();
    if (c === null) setVisible(true);
    if (c === "granted") initPixel();
  }, []);

  // Navegação interna (SPA): registra a visualização de cada nova página.
  useEffect(() => {
    if (!trackingConfigured()) return;
    let first = true;
    const off = router.subscribe("onResolved", () => {
      if (first) {
        first = false; // a primeira já foi contada no carregamento do Pixel
        return;
      }
      track("PageView");
    });
    return off;
  }, [router]);

  if (!visible) return null;

  function choose(v: "granted" | "denied") {
    setConsent(v);
    if (v === "denied") revokeTracking();
    setVisible(false);
  }

  return (
    <div
      role="dialog"
      aria-label="Aviso de cookies"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-xl rounded-lg border bg-background p-4 shadow-lg"
    >
      <p className="text-sm text-muted-foreground">
        Usamos cookies de medição de anúncios (Meta) para saber se nossa divulgação funciona. Eles não recebem seu
        e-mail nem os dados da sua fazenda. Você pode recusar e continuar usando normalmente.{" "}
        <Link to="/privacidade" className="underline">Saiba mais</Link>.
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={() => choose("denied")}>Recusar</Button>
        <Button size="sm" onClick={() => choose("granted")}>Aceitar</Button>
      </div>
    </div>
  );
}
