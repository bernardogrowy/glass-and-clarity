import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Check, LoaderCircle, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { premiumButtonClass } from "@/components/premium/button-class";
import { Pricing, type PricingPlan } from "@/components/ui/pricing";
import { useAccess } from "@/lib/access";
import { startCheckout } from "@/lib/checkout";
import {
  FREE_HISTORY_DAYS,
  PRICING,
  formatPrice,
  isPaywallEnabled,
  yearlySavingsPercent,
} from "@/lib/premium-config";
import { useSubscription } from "@/lib/subscription-store";
import { COURSES, UNITS } from "@/lib/trail";

/** Como a pessoa voltou da tela de pagamento do Stripe. */
type CheckoutReturn = "sucesso" | "cancelado";

export const Route = createFileRoute("/premium")({
  validateSearch: (search: Record<string, unknown>): { checkout?: CheckoutReturn } =>
    search["checkout"] === "sucesso" || search["checkout"] === "cancelado"
      ? { checkout: search["checkout"] }
      : {},
  head: () => ({
    meta: [
      { title: "Planos — Hi" },
      {
        name: "description",
        content: "Trilha completa A1 a C1, mentor, plano de estudo, cursos extras e conversa.",
      },
    ],
  }),
  component: Premium,
});

function Premium() {
  const navigate = useNavigate();
  const access = useAccess();
  const { checkout } = Route.useSearch();
  const { subscription } = useSubscription();
  const [isMonthly, setIsMonthly] = useState(false);
  const [loading, setLoading] = useState(false);
  // Com o bloqueio desligado ninguém é "assinante": mostra a oferta normalmente.
  const subscribed = isPaywallEnabled() && access.full;
  // Pagou, mas o aviso do Stripe ainda não chegou: a tela muda sozinha quando chegar.
  const confirming = checkout === "sucesso" && isPaywallEnabled() && !subscribed;
  // O teste grátis é só para a primeira assinatura (quem decide de verdade é o servidor).
  const trial = PRICING.trialDays > 0 && subscription.status === "none";

  useEffect(() => {
    if (checkout !== "cancelado") return;
    toast("Pagamento cancelado. Nada foi cobrado.", { id: "checkout-cancelado" });
  }, [checkout]);

  const close = () => {
    // Voltando do Stripe, "voltar" levaria de novo à tela de pagamento.
    if (!checkout && window.history.length > 1) window.history.back();
    else void navigate({ to: "/" });
  };

  const subscribe = async () => {
    setLoading(true);
    try {
      const result = await startCheckout(isMonthly ? "month" : "year");
      if (result.status === "redirect") window.location.assign(result.url);
      else if (result.status === "no-subscription") {
        toast("Sua assinatura já está ativa.");
      } else toast("O pagamento ainda não está disponível. Em breve!");
    } catch (error) {
      console.error("[premium] falha ao abrir o pagamento", error);
      toast.error("Não consegui abrir o pagamento. Tente de novo.");
    } finally {
      setLoading(false);
    }
  };

  const monthlyEquivalent = formatPrice(PRICING.year / 12);
  const plans: PricingPlan[] = [
    {
      name: "Grátis",
      price: 0,
      yearlyPrice: 0,
      // De graça não tem período.
      period: "",
      yearlyPeriod: "",
      note: "sem cartão",
      yearlyNote: "sem cartão",
      features: [
        "Teste de nível",
        "Primeira unidade de cada nível",
        "Sequência de dias e check diário de imersão",
        "Revisão do dia, baralhos e dicionário",
        `Histórico de imersão dos últimos ${FREE_HISTORY_DAYS} dias`,
      ],
      description: "Para conhecer o método antes de assinar.",
      buttonText: "Continuar no grátis",
      onSelect: close,
      isPopular: false,
    },
    {
      name: "Premium",
      price: PRICING.month,
      yearlyPrice: PRICING.year,
      period: "por mês",
      yearlyPeriod: "por ano",
      note: "cobrado todo mês",
      yearlyNote: trial
        ? `${PRICING.trialDays} dias grátis · equivale a ${monthlyEquivalent} por mês`
        : `equivale a ${monthlyEquivalent} por mês`,
      features: [
        "Tudo do plano grátis",
        `Trilha completa A1 a C1 (${UNITS.length} unidades)`,
        `${COURSES.length} cursos extras`,
        "Prática de conversa com o Hi",
        "Mentor, contrato de estudo e lembretes",
        "Histórico completo e plano de imersão",
      ],
      description:
        !isMonthly && trial
          ? "Cancele quando quiser. Você só paga depois do período de teste."
          : "Cancele quando quiser.",
      buttonText: isMonthly
        ? "Assinar mensal"
        : trial
          ? `Começar ${PRICING.trialDays} dias grátis`
          : "Assinar anual",
      onSelect: () => void subscribe(),
      disabled: loading,
      isPopular: true,
    },
  ];

  return (
    <main className="mx-auto min-h-screen max-w-md px-5 pb-12 pt-6 md:max-w-3xl">
      <header className="flex items-center justify-between">
        <span className="font-display text-2xl">Hi.</span>
        <button
          type="button"
          onClick={close}
          aria-label="Fechar"
          className="glass press grid h-11 w-11 place-items-center rounded-full"
        >
          <X className="h-5 w-5" />
        </button>
      </header>

      {subscribed || confirming ? (
        <section className="surface mx-auto mt-16 max-w-md rounded-3xl p-8 text-center">
          <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-mint">
            {subscribed ? (
              <Check aria-hidden="true" className="h-7 w-7" strokeWidth={2.5} />
            ) : (
              <LoaderCircle aria-hidden="true" className="h-7 w-7 motion-safe:animate-spin" />
            )}
          </span>
          <div role="status">
            <h1 className="mt-5 font-display text-3xl leading-tight">
              {subscribed ? "Você já é Premium" : "Tudo certo!"}
            </h1>
            <p className="mt-2 text-muted-foreground">
              {subscribed
                ? "Tudo liberado. Bons estudos!"
                : "Estamos liberando o seu Premium. Leva alguns segundos; se demorar, feche e abra o app de novo."}
            </p>
          </div>
          {subscribed && (
            <Link to="/" className={`${premiumButtonClass} mt-6`}>
              Continuar
            </Link>
          )}
        </section>
      ) : (
        <div className="mt-8">
          <Pricing
            plans={plans}
            title="Escolha seu plano"
            description="Comece de graça e assine quando quiser ir além."
            isMonthly={isMonthly}
            onMonthlyChange={setIsMonthly}
            savingsLabel={`economize ${yearlySavingsPercent()}%`}
          />
        </div>
      )}
    </main>
  );
}
