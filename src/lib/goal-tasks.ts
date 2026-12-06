import { useDailyTasks } from "./daily-tasks";
import { useFlashcardsStore } from "./flashcards-store";
import { useLessonStore } from "./lesson-store";
import type { Competency, Goal } from "./progress-store";
import { dayKey } from "./streak-store";

export type GoalTask = {
  id: "trilha" | "flashcards" | "conversa" | "imersao";
  label: string;
  to: "/trilha" | "/baralhos" | "/pratica" | "/imersao";
  done: boolean;
};

const SPEAKING: Competency[] = ["conversacao", "pronuncia", "fluencia", "confianca", "situacoes"];

/**
 * As tarefas de hoje (até 3). Nada é marcado à mão nem guardado: cada uma é lida do que a pessoa
 * fez no app. O que acontece fora dele entra pelo registro de imersão.
 */
export function useGoalTasks(goals: Goal[], now: Date = new Date()): GoalTask[] {
  const lessons = useLessonStore();
  const { cards } = useFlashcardsStore();
  const daily = useDailyTasks(now);
  const today = dayKey(now);
  const isToday = (at: number | null | undefined) => !!at && dayKey(new Date(at)) === today;

  const tasks: GoalTask[] = [
    {
      id: "trilha",
      label: "Fazer uma atividade da trilha",
      to: "/trilha",
      done: isToday(lessons.lastFinishedAt),
    },
  ];
  if (cards.length > 0) {
    tasks.push({
      id: "flashcards",
      label: "Revisar os flashcards",
      to: "/baralhos",
      done: cards.some((c) => isToday(c.lastReviewedAt)),
    });
  }
  const wantsSpeaking = goals.some((g) => g.competencias.some((c) => SPEAKING.includes(c)));
  tasks.push(
    wantsSpeaking && !daily.missionLocked
      ? { id: "conversa", label: "Conversar com o Hi", to: "/pratica", done: daily.missionDone }
      : {
          id: "imersao",
          label: "Registrar uma imersão em inglês",
          to: "/imersao",
          done: daily.immersionCount > 0,
        },
  );
  return tasks;
}
