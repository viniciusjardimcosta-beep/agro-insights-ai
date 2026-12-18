/** WhatsApp oficial de atendimento do Da Porteira (todos os contatos passam por ele). */
export const WHATSAPP_NUMBER = "555596255930"; // formato internacional, só dígitos (+55 55 9625-5930)
export const WHATSAPP_DISPLAY = "(55) 9625-5930";
export const WHATSAPP_DEFAULT_TEXT = "Olá! Vim pelo Da Porteira e preciso de ajuda.";

export function whatsappUrl(text: string = WHATSAPP_DEFAULT_TEXT): string {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}
