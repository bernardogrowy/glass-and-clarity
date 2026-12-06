/**
 * Servidor de pagamento do Hi (Cloudflare Worker). Guarda a chave secreta do Stripe e é o único
 * que grava `subscriptions/{uid}`. Instalação e publicação em `../README.md`.
 *
 *   POST /checkout  { interval: "month" | "year" }  → { url }   (com o login do app)
 *   POST /portal                                    → { url }   (com o login do app)
 *   POST /webhook   avisos do Stripe                            (com a assinatura do Stripe)
 */
import { subscriptionsDb } from "./firestore";
import { verifyIdToken, type Fetch, type ServiceAccount } from "./google";
import { stripeApi, verifySignature } from "./stripe";
import { createCheckout, createPortal, syncCustomer } from "./subscriptions";

export type Env = {
  /** Endereço publicado do app, para onde o Stripe devolve a pessoa. */
  APP_URL: string;
  /** Outros endereços do app aceitos, separados por vírgula. */
  ALLOWED_ORIGINS?: string;
  FIREBASE_PROJECT_ID: string;
  STRIPE_PRICE_MONTH: string;
  STRIPE_PRICE_YEAR: string;
  TRIAL_DAYS?: string;
  /** "true" pede o cartão já no começo do teste. */
  TRIAL_REQUIRES_CARD?: string;
  // Segredos (`wrangler secret put`), nunca no repositório:
  STRIPE_SECRET_KEY: string;
  STRIPE_WEBHOOK_SECRET: string;
  /** O JSON inteiro da chave da conta de serviço do Firebase. */
  FIREBASE_SERVICE_ACCOUNT: string;
};

const REQUIRED = [
  "APP_URL",
  "FIREBASE_PROJECT_ID",
  "STRIPE_PRICE_MONTH",
  "STRIPE_PRICE_YEAR",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "FIREBASE_SERVICE_ACCOUNT",
] as const;

/** Avisos que podem mudar a assinatura. */
const WATCHED = /^(customer\.subscription\.|checkout\.session\.|invoice\.(paid|payment_failed)$)/;

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function origins(env: Env): string[] {
  return [env.APP_URL, ...(env.ALLOWED_ORIGINS ?? "").split(",")]
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => new URL(value).origin);
}

function services(env: Env, fetch: Fetch) {
  const account = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT) as ServiceAccount;
  return {
    db: subscriptionsDb(env.FIREBASE_PROJECT_ID, account, fetch),
    stripe: stripeApi(env.STRIPE_SECRET_KEY, fetch),
  };
}

async function webhook(request: Request, env: Env, fetch: Fetch) {
  // A assinatura é sobre o corpo cru: ler como texto antes de interpretar.
  const payload = await request.text();
  const signature = request.headers.get("stripe-signature") ?? "";
  if (!(await verifySignature(payload, signature, env.STRIPE_WEBHOOK_SECRET))) {
    return json({ error: "invalid_signature" }, 400);
  }
  const event = JSON.parse(payload) as {
    type: string;
    data: { object: { customer?: unknown } };
  };
  const customer = event.data.object.customer;
  if (WATCHED.test(event.type) && typeof customer === "string") {
    const { db, stripe } = services(env, fetch);
    // Se falhar, o erro sobe, a resposta é 500 e o Stripe tenta de novo mais tarde.
    await syncCustomer(customer, db, stripe);
  }
  return json({ received: true });
}

async function fromApp(request: Request, env: Env, fetch: Fetch, path: string) {
  const origin = request.headers.get("origin");
  if (origin && !origins(env).includes(origin)) return json({ error: "origin" }, 403);
  const cors: Record<string, string> = origin
    ? { "access-control-allow-origin": origin, vary: "origin" }
    : {};

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...cors,
        "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers": "authorization, content-type",
        "access-control-max-age": "86400",
      },
    });
  }
  if (request.method !== "POST") return json({ error: "method" }, 405, cors);

  try {
    const token = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
    const user = token ? await verifyIdToken(token, env.FIREBASE_PROJECT_ID, fetch) : null;
    if (!user) return json({ error: "unauthorized" }, 401, cors);

    const { db, stripe } = services(env, fetch);
    const returnTo = origin ?? new URL(env.APP_URL).origin;

    if (path === "/portal") {
      const result = await createPortal(user, returnTo, db, stripe);
      return json(result, "error" in result ? 404 : 200, cors);
    }
    const body = (await request.json().catch(() => null)) as { interval?: unknown } | null;
    const interval = body?.interval;
    if (interval !== "month" && interval !== "year") {
      return json({ error: "interval" }, 400, cors);
    }
    const result = await createCheckout(
      user,
      interval,
      returnTo,
      {
        prices: { month: env.STRIPE_PRICE_MONTH, year: env.STRIPE_PRICE_YEAR },
        trialDays: Number(env.TRIAL_DAYS ?? 0) || 0,
        trialRequiresCard: env.TRIAL_REQUIRES_CARD === "true",
      },
      db,
      stripe,
    );
    return json(result, "error" in result ? 409 : 200, cors);
  } catch (error) {
    // O detalhe fica no log do Worker; o app recebe só o necessário.
    console.error("[billing]", error);
    return json({ error: "internal" }, 500, cors);
  }
}

export async function handleRequest(request: Request, env: Env, fetch: Fetch): Promise<Response> {
  const missing = REQUIRED.filter((name) => !env[name]);
  if (missing.length > 0) {
    console.error(`[billing] configuração faltando: ${missing.join(", ")}`);
    return json({ error: "not_configured" }, 500);
  }
  const path = new URL(request.url).pathname;
  if (path === "/webhook") {
    if (request.method !== "POST") return json({ error: "method" }, 405);
    try {
      return await webhook(request, env, fetch);
    } catch (error) {
      console.error("[billing] webhook", error);
      return json({ error: "internal" }, 500);
    }
  }
  if (path === "/checkout" || path === "/portal") return fromApp(request, env, fetch, path);
  return json({ error: "not_found" }, 404);
}

export default {
  fetch: (request: Request, env: Env) =>
    handleRequest(request, env, (url, init) => fetch(url, init)),
};
