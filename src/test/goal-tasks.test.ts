import { renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { addCard, createDeck, reviewCard } from "@/lib/flashcards-store";
import { useGoalTasks } from "@/lib/goal-tasks";
import { finishLesson, startLesson } from "@/lib/lesson-store";

const wrapper = ({ children }: { children: ReactNode }) => createElement("div", null, children);
const tasks = () => renderHook(() => useGoalTasks([]), { wrapper }).result.current;
const done = (id: string) => tasks().find((t) => t.id === id)?.done;

describe("tarefas do dia das metas", () => {
  it("só marcam quando a pessoa pratica de verdade", () => {
    window.localStorage.clear();
    const card = addCard(createDeck("Teste").id, { front: "gate", back: "portão" });
    expect(tasks().every((t) => !t.done)).toBe(true);

    reviewCard(card.id, "facil");
    expect(done("flashcards")).toBe(true);
    expect(done("trilha")).toBe(false);

    startLesson("entrevista");
    expect(done("trilha")).toBe(false);
    finishLesson();
    expect(done("trilha")).toBe(true);
  });
});
