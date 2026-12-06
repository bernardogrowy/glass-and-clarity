import type { Fetch } from "./google";

/** Só o que este servidor usa da API do Stripe. */
const API = "https://api.stripe.com/v1";
/** Idade máxima de um aviso (webhook), em segundos: barra o reenvio de um aviso antigo. */
const TOLERANCE = 300;

export type StripeSubscription = {
  id: string;
  status: string;
  created: number;
  customer: string;
  metadata?: Record<string, string>;
  cancel_at_period_end?: boolean;
  cancel_at?: number | null;
  /** Nas versões antigas da API o fim do período vem aqui; nas novas, em cada item. */
  current_period_end?: number;
  items: {
    data: { current_period_end?: number; price?: { recurring?: { interval?: string } | null } }[];
  };
};

export class StripeError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    message: string,
  ) {
    super(message);
  }
}

type Params = { [key: string]: string | number | boolean | undefined | Params | Params[] };

/** O formato de formulário do Stripe: `line_items[0][price]=...`. */
export function encodeForm(params: Params, prefix = "", out = new URLSearchParams()) {
  for (const [name, value] of Object.entries(params)) {
    if (value === undefined) continue;
    const key = prefix ? `${prefix}[${name}]` : name;
    if (Array.isArray(value)) value.forEach((item, i) => encodeForm(item, `${key}[${i}]`, out));
    else if (typeof value === "object") encodeForm(value, key, out);
    else out.append(key, String(value));
  }
  return out;
}

export function stripeApi(secretKey: string, fetch: Fetch) {
  async function call<T>(
    method: "GET" | "POST",
    path: string,
    params: Params = {},
    idempotencyKey?: string,
  ): Promise<T> {
    const form = encodeForm(params).toString();
    const headers: Record<string, string> = { authorization: `Bearer ${secretKey}` };
    if (method === "POST") headers["content-type"] = "application/x-www-form-urlencoded";
    if (idempotencyKey) headers["idempotency-key"] = idempotencyKey;
    const response = await fetch(
      method === "GET" && form ? `${API}/${path}?${form}` : `${API}/${path}`,
      method === "POST" ? { method, headers, body: form } : { method, headers },
    );
    const data = (await response.json()) as T & { error?: { code?: string; message?: string } };
    if (!response.ok) {
      throw new StripeError(response.status, data.error?.code, data.error?.message ?? "Stripe");
    }
    return data;
  }

  return {
    createCustomer: (params: Params, idempotencyKey: string) =>
      call<{ id: string }>("POST", "customers", params, idempotencyKey),
    getCustomer: (id: string) =>
      call<{ id: string; metadata?: Record<string, string> }>(
        "GET",
        `customers/${encodeURIComponent(id)}`,
      ),
    listSubscriptions: async (customer: string) =>
      (
        await call<{ data: StripeSubscription[] }>("GET", "subscriptions", {
          customer,
          status: "all",
          limit: 100,
        })
      ).data,
    createCheckout: (params: Params) => call<{ url: string }>("POST", "checkout/sessions", params),
    createPortal: (params: Params) =>
      call<{ url: string }>("POST", "billing_portal/sessions", params),
  };
}

export type Stripe = ReturnType<typeof stripeApi>;

/** Confere o cabeçalho `Stripe-Signature`: HMAC-SHA256 de "instante.corpo cru". */
export async function verifySignature(
  payload: string,
  header: string,
  secret: string,
  now = Date.now(),
): Promise<boolean> {
  let timestamp = "";
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const [name, value] = part.split("=", 2);
    if (name === "t") timestamp = value ?? "";
    if (name === "v1" && value) signatures.push(value);
  }
  if (!timestamp || Math.abs(now / 1000 - Number(timestamp)) > TOLERANCE) return false;
  if (!Number.isFinite(Number(timestamp))) return false;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const signed = encoder.encode(`${timestamp}.${payload}`);
  // Pode vir mais de uma assinatura (troca de segredo). `verify` compara em tempo constante.
  for (const hex of signatures) {
    if (!/^[0-9a-f]{64}$/i.test(hex)) continue;
    const bytes = Uint8Array.from(hex.match(/../g)!, (pair) => parseInt(pair, 16));
    if (await crypto.subtle.verify("HMAC", key, bytes, signed)) return true;
  }
  return false;
}
