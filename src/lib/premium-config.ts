/**
 * Regras do que é grátis e do que é Premium. É o único lugar para mudar essa divisão: a checagem
 * fica em `access.ts` e as telas só perguntam a ela.
 */
export type PremiumFeature = "trilha" | "cursos" | "mentor" | "pratica" | "imersao";

/** Quantas unidades do começo de cada nível da trilha são grátis (cursos extras são todos Premium). */
export const FREE_UNITS_PER_LEVEL = 1;

/** No plano grátis, o histórico de imersão mostra só os últimos dias (hoje incluído). */
export const FREE_HISTORY_DAYS = 7;

/** Telas inteiras que são Premium: quem não assina vê a tela de bloqueio no lugar delas. */
export const PREMIUM_ROUTES: Record<string, PremiumFeature> = {
  "/pratica": "pratica",
  "/plano": "mentor",
  "/cursos": "cursos",
};

export const FEATURE_INFO: Record<PremiumFeature, { title: string; description: string }> = {
  trilha: {
    title: "Trilha completa A1 a C1",
    description:
      "A primeira unidade de cada nível é grátis. Com o Premium você continua de onde parou.",
  },
  cursos: {
    title: "Cursos extras",
    description: "Vida cotidiana, viagem, tecnologia e mais, em trilhas paralelas à principal.",
  },
  mentor: {
    title: "Mentor e plano de estudo",
    description: "Escreva seu contrato de estudo e receba lembretes ligados ao seu objetivo.",
  },
  pratica: {
    title: "Prática de conversa",
    description: "Converse com o Hi em situações da sua vida real, no seu nível.",
  },
  imersao: {
    title: "Histórico completo e plano de imersão",
    description: "Veja todas as suas sessões e receba um plano que acompanha o seu ritmo.",
  },
};

/**
 * Preços em reais mostrados na tela. O valor cobrado de verdade é o do Stripe; mantenha os dois
 * iguais.
 */
export const PRICING = { trialDays: 7, month: 19.99, year: 199.99 };

export function formatPrice(value: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

/** Quanto o plano anual sai mais barato que 12 mensalidades (arredondado para baixo). */
export function yearlySavingsPercent(): number {
  return Math.floor((1 - PRICING.year / (PRICING.month * 12)) * 100);
}

/**
 * O bloqueio Premium está ligado? Por padrão vale só no `vite dev`: o site publicado (e os testes)
 * seguem com tudo liberado até o pagamento estar no ar (`server/billing/README.md`). Para forçar,
 * defina `VITE_PAYWALL=on` ou `off`.
 */
export function isPaywallEnabled(): boolean {
  const flag = import.meta.env.VITE_PAYWALL;
  if (flag === "on") return true;
  if (flag === "off") return false;
  return import.meta.env.MODE === "development";
}
