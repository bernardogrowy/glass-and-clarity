import { useSyncExternalStore } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { getFirebase } from "./firebase";
import { isPaywallEnabled } from "./premium-config";

/**
 * A assinatura da pessoa: `subscriptions/{uid}` no Firestore.
 *
 * O app só LÊ esse documento. Quem escreve é o servidor (o webhook do Stripe, com o Admin SDK);
 * as regras em `firestore.rules` negam escrita do navegador. Por isso ele não é um `CloudBinding`
 * (esses a própria pessoa grava, em `users/{uid}/data`).
 *
 * Contrato do documento:
 *   status             "trialing" | "active" | "past_due" | "canceled" (nomes do Stripe)
 *   interval           "month" | "year"
 *   currentPeriodEnd   fim do período pago, em MILISSEGUNDOS (o Stripe manda em segundos)
 *   cancelAtPeriodEnd  `true` se não vai renovar
 */
export type SubscriptionStatus = "none" | "trialing" | "active" | "past_due" | "canceled";
export type BillingInterval = "month" | "year";

export type Subscription = {
  status: SubscriptionStatus;
  interval: BillingInterval | null;
  currentPeriodEnd: number | null;
  cancelAtPeriodEnd: boolean;
};

/** Só em desenvolvimento: finge um plano para ver as telas sem pagamento. */
export type DevPlan = "free" | "premium" | null;

export type SubscriptionState = { subscription: Subscription; devPlan: DevPlan };

const STORAGE_KEY = "hi.subscription.v1";
const DEV_KEY = "hi.dev.plan";
/** `past_due` continua valendo: o Stripe ainda está tentando cobrar. */
const PAID_STATUSES: SubscriptionStatus[] = ["trialing", "active", "past_due"];
const STATUSES: SubscriptionStatus[] = [...PAID_STATUSES, "canceled", "none"];
/** Folga depois do fim do período, para um aviso de renovação que atrase. */
const GRACE_MS = 3 * 24 * 60 * 60 * 1000;

export const NO_SUBSCRIPTION: Subscription = {
  status: "none",
  interval: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
};

/** Lê o documento com cuidado: status desconhecido (ex.: "unpaid") não libera nada. */
export function normalizeSubscription(raw: unknown): Subscription {
  const data = (raw ?? {}) as Partial<Record<keyof Subscription, unknown>>;
  return {
    status: STATUSES.includes(data.status as SubscriptionStatus)
      ? (data.status as SubscriptionStatus)
      : "none",
    interval: data.interval === "month" || data.interval === "year" ? data.interval : null,
    currentPeriodEnd: typeof data.currentPeriodEnd === "number" ? data.currentPeriodEnd : null,
    cancelAtPeriodEnd: data.cancelAtPeriodEnd === true,
  };
}

export function isPaidSubscription(subscription: Subscription, now = Date.now()): boolean {
  if (!PAID_STATUSES.includes(subscription.status)) return false;
  const end = subscription.currentPeriodEnd;
  return end === null || now < end + GRACE_MS;
}

export function isPremium({ subscription, devPlan }: SubscriptionState, now = Date.now()) {
  if (devPlan) return devPlan === "premium";
  return isPaidSubscription(subscription, now);
}

/** Cache local para o app abrir sem rede; guarda de quem é, para não valer para outra conta. */
type Cache = { uid: string; subscription: Subscription };

function readCache(): Cache | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Cache>;
    if (typeof parsed.uid !== "string") return null;
    return { uid: parsed.uid, subscription: normalizeSubscription(parsed.subscription) };
  } catch {
    return null;
  }
}

function readDevPlan(): DevPlan {
  if (!import.meta.env.DEV) return null;
  try {
    const value = window.localStorage.getItem(DEV_KEY);
    return value === "free" || value === "premium" ? value : null;
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // private mode / storage full — state still works in-memory for this session
  }
}

const SERVER_SNAPSHOT: SubscriptionState = { subscription: NO_SUBSCRIPTION, devPlan: null };

let state: SubscriptionState | null = null;
const listeners = new Set<() => void>();

function ensureState(): SubscriptionState {
  if (state === null) {
    state = { subscription: readCache()?.subscription ?? NO_SUBSCRIPTION, devPlan: readDevPlan() };
  }
  return state;
}

function setState(next: SubscriptionState) {
  state = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setSubscription(uid: string, subscription: Subscription) {
  write(STORAGE_KEY, JSON.stringify({ uid, subscription } satisfies Cache));
  setState({ ...ensureState(), subscription });
}

export function setDevPlan(devPlan: DevPlan) {
  if (!import.meta.env.DEV) return;
  write(DEV_KEY, devPlan);
  setState({ ...ensureState(), devPlan });
}

/** Acompanha a assinatura da conta. Chama `onReady` quando já se sabe o plano (ou não dá para saber). */
export function startSubscriptionSync(uid: string, onReady: () => void): () => void {
  const fb = getFirebase();
  if (!fb || !isPaywallEnabled()) {
    onReady();
    return () => {};
  }
  if (readCache()?.uid !== uid) {
    write(STORAGE_KEY, null);
    setState({ ...ensureState(), subscription: NO_SUBSCRIPTION });
  }

  let ready = false;
  const markReady = () => {
    if (ready) return;
    ready = true;
    onReady();
  };

  return onSnapshot(
    doc(fb.db, "subscriptions", uid),
    (snap) => {
      // Sem rede e sem o documento em cache: ainda não sabemos, fica o que estava guardado.
      if (snap.exists() || !snap.metadata.fromCache) {
        setSubscription(uid, normalizeSubscription(snap.data()));
      }
      markReady();
    },
    (error) => {
      console.error("[assinatura] falha ao ler", error);
      markReady();
    },
  );
}

export function useSubscription(): SubscriptionState {
  return useSyncExternalStore(subscribe, ensureState, () => SERVER_SNAPSHOT);
}
