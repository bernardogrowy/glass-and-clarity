import { useAccess } from "./access";
import { weekDayKeys } from "./immersion";
import { useImmersionStore, type ImmersionState, type ImmersionTarget } from "./immersion-store";
import { useOnboardingStore, type Motivo, type OnboardingAnswers } from "./onboarding-store";
import { useProfileStore, type Level } from "./profile-store";
import { dayKey } from "./streak-store";

/**
 * Plano de imersão: quantas por dia e de quantos minutos, a partir das respostas do questionário.
 * É sempre uma sugestão — a pessoa pode ajustar, e uma imersão no dia já mantém a sequência.
 */
export const MAX_SESSIONS = 3;
export const MIN_SESSION_MINUTES = 5;
export const MAX_SESSION_MINUTES = 30;
/** A meta semanal conta 5 dias: sobram 2 de folga. */
export const PLAN_DAYS_PER_WEEK = 5;
/** Prazo "curto": falta isso ou menos. */
export const SHORT_DEADLINE_DAYS = 60;
/** Abaixo disso da meta, nas duas últimas semanas, o app oferece diminuir. */
const STRUGGLING_RATIO = 0.7;

type PlanAnswers = Pick<
  OnboardingAnswers,
  "motivos" | "primeiroObjetivo" | "prazo" | "dificuldades" | "tempoDiario"
>;

export type PlanSuggestion = ImmersionTarget & { reason: string };

const DEMANDING_REASONS: Partial<Record<Motivo, string>> = {
  prova: "Você tem uma prova pela frente",
  entrevistas: "Você quer se preparar para entrevistas",
  morar: "Você quer morar fora",
};

/** Dias de hoje até o prazo (`yyyy-mm-dd`); `null` sem prazo ou se ele já passou. */
function daysLeft(prazo: string, now: Date): number | null {
  const [y, m, d] = prazo.split("-").map(Number);
  if (!y || !m || !d) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((new Date(y, m - 1, d).getTime() - today.getTime()) / 86_400_000);
  return days >= 0 ? days : null;
}

export function describeTarget({ sessions, minutes }: ImmersionTarget): string {
  return `${sessions} ${sessions === 1 ? "imersão" : "imersões"} de ${minutes} min por dia`;
}

export function weeklyGoal({ sessions, minutes }: ImmersionTarget): number {
  return sessions * minutes * PLAN_DAYS_PER_WEEK;
}

export function suggestPlan(answers: PlanAnswers, level: Level, now: Date): PlanSuggestion {
  const beginner = level === "A1" || level === "A2";
  const left = daysLeft(answers.prazo, now);
  const shortDeadline = left !== null && left <= SHORT_DEADLINE_DAYS;
  const demanding =
    answers.motivos.map((m) => DEMANDING_REASONS[m]).find(Boolean) ??
    (answers.primeiroObjetivo === "entrevista" ? DEMANDING_REASONS.entrevistas : undefined);
  const hardRoutine = answers.dificuldades.includes("rotina");

  const base = beginner ? 1 : 2;
  const wanted = hardRoutine ? 1 : shortDeadline || demanding ? base + 1 : base;
  // O total do dia nunca passa do tempo que a pessoa disse ter.
  const fits = Math.max(1, Math.floor(answers.tempoDiario / MIN_SESSION_MINUTES));
  const sessions = Math.min(wanted, fits, MAX_SESSIONS);
  const share = Math.floor(answers.tempoDiario / sessions / MIN_SESSION_MINUTES);
  const minutes = Math.min(
    MAX_SESSION_MINUTES,
    Math.max(MIN_SESSION_MINUTES, share * MIN_SESSION_MINUTES),
  );

  const why = hardRoutine
    ? "Como manter a rotina é um desafio para você, sugiro começar leve:"
    : shortDeadline
      ? `${left === 0 ? "Seu prazo é hoje" : `${left === 1 ? "Falta 1 dia" : `Faltam ${left} dias`} para o seu prazo`}, então sugiro`
      : demanding
        ? `${demanding}, então sugiro`
        : beginner
          ? `Para pegar o ritmo no nível ${level}, sugiro`
          : `Para o seu nível ${level}, sugiro`;
  const limit =
    sessions < wanted
      ? ` É o que cabe nos ${answers.tempoDiario} min por dia que você informou.`
      : "";
  return {
    sessions,
    minutes,
    reason: `${why} ${describeTarget({ sessions, minutes })}.${limit}`,
  };
}

/** O plano em vigor: o ajustado pela pessoa ou, sem ajuste, a sugestão. */
export function activePlan(
  state: ImmersionState,
  answers: PlanAnswers,
  level: Level,
  now: Date,
): PlanSuggestion & { custom: boolean } {
  const { custom } = state.plan;
  if (custom) return { ...custom, reason: "Plano ajustado por você.", custom: true };
  return { ...suggestPlan(answers, level, now), custom: false };
}

export type PlanOffer = { direction: "aumentar" | "diminuir"; next: ImmersionTarget };

function step(plan: ImmersionTarget, up: boolean): ImmersionTarget | null {
  const { sessions, minutes } = plan;
  if (up) {
    if (sessions < MAX_SESSIONS) return { sessions: sessions + 1, minutes };
    if (minutes < MAX_SESSION_MINUTES) return { sessions, minutes: minutes + MIN_SESSION_MINUTES };
    return null;
  }
  if (sessions > 1) return { sessions: sessions - 1, minutes };
  if (minutes > MIN_SESSION_MINUTES) return { sessions, minutes: minutes - MIN_SESSION_MINUTES };
  return null;
}

/**
 * Olha as duas últimas semanas completas (segunda a domingo): meta cumprida nas duas → oferece
 * aumentar; bem abaixo nas duas → oferece diminuir. Só vale para semanas inteiras desde o primeiro
 * registro e desde a última vez que a pessoa mexeu no plano ou respondeu a uma oferta.
 */
export function planOffer(
  state: ImmersionState,
  answers: PlanAnswers,
  level: Level,
  now: Date,
): PlanOffer | null {
  if (state.entries.length === 0) return null;
  const firstEntry = Math.min(...state.entries.map((e) => e.createdAt));
  const start = dayKey(new Date(Math.max(firstEntry, state.plan.reviewedAt)));
  const sinceMonday = (now.getDay() + 6) % 7;

  const ratios: number[] = [];
  for (const weeksAgo of [2, 1]) {
    const monday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - sinceMonday - weeksAgo * 7,
    );
    if (start > dayKey(monday)) return null;
    const days = new Set(weekDayKeys(monday));
    const done = state.entries.reduce((sum, e) => (days.has(e.dia) ? sum + e.minutos : sum), 0);
    // A meta é a que valia naquela semana (a sugestão muda quando o prazo se aproxima).
    ratios.push(done / weeklyGoal(activePlan(state, answers, level, monday)));
  }

  const up = ratios.every((r) => r >= 1);
  if (!up && !ratios.every((r) => r < STRUGGLING_RATIO)) return null;
  const next = step(activePlan(state, answers, level, now), up);
  return next ? { direction: up ? "aumentar" : "diminuir", next } : null;
}

export function useImmersionPlan(now: Date = new Date()) {
  const state = useImmersionStore();
  const { answers } = useOnboardingStore();
  const { level } = useProfileStore();
  const locked = useAccess().isFeatureLocked("imersao");
  const plan = activePlan(state, answers, level, now);
  // No grátis não há plano: a meta do dia é uma imersão.
  if (locked) return { plan: { ...plan, sessions: 1, custom: false }, offer: null };
  return { plan, offer: planOffer(state, answers, level, now) };
}
