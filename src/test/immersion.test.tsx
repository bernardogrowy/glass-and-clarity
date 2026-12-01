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

vi.mock("@/lib/dictionary", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/dictionary")>()),
  lookupWord: vi.fn(),
}));

import { DailyTasks } from "@/components/DailyTasks";
import { ImmersionHistoryLink } from "@/components/ImmersionHistoryLink";
import { chatCloudBinding, saveConversation } from "@/lib/chat-store";
import { NewWordForm } from "@/components/NewWordForm";
import { CLOUD_BINDINGS } from "@/lib/cloud-bindings";
import { flashcardsCloudBinding } from "@/lib/flashcards-store";
import { checkQuestion, formatMinutes, placeholderFor, splitFormats } from "@/lib/immersion";
import {
  immersionCloudBinding,
  registerImmersion,
  saveImmersionWord,
  updateImmersionReminder,
} from "@/lib/immersion-store";
import { ImmersionReminderCard } from "@/components/ImmersionReminderCard";
import { computeImmersionReminder } from "@/lib/immersion-reminder";
import { lookupWord } from "@/lib/dictionary";
import {
  completeOnboarding,
  emptyAnswers,
  onboardingCloudBinding,
  type OnboardingAnswers,
} from "@/lib/onboarding-store";
import { getStudyDates, registerActivity, streakCloudBinding } from "@/lib/streak-store";
import { computeDueNotifications } from "@/lib/smart-notifications";
import { emptyPlan, type Weekday } from "@/lib/study-plan-store";
import { Route } from "@/routes/imersao";
import { Route as SessionsRoute } from "@/routes/sessoes";

function renderPage() {
  const Page = Route.options.component!;
  return render(<Page />);
}

function answered(extra: Partial<OnboardingAnswers>) {
  act(() => completeOnboarding({ ...emptyAnswers(), nivel: "basico", ...extra }));
}

beforeEach(() => {
  window.localStorage.clear();
  act(() => {
    immersionCloudBinding.replace(immersionCloudBinding.empty());
    flashcardsCloudBinding.replace(flashcardsCloudBinding.empty());
    chatCloudBinding.replace(chatCloudBinding.empty());
    onboardingCloudBinding.replace(onboardingCloudBinding.empty());
    streakCloudBinding.replace(streakCloudBinding.empty());
  });
});
afterEach(cleanup);

describe("imersão: textos a partir das respostas", () => {
  it("mostra de cara só o que a pessoa gosta; o resto fica em 'outros'", () => {
    expect(splitFormats(["musica", "serie"])).toEqual({
      main: ["serie", "musica"],
      others: ["podcast", "video", "leitura"],
    });
    expect(splitFormats([]).main).toHaveLength(5);
  });

  it("monta a pergunta do dia e o exemplo com o assunto de interesse", () => {
    expect(checkQuestion(["musica", "serie"])).toBe("Teve série ou música em inglês hoje?");
    expect(checkQuestion([])).toBe("O que você consumiu em inglês hoje?");
    expect(placeholderFor("podcast", ["musica", "esportes"])).toBe(
      "Ex.: um podcast sobre esportes",
    );
    expect(placeholderFor("musica", ["esportes"])).toBe("Música, artista ou playlist");
  });

  it("formata minutos", () => {
    expect([45, 60, 130].map(formatMinutes)).toEqual(["45 min", "1h", "2h10"]);
  });
});

describe("imersão: registro", () => {
  it("salva a sessão e marca o dia na sequência", () => {
    act(() => {
      registerImmersion({ formato: "podcast", titulo: "  Rotina  ", minutos: 500 });
    });
    expect(immersionCloudBinding.get().entries).toMatchObject([
      { formato: "podcast", titulo: "Rotina", minutos: 180 },
    ]);
    expect(streakCloudBinding.get().current).toBe(1);
  });

  it("sem dizer o que foi, não registra nem conta na sequência", () => {
    expect(registerImmersion({ formato: "musica", titulo: "   ", minutos: 10 })).toBeNull();
    expect(immersionCloudBinding.get().entries).toEqual([]);
    expect(streakCloudBinding.get().current).toBe(0);
  });

  it("é sincronizado com a conta", () => {
    expect(CLOUD_BINDINGS.map((b) => b.field)).toContain("immersion");
  });
});

describe("imersão e contrato de estudo", () => {
  /** Contrato com um bloco hoje, meia hora depois de `now`. */
  function planAround(now: Date) {
    const block = new Date(now.getTime() + 5 * 60_000);
    const time = `${String(block.getHours()).padStart(2, "0")}:${String(block.getMinutes()).padStart(2, "0")}`;
    return {
      ...emptyPlan(),
      signed: true,
      signedAt: now.getTime() - 60_000,
      slots: [{ id: "hoje", weekday: now.getDay() as Weekday, time, minutes: 20 }],
      notifications: { enabled: true, leadMinutes: 10 },
    };
  }
  const reminders = (now: Date) =>
    computeDueNotifications(
      planAround(now),
      getStudyDates(streakCloudBinding.get()),
      now,
      new Set(),
    ).map((n) => n.kind);

  beforeEach(() => {
    // Meio-dia fixo: o bloco do teste nunca cai no dia seguinte.
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 27, 12, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("registrar imersão mantém a sequência, mas não cancela o lembrete do bloco", () => {
    act(() => {
      registerImmersion({ formato: "podcast", titulo: "Rotina", minutos: 5 });
    });
    expect(streakCloudBinding.get().current).toBe(1);
    expect(getStudyDates(streakCloudBinding.get())).toEqual([]);
    expect(reminders(new Date())).toEqual(["lembrete"]);
  });

  it("estudar depois da imersão, no mesmo dia, cumpre o bloco", () => {
    act(() => {
      registerImmersion({ formato: "podcast", titulo: "Rotina", minutos: 5 });
      registerActivity();
    });
    expect(streakCloudBinding.get().current).toBe(1);
    expect(reminders(new Date())).toEqual([]);
  });

  it("a imersão depois do estudo não desfaz o que foi estudado", () => {
    act(() => {
      registerActivity();
      registerImmersion({ formato: "podcast", titulo: "Rotina", minutos: 5 });
    });
    expect(getStudyDates(streakCloudBinding.get())).toEqual(["2026-11-27"]);
  });
});

describe("tela de registrar imersão", () => {
  it("pergunta conforme o gosto da pessoa e conclui o registro", () => {
    answered({ formatos: ["musica", "serie"], tempoDiario: 21 });
    renderPage();

    expect(screen.getByText("Qual série ou filme você assistiu?")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Podcast" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Música" }));
    expect(screen.getByText("Qual música ou artista você ouviu?")).toBeInTheDocument();

    const submit = screen.getByRole("button", { name: "Registrar imersão" });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Playlist de viagem" } });
    fireEvent.click(screen.getByRole("button", { name: "Mais 5 minutos" }));
    fireEvent.click(submit);

    expect(screen.getByText("Mais um passo na sua base")).toBeInTheDocument();
    expect(screen.getByText("1 dia seguido")).toBeInTheDocument();
    expect(immersionCloudBinding.get().entries).toMatchObject([
      { formato: "musica", titulo: "Playlist de viagem", minutos: 25 },
    ]);

    fireEvent.click(screen.getByText("Registrar outra"));
    expect(screen.getByText("Sessões anteriores")).toBeInTheDocument();
    expect(screen.getByText("Música · Playlist de viagem")).toBeInTheDocument();
  });

  it("'Outro formato' libera os demais", () => {
    answered({ formatos: ["musica"] });
    renderPage();
    fireEvent.click(screen.getByText("Outro formato"));
    fireEvent.click(screen.getByRole("button", { name: "Podcast" }));
    expect(screen.getByText("Qual podcast você ouviu?")).toBeInTheDocument();
  });

  it("conta antiga, sem a resposta de formatos, é perguntada uma vez", () => {
    answered({ formatos: [], assuntos: ["filmes"] });
    renderPage();
    expect(screen.getByRole("button", { name: "Séries e filmes" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Leitura" }));
    fireEvent.click(screen.getByText("Salvar e continuar"));
    expect(onboardingCloudBinding.get().answers.formatos).toEqual(["serie", "leitura"]);
    expect(screen.getByText("O que você consumiu?")).toBeInTheDocument();
  });
});

describe("tela de sessões anteriores", () => {
  function renderSessions() {
    const Page = SessionsRoute.options.component!;
    return render(<Page />);
  }

  it("sem registros explica o que aparece ali", () => {
    renderSessions();
    expect(screen.getByText(/Nada registrado ainda/)).toBeInTheDocument();
  });

  it("lista da mais recente para a mais antiga e soma só a semana atual", () => {
    const lastMonth = Date.now() - 30 * 86_400_000;
    act(() => {
      registerImmersion({ formato: "leitura", titulo: "Artigo antigo", minutos: 40 }, lastMonth);
      registerImmersion({ formato: "musica", titulo: "Playlist", minutos: 15 });
      registerImmersion({ formato: "serie", titulo: "Episódio", minutos: 20 });
    });
    renderSessions();

    expect(screen.getAllByRole("listitem").map((li) => li.querySelector("p")!.textContent)).toEqual(
      ["Série ou filme · Episódio", "Música · Playlist", "Leitura · Artigo antigo"],
    );
    expect(screen.getByText("35 min")).toBeInTheDocument();
    expect(screen.getByText("palavras salvas").previousSibling).toHaveTextContent("0");
    expect(screen.queryByText("Mostrar mais")).not.toBeInTheDocument();
  });

  it("carrega as sessões em blocos de 30", () => {
    act(() => {
      for (let i = 0; i < 31; i++) {
        registerImmersion({ formato: "podcast", titulo: `Episódio ${i}`, minutos: 5 });
      }
    });
    renderSessions();
    expect(screen.getAllByRole("listitem")).toHaveLength(30);
    fireEvent.click(screen.getByText("Mostrar mais"));
    expect(screen.getAllByRole("listitem")).toHaveLength(31);
  });
});

describe("palavra nova nos flashcards", () => {
  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const askButton = () => screen.getByRole("button", { name: "Traduzir" });
  const saveButton = () => screen.getByRole("button", { name: "Salvar nos flashcards" });

  function register() {
    let id = "";
    act(() => {
      id = registerImmersion({ formato: "podcast", titulo: "Rotina", minutos: 10 })!.id;
    });
    return id;
  }

  const stretched = [
    { word: "stretched", translations: ["esticado"] },
    { word: "stretch", translations: ["esticar", "alongar-se"] },
  ];

  it("a pessoa toca na tradução, salva no baralho da imersão e anota na sessão", async () => {
    vi.mocked(lookupWord).mockResolvedValue(stretched);
    const id = register();
    render(<NewWordForm sessionId={id} />);

    expect(screen.getByText("Podcast · Rotina")).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    type("Palavra ou expressão em inglês", "Stretched");
    await act(async () => {
      fireEvent.click(askButton());
    });
    // Nada é escolhido pela pessoa: só depois do toque dá para salvar.
    expect(screen.getByText("stretch")).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "alongar-se" }));
    expect(screen.getByLabelText("Tradução (você pode editar)")).toHaveValue("alongar-se");
    type("Frase em que apareceu (opcional)", "I stretched before the run.");
    fireEvent.click(saveButton());

    expect(screen.getByText("“Stretched” salva")).toBeInTheDocument();
    const { decks, cards } = flashcardsCloudBinding.get();
    expect(decks.map((d) => d.name)).toEqual(["Da minha imersão"]);
    expect(cards).toMatchObject([
      { front: "Stretched", back: "alongar-se", example: "I stretched before the run." },
    ]);
    expect(immersionCloudBinding.get().entries[0]!.palavras).toEqual(["Stretched"]);
  });

  it("trocar a palavra descarta o resultado antigo", async () => {
    vi.mocked(lookupWord).mockResolvedValue(stretched);
    render(<NewWordForm />);
    type("Palavra ou expressão em inglês", "stretched");
    await act(async () => {
      fireEvent.click(askButton());
    });
    fireEvent.click(screen.getByRole("button", { name: "esticar" }));
    type("Palavra ou expressão em inglês", "gate");
    expect(screen.getByLabelText("Tradução (você pode editar)")).toHaveValue("");
    expect(screen.queryByRole("button", { name: "esticar" })).not.toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it("palavra fora do dicionário: avisa e deixa escrever", async () => {
    vi.mocked(lookupWord).mockResolvedValue([]);
    render(<NewWordForm />);
    type("Palavra ou expressão em inglês", "asdfg");
    await act(async () => {
      fireEvent.click(askButton());
    });
    expect(screen.getByText(/Não achei no dicionário/)).toBeInTheDocument();
    type("Tradução (você pode editar)", "algo");
    expect(saveButton()).toBeEnabled();
  });

  it("fala a palavra digitada", () => {
    const spoken: { text: string; lang: string }[] = [];
    vi.stubGlobal(
      "SpeechSynthesisUtterance",
      class {
        lang = "";
        rate = 1;
        constructor(public text: string) {}
      },
    );
    vi.stubGlobal("speechSynthesis", {
      cancel: () => {},
      speak: (u: { text: string; lang: string }) => spoken.push(u),
    });
    render(<NewWordForm />);
    expect(screen.queryByRole("button", { name: "Ouvir a palavra" })).not.toBeInTheDocument();
    type("Palavra ou expressão em inglês", " gate ");
    fireEvent.click(screen.getByRole("button", { name: "Ouvir a palavra" }));
    expect(spoken).toMatchObject([{ text: "gate", lang: "en-US" }]);
    vi.unstubAllGlobals();
  });

  it("sem o dicionário, a pessoa escreve a tradução e salva", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(lookupWord).mockRejectedValue(new Error("network error"));
    render(<NewWordForm />);
    type("Palavra ou expressão em inglês", "gate");
    await act(async () => {
      fireEvent.click(askButton());
    });
    expect(screen.getByText(/Não consegui abrir o dicionário/)).toBeInTheDocument();
    type("Tradução (você pode editar)", "portão");
    fireEvent.click(saveButton());
    expect(flashcardsCloudBinding.get().cards).toMatchObject([{ front: "gate", back: "portão" }]);
  });

  it("palavra repetida não duplica o card nem conta de novo na sessão", () => {
    const entryId = register();
    const word = { deckName: "Da minha imersão", front: "Gate", back: "portão", entryId };
    act(() => {
      saveImmersionWord(word);
      saveImmersionWord({ ...word, front: "gate" });
    });
    expect(flashcardsCloudBinding.get().cards).toHaveLength(1);
    expect(immersionCloudBinding.get().entries[0]!.palavras).toEqual(["Gate"]);
  });
});

describe("atividades do dia nas notificações", () => {
  const hrefOf = (title: string) => screen.getByText(title).closest("a")!.getAttribute("href");

  it("cada atividade leva direto para a sua tela", () => {
    answered({ formatos: ["podcast"], tempoDiario: 10 });
    render(<DailyTasks />);
    expect(hrefOf("Missão do dia")).toBe("/pratica");
    expect(hrefOf("Imersão do dia")).toBe("/imersao");
    expect(screen.getByText("Teve podcast em inglês hoje?")).toBeInTheDocument();
    expect(screen.queryByText("Feito")).not.toBeInTheDocument();
  });

  it("marca como feito o que a pessoa realizou hoje", () => {
    answered({ formatos: ["podcast"] });
    render(<DailyTasks />);
    act(() => {
      registerImmersion({ formato: "podcast", titulo: "Rotina", minutos: 20 });
    });
    expect(screen.getAllByText("Feito")).toHaveLength(1);
    expect(screen.getByText("20 min de inglês registrados hoje.")).toBeInTheDocument();
    act(() => {
      saveConversation({
        missionTitle: "Fim de semana",
        startedAt: Date.now(),
        messages: [],
        score: 100,
        newWords: [],
      });
    });
    expect(screen.getAllByText("Feito")).toHaveLength(2);
    expect(screen.getByText("Você já conversou com o Hi hoje.")).toBeInTheDocument();
  });

  it("o atalho de sessões da Home aparece depois do primeiro registro", () => {
    render(<ImmersionHistoryLink />);
    expect(screen.queryByText("Sessões anteriores")).not.toBeInTheDocument();
    act(() => {
      registerImmersion({ formato: "podcast", titulo: "Rotina", minutos: 20 });
    });
    expect(screen.getByText("Sessões anteriores")).toBeInTheDocument();
  });
});

describe("lembrete diário de imersão", () => {
  const at = (day: number, h: number, m = 0) => new Date(2026, 10, day, h, m);
  const answers = { formatos: ["podcast" as const], tempoDiario: 10 as const };
  const due = (now: Date, sent: string[] = []) =>
    computeImmersionReminder(immersionCloudBinding.get(), answers, now, new Set(sent));
  const enable = (now: Date, time = "19:30") =>
    act(() => updateImmersionReminder({ enabled: true, time }, now.getTime()));

  it("começa desligado", () => {
    expect(due(at(27, 23))).toBeNull();
  });

  it("avisa no horário, uma vez, com a pergunta do gosto da pessoa e abrindo o registro", () => {
    enable(at(27, 9));
    expect(due(at(27, 19, 29))).toBeNull();
    const first = due(at(27, 19, 31))!;
    expect(first).toMatchObject({
      kind: "imersao",
      title: "Sua imersão de hoje",
      body: "Teve podcast em inglês hoje? Registre em menos de 1 minuto.",
      url: "/imersao",
      push: true,
    });
    expect(due(at(27, 19, 32), [first.id])).toBeNull();
    // Muito depois do horário fica só na caixa de entrada.
    expect(due(at(27, 23))!.push).toBe(false);
  });

  it("não avisa quem já registrou no dia", () => {
    enable(at(27, 9));
    act(() => {
      registerImmersion(
        { formato: "podcast", titulo: "Rotina", minutos: 10 },
        at(27, 12).getTime(),
      );
    });
    expect(due(at(27, 20))).toBeNull();
    expect(due(at(28, 20))).not.toBeNull();
    // Registrar não apaga a configuração do lembrete.
    expect(immersionCloudBinding.get().reminder.enabled).toBe(true);
  });

  it("ligado depois do horário, só começa no dia seguinte; horário inválido é ignorado", () => {
    enable(at(27, 21));
    expect(due(at(27, 21, 1))).toBeNull();
    expect(due(at(28, 19, 30))).not.toBeNull();
    act(() => updateImmersionReminder({ time: "" }));
    expect(immersionCloudBinding.get().reminder.time).toBe("19:30");
  });

  it("o card liga o lembrete e mostra o horário e o limite do aviso", async () => {
    render(<ImmersionReminderCard />);
    expect(screen.queryByLabelText("Horário")).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("switch"));
    });
    expect(screen.getByLabelText("Horário")).toHaveValue("19:30");
    expect(screen.getByText(/Com o app fechado, não chega/)).toBeInTheDocument();
  });
});
