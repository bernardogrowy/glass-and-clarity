import { getFirebase } from "./firebase";
import { isPaywallEnabled } from "./premium-config";
import type { BillingInterval } from "./subscription-store";

/**
 * Fala com o servidor de pagamento (`server/billing`), que cria as telas do Stripe. A chave secreta
 * fica lá; o app só manda o login da pessoa e recebe o endereço para onde ir.
 */
export type BillingResult =
  | { status: "redirect"; url: string }
  /** Pagamento não configurado neste ambiente, ou sem conta conectada. */
  | { status: "unavailable" }
  /** Não há assinatura no Stripe para gerenciar (ex.: acesso liberado à mão). */
  | { status: "no-subscription" };

const TIMEOUT_MS = 15_000;

async function request(path: string, body?: unknown): Promise<BillingResult> {
  const base = import.meta.env.VITE_BILLING_URL?.replace(/\/+$/, "");
  const user = getFirebase()?.auth.currentUser;
  // Com o bloqueio desligado o app não acompanha a assinatura: não dá para vender.
  if (!base || !user || !isPaywallEnabled()) return { status: "unavailable" };

  const response = await fetch(`${base}${path}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${await user.getIdToken()}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = (await response.json().catch(() => ({}))) as { url?: unknown; error?: unknown };
  if (response.ok && typeof data.url === "string" && data.url.startsWith("https://")) {
    return { status: "redirect", url: data.url };
  }
  if (data.error === "already_subscribed") return request("/portal");
  if (data.error === "no_customer") return { status: "no-subscription" };
  throw new Error(`Pagamento: resposta ${response.status} em ${path}`);
}

export function startCheckout(interval: BillingInterval): Promise<BillingResult> {
  return request("/checkout", { interval });
}

export function openBillingPortal(): Promise<BillingResult> {
  return request("/portal");
}
