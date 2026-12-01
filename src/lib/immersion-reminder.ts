import { checkQuestion } from "./immersion";
import type { ImmersionState } from "./immersion-store";
import type { OnboardingAnswers } from "./onboarding-store";
import type { DueNotification } from "./smart-notifications";
import { dayKey } from "./streak-store";

/** Como notificação do sistema, o lembrete vale até 3h depois; depois disso só fica na caixa. */
const PUSH_UNTIL_MS = 3 * 3_600_000;

/**
 * Lembrete diário de imersão: no horário escolhido, só se nada foi registrado no dia. O texto sai
 * dos formatos que a pessoa gosta, sem cobrança. Função pura (recebe `now`).
 */
export function computeImmersionReminder(
  immersion: ImmersionState,
  answers: Pick<OnboardingAnswers, "formatos" | "tempoDiario">,
  now: Date,
  alreadySent: ReadonlySet<string>,
): DueNotification | null {
  const { enabled, time, since } = immersion.reminder;
  if (!enabled) return null;
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes).getTime();
  const elapsed = now.getTime() - at;
  if (elapsed < 0 || at < since) return null;
  const today = dayKey(now);
  if (immersion.entries.some((e) => e.dia === today)) return null;
  // O horário entra na chave: quem muda o horário recebe o aviso no novo.
  const id = `imersao:${today}:${time}`;
  if (alreadySent.has(id)) return null;
  return {
    id,
    kind: "imersao",
    title: "Sua imersão de hoje",
    body: `${checkQuestion(answers.formatos)} Registre em menos de 1 minuto.`,
    at,
    slotId: "imersao",
    date: today,
    time,
    minutes: answers.tempoDiario,
    focus: null,
    push: elapsed <= PUSH_UNTIL_MS,
    url: "/imersao",
  };
}
