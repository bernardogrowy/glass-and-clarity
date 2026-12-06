import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GoalsSection } from "@/components/GoalsSection";
import { createGoal, useProgressStore } from "@/lib/progress-store";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));

function Harness() {
  return <GoalsSection goals={useProgressStore().goals} onCreateGoal={() => {}} />;
}

const openMenu = () =>
  fireEvent.keyDown(screen.getByRole("button", { name: /Opções da meta/ }), { key: "Enter" });

describe("editar e excluir meta", () => {
  it("edita o objetivo e só exclui depois de confirmar", async () => {
    window.localStorage.clear();
    createGoal({
      objetivo: "Viajar",
      situacao: "",
      prazo: "2027-01-31",
      frequenciaPorSemana: 3,
      tempoDisponivel: 10,
      competencias: ["vocabulario"],
      confiancaAtual: 3,
    });
    render(<Harness />);

    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Editar" }));
    fireEvent.change(screen.getByDisplayValue("Viajar"), { target: { value: "Viajar sozinho" } });
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByRole("button", { name: "Avançar" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(screen.getByText("Viajar sozinho")).toBeTruthy();

    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Excluir" }));
    expect(screen.getByText("Excluir meta?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
    expect(screen.queryByText("Viajar sozinho")).toBeNull();
  });
});
