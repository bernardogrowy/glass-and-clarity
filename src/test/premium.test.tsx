import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// As telas usam Link/useNavigate do roteador; aqui interessa o conteúdo e para onde mandam.
const navigate = vi.fn();
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useNavigate: () => navigate,
  Link: ({ to, children, className }: { to: string; children: ReactNode; className?: string }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

// Na tabela de preços: sem animação de números, sem confete (o jsdom não desenha em canvas).
vi.mock("@number-flow/react", () => ({
  default: ({ value }: { value: number }) => <span>{value}</span>,
}));
vi.mock("canvas-confetti", () => ({ default: vi.fn() }));
const startCheckout = vi.fn(async (_interval: string) => ({ status: "unavailable" as const }));
vi.mock("@/lib/checkout", () => ({
  startCheckout: (interval: string) => startCheckout(interval),
  openBillingPortal: vi.fn(),
}));

import { getAccess } from "@/lib/access";
import { getHistorySince, immersionCloudBinding } from "@/lib/immersion-store";
import { lessonCloudBinding } from "@/lib/lesson-store";
import { isPaywallEnabled, yearlySavingsPercent } from "@/lib/premium-config";
import {
  NO_SUBSCRIPTION,
  isPaidSubscription,
  normalizeSubscription,
  setDevPlan,
  type SubscriptionState,
} from "@/lib/subscription-store";
import { COURSES, SECTIONS } from "@/lib/trail";
import { recordLessonResult, trailCloudBinding } from "@/lib/trail-store";
import { Route as LessonRoute } from "@/routes/licao/$id/index";
import { Route as PremiumRoute } from "@/routes/premium";
import { Route as TrailRoute } from "@/routes/trilha";

const FREE: SubscriptionState = { subscription: NO_SUBSCRIPTION, devPlan: null };
const PAID: SubscriptionState = {
  subscription: { ...NO_SUBSCRIPTION, status: "active" },
  devPlan: null,
};
const withUnits = SECTIONS.filter((s) => s.units.length > 0);
const [first, second] = withUnits[0]!.units;

beforeEach(() => {
  vi.stubEnv("VITE_PAYWALL", "on");
  window.localStorage.clear();
  navigate.mockClear();
  act(() => {
    setDevPlan(null);
    trailCloudBinding.replace(trailCloudBinding.empty());
    lessonCloudBinding.replace(lessonCloudBinding.empty());
    immersionCloudBinding.replace(immersionCloudBinding.empty());
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("assinatura", () => {
  it("status desconhecido ou documento vazio não libera nada", () => {
    expect(normalizeSubscription(undefined)).toEqual(NO_SUBSCRIPTION);
    expect(normalizeSubscription({ status: "unpaid" }).status).toBe("none");
    expect(isPaidSubscription(normalizeSubscription({ status: "canceled" }))).toBe(false);
  });

  it("vale enquanto ativa ou em teste, com alguns dias de folga depois do fim", () => {
    const end = 1_000_000_000_000;
    const sub = normalizeSubscription({ status: "trialing", currentPeriodEnd: end });
    const day = 24 * 60 * 60 * 1000;
    expect(isPaidSubscription(sub, end + day)).toBe(true);
    expect(isPaidSubscription(sub, end + 4 * day)).toBe(false);
  });
});

describe("regras de acesso", () => {
  it("no grátis, só a primeira unidade de cada nível abre; cursos são Premium", () => {
    const access = getAccess(FREE);
    for (const section of withUnits) {
      expect(access.isUnitLocked(section.units[0]!)).toBe(false);
      expect(access.isUnitLocked(section.units[1]!)).toBe(true);
    }
    expect(access.isUnitLocked(COURSES[0]!.units[0]!)).toBe(true);
    expect(access.isFeatureLocked("mentor")).toBe(true);
    expect(access.isLessonLocked(second!.activities[0]!.lessonId)).toBe(true);
    expect(access.isLessonLocked("id-que-nao-existe")).toBe(false);
  });

  it("quem assina tem tudo", () => {
    const access = getAccess(PAID);
    expect(access.isUnitLocked(second!)).toBe(false);
    expect(access.isFeatureLocked("pratica")).toBe(false);
  });

  it("com o bloqueio desligado ninguém é barrado", () => {
    vi.stubEnv("VITE_PAYWALL", "off");
    expect(isPaywallEnabled()).toBe(false);
    expect(getAccess(FREE).isUnitLocked(second!)).toBe(false);
  });

  it("por padrão fica desligado fora do vite dev", () => {
    vi.stubEnv("VITE_PAYWALL", "");
    expect(isPaywallEnabled()).toBe(false);
  });
});

describe("lição Premium pela URL", () => {
  const lessonId = second!.activities[0]!.lessonId;
  const open = () => {
    vi.spyOn(LessonRoute, "useParams").mockReturnValue({ id: lessonId } as never);
    const Component = LessonRoute.options.component!;
    render(<Component />);
  };

  it("manda para /premium e não inicia a lição", () => {
    open();
    expect(navigate).toHaveBeenCalledWith({ to: "/premium", replace: true });
    expect(lessonCloudBinding.get().session).toBeNull();
  });

  it("com Premium a lição começa", () => {
    act(() => setDevPlan("premium"));
    open();
    expect(navigate).not.toHaveBeenCalledWith({ to: "/premium", replace: true });
    expect(lessonCloudBinding.get().session?.lessonId).toBe(lessonId);
  });
});

describe("trilha no plano grátis", () => {
  it("depois da unidade 1, a unidade 2 oferece o Premium em vez de abrir", () => {
    act(() => {
      for (const activity of first!.activities) recordLessonResult(activity.id, 100);
    });
    const Trilha = TrailRoute.options.component!;
    render(<Trilha />);

    expect(screen.getByText(`Destrave a unidade ${second!.number}`)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver planos" })).toHaveAttribute("href", "/premium");
  });

  it("na unidade 1, a próxima aparece como Premium e abre a folha", async () => {
    const Trilha = TrailRoute.options.component!;
    render(<Trilha />);

    fireEvent.click(screen.getByText(`Unidade ${second!.number} · Premium`));
    expect(await screen.findByText("Agora não")).toBeInTheDocument();
  });
});

describe("tabela de preços", () => {
  beforeEach(() => {
    startCheckout.mockClear();
    // O framer-motion e o Radix usam observadores que o jsdom não tem.
    class Observer {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal("IntersectionObserver", Observer);
    vi.stubGlobal("ResizeObserver", Observer);
    vi.spyOn(PremiumRoute, "useSearch").mockReturnValue({} as never);
  });
  afterEach(() => vi.unstubAllGlobals());

  const open = () => {
    const Premium = PremiumRoute.options.component!;
    render(<Premium />);
  };

  it("abre no anual, com o teste grátis e a economia calculada dos preços", () => {
    open();
    expect(yearlySavingsPercent()).toBe(16);
    expect(screen.getByText("(economize 16%)")).toBeInTheDocument();
    expect(screen.getByText("199.99")).toBeInTheDocument();
    expect(screen.getByText(/equivale a R\$\s16,67 por mês/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Começar 7 dias grátis" }));
    expect(startCheckout).toHaveBeenCalledWith("year");
  });

  it("trocando para o mensal, mostra R$ 19,99 e assina o plano mensal", () => {
    open();
    fireEvent.click(screen.getByRole("switch", { name: /Cobrança anual/ }));
    expect(screen.getByText("19.99")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Assinar mensal" }));
    expect(startCheckout).toHaveBeenCalledWith("month");
  });

  it("quem já é Premium não vê a tabela", () => {
    act(() => setDevPlan("premium"));
    open();
    expect(screen.getByText("Você já é Premium")).toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });
});

describe("histórico de imersão", () => {
  it("separa os últimos 7 dias sem apagar o resto", () => {
    const entry = (id: string, dia: string) => ({
      id,
      dia,
      createdAt: 0,
      formato: "serie" as const,
      titulo: id,
      minutos: 10,
    });
    const state = {
      ...immersionCloudBinding.empty(),
      entries: [entry("velha", "2026-11-22"), entry("limite", "2026-11-23")],
    };
    const recent = getHistorySince(state, new Date(2026, 10, 29), 7);
    expect(recent.entries.map((e) => e.id)).toEqual(["limite"]);
    expect(state.entries).toHaveLength(2);
  });
});
