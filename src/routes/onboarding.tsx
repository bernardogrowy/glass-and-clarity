import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { ChevronLeft, Lock, Sparkles } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PlacementTest } from "@/components/PlacementTest";
import {
  ASSUNTO_LABELS,
  ASSUNTO_LIST,
  CORRECAO_LABELS,
  CORRECAO_LIST,
  DIFICULDADE_INFO,
  FORMATO_LABELS,
  FORMATO_LIST,
  MOTIVO_LABELS,
  MOTIVO_LIST,
  NIVEL_INFO,
  NIVEL_LIST,
  OBJETIVO_LABELS,
  PRAZO_PRESETS,
  TEMPO_DIARIO_OPTIONS,
  adaptAnswersToLevel,
  completeOnboarding,
  emptyAnswers,
  levelCopy,
  nivelOpcaoFor,
  useOnboardingStore,
  type LevelCopy,
  type NivelOpcao,
  type OnboardingAnswers,
} from "@/lib/onboarding-store";
import { suggestPlan } from "@/lib/immersion-plan";
import { createGoal } from "@/lib/progress-store";
import { updateProfile, useProfileStore } from "@/lib/profile-store";

export const Route = createFileRoute("/onboarding")({
  head: () => ({
    meta: [
      { title: "Vamos personalizar seu Hi" },
      {
        name: "description",
        content: "Algumas perguntas rápidas para criar sua primeira meta e missão.",
      },
      { property: "og:title", content: "Vamos personalizar seu Hi" },
      {
        property: "og:description",
        content: "Algumas perguntas rápidas para criar sua primeira meta e missão.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Onboarding,
});

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * As etapas, em ordem. O nivelamento não conta como "pergunta" (é um teste obrigatório) e as
 * perguntas de objetivo e dificuldade mudam de texto e de opções conforme o nível escolhido.
 */
const STEPS = [
  "idioma",
  "nivel",
  "nivelamento",
  "motivos",
  "objetivo",
  "dificuldades",
  "assuntos",
  "formatos",
  "situacao",
  "tempo",
  "correcao",
  "meta",
] as const;
type StepId = (typeof STEPS)[number];

const QUESTION_STEPS = STEPS.filter((id) => id !== "nivelamento");

type Headline = { eyebrow: string; title: string; subtitle?: string };

function headlineFor(id: StepId, copy: LevelCopy): Headline {
  const eyebrow =
    id === "nivelamento"
      ? "Nivelamento"
      : `Pergunta ${QUESTION_STEPS.indexOf(id) + 1} de ${QUESTION_STEPS.length}`;
  const multi = "Pode escolher mais de uma opção.";
  switch (id) {
    case "idioma":
      return { eyebrow, title: "Qual idioma você quer aprender?" };
    case "nivel":
      return { eyebrow, title: "Como você se sente falando hoje?" };
    case "nivelamento":
      return {
        eyebrow,
        title: "Teste rápido de nível",
        subtitle: "Ajuda a começar no lugar certo.",
      };
    case "motivos":
      return { eyebrow, title: "Por que você quer aprender?", subtitle: multi };
    case "objetivo":
      return { eyebrow, title: copy.objetivoTitle, subtitle: copy.objetivoSubtitle };
    case "dificuldades":
      return { eyebrow, title: copy.dificuldadeTitle, subtitle: multi };
    case "assuntos":
      return { eyebrow, title: copy.assuntoTitle, subtitle: multi };
    case "formatos":
      return {
        eyebrow,
        title: "O que você gosta de assistir, ouvir ou ler?",
        subtitle: `${multi} É o que vai aparecer no seu registro diário.`,
      };
    case "situacao":
      return {
        eyebrow,
        title: "Existe alguma situação real para a qual você quer se preparar?",
        subtitle: "Conte em uma frase. Ex: uma viagem, entrevista ou reunião.",
      };
    case "tempo":
      return { eyebrow, title: "Quanto tempo você consegue praticar por dia?" };
    case "correcao":
      return { eyebrow, title: "Como você quer receber correções?" };
    case "meta":
      return {
        eyebrow,
        title: "Qual é sua meta principal?",
        subtitle: "E até quando você gostaria de alcançá-la.",
      };
  }
}

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

function deriveCompetencias(dificuldades: OnboardingAnswers["dificuldades"]) {
  const set = new Set(dificuldades.map((d) => DIFICULDADE_INFO[d].competencia));
  if (set.size === 0) set.add("conversacao");
  return Array.from(set);
}

function Chip({
  active,
  disabled,
  onClick,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`press rounded-full px-4 py-2 text-sm font-medium ${
        disabled
          ? "glass cursor-not-allowed text-muted-foreground/50"
          : active
            ? "glass-dark"
            : "glass text-muted-foreground"
      }`}
    >
      {children}
    </button>
  );
}

function Onboarding() {
  const navigate = useNavigate();
  const profile = useProfileStore();
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<OnboardingAnswers>(emptyAnswers());

  const set = <K extends keyof OnboardingAnswers>(key: K, value: OnboardingAnswers[K]) =>
    setAnswers((a) => ({ ...a, [key]: value }));

  // Mudar o nível limpa o que não existe mais pra ele e invalida o resultado de um teste antigo.
  const chooseNivel = (nivel: NivelOpcao) =>
    setAnswers((a) => ({ ...adaptAnswersToLevel(a, nivel), nivelTeste: null }));

  const copy = levelCopy(answers.nivel);
  const stepId: StepId | undefined = STEPS[step];
  const lastStep = STEPS.length;

  // O perfil é único: quem já respondeu não refaz o questionário (nem por link direto).
  const onboarding = useOnboardingStore();
  useEffect(() => {
    if (onboarding.completed) navigate({ to: "/", replace: true });
  }, [onboarding.completed, navigate]);

  const finish = () => {
    const primeiro = answers.primeiroObjetivo;
    const nivelInfo = NIVEL_INFO[answers.nivel ?? "intermediario"];
    const objetivoText =
      answers.metaPrincipal.trim() ||
      `Quero conseguir ${(primeiro ? OBJETIVO_LABELS[primeiro] : "falar com mais confiança").toLowerCase()}`;
    const situacaoText = answers.situacaoReal.trim();

    createGoal({
      objetivo: objetivoText,
      situacao: situacaoText,
      prazo: answers.prazo,
      frequenciaPorSemana: 3,
      tempoDisponivel: answers.tempoDiario,
      competencias: deriveCompetencias(answers.dificuldades),
      confiancaAtual: nivelInfo.confianca,
    });
    updateProfile({
      name: profile.name,
      level: nivelInfo.level,
      avatarColor: profile.avatarColor,
      avatarExpression: profile.avatarExpression,
    });
    completeOnboarding(answers);
    navigate({ to: "/" });
  };

  const canAdvanceById: Record<StepId, boolean> = {
    idioma: true,
    nivel: answers.nivel !== null,
    nivelamento: false, // o teste avança sozinho, só depois do resultado
    motivos: answers.motivos.length > 0,
    objetivo: answers.primeiroObjetivo !== null,
    dificuldades: answers.dificuldades.length > 0,
    assuntos: answers.assuntos.length > 0,
    formatos: answers.formatos.length > 0,
    situacao: answers.situacaoReal.trim().length > 0,
    tempo: true,
    correcao: answers.correcaoPref !== null,
    meta: answers.prazo.length > 0,
  };
  const canAdvance = stepId ? canAdvanceById[stepId] : false;

  if (onboarding.completed) return null;

  const headline = stepId ? headlineFor(stepId, copy) : undefined;
  const progressPct = (Math.min(step, lastStep) / lastStep) * 100;

  return (
    <AppShell hideTabs>
      <div className="flex items-center justify-between">
        {step > 0 && step < lastStep ? (
          <button
            onClick={() => setStep((s) => s - 1)}
            aria-label="Voltar"
            className="glass press grid h-11 w-11 place-items-center rounded-full"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        ) : (
          <div className="h-11 w-11" />
        )}
      </div>

      {step < lastStep && (
        <div className="mt-5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="bg-accent h-full rounded-full transition-all"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      )}

      {step < lastStep && headline && (
        <div className="mt-6">
          <p className="text-xs font-medium text-muted-foreground">{headline.eyebrow}</p>
          <h1 className="mt-2 font-display text-2xl leading-snug">{headline.title}</h1>
          {headline.subtitle && (
            <p className="mt-1 text-sm text-muted-foreground">{headline.subtitle}</p>
          )}
        </div>
      )}

      <div className="mt-6">
        {stepId === "idioma" && (
          <div className="grid grid-cols-2 gap-3">
            {[
              { label: "Inglês", enabled: true },
              { label: "Espanhol", enabled: false },
              { label: "Francês", enabled: false },
              { label: "Italiano", enabled: false },
              { label: "Alemão", enabled: false },
              { label: "Outro", enabled: false },
            ].map(({ label, enabled }) => (
              <div
                key={label}
                className={`surface rounded-2xl p-4 ${enabled ? "ring-2 ring-accent" : "opacity-50"}`}
              >
                <p className="font-medium">{label}</p>
                {!enabled && (
                  <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                    <Lock className="h-3 w-3" /> Em breve
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        {stepId === "nivel" && (
          <div className="space-y-3">
            {NIVEL_LIST.map((n) => {
              const info = NIVEL_INFO[n];
              const active = answers.nivel === n;
              return (
                <button
                  key={n}
                  onClick={() => chooseNivel(n)}
                  className={`press w-full rounded-2xl p-4 text-left ${active ? "glass-dark" : "surface"}`}
                >
                  <div className="flex items-center justify-between">
                    <p className="font-medium">{info.label}</p>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs ${active ? "bg-background/20" : "bg-muted text-muted-foreground"}`}
                    >
                      {info.tag}
                    </span>
                  </div>
                  <p
                    className={`mt-1 text-sm ${active ? "text-primary-foreground/80" : "text-muted-foreground"}`}
                  >
                    {info.desc}
                  </p>
                </button>
              );
            })}
          </div>
        )}

        {stepId === "nivelamento" && answers.nivel && (
          <PlacementTest
            declared={NIVEL_INFO[answers.nivel].level}
            onFinish={({ level, estimated }) => {
              setAnswers((a) => ({
                ...adaptAnswersToLevel(a, nivelOpcaoFor(level)),
                nivelTeste: estimated,
              }));
              setStep((s) => s + 1);
            }}
          />
        )}

        {stepId === "motivos" && (
          <div className="flex flex-wrap gap-2">
            {MOTIVO_LIST.map((m) => (
              <Chip
                key={m}
                active={answers.motivos.includes(m)}
                onClick={() => set("motivos", toggle(answers.motivos, m))}
              >
                {MOTIVO_LABELS[m]}
              </Chip>
            ))}
          </div>
        )}

        {stepId === "objetivo" && (
          <div className="flex flex-wrap gap-2">
            {copy.objetivos.map((o) => (
              <Chip
                key={o}
                active={answers.primeiroObjetivo === o}
                onClick={() => set("primeiroObjetivo", o)}
              >
                {OBJETIVO_LABELS[o]}
              </Chip>
            ))}
          </div>
        )}

        {stepId === "dificuldades" && (
          <div className="flex flex-wrap gap-2">
            {copy.dificuldades.map((d) => (
              <Chip
                key={d}
                active={answers.dificuldades.includes(d)}
                onClick={() => set("dificuldades", toggle(answers.dificuldades, d))}
              >
                {DIFICULDADE_INFO[d].label}
              </Chip>
            ))}
          </div>
        )}

        {stepId === "assuntos" && (
          <div className="flex max-h-[50vh] flex-wrap gap-2 overflow-y-auto pb-2">
            {ASSUNTO_LIST.map((a) => (
              <Chip
                key={a}
                active={answers.assuntos.includes(a)}
                onClick={() => set("assuntos", toggle(answers.assuntos, a))}
              >
                {ASSUNTO_LABELS[a]}
              </Chip>
            ))}
          </div>
        )}

        {stepId === "formatos" && (
          <div className="flex flex-wrap gap-2">
            {FORMATO_LIST.map((f) => (
              <Chip
                key={f}
                active={answers.formatos.includes(f)}
                onClick={() => set("formatos", toggle(answers.formatos, f))}
              >
                {FORMATO_LABELS[f]}
              </Chip>
            ))}
          </div>
        )}

        {stepId === "situacao" && (
          <textarea
            autoFocus
            value={answers.situacaoReal}
            onChange={(e) => set("situacaoReal", e.target.value)}
            placeholder={copy.situacaoPlaceholder}
            className="min-h-28 w-full rounded-2xl bg-muted px-4 py-3 outline-none"
          />
        )}

        {stepId === "tempo" && (
          <div className="flex flex-wrap gap-2">
            {TEMPO_DIARIO_OPTIONS.map((t) => (
              <Chip
                key={t}
                active={answers.tempoDiario === t}
                onClick={() => set("tempoDiario", t)}
              >
                {t} min
              </Chip>
            ))}
          </div>
        )}

        {stepId === "correcao" && (
          <div className="flex flex-wrap gap-2">
            {CORRECAO_LIST.map((c) => (
              <Chip
                key={c}
                active={answers.correcaoPref === c}
                onClick={() => set("correcaoPref", c)}
              >
                {CORRECAO_LABELS[c]}
              </Chip>
            ))}
          </div>
        )}

        {stepId === "meta" && (
          <div className="space-y-5">
            <div>
              <p className="text-sm text-muted-foreground">Quero conseguir...</p>
              <textarea
                autoFocus
                value={answers.metaPrincipal}
                onChange={(e) => set("metaPrincipal", e.target.value)}
                placeholder={copy.metaPlaceholder}
                className="mt-2 min-h-20 w-full rounded-2xl bg-muted px-4 py-3 outline-none"
              />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Até quando?</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {PRAZO_PRESETS.map((p) => {
                  const iso = new Date(Date.now() + p.dias * DAY_MS).toISOString().slice(0, 10);
                  return (
                    <Chip
                      key={p.label}
                      active={answers.prazo === iso}
                      onClick={() => set("prazo", iso)}
                    >
                      {p.label}
                    </Chip>
                  );
                })}
              </div>
              <input
                type="date"
                value={answers.prazo}
                onChange={(e) => set("prazo", e.target.value)}
                className="mt-3 h-12 w-full rounded-2xl bg-muted px-4 outline-none"
              />
            </div>
          </div>
        )}

        {step === lastStep && (
          <div className="text-center">
            <div className="bg-accent mx-auto grid h-16 w-16 place-items-center rounded-full">
              <Sparkles className="h-7 w-7 text-primary-foreground" />
            </div>
            <h1 className="mt-5 font-display text-3xl leading-snug">Seu plano está pronto.</h1>
            <div className="surface mt-6 space-y-3 rounded-3xl p-5 text-left">
              <div>
                <p className="text-xs text-muted-foreground">Meta</p>
                <p className="mt-0.5 font-medium">
                  {answers.metaPrincipal.trim() ||
                    `Quero conseguir ${(answers.primeiroObjetivo ? OBJETIVO_LABELS[answers.primeiroObjetivo] : "falar com mais confiança").toLowerCase()}`}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Nível</p>
                <p className="mt-0.5 font-medium">
                  {NIVEL_INFO[answers.nivel ?? "intermediario"].tag} ·{" "}
                  {NIVEL_INFO[answers.nivel ?? "intermediario"].label}
                  {answers.nivelTeste ? " (confirmado pelo teste)" : ""}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Rotina</p>
                <p className="mt-0.5 font-medium">{answers.tempoDiario} min · 3x por semana</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Imersão</p>
                <p className="mt-0.5 font-medium">
                  {
                    suggestPlan(
                      answers,
                      NIVEL_INFO[answers.nivel ?? "intermediario"].level,
                      new Date(),
                    ).reason
                  }
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Primeira missão sugerida</p>
                <p className="mt-0.5 font-medium">
                  {answers.primeiroObjetivo
                    ? OBJETIVO_LABELS[answers.primeiroObjetivo]
                    : "Praticar uma conversa do dia a dia"}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="mt-8">
        {step < lastStep ? (
          stepId !== "nivelamento" && (
            <button
              onClick={() => setStep((s) => s + 1)}
              disabled={!canAdvance}
              className="glass-dark press flex h-14 w-full items-center justify-center rounded-full font-medium disabled:opacity-50"
            >
              Continuar
            </button>
          )
        ) : (
          <button
            onClick={finish}
            className="glass-dark press flex h-14 w-full items-center justify-center rounded-full font-medium"
          >
            Começar a usar o Hi
          </button>
        )}
      </div>
    </AppShell>
  );
}
