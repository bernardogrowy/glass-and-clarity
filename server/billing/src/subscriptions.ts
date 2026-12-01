import type { Doc, SubscriptionsDb } from "./firestore";
import type { User } from "./google";
import { StripeError, type Stripe, type StripeSubscription } from "./stripe";

export type Interval = "month" | "year";

/** Status que dão acesso (os mesmos que o app considera em `subscription-store.ts`). */
const PAID = ["active", "trialing", "past_due"];

export type PlanSettings = {
  prices: Record<Interval, string>;
  /** Dias de teste do plano anual, só para a primeira assinatura. 0 = sem teste. */
  trialDays: number;
  trialRequiresCard: boolean;
};

function appStatus(status: string): string {
  if (PAID.includes(status) || status === "canceled") return status;
  // Já assinou, mas hoje não vale. "incomplete" é um primeiro pagamento que não aconteceu.
  return status === "unpaid" || status === "paused" ? "canceled" : "none";
}

function periodEnd(subscription: StripeSubscription): number | null {
  const seconds =
    subscription.items.data[0]?.current_period_end ?? subscription.current_period_end ?? null;
  return seconds === null ? null : seconds * 1000;
}

/** A assinatura do Stripe no formato do documento que o app lê. */
export function toDoc(subscription: StripeSubscription | undefined): Doc {
  if (!subscription) {
    return {
      status: "none",
      interval: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      stripeSubscriptionId: null,
    };
  }
  const interval = subscription.items.data[0]?.price?.recurring?.interval;
  const cancelAt = subscription.cancel_at ? subscription.cancel_at * 1000 : null;
  return {
    status: appStatus(subscription.status),
    interval: interval === "month" || interval === "year" ? interval : null,
    currentPeriodEnd: cancelAt ?? periodEnd(subscription),
    cancelAtPeriodEnd: subscription.cancel_at_period_end === true || cancelAt !== null,
    stripeSubscriptionId: subscription.id,
  };
}

/** Com várias assinaturas, vale a que dá acesso (a de fim mais distante); senão, a mais nova. */
export function currentSubscription(list: StripeSubscription[]): StripeSubscription | undefined {
  const paid = list.filter((s) => PAID.includes(s.status));
  if (paid.length > 0) {
    return paid.sort((a, b) => (periodEnd(b) ?? 0) - (periodEnd(a) ?? 0))[0];
  }
  return list
    .filter((s) => appStatus(s.status) !== "none")
    .sort((a, b) => b.created - a.created)[0];
}

/** O cliente do Stripe desta conta e as assinaturas dele; cria o cliente na primeira vez. */
async function customerOf(user: User, db: SubscriptionsDb, stripe: Stripe) {
  const saved = (await db.get(user.uid))?.["stripeCustomerId"];
  if (typeof saved === "string" && saved) {
    try {
      return { id: saved, subscriptions: await stripe.listSubscriptions(saved) };
    } catch (error) {
      // Cliente apagado, ou criado no modo de teste e agora a chave é a real.
      if (!(error instanceof StripeError && error.code === "resource_missing")) throw error;
    }
  }
  const { id } = await stripe.createCustomer(
    { email: user.email ?? undefined, metadata: { uid: user.uid } },
    // Dois toques seguidos não criam dois clientes.
    `customer-${user.uid}-${typeof saved === "string" ? saved : "new"}`,
  );
  await db.merge(user.uid, { stripeCustomerId: id });
  return { id, subscriptions: [] as StripeSubscription[] };
}

export type CheckoutOutcome = { url: string } | { error: "already_subscribed" };

export async function createCheckout(
  user: User,
  interval: Interval,
  returnTo: string,
  settings: PlanSettings,
  db: SubscriptionsDb,
  stripe: Stripe,
): Promise<CheckoutOutcome> {
  const customer = await customerOf(user, db, stripe);
  const current = currentSubscription(customer.subscriptions);
  if (current && PAID.includes(current.status)) {
    // O aviso do Stripe pode ter se perdido: aproveita para acertar o documento.
    await db.merge(user.uid, toDoc(current));
    return { error: "already_subscribed" };
  }
  const trial = interval === "year" && settings.trialDays > 0 && !current;
  const noCardTrial = trial && !settings.trialRequiresCard;
  const { url } = await stripe.createCheckout({
    mode: "subscription",
    customer: customer.id,
    client_reference_id: user.uid,
    line_items: [{ price: settings.prices[interval], quantity: 1 }],
    locale: "pt-BR",
    allow_promotion_codes: true,
    payment_method_collection: noCardTrial ? "if_required" : undefined,
    subscription_data: {
      metadata: { uid: user.uid },
      trial_period_days: trial ? settings.trialDays : undefined,
      // Sem cartão ao fim do teste, a assinatura é cancelada e nada é cobrado.
      trial_settings: noCardTrial
        ? { end_behavior: { missing_payment_method: "cancel" } }
        : undefined,
    },
    success_url: `${returnTo}/premium?checkout=sucesso`,
    cancel_url: `${returnTo}/premium?checkout=cancelado`,
  });
  return { url };
}

export async function createPortal(
  user: User,
  returnTo: string,
  db: SubscriptionsDb,
  stripe: Stripe,
): Promise<{ url: string } | { error: "no_customer" }> {
  const customer = (await db.get(user.uid))?.["stripeCustomerId"];
  if (typeof customer !== "string" || !customer) return { error: "no_customer" };
  const { url } = await stripe.createPortal({
    customer,
    return_url: `${returnTo}/perfil`,
    locale: "pt-BR",
  });
  return { url };
}

/**
 * Atualiza o documento a partir do que o Stripe tem AGORA, em vez de confiar no conteúdo do aviso:
 * avisos podem chegar fora de ordem ou repetidos.
 */
export async function syncCustomer(customerId: string, db: SubscriptionsDb, stripe: Stripe) {
  const current = currentSubscription(await stripe.listSubscriptions(customerId));
  const uid =
    current?.metadata?.["uid"] ?? (await stripe.getCustomer(customerId)).metadata?.["uid"];
  // Cliente que não veio do app (criado à mão sem `uid`): nada a atualizar.
  if (!uid) return;
  await db.merge(uid, { ...toDoc(current), stripeCustomerId: customerId });
}
