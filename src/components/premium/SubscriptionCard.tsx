import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { premiumButtonClass } from "@/components/premium/button-class";
import { PremiumBadge } from "@/components/premium/PremiumUi";
import { openBillingPortal } from "@/lib/checkout";
import { isPaywallEnabled } from "@/lib/premium-config";
import {
  isPremium,
  setDevPlan,
  useSubscription,
  type DevPlan,
  type Subscription,
} from "@/lib/subscription-store";
import { cn } from "@/lib/utils";

function planName({ status, interval }: Subscription) {
  if (status === "trialing") return "Teste grátis · ativo";
  if (interval === "year") return "Anual · ativo";
  if (interval === "month") return "Mensal · ativo";
  return "Assinatura ativa";
}

function periodText({ status, currentPeriodEnd, cancelAtPeriodEnd }: Subscription) {
  if (status === "past_due") return "Não conseguimos cobrar. Confira o seu pagamento.";
  if (currentPeriodEnd === null) return null;
  const date = new Date(currentPeriodEnd).toLocaleDateString("pt-BR");
  if (cancelAtPeriodEnd) return `Termina em ${date}`;
  return status === "trialing" ? `O teste termina em ${date}` : `Renova em ${date}`;
}

async function manage() {
  try {
    const result = await openBillingPortal();
    if (result.status === "redirect") window.location.assign(result.url);
    else if (result.status === "no-subscription") {
      toast("Seu acesso foi liberado pelo Hi: não há cobrança para gerenciar.");
    } else toast("A gestão da assinatura ainda não está disponível.");
  } catch (error) {
    console.error("[premium] falha ao abrir a assinatura", error);
    toast.error("Não consegui abrir a assinatura. Tente de novo.");
  }
}

const DEV_OPTIONS: { value: DevPlan; label: string }[] = [
  { value: "free", label: "Gratuito" },
  { value: "premium", label: "Premium" },
  { value: null, label: "Real" },
];

/** O plano no perfil. Some enquanto o bloqueio Premium está desligado. */
export function SubscriptionCard() {
  const state = useSubscription();
  if (!isPaywallEnabled()) return null;
  const premium = isPremium(state);
  // Plano fingido (desenvolvimento) não tem data nem intervalo reais.
  const subscription = state.devPlan ? null : state.subscription;
  const period = subscription && periodText(subscription);

  return (
    <section aria-label="Seu plano" className="mt-8">
      <h2 className="mb-4 font-display text-xl">Seu plano</h2>
      <div className="surface rounded-3xl p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="font-medium">
            {!premium ? "Grátis" : subscription ? planName(subscription) : "Assinatura ativa"}
          </p>
          {premium && <PremiumBadge />}
        </div>
        {premium ? (
          <>
            {period && <p className="mt-1 text-sm text-muted-foreground">{period}</p>}
            {subscription?.status === "trialing" && !subscription.cancelAtPeriodEnd && (
              <p className="mt-1 text-sm text-muted-foreground">
                Para continuar depois do teste, confira se há um cartão em Gerenciar assinatura.
              </p>
            )}
            <button
              type="button"
              className={cn(premiumButtonClass, "mt-4")}
              onClick={() => void manage()}
            >
              Gerenciar assinatura
            </button>
          </>
        ) : (
          <>
            <p className="mt-1 text-sm text-muted-foreground">
              No Premium: trilha completa, mentor, cursos extras e conversa com o Hi.
            </p>
            <Link to="/premium" className={cn(premiumButtonClass, "mt-4")}>
              Ver planos
            </Link>
          </>
        )}
      </div>

      {import.meta.env.DEV && (
        <div className="mt-5 rounded-2xl border-2 border-dashed border-foreground/25 p-3">
          <p className="text-xs text-muted-foreground">
            Simular plano (só aparece em desenvolvimento)
          </p>
          <div className="mt-2 flex gap-2">
            {DEV_OPTIONS.map(({ value, label }) => (
              <button
                key={label}
                type="button"
                aria-pressed={state.devPlan === value}
                onClick={() => setDevPlan(value)}
                className={cn(
                  "press h-10 flex-1 rounded-full text-sm font-medium",
                  state.devPlan === value ? "glass-dark" : "glass",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
