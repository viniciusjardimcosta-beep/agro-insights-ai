// Rastreamento de anúncios (Meta Pixel) com consentimento prévio (LGPD).
//
// Regras:
//  - Enquanto META_PIXEL_ID estiver vazio, NADA é carregado e o aviso de cookies nem aparece.
//  - Com ID preenchido, o Pixel só carrega depois que o visitante clica em "Aceitar".
//  - Nunca enviamos e-mail, nome ou dados da fazenda ao Meta: só o nome do evento (e, na compra, valor).
//  - O aceite fica só neste aparelho (localStorage); "Recusar" também é lembrado.

/** ID público do Pixel (Meta Events Manager → Fontes de dados → Pixel). Não é segredo. */
export const META_PIXEL_ID = "1175227778235462";

const CONSENT_KEY = "dp.cookie_consent";

export type Consent = "granted" | "denied" | null;

type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue?: unknown[][];
  loaded?: boolean;
  version?: string;
  push?: unknown;
};

declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
  }
}

export function trackingConfigured(): boolean {
  return META_PIXEL_ID.trim().length > 0;
}

export function getConsent(): Consent {
  if (typeof window === "undefined") return null;
  try {
    const v = window.localStorage.getItem(CONSENT_KEY);
    return v === "granted" || v === "denied" ? v : null;
  } catch {
    return null;
  }
}

export function setConsent(value: "granted" | "denied"): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CONSENT_KEY, value);
  } catch {
    /* navegador sem storage: o aviso volta a aparecer, sem prejuízo */
  }
  if (value === "granted") initPixel();
}

let started = false;

/** Carrega o Pixel (uma vez). Só roda se houver ID e consentimento. */
export function initPixel(): void {
  if (started || typeof window === "undefined" || typeof document === "undefined") return;
  if (!trackingConfigured() || getConsent() !== "granted") return;
  started = true;

  if (!window.fbq) {
    const fbq = function (...args: unknown[]) {
      if (fbq.callMethod) fbq.callMethod(...args);
      else (fbq.queue as unknown[][]).push(args);
    } as Fbq;
    fbq.queue = [];
    fbq.loaded = true;
    fbq.version = "2.0";
    fbq.push = fbq;
    window.fbq = fbq;
    window._fbq = fbq;
    const s = document.createElement("script");
    s.async = true;
    s.src = "https://connect.facebook.net/en_US/fbevents.js";
    document.head.appendChild(s);
  }
  window.fbq?.("init", META_PIXEL_ID.trim());
  window.fbq?.("track", "PageView");
}

/** Revoga: para de enviar e pede ao Meta que não use mais os dados deste navegador. */
export function revokeTracking(): void {
  try {
    window.fbq?.("consent", "revoke");
  } catch {
    /* ignorar */
  }
}

type EventName = "PageView" | "CompleteRegistration" | "InitiateCheckout" | "Subscribe";

/** Envia um evento. Não faz nada sem ID configurado ou sem consentimento. */
export function track(event: EventName, params?: Record<string, string | number>): void {
  if (typeof window === "undefined") return;
  if (!trackingConfigured() || getConsent() !== "granted") return;
  initPixel();
  try {
    window.fbq?.("track", event, params);
  } catch {
    /* rastreamento nunca pode quebrar o app */
  }
}
