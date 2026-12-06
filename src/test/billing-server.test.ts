// @vitest-environment node
import { beforeAll, describe, expect, it, vi } from "vitest";

import { handleRequest, type Env } from "../../server/billing/src/index";
import { encodeForm, verifySignature } from "../../server/billing/src/stripe";
import { currentSubscription, toDoc } from "../../server/billing/src/subscriptions";
import type { StripeSubscription } from "../../server/billing/src/stripe";
import { isPaidSubscription, normalizeSubscription } from "@/lib/subscription-store";

const PROJECT = "projeto-teste";
const APP = "https://app.exemplo.com";
const WEBHOOK_SECRET = "whsec_teste";
const RSA = {
  name: "RSASSA-PKCS1-v1_5",
  modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]),
  hash: "SHA-256",
};

const base64Url = (data: ArrayBuffer | string) => Buffer.from(data as string).toString("base64url");

let env: Env;
let userKeys: CryptoKeyPair;
let jwk: JsonWebKey;

beforeAll(async () => {
  userKeys = await crypto.subtle.generateKey(RSA, true, ["sign", "verify"]);
  jwk = await crypto.subtle.exportKey("jwk", userKeys.publicKey);
  const service = await crypto.subtle.generateKey(RSA, true, ["sign", "verify"]);
  const pkcs8 = await crypto.subtle.exportKey("pkcs8", service.privateKey);
  env = {
    APP_URL: APP,
    ALLOWED_ORIGINS: "http://localhost:5173",
    FIREBASE_PROJECT_ID: PROJECT,
    STRIPE_PRICE_MONTH: "price_mes",
    STRIPE_PRICE_YEAR: "price_ano",
    TRIAL_DAYS: "7",
    TRIAL_REQUIRES_CARD: "false",
    STRIPE_SECRET_KEY: "sk_test_x",
    STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
    FIREBASE_SERVICE_ACCOUNT: JSON.stringify({
      client_email: "servico@projeto-teste.iam.gserviceaccount.com",
      private_key: `-----BEGIN PRIVATE KEY-----\n${Buffer.from(pkcs8).toString("base64")}\n-----END PRIVATE KEY-----\n`,
    }),
  };
});

async function idToken(claims: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000);
  const unsigned = [
    base64Url(JSON.stringify({ alg: "RS256", kid: "chave-1" })),
    base64Url(
      JSON.stringify({
        aud: PROJECT,
        iss: `https://securetoken.google.com/${PROJECT}`,
        sub: "uid-1",
        email: "pessoa@exemplo.com",
        iat: now - 10,
        exp: now + 3600,
        ...claims,
      }),
    ),
  ].join(".");
  const signature = await crypto.subtle.sign(
    RSA.name,
    userKeys.privateKey,
    new TextEncoder().encode(unsigned),
  );
  return `${unsigned}.${base64Url(signature)}`;
}

const subscription = (over: Partial<StripeSubscription> = {}): StripeSubscription => ({
  id: "sub_1",
  status: "active",
  created: 100,
  customer: "cus_1",
  metadata: { uid: "uid-1" },
  items: {
    data: [{ current_period_end: 2_000_000_000, price: { recurring: { interval: "year" } } }],
  },
  ...over,
});

/** Google, Firestore e Stripe de mentira, guardando o que o servidor mandou. */
function world(
  options: { doc?: Record<string, unknown>; subscriptions?: StripeSubscription[] } = {},
) {
  const calls: { method: string; url: string; body: string }[] = [];
  const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
  const fetch = vi.fn(async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    calls.push({ method, url, body: String(init.body ?? "") });
    if (url.includes("/jwk/")) return reply({ keys: [{ ...jwk, kid: "chave-1" }] });
    if (url.startsWith("https://oauth2")) return reply({ access_token: "t", expires_in: 3600 });
    if (url.startsWith("https://firestore")) {
      if (method === "PATCH") return reply({});
      return options.doc ? reply({ fields: options.doc }) : reply({}, 404);
    }
    if (url.includes("/v1/subscriptions")) return reply({ data: options.subscriptions ?? [] });
    if (url.endsWith("/v1/customers")) return reply({ id: "cus_1" });
    if (url.includes("/checkout/sessions"))
      return reply({ url: "https://checkout.stripe.com/c/1" });
    if (url.includes("/billing_portal/")) return reply({ url: "https://billing.stripe.com/p/1" });
    throw new Error(`chamada inesperada: ${url}`);
  });
  const sent = (part: string, method = "POST") =>
    calls.filter((c) => c.method === method && c.url.includes(part));
  return { fetch, calls, sent };
}

const post = (path: string, headers: Record<string, string>, body = "{}") =>
  new Request(`https://billing.exemplo.com${path}`, { method: "POST", headers, body });

async function checkout(w: ReturnType<typeof world>, interval: string, token?: string) {
  const headers = { origin: APP, authorization: `Bearer ${token ?? (await idToken())}` };
  return handleRequest(post("/checkout", headers, JSON.stringify({ interval })), env, w.fetch);
}

describe("checkout", () => {
  it("sem login válido não chama o Stripe", async () => {
    for (const token of [
      "lixo",
      await idToken({ aud: "outro-projeto" }),
      await idToken({ exp: 1 }),
      `${await idToken()}x`.replace(/\.[^.]+$/, ".AAAA"),
    ]) {
      const w = world();
      expect((await checkout(w, "year", token)).status).toBe(401);
      expect(w.calls.some((c) => c.url.includes("stripe.com"))).toBe(false);
    }
  });

  it("primeira vez no anual: cria o cliente e dá 7 dias sem pedir cartão", async () => {
    const w = world();
    const response = await checkout(w, "year");

    expect(await response.json()).toEqual({ url: "https://checkout.stripe.com/c/1" });
    expect(response.headers.get("access-control-allow-origin")).toBe(APP);
    expect(w.sent("/v1/customers")).toHaveLength(1);
    const form = new URLSearchParams(w.sent("/checkout/sessions")[0]!.body);
    expect(form.get("line_items[0][price]")).toBe("price_ano");
    expect(form.get("client_reference_id")).toBe("uid-1");
    expect(form.get("subscription_data[metadata][uid]")).toBe("uid-1");
    expect(form.get("subscription_data[trial_period_days]")).toBe("7");
    expect(form.get("payment_method_collection")).toBe("if_required");
    expect(form.get("success_url")).toBe(`${APP}/premium?checkout=sucesso`);
  });

  it("mensal não tem teste, e quem já assinou também não ganha outro", async () => {
    const monthly = world();
    await checkout(monthly, "month");
    const back = world({
      doc: { stripeCustomerId: { stringValue: "cus_1" } },
      subscriptions: [subscription({ status: "canceled" })],
    });
    await checkout(back, "year");

    for (const w of [monthly, back]) {
      const form = new URLSearchParams(w.sent("/checkout/sessions")[0]!.body);
      expect(form.has("subscription_data[trial_period_days]")).toBe(false);
      expect(form.has("payment_method_collection")).toBe(false);
    }
    expect(back.sent("/v1/customers")).toHaveLength(0);
  });

  it("quem já é assinante não paga de novo", async () => {
    const w = world({
      doc: { stripeCustomerId: { stringValue: "cus_1" } },
      subscriptions: [subscription()],
    });
    const response = await checkout(w, "year");

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "already_subscribed" });
    expect(w.sent("/checkout/sessions")).toHaveLength(0);
  });

  it("recusa intervalo inventado e origem desconhecida", async () => {
    expect((await checkout(world(), "vitalicio")).status).toBe(400);
    const w = world();
    const response = await handleRequest(
      post("/checkout", { origin: "https://outro.site" }),
      env,
      w.fetch,
    );
    expect(response.status).toBe(403);
    expect(w.calls).toHaveLength(0);
  });

  it("o portal só abre para quem tem cliente no Stripe", async () => {
    const open = async (w: ReturnType<typeof world>) =>
      handleRequest(
        post("/portal", { origin: APP, authorization: `Bearer ${await idToken()}` }),
        env,
        w.fetch,
      );
    expect((await open(world())).status).toBe(404);
    const w = world({ doc: { stripeCustomerId: { stringValue: "cus_1" } } });
    expect(await (await open(w)).json()).toEqual({ url: "https://billing.stripe.com/p/1" });
  });
});

describe("webhook", () => {
  const payload = JSON.stringify({
    type: "customer.subscription.updated",
    data: { object: { customer: "cus_1", status: "mentira" } },
  });

  async function signed(body: string, secret = WEBHOOK_SECRET, at = Date.now()) {
    const t = Math.floor(at / 1000);
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`));
    return `t=${t},v1=${Buffer.from(mac).toString("hex")}`;
  }

  it("confere a assinatura: segredo, corpo e idade", async () => {
    const header = await signed(payload);
    expect(await verifySignature(payload, header, WEBHOOK_SECRET)).toBe(true);
    expect(await verifySignature(`${payload} `, header, WEBHOOK_SECRET)).toBe(false);
    expect(await verifySignature(payload, header, "whsec_outro")).toBe(false);
    expect(await verifySignature(payload, header, WEBHOOK_SECRET, Date.now() + 600_000)).toBe(
      false,
    );
    expect(await verifySignature(payload, "v1=00", WEBHOOK_SECRET)).toBe(false);
  });

  it("assinatura falsa não grava nada", async () => {
    const w = world();
    const header = await signed(payload, "whsec_outro");
    const response = await handleRequest(
      post("/webhook", { "stripe-signature": header }, payload),
      env,
      w.fetch,
    );
    expect(response.status).toBe(400);
    expect(w.calls).toHaveLength(0);
  });

  it("grava o que o Stripe tem agora, no formato que o app entende", async () => {
    const w = world({ subscriptions: [subscription()] });
    const response = await handleRequest(
      post("/webhook", { "stripe-signature": await signed(payload) }, payload),
      env,
      w.fetch,
    );

    expect(response.status).toBe(200);
    const [write] = w.sent("/documents/subscriptions/uid-1", "PATCH");
    expect(write!.url).toContain("updateMask.fieldPaths=status");
    const { fields } = JSON.parse(write!.body);
    expect(fields.status).toEqual({ stringValue: "active" });
    expect(fields.currentPeriodEnd).toEqual({ integerValue: "2000000000000" });
    expect(fields.stripeCustomerId).toEqual({ stringValue: "cus_1" });
  });

  it("avisos de fatura também atualizam a assinatura; outros são ignorados", async () => {
    for (const [type, writes] of [
      ["invoice.paid", 1],
      ["invoice.payment_failed", 1],
      ["invoice.created", 0],
    ] as const) {
      const body = JSON.stringify({ type, data: { object: { customer: "cus_1" } } });
      const w = world({ subscriptions: [subscription()] });
      await handleRequest(
        post("/webhook", { "stripe-signature": await signed(body) }, body),
        env,
        w.fetch,
      );
      expect(w.sent("/documents/subscriptions/uid-1", "PATCH")).toHaveLength(writes);
    }
  });

  it("se a gravação falhar, responde 500 para o Stripe tentar de novo", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await handleRequest(
      post("/webhook", { "stripe-signature": await signed(payload) }, payload),
      env,
      async () => new Response("{}", { status: 503 }),
    );
    expect(response.status).toBe(500);
    vi.restoreAllMocks();
  });
});

describe("do Stripe para o app", () => {
  const paid = (s: StripeSubscription) => isPaidSubscription(normalizeSubscription(toDoc(s)), 0);

  it("só ativa, em teste ou em cobrança liberam", () => {
    for (const status of ["active", "trialing", "past_due"]) {
      expect(paid(subscription({ status }))).toBe(true);
    }
    for (const status of ["canceled", "unpaid", "paused", "incomplete", "incomplete_expired"]) {
      expect(paid(subscription({ status }))).toBe(false);
    }
  });

  it("lê o fim do período no formato novo e no antigo, e o cancelamento agendado", () => {
    const old = subscription({ items: { data: [{}] }, current_period_end: 5 });
    expect(toDoc(old)["currentPeriodEnd"]).toBe(5000);
    expect(toDoc(subscription({ cancel_at: 9 }))).toMatchObject({
      currentPeriodEnd: 9000,
      cancelAtPeriodEnd: true,
    });
  });

  it("uma assinatura ativa vence uma cancelada mais nova", () => {
    const list = [subscription({ id: "nova", status: "canceled", created: 999 }), subscription()];
    expect(currentSubscription(list)?.id).toBe("sub_1");
    expect(currentSubscription([subscription({ status: "incomplete" })])).toBeUndefined();
  });

  it("o formulário do Stripe usa colchetes", () => {
    expect(decodeURIComponent(encodeForm({ a: [{ b: 1 }], c: { d: undefined } }).toString())).toBe(
      "a[0][b]=1",
    );
  });
});
