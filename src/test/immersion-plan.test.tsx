import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: ({ to, children, className }: { to: string; children: ReactNode; className?: string }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

import { DailyTasks } from "@/components/DailyTasks";
import { ImmersionPlanCard } from "@/components/ImmersionPlanCard";
import { chatCloudBinding } from "@/lib/chat-store";
import { planOffer, suggestPlan, weeklyGoal } from "@/lib/immersion-plan";
import {
  immersionCloudBinding,
  keepImmersionPlan,
  registerImmersion,
  setImmersionTarget,
} from "@/lib/immersion-store";
import {
  completeOnboarding,
  emptyAnswers,
  onboardingCloudBinding,
  type OnboardingAnswers,
} from "@/lib/onboarding-store";
import { profileCloudBinding, type Level } from "@/lib/profile-store";
import { streakCloudBinding } from "@/lib/streak-store";

// Sexta, 27/11/2026, meio-dia.
const NOW = new Date(2026, 10, 27, 12, 0);
/** Data daqui a `days` dias, no formato do prazo do questionário. */
const inDays = (days: number) => {
  const d = new Date(2026, 10, 27 + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const answers = (extra: Partial<OnboardingAnswers> = {}): OnboardingAnswers => ({
  ...emptyAnswers(),
  prazo: inDays(180),
  ...extra,
});

function setLevel(level: Level) {
  act(() => profileCloudBinding.replace({ ...profileCloudBinding.empty(), level }));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  window.localStorage.clear();
  act(() => {
    immersionCloudBinding.replace(immersionCloudBinding.empty());
    onboardingCloudBinding.replace(onboardingCloudBinding.empty());
    streakCloudBinding.replace(streakCloudBinding.empty());
    chatCloudBinding.replace(chatCloudBinding.empty());
    profileCloudBinding.replace(profileCloudBinding.empty());
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("plano de imersão sugerido", () => {
  const target = (level: Level, extra: Partial<OnboardingAnswers> = {}) => {
    const { sessions, minutes } = suggestPlan(answers(extra), level, NOW);
    return [sessions, minutes];
  };

  it("iniciante com 10 min e prazo distante: 1 de 10 min, 50 min na semana", () => {
    const plan = suggestPlan(answers({ motivos: ["viajar"], tempoDiario: 10 }), "A1", NOW);
    expect(plan).toMatchObject({ sessions: 1, minutes: 10 });
    expect(weeklyGoal(plan)).toBe(50);
    expect(plan.reason).toBe("Para pegar o ritmo no nível A1, sugiro 1 imersão de 10 min por dia.");
  });

  it("B2 com entrevista em 30 dias e 30 min: 3 de 10 min, 2h30 na semana", () => {
    const plan = suggestPlan(
      answers({ motivos: ["entrevistas"], prazo: inDays(30), tempoDiario: 30 }),
      "B2",
      NOW,
    );
    expect(plan).toMatchObject({ sessions: 3, minutes: 10 });
    expect(weeklyGoal(plan)).toBe(150);
    expect(plan.reason).toContain("Faltam 30 dias para o seu prazo");
  });

  it("nível e urgência definem a quantidade", () => {
    expect(target("A2", { tempoDiario: 30, prazo: inDays(60) })).toEqual([2, 15]);
    expect(target("A2", { tempoDiario: 30, prazo: inDays(61) })).toEqual([1, 30]);
    expect(target("B1", { tempoDiario: 30 })).toEqual([2, 15]);
    expect(target("C1", { tempoDiario: 15, motivos: ["prova"] })).toEqual([3, 5]);
    // Prazo que já passou não apressa ninguém.
    expect(target("B1", { tempoDiario: 30, prazo: inDays(-1) })).toEqual([2, 15]);
  });

  it("nunca pede mais tempo do que a pessoa disse ter", () => {
    const plan = suggestPlan(answers({ motivos: ["morar"], tempoDiario: 5 }), "C1", NOW);
    expect(plan).toMatchObject({ sessions: 1, minutes: 5 });
    expect(plan.reason).toContain("É o que cabe nos 5 min por dia");
    for (const tempoDiario of [5, 10, 15, 21, 30] as const) {
      const { sessions, minutes } = suggestPlan(
        answers({ tempoDiario, motivos: ["prova"] }),
        "B2",
        NOW,
      );
      expect(sessions * minutes).toBeLessThanOrEqual(tempoDiario);
    }
  });

  it("quem tem dificuldade com rotina começa com 1", () => {
    expect(target("C1", { tempoDiario: 30, motivos: ["prova"], dificuldades: ["rotina"] })).toEqual(
      [1, 30],
    );
  });
});

describe("revisão do plano a cada duas semanas", () => {
  // A1 com 10 min: meta de 50 min por semana. Semanas completas: 9–15 e 16–22 de novembro.
  const offer = () => planOffer(immersionCloudBinding.get(), answers(), "A1", new Date());
  const log = (day: number, minutos: number) =>
    act(() => {
      registerImmersion(
        { formato: "podcast", titulo: "Episódio", minutos },
        new Date(2026, 10, day, 12).getTime(),
      );
    });

  it("cumpriu as duas semanas: oferece aumentar", () => {
    log(9, 50);
    log(18, 60);
    expect(offer()).toEqual({ direction: "aumentar", next: { sessions: 2, minutes: 10 } });
  });

  it("bem abaixo nas duas: oferece diminuir", () => {
    log(9, 10);
    expect(offer()).toEqual({ direction: "diminuir", next: { sessions: 1, minutes: 5 } });
  });

  it("uma semana boa e outra não, ou quase na meta: não mexe", () => {
    log(9, 50);
    log(17, 10);
    expect(offer()).toBeNull();
    act(() => immersionCloudBinding.replace(immersionCloudBinding.empty()));
    log(9, 40);
    log(17, 45);
    expect(offer()).toBeNull();
  });

  it("quem começou há menos de duas semanas completas não é avaliado", () => {
    expect(offer()).toBeNull();
    log(11, 5);
    expect(offer()).toBeNull();
  });

  it("depois de responder, só volta a oferecer com duas novas semanas", () => {
    log(9, 50);
    log(18, 60);
    act(() => keepImmersionPlan());
    expect(offer()).toBeNull();
    // Três semanas depois (sem registros desde então), as semanas novas contam.
    vi.setSystemTime(new Date(2026, 11, 18, 12));
    expect(offer()?.direction).toBe("diminuir");
  });
});

describe("plano nas telas", () => {
  it("o card explica o plano e deixa ajustar ou voltar à sugestão", () => {
    act(() => completeOnboarding(answers({ nivel: "basico", tempoDiario: 10 })));
    setLevel("A2");
    render(<ImmersionPlanCard />);
    expect(screen.getByText("1 imersão de 10 min por dia")).toBeInTheDocument();
    expect(screen.getByText("Meta da semana: 50 min, em 5 dias")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Ajustar"));
    fireEvent.click(screen.getByLabelText("Aumentar imersões por dia"));
    expect(screen.getByText("2 imersões de 10 min por dia")).toBeInTheDocument();
    expect(screen.getByText("Plano ajustado por você.")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Voltar à sugestão do Hi"));
    expect(screen.getByText("1 imersão de 10 min por dia")).toBeInTheDocument();
  });

  it("aceitar a oferta muda o plano", () => {
    act(() => {
      completeOnboarding(answers({ nivel: "basico", tempoDiario: 10 }));
      for (const day of [9, 18]) {
        registerImmersion(
          { formato: "podcast", titulo: "Episódio", minutos: 60 },
          new Date(2026, 10, day, 12).getTime(),
        );
      }
    });
    render(<ImmersionPlanCard />);
    fireEvent.click(screen.getByRole("button", { name: "Aumentar" }));
    expect(immersionCloudBinding.get().plan.custom).toEqual({ sessions: 2, minutes: 10 });
    expect(screen.queryByRole("button", { name: "Manter assim" })).not.toBeInTheDocument();
  });

  it("no sino, mostra quantas imersões faltam até fechar o plano", () => {
    act(() => {
      completeOnboarding(answers({ formatos: ["podcast"] }));
      setImmersionTarget({ sessions: 3, minutes: 10 });
    });
    render(<DailyTasks />);
    expect(screen.getByText("0 de 3 hoje · Teve podcast em inglês hoje?")).toBeInTheDocument();
    const log = () =>
      act(() => {
        registerImmersion({ formato: "podcast", titulo: "Episódio", minutos: 10 });
      });
    log();
    expect(screen.getByText("1 de 3 hoje · 10 min registrados")).toBeInTheDocument();
    expect(screen.queryByText("Feito")).not.toBeInTheDocument();
    // Uma imersão já mantém a sequência, mesmo com o plano em aberto.
    expect(streakCloudBinding.get().current).toBe(1);
    log();
    log();
    expect(screen.getByText("Feito")).toBeInTheDocument();
  });
});
